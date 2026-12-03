const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../game-look.js');
const P = require('../game-progress.js');

// The clothes shops of the walk-in places (issue #200 data) as GameLook sees them.
const PLACES = (() => {
  const vm = require('vm'), c = {window: {}};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'places-data.js'), 'utf8'), c);
  const G = require('../game-places.js'), d = G.decode(c.window.PLACES);return (d.list || d).map(r => ({id: r.id, kind: r.kind, name: r.name, street: r.street, area: r.area}));
})();
const clothes = PLACES.filter(p => p.kind === 'clothes'), barbers = PLACES.filter(p => p.kind === 'barber');

test('a look goes round: encode, send, decode (issue #197)', () => {
  const a = [...L.DEFAULT];a[L.F.hair] = 5;a[L.F.beard] = 3;a[L.F.top] = 6;a[L.F.topCol] = 12;a[L.F.hat] = 2;a[L.F.hatCol] = 9;
  const sent = JSON.parse(JSON.stringify({lk: a})).lk;
  assert.deepEqual(L.decode(sent), a);
  assert.equal(a.length, L.FIELDS.length);
  // Every field's whole range is valid and stays as it is.
  for (let i = 1; i < L.FIELDS.length; i++) for (let v = L.RANGE[i][0]; v <= L.RANGE[i][1]; v++) {const b = [...L.DEFAULT];b[i] = v;assert.deepEqual(L.decode(b), b, `${L.FIELDS[i]} = ${v}`);}
});

test('no look, an old save or a broken one gives the default (the figure as it was)', () => {
  for (const bad of [undefined, null, 5, 'x', [], [2, 1, 1], {}]) assert.deepEqual(L.decode(bad), [...L.DEFAULT]);
  // A broken field alone goes back to its default; the rest stay.
  const a = [...L.DEFAULT];a[L.F.hair] = 99;a[L.F.beard] = 2;a[L.F.topCol] = -1;a[L.F.shoes] = 1.5;
  const d = L.decode(a);assert.equal(d[L.F.hair], L.DEFAULT[L.F.hair]);assert.equal(d[L.F.beard], 2);assert.equal(d[L.F.topCol], L.DEFAULT[L.F.topCol]);assert.equal(d[L.F.shoes], L.DEFAULT[L.F.shoes]);
  // The default: short dark hair, the plain top in your lobby colour (0), dark trousers, black shoes, nothing on the head.
  assert.equal(L.HAIR[L.DEFAULT[L.F.hair]].id, 'short');assert.equal(L.DEFAULT[L.F.topCol], 0);assert.equal(L.CLOTH[0][1], null);assert.equal(L.DEFAULT[L.F.hat], 0);
  // A missing or old save: a new state that owns the default clothes.
  for (const t of [null, '', 'nonsense', '{"v":0}', '[]']) {const s = L.load(t);assert.deepEqual(s.look, [...L.DEFAULT]);assert.equal(s.start, false);assert.ok(L.wearable(s, s.look));}
});

test('every item, colour and name is valid; the lists only have what the figure can draw', () => {
  const shapes = new Set(['plain', 'tee', 'sweater', 'hoodie', 'shirt', 'jacket', 'puffer', 'coat', 'bunad']);
  for (const t of L.TOPS) {assert.ok(shapes.has(t.shape), t.id);assert.ok(t.price > 0 && t.name);}
  assert.ok(L.HAIR.length >= 10 && L.BEARDS.length >= 7 && L.MOUSTACHES.length >= 5 && L.SKINS.length >= 6);
  for (const list of [L.HAIR, L.BEARDS, L.MOUSTACHES, L.TOPS, L.BOTTOMS, L.SHOES, L.HATS, L.GLASSES]) assert.equal(new Set(list.map(x => x.id)).size, list.length);
  for (const [n, c] of L.CLOTH.slice(1)) assert.ok(n && Number.isInteger(c) && c >= 0 && c <= 0xffffff);
  for (const [n, c] of [...L.HAIR_COLOURS, ...L.SKINS]) assert.ok(n && Number.isInteger(c));
  // The figure draws these by id (game-avatars.js): keep them in step.
  const src = fs.readFileSync(path.join(__dirname, '..', 'game-avatars.js'), 'utf8');
  for (const h of L.HAIR) assert.match(src, new RegExp(`\\b${h.id}: \\[`), `hair ${h.id}`);
  for (const b of L.BEARDS.slice(1)) assert.match(src, new RegExp(`\\b${b.id}: \\[`), `beard ${b.id}`);
  for (const h of L.HATS.slice(1)) assert.match(src, new RegExp(`\\b${h.id}: \\[`), `hat ${h.id}`);
});

test('shops: every clothes place has a kind, a range and prices, the same every time (seeded)', () => {
  assert.ok(clothes.length >= 5, 'clothes shops in the data');
  const kinds = L.profiles(PLACES);
  assert.deepEqual(L.profiles(PLACES), kinds);
  for (const p of clothes) assert.ok(L.PROFILE_IDS.includes(kinds[p.id]), p.name);
  // Each kind of shop somewhere; the designer shop on Karl Johans gate or in Grünerløkka.
  for (const id of L.PROFILE_IDS) assert.ok(Object.values(kinds).includes(id), id);
  const posh = clothes.filter(p => kinds[p.id] === 'designer');assert.ok(posh.some(p => /karl johan/i.test(p.street) || /grünerløkka/i.test(p.area)));
  const dear = clothes.find(p => kinds[p.id] === 'designer'), cheap = clothes.find(p => kinds[p.id] === 'chain');
  const avg = p => {const r = L.shopRange(p, kinds[p.id]);return r.reduce((t, e) => t + e.price / L.SLOTS[e.slot].list[e.item].price, 0) / r.length;};
  assert.ok(avg(dear) > 2 * avg(cheap), 'the designer shop is dear, the chain cheap');
  for (const p of clothes) {
    const r = L.shopRange(p, kinds[p.id]);assert.deepEqual(L.shopRange(p, kinds[p.id]), r, 'stable');assert.ok(r.length >= 6, p.name);
    for (const e of r) {
      assert.ok(L.SLOT_IDS.includes(e.slot) && e.item >= 0 && e.item < L.SLOTS[e.slot].list.length);
      assert.ok(e.colours.length >= 1 && e.colours.every(c => c >= 1 && c < L.CLOTH.length));
      assert.ok(Number.isInteger(e.price) && e.price > 0 && e.price % 50 === 49, `${e.price}`);
      assert.equal(L.priceOf(r, e.slot, e.item), e.price);
      for (const c of e.colours) assert.ok(L.validKey(L.key(e.slot, e.item, c)));
    }
  }
  // Shops are worth a visit: not all the same range.
  const ranges = new Set(clothes.map(p => JSON.stringify(L.shopRange(p, kinds[p.id]).map(e => [e.slot, e.item]))));assert.ok(ranges.size >= 4);
});

test('ownership: you wear only what you own, except while trying on; bought is kept', () => {
  const s = L.newState(), look = L.withItem(s.look, 'top', 6, 12);
  assert.equal(L.wearable(s, look), false);assert.equal(L.canWear(s, look, true), true);assert.equal(L.canWear(s, look, false), false);
  // Leaving the shop without paying: what you do not own goes back (the default comes back in that slot only).
  const tried = L.withItem(L.withItem(s.look, 'top', 6, 12), 'hat', 2, 9);
  assert.deepEqual(L.sanitize(s, tried), [...L.DEFAULT]);
  s.own.push(L.key('top', 6, 12));assert.equal(L.wearable(s, look), true);
  const back = L.sanitize(s, tried);assert.equal(back[L.F.top], 6);assert.equal(back[L.F.hat], 0);
  // No hat and no glasses are always yours.
  assert.ok(L.owns(s, 'hat', 0, 5) && L.owns(s, 'glasses', 0, 1));
  // Saved and read back: the same; only valid keys survive.
  s.look = look;s.start = true;const t = L.save(s), r = L.load(t);assert.deepEqual(r.look, look);assert.ok(r.own.includes(L.key('top', 6, 12)));assert.equal(r.start, true);
  const evil = L.load(JSON.stringify({look, own: ['top:99:1', 'shoes:0:0', 'x', 3, 'hat:2:9'], start: true}));
  assert.ok(evil.own.includes('hat:2:9') && !evil.own.includes('top:99:1') && !evil.own.includes('shoes:0:0'));
  assert.equal(evil.look[L.F.top], L.DEFAULT[L.F.top], 'a look with clothes you do not own is not worn');
});

test('the barber: prices per place (seeded), changes cost at once, no change is free', () => {
  assert.ok(barbers.length >= 3);
  for (const p of barbers) {
    const m = L.barberMenu(p);assert.deepEqual(L.barberMenu(p), m);
    const look = [...L.DEFAULT];
    assert.equal(L.barberPrice(m, 'hair', look[L.F.hair], look), 0);
    assert.equal(L.barberPrice(m, 'hair', 5, look), m.prices.cut);assert.equal(L.barberPrice(m, 'hair', 2, look), m.prices.short);
    assert.equal(L.barberPrice(m, 'hairCol', 12, look), m.prices.dye);assert.equal(L.barberPrice(m, 'hairCol', 5, look), m.prices.colour);
    assert.equal(L.barberPrice(m, 'beard', 3, look), m.prices.beard);
    const bearded = [...look];bearded[L.F.beard] = 3;assert.equal(L.barberPrice(m, 'beard', 0, bearded), m.prices.shave);
    assert.equal(L.barberPrice(m, 'tache', 2, look), m.prices.moustache);assert.equal(L.barberPrice(m, 'trim', 0, look), m.prices.trim);
    for (const v of Object.values(m.prices)) assert.ok(Number.isInteger(v) && v > 0);
  }
});

test('the saved look is account progress: two copies join (every item either bought)', () => {
  assert.ok(P.KEYS.includes(L.KEY));
  const a = L.newState(), b = L.newState();a.own.push('top:6:12');a.start = true;a.look = L.withItem(a.look, 'top', 6, 12);b.own.push('hat:2:9');b.start = true;
  const m = L.load(P.RULES[L.KEY](L.save(a), L.save(b), 'move'));
  assert.ok(m.own.includes('top:6:12') && m.own.includes('hat:2:9'));assert.equal(m.look[L.F.top], 6);
  assert.equal(P.hasProgress({[L.KEY]: L.save(L.newState())}), false);assert.equal(P.hasProgress({[L.KEY]: L.save(a)}), true);
  assert.equal(L.load(L.merge(L.save(a), L.save(b))).own.length, m.own.length);
});

test('people in the shops get a look of their own (seeded, valid)', () => {
  for (let s = 1; s < 60; s++) {const l = L.randomLook(s);assert.deepEqual(L.decode(l), l);assert.deepEqual(L.randomLook(s), l);}
  const p = clothes[0], r = L.shopRange(p, L.profileOf(p, PLACES)), l = L.randomLook(7, {range: r});assert.deepEqual(L.decode(l), l);
});

test('vehicle numbers: the place doors do not drop parked vehicles before they are numbered (issue #197 item 9)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'game-main.js'), 'utf8');
  // The keep-clear lists that decide which parked vehicles exist (and so every later number) do not use the places' doors…
  for (const m of src.matchAll(/const clear = \[[^;]*\];/g)) assert.ok(!m[0].includes('places.keepClear'), m[0].slice(0, 80));
  // …a vehicle in front of a door is refused in the fleet's ok() instead: it keeps its number and stays empty.
  assert.match(src, /if \(atDoor\(q\)\) \{[^}]*return false;\}/);
});

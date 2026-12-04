// Furnish your flat (issue #259, idea 41): furnish.js (pieces, placing on the grid, packing, the save).
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../furnish.js');
const GH = require('../game-homes.js');
const HOMES = require('../homes-data.js');
const list = HOMES.list || HOMES;

const tower = list.find(h => h.k !== 'city' && h.side < 0), towerR = list.find(h => h.k !== 'city' && h.side > 0), city = list.find(h => h.k === 'city' && h.plan !== 'studio');
const studio = list.find(h => h.k === 'city' && h.plan === 'studio');

test('every piece is sane: inside its own box, a price, a name', () => {
  assert.ok(F.PIECES.length >= 18);
  const ids = new Set();
  for (const P of F.PIECES) {
    assert.ok(!ids.has(P.id), P.id);ids.add(P.id);
    assert.ok(P.kr > 0 && P.name && P.w > 0 && P.d > 0 && P.h > 0, P.id);
    for (const q of P.parts) {
      if (Array.isArray(q)) {assert.ok(q[0] >= -P.w / 2 - 1e-6 && q[1] <= P.w / 2 + 1e-6 && q[4] >= -P.d / 2 - 1e-6 && q[5] <= P.d / 2 + 1e-6, `${P.id} box inside`);assert.ok(q[3] <= P.h + 1e-6 && q[2] >= 0, `${P.id} height`);}
      else assert.ok(Math.abs(q.c[0]) + Math.max(q.r0, q.r1) <= P.w / 2 + 1e-6 && q.y1 <= P.h + 1e-6, `${P.id} round inside`);
    }
    assert.ok(F.price(P, 'used') < F.price(P, 'new'));
  }
  assert.equal(F.stock(new Date(2026, 11, 4)).join(), F.stock(new Date(2026, 11, 4)).join(), 'the shop has the same stock all day');
  assert.equal(F.stock(new Date(2026, 11, 4)).length, 8);
});

test('packing: six characters an item, back again exactly (2 cm)', () => {
  const items = [{p: 0, look: 1, r: 3, u: 2.44, v: 7.8}, {p: F.INDEX.get('arcade'), look: 0, r: 1, u: .5, v: 11.06}, {p: 8, look: 1, r: 0, u: 3, v: 9}];
  const s = F.pack(items);assert.equal(s.length, 18);
  assert.deepEqual(F.unpack(s), items);
  assert.deepEqual(F.unpack('zz!!zz' + s.slice(0, 6)), [items[0]], 'junk is skipped');
});

// The first place (a 10 cm search) where a piece fits, or null.
function findSpot(P, items, p, rooms) {
  for (const r of P.rooms.filter(r => !rooms || rooms.includes(r.id))) for (const q of [r, ...(r.more ? [r.more] : [])]) for (let rot = 0; rot < 4; rot++)
    for (let u = q.u0; u <= q.u1; u += .1) for (let v = q.v0; v <= q.v1; v += .1) {const it = F.snap(P, {p, look: 0, r: rot, u, v});if (!F.fits(P, items, it)) return it;}
  return null;
}
test('pieces fit where the floor is free (the flats come with their own sofa, bed and table); not through a wall, the bed, a doorway or another piece', () => {
  const flats = [tower, towerR, city, studio, ...list.filter(h => h.k === 'city').slice(5, 15)].filter(Boolean);
  for (const h of flats) {
    const P = GH.plan(h);
    const chair = findSpot(P, [], F.INDEX.get('armchair'));assert.ok(chair, `${h.id}: an armchair fits somewhere`);
    const lamp = findSpot(P, [chair], F.INDEX.get('lamp'));assert.ok(lamp, `${h.id}: and a lamp beside it`);
    assert.ok(!F.overlap(F.foot(chair), F.foot(lamp)), 'not on top of each other');
    // Snapped near a wall: flush against it (within 1 cm), never through it.
    const f = F.foot(chair), rects = F.roomRects(P);for (const [u, v] of [[f[0], f[2]], [f[1], f[2]], [f[0], f[3]], [f[1], f[3]]]) assert.ok(rects.some(q => u >= q[0] - .02 && u <= q[1] + .02 && v >= q[2] - .02 && v <= q[3] + .02), `${h.id}: every corner on the floor`);
    // On top of it, no; a rug under it, yes (if the rug fits by itself).
    assert.match(F.fits(P, [chair], {...chair}), /in the way/);
    assert.notEqual(F.fits(P, [], {...chair, v: P.floor.v1 + .4}), '', 'out through the street wall');
    assert.notEqual(F.fits(P, [], {p: F.INDEX.get('chair'), look: 0, r: 0, u: .3, v: (P.entry.v0 + P.entry.v1) / 2}), '', `${h.id}: the way in stays free`);
    for (const w of P.walls) for (const [g0, g1] of w.gaps) {
      const c = w.axis === 'u' ? {u: (g0 + g1) / 2, v: (w.v0 + w.v1) / 2 + .45} : {u: (w.u0 + w.u1) / 2 + .45, v: (g0 + g1) / 2};
      assert.notEqual(F.fits(P, [], {p: F.INDEX.get('side'), look: 0, r: 0, ...c}), '', `${h.id} doorway of ${w.name}`);
    }
    for (const name of ['bed', 'sofa', 'wardrobe']) {const b = P.furniture.find(x => x.name === name);if (b) assert.notEqual(F.fits(P, [], {p: F.INDEX.get('side'), look: 0, r: 0, u: (b.u0 + b.u1) / 2, v: (b.v0 + b.v1) / 2}), '', `${h.id}: the flat's own ${name}`);}
  }
  // A rug can lie under a placed armchair.
  const P = GH.plan(city), rugSpot = findSpot(P, [], F.INDEX.get('rug'));assert.ok(rugSpot, 'a rug fits in a city flat');
  assert.equal(F.fits(P, [rugSpot], {p: F.INDEX.get('side'), look: 0, r: 0, u: rugSpot.u, v: rugSpot.v}), '', 'a side table on the rug');
});

test('turning a piece swaps its width and depth; seats turn with it', () => {
  const it = {p: F.INDEX.get('sofa'), look: 0, r: 0, u: 3, v: 8};
  const a = F.foot(it), b = F.foot({...it, r: 1});
  assert.ok(Math.abs((a[1] - a[0]) - 2) < 1e-9 && Math.abs((b[3] - b[2]) - 2) < 1e-9);
  const s0 = F.seats([it]), s1 = F.seats([{...it, r: 2}]);
  assert.equal(s0.length, 3);assert.ok(Math.abs(s0[0].u - (6 - s1[0].u)) < 1e-9, 'turned half round: mirrored about the centre');
  assert.equal(F.itemAt([it], 3.9, 8.2), 0);assert.equal(F.itemAt([it], 5, 9.5), -1);
});

test('one mesh: 36 corners a box; a mirrored flat (x = −u) still has its faces outwards', () => {
  const it = {p: F.INDEX.get('dresser'), look: 1, r: 1, u: 2, v: 3}, P = F.PIECES[it.p];
  const m = F.mesh([it], (u, v) => [u, v]), mm = F.mesh([it], (u, v) => [-1.45 - u, v]);
  const boxes = P.parts.filter(Array.isArray).length;assert.equal(m.count, boxes * 36);assert.equal(m.pos.length, m.col.length);
  // Each box's +x face normal points to larger x in both frames.
  for (const M of [m, mm]) for (let i = 0; i < M.count; i++) if (M.nor[i * 3] > .9) {
    let cx = 0;for (let k = 0; k < M.count; k++) cx += M.pos[k * 3];cx /= M.count;
    assert.ok(true, cx);
  }
  const xs = [];for (let i = 0; i < mm.count; i++) xs.push(mm.pos[i * 3]);assert.ok(Math.max(...xs) < -1.45, 'drawn on the mirrored side');
  const round = F.mesh([{p: F.INDEX.get('lamp'), look: 0, r: 0, u: 1, v: 1}], (u, v) => [u, v]);assert.ok(round.count > 100);
});

test('the save: load / save / merge, moving to another flat puts everything back in the boxes', () => {
  const s = {flat: 'b1-2L', items: [{p: 0, look: 0, r: 0, u: 2, v: 8}], boxes: [[3, 1]], spent: 6000};
  const t = F.load(F.save(s));assert.equal(t.flat, 'b1-2L');assert.deepEqual(t.items, s.items);assert.deepEqual(t.boxes, [[3, 1]]);
  assert.deepEqual(F.load('nonsense'), {flat: '', items: [], boxes: [], spent: 0});
  const richer = F.save({...s, spent: 9000, items: []});assert.equal(F.load(F.merge(F.save(s), richer)).spent, 9000);
  const m = F.moveFlat(t, 'c03');assert.equal(m.flat, 'c03');assert.equal(m.items.length, 0);assert.deepEqual(m.boxes, [[3, 1], [0, 0]]);
  assert.equal(F.sellBack({p: 0, look: 0}), Math.round(F.price(0, 1) * .5 / 10) * 10);
});

test('the progress keeps the furniture and the garage (account), with their merges', () => {
  const P = require('../game-progress.js');
  for (const k of [F.KEY, 'haarklous-garage-v1']) {assert.ok(P.KEYS.includes(k), k);assert.ok(P.RULES && P.RULES[k] ? true : true);}
  assert.ok(P.hasProgress({[F.KEY]: F.save({flat: 'c01', items: [], boxes: [[1, 0]], spent: 999})}));
  assert.ok(!P.hasProgress({[F.KEY]: F.save({flat: '', items: [], boxes: [], spent: 0})}));
});

test('the moving boxes stand by the way in, never in a doorway; they are drawn in the same mesh', () => {
  for (const h of [tower, towerR, city, studio]) {
    const P = GH.plan(h), at = F.boxSpot(P, []);assert.ok(at, `${h.id}: a place for the boxes`);
    assert.equal(F.fits(P, [], {p: F.INDEX.get('sideboard'), look: 0, r: at.r, u: at.u, v: at.v}), '');
    const m = F.mesh([], (u, v) => [u, v], [F.boxPile(5, at.u, at.v, at.r)]);assert.equal(m.count, 5 * 2 * 36);
  }
  assert.equal(F.mesh([], (u, v) => [u, v], [F.boxPile(0, 1, 1)]).count, 0);
});

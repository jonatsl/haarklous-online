// Issue #260: strength and stamina (fitness.js), the dog's pure part (pets.js), tattoos and nails in the look (game-look.js).
'use strict';
const test = require('node:test'), assert = require('node:assert');
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const FIT = require(path.join(ROOT, 'fitness.js')), PETS = require(path.join(ROOT, 'pets.js')), L = require(path.join(ROOT, 'game-look.js'));
const DAY = 864e5, T0 = Date.UTC(2026, 11, 4, 12);

test('fitness: untrained players play exactly as before (never slower)', () => {
  const s = FIT.newState(), fx = FIT.effects(s);
  assert.strictEqual(fx.runBonus, 0);assert.strictEqual(fx.pump, 1);assert.strictEqual(fx.follow, 1);assert.strictEqual(fx.carry(.8), .8);
  const sp = new FIT.Sprint();for (let i = 0; i < 600; i++) assert.strictEqual(sp.factor(true, .1, fx), 1);
  // trained: never below 1, and the extra fades after the sprint time
  const t = FIT.newState();t.str = t.sta = 1;const f2 = FIT.effects(t), sp2 = new FIT.Sprint();
  assert.ok(f2.runBonus > .06 && f2.runBonus <= .07);assert.ok(f2.pump >= .8 && f2.pump < 1);assert.ok(f2.carry(.8) > .8 && f2.carry(.8) <= 1);assert.strictEqual(f2.carry(1), 1);
  let first = sp2.factor(true, .1, f2), last = 1;assert.ok(first > 1.06);
  for (let i = 0; i < 500; i++) {last = sp2.factor(true, .1, f2);assert.ok(last >= 1);}
  assert.strictEqual(last, 1, 'after the sprint time you run at the normal speed');
  for (let i = 0; i < 500; i++) sp2.factor(false, .1, f2);assert.ok(sp2.factor(true, .1, f2) > 1.06, 'it fills again while you walk');
});

test('fitness: training grows slowly, a day has a limit, fitter grows slower', () => {
  const s = FIT.newState();
  const g1 = FIT.train(s, 'tread', 1, T0);assert.ok(g1.sta > .03 && g1.sta <= .05 && g1.str === 0, JSON.stringify(g1));
  const g0 = FIT.train(FIT.newState(), 'tread', 0, T0);assert.ok(g0.sta > 0 && g0.sta < g1.sta, 'a poor session gives less');
  for (let i = 0; i < 20; i++) FIT.train(s, 'tread', 1, T0 + i * 1000);
  assert.ok(s.sta <= FIT.CAP + 1e-9, 'no more than the day\'s limit: ' + s.sta);
  const b = FIT.train(s, 'squat', 1, T0 + 5000);assert.ok(b.str > 0 && b.sta === 0);
  const r = FIT.train(s, 'row', 1, T0 + DAY);assert.ok(r.str > 0 && r.sta > 0, 'rowing trains both, the next day');
  const fit = FIT.newState();fit.sta = .8;const gf = FIT.train(fit, 'tread', 1, T0);assert.ok(gf.sta < g1.sta / 3, 'a fit player gains less');
  // about two months of training most days to reach the top
  const m = FIT.newState();for (let d = 0; d < 60; d++) for (const k of ['tread', 'squat', 'row']) FIT.train(m, k, .8, T0 + d * DAY + k.length);
  assert.ok(m.sta > .6 && m.sta < 1 && m.str > .6 && m.str < 1, JSON.stringify({str: m.str, sta: m.sta}));
});

test('fitness: falls back a little without training, never below 70 % of the best', () => {
  const s = FIT.newState();s.str = s.sta = .5;s.peak = {str: .5, sta: .5};s.last = T0;
  const a = FIT.load(FIT.save(s), T0 + 2 * DAY);assert.strictEqual(a.sta, .5, 'no loss within three days');
  const b = FIT.load(FIT.save(s), T0 + 10 * DAY);assert.ok(b.sta < .5 && b.sta > .4, String(b.sta));
  const c = FIT.load(FIT.save(s), T0 + 400 * DAY);assert.ok(Math.abs(c.sta - .35) < 1e-9, String(c.sta));
  // loading twice does not take it twice
  const d = FIT.load(FIT.save(FIT.load(FIT.save(s), T0 + 10 * DAY)), T0 + 10 * DAY);assert.ok(Math.abs(d.sta - b.sta) < 1e-4);
  const m = JSON.parse(FIT.merge(FIT.save(s), JSON.stringify({str: .7, sta: .1, last: T0 - DAY})));assert.strictEqual(m.str, .7);assert.ok(m.sta >= .5 - 1e-9);
  assert.deepStrictEqual(FIT.load('nonsense'), FIT.newState());
});

test('the dog: saved state, gaits, legs, the trail, the lead, the online numbers', () => {
  assert.ok(PETS.BREEDS.length >= 4 && PETS.BREEDS.every(b => b.coats.length >= 1 && b.H > .2 && b.run > 4));
  const st = PETS.load(PETS.save({v: 1, dog: {breed: 1, coat: 1, name: 2, since: 5}}));assert.deepStrictEqual(st.dog, {breed: 1, coat: 1, name: 2, since: 5});
  assert.strictEqual(PETS.load('{"dog":{"breed":9,"coat":0,"name":0}}').dog, null);
  assert.strictEqual(JSON.parse(PETS.merge(PETS.save({dog: {breed: 0, coat: 0, name: 0, since: 9}}), PETS.save({dog: {breed: 2, coat: 0, name: 1, since: 3}}))).dog.breed, 2, 'the first dog is kept');
  const lab = PETS.BREEDS[0], dachs = PETS.BREEDS[2];
  assert.deepStrictEqual(['stand', 'walk', 'trot', 'gallop'], [0, 1.2, 3, 7].map(v => PETS.gaitOf(v, lab)));
  assert.strictEqual(PETS.gaitOf(3.5, dachs), 'gallop', 'a small dog gallops sooner');
  // trot: diagonal legs move together; walk: four beats; a paw is up only while its leg swings forward
  for (let p = 0; p < 1; p += .05) {
    const t = [0, 1, 2, 3].map(k => PETS.legAngles('trot', p, k));assert.ok(Math.abs(t[0].upper / .48 - t[3].upper / .408) < 1e-9);
    const w = [0, 1, 2, 3].map(k => PETS.legAngles('walk', p, k)).filter(a => a.lift > .3).length;assert.ok(w <= 2, 'a walking dog has at least two paws down');
  }
  const tr = new PETS.Trail(.35);for (let i = 0; i <= 40; i++) tr.push(i * .1, 0, 0);assert.ok(tr.length > 10 && Math.abs(tr.from(0) - 3.85) < .4);
  tr.push(30, 0, 0);assert.strictEqual(tr.length, 1, 'a jump starts the trail again');
  const l = PETS.lead({x: 5, z: 0}, {x: 0, z: 0}, 2);assert.ok(Math.abs(l.x - 2) < 1e-9 && l.taut);
  const pk = PETS.netPack({breed: 3, coat: 0, name: 4, x: 123.45, z: -6.78, yaw: 1.234, act: 'carry'}), back = PETS.netRead(JSON.parse(JSON.stringify(pk)));
  assert.ok(pk.every(Number.isInteger));assert.strictEqual(back.act, 'carry');assert.ok(Math.abs(back.x - 123.5) < .06 && Math.abs(back.yaw - 1.23) < .01);
  assert.strictEqual(PETS.netRead([9, 0, 0, 0, 0, 0, 0]), null);assert.strictEqual(PETS.netRead('x'), null);
});

test('tattoos and nails: in the look, older looks still read, prices', () => {
  const old = L.DEFAULT.slice(0, 17);assert.deepStrictEqual(L.decode(old), [...L.DEFAULT], 'a look from before has no tattoos');
  const v = L.tattooValue(4, 9), look = [...L.DEFAULT];look[L.F.tatArmR] = v;look[L.F.nails] = 19;
  assert.deepStrictEqual(L.decode(look), look);assert.deepStrictEqual(L.tattoo(v), {design: 4, ink: 9});assert.strictEqual(L.tattoo(0), null);
  assert.strictEqual(L.decode(look).slice(0, 17).length, 17, 'an older game reads the first 17 fields as before');
  const bad = [...look];bad[L.F.tatNeck] = 99999;assert.strictEqual(L.decode(bad)[L.F.tatNeck], 0);
  const place = {id: 'tattoo-n1', area: 'Grünerløkka'}, menu = L.tattooMenu(place);
  assert.strictEqual(L.tattooPrice(menu, 'tatArmR', v, look), 0, 'what you have costs nothing');
  const black = L.tattooPrice(menu, 'tatArmL', L.tattooValue(1, 1), look), red = L.tattooPrice(menu, 'tatArmL', L.tattooValue(1, 9), look), neck = L.tattooPrice(menu, 'tatNeck', L.tattooValue(1, 1), look);
  assert.ok(black > 500 && red > black && neck > black, JSON.stringify({black, red, neck}));
  assert.ok(L.tattooPrice(menu, 'tatArmR', 0, look) > black, 'laser removal costs more');
  const nm = L.nailMenu(place);assert.strictEqual(L.nailPrice(nm, 19, look), 0);assert.ok(L.nailPrice(nm, 9, look) > 100);
  assert.ok(L.INKS.every(i => i > 0 && i < L.CLOTH.length) && L.NAILS.every(i => i > 0 && i < L.CLOTH.length));
  // the avatar draws every design (game-avatars.js TATTOO_ART)
  const av = fs.readFileSync(path.join(ROOT, 'game-avatars.js'), 'utf-8');for (const t of L.TATTOOS.slice(1)) assert.ok(new RegExp(`\\b${t.id}: c => `).test(av), t.id);
});

test('the places: real pet shops, tattoo and nail studios and gyms, placed after all others', () => {
  globalThis.window = globalThis;const PL = require(path.join(ROOT, 'places-data.js')), GP = require(path.join(ROOT, 'game-places.js'));
  const all = GP.decode(PL), kinds = k => all.filter(p => p.kind === k);
  for (const [k, n] of [['pets', 1], ['tattoo', 2], ['nails', 2], ['gym', 2]]) assert.ok(kinds(k).length >= n, k);
  assert.ok(kinds('pets').some(p => /Dyresjappa/.test(p.name)), 'the pet shop at Torshov');
  for (const p of kinds('gym')) {const lay = GP.layout('gym', 12, Math.min(12, p.depth), p.doorA || 6, '', 1);assert.ok(lay.extras.machines.length >= 3, p.name);}
  const ids = all.map(p => p.id);assert.strictEqual(new Set(ids).size, ids.length);
  const dp = require(path.join(ROOT, 'pets-data.js'));assert.ok(dp.parks.length >= 3 && dp.parks.every(p => p[3].length >= 6 && p[3].every(Number.isInteger)));
});

test('the gym games: a good player scores high, a lazy one low, every game ends', () => {
  const G = require(path.join(ROOT, 'game-gym.js'));
  // treadmill: steps at the middle of the band score high; no steps score 0
  const t = new G.TreadGame(30);let side = 'l', acc = 0;
  for (let i = 0; i < 3000 && !t.done; i++) {const [lo, hi] = t.band(), want = (lo + hi) / 2;acc += want * .01;const inp = {};if (acc >= 1) {acc -= 1;inp[side] = true;side = side === 'l' ? 'r' : 'l';}t.tick(.01, inp);}
  assert.ok(t.done && t.score > .7, String(t.score));
  const t0 = new G.TreadGame(30);for (let i = 0; i < 400; i++) t0.tick(.1, {});assert.ok(t0.done && t0.score === 0);
  const tl = new G.TreadGame(30);for (let i = 0; i < 300; i++) tl.tick(.1, {l: true});assert.ok(tl.score === 0, 'the same trigger again is not a step');
  // squats: let go in the middle of the green each time
  const s = new G.SquatGame(8);for (let i = 0; i < 5000 && !s.done; i++) {const [g0, g1] = s.zone();s.tick(.01, {hold: s.wait <= 0 && s.depth < (g0 + g1) / 2});}
  assert.ok(s.done && s.score > .8, String(s.score));
  const s2 = new G.SquatGame(8);for (let i = 0; i < 5000 && !s2.done; i++) s2.tick(.01, {hold: true});assert.ok(s2.done && s2.score < .3, 'always too deep');
  // rowing: press in the green; never pressing ends with 0
  const r = new G.RowGame(15);for (let i = 0; i < 9000 && !r.done; i++) {const [g0, g1] = r.zone();r.tick(.01, {press: r.drive === 0 && r.m >= (g0 + g1) / 2});}
  assert.ok(r.done && r.score > .9, String(r.score));
  const r0 = new G.RowGame(15);for (let i = 0; i < 9000 && !r0.done; i++) r0.tick(.01, {});assert.ok(r0.done && r0.score === 0);
});

test('account progress: strength, stamina and the dog are saved with the account', () => {
  const GP = require(path.join(ROOT, 'game-progress.js'));globalThis.GameFitness = FIT;globalThis.Pets = PETS;
  for (const k of [FIT.KEY, PETS.KEY]) assert.ok(GP.KEYS.includes(k) && typeof GP.RULES[k] === 'function', k);
  const s = FIT.newState();s.str = .4;s.sessions = 3;const m = JSON.parse(GP.RULES[FIT.KEY](FIT.save(s), FIT.save(FIT.newState())));assert.ok(Math.abs(m.str - .4) < 1e-9);
  assert.ok(GP.hasProgress({[FIT.KEY]: FIT.save(s)}) && !GP.hasProgress({[FIT.KEY]: FIT.save(FIT.newState())}));
  assert.ok(GP.hasProgress({[PETS.KEY]: PETS.save({dog: {breed: 0, coat: 0, name: 0, since: 1}})}));
});

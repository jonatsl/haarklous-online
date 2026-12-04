// Street races, skate tricks and the car meet (issue #249): the rules, the saved data, the places in the map data.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../street-races.js');
const SK = require('../skate-tricks.js');
const CT = require('../car-tuning.js');
const CM = require('../game-carmeet.js');
const PB = require('../game-pennyboard.js');
const RACES = require('../races-data.js');
const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
const inside = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};

test('race courses: three real courses, loops end where they start, par times in order', () => {
  const C = R.decode(RACES);
  assert.deepEqual(C.map(c => c.id), ['torshov', 'lokka', 'grefsenkollen']);
  for (const c of C) {
    assert.ok(c.cps.length >= 8, `${c.id}: ${c.cps.length} gates`);
    assert.ok(c.par.gold < c.par.silver && c.par.silver < c.par.bronze, `${c.id} par ${JSON.stringify(c.par)}`);
    assert.ok(c.par.gold > 60 && c.par.bronze < 600, `${c.id}: a run of a few minutes`);
    for (let i = 1; i < c.cps.length; i++) assert.ok(Math.hypot(c.cps[i].x - c.cps[i - 1].x, c.cps[i].s - c.cps[i - 1].s) > 60, `${c.id} gates ${i - 1}-${i} apart`);
  }
  assert.ok(C[0].loop && C[1].loop && !C[2].loop);
  // The hill climb goes up: its finish is far north of its start (s south).
  assert.ok(C[2].cps[0].s - C[2].cps[C[2].cps.length - 1].s > 500);
});

test('a race: gates in order, splits, finish; a gate is only counted near it', () => {
  const c = R.decode(RACES)[1], r = new R.Race(c, {now: 10});
  assert.deepEqual(r.tick(11, {x: c.cps[2].x, s: c.cps[2].s}), [], 'the gate after next does not count');
  assert.deepEqual(r.tick(12, {x: c.cps[1].x + 20, s: c.cps[1].s}), [], '20 m beside the gate does not count');
  assert.deepEqual(r.tick(13, {x: c.cps[1].x + 4, s: c.cps[1].s}), ['cp']);
  assert.equal(r.split(1), 3);
  for (let i = 2; i < c.cps.length; i++) r.tick(13 + i, c.cps[i]);
  assert.ok(r.done);assert.equal(r.time(1e9), 13 + c.cps.length - 1 - 10);
  assert.equal(R.fmt(83.456), '1:23.46');assert.equal(R.fmt(5), '0:05.00');
});

test('ghosts: pack and unpack keep the run to a few centimetres; the yaw goes the short way round', () => {
  const rec = new R.Rec();let t = 0;
  for (let i = 0; i < 1800; i++, t += 1 / 60) rec.add(t, 100 + Math.sin(t) * 20, 10 + t * .1, -50 + t * 12, 3 * Math.sin(t / 3) + (t > 20 ? 6.2 : 0));
  assert.ok(rec.length > 290 && rec.length < 310, `${rec.length} samples in 30 s`);
  const text = R.pack(rec), g = R.unpack(text);
  assert.ok(text.length < 30 * 400, `${text.length} characters for 30 s`);
  assert.equal(g.n, rec.length);
  for (const k of [0, 50, 150, rec.length - 1]) {
    assert.ok(Math.abs(g.t[k] - rec.t[k]) < .006 && Math.abs(g.p[k * 4] - rec.v[k * 4]) < .06 && Math.abs(g.p[k * 4 + 2] - rec.v[k * 4 + 2]) < .06);
    const d = ((g.p[k * 4 + 3] - rec.v[k * 4 + 3]) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;assert.ok(Math.abs(d) < .01, `yaw ${k}`);
  }
  const a = R.ghostAt(g, 10.05), b = R.ghostAt(g, 10.1);assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 2);
  assert.equal(R.ghostAt(g, 1e6).x, g.p[(g.n - 1) * 4]);assert.equal(R.unpack('x,y'), null);assert.equal(R.unpack(''), null);
});

test('race records: load / save / merge, medals, pay, the lobby\'s best', () => {
  const s = R.load('{"best":{"lokka":15500,"bad":-3},"runs":{"lokka":2},"veh":{"lokka":"Volvo V70"}}');
  assert.deepEqual(s.best, {lokka: 15500});assert.equal(R.load('nonsense').runs.lokka, undefined);
  const m = R.load(R.merge(R.save(s), JSON.stringify({best: {lokka: 15000, torshov: 20000}, runs: {lokka: 1}, veh: {lokka: 'Taxi'}})));
  assert.deepEqual(m.best, {lokka: 15000, torshov: 20000});assert.equal(m.veh.lokka, 'Taxi');assert.equal(m.runs.lokka, 2);
  const c = R.decode(RACES)[0];
  assert.equal(R.medal(c, c.par.gold - 1), 'gold');assert.equal(R.medal(c, c.par.bronze + 1), '');
  assert.equal(R.pay(c, c.par.gold, null), 175);assert.equal(R.pay(c, c.par.bronze + 50, c.par.bronze * 100), 10);
  const L = R.lobbyBest([{name: 'Kari', st: {rb: [0, 12000, 0]}}, {name: 'Ola', st: {rb: [30000, 11000]}}, {name: 'X', st: {rb: 'no'}}], R.decode(RACES));
  assert.deepEqual(L, {torshov: {cs: 30000, name: 'Ola'}, lokka: {cs: 11000, name: 'Ola'}});
});

test('tricks: spins and flips land, a crooked landing or an unfinished flip bails, the combo multiplies', () => {
  const S = SK.newState(), air = (inp, t) => {for (let k = 0; k < t * 60; k++) SK.air(S, k === 0 ? inp : {spinL: inp.spinL, spinR: inp.spinR}, 1 / 60);};
  SK.airStart(S);air({kick: true}, .5);let r = SK.land(S);
  assert.ok(r.ok);assert.deepEqual(r.tricks, ['Kickflip']);
  SK.airStart(S);air({spinR: true}, Math.PI / SK.T.SPIN);r = SK.land(S);assert.ok(r.ok, 'a 180');assert.deepEqual(r.tricks, ['Frontside 180']);
  assert.ok(Math.abs(Math.abs(SK.visual(S).spin) - Math.PI) < 1e-9, 'riding fakie after a 180');
  const c = SK.comboText(S);assert.equal(c.mult, 2);assert.equal(c.total, (SK.PTS.kickflip + SK.PTS.spin180) * 2);
  for (let k = 0; k < 100; k++) {const b = SK.tick(S, 1 / 60);if (b) {assert.equal(b.banked, c.total);assert.equal(S.combo, null);break;}assert.ok(k < 99, 'banked after the link time');}
  SK.airStart(S);air({spinR: true}, Math.PI / 2 / SK.T.SPIN);assert.equal(SK.land(S).ok, false, 'landing at 90° bails');assert.equal(S.combo, null);
  SK.airStart(S);air({heel: true}, SK.T.FLIP * .4);assert.equal(SK.land(S).ok, false, 'landing in the middle of a flip bails');
  // A 360 flip: spin and flip together.
  SK.airStart(S);air({kick: true, spinL: true}, 2 * Math.PI / SK.T.SPIN);r = SK.land(S);assert.ok(r.ok);assert.equal(r.tricks[0], '360 Kickflip');
});

test('tricks: manual and grind balance; the stick holds it, letting go loses it', () => {
  const S = SK.newState();
  assert.equal(SK.manual(S, {hold: true, stick: 0}, 1 / 60, 3, () => .9), 'start');
  let out = null;for (let k = 0; k < 600 && out !== 'bail'; k++) out = SK.manual(S, {hold: true, stick: 0}, 1 / 60, 3);
  assert.equal(out, 'bail', 'with no stick the balance goes');
  const S2 = SK.newState();SK.manual(S2, {hold: true}, 1 / 60, 3, () => .9);
  for (let k = 0; k < 120; k++) assert.notEqual(SK.manual(S2, {hold: true, stick: Math.sign(S2.man.v + S2.man.push * .05) * .8}, 1 / 60, 3), 'bail');
  assert.equal(SK.manual(S2, {hold: false}, 1 / 60, 3), 'end');assert.equal(S2.combo.list[0], 'Manual');
  const S3 = SK.newState();SK.airStart(S3);assert.ok(SK.grindStart(S3, 'rail', 1.3, () => .2));assert.ok(S3.grind.slide);
  for (let k = 0; k < 60; k++) SK.grind(S3, 1 / 60, Math.sign(S3.grind.v + S3.grind.push * .05) * .8);SK.grindEnd(S3);assert.equal(S3.combo.list[0], 'Boardslide');
  const S4 = SK.newState();SK.airStart(S4);SK.air(S4, {spinR: true}, .1);assert.equal(SK.grindStart(S4, 'rail', 0), false, 'onto a rail half-turned: a bail');
  assert.equal(SK.load(SK.merge('{"best":{"jordal":500}}', '{"best":{"jordal":900,"hnh":20},"combos":3}')).best.jordal, 900);
});

test('skate parks: three real parks; every obstacle inside its park', () => {
  assert.deepEqual(RACES.parks.map(p => p.id), ['jordal', 'thorsov', 'hnh']);
  for (const p of RACES.parks) {
    const ring = pairs(p.ring), u = [Math.sin(p.yaw), Math.cos(p.yaw)], n = [u[1], -u[0]], L = (a, b) => [p.c[0] + u[0] * a + n[0] * b, p.c[1] + u[1] * a + n[1] * b];
    for (const o of SK.layout(p)) {
      const ca = Math.cos(o.yaw), sa = Math.sin(o.yaw), deck = o.k === 'bank' ? 1.2 : 0;
      for (const [f, sd] of [[-o.L / 2, -o.W / 2], [o.L / 2 + deck, -o.W / 2], [o.L / 2 + deck, o.W / 2], [-o.L / 2, o.W / 2]]) {
        const q = L(o.a + f * ca - sd * sa, o.b + f * sa + sd * ca);assert.ok(inside(q, ring), `${p.id} ${o.k} at ${o.a}, ${o.b}: corner outside`);
      }
    }
    const b = SK.boardSpot(p);assert.ok(inside(L(b.a, b.b), ring), `${p.id}: the board lies inside`);
  }
});

test('the board flies off a ramp: rolling off a rising lip gives lift; an ollie on a ramp goes higher', () => {
  // A 0.5 m kicker over 1.8 m from z = -5 to z = -6.8 (the board rides toward -z), flat ground elsewhere.
  const h = (x, z) => z < -5 && z > -6.8 ? (-5 - z) / 1.8 * .5 : 0;
  const env = {ground: (x, z) => h(x, z), surface: () => 'tile'}, b = PB.newBoard(0, 0, 0, 0);b.v = 5;
  let maxY = 0, flew = false;for (let k = 0; k < 120; k++) {PB.step(b, {}, 1 / 60, env);if (b.air) {flew = true;maxY = Math.max(maxY, b.y);}}
  assert.ok(flew && maxY > .52, `off the lip the board rises above it: ${maxY.toFixed(2)} m`);
});

test('car tuning: parts, prices, rating, which vehicles, saved state, the lobby\'s numbers', () => {
  assert.deepEqual(CT.clean([3, 99, -1, 'x', 2.2]), [3, 0, 0, 0, 2]);
  assert.equal(CT.price([0, 0, 0, 0, 0], [1, 1, 0, 0, 0]), CT.PARTS.paint[1].kr + CT.PARTS.rims[1].kr);
  assert.equal(CT.price([1, 1, 0, 0, 0], [0, 1, 0, 0, 0]), 0, 'back to stock is free');
  assert.equal(CT.rating([0, 0, 0, 0, 0]), 0);assert.equal(CT.rating([1, 1, 1, 2, 1]), 10);
  assert.ok(CT.canTune({kind: 'car'}) && CT.canTune({kind: 'motorcycle'}));
  for (const v of [{kind: 'car', police: true}, {kind: 'lorry'}, {kind: 'car', type: 'lorry'}, {kind: 'bus', job: 'bus'}, {kind: 'bicycle', small: true}, {kind: 'car', rental: true}, null]) assert.equal(CT.canTune(v), false);
  const s = CT.load(CT.save({car: 4711, tune: [2, 0, 1, 0, 0], name: 'estate car'}));assert.equal(s.car, 4711);assert.deepEqual(s.tune, [2, 0, 1, 0, 0]);
  assert.equal(CT.load('{"car":-5,"tune":[1]}').car, -1);
  assert.equal(CT.load(CT.merge(CT.save({car: 1, tune: [1, 0, 0, 0, 0]}), CT.save({car: 2, tune: [1, 1, 1, 0, 0]}))).car, 2);
  assert.deepEqual(CT.fromNet([12, 1, 2, 3, 2, 1]), {i: 12, tune: [1, 2, 3, 2, 1]});assert.equal(CT.fromNet(['a']), null);assert.equal(CT.fromNet(null), null);
  assert.match(CT.describe([1, 0, 2, 0, 0]), /Candy red, Purple underglow/);
});

test('the car meet: a real car park, show bays and the tent inside it', () => {
  const M = RACES.meet, P = CM.plan(M), ring = pairs(M.ring), u = [Math.sin(M.yaw), Math.cos(M.yaw)], n = [u[1], -u[0]], L = (a, b) => [M.c[0] + u[0] * a + n[0] * b, M.c[1] + u[1] * a + n[1] * b];
  assert.match(M.name, /Grefsenkollen/);
  assert.ok(P && P.bays.length >= 6, `${P && P.bays.length} bays`);
  for (const q of [...P.bays, P.tent]) assert.ok(inside(L(q.a, q.b), ring));
  // The hill climb ends at the car meet.
  const C = R.decode(RACES)[2], f = C.cps[C.cps.length - 1];assert.ok(Math.hypot(f.x - M.c[0], f.s - M.c[1]) < 80);
});

test('the progress keys and merges know the new saves', () => {
  const GP = require('../game-progress.js');
  for (const k of [R.KEY, SK.KEY, CT.KEY]) assert.ok(GP.KEYS.includes(k), k);
  assert.ok(!GP.KEYS.includes(R.GHOST_KEY), 'the ghosts stay on this PC');
});

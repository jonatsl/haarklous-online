// Paragliding from Grefsenkollen to Storo (issue #263, idea 30): the flight model (paraglide.js) and the places.
const test = require('node:test');
const assert = require('node:assert/strict');
const PG = require('../paraglide.js');

const flat = (h = 0) => ({ground: () => h, wind: {x: 0, z: 0}, lift: () => 0, blocked: () => false, canopy: () => 0});
function fly(g, env, inp = {}, max = 600, dt = 1 / 30) {
  let ev = null, t = 0;
  while (t < max) {const i = typeof inp === 'function' ? inp(g, t) : inp;ev = g.update(dt, i, env);t += dt;if (ev === 'land' || ev === 'crash') break;}
  return {ev, t};
}
const airborne = (y = 100, yaw = 0) => {const g = new PG.Glider({x: 0, y, z: 0, yaw});g.state = 'fly';g.V = PG.P.trim;return g;};

test('a forgiving school wing: about 9.5 to 1 at trim, more sink on the bar, slower with the brakes', () => {
  const g = airborne(100), r = fly(g, flat());
  const d = Math.hypot(g.pos.x, g.pos.z);assert.equal(r.ev, 'land');assert.ok(d > 850 && d < 1050, `glided ${d.toFixed(0)} m from 100 m`);
  assert.ok(Math.abs(PG.sinkAt(PG.P.trim) - 1.1) < 1e-9 && PG.sinkAt(PG.P.bar) > 2 && PG.sinkAt(PG.P.slow) < 1.4 && PG.sinkAt(5) > PG.sinkAt(PG.P.slow));
  const bar = airborne(100);fly(bar, flat(), {bar: 1}, 3);assert.ok(bar.V > 12, 'the speed bar is faster');
  const brk = airborne(100);fly(brk, flat(), {bl: .7, br: .7}, 3);assert.ok(brk.V < 9, 'both brakes are slower');
});

test('the run: the wing comes up and you take off (even with no wind, after a few seconds); stopping lays it down', () => {
  const g = new PG.Glider({x: 0, y: 50, z: 0, yaw: 0}), slope = {...flat(), ground: (x, z) => 50 + z * .25};
  assert.equal(g.update(.1, {}, slope), null, 'standing: nothing happens');
  assert.ok(g.start());const evs = [];let t = 0;
  while (t < 5 && g.state !== 'fly') {const e = g.update(1 / 30, {}, slope);if (e) evs.push(e);t += 1 / 30;}
  assert.deepEqual(evs, ['inflate', 'takeoff']);assert.ok(t < 4, `took off after ${t.toFixed(1)} s`);assert.ok(g.pos.z < -4, `ran forward (yaw 0 faces -z): ${g.pos.z.toFixed(1)}`);
  const h = new PG.Glider({x: 0, y: 0, z: 0, yaw: 0});h.start();h.update(.3, {}, flat());assert.equal(h.update(.1, {abort: true}, flat()), 'abort');assert.equal(h.state, 'stand');
});

test('turns: weight shift and one brake bank the way you push; a flare before the ground makes it soft', () => {
  const right = airborne(300);fly(right, flat(), {shift: 1}, 4);assert.ok(right.yaw < -.2 && right.pos.x > 5, 'right: the wing turns to the right (east when facing north)');
  const left = airborne(300);fly(left, flat(), {bl: .8}, 4);assert.ok(left.yaw > .2 && left.pos.x < -5, 'the left brake turns left');
  const hard = airborne(20);assert.equal(fly(hard, flat()).ev, 'land');assert.equal(hard.landing, 'hard', 'no flare: too fast over the ground');
  let held = false;const soft = airborne(20);fly(soft, flat(), g => ({flare: held = held || g.agl < 3.5}));assert.equal(soft.landing, 'soft', JSON.stringify(soft.touch));
  const early = airborne(20);fly(early, flat(), g => ({flare: g.agl < 12}));assert.equal(early.landing, 'soft', 'a flare far too early stalls, and that still lands softly');
  // a stalled wing sinks but never falls out of the sky
  const st = airborne(200);fly(st, flat(), {flare: true}, 8);assert.ok(st.vel.y > -3.5 && st.V >= PG.P.stallV - .01, `stall: ${st.vel.y.toFixed(2)} m/s`);
});

test('lift: thermals (stronger in summer sun, leaning with the wind) and the wind up the hill', () => {
  const T = {x: 0, s: 0, r: 40, w: 2.5};
  assert.ok(PG.thermalLift(T, 0, 0, 200, {x: 0, s: 0}, 1) > 2.3, 'strong in the core');
  assert.ok(PG.thermalLift(T, 0, 0, 200, {x: 0, s: 0}, PG.sunPower({season: 'winter', day: 1})) < .7, 'weak in winter');
  assert.ok(PG.thermalLift(T, 90, 0, 200, {x: 0, s: 0}, 1) < 0, 'light sink round it');
  assert.ok(PG.thermalLift(T, 0, 0, 1000, {x: 0, s: 0}, 1) === 0, 'gone high up');
  const down = 5 * 200 / 2.5 / 3;assert.ok(PG.thermalLift(T, down, 0, 200, {x: 5, s: 0}, 1) > 2.3 && PG.thermalLift(T, 0, 0, 200, {x: 5, s: 0}, 1) < .1, 'the column leans downwind');
  assert.ok(PG.sunPower({season: 'summer', day: 1}) > .95 && PG.sunPower({season: 'summer', day: 0}) < .15 && PG.sunPower({season: 'summer', day: 1, overcast: 1}) < .6);
  assert.ok(PG.ridgeLift({x: 6, s: 0}, {x: .3, s: 0}, 20) > 1.5, 'wind blowing up the slope lifts');
  assert.ok(PG.ridgeLift({x: -6, s: 0}, {x: .3, s: 0}, 20) < 0 && PG.ridgeLift({x: -6, s: 0}, {x: .3, s: 0}, 20) >= -1.2, 'gentle sink on the lee side');
  assert.ok(PG.ridgeLift({x: 6, s: 0}, {x: .3, s: 0}, 600) < .1, 'only near the ground');
  // staying up in a thermal for a while
  const g = airborne(150), env = {...flat(), lift: (x, y, z) => PG.thermalLift({x: 0, s: 0, r: 60, w: 3}, x, z, y, {x: 0, s: 0}, 1)};
  g.pos.x = -25;fly(g, env, {shift: 1}, 60);assert.ok(g.pos.y > 150, `circling in the thermal climbs: ${g.pos.y.toFixed(0)} m`);
});

test('a roof or the treetops is a soft crash, never stuck', () => {
  const b = airborne(30), r = fly(b, {...flat(), blocked: (x, y, z) => z < -50 && y < 40});assert.equal(r.ev, 'crash');assert.equal(b.why, 'building');assert.equal(b.state, 'crashed');
  const t = airborne(10), r2 = fly(t, {...flat(), canopy: () => 7});assert.equal(r2.ev, 'crash');assert.equal(t.why, 'trees');assert.equal(t.pos.y, 0, 'put down on the ground');
  assert.equal(t.update(.1, {}, flat()), null, 'after the crash nothing more happens');
});

test('points, what others see and the save', () => {
  assert.deepEqual([0, 7.5, 15, 29, 30, 200].map(PG.score), [100, 56, 25, 0, 0, 0]);
  const g = airborne(100, 1.234);g.bank = -.4;g.inflate = 1;const w = PG.netRead(PG.netPack(g));
  assert.deepEqual(w, {yaw: 1.23, bank: -.4, state: 'fly', inflate: 1});
  assert.equal(PG.netRead('x'), null);assert.equal(PG.netRead([1, 2, 'a', 4]), null);
  assert.deepEqual(PG.load('{"flights": 3, "best": -5, "longest": "x"}'), {v: 1, flights: 3, landings: 0, best: 0, longest: 0, high: 0});
  assert.deepEqual(PG.merge('{"flights":3,"best":80}', {flights: 5, best: 40, longest: 300}), {v: 1, flights: 5, landings: 0, best: 80, longest: 300, high: 0});
});

test('the places: the launch at the Grefsenkollen viewpoint, the landing field open ground on Disenjordet, reachable in still air', () => {
  const M = require('../tools/make-caches.cjs').map();
  assert.ok(Math.hypot(PG.LAUNCH.x - 1308.6, PG.LAUNCH.s + 2245.1) < 6, 'by the viewpoint rock (game-grefsen.js VIEW)');
  assert.ok(Math.hypot(PG.LAUNCH.x - 1514.6, PG.LAUNCH.s + 2310.1) > 150, 'away from the car meet and the hill-climb finish');
  assert.equal(M.Wd.inBuilding([PG.LAUNCH.x, PG.LAUNCH.s], 1), false);
  // the target: no building, road or water within 25 m of the cross
  for (let a = 0; a < 16; a++) for (const r of [0, 12, 25]) {
    const p = [PG.TARGET.x + Math.cos(a / 16 * 2 * Math.PI) * r, PG.TARGET.s + Math.sin(a / 16 * 2 * Math.PI) * r];
    assert.equal(M.check(p, {building: 1, road: 1, water: 1}), '', `the field at ${p.map(v => v.toFixed(0))}`);
  }
  // the way in from Grefsenkollen (north-north-east): no building within 110 m of the cross
  const brg = Math.atan2(PG.LAUNCH.x - PG.TARGET.x, -(PG.LAUNCH.s - PG.TARGET.s));
  for (let da = -.5; da <= .5; da += .1) for (let r = 20; r <= 110; r += 5) {
    const p = [PG.TARGET.x + Math.sin(brg + da) * r, PG.TARGET.s - Math.cos(brg + da) * r];assert.equal(M.Wd.inBuilding(p, 4), false, `a building on the way in at ${p.map(v => v.toFixed(0))}`);
  }
  const d = Math.hypot(PG.TARGET.x - PG.LAUNCH.x, PG.TARGET.s - PG.LAUNCH.s);
  assert.ok(d / 230 < PG.P.trim / PG.P.sinkTrim, `${d.toFixed(0)} m with about 230 m to lose: within the glide`);
  for (const t of PG.THERMALS) assert.ok(t.r >= 30 && t.w > 1 && t.w < 3 && t.name, t.name);
});

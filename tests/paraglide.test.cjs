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

// Issue #302: every take-off ended in "you flew into a roof": the young spruces under the Grefsenkollen rock stood in the first
// metres of the flight (and a boulder on the launch mat). The real ground, trees and houses of the Grefsenkollen patch: the run
// and the first seconds in the air stay in the cleared lane and hit nothing: straight out or on the speed bar in calm air and
// in a breeze up to 4 m/s from any side; a gentle turn (weight shift) at once in calm air. (A hard turn on the brakes at once,
// or a turn into a breeze, can still meet the real forest beside the lane: the soft crash in the trees, as it should be.)
// Nothing the game builds stands in the lane, and the young spruces of before (no lane) are hit.
test('the take-off at Grefsenkollen is clear: the real ground, trees and houses (issue #302)', () => {
  const fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..');
  global.window = globalThis;if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const f of [...html.matchAll(/<script src="([^"]+-data\.js)"><\/script>/g)].map(m => m[1])) {const src = fs.readFileSync(path.join(root, f), 'utf8');if (/window\.(DISTRICTS|GREFSEN)\b/.test(src)) require(path.join(root, f));}
  const District = require(path.join(root, 'district.js')), GG = require(path.join(root, 'game-grefsen.js'));
  const g = window.DISTRICTS.map(District.decode).find(d => d.name === 'grefsen'), L = PG.LAUNCH, lane = GG.LAUNCH_LANE;
  assert.deepEqual([lane.x, lane.s, lane.heading], [L.x, L.s, L.heading], 'the lane starts at the launch and points the same way');
  // The flight in the local frame (x east, s south): the glider's z is s; yaw 0 faces -s (north), so the heading h is yaw -h.
  const ground = (x, s) => District.height(g, x, s);
  const young = GG.youngSpruces(), oldYoung = GG.youngSpruces(() => false, [], false), rocks = GG.boulders();
  // The forest's spruces near the launch with the height the game gives them (cut down in the photo's view, none in the lane).
  const F = GG.forest(window.GREFSEN.forest), V = GG.VIEW, eye = ground(V.x, V.s) + 2.8, forest = [];
  for (let j = 0; j < F.ns; j++) for (let i = 0; i < F.nx; i++) for (const t of GG.cellTrees(F, i, j)) {
    if (Math.hypot(t.x - L.x, t.s - L.s) > 160) continue;const h = GG.treeHeight(t, ground(t.x, t.s), eye);if (h) forest.push({x: t.x, s: t.s, h});
  }
  // (a trunk: r 0.25 m, from the ground to its top; the glider's band is 0.2–1.6 m over its feet, the world radius 0.18 m)
  const hitTree = (list, x, s, y) => list.find(t => {const gy = ground(t.x, t.s);return Math.hypot(x - t.x, s - t.s) < .25 + .18 && y + .2 < gy + t.h && y + 1.6 > gy - .3;});
  const houses = g.buildings.filter(b => b.ring.some(p => Math.hypot(p[0] - L.x, p[1] - L.s) < 250));
  const inRing = (x, s, r) => {let c = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const a = r[i], b = r[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
  function takeOff(wind, inp, list) {
    const G = new PG.Glider({x: L.x, y: ground(L.x, L.s), z: L.s, yaw: -L.heading * Math.PI / 180});
    const env = {ground: (x, z) => ground(x, z), wind, lift: () => 0, blocked: () => false, canopy: () => 0};
    G.start();let t = 0, t0 = 0, hit = null, out = null, low = 0;
    while (t < 20 && !hit) {
      const ev = G.update(1 / 30, G.state === 'fly' && G.t - t0 < 2 ? inp : {}, env);t += 1 / 30;if (G.state !== 'fly') t0 = G.t;
      if (ev === 'land' || ev === 'crash') {hit = `${ev} after ${t.toFixed(1)} s`;break;}
      if (G.agl > 30) break;
      low++;const x = G.pos.x, s = G.pos.z;
      if (!out && G.agl < 6 && !GG.inLaunchLane(x, s, -1)) out = `left the lane at ${Math.hypot(x - L.x, s - L.s).toFixed(0)} m, ${G.agl.toFixed(1)} m up`;
      const tr = hitTree(list, x, s, G.pos.y);if (tr) hit = `a ${tr.h.toFixed(1)} m spruce ${Math.hypot(x - L.x, s - L.s).toFixed(1)} m out`;
      if (G.state === 'fly' && houses.some(b => inRing(x, s, b.ring) && G.pos.y < ground(x, s) + (b.h || 9) + 1)) hit = 'a house';
    }
    return {hit, out, low, state: G.state};
  }
  const winds = [{x: 0, z: 0}];for (let k = 0; k < 8; k++) {const a = k * Math.PI / 4;winds.push({x: Math.sin(a) * 4, z: Math.cos(a) * 4}, {x: Math.sin(a) * 2, z: Math.cos(a) * 2});}
  // (a turn or the speed bar in the first 2 s in the air, then straight on)
  const calm = winds[0], cases = [...winds.flatMap(w => [[w, {}], [w, {bar: 1}]]), [calm, {shift: 1}], [calm, {shift: -1}]];
  for (const [wind, inp] of cases) {
    const r = takeOff(wind, inp, [...young, ...forest, ...rocks.map(b => ({x: b.x, s: b.s, h: b.sz}))]);
    const what = `wind ${JSON.stringify(wind)}, ${JSON.stringify(inp)}`;
    assert.equal(r.hit, null, `${what}: ${r.hit}`);assert.equal(r.out, null, `${what}: ${r.out}`);assert.ok(r.low > 30, `${what}: the run and the take-off were looked at`);
  }
  // Nothing the game builds stands in the lane (the young spruces, the boulders; forest trees: keep() leaves the lane out).
  assert.ok(forest.length > 100, `${forest.length} spruces near the launch`);
  assert.ok(young.length > 80 && !young.some(t => GG.inLaunchLane(t.x, t.s, .5)), 'no young spruce in the lane');
  assert.ok(!rocks.some(b => GG.inLaunchLane(b.x, b.s, b.sz)), 'no boulder in the lane');
  // Before the fix (no lane), a straight take-off in calm air ran into a young spruce.
  assert.match(takeOff({x: 0, z: 0}, {}, oldYoung).hit || '', /spruce/, 'the old trees stood in the way');
});

test('a crash says what you hit: a roof, or the trees (issue #302)', () => {
  for (const [said, why] of [[true, 'building'], ['building', 'building'], ['trees', 'trees']]) {
    const g = airborne(30), r = fly(g, {...flat(), blocked: () => said}, {}, 2);
    assert.equal(r.ev, 'crash');assert.equal(g.why, why);
  }
});

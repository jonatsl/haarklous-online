// Fornebu, the old airport (issue #250): the drag strip on the old runway's line, the stunt ground, the drift school
// (fornebu-sport.js). The places against the map data, the light tree, the timing, the drift score, the stunts, saves.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
const F = require(path.join(ROOT, 'fornebu-sport.js'));
const DR = require(path.join(ROOT, 'game-drift.js'));

// ---------- The map data (west + fjord) round Fornebu ----------
let MAP = null;
function map() {
  if (MAP) return MAP;
  for (const f of ['west-data.js', 'fjord-data.js']) require(path.join(ROOT, f));
  const MR = require(path.join(ROOT, 'map-regions.js')), WT = require(path.join(ROOT, 'west-tiles.js'));
  MR.joinAll(window);
  const W = window.WEST, box = [-9300, 3700, -8500, 4800], blds = [], trees = [], wet = [], areas = [], hts = [];
  W.tiles.forEach(t => {
    if (t.x1 < box[0] || t.x0 > box[2] || t.s1 < box[1] || t.s0 > box[3]) return;
    const d = WT.decode(W, t);d.trees = d.trees.concat(WT.seedTrees(d));
    blds.push(...d.buildings.map(b => b.ring));trees.push(...d.trees);areas.push(...d.areas);
    wet.push(...d.areas.filter(a => a.k === 'water').map(a => a.o), ...d.sea);hts.push({t, g: WT.heights(t, W.step)});
  });
  const near = (x, s, ring, m) => {for (let i = 0; i < ring.length; i++) {const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], ds = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (s - a[1]) * ds) / (dx * dx + ds * ds || 1)));if (Math.hypot(x - a[0] - k * dx, s - a[1] - k * ds) < m) return true;}return false;};
  const free = (x, s, m = 1) => !blds.some(r => F.inRing(x, s, r) || near(x, s, r, m)) && !trees.some(q => Math.hypot(q.x - x, q.s - s) < m) && !wet.some(o => WT.inFlat(x, s, o));
  const height = (x, s) => {const h = hts.find(e => x >= e.t.x0 && x < e.t.x1 && s >= e.t.s0 && s < e.t.s1);return h ? WT.heightOn(h.g, x, s) : NaN;};
  MAP = {W, WT, free, height, areas, spots: W.spots || []};
  return MAP;
}

test('the drag strip lies on the old runway line, free and nearly flat', () => {
  const M = map(), S = F.STRIP;
  // The preserved touchdown zone (OSM historic=runway) and the runway's bearing 58° (06/24).
  const tdz = M.spots.find(p => /touchdown/i.test(p.name));assert.ok(tdz, 'the touchdown zone is in the map data');
  const q = F.fw(S.F, tdz.x, tdz.s);assert.ok(Math.abs(q.w) < 16, `strip within 16 m of the runway line (${q.w.toFixed(1)})`);
  assert.ok(Math.abs(Math.atan2(S.F.d[0], -S.F.d[1]) * 180 / Math.PI - 58) < 1, 'bearing 58°');
  // Every metre of the strip and 6 m to each side: no building, tree or water within 1 m.
  let bad = 0;for (let f = 0; f <= S.len; f += 2) for (let w = -S.half; w <= S.half; w += 1.5) {const [x, s] = F.at(S.F, f, w);if (!M.free(x, s, 1)) bad++;}
  assert.equal(bad, 0, 'the strip is free');
  // From the start line to 30 m past the finish the ground changes less than 4 m.
  const hs = [];for (let f = S.start; f <= S.finish + 30; f += 4) {const [x, s] = F.at(S.F, f, 0);hs.push(M.height(x, s));}
  assert.ok(Math.max(...hs) - Math.min(...hs) < 4, `flat enough (${(Math.max(...hs) - Math.min(...hs)).toFixed(1)} m)`);
  assert.ok(S.finish < S.len - 120, 'room to stop after the finish');
  // In Nansenparken (the park's box on the map).
  const [mx, ms] = F.at(S.F, S.finish / 2, 0);assert.ok(mx > -9355 && mx < -8435 && ms > 4078 && ms < 4781);
});

test('the drift school is on the gravel car park, the stunt ground on free ground', () => {
  const M = map();
  const lot = M.spots.find(p => p.name === 'Telenor Arena grusplass');assert.ok(lot);assert.ok(F.inRing(lot.x, lot.s, F.LOT), 'the named car park is the lot');
  // Every lesson's zones lie inside the lot (3 m in), on free ground.
  const inLot = (x, s) => F.inRing(x, s, F.LOT);
  for (const L of F.LESSONS) for (const z of L.zones) for (let a = 0; a < 6.28; a += .2) {
    const x = z.c[0] + Math.cos(a) * (z.r1 + 3), s = z.c[1] + Math.sin(a) * (z.r1 + 3);
    assert.ok(inLot(x, s), `${L.id} zone in the lot`);assert.ok(M.free(x, s, .8), `${L.id} free at ${x.toFixed(0)}, ${s.toFixed(0)}`);
  }
  for (const k of [F.SCHOOL.sign, F.SCHOOL.exam]) assert.ok(inLot(k[0], k[1]));
  // The zones of different lessons do not overlap.
  const Z = F.LESSONS.filter(L => !L.exam).flatMap(L => L.zones.map(z => ({...z, id: L.id})));
  for (const a of Z) for (const b of Z) if (a.id !== b.id) assert.ok(Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) > a.r1 + b.r1, `${a.id} and ${b.id} apart`);
  // The stunt ground: the ramps, the jump's run-up and landing, the gymkhana course.
  const check = (Fr, f0, f1, w0, w1, what) => {for (let f = f0; f <= f1; f += 2) for (let w = w0; w <= w1; w += 2) {const [x, s] = F.at(Fr, f, w);assert.ok(M.free(x, s, .8), `${what} free at ${x.toFixed(0)}, ${s.toFixed(0)}`);}};
  check(F.JUMP.F, -F.JUMP.approach, F.JUMP.land, -4, 4, 'jump');
  for (const r of F.RAMPS) check(r.F, r.prof[0][0] - 2, r.prof[r.prof.length - 1][0] + 2, -r.W / 2, r.W / 2, r.id);
  check(F.GYM.F, -8, F.GYM.turn + 4, -14, 6, 'gymkhana');
  // The landing is lower than the lip (the pit), the gymkhana nearly flat.
  const [lx, ls] = F.at(F.JUMP.F, 0, 0), [px, ps] = F.at(F.JUMP.F, 40, 0);assert.ok(M.height(lx, ls) - M.height(px, ps) > 1, 'the jump lands in the pit');
  const g = [];for (let f = -6; f <= 80; f += 4) for (const w of [-12, 0, 5]) {const [x, s] = F.at(F.GYM.F, f, w);g.push(M.height(x, s));}
  assert.ok(Math.max(...g) - Math.min(...g) < 1.6, 'the gymkhana is nearly flat');
});

test('parked vehicles are kept off the lot, the strip and the stunt ground', () => {
  assert.ok(F.keepClear(-8720, 3900));assert.ok(F.keepClear(...F.at(F.STRIP.F, 300, 4)));assert.ok(F.keepClear(...F.at(F.JUMP.F, 30, 0)));
  assert.ok(F.keepClear(...F.at(F.GYM.F, 40, -10)));assert.ok(!F.keepClear(-8400, 3600));assert.ok(!F.keepClear(...F.at(F.STRIP.F, 300, 14)));
});

test('the light tree: pre-stage, stage, three ambers 0.5 s apart, green; a red light for a jump start', () => {
  assert.deepEqual(F.stage(-2), {pre: false, stage: false, out: false});
  assert.deepEqual(F.stage(-1), {pre: true, stage: false, out: false});
  assert.deepEqual(F.stage(-.2), {pre: true, stage: true, out: false});
  assert.equal(F.stage(.8).out, true);
  // Alone: green 1 s after staging + 1.5 s of ambers.
  assert.equal(F.schedule({armed: true, staged: true, since: 100}, null), 102.5);
  // Two lanes: wait for the other lane; then from the later of the two.
  assert.equal(F.schedule({armed: true, staged: true, since: 100}, {armed: true, staged: false}), null);
  assert.equal(F.schedule({armed: true, staged: true, since: 100}, {armed: true, staged: true, since: 103}), 105.5);
  assert.equal(F.schedule({armed: true, staged: false, since: 0}, null), null);
  const lane = {pre: true, stage: true, moved: null, foul: false}, B = F.B, g = 102.5;
  assert.equal(F.bulbs(100, null, lane), B.PRE | B.STAGE);
  assert.equal(F.bulbs(101.1, g, lane), B.PRE | B.STAGE | B.A1);
  assert.equal(F.bulbs(101.6, g, lane), B.PRE | B.STAGE | B.A2);
  assert.equal(F.bulbs(102.1, g, lane), B.PRE | B.STAGE | B.A3);
  assert.equal(F.bulbs(102.5, g, lane), B.PRE | B.STAGE | B.GREEN);
  assert.equal(F.bulbs(103.2, g, {...lane, moved: 102.7}) & B.GREEN, B.GREEN);
  assert.equal(F.bulbs(103.2, g, {...lane, moved: 102.7}) & (B.PRE | B.STAGE), 0, 'stage lights go out when the car leaves');
  // Moving before green: red, no green.
  const early = {...lane, moved: 102.2, foul: true};
  assert.equal(F.bulbs(102.3, g, early) & B.RED, B.RED);assert.equal(F.bulbs(103, g, early) & B.GREEN, 0);
});

// A car with the game's own longitudinal model (game-drift.js oldStep: every car accelerates the same way).
function quarter(green, leaveAt, dt = 1 / 60) {
  const car = {speed: 0, yaw: 0, steerAngle: 0}, run = new F.DragRun(green);let d = -.2, t = green - 2;
  const ev = [];while (t < green + 40 && !run.done) {
    const thr = t >= leaveAt ? 1 : 0;DR.oldStep(car, {throttle: thr, brake: 0, steer: 0}, dt);d += car.speed * dt;t += dt;ev.push(...run.update(t, d));
  }
  return {run, ev, speed: car.speed};
}
test('drag timing: reaction time, 60 ft, 1/8 and 1/4 mile, end speed', () => {
  const {run, ev, speed} = quarter(10, 10.25);
  const r = run.result();
  assert.deepEqual(ev, ['go', '60', '8', '4', 'done']);
  assert.ok(r.rt > .38 && r.rt < .44, `rt ${r.rt} (0.25 s and 5 cm of rolling)`);assert.equal(r.foul, false);
  assert.ok(r.et60 > 2 && r.et60 < 4, `60 ft ${r.et60}`);assert.ok(r.et8 > r.et60 && r.et4 > r.et8);
  assert.ok(r.et4 > 12 && r.et4 < 25, `quarter mile ${r.et4}`);
  assert.ok(Math.abs(r.kmh - speed * 3.6) < 6, `end speed ${r.kmh} vs ${(speed * 3.6).toFixed(1)}`);
  // The timing does not depend on the frame rate (crossings are interpolated).
  const slow = quarter(10, 10.25, 1 / 20).run.result();assert.ok(Math.abs(slow.et4 - r.et4) < .08, `${slow.et4} vs ${r.et4}`);
  // A jump start: red light, negative reaction time.
  const j = quarter(10, 9.8).run.result();assert.equal(j.foul, true);assert.ok(j.rt < 0);
  // The winner: reaction + ET; a red light loses.
  assert.equal(F.winner({rt: .3, et4: 15, foul: false}, {rt: .6, et4: 14.8, foul: false}), 0);
  assert.equal(F.winner({rt: .3, et4: 15, foul: false}, {rt: .1, et4: 14.7, foul: false}), 1);
  assert.equal(F.winner({rt: -.1, et4: 14, foul: true}, {rt: .5, et4: 16, foul: false}), 1);
  // The ghost: distances every 0.1 s, packed small.
  const g = [0, 0, .1, .5, 1.2, 2.4];const back = F.unpackGhost(F.packGhost(g));
  for (let i = 0; i < g.length; i++) assert.ok(Math.abs(back[i] - g[i]) < .006);
  assert.ok(Math.abs(F.ghostD(back, .25) - .3) < .01);
});

// A driver bot that slides round a cone with the game's drift model (handbrake to start, then throttle and steering).
function donutBot(lesson, seconds) {
  const c = lesson.zones[0].c, car = {speed: 0, yaw: 0, steerAngle: 0, slip: 0, airborne: false, drift: DR.PROFILES.hatch};
  // Start 9 m west of the cone, heading north (world = local here: -z = north = -s).
  let x = c[0] - 9, s = c[1] + 10;// (a hatchback, throttle held to 25 km/h then 0.6)car.yaw = 0;
  const J = new F.DriftJudge(lesson), dt = 1 / 60;let t = 0;
  while (!J.done && t < seconds + 1) {
    const dx = c[0] - x, ds = c[1] - s, dist = Math.hypot(dx, ds), fx = -Math.sin(car.yaw - car.slip), fs = -Math.cos(car.yaw - car.slip);
    // steer to keep the cone on the right at about 8 m (clockwise round it)
    const side = fx * ds - fs * dx;// > 0: the cone is to the right
    let steer = side > 0 ? .9 : -.9;if (dist > 11) steer = Math.sign(side) * 1;if (dist < 6) steer = -Math.sign(side) * .3;
    const inp = {throttle: car.speed < 7 ? 1 : .6, brake: 0, steer, handbrake: Math.abs(car.slip) < .25 && car.speed > 7};
    DR.step(car, inp, dt, 1);x += -Math.sin(car.yaw - car.slip) * car.speed * dt;s += -Math.cos(car.yaw - car.slip) * car.speed * dt;t += dt;
    J.update(dt, {x, s, slip: car.slip, speed: car.speed, airborne: false, hx: -Math.sin(car.yaw), hs: -Math.cos(car.yaw), hl: 2.1, hw: .9});
  }
  return J;
}
test('drift school: angle × speed × time in the zone, clips, transitions, cones, medals', () => {
  const L1 = F.LESSONS[0];
  // A straight car scores nothing; a sliding car outside the zone nothing either.
  const J0 = new F.DriftJudge(L1);J0.update(1, {x: L1.zones[0].c[0] + 8, s: L1.zones[0].c[1], slip: 0, speed: 10});assert.equal(J0.score, 0);
  J0.update(1, {x: L1.zones[0].c[0] + 40, s: L1.zones[0].c[1], slip: .5, speed: 10});assert.equal(J0.score, 0);
  // 30° at 36 km/h for one second in the zone: 30 × 36 × 0.15 = 162 points.
  const J1 = new F.DriftJudge(L1);J1.update(1, {x: L1.zones[0].c[0] + 8, s: L1.zones[0].c[1], slip: 30 / 57.2958, speed: 10, hx: 0, hs: -1});
  assert.ok(Math.abs(J1.score - 162) < .5, `${J1.score}`);
  // Hitting the cone costs 100.
  const J2 = new F.DriftJudge(L1);J2.score = 500;J2.update(.01, {x: L1.zones[0].c[0], s: L1.zones[0].c[1] + 1, slip: 0, speed: 3, hx: 0, hs: -1, hl: 2.1, hw: .9});assert.equal(J2.score, 400);
  // Transitions (lesson 4): the slide changes side within 2 s in a zone; a clip while sliding.
  const L4 = F.LESSONS[3], c = L4.zones[0].c, J4 = new F.DriftJudge(L4);
  J4.update(.1, {x: c[0] + 4, s: c[1], slip: .4, speed: 9, hx: 0, hs: -1});J4.update(.1, {x: c[0] + 4.5, s: c[1], slip: -.4, speed: 9, hx: 0, hs: -1});
  assert.ok(J4.score > 200 + 120, `transition + clip: ${J4.score}`);
  // Time runs out.
  const J5 = new F.DriftJudge(L1);J5.update(L1.time + .1, {x: 0, s: 0, slip: 0, speed: 0});assert.equal(J5.done, true);
  // A bot holding a slide round the cone reaches a medal: the lesson can be done with the game's car.
  const bot = donutBot(L1, L1.time);
  assert.ok(bot.score >= L1.medal[0], `bot ${Math.round(bot.score)} points, bronze is ${L1.medal[0]}`);
  assert.equal(F.medal(L1, L1.medal[1]), 'silver');assert.equal(F.medal(L1, 10), '');
  // The exam: silver and 250 in every area.
  const ex = F.LESSONS[4];assert.ok(ex.exam);const fake = {score: ex.medal[1], areas: [300, 300, 300, 300]};assert.ok(F.passed(ex, fake));
  assert.ok(!F.passed(ex, {score: ex.medal[1], areas: [300, 300, 300, 100]}));
});

test('stunt ground: ramp heights, the long jump meter, the gymkhana run', () => {
  const k = F.RAMPS[0];assert.equal(F.rampH(k, 0), 1.4);assert.equal(F.rampH(k, -7), 0);assert.equal(F.rampH(k, 2), null);
  const [x, s] = F.at(k.F, -3, .5);const r = F.rampAt(x, s);assert.equal(r.ramp.id, 'kicker');assert.ok(r.h > 0 && r.h < 1.4);
  assert.equal(F.rampAt(...F.at(k.F, -3, 3)), null);
  // A vehicle leaves the lip at speed, flies, lands 27.5 m on.
  const J = new F.JumpMeter(), P = f => {const [a, b] = F.at(F.JUMP.F, f, 0);return {x: a, s: b};};
  assert.equal(J.update(0, P(-1), false, 20), null);assert.equal(J.update(.05, P(.2), false, 20), null);
  assert.equal(J.update(.1, P(1.5), true, 20), null);const res = J.update(1.4, P(27.5), false, 20);assert.ok(res && Math.abs(res.dist - 27.5) < .01);
  // Driving past without a jump measures nothing.
  const J2 = new F.JumpMeter();J2.update(0, P(-1), false, 10);J2.update(.1, P(.5), false, 10);assert.equal(J2.update(1, P(9), false, 10), null);
  // The gymkhana: through the gate, the slalom on alternate sides, round the turn cone, stop in the box.
  const G = new F.GymRun(), at = (f, w) => {const [a, b] = F.at(F.GYM.F, f, w);return {x: a, s: b, hx: F.GYM.F.d[0], hs: F.GYM.F.d[1], hl: 2.1, hw: .9, speed: 8};};
  const ev = [], dt = .1;let t = 0;
  const drive = (f, w, speed = 8) => {t += dt;ev.push(...G.update(dt, {...at(f, w), speed}));};
  drive(-2, 0);drive(1, 0);
  for (let i = 0; i < F.GYM.slalom.length; i++) {const f = F.GYM.slalom[i];drive(f - 1, i % 2 ? -3 : 3);drive(f + 1, i % 2 ? -3 : 3);}
  drive(F.GYM.turn + 3, 3);drive(40, -10);drive(8, -10, 0);drive(8, -10, 0);drive(8, -10, 0);drive(8, -10, 0);
  assert.ok(ev.includes('go') && ev.includes('turn') && ev.includes('done'), ev.join(','));assert.equal(G.pen, 0, 'a clean run');
  // A wrong side costs 5 s, a cone 2 s.
  const G2 = new F.GymRun();G2.update(.1, {...at(-1, 0)});G2.update(.1, {...at(1, 0)});G2.update(.1, {...at(11, -3)});G2.update(.1, {...at(13, -3)});assert.equal(G2.pen, 5);
  G2.update(.1, {...at(24, 0)});assert.equal(G2.pen, 7);
  assert.equal(F.gymMedal(F.GYM.par.gold), 'gold');
});

test('saves, merges, the lobby\'s best, pay', () => {
  const a = F.save({...F.load('{}'), drag: {et: 15200, rt: 310, kmh: 118, runs: 3, veh: 'Volvo'}, jump: {best: 2750, n: 2}, gym: {best: 3100, runs: 1}, drift: {l1: 2000, l2: 0, l3: 0, l4: 0, exam: 0}});
  const b = F.save({...F.load('{}'), drag: {et: 14900, rt: 420, kmh: 121, runs: 1, veh: 'Tesla'}, jump: {best: 1500, n: 5}, gym: {best: 0, runs: 0}, drift: {l1: 1500, l2: 900, l3: 0, l4: 0, exam: 0}, dip: 1});
  const m = F.load(F.merge(a, b));
  assert.equal(m.drag.et, 14900);assert.equal(m.drag.veh, 'Tesla');assert.equal(m.drag.runs, 3);assert.equal(m.jump.best, 2750);assert.equal(m.jump.n, 5);
  assert.equal(m.gym.best, 3100);assert.equal(m.drift.l1, 2000);assert.equal(m.drift.l2, 900);assert.equal(m.dip, 1);
  assert.ok(F.hasProgress(a));assert.ok(!F.hasProgress('{}'));assert.deepEqual(F.load('garbage').drift.l1, 0);
  assert.deepEqual(F.netBest(m), [14900, 2750, 3100, 0, 2000, 900, 0, 0]);
  const L = F.lobbyBest([{name: 'Ola', st: {fz: [15000, 3000, 0, 0, 100, 0, 0, 0]}}, {name: 'Kari', st: {fz: [14000, 2000, 2900, 0, 0, 0, 0, 0]}}, {name: 'Old', st: {}}]);
  assert.deepEqual(L[0], {v: 14000, name: 'Kari'});assert.deepEqual(L[1], {v: 3000, name: 'Ola'});assert.deepEqual(L[2], {v: 2900, name: 'Kari'});assert.equal(L[3], null);
  assert.equal(F.payDrag({rt: .3, et4: 15, foul: false}, 0, false), 50);assert.equal(F.payDrag({rt: -.1, et4: 15, foul: true}, 0, true), 0);
  assert.equal(F.payJump(10, 0), 0);assert.equal(F.payJump(30.2, 0), 50);assert.equal(F.payLesson(F.LESSONS[0], 5000, 0), 120);
});
test('the controls guide has the Fornebu line inside a section, and the △ use for vehicles', () => {
  const C = require(path.join(ROOT, 'controls-data.js')), G = C.GUIDE;
  assert.ok(G.every(s => s && Array.isArray(s.items) && s.items.every(i => Array.isArray(i) && typeof i[0] === 'string' && typeof i[1] === 'string')));
  assert.ok(G.some(s => s.items.some(i => i[0] === 'Fornebu, the old airport' && /drag strip/i.test(i[1]) && /drift/.test(i[1]))));
  assert.match(JSON.stringify(C), /Fornebu: take a drag lane/);
});
test('moving traffic keeps out: no main street crosses the places, and the keepOut boxes take lanes and pavements off a run', () => {
  const TR = require(path.join(ROOT, 'traffic.js')), B = F.trafficBoxes(), inB = (x, s) => B.some(r => x >= r.x0 && x <= r.x1 && s >= r.s0 && s <= r.s1);
  assert.ok(B.length > 10 && B.every(r => r.x0 < r.x1 && r.s0 < r.s1));
  // the boxes cover the strip's middle line, the drift school, the jump's lip and landing, the gymkhana
  for (let f = 0; f <= F.STRIP.len; f += 10) assert.ok(inB(...F.at(F.STRIP.F, f, 0)), `strip f ${f}`);
  assert.ok(inB(...F.SCHOOL.centre) && inB(...F.at(F.JUMP.F, 0, 0)) && inB(...F.at(F.JUMP.F, 40, 0)) && inB(...F.at(F.GYM.F, 40, 0)));
  // the real main streets round Fornebu: none runs through a place, and none has a point in a box (so Forneburingen keeps its cars)
  const {W, WT} = map(), main = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/, roads = [];
  for (const t of W.tiles) if (!(t.x1 < -9400 || t.x0 > -8400 || t.s1 < 3600 || t.s0 > 4900)) roads.push(...WT.decode(W, t).roads.filter(r => main.test(r.k)));
  assert.ok(roads.length > 5);
  for (const r of roads) {
    const p = r.p;for (let i = 0; i < p.length; i += 2) assert.ok(!inB(p[i], p[i + 1]), `${r.n} has a point in a box`);
    // (the centre line and the pavements: up to 6.5 m to each side)
    for (let i = 0; i + 3 < p.length; i += 2) {const dx = p[i + 2] - p[i], ds = p[i + 3] - p[i + 1], L = Math.hypot(dx, ds), n = Math.ceil(L / 2);for (let k = 0; k <= n; k++) for (const o of [-6.5, 0, 6.5]) assert.ok(!F.keepClear(p[i] + dx * k / n - ds / L * o, p[i + 1] + ds * k / n + dx / L * o), `${r.n} (or its pavement) runs through a place`);}
  }
  // a made-up street across the strip: with the boxes its lanes and pavements are out, without them they are in use
  const [a0, a1] = F.at(F.STRIP.F, 200, -60), [m0, m1] = F.at(F.STRIP.F, 200, 0), [b0, b1] = F.at(F.STRIP.F, 200, 60);
  const ways = [{k: 'tertiary', w: 8, p: [a0, a1, m0, m1, b0, b1], src: 0}];
  const off = TR.build(ways, {keepOut: B}), on = TR.build(ways);
  assert.ok(off.lanes.length && off.lanes.every(l => l.out) && off.walks.every(w => w.out));
  assert.ok(on.lanes.every(l => !l.out) && on.walks.some(w => !w.out));
});

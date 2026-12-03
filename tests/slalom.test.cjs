/* Skiing and slalom in Grefsenkleiva (issue #194): the pure parts in ski-slope.js (physics, courses, the clock, records),
 * on a made-up plane and on the real terrain of the Grefsenkollen patch. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = globalThis;
if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const f of [...html.matchAll(/<script src="([^"]+-data\.js)"><\/script>/g)].map(m => m[1])) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');if (/window\.(DISTRICTS|GREFSEN)\b/.test(src)) require(path.join(root, f));
}
const District = require(path.join(root, 'district.js')), SS = require(path.join(root, 'ski-slope.js')), Progress = require(path.join(root, 'game-progress.js'));
const Badges = require(path.join(root, 'game-badges.js'));
const grefsen = District.decode(window.DISTRICTS.find(d => d.name === 'grefsen'));
const real = {h: (x, s) => District.height(grefsen, x, s), mu: () => .05, hit: () => false};
const piste = name => window.GREFSEN.pistes.find(p => p.name === name), rings = grefsen.buildings.map(b => b.ring);
// the courses as the game makes them: the finish 45 m before the first building on the run-out
const courseOf = (name, kind) => {const P = piste(name);return SS.course(P, kind, {clear: SS.clearUntil(SS.line(P.p), P.w, rings)});};

// A plane falling to the south (s grows downhill) at `deg` degrees, with optional bumps and trees.
const plane = (deg, extra = {}) => ({h: (x, s) => -Math.tan(deg * Math.PI / 180) * s + (extra.bump ? extra.bump(x, s) : 0), mu: () => .05, hit: extra.hit || (() => false)});
const DOWN = Math.PI;// facing south = downhill
function sim(S, env, secs, inp = {}, each) {
  const ev = [];for (let t = 0; t < secs; t += 1 / 120) {const i = typeof inp === 'function' ? inp(S, t) : inp;ev.push(...SS.step(S, 1 / 120, {steer: 0, tuck: 0, brake: 0, push: 0, ...i}, env));if (each) each(S, t);}
  return ev;
}
const start = (env, yaw = DOWN) => {const S = SS.skier({x: 0, s: 0, yaw});S.y = env.h(0, 0);return S;};

test('a piste line: at() follows the points, project() gives metres along and to the right', () => {
  const L = SS.line([0, 0, 0, 100, 100, 100]);
  assert.ok(Math.abs(L.L - 200) < 2, `length ${L.L}`);
  const p = L.at(50);assert.ok(Math.abs(p.x) < .5 && Math.abs(p.s - 50) < .5);
  // heading south along s: the right is west (-x)
  const q = L.project(-3, 40, 30);assert.ok(Math.abs(q.a - 40) < 1, `a ${q.a}`);assert.ok(Math.abs(q.o - 3) < .3, `o ${q.o}`);
});

test('downhill: you speed up, a tuck is faster, and the speed levels off (air drag)', () => {
  const env = plane(15);
  const A = start(env), B = start(env);
  sim(A, env, 8);sim(B, env, 8, {tuck: 1});
  assert.ok(A.v > 8, `upright ${A.v}`);assert.ok(B.v > A.v + 1, `tuck ${B.v} vs ${A.v}`);
  const C = start(env);sim(C, env, 60, {tuck: 1});
  assert.ok(C.v < 40, `top speed ${C.v} m/s`);
  assert.ok(Math.abs(C.y - env.h(C.x, C.s)) < .05, 'stays on the snow');
});

test('turning: right steers right, a turn keeps most of the speed and never adds energy', () => {
  const env = plane(12), S = start(env);sim(S, env, 4);
  const v0 = S.v, x0 = S.x;sim(S, env, .8, {steer: 1});
  // facing south, the right is west (-x)
  assert.ok(S.x < x0 - .5, `went right: x ${x0} -> ${S.x}`);
  // energy: kinetic + potential never grows during hard back-and-forth carving
  const T = start(env);sim(T, env, 3);const e0 = T.v * T.v / 2 + SS.G * T.y;let worst = -Infinity;
  sim(T, env, 10, (s, t) => ({steer: Math.sin(t * 3) > 0 ? 1 : -1}), s => {const e = s.v * s.v / 2 + SS.G * s.y;worst = Math.max(worst, e - e0);});
  assert.ok(worst < 2, `energy gained ${worst}`);
  assert.ok(T.v > v0 * .4, 'carving keeps you moving');
});

test('braking: a snow-plough slows you; fast, a hockey stop sprays snow and stops you quickly', () => {
  const env = plane(3);
  const A = start(env);sim(A, env, .1);A.vs = 5;sim(A, env, 3, {brake: 1});assert.ok(A.v < 1.5, `plough ${A.v}`);
  const B = start(env);B.vs = 15;B.vy = -B.vs * Math.tan(3 * Math.PI / 180);
  const ev = sim(B, env, 3, {brake: 1});
  assert.ok(ev.some(e => e.type === 'spray'), 'snow spray');assert.ok(B.v < 4, `hockey stop ${B.v}`);
});

test('crashes and air: a tree at speed is a fall, a roller throws you, a hard landing is a fall, ✕ hops', () => {
  const tree = plane(15, {hit: (x, s) => s > 30 && s < 31 && Math.abs(x) < 1});
  const A = start(tree);const ev = sim(A, tree, 8, {tuck: 1});
  assert.ok(ev.some(e => e.type === 'fall' && e.why === 'crash'), 'fell at the tree');
  // a lip: the slope steepens suddenly (12° -> 35°) at s = 30
  const lip = {h: (x, s) => s < 30 ? -Math.tan(.21) * s : -Math.tan(.21) * 30 - Math.tan(.61) * (s - 30), mu: () => .05, hit: () => false};
  const B = start(lip);B.vs = 14;B.vy = -14 * Math.tan(.21);const ev2 = sim(B, lip, 4, {tuck: 1});
  assert.ok(ev2.some(e => e.type === 'air'), 'flew off the lip');assert.ok(ev2.some(e => e.type === 'land'), 'landed');
  // dropped from high: a hard landing
  const flat = plane(0), C = start(flat);C.vs = 8;C.y += 6;C.air = true;const ev3 = sim(C, flat, 2);
  assert.ok(ev3.some(e => e.type === 'fall' && e.why === 'hard landing'), 'hard landing');
  // a hop leaves the snow and comes back
  const env = plane(8), D = start(env);sim(D, env, 2);const ev4 = sim(D, env, 1.5, (s, t) => ({hop: t === 0}));
  assert.ok(ev4.some(e => e.type === 'land'), 'hop lands');
});

test('the courses: 21 slalom gates on Grefsenkleiva, 17 giant slalom gates on Familieløypa, alternating, inside the piste', () => {
  for (const [kind, name, n] of [['sl', 'Grefsenkleiva', 21], ['gs', 'Familieløypa', 17]]) {
    const P = piste(name), C = courseOf(name, kind), clear = SS.clearUntil(C.line, P.w, rings);
    assert.ok(clear < C.line.L && C.a1 <= clear - 45, `${kind}: the finish ${C.a1} keeps clear of the building at ${clear}`);
    assert.ok(SS.course(P, kind).gates.length > n, 'without a building the course runs to the end');
    assert.equal(C.gates.length, n, `${kind} gates`);
    assert.ok(C.a0 < C.gates[0].a && C.gates.at(-1).a < C.a1 && C.a1 < C.line.L);
    for (let i = 0; i < C.gates.length; i++) {
      const g = C.gates[i];
      assert.ok(Math.abs(g.c) + g.w / 2 <= P.w / 2 - 3 + 1e-6, `${kind} gate ${g.n} inside the piste`);
      if (i) {assert.notEqual(Math.sign(g.c), Math.sign(C.gates[i - 1].c), 'alternate sides');assert.notEqual(g.colour, C.gates[i - 1].colour);}
      assert.ok(Math.abs(Math.hypot(g.poles[0].x - g.poles[1].x, g.poles[0].s - g.poles[1].s) - g.w) < 1e-6);
    }
    assert.equal(C.splits.length, 2);
    // every gate and the start lie inside the Grefsenkollen patch
    for (const g of C.gates) for (const p of g.poles) assert.ok(District.covers(grefsen, p.x, p.s), 'inside the patch');
  }
});

test('the clock: the start wand starts it, gates pass or miss (+5 s each), splits, the finish line, a DNF', () => {
  const C = courseOf('Grefsenkleiva', 'sl'), R = SS.run(C);
  const ev = [];let a = C.a0 - 2;const step = (da, o, dt = .1) => {const prev = a;a += da;ev.push(...R.tick(dt, a, o));return prev;};
  step(0, 0);step(4, 0);assert.equal(R.state, 'running');assert.ok(ev.some(e => e.type === 'start'));
  // ride along each gate's centre, except gate 3 (far outside)
  while (a < C.a1 + 1) {const g = C.gates[R.next];step(1, g ? (g.n === 3 ? g.c + 6 : g.c) : 0);}
  const fin = ev.find(e => e.type === 'finish');assert.ok(fin, 'finished');
  assert.equal(fin.missed, 1);assert.ok(Math.abs(fin.total - fin.time - SS.PENALTY) < 1e-9);
  assert.equal(ev.filter(e => e.type === 'split').length, 2);assert.equal(fin.splits.length, 2);
  // off the course
  const R2 = SS.run(C);R2.tick(.1, C.a0 - 1, 0);R2.tick(.1, C.a0 + 1, 0);const e2 = R2.tick(.1, C.a0 + 2, C.half + 30);
  assert.equal(R2.state, 'dnf');assert.equal(e2[0].why, 'off the course');
});

test('on the real hill a careful pilot skis both courses clean, near par', () => {
  for (const [kind, name, vmax] of [['sl', 'Grefsenkleiva', 14], ['gs', 'Familieløypa', 22]]) {
    const C = courseOf(name, kind), R = SS.run(C), st = C.line.at(C.a0 - 4), S = SS.skier({x: st.x, s: st.s, yaw: Math.atan2(st.ux, -st.us)});S.y = real.h(S.x, S.s);
    let a = C.a0 - 4, res = null, falls = 0;
    for (let t = 0; t < 200 && !res; t += 1 / 60) {
      const pr = C.line.project(S.x, S.s, a);a = pr.a;
      let i = R.next;if (C.gates[i] && C.gates[i].a - a < 4) i++;
      const g = C.gates[i];let tx, ts;
      if (g) {const p = C.line.at(g.a), cc = g.c - Math.sign(g.c) * g.w * .3;tx = p.x - p.us * cc;ts = p.s + p.ux * cc;} else {const p = C.line.at(C.a1 + 20);tx = p.x;ts = p.s;}
      const err = SS.wrap(Math.atan2(tx - S.x, -(ts - S.s)) - S.yaw);
      for (const e of SS.step(S, 1 / 60, {steer: Math.max(-1, Math.min(1, err * 6)), tuck: Math.abs(err) < .1 && S.v < vmax ? 1 : 0, brake: S.v > vmax + 1.5 ? .35 : 0, push: S.v < 3 ? 1 : 0}, real)) if (e.type === 'fall') falls++;
      for (const e of R.tick(1 / 60, a, pr.o)) if (e.type === 'finish' || e.type === 'dnf') res = e;
    }
    assert.equal(res && res.type, 'finish', `${kind}: ${JSON.stringify(res)}`);
    assert.equal(res.missed, 0, `${kind} missed ${res.missed}`);assert.equal(falls, 0);
    assert.ok(res.time > SS.PAR[kind] * .85 && res.time < SS.PAR[kind] * 1.15, `${kind} ${res.time.toFixed(1)} s vs par ${SS.PAR[kind]}`);
  }
});

test('records: personal best, top 10, today; badges and prize money; two saves merge', () => {
  const mem = {};const store = {getItem: k => mem[k] ?? null, setItem: (k, v) => {mem[k] = v;}};
  let save = SS.readSave(store);assert.equal(save.runs, 0);
  let r = SS.record(save, 'sl', {time: 40, missed: 1, total: 45}, '2026-12-03T10:00:00Z');assert.ok(r.isBest);assert.equal(r.rank, 1);save = r.save;
  r = SS.record(save, 'sl', {time: 38, missed: 0, total: 38}, '2026-12-03T10:05:00Z');assert.ok(r.isBest);assert.equal(r.rank, 1);save = r.save;
  r = SS.record(save, 'sl', {time: 50, missed: 0, total: 50}, '2026-12-03T10:10:00Z');assert.ok(!r.isBest);assert.equal(r.rank, 3);save = r.save;
  assert.equal(save.sl.best.total, 38);assert.equal(save.today.sl, 38);assert.equal(save.runs, 3);
  store.setItem(SS.STORE, JSON.stringify(save));assert.equal(SS.readSave(store).sl.top.length, 3);
  assert.deepEqual(SS.badgesFor('sl', {missed: 1, total: 30}), ['slalom']);
  assert.deepEqual(SS.badgesFor('sl', {missed: 0, total: 24}), ['slalom', 'slalom-clean', 'slalom-fast']);
  assert.deepEqual(SS.badgesFor('sl', {missed: 0, total: 26}), ['slalom', 'slalom-clean']);
  assert.deepEqual(SS.badgesFor('gs', {missed: 0, total: 60}), ['slalom', 'gs-clean']);
  for (const id of ['slalom', 'slalom-clean', 'slalom-fast', 'gs-clean']) assert.ok(Badges.BADGES.some(b => b.id === id), `badge ${id}`);
  assert.equal(SS.prize('sl', {missed: 2, total: 60}), 5);assert.ok(SS.prize('sl', {missed: 0, total: 25}) > 10);assert.ok(SS.prize('sl', {missed: 0, total: 20}) <= 60);
  const other = SS.record(SS.readSave(null), 'gs', {time: 50, missed: 0, total: 50}, '2026-12-04T09:00:00Z').save;
  const m = SS.merge(save, other);assert.equal(m.sl.best.total, 38);assert.equal(m.gs.best.total, 50);assert.equal(m.today.date, '2026-12-04');assert.equal(m.runs, 3);
  // the progress sync knows the key and uses the same merge
  window.SkiSlope = SS;
  const joined = JSON.parse(Progress.RULES ? Progress.RULES['haarklous-slalom-v1'](JSON.stringify(save), JSON.stringify(other)) : JSON.stringify(m));
  assert.equal(joined.sl.best.total, 38);
});

test('the T-bars: a path from the bottom to the top, beside the line, facing uphill', () => {
  for (const l of window.GREFSEN.lifts) {
    const [x0, s0, x1, s1] = l.p, P = SS.lift({x0, s0, x1, s1});
    assert.ok(P.L > 50, `${l.name} ${P.L}`);
    const a = P.at(0), b = P.at(P.L);assert.ok(real.h(b.x, b.s) > real.h(a.x, a.s) + 10, `${l.name} goes up`);
    assert.ok(Math.abs(Math.hypot(a.x - x0, a.s - s0) - 1.5) < 1e-6);
    assert.ok(District.covers(grefsen, a.x, a.s) && District.covers(grefsen, b.x, b.s));
  }
  assert.ok(SS.bumpAt([{x: 0, s: 0, r: 5, h: 1}], 0, 0) === 1 && SS.bumpAt([{x: 0, s: 0, r: 5, h: 1}], 6, 0) === 0);
  assert.equal(SS.fmtTime(65.432), '1:05.43');assert.equal(SS.fmtTime(9.5), '9.50');
});

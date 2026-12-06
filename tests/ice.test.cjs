// Ice skating and ice hockey (issue #227): the freeze rule, the skater, the puck, the goalie, scoring, and the places' data.
const test = require('node:test');
const assert = require('node:assert');
const I = require('../ice-rules.js');
require('../sports-data.js');
const SP = globalThis.SPORTS;

const jan = new Date('2027-01-15T12:00:00Z'), jul = new Date('2027-07-15T12:00:00Z'), nov = new Date('2026-11-01T00:30:00Z');

test('made ice is there all year: real from November to March, the game\'s own outside it (issue #332)', () => {
  const rink = {made: true};
  assert.deepEqual(I.status(rink, {temp: 8, date: jan}), {open: true, ice: 'made', why: 'Made ice'});
  assert.equal(I.status(rink, {temp: 8, date: nov}).game, undefined, 'Oslo time is already 1 November');
  const s = I.status(rink, {temp: 20, date: jul});
  assert.equal(s.open, true);assert.equal(s.ice, 'made');assert.equal(s.game, true);assert.match(s.why, /all year in the game/);assert.match(s.why, /November to March/);
  assert.equal(I.status(rink, {temp: 20, date: jul, snow: 1}).game, undefined);
});

test('a pond has ice at any time: the weather\'s when it is cold, the game\'s own when it is not', () => {
  const pond = {made: false};
  const warm = I.status(pond, {temp: 3, date: jan});
  assert.equal(warm.open, true);assert.equal(warm.ice, 'safe');assert.equal(warm.game, true);assert.equal(warm.why, 'Game ice: the pond is frozen for you at any time (it is +3 °C)');
  const thin = I.status(pond, {temp: -1.6, date: jan});
  assert.equal(thin.open, true);assert.equal(thin.ice, 'thin');assert.match(thin.why, /−2 °C/);
  assert.equal(I.status(pond, {temp: -8, date: jan}).ice, 'safe');assert.equal(I.status(pond, {temp: -8, date: jan}).game, undefined);
  assert.equal(I.status(pond, {temp: 5, date: jan, snow: .8}).ice, 'safe', 'snow lying on the ground = a cold spell');
  const none = I.status(pond, {temp: null, date: jul});
  assert.equal(none.open, true, 'no weather report: the game\'s ice');assert.equal(none.ice, 'safe');assert.equal(none.game, true);
  assert.equal(I.status(pond, {temp: 25, date: jul}).open, true, 'a summer day');
  assert.equal(I.status(pond, {temp: 25, date: jul, force: true}).ice, 'safe', '?ice=1 forces ice');
});

test('edge(): inside distance and an inward normal', () => {
  const sq = [0, 0, 10, 0, 10, 10, 0, 10];
  const e = I.edge(sq, 9, 5);assert.ok(Math.abs(e.d - 1) < 1e-9);assert.ok(e.nx < -.99, 'points back inside (west)');
  const o = I.edge(sq, 12, 5);assert.ok(o.d < 0);assert.ok(o.nx < -.99);
});

const box = (x0, s0, x1, s1) => (x, s) => {
  const ds = [[x - x0, 1, 0], [x1 - x, -1, 0], [s - s0, 0, 1], [s1 - s, 0, -1]].sort((a, b) => a[0] - b[0])[0];
  return {d: ds[0], nx: ds[1], ns: ds[2]};
};
const run = (S, secs, inp, env, ev = []) => {for (let t = 0; t < secs; t += 1 / 60) ev.push(...I.skate(S, 1 / 60, typeof inp === 'function' ? inp(t) : inp, env));return ev;};

test('skating: strides build speed, the glide is long, the top speed is held', () => {
  const env = {edge: box(-500, -500, 500, 500)}, S = I.skater({yaw: 0});
  const ev = run(S, 6, {push: 1}, env);
  assert.ok(S.v > 6 && S.v <= 7.05, 'about 7 m/s skating hard: ' + S.v.toFixed(2));
  assert.ok(S.s < -20, 'went north (yaw 0)');
  assert.ok(ev.filter(e => e.type === 'stroke').length >= 6, 'strokes for the sound');
  const v0 = S.v;run(S, 5, {}, env);
  assert.ok(S.v > v0 * .6, 'a long glide on ice: ' + S.v.toFixed(2));
  const sp = I.skater();run(sp, 8, {push: 1, sprint: true}, env);assert.ok(sp.v > 8.5, 'sprint ' + sp.v.toFixed(2));
});

test('turning keeps most speed on the edges; a hockey stop sprays and stops quickly', () => {
  const env = {edge: box(-500, -500, 500, 500)}, S = I.skater();
  run(S, 5, {push: 1}, env);const v = S.v, yaw0 = S.yaw;
  run(S, 1, {steer: 1}, env);
  assert.ok(Math.abs(I.wrap(S.yaw - yaw0)) > 1, 'turned');assert.ok(S.v > v * .8, 'kept speed in the turn');
  const ev = run(S, 2, {brake: 1}, env);
  assert.ok(ev.some(e => e.type === 'spray'), 'ice spray');assert.ok(S.v < .5, 'stopped: ' + S.v.toFixed(2));
});

test('backwards, a spin and a small jump', () => {
  const env = {edge: box(-500, -500, 500, 500)}, S = I.skater();
  run(S, 3, {push: 1, back: true}, env);
  assert.ok(S.s > 3, 'went backwards (south)');assert.ok(S.v <= 4.3);
  const sp = I.skater(), ev = run(sp, 1.5, t => ({spin: t < .05}), env);
  assert.ok(ev.some(e => e.type === 'spin'));assert.ok(sp.spinRate > 2);
  const j = I.skater();run(j, 2, {push: 1}, env);
  const jev = run(j, 1, t => ({jump: t < .02}), env);
  assert.ok(jev.some(e => e.type === 'jump') && jev.some(e => e.type === 'land'));assert.equal(j.y, 0);assert.equal(j.fall, 0, 'a straight landing holds');
});

test('the boards: a bump when slow, a fall when fast; snow banks are soft', () => {
  const S = I.skater({s: -8}), env = {edge: box(-10, -10, 10, 10)};
  S.vs = -2;const ev = run(S, 2, {}, env);
  assert.ok(ev.some(e => e.type === 'bump'));assert.equal(S.fall, 0);assert.ok(S.s > -10);
  const F = I.skater({s: -5});F.vs = -8;const fev = run(F, .7, {}, env);
  assert.ok(fev.some(e => e.type === 'fall' && /boards/.test(e.why)));
  const P = I.skater({s: -5});P.vs = -8;assert.ok(!run(P, .7, {}, {...env, soft: true}).some(e => e.type === 'fall'), 'a snow bank stops you softly');
});

const F = I.rinkFrame({c: [100, 200], u: [1, 0], L: 60, W: 30});
const sim = (P, secs, gks = []) => {const ev = [];for (let t = 0; t < secs; t += 1 / 120) {for (const g of gks) I.stepGoalie(g, 1 / 120, P, F);ev.push(...I.stepPuck(P, 1 / 120, F, gks));}return ev;};

test('rink frame round trip and the rounded boards', () => {
  const r = F.toR(110, 205), [x, s] = F.toL(r.a, r.b);assert.ok(Math.abs(x - 110) < 1e-9 && Math.abs(s - 205) < 1e-9);
  assert.equal(F.goalA, 26);
  const c = F.boards(29.9, 14.9);assert.ok(c.d < 0, 'the very corner is outside the rounded boards');
  assert.ok(F.boards(0, 0).d > 14);
});

test('the puck slides far, bounces off the boards and loses some speed', () => {
  const P = I.puck({a: 0, b: 0});P.vb = 6;
  const ev = sim(P, 4.5);
  assert.ok(ev.some(e => e.type === 'board'), 'b ' + P.b.toFixed(1));assert.ok(P.vb < 0, 'came back');assert.ok(Math.abs(P.vb) < 5);
  const Q = I.puck();Q.va = 3;sim(Q, 2);assert.ok(Q.a > 4, 'slides on: ' + Q.a.toFixed(1));
});

test('shots: a straight shot scores, a wide one misses, the frame bounces, the goalie saves', () => {
  const P = I.puck({a: 15, b: 0});I.shoot(P, F, 1, 0, .3, .7);
  const ev = sim(P, 2);assert.ok(ev.some(e => e.type === 'goal' && e.end === 1), JSON.stringify(ev));
  const W = I.puck({a: 15, b: 0});I.shoot(W, F, 1, 1, .3, .7, .25);
  assert.ok(!sim(W, 2).some(e => e.type === 'goal'), 'wide');
  const H = I.puck({a: 15, b: 0});I.shoot(H, F, 1, 0, 1.6, .2);
  assert.ok(!sim(H, 2).some(e => e.type === 'goal'), 'over the bar');
  // a goalie in the middle stops a shot at the middle, not one in the far corner
  const g = I.goalie(1, 2), S = I.puck({a: 18, b: 0});I.shoot(S, F, 1, 0, .2, .5);
  assert.ok(sim(S, 2, [g]).some(e => e.type === 'save'), 'saved');
  const g2 = I.goalie(1, 0), C = I.puck({a: 14, b: 3});I.shoot(C, F, 1, -.95, .9, 1);
  assert.ok(sim(C, 2, [g2]).some(e => e.type === 'goal'), 'top corner beats the easy goalie');
});

test('the goalie follows the puck across the crease', () => {
  const g = I.goalie(1, 1), P = I.puck({a: 20, b: 3});
  for (let i = 0; i < 120; i++) I.stepGoalie(g, 1 / 60, P, F);
  assert.ok(g.b > .3 && g.b <= .62);
});

test('shoot-out, records, badges, merge', () => {
  const so = I.shootout();for (const r of ['goal', 'save', 'goal', 'miss', 'goal']) I.shotResult(so, r);
  assert.equal(so.done, true);assert.equal(so.goals, 3);
  const mem = {};const store = {getItem: k => mem[k] || null};
  const s0 = I.readSave(store);assert.equal(s0.best, 0);
  const {save, isBest} = I.record(s0, 3);assert.ok(isBest);assert.equal(save.best, 3);
  assert.deepEqual(I.badgesFor({goals: 3}), ['hockey-goal', 'hockey-hattrick']);
  assert.equal(I.merge({v: 1, best: 2, km: 5}, {v: 1, best: 4, km: 1}).best, 4);
  assert.equal(I.merge({v: 1, best: 2, km: 5}, null).km, 5);
});

test('a pick-up match: teams by slot, score summed, first to 3, the newest puck touch wins', () => {
  assert.equal(I.teamOf(0), 0);assert.equal(I.teamOf(3), 1);
  const ps = [{hk: {r: 'w4272321', m: 7, g: [2, 0], p: [10, 0, 0, 0, 1, 0, 0]}}, {hk: {r: 'w4272321', m: 7, g: [1, 1], p: [12, 5, 1, 0, -2, 0, 0]}}, {hk: {r: 'x', m: 7, g: [9, 9]}}];
  assert.deepEqual(I.matchScore(ps, 'w4272321', 7), {score: [3, 1], winner: 0});
  assert.equal(I.latestTouch(ps, 'w4272321', 7)[0], 12);
  const P = I.puckAt([0, 0, 0, 0, 4, 0, 0], 1, F);assert.ok(P.a > 3 && P.a < 4, 'moved on by the lobby clock');
});

test('the places: real outlines inside the map, hockey rinks inside their outlines', () => {
  assert.ok(SP.rinks.length >= 20);
  const names = SP.rinks.map(r => r.name);
  for (const n of ['Spikersuppa', 'Frogner stadion', 'Øvre Frognerdammen', 'Trollvann', 'Holmendammen']) assert.ok(names.includes(n), n);
  for (const r of SP.rinks) {
    assert.ok(r.ring.length >= 8 && r.ring.length % 2 === 0, r.name);
    for (let i = 0; i < r.ring.length; i += 2) assert.ok(r.ring[i] > -11400 && r.ring[i] < 2500 && r.ring[i + 1] > -4100 && r.ring[i + 1] < 4600, r.name);
    if (r.hockey) {
      const H = I.rinkFrame(r.hockey);
      for (const [a, b] of [[H.L / 2, 0], [-H.L / 2, 0], [0, H.W / 2], [0, -H.W / 2]]) {const [x, s] = H.toL(a * .98, b * .98);assert.ok(I.inside(r.ring, x, s), r.name + ' hockey rink inside');}
    }
  }
  assert.ok(SP.rinks.some(r => r.hockey), 'at least one hockey rink');
  assert.ok(SP.halls.length >= 1);
});

test('the cleared oval on a pond, and the skater as others see it', () => {
  const o = {c: [10, 20], u: [1, 0], a: 30, b: 15};
  const e = I.ovalEdge(o, 35, 20);assert.ok(Math.abs(e.d - 5) < 1e-6);assert.ok(e.nx < -.99, 'inward');
  const f = I.ovalEdge(o, 10, 0);assert.ok(f.d < 0 && f.ns > .99, 'outside the oval, the normal points back in');
  const p = I.readPose(I.netPose({skate: true, stick: true, back: true, stroke: 1.25, push: .5, crouch: .3, lean: -.2, wind: .7}));
  assert.deepEqual([p.skate, p.stick, p.back, p.air, p.stroke, p.push, p.crouch, p.lean, p.wind], [true, true, true, false, .25, .5, .3, -.2, .7]);
  assert.equal(I.readPose([0]), null);assert.equal(I.readPose(undefined), null);
});

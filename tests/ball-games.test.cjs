// Football and basketball (issue #256): the ball, goals, the hoop, the shared touch, the score.
const test = require('node:test');
const assert = require('node:assert/strict');
const BG = require('../ball-games.js');

const pitch = BG.field(['w1', 'f', 'Test', 0, 0, 1, 0, 40, 25]);
const court = BG.field(['w2', 'b', 'Test', 0, 0, 1, 0, 28, 15]);
const run = (B, F, s, all = []) => {for (let t = 0; t < s; t += 1 / 120) all.push(...BG.stepBall(B, 1 / 120, F));return all;};

test('the field is inside the outline; a big pitch is played 7-a-side', () => {
  assert.ok(pitch.L < 40 && pitch.W < 25);assert.equal(pitch.goals.w, 5);
  const big = BG.field(['w', 'f', 'Big', 0, 0, 1, 0, 105, 68]);assert.equal(big.L, 68);assert.ok(big.W <= 46);
  assert.equal(BG.field(['w', 'f', 'Cage', 0, 0, 1, 0, 22, 14]).goals.w, 3);
  assert.ok(court.hoops && Math.abs(court.hoops.rimU - (court.L / 2 - 1.575)) < 1e-9);
});

test('a kicked ball rolls, slows and stops on the grass', () => {
  const B = BG.ball('f', {u: -15, v: 0});BG.kick(B, 1, 0, 0, 0);const ev = run(B, pitch, 12);
  assert.ok(B.u + 15 > 6 && B.u + 15 < 18, `rolled ${(B.u + 15).toFixed(2)} m`);assert.ok(B.still > 0);assert.ok(Math.abs(B.y - BG.BALLS.f.r) < 1e-6);
  assert.ok(!ev.some(e => e.type === 'goal'));
});

test('a shot into the goal is a goal and the net keeps it', () => {
  const B = BG.ball('f', {u: pitch.L / 2 - 9, v: 0});BG.kick(B, 1, .05, .6, .1);const ev = run(B, pitch, 4);
  const g = ev.filter(e => e.type === 'goal');assert.equal(g.length, 1);assert.equal(g[0].end, 1);
  assert.ok(B.u > pitch.L / 2 && B.u < pitch.L / 2 + pitch.goals.d, 'in the net');assert.ok(!ev.some(e => e.type === 'out'));
});

test('wide of the post is out, not a goal; the post sends it back', () => {
  const B = BG.ball('f', {u: pitch.L / 2 - 6, v: 4});BG.kick(B, 1, .05, .5, 0);const ev = run(B, pitch, 3);
  assert.ok(!ev.some(e => e.type === 'goal'));assert.ok(ev.some(e => e.type === 'out'));
  const P = BG.ball('f', {u: pitch.L / 2 - 5, v: pitch.goals.w / 2});BG.kick(P, 1, 0, .4, 0);const ev2 = run(P, pitch, .8);
  assert.ok(ev2.some(e => e.type === 'post'));assert.ok(P.u < pitch.L / 2);
});

test('a lob over the bar is not a goal', () => {
  const B = BG.ball('f', {u: pitch.L / 2 - 12, v: 0});BG.kick(B, 1, 0, .75, 1);const ev = run(B, pitch, 5);
  assert.ok(!ev.some(e => e.type === 'goal'));
});

test('a solved jump shot goes in; a long one counts 3', () => {
  const H = court.hoops;
  for (const [u, v, pts] of [[H.rimU - 4, 1, 2], [H.rimU - 7.2, 0, 3], [H.rimU - 2, -2.5, 2]]) {
    const B = BG.ball('b', {u, v});B.y = 2.2;const s = BG.shotFor(court, {u, v, y: 2.2}, 1);Object.assign(B, {vu: s.vu, vv: s.vv, vy: s.vy, from: {u, v}});
    const ev = run(B, court, 3), b = ev.find(e => e.type === 'basket');assert.ok(b, `basket from ${u.toFixed(1)}, ${v}`);assert.equal(b.pts, pts);
  }
});

test('a short shot hits the rim and does not count; the board stops a long one', () => {
  const H = court.hoops, u = H.rimU - 5, B = BG.ball('b', {u, v: 0});B.y = 2.2;
  const s = BG.shotFor(court, {u, v: 0, y: 2.2}, 1, {speed: -.035});Object.assign(B, {vu: s.vu, vv: s.vv, vy: s.vy, from: {u, v: 0}});
  const ev = run(B, court, 3);assert.ok(!ev.some(e => e.type === 'basket'));assert.ok(ev.some(e => e.type === 'rim'));
  const L = BG.ball('b', {u, v: 0});L.y = 2.2;const s2 = BG.shotFor(court, {u, v: 0, y: 2.2}, 1, {speed: .12});Object.assign(L, {vu: s2.vu, vv: s2.vv, vy: s2.vy});
  const ev2 = run(L, court, 3);assert.ok(ev2.some(e => e.type === 'board' || e.type === 'rim'));
  assert.ok(L.u < H.boardU, 'the board kept it in front');
});

test('the meter: the green band gives no error', () => {
  assert.equal(BG.meterError(.78, () => .5).speed, 0);assert.ok(BG.meterError(.3, () => .5).speed < -.05);assert.ok(BG.meterError(1, () => .5).speed > .02);
  assert.equal(BG.shotMeter(0), 0);assert.ok(Math.abs(BG.shotMeter(.55) - 1) < 1e-9);
});

test('the shared ball: the newest touch, the same ball everywhere, the score is the sum', () => {
  const a = BG.netState({court: 2, m: 3, team: 0, goals: [2, 0], start: 100, touch: [110, 0, .11, 0, 3, 0, 1]});
  const b = BG.netState({court: 2, m: 3, team: 1, goals: [0, 1], start: 105, touch: [112, 1, .11, 2, -2, 0, 0], held: true});
  const ps = [{id: 'a', bc: BG.readNet(a)}, {id: 'b', bc: BG.readNet(b)}, {id: 'c', bc: BG.readNet(['bd', 1])}];
  const t = BG.latestTouch(ps, 2, 3);assert.equal(t.id, 'b');assert.equal(t.held, true);
  const sc = BG.matchScore(ps, 2, 3, 150);assert.deepEqual(sc.score, [2, 1]);assert.equal(sc.start, 100);assert.equal(sc.winner, null);
  assert.equal(BG.matchScore(ps, 2, 3, 100 + BG.LIMIT + 1).winner, 0);
  const x = BG.ballAt([10, 0, .11, 0, 4, 0, 0], 11, pitch), y = BG.ballAt([10, 0, .11, 0, 4, 0, 0], 11, pitch);assert.deepEqual(x, y);assert.ok(x.u > 3 && x.u < 4);
  assert.equal(BG.pickTeam([ps[0].bc]), 1);assert.equal(BG.pickTeam([ps[0].bc, ps[1].bc]), 0);
});

test('alone: first to 5 inside 3 minutes, and the record', () => {
  const S = new BG.Solo();for (let i = 0; i < 5; i++) S.tick(10).score();assert.ok(S.done && S.won);assert.equal(S.t, 50);
  const mem = {};const store = {getItem: k => mem[k] || null, setItem: (k, v) => {mem[k] = v;}};
  const save = BG.readSave(store);assert.equal(BG.record(save, 'f', S), true);assert.equal(save.f.best, 50);
  const slow = new BG.Solo();slow.tick(200);assert.ok(slow.done && !slow.won);assert.equal(BG.record(save, 'f', slow), false);
  const m = BG.merge(save, {v: 1, f: {best: 42, games: 1}});assert.equal(m.f.best, 42);assert.equal(m.f.games, 2);
});

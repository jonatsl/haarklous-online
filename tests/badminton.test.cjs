// Badminton (issue #227): the shuttle's flight, shots, scoring, the rules of a rally, the AI, two players online, records.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../badminton.js');

test('the shuttle slows to its terminal speed (about 6.7 m/s) and falls steeply', () => {
  const b = {u: 0, y: 3, v: 0, vu: 60, vy: 0, vv: 0};
  for (let t = 0; t < 1.5; t += 1 / 240) B.stepShuttle(b, 1 / 240);
  assert.ok(b.u < 15, 'a smash dies quickly: ' + b.u.toFixed(1));
  const c = {u: 0, y: 40, v: 0, vu: 0, vy: 0, vv: 0};for (let t = 0; t < 6; t += 1 / 240) B.stepShuttle(c, 1 / 240);
  assert.ok(Math.abs(c.vy + 6.7) < .1, 'terminal speed ' + c.vy.toFixed(2));
});

test('solveShot lands on its target; a clear goes high and deep, a drop just over the net', () => {
  const from = {u: -5, y: 2.4, v: .5};
  for (const [type, lo, hi] of [['clear', 5.4, 6.6], ['drop', .6, 2.3], ['drive', 3.5, 5.9], ['smash', 2.8, 5.4]]) {
    const vel = B.shotVel(type, from, 1, 0, () => .5), l = B.landing({...from, ...vel});
    assert.ok(l.u > lo && l.u < hi, `${type} lands at ${l.u.toFixed(2)}`);
    assert.ok(B.atNet({...from, ...vel}) > B.COURT.net, type + ' clears the net');
  }
  const cl = B.shotVel('clear', from, 1, 0, () => .5);assert.ok(cl.vy > 8, 'a clear goes up');
  const sm = B.shotVel('smash', {u: -4, y: 2.9, v: 0}, 1, 0, () => .5);assert.ok(Math.hypot(sm.vu, sm.vy) > 25 && sm.vy < 0, 'a smash is fast and down');
});

test('a match: rally points to 11, two clear, 15 at most, the winner of the rally serves from the right on even', () => {
  const m = new B.Match('you');
  assert.deepEqual(m.serveCourt(), {who: 'you', v: -1, target: 1});
  m.point('npc');assert.equal(m.server, 'npc');assert.equal(m.serveCourt().v, -1, 'npc on 1: odd, its left (−v)');
  for (let i = 0; i < 10; i++) m.point('you');assert.equal(m.winner, null);
  for (let i = 0; i < 9; i++) m.point('npc');m.point('you');assert.equal(m.winner, null, '11–10 is not enough');
  m.point('you');assert.equal(m.winner, 'you');
  const c = new B.Match();for (let i = 0; i < 14; i++) {c.point('you');c.point('npc');}c.point('npc');assert.equal(c.winner, 'npc', '15 wins at 15–14');
});

test('a rally: the serve must land in the diagonal service court; the net and out lose the point', () => {
  const serve = (v0, tu, tv) => {const r = new B.Rally('you', v0 < 0 ? -1 : 1);r.ball = {u: -2.5, y: 1.1, v: v0};r.hit('you', B.solveShot(r.ball, {u: tu, v: tv}, 1.1));let ev = [];for (let t = 0; t < 4 && !r.over; t += 1 / 120) ev = ev.concat(r.step(1 / 120));return r.over;};
  assert.equal(serve(-1, 3.5, 1).loser, 'npc', 'a good serve across');
  assert.equal(serve(-1, 3.5, -1).loser, 'you', 'the same side is out');
  assert.equal(serve(-1, 1.2, 1).loser, 'you', 'short of the service line');
  const r = new B.Rally('you', -1);r.ball = {u: -3, y: 1.0, v: 0};r.hit('you', {vu: 6, vy: 0, vv: 0});let over = null;for (let t = 0; t < 3 && !over; t += 1 / 120) for (const e of r.step(1 / 120)) if (e.type === 'over') over = e;
  assert.equal(over.loser, 'you');assert.match(over.why, /net|cross/);
  const q = new B.Rally('you', -1);q.ball = {u: -3, y: 2, v: 0};q.hits = 1;q.hit('you', B.solveShot(q.ball, {u: 7.5, v: 0}, 1.2));for (let t = 0; t < 4 && !q.over; t += 1 / 120) q.step(1 / 120);
  assert.equal(q.over.loser, 'you');assert.equal(q.over.why, 'out');
  const h = new B.Rally('npc', 1);h.ball = {u: 3, y: 2, v: 0};h.hit('npc', {vu: -5, vy: 3, vv: 0});assert.equal(h.hit('npc', {vu: -1, vy: 0, vv: 0}), true);h.ball.u = -1;assert.equal(h.hit('npc', {vu: 1, vy: 0, vv: 0}), false, 'not on the other side');
});

test('the AI: three levels, smashes high shuttles more when better', () => {
  assert.equal(B.LEVELS.length, 3);assert.ok(B.ai(2).speed > B.ai(0).speed && B.ai(2).err < B.ai(0).err);
  let s0 = 0, s2 = 0, r = 1;const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) {if (B.aiChoose(0, {u: 4, y: 2.8, v: 0}, .5, rnd).type === 'smash') s0++;if (B.aiChoose(2, {u: 4, y: 2.8, v: 0}, .5, rnd).type === 'smash') s2++;}
  assert.ok(s2 > s0 * 2, `${s0} vs ${s2}`);
  assert.ok(B.aiChoose(1, {u: 3, y: 2, v: 0}, .8, rnd).aim < 0, 'away from the other player');
});

test('two players online: the score from each one\'s lost points, the rally winner serves, the newest hit flies', () => {
  const a = {s: 0, l: 3, lt: 10}, b = {s: 1, l: 5, lt: 12};
  assert.deepEqual(B.versus(a, b), {me: 5, them: 3, server: 'me', winner: null});
  assert.equal(B.versus({s: 0, l: 2, lt: 20}, {s: 1, l: 11, lt: 19}).winner, 'me');
  assert.equal(B.versus({s: 0}, null).server, 'me', 'side 0 serves first');
  const h = B.newest([1, 0, 2, 0, 5, 0, 0], [3, 0, 2, 0, -5, 0, 0], null);assert.equal(h[0], 3);
  const s = B.shuttleAt([0, -2, 2, 0, 8, 4, 0], .5);assert.ok(s.u > -2 && s.u < 2);
});

test('records, badges, merge', () => {
  const mem = {}, store = {getItem: k => mem[k] || null};let s = B.readSave(store);
  s = B.record(s, {won: true, level: 2, score: [11, 0]});assert.equal(s.wins[2], 1);assert.equal(s.best, 3);
  assert.deepEqual(B.badgesFor({won: true, level: 2, score: [11, 0]}), ['badminton-win', 'badminton-elite', 'badminton-love']);
  assert.deepEqual(B.badgesFor({won: true, versus: true}), ['badminton-versus']);
  assert.equal(B.merge({v: 1, wins: [1, 0, 0]}, {v: 1, wins: [0, 2, 0], games: 4}).wins[1], 2);
});

test('the halls: Grefsenhallen and Hovseterhallen are found, take courts inside their real walls, the block leaves the patch', () => {
  global.window = globalThis;if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
  require('../grefsen-data.js');require('../holmenkollen-data.js');require('../sports-data.js');
  const District = require('../district.js'), GB = require('../game-badminton.js');
  const ds = window.DISTRICTS.filter(d => d.name === 'grefsen' || d.name === 'holmenkollen').map(d => District.decode(d));
  const before = ds.map(d => d.buildings.length), plans = GB.prepare(ds, window.SPORTS.halls, District);
  assert.deepEqual(plans.map(p => p.name).sort(), ['Grefsenhallen', 'Hovseterhallen']);
  for (const p of plans) {
    assert.ok(p.courts.length >= 1, p.name + ' has a court');assert.ok(Math.abs(Math.hypot(p.ring[1][0] - p.ring[0][0], p.ring[1][1] - p.ring[0][1]) - p.L) < 1e-6 && p.o === p.ring[0], 'the ring starts with the longest wall (the door wall)');assert.ok(p.H >= 7.5, 'tall enough for a clear');
    assert.ok(!p.d.buildings.some(b => b.id === p.id), 'the plain block is gone');
    const ins = (x, s) => {let r = false;for (let i = 0, j = p.ring.length - 1; i < p.ring.length; j = i++) {const a = p.ring[i], b = p.ring[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};
    for (const c of p.courts) for (const du of [-6.7, 6.7]) for (const dv of [-3.05, 3.05]) assert.ok(ins(c.c[0] + c.u[0] * du - c.u[1] * dv, c.c[1] + c.u[1] * du + c.u[0] * dv), p.name + ' court corner inside');
  }
  assert.equal(ds.reduce((n, d) => n + d.buildings.length, 0), before.reduce((a, b) => a + b, 0) - 2);
});

test('slow frames (big time steps) fly the same as small ones: no false net', () => {
  const from = {u: -2.6, y: 1.05, v: 1.1}, vel = B.solveShot(from, {u: 2.3, v: -1.2}, 1.0);
  for (const dt of [1 / 120, 1 / 30, .15, .25]) {
    const r = new B.Rally('you', 1);r.ball = {...from};r.hit('you', vel);let over = null;for (let t = 0; t < 4 && !over; t += dt) for (const e of r.step(dt)) if (e.type === 'over') over = e;
    assert.notEqual(over.why, 'into the net', 'dt ' + dt);
  }
  const a = {u: 0, y: 3, v: 0, vu: 50, vy: 0, vv: 0}, b = {...a};B.stepShuttle(a, .2);for (let i = 0; i < 24; i++) B.stepShuttle(b, .2 / 24);
  assert.ok(Math.abs(a.u - b.u) < .01 && Math.abs(a.y - b.y) < .01);
});

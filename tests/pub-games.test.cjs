// Pub games and quiz night (issue #256): darts 301, ten-pin scoring and the lane, shuffleboard, the quiz and its questions.
const test = require('node:test');
const assert = require('node:assert/strict');
const PG = require('../pub-games.js');
const QUIZ = require('../quiz-data.js');

test('the dart board: numbers, trebles, doubles, the bull', () => {
  assert.deepEqual([PG.dartScore(0, 0).score, PG.dartScore(.01, 0).score], [50, 25]);
  assert.equal(PG.dartScore(0, .103).score, 60);// treble 20
  assert.equal(PG.dartScore(0, .166).score, 40);// double 20
  assert.equal(PG.dartScore(0, .13).score, 20);
  assert.equal(PG.dartScore(0, -.13).score, 3);// 3 is at the bottom
  assert.equal(PG.dartScore(.13, 0).score, 6);// 6 is on the right
  assert.equal(PG.dartScore(-.13, 0).score, 11);// 11 on the left
  assert.equal(PG.dartScore(.13 * Math.sin(Math.PI / 10), .13 * Math.cos(Math.PI / 10)).score, 1);// next clockwise from 20
  assert.equal(PG.dartScore(0, .19).score, 0);assert.equal(PG.dartScore(0, .3).label, 'Missed the board');
  // a good throw with the right power lands near the aim
  const R = PG.rng(3);let near = 0;for (let i = 0; i < 200; i++) {const p = PG.throwDart({x: 0, y: .103}, .5, {x: 0, y: 0}, R);if (Math.hypot(p.x, p.y - .103) < .02) near++;}
  assert.ok(near > 150, `${near} of 200 within 2 cm`);
  assert.ok(PG.throwDart({x: 0, y: 0}, 1, {x: 0, y: 0}, () => .5).y > .1, 'too much power goes high');
});

test('301: visits of three, a bust, exactly 0 wins', () => {
  const D = new PG.Darts301();
  assert.deepEqual(D.throw({score: 60}), {});D.throw({score: 60});const v = D.throw({score: 60});assert.ok(v.turnOver);assert.equal(D.left, 121);
  D.throw({score: 60});D.throw({score: 60});const b = D.throw({score: 20});assert.ok(b.bust);assert.equal(D.left, 121, 'a bust counts nothing');
  D.throw({score: 60});D.throw({score: 57});const w = D.throw({score: 4});assert.ok(w.won && D.done);assert.equal(D.left, 0);assert.equal(D.darts, 9);
});

test('ten-pin scoring: a perfect game, spares, open frames, the 10th frame', () => {
  assert.equal(PG.score(Array(12).fill(10)).total, 300);assert.ok(PG.score(Array(12).fill(10)).done);
  assert.equal(PG.score(Array(21).fill(5)).total, 150);
  assert.equal(PG.score(Array(20).fill(0)).total, 0);assert.ok(PG.score(Array(20).fill(0)).done);
  const s = PG.score([10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1]);assert.equal(s.total, 167);assert.ok(s.done);
  const open = PG.score([10, 3]);assert.equal(open.frames[0].total, null, 'a strike waits for two balls');assert.equal(open.frame, 1);assert.equal(open.ball, 1);
  assert.deepEqual(PG.nextBall([10]), {frame: 1, ball: 0, fresh: true, done: false});
  assert.equal(PG.nextBall([...Array(18).fill(0), 10]).fresh, true);assert.equal(PG.nextBall([...Array(18).fill(0), 3, 7]).fresh, true);assert.equal(PG.nextBall([...Array(18).fill(0), 3, 4]).done, true);
  assert.deepEqual(PG.marks({rolls: [10]}), ['X']);assert.deepEqual(PG.marks({rolls: [7, 3]}), ['7', '/']);assert.deepEqual(PG.marks({rolls: [10, 10, 4]}, true), ['X', 'X', '4']);
  assert.deepEqual(PG.rollsRead(PG.rollsText([10, 7, 3, 0])), [10, 7, 3, 0]);
});

test('the lane: the pocket gives a strike or nearly, a gutter ball nothing, the same roll is the same everywhere', () => {
  const pocket = PG.simBowl({x0: .18, aim: -.008, speed: 8, spin: -.55, len: 14.45});
  assert.ok(PG.count(pocket.down) >= 8, `pocket: ${PG.count(pocket.down)} pins`);
  const again = PG.simBowl({x0: .18, aim: -.008, speed: 8, spin: -.55, len: 14.45});assert.equal(again.down, pocket.down);
  const gutter = PG.simBowl({x0: .45, aim: .06, speed: 7, spin: 0, len: 14.45});assert.equal(gutter.down, 0);assert.ok(gutter.gutter);
  const spare = PG.simBowl({x0: 0, aim: 0, speed: 7, spin: 0, len: 14.45, standing: 1 << 6});assert.equal(spare.down & ~(1 << 6), 0, 'only standing pins count');
  assert.ok(pocket.frames.length > 30 && pocket.frames[0].length === 3 + 30);
});

test('shuffleboard: slides, zones, knocking off, only the furthest player scores', () => {
  const T = PG.TABLE;
  const r = PG.simShuffle([], {p: 0, x0: 0, aim: 0, speed: Math.sqrt(2 * T.decel * (T.len - .15 - .1))});
  assert.equal(r.weights.length, 1);assert.ok(PG.zoneOf(r.weights[0].d) >= 2, `zone ${PG.zoneOf(r.weights[0].d)} at ${r.weights[0].d}`);
  const off = PG.simShuffle([], {p: 0, x0: 0, aim: 0, speed: 3});assert.equal(off.weights.length, 0, 'too hard: off the end');
  const short = PG.simShuffle([], {p: 0, x0: 0, aim: 0, speed: 1});assert.equal(short.weights.length, 0, 'short of the foul line');
  const hit = PG.simShuffle([{p: 1, x: 0, d: T.len - .3}], {p: 0, x0: 0, aim: 0, speed: 2.4});assert.ok(!hit.weights.some(w => w.p === 1 && Math.abs(w.d - (T.len - .3)) < .01), 'knocked');
  assert.deepEqual(PG.roundScore([{p: 0, d: T.len - .1}, {p: 0, d: T.len - .3}, {p: 1, d: T.len - .4}, {p: 0, d: T.len - .9}]), {p: 0, pts: 5});
  assert.equal(PG.zoneOf(T.len + .01), 4);assert.equal(PG.zoneOf(T.len - 2), 0);
});

test('quiz: every question has four different answers and exactly one right one', () => {
  const Q = PG.decode(QUIZ);
  assert.ok(Q.length >= 120, `${Q.length} questions`);
  const cats = new Set();
  for (const q of Q) {
    assert.ok(q.q.length > 10 && q.q.length < 140, q.q);assert.equal(q.a.length, 4, q.q);
    assert.equal(new Set(q.a.map(a => a.toLowerCase())).size, 4, `two answers alike: ${q.q}`);assert.ok(q.a.every(a => a.length > 0 && a.length <= 40), `answer too long: ${q.q}`);
    assert.ok('phtfsg'.includes(q.c) && q.c.length === 1, `category: ${q.q}`);cats.add(q.c);
  }
  assert.equal(cats.size, 6);assert.equal(new Set(Q.map(q => q.q)).size, Q.length, 'no question twice');
  assert.ok(Buffer.byteLength(QUIZ) < 25000, 'small');
});

test('quiz: the same seed gives the same round; the time says the question', () => {
  const Q = PG.decode(QUIZ), s = PG.seedOf('ABCD', 'pub-n1', 1000);
  const a = PG.round(s, Q), b = PG.round(s, Q);assert.deepEqual(a, b);assert.equal(a.length, 8);assert.equal(new Set(a.map(x => x.i)).size, 8);
  for (const r of a) {assert.deepEqual([...r.order].sort(), [0, 1, 2, 3]);assert.equal(r.order[r.right], 0);}
  assert.notDeepEqual(PG.round(PG.seedOf('ABCD', 'pub-n1', 1300), Q).map(x => x.i), a.map(x => x.i));
  assert.deepEqual(PG.phaseAt(1005, 1000), {q: 0, phase: 'answer', left: 15});assert.equal(PG.phaseAt(1022, 1000).phase, 'reveal');assert.equal(PG.phaseAt(1026, 1000).q, 1);
  assert.equal(PG.phaseAt(1000 + 8 * 25 + 1, 1000).phase, 'board');assert.equal(PG.phaseAt(1000 + PG.LENGTH, 1000).phase, 'over');
  const ans = a.map((r, k) => k < 5 ? String(r.right) : String((r.right + 1) % 4)).join('');assert.equal(PG.quizPoints(ans, a), 5);assert.equal(PG.quizPrize(8), 260);
});

test('turns: the fewest throws first, then who came first', () => {
  assert.equal(PG.turnOf([{id: 'b', n: 3, at: 5}, {id: 'a', n: 3, at: 9}, {id: 'c', n: 6, at: 1}]), 'b');
  assert.equal(PG.turnOf([{id: 'b', n: 3, at: 5}, {id: 'a', n: 2, at: 9}]), 'a');assert.equal(PG.turnOf([]), null);
  const s = PG.readSave(null);assert.equal(PG.better(s, 'darts', 30), true);assert.equal(PG.better(s, 'darts', 40), false);assert.equal(PG.better(s, 'bowl', 120), true);
  assert.equal(PG.merge(s, {darts: 21, bowl: 99}).darts, 21);assert.equal(PG.merge(s, {darts: 21, bowl: 99}).bowl, 120);
});

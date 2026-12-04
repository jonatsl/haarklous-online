// Pennyboard tricks with a person's timing (issue #302): the board's own physics (game-pennyboard.js) and the trick rules
// (skate-tricks.js) wired as game-skatepark.js wires them, fed with button presses a person makes (a little early, a little late).
// Before: a plain ollie was no trick, a spin had to be let go within about 0.1 s, a flip pressed 0.1 s late bailed, and the board
// at Jordal lay behind the back wall of the bank.
const test = require('node:test');
const assert = require('node:assert/strict');
const PB = require('../game-pennyboard.js');
const SK = require('../skate-tricks.js');
const RACES = require('../races-data.js');

// script(t) -> held buttons {push, jump, spinL, spinR, kick, heel, hold, stick}; presses are the frames a button goes down.
function ride(script, T = 8) {
  const b = PB.newBoard(0, 0, 0, 0), S = SK.newState(), env = {ground: () => 0, surface: () => 'tile'}, out = {tricks: [], banked: [], fell: null};
  let prev = {};
  for (let k = 0; k < T * 60; k++) {
    const i = script(k / 60), last = prev, down = n => !!i[n] && !last[n];prev = i;
    const ev = PB.step(b, {push: !!i.push, brake: 0, steer: 0, jump: down('jump')}, 1 / 60, env);
    if (b.fell) {out.fell = b.fell;break;}
    if (b.air && !S.inAir) SK.airStart(S);
    if (S.inAir) {
      SK.air(S, {spinL: !!i.spinL, spinR: !!i.spinR, kick: down('kick'), heel: down('heel')}, 1 / 60);
      if (ev.includes('land')) {const r = SK.land(S);if (!r.ok) {out.fell = 'bail ' + r.why;break;}out.tricks.push(...r.tricks);}
    } else {
      const m = SK.manual(S, {hold: !!i.hold, stick: i.stick || 0}, 1 / 60, Math.abs(b.v));
      if (m === 'bail') {out.fell = 'balance';break;}if (m === 'end' && S.combo) out.tricks.push(S.combo.list[S.combo.list.length - 1]);
    }
    const r = SK.tick(S, 1 / 60);if (r) out.banked.push({total: r.banked, list: r.list, mult: r.mult});
  }
  return out;
}
const at = (t, from, len = .1) => t >= from && t < from + len;

test('an ollie is a trick, and two in a row are a combo of 2 (issue #302)', () => {
  const one = ride(t => ({push: t < 2, jump: at(t, 2.5)}));
  assert.equal(one.fell, null);assert.deepEqual(one.tricks, ['Ollie']);assert.deepEqual(one.banked.map(b => b.total), [SK.PTS.ollie]);
  // the second ✕ anywhere from just after the landing to a second later
  for (const gap of [.6, 1, 1.4, 1.9]) {
    const two = ride(t => ({push: t < 2, jump: at(t, 2.5) || at(t, 2.5 + gap)}));
    assert.equal(two.fell, null, `gap ${gap}`);assert.deepEqual(two.banked.map(b => [b.mult, b.total]), [[2, 2 * 2 * SK.PTS.ollie]], `gap ${gap} s: ${JSON.stringify(two.banked)}`);
  }
});

test('a spin: a tap or a short hold of R1 / L1, early or late, lands as a 180 (it finishes the half turn) (issue #302)', () => {
  for (const start of [-.1, 0, .05, .1]) for (const len of [.05, .12, .2, .3]) for (const side of ['spinR', 'spinL']) {
    const r = ride(t => ({push: t < 2, jump: at(t, 2.5), [side]: at(t, 2.5 + start, len + Math.max(0, -start))}), 5);
    assert.equal(r.fell, null, `${side} from ${start} s for ${len} s: ${r.fell}`);
    assert.match(r.tricks[0] || '', /180/, `${side} from ${start} s for ${len} s: ${r.tricks}`);
  }
  // held on for most of a flight off a ramp it is a 360; let go at 90° and land at once (too late) it is still a bail
  const crooked = SK.newState();SK.airStart(crooked);SK.air(crooked, {spinR: true}, Math.PI / 2 / SK.T.SPIN);assert.equal(SK.land(crooked).ok, false);
});

test('a flip: △ or ○ after ✕ (up to 0.25 s late, a person reacting) lands clean; ○ held while rolling is a manual (issue #302)', () => {
  for (const late of [0, .05, .1, .15, .2, .25]) for (const [btn, name] of [['kick', 'Kickflip'], ['heel', 'Heelflip']]) {
    const r = ride(t => ({push: t < 2, jump: at(t, 2.5), [btn]: at(t, 2.5 + late)}), 5);
    assert.equal(r.fell, null, `${btn} ${late} s late: ${r.fell}`);assert.deepEqual(r.tricks, [name], `${btn} ${late} s late`);
  }
  // a manual: hold ○ for half a second, no balancing needed for that long
  const m = ride(t => ({push: t < 2, hold: t > 2.3 && t < 2.9}), 5);
  assert.equal(m.fell, null);assert.deepEqual(m.tricks, ['Manual']);assert.equal(m.banked.length, 1);
  // an ollie, then a manual right after it: one combo of 2
  const om = ride(t => ({push: t < 2, jump: at(t, 2.5), hold: t > 3.2 && t < 3.8}), 6);
  assert.equal(om.fell, null);assert.deepEqual(om.banked.map(b => b.list), [['Ollie', 'Manual']]);
});

test('each park\'s pennyboard lies on open ground with a run-up you can ride (issue #302)', () => {
  const pairs = f => {const o = [];for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
  const inside = (p, r) => {let c = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const a = r[i], b = r[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
  for (const p of RACES.parks) {
    const u = [Math.sin(p.yaw), Math.cos(p.yaw)], n = [u[1], -u[0]], L = (a, b) => [p.c[0] + u[0] * a + n[0] * b, p.c[1] + u[1] * a + n[1] * b], ring = pairs(p.ring);
    const items = SK.layout(p).map(o => {const ca = Math.cos(o.yaw), sa = Math.sin(o.yaw), deck = o.k === 'bank' ? 1.2 : 0;
      return {o, c: [[-o.L / 2, -o.W / 2], [o.L / 2 + deck, -o.W / 2], [o.L / 2 + deck, o.W / 2], [-o.L / 2, o.W / 2]].map(([f, sd]) => [o.a + f * ca - sd * sa, o.b + f * sa + sd * ca])};});
    const dist = (q, it) => {if (inside(q, it.c)) return 0;let m = 1e9;for (let i = 0; i < 4; i++) {const a = it.c[i], b = it.c[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy)));m = Math.min(m, Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]));}return m;};
    const s = SK.boardSpot(p);
    assert.ok(items.every(it => dist([s.a, s.b], it) > 1.5), `${p.id}: the board lies clear of every ramp, rail and ledge`);
    // riding on along +a: at least 3 m of flat ground, then the edge or the low end of something to ride (never a wall)
    let first = null;for (let d = 0; d < 40 && !first; d += .25) {const q = [s.a + d, s.b];const it = items.find(x => dist(q, x) < .3);if (it) first = {d, it};else if (!inside(L(q[0], q[1]), ring)) first = {d, edge: true};}
    assert.ok(first && first.d >= 3, `${p.id}: a run-up of ${first && first.d} m`);
    if (first.it) {const o = first.it.o, up = (o.k === 'kicker' || o.k === 'bank' || o.k === 'funbox') ? (o.k === 'funbox' || Math.cos(o.yaw) > .5) : true;assert.ok(up, `${p.id}: the run-up meets the back of a ${o.k}`);}
  }
});

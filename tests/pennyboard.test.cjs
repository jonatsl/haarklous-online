// The pink pennyboard (issue #195): pushing, coasting, downhill, carving, the foot brake, kerbs, stairs and surfaces.
const test = require('node:test');
const assert = require('node:assert/strict');
const PB = require('../game-pennyboard.js');
const P = require('../game-progress.js');

// A world: ground(x, z) height and one surface everywhere. The board rides toward -z (yaw 0).
const world = (surface = 'asphalt', h = () => 0) => ({ground: (x, z) => h(x, z), surface: () => surface});
const run = (b, inp, T, env, dt = 1 / 60) => {let ev = [];for (let t = 0; t < T; t += dt) ev = ev.concat(PB.step(b, typeof inp === 'function' ? inp(t, b) : inp, dt, env));return ev;};
const kmh = v => v * 3.6;

test('pushing: each push adds speed, a held button keeps the rhythm, about 18 km/h on the flat', () => {
  const b = PB.newBoard(0, 0, 0, 0), ev = run(b, {push: true}, .35, world());
  assert.equal(ev.filter(e => e === 'push').length, 1, 'one push in the first 0.35 s');
  const one = b.v;assert.ok(one > .5 && one < 1.2, `one push gives ${one.toFixed(2)} m/s`);
  run(b, {push: true}, 20, world());
  assert.ok(kmh(b.v) > 16 && kmh(b.v) < 20, `top speed pushing on the flat: ${kmh(b.v).toFixed(1)} km/h`);
  assert.ok(b.pushes > 25 && b.pushes < 32, `a push about every 0.7 s (${b.pushes} in 20.35 s)`);
  // Mashing the button does not push faster than the rhythm.
  const c = PB.newBoard(0, 0, 0, 0);run(c, t => ({push: Math.floor(t * 20) % 2 === 0}), 5, world());
  assert.ok(c.pushes <= 8, `tapping fast: ${c.pushes} pushes in 5 s`);
});

test('coasting: it rolls far on asphalt, much less on gravel and grass, and stops on the flat', () => {
  const dist = surface => {const b = PB.newBoard(0, 0, 0, 0);b.v = 5;run(b, {}, 60, world(surface));assert.equal(b.v, 0, `${surface}: stopped`);return -b.z;};
  const a = dist('asphalt'), g = dist('gravel'), gr = dist('grass');
  assert.ok(a > 60, `asphalt: ${a.toFixed(1)} m from 18 km/h`);
  assert.ok(g < a / 4 && gr < g, `gravel ${g.toFixed(1)} m, grass ${gr.toFixed(1)} m`);
  // Pushing on grass hardly works.
  const b = PB.newBoard(0, 0, 0, 0);run(b, {push: true}, 10, world('grass'));assert.ok(kmh(b.v) < 6, `pushing on grass: ${kmh(b.v).toFixed(1)} km/h`);
});

test('downhill: gravity along the slope makes it fast, the speed wobble starts over 35 km/h; a gentle slope does not start it', () => {
  const slope = k => world('asphalt', (x, z) => k * z);// the ground falls toward -z
  const b = PB.newBoard(0, 0, 0, 0);run(b, {}, 40, slope(.06));
  assert.ok(kmh(b.v) > 33 && kmh(b.v) < 45, `6 % downhill after 40 s: ${kmh(b.v).toFixed(1)} km/h`);
  assert.ok(b.wob > 0, 'it wobbles');assert.equal(b.fell, null);
  const c = PB.newBoard(0, 0, 0, 0);run(c, {}, 5, slope(.01));assert.equal(c.v, 0, 'standing on a 1 % slope it stays');
  // Uphill it slows down faster than on the flat.
  const up = PB.newBoard(0, 0, 0, 0), flat = PB.newBoard(0, 0, 0, 0);up.v = flat.v = 4;run(up, {}, 2, slope(-.05));run(flat, {}, 2, world());
  assert.ok(up.v < flat.v - .7, `uphill ${up.v.toFixed(2)} m/s, flat ${flat.v.toFixed(2)} m/s`);
});

test('carving: leaning turns the board, tighter at full lean, wider when the wheels would slide; standing still it kick-turns', () => {
  const radius = (v, steer) => {const b = PB.newBoard(0, 0, 0, 0);b.v = v;run(b, {steer}, .5, world());const y0 = b.yaw, v0 = b.v;run(b, {steer}, .5, world());return (v0 + b.v) / 2 * .5 / Math.abs(b.yaw - y0);};
  const full = radius(2, 1), half = radius(2, .5), fast = radius(6, 1);
  assert.ok(full > 1.3 && full < 2.3, `full lean at 2 m/s: radius ${full.toFixed(2)} m`);
  assert.ok(half > full * 1.6, `half lean: ${half.toFixed(2)} m`);
  assert.ok(fast > 3.5, `full lean at 6 m/s: ${fast.toFixed(2)} m (grip limit)`);
  const right = PB.newBoard(0, 0, 0, 0);right.v = 3;run(right, {steer: 1}, .5, world());assert.ok(right.yaw < 0 && right.x > 0, 'steer right turns right');
  const still = PB.newBoard(0, 0, 0, 0);run(still, {steer: -1}, 1, world());assert.ok(still.yaw > 1.5 && Math.hypot(still.x, still.z) < .01, 'kick turn on the spot');
});

test('foot brake: from 18 km/h to a stop in under 2 s and about 4 m', () => {
  const b = PB.newBoard(0, 0, 0, 0);b.v = 5;let t = 0;
  while (b.v > 0 && t < 5) {PB.step(b, {brake: 1}, 1 / 60, world());t += 1 / 60;}
  assert.ok(t < 2, `${t.toFixed(2)} s`);assert.ok(-b.z < 4.5, `${(-b.z).toFixed(2)} m`);assert.equal(b.v, 0, 'it does not roll back');
});

test('kerbs: fast into one you fall, slow the wheels stop, an ollie clears it, rolling off one is a small drop', () => {
  const kerb = world('asphalt', (x, z) => z < -3 ? .12 : 0);
  const fast = PB.newBoard(0, 0, 0, 0);fast.v = 4;assert.ok(run(fast, {}, 2, kerb).includes('fall'));assert.equal(fast.fell, 'kerb');
  const slow = PB.newBoard(0, 0, 0, 0);slow.v = 1;const ev = run(slow, {}, 6, kerb);
  assert.ok(ev.includes('stop') && !slow.fell && slow.v === 0 && slow.z > -3.01, `slow: stopped at the kerb (z ${slow.z.toFixed(2)})`);
  const hop = PB.newBoard(0, 0, 0, 0);hop.v = 4;const e2 = run(hop, (t, b) => ({jump: b.z < -2.3 && b.z > -2.6}), 2, kerb);
  assert.deepEqual(e2, ['pop', 'land']);assert.equal(hop.fell, null);assert.ok(Math.abs(hop.y - .12) < 1e-9 && hop.z < -5, 'on top of the kerb, riding on');
  const down = PB.newBoard(0, 0, 0, 0);down.v = 4;assert.deepEqual(run(down, {}, 2, world('asphalt', (x, z) => z < -2 ? -.12 : 0)), ['land']);assert.equal(down.fell, null);
});

test('stairs, walls and hard landings throw you off; a walk-pace bump into a wall only stops you', () => {
  const stairs = world('asphalt', (x, z) => z > -2 ? 0 : -Math.ceil((-2 - z) / .3) * .17);
  const b = PB.newBoard(0, 0, 0, 0);b.v = 3;run(b, {}, 2, stairs);assert.equal(b.fell, 'stairs');
  const wall = {...world(), move: (p, d) => ({x: p.x + d.x, z: Math.max(-2, p.z + d.z)})};
  const w = PB.newBoard(0, 0, 0, 0);w.v = 4;run(w, {}, 2, wall);assert.equal(w.fell, 'wall');
  const s = PB.newBoard(0, 0, 0, 0);s.v = 1.5;run(s, {}, 3, wall);assert.equal(s.fell, null);assert.ok(s.v < .1 && s.z >= -2, 'stopped at the wall');
  const drop = world('asphalt', (x, z) => z < -2 ? -2.5 : 0), d = PB.newBoard(0, 0, 0, 0);d.v = 4;run(d, {}, 3, drop);assert.equal(d.fell, 'landing');
});

test('the saved state: owned, where you left it, how far you rode; part of the account progress', () => {
  assert.deepEqual(PB.load(null), {owned: false, placed: null, dist: 0});
  const s = PB.load(PB.save({owned: true, placed: {x: 1.234, y: 2, z: -3, yaw: .5}, dist: 812.6}));
  assert.deepEqual(s, {owned: true, placed: {x: 1.23, y: 2, z: -3, yaw: .5}, dist: 813});
  assert.equal(PB.load('{"owned":false,"placed":{"x":1,"y":1,"z":1,"yaw":1}}').placed, null, 'no board lies anywhere before you have one');
  assert.equal(PB.load('not json').owned, false);
  assert.ok(P.KEYS.includes(PB.KEY) && !P.SETTINGS.includes(PB.KEY));
});

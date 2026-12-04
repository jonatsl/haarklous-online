// Your dog on the lead, frame by frame (game-pets.js with three.js in Node): where it walks while you walk, turn, stop and pass
// a place with no room beside you (issue #260 follow-up: the dog walks where you can see it).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'), vm = require('node:vm'), fs = require('node:fs');
const ROOT = path.join(__dirname, '..');

function load() {
  if (!globalThis.GamePets) {
    globalThis.window = globalThis;if (!globalThis.addEventListener) globalThis.addEventListener = () => {};
    const warn = console.warn;console.warn = () => {};
    try {vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'vendor/three.min.js'), 'utf8'));} finally {console.warn = warn;}
    require(path.join(ROOT, 'pets.js'));vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'game-pets.js'), 'utf8'));
  }
  return globalThis.GamePets;
}
function walkWith(room, dt = 1 / 30) {
  const GP = load(), T = globalThis.THREE, player = {x: 0, z: 0, feet: 0, yaw: 0, pitch: 0, eye: 1.65, mode: 'foot'};
  const P = GP.create({T, scene: new T.Scene(), audio: null, store: {getItem: () => null, setItem() {}}, hooks: {player, groundAt: () => 0, surfaceAt: () => 'asphalt', room, parks: []}});
  P.give(0, 0, 0);
  const rel = () => {const d = P.D, dx = d.x - player.x, dz = d.z - player.z, fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);return {ahead: dx * fx + dz * fz, left: dx * -Math.cos(player.yaw) + dz * Math.sin(player.yaw), d: Math.hypot(dx, dz)};};
  const run = (secs, fn) => {let worst = 0;for (let i = 0; i < secs / dt; i++) {if (fn) fn(dt);P.tick(dt, {});worst = Math.max(worst, rel().d);}return worst;};
  const go = (v, turn = 0) => d => {player.yaw += turn * d;player.x += -Math.sin(player.yaw) * v * d;player.z += -Math.cos(player.yaw) * v * d;};
  return {P, player, rel, run, go};
}

test('walking straight: it keeps its place a little ahead and to your left', () => {
  const w = walkWith(() => true);
  w.run(2.5);w.run(5, w.go(1.4));
  const r = w.rel();
  assert.ok(r.ahead > 1.6 && r.ahead < 2.2, `ahead ${r.ahead}`);
  assert.ok(r.left > .6 && r.left < .9, `left ${r.left}`);
});

test('a fast half turn: it swings round to your new front without running off, then you stop and it stays in front', () => {
  const w = walkWith(() => true);
  w.run(2.5);w.run(3, w.go(1.4));
  const worst = w.run(1, w.go(1.3, Math.PI));
  assert.ok(worst < 3.5, `at most ${worst} m from you while turning`);
  w.run(2, w.go(1.4));
  let r = w.rel();assert.ok(r.ahead > 1.4 && r.left > .4, `after the turn: ahead ${r.ahead}, left ${r.left}`);
  w.run(3);r = w.rel();
  assert.ok(r.ahead > 1.2 && r.ahead < 2.4 && r.left > .5, `stopped: ahead ${r.ahead}, left ${r.left}`);
  assert.equal(w.P.D.speed < .05, true);
});

test('no room beside you (a narrow door): it falls in behind you on your path, out of your way', () => {
  let narrow = false;const w = walkWith(() => !narrow);
  w.run(2.5);w.run(3, w.go(1.4));
  narrow = true;w.run(3, w.go(1.2));
  const r = w.rel();
  assert.ok(r.ahead < -.9 && r.ahead > -2.5, `behind you: ${r.ahead}`);
  assert.ok(r.d >= 1, 'never under your feet');
  narrow = false;w.run(3, w.go(1.4));
  assert.ok(w.rel().ahead > 1.4, 'room again: back in front');
});

test('slow frames (4 a second): on your path it still keeps up', () => {
  const w = walkWith(() => false, .25);
  w.run(2);w.run(8, w.go(1.4));
  assert.ok(w.rel().d < 2.5, `${w.rel().d} m behind`);
});

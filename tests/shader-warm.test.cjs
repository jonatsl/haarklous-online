// Shaders compiled behind the loading and start screens (issue #272, shader-warm.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const SW = require('../shader-warm.js');

test('every pass is compiled; the state turns ready when all are done', async () => {
  const seen = [];let resolve;const done = new Promise(r => {resolve = r;});
  const renderer = {info: {programs: [1, 2, 3]}, compileAsync: (s, c) => {seen.push([s, c]);return s === 'b' ? done : Promise.resolve(s);}};
  let told = null;const st = SW.start(renderer, [['a', 'ca'], ['b', 'cb'], [null, 'x']], {later: () => {}, onDone: s => {told = s;}});
  assert.deepEqual(seen, [['a', 'ca'], ['b', 'cb']]);
  assert.equal(st.pending, true);
  await new Promise(r => setImmediate(r));assert.equal(st.pending, true, 'b is still compiling');
  resolve();await new Promise(r => setImmediate(r));
  assert.equal(st.pending, false);assert.equal(st.ready, true);assert.equal(st.programs, 3);assert.equal(told, st);
});

test('it never waits forever, and a failure does not stop the game', async () => {
  let fire = null;const st = SW.start({compileAsync: () => new Promise(() => {})}, [['a', 'c']], {later: f => {fire = f;}});
  assert.equal(st.pending, true);fire();assert.equal(st.pending, false);assert.equal(st.ready, false);
  const bad = SW.start({compileAsync: () => {throw new Error('no');}}, [['a', 'c']], {later: () => {}});
  await new Promise(r => setImmediate(r));assert.equal(bad.pending, false);assert.equal(bad.failed, 1);
  const rej = SW.start({compileAsync: () => Promise.reject(new Error('no'))}, [['a', 'c']], {later: () => {}});
  await new Promise(r => setImmediate(r));assert.equal(rej.pending, false);assert.equal(rej.failed, 1);
});

test('without compileAsync (an old three.js) nothing waits', () => {
  const st = SW.start({}, [['a', 'c']]);assert.equal(st.pending, false);
  assert.equal(SW.start(null, []).pending, false);
});

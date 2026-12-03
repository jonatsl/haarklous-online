const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../game-beds.js');
const P = require('../game-progress.js');

const bed = (id, cx, cz, y = 0, name = id) => ({id, name, y, pts: B.bedQuad(cx, cz, 1.4, 2, 0)});

test('the spawn point falls back to the normal start when the bed is no longer yours (issue #185)', () => {
  const saved = {bed: 'flat:t3-5L:1', name: 'your bed in a flat', x: 1, y: 2, z: 3, yaw: .5};
  // No bed saved: the normal start.
  assert.deepEqual(B.resolve(null, () => true), {spot: null, drop: false});
  // Your bed: start there.
  assert.deepEqual(B.resolve(saved, () => true), {spot: saved, drop: false});
  // Sold the flat (or the bed is gone): the normal start, and the saved bed is forgotten.
  assert.deepEqual(B.resolve(saved, () => false), {spot: null, drop: true});
  // Not known yet (the list of who owns which flat has not come from the server): the normal start this time, the bed is kept.
  assert.deepEqual(B.resolve(saved, () => undefined), {spot: null, drop: false});
});

test('□ at a bed sets the spawn point; at the same bed again it resets it', () => {
  const a = bed('17a-bed', 0, 0), b = bed('r501-1', 50, 50), stand = {x: 1.2, y: 0, z: 0, yaw: 1};
  const r1 = B.use(null, a, stand);assert.equal(r1.action, 'set');assert.deepEqual(r1.next, {bed: '17a-bed', name: '17a-bed', x: 1.2, y: 0, z: 0, yaw: 1});
  assert.equal(B.use(r1.next, b, stand).action, 'set');assert.equal(B.use(r1.next, b, stand).next.bed, 'r501-1');
  assert.deepEqual(B.use(r1.next, a, stand), {next: null, action: 'reset'});
});

test('a saved spawn is read back only when it is whole', () => {
  assert.deepEqual(B.parse(JSON.stringify({bed: 'r501-2', name: 'x', x: 1, y: 2, z: 3, yaw: 4})), {bed: 'r501-2', name: 'x', x: 1, y: 2, z: 3, yaw: 4});
  for (const t of ['', 'nonsense', 'null', '{}', JSON.stringify({bed: '', x: 1, y: 2, z: 3}), JSON.stringify({bed: 'a', x: 1, y: 'up', z: 3})]) assert.equal(B.parse(t), null, t);
  assert.equal(B.parse(JSON.stringify({bed: 'a', x: 1, y: 2, z: 3})).yaw, 0);
});

test('the bed prompt: beside the bed, on its floor, looking at it', () => {
  const beds = [bed('a', 0, 0), bed('b', 4, 0)], east = {x: 1, z: 0}, west = {x: -1, z: 0};
  // 0.5 m east of bed a's east side (x = 0.7), looking west at it.
  assert.equal(B.near(beds, {x: 1.2, z: 0, feet: 0}, west).id, 'a');
  // Looking away from it: no bed.
  assert.equal(B.near(beds, {x: 1.2, z: 0, feet: 0}, east), null);
  // Between the two (bed b's west side is x = 3.3), looking east: bed b.
  assert.equal(B.near(beds, {x: 2.8, z: 0, feet: 0}, east).id, 'b');
  // Too far, or a floor up or down: no bed.
  assert.equal(B.near(beds, {x: 2, z: 0, feet: 0}, west), null);
  assert.equal(B.near(beds, {x: 1.2, z: 0, feet: 2.85}, west), null);
  // A turned bed: its corners turn with it.
  const q = B.bedQuad(0, 0, 1, 2, Math.PI / 2);assert.ok(Math.abs(Math.max(...q.map(p => p[0])) - 1) < 1e-9 && Math.abs(Math.max(...q.map(p => p[1])) - .5) < 1e-9);
  assert.equal(B.distToQuad(q, 0, 0).d, 0);assert.ok(Math.abs(B.distToQuad(q, 0, 1.5).d - 1) < 1e-9);
});

test('the module: your own beds are yours, a flat\'s bed only when the server says it is your flat', () => {
  const store = new Map(), S = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
  const apartment = {proposal: {furniture: [{id: 'bed', kind: 'bed', x: 2, z: 9, width: 1.4, depth: 2, rotation: Math.PI / 2}, {id: 'sofa', kind: 'sofa', x: 0, z: 0, width: 2, depth: 1}]}};
  let mine;const homes = {byId: new Map([['t1-2L', {}], ['t1-3R', {}]]), built: new Map([['t1-2L', {}]]), bedsOf: id => [{id: `flat:${id}:1`, name: `your bed in ${id}`, y: -5.7, pts: B.bedQuad(30, 30, 1.2, 2)}]};
  const M = B.create({store: S, apartment, homes, mine: () => mine});
  assert.deepEqual(M.list().map(b => b.id), ['17a-bed', 'flat:t1-2L:1']);
  assert.equal(M.owns('17a-bed'), true);assert.equal(M.owns('r501-1'), false);assert.equal(M.owns('flat:nowhere:1'), false);
  mine = undefined;assert.equal(M.owns('flat:t1-2L:1'), undefined);
  mine = 't1-2L';assert.equal(M.owns('flat:t1-2L:1'), true);
  // Sleep in the flat's bed: saved; the start uses it while it is yours.
  M.sleep(M.list()[1], {x: 31, y: -5.7, z: 30, yaw: 0});assert.equal(B.parse(store.get(B.KEY)).bed, 'flat:t1-2L:1');
  assert.equal(M.current().bed, 'flat:t1-2L:1');
  // Not known for a while: not used, not forgotten.
  mine = undefined;assert.equal(M.current(), null);assert.ok(store.has(B.KEY));
  // Sold: forgotten, with a notice.
  mine = null;let lost = '';assert.equal(M.current(n => {lost = n;}), null);assert.equal(store.has(B.KEY), false);assert.equal(lost, 'your bed in t1-2L');
  // The account's progress replaces the saved text: the module reads it again.
  store.set(B.KEY, JSON.stringify({bed: '17a-bed', name: 'your bed', x: 1, y: 0, z: 9, yaw: 0}));assert.equal(M.current().bed, '17a-bed');assert.equal(M.isSpawn('17a-bed'), true);
  // The same bed again resets it.
  M.sleep(M.list()[0], {x: 1, y: 0, z: 9, yaw: 0});assert.equal(store.has(B.KEY), false);assert.equal(M.current(), null);
});

test('the spawn point is part of the account progress', () => {
  assert.ok(P.KEYS.includes(B.KEY));assert.ok(!P.SETTINGS.includes(B.KEY));
  assert.equal(P.hasProgress({[B.KEY]: JSON.stringify({bed: '17a-bed', x: 1, y: 0, z: 9})}), true);
});

test('no bed prompt through a wall', () => {
  const beds = [{id: 'a', name: 'a', y: 0, pts: B.bedQuad(0, 0, 1.4, 2, 0)}], west = {x: -1, z: 0};
  assert.equal(B.near(beds, {x: 1.2, z: 0, feet: 0}, west, B.REACH, () => false), null);
  let seen = null;assert.equal(B.near(beds, {x: 1.2, z: 0, feet: 0}, west, B.REACH, (b, q) => {seen = q;return true;}).id, 'a');
  assert.ok(Math.abs(seen.x - .7) < 1e-9 && Math.abs(seen.z) < 1e-9, 'the nearest point of the bed is passed on');
});

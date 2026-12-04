// Issue #272: the main scene's shaders always see the same number of lamps (light-pool.js).
const test = require('node:test');
const assert = require('node:assert');
const LP = require('../light-pool.js');

// a small stand-in for three.js: objects with parents, visibility, layers and a world position
function fakeThree() {
  class Object3D {
    constructor() {this.children = [];this.parent = null;this.visible = true;this.layers = {mask: 1};this.userData = {};this.position = {x: 0, y: 0, z: 0, set(x, y, z) {this.x = x;this.y = y;this.z = z;}};this.matrixWorld = {elements: new Array(16).fill(0)};}
    add(o) {o.parent = this;this.children.push(o);return this;}
    remove(o) {this.children = this.children.filter(c => c !== o);o.parent = null;}
    at(x, y, z) {this.matrixWorld.elements[12] = x;this.matrixWorld.elements[13] = y;this.matrixWorld.elements[14] = z;return this;}
    updateMatrixWorld() {this.at(this.position.x, this.position.y, this.position.z);}
  }
  class Color {constructor(c = 0) {this.c = c;}copy(o) {this.c = o.c;return this;}}
  class PointLight extends Object3D {constructor(color, intensity = 1, distance = 0, decay = 2) {super();this.isPointLight = true;this.color = new Color(color);this.intensity = intensity;this.distance = distance;this.decay = decay;this.castShadow = false;}}
  return {Object3D, PointLight, Scene: Object3D};
}

test('pick: the lamps with the lowest score, in order', () => {
  const list = [{score: 5}, {score: -1}, {score: 3}, {score: -Infinity}, {score: 9}];
  assert.deepStrictEqual(LP.pick(list, 3).map(c => c.score), [-Infinity, -1, 3]);
  assert.deepStrictEqual(LP.pick(list.slice(0, 2), 4).map(c => c.score), [-1, 5]);
});

test('the shaders always see `size` lamps; the nearest lit ones lend their light; hidden, dark and other-scene lamps do not', () => {
  const T = fakeThree();
  assert.strictEqual(LP.install(T), true);
  assert.strictEqual(LP.install(T), false);
  const scene = new T.Scene(), other = new T.Scene(), camera = new T.Object3D().at(0, 0, 0);
  const pool = LP.create({T, scene, size: 3});
  const lamp = (x, intensity, distance, parent = scene) => {const l = new T.PointLight(0xffffff, intensity, distance);l.at(x, 0, 0);parent.add(l);return l;};
  const near = lamp(5, 2, 10), mid = lamp(20, 3, 10), far = lamp(200, 1, 10), off = lamp(1, 0, 10);
  const hall = new T.Object3D();scene.add(hall);const inHall = lamp(2, 4, 6, hall);hall.visible = false;
  const elsewhere = lamp(0, 1, 10, other);
  pool.update(camera);
  const shown = pool.pool.filter(p => p.intensity > 0).map(p => p.intensity);
  assert.deepStrictEqual(shown, [2, 3, 1]);// near, mid, far (the hidden hall and the dark lamp not)
  for (const l of [near, mid, far, off, inHall]) assert.strictEqual(l.layers.mask, 0, 'the scene lamp itself is out of the shaders');
  assert.strictEqual(elsewhere.layers.mask, 1, 'a lamp in another scene works as before');
  assert.strictEqual(pool.pool.length, 3);
  // the hall is shown: its lamp (score 2 - 6) comes after the near one (5 - 10) and before the mid one; the far one drops out; the count stays 3
  hall.visible = true;pool.update(camera);
  assert.deepStrictEqual(pool.pool.map(p => p.intensity), [2, 4, 3]);
  assert.deepStrictEqual(pool.pool.map(p => p.position.x), [5, 2, 20]);
  // everything off: the pool lamps are dark, still 3 of them
  for (const l of [near, mid, far, inHall]) l.intensity = 0;
  pool.update(camera);
  assert.deepStrictEqual(pool.pool.map(p => p.intensity), [0, 0, 0]);
  // a lamp moved to another scene gets its layers back
  scene.remove(near);other.add(near);pool.update(camera);
  assert.strictEqual(near.layers.mask, 1);
  assert.strictEqual(pool.stats.lamps, 6);
});

// The water reflects the sky dome (issue #272, sky-reflection.js): the map is made again only when the sky changed.
const test = require('node:test');
const assert = require('node:assert/strict');
const SR = require('../sky-reflection.js');
const U = () => ({sun: {value: {x: .3, y: .8, z: .5}}, overcast: {value: .2}, night: {value: 0}, lowSun: {value: 0}, stars: {value: 0}, moonOn: {value: 0},
  hor: {value: {r: .1, g: .2, b: .3}}, zen: {value: {r: .1, g: .2, b: .3}}, cloudLit: {value: {r: 0, g: 0, b: 0}}, dusk: {value: {r: 0, g: 0, b: 0}}, moon: {value: {x: 0, y: -1, z: 0}}});

test('the signature changes with the sky, not with tiny steps', () => {
  const a = U(), b = U();b.sun.value.x += .001;assert.equal(SR.signature(a), SR.signature(b));
  const c = U();c.sun.value.y = .5;assert.notEqual(SR.signature(a), SR.signature(c));
  const d = U();d.night.value = .5;assert.notEqual(SR.signature(a), SR.signature(d));
  const e = U();e.overcast.value = .9;assert.notEqual(SR.signature(a), SR.signature(e));
  assert.equal(typeof SR.signature({}), 'string');
});

test('the map is made for registered materials, again only when the sky changed', () => {
  let made = 0, disposed = 0;
  const T = {PMREMGenerator: function () {this.fromScene = () => ({texture: {id: ++made}, dispose: () => {disposed++;}});}, Scene: function () {this.add = () => {};}, Mesh: function () {}, SphereGeometry: function () {}};
  const sky = {uniforms: U()}, s = SR.create({T, renderer: {}, sky, every: 1});
  s.tick(5);assert.equal(made, 0, 'nothing registered: nothing made');
  const m = {envMap: null};s.add(m);s.tick(1);assert.equal(made, 1);assert.equal(m.envMap.id, 1);assert.equal(m.needsUpdate, true);
  s.tick(1);assert.equal(made, 1, 'the same sky: not made again');
  sky.uniforms.sun.value.y = .2;s.tick(.5);assert.equal(made, 1, 'not before `every` s');s.tick(.6);assert.equal(made, 2);assert.equal(disposed, 1);assert.equal(m.envMap.id, 2);
  const n = {envMap: null};s.add(n);assert.equal(n.envMap.id, 2);
});

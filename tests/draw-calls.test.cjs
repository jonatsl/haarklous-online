// Fewer draw calls and a shadow map drawn only when needed (issue #242).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const warn = console.warn;console.warn = () => {};const T = require('../vendor/three.min.js');console.warn = warn;
globalThis.document = globalThis.document || {createElement: () => ({getContext: () => new Proxy({}, {get: () => () => {}})})};
const SC = require('../shadow-cache.js');

test('snap and key', () => {
  assert.equal(SC.snap(3.2), 4);assert.equal(SC.snap(-0.9), -0);assert.equal(SC.snap(10.99, 2), 10);
  const d = new T.Vector3(.5, .6, .62);
  assert.equal(SC.key(2, 0, 4, d, 42, 2048), SC.key(2, 0, 4, d.clone(), 42, 2048));
  assert.notEqual(SC.key(2, 0, 4, d, 42, 2048), SC.key(2, 0, 4, d, 16, 2048));
});

test('the shadow map is drawn when a caster moves, comes or goes, and not when nothing changed', () => {
  const renderer = {shadowMap: {enabled: true, autoUpdate: true, needsUpdate: false}};
  const sun = new T.DirectionalLight(0xffffff, 1);sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 240});sun.shadow.camera.updateProjectionMatrix();
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();scene.add(sun, sun.target);
  const box = () => {const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial());m.castShadow = true;scene.add(m);return m;};
  const a = box(), b = box();b.position.set(10, 0, 0);
  const dir = new T.Vector3(.4, .8, .45).normalize(), centre = new T.Vector3();
  const C = SC.create({T, renderer, light: sun, every: 1e9, hold: .5});
  assert.equal(renderer.shadowMap.autoUpdate, false);
  const step = (dt = 1 / 30) => {renderer.shadowMap.needsUpdate = false;sun.target.position.copy(centre);sun.position.copy(centre).addScaledVector(dir, 110);scene.updateMatrixWorld();return C.frame(scene, camera, centre, dir, 40, dt);};
  const settle = () => {for (let i = 0; i < 30; i++) step();};
  assert.equal(step(), 'all', 'the first frame draws');
  assert.equal(renderer.shadowMap.needsUpdate, true);
  settle();assert.equal(step(), '', 'nothing changed');assert.equal(step(), '');
  a.position.x += .01;assert.equal(step(), 'all', 'a still caster started to move: the still map is drawn without it');
  a.position.x += .01;assert.equal(step(), 'moving', 'it moves on: only the moving map');
  assert.equal(step(), '', 'it stopped: nothing to draw');
  assert.equal(C.stats.moving, 1);assert.equal(C.stats.still, 1);
  settle();assert.equal(C.stats.moving, 0, 'after the hold it is still again');assert.equal(step(), '');
  a.rotation.y = .3;assert.equal(step(), 'all', 'a caster turned');
  settle();b.visible = false;assert.equal(step(), 'all', 'a still caster went');assert.equal(step(), '');
  b.visible = true;assert.ok(step(), 'it came back');settle();assert.equal(step(), '');
  b.position.x = 500;assert.equal(step(), 'all', 'it left the box');settle();
  b.position.x = 501;assert.equal(step(), '', 'moving outside the box changes nothing');
  a.geometry.attributes.position.needsUpdate = true;assert.equal(step(), 'all', 'new vertices');settle();
  const c = box();c.castShadow = false;assert.equal(step(), '', 'a mesh that casts no shadow');
  centre.set(2, 0, 0);assert.equal(step(), 'all', 'the box moved a step');assert.equal(step(), '');
  dir.set(.41, .8, .45).normalize();assert.equal(step(), 'all', 'the sun moved');
  C.force();assert.equal(step(), 'all', 'forced');settle();
  const im = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial(), 4);im.castShadow = true;im.frustumCulled = false;scene.add(im);
  assert.ok(step());settle();assert.equal(step(), '');
  im.setMatrixAt(0, new T.Matrix4().makeTranslation(1, 0, 0));im.instanceMatrix.needsUpdate = true;assert.equal(step(), 'all', 'instances moved');
  settle();im.count = 2;assert.equal(step(), 'all', 'fewer instances');settle();assert.equal(step(), '');
});

test('drawing: still casters into one map, moving ones into another, joined into the light\'s map', () => {
  const calls = [];let target = null;
  const renderer = {shadowMap: {enabled: true, autoUpdate: true, needsUpdate: false}, getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: rt => {target = rt;}, renderBufferDirect: (cam, sc, geo, mat) => calls.push({join: mat.isShaderMaterial, into: target})};
  renderer.shadowMap.render = function (lights, scene) {if (!this.needsUpdate) return;const drawn = [];scene.traverse(o => {if (o.isMesh && o.castShadow) drawn.push(o.name);});calls.push({into: lights[0].shadow.map, drawn: drawn.sort().join(',')});this.needsUpdate = false;};
  const sun = new T.DirectionalLight(0xffffff, 1);sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 240});sun.shadow.camera.updateProjectionMatrix();
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();scene.add(sun, sun.target);
  const box = name => {const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial());m.name = name;m.castShadow = true;scene.add(m);return m;};
  const house = box('house'), car = box('car');car.position.x = 5;
  const C = SC.create({T, renderer, light: sun, every: 1e9, hold: .5}), dir = new T.Vector3(.4, .8, .45).normalize(), centre = new T.Vector3();
  const frame = () => {renderer.shadowMap.needsUpdate = false;calls.length = 0;scene.updateMatrixWorld();const m = C.frame(scene, camera, centre, dir, 40, 1 / 30);renderer.shadowMap.render([sun], scene, camera);return m;};
  // the first frame: three.js makes the map (here: a stand-in), then the cache takes over
  frame();sun.shadow.map = {width: 64, height: 64, isReal: true};
  for (let i = 0; i < 30; i++) frame();
  car.position.x += .5;assert.equal(frame(), 'all');
  assert.equal(calls.length, 3);
  assert.equal(calls[0].drawn, 'house', 'the still map has only the still things');assert.notEqual(calls[0].into, sun.shadow.map);
  assert.equal(calls[1].drawn, 'car', 'the moving map has only the car');assert.notEqual(calls[1].into, calls[0].into);
  assert.ok(calls[2].join && calls[2].into === sun.shadow.map, 'the two are joined into the light\'s map');
  assert.ok(house.castShadow && car.castShadow, 'everything casts again afterwards');
  car.position.x += .5;assert.equal(frame(), 'moving');assert.equal(calls.length, 2);assert.equal(calls[0].drawn, 'car');assert.ok(calls[1].join);
  assert.equal(frame(), '');assert.equal(calls.length, 0, 'the car stopped: nothing drawn');
  assert.equal(target, null, 'the render target is given back');
});

test('mergeInto: towers alike become one mesh per material, in the right place', () => {
  const RM = require('../materials.js');
  const lib = (globalThis.RealMaterials || RM).create(T, {capabilities: {getMaxAnisotropy: () => 1}});
  const red = new T.MeshStandardMaterial({color: 0xff0000}), blue = new T.MeshStandardMaterial({color: 0x0000ff});
  const tower = (x, rot) => {const g = new T.Group();g.position.set(x, 0, 0);g.rotation.y = rot;const a = new T.Mesh(new T.BoxGeometry(1, 2, 1), red);a.position.set(0, 1, 0);const b = new T.Mesh(new T.BoxGeometry(1, 1, 1), blue);b.position.set(2, 0, 0);g.add(a, b);const door = new T.Mesh(new T.BoxGeometry(1, 2, .1), blue);door.userData.doorId = 'd';g.add(door);lib.mergeStatic(g, o => o.userData.doorId);return g;};
  const scene = new T.Scene(), t1 = tower(0, 0), t2 = tower(10, Math.PI / 2);scene.add(t1, t2);
  const target = new T.Group();scene.add(target);
  assert.equal(lib.mergeInto(target, [t1, t2]), 2);
  assert.equal(target.children.length, 2);
  assert.equal(t1.children.length, 1);assert.equal(t1.children[0].userData.doorId, 'd');// the door stays
  const redMesh = target.children.find(m => m.material === red), bb = new T.Box3().setFromBufferAttribute(redMesh.geometry.attributes.position);
  assert.ok(Math.abs(bb.min.x + .5) < 1e-6 && Math.abs(bb.max.x - 10.5) < 1e-6 && Math.abs(bb.max.y - 2) < 1e-6, JSON.stringify(bb));
  const blueMesh = target.children.find(m => m.material === blue), bb2 = new T.Box3().setFromBufferAttribute(blueMesh.geometry.attributes.position);
  assert.ok(Math.abs(bb2.min.z + 2.5) < 1e-6, 'the turned tower\'s box is at z -2: ' + JSON.stringify(bb2));
});

test('wired: the script, the cache in game-main, the site and the stair towers', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');assert.match(html, /<script src="shadow-cache\.js"><\/script>/);
  const main = fs.readFileSync(path.join(root, 'game-main.js'), 'utf8');
  assert.match(main, /shadowCache\.frame\(scene, camera/);assert.match(main, /scene\.matrixWorldAutoUpdate = false/);assert.match(main, /lib\.mergeInto\(/);
  assert.match(fs.readFileSync(path.join(root, 'game-site.js'), 'utf8'), /lib\.mergeStatic\(props\)/);
});

test('scene-matrices: still things are not recomputed, moving things and their children are', () => {
  const SM = require('../scene-matrices.js');SM.install(T);
  const scene = new T.Scene(), car = new T.Group(), wheel = new T.Mesh(new T.BoxGeometry(1, 1, 1)), house = new T.Mesh(new T.BoxGeometry(1, 1, 1));
  wheel.position.set(1, 0, 0);car.add(wheel);house.position.set(5, 0, 0);scene.add(car, house);
  scene.updateMatrixWorld();
  const n0 = SM.stats().composed;scene.updateMatrixWorld();assert.equal(SM.stats().composed, n0, 'nothing moved: nothing composed');
  car.position.x = 10;scene.updateMatrixWorld();
  assert.equal(new T.Vector3().setFromMatrixPosition(wheel.matrixWorld).x, 11, 'the wheel follows its car');
  assert.equal(new T.Vector3().setFromMatrixPosition(house.matrixWorld).x, 5);
  car.rotation.y = Math.PI / 2;scene.updateMatrixWorld();
  const w = new T.Vector3().setFromMatrixPosition(wheel.matrixWorld);assert.ok(Math.abs(w.x - 10) < 1e-9 && Math.abs(w.z + 1) < 1e-9, JSON.stringify(w));
  house.scale.set(2, 2, 2);scene.updateMatrixWorld();assert.equal(house.matrixWorld.elements[0], 2);
  // moved to another parent with the same local position: the world matrix follows the new parent
  car.add(house);scene.updateMatrixWorld();assert.equal(new T.Vector3().setFromMatrixPosition(house.matrixWorld).z, -5);
  // a matrix set by hand (matrixAutoUpdate off) is kept
  const sign = new T.Mesh();sign.matrixAutoUpdate = false;sign.matrix.makeTranslation(0, 3, 0);scene.add(sign);scene.updateMatrixWorld();assert.equal(sign.matrixWorld.elements[13], 3);
});

test('the firepit: still parts merged, the flames, embers, smoke and light stay, the bottles keep their shadow', () => {
  const RM = require('../materials.js');
  const real = (globalThis.RealMaterials || RM).create(T, {capabilities: {getMaxAnisotropy: () => 1}});
  const plain = () => new T.MeshStandardMaterial(), lib = {concrete: plain, wood: plain, bark: plain, metal: plain, mergeStatic: real.mergeStatic};
  const any = new Proxy(function () {}, {get: () => any, apply: () => any});
  const doc = globalThis.document;globalThis.document = {createElement: () => ({getContext: () => any})};
  require('../game-fire.js');
  const f = globalThis.GameFire.create({T, lib, heightAt: () => 0, x: 3, z: 4});
  let meshes = 0;f.group.traverse(o => {if (o.isMesh) meshes++;});
  assert.ok(meshes < 20, 'meshes: ' + meshes);
  assert.equal(f.group.children.filter(o => o.isPoints).length, 2);
  assert.equal(f.group.children.filter(o => o.isPointLight).length, 1);
  assert.equal(f.group.children.filter(o => o.isMesh && o.material.isShaderMaterial).length, 6);
  const bottles = f.group.children.find(o => o.userData.merged && o.material.transparent);
  assert.ok(bottles && bottles.castShadow);
  f.update(1 / 30, 3, {position: new T.Vector3(10, 2, 10)});
  f.throwLog({x: 6, z: 6});f.update(.1, 3, {position: new T.Vector3(10, 2, 10)});
  globalThis.document = doc;
});

test('mergeStatic share: alike opaque materials share a mesh; different, glass or shadowless ones do not', () => {
  const RM = require('../materials.js');
  const lib = (globalThis.RealMaterials || RM).create(T, {capabilities: {getMaxAnisotropy: () => 1}});
  const g = new T.Group(), tex = new T.Texture();
  const add = (mat, cast = true) => {const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat);m.castShadow = cast;g.add(m);return m;};
  add(new T.MeshStandardMaterial({color: 0xff0000, map: tex}));add(new T.MeshStandardMaterial({color: 0xff0000, map: tex}));
  add(new T.MeshStandardMaterial({color: 0xff0000, map: new T.Texture()}));// another texture
  add(new T.MeshStandardMaterial({color: 0xff0001, map: tex}));// another colour
  add(new T.MeshStandardMaterial({color: 0xff0000, map: tex}), false);// casts no shadow
  add(new T.MeshPhysicalMaterial({color: 0xffffff}));add(new T.MeshPhysicalMaterial({color: 0xffffff}));
  add(new T.MeshStandardMaterial({color: 0x88ccff, transparent: true, opacity: .3}));add(new T.MeshStandardMaterial({color: 0x88ccff, transparent: true, opacity: .3}));
  assert.equal(lib.mergeStatic(g, () => false, {share: true}), 7);
  const shadowless = g.children.filter(m => !m.castShadow);assert.equal(shadowless.length, 3);// the one that cast none and the two glasses
  const g2 = new T.Group();for (let i = 0; i < 3; i++) g2.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({color: 0xff0000})));
  assert.equal(lib.mergeStatic(g2), 3, 'without share every material keeps its own mesh, as before');
});

test('merging leaves meshes marked by freeAfterUpload alone (their numbers go after the first upload)', () => {
  const RM = require('../materials.js');
  const lib = (globalThis.RealMaterials || RM).create(T, {capabilities: {getMaxAnisotropy: () => 1}});
  const g = new T.Group(), mat = new T.MeshStandardMaterial();
  const a = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat), b = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat), c = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat);
  g.add(a, b, c);
  if (lib.freeAfterUpload) lib.freeAfterUpload(b);
  c.geometry.attributes.position.array = new Float32Array(0);// already dropped
  assert.equal(lib.mergeStatic(g), 1);
  assert.ok(lib.freeAfterUpload ? g.children.includes(b) : true, 'the marked mesh stays as it is');
  assert.ok(g.children.includes(c), 'the dropped mesh stays as it is');
  assert.equal(g.children.filter(m => m.userData.merged).length, 1);
});

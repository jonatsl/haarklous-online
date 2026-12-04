// Issue #242: canvas pictures kept only on the graphics card (texture-memory.js), and lib.skipRand (materials.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const TM = require('../texture-memory.js');

test('sharp: full size near, half size far, no flipping on the edge', () => {
  assert.equal(TM.sharp(false, 100), true);
  assert.equal(TM.sharp(true, 2000), false);
  assert.equal(TM.sharp(false, 700), false, 'between: stays half');
  assert.equal(TM.sharp(true, 700), true, 'between: stays full');
  assert.equal(TM.sharp(true, 899), true);assert.equal(TM.sharp(true, 900), false);
  assert.equal(TM.sharp(false, 50, {near: 40, far: 80}), false);
});

test('halfSize and bytes', () => {
  assert.equal(TM.halfSize(4096), 2048);assert.equal(TM.halfSize(2048), 1024);assert.equal(TM.halfSize(1024), 1024);assert.equal(TM.halfSize(512), 512);
  assert.equal(TM.bytes(4096, 4096), Math.round(4096 * 4096 * 4 * 4 / 3));assert.equal(TM.bytes(10, 10, false), 400);
});

test('Runner: jobs one after another, within the time given, done called with the result', () => {
  let t = 0;const r = TM.Runner(() => t);const out = [];
  const job = n => (function* () {for (let i = 0; i < n; i++) {t += 2;yield i;}return 'job' + n;})();
  r.add(job(3), v => out.push(v));r.add(job(2), v => out.push(v));
  assert.equal(r.busy, true);
  r.step(3);// two steps (2 ms each) fit in 3 ms
  assert.deepEqual(out, []);
  r.step(100);assert.deepEqual(out, ['job3', 'job2']);assert.equal(r.busy, false);
  const j = r.add(job(5), v => out.push(v));r.cancel(j);r.step(100);assert.equal(out.length, 2, 'a cancelled job does not finish');
});

// A small stand-in for three.js (Texture, Source, CanvasTexture) and the document's canvases.
function fakeThree() {
  class Source {constructor(data = null) {this.data = data;this.version = 0;}set needsUpdate(v) {if (v === true) this.version++;}}
  class Texture {
    constructor(image = null) {this.isTexture = true;this.source = new Source(image);this.version = 0;this.userData = {};this.onUpdate = null;this.ls = {};}
    get image() {return this.source.data;}set image(v) {this.source.data = v;}
    set needsUpdate(v) {if (v === true) {this.version++;this.source.needsUpdate = true;}}
    addEventListener(k, f) {(this.ls[k] = this.ls[k] || []).push(f);}dispose() {for (const f of this.ls.dispose || []) f();}
  }
  class CanvasTexture extends Texture {constructor(c) {super(c);this.isCanvasTexture = true;this.needsUpdate = true;}}
  // "upload": read the image as three.js does, then call onUpdate
  const upload = t => {const im = t.image;if (t.onUpdate) t.onUpdate(t);return im;};
  return {T: {Texture, CanvasTexture}, upload};
}
const canvas = (w, h) => ({width: w, height: h, drawn: 0, getContext() {const c = this;return {canvas: c, fillRect() {c.drawn++;}};}});
global.document = {createElement: () => canvas(0, 0)};

test('install: the canvas is held weakly once uploaded; a kept canvas still redraws; a lost one gives a blank of the same size', () => {
  const {T, upload} = fakeThree();TM.install(T);
  let c = canvas(64, 32);const t = new T.CanvasTexture(c);
  assert.equal(t.image, c, 'before the upload: the canvas');
  assert.equal(upload(t), c);
  const st = t.source.userData.texMem;assert.equal(st.strong, null, 'not held strongly after the upload');
  assert.equal(t.image, c, 'still there while someone keeps it');
  // a module that keeps its canvas and draws again
  c.getContext().fillRect();t.needsUpdate = true;assert.equal(upload(t), c);
  // the canvas is gone (garbage collected): what is left is its size and a blank canvas for a redraw
  st.weak = {deref: () => undefined};c = null;
  assert.equal(t.image.width, 64);assert.equal(t.image.height, 32);
  const ctx = t.image.getContext('2d');assert.ok(ctx);assert.equal(t.image.width, 64, 'a new canvas of the same size');
  assert.equal(TM.stats().blank, 1);
  // keepCanvas opts out
  class Keep extends T.CanvasTexture {}
  const k = new T.CanvasTexture(canvas(8, 8));k.userData.keepCanvas = true;upload(k);assert.ok(k.source.userData.texMem.strong, 'kept');
  assert.ok(Keep);
});

test('lazy: painted only when uploaded, painted again after drop, not before', () => {
  const {T, upload} = fakeThree();let paints = 0;
  const t = TM.lazy(T, 32, 16, (ctx, w, h) => {paints++;ctx.fillRect(0, 0, w, h);}, x => {x.colorSpace = 'srgb';});
  assert.equal(t.colorSpace, 'srgb');assert.equal(paints, 0, 'not painted when made');
  const im = upload(t);assert.equal(paints, 1);assert.equal(im.width, 32);assert.equal(im.height, 16);
  assert.equal(t.image.width, 32, 'its size is known after');
  t.source.userData.texMem.weak = {deref: () => undefined};
  assert.equal(t.image.width, 32);assert.equal(paints, 1, 'reading its size does not paint it again');
  assert.equal(TM.drop(t), true);
  upload(t);assert.equal(paints, 2, 'painted again after drop');
  const n = new T.CanvasTexture(canvas(4, 4));assert.equal(TM.drop(n), false, 'only lazy textures are dropped');
  const root = {traverse: f => [{material: {map: t, emissiveMap: t}}, {material: [{map: n}]}].forEach(f)};
  assert.equal(TM.dropIn(root), 1);
});

test('materials.js skipRand(n) is n calls of rand()', () => {
  require('../materials.js');const RM = globalThis.RealMaterials;
  const renderer = {capabilities: {getMaxAnisotropy: () => 8}};
  const a = RM.create({}, renderer), b = RM.create({}, renderer);
  for (let i = 0; i < 12345; i++) a.rand();b.skipRand(12345);
  assert.equal(a.rand(), b.rand());
  for (let i = 0; i < 3; i++) a.rand();b.skipRand(3);b.skipRand(0);
  assert.equal(a.rand(), b.rand());
});

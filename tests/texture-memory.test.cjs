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

// A small stand-in for three.js (Texture, Source, CanvasTexture, clone) and the document's canvases.
function fakeThree() {
  class Source {constructor(data = null) {this.data = data;this.version = 0;}set needsUpdate(v) {if (v === true) this.version++;}}
  class Texture {
    constructor(image = null) {this.isTexture = true;this.source = new Source(image);this.version = 0;this.userData = {};this.onUpdate = null;this.ls = {};}
    get image() {return this.source.data;}set image(v) {this.source.data = v;}
    set needsUpdate(v) {if (v === true) {this.version++;this.source.needsUpdate = true;}}
    clone() {const t = new this.constructor();t.source = this.source;t.userData = {...this.userData};return t;}// (as three.js: the same source, no onUpdate)
    addEventListener(k, f) {(this.ls[k] = this.ls[k] || []).push(f);}dispose() {for (const f of this.ls.dispose || []) f();}
  }
  class CanvasTexture extends Texture {constructor(c) {super(c);this.isCanvasTexture = true;this.needsUpdate = true;}}
  // "upload": read the image as three.js does (it must be a real canvas: no stand-ins), then call onUpdate
  const upload = t => {const im = t.image;assert.ok(im && typeof im.getContext === 'function' && im.width > 0, 'a real canvas is uploaded');if (t.onUpdate) t.onUpdate(t);return im;};
  return {T: {Texture, CanvasTexture}, upload};
}
const canvas = (w, h) => ({width: w, height: h, drawn: 0, getContext() {const c = this;return {canvas: c, fillRect() {c.drawn++;}};}});
global.document = {createElement: () => canvas(0, 0)};
const gone = st => {st.weak = {deref: () => undefined};};// (the browser freed the canvas)

test('no painter: the canvas is kept; dispose and use again, a clone, new settings all upload the real canvas (the black flat)', () => {
  const {T, upload} = fakeThree();
  const c = canvas(64, 32), t = new T.CanvasTexture(c);
  TM.painter(t, null);// (as a texture the game made without a painter: also a plain CanvasTexture is never touched)
  upload(t);assert.equal(t.image, c, 'kept after the upload');
  t.dispose();assert.equal(upload(t), c, 'disposed by a far place and used again: the same pixels');
  const k = t.clone();assert.equal(upload(k), c, 'a clone uploads the real canvas');
  t.needsUpdate = true;assert.equal(upload(t), c, 'new settings: the real canvas');
  const plain = new T.CanvasTexture(canvas(8, 8));upload(plain);plain.dispose();assert.equal(upload(plain).width, 8);
});

test('painter: the canvas is let go after each upload, painted again whenever three.js needs it (dispose, clone, settings)', () => {
  const {T, upload} = fakeThree();let paints = 0;
  const make = () => {paints++;return canvas(64, 32);};
  const t = new T.CanvasTexture(make());TM.painter(t, make);
  upload(t);const st = t.source.userData.texMem;assert.equal(st.strong, null, 'let go after the upload');
  gone(st);
  t.dispose();assert.equal(upload(t).width, 64, 'dispose and use again: painted again');assert.equal(paints, 2);
  gone(st);assert.equal(upload(t.clone()).width, 64, 'a clone: painted again');assert.equal(paints, 3);
  assert.ok(st.strong, 'held until the next upload of the texture itself');t.needsUpdate = true;upload(t);assert.equal(paints, 3);assert.equal(st.strong, null);
  gone(st);t.needsUpdate = true;upload(t);assert.equal(paints, 4, 'new settings: painted again');
  // taking the painter away (an aerial photo drawn in): the canvas is made again and kept
  gone(st);TM.painter(t, null);assert.ok(st.strong, 'kept from now on');upload(t);assert.ok(st.strong);t.dispose();assert.equal(upload(t).width, 64);
});

test('lazy: painted only when uploaded, painted again after drop, not before', () => {
  const {T, upload} = fakeThree();let paints = 0;
  const t = TM.lazy(T, 32, 16, (ctx, w, h) => {paints++;ctx.fillRect(0, 0, w, h);}, x => {x.colorSpace = 'srgb';});
  assert.equal(t.colorSpace, 'srgb');assert.equal(paints, 0, 'not painted when made');
  const im = upload(t);assert.equal(paints, 1);assert.equal(im.width, 32);assert.equal(im.height, 16);
  gone(t.source.userData.texMem);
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

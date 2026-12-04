// Face pictures (issue #246): the server's rules (cloud/src/face-rules.js, on Node's own SQLite like the Friends object's),
// the game's pure parts (game-face.js: the crop maths, the player-state tag, the settings) and the wiring in the sources.
const test = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
globalThis.window = globalThis;
const GF = require('../game-face.js');
const load = f => import(pathToFileURL(path.join(__dirname, '..', 'cloud', 'src', f)).href);
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

async function world() {
  const R = await load('face-rules.js'), d = new DatabaseSync(':memory:');
  for (const s of R.FACE_SCHEMA) d.exec(s);
  const db = {all: (q, ...a) => d.prepare(q).all(...a).map(r => ({...r})), run: (q, ...a) => {d.prepare(q).run(...a);}};
  let seed = 7;const w = {R, t: 1e12};w.faces = R.createFaces(db, {now: () => w.t, rand: () => (seed = (seed * 16807) % 2147483647) / 2147483647});
  return w;
}
// A tiny JPEG-shaped byte string: SOI, an APP0, a baseline frame header with the size, the scan, EOI.
function jpeg(w, h, fill = 600, sof = 0xc0) {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
    0xff, sof, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
    0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0];
  return Uint8Array.from([...head, ...new Array(fill).fill(0x55), 0xff, 0xd9]);
}

test('the server takes only a small real JPEG', async () => {
  const {R} = await world(), c = R.checkJpeg;
  assert.deepEqual(c(jpeg(128, 128)), {ok: true, w: 128, h: 128});
  assert.equal(c(jpeg(192, 192, 600, 0xc2)).ok, true, 'a progressive JPEG');
  assert.equal(c(jpeg(1024, 1024)).ok, false, 'too many pixels');
  assert.equal(c(jpeg(16, 16)).ok, false, 'too few pixels');
  assert.equal(c(jpeg(128, 128, R.FACE.bytes)).ok, false, 'too many bytes');
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...new Array(800).fill(1)]);assert.equal(c(png).ok, false);
  const html = new TextEncoder().encode('<script>alert(1)</script>'.repeat(40));assert.equal(c(html).ok, false);
  const cut = jpeg(128, 128).slice(0, 500);assert.equal(c(cut).ok, false, 'no end mark');
  const noFrame = jpeg(128, 128);noFrame[21] = 0xc4;assert.equal(c(noFrame).ok, false, 'a table, no frame header');
  assert.equal(c(null).ok, false);assert.equal(c('text').ok, false);
});

test('a picture: key and version, changes per day, remove, hide after reports', async () => {
  const w = await world(), f = w.faces, L = w.R.FACE;
  assert.deepEqual(f.mine('k'), {key: null, ver: 0, has: false, hidden: false, left: L.perDay});
  assert.equal(f.put('', jpeg(128, 128)).ok, false, 'a guest cannot');
  const a = f.put('k', jpeg(128, 128));assert.ok(a.ok, a.why);assert.match(a.key, w.R.KEY_RE);assert.equal(a.ver, 1);assert.equal(a.left, L.perDay - 1);
  assert.equal(f.image(a.key).bytes.length, jpeg(128, 128).length);assert.equal(f.image('nonexistent1'), null);assert.equal(f.image('../../etc'), null);
  // A new picture: the same key, the next version.
  w.t += 60e3;const b = f.put('k', jpeg(160, 160));assert.equal(b.key, a.key);assert.equal(b.ver, 2);
  for (let i = 2; i < L.perDay; i++) assert.ok(f.put('k', jpeg(128, 128)).ok);
  const full = f.put('k', jpeg(128, 128));assert.equal(full.ok, false);assert.match(full.why, /tomorrow/);
  // Removing is always allowed and does not count; the picture is gone for everyone.
  assert.ok(f.remove('k').ok);assert.equal(f.image(a.key), null);assert.equal(f.mine('k').has, false);
  w.t += 25 * 3600e3;const c = f.put('k', jpeg(128, 128));assert.ok(c.ok);assert.equal(c.ver, L.perDay + 1);assert.equal(c.key, a.key);
  // Another account gets another key.
  const o = f.put('o', jpeg(128, 128));assert.notEqual(o.key, a.key);
  // Reports: who / whom / when; not your own; once per version and reporter; HIDE_AT accounts hide it until a new picture.
  assert.equal(f.report('k', a.key).ok, false, 'your own');assert.equal(f.report('', a.key).ok, false, 'a guest cannot report');
  assert.equal(f.report('o', 'nonexistent1').ok, false);
  for (let i = 1; i < L.hideAt; i++) {const r = f.report('r' + i, a.key, 'not a face <b>');assert.deepEqual(r, {ok: true, hidden: false});}
  assert.deepEqual(f.report('r1', a.key), {ok: true, hidden: false}, 'the same reporter twice counts once');
  assert.deepEqual(f.report('r' + L.hideAt, a.key), {ok: true, hidden: true});
  assert.equal(f.image(a.key), null);assert.equal(f.mine('k').hidden, true);
  w.t += 60e3;const d = f.put('k', jpeg(128, 128));assert.ok(d.ok);assert.equal(f.mine('k').hidden, false);assert.ok(f.image(a.key));
});

test('a reporter has a daily limit', async () => {
  const w = await world(), f = w.faces, L = w.R.FACE, keys = [];
  for (let i = 0; i <= L.reportsPerDay; i++) keys.push(f.put('p' + i, jpeg(128, 128)).key);
  for (let i = 0; i < L.reportsPerDay; i++) assert.ok(f.report('x', keys[i]).ok);
  assert.match(f.report('x', keys[L.reportsPerDay]).why, /tomorrow/);
  w.t += 25 * 3600e3;assert.ok(f.report('x', keys[L.reportsPerDay]).ok);
});

test('the crop: the face frame always inside the picture, zoom, move, the part to draw', () => {
  const A = GF.ASPECT;
  // A wide picture: at zoom 1 the frame is as high as the picture, centred.
  let v = GF.startView(800, 600);assert.equal(v.zoom, 1);assert.deepEqual([v.cx, v.cy], [400, 300]);
  let r = GF.srcRect(v, 800, 600);assert.ok(Math.abs(r.sh - 600) < 1e-9);assert.ok(Math.abs(r.sw - 600 * A) < 1e-9);assert.ok(Math.abs(r.sx + r.sw / 2 - 400) < 1e-9);
  // Moving far away stops at the edge; zooming in makes the frame smaller; zooming out stops at zoom 1.
  v = GF.move(v, 10000, -10000, 800, 600);r = GF.srcRect(v, 800, 600);assert.ok(r.sx + r.sw <= 800 + 1e-9 && r.sy >= -1e-9);
  v = GF.zoomBy(v, 2, 800, 600);r = GF.srcRect(v, 800, 600);assert.ok(Math.abs(r.sh - 300) < 1e-9);assert.ok(r.sx + r.sw <= 800 + 1e-9);
  v = GF.zoomBy(v, .01, 800, 600);assert.equal(v.zoom, 1);v = GF.zoomBy(v, 1e6, 800, 600);assert.equal(v.zoom, GF.MAX_ZOOM);
  // A tall picture: the frame is as wide as the picture.
  v = GF.startView(300, 900);r = GF.srcRect(v, 300, 900);assert.ok(Math.abs(r.sw - 300) < 1e-9);assert.ok(r.sy >= 0 && r.sy + r.sh <= 900);
  // A picture's own size for the output: 128 by default.
  assert.equal(GF.OUT, 128);
});

test('the player-state tag and the settings', () => {
  assert.equal(GF.tag('abcdefghjk23', 4), 'abcdefghjk23.4');assert.equal(GF.tag(null, 4), null);assert.equal(GF.tag('abcdefghjk23', 0), null);
  assert.deepEqual(GF.parseTag('abcdefghjk23.4'), {key: 'abcdefghjk23', ver: 4});
  for (const bad of [null, 5, '', 'abc.1', 'abcdefghjk23', 'abcdefghjk23.x', 'ABCDEFGHJK23.1', 'abcdefghjk23.1/../x', 'abcdefghjk23.99999999']) assert.equal(GF.parseTag(bad), null, String(bad));
  let s = GF.loadSettings(null);assert.deepEqual(s, {v: 1, show: true, hidden: []});
  s = GF.loadSettings('{"v":1,"show":false,"hidden":["abcdefghjk23","bad key",3]}');assert.deepEqual(s, {v: 1, show: false, hidden: ['abcdefghjk23']});
  assert.deepEqual(GF.loadSettings('not json'), {v: 1, show: true, hidden: []});
  s = GF.loadSettings(null);assert.equal(GF.shows(s, 'abcdefghjk23'), true);
  s = GF.hideKey(s, 'abcdefghjk23', true);assert.equal(GF.shows(s, 'abcdefghjk23'), false);assert.equal(GF.shows(s, 'zzzzzzzzzzzz'), true);
  s = GF.hideKey(s, 'abcdefghjk23', false);assert.equal(GF.shows(s, 'abcdefghjk23'), true);
  assert.equal(GF.shows({...s, show: false}, 'abcdefghjk23'), false);
  assert.deepEqual(GF.loadSettings(GF.saveSettings(GF.hideKey(s, 'abcdefghjk23', true))).hidden, ['abcdefghjk23']);
});

test('the wiring: the Worker routes, the avatar, the lobby, the controls, the script tag', () => {
  assert.match(src('cloud/src/index.js'), /handleFace\(request, env, ctx\)/);
  const fr = src('cloud/src/friends.js');assert.match(fr, /FACE_SCHEMA/);assert.match(fr, /faceFetch/);
  assert.match(src('game-avatars.js'), /function face\(tex/);
  assert.match(src('game-multiplayer.js'), /ctx\.faceFor/);
  assert.match(src('game-main.js'), /s\.fc = /);
  assert.match(src('index.html'), /<script src="game-face\.js"><\/script>/);
  assert.match(src('controls-data.js'), /Face picture/);
});

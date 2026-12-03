// The view from Grefsenkollen (issue #228): the west's high view (west-world.js) and the night lights' far rules (night-lights.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'west-data.js'));
const WW = require(path.join(ROOT, 'west-world.js')), NL = require(path.join(ROOT, 'night-lights.js'));
const W = window.WEST;

test('high view: on from 55 m over the ground or 150 m over the city, off again only below 35 / 110 m', () => {
  assert.equal(WW.highNow(false, 1.6, 20), false);// on a street
  assert.equal(WW.highNow(false, 1.6, 320), true);// the Grefsenkollen viewpoint: on foot, high over the city
  assert.equal(WW.highNow(false, 75, 30), true);// the Barcode's top floor: high over its own street
  assert.equal(WW.highNow(false, 50, 140), false);
  assert.equal(WW.highNow(true, 50, 140), true);// (no flicker on the edge)
  assert.equal(WW.highNow(true, 30, 100), false);
});

test('high view: the west\'s map texture holds every tile once, inside it, at about 3 m a pixel', () => {
  const A = WW.atlasLayout(W);
  assert.equal(A.m, WW.ATLAS_M);
  assert.ok(A.w <= 4096 && A.h <= 4096, `${A.w} x ${A.h}`);
  assert.ok(Math.abs(A.w * A.m - (A.X1 - A.X0)) < A.m && Math.abs(A.h * A.m - (A.S1 - A.S0)) < A.m);
  let area = 0;
  const rects = W.tiles.map(t => A.rect(t));
  rects.forEach((r, k) => {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= A.w && r.y + r.h <= A.h, `tile ${k} outside`);
    assert.ok(r.w > 0 && r.h > 0);area += r.w * r.h;
    const size = A.size(W.tiles[k]);assert.ok(size >= r.w && size >= r.h && (size & (size - 1)) === 0, `tile ${k}: painting ${size}`);
    for (let j = 0; j < k; j++) {const q = rects[j];assert.ok(r.x >= q.x + q.w || q.x >= r.x + r.w || r.y >= q.y + q.h || q.y >= r.y + r.h, `tiles ${j} and ${k} overlap`);}
  });
  assert.ok(area <= A.w * A.h);
  // texture coordinates: the box's corners at 0 and 1 (v flipped), a tile's corner on its first pixel
  assert.deepEqual(A.uv(A.X0, A.S0).map(v => +v.toFixed(3)), [0, 1]);
  assert.deepEqual(A.uv(A.X1, A.S1).map(v => +v.toFixed(3)), [1, 0]);
  const t = W.tiles[5], r = A.rect(t), [u, v] = A.uv(t.x0, t.s0);
  assert.ok(Math.abs(u * A.w - r.x) < .6 && Math.abs((1 - v) * A.h - r.y) < .6);
});

test('high view: the west\'s street lamps for the night field (every car street, main roads brighter)', () => {
  const WT = require(path.join(ROOT, 'west-tiles.js'));
  const d = WT.decode(W, W.tiles[0]), lamps = NL.roadLamps(d.roads), lp = NL.lampPoints(lamps, () => 0);
  assert.ok(lamps.length > 50, `${lamps.length} lamps`);
  assert.equal(lp.pos.length, lamps.length * 3);
  const main = lamps.findIndex(l => l.k === 'main'), street = lamps.findIndex(l => l.k === 'street');
  if (main >= 0 && street >= 0) assert.ok(lp.info[main * 3] > lp.info[street * 3], 'a main road lamp is bigger (it stays bright far away)');
});

test('night: far windows thin out more beyond 2 km; side streets\' far lamps grow fainter, main roads\' less; far lamps are small, dim points', () => {
  const src = NL.create.toString();// (the shader lives in the module's text)
  const all = require('node:fs').readFileSync(path.join(ROOT, 'night-lights.js'), 'utf8');
  assert.match(all, /pow\(750\.0 \/ dist, 1\.5\)\) \* \(1\.0 - \.85 \* smoothstep\(1500\.0, 5000\.0, dist\)/, 'far windows: whole buildings drop out');
  assert.match(all, /pow\(1000\.0 \/ dist, 1\.6\) : pow\(2500\.0 \/ dist, 1\.2\)/, 'far lamps thin out, main roads less');
  assert.match(all, /if \(abs\(kind - 3\.0\) < \.5\) k \*= 1\.0 - \.4 \* smoothstep\(500\.0, 2000\.0, dist\)/, 'far lamps dimmer: small points, not white blobs (issue #237)');
  assert.match(all, /aInfo\.x < 2\.0\) k \*= 1\.0 - \.45 \* smoothstep/);
  assert.match(all, /!f\.userData\.off/, 'a field can be left off (a built west tile\'s lamps once the whole west has its own)');
  assert.ok(src.length > 0);
});

test('night: the big offices and towers are lit cool-white, small or low buildings not', () => {
  const tower = {ring: [[0, 0], [40, 0], [40, 30], [0, 30]], base: 10, top: 70}, villa = {ring: [[0, 0], [10, 0], [10, 10], [0, 10]], base: 10, top: 17};
  const slim = {ring: [[0, 0], [12, 0], [12, 12], [0, 12]], base: 0, top: 30}, needle = {ring: [[0, 0], [12, 0], [12, 12], [0, 12]], base: 0, top: 45};
  const o = NL.officeLights([tower, villa, slim]);
  assert.ok(o.pos.length / 3 > 30, `${o.pos.length / 3} lights on the tower`);
  for (let i = 0; i < o.pos.length; i += 3) {assert.ok(o.pos[i + 1] > 10 && o.pos[i + 1] < 70);assert.equal(o.info[i + 2], 0, 'not thinned far away');}
  for (let i = 0; i < o.col.length; i += 3) assert.ok(o.col[i + 2] >= o.col[i] * .95, 'cool or white, not warm');
  assert.equal(NL.officeLights([villa, slim]).pos.length, 0);
  assert.ok(NL.officeLights([needle]).pos.length > 0, 'a slim tower over 40 m counts');
  assert.deepEqual(NL.officeLights([tower]).pos, o.pos, 'the same every time');
});

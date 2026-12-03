// The view from Grefsenkollen, round 2 (issue #237): the north-west from its own map data (nw-view.js), the far lights by whole
// streets and whole buildings, the towers' crowns and the landmarks' lights (night-lights.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
const NW = require(path.join(ROOT, 'nw-view.js')), RAW = require(path.join(ROOT, 'nw-view-data.js')), NL = require(path.join(ROOT, 'night-lights.js'));

test('north-west data: Vinderen, Slemdal and Holmen decode to streets, buildings and areas inside the box', () => {
  const d = NW.decode(RAW);
  assert.deepEqual([d.x0, d.s0, d.x1, d.s1], [-4800, -4400, -800, -1200]);
  assert.ok(d.roads.length > 2000, `${d.roads.length} roads`);assert.ok(d.buildings.length > 3000, `${d.buildings.length} buildings`);assert.ok(d.areas.length > 100, `${d.areas.length} areas`);
  for (const b of d.buildings) {
    assert.ok(b.ring.length >= 3 && b.h > 0 && b.h <= 120);
    const cx = b.ring.reduce((a, p) => a + p[0], 0) / b.ring.length, cs = b.ring.reduce((a, p) => a + p[1], 0) / b.ring.length;
    assert.ok(cx > d.x0 - 60 && cx < d.x1 + 60 && cs > d.s0 - 60 && cs < d.s1 + 60, 'a building inside the box');
  }
  assert.ok(d.buildings.filter(b => b.hip).length > d.buildings.length / 3, 'mostly villas with hip roofs');
  for (const r of d.roads) {assert.ok(r.p.length >= 4 && r.p.length % 2 === 0);assert.ok(r.w > 0);}
  assert.ok(d.areas.some(a => a.k === 'wood') && d.areas.some(a => a.k === 'grass'), 'forest and parks are there to paint');
  assert.ok(require('node:fs').statSync(path.join(ROOT, 'nw-view-data.js')).size < 900 * 1024, 'the data stays small');
});

test('north-west: a building\'s box lies along its longest wall', () => {
  const b = NW.boxOf([[0, 0], [20, 0], [20, 8], [0, 8]]);
  assert.ok(Math.abs(b.L - 20) < 1e-6 && Math.abs(b.W - 8) < 1e-6);assert.ok(Math.abs(b.x - 10) < 1e-6 && Math.abs(b.s - 4) < 1e-6);
  const r = NW.boxOf([[0, 0], [0, 30], [-6, 30], [-6, 0]]);assert.ok(Math.abs(r.L - 30) < 1e-6 && Math.abs(r.W - 6) < 1e-6);
});

test('far street lamps: every lamp of a street has the street\'s number, so whole streets drop out far away', () => {
  const roads = [{k: 'residential', w: 6, p: [0, 0, 300, 0]}, {k: 'residential', w: 6, p: [0, 50, 300, 50]}, {k: 'primary', w: 11, p: [0, 100, 300, 100]}, {k: 'footway', w: 2, p: [0, 150, 300, 150]}];
  const lamps = NL.roadLamps(roads), byStreet = s => lamps.filter(l => Math.abs(l.s - s) < 3);
  for (const s of [0, 50, 100]) {const q = byStreet(s).map(l => l.q);assert.ok(q.length > 5);assert.ok(q.every(v => v === q[0]), 'one number per street');}
  assert.notEqual(byStreet(0)[0].q, byStreet(50)[0].q);
  const lp = NL.lampPoints(lamps, () => 0);assert.equal(lp.farInfo.length, lp.info.length);
  lamps.forEach((l, i) => {
    const size = lp.farInfo[i * 3], kind = lp.farInfo[i * 3 + 2];
    assert.ok(kind >= 3 && kind <= 3.45 + 1e-9 && Math.abs(kind - (3 + .45 * l.q)) < 1e-9);
    assert.equal(size, l.k === 'main' ? 2.2 : l.k === 'path' ? 1.6 : 1.8);
  });
  const c = lp.col.slice(0, 3);assert.ok(c[2] / c[0] > .6, 'white-warm LED, not orange sodium (the photo)');
});

test('far windows: a building\'s number rides in the size\'s decimals, the same for all its windows', () => {
  const blds = [0, 1, 2].map(i => ({ring: [[i * 40, 0], [i * 40 + 20, 0], [i * 40 + 20, 12], [i * 40, 12]], base: 0, top: 15}));
  const w = NL.windowLights(blds, {maxShare: 1});const sizes = new Map();
  for (let i = 0; i < w.pos.length / 3; i++) {const b = Math.round((w.pos[i * 3] - 10) / 40), s = w.info[i * 3];assert.ok(s >= 1.5 && s < 1.51);if (w.info[i * 3 + 2] !== 4) continue;if (!sizes.has(b)) sizes.set(b, s);assert.equal(sizes.get(b), s);}
  assert.equal(new Set(sizes.values()).size, 3, 'each building its own number');
});

test('towers of 50 m or more: lit more densely, with a ring of light round the top', () => {
  const ring = [[0, 0], [40, 0], [40, 30], [0, 30]], tower = {ring, base: 0, top: 110}, block = {ring, base: 0, top: 30};
  const t = NL.officeLights([tower]), b = NL.officeLights([block]);
  const crown = [];for (let i = 0; i < t.pos.length / 3; i++) if (Math.abs(t.pos[i * 3 + 1] - 109.2) < 1e-6) crown.push(i);
  assert.ok(crown.length >= 30, `${crown.length} crown lights`);assert.ok(crown.every(i => t.info[i * 3 + 1] === 0), 'on as soon as it is dark');
  assert.ok(t.pos.length / 3 / 110 > 1.4 * (b.pos.length / 3 / 30), 'more lights per metre of height than an office block');
  for (let i = 0; i < b.pos.length / 3; i++) assert.ok(b.pos[i * 3 + 1] < 29, 'no crown under 50 m');
});

test('landmark lights: the Opera\'s glass foyer and MUNCH\'s leaning slab; other landmarks none', () => {
  const sq = (cx, cs, r) => [cx - r, cs - r, cx + r, cs - r, cx + r, cs + r, cx - r, cs + r];
  const opera = {kind: 'opera', ring: sq(0, 0, 60), c: [0, 0], axis: [1, 0], L: 120, W: 120, roof: 32, fly: 54};
  const munch = {kind: 'munch', ring: sq(500, 0, 40), c: [500, 0], axis: [0, -1], L: 86, W: 53, top: 60};
  const church = {kind: 'church', ring: sq(900, 0, 20), c: [900, 0], axis: [1, 0], L: 40, W: 20, top: 50};
  const o = NL.landmarkLights([opera], () => 5), m = NL.landmarkLights([munch], () => 5), c = NL.landmarkLights([church], () => 5);
  assert.equal(c.pos.length, 0);
  assert.ok(o.pos.length / 3 > 100);for (let i = 0; i < o.pos.length / 3; i++) {assert.ok(o.pos[i * 3 + 1] > 5 && o.pos[i * 3 + 1] < 16, 'the foyer, under the roof');assert.equal(o.info[i * 3 + 2], 0);}
  assert.ok(m.pos.length / 3 > 200);let maxY = 0, leanS = 0;
  for (let i = 0; i < m.pos.length / 3; i++) {const y = m.pos[i * 3 + 1];maxY = Math.max(maxY, y);if (y > 60) leanS = Math.min(leanS, m.pos[i * 3 + 2]);}
  assert.ok(maxY > 55 && maxY < 65, 'up to the top');
  // (the axis points to -s here: the top floors lean toward +s, as the model's lean is against the axis)
  const topS = [];for (let i = 0; i < m.pos.length / 3; i++) if (m.pos[i * 3 + 1] > 60) topS.push(m.pos[i * 3 + 2]);
  const lowS = [];for (let i = 0; i < m.pos.length / 3; i++) if (m.pos[i * 3 + 1] > 12 && m.pos[i * 3 + 1] < 40) lowS.push(m.pos[i * 3 + 2]);
  assert.ok(Math.max(...topS) > Math.max(...lowS) + 3, 'the top floors lean');
  assert.ok(leanS <= 0);
});

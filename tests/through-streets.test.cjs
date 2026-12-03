// No invisible wall across a street (issue #226: "an invisible wall across Vogts gate, from the building on the west side to the
// building on the east side; the tram passes, you cannot walk or drive past"). Built from the same data and code as the game:
// the walkable areas (Surroundings.walkRects: the old square, the patches' play boxes, the seams between them), the street
// surface you stand on (road-surface.js, via tools/road-roughness.cjs) and the buildings as solids, in walk-collision.js.
// Until 4 Nov 2026 (issue #64, PR #80) the Myrens and Gamle Oslo play boxes left a gap from s 520 to s 600: its edge was such a
// wall, right across Vogts gate at s 520. Both tests below fail on that layout.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const R = require('../tools/road-roughness.cjs');
const L = R.load(), S = L.surface, D = L.D;
require(path.join(__dirname, '..', 'surroundings.js'));
const C = require(path.join(__dirname, '..', 'walk-collision.js'));
const Sur = window.Surroundings;

// The walk world in the local frame (x east, z = s south): the walkable rectangles stand on the street surface; buildings are
// solid from top to bottom (a building across a street blocks it at any height).
function walkWorld(rects) {
  const floors = rects.map(r => ({name: r.name, points: [[r.x0, r.s0], [r.x1, r.s0], [r.x1, r.s1], [r.x0, r.s1]].map(([x, z]) => ({x, z})), height: p => S.height(p.x, p.z)}));
  const ring = flat => {const o = [];for (let i = 0; i < flat.length; i += 2) o.push({x: flat[i], z: flat[i + 1]});return o;};
  const near = (x, s, m) => rects.some(r => x > r.x0 - m && x < r.x1 + m && s > r.s0 - m && s < r.s1 + m);
  const obstacles = [];
  for (const b of D.buildings) if (near(b.r.o[0], b.r.o[1], 40)) obstacles.push({points: ring(b.r.o), kind: 'building'});
  for (const d of L.districts) for (const b of d.buildings) if (near(b.ring[0][0], b.ring[0][1], 40)) obstacles.push({points: b.ring.map(([x, z]) => ({x, z})), kind: 'building'});
  return C.createWorld({floors, obstacles, radius: .18, clearance: .08});
}
const rects = Sur.walkRects(D.terrain.half, Sur.PLAY_HALF, L.districts);
const W = walkWorld(rects);

// Walk a line in steps of half a metre, as the game does (move + fall); returns the places where you are stopped.
function walkLine(W, pts) {
  const stops = [];let p = {x: pts[0][0], z: pts[0][1]}, y = S.height(p.x, p.z);
  for (let i = 1; i < pts.length; i++) {
    const q = {x: pts[i][0], z: pts[i][1]}, d = {x: q.x - p.x, z: q.z - p.z}, n = C.walk(W, p, d, 1.6, y);
    if (Math.hypot(n.x - p.x, n.z - p.z) < Math.hypot(d.x, d.z) * .5) {stops.push([Math.round(q.x), Math.round(q.z)]);p = q;y = S.height(q.x, q.z);continue;}
    p = {x: n.x, z: n.z};y = n.y;
  }
  return stops;
}
// Vogts gate (OpenStreetMap, as in the old square's, Myrens' and Gamle Oslo's data) from Sandakerveien in the north down to
// Biermanns gate, and on along Toftes gate with the tram towards Birkelunden.
const VOGTS = [[-534.1, -95.3], [-539.1, -83.8], [-565.6, -29.1], [-575.5, -8.5], [-599.4, 41], [-607.5, 57.5], [-651.1, 148], [-654.4, 154.7],
  [-714.1, 283.2], [-802.4, 498.1], [-863.9, 647.7], [-866.6, 655.3], [-868.9, 664.8], [-869.8, 680.9], [-867.5, 880.4], [-867.9, 997.5]];
function line(poly, off) {// every half metre along poly, off metres to the right (east when going south)
  const out = [];
  for (let i = 0; i + 1 < poly.length; i++) {
    const [x0, s0] = poly[i], [x1, s1] = poly[i + 1], l = Math.hypot(x1 - x0, s1 - s0), ux = (x1 - x0) / l, us = (s1 - s0) / l;
    for (let t = 0; t < l; t += .5) out.push([x0 + ux * t - us * off, s0 + us * t + ux * off]);
  }
  out.push([poly[poly.length - 1][0], poly[poly.length - 1][1]]);
  return out;
}

test('Vogts gate: you walk its whole length in both directions, on the tram tracks and in both lanes', () => {
  for (const off of [0, -.75, .75, -2.5, 2.5]) for (const back of [false, true]) {
    const pts = line(VOGTS, off);if (back) pts.reverse();
    assert.deepEqual(walkLine(W, pts), [], `offset ${off} m, ${back ? 'north' : 'south'}bound`);
  }
});

// Every car street of the old square and the patches, 1 m at a time along the centre line: you stand every 0.25 m and the ground
// under your feet goes on within a step. Where that fails, four more lines across the carriageway are walked (walk-collision's
// move). A wall across the street = all five stopped (cars and trees in a lane are not walls). A street that runs into a
// building (a passage under it in the real city, or a garage door) is left out: there you see the wall that stops you.
const insidePoly = (x, s, r) => {let ins = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const a = r[j], c = r[i];if ((a[1] > s) !== (c[1] > s) && x < (c[0] - a[0]) * (s - a[1]) / (c[1] - a[1]) + a[0]) ins = !ins;}return ins;};
const buildingCells = new Map();
{
  const add = r => {let x0 = Infinity, x1 = -Infinity, s0 = Infinity, s1 = -Infinity;for (const [x, s] of r) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}
    for (let i = Math.floor(x0 / 32); i <= Math.floor(x1 / 32); i++) for (let j = Math.floor(s0 / 32); j <= Math.floor(s1 / 32); j++) {const k = i + ',' + j;if (!buildingCells.has(k)) buildingCells.set(k, []);buildingCells.get(k).push(r);}};
  for (const b of D.buildings) {const r = [];for (let i = 0; i < b.r.o.length; i += 2) r.push([b.r.o[i], b.r.o[i + 1]]);add(r);}
  for (const d of L.districts) for (const b of d.buildings) add(b.ring);
}
const underBuilding = (x, s) => (buildingCells.get(Math.floor(x / 32) + ',' + Math.floor(s / 32)) || []).some(r => insidePoly(x, s, r));
function wallsAcross(W) {
  const CAR = new Set(['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'unclassified', 'living_street']);
  const inRects = (x, s) => rects.some(r => x >= r.x0 && x <= r.x1 && s >= r.s0 && s <= r.s1);
  const walls = [], intoBuildings = new Set();let metres = 0;
  for (const c of S.chains) {
    if (c.path || !CAR.has(c.k)) continue;
    const w = c.w || 6, offs = [-w / 4, w / 4, -(w / 2 - .6), w / 2 - .6];let last = -1e9;
    for (let t = 1; t + 1 < c.L; t += 1) {
      const A = R.along(c, t), B = R.along(c, t + 1);
      if (!inRects(A.x, A.s) || !inRects(B.x, B.s)) continue;metres++;
      // the centre line, every 0.25 m
      let y = S.height(A.x, A.s), ok = C.canStand(W, {x: A.x, z: A.s}, 1.6, y);
      for (let k = 1; k <= 4 && ok; k++) {const p = {x: A.x + (B.x - A.x) * k / 4, z: A.s + (B.s - A.s) * k / 4}, g = C.supportAt(W, p, y);ok = !!g && C.canStand(W, p, 1.6, g.y);if (ok) y = g.y;}
      if (ok) continue;
      let blocked = 1;
      for (const o of offs) {
        const p = {x: A.x - A.fs * o, z: A.s + A.fx * o}, q = {x: B.x - B.fs * o, z: B.s + B.fx * o}, y0 = S.height(p.x, p.z);
        if (!C.canStand(W, p, 1.6, y0)) {blocked++;continue;}// (a solid at the start: that lane is not open either)
        const n = C.move(W, p, {x: q.x - p.x, z: q.z - p.z}, 1.6, y0);
        if (Math.hypot(n.x - p.x, n.z - p.z) < .5) blocked++;else break;
      }
      if (blocked < 5) continue;
      if (underBuilding(A.x, A.s) || underBuilding(B.x, B.s)) {intoBuildings.add(`${c.n || c.k} at ${A.x.toFixed(0)}, ${A.s.toFixed(0)}`);continue;}
      if (t - last > 5) walls.push(`${c.n || c.k} at ${A.x.toFixed(0)}, ${A.s.toFixed(0)}`);last = t;
    }
  }
  return {walls, metres, intoBuildings};
}

test('no wall across any car street in the old square and the patches', () => {
  const {walls, metres} = wallsAcross(W);
  assert.ok(metres > 100000, `${metres} m of street checked`);
  assert.deepEqual(walls, []);
});

test('the test finds the old wall: without the Myrens / Gamle Oslo seam (before 4 Nov 2026) Vogts gate is blocked at s 520', () => {
  const old = walkWorld(rects.filter(r => r.name !== 'Seam gamle-oslo / myrens'));
  const stops = walkLine(old, line(VOGTS, 0));
  assert.ok(stops.length > 0 && Math.abs(stops[0][1] - 520) < 2, JSON.stringify(stops));
  const back = line(VOGTS, 2.5).reverse(), stopsBack = walkLine(old, back);
  assert.ok(stopsBack.length > 0 && Math.abs(stopsBack[0][1] - 600) < 2, JSON.stringify(stopsBack));
  // and the scan of every street finds it too (with every street that crossed that gap)
  const {walls} = wallsAcross(old), vogts = walls.filter(w => w.startsWith('Vogts gate at '));
  assert.ok(vogts.length > 0, walls.join('; '));
});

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
const ROOT = path.join(__dirname, '..');
// All the map patches of the game (tools/road-roughness.cjs loads five of them): the street surface as surroundings.js makes it.
function loadAll() {
  global.window = globalThis;
  require(path.join(ROOT, 'surroundings-data.js'));
  for (const f of ['gamle-oslo', 'myrens', 'loren', 'okern', 'mollergata', 'grefsen', 'holmenkollen']) require(path.join(ROOT, f + '-data.js'));
  for (const f of ['bridges-data.js', 'akerselva-data.js']) require(path.join(ROOT, f));
  const District = require(path.join(ROOT, 'district.js')), RS = require(path.join(ROOT, 'road-surface.js')), CT = require(path.join(ROOT, 'city-textures.js'));
  const D = window.SURROUNDINGS, districts = window.DISTRICTS.map(d => District.decode(d));
  const b = Buffer.from(D.terrain.dm, 'base64'), raw = new Int16Array(b.buffer, b.byteOffset, b.length / 2), h = new Float32Array(raw.length);for (let i = 0; i < raw.length; i++) h[i] = raw[i] / 10;
  const W = RS.world({square: {h, n: D.terrain.n, half: D.terrain.half, step: D.terrain.step, roads: D.roads}, districts, DZ: District});
  const surface = RS.create({...W, bridges: RS.bridgesOf(window.BRIDGES, {kayak: window.AKERSELVA}), slabsAt: (x, s) => ['lokka', 'toyen', 'gronland', 'kampen', 'bjorvika'].includes(CT.zoneAt(x, s))});
  return {D, districts, surface, world: W};
}
const L = loadAll(), S = L.surface, D = L.D;
require(path.join(ROOT, 'surroundings.js'));
const C = require(path.join(ROOT, 'walk-collision.js'));
const GT = require(path.join(ROOT, 'game-transit.js'));
const BP = require(path.join(ROOT, 'building-passages.js'));
const Sur = window.Surroundings;
const pairs = f => {const o = [];for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
// Streets through buildings (issue #231): as surroundings.js, the old square's enterable buildings have none.
const RINGS = [...D.buildings.map(b => pairs(b.r.o)), ...L.districts.flatMap(d => d.buildings.map(b => b.ring))];
const PF = BP.find([...D.buildings.map((b, i) => b.enter !== undefined ? null : RINGS[i]), ...RINGS.slice(D.buildings.length)], S.chains);

// The walk world in the local frame (x east, z = s south): the walkable rectangles stand on the street surface; buildings are
// solid from top to bottom (a building across a street blocks it at any height), except their street passages (issue #231): a
// void in the solid up to 1.8 m under the ceiling (4.5 m over the street) and thin walls along its sides, as surroundings.js.
const P3 = ([x, z]) => ({x, z});
function walkWorld(rects, passages = true, radius = .18) {
  const floors = rects.map(r => ({name: r.name, points: [[r.x0, r.s0], [r.x1, r.s0], [r.x1, r.s1], [r.x0, r.s1]].map(([x, z]) => ({x, z})), height: p => S.height(p.x, p.z)}));
  const near = (x, s, m) => rects.some(r => x > r.x0 - m && x < r.x1 + m && s > r.s0 - m && s < r.s1 + m);
  const obstacles = [];
  RINGS.forEach((r, i) => {
    if (!near(r[0][0], r[0][1], 40) || (passages && PF.small.has(i))) return;
    const o = {points: r.map(P3), kind: 'building'}, list = passages && PF.passages.get(i);
    if (list) {
      const top = Math.max(...list.map(P => BP.height(P, S.height).floor)) + BP.CLEAR, sol = BP.solids(r, list.map(P => ({...P, top})));
      o.voids = sol.voids.map(v => ({points: v.points.map(P3), minY: -Infinity, maxY: v.maxY}));
      for (const w of sol.walls) obstacles.push({points: w.points.map(P3), maxY: w.maxY, kind: 'passage side'});
    }
    obstacles.push(o);
  });
  return C.createWorld({floors, obstacles, radius, clearance: .08});
}
const rects = Sur.walkRects(D.terrain.half, Sur.PLAY_HALF, L.districts);
const W = walkWorld(rects);

// Walk a line in steps of half a metre, as the game does (move + fall); returns the places where you are stopped.
function walkLine(W, pts) {
  const stops = [];let p = {x: pts[0][0], z: pts[0][1]}, y = S.height(p.x, p.z);
  for (let i = 1; i < pts.length; i++) {
    const q = {x: pts[i][0], z: pts[i][1]}, d = {x: q.x - p.x, z: q.z - p.z}, n = C.walk(W, p, d, 1.6, y);
    if (((n.x - p.x) * d.x + (n.z - p.z) * d.z) / Math.hypot(d.x, d.z) < Math.hypot(d.x, d.z) * .5) {stops.push([Math.round(q.x), Math.round(q.z)]);p = q;y = S.height(q.x, q.z);continue;}
    p = {x: n.x, z: n.z};y = n.y;// (stopped = less than half the step's progress along the way: sliding along a slanting wall is not getting past it)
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
  RINGS.forEach((r, i) => {if (!PF.small.has(i)) add(r);});
}
const underBuilding = (x, s) => (buildingCells.get(Math.floor(x / 32) + ',' + Math.floor(s / 32)) || []).some(r => insidePoly(x, s, r));
// a street that ends inside a building (a garage door, a loading bay, a courtyard the map fills in): a real end
// (anywhere along the stretch of it inside the buildings)
const realEnd = (x, s) => PF.ends.some(e => e.run.some(p => Math.hypot(p[0] - x, p[1] - s) < 2));
function wallsAcross(W, keep = () => true) {
  const CAR = new Set(['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'unclassified', 'living_street', 'service', 'pedestrian']);
  const inRects = (x, s) => rects.some(r => x >= r.x0 && x <= r.x1 && s >= r.s0 && s <= r.s1);
  const walls = [], intoBuildings = new Set();let metres = 0;
  for (const c of S.chains) {
    if (c.path || !CAR.has(c.k)) continue;
    const w = c.w || 6, offs = [-w / 4, w / 4, -(w / 2 - .6), w / 2 - .6];let last = -1e9;
    for (let t = 1; t + 1 < c.L; t += 1) {
      const A = R.along(c, t), B = R.along(c, t + 1);
      if (!inRects(A.x, A.s) || !inRects(B.x, B.s) || !keep(A.x, A.s)) continue;metres++;
      // the centre line, every 0.25 m
      let y = S.height(A.x, A.s), ok = C.canStand(W, {x: A.x, z: A.s}, 1.6, y);
      for (let k = 1; k <= 4 && ok; k++) {const p = {x: A.x + (B.x - A.x) * k / 4, z: A.s + (B.s - A.s) * k / 4}, g = C.supportAt(W, p, y);ok = !!g && C.canStand(W, p, 1.6, g.y);if (ok) y = g.y;}
      if (ok) continue;
      let blocked = 1;
      for (const o of offs) {
        const p = {x: A.x - A.fs * o, z: A.s + A.fx * o}, q = {x: B.x - B.fs * o, z: B.s + B.fx * o}, y0 = S.height(p.x, p.z);
        if (!C.canStand(W, p, 1.6, y0)) {blocked++;continue;}// (a solid at the start: that lane is not open either)
        const n = C.move(W, p, {x: q.x - p.x, z: q.z - p.z}, 1.6, y0);
        if (((n.x - p.x) * (q.x - p.x) + (n.z - p.z) * (q.z - p.z)) / Math.hypot(q.x - p.x, q.z - p.z) < .5) blocked++;else break;// (along the street)
      }
      if (blocked < 5) continue;
      const into = underBuilding(A.x, A.s) || underBuilding(B.x, B.s);
      if (into && (realEnd(A.x, A.s) || realEnd(B.x, B.s))) {intoBuildings.add(`${c.n || c.k} at ${A.x.toFixed(0)}, ${A.s.toFixed(0)}`);continue;}
      if (t - last > 5) walls.push(`${c.n || c.k}${into ? ' (into a building, no passage)' : ''} at ${A.x.toFixed(0)}, ${A.s.toFixed(0)}`);last = t;
    }
  }
  return {walls, metres, intoBuildings};
}

test('no wall across any car street in the old square and the patches', () => {
  const {walls, metres} = wallsAcross(W);
  assert.ok(metres > 100000, `${metres} m of street checked`);
  assert.deepEqual(walls, []);
});

// The streets that still stop at a building are real ends (issue #231), each listed here with its reason; a new one fails.
//  - 40 service roads: 24 bus bays under the Bjørvika bus terminal (Galleri Oslo, about -1033..-918, 2730..2764), garage
//    doors, loading bays and courtyards the map fills in.
//  - Landstads gate's service way at (-1459, 820): into the courtyard of a block the map draws as one building.
//  - Kongeveien at (-6148, -3096) (Holmenkollen): the map runs the street's last metres into a building.
// Stops the game has that this scan does not build (found by the scan in the browser, 3 Dec 2026): fences at the edges of the
// world; the two closed gates in Oslo prison's wall (-131, 2934) and (-70, 2965), where service roads meet the wall; the
// Bjørvika trunk road at (-1140, 2704), whose bridge deck ends at the bus terminal (OSM layer 1 over a road at the ground).
test('every street that still stops at a building is a known real end', () => {
  const others = PF.ends.filter(e => e.k !== 'service').map(e => `${e.n} at ${e.at.map(v => Math.round(v)).join(', ')}`);
  assert.deepEqual(others, ['Kongeveien at -6148, -3096']);
  assert.ok(PF.ends.length <= 42, `${PF.ends.length} ends: ` + PF.ends.map(e => `${e.n || e.k} at ${e.at.map(v => Math.round(v)).join(', ')}`).join('; '));
});

test('the test finds the old wall: without the Myrens / Gamle Oslo seam (before 4 Nov 2026) Vogts gate is blocked at s 520', () => {
  const old = walkWorld(rects.filter(r => r.name !== 'Seam gamle-oslo / myrens').filter(r => r.x0 < -400 && r.s1 > 0 && r.s0 < 1600));
  const stops = walkLine(old, line(VOGTS, 0));
  assert.ok(stops.length > 0 && Math.abs(stops[0][1] - 520) < 2, JSON.stringify(stops));
  const back = line(VOGTS, 2.5).reverse(), stopsBack = walkLine(old, back);
  assert.ok(stopsBack.length > 0 && Math.abs(stopsBack[0][1] - 600) < 2, JSON.stringify(stopsBack));
  // and the scan of every street finds it too (with every street that crossed that gap)
  const {walls} = wallsAcross(old, (x, s) => s > 400 && s < 720 && x < -600), vogts = walls.filter(w => w.startsWith('Vogts gate at '));
  assert.ok(vogts.length > 0, walls.join('; '));
});

// Metro tunnel mouths (game-transit.js). The scan in the game found two more walls across streets where trams run: at
// Trondheimsveien by Sinsen a mouth's cut-and-cover box runs under the street, and its solid stood 1.4 m out of the street over
// the whole box (one solid as high as the portal from 18 m in front of the mouth to where the ground covers the box); at
// Grefsenveien by Storo the mouth and its walls stood in the street itself.
test('the solids of a tunnel mouth are no higher than its drawn walls, so a buried box under a street is no wall', () => {
  // A box going down at 5 % into the hill; a street crosses over it 20 m in, at the ground 1.5 m under the old solid's top.
  const H = 5.4, rail0 = 10, railAt = u => u <= 0 ? rail0 : rail0 - u * .05, end = 40;
  const walls = GT.portalWalls({end, rail0, H, railAt, v0: -5, v1: 5, vm: 0});
  const street = rail0 + H + 1.2 - 1.5;
  for (const w of walls) {
    if (w.t > 1) {assert.equal(w.top, rail0 + H + 1.2, 'the mouth itself');continue;}
    // what is drawn there: the wing walls in front, the box roof behind the mouth
    const drawn = u => w.ub <= 0 ? Math.max(rail0 + H * (1 + u / 18 * .78), railAt(u) + 1.2) : railAt(u) + H + .45;
    assert.ok(Math.abs(w.top - Math.max(drawn(w.ua), drawn(w.ub))) < 1e-9, `piece ${w.ua}..${w.ub}`);
    if (w.ua >= 20) assert.ok(w.top < street, `over the street ${w.ua}..${w.ub}: top ${w.top.toFixed(2)} under the street ${street.toFixed(2)}`);
  }
  // both side walls, all the way from 18 m in front of the mouth to the end of the box
  const side = walls.filter(w => w.t < 1);
  assert.equal(side.length, 2 * (18 + end) / 2);
  assert.equal(Math.min(...side.map(w => w.ua)), -18);assert.equal(Math.max(...side.map(w => w.ub)), end);
  // In a walk world: walking along the street over the box goes on; walking into the mouth's cut is stopped by its wall.
  const L = (u, v) => [u, v];
  const W2 = C.createWorld({floors: [{points: [{x: -60, z: -60}, {x: 80, z: -60}, {x: 80, z: 60}, {x: -60, z: 60}], y: street}],
    obstacles: walls.map(w => ({points: [L(w.ua, w.v - w.t), L(w.ub, w.v - w.t), L(w.ub, w.v + w.t), L(w.ua, w.v + w.t)].map(([x, z]) => ({x, z})), minY: 0, maxY: w.top})), radius: .18});
  const over = C.move(W2, {x: 25, z: -20}, {x: 0, z: 40}, 1.6, street);
  assert.ok(Math.abs(over.z - 20) < 1e-6, `across the street over the box: got to ${over.z.toFixed(2)}`);
  const low = C.createWorld({floors: [{points: [{x: -60, z: -60}, {x: 80, z: -60}, {x: 80, z: 60}, {x: -60, z: 60}], y: rail0 + .5}],
    obstacles: walls.map(w => ({points: [L(w.ua, w.v - w.t), L(w.ub, w.v - w.t), L(w.ub, w.v + w.t), L(w.ua, w.v + w.t)].map(([x, z]) => ({x, z})), minY: 0, maxY: w.top})), radius: .18});
  const into = C.move(low, {x: -10, z: -20}, {x: 0, z: 40}, 1.6, rail0 + .5);
  assert.ok(into.z < -5.4, `into the cut from the side: stopped at ${into.z.toFixed(2)}`);
});

test('a tunnel mouth is not built in a car street', () => {
  // the mouth at the origin, the tunnel going +u; a street 9 m wide along u (as Grefsenveien) or across the cut, or 40 m away
  const L = (u, v) => [u, v];
  assert.equal(GT.portalInStreet(L, -5, 5, (x, s) => Math.abs(s - 2) < 4.5), true, 'along the street');
  assert.equal(GT.portalInStreet(L, -5, 5, (x, s) => Math.abs(x + 10) < 4.5), true, 'across the open cut');
  assert.equal(GT.portalInStreet(L, -5, 5, (x, s) => Math.abs(x - 30) < 4.5), false, 'across the buried box, 30 m in: fine');
  assert.equal(GT.portalInStreet(L, -5, 5, (x, s) => Math.abs(s - 40) < 4.5), false, 'a street 40 m away');
  // issue #231: a street across the cut 10 m in front of the mouth (Grefsenveien at Storo): with walls 8 m long it is clear of it
  const across = (x, s) => Math.abs(x + 13) < 4.5;
  assert.equal(GT.portalInStreet(L, -5, 5, across, 8), false, 'walls 8 m out');
  assert.equal(GT.portalInStreet(L, -5, 5, across, 10), true, 'walls 10 m out');
  const short = GT.portalWalls({end: 10, rail0: 10, H: 5.4, railAt: () => 10, v0: -5, v1: 5, vm: 0, wing: 8}).filter(w => w.t < 1);
  assert.equal(Math.min(...short.map(w => w.ua)), -8);assert.equal(short.length, 2 * (8 + 10) / 2);
});

// Storo (issue #231): the metro ran on over the hill and sank into the ground with no mouth, 1.1 m over Grefsenveien before it.
// OpenStreetMap has its tunnel start under the Grefsenveien bridge, at (87, -1002) southbound and (76, -1000) northbound; the
// transit data put it 50 m and 25 m off (tools/make-transit.cjs read the first half of a way's first piece as the way before).
test('Storo: the metro goes into its tunnel where the map has it, under the Grefsenveien bridge', () => {
  const TT = require(path.join(ROOT, 'transit-timetable.js')), N = TT.decode(require(path.join(ROOT, 'transit-data.js')));
  const ends = [];
  for (const d of N.dirs) {
    if (d.line.mode !== 'metro') continue;
    for (let k = 1; k < d.n; k++) if (d.tunnel[k] !== d.tunnel[k - 1] && Math.hypot(d.X[k] - 82, d.S[k] + 1000) < 60) ends.push([d.line.ref, d.X[k], d.S[k]]);
  }
  assert.ok(ends.length >= 2, JSON.stringify(ends));
  for (const [ref, x, s] of ends) assert.ok(Math.min(Math.hypot(x - 87, s + 1002), Math.hypot(x - 76, s + 1000)) < 6, `line ${ref} at ${x.toFixed(1)}, ${s.toFixed(1)}`);
});

// Streets through buildings (issue #231): Edvard Griegs allé under its two houses, Mastrups gate through its gateway, Tore Hunds
// vei, the roads under the Bjørvika bus terminal and the service roads through buildings: each passage is walked along its centre
// line both ways, and a car (radius 0.95 m) drives through it, in the walk world of the whole map.
const insideAny = (x, s) => underBuilding(x, s);
test('every street passage through a building: you walk it both ways and a car fits through', () => {
  assert.ok(PF.list.length >= 60, `${PF.list.length} passages`);
  const names = new Set(PF.list.map(P => P.n));
  for (const n of ['Edvard Griegs allé', 'Mastrups gate', 'Tore Hunds vei', 'Eikenga', 'Innspurten', 'Møllergata', 'Karvesvingen']) assert.ok(names.has(n), n);
  const car = walkWorld(rects, true, .95), bad = [];
  for (const P of PF.list) {
    const pts = line(P.line, 0);
    // (in the middle or half way to either side: a kerb on the line under a building is no wall)
    for (const back of [false, true]) if ([0, -P.hw / 2, P.hw / 2].every(o => {const q = line(P.line, o);return walkLine(W, back ? q.reverse() : q).length > 0;})) bad.push(`walk ${P.n || P.k} ${P.line[0].map(Math.round)}`);
    // the car: a straight line in the middle of the corridor, inside the buildings only (outside them other things may stand)
    for (const [x, s] of pts) if (insideAny(x, s) && !C.canStand(car, {x, z: s}, 1.4, S.height(x, s))) {bad.push(`car ${P.n || P.k} at ${x.toFixed(0)}, ${s.toFixed(0)}`);break;}
  }
  assert.deepEqual(bad, []);
});
test('without the passages those streets ran into the buildings (the walls the scan found before issue #231)', () => {
  const old = walkWorld(rects, false), names = ['Edvard Griegs allé', 'Mastrups gate', 'Tore Hunds vei'];
  for (const n of names) {const P = PF.list.find(Q => Q.n === n);assert.ok(walkLine(old, line(P.line, 0)).length > 0, n);}
});
test('passage geometry: cut walls, side walls facing the corridor, the ceiling inside the building', () => {
  // a 20 x 10 m building, a street 6 m wide across it in s
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]], chain = {p: [10, -20, 10, 30], cum: [0, 50], L: 50, k: 'residential', w: 6, hw: 3};
  const F = BP.find([ring], [chain]);assert.equal(F.list.length, 1);const P = F.list[0];
  // (its line: from 1.5 m past the first point outside the building, sampled every 0.5 m, to 1.5 m past the last)
  assert.equal(P.hw, 3.5);assert.equal(P.line.length, 2);assert.ok(P.line[0][1] <= -1.5 && P.line[0][1] >= -2);assert.ok(P.line[1][1] >= 11.5 && P.line[1][1] <= 12);
  // the north wall: open from x 6.5 to 13.5
  assert.deepEqual(BP.cutEdge([0, 0], [20, 0], [P]).map(([a, b, o]) => [+(a * 20).toFixed(2), +(b * 20).toFixed(2), o]), [[0, 6.5, false], [6.5, 13.5, true], [13.5, 20, false]]);
  const sd = BP.sides(ring, P);assert.equal(sd.length, 2);
  for (const [p, q] of sd) {const nx = -(q[1] - p[1]), ns = q[0] - p[0], mx = (p[0] + q[0]) / 2;assert.ok(Math.sign(nx) === Math.sign(10 - mx) && Math.abs(ns) < 1e-9, 'faces the corridor');assert.ok(Math.abs(Math.abs(q[1] - p[1]) - 10) < 1e-9);}
  const ce = BP.ceilings(ring, P);assert.equal(ce.length, 1);assert.ok(Math.abs(Math.abs(BP.area(ce[0])) - 70) < 1e-6);
  // a street that goes into the building and ends there: a real end, no passage
  const E = BP.find([ring], [{p: [10, -20, 10, 5], cum: [0, 25], L: 25, k: 'service', w: 3.6, hw: 1.8}]);
  assert.equal(E.list.length, 0);assert.equal(E.ends.length, 1);
  // a shed of 3 x 3 m on a street's line is taken away
  const T2 = BP.find([[[9, 4], [12, 4], [12, 7], [9, 7]]], [chain]);assert.equal(T2.list.length, 0);assert.ok(T2.small.has(0));
});

// Issue #272: the old square's far ground tiles are built a few ms a frame (road-surface.js tileSteps): the same mesh as tile(),
// also when height queries run between the steps (the walking and the cars ask every frame).
test('tileSteps builds the same ground as tile, with height queries between its steps', () => {
  const G = L.world.old, I = x => Math.round((x - G.x0) / G.step);
  const i0 = I(300), j0 = I(-200), i1 = I(450), j1 = I(-50);
  // (a first build of a place fills the grid's caches; its normals at block edges differ by up to 0.08 from a later build's,
  // as before this change: compare with a build after it)
  S.tile(G, i0, j0, i1, j1);const a = S.tile(G, i0, j0, i1, j1);
  const gen = S.tileSteps(G, i0, j0, i1, j1);let r, steps = 0;
  while (!(r = gen.next()).done) {steps++;S.height(-50 + steps, 40);S.height(350, -150 + steps);}
  assert.ok(steps >= 4, 'more than one step: ' + steps);
  for (const k of ['pos', 'nor', 'street', 'index']) assert.deepEqual(Array.from(r.value[k]), Array.from(a[k]), k);
});

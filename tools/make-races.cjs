/* Makes races-data.js (issue #249): the street races' checkpoints, the skate parks and the car meet, from the game's own map
 * data (OpenStreetMap contributors, ODbL 1.0; no network: the OSM outlines are read from the downloads in assets/osm/).
 *   node tools/make-races.cjs        (then python build.py)
 * - Street races: each checkpoint is where two real streets cross (found in the game's own street lines), or, for the hill
 *   climb, a point every ~230 m along Grefsenkollveien. The race is free between checkpoints (drive any way you like).
 * - Skate parks: the OSM pitches tagged sport=skateboard inside the built map (Jordal skatepark, Thorsovrampen, and the
 *   unnamed pitch by Hans Nielsen Hauges gate). Oslo skatehall (Voldsløkka) is an indoor hall (a building): not used.
 * - The car meet: Grefsenkollen utfartsparkering (amenity=parking, 5,900 m²), the car park at the top of the hill climb.
 * Writes window.RACES = {courses: [{id, name, where, cps: [x, s, yaw, w, ...], len (m: gate to gate, or along the road for a climb), climb?}], parks: [{id, name, kind, ring: [x, s, ...],
 *   c: [x, s], yaw, L, W}], meet: {id, name, ring, c, yaw, L, W}} in local metres (x east, s south of Haarklous plass 17A;
 *   yaw 0 faces south (+s), the way (dx, ds) = (sin yaw, cos yaw)).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'races-data.js');
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

// The game's streets: every named car street of the old square and the patches, as segments.
function streets() {
  const W = require('./make-oddjobs.cjs').world();
  const CAR = /^(primary|secondary|tertiary|residential|unclassified|living_street|trunk|trunk_link|primary_link|secondary_link|tertiary_link)/;
  const roads = [...W.D.roads, ...W.districts.flatMap(d => d.roads)].filter(r => r.n && r.p && CAR.test(r.k));
  return {W, roads};
}
// Where two named streets cross, nearest to a hint (they can cross more than once).
function crossing(roads, a, b, hint) {
  let best = null;
  for (const A of roads) {
    if (A.n !== a) continue;
    for (const B of roads) {
      if (B.n !== b) continue;
      for (let i = 0; i + 3 < A.p.length; i += 2) for (let j = 0; j + 3 < B.p.length; j += 2) {
        const p0 = [A.p[i], A.p[i + 1]], d1 = [A.p[i + 2] - p0[0], A.p[i + 3] - p0[1]], q0 = [B.p[j], B.p[j + 1]], d2 = [B.p[j + 2] - q0[0], B.p[j + 3] - q0[1]];
        const den = d1[0] * d2[1] - d1[1] * d2[0];if (Math.abs(den) < 1e-9) continue;
        const t = ((q0[0] - p0[0]) * d2[1] - (q0[1] - p0[1]) * d2[0]) / den, u = ((q0[0] - p0[0]) * d1[1] - (q0[1] - p0[1]) * d1[0]) / den;
        if (t < -.03 || t > 1.03 || u < -.03 || u > 1.03) continue;
        const p = [p0[0] + d1[0] * t, p0[1] + d1[1] * t], d = Math.hypot(p[0] - hint[0], p[1] - hint[1]);
        if (!best || d < best.d) best = {d, p, w: Math.max(A.w || 6, B.w || 6)};
      }
    }
  }
  if (!best || best.d > 40) throw new Error(`${a} x ${b}: no crossing near ${hint}`);
  return best;
}
// One street as a line from the point nearest `from` to the point nearest `to` (its pieces joined end to end).
function along(roads, name, from, to) {
  const parts = roads.filter(r => r.n === name).map(r => {const o = [];for (let i = 0; i + 1 < r.p.length; i += 2) o.push([r.p[i], r.p[i + 1]]);return {pts: o, w: r.w || 6};});
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3;
  // Start with the piece nearest `from`, then add the piece that starts (or ends) where the line ends.
  const dist = (pts, q) => Math.min(...pts.map(p => Math.hypot(p[0] - q[0], p[1] - q[1])));
  parts.sort((a, b) => dist(a.pts, from) - dist(b.pts, from));
  let line = parts.shift().pts.slice();
  const e0 = line[0], e1 = line[line.length - 1];if (Math.hypot(e1[0] - from[0], e1[1] - from[1]) < Math.hypot(e0[0] - from[0], e0[1] - from[1])) line.reverse();
  for (let k = 0; k < 20 && parts.length; k++) {
    const end = line[line.length - 1], i = parts.findIndex(p => near(p.pts[0], end) || near(p.pts[p.pts.length - 1], end));if (i < 0) break;
    const P = parts.splice(i, 1)[0].pts;if (!near(P[0], end)) P.reverse();line = line.concat(P.slice(1));
  }
  // Cut from the point nearest `from` to the point nearest `to`.
  const idx = q => {let b = 0, bd = 1e9;line.forEach((p, i) => {const d = Math.hypot(p[0] - q[0], p[1] - q[1]);if (d < bd) {bd = d;b = i;}});return b;};
  return line.slice(idx(from), idx(to) + 1);
}
const yawTo = (p, q) => Math.atan2(q[0] - p[0], q[1] - p[1]);
const lenOf = pts => {let L = 0;for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);return L;};

// The courses (chosen on the map, 4 Dec 2026): [street a, street b, hint x, s].
const LOOPS = [
  {id: 'torshov', name: 'Torshov-runden', where: 'Torshov, Sandaker and Haarklous plass', pts: [
    ['Hans Nielsen Hauges gate', 'Kyrre Grepps gate', -2, -295],
    ['Hans Nielsen Hauges gate', 'Åsengata', -145, -341],
    ['Sandakerveien', 'Åsengata', -532, -99],
    ['Torshovgata', 'Vogts gate', -714, 283],
    ['Ole Bulls gate', 'Torshovgata', -444, 376],
    ['Johan Svendsens gate', 'Ole Bulls gate', -399, 267],
    ['Johan Svendsens gate', 'Nordkappgata', -63, 117],
    ['Haarklous plass', 'Kyrre Grepps gate', -77, -75],
    ['Hans Nielsen Hauges gate', 'Kyrre Grepps gate', -2, -295]]},
  {id: 'lokka', name: 'Løkka-runden', where: 'Grünerløkka', pts: [
    ['Sannergata', 'Toftes gate', -867, 880],
    ['Helgesens gate', 'Toftes gate', -863, 1322],
    ['Sofienberggata', 'Toftes gate', -862, 1568],
    ['Markveien', 'Sofienberggata', -1076, 1564],
    ['Helgesens gate', 'Markveien', -1085, 1318],
    ['Markveien', 'Seilduksgata', -1088, 1213],
    ['Markveien', 'Sannergata', -1099, 902],
    ['Sannergata', 'Thorvald Meyers gate', -977, 897],
    ['Sannergata', 'Toftes gate', -867, 880]]}
];
const CLIMB = {id: 'grefsenkollen', name: 'Grefsenkollen bakkeløp', where: 'Grefsenkollveien, from Grefsen to the top', street: 'Grefsenkollveien', from: [954, -1539], to: [1514, -2320], every: 230};

// The skate parks and the car meet: OSM ways (id, file, our name, kind).
const PARKS = [
  {id: 'jordal', osm: [461359429], file: 'gamle-oslo-osm.json.gz', name: 'Jordal skatepark', kind: 'plaza'},
  {id: 'thorsov', osm: [112327917, 1230537238], file: 'torshov-osm.json', name: 'Thorsovrampen', kind: 'ramp'},
  {id: 'hnh', osm: [1568538556], file: 'torshov-osm.json', name: 'Skatespot by Hans Nielsen Hauges gate', kind: 'spot'}
];
const MEET = {id: 'grefsenkollen', osm: [26704391], file: 'grefsen-osm.json.gz', name: 'Grefsenkollen utfartsparkering'};

function osmRings(file, ids) {
  let raw = fs.readFileSync(path.join(ROOT, 'assets/osm', file));if (file.endsWith('.gz')) raw = zlib.gunzipSync(raw);
  const d = JSON.parse(raw), nodes = new Map(d.elements.filter(e => e.type === 'node').map(e => [e.id, e]));
  const sd = fs.readFileSync(path.join(ROOT, 'surroundings-data.js'), 'utf8'), origin = JSON.parse(sd.slice(sd.indexOf('{'), sd.lastIndexOf('}') + 1)).origin;
  const KX = 111320 * Math.cos(origin.lat * Math.PI / 180), loc = (lat, lon) => [(lon - origin.lon) * KX, (origin.lat - lat) * 111320];
  return ids.map(id => {const e = d.elements.find(e => e.type === 'way' && e.id === id);if (!e) throw new Error(`way ${id} not in ${file}`);const g = e.geometry || e.nodes.map(n => nodes.get(n));return g.map(q => loc(q.lat, q.lon));});
}
// The smallest box round a ring (its long side's yaw, centre, length and width): tried in 1° steps.
function box(pts) {
  let best = null;
  for (let a = 0; a < 180; a++) {
    const t = a * Math.PI / 180, u = [Math.sin(t), Math.cos(t)], n = [u[1], -u[0]];let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const p of pts) {const pa = p[0] * u[0] + p[1] * u[1], pb = p[0] * n[0] + p[1] * n[1];a0 = Math.min(a0, pa);a1 = Math.max(a1, pa);b0 = Math.min(b0, pb);b1 = Math.max(b1, pb);}
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area - 1e-6) {const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;best = {area, yaw: t, L: a1 - a0, W: b1 - b0, c: [u[0] * ca + n[0] * cb, u[1] * ca + n[1] * cb]};}
  }
  if (best.L < best.W) {best = {...best, yaw: best.yaw + Math.PI / 2, L: best.W, W: best.L};}
  return best;
}
const flat = pts => pts.flatMap(p => [r1(p[0]), r1(p[1])]);
// A union of rings: the hull of their points (the two Thorsovrampen ways side by side).
function hull(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];for (const p of P) {while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();lo.push(p);}
  for (const p of P.reverse()) {while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();up.push(p);}
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

function plan() {
  const {W, roads} = streets();
  const courses = [];
  for (const C of LOOPS) {
    const P = C.pts.map(([a, b, x, s]) => crossing(roads, a, b, [x, s]));
    const cps = [];P.forEach((q, i) => {const nxt = P[Math.min(i + 1, P.length - 1)], prv = P[Math.max(0, i - 1)], yaw = i < P.length - 1 ? yawTo(q.p, nxt.p) : yawTo(prv.p, q.p);cps.push(r1(q.p[0]), r1(q.p[1]), r2(yaw), r1(q.w));});
    courses.push({id: C.id, name: C.name, where: C.where, cps, len: Math.round(lenOf(P.map(q => q.p)))});
  }
  {
    const C = CLIMB, line = along(roads, C.street, C.from, C.to), L = lenOf(line), w = (roads.find(r => r.n === C.street) || {}).w || 6;
    const at = d => {let acc = 0;for (let i = 1; i < line.length; i++) {const a = line[i - 1], b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);if (acc + l >= d) {const t = (d - acc) / l;return {p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], yaw: yawTo(a, b)};}acc += l;}const a = line[line.length - 2], b = line[line.length - 1];return {p: b, yaw: yawTo(a, b)};};
    const n = Math.max(2, Math.round(L / C.every)), cps = [];
    for (let i = 0; i <= n; i++) {const q = at(L * i / n);cps.push(r1(q.p[0]), r1(q.p[1]), r2(q.yaw), r1(Math.max(8, w)));}
    courses.push({id: C.id, name: C.name, where: C.where, cps, len: Math.round(L), climb: true});
  }
  const parks = PARKS.map(p => {
    const rings = osmRings(p.file, p.osm), ring = rings.length > 1 ? hull(rings.flat()) : rings[0].slice(0, -1), b = box(ring);
    return {id: p.id, name: p.name, kind: p.kind, ring: flat(ring), c: [r1(b.c[0]), r1(b.c[1])], yaw: r2(b.yaw), L: r1(b.L), W: r1(b.W)};
  });
  const mring = osmRings(MEET.file, MEET.osm)[0].slice(0, -1), mb = box(mring);
  const meet = {id: MEET.id, name: MEET.name, ring: flat(mring), c: [r1(mb.c[0]), r1(mb.c[1])], yaw: r2(mb.yaw), L: r1(mb.L), W: r1(mb.W)};
  // Checks: every checkpoint inside the walkable map, on or by a carriageway.
  for (const c of courses) for (let i = 0; i < c.cps.length; i += 4) {const p = [c.cps[i], c.cps[i + 1]];if (!W.walkable(p[0], p[1])) throw new Error(`${c.id} checkpoint ${i / 4} outside the map`);if (W.roadEdge(p).d > 1) throw new Error(`${c.id} checkpoint ${i / 4} off the street`);}
  return {courses, parks, meet};
}

if (require.main === module) {
  const out = plan();
  const text = `/* Generated by tools/make-races.cjs (issue #249): street races, skate parks and the car meet, from the game's own map data
 * (OpenStreetMap contributors, ODbL 1.0). Local metres: x east, s south of Haarklous plass; yaw 0 faces south (+s).
 * courses: [{id, name, where, cps: [x, s, yaw, gate width, ...] (the first is the start, the last the finish), len}];
 * parks / meet: {id, name, (kind), ring: [x, s, ...], c: [x, s] the box's centre, yaw its long side, L, W}. */
(function (root) {const data = ${JSON.stringify(out)};if (typeof module === 'object' && module.exports) module.exports = data;else root.RACES = data;})(typeof window === 'undefined' ? globalThis : window);
`;
  fs.writeFileSync(OUT, text);
  for (const c of out.courses) console.log(c.id, c.cps.length / 4, 'checkpoints', c.len, 'm');
  for (const p of out.parks) console.log(p.id, p.c, p.L, p.W, p.yaw);
  console.log('meet', out.meet.c, out.meet.L, out.meet.W, out.meet.yaw, `${text.length} bytes`);
}
module.exports = {plan};

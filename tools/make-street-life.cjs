/* Makes street-life-data.js (issue #258): the places of the street-life features, from the game's own map data and the OSM
 * downloads already in assets/osm/ (no new download).
 *   graffiti  the legal-wall style walls in Brenneriveien by Blå (Akerselva): [name, x, s, yaw, width, height] (x, s: the middle of
 *             the wall's foot, 6 cm out from the building wall; yaw: the way the wall faces, local frame, 0 = south)
 *   route     the 17 May children's parade: Karl Johans gate from Jernbanetorget (east) up to Slottsplassen in front of the palace,
 *             [x, s, x, s, ...] every ~8 m (smoothed), and hw [half width at each point]
 *   flags     flag poles along the route: [d (m along the route), side offset (m, + = left of the walking way)] pairs
 *   crowd     where people stand and watch: [d, offset] pairs (free spots, checked against buildings, trees, lamps)
 *   stands    ice cream, sausages, flags: [kind, x, s, yaw] (yaw: the counter faces the parade)
 *   busk      the busking spot at Egertorget (Karl Johans gate × Øvre Slottsgate): [x, s, yaw] (yaw: toward the street)
 *   palace    [x, s] the middle of Det kongelige slott (OSM relation 12267199)
 * Local metres: x east, s south of Haarklous plass. Run: node tools/make-street-life.cjs   (then python build.py)
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'street-life-data.js');
const {world, spot, wall} = require('./make-oddjobs.cjs');

const src = fs.readFileSync(path.join(ROOT, 'surroundings-data.js'), 'utf8');
const origin = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1)).origin;
const KX = 111320 * Math.cos(origin.lat * Math.PI / 180);
const loc = p => [(p.lon - origin.lon) * KX, (origin.lat - p.lat) * 111320];
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
const HALF = {pedestrian: 8.5, primary: 7.5, secondary: 7.5, tertiary: 7, unclassified: 6.5, residential: 6, living_street: 6};

const els = [];{const seen = new Set();
  for (const f of ['west-osm.json.gz', 'gamle-oslo-osm.json.gz']) {
    const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'assets/osm', f))));
    for (const e of d.elements) {const k = e.type + e.id;if (seen.has(k)) continue;seen.add(k);els.push(e);}
  }}

// The ground a player stands on (surroundings.js's street surface: road-surface.js over the old square and the patches).
let surface = null;
function groundAt(x, s) {
  if (!surface) {
    const District = require(path.join(ROOT, 'district.js')), RS = require(path.join(ROOT, 'road-surface.js')), CT = require(path.join(ROOT, 'city-textures.js'));
    for (const f of ['bridges-data.js', 'akerselva-data.js', 'holmenkollen-data.js']) require(path.join(ROOT, f));
    const D = window.SURROUNDINGS, districts = window.DISTRICTS.map(d => District.decode(d));
    const b = Buffer.from(D.terrain.dm, 'base64'), raw = new Int16Array(b.buffer, b.byteOffset, b.length / 2), h = new Float32Array(raw.length);for (let i = 0; i < raw.length; i++) h[i] = raw[i] / 10;
    const W = RS.world({square: {h, n: D.terrain.n, half: D.terrain.half, step: D.terrain.step, roads: D.roads}, districts, DZ: District});
    surface = RS.create({...W, bridges: RS.bridgesOf(window.BRIDGES, {kayak: window.AKERSELVA}), slabsAt: (x2, s2) => ['lokka', 'toyen', 'gronland', 'kampen', 'bjorvika'].includes(CT.zoneAt(x2, s2))});
  }
  return surface.height(x, s);
}
// Can a player stand at a graffiti wall and paint ([x, s] the middle of its foot, yaw the way it faces, width)? Its foot is
// set (game-graffiti.js) at the lowest ground of its ends and middle: the ground along the foot and up to 2.4 m in front must
// be within 0.6 m of that (the prompt needs the feet within 1.5 m), and the front free of buildings and the river.
const STAND = {rise: .6, front: [.4, 1, 1.6, 2.4]};
function wallStands(x, s, yaw, width, Wd) {
  const ux = Math.cos(yaw), us = -Math.sin(yaw), nx = Math.sin(yaw), ns = Math.cos(yaw), g = (t, o) => groundAt(x + ux * t + nx * o, s + us * t + ns * o);
  const y0 = Math.min(g(-width / 2, 0), g(width / 2, 0), g(0, 0));
  for (let t = -width / 2; t <= width / 2 + 1e-6; t += width / 8) for (const o of [0, ...STAND.front]) {
    if (Math.abs(g(t, o) - y0) > STAND.rise) return false;
    if (o && Math.abs(t) < width / 2 - .5) {const p = [x + ux * t + nx * o, s + us * t + ns * o];if (Wd.inBuilding(p) || Wd.inWater(p, .3)) return false;}
  }
  for (let t = -width / 2 + .5; t <= width / 2 - .5 + 1e-6; t += 1) if (Wd.inBuilding([x + ux * t + nx * 2.9, s + us * t + ns * 2.9])) return false;// (room to step back)
  return true;
}
// Where the paint prompt of a wall [name, x, s, yaw, width] shows (game-graffiti.js prompt): 0.2-3.2 m in front, along its width.
function inFront(row, p) {const [, x, s, yaw, w] = row, dx = p[0] - x, ds = p[1] - s, out = dx * Math.sin(yaw) + ds * Math.cos(yaw), along = dx * Math.cos(yaw) - ds * Math.sin(yaw);return out > .2 && out < 3.2 && Math.abs(along) < w / 2 + .3;}
// Two walls' prompt areas must not overlap (else the first wall in the list always wins there).
function apart(a, b) {
  for (const [r, q] of [[a, b], [b, a]]) {const [, x, s, yaw, w] = r, ux = Math.cos(yaw), us = -Math.sin(yaw), nx = Math.sin(yaw), ns = Math.cos(yaw);
    for (let t = -w / 2 - .3; t <= w / 2 + .3; t += .5) for (let o = .2; o <= 3.2; o += .5) if (inFront(q, [x + ux * t + nx * o, s + us * t + ns * o])) return false;}
  return true;
}

function plan() {
  const Wd = world();
  // ---------- The parade route: Karl Johans gate, east to west, then across Slottsplassen to the palace ----------
  const kj = els.filter(e => e.type === 'way' && e.tags && e.tags.name === 'Karl Johans gate' && HALF[e.tags.highway] && e.geometry);
  const pts = [];for (const w of kj) for (const g of w.geometry) pts.push([...loc(g), HALF[w.tags.highway]]);
  const palace = (() => {const r = els.find(e => e.type === 'relation' && e.id === 12267199);const q = r.members.filter(m => m.role === 'outer' && m.geometry).flatMap(m => m.geometry.map(loc));
    return [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length];})();
  // The street bends a little at Egertorget: bins of 12 m along x (the street runs east-west), the mean s of each bin, smoothed.
  const BIN = 12, x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0]));
  const bins = [];for (let x = x1; x >= x0; x -= BIN) {const inBin = pts.filter(p => p[0] <= x && p[0] > x - BIN);if (inBin.length) bins.push([inBin.reduce((a, p) => a + p[0], 0) / inBin.length, inBin.reduce((a, p) => a + p[1], 0) / inBin.length, Math.max(...inBin.map(p => p[2]))]);}
  const smooth = bins.map((b, i) => {const a = bins[Math.max(0, i - 1)], c = bins[Math.min(bins.length - 1, i + 1)];return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4, b[2]];});
  // From the west end across Slottsplassen to 34 m before the palace's middle (the square in front of its east face).
  const last = smooth[smooth.length - 1], dx = palace[0] - last[0], ds = palace[1] - last[1], L = Math.hypot(dx, ds), endAt = L - 34;
  for (let d = 10; d <= endAt; d += 10) smooth.push([last[0] + dx / L * d, last[1] + ds / L * d, 9]);
  const route = [], hw = [];for (const p of smooth) {route.push(r1(p[0]), r1(p[1]));hw.push(Math.round(p[2]));}
  // Distances along the route, and a point / its left normal at a distance.
  const cum = [0];for (let i = 1; i < smooth.length; i++) cum.push(cum[i - 1] + Math.hypot(smooth[i][0] - smooth[i - 1][0], smooth[i][1] - smooth[i - 1][1]));
  const at = d => {let i = 1;while (i < cum.length - 1 && cum[i] < d) i++;const a = smooth[i - 1], b = smooth[i], t = Math.max(0, Math.min(1, (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)));const ux = (b[0] - a[0]) / (cum[i] - cum[i - 1] || 1), us = (b[1] - a[1]) / (cum[i] - cum[i - 1] || 1);
    return {x: a[0] + (b[0] - a[0]) * t, s: a[1] + (b[1] - a[1]) * t, ux, us, nx: us, ns: -ux, hw: a[2]};};// (n: to the left of the walking way)
  const total = cum[cum.length - 1];
  const free = (p, r) => !Wd.why(p, {r, road: -20, path: true, building: .3});
  // Flag poles both sides every 24 m, at the edge of the street.
  const flags = [];
  for (let d = 6; d < total - 4; d += 24) for (const side of [1, -1]) {
    const P = at(d);for (const off of [P.hw - .6, P.hw + .8, P.hw + 1.6]) {const p = [P.x + P.nx * side * off, P.s + P.ns * side * off];if (free(p, .25)) {flags.push(Math.round(d), r1(side * off));break;}}
  }
  // People watching: both sides every 3.2 m, 2.4-4.4 m from the walking children (inside the wide pedestrian street, on the pavement elsewhere).
  const crowd = [];
  for (let d = 4; d < total - 6; d += 3.2) for (const side of [1, -1]) {
    const P = at(d), want = P.hw >= 8 ? [5.2, 6.2, 4.6] : [P.hw + 1.0, P.hw + 1.8, P.hw + .5];
    for (const off of want) {const p = [P.x + P.nx * side * off, P.s + P.ns * side * off];if (free(p, .35)) {crowd.push(r1(d), r1(side * off));break;}}
  }
  // The stands: two ice-cream and two sausage stands and a flag seller, beside the route by real places on it.
  const stand = (kind, d, side) => {
    const P = at(d), off = P.hw >= 8 ? 6.8 : P.hw + 3, a = [P.x + P.nx * side * off, P.s + P.ns * side * off];
    const p = spot(Wd, a, {R: 14, r: 1.4, road: -20, path: true, building: .5, test: q => Math.hypot(q[0] - P.x, q[1] - P.s) > 4.5});
    return [kind, r1(p[0]), r1(p[1]), r2(Math.atan2(P.x - p[0], P.s - p[1]))];
  };
  const nearestD = ([x, s]) => {let b = 0, bd = 1e9;for (let d = 0; d < total; d += 2) {const P = at(d), q = Math.hypot(P.x - x, P.s - s);if (q < bd) {bd = q;b = d;}}return b;};
  // Egertorget: where Øvre Slottsgate crosses Karl Johans gate.
  const ovre = els.filter(e => e.type === 'way' && e.tags && e.tags.name === 'Øvre Slottsgate' && e.tags.highway && e.geometry).flatMap(w => w.geometry.map(loc));
  let eger = null, ed = 1e9;for (const q of ovre) for (const p of pts) {const d = Math.hypot(q[0] - p[0], q[1] - p[1]);if (d < ed) {ed = d;eger = [(q[0] + p[0]) / 2, (q[1] + p[1]) / 2];}}
  const dEger = nearestD(eger), dEids = nearestD([-2112, 2526]), dStud = nearestD([-2265, 2438]);
  const stands = [stand('is', 80, 1), stand('polse', dEger + 18, -1), stand('flagg', dEger - 26, 1), stand('is', dEids, -1), stand('polse', dStud, 1)];
  // The busking spot: at Egertorget, by the side of the street (the spot nearest the crossing that is free for a busker and a case).
  const E = at(dEger);
  const bp = spot(Wd, [E.x + E.nx * -6.5, E.s + E.ns * -6.5], {R: 10, r: 1.3, road: -20, path: true, building: .6});
  const busk = [r1(bp[0]), r1(bp[1]), r2(Math.atan2(E.x - bp[0], E.s - bp[1]))];
  // ---------- Graffiti: the walls along Brenneriveien by Blå (Brenneriveien 9C), the street-art street by Akerselva ----------
  const BLAA = [-1350, 1795], graffiti = [], used = [];
  const names = ['Brenneriveien – the long wall', 'Brenneriveien – by Blå', 'Brenneriveien – the corner'];
  // The wall: as long as the building edge allows round the found point (at most 9 m), its middle where the room is.
  const placeOf = w => {const width = Math.min(9, Math.max(5, Math.min(w.L - 1, 9))), k = Math.max(width / 2 + .4, Math.min(w.L - width / 2 - .4, w.k));
    return {width, k, mid: [w.a[0] + w.u[0] * k + w.n[0] * .06, w.a[1] + w.u[1] * k + w.n[1] * .06], yaw: w.yaw};};
  // A wall stays where it is when a player can stand at it (issue #303: the long wall stood on a 4 m slope, the corner where the
  // ground in front rose 1 m a metre); the strokes on the server are kept per wall, in the wall's own coordinates.
  const old = (() => {try {return require(OUT).graffiti || [];} catch {return [];}})();
  for (let i = 0; i < 3; i++) {
    const o = old[i];
    if (o && o[0] === names[i] && wallStands(o[1], o[2], o[3], o[4], Wd) && graffiti.every(q => apart(q, o))) {graffiti.push(o);markUsed(o);continue;}
    let w = null;for (const len of [12, 10, 8, 7]) {try {w = wall(Wd, BLAA, {r: 70, len, out: .06, avoid: [...used, ...old.slice(i + 1).filter(Boolean).flatMap(footOf)], ok: c => {const P = placeOf(c), row = ['', P.mid[0], P.mid[1], P.yaw, P.width];return [...graffiti, ...old.slice(i + 1).filter(Boolean)].every(q => apart(q, row)) && wallStands(P.mid[0], P.mid[1], P.yaw, P.width, Wd);}});break;} catch {w = null;}}
    if (!w) throw new Error('no wall to paint on for ' + names[i]);
    const P = placeOf(w), row = [names[i], r2(P.mid[0]), r2(P.mid[1]), r2(P.yaw), r1(P.width), 3.2];
    graffiti.push(row);markUsed(row);
  }
  function footOf([, x, s, yaw, width]) {const ux = Math.cos(yaw), us = -Math.sin(yaw), out = [];for (let e = -width / 2 - 2; e <= width / 2 + 2; e += 1) out.push([x + ux * e, s + us * e]);return out;}
  function markUsed(row) {used.push(...footOf(row));}
  return {graffiti, route, hw, flags, crowd, stands, busk, palace: [r1(palace[0]), r1(palace[1])], length: Math.round(total), eger: [r1(eger[0]), r1(eger[1])]};
}

if (require.main === module) {
  const t0 = Date.now(), out = plan();
  const text = `/* Generated by tools/make-street-life.cjs (issue #258): graffiti walls in Brenneriveien, the 17 May parade route on Karl Johans gate,
 * its flags, watchers and stands, the busking spot at Egertorget. Map data © OpenStreetMap contributors (ODbL), Kartverket.
 * Local metres: x east, s south of Haarklous plass; yaw 0 faces south (+s). See the tool for the fields. */
(function (root) {const data = ${JSON.stringify(out)};if (typeof module === 'object' && module.exports) module.exports = data;else root.STREET_LIFE = data;})(typeof window === 'undefined' ? globalThis : window);
`;
  fs.writeFileSync(OUT, text);
  console.log(`route ${out.length} m (${out.route.length / 2} points), ${out.flags.length / 2} flags, ${out.crowd.length / 2} watchers, ${out.stands.length} stands, ${out.graffiti.length} walls, ${text.length} bytes, ${(Date.now() - t0) / 1000} s`);
  console.log('graffiti', JSON.stringify(out.graffiti));console.log('stands', JSON.stringify(out.stands));console.log('busk', out.busk, 'eger', out.eger, 'palace', out.palace);
}
module.exports = {plan, groundAt, wallStands, apart, STAND};

/* Makes museums-data.js (issue #255: the Bygdøy museums, the Vigeland statue hunt, Ekebergparken) from OpenStreetMap and the
 * game's own west map.
 * Run: node tools/make-museums.cjs [--fetch]   (then python build.py)
 * --fetch downloads the objects below (one Overpass request, generic User-Agent) into assets/osm/museums-osm-2026-12-04.json.gz;
 * without it the saved file is used. Map data (c) OpenStreetMap contributors, ODbL 1.0.
 * What it takes:
 * - Frammuseet (way 128980495), Kon-Tiki Museet (way 28476403), Ekebergrestauranten (way 115901265): the game draws these
 *   buildings itself; their outlines are the west map's own (the building whose middle is inside the OSM outline).
 * - Norsk Folkemuseum (way 134403996, the open-air museum's area) and Gol stavkirke (way 161661199): the small old houses of the
 *   west map inside the area are drawn as log houses (their smallest rectangle), the church as a stave church.
 * - The artworks (tourism=artwork) in Vigelandsparken: the bridge figures, the 36 granite groups round the Monolith, the
 *   Monolith itself (way) and the Wheel of Life; their real places. The hunt's 20 statues are picked by name or place below.
 * - The artworks in Ekebergparken: only their places are used, as spots along the paths for the game's own made-up sculptures.
 * Output window.MUSEUMS (local metres: x east, s south of Haarklous plass 17A; rings flat [x, s, …] rounded to 0.1 m).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/museums-osm-2026-12-04.json.gz');
const OUT = path.join(ROOT, 'museums-data.js');
const AGENT = 'haarklous-online/1.0 (game map build)';
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * 111320];
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const VIG = '59.9230,10.6950,59.9310,10.7120', EKE = '59.8930,10.7560,59.9040,10.7760';

async function overpass(query) {
  for (let round = 0; round < 4; round++) for (const url of MIRRORS) {
    try {
      const r = await fetch(url, {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query)});
      const text = await r.text();
      if (r.ok && text.trim().startsWith('{')) return JSON.parse(text).elements;
      console.log(`${url}: busy (${r.status})`);
    } catch (e) {console.log(`${url}: ${e.message}`);}
    await new Promise(res => setTimeout(res, 5000 * (round + 1)));
  }
  throw new Error('Overpass did not answer');
}
async function fetchAsset() {
  const q = `[out:json][timeout:180];
way(128980495);out geom;
way(28476403);out geom;
way(115901265);out geom;
way(134403996);out geom;
way(161661199);out geom;
nwr[tourism=artwork](${VIG});out geom;
nwr[tourism=artwork](${EKE});out center;`;
  const els = await overpass(q);
  const keep = ['name', 'tourism', 'artwork_type', 'material', 'building', 'amenity'];
  const list = els.map(e => {
    const t = {};for (const k of keep) if (e.tags && e.tags[k] !== undefined) t[k] = e.tags[k];
    const o = {type: e.type[0], id: e.id, tags: t};
    if (e.type === 'node') {o.lat = e.lat;o.lon = e.lon;}
    if (e.center) {o.lat = e.center.lat;o.lon = e.center.lon;}
    if (e.type === 'way' && e.geometry) o.geom = e.geometry.map(g => [+g.lat.toFixed(7), +g.lon.toFixed(7)]);
    return o;
  });
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify({source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), list})));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${list.length} objects`);
}

// ---------------- Geometry ----------------
const r1 = v => Math.round(v * 10) / 10;
const flat = pts => pts.flatMap(([x, s]) => [r1(x), r1(s)]);
const inRing = (x, s, P) => {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const [xi, si] = P[i], [xj, sj] = P[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;};
const centre = P => {let x = 0, s = 0;for (const p of P) {x += p[0];s += p[1];}return [x / P.length, s / P.length];};
const area = P => {let a = 0;for (let i = 0; i < P.length; i++) {const [x0, s0] = P[i], [x1, s1] = P[(i + 1) % P.length];a += x0 * s1 - x1 * s0;}return Math.abs(a / 2);};
function segDist(x, s, a, b) {const dx = b[0] - a[0], ds = b[1] - a[1], L2 = dx * dx + ds * ds || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (s - a[1]) * ds) / L2));return Math.hypot(x - a[0] - dx * t, s - a[1] - ds * t);}
const ringDist = (x, s, P) => {let d = Infinity;for (let i = 0; i < P.length; i++) d = Math.min(d, segDist(x, s, P[i], P[(i + 1) % P.length]));return d;};
// The smallest rectangle round a ring: [cx, cs, long side, short side, heading of the long side (rad, 0 = along -s)].
function minRect(P) {
  let best = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < .3) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]];let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of P) {const pu = p[0] * u[0] + p[1] * u[1], pv = p[0] * v[0] + p[1] * v[1];u0 = Math.min(u0, pu);u1 = Math.max(u1, pu);v0 = Math.min(v0, pv);v1 = Math.max(v1, pv);}
    const A = (u1 - u0) * (v1 - v0);if (!best || A < best.A) best = {A, u, v, u0, u1, v0, v1};
  }
  const {u, v, u0, u1, v0, v1} = best, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, cx = u[0] * cu + v[0] * cv, cs = u[1] * cu + v[1] * cv;
  let L = u1 - u0, W = v1 - v0, d = u;if (W > L) {[L, W] = [W, L];d = v;}
  return [cx, cs, L, W, Math.atan2(d[0], -d[1])];
}

function main() {
  if (!fs.existsSync(ASSET)) throw new Error('no saved download: run with --fetch');
  const {list} = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)));
  const byId = new Map(list.map(o => [o.type + o.id, o]));
  const ringOf = id => {const o = byId.get('w' + id);if (!o || !o.geom) throw new Error('missing way ' + id);const P = o.geom.map(([la, lo]) => local(la, lo));if (Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < .01) P.pop();return P;};
  const at = o => o.type === 'n' || o.lat !== undefined ? local(o.lat, o.lon) : centre(o.geom.map(([la, lo]) => local(la, lo)));
  // The game's west map (the buildings as the game draws them).
  for (const f of ['west-data.js', 'north-data.js', 'east-data.js', 'fjord-data.js']) require(path.join(ROOT, f));
  require(path.join(ROOT, 'map-regions.js')).joinAll(globalThis);
  const W = globalThis.WEST, WT = require(path.join(ROOT, 'west-tiles.js'));
  const decoded = new Map();
  const tileBuildings = (x, s) => {const out = [];W.tiles.forEach((t, k) => {if (x < t.x0 - 60 || x > t.x1 + 60 || s < t.s0 - 60 || s > t.s1 + 60) return;if (!decoded.has(k)) decoded.set(k, WT.decode(W, t));decoded.get(k).buildings.forEach((b, i) => out.push({k, i, ring: b.ring, h: b.h, c: centre(b.ring)}));});return out;};
  const roadsNear = (x, s, r) => {const out = [];W.tiles.forEach((t, k) => {if (x < t.x0 - r || x > t.x1 + r || s < t.s0 - r || s > t.s1 + r) return;if (!decoded.has(k)) decoded.set(k, WT.decode(W, t));for (const rd of decoded.get(k).roads) if (/footway|path|pedestrian|steps|service|living|residential/.test(rd.k)) {const P = [];for (let j = 0; j < rd.p.length; j += 2) P.push([rd.p[j], rd.p[j + 1]]);out.push(P);}});return out;};
  const pathDist = (x, s, roads) => {let d = Infinity;for (const P of roads) for (let i = 0; i + 1 < P.length; i++) d = Math.min(d, segDist(x, s, P[i], P[i + 1]));return d;};
  // The west building whose middle is inside an OSM outline (the biggest such one).
  function gameBuilding(osmRing) {
    const [cx, cs] = centre(osmRing), cand = tileBuildings(cx, cs).filter(b => b.ring.length > 2 && inRing(b.c[0], b.c[1], osmRing));
    if (!cand.length) throw new Error('no game building inside the outline at ' + cx.toFixed(0) + ', ' + cs.toFixed(0));
    cand.sort((a, b) => area(b.ring) - area(a.ring));return cand[0];
  }
  const freeAt = (x, s, list, pad = 1) => !list.some(b => b.ring.length > 2 && (inRing(x, s, b.ring) || ringDist(x, s, b.ring) < pad));

  // ---- Bygdøynes: Frammuseet, Kon-Tiki Museet ----
  const fram = gameBuilding(ringOf(128980495)), kon = gameBuilding(ringOf(28476403));
  console.log(`Frammuseet: west building ${fram.k}:${fram.i}, ${area(fram.ring).toFixed(0)} m²; Kon-Tiki: ${kon.k}:${kon.i}, ${area(kon.ring).toFixed(0)} m²`);

  // ---- Norsk Folkemuseum ----
  const folkArea = ringOf(134403996), church = gameBuilding(ringOf(161661199));
  const [fx, fs2] = centre(folkArea), all = tileBuildings(fx, fs2), roads = roadsNear(fx, fs2, 400);
  const houses = all.filter(b => b.ring.length > 2 && b !== church && !(b.k === church.k && b.i === church.i) && inRing(b.c[0], b.c[1], folkArea) && area(b.ring) >= 12 && area(b.ring) <= 260).map(b => {const R = minRect(b.ring);return {b, R, a: area(b.ring)};});
  houses.sort((p, q) => p.R[1] - q.R[1] || p.R[0] - q.R[0]);
  // What stands in the game there (issue #303): the west map's buildings the game keeps (the old houses and the church are
  // left out of it and drawn by game-museums.js as their rectangles), and the trees, on a 0.5 m walking grid.
  const park = (W.spots || []).find(p => p.name === 'Norsk folkemuseum' && p.k === 'parking') || {x: -4975, s: 3184};
  const cRect = (() => {const [cx, cs, L, Wd, h] = minRect(church.ring), u = [Math.sin(h), -Math.cos(h)], v = [-u[1], u[0]], a = Math.max(9, L) / 2 + .7, b = Math.max(6.5, Wd) / 2 + .7;return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => [cx + u[0] * p + v[0] * q, cs + u[1] * p + v[1] * q]);})();
  const rectRing = ([cx, cs, L, Wd, h], m = 0) => {const u = [Math.sin(h), -Math.cos(h)], v = [-u[1], u[0]], a = L / 2 + m, b = Wd / 2 + m;return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => [cx + u[0] * p + v[0] * q, cs + u[1] * p + v[1] * q]);};
  const gone = [...houses.map(o => rectRing(o.R, .3)), church.ring];// (as game-museums.js puts them in WEST.removed)
  const kept = all.filter(b => b.ring.length > 2 && !gone.some(r => inRing(b.c[0], b.c[1], r)));
  const trees = [];for (const [k, d] of decoded) {const t = W.tiles[k];if (fx < t.x0 - 400 || fx > t.x1 + 400 || fs2 < t.s0 - 400 || fs2 > t.s1 + 400) continue;for (const q of d.trees.concat(WT.seedTrees(d))) trees.push([q.x, q.s]);}
  const grid = (() => {
    let x0 = Infinity, s0 = Infinity, x1 = -Infinity, s1 = -Infinity;for (const [x, s] of [...folkArea, [park.x, park.s]]) {x0 = Math.min(x0, x);s0 = Math.min(s0, s);x1 = Math.max(x1, x);s1 = Math.max(s1, s);}
    x0 -= 60;s0 -= 60;x1 += 60;s1 += 60;const C = .5, nx = Math.ceil((x1 - x0) / C) + 1, ns = Math.ceil((s1 - s0) / C) + 1, block = new Uint8Array(nx * ns), R = .45;
    const fill = (ring, m) => {let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;for (const [x, s] of ring) {a0 = Math.min(a0, x);b0 = Math.min(b0, s);a1 = Math.max(a1, x);b1 = Math.max(b1, s);}
      for (let j = Math.max(0, Math.floor((b0 - m - s0) / C)); j <= Math.min(ns - 1, Math.ceil((b1 + m - s0) / C)); j++) for (let i = Math.max(0, Math.floor((a0 - m - x0) / C)); i <= Math.min(nx - 1, Math.ceil((a1 + m - x0) / C)); i++) {
        const x = x0 + i * C, s = s0 + j * C;if (inRing(x, s, ring) || ringDist(x, s, ring) < m) block[j * nx + i] = 1;}};
    for (const b of kept) fill(b.ring, R);for (const o of houses) fill(rectRing(o.R), R);fill(cRect, R);
    for (const [x, s] of trees) if (x > x0 && x < x1 && s > s0 && s < s1) fill([[x - .28, s - .28], [x + .28, s - .28], [x + .28, s + .28], [x - .28, s + .28]], R);
    const cell = (x, s) => {const i = Math.round((x - x0) / C), j = Math.round((s - s0) / C);return i < 0 || j < 0 || i >= nx || j >= ns ? -1 : j * nx + i;};
    const free = (x, s) => {const c = cell(x, s);return c >= 0 && !block[c];};
    // the walking distance (m) from a point to every free cell (Infinity: no way)
    function from(x, s) {const D = new Float32Array(nx * ns).fill(Infinity), c0 = cell(x, s);if (c0 < 0 || block[c0]) return null;const q = [c0];D[c0] = 0;
      for (let h = 0; h < q.length; h++) {const c = q[h], i = c % nx, j = (c - i) / nx;for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {const a = i + di, b = j + dj;if (a < 0 || b < 0 || a >= nx || b >= ns) continue;const k = b * nx + a;if (block[k] || D[k] !== Infinity) continue;D[k] = D[c] + C;q.push(k);}}
      return {at: (x2, s2) => {const k = cell(x2, s2);return k < 0 ? Infinity : D[k];}};}
    return {free, from, fill};
  })();
  // The gate: on the area's edge, where a 3 m wide way runs straight in for 12 m (open ground, not a building's wall), the
  // nearest such place to the car park "Norsk folkemuseum" by walking. (Until 4 Dec 2026 it was the edge point nearest the
  // car park, which opens onto the museum's modern main building: the player could not get in there.)
  const fromPark = grid.from(park.x, park.s);if (!fromPark) throw new Error('the Folkemuseum car park is not on free ground');
  let gate = null, gn = null, gd = Infinity;
  for (let i = 0; i < folkArea.length; i++) {
    const a = folkArea[i], b = folkArea[(i + 1) % folkArea.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < 1) continue;
    const e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];let n = [-e[1], e[0]];const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];if (!inRing(m[0] + n[0], m[1] + n[1], folkArea)) n = [-n[0], -n[1]];
    for (let t = 2.6; t <= L - 2.6; t += .5) {
      const g = [a[0] + e[0] * t, a[1] + e[1] * t];let ok = true;
      for (let d = -4; d <= 12 && ok; d += .5) for (const w of [-1.5, 0, 1.5]) if (!grid.free(g[0] + n[0] * d + e[0] * w, g[1] + n[1] * d + e[1] * w)) {ok = false;break;}
      for (const w of [-2.4, 2.4]) if (ok && !grid.free(g[0] + e[0] * w, g[1] + e[1] * w)) ok = false;// (the gate's posts)
      if (!ok) continue;const d = fromPark.at(g[0] - n[0] * 4, g[1] - n[1] * 4);if (d < gd) {gd = d;gate = g;gn = n;}
    }
  }
  if (!gate) throw new Error('no open way into Norsk Folkemuseum');
  // The ticket booth: inside, near the gate and a path, on free ground, beside the way in (not on it).
  let booth = null;
  const lane = (x, s) => segDist(x, s, gate, [gate[0] + gn[0] * 12, gate[1] + gn[1] * 12]);
  for (let r = 4; r < 40 && !booth; r += 1) for (let k = 0; k < 24 && !booth; k++) {const ang = k / 24 * Math.PI * 2, x = gate[0] + Math.cos(ang) * r, s = gate[1] + Math.sin(ang) * r;if (inRing(x, s, folkArea) && freeAt(x, s, all, 4) && pathDist(x, s, roads) < 6 && lane(x, s) > 3.5 && grid.free(x, s)) booth = [x, s];}
  if (!booth) throw new Error('no free spot for the Folkemuseum ticket booth');
  // The five things to find: the stave church, a storehouse on posts, the turf-roof cabin, the well, the goat. Houses are
  // chosen by size (a small square one is the storehouse, a long one the cabin), spread out (30 m apart at least).
  const sign = (R, list) => {// a sign post 2 m outside the house's long side, on the side nearer a path
    const [cx, cs, L, Wd, h] = R, u = [Math.sin(h), -Math.cos(h)], n = [-u[1], u[0]];let best = null;
    for (const sd of [1, -1]) {const x = cx + n[0] * sd * (Wd / 2 + 2), s = cs + n[1] * sd * (Wd / 2 + 2), d = pathDist(x, s, roads);if (freeAt(x, s, list, .8) && (!best || d < best.d)) best = {x, s, d};}
    return best;
  };
  const pickHouse = (ok, away) => houses.filter(o => ok(o) && away.every(p => Math.hypot(o.R[0] - p[0], o.R[1] - p[1]) > 30) && sign(o.R, all)).sort((p, q) => pathDist(p.R[0], p.R[1], roads) - pathDist(q.R[0], q.R[1], roads))[0];
  const cR = minRect(church.ring), cSign = sign(cR, all);
  // (the storehouse not in the modern main building's yard: no building over 260 m² within 20 m)
  const bigNear = o => all.some(b => b.ring.length > 2 && area(b.ring) > 260 && Math.hypot(b.c[0] - o.R[0], b.c[1] - o.R[1]) < 20 + Math.sqrt(area(b.ring)) / 2);
  const stab = pickHouse(o => o.a >= 14 && o.a <= 45 && o.R[2] / o.R[3] < 1.5 && !bigNear(o), [[cR[0], cR[1]]]);
  const cabin = pickHouse(o => o.a >= 60 && o.a <= 160 && o.R[2] / o.R[3] > 1.5, [[cR[0], cR[1]], [stab.R[0], stab.R[1]]]);
  stab.kind = 2;cabin.kind = 3;
  // The well and the goat: on free ground in the yard between the houses (free of houses by 4 m, near a path).
  const yard = [];
  for (let s = fs2 - 140; s < fs2 + 140; s += 3) for (let x = fx - 140; x < fx + 140; x += 3) if (inRing(x, s, folkArea) && freeAt(x, s, all, 5) && pathDist(x, s, roads) > 2 && pathDist(x, s, roads) < 8) yard.push([x, s]);
  const farFrom = (P, pts, m) => pts.every(q => Math.hypot(P[0] - q[0], P[1] - q[1]) > m);
  const taken = [[cR[0], cR[1]], [stab.R[0], stab.R[1]], [cabin.R[0], cabin.R[1]], booth];
  const well = yard.find(P => farFrom(P, taken, 25) && Math.hypot(P[0] - cabin.R[0], P[1] - cabin.R[1]) < 70);
  const goat = yard.find(P => farFrom(P, [...taken, well], 25));
  if (!well || !goat) throw new Error('no free yard for the well and the goat');
  const stamps = [[cSign.x, cSign.s], [sign(stab.R, all).x, sign(stab.R, all).s], [sign(cabin.R, all).x, sign(cabin.R, all).s], well, goat];
  // Every stamp post can be walked to from the gate (the booth, the well and the goat in the way too).
  for (const [x, s, r] of [[...booth, 1.4], [...well, 1], [...goat, 1]]) grid.fill([[x - r, s - r], [x + r, s - r], [x + r, s + r], [x - r, s + r]], .45);
  const fromGate = grid.from(gate[0] + gn[0] * 12, gate[1] + gn[1] * 12), far = stamps.map(([x, s]) => {let d = Infinity;for (let a = 0; a < 16; a++) d = Math.min(d, fromGate.at(x + Math.cos(a / 16 * 6.283) * 1.9, s + Math.sin(a / 16 * 6.283) * 1.9));return d;});
  if (far.some(d => d === Infinity)) throw new Error('a Folkemuseum stamp post cannot be walked to from the gate: ' + far.join(', '));
  console.log(`Folkemuseum: ${houses.length} old houses, church ${church.k}:${church.i}, gate ${gate.map(Math.round)} (${Math.round(gd)} m walk from the car park), booth ${booth.map(Math.round)}, walks from the gate to the stamps ${far.map(Math.round).join(', ')} m`);

  // ---- Vigelandsparken ----
  const art = list.filter(o => o.tags.tourism === 'artwork');
  const vigBox = o => {const [x, s] = at(o);return x > -4560 && x < -3990 && s > 850 && s < 1215;};
  const vig = art.filter(vigBox);
  const named = n => vig.find(o => o.tags.name === n);
  const mono = byId.get('w' + (vig.find(o => o.tags.name === 'Monolitten' && o.type === 'w') || {}).id);
  const monoC = mono ? centre(mono.geom.map(([la, lo]) => local(la, lo))) : local(59.92767, 10.69892);
  const wheel = named('Livshjulet');
  // The bridge: the figures between the bridge's two ends (the west map's Vigelandsbroen landmark), facing its middle line.
  const vb = W.landmarks.find(l => l.kind === 'vbridge');
  const onBridge = o => {const [x, s] = at(o), ax = vb.b[0] - vb.a[0], as = vb.b[1] - vb.a[1], L = Math.hypot(ax, as), t = ((x - vb.a[0]) * ax + (s - vb.a[1]) * as) / L, d = ((x - vb.a[0]) * -as + (s - vb.a[1]) * ax) / L;return t > -3 && t < L + 3 && Math.abs(d) < vb.w / 2 + 3;};
  const faceLine = ([x, s]) => {const ax = vb.b[0] - vb.a[0], as = vb.b[1] - vb.a[1], L2 = ax * ax + as * as, t = ((x - vb.a[0]) * ax + (s - vb.a[1]) * as) / L2, px = vb.a[0] + ax * t, ps = vb.a[1] + as * t;return Math.atan2(px - x, -(ps - s));};
  const faceOut = ([x, s], [cx, cs]) => Math.atan2(x - cx, -(s - cs));
  const bridge = vig.filter(o => o.type === 'n' && /bronze/.test(o.tags.material || '') && /statue|sculpture/.test(o.tags.artwork_type || '') && onBridge(o) && !/Adolf/.test(o.tags.artist_name || ''));
  const plateau = vig.filter(o => /^Nr\. \d+:/.test(o.tags.name || '')).sort((a, b) => parseInt(a.tags.name.slice(4)) - parseInt(b.tags.name.slice(4)));
  // The hunt: [label, how to find it, pose] (labels and poses are the game's own; the bridge figures with no name in the map
  // get a plain description of the pose the game gives them).
  const H = (o, label, pose, kind) => {if (!o) throw new Error('statue not found: ' + label);const p = at(o);return {o, p, label, pose, kind};};
  const namedFour = ['Sinnataggen', 'Mann slenger gutt', 'To løpende gutter', 'To gutter ser opp'].map(named);
  const bridgeLeft = bridge.filter(o => namedFour.every(q => q !== o && Math.hypot(at(o)[0] - at(q)[0], at(o)[1] - at(q)[1]) > 5));
  // six unnamed bridge figures spread along the bridge, both sides
  const spread = [];{const sorted = bridgeLeft.slice().sort((a, b) => at(a)[0] - at(b)[0]);for (let k = 0; k < 6; k++) spread.push(sorted[Math.round((k + .5) * sorted.length / 6 - .5)]);}
  const hunt = [
    H(named('Sinnataggen'), 'Sinnataggen – the angry boy', 'angry', 0),
    H(named('Mann slenger gutt'), 'Man swinging a boy', 'swing', 0),
    H(named('To løpende gutter'), 'Two running boys', 'run', 0),
    H(named('To gutter ser opp'), 'Two boys looking up', 'lookup', 0),
    H(spread[0], 'The dancer on the bridge', 'dance', 0),
    H(spread[1], 'Mother and child on the bridge', 'carry', 0),
    H(spread[2], 'The thinker on the bridge', 'think', 0),
    H(spread[3], 'The stretch on the bridge', 'stretch', 0),
    H(spread[4], 'The leap on the bridge', 'leap', 0),
    H(spread[5], 'The old man on the bridge', 'old', 0),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 29:')), 'Two men fighting (granite)', 'wrestle', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 36:')), 'Man lifting a man (granite)', 'lift', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 28:')), 'Back to back (granite)', 'sitback', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 15:')), 'Three boys kneeling (granite)', 'kneel', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 12:')), 'Boys at a fight (granite)', 'box', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 23:')), 'Face to face (granite)', 'sitface', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 5:')), 'Old man with four boys (granite)', 'hug', 1),
    H(plateau.find(o => o.tags.name.startsWith('Nr. 31:')), 'Two old men (granite)', 'stoop', 1),
    {p: monoC, label: 'Monolitten – the column of bodies', pose: 'reach', kind: 2},
    H(wheel, 'The Wheel of Life', 'wheel', 3)];
  const huntSet = new Set(hunt.map(h => h.o).filter(Boolean));
  const vigOut = {
    mono: flat([monoC]),
    // [x, s, heading, kind (0 bronze on the bridge, 1 granite on the plateau, 2 the Monolith, 3 the Wheel of Life), pose name, label]
    hunt: hunt.map(h => [r1(h.p[0]), r1(h.p[1]), +(h.kind === 0 ? faceLine(h.p) : h.kind === 1 ? faceOut(h.p, monoC) : h.kind === 2 ? 0 : faceOut(h.p, monoC) + Math.PI).toFixed(2), h.kind, h.pose, h.label]),
    // the other figures (decoration): bridge [x, s, heading] and the plateau's groups [x, s, heading]
    bridge: bridge.filter(o => !huntSet.has(o)).flatMap(o => {const p = at(o);return [r1(p[0]), r1(p[1]), +faceLine(p).toFixed(2)];}),
    plateau: plateau.filter(o => !huntSet.has(o)).flatMap(o => {const p = at(o);return [r1(p[0]), r1(p[1]), +faceOut(p, monoC).toFixed(2)];}),
  };
  console.log(`Vigeland: Monolith at ${monoC.map(Math.round)}, ${bridge.length} bridge figures, ${plateau.length} granite groups, hunt ${hunt.length}`);

  // ---- Ekebergparken ----
  const eke = art.filter(o => {const [x, s] = at(o);return x > -1100 && x < -400 && s > 4040 && s < 4650 && !/graffiti|mural/.test(o.tags.artwork_type || '');});
  const rest = gameBuilding(ringOf(115901265));
  const eAll = tileBuildings(-760, 4300), eRoads = roadsNear(-760, 4300, 500);
  // Ten spots spread over the park (each at least 45 m from the others), on free ground by a path, 25 m from the restaurant.
  const cand = eke.map(o => at(o)).filter(([x, s]) => freeAt(x, s, eAll, 3) && pathDist(x, s, eRoads) < 12 && ringDist(x, s, rest.ring) > 25)
    .sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const trail = [];
  for (const P of cand) if (trail.every(q => Math.hypot(P[0] - q[0], P[1] - q[1]) > 45)) trail.push(P);
  if (trail.length < 10) throw new Error('only ' + trail.length + ' sculpture spots in Ekebergparken');
  // keep ten: the nearest to the restaurant first, then always the nearest next one (a walk, not a jump about)
  const order = [], left = trail.slice();let cur = centre(rest.ring);
  while (order.length < 10) {left.sort((p, q) => Math.hypot(p[0] - cur[0], p[1] - cur[1]) - Math.hypot(q[0] - cur[0], q[1] - cur[1]));cur = left.shift();order.push(cur);}
  // each faces the nearest path point
  const facePath = ([x, s]) => {let best = null;for (const P of eRoads) for (let i = 0; i + 1 < P.length; i++) {const a = P[i], b = P[i + 1], dx = b[0] - a[0], ds = b[1] - a[1], L2 = dx * dx + ds * ds || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (s - a[1]) * ds) / L2)), px = a[0] + dx * t, ps = a[1] + ds * t, d = Math.hypot(x - px, s - ps);if (!best || d < best.d) best = {d, px, ps};}return Math.atan2(best.px - x, -(best.ps - s));};
  console.log(`Ekeberg: restaurant ${rest.k}:${rest.i}, ${eke.length} artwork places, ${trail.length} free spots, 10 kept`);

  const out = {
    source: 'OpenStreetMap contributors (ODbL 1.0); places only, every model and text is the game\'s own',
    fram: {ring: flat(fram.ring)}, kontiki: {ring: flat(kon.ring)},
    folk: {area: flat(folkArea), church: flat(church.ring), gate: [...flat([gate]), +Math.atan2(-gn[0], gn[1]).toFixed(3)], booth: flat([booth]), stamps: flat(stamps),
      // [cx, cs, long side, short side, heading, kind (1 house, 2 storehouse on posts, 3 turf-roof cabin)]
      houses: houses.flatMap(o => [r1(o.R[0]), r1(o.R[1]), r1(o.R[2]), r1(o.R[3]), +o.R[4].toFixed(3), o.kind || 1])},
    vig: vigOut,
    eke: {rest: flat(rest.ring), trail: order.flatMap(P => [r1(P[0]), r1(P[1]), +facePath(P).toFixed(2)])},
  };
  const js = `/* Generated by tools/make-museums.cjs (issue #255): the Bygdøy museums, the Vigeland statue hunt, Ekebergparken. Map data © OpenStreetMap contributors (ODbL). */\n(typeof window === 'undefined' ? globalThis : window).MUSEUMS = ${JSON.stringify(out)};\n`;
  fs.writeFileSync(OUT, js);
  console.log(`Wrote museums-data.js: ${(js.length / 1024).toFixed(1)} kB`);
}

(async () => {
  if (process.argv.includes('--fetch')) await fetchAsset();
  main();
})().catch(e => {console.error(e);process.exit(1);});

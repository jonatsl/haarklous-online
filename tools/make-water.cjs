/* Makes water-data.js (issue #253: Sognsvann, the pools, fishing) from OpenStreetMap.
 * Run: node tools/make-water.cjs [--fetch]   (then python build.py)
 * --fetch downloads the objects below (one Overpass request, generic User-Agent) into assets/osm/water-osm-2026-12-04.json.gz;
 * without it the saved file is used. Map data (c) OpenStreetMap contributors, ODbL 1.0.
 * What it takes:
 * - Sognsvann (relation 448255): the shore, the paths round it (the lap: the shortest loop of paths that goes round the lake),
 *   the bathing jetties (man_made=pier on the lake), the approved fire places (leisure=firepit near the shore) as grill spots,
 *   the fishing spot (leisure=fishing).
 * - Frognerbadet (way 30407869): its outline, its four pools, the 10 m diving tower (way 675879587), the main entrance.
 * - Tøyenbadet (building way 1347930048): the building (the indoor hall is built inside it) and its lobby (places-data.js).
 * - Torshov Sportsfiske (shop=fishing): the fishing shop that sells the rod.
 * - Fishing spots on Akerselva (from akerselva-data.js: below its falls and calm stretches) and on the fjord (quay edges by the
 *   sea in the map's own sea polygons, at named places).
 * Output window.WATER (local metres: x east, s south of Haarklous plass 17A; rings as flat [x, s, …] rounded to 0.1 m).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/water-osm-2026-12-04.json.gz');
const OUT = path.join(ROOT, 'water-data.js');
const AGENT = 'haarklous-online/1.0 (game map build)';
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * 111320];
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const SOGN = '59.9655,10.7130,59.9880,10.7440';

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
relation(448255);out geom;
way[highway](${SOGN});out geom;
way[man_made=pier](${SOGN});out geom;
node[leisure~"^(firepit|fishing)$"](${SOGN});out;
way(30407869);out geom;
way[leisure=swimming_pool](59.9255,10.7040,59.9290,10.7105);out geom;
way(675879587);out geom;
node(12950344244);out;
way(1347930048);out geom;
way[leisure=swimming_pool](59.9175,10.7765,59.9210,10.7815);out geom;
way(1347930044);out geom;
nwr[shop=fishing](59.88,10.57,60.01,10.88);out center;
way[man_made=pier](59.895,10.70,59.915,10.77);out geom;`;
  const els = await overpass(q);
  const keep = ['name', 'highway', 'man_made', 'leisure', 'shop', 'natural', 'material', 'note:no', 'access', 'building', 'height', 'tower:type', 'attraction', 'entrance', 'amenity', 'opening_hours', 'addr:street', 'addr:housenumber', 'floating', 'layer', 'bridge', 'tunnel', 'area'];
  const list = els.map(e => {
    const t = {};for (const k of keep) if (e.tags && e.tags[k] !== undefined) t[k] = e.tags[k];
    const o = {type: e.type[0], id: e.id, tags: t};
    if (e.type === 'node') {o.lat = e.lat;o.lon = e.lon;}
    if (e.center) {o.lat = e.center.lat;o.lon = e.center.lon;}
    if (e.type === 'way') {o.nodes = e.nodes;if (e.geometry) o.geom = e.geometry.map(g => [+g.lat.toFixed(7), +g.lon.toFixed(7)]);}
    if (e.type === 'relation') o.members = (e.members || []).filter(m => m.type === 'way' && m.geometry).map(m => ({role: m.role, ref: m.ref, geom: m.geometry.map(g => [+g.lat.toFixed(7), +g.lon.toFixed(7)])}));
    return o;
  });
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify({source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), list})));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${list.length} objects`);
}

// ---------------- Geometry helpers ----------------
const r1 = v => Math.round(v * 10) / 10;
const flat = pts => pts.flatMap(([x, s]) => [r1(x), r1(s)]);
function simplify(pts, tol) {// Douglas-Peucker on an open line
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();let best = -1, bd = tol;
    const [ax, as] = pts[a], [bx, bs] = pts[b], L = Math.hypot(bx - ax, bs - as) || 1e-9;
    for (let k = a + 1; k < b; k++) {const d = Math.abs((pts[k][0] - ax) * (bs - as) - (pts[k][1] - as) * (bx - ax)) / L;if (d > bd) {bd = d;best = k;}}
    if (best > 0) {keep[best] = 1;stack.push([a, best], [best, b]);}
  }
  return pts.filter((_, k) => keep[k]);
}
// a closed ring (no repeated last point): split at the point farthest from the first, simplify both halves
function simplifyRing(r, tol) {let m = 0;r.forEach((p, k) => {if (Math.hypot(p[0] - r[0][0], p[1] - r[0][1]) > Math.hypot(r[m][0] - r[0][0], r[m][1] - r[0][1])) m = k;});return simplify(r.slice(0, m + 1), tol).slice(0, -1).concat(simplify(r.slice(m).concat([r[0]]), tol).slice(0, -1));}
function segDist(px, ps, ax, as, bx, bs) {const dx = bx - ax, ds = bs - as, L2 = dx * dx + ds * ds || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (ps - as) * ds) / L2));return {d: Math.hypot(px - ax - dx * t, ps - as - ds * t), x: ax + dx * t, s: as + ds * t};}
function ringDist(ring, x, s) {let best = {d: Infinity};for (let k = 0; k < ring.length; k++) {const a = ring[k], b = ring[(k + 1) % ring.length], q = segDist(x, s, a[0], a[1], b[0], b[1]);if (q.d < best.d) best = {...q, k};}return best;}
function inRing(ring, x, s) {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const [xi, si] = ring[i], [xj, sj] = ring[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;}
function joinMembers(members) {// outer ways of a multipolygon -> closed rings
  const ways = members.map(m => m.geom.map(g => local(g[0], g[1])));const rings = [];
  while (ways.length) {
    let r = ways.shift();
    for (let guard = 0; guard < 500 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) > .01; guard++) {
      const end = r[r.length - 1], i = ways.findIndex(w => Math.hypot(w[0][0] - end[0], w[0][1] - end[1]) < .01 || Math.hypot(w[w.length - 1][0] - end[0], w[w.length - 1][1] - end[1]) < .01);
      if (i < 0) break;const w = ways.splice(i, 1)[0];r = r.concat(Math.hypot(w[0][0] - end[0], w[0][1] - end[1]) < .01 ? w.slice(1) : w.reverse().slice(1));
    }
    rings.push(r.slice(0, -1));
  }
  return rings;
}

// ---------------- The lap round Sognsvann: the shortest loop of paths that goes round the lake ----------------
function lapLoop(ways, shore, centre, near) {
  const P = new Map(), adj = new Map();
  const pt = (id, p) => {if (!P.has(id)) P.set(id, p);if (!adj.has(id)) adj.set(id, []);};
  const crosses = (a, b) => {const [cx, cs] = centre;if ((a[1] - cs) * (b[1] - cs) >= 0 || a[1] === b[1]) return 0;const x = a[0] + (b[0] - a[0]) * (cs - a[1]) / (b[1] - a[1]);return x > cx ? 1 : 0;};
  for (const w of ways) {
    const g = w.geom.map(q => local(q[0], q[1]));
    for (let k = 0; k + 1 < g.length; k++) {
      const a = g[k], b = g[k + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (inRing(shore, m[0], m[1]) || ringDist(shore, m[0], m[1]).d > near) continue;
      const ia = w.nodes[k], ib = w.nodes[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = crosses(a, b);
      pt(ia, a);pt(ib, b);adj.get(ia).push([ib, L, x]);adj.get(ib).push([ia, L, x]);
    }
  }
  function cycleFrom(start) {// Dijkstra on (node, parity of ray crossings): an odd closed walk goes round the centre
    const key = (id, p) => id * 2 + p, dist = new Map([[key(start, 0), 0]]), prev = new Map(), open = [[0, start, 0]];
    while (open.length) {
      open.sort((a, b) => a[0] - b[0]);const [d, id, p] = open.shift();
      if (d > (dist.get(key(id, p)) ?? Infinity)) continue;if (id === start && p === 1) break;
      for (const [j, L, x] of adj.get(id)) {const q = p ^ x, nd = d + L, k = key(j, q);if (nd < (dist.get(k) ?? Infinity)) {dist.set(k, nd);prev.set(k, key(id, p));open.push([nd, j, q]);}}
    }
    const end = key(start, 1);if (!dist.has(end)) return null;
    const path = [];for (let k = end; k !== undefined; k = prev.get(k)) {path.push(Math.floor(k / 2));if (k === key(start, 0)) break;}
    return {L: dist.get(end), ids: path.reverse()};
  }
  return {P, adj, cycleFrom};
}

// ---------------- The world's sea (for the fjord spots) ----------------
function seaEdges() {
  globalThis.window = globalThis;window.DISTRICTS = window.DISTRICTS || [];
  const req = f => require(path.join(ROOT, f));
  for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'west-data.js', 'north-data.js', 'east-data.js']) if (fs.existsSync(path.join(ROOT, f))) req(f);
  const MR = req('map-regions.js'), WT = req('west-tiles.js'), District = req('district.js');MR.joinAll(window);
  const rings = [];
  for (const d of window.DISTRICTS) {const D = District.decode(d);for (const r of D.sea) rings.push(r);}
  const W = window.WEST;
  for (const t of W.tiles) if (t.s1 > 2400 && t.x1 > -4600 && t.x0 < 0 && t.s0 < 4600) {const d = WT.decode(W, t);for (const r of d.sea) rings.push(r);}
  return rings.map(r => {const out = [];for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]]);return out;});
}
// A spot on the quay: the sea edge nearest the point, 1.2 m in on the land, facing the sea.
function quaySpot(sea, x, s) {
  let best = {d: Infinity};for (const r of sea) {const q = ringDist(r, x, s);if (q.d < best.d) best = {...q, r};}
  const a = best.r[best.k], b = best.r[(best.k + 1) % best.r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let nx = -(b[1] - a[1]) / L, ns = (b[0] - a[0]) / L;// a normal; make it point to the sea
  if (!inRing(best.r, best.x + nx * 2, best.s + ns * 2)) {nx = -nx;ns = -ns;}
  return {x: best.x - nx * 1.2, s: best.s - ns * 1.2, h: Math.atan2(nx, -ns), off: best.d};
}

// The shop's front: the wall of its building (the old square or a patch) nearest the node that faces a street; the sign goes on
// it and you stand 1.2 m out from it. h: the heading out of the wall.
function shopFront(x, s) {
  globalThis.window = globalThis;window.DISTRICTS = window.DISTRICTS || [];
  const req = f => require(path.join(ROOT, f));
  for (const f of ['surroundings-data.js', 'myrens-data.js', 'gamle-oslo-data.js']) req(f);
  const District = req('district.js'), D = window.SURROUNDINGS, rings = [], roads = [];
  for (const b of D.buildings) {const o = b.r.o, r = [];for (let i = 0; i < o.length; i += 2) r.push([o[i], o[i + 1]]);rings.push(r);}
  for (const r of D.roads) if (!/foot|path|steps|cycle|service/.test(r.k)) roads.push(r.p);
  for (const raw of window.DISTRICTS) {const d = District.decode(raw);for (const b of d.buildings) rings.push(b.ring);for (const r of d.roads) if (!/foot|path|steps|cycle|service/.test(r.k)) roads.push(r.p);}
  const roadD = (px, ps) => {let m = Infinity;for (const p of roads) for (let i = 0; i + 3 < p.length; i += 2) m = Math.min(m, segDist(px, ps, p[i], p[i + 1], p[i + 2], p[i + 3]).d);return m;};
  let best = null;
  for (const r of rings) for (let k = 0; k < r.length; k++) {
    const a = r[k], b = r[(k + 1) % r.length], q = segDist(x, s, a[0], a[1], b[0], b[1]);if (q.d > 25) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < 4) continue;
    let nx = (b[1] - a[1]) / L, ns = -(b[0] - a[0]) / L;if (inRing(r, q.x + nx, q.s + ns)) {nx = -nx;ns = -ns;}
    const out = [q.x + nx * 1.2, q.s + ns * 1.2], score = q.d + roadD(out[0], out[1]) * .7;
    if (rings.some(o => inRing(o, out[0], out[1]))) continue;
    if (!best || score < best.score) best = {score, x: out[0], s: out[1], h: Math.atan2(nx, -ns)};
  }
  if (!best) throw new Error('no front for the fishing shop');
  return best;
}

function build() {
  const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)));
  const byId = new Map(raw.list.map(e => [e.type + e.id, e]));
  const ringOf = e => {const g = e.geom.map(q => local(q[0], q[1]));if (Math.hypot(g[0][0] - g[g.length - 1][0], g[0][1] - g[g.length - 1][1]) < .01) g.pop();return g;};
  // Sognsvann
  const lakeRel = byId.get('r448255');
  const outer = joinMembers(lakeRel.members.filter(m => m.role === 'outer')).sort((a, b) => b.length - a.length)[0];
  const inner = joinMembers(lakeRel.members.filter(m => m.role === 'inner'));
  const shore = simplifyRing(outer, .6);
  let cx = 0, cs = 0;for (const [x, s] of shore) {cx += x;cs += s;}cx /= shore.length;cs /= shore.length;
  const centre = [cx, cs];if (!inRing(shore, cx, cs) || inner.some(r => inRing(r, cx, cs))) throw new Error('lake centre not in the water');
  const hw = raw.list.filter(e => e.type === 'w' && e.tags.highway && /^(path|footway|track|service|cycleway|unclassified|bridleway|residential|pedestrian)$/.test(e.tags.highway) && e.geom);
  const G = lapLoop(hw, shore, centre, 170);
  const want = [-2830, -3725];let best = null;
  const cands = [...G.P.entries()].filter(([, p]) => Math.hypot(p[0] - want[0], p[1] - want[1]) < 120).sort((a, b) => Math.hypot(a[1][0] - want[0], a[1][1] - want[1]) - Math.hypot(b[1][0] - want[0], b[1][1] - want[1])).slice(0, 25);
  for (const [id] of cands) {const c = G.cycleFrom(id);if (c && (!best || c.L < best.L - .5)) best = c;}
  if (!best) throw new Error('no loop round Sognsvann');
  let loop = best.ids.map(id => G.P.get(id));
  // start at the loop point nearest the south end (by the beach and the car park)
  let k0 = 0;loop.forEach((p, k) => {if (Math.hypot(p[0] - want[0], p[1] - want[1]) < Math.hypot(loop[k0][0] - want[0], loop[k0][1] - want[1])) k0 = k;});
  loop = loop.slice(0, -1);loop = loop.slice(k0).concat(loop.slice(0, k0));loop.push(loop[0]);
  // counter-clockwise on the map (up the west side first): the way most people walk it is not fixed, both ways count in the game
  const lap = simplifyRing(loop.slice(0, -1), 1.0);lap.push(lap[0]);let lapL = 0;for (let k = 1; k < lap.length; k++) lapL += Math.hypot(lap[k][0] - lap[k - 1][0], lap[k][1] - lap[k - 1][1]);
  console.log(`Sognsvann: shore ${shore.length} points, lap ${lapL.toFixed(0)} m (${lap.length} points)`);
  // bathing jetties: the piers on the lake
  const jetties = raw.list.filter(e => e.type === 'w' && e.tags.man_made === 'pier' && e.geom).map(ringOf).filter(r => {const c = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);return ringDist(shore, c[0], c[1]).d < 40 && c[1] < -3600 && c[1] > -5000;});
  // grill spots: the approved fire places by the shore (two closer than 25 m are one)
  const grills = [];
  for (const e of raw.list.filter(q => q.type === 'n' && q.tags.leisure === 'firepit')) {
    const [x, s] = local(e.lat, e.lon), dd = ringDist(shore, x, s).d;if (dd > 140 || inRing(shore, x, s)) continue;
    if (grills.some(g => Math.hypot(g[0] - x, g[1] - s) < 25)) continue;
    const q = ringDist(shore, x, s);grills.push([r1(x), r1(s), r1(Math.atan2(q.x - x, -(q.s - s)))]);// heading: towards the water
  }
  const fishNode = raw.list.find(e => e.type === 'n' && e.tags.leisure === 'fishing');
  // Frognerbadet
  const fb = byId.get('w30407869'), fpools = ['w367863081', 'w367863082', 'w367863083', 'w367863084'].map(id => ringOf(byId.get(id)));
  const tower = ringOf(byId.get('w675879587')), gateN = byId.get('n12950344244'), gate = local(gateN.lat, gateN.lon);
  // Tøyenbadet: the building, the hall inside it (clear of the lobby, which is cut into its west wall)
  const tb = ringOf(byId.get('w1347930048'));
  const hall = [112, 1856, 143.5, 1933];
  for (const [x, s] of [[hall[0], hall[1]], [hall[2], hall[1]], [hall[2], hall[3]], [hall[0], hall[3]]]) if (!inRing(tb, x, s) || ringDist(tb, x, s).d < 1.2) throw new Error('Tøyenbadet hall not inside the building');
  // The fishing shop
  const shopN = raw.list.find(e => e.tags.shop === 'fishing'), shop = local(shopN.lat, shopN.lon), door = shopFront(shop[0], shop[1]);
  // Fishing spots. River: on the river path, beside the chosen stretch of Akerselva.
  globalThis.window = globalThis;require(path.join(ROOT, 'akerselva-data.js'));require(path.join(ROOT, 'river-path-data.js'));
  const A = window.AKERSELVA, RP = window.RIVER_PATH;
  const riverAt = t => {const k = Math.round(t / A.step);return [A.pts[2 * k], A.pts[2 * k + 1], k];};
  const pathPts = [];for (let i = 0; i < RP.pts.length; i += 2) pathPts.push([RP.pts[i], RP.pts[i + 1]]);
  const RIVER = [// [id, name, t (m down the river), fish]
    ['thranes', 'Akerselva by Marcus Thranes gate', 1720], ['voien', 'Akerselva below Vøienfallet', 2800], ['nedrefoss', 'Akerselva below Nedre Foss', 3150], ['ankerbrua', 'Akerselva by Ankerbrua', 3740]];
  const spots = [];
  for (const [id, name, t] of RIVER) {
    const [x, s] = riverAt(t);let bp = null, bd = Infinity;for (const p of pathPts) {const d = Math.hypot(p[0] - x, p[1] - s);if (d < bd) {bd = d;bp = p;}}
    if (bd > 30) throw new Error(`${name}: the river path is ${bd.toFixed(0)} m away`);
    spots.push([id, name, 'r', r1(bp[0]), r1(bp[1]), r1(Math.atan2(x - bp[0], -(s - bp[1]))), r1(bd)]);
  }
  const sea = seaEdges();
  const FJORD = [['vippetangen', 'Vippetangen', -1665, 3290], ['akerbrygge', 'Aker Brygge (Tingvalla-utstikkeren)', -2832, 3060], ['honnor', 'Honnørbrygga', -2434, 2861], ['sorenga', 'Sørenga', -1480, 3860]];
  for (const [id, name, x, s] of FJORD) {const q = quaySpot(sea, x, s);if (q.off > 120) throw new Error(`${name}: no sea within 120 m`);spots.push([id, name, 'f', r1(q.x), r1(q.s), r1(q.h), 0]);}
  if (fishNode) {const [x, s] = local(fishNode.lat, fishNode.lon), q = ringDist(shore, x, s);spots.push(['sognsvann', 'Sognsvann (the fishing jetty)', 'l', r1(x), r1(s), r1(Math.atan2(cx - x, -(cs - s))), 0]);void q;}
  const data = {
    attribution: `${raw.source}; Akerselva and its path as in akerselva-data.js / river-path-data.js`,
    lake: {name: 'Sognsvann', ring: flat(shore), holes: inner.map(r => flat(simplifyRing(r, .6))), lap: flat(lap), lapL: Math.round(lapL), jetties: jetties.map(flat), grills, centre: centre.map(r1)},
    frogner: {name: 'Frognerbadet', area: flat(simplifyRing(ringOf(fb), .3)), pools: fpools.map(flat), tower: flat(tower), gate: gate.map(r1)},
    toyen: {name: 'Tøyenbadet', building: flat(tb), bid: 'gamle-oslo:w1347930048', hall, place: 'swim-w1347930048'},
    shop: {name: shopN.tags.name, x: r1(shop[0]), s: r1(shop[1]), door: [r1(door.x), r1(door.s), r1(door.h)], hours: shopN.tags.opening_hours || ''},
    spots
  };
  const js = `/* Generated by tools/make-water.cjs (issue #253): Sognsvann (the lap, the jetties, the grill places), Frognerbadet, Tøyenbadet,\n * the fishing spots and the fishing shop. Map data (c) OpenStreetMap contributors (ODbL 1.0). Local metres: x east, s south. */\nwindow.WATER=${JSON.stringify(data)};\n`;
  fs.writeFileSync(OUT, js);console.log(`Wrote water-data.js: ${(js.length / 1024).toFixed(1)} KB, ${spots.length} fishing spots, ${grills.length} grill places, ${jetties.length} jetties`);
}

module.exports = {local, build, lapLoop, simplify, inRing, ringDist};
if (require.main === module) (async () => {
  if (process.argv.includes('--fetch')) await fetchAsset();
  if (process.argv.includes('--only-fetch')) return;
  build();
})().catch(e => {console.error(e);process.exit(1);});

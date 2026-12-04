/* Lobby games (issue #257): node tools/make-lobby-games.cjs  ->  lobby-games-data.js (window.LOBBY_GAMES, also module.exports).
 *
 * No new download: everything comes from the OpenStreetMap dumps the other tools already keep in assets/osm/ (Overpass API,
 * OpenStreetMap contributors, ODbL 1.0). Local frame: metres east (x) and south (s) of Haarklous plass 17A.
 *  - arenas: two real areas for tag and capture the flag:
 *      Torshovdalen: the park's own outline (OSM relation 959781, outer ring, simplified to 2 m);
 *      Grünerløkka: the blocks between Markveien, Schleppegrells gate, Toftes gate and Sofienberggata (the four real street
 *        crossings, found from the streets' shared nodes), with Birkelunden and Olaf Ryes plass inside.
 *    Each has two flag bases (red, blue), a start post (the lobby games' sign) and names for the bases.
 *  - places: named real places for the scavenger hunt (parks, squares, churches, schools, libraries, stations, theatres,
 *    sports halls, playgrounds, art and memorials, bridges), one row each: "name|kind|x|s|r" (r = how close counts as there).
 *  - heist: the Golden Cat heist round Lilleborgbanen at Torshov (the site office in the real site-hut yard "Brakkerigg for
 *    Lilleborg Skole"), the lookout's spot, the getaway pickup on Per Kvibergs gate, the patrol's real streets (Per Kvibergs
 *    gate, Torshovgata), the drop at Birkelunden and two police checks at real crossings near the straight line.
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..');
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * 111320];
const r1 = v => Math.round(v);
const DUMPS = ['torshov-osm.json', 'gamle-oslo-osm.json.gz', 'myrens-osm.json.gz', 'loren-osm.json.gz', 'okern-osm.json.gz', 'mollergata-osm.json.gz'];
const load = f => {let t = fs.readFileSync(path.join(ROOT, 'assets', 'osm', f));if (f.endsWith('.gz')) t = zlib.gunzipSync(t);return JSON.parse(t).elements || [];};
const els = [];const seenId = new Set();
for (const f of DUMPS) for (const e of load(f)) {const k = e.type + e.id;if (seenId.has(k)) continue;seenId.add(k);els.push(e);}

// ---------- geometry helpers ----------
const pts = e => e.geometry ? e.geometry.map(p => local(p.lat, p.lon)) : e.lat !== undefined ? [local(e.lat, e.lon)] : e.members ? e.members.filter(m => m.role !== 'inner').flatMap(m => (m.geometry || []).map(p => local(p.lat, p.lon))) : [];
const area = P => {let a = 0;for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]);return Math.abs(a / 2);};
const centroid = P => {let a = 0, x = 0, s = 0;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const f = P[j][0] * P[i][1] - P[i][0] * P[j][1];a += f;x += (P[j][0] + P[i][0]) * f;s += (P[j][1] + P[i][1]) * f;}if (Math.abs(a) < 1e-6) return [P.reduce((q, p) => q + p[0], 0) / P.length, P.reduce((q, p) => q + p[1], 0) / P.length];return [x / (3 * a), s / (3 * a)];};
const inPoly = (p, poly) => {let c = false;for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {const a = poly[i], b = poly[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
function simplify(P, tol) {// Douglas-Peucker on a closed ring
  const keep = new Uint8Array(P.length);keep[0] = keep[P.length - 1] = 1;
  const seg = (p, a, b) => {const dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L));return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * ds);};
  const st = [[0, P.length - 1]];
  while (st.length) {const [i, j] = st.pop();let m = -1, d = tol;for (let k = i + 1; k < j; k++) {const q = seg(P[k], P[i], P[j]);if (q > d) {d = q;m = k;}}if (m >= 0) {keep[m] = 1;st.push([i, m], [m, j]);}}
  return P.filter((_, i) => keep[i]);
}
// a street crossing: a node shared by two named streets
const xings = new Map();
for (const e of els) {
  const g = e.tags || {};if (e.type !== 'way' || !g.highway || !g.name || !e.geometry || !/primary|secondary|tertiary|residential|living_street|unclassified|pedestrian/.test(g.highway)) continue;
  for (const p of e.geometry) {const n = `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;if (!xings.has(n)) xings.set(n, {p: local(p.lat, p.lon), names: new Set()});xings.get(n).names.add(g.name);}
}
function crossing(a, b) {for (const x of xings.values()) if (x.names.has(a) && x.names.has(b)) return x.p;throw new Error(`no crossing ${a} x ${b}`);}
function nearestCrossing(p) {let best = null, bd = Infinity;for (const x of xings.values()) {if (x.names.size < 2) continue;const d = Math.hypot(x.p[0] - p[0], x.p[1] - p[1]);if (d < bd) {bd = d;best = x;}}return best;}
const byName = (name, test = () => true) => {const e = els.find(x => x.tags && x.tags.name === name && test(x.tags));if (!e) throw new Error('missing ' + name);return e;};
const R = p => [r1(p[0]), r1(p[1])];

// ---------- Arenas ----------
const td = byName('Torshovdalen', t => t.leisure === 'park');
const tdRing = (() => {const outer = td.members.filter(m => m.role === 'outer').flatMap(m => m.geometry.map(p => local(p.lat, p.lon)));return simplify(outer, 2).map(R);})();
const birk = centroid(pts(byName('Birkelunden', t => t.leisure === 'park'))), olaf = centroid(pts(byName('Olaf Ryes plass', t => t.leisure === 'park')));
const gl = [crossing('Markveien', 'Schleppegrells gate'), crossing('Schleppegrells gate', 'Toftes gate'), crossing('Sofienberggata', 'Toftes gate'), crossing('Markveien', 'Sofienberggata')].map(R);
const arenas = [
  {id: 'torshov', name: 'Torshovdalen', where: 'Torshov', poly: tdRing, bases: [[170, -40], [40, 220]], baseNames: ['the north end (by Torshov kirke)', 'the south end (by Torshovparken)'], post: [88, 18]},
  {id: 'grunerlokka', name: 'Grünerløkka', where: 'between Birkelunden and Olaf Ryes plass', poly: gl, bases: [R(birk), R(olaf)], baseNames: ['Birkelunden', 'Olaf Ryes plass'], post: [-992, 1466]}
];
for (const A of arenas) for (const p of [...A.bases, A.post]) if (!inPoly(p, A.poly)) console.warn(`${A.name}: ${p} is outside the arena`);

// ---------- Places for the scavenger hunt ----------
function kindOf(g) {
  if (g.amenity === 'kindergarten' || g.amenity === 'parking' || g.landuse || g.building === 'apartments') return null;
  if (g.leisure === 'park') return 'park';
  if (g.place === 'square' || (g.highway === 'pedestrian' && /plass|torg/i.test(g.name))) return 'square';
  if (g.amenity === 'place_of_worship') return 'church';
  if (g.amenity === 'school') return 'school';
  if (g.amenity === 'library') return 'library';
  if (['theatre', 'cinema', 'arts_centre', 'exhibition_centre', 'conference_centre'].includes(g.amenity) || g.tourism === 'museum' || g.tourism === 'gallery') return 'culture';
  if (['stadium', 'sports_centre', 'ice_rink', 'bathing_place', 'beach_resort', 'disc_golf_course', 'miniature_golf'].includes(g.leisure)) return 'sport';
  if (g.leisure === 'playground') return 'play';
  if (g.railway === 'station' || g.public_transport === 'station') return 'station';
  if (g.tourism === 'artwork' || g.historic === 'memorial' || g.historic === 'monument' || g.amenity === 'fountain' || g.tourism === 'attraction' || g.tourism === 'viewpoint') return 'art';
  if (g.bridge && g.bridge !== 'no' && /bru(a|en)?$/i.test(g.name || '')) return 'bridge';
  if (g.amenity === 'fire_station' || g.amenity === 'food_court' || g.amenity === 'marketplace') return 'other';
  return null;
}
const KCODE = {park: 'p', square: 'q', church: 'c', school: 's', library: 'l', culture: 't', sport: 'a', play: 'y', station: 'm', art: 'o', bridge: 'b', other: 'x'};
const cand = [];
for (const e of els) {
  const g = e.tags || {};if (!g.name || /\d{2,}|;/.test(g.name) && g.railway !== 'station') continue;
  const k = kindOf(g);if (!k) continue;
  const P = pts(e);if (!P.length) continue;
  let c, r;
  if (P.length > 2) {
    c = centroid(P);const xs = P.map(p => p[0]), ss = P.map(p => p[1]), half = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ss) - Math.min(...ss)) / 2;
    if (!inPoly(c, P) && P[0][0] === P[P.length - 1][0]) {let b = null, bd = Infinity;for (const p of P) {const d = Math.hypot(p[0] - c[0], p[1] - c[1]);if (d < bd) {bd = d;b = p;}}c = b;}
    r = k === 'bridge' ? 18 : ['park', 'square', 'sport', 'play'].includes(k) ? Math.max(15, Math.min(60, half * .6)) : Math.max(15, Math.min(60, half + 6));
    if (k === 'park' && area(P) < 400) continue;
  } else {c = P[0];r = 15;}
  cand.push({name: g.name.trim(), k, x: c[0], s: c[1], r});
}
// one per name and kind (a station's many nodes, a park in two pieces): the one with the biggest reach
const places = [];
for (const p of cand.sort((a, b) => b.r - a.r)) {if (places.some(q => q.name === p.name && Math.hypot(q.x - p.x, q.s - p.s) < 400)) continue;places.push(p);}
places.sort((a, b) => a.x - b.x || a.s - b.s);
const placeRows = places.map(p => `${p.name.replace(/[|\n]/g, ' ')}|${KCODE[p.k]}|${r1(p.x)}|${r1(p.s)}|${r1(p.r)}`).join('\n');

// ---------- The heist ----------
const hut = centroid(pts(byName('Brakkerigg for Lilleborg Skole')));
const pkg = byName('Per Kvibergs gate', t => !!t.highway), pk = pkg.geometry.map(p => local(p.lat, p.lon));
// the patrol: down Per Kvibergs gate from its bend by Hegermanns gate, past the site, east along Torshovgata to Ole Bulls gate
const tg = els.filter(e => e.type === 'way' && e.tags && e.tags.name === 'Torshovgata' && e.tags.highway).map(e => e.geometry.map(p => local(p.lat, p.lon)));
const pkFrom = pk.findIndex(p => p[1] > 150);
const patrol = [...pk.slice(pkFrom)];
const tgW = tg.flat().filter(p => p[0] < -440 && p[0] > -500 && p[1] > 350 && p[1] < 380).sort((a, b) => a[0] - b[0]);
for (const p of tgW) if (!patrol.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 3)) patrol.push(p);
patrol.push(crossing('Ole Bulls gate', 'Torshovgata'), crossing('Torshovgata', 'Vossegata'));
const drop = [birk[0] - 25, 1212];// Seilduksgata on Birkelunden's south side (a street a car reaches)
const third = t => [hut[0] + (drop[0] - hut[0]) * t, hut[1] + (drop[1] - hut[1]) * t];
const checks = [nearestCrossing(third(.36)), nearestCrossing(third(.68))].map(x => ({p: R(x.p), name: [...x.names].slice(0, 2).join(' / ')}));
const heist = {
  name: 'The Golden Cat', office: [r1(hut[0]), r1(hut[1])], street: R(pk[pk.length - 1]),
  lookout: [-432, 366], pickup: [-497, 326], drop: R(drop), dropName: 'Birkelunden',
  ring: [-470, 300], patrol: patrol.map(R), checks
};
// the getaway's street route (#315): the game's own street planner (taxi-call.js, the phone taxi's) on the game's own streets,
// from the pickup to the drop, packed [x0, s0, x1, s1, ...] (whole metres). Its length sizes the getaway's time (getawayTime).
{
  globalThis.window = globalThis;
  for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'grefsen-extra-data.js', 'holmenkollen-data.js', 'holmenkollen-extra-data.js', 'west-data.js', 'north-data.js', 'east-data.js', 'fjord-data.js']) require(path.join(ROOT, f));
  require(path.join(ROOT, 'map-regions.js')).joinAll(globalThis);
  const TC = require(path.join(ROOT, 'taxi-call.js')), District = require(path.join(ROOT, 'district.js'));
  const SD = window.SURROUNDINGS, W = window.WEST, districts = window.DISTRICTS.map(d => District.decode(d)), handle = TC.service();
  handle({op: 'build', lists: [TC.packWays(SD.roads), ...districts.map(d => TC.packWays(d.roads))], tiles: W.tiles.map(t => ({r: t.r, x0: t.x0, s0: t.s0})), W: {q: W.q, pad: W.pad, roadKinds: W.roadKinds}});
  const r = handle({op: 'plan', id: 1, from: {x: heist.pickup[0], s: heist.pickup[1]}, to: {x: heist.drop[0], s: heist.drop[1]}, seed: 1});
  if (!r.ok) throw new Error('no getaway route: ' + r.why);
  const g = [];for (let i = 0; i < r.ride.pts.length; i += 2) {const q = [r1(r.ride.pts[i]), r1(r.ride.pts[i + 1])];if (!g.length || g[g.length - 2] !== q[0] || g[g.length - 1] !== q[1]) g.push(...q);}
  heist.getaway = g;
  const near = c => {for (let i = 0; i < g.length; i += 2) if (Math.hypot(g[i] - c.p[0], g[i + 1] - c.p[1]) < 30) return true;return false;};
  console.log(`getaway route: ${Math.round(r.ride.L)} m by the streets (${Math.round(Math.hypot(heist.drop[0] - heist.pickup[0], heist.drop[1] - heist.pickup[1]))} m straight), ${g.length / 2} points; past a police check: ${checks.map(near).join(', ')}`);
}

const data = {source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API dumps in assets/osm (no new download)', arenas, heist, places: placeRows};
const out = `/* Generated by tools/make-lobby-games.cjs (issue #257): tag / capture the flag arenas, scavenger hunt places, the heist.
 * ${data.source}. Places: "name|kind|x|s|r" rows (kind: ${Object.entries(KCODE).map(([k, v]) => v + ' ' + k).join(', ')}). */
(function (root) {const data = ${JSON.stringify(data)};if (typeof module === 'object' && module.exports) module.exports = data;else root.LOBBY_GAMES = data;})(typeof window === 'undefined' ? globalThis : window);
`;
fs.writeFileSync(path.join(ROOT, 'lobby-games-data.js'), out);
const kinds = {};for (const p of places) kinds[p.k] = (kinds[p.k] || 0) + 1;
console.log(`lobby-games-data.js: ${out.length} bytes; ${places.length} places ${JSON.stringify(kinds)}; arenas ${arenas.map(a => a.name + ' ' + a.poly.length + ' pts').join(', ')}; checks ${checks.map(c => c.name).join(' + ')}; patrol ${patrol.length} pts`);

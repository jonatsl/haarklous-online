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
// (#319) the city's districts (bydeler, OSM boundary=administrative admin_level=9): `node tools/make-lobby-games.cjs --fetch` gets
// their outlines once from the Overpass API into assets/osm/districts-osm-2026-12-04.json.gz (local [x, s] outer rings, 1 m);
// without --fetch the tool only reads that file.
const DISTRICTS_ASSET = path.join(ROOT, 'assets', 'osm', 'districts-osm-2026-12-04.json.gz');
if (process.argv.includes('--fetch')) {
  const AGENT = 'haarklous-online/1.0 (game map build; https://haarklous-online.no)';
  const query = '[out:json][timeout:120];relation["boundary"="administrative"]["admin_level"="9"](59.90,10.70,59.97,10.86);out geom;';
  // the outer ways joined end to end into closed rings
  const rings = rel => {
    const ways = rel.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry.map(p => [p.lat, p.lon])), out = [];
    const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
    while (ways.length) {
      let ring = ways.shift().slice();
      for (let grew = true; grew && !same(ring[0], ring[ring.length - 1]);) {
        grew = false;
        for (let i = 0; i < ways.length; i++) {const w = ways[i], end = ring[ring.length - 1];
          if (same(w[0], end)) ring.push(...w.slice(1));else if (same(w[w.length - 1], end)) ring.push(...w.slice(0, -1).reverse());else continue;
          ways.splice(i, 1);grew = true;break;}
      }
      out.push(ring.map(([lat, lon]) => local(lat, lon).map(v => Math.round(v))));
    }
    return out;
  };
  return (async () => {
    for (let wait = 5; wait < 400; wait *= 2) {
      const r = await fetch('https://overpass-api.de/api/interpreter', {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query)});
      const text = await r.text();
      if (r.ok && text.trim().startsWith('{')) {
        // only the districts the lobby games' two signs stand in (Torshovdalen's [88, 18], Grünerløkka's [-992, 1466])
        const inRing = (p, P) => {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const a = P[i], b = P[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
        const els = JSON.parse(text).elements.filter(e => e.type === 'relation' && e.tags && e.tags.name && rings(e).some(R => [[88, 18], [-992, 1466]].some(p => inRing(p, R))));
        const out = {source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), query,
          districts: els.map(e => ({id: e.id, name: e.tags.name, rings: rings(e)}))};
        fs.writeFileSync(DISTRICTS_ASSET, zlib.gzipSync(JSON.stringify(out)));
        console.log(`Wrote ${path.relative(ROOT, DISTRICTS_ASSET)}: ${out.districts.map(d => `${d.name} (${d.rings.map(r => r.length).join('+')} pts)`).join(', ')}`);
        return;
      }
      console.log(`Overpass busy (${r.status}), retrying in ${wait} s`);await new Promise(res => setTimeout(res, wait * 1000));
    }
    throw new Error('Overpass did not answer');
  })();
}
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
const nearestEdge = (p, P) => {let bd = Infinity;for (let i = 0; i < P.length; i++) {const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L));bd = Math.min(bd, Math.hypot(a[0] + t * dx - p[0], a[1] + t * ds - p[1]));}return bd;};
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
let districtsOut = [];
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
  // ---------- (#319) the districts: tag and capture the flag across the whole district a sign stands in ----------
  // The outline: the district's own OSM boundary (assets/osm/districts-osm-2026-12-04.json.gz, from --fetch), cut to the part of
  // the city the game has built (the walkable boxes, Surroundings.walkRects): a 5 m grid of what is inside both, its edge traced
  // and simplified (7 m), so it follows the real boundary where the map has it and the map's edge where it does not.
  // The bases: two named parks or squares inside, the pair farthest apart in a straight line whose street route (the game's own
  // planner, taxi-call.js) is 1.0 – 2.0 km: real places at opposite ends, a run of a few minutes on foot each way.
  // The zone's centre (tag): the named park or square from which the farthest edge is nearest (the middle of the district).
  require(path.join(ROOT, 'surroundings.js'));const Sur = globalThis.Surroundings, rects = Sur.walkRects(SD.terrain.half, Sur.PLAY_HALF, districts);
  const inW = (x, s) => rects.some(q => x >= q.x0 && x <= q.x1 && s >= q.s0 && s <= q.s1);
  const DS = JSON.parse(zlib.gunzipSync(fs.readFileSync(DISTRICTS_ASSET)));
  function clipOutline(ring, step = 5) {
    const xs = ring.map(p => p[0]), ss = ring.map(p => p[1]), x0 = Math.min(...xs) - step, s0 = Math.min(...ss) - step;
    const nx = Math.ceil((Math.max(...xs) - x0) / step) + 2, ns = Math.ceil((Math.max(...ss) - s0) / step) + 2, m = new Uint8Array(nx * ns);
    for (let j = 1; j < ns - 1; j++) for (let i = 1; i < nx - 1; i++) {const x = x0 + (i + .5) * step, s = s0 + (j + .5) * step;m[j * nx + i] = inPoly([x, s], ring) && inW(x, s) ? 1 : 0;}
    // the biggest piece only (4-connected)
    const lab = new Int32Array(nx * ns);let best = 0, bestN = 0, id = 0;
    for (let k = 0; k < m.length; k++) {if (!m[k] || lab[k]) continue;id++;let n = 0;const st = [k];lab[k] = id;while (st.length) {const c = st.pop();n++;for (const d of [1, -1, nx, -nx]) {const q = c + d;if (m[q] && !lab[q]) {lab[q] = id;st.push(q);}}}if (n > bestN) {bestN = n;best = id;}}
    const on = (i, j) => i >= 0 && j >= 0 && i < nx && j < ns && lab[j * nx + i] === best;
    // the piece's edge as corner points, walked with the inside on the left; the longest loop
    const next = new Map(), key = (i, j) => i + ',' + j;
    for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) {if (!on(i, j)) continue;
      if (!on(i, j - 1)) next.set(key(i + 1, j), [i, j]);if (!on(i + 1, j)) next.set(key(i + 1, j + 1), [i + 1, j]);
      if (!on(i, j + 1)) next.set(key(i, j + 1), [i + 1, j + 1]);if (!on(i - 1, j)) next.set(key(i, j), [i, j + 1]);}
    let loop = [];const used = new Set();
    for (const k0 of next.keys()) {if (used.has(k0)) continue;const L = [];let k = k0;while (!used.has(k)) {used.add(k);const [i, j] = k.split(',').map(Number);L.push([x0 + i * step, s0 + j * step]);const n2 = next.get(k);if (!n2) break;k = key(n2[0], n2[1]);}if (L.length > loop.length) loop = L;}
    return {poly: simplify([...loop, loop[0]], 7).slice(0, -1).map(R), area: bestN * step * step};
  }
  const parks = places.filter(p => p.k === 'park' || p.k === 'square');
  arenas.forEach((A, ai) => {
    const d = DS.districts.find(q => q.rings.some(r => inPoly(A.post, r)));if (!d) throw new Error('no district for ' + A.name);
    const ring = d.rings.find(r => inPoly(A.post, r)), {poly, area: ar} = clipOutline(ring);
    const inside = parks.filter(p => inPoly([p.x, p.s], poly) && nearestEdge([p.x, p.s], poly) > 25);
    let pick = null;
    const pairs = [];for (let i = 0; i < inside.length; i++) for (let j = i + 1; j < inside.length; j++) pairs.push([inside[i], inside[j], Math.hypot(inside[i].x - inside[j].x, inside[i].s - inside[j].s)]);
    pairs.sort((a, b) => b[2] - a[2]);
    for (const [a, b, dd] of pairs) {const r = handle({op: 'plan', id: 1, from: {x: a.x, s: a.s}, to: {x: b.x, s: b.s}, seed: 1});if (r.ok && r.ride.L >= 1000 && r.ride.L <= 2000) {pick = {a, b, straight: dd, street: r.ride.L};break;}}
    if (!pick) throw new Error('no bases for ' + d.name);
    // red: the base nearer the sign (the small arena's area), blue: the far end
    const [red, blue] = Math.hypot(pick.a.x - A.post[0], pick.a.s - A.post[1]) <= Math.hypot(pick.b.x - A.post[0], pick.b.s - A.post[1]) ? [pick.a, pick.b] : [pick.b, pick.a];
    const far = c => Math.max(...poly.map(p => Math.hypot(p[0] - c.x, p[1] - c.s))), centre = inside.slice().sort((p, q) => far(p) - far(q))[0], rmax = far(centre);
    districtsOut[ai] = {id: d.name.toLowerCase().replace(/[^a-z]+/g, ''), name: d.name, osm: d.id, poly, bases: [R([red.x, red.s]), R([blue.x, blue.s])], baseNames: [red.name, blue.name],
      straight: r1(pick.straight), street: r1(pick.street), centre: R([centre.x, centre.s]), centreName: centre.name, rmax: r1(rmax)};
    console.log(`district ${d.name} (OSM relation ${d.id}): ${poly.length} points, ${(ar / 1e6).toFixed(2)} km² in the game; bases ${red.name} – ${blue.name}: ${r1(pick.straight)} m straight, ${r1(pick.street)} m by the streets; zone centre ${centre.name}, ${r1(rmax)} m to the farthest edge`);
  });
}

const data = {source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API dumps in assets/osm', arenas, districts: districtsOut, heist, places: placeRows};
const out = `/* Generated by tools/make-lobby-games.cjs (issue #257): tag / capture the flag arenas, scavenger hunt places, the heist.
 * ${data.source}. Places: "name|kind|x|s|r" rows (kind: ${Object.entries(KCODE).map(([k, v]) => v + ' ' + k).join(', ')}). */
(function (root) {const data = ${JSON.stringify(data)};if (typeof module === 'object' && module.exports) module.exports = data;else root.LOBBY_GAMES = data;})(typeof window === 'undefined' ? globalThis : window);
`;
fs.writeFileSync(path.join(ROOT, 'lobby-games-data.js'), out);
const kinds = {};for (const p of places) kinds[p.k] = (kinds[p.k] || 0) + 1;
console.log(`lobby-games-data.js: ${out.length} bytes; ${places.length} places ${JSON.stringify(kinds)}; arenas ${arenas.map(a => a.name + ' ' + a.poly.length + ' pts').join(', ')}; checks ${checks.map(c => c.name).join(' + ')}; patrol ${patrol.length} pts`);

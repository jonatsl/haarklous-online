/* Walk-in places in the west of Oslo (issue #219): adds PLACES.west to places-data.js, leaving the list, the churches and
 * the hand-placed rows as they are (so saved visits and every other number keep their place).
 * Input (kept so the rows can be made again without the network):
 *   assets/osm/west-places-osm-2026-12-03.json.gz – OpenStreetMap shops, amenities and churches in the west (Overpass, ODbL 1.0).
 *   west-data.js – the west's tiles (buildings, streets, ground).
 * Run: node tools/make-west-places.cjs [--fetch]   (then python build.py)
 * A west row is a list row (see GamePlaces.decode) with patch 'west', the building's index in its tile as the building key,
 * and the tile's index as a 16th field. The game cuts the room when the tile is decoded (west-world.js, W.placeCuts).
 * The rules: a place whose door, room and street are at least 30 m inside its tile (the ground there is the tile's own, so
 * the floor and the street in front of the door are the same at the start and when the tile is built near you); the door
 * on a wall facing a street, 8 m from other doors; the floor (the highest ground in the room) at most 0.85 m over the street.
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/west-places-osm-2026-12-03.json.gz');
const AGENT = 'haarklous-online/1.0 (game map build)';
const MIRRORS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * 111320];
const BOX = {x0: -11232, s0: -1232, x1: -1600, s1: 4432};
const BBOX = [LAT0 - BOX.s1 / 111320, LON0 + BOX.x0 / KX, LAT0 - BOX.s0 / 111320, LON0 + BOX.x1 / KX].map(v => v.toFixed(5)).join(',');
const KEEP = ['name', 'brand', 'shop', 'amenity', 'leisure', 'sport', 'cuisine', 'opening_hours', 'addr:street', 'addr:housenumber', 'level', 'building', 'religion', 'denomination', 'operator', 'public_transport', 'railway'];

async function overpass(query) {
  for (let round = 0; round < 12; round++) for (const url of MIRRORS) {
    try {
      const r = await fetch(url, {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(180000)});
      const text = await r.text();
      if (r.ok && text.trim().startsWith('{')) return JSON.parse(text).elements;
      console.log(`${new URL(url).host} busy (${r.status})`);
    } catch (e) {console.log(`${new URL(url).host}: ${e.message}`);}
    await new Promise(res => setTimeout(res, 5000));
  }
  throw new Error('Overpass did not answer');
}
async function fetchAsset() {
  const head = `[out:json][timeout:170][bbox:${BBOX}];`;
  const SHOP = 'supermarket|convenience|kiosk|bakery|alcohol|books|sports|outdoor|florist|hardware|doityourself|music|clothes|hairdresser|barber|chemist|pastry|newsagent|beverages|fashion|boutique|second_hand|shoes';
  const AMEN = 'cafe|fast_food|pub|bar|pharmacy|cinema|library|post_office|bank|ice_cream';
  const q = head + `(nwr[shop~"^(${SHOP})$"];nwr[amenity~"^(${AMEN})$"];nwr[amenity=place_of_worship][religion=christian];);out tags center;`;
  const els = await overpass(q);
  const list = els.filter(e => e.tags).map(e => {
    const t = {};for (const k of KEEP) if (e.tags[k] !== undefined) t[k] = e.tags[k];
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    return {t: e.type[0], id: e.id, lat: +lat.toFixed(7), lon: +lon.toFixed(7), tags: t};
  });
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify({source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), bbox: BBOX, list})));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${list.length} shops, amenities and churches`);
}

// The areas the owner named (issue #219), each with the kinds wanted there, in the order they are picked.
const AREAS = [
  {name: 'Majorstuen', c: [-3300, 900], r: 520, want: {clothes: 3, barber: 1, cafe: 2, pub: 1, bakery: 1, books: 1, kiosk: 1, grocery: 1, library: 1, church: 1}},
  {name: 'Frogner', c: [-3350, 1700], r: 520, want: {cafe: 1, grocery: 1, pharmacy: 1, flowers: 1, pub: 1, clothes: 1, barber: 1}},
  {name: 'Vika', c: [-2450, 2550], r: 500, want: {cafe: 1, pub: 1, clothes: 1, kiosk: 1, books: 1, fastfood: 1}},
  {name: 'Skøyen', c: [-5450, 1650], r: 450, want: {grocery: 1, cafe: 1, fastfood: 1, pharmacy: 1, barber: 1}},
  {name: 'Røa', c: [-7383, -1000], r: 450, want: {grocery: 1, cafe: 1, library: 1, pharmacy: 1, monopolet: 1, church: 1}},
  {name: 'Lysaker', c: [-7789, 2450], r: 450, want: {cafe: 1, kiosk: 1, grocery: 1, fastfood: 1}},
  {name: 'Jar', c: [-8830, 1184], r: 400, want: {grocery: 1, cafe: 1, pub: 1, barber: 1, pharmacy: 1}},
  {name: 'Bekkestua', c: [-10407, 2125], r: 450, want: {grocery: 1, cafe: 1, library: 1, clothes: 1, monopolet: 1, barber: 1, books: 1, pub: 1}}];
const CHURCH = {W: 10, D: 14};// a west church is a room in its building (no landmark model): the nave behind the door

function main() {
  globalThis.window = globalThis;
  require(path.join(ROOT, 'west-data.js'));
  const W = window.WEST, WT = require(path.join(ROOT, 'west-tiles.js')), GP = require(path.join(ROOT, 'game-places.js'));
  const MP = require('./make-places.cjs'), P = require(path.join(ROOT, 'places-data.js'));
  const asset = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)).toString('utf-8'));
  const ix = WT.index(W), grids = new Map(), dec = new Map();
  const grid = k => {if (!grids.has(k)) grids.set(k, WT.heights(W.tiles[k], W.step));return grids.get(k);};
  const decoded = k => {if (!dec.has(k)) dec.set(k, WT.decode(W, W.tiles[k]));return dec.get(k);};
  const height = (x, s) => {const k = ix.at(x, s);return k < 0 ? null : WT.heightOn(grid(k), x, s);};
  // The ground as the game builds it near you: the tile's street surface (west-world.js surface(): flat streets, the ground
  // beside them eased back to the terrain model). It can be metres off the terrain model where a street crosses the metro's
  // cut (Bekkestua), so doors and floors are checked against it. (30 m inside the tile: no blending with the next tile.)
  const RS = require(path.join(ROOT, 'road-surface.js')), surfaces = new Map(), MARGIN = 96;
  const near96 = (a, b) => a.x0 <= b.x1 + MARGIN && b.x0 <= a.x1 + MARGIN && a.s0 <= b.s1 + MARGIN && b.s0 <= a.s1 + MARGIN;
  const surfaceOf = k => {
    if (surfaces.has(k)) return surfaces.get(k);
    const t = W.tiles[k], x0 = t.x0 - MARGIN, s0 = t.s0 - MARGIN, x1 = t.x1 + MARGIN, s1 = t.s1 + MARGIN;
    const inBox = r => {for (let i = 0; i < r.p.length; i += 2) if (r.p[i] >= x0 - 30 && r.p[i] <= x1 + 30 && r.p[i + 1] >= s0 - 30 && r.p[i + 1] <= s1 + 30) return true;return false;};
    const near = W.tiles.map((u, j) => j).filter(j => j === k || near96(t, W.tiles[j])), roads = near.flatMap(j => decoded(j).roads).filter(inBox);
    // (with the bridges' decks, issue #219: the ground under a deck is the ground, not the street)
    const bridges = RS.bridgesOf({ways: near.flatMap(j => decoded(j).bridges || []).filter(inBox).map(b => [b.id, b.k, b.n, b.L, b.w, b.p, b.under])});
    const nat = (x, s) => {const h = height(x, s);return h === null ? 0 : h;};
    const G = {id: 1000 + k, name: 'west ' + k, x0, s0, step: W.step, nx: Math.round((x1 - x0) / W.step) + 1, ns: Math.round((s1 - s0) / W.step) + 1, nat: (i, j, x, s) => nat(x, s)};
    const R = RS.create({natural: nat, grids: [G], gridFor: (x, s) => x >= x0 && x <= x1 && s >= s0 && s <= s1 ? G : null, sets: [{roads, owns: (x, s) => ix.at(x, s) >= 0}], easeFrom: 0, bridges});
    surfaces.set(k, R);return R;
  };
  const built = (k, x, s) => surfaceOf(k).height(x, s);
  const boxOf = ring => {let x0 = 1e9, s0 = 1e9, x1 = -1e9, s1 = -1e9;for (const [x, s] of ring) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}return {x0, s0, x1, s1};};
  const ins = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
  const segPt = (p, s) => {const dx = s.b[0] - s.a[0], ds = s.b[1] - s.a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * ds) / L));return [s.a[0] + dx * t, s.a[1] + ds * t];};
  // Buildings and streets of the tiles round the areas.
  const wantTiles = new Set();
  for (const A of AREAS) W.tiles.forEach((t, k) => {const dx = Math.max(t.x0 - A.c[0], 0, A.c[0] - t.x1), ds = Math.max(t.s0 - A.c[1], 0, A.c[1] - t.s1);if (Math.hypot(dx, ds) < A.r + 100) wantTiles.add(k);});
  const B = [], segs = [], SG = 50, cells = new Map(), bcells = new Map();
  const CAR = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'trunk_link', 'service', 'living_street', 'primary_link', 'secondary_link', 'tertiary_link']);
  for (const k of wantTiles) {
    const d = decoded(k);
    d.buildings.forEach((b, i) => {if (b.ring.length >= 3) B.push({k, i, ring: b.ring, h: b.h, kind: b.kind, box: boxOf(b.ring)});});
    for (const r of d.roads) {if (r.p.length < 4 || ['rail', 'tram', 'steps', 'subway', 'light_rail'].includes(r.k)) continue;for (let i = 0; i + 3 < r.p.length; i += 2) segs.push({a: [r.p[i], r.p[i + 1]], b: [r.p[i + 2], r.p[i + 3]], w: r.w || 3, car: CAR.has(r.k), n: r.n || ''});}
  }
  const put = (map, bx, item) => {for (let i = Math.floor(bx.x0 / SG); i <= Math.floor(bx.x1 / SG); i++) for (let j = Math.floor(bx.s0 / SG); j <= Math.floor(bx.s1 / SG); j++) {const key = i + ',' + j;if (!map.has(key)) map.set(key, []);map.get(key).push(item);}};
  for (const s of segs) put(cells, boxOf([s.a, s.b]), s);
  for (const b of B) put(bcells, b.box, b);
  const near = (map, p) => map.get(Math.floor(p[0] / SG) + ',' + Math.floor(p[1] / SG)) || [];
  const nearestRoad = p => {let best = null;for (const s of near(cells, p)) {const q = segPt(p, s), d = Math.hypot(q[0] - p[0], q[1] - p[1]);if (!best || d < best.d) best = {d, s, q};}return best;};
  const onCarriageway = p => near(cells, p).some(s => s.car && Math.hypot(...[0, 1].map(k => segPt(p, s)[k] - p[k])) < s.w / 2 + .3);
  const inAnyBuilding = p => near(bcells, p).some(b => p[0] >= b.box.x0 && p[0] <= b.box.x1 && p[1] >= b.box.s0 && p[1] <= b.box.s1 && ins(p, b.ring));
  // At least 30 m inside the building's own tile (and in it).
  const inside30 = (k, p) => {const t = W.tiles[k];return ix.at(p[0], p[1]) === k && Math.min(p[0] - t.x0, t.x1 - p[0], p[1] - t.s0, t.s1 - p[1]) >= 30;};
  const doors = [];
  const blocked = (x, s) => doors.some(([dx, ds]) => Math.hypot(dx - x, ds - s) < 8);
  function place(e, kind) {
    const [x, s] = local(e.lat, e.lon);
    let b = near(bcells, [x, s]).find(q => x >= q.box.x0 - 1 && x <= q.box.x1 + 1 && s >= q.box.s0 - 1 && s <= q.box.s1 + 1 && ins([x, s], q.ring));
    if (!b) {let best = null;for (const q of B) {if (x < q.box.x0 - 5 || x > q.box.x1 + 5 || s < q.box.s0 - 5 || s > q.box.s1 + 5) continue;for (let i = 0; i < q.ring.length; i++) {const pt = segPt([x, s], {a: q.ring[i], b: q.ring[(i + 1) % q.ring.length]}), d = Math.hypot(pt[0] - x, pt[1] - s);if (d < 4 && (!best || d < best.d)) best = {d, q};}}b = best && best.q;}
    if (!b || b.used || b.h < 3.6) return null;
    const K = GP.KINDS[kind], KW = K.W || CHURCH.W, KD = K.D || CHURCH.D, ring = b.ring, cands = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);if (L < 5) continue;
      const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];let n = [-u[1], u[0]];const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];if (ins([mid[0] + n[0] * .5, mid[1] + n[1] * .5], ring)) n = [-n[0], -n[1]];
      const proj = Math.max(0, Math.min(L, (x - a[0]) * u[0] + (s - a[1]) * u[1])), Wr = Math.min(KW, L - 1.0);if (Wr < 5) continue;
      const c0 = Math.max(Wr / 2 + .5, Math.min(L - Wr / 2 - .5, proj)), t0 = (c0 - Wr / 2) / L, t1 = (c0 + Wr / 2) / L;
      let ok = 0;for (const f of [.2, .5, .8]) {const q = [a[0] + u[0] * L * (t0 + (t1 - t0) * f) + n[0] * 2.5, a[1] + u[1] * L * (t0 + (t1 - t0) * f) + n[1] * 2.5];if (!inAnyBuilding(q)) {const r = nearestRoad(q);if (r && r.d < 14) ok++;}}
      if (ok < 3) continue;
      const pm = [a[0] + u[0] * c0, a[1] + u[1] * c0], road = nearestRoad([pm[0] + n[0] * 2.5, pm[1] + n[1] * 2.5]);
      cands.push({i, a, c, L, u, t0, t1, score: Math.hypot(pm[0] - x, pm[1] - s) + road.d * .5 + (e.tags['addr:street'] && road.s.n === e.tags['addr:street'] ? -6 : 0), street: road.s.n});
    }
    cands.sort((p, q) => p.score - q.score);
    for (const cd of cands.slice(0, 4)) {
      const nt = GP.notchFor(ring, cd.i, cd.t0, cd.t1, KD);if (!nt.ok || nt.depth < (kind === 'church' ? 9 : 5)) continue;
      const rec = {edge: [cd.a, cd.c], t: [cd.t0, cd.t1], depth: nt.depth, doorA: 0}, cu = GP.cut(ring, rec);if (!cu) continue;
      const F = cu.frame, at = GP.frameAt(F);
      let maxH = -1e9, bad = false;
      for (let ii = 0; ii <= 6; ii++) for (let jj = 0; jj <= 6; jj++) {const q = at(F.W * ii / 6, F.D * jj / 6), h = inside30(b.k, q) ? built(b.k, q[0], q[1]) : null;if (h === null || !Number.isFinite(h)) bad = true;else maxH = Math.max(maxH, h);}
      if (bad) continue;
      const tryA = [];for (let q = 1.6; q <= F.W - 1.6; q += .5) tryA.push(q);
      const want = (x - F.o[0]) * F.u[0] + (s - F.o[1]) * F.u[1];tryA.sort((p, q) => Math.abs(p - want) - Math.abs(q - want));
      for (const aD of tryA) {
        const out = at(aD, -1.5), out2 = at(aD, -3), far = at(aD, -8), hOut = inside30(b.k, out) ? built(b.k, out[0], out[1]) : null;
        if (hOut === null || maxH + .05 - hOut > .85 || hOut - maxH > .3 || !inside30(b.k, far) || inAnyBuilding(out) || inAnyBuilding(out2) || onCarriageway(out) || blocked(out[0], out[1])) continue;
        const Ld = cd.L, ud = cd.u, p0 = [cd.a[0] + ud[0] * Ld * cd.t0, cd.a[1] + ud[1] * Ld * cd.t0], door = at(aD, 0);
        rec.doorA = (door[0] - p0[0]) * ud[0] + (door[1] - p0[1]) * ud[1];
        return {b, rec, door: out, street: cd.street, depth: nt.depth};
      }
    }
    return null;
  }
  const kindOf = t => t.amenity === 'place_of_worship' ? (/kirke|kapell/i.test(t.name || '') ? 'church' : null) : MP.kindOf(t);
  const all = asset.list.map(e => {
    const k = kindOf(e.tags);if (!k || !e.tags.name) return null;if (e.tags.level && !/^0(;|$)/.test(e.tags.level)) return null;
    const [x, s] = local(e.lat, e.lon);return {e, kind: k, x, s};
  }).filter(Boolean);
  const rows = [], counts = {};
  for (const A of AREAS) {
    const got = {};
    for (const [kind, n] of Object.entries(A.want)) {
      const cs = all.filter(c => c.kind === kind && !c.taken && Math.hypot(c.x - A.c[0], c.s - A.c[1]) < A.r).sort((p, q) => Math.hypot(p.x - A.c[0], p.s - A.c[1]) - Math.hypot(q.x - A.c[0], q.s - A.c[1]));
      for (const c of cs) {
        if ((got[kind] || 0) >= n) break;
        const r = place(c.e, kind);if (!r) continue;
        c.taken = true;r.b.used = true;doors.push(r.door);got[kind] = (got[kind] || 0) + 1;counts[kind] = (counts[kind] || 0) + 1;
        const t = c.e.tags, sub = kind === 'fastfood' ? (/kebab|pizza|burger|sushi|thai|chinese|asian|indian/.exec(t.cuisine || t.name.toLowerCase()) || [''])[0] : '';
        const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, ed = r.rec.edge;
        let id = `${kind}-${c.e.t}${c.e.id}`;while (rows.some(q => q[0] === id)) id += 'x';
        rows.push([id, c.e.t + c.e.id, kind, sub, MP.gameName(t.name, r.street || A.name).replace(/\b(\S+) \1\b/g, '$1'), 'west', r.b.i, [r2(ed[0][0]), r2(ed[0][1]), r2(ed[1][0]), r2(ed[1][1])], r3(r.rec.t[0]), r3(r.rec.t[1]), r.depth, r2(r.rec.doorA),
          t.opening_hours || '', t['addr:street'] ? `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim() : r.street, A.name, r.b.k]);
      }
    }
    console.log(A.name, got);
  }
  // Write: places-data.js with the same list, churches and extra, and the west rows after them.
  const src = fs.readFileSync(path.join(ROOT, 'places-data.js'), 'utf-8'), head = src.slice(0, src.indexOf('(function'));
  const body = JSON.stringify({source: P.source, list: P.list, churches: P.churches, extra: P.extra, westSource: asset.source, west: rows});
  fs.writeFileSync(path.join(ROOT, 'places-data.js'), head + `(function (root) {const data = ${body};if (typeof module === 'object' && module.exports) module.exports = data;else root.PLACES = data;})(typeof window === 'undefined' ? globalThis : window);\n`);
  console.log(`places-data.js: ${rows.length} places in the west`, counts);
}
module.exports = {ASSET, main};
if (require.main === module) {
  (async () => {
    if (process.argv.includes('--fetch') || !fs.existsSync(ASSET)) await fetchAsset();
    main();
  })().catch(e => {console.error(e);process.exit(1);});
}

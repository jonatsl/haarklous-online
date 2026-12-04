/* Makes west-parking-data.js (issue #219): the parked vehicles of the west of Oslo (west-data.js, issue #192), planned by
 * game-parking.js like the rest of the city's (tools/make-parking.cjs), from the west's own map and what OpenStreetMap says about
 * parking there.
 * Input (kept in assets/ so the file can be made again without the network):
 *   assets/osm/west-parking-osm.json.gz – Overpass extract of the west's box: streets with parking or one-way tags, car parks,
 *     bicycle / motorcycle parking, taxi ranks, bus and tram stops, crossings, entrances and gates (`--fetch` gets it again).
 *   the west's tiles (west-data.js: roads, buildings, areas, sea, trees).
 * Run: node tools/make-west-parking.cjs [--fetch]   (then python build.py). Data (c) OpenStreetMap contributors, ODbL 1.0.
 * The game gives these vehicles the numbers after every older vehicle (9232 and on), in the order of this file: run it again only
 * when the west's map changes (tests/west-traffic.test.cjs checks that the stored plan is the one the map gives).
 * Density: GameParking fills every street of 50 km² of villa suburbs; the plan is thinned with a seeded keep chance that is
 * high in the inner city (Majorstuen, Frogner, Bislett, Vika) and round the local centres (Skøyen, Lysaker, Jar, Bekkestua, Røa)
 * and low in between, so the west has about 3,000 motor vehicles. Car parks keep more of theirs.
 * Output: west-parking-data.js, window.WEST_PARKING = {source, cars, small} (GameParking.pack; also module.exports).
 */
// More regions (issue #245): `--region north` / `--region east` plan the parked vehicles of north-data.js / east-data.js the same
// way (their own extract assets/osm/<region>-parking-osm.json.gz, their own busy centres and seed) into <region>-parking-data.js
// (window.MAP_PARKING_<REGION>). The game numbers them after the west's and the driver jobs' pool (12,606 and on), the north's first. The west's plan is
// made on the west's own tiles as before (MapRegions.westOnly), so its numbers do not move.
// `--region fill` (issue #245, the fjord fill): the west's pieces that were empty until 4 Dec 2026 (assets/osm/west-fill-boxes.json:
// Fornebu's north, Lysakerfjorden, Bygdøy) got their streets and buildings then. Their vehicles are planned like the west's (the
// west's extract and seed) but kept only inside those pieces and not on a place the west's plan already has, and written to
// fill-parking-data.js (MAP_PARKING_FILL): numbered after every region's (MapRegions.PARKING), so no number moves.
// Since then the west's own plan is frozen (frozenWest): `node tools/make-west-parking.cjs` keeps west-parking-data.js and only
// moves a vehicle that a new building or water covers (3 on 4 Dec 2026), so the west's numbers stay as they are.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const REGION = (() => {const i = process.argv.indexOf('--region');return i < 0 ? 'west' : process.argv[i + 1];})();
const ASSET = path.join(ROOT, `assets/osm/${REGION === 'fill' ? 'west' : REGION}-parking-osm.json.gz`);
const AGENT = 'haarklous-online/1.0 (game map build)';
const MP = require('./make-parking.cjs');
const {LAT0, LON0} = MP, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [Math.round((lon - LON0) * KX * 10) / 10, Math.round(-(lat - LAT0) * 111320 * 10) / 10];
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];

// The west's box (west-data.js x -11200..-800, s -1200..4400) plus 60 m, fetched in four strips (a region: its box + 60 m).
let BOX = {x0: -11260, s0: -1260, x1: -740, s1: 4460};
const bboxOf = (x0, s0, x1, s1) => [LAT0 - s1 / 111320, LON0 + x0 / KX, LAT0 - s0 / 111320, LON0 + x1 / KX].map(v => v.toFixed(5)).join(',');
async function overpass(query) {
  for (let n = 0; n < 12; n++) {
    const list = REGION === 'west' ? SERVERS : ['https://overpass.openstreetmap.fr/api/interpreter', ...SERVERS];// (the one that answered in Dec 2026, issue #245)
    const url = list[n % list.length];
    try {
      const r = await fetch(url, {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query)});
      const text = await r.text();
      if (r.ok && text.trim().startsWith('{')) return JSON.parse(text).elements;
      console.log(`${url}: busy (${r.status})`);
    } catch (e) {console.log(`${url}: ${e.message}`);}
    await new Promise(res => setTimeout(res, REGION === 'west' ? 8000 : Math.min(240000, 20000 * 2 ** Math.floor(n / 4))));
  }
  throw new Error('Overpass did not answer');
}
async function fetchAsset() {
  const CAR = 'residential|tertiary|tertiary_link|secondary|secondary_link|primary|primary_link|unclassified|living_street|trunk|service';
  const seen = new Set(), ways = [], areas = [], nodes = [];
  const slim = e => {const o = {type: e.type, id: e.id, tags: {}};for (const [k, v] of Object.entries(e.tags || {})) if (MP.KEEP.test(k)) o.tags[k] = v;if (e.geometry) o.geometry = e.geometry.map(g => [+g.lat.toFixed(7), +g.lon.toFixed(7)]);if (e.lat !== undefined) o.at = [+e.lat.toFixed(7), +e.lon.toFixed(7)];return o;};
  const add = (list, els) => {for (const e of els) {const k = e.type + e.id;if (seen.has(k)) continue;seen.add(k);list.push(slim(e));}};
  const n = REGION === 'west' ? 4 : Math.ceil((BOX.x1 - BOX.x0) / 1800), w = (BOX.x1 - BOX.x0) / n;
  for (let i = 0; i < n; i++) {
    const head = `[out:json][timeout:170][bbox:${bboxOf(BOX.x0 + i * w, BOX.s0, BOX.x0 + (i + 1) * w, BOX.s1)}];`;
    add(ways, await overpass(head + `(way[highway~"^(${CAR})$"][~"^parking"~"."];way[highway~"^(${CAR})$"][oneway];way[highway~"^(${CAR})$"][junction=roundabout];);out tags geom;`));
    add(areas, await overpass(head + 'way[amenity~"^(parking|bicycle_parking|motorcycle_parking|taxi)$"];out tags geom;'));
    add(nodes, await overpass(head + '(node[highway~"^(bus_stop|crossing)$"];node[public_transport=platform];node[railway~"^(tram_stop|crossing|level_crossing|tram_crossing)$"];node[entrance];node[barrier~"^(gate|lift_gate|swing_gate|sliding_gate)$"];node[amenity~"^(taxi|bicycle_parking|motorcycle_parking|charging_station|parking_entrance)$"];);out;'));
    console.log(`strip ${i + 1} / ${n}: ${ways.length} ways, ${areas.length} areas, ${nodes.length} nodes`);
  }
  const out = {source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), box: BOX, ways, areas, nodes};
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify(out)));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}`);
}

// ---------- The west's map (or a region's: its tiles, walkable as in the game with every region joined) ----------
function westMap(region = REGION) {
  globalThis.window = globalThis;if (!window.DISTRICTS) window.DISTRICTS = [];
  for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'holmenkollen-data.js', 'west-data.js']) require(path.join(ROOT, f));
  const MR = require(path.join(ROOT, 'map-regions.js'));
  for (const n of MR.NAMES) {const f = path.join(ROOT, n.toLowerCase() + '-data.js');if (fs.existsSync(f)) require(f);}
  MR.joinAll(window);
  const District = require(path.join(ROOT, 'district.js')), WT = require(path.join(ROOT, 'west-tiles.js')), WW = require(path.join(ROOT, 'west-world.js'));
  const D = window.SURROUNDINGS, Ds = window.DISTRICTS.map(d => District.decode(d)), half = D.terrain.half;
  const others = (x, s) => (Math.abs(x) <= half && Math.abs(s) <= half) || Ds.some(d => District.covers(d, x, s));
  if (region === 'west' || region === 'fill') {
    const W = MR.westOnly(window.WEST);
    const tiles = W.tiles.map(t => {const d = WT.decode(W, t);d.trees = d.trees.concat(WT.seedTrees(d));return d;});
    return {W, WT, tiles, play: WW.playBoxes(W, others, WT).map(b => b.play)};
  }
  const W = window.WEST, R = (W.regions || []).find(q => q.name === region);if (!R) throw new Error('no map region ' + region + ' (run tools/make-west.py --region ' + region + ')');
  const ks = [];for (let k = R.from; k < R.to; k++) ks.push(k);
  const tiles = ks.map(k => {const d = WT.decode(W, W.tiles[k]);d.trees = d.trees.concat(WT.seedTrees(d));return d;}), boxes = WW.playBoxes(W, others, WT);
  return {W, WT, tiles, ks, play: ks.map(k => boxes[k].play)};
}

// ---------- What OpenStreetMap says (the same reading as make-parking.cjs's osmData) ----------
function osmData(map) {
  if (!fs.existsSync(ASSET)) return {source: 'no parking extract', ways: [], lots: [], stops: [], crossings: [], entrances: [], gates: [], charging: [], bikes: [], motos: [], taxis: []};
  const asset = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)).toString('utf-8'));
  const flat = g => g.flatMap(([lat, lon]) => local(lat, lon));
  const G = 40, grid = new Map();
  for (const d of map.tiles) for (const r of d.roads) {
    if (!MP.STREETS.test(r.k) && r.k !== 'service') continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const a = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]];
      for (let gi = Math.floor((Math.min(a[0], a[2]) - 20) / G); gi <= Math.floor((Math.max(a[0], a[2]) + 20) / G); gi++) for (let gj = Math.floor((Math.min(a[1], a[3]) - 20) / G); gj <= Math.floor((Math.max(a[1], a[3]) + 20) / G); gj++) {const k = gi + ',' + gj;if (!grid.has(k)) grid.set(k, []);grid.get(k).push(a);}
    }
  }
  const segDist = (x, s, a) => {const dx = a[2] - a[0], ds = a[3] - a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (s - a[1]) * ds) / L));return Math.hypot(x - a[0] - dx * t, s - a[1] - ds * t);};
  const byStreet = (x, s, d = 15) => (grid.get(Math.floor(x / G) + ',' + Math.floor(s / G)) || []).some(a => segDist(x, s, a) < d);
  const ways = [];
  for (const e of asset.ways) {
    if (!e.geometry || e.geometry.length < 2 || !MP.STREETS.test(e.tags.highway)) continue;
    const t = e.tags, o = t.oneway === 'yes' || t.oneway === '1' || t.junction === 'roundabout' ? 1 : t.oneway === '-1' ? -1 : 0, l = MP.side(t, 'left'), r = MP.side(t, 'right');
    if (l < 0 && r < 0 && !o) continue;
    ways.push({p: MP.simplify(flat(e.geometry), .4), l, r, o});
  }
  const centre = g => {let x = 0, s = 0;for (const [a, b] of g) {const [px, ps] = local(a, b);x += px / g.length;s += ps / g.length;}return [Math.round(x * 10) / 10, Math.round(s * 10) / 10];};
  const cap = t => Math.max(0, Math.min(400, parseInt(t.capacity, 10) || 0));
  const lots = [], bikes = [], motos = [], taxis = [];
  for (const e of asset.areas) {
    if (!e.geometry || e.geometry.length < 4) continue;const t = e.tags, a = t.amenity;
    if (a === 'parking') {const k = t.parking || 'surface';if (/^(surface|lane|street_side)$/.test(k) && !/^(private|no)$/.test(t.access || '')) lots.push({p: MP.simplify(flat(e.geometry.slice(0, -1)), .25), k, c: cap(t)});}
    else (a === 'bicycle_parking' ? bikes : a === 'motorcycle_parking' ? motos : taxis).push(...centre(e.geometry), cap(t));
  }
  const pts = {stops: [], crossings: [], entrances: [], gates: [], charging: []};
  for (const e of asset.nodes) {
    const t = e.tags, p = local(...e.at), a = t.amenity;
    if (!a && !byStreet(...p)) continue;
    if (t.highway === 'bus_stop' || t.public_transport === 'platform' || t.railway === 'tram_stop') pts.stops.push(...p);
    else if (t.highway === 'crossing' || /crossing/.test(t.railway || '')) pts.crossings.push(...p);
    else if (t.entrance) pts.entrances.push(...p);
    else if (t.barrier) pts.gates.push(...p);
    else if (a === 'charging_station') pts.charging.push(...p);
    else if (a === 'bicycle_parking') bikes.push(...p, cap(t));
    else if (a === 'motorcycle_parking') motos.push(...p, cap(t));
    else if (a === 'taxi') taxis.push(...p, cap(t));
  }
  return {source: asset.source, ways, lots, ...pts, bikes, motos, taxis};
}

// ---------- Where the west is busy ----------
// [x, s, radius m, keep chance at the middle]: the inner city and the local centres (local metres, x east, s south of Haarklous plass).
const HOT = [
  [-2300, 1300, 1500, .62],// Bislett, St. Hanshaugen, Homansbyen, Frogner's east
  [-3000, 1900, 1200, .6],// Frogner, Uranienborg
  [-3200, 750, 700, .62],// Majorstuen, Bogstadveien
  [-2500, 2550, 650, .5],// Vika, Aker Brygge, the palace
  [-4000, 2200, 600, .4],// Frognerkilen, Skillebekk
  [-5450, 1600, 520, .55],// Skøyen
  [-4450, 450, 450, .35],// Borgen, Volvat
  [-5150, -100, 380, .4],// Smestad
  [-7050, 2300, 520, .55],// Lysaker
  [-7350, -1100, 420, .45],// Røa
  [-8850, 1150, 450, .5],// Jar
  [-10450, 2130, 520, .6],// Bekkestua
  [-6400, 1500, 420, .3],// Ullern, Hoff
  [-9400, -350, 350, .35]// Østerås
];
// The new regions' busy places (issue #245).
const HOT_REGIONS = {
  north: [
    [-2450, -3450, 260, .7],// Sognsvann's car park
    [-5300, -4720, 260, .6],// Frognerseteren
    [-6000, -5450, 300, .5],// Tryvann, the winter park
    [-7300, -1750, 420, .4],// Voksen, Røa's north
    [-7750, -3050, 300, .45],// Bogstad
    [-2330, -3050, 450, .4],// Kringsjå
    [-1900, -2400, 450, .4],// Nordberg, Korsvoll
    [-1150, -1700, 420, .45],// Tåsen
    [-3600, -1650, 400, .35],// Vettakollen's foot, Slemdal
    [-8900, -1450, 420, .4]// Eiksmarka
  ],
  east: [
    [3444, -508, 380, .5],// Linderud senter
    [3919, -905, 360, .45],// Veitvet
    [2812, -1257, 380, .4],// Tonsenhagen, Årvoll's east
    [5036, -2045, 380, .4],// Kalbakken
    [4615, -1669, 320, .35],// Rødtvet
    [5320, -2438, 380, .35],// Ammerud
    [3970, -2179, 320, .3],// Sandås
    [3404, 848, 520, .45],// Alnabru (the lorry terminals)
    [4342, 1591, 420, .45],// Haugerud
    [4939, 1027, 360, .35],// Trosterud
    [2188, 3000, 450, .55],// Bryn, Helsfyr's east
    [2315, 2428, 380, .45],// Teisen
    [3657, 2491, 420, .55],// Tveita senter
    [3304, 3251, 380, .4],// Godlia
    [2406, 3395, 320, .4],// Høyenhall
    [2013, 4275, 380, .55],// Manglerud senter
    [1565, 4534, 380, .5],// Ryen
    [3523, 4833, 400, .45],// Oppsal
    [4059, 5213, 360, .35],// Ulsrud
    [1362, 5455, 320, .35],// Brattlikollen
    [723, 4440, 320, .35],// Simensbråten
    [-156, 4489, 380, .4],// Ekeberg
    [-150, 4830, 320, .45]// Ekebergsletta
  ],
  // (the west's filled fjord pieces and the fjord region, part 3)
  fill: [
    [-8590, 3710, 380, .55],// Telenor Arena, Fornebu's north
    [-8541, 4331, 360, .55],// Fornebu S
    [-8179, 4442, 360, .45],// Fornebu's offices
    [-4308, 3707, 260, .55],// Bygdøynes: the Fram and Kon-Tiki museums
    [-5139, 3300, 300, .5]// Folkemuseet, the Viking ship museum
  ],
  fjord: [
    [-8541, 4331, 360, .55],// Fornebu S
    [-8904, 4700, 500, .35],// the old runway: Nansenparken
    [-9294, 5834, 420, .3],// Snarøya
    [-5658, 4498, 260, .6]// Huk's beaches
  ]
};
const BASE = .035;// everywhere else (villa streets)
function keepChance(x, s, lot) {
  let p = BASE;for (const [hx, hs, r, k] of REGION === 'west' ? HOT : REGION === 'fill' ? [...HOT, ...HOT_REGIONS.fill] : HOT_REGIONS[REGION]) {const d2 = ((x - hx) ** 2 + (s - hs) ** 2) / (r * r);if (d2 < 9) p = Math.max(p, k * Math.exp(-d2));}
  return lot ? Math.min(1, p * 1.2 + .03) : p * .6;
}
// Seeded (the same on every computer): a hash of the place.
const hash = (x, s, k) => {let h = (Math.round(x * 10) * 73856093) ^ (Math.round(s * 10) * 19349663) ^ (k * 83492791);h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);h ^= h >>> 15;return (h >>> 0) / 4294967296;};
function thin(list, small) {return list.filter(c => hash(c.x, c.s, small ? 7 : 3) < keepChance(c.x, c.s, c.where === 'lot' || c.where === 'rank') * (small ? 1.6 : 1));}

function planArgs(map, osm) {
  const roads = map.tiles.flatMap(d => d.roads), buildings = map.tiles.flatMap(d => d.buildings.map(b => b.ring.flat()));
  const water = [...map.tiles.flatMap(d => d.areas.filter(a => a.k === 'water').map(a => a.o)), ...map.tiles.flatMap(d => d.sea)];
  const points = [];for (const d of map.tiles) for (const t of d.trees) points.push(t.x, t.s);
  // Car parks: OpenStreetMap's public surface ones (the extract); without the extract the west map's parking areas.
  if (!osm.lots.length) osm.lots = map.tiles.flatMap(d => d.areas.filter(a => a.k === 'parking').map(a => ({p: a.o, k: 'surface', c: 0})));
  return {roads, osm, water, rects: map.play, buildings, points, clear: [], seed: {west: 219, fill: 219, north: 245, east: 246, fjord: 247}[REGION], margin: 4};
}
// The west's plan is frozen since the fjord fill (issue #245, 4 Dec 2026): its vehicles keep their numbers (a new plan of the
// filled map would number them all again). A stored vehicle that a new building or water now covers moves to the nearest
// free spot of today's plan (same number, type and colour; a spot planned for the same type first).
function frozenWest(GP, raw, args) {
  const WP = require(path.join(ROOT, 'west-parking-data.js')), cars = GP.unpack(WP.cars), small = GP.unpack(WP.small), all = [...cars, ...small];
  const inFlat = (x, s, o) => {let r = false;for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) if ((o[i + 1] > s) !== (o[j + 1] > s) && x < (o[j] - o[i]) * (s - o[i + 1]) / (o[j + 1] - o[i + 1]) + o[i]) r = !r;return r;};
  const blocked = c => {
    const T = GP.TYPES[c.type], b = GP.box(c.x, c.s, c.heading, T.L, T.W), pts = [c.x, c.s, ...b.corners.slice(0, 8)];
    for (const o of args.buildings) if (Math.abs(o[0] - c.x) < 300 && Math.abs(o[1] - c.s) < 300) for (let i = 0; i < pts.length; i += 2) if (inFlat(pts[i], pts[i + 1], o)) return true;
    return args.water.some(o => inFlat(c.x, c.s, o));
  };
  const free = (c, me) => !all.some(h => h !== me && Math.abs(h.x - c.x) < 6 && Math.abs(h.s - c.s) < 6);
  let moved = 0;
  for (const c of all) {
    if (!blocked(c)) continue;
    const cand = (c.type === 'bicycle' || c.type === 'moped' ? raw.small : raw.cars).filter(o => Math.abs(o.x - c.x) < 400 && Math.abs(o.s - c.s) < 400 && free(o, c) && !blocked({...o, type: c.type}))
      .sort((a, b) => Math.hypot(a.x - c.x, a.s - c.s) + (a.type !== c.type) * 30 - Math.hypot(b.x - c.x, b.s - c.s) - (b.type !== c.type) * 30)[0];
    if (!cand) throw new Error(`no free spot near the ${c.type} at ${c.x}, ${c.s}`);
    Object.assign(c, {x: cand.x, s: cand.s, heading: cand.heading, where: cand.where});moved++;
  }
  return {cars, small, moved};
}
function make() {
  const GP = require(path.join(ROOT, 'game-parking.js')), map = westMap(), osm = osmData(map), t0 = Date.now(), args = planArgs(map, osm), raw = GP.plan(args);
  if (REGION === 'west') {const f = frozenWest(GP, raw, args);return {plan: {cars: f.cars, small: f.small}, raw, osm, ms: Date.now() - t0, GP, moved: f.moved};}
  if (REGION === 'fill') {// (only in the filled pieces, and not where the west's plan already has a vehicle)
    const boxes = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/osm/west-fill-boxes.json'), 'utf-8')).boxes;
    const WP = require(path.join(ROOT, 'west-parking-data.js')), GPk = require(path.join(ROOT, 'game-parking.js')), had = [...GPk.unpack(WP.cars), ...GPk.unpack(WP.small)];
    const inside = c => boxes.some(b => c.x >= b[0] && c.x < b[2] && c.s >= b[1] && c.s < b[3]), free = c => !had.some(h => Math.abs(h.x - c.x) < 6 && Math.abs(h.s - c.s) < 6);
    raw.cars = raw.cars.filter(c => inside(c) && free(c));raw.small = raw.small.filter(c => inside(c) && free(c));
  } else if (REGION !== 'west') {// (a region's vehicles only on its own tiles: the play boxes reach into the west's seams)
    const ix = map.WT.index(map.W), mine = new Set(map.ks), own = c => mine.has(ix.at(c.x, c.s));raw.cars = raw.cars.filter(own);raw.small = raw.small.filter(own);
  }
  const plan = {cars: thin(raw.cars, false), small: thin(raw.small, true)};
  return {plan, raw, osm, ms: Date.now() - t0, GP};
}
function build() {
  const {plan, raw, osm, ms, GP, moved} = make();
  const out = {source: osm.source, cars: GP.pack(plan.cars), small: GP.pack(plan.small)};
  const js = `/* The parked vehicles of the west of Oslo (issue #219): made by tools/make-west-parking.cjs with game-parking.js from west-data.js and ${osm.source}. Data (c) OpenStreetMap contributors, ODbL 1.0.
 * Frozen since the fjord fill (issue #245, 4 Dec 2026): the vehicles keep their numbers; one that a new building or water covers is moved.
 * Per vehicle four integers (GameParking.unpack): x and s change from the one before (dm), heading (mrad), (type × 16 + colour) × 4 + where. */
(function (d) {if (typeof module === 'object' && module.exports) module.exports = d;else window.WEST_PARKING = d;})(${JSON.stringify(out)});
`;
  if (REGION !== 'west') {
    const R = REGION.toUpperCase(), what = REGION === 'fill' ? "the west's fjord pieces filled in on 4 Dec 2026" : `the ${REGION} region`, from = REGION === 'fill' ? 'west-data.js' : REGION + '-data.js';
    const rjs = `/* The parked vehicles of ${what} (issue #245): made by tools/make-west-parking.cjs --region ${REGION} with game-parking.js from ${from} and ${osm.source}. Data (c) OpenStreetMap contributors, ODbL 1.0.
 * The game numbers them after the west's and the driver jobs' pool (12,606 and on), in the order of MapRegions.PARKING (the north's, the east's, the fjord's, the fill's). Per vehicle four integers (GameParking.unpack). */
(function (d) {if (typeof module === 'object' && module.exports) module.exports = d;else window.MAP_PARKING_${R} = d;})(${JSON.stringify(out)});
`;
    fs.writeFileSync(path.join(ROOT, REGION + '-parking-data.js'), rjs);
    console.log(`Wrote ${REGION}-parking-data.js (${(rjs.length / 1024).toFixed(0)} KB): ${plan.cars.length} motor vehicles of ${raw.cars.length} planned, ${plan.small.length} bicycles and mopeds of ${raw.small.length}`);
    return;
  }
  fs.writeFileSync(path.join(ROOT, 'west-parking-data.js'), js);
  const by = {};for (const c of plan.cars) by[c.where] = (by[c.where] || 0) + 1;
  const types = {};for (const c of [...plan.cars, ...plan.small]) types[c.type] = (types[c.type] || 0) + 1;
  console.log(`Wrote west-parking-data.js (${(js.length / 1024).toFixed(0)} KB) in ${ms} ms: the frozen plan, ${moved} vehicles moved off new buildings or water; ${plan.cars.length} motor vehicles (today's map plans ${raw.cars.length}) (${Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ')}), ${plan.small.length} bicycles and mopeds of ${raw.small.length}; ${JSON.stringify(types)}; from ${osm.ways.length} tagged streets, ${osm.lots.length} car parks, ${osm.stops.length / 2} stops, ${osm.bikes.length / 3} bike parkings`);
}
module.exports = {make, westMap, keepChance, HOT, HOT_REGIONS};
if (require.main === module) (async () => {
  if (REGION === 'fill' && process.argv.includes('--fetch')) throw new Error("--region fill uses the west's parking extract: fetch with the west");
  if (REGION !== 'west' && REGION !== 'fill') {const map = westMap();const xs = map.tiles.flatMap(d => [d.x0, d.x1]), ss = map.tiles.flatMap(d => [d.s0, d.s1]);BOX = {x0: Math.min(...xs) - 60, s0: Math.min(...ss) - 60, x1: Math.max(...xs) + 60, s1: Math.max(...ss) + 60};}
  if (process.argv.includes('--fetch')) await fetchAsset();build();
})();

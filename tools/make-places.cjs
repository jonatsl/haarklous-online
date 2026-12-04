/* Makes places-data.js (issue #200: walk into many more stores and buildings, at their real places).
 * Input (kept so the file can be made again without the network):
 *   assets/osm/places-osm-2026-12-03.json.gz – OpenStreetMap shops and amenities in the map (Overpass, ODbL 1.0):
 *   name, brand, address, opening hours, the point (or the centre of a mapped outline).
 *   The world's buildings and streets: surroundings-data.js and every district patch (*-data.js).
 * Run: node tools/make-places.cjs [--fetch]   (then python build.py)
 * For each place: the building it is in (patch id 'w<osm id>' or the old square's index), the wall that faces a street
 * (its two corners), the part of the wall the room takes, the room's depth, and where the door goes. The rules are in
 * pick() below; the game cuts the room with GamePlaces.prepare (game-places.js) and the test is tests/places.test.cjs.
 * Local map coordinates: x east, s south, metres from Haarklous plass (59.936404 N, 10.776657 E).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/places-osm-2026-12-03.json.gz');
const AGENT = 'haarklous-online/1.0 (game map build)';
const BBOX = '59.90038,10.74438,59.94368,10.81808';// the old square and every district patch (local x -1800…2310, s -810…4010)
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * 111320];
const KEEP = ['name', 'brand', 'shop', 'amenity', 'leisure', 'sport', 'cuisine', 'opening_hours', 'addr:street', 'addr:housenumber', 'level', 'building', 'religion', 'denomination', 'operator'];

async function overpass(query) {
  for (let wait = 5; wait < 400; wait *= 2) {
    try {
      const r = await fetch('https://overpass-api.de/api/interpreter', {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query)});
      const text = await r.text();
      if (r.ok && text.trim().startsWith('{')) return JSON.parse(text).elements;
      console.log(`Overpass busy (${r.status}), retrying in ${wait} s`);
    } catch (e) {console.log(`Overpass: ${e.message}, retrying in ${wait} s`);}
    await new Promise(res => setTimeout(res, wait * 1000));
  }
  throw new Error('Overpass did not answer');
}
async function fetchAsset() {
  const head = `[out:json][timeout:170][bbox:${BBOX}];`;
  const SHOP = 'supermarket|convenience|kiosk|bakery|alcohol|books|sports|outdoor|florist|hardware|doityourself|music|clothes|hairdresser|barber|chemist|pastry|newsagent|beverages|fashion|boutique|second_hand|shoes';
  const AMEN = 'cafe|fast_food|pub|bar|pharmacy|cinema|library|post_office|bank|townhall|ice_cream|parcel_locker';
  const q = head + `(nwr[shop~"^(${SHOP})$"];nwr[amenity~"^(${AMEN})$"];nwr[leisure=sports_centre][sport=swimming];nwr[leisure=water_park];nwr[amenity=place_of_worship][religion=christian];);out tags center;`;
  const els = await overpass(q);
  const list = els.filter(e => e.tags).map(e => {
    const t = {};for (const k of KEEP) if (e.tags[k] !== undefined) t[k] = e.tags[k];
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    return {t: e.type[0], id: e.id, lat: +lat.toFixed(7), lon: +lon.toFixed(7), tags: t};
  });
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify({source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), bbox: BBOX, list})));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${list.length} shops and amenities`);
}

// ---------- The world as game-main has it before Surroundings.create (every other room already cut) ----------
const PATCHES = ['gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js'];
function load() {
  globalThis.window = globalThis;
  const req = f => require(path.join(ROOT, f));
  req('surroundings-data.js');
  // Patches are pushed onto window.DISTRICTS once per process (a second require is cached).
  for (const f of PATCHES) if (fs.existsSync(path.join(ROOT, f))) req(f);
  for (const f of fs.readdirSync(ROOT).filter(f => /-data\.js$/.test(f) && !PATCHES.includes(f))) {
    const head = fs.readFileSync(path.join(ROOT, f), 'utf-8').slice(0, 300);if (/make-district\.py/.test(head)) req(f);// a patch made later (the west of Oslo …)
  }
  const District = req('district.js');window.District = District;
  for (const f of ['climbing-data.js', 'climbing-gyms-data.js']) req(f);
  const M = {};for (const f of ['game-shops.js', 'game-climbing.js', 'game-minigolf.js', 'game-library.js', 'game-rathkes.js', 'game-construction-city.js', 'transit-timetable.js', 'transit-stations.js', 'game-transit.js', 'game-police.js', 'game-oslo-s.js', 'underground-layout.js', 'game-underground.js', 'game-kayak.js', 'game-places.js']) {try {M[f] = req(f);} catch (e) {M[f] = null;}}
  const g = (f, n) => window[n] || M[f];
  const D = window.SURROUNDINGS, DS = window.DISTRICTS.map(d => District.decode(d));
  const before = new Map();for (const d of DS) for (const b of d.buildings) before.set(b.id, JSON.stringify(b.ring));
  const run = f => {try {f();} catch (e) {console.log('prepare step failed:', e.message);}};
  run(() => g('game-shops.js', 'GameShops').applyDistrictNotches(DS));
  run(() => g('game-minigolf.js', 'GameMinigolf').prepare(DS, req('minigolf-data.js')));
  run(() => g('game-library.js', 'GameLibrary').prepare(DS));
  run(() => g('game-rathkes.js', 'GameRathkes').prepare(DS, District.height));
  run(() => g('game-climbing.js', 'GameClimbing').prepare(DS, window.KLATREVERKET, D.ground, District.flatten));
  run(() => g('game-climbing.js', 'GameClimbing').prepareHalls(DS, window.CLIMBING_GYMS, District));
  run(() => g('game-construction-city.js', 'GameConstructionCity').prepare(DS, req('construction-city-data.js')));
  const TRANSIT = req('transit-data.js');
  run(() => g('game-transit.js', 'GameTransit').prepare(DS, TRANSIT, District.height, D.ground));
  run(() => g('game-police.js', 'GamePolice').prepare(DS, District));
  run(() => g('game-oslo-s.js', 'GameOsloS').prepare(DS));
  const taken = new Set();
  const now = new Set(DS.flatMap(d => d.buildings.map(b => b.id)));
  for (const d of DS) for (const b of d.buildings) if (before.get(b.id) !== JSON.stringify(b.ring)) taken.add(b.id);
  for (const id of before.keys()) if (!now.has(id)) taken.add(id);
  // Old square: Joker and Kiwi, the bank (Arsenalet, building 758), the enterable stair towers' buildings (and their flats).
  const shops = g('game-shops.js', 'GameShops').SHOPS.filter(s => !s.district).map(s => s.building);
  const oldTaken = new Set([...shops, 758, ...(D.enterable || []).map(e => e.b)]);
  // Things a door must keep clear of (local x, s, radius).
  const avoid = [];
  for (const st of TRANSIT.stations || []) for (const e of st.entrances || []) avoid.push([e[0], e[1], 6]);
  for (const p of TRANSIT.poles || []) avoid.push([p[1], p[2], 3]);
  const UL = g('underground-layout.js', 'UndergroundLayout'), go = DS.find(d => d.name === 'gamle-oslo');
  if (UL && go) {const E = UL.entrancePoint(go.roads);if (E) avoid.push([E.x, E.s, 3.2]);}
  try {req('jobs-data.js');for (const d of window.JOBS.doors) avoid.push([d.x, d.s, 2.2]);} catch {}
  try {req('rides-data.js');for (const d of window.RIDES.docks) avoid.push([d.x, d.s, 6]);} catch {}
  for (const s of g('game-shops.js', 'GameShops').SHOPS) if (s.local) {const L = s.local, a = L.W - 2;avoid.push([L.P0[0] + L.u[0] * a, L.P0[1] + L.u[1] * a, 6]);}
  return {D, DS, District, taken, oldTaken, avoid, GP: g('game-places.js', 'GamePlaces'), UL};
}

// ---------- Names: the big chains get a look-alike name (as Kiwi became Kniwi); small places keep their own ----------
const LOOKALIKE = [
  [/^rema 1000/i, 'Remo 1000'], [/^(coop )?extra/i, 'Co-op Extro'], [/^coop prix/i, 'Co-op Prixx'], [/^coop mega/i, 'Co-op Megga'], [/^coop marked/i, 'Co-op Markkid'], [/^meny/i, 'Menny'],
  [/^bunnpris/i, 'Mini Bunnpris'], [/^kiwi/i, 'Kniwi'], [/^joker/i, 'Jokker'], [/^spar\b/i, 'Sparr'], [/^7-eleven/i, '7-Elleven'], [/^narvesen/i, 'Narvessen'], [/^deli de luca/i, 'Deli di Luka'],
  [/^mix\b/i, 'Mixx'], [/^apotek 1/i, 'Apotek 11'], [/^vitusapotek/i, 'Vitaapotek'], [/^boots/i, 'Bootz apotek'], [/^burger king/i, 'Burger Kong'], [/^mcdonald'?s?/i, "McDonut's"], [/^max\b/i, 'Maxx Burgers'],
  [/^peppes/i, 'Pepes Pizza'], [/^dolly dimple/i, "Dolly Dimpel's"], [/^starbucks/i, 'Starbocks'], [/^espresso house/i, 'Espresso Huset'], [/^waynes/i, "Wayne's Coffee"], [/^kaffebrenneriet/i, 'Kaffebrenneriet'],
  [/^jernia/i, 'Jernie'], [/^clas ohlson/i, 'Klas Olsson'], [/^ark\b/i, 'Arkk bokhandel'], [/^norli/i, 'Norlie'], [/^xxl/i, 'XXXL Sport'], [/^anton sport/i, 'Anten Sport'], [/^platekompaniet/i, 'Plateselskapet'],
  [/^h&m/i, 'H&N'], [/^cubus/i, 'Kubus'], [/^dressmann/i, 'Dresman'], [/^carlings/i, 'Karlings'], [/^weekday/i, 'Weakday'], [/^lindex/i, 'Lindeks'], [/^kappahl/i, 'KappaHall'], [/^zara/i, 'Zarra'],
  [/^vinmonopolet/i, 'Vinmonopolet'], [/^posten|post i butikk/i, null], [/^dnb/i, 'DnB-ish'], [/^sparebank 1/i, 'Sparebank 11'], [/^handelsbanken/i, 'Handelsbankken'], [/^cutters/i, 'Kutters'], [/^nille/i, 'Nilla'],
  [/^sats\b/i, 'Satz'], [/^evo\b/i, 'EVVO'], [/^fresh fitness/i, 'Frisk Fitness'], [/^fitness ?24 ?seven/i, 'Fitness 25Seven']];
function gameName(name, area) {
  name = name.replace(/\s*\(.*\)\s*/g, ' ').trim();
  for (const [re, look] of LOOKALIKE) if (re.test(name)) {
    if (look === null) return name;
    const rest = name.replace(re, '').replace(/^[\s,–-]+/, '').trim();return rest ? `${look} ${rest}` : area ? `${look} ${area}` : look;
  }
  return name;
}
function kindOf(t) {
  const s = t.shop, a = t.amenity, n = (t.name || t.brand || '').toLowerCase();
  if (a === 'place_of_worship') return null;// the churches come from the landmarks
  if (t.leisure === 'sports_centre' || t.leisure === 'water_park') return /bad/.test(n) ? 'swim' : null;
  if (s === 'kiosk' || s === 'newsagent' || /^(7-eleven|narvesen|deli de luca|mix\b)/.test(n)) return 'kiosk';
  if (s === 'supermarket' || s === 'convenience') return 'grocery';
  if (s === 'bakery' || s === 'pastry') return 'bakery';
  if (a === 'cafe' || a === 'ice_cream') return 'cafe';
  if (a === 'fast_food') return 'fastfood';
  if (a === 'pub' || a === 'bar') return 'pub';
  if (s === 'alcohol' || s === 'beverages') return /vinmonopolet/.test(n) ? 'monopolet' : null;
  if (a === 'pharmacy' || s === 'chemist') return /apotek|boots|vitus/.test(n) ? 'pharmacy' : null;
  if (s === 'books') return 'books';
  if (s === 'sports' || s === 'outdoor') return 'sports';
  if (s === 'florist') return 'flowers';
  if (s === 'hardware' || s === 'doityourself') return 'hardware';
  if (s === 'music') return 'records';
  if (['clothes', 'fashion', 'boutique', 'second_hand', 'shoes'].includes(s)) return 'clothes';
  if (s === 'hairdresser' || s === 'barber') return 'barber';
  if (a === 'cinema') return 'cinema';
  if (a === 'library') return 'library';
  if (a === 'post_office' || a === 'parcel_locker') return a === 'post_office' ? 'post' : null;
  if (a === 'bank') return 'bank';
  if (a === 'townhall') return 'townhall';
  return null;
}
// How many of each kind (most in the centre); the order is the order they are picked in.
const QUOTA = {kiosk: 7, grocery: 7, cafe: 6, fastfood: 6, pub: 6, clothes: 8, barber: 5, bakery: 3, pharmacy: 3, monopolet: 2, books: 3, sports: 2, flowers: 2, hardware: 2, records: 3, cinema: 1, library: 1, post: 2, bank: 1, swim: 1};
// Near home (Torshov, Sandaker, Løren: the old square and the patches north of s 700), picked first.
const HOME = {grocery: 2, kiosk: 2, cafe: 1, pub: 1, pharmacy: 1, fastfood: 1, bakery: 1, monopolet: 1, library: 1, post: 1, barber: 1, flowers: 1, sports: 1};
const HOME_SPOTS = [[-80, -40, 1], [-420, -260, 1], [-300, 150, 1.2], [1050, -60, 1.2], [-700, 400, 1.5]];
const isHome = (x, s) => s < 700;
// Hot spots: the centre (Storgata, Torggata, Youngstorget, Jernbanetorget, Grønland, Grünerløkka, Tøyen) and home (Torshov, Sandaker, Løren).
const SPOTS = [[-1360, 2460, 1], [-1450, 2620, 1], [-1580, 2470, 1], [-1460, 2790, 1], [-760, 2800, 1], [-960, 1560, .9], [-900, 1250, .9], [-440, 2420, .9], [-1150, 2280, .9], [-80, -40, .7], [-420, -260, .6], [1050, -60, .5], [-700, 600, .5]];
const MUST = [10911462668];
// Pub games (issue #256): pubs in the list that get games (the sub field: d darts, s shuffleboard, q quiz night), and the two
// hand-placed game bars [OSM node, sub, wanted width, wanted depth] (b bowling).
const PUB_GAMES = {871895999: 'dsq', 4743369019: 'dsq'};
const GAMES_PUBS = [[4739354645, 'b', 13, 26], [7200443119, 'd', 10, 11]];
// Issue #260 (pets, tattoos and nails, a gym): real pet shops, tattoo and nail studios and gyms from
// assets/osm/studios-osm-2026-12-04.json.gz (tools/make-pets.cjs --fetch), hand-placed after every other place so nothing else
// moves. [kind, how many, OSM node ids in the order they are tried]: near home (Torshov, Sandaker) first, then Grünerløkka,
// where the barbers are.
const STUDIOS = [
  ['pets', 2, [6757226555, 9366791736, 12979617039]],// Dyresjappa (Torshov), Dogman and friends (Grünerløkka), Peludo
  ['tattoo', 3, [12966057219, 3471879962, 10693357992, 10816065717, 12994056069, 11264508839]],// House of Pain, Memento, Black Rose, 1969, Electric East, Electric Tattoo
  ['nails', 3, [12959390483, 6757226542, 10694985435, 7126371613, 12787862015, 5005278655]],// Monaliza, Torshov Beauty, Titi Nails, Signature Nails, Tina Nails, Nails Art
  ['gym', 3, [7563901022, 9497781549, 5923163003, 4963223623, 3466070817, 1329411535, 2181302042]]];// SATS Sagene, EVO Grünerløkka, Fresh Fitness Storo, SATS Carl Berner, Summit, SATS Schous plass, Fitness 24 Seven
const STUDIO_ASSET = path.join(ROOT, 'assets/osm/studios-osm-2026-12-04.json.gz');
// Issue #259 (furnish your flat): second-hand shops (shop=second_hand) in the places download, in the order they are tried.
const BRUKT = [1354174067, 12886147463, 14195840442, 12825636564];// Bærekraftig Gjenbruk Ulven, Antikkvarehuset, Reto Brukt Bjølsen, Birken Brukt
const DEBUG = new Set((process.env.PLACES_DEBUG || '').split(',').filter(Boolean).map(Number));// the 7-Eleven in Storgata by the tunnels' hatch (issue #188)

function main() {
  const W = load(), {D, DS, District, taken, oldTaken, avoid, GP} = W;
  const asset = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)).toString('utf-8'));
  const CL = require(path.join(ROOT, 'catacomb-layout.js')), oldH = CL.terrainSampler(D);
  const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
  const boxOf = ring => {let x0 = 1e9, s0 = 1e9, x1 = -1e9, s1 = -1e9;for (const [x, s] of ring) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}return {x0, s0, x1, s1};};
  // Every building: the old square's (index) and the patches' (id).
  const B = [];
  D.buildings.forEach((b, i) => B.push({key: i, patch: '', ring: pairs(b.r.o), h: b.h, taken: oldTaken.has(i)}));
  // (The grefsen patch came after the list was made: it only gets the hand-placed rooms below, so the list stays as it was.)
  for (const d of DS) if (d.name !== 'grefsen') for (const b of d.buildings) if (b.id) B.push({key: b.id, patch: d.name, ring: b.ring, h: b.h, taken: taken.has(b.id), d});
  for (const b of B) b.box = boxOf(b.ring);
  const lm = DS.flatMap(d => d.landmarks.map(l => ({l, d})));
  const solidRings = [...B.map(b => b.ring), ...lm.map(({l}) => pairs(l.ring)), pairs(D.ownLocal)];
  const solidBoxes = solidRings.map(boxOf);
  const ins = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
  const inAnyBuilding = p => solidRings.some((r, i) => {const bx = solidBoxes[i];return p[0] >= bx.x0 && p[0] <= bx.x1 && p[1] >= bx.s0 && p[1] <= bx.s1 && ins(p, r);});
  const patchOf = (x, s) => DS.find(d => x >= d.play.x0 && x <= d.play.x1 && s >= d.play.s0 && s <= d.play.s1);
  const inOld = (x, s) => Math.abs(x) < 740 && Math.abs(s) < 740;
  const height = (x, s) => {if (inOld(x, s)) return oldH(x, s);const d = patchOf(x, s);return d ? District.height(d, x, s) : null;};
  const roads = [...D.roads, ...DS.flatMap(d => d.roads)].filter(r => r.p && r.p.length >= 4 && !['rail', 'tram', 'steps'].includes(r.k));
  const CAR = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'trunk_link', 'service', 'living_street', 'primary_link', 'secondary_link', 'tertiary_link']);
  const segs = [];for (const r of roads) for (let i = 0; i + 3 < r.p.length; i += 2) segs.push({a: [r.p[i], r.p[i + 1]], b: [r.p[i + 2], r.p[i + 3]], w: r.w || 3, car: CAR.has(r.k), n: r.n || ''});
  const segIndex = new Map(), SG = 50;for (const s of segs) {const bx = boxOf([s.a, s.b]);for (let i = Math.floor(bx.x0 / SG); i <= Math.floor(bx.x1 / SG); i++) for (let j = Math.floor(bx.s0 / SG); j <= Math.floor(bx.s1 / SG); j++) {const k = i + ',' + j;if (!segIndex.has(k)) segIndex.set(k, []);segIndex.get(k).push(s);}}
  const segsNear = p => segIndex.get(Math.floor(p[0] / SG) + ',' + Math.floor(p[1] / SG)) || [];
  const segPt = (p, s) => {const dx = s.b[0] - s.a[0], ds = s.b[1] - s.a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * ds) / L));return [s.a[0] + dx * t, s.a[1] + ds * t];};
  const nearestRoad = (p, carOnly = false) => {let best = null;for (const s of segsNear(p)) {if (carOnly && !s.car) continue;const q = segPt(p, s), d = Math.hypot(q[0] - p[0], q[1] - p[1]);if (!best || d < best.d) best = {d, s, q};}return best;};
  const onCarriageway = p => segsNear(p).some(s => s.car && Math.hypot(...[0, 1].map(k => segPt(p, s)[k] - p[k])) < s.w / 2 + .3);
  const doors = [];// the doors already chosen (8 m apart)
  const blocked = (x, s) => avoid.some(([ax, as, r]) => Math.hypot(ax - x, as - s) < r) || doors.some(([dx, ds]) => Math.hypot(dx - x, ds - s) < 8);
  // ---------- One place: its building, the wall facing the street, the room, the door ----------
  function place(e, kind) {
    const [x, s] = local(e.lat, e.lon);
    let b = null;
    if (e.t === 'w') b = B.find(q => q.key === 'w' + e.id) || null;
    if (!b) b = B.find(q => x >= q.box.x0 - 1 && x <= q.box.x1 + 1 && s >= q.box.s0 - 1 && s <= q.box.s1 + 1 && ins([x, s], q.ring));
    if (!b) {// a node just outside its outline (mapped at the door): the building within 4 m
      let best = null;for (const q of B) {if (x < q.box.x0 - 5 || x > q.box.x1 + 5 || s < q.box.s0 - 5 || s > q.box.s1 + 5) continue;for (let i = 0; i < q.ring.length; i++) {const pt = segPt([x, s], {a: q.ring[i], b: q.ring[(i + 1) % q.ring.length]}), d = Math.hypot(pt[0] - x, pt[1] - s);if (d < 4 && (!best || d < best.d)) best = {q, d};}}
      b = best && best.q;
    }
    if (DEBUG.has(e.id)) console.log('debug', e.tags.name, x.toFixed(1), s.toFixed(1), b ? `building ${b.key} (${b.patch || 'old'}) taken ${b.taken} h ${b.h}` : 'no building');
    if (!b || b.taken || b.h < 3.6) return null;
    if (b.patch && !DS.find(d => d.name === b.patch)) return null;
    const K = GP.KINDS[kind], ring = b.ring;
    const cands = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);if (L < 5) continue;
      const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];let n = [-u[1], u[0]];const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];if (ins([mid[0] + n[0] * .5, mid[1] + n[1] * .5], ring)) n = [-n[0], -n[1]];// n: out of the building
      const proj = clamp((x - a[0]) * u[0] + (s - a[1]) * u[1], 0, L), Wr = Math.min(K.W, L - 1.0);if (Wr < 5) continue;
      const c0 = clamp(proj, Wr / 2 + .5, L - Wr / 2 - .5), t0 = (c0 - Wr / 2) / L, t1 = (c0 + Wr / 2) / L;
      // The street side: 2.5 m out from the span is not in a building and a street or path is within 14 m.
      let ok = 0;for (const f of [.2, .5, .8]) {const q = [a[0] + u[0] * L * (t0 + (t1 - t0) * f) + n[0] * 2.5, a[1] + u[1] * L * (t0 + (t1 - t0) * f) + n[1] * 2.5];if (!inAnyBuilding(q)) {const r = nearestRoad(q);if (r && r.d < 14) ok++;}}
      if (ok < 3) continue;
      const pm = [a[0] + u[0] * c0, a[1] + u[1] * c0], dist = Math.hypot(pm[0] - x, pm[1] - s), road = nearestRoad([pm[0] + n[0] * 2.5, pm[1] + n[1] * 2.5]);
      cands.push({i, a, c, L, u, n, t0, t1, Wr, score: dist + road.d * .5 + (e.tags['addr:street'] && road.s.n === e.tags['addr:street'] ? -6 : 0), street: road.s.n});
    }
    cands.sort((p, q) => p.score - q.score);
    for (const cd of cands.slice(0, 4)) {
      const nt = GP.notchFor(ring, cd.i, cd.t0, cd.t1, K.D);if (!nt.ok || nt.depth < 5) continue;
      // The room frame as the game makes it (GamePlaces.cut), then the door.
      const rec = {edge: [cd.a, cd.c], t: [cd.t0, cd.t1], depth: nt.depth, doorA: 0};
      const cu = GP.cut(ring, rec);if (!cu) continue;
      const F = cu.frame, at = GP.frameAt(F);
      // Heights: the floor is the highest ground in the room; the street at the door must be within 0.6 m of it.
      let maxH = -1e9, bad = false;for (let ii = 0; ii <= 6; ii++) for (let jj = 0; jj <= 6; jj++) {const q = at(F.W * ii / 6, F.D * jj / 6), h = height(q[0], q[1]);if (h === null) bad = true;else maxH = Math.max(maxH, h);}
      if (DEBUG.has(e.id)) console.log('  edge', cd.i, 'depth', nt.depth, 'bad', bad, 'W', F.W.toFixed(1));
      if (bad) continue;
      const tryA = [];for (let k = 1.6; k <= F.W - 1.6; k += .5) tryA.push(k);
      const want = (x - F.o[0]) * F.u[0] + (s - F.o[1]) * F.u[1];tryA.sort((p, q) => Math.abs(p - want) - Math.abs(q - want));
      for (const aD of tryA) {
        const out = at(aD, -1.5), out2 = at(aD, -3), hOut = height(out[0], out[1]);
        const why = hOut === null ? 'no ground' : !b.patch && maxH + .05 - hOut > .85 ? 'rise ' + (maxH - hOut).toFixed(2) : !b.patch && hOut - maxH > .3 ? 'street higher' : inAnyBuilding(out) || inAnyBuilding(out2) ? 'building' : onCarriageway(out) ? 'carriageway' : blocked(out[0], out[1]) ? 'blocked' : '';
        if (DEBUG.has(e.id)) console.log('    door', aD, why);
        if (why) continue;
        // doorA is measured along the stored edge from its t0 point (the game turns it back into the frame).
        const Ld = cd.L, ud = cd.u, p0 = [cd.a[0] + ud[0] * Ld * cd.t0, cd.a[1] + ud[1] * Ld * cd.t0], door = at(aD, 0);
        rec.doorA = (door[0] - p0[0]) * ud[0] + (door[1] - p0[1]) * ud[1];
        return {b, rec, frame: F, door: out, street: cd.street, depth: nt.depth};
      }
    }
    return null;
  }
  // ---------- The candidates, nearest the hot spots first ----------
  const score = (x, s) => Math.min(...SPOTS.map(([sx, ss, w]) => Math.hypot(sx - x, ss - s) / w));
  const all = asset.list.map(e => {const k = kindOf(e.tags);if (!k || !QUOTA[k] || !e.tags.name) return null;if (e.tags.level && !/^0(;|$)/.test(e.tags.level)) return null;const [x, s] = local(e.lat, e.lon);return {e, kind: k, x, s, home: isHome(x, s)};}).filter(Boolean);
  const got = {}, picked = [], usedB = new Set();
  const areaOf = (x, s) => {const near = [...DS.flatMap(d => d.places || [])].map(p => ({n: p.name, d: Math.hypot(p.x - x, p.s - s)})).filter(p => p.n).sort((a, b) => a.d - b.d)[0];return near ? near.n : '';};
  const take = (c, quota) => {
    if ((got[c.kind] || 0) >= quota && !MUST.includes(c.e.id)) return;
    const r = place(c.e, c.kind);if (!r) return;
    const bk = (r.b.patch || 'old') + ':' + r.b.key;if (usedB.has(bk)) return;
    usedB.add(bk);doors.push(r.door);got[c.kind] = (got[c.kind] || 0) + 1;
    const t = c.e.tags, sub = c.kind === 'fastfood' ? (/kebab|pizza|burger|sushi|thai|chinese|asian|indian/.exec(t.cuisine || t.name.toLowerCase()) || [''])[0] : '';
    picked.push({c, r, name: gameName(t.name, r.street || areaOf(c.x, c.s)), sub, hours: t.opening_hours || '', street: t['addr:street'] ? `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim() : r.street});
  };
  // Home first (nearest Torshov, Sandaker and Løren), then the centre (nearest its hot spots).
  const homeScore = (x, s) => Math.min(...HOME_SPOTS.map(([sx, ss, w]) => Math.hypot(sx - x, ss - s) / w));
  for (const c of all.filter(c => c.home && HOME[c.kind]).sort((p, q) => homeScore(p.x, p.s) - homeScore(q.x, q.s))) take(c, HOME[c.kind]);
  const homeGot = {...got};for (const k in got) got[k] = 0;
  for (const c of all.filter(c => !c.home).map(c => ({...c, sc: MUST.includes(c.e.id) ? -1 : score(c.x, c.s)})).sort((p, q) => p.sc - q.sc)) take(c, QUOTA[c.kind]);
  for (const k in homeGot) got[k] = (got[k] || 0) + homeGot[k];
  // ---------- The churches (the landmarks keep their walls; the nave is the room) ----------
  const churches = [];
  for (const name of ['Paulus kirke', 'Grønland kirke', 'Sofienberg kirke']) {
    const hit = lm.find(({l}) => l.name === name);if (!hit) continue;
    const {l, d} = hit, ring = pairs(l.ring), u = l.axis, n = [-u[1], u[0]], c = l.c, P = (a, b) => [c[0] + u[0] * a + n[0] * b, c[1] + u[1] * a + n[1] * b];
    const side = l.tower.side, end = l.tower.end;
    // The nave: from the far end to the tower, as wide as fits (1 m inside the walls).
    const a0 = end > 0 ? -l.L / 2 + 1.2 : -l.L / 2 + side + .8, a1 = end > 0 ? l.L / 2 - side - .8 : l.L / 2 - 1.2;
    let hw = l.W / 2;const fits = h => {for (let k = 0; k <= 12; k++) for (const bb of [-h - .9, h + .9]) if (!ins(P(a0 + (a1 - a0) * k / 12, bb), ring)) return false;return true;};
    while (hw > 3 && !fits(hw)) hw -= .25;
    const room = [+(a0).toFixed(2), +(a1).toFixed(2), +(-hw).toFixed(2), +(hw).toFixed(2)];
    // The door: in the end wall away from the tower if a street or path is in front of it, else the long side nearest a street.
    const opts = [];
    const endSide = end > 0 ? 'a0' : 'a1';
    for (const sd of [endSide, 'b0', 'b1']) {
      const mid = sd === 'a0' ? P(a0 - 2.5, 0) : sd === 'a1' ? P(a1 + 2.5, 0) : sd === 'b0' ? P((a0 + a1) / 2, -hw - 3) : P((a0 + a1) / 2, hw + 3);
      // Step out of the footprint to the outline and 2.5 m beyond.
      const dir = sd === 'a0' ? [-u[0], -u[1]] : sd === 'a1' ? u : sd === 'b0' ? [-n[0], -n[1]] : n;let q = mid;for (let k = 0; k < 30 && ins(q, ring); k++) q = [q[0] + dir[0], q[1] + dir[1]];q = [q[0] + dir[0] * 2.5, q[1] + dir[1] * 2.5];
      if (inAnyBuilding(q)) continue;const r = nearestRoad(q);if (!r) continue;opts.push({sd, d: r.d + (sd === endSide ? -4 : 0), street: r.s.n});
    }
    opts.sort((p, q) => p.d - q.d);if (!opts.length) continue;
    const o = opts[0], fr = GP.churchFrame({frame: {c, u}, room, side: o.sd, doorA: 0});
    churches.push([`church-${l.id}`, 'w' + l.id, name, d.name, l.id, {c, u}, room, o.sd, +(fr.W / 2).toFixed(2), o.street, areaOf(c[0], c[1]), 'Mo-Su 10:00-16:00']);
  }
  // ---------- Hand-placed (issue #212): Grefsenkollen restaurant as a café with its windows to the view ----------
  // Not in the shop list (it is an amenity=restaurant up in the woods); added after everything else, so every other place
  // keeps its place in the list. The room is cut into the wall along the terrace (game-grefsen.js DECK), in its middle.
  const extra = [];
  {
    const d = DS.find(x => x.name === 'grefsen'), b = d && d.buildings.find(x => x.id === 'w61815190'), near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5;
    const i = b ? b.ring.findIndex((p, k) => near(p, [1497.8, -2516.6]) && near(b.ring[(k + 1) % b.ring.length], [1518.1, -2486.6])) : -1;
    if (i >= 0) {
      const A = b.ring[i], C = b.ring[(i + 1) % b.ring.length], L = Math.hypot(C[0] - A[0], C[1] - A[1]), mid = 18.2, W = 8;
      const rec = {edge: [A, C], t: [(mid - W / 2) / L, (mid + W / 2) / L], depth: 9, doorA: W / 2};
      if (GP.cut(b.ring, rec)) extra.push(['cafe-w61815190', 'w61815190', 'cafe', '', 'Grefsenkollen restaurant', 'grefsen', 'w61815190', [A[0], A[1], C[0], C[1]].map(v => Math.round(v * 100) / 100),
        Math.round(rec.t[0] * 1000) / 1000, Math.round(rec.t[1] * 1000) / 1000, rec.depth, rec.doorA, '', 'Grefsenkollveien', 'Grefsenkollen']);
    }
    if (!extra.length) console.log('Grefsenkollen restaurant: no room (the grefsen patch or its building is missing)');
  }
  // ---------- Hand-placed (issue #256): two real game bars, after the restaurant so every other place keeps its place ----------
  // Billy Bob's (amenity=bar + leisure=bowling_alley, by Oslo Spektrum) gets a long room with two bowling lanes; Oche (a darts
  // pub, sport=darts) next door gets its dart boards. Same rules as the list (place()); only the room's wanted size differs.
  for (const [id, sub, W, D] of GAMES_PUBS) {
    const e = asset.list.find(q => q.id === id);if (!e) {console.log('games pub missing in the download:', id);continue;}
    const K = GP.KINDS.pub, keep = [K.W, K.D];K.W = W;K.D = D;
    let r = null;try {r = place(e, 'pub');} finally {K.W = keep[0];K.D = keep[1];}
    const bk = r && (r.b.patch || 'old') + ':' + r.b.key;
    if (!r || usedB.has(bk)) {console.log('games pub: no room for', e.tags.name);continue;}
    usedB.add(bk);doors.push(r.door);const ed = r.rec.edge, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
    const [x, s] = local(e.lat, e.lon);
    extra.push([`pub-${e.t}${e.id}`, e.t + e.id, 'pub', sub, gameName(e.tags.name, r.street), r.b.patch, r.b.key, [r2(ed[0][0]), r2(ed[0][1]), r2(ed[1][0]), r2(ed[1][1])], r3(r.rec.t[0]), r3(r.rec.t[1]), r.depth, r2(r.rec.doorA), e.tags.opening_hours || '', r.street, areaOf(x, s)]);
    console.log('games pub', e.tags.name, 'room', r2((r.rec.t[1] - r.rec.t[0]) * Math.hypot(ed[1][0] - ed[0][0], ed[1][1] - ed[0][1])), 'x', r.depth, 'in', bk);
  }
  // ---------- Hand-placed (issue #260): pet shops, tattoo and nail studios, gyms; after the game bars ----------
  if (fs.existsSync(STUDIO_ASSET)) {
    const SA = JSON.parse(zlib.gunzipSync(fs.readFileSync(STUDIO_ASSET)).toString('utf-8'));
    for (const [kind, want, ids] of STUDIOS) {
      let n = 0;
      for (const id of ids) {
        if (n >= want) break;
        const e = SA.list.find(q => q.id === id && q.t === 'n');if (!e) {console.log(kind, 'missing in the download:', id);continue;}
        const r = place(e, kind), bk = r && (r.b.patch || 'old') + ':' + r.b.key;
        if (!r || usedB.has(bk)) {console.log(kind, 'no room for', e.tags.name);continue;}
        usedB.add(bk);doors.push(r.door);n++;const ed = r.rec.edge, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, [x, s] = local(e.lat, e.lon);
        const t = e.tags, street = t['addr:street'] ? `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim() : r.street;
        extra.push([`${kind}-n${e.id}`, 'n' + e.id, kind, '', gameName(t.name.split(/ [-–] /)[0], r.street || areaOf(x, s)), r.b.patch, r.b.key, [r2(ed[0][0]), r2(ed[0][1]), r2(ed[1][0]), r2(ed[1][1])], r3(r.rec.t[0]), r3(r.rec.t[1]), r.depth, r2(r.rec.doorA), t.opening_hours || '', street, areaOf(x, s)]);
        console.log(kind, t.name, '->', extra.at(-1)[4], 'room', r2((r.rec.t[1] - r.rec.t[0]) * Math.hypot(ed[1][0] - ed[0][0], ed[1][1] - ed[0][1])), 'x', r.depth, 'in', bk);
      }
    }
  }
  // ---------- Hand-placed (issue #259): one real second-hand shop that sells furniture, after the studios ----------
  // The first of BRUKT (OSM element ids in the places download) that gets a room; nothing else moves.
  for (const id of BRUKT) {
    const e = asset.list.find(q => q.id === id);if (!e) {console.log('brukt: missing in the download:', id);continue;}
    const r = place(e, 'brukt'), bk = r && (r.b.patch || 'old') + ':' + r.b.key;
    if (!r || usedB.has(bk)) {console.log('brukt: no room for', e.tags.name);continue;}
    usedB.add(bk);doors.push(r.door);const ed = r.rec.edge, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, [x, s] = local(e.lat, e.lon), t = e.tags;
    const street = t['addr:street'] ? `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim() : r.street;
    extra.push([`brukt-${e.t}${e.id}`, e.t + e.id, 'brukt', '', t.name, r.b.patch, r.b.key, [r2(ed[0][0]), r2(ed[0][1]), r2(ed[1][0]), r2(ed[1][1])], r3(r.rec.t[0]), r3(r.rec.t[1]), r.depth, r2(r.rec.doorA), t.opening_hours || '', street, areaOf(x, s)]);
    console.log('brukt', t.name, 'room', r2((r.rec.t[1] - r.rec.t[0]) * Math.hypot(ed[1][0] - ed[0][0], ed[1][1] - ed[0][1])), 'x', r.depth, 'in', bk, 'at', r2(x), r2(s));
    break;
  }
  // ---------- Write ----------
  const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const ids = new Set();
  const list = picked.map(({c, r, name, sub, hours, street}) => {
    let id = `${c.kind}-${c.e.t}${c.e.id}`;while (ids.has(id)) id += 'x';ids.add(id);
    const ed = r.rec.edge;
    return [id, c.e.t + c.e.id, c.kind, (c.kind === 'pub' && PUB_GAMES[c.e.id]) || sub, name, r.b.patch, r.b.key, [r2(ed[0][0]), r2(ed[0][1]), r2(ed[1][0]), r2(ed[1][1])], r3(r.rec.t[0]), r3(r.rec.t[1]), r.depth, r2(r.rec.doorA), hours, street, areaOf(c.x, c.s)];
  });
  const counts = {};for (const p of list) counts[p[2]] = (counts[p[2]] || 0) + 1;
  const head = `/* Generated by tools/make-places.cjs (issue #200). Shops, cafés, pubs and public buildings you can walk into, at their real places.\n * ${asset.source}. Rows: see GamePlaces.decode in game-places.js. */\n`;
  // the Grefsenkollen restaurant stays the last of the old places (the west's rows come after it, tests/grefsen.test.cjs)
  {const ri = extra.findIndex(r => r[0] === 'cafe-w61815190');if (ri >= 0) extra.push(extra.splice(ri, 1)[0]);}
  // The west's rows (tools/make-west-places.cjs) stay as they are.
  let old = null;try {old = require(path.join(ROOT, 'places-data.js'));} catch {old = null;}
  const body = JSON.stringify({source: asset.source, list, churches, extra, ...(old && old.west ? {westSource: old.westSource, west: old.west} : {})});
  fs.writeFileSync(path.join(ROOT, 'places-data.js'), head + `(function (root) {const data = ${body};if (typeof module === 'object' && module.exports) module.exports = data;else root.PLACES = data;})(typeof window === 'undefined' ? globalThis : window);\n`);
  console.log(`places-data.js: ${list.length} places + ${churches.length} churches + ${extra.length} more`, counts);
  const inPatch = {};for (const p of list) inPatch[p[5] || 'old square'] = (inPatch[p[5] || 'old square'] || 0) + 1;console.log(inPatch);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
module.exports = {ASSET, local, load, main, gameName, kindOf};
if (require.main === module) {
  (async () => {
    if (process.argv.includes('--fetch') || !fs.existsSync(ASSET)) await fetchAsset();
    if (!process.argv.includes('--fetch-only')) main();
  })().catch(e => {console.error(e);process.exit(1);});
}

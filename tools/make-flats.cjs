/* The 50 city flats you can buy (issue #199): node tools/make-flats.cjs [--fetch]  ->  the "city" entries of homes-data.js
 * (tools/make-homes.cjs writes the file: it calls cityFlats() and puts its list after the stair-tower flats).
 * Input (kept in assets/ so the list can be made again without the network):
 *   assets/osm/flats-osm-2026-12-03.json.gz – Overpass extract of the game's district area: address points (addr:street +
 *     addr:housenumber, nodes and building ways) and shop / amenity / office / craft points (a street door keeps 6 m clear of
 *     them). `--fetch` gets it again. Data (c) OpenStreetMap contributors, ODbL 1.0.
 *   the district patches (gamle-oslo-data.js …, district.js) for the real building outlines and heights.
 * Each wanted flat (WANT below: streets, a plan, a style, a floor) takes the best building with an address on one of its
 * streets: tall enough, with a straight wall on that street long enough for the flat and the entrance hall beside it, the flat
 * and the hall inside the outline, the street door 6 m clear of shops, not a building another feature cuts into (the same
 * prepare steps the game runs), and 60 m from the other flats.
 * Flat frame (as GameHomes): u along the street wall (0 … W), v from the back of the flat toward the street (vb … vf = 10.02);
 * the facade's outer face is v = 10.32. o = [x, s] = the map point of u = 0, v = 0; r = the frame's turn (a three.js rotation.y
 * in the map frame x, y up, z = s): map = o + u · (cos r, −sin r) + v · (sin r, cos r). The hall: the notch from the facade
 * point P0 (u = h0) to P1 (u = h0 + HALL_W), HALL_D deep (GameShops.notchFor in the game).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/flats-osm-2026-12-03.json.gz');
const AGENT = 'haarklous-online/1.0 (game map build; https://haarklous-online.server-smoke.workers.dev)';
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const BOX = {x0: -1860, s0: -3564, x1: 2364, s1: 4060};// the district patches (Grefsenkollen too) plus 60 m
const BBOX = [LAT0 - BOX.s1 / 111320, LON0 + BOX.x0 / KX, LAT0 - BOX.s0 / 111320, LON0 + BOX.x1 / KX].map(v => v.toFixed(5)).join(',');
const local = (lat, lon) => [Math.round((lon - LON0) * KX * 10) / 10, Math.round(-(lat - LAT0) * 111320 * 10) / 10];

async function overpass(query) {
  for (let wait = 5; wait < 400; wait *= 2) {
    const r = await fetch('https://overpass-api.de/api/interpreter', {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query)});
    const text = await r.text();
    if (r.ok && text.trim().startsWith('{')) return JSON.parse(text).elements;
    console.log(`Overpass busy (${r.status}), retrying in ${wait} s`);await new Promise(res => setTimeout(res, wait * 1000));
  }
  throw new Error('Overpass did not answer');
}
async function fetchAsset() {
  const head = `[out:json][timeout:170][bbox:${BBOX}];`;
  const addr = await overpass(head + '(node["addr:housenumber"]["addr:street"];way["addr:housenumber"]["addr:street"];);out tags center;');
  const shops = await overpass(head + '(node[shop];node[amenity~"^(restaurant|cafe|bar|pub|fast_food|pharmacy|bank|ice_cream|nightclub|post_office|dentist|doctors|clinic)$"];node[office];node[craft];);out;');
  const at = e => e.lat !== undefined ? local(e.lat, e.lon) : e.center ? local(e.center.lat, e.center.lon) : null;
  const out = {source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), bbox: BBOX,
    // [x, s, street, number, postcode]
    addr: addr.map(e => {const p = at(e);return p && [p[0], p[1], e.tags['addr:street'], e.tags['addr:housenumber'], e.tags['addr:postcode'] || ''];}).filter(Boolean),
    // [x, s, what]
    shops: shops.map(e => {const p = at(e);return p && [p[0], p[1], e.tags.shop || e.tags.amenity || e.tags.office || e.tags.craft || ''];}).filter(Boolean)};
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify(out)));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${out.addr.length} addresses, ${out.shops.length} shops`);
}

// ---------- The map as the game makes it (Node) ----------
function loadMap() {
  globalThis.window = globalThis;if (!globalThis.atob) globalThis.atob = s => Buffer.from(s, 'base64').toString('binary');
  const req = f => require(path.join(ROOT, f));
  window.DISTRICTS = [];
  for (const f of ['gamle-oslo-data.js', 'loren-data.js', 'mollergata-data.js', 'myrens-data.js', 'okern-data.js', 'grefsen-data.js']) {try {req(f);} catch {/* a patch this checkout does not have */}}
  const DZ = req('district.js'), raw = window.DISTRICTS;
  const districts = raw.map(d => DZ.decode(d));
  return {DZ, districts};
}
// The other features' prepare steps (as game-main.js runs them before Surroundings.create): they notch or drop buildings.
// Returns the set of building ids (per patch, 'name:id') they changed, and the points where they put doors or hatches.
function othersOf(districts, DZ) {
  globalThis.window = globalThis;
  const req = f => {try {return require(path.join(ROOT, f));} catch {return null;}};
  const snap = new Map();for (const d of districts) for (const b of d.buildings) snap.set(b, JSON.stringify(b.ring));
  req('surroundings-data.js');
  const S = req('game-shops.js') || {}, shops = S.applyDistrictNotches ? S : window.GameShops;
  const step = (f) => {try {f();} catch (e) {/* a feature that cannot run in Node */}};
  step(() => shops.applyDistrictNotches(districts));
  const police = req('game-police.js');step(() => police.prepare(districts, DZ));
  const gymsData = req('climbing-gyms-data.js') || window.CLIMBING_GYMS, climbing = req('game-climbing.js');step(() => climbing.prepareHalls(districts, gymsData || window.CLIMBING_GYMS, DZ));
  const library = req('game-library.js');step(() => library.prepare(districts));
  const rathkes = req('game-rathkes.js');step(() => rathkes.prepare(districts, DZ.height));
  const oslos = req('game-oslo-s.js');step(() => oslos.prepare(districts));
  const transitData = req('transit-data.js') || window.TRANSIT, transit = req('game-transit.js');step(() => transit.prepare(districts, transitData || window.TRANSIT, DZ.height, window.SURROUNDINGS.ground));
  const mg = req('minigolf-data.js') || window.MINIGOLF, minigolf = req('game-minigolf.js');step(() => minigolf.prepare(districts, mg || window.MINIGOLF));
  const ccd = req('construction-city-data.js') || window.CONSTRUCTION_CITY, cc = req('game-construction-city.js');step(() => cc.prepare(districts, ccd || window.CONSTRUCTION_CITY));
  const ug = req('game-underground.js') || window.GameUnderground;step(() => ug.prepare(districts));
  const gf = req('game-grefsen.js') || window.GameGrefsen;step(() => gf.prepare(districts));
  // The walk-in places (issue #200): their rooms are cut into buildings; their doors are kept 8 m from a flat's street door.
  const doors = [];
  const plData = req('places-data.js') || window.PLACES, places = req('game-places.js') || window.GamePlaces;
  step(() => {for (const q of places.prepare(districts, window.SURROUNDINGS, places.decode(plData), DZ)) {const p = q.at(q.frame.aDoor, 0);doors.push([p[0], p[1], q.p.name]);}});
  const taken = new Set();
  for (const d of districts) for (const b of d.buildings) if (snap.get(b) !== JSON.stringify(b.ring)) taken.add(`${d.name}:${b.id}`);
  for (const [b] of snap) if (!districts.some(d => d.buildings.includes(b))) taken.add(`gone:${b.id}`);
  // Points to keep away from: the tunnel hatch, the metro entrances, Oslo S, the shops in the old data.
  const points = [];
  try {const UL = req('underground-layout.js'), TT = req('transit-timetable.js'), go = districts.find(d => d.name === 'gamle-oslo');if (UL && go) {const e = UL.entrancePoint ? UL.entrancePoint() : null;if (e) points.push([e.x ?? e[0], e.s ?? e[1], 'tunnel hatch']);}} catch {}
  for (const d of districts) for (const st of d.stations || []) points.push([st.x, st.s, 'station']);
  return {taken, points, doors};
}

// ---------- Geometry ----------
const inPoly = (x, s, o) => {let c = false;for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > s) !== (o[j][1] > s) && x < (o[j][0] - o[i][0]) * (s - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;return c;};
const segDist = (p, a, b) => {const dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L));return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - ds * t);};
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

// ---------- What we want: 50 flats ----------
// hood (for the price), streets (the address's street; the flat's wall faces it), plan, style, floor: a number, 'top' or 'high'.
// face: 'south' = the wall must face south (the fjord); anyRoad: the wall may face any street (a square's houses). shop: prefer a building with a shop on the ground floor. bal: balcony.
const PLACE = {Bjørvika: 1.5, Sørenga: 1.45, Vulkan: 1.4, Sentrum: 1.3, Youngstorget: 1.3, Grünerløkka: 1.22, Fredensborg: 1.18, Sofienberg: 1.12, Kampen: 1.08, Gamlebyen: 1.04,
  Vålerenga: 1.04, Galgeberg: 1.0, Grønland: .9, Tøyen: .92, Vaterland: .9, Ensjø: 1.02, Løren: 1.0, Økern: .94, Hasle: .96, Sinsen: .98, Sagene: 1.06, Rodeløkka: 1.05, Etterstad: .95,
  Nydalen: 1.1, Storo: 1.0, Grefsen: 1.08, Grefsenkollen: 1.12};
const STYLE_F = {lux: 1.15, student: .85, loft: 1.05, bourgeois: 1.05, scandi: 1};
const WANT = [
  // Bjørvika / Sørenga: the Barcode penthouse with a fjord view, modern flats on the quay.
  {hood: 'Bjørvika', streets: ['Dronning Eufemias gate'], plan: 'grand', style: 'lux', n: 'top', face: 'south', bal: 'terrace', name: 'Barcode penthouse', size: 'l'},
  {hood: 'Bjørvika', streets: ['Operagata'], plan: 'two', style: 'lux', n: 'high', bal: 'balcony'},
  {hood: 'Sørenga', streets: ['Sørengkaia'], plan: 'two', style: 'scandi', n: 'high', bal: 'balcony'},
  {hood: 'Sørenga', streets: ['Sørengkaia'], plan: 'studio', style: 'scandi', n: 3},
  // Sentrum: Storgata (the tiny studio over a shop), Karl Johan's east end, Youngstorget, Torggata, Hammersborg, Brugata.
  {hood: 'Sentrum', streets: ['Storgata'], plan: 'studio', style: 'student', n: 2, shop: true, name: 'Studio over the shop', size: 's'},
  {hood: 'Sentrum', streets: ['Storgata'], plan: 'two', style: 'bourgeois', n: 3},
  {hood: 'Sentrum', streets: ['Storgata'], plan: 'one', style: 'scandi', n: 4},
  {hood: 'Sentrum', streets: ["Osterhaus' gate", 'Calmeyers gate', 'Bernt Ankers gate', 'Mariboes gate', 'Stenersgata'], plan: 'two', style: 'bourgeois', n: 3},
  {hood: 'Youngstorget', streets: ['Møllergata', 'Youngs gate', 'Pløens gate'], plan: 'one', style: 'bourgeois', n: 3},
  {hood: 'Youngstorget', streets: ['Torggata'], plan: 'studio', style: 'student', n: 4},
  {hood: 'Sentrum', streets: ['Torggata'], plan: 'two', style: 'scandi', n: 2},
  {hood: 'Sentrum', streets: ['Hammersborggata'], plan: 'one', style: 'scandi', n: 'high'},
  {hood: 'Vaterland', streets: ['Brugata'], plan: 'studio', style: 'student', n: 3},
  {hood: 'Sentrum', streets: ['Christian Krohgs gate'], plan: 'loft', style: 'loft', n: 'top'},
  // Vulkan and the river.
  {hood: 'Vulkan', streets: ['Vulkan'], plan: 'loft', style: 'loft', n: 3, bal: 'balcony'},
  {hood: 'Vulkan', streets: ['Maridalsveien'], plan: 'two', style: 'scandi', n: 4, near: [-1400, 1650]},
  {hood: 'Fredensborg', streets: ['Fredensborgveien'], plan: 'one', style: 'bourgeois', n: 3},
  // Grünerløkka: the loft, old bourgeois flats round Olaf Ryes plass, student flats, Markveien, Thorvald Meyers gate.
  {hood: 'Grünerløkka', streets: ['Seilduksgata', 'Fossveien'], plan: 'loft', style: 'loft', n: 'top', name: 'Grünerløkka loft'},
  {hood: 'Grünerløkka', streets: ['Thorvald Meyers gate'], plan: 'two', style: 'bourgeois', n: 3, near: [-960, 1450]},
  {hood: 'Grünerløkka', streets: ['Thorvald Meyers gate'], plan: 'one', style: 'student', n: 5, near: [-985, 1650]},
  {hood: 'Grünerløkka', streets: ['Olaf Ryes plass'], plan: 'two', style: 'bourgeois', n: 2, size: 'l', anyRoad: true},
  {hood: 'Grünerløkka', streets: ['Thorvald Meyers gate', 'Grüners gate', 'Markveien', 'Sofienberggata'], plan: 'grand', style: 'bourgeois', n: 3, name: 'Grand old flat'},
  {hood: 'Grünerløkka', streets: ['Markveien'], plan: 'two', style: 'scandi', n: 4, near: [-1070, 1250]},
  {hood: 'Grünerløkka', streets: ['Markveien'], plan: 'studio', style: 'student', n: 3, near: [-1060, 1800]},
  {hood: 'Grünerløkka', streets: ['Grüners gate'], plan: 'one', style: 'scandi', n: 2},
  {hood: 'Grünerløkka', streets: ['Toftes gate'], plan: 'two', style: 'student', n: 3, near: [-880, 1300]},
  {hood: 'Grünerløkka', streets: ['Schleppegrells gate'], plan: 'one', style: 'bourgeois', n: 4},
  {hood: 'Sofienberg', streets: ['Sofienberggata'], plan: 'two', style: 'scandi', n: 3, near: [-700, 1700]},
  {hood: 'Sofienberg', streets: ['Helgesens gate'], plan: 'studio', style: 'scandi', n: 5, near: [-850, 1500]},
  // Grønland, Tøyen, Kampen, Gamlebyen, Vålerenga.
  {hood: 'Grønland', streets: ['Grønland'], plan: 'one', style: 'student', n: 3},
  {hood: 'Grønland', streets: ['Grønlandsleiret'], plan: 'two', style: 'bourgeois', n: 4, near: [-650, 2750]},
  {hood: 'Grønland', streets: ['Tøyengata'], plan: 'studio', style: 'student', n: 2, near: [-650, 2450]},
  {hood: 'Tøyen', streets: ['Hagegata'], plan: 'two', style: 'scandi', n: 3},
  {hood: 'Tøyen', streets: ['Sørligata', 'Kolstadgata'], plan: 'studio', style: 'student', n: 4},
  {hood: 'Tøyen', streets: ['Jens Bjelkes gate'], plan: 'one', style: 'bourgeois', n: 2, near: [-300, 2400]},
  {hood: 'Kampen', streets: ['Bøgata'], plan: 'two', style: 'bourgeois', n: 2},
  {hood: 'Gamlebyen', streets: ['Oslo gate'], plan: 'two', style: 'bourgeois', n: 3},
  {hood: 'Gamlebyen', streets: ['St. Halvards gate'], plan: 'studio', style: 'scandi', n: 2},
  {hood: 'Gamlebyen', streets: ['Schweigaards gate'], plan: 'one', style: 'student', n: 4, near: [-200, 3150]},
  {hood: 'Vålerenga', streets: ['Vålerenggata'], plan: 'two', style: 'scandi', n: 2},
  // A few round the rest of the map.
  {hood: 'Sagene', streets: ['Sandakerveien', 'Maridalsveien'], plan: 'two', style: 'bourgeois', n: 3, near: [-950, 300]},
  {hood: 'Rodeløkka', streets: ['Helgesens gate', 'Jens Bjelkes gate'], plan: 'two', style: 'scandi', n: 3, near: [-350, 1500]},
  {hood: 'Løren', streets: ['Lørenveien', 'Lørenvangen'], plan: 'two', style: 'scandi', n: 'high', bal: 'balcony'},
  {hood: 'Økern', streets: ['Økernveien'], plan: 'one', style: 'scandi', n: 'high', bal: 'balcony', near: [1700, 300]},
  {hood: 'Hasle', streets: ['Hasleveien'], plan: 'grand', style: 'scandi', n: 'high', bal: 'balcony'},
  {hood: 'Ensjø', streets: ['Ensjøveien'], plan: 'two', style: 'lux', n: 'high', bal: 'balcony'},
  // Grefsenkollen's patch (issue #189): Nydalen, Storo, Grefsen and high up on Grefsenkollveien with the view over the city.
  {hood: 'Nydalen', streets: ['Nydalen allé', 'Gunnar Schjelderups vei'], plan: 'two', style: 'lux', n: 'high', bal: 'balcony'},
  {hood: 'Storo', streets: ['Vitaminveien', 'Nycoveien', 'Fernanda Nissens gate'], plan: 'one', style: 'scandi', n: 'high'},
  {hood: 'Grefsen', streets: ['Kapellveien', 'Grefsenveien', 'Kurveien'], plan: 'two', style: 'bourgeois', n: 3},
  {hood: 'Grefsenkollen', streets: ['Grefsenkollveien', 'Lachmanns vei'], plan: 'grand', style: 'scandi', n: 'top', bal: 'balcony'}
];
// Plans: width W and depth D ranges (m), rooms (the Norwegian count: bedrooms + the living room), bedrooms.
const PLANS = {
  studio: {W: [3.7, 4.6], D: [4.9, 6.2], rooms: 1, beds: 0},
  one: {W: [4.0, 5.6], D: [9.0, 11.0], rooms: 2, beds: 1},
  two: {W: [6.4, 7.6], D: [9.0, 12.0], rooms: 3, beds: 2},
  loft: {W: [7.0, 9.4], D: [9.0, 11.6], rooms: 2, beds: 1},
  grand: {W: [9.4, 11.6], D: [10.0, 12.4], rooms: 4, beds: 3}
};
const STOREY = 3.1, FLOOR0 = .5, VF = 10.02, OUTER = .3, HALL_W = 2.2, HALL_D = 3.0, GAP = .5, END = .45, SPREAD = 60, MARGIN = 12, RISE = .6;
const ceilOf = style => style === 'loft' ? 3.2 : style === 'bourgeois' ? 3.0 : 2.6;
const floorFactor = n => n <= 4 ? [.9, .9, 1, 1.08, 1.16][n] : 1.16 + .015 * (n - 4);
// The size each wanted flat aims at, 0 = the plan's smallest, 1 = its largest: 'size' if given, else small / middle / large in turn
// (student studios are small).
const SIZES = {s: 0, m: .5, l: 1};
const sizeOf = (w, wi) => SIZES[w.size || (w.plan === 'studio' && w.style === 'student' ? 's' : 'sml'[wi % 3])];

function cityFlats({quiet = false} = {}) {
  const {DZ, districts} = loadMap(), {taken, points, doors: placeDoors} = othersOf(districts, DZ);
  const O = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)));
  // Addresses per building (the address point inside the outline).
  const addrOf = new Map();
  const grid = new Map(), key = (x, s) => `${Math.floor(x / 50)},${Math.floor(s / 50)}`;
  for (const d of districts) for (const b of d.buildings) {
    if (b.ring.length < 3) continue;let x0 = Infinity, x1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (const [x, s] of b.ring) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}
    b.box = [x0, s0, x1, s1];b.patch = d;
    for (let i = Math.floor(x0 / 50); i <= Math.floor(x1 / 50); i++) for (let j = Math.floor(s0 / 50); j <= Math.floor(s1 / 50); j++) {const k = `${i},${j}`;if (!grid.has(k)) grid.set(k, []);grid.get(k).push(b);}
  }
  const near = (x, s) => grid.get(key(x, s)) || [];
  for (const a of O.addr) for (const b of near(a[0], a[1])) {
    if (!DZ.covers(b.patch, a[0], a[1]) || !inPoly(a[0], a[1], b.ring)) continue;
    if (!addrOf.has(b)) addrOf.set(b, []);addrOf.get(b).push({x: a[0], s: a[1], street: a[2], no: a[3], post: a[4]});
  }
  const shopsNear = (x, s, r) => O.shops.filter(p => Math.abs(p[0] - x) < r && Math.abs(p[1] - s) < r && Math.hypot(p[0] - x, p[1] - s) < r);
  // Road pieces by 25 m cell, per patch (named streets only).
  const segGrid = new Map();
  for (const d of districts) {
    const g = new Map();segGrid.set(d, g);
    for (const r of d.roads) {
      if (!r.n || ['footway', 'path', 'steps', 'cycleway', 'rail', 'tram'].includes(r.k)) continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const a = [r.p[i], r.p[i + 1]], b2 = [r.p[i + 2], r.p[i + 3]], q = {a, b: b2, r};
        for (let x = Math.floor(Math.min(a[0], b2[0]) / 25) - 1; x <= Math.floor(Math.max(a[0], b2[0]) / 25) + 1; x++) for (let z = Math.floor(Math.min(a[1], b2[1]) / 25) - 1; z <= Math.floor(Math.max(a[1], b2[1]) / 25) + 1; z++) {const k = x + ',' + z;if (!g.has(k)) g.set(k, []);g.get(k).push(q);}
      }
    }
  }
  const segsNear = (d, p) => segGrid.get(d).get(Math.floor(p[0] / 25) + ',' + Math.floor(p[1] / 25)) || [];
  const insideAnyOther = (b, x, s) => near(x, s).some(o => o !== b && inPoly(x, s, o.ring));
  const chosen = [], used = new Set();
  const out = [];
  WANT.forEach((w, wi) => {
    const P = PLANS[w.plan], C = ceilOf(w.style), z = sizeOf(w, wi), Wwant = P.W[0] + (P.W[1] - P.W[0]) * z, Dwant = P.D[0] + (P.D[1] - P.D[0]) * z;let best = null;
    for (const [b, addrs] of addrOf) {
      const d = b.patch, ida = `${d.name}:${b.id}`;if (taken.has(ida) || used.has(b)) continue;
      const mine = addrs.filter(a => w.streets.includes(a.street));if (!mine.length) continue;
      const play = d.play, [bx0, bs0, bx1, bs1] = b.box;
      if (bx0 < play.x0 + MARGIN || bx1 > play.x1 - MARGIN || bs0 < play.s0 + MARGIN || bs1 > play.s1 - MARGIN) continue;
      if (chosen.some(c => Math.hypot(c.x - (bx0 + bx1) / 2, c.s - (bs0 + bs1) / 2) < SPREAD)) continue;
      if (points.some(p => Math.hypot(p[0] - (bx0 + bx1) / 2, p[1] - (bs0 + bs1) / 2) < 40)) continue;
      const ring = b.ring, n = ring.length;let cx = 0, cs = 0;for (const p of ring) {cx += p[0];cs += p[1];}cx /= n;cs /= n;
      const baseRel = DZ.height(d, cx, cs), topRel = baseRel + b.h;
      for (let e = 0; e < n; e++) {
        const A = ring[e], B = ring[(e + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (L < P.W[0] + HALL_W + GAP + 2 * END) continue;
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        let nIn = [-u[1], u[0]];if (!inPoly(mid[0] + nIn[0] * .4, mid[1] + nIn[1] * .4, ring)) nIn = [-nIn[0], -nIn[1]];
        const m = [-nIn[0], -nIn[1]];// outward
        if (w.face === 'south' && m[1] < .6) continue;
        // The wall faces one of the wanted streets: a road of that name 3–28 m out, nothing built in between.
        let faces = null;
        for (let k = 2; k <= 28 && !faces; k += 1) {
          const p = [mid[0] + m[0] * k, mid[1] + m[1] * k];if (insideAnyOther(b, p[0], p[1]) || inPoly(p[0], p[1], ring)) break;
          for (const q of segsNear(d, p)) {if (!w.streets.includes(q.r.n) && w.face !== 'south' && !w.anyRoad) continue;if (segDist(p, q.a, q.b) < (q.r.w || 6) / 2 + .6) {faces = {road: q.r, k};break;}}
        }
        if (!faces) continue;
        // The frame's turn: local z (v) = outward, local x (u) = (m.s, -m.x); flip u if the edge runs the other way.
        const ux = [m[1], -m[0]], flip = ux[0] * u[0] + ux[1] * u[1] < 0;
        // Points along the edge measured along ux from the edge start (in ux direction).
        const start = flip ? B : A;// the end where ux starts
        const at = (a, depth) => [start[0] + ux[0] * a - m[0] * depth, start[1] + ux[1] * a - m[1] * depth];// depth > 0 = into the building
        const rectIn = (a0, a1, d0, d1) => {
          // The edge of the rectangle every 0.3 m (the outline has no corner inside it, checked below, so the edge is enough).
          const na = Math.max(2, Math.ceil((a1 - a0) / .3)), nd = Math.max(2, Math.ceil((d1 - d0) / .3));
          for (let i = 0; i <= na; i++) for (const dd of [d0, d1]) {const p = at(a0 + (a1 - a0) * i / na, dd);if (!inPoly(p[0], p[1], ring)) return false;}
          for (let j = 0; j <= nd; j++) for (const a of [a0, a1]) {const p = at(a, d0 + (d1 - d0) * j / nd);if (!inPoly(p[0], p[1], ring)) return false;}
          // No corner of the outline inside the rectangle (a notch or a courtyard corner).
          for (const v of ring) {if (v === A || v === B) continue;const da = (v[0] - start[0]) * ux[0] + (v[1] - start[1]) * ux[1], dd = -((v[0] - start[0]) * m[0] + (v[1] - start[1]) * m[1]);if (da > a0 - .05 && da < a1 + .05 && dd > d0 - .05 && dd < d1 + .05) return false;}
          return true;
        };
        // Try the hall at either end of the flat and the flat at a few places along the wall.
        for (const W of [P.W[0], (P.W[0] + P.W[1]) / 2, P.W[1]].sort((a, b) => Math.abs(a - Wwant) - Math.abs(b - Wwant))) {
          if (W + HALL_W + GAP + 2 * END > L) continue;
          const tries = [];
          for (let f0 = END; f0 + W + END <= L + 1e-9; f0 += 1) {tries.push({f0, h0: f0 + W + GAP});tries.push({f0, h0: f0 - GAP - HALL_W});}
          for (const t of tries) {
            if (t.h0 < END || t.h0 + HALL_W > L - END) continue;
            if (!rectIn(t.h0, t.h0 + HALL_W, .05, HALL_D + .3)) continue;
            // Depth: as deep as fits up to the plan's most; the back wall is an outer wall when just beyond it is outside.
            if (!rectIn(t.f0 - .3, t.f0 + W + .3, .05, P.D[0] + OUTER * 2)) continue;
            let Dfit = P.D[0];for (let D = Dwant; D > P.D[0]; D -= .2) if (rectIn(t.f0 - .3, t.f0 + W + .3, .05, D + OUTER * 2)) {Dfit = D;break;}
            const backOut = [t.f0 + .4, t.f0 + W / 2, t.f0 + W - .4].every(a => {const p = at(a, Dfit + OUTER * 2 + .9);return !inPoly(p[0], p[1], ring);});
            // The street door: 6 m clear of every shop point, and the ground in front of it free.
            const door = at(t.h0 + HALL_W / 2, 0), outside = at(t.h0 + HALL_W / 2, -1.2);
            if (shopsNear(door[0], door[1], 6).length) continue;
            if (placeDoors.some(p => Math.hypot(p[0] - door[0], p[1] - door[1]) < 8)) continue;
            if (insideAnyOther(b, outside[0], outside[1])) continue;
            const doorRel = DZ.height(d, outside[0], outside[1]);
            // The hall's floor follows the street: the ground inside may rise only a little (steps lead up to the door).
            if (Math.max(...[[.2, .3], [2.0, .3], [.2, 2.8], [2.0, 2.8]].map(([a, dd]) => {const p = at(t.h0 + a, dd);return DZ.height(d, p[0], p[1]);})) - doorRel > RISE) continue;
            const storeys = Math.floor((topRel - doorRel - FLOOR0 - C - .5) / STOREY) + 1;
            let n = w.n === 'top' ? storeys : w.n === 'high' ? Math.max(2, storeys - 1) : w.n;
            if (n < 2 || n > storeys) continue;
            // Balcony / terrace: outside the outline, clear of other buildings.
            let bal = 0;
            if (w.bal) {
              const bw = w.bal === 'terrace' ? Math.min(W - .6, 7) : Math.min(3.2, W - 1.2), bd = w.bal === 'terrace' ? 2.4 : 1.4, b0 = r2(w.bal === 'terrace' ? (W - bw) / 2 : W - bw - .6);
              let ok = true;for (let a = b0; a <= b0 + bw + 1e-9 && ok; a += .3) for (let dd = .05; dd <= bd + .05 + 1e-9; dd += .3) {const p = at(t.f0 + a, -dd);if (inPoly(p[0], p[1], ring) || insideAnyOther(b, p[0], p[1])) {ok = false;break;}}
              if (!ok) continue;bal = [b0, r2(b0 + bw), bd];
            }
            const shopBelow = O.shops.some(p => inPoly(p[0], p[1], ring));
            const nearW = w.near ? Math.hypot(w.near[0] - cx, w.near[1] - cs) : 0;
            const score = (backOut ? 30 : 0) - Math.abs(Dfit - Dwant) * 2 - Math.abs(W - Wwant) * 4 + (w.shop && shopBelow ? 40 : 0) + (b.style === 'brick' && w.style === 'bourgeois' ? 10 : 0) + (b.style === 'modern' && (w.style === 'lux' || w.style === 'scandi') ? 6 : 0) - nearW * .05 - faces.k * .2 + (bal ? 5 : 0);
            if (!best || score > best.score) best = {score, b, d, e, W, D: Dfit, backOut, t, n, storeys, at, ux, m, start, doorRel, addrs: mine, bal, shopBelow, cx, cs};
          }
        }
      }
    }
    if (!best) {if (!quiet) console.log(`no building for #${wi} ${w.hood} ${w.streets.join(' / ')} ${w.plan}`);return;}
    used.add(best.b);chosen.push({x: best.cx, s: best.cs});
    const {at, t, W, D, n} = best, vb = r2(VF - D), r = Math.atan2(best.m[0], best.m[1]);
    // Frame origin: u = 0 at the flat's start (a = f0), v = 0 is VF + OUTER behind the facade.
    const o = at(t.f0, VF + OUTER);
    const door = at(t.h0 + HALL_W / 2, 0);
    const ad = best.addrs.slice().sort((p, q) => Math.hypot(p.x - door[0], p.s - door[1]) - Math.hypot(q.x - door[0], q.s - door[1]))[0];
    const area = Math.round(W * D);
    const ff = floorFactor(n) + (w.n === 'top' ? .1 : 0);
    const price = Math.round(area * 115 * ff * (PLACE[w.hood] || 1) * (STYLE_F[w.style] || 1) * (best.bal ? 1.05 : 1) / 100) * 100;
    const id = `c${String(out.length + 1).padStart(2, '0')}`, P0 = at(t.h0, 0), P1 = at(t.h0 + HALL_W, 0);
    out.push({id, k: 'city', d: best.d.name, b: best.b.id, n, side: 1, W: r2(W), vb, vf: VF, area, rooms: P.rooms, beds: P.beds, plan: w.plan === 'studio' ? 'studio' : 'band', style: w.style, ceil: ceilOf(w.style),
      back: best.backOut ? 1 : 0, bal: best.bal || 0, price, unit: `H${String(n).padStart(2, '0')}0${1 + (wi % 2)}`, street: ad.street, no: ad.no, post: ad.post, hood: w.hood, name: w.name || '',
      o: [r2(o[0]), r2(o[1])], r: r3(r), hall: {p0: [r2(P0[0]), r2(P0[1])], p1: [r2(P1[0]), r2(P1[1])], d: HALL_D, lift: best.storeys >= 6 || w.style === 'lux' || best.b.style === 'modern' ? 1 : 0},
      storeys: best.storeys, bh: best.b.h});
    if (!quiet) console.log(`${id} ${w.hood.padEnd(12)} ${ad.street} ${ad.no}`.padEnd(48) + ` ${w.plan.padEnd(6)} ${w.style.padEnd(9)} floor ${n}/${best.storeys} ${W.toFixed(1)}×${D.toFixed(1)} = ${area} m² ${best.backOut ? 'back' : '    '} ${best.bal ? 'bal' : '   '} ${price} kr  ${best.b.id} edge ${best.e}${best.shopBelow ? ' shop' : ''}`);
  });
  return out;
}

if (require.main === module) {
  if (process.argv.includes('--fetch')) fetchAsset().catch(e => {console.error(e);process.exit(1);});
  else {const list = cityFlats();console.log(`${list.length} city flats, ${Math.min(...list.map(h => h.area))}–${Math.max(...list.map(h => h.area))} m², ${Math.min(...list.map(h => h.price))}–${Math.max(...list.map(h => h.price))} kr`);}
}
module.exports = {ASSET, local, cityFlats, loadMap, othersOf, WANT, PLANS, STOREY, FLOOR0, HALL_W, HALL_D, inPoly};

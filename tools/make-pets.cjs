/* Dog parks, pet shops, tattoo and nail studios and gyms from OpenStreetMap (issue #260: a dog to walk, tattoos and nails,
 * a gym). Writes pets-data.js (window.PETS: the dog parks) and keeps the download for tools/make-places.cjs, which puts the
 * pet shops, studios and gyms into places-data.js as hand-placed rooms (after every other place, so nothing else moves).
 * Input (kept so the files can be made again without the network):
 *   assets/osm/studios-osm-2026-12-04.json.gz – shop=tattoo, shop=beauty, leisure=fitness_centre, shop=pet (points / centres)
 *   and leisure=dog_park (outlines) in the whole map (Overpass, ODbL 1.0).
 * Run: node tools/make-pets.cjs [--fetch]   then node tools/make-places.cjs, then python build.py
 * Local map coordinates: x east, s south, metres from Haarklous plass (59.936404 N, 10.776657 E).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/studios-osm-2026-12-04.json.gz');
const AGENT = 'haarklous-online/1.0 (game map build)';
const MIRRORS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const BBOX = '59.88,10.55,59.99,10.86';// every region of the map (old square, patches, the west, the north)
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [(lon - LON0) * KX, -(lat - LAT0) * 111320];
const KEEP = ['name', 'brand', 'shop', 'beauty', 'leisure', 'sport', 'opening_hours', 'addr:street', 'addr:housenumber', 'level', 'amenity', 'access', 'barrier'];

async function overpass(query) {
  for (let round = 0; round < 6; round++) for (const url of MIRRORS) {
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
  const q = `[out:json][timeout:170][bbox:${BBOX}];(nwr[shop=tattoo];nwr[shop=beauty];nwr[leisure=fitness_centre];nwr[shop=pet];);out tags center;way[leisure=dog_park];out tags geom;`;
  const els = await overpass(q);
  const list = els.filter(e => e.tags).map(e => {
    const t = {};for (const k of KEEP) if (e.tags[k] !== undefined) t[k] = e.tags[k];
    const lat = e.lat ?? e.center?.lat ?? (e.geometry ? e.geometry.reduce((a, p) => a + p.lat, 0) / e.geometry.length : null);
    const lon = e.lon ?? e.center?.lon ?? (e.geometry ? e.geometry.reduce((a, p) => a + p.lon, 0) / e.geometry.length : null);
    const o = {t: e.type[0], id: e.id, lat: +lat.toFixed(7), lon: +lon.toFixed(7), tags: t};
    if (e.geometry) o.ring = e.geometry.map(p => [+p.lat.toFixed(7), +p.lon.toFixed(7)]);
    return o;
  });
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify({source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), bbox: BBOX, list})));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${list.length} elements`);
}
function load() {return JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)).toString('utf-8'));}

// Is a point on the game's map? The old square, a district patch, or a tile of the west / north.
function mapTest() {
  globalThis.window = globalThis;
  const req = f => require(path.join(ROOT, f));
  req('surroundings-data.js');
  for (const f of fs.readdirSync(ROOT).filter(f => /-data\.js$/.test(f))) {const head = fs.readFileSync(path.join(ROOT, f), 'utf-8').slice(0, 300);if (/make-district\.py/.test(head)) req(f);}
  req('west-data.js');for (const f of ['north-data.js']) if (fs.existsSync(path.join(ROOT, f))) req(f);
  const MR = req('map-regions.js');MR.joinAll(globalThis);const WT = req('west-tiles.js'), idx = WT.index(globalThis.WEST);
  const DS = globalThis.DISTRICTS || [];
  return (x, s) => (Math.abs(x) < 740 && Math.abs(s) < 740) || DS.some(d => d.play && x >= d.play.x0 && x <= d.play.x1 && s >= d.play.s0 && s <= d.play.s1) || idx.at(x, s) >= 0;
}

async function main() {
  if (process.argv.includes('--fetch')) await fetchAsset();
  const A = load(), onMap = mapTest();
  // Dog parks: [name, centre x, centre s, ring as flat whole decimetres]. Only those on the map; tiny ones (< 150 m²) left out.
  const parks = [];
  for (const e of A.list.filter(e => e.tags.leisure === 'dog_park' && e.ring)) {
    const ring = e.ring.map(([la, lo]) => local(la, lo));if (ring.length > 3 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < .01) ring.pop();
    let area = 0, cx = 0, cs = 0;for (let i = 0; i < ring.length; i++) {const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];area += a * d - c * b;}
    for (const [x, s] of ring) {cx += x / ring.length;cs += s / ring.length;}
    area = Math.abs(area) / 2;
    if (area < 150 || !onMap(cx, cs)) {console.log('left out', e.tags.name || e.id, Math.round(area), 'm²', Math.round(cx), Math.round(cs));continue;}
    parks.push([e.tags.name || '', Math.round(cx), Math.round(cs), ring.flatMap(([x, s]) => [Math.round(x * 10), Math.round(s * 10)])]);
    console.log('dog park', e.tags.name || '(no name)', Math.round(area), 'm² at', Math.round(cx), Math.round(cs));
  }
  const head = `/* Generated by tools/make-pets.cjs (issue #260). Dog parks (leisure=dog_park) on the map.\n * ${A.source}. parks: [name, centre x, centre s, ring as whole decimetres x, s, x, s, …] (local metres: x east, s south of 17A). */\n`;
  fs.writeFileSync(path.join(ROOT, 'pets-data.js'), head + `(function (root) {const data = ${JSON.stringify({parks})};if (typeof module === 'object' && module.exports) module.exports = data;else root.PETS = data;})(typeof window === 'undefined' ? globalThis : window);\n`);
  console.log(`pets-data.js: ${parks.length} dog parks`);
}
if (require.main === module) main().catch(e => {console.error(e);process.exit(1);});
module.exports = {ASSET, load, local};

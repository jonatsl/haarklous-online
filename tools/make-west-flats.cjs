/* Flats for sale in the west of Oslo (issue #219): node tools/make-west-flats.cjs [--fetch]  ->  the "west" city flats of
 * homes-data.js (tools/make-homes.cjs writes the file: it calls westFlats() and puts its list after the other city flats).
 * Input (kept in assets/ so the list can be made again without the network):
 *   assets/osm/west-flats-osm-2026-12-03.json.gz – Overpass extract of five small areas (Majorstuen, Frogner, Skøyen, Jar,
 *     Bekkestua): address points (addr:street + addr:housenumber, nodes and building ways) and shop / amenity points.
 *     `--fetch` gets it again. Data (c) OpenStreetMap contributors, ODbL 1.0. (The west's own extract has no addresses.)
 *   west-data.js – the west's tiles (buildings, streets, ground); places-data.js – the west's walk-in places (kept clear).
 * The same rules as the district flats (tools/make-flats.cjs): a building with an address on one of the wanted streets, a
 * straight wall on that street long enough for the flat and its entrance hall, both inside the outline, the street door clear
 * of shops and of the places' doors, the hall's floor at most 0.6 m over the street. A west flat's building is its tile's
 * building `i` (homes-data: d 'west', b '<tile>:<i>'); it must lie 25 m inside its tile (the ground there is the tile's own).
 * Heights: the street surface the game builds (road-surface.js with the bridges' decks, as west-world.js).
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const ASSET = path.join(ROOT, 'assets/osm/west-flats-osm-2026-12-03.json.gz');
const AGENT = 'haarklous-online/1.0 (game map build)';
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const LAT0 = 59.936404, LON0 = 10.776657, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const local = (lat, lon) => [Math.round((lon - LON0) * KX * 10) / 10, Math.round(-(lat - LAT0) * 111320 * 10) / 10];
// The five areas (local centre, reach) and what is wanted in each: streets (the address's street; the flat's wall faces it), plan,
// style, floor (a number, 'top' or 'high'), balcony. Prices by area (kr per m² factor, as make-flats.cjs).
const AREAS = [
  {hood: 'Majorstuen', c: [-3300, 900], r: 450, f: 1.25, streets: ['Bogstadveien', 'Hegdehaugsveien', 'Valkyriegata', 'Jacob Aalls gate', 'Sorgenfrigata', 'Kirkeveien', 'Industrigata', 'Neuberggata', 'Schultz\' gate', 'Gørbitz\' gate', 'Professor Dahls gate', 'Bogstadveien'], plan: 'two', style: 'bourgeois', n: 3},
  {hood: 'Frogner', c: [-3450, 1700], r: 450, f: 1.35, streets: ['Frognerveien', 'Gyldenløves gate', 'Elisenbergveien', 'Thomas Heftyes gate', 'Gabels gate', 'Bygdøy allé', 'Niels Juels gate', 'Eckersbergs gate', 'Tidemands gate', 'Oscars gate', 'Gimleveien'], plan: 'grand', style: 'bourgeois', n: 3, name: 'Frogner flat'},
  {hood: 'Skøyen', c: [-5450, 1650], r: 450, f: 1.15, streets: ['Hoffsveien', 'Karenslyst allé', 'Drammensveien', 'Skøyen terrasse', 'Harbitzalléen', 'Monolittveien', 'Askekroken', 'Nedre Skøyen vei', 'Skøyenbrynet'], plan: 'one', style: 'scandi', n: 'high', bal: 'balcony'},
  {hood: 'Jar', c: [-8700, 1100], r: 450, f: 1.0, streets: ['Vollsveien', 'Jarveien', 'Bærumsveien', 'Jarbakken', 'Gamle Drammensvei', 'Nadderudveien'], plan: 'two', style: 'scandi', n: 2},
  {hood: 'Bekkestua', c: [-10400, 2150], r: 450, f: 1.05, streets: ['Gamle Ringeriksvei', 'Bekkestuveien', 'Jens Rings vei', 'Ringstabekkveien', 'Nadderudveien', 'Bærumsveien', 'Kirkeveien', 'Ringstadbekkveien'], plan: 'one', style: 'lux', n: 'high', bal: 'balcony'}
];

async function overpass(query) {
  for (let round = 0; round < 8; round++) for (const url of MIRRORS) {
    try {
      const r = await fetch(url, {method: 'POST', headers: {'User-Agent': AGENT, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(120000)});
      const text = await r.text();
      if (r.ok && text.trim().startsWith('{')) return JSON.parse(text).elements;
      console.log(`${new URL(url).host} busy (${r.status})`);
    } catch (e) {console.log(`${new URL(url).host}: ${e.message}`);}
    await new Promise(res => setTimeout(res, 5000));
  }
  throw new Error('Overpass did not answer');
}
async function fetchAsset() {
  const addr = [], shops = [];
  for (const A of AREAS) {
    const r = A.r + 60, lat0 = LAT0 - (A.c[1] + r) / 111320, lat1 = LAT0 - (A.c[1] - r) / 111320, lon0 = LON0 + (A.c[0] - r) / KX, lon1 = LON0 + (A.c[0] + r) / KX;
    const head = `[out:json][timeout:120][bbox:${[lat0, lon0, lat1, lon1].map(v => v.toFixed(5)).join(',')}];`;
    const els = await overpass(head + '(node["addr:housenumber"]["addr:street"];way["addr:housenumber"]["addr:street"];node[shop];node[amenity~"^(restaurant|cafe|bar|pub|fast_food|pharmacy|bank|ice_cream|post_office|dentist|doctors|clinic)$"];node[office];node[craft];);out tags center;');
    let na = 0, ns = 0;
    for (const e of els) {
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, t = e.tags || {};if (lat === undefined) continue;const p = local(lat, lon);
      if (t['addr:housenumber'] && t['addr:street']) {addr.push([p[0], p[1], t['addr:street'], t['addr:housenumber'], t['addr:postcode'] || '']);na++;}
      if (e.type === 'node' && (t.shop || t.amenity || t.office || t.craft)) {shops.push([p[0], p[1], t.shop || t.amenity || t.office || t.craft]);ns++;}
    }
    console.log(`${A.hood}: ${na} addresses, ${ns} shops`);
  }
  fs.writeFileSync(ASSET, zlib.gzipSync(JSON.stringify({source: 'OpenStreetMap contributors (ODbL 1.0), Overpass API ' + new Date().toISOString().slice(0, 10), addr, shops})));
  console.log(`Wrote ${path.relative(ROOT, ASSET)}: ${addr.length} addresses, ${shops.length} shops`);
}

// ---------- The west as the game builds it (Node) ----------
function loadWest() {
  globalThis.window = globalThis;
  require(path.join(ROOT, 'west-data.js'));
  const W = window.WEST, WT = require(path.join(ROOT, 'west-tiles.js')), RS = require(path.join(ROOT, 'road-surface.js')), ix = WT.index(W);
  const grids = new Map(), dec = new Map();
  const grid = k => {if (!grids.has(k)) grids.set(k, WT.heights(W.tiles[k], W.step));return grids.get(k);};
  const decoded = k => {if (!dec.has(k)) dec.set(k, WT.decode(W, W.tiles[k]));return dec.get(k);};
  const natural = (x, s) => {const k = ix.at(x, s);return k < 0 ? 0 : WT.heightOn(grid(k), x, s);};
  const MARGIN = 96, near96 = (a, b) => a.x0 <= b.x1 + MARGIN && b.x0 <= a.x1 + MARGIN && a.s0 <= b.s1 + MARGIN && b.s0 <= a.s1 + MARGIN, surfaces = new Map();
  const surfaceOf = k => {
    if (surfaces.has(k)) return surfaces.get(k);
    const t = W.tiles[k], x0 = t.x0 - MARGIN, s0 = t.s0 - MARGIN, x1 = t.x1 + MARGIN, s1 = t.s1 + MARGIN;
    const inBox = r => {for (let i = 0; i < r.p.length; i += 2) if (r.p[i] >= x0 - 30 && r.p[i] <= x1 + 30 && r.p[i + 1] >= s0 - 30 && r.p[i + 1] <= s1 + 30) return true;return false;};
    const near = W.tiles.map((u, j) => j).filter(j => j === k || near96(t, W.tiles[j])), roads = near.flatMap(j => decoded(j).roads).filter(inBox);
    const bridges = RS.bridgesOf({ways: near.flatMap(j => decoded(j).bridges || []).filter(inBox).map(b => [b.id, b.k, b.n, b.L, b.w, b.p, b.under])});
    const G = {id: 1000 + k, x0, s0, step: W.step, nx: Math.round((x1 - x0) / W.step) + 1, ns: Math.round((s1 - s0) / W.step) + 1, nat: (i, j, x, s) => natural(x, s)};
    const R = RS.create({natural, grids: [G], gridFor: (x, s) => x >= x0 && x <= x1 && s >= s0 && s <= s1 ? G : null, sets: [{roads, owns: (x, s) => ix.at(x, s) >= 0}], easeFrom: 0, bridges});
    surfaces.set(k, R);return R;
  };
  return {W, WT, ix, decoded, natural, built: (k, x, s) => surfaceOf(k).height(x, s)};
}

const inPoly = (x, s, o) => {let c = false;for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > s) !== (o[j][1] > s) && x < (o[j][0] - o[i][0]) * (s - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;return c;};
const segDist = (p, a, b) => {const dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L));return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - ds * t);};
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

function westFlats({quiet = false} = {}) {
  const F = require('./make-flats.cjs'), {PLANS, STOREY, FLOOR0, HALL_W, HALL_D} = F;
  const VF = 10.02, OUTER = .3, GAP = .5, END = .45, RISE = .6, INSIDE = 25;
  const ceilOf = style => style === 'loft' ? 3.2 : style === 'bourgeois' ? 3.0 : 2.6;
  const floorFactor = n => n <= 4 ? [.9, .9, 1, 1.08, 1.16][n] : 1.16 + .015 * (n - 4);
  const STYLE_F = {lux: 1.15, student: .85, loft: 1.05, bourgeois: 1.05, scandi: 1};
  const {W, ix, decoded, natural, built} = loadWest();
  const O = JSON.parse(zlib.gunzipSync(fs.readFileSync(ASSET)));
  // The west's walk-in places: their buildings are cut already, their doors kept 10 m clear.
  globalThis.window = globalThis;const PL = require(path.join(ROOT, 'places-data.js')), placeRows = (PL.west || []);
  const placeTaken = new Set(placeRows.map(r => `${r[15]}:${r[6]}`)), placeDoors = placeRows.map(r => [(r[7][0] + r[7][2]) / 2, (r[7][1] + r[7][3]) / 2]);
  const out = [];
  AREAS.forEach((w, wi) => {
    const P = PLANS[w.plan], C = ceilOf(w.style), Wwant = (P.W[0] + P.W[1]) / 2, Dwant = (P.D[0] + P.D[1]) / 2;let best = null;
    const tiles = W.tiles.map((t, k) => k).filter(k => {const t = W.tiles[k];return t.x0 < w.c[0] + w.r && t.x1 > w.c[0] - w.r && t.s0 < w.c[1] + w.r && t.s1 > w.c[1] - w.r;});
    for (const k of tiles) {
      const t = W.tiles[k], d = decoded(k), others = [k, ...W.tiles.map((u, j) => j).filter(j => j !== k && W.tiles[j].x0 <= t.x1 + 40 && t.x0 <= W.tiles[j].x1 + 40 && W.tiles[j].s0 <= t.s1 + 40 && t.s0 <= W.tiles[j].s1 + 40)];
      const allB = others.flatMap(j => decoded(j).buildings), roads = others.flatMap(j => decoded(j).roads).filter(r => r.n && !['footway', 'path', 'steps', 'cycleway', 'rail', 'tram'].includes(r.k));
      d.buildings.forEach((b, i) => {
        const ring = b.ring, n = ring.length;if (n < 3 || placeTaken.has(`${k}:${i}`)) return;
        let cx = 0, cs = 0;for (const p of ring) {cx += p[0];cs += p[1];}cx /= n;cs /= n;
        if (Math.hypot(cx - w.c[0], cs - w.c[1]) > w.r) return;
        if (ring.some(([x, s]) => x < t.x0 + INSIDE || x > t.x1 - INSIDE || s < t.s0 + INSIDE || s > t.s1 - INSIDE)) return;
        const addrs = O.addr.filter(a => Math.abs(a[0] - cx) < 80 && Math.abs(a[1] - cs) < 80 && inPoly(a[0], a[1], ring)).map(a => ({x: a[0], s: a[1], street: a[2], no: a[3], post: a[4]}));
        const mine = addrs.filter(a => w.streets.includes(a.street));if (!mine.length) return;
        const topRel = natural(cx, cs) + b.h;
        const insideOther = (x, s) => allB.some(o => o !== b && o.ring.length > 2 && inPoly(x, s, o.ring));
        for (let e = 0; e < n; e++) {
          const A = ring[e], B = ring[(e + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < P.W[0] + HALL_W + GAP + 2 * END) continue;
          const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
          let nIn = [-u[1], u[0]];if (!inPoly(mid[0] + nIn[0] * .4, mid[1] + nIn[1] * .4, ring)) nIn = [-nIn[0], -nIn[1]];
          const m = [-nIn[0], -nIn[1]];
          let faces = null;
          for (let q = 2; q <= 28 && !faces; q++) {
            const p = [mid[0] + m[0] * q, mid[1] + m[1] * q];if (inPoly(p[0], p[1], ring) || insideOther(p[0], p[1])) break;
            for (const r of roads) {if (!w.streets.includes(r.n)) continue;for (let j = 0; j + 3 < r.p.length; j += 2) if (segDist(p, [r.p[j], r.p[j + 1]], [r.p[j + 2], r.p[j + 3]]) < (r.w || 6) / 2 + .6) {faces = {road: r, k: q};break;}if (faces) break;}
          }
          if (!faces) continue;
          const ux = [m[1], -m[0]], flip = ux[0] * u[0] + ux[1] * u[1] < 0, start = flip ? B : A;
          const at = (a, depth) => [start[0] + ux[0] * a - m[0] * depth, start[1] + ux[1] * a - m[1] * depth];
          const rectIn = (a0, a1, d0, d1) => {
            const na = Math.max(2, Math.ceil((a1 - a0) / .3)), nd = Math.max(2, Math.ceil((d1 - d0) / .3));
            for (let ii = 0; ii <= na; ii++) for (const dd of [d0, d1]) {const p = at(a0 + (a1 - a0) * ii / na, dd);if (!inPoly(p[0], p[1], ring)) return false;}
            for (let j = 0; j <= nd; j++) for (const a of [a0, a1]) {const p = at(a, d0 + (d1 - d0) * j / nd);if (!inPoly(p[0], p[1], ring)) return false;}
            for (const v of ring) {if (v === A || v === B) continue;const da = (v[0] - start[0]) * ux[0] + (v[1] - start[1]) * ux[1], dd = -((v[0] - start[0]) * m[0] + (v[1] - start[1]) * m[1]);if (da > a0 - .05 && da < a1 + .05 && dd > d0 - .05 && dd < d1 + .05) return false;}
            return true;
          };
          for (const Wd of [P.W[0], (P.W[0] + P.W[1]) / 2, P.W[1]].sort((a, c) => Math.abs(a - Wwant) - Math.abs(c - Wwant))) {
            if (Wd + HALL_W + GAP + 2 * END > L) continue;
            const tries = [];for (let f0 = END; f0 + Wd + END <= L + 1e-9; f0 += 1) {tries.push({f0, h0: f0 + Wd + GAP});tries.push({f0, h0: f0 - GAP - HALL_W});}
            for (const tr of tries) {
              if (tr.h0 < END || tr.h0 + HALL_W > L - END) continue;
              if (!rectIn(tr.h0, tr.h0 + HALL_W, .05, HALL_D + .3)) continue;
              if (!rectIn(tr.f0 - .3, tr.f0 + Wd + .3, .05, P.D[0] + OUTER * 2)) continue;
              let Dfit = P.D[0];for (let D = Dwant; D > P.D[0]; D -= .2) if (rectIn(tr.f0 - .3, tr.f0 + Wd + .3, .05, D + OUTER * 2)) {Dfit = D;break;}
              const backOut = [tr.f0 + .4, tr.f0 + Wd / 2, tr.f0 + Wd - .4].every(a => {const p = at(a, Dfit + OUTER * 2 + .9);return !inPoly(p[0], p[1], ring);});
              const door = at(tr.h0 + HALL_W / 2, 0), outside = at(tr.h0 + HALL_W / 2, -1.2);
              if (O.shops.some(p => Math.hypot(p[0] - door[0], p[1] - door[1]) < 6)) continue;
              if (placeDoors.some(p => Math.hypot(p[0] - door[0], p[1] - door[1]) < 10)) continue;
              if (insideOther(outside[0], outside[1])) continue;
              const doorRel = built(k, outside[0], outside[1]);
              if (Math.max(...[[.2, .3], [2.0, .3], [.2, 2.8], [2.0, 2.8]].map(([a, dd]) => {const p = at(tr.h0 + a, dd);return built(k, p[0], p[1]);})) - doorRel > RISE) continue;
              const storeys = Math.floor((topRel - doorRel - FLOOR0 - C - .5) / STOREY) + 1;
              const fl = w.n === 'top' ? storeys : w.n === 'high' ? Math.max(2, storeys - 1) : w.n;
              if (fl < 2 || fl > storeys) continue;
              let bal = 0;
              if (w.bal) {
                const bw = Math.min(3.2, Wd - 1.2), bd = 1.4, b0 = r2(Wd - bw - .6);let ok = true;
                for (let a = b0; a <= b0 + bw + 1e-9 && ok; a += .3) for (let dd = .05; dd <= bd + .05 + 1e-9; dd += .3) {const p = at(tr.f0 + a, -dd);if (inPoly(p[0], p[1], ring) || insideOther(p[0], p[1])) {ok = false;break;}}
                if (!ok) continue;bal = [b0, r2(b0 + bw), bd];
              }
              const score = (backOut ? 30 : 0) - Math.abs(Dfit - Dwant) * 2 - Math.abs(Wd - Wwant) * 4 + (b.style === 'brick' && w.style === 'bourgeois' ? 10 : 0) - Math.hypot(cx - w.c[0], cs - w.c[1]) * .03 - faces.k * .2 + (bal ? 5 : 0);
              if (!best || score > best.score) best = {score, k, i, b, W: Wd, D: Dfit, backOut, t: tr, n: fl, storeys, at, m, addrs: mine, bal, cx, cs};
            }
          }
        }
      });
    }
    if (!best) {if (!quiet) console.log(`no building in ${w.hood}`);return;}
    const {at, t, W: Wd, D, n} = best, vb = r2(VF - D), r = Math.atan2(best.m[0], best.m[1]);
    const o = at(t.f0, VF + OUTER), door = at(t.h0 + HALL_W / 2, 0);
    const ad = best.addrs.slice().sort((p, q) => Math.hypot(p.x - door[0], p.s - door[1]) - Math.hypot(q.x - door[0], q.s - door[1]))[0];
    const area = Math.round(Wd * D), price = Math.round(area * 115 * (floorFactor(n) + (w.n === 'top' ? .1 : 0)) * w.f * (STYLE_F[w.style] || 1) * (best.bal ? 1.05 : 1) / 100) * 100;
    const id = `w${String(out.length + 1).padStart(2, '0')}`, P0 = at(t.h0, 0), P1 = at(t.h0 + HALL_W, 0);
    out.push({id, k: 'city', d: 'west', b: `${best.k}:${best.i}`, n, side: 1, W: r2(Wd), vb, vf: VF, area, rooms: P.rooms, beds: P.beds, plan: w.plan === 'studio' ? 'studio' : 'band', style: w.style, ceil: ceilOf(w.style),
      back: best.backOut ? 1 : 0, bal: best.bal || 0, price, unit: `H${String(n).padStart(2, '0')}0${1 + (wi % 2)}`, street: ad.street, no: ad.no, post: ad.post, hood: w.hood, name: w.name || '',
      o: [r2(o[0]), r2(o[1])], r: r3(r), hall: {p0: [r2(P0[0]), r2(P0[1])], p1: [r2(P1[0]), r2(P1[1])], d: HALL_D, lift: best.storeys >= 6 || w.style === 'lux' ? 1 : 0},
      storeys: best.storeys, bh: best.b.h});
    if (!quiet) console.log(`${id} ${w.hood.padEnd(11)} ${ad.street} ${ad.no}`.padEnd(46) + ` ${w.plan.padEnd(6)} ${w.style.padEnd(9)} floor ${n}/${best.storeys} ${Wd.toFixed(1)}×${D.toFixed(1)} = ${area} m² ${best.backOut ? 'back' : '    '} ${best.bal ? 'bal' : '   '} ${price} kr  tile ${best.k} building ${best.i}`);
  });
  return out;
}

if (require.main === module) {
  if (process.argv.includes('--fetch')) fetchAsset().catch(e => {console.error(e);process.exit(1);});
  else {const list = westFlats();console.log(`${list.length} west flats`);}
}
module.exports = {ASSET, AREAS, westFlats};

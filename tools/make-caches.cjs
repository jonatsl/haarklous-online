/* Makes caches-data.js (issue #263, idea 20): the geocaches hidden all over the map.
 * Each cache has a hand-picked real place (an anchor in local metres: x east, s south of Haarklous plass, taken from the
 * OpenStreetMap names in the game's own data: parks, lakes, viewpoints, landmarks), a short hint, a difficulty (1-5), what it is
 * hidden by (t: at the foot of a tree, w: against a building wall, r: under a little pile of stones) and a small prize in kroner
 * (0 = none). The tool looks for the real spot near the anchor in the map data:
 *   t  the nearest tree of the map (the trees the game plants) with free ground 0.8 m from its trunk;
 *   w  the nearest building wall with free ground 0.35 m out from it;
 *   r  the nearest free ground (2 m from buildings and roads).
 * Free = inside the walkable world, not in a building, not on a carriageway or tram track, not in Akerselva, not in a lake or a
 * pond (water areas) and not in the sea. tests/caches.test.cjs checks every cache again with check() below.
 * Inputs: the game's own data files (no network). Run: node tools/make-caches.cjs   (then python build.py)
 * Map data (c) OpenStreetMap contributors, ODbL 1.0.
 */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'caches-data.js');

// [id, name, x, s, kind, difficulty, prize kr, hint]
const LIST = [
  // ---- Torshov, Sagene, Grünerløkka, Tøyen, Gamle Oslo (the old map and its patches) ----
  ['torshovdalen', 'Torshovdalen', 54, 168, 't', 1, 20, 'In the green valley below Torshov. A tree on the grass slope keeps it.'],
  ['muselunden', 'Muselunden', 485, -346, 't', 2, 0, 'The disc golf park. Look at the foot of a tree, away from the baskets.'],
  ['myralokka', 'Myraløkka', -1063, 137, 't', 1, 0, 'A quiet green park by the river at Sagene. Under a tree.'],
  ['hallen', 'Hallénparken', -735, 593, 't', 2, 0, 'A little park between the old blocks. Roots and shade.'],
  ['iladalen', 'Iladalen park', -1382, 509, 't', 2, 30, 'The long park by Akerselva at Ila. One tree hides more than leaves.'],
  ['birkelunden', 'Birkelunden', -954, 1124, 't', 1, 0, 'The square park with the old trees and the Sunday market. Low down by a trunk.'],
  ['olafryes', 'Olaf Ryes plass', -1038, 1489, 't', 1, 20, 'The heart of Grünerløkka. By a tree, not by the fountain.'],
  ['sofienberg', 'Sofienbergparken', -691, 1506, 't', 2, 0, 'The big lawn by the old church. Lie in the grass and look at the trees.'],
  ['schous', 'Schous plass', -916, 1747, 'w', 2, 0, 'Table tennis and benches. The cache leans on a wall by the square.'],
  ['nedrefoss', 'Nedre Foss', -1298, 1606, 'r', 3, 40, 'You hear the falls. A small pile of stones by the river park.'],
  ['botanisk', 'Botanisk hage', -365, 2085, 't', 2, 40, 'The Botanical garden at Tøyen. Among the named trees, one has a secret.'],
  ['toyenparken', 'Tøyenparken', 84, 1829, 't', 1, 0, 'The wide slope above Tøyen. A tree near the top of the hill.'],
  ['kampen', 'Kampen park', 220, 2318, 'r', 3, 0, 'On the rocky hill at Kampen. Stones on stones.'],
  ['vaterland', 'Vaterlandsparken', -1074, 2594, 'w', 2, 0, 'Where the river goes under the city. Against a wall by the park.'],
  ['middelalder', 'Middelalderparken', -734, 3550, 'r', 3, 50, 'Oslo began here, a thousand years ago. Among the old stones.'],
  ['sorenga', 'Sørenga', -1206, 3751, 'r', 2, 0, 'The new park by the sea pool. A few stones in the park.'],
  ['jordal', 'Jordal park', 436, 2983, 't', 1, 0, 'By Jordal Amfi and the skate park. A tree on the edge of the lawn.'],
  ['valerenga', 'Vålerenga park', 603, 3280, 't', 2, 0, 'Old wooden houses all round. Look under a tree in the park.'],
  ['kvaerner', 'Kværnerparken', 922, 3756, 't', 3, 30, 'Down in the valley by the old works. A tree near the brook.'],
  ['sinsen', 'Sinsenparken', 510, 345, 't', 1, 0, 'A small park at Sinsen. The tree by the path.'],
  ['frydenberg', 'Frydenbergparken', 708, 874, 'w', 2, 0, 'The water mirror in the new blocks. Look along a wall.'],
  // ---- Storo, Nydalen, Grefsen, Kjelsås ----
  ['disenjordet', 'Disenjordet', 675, -1076, 't', 1, 0, 'The big open field by Storo, where the paragliders land. A tree at its edge.'],
  ['nydalen', 'Nydalen', -664, -1448, 't', 2, 0, 'Between the glass offices by the river. A tree in the little park.'],
  ['grefsenview', 'Grefsenkollen viewpoint', 1317, -2249, 'r', 2, 60, 'Oslo at your feet. A few stones near the bare rock with the view.'],
  ['grefsenkafe', 'Grefsenkollen restaurant', 1514, -2514, 'w', 2, 0, 'Waffles and a view. Against the dark timber wall of the old restaurant.'],
  ['trollvann', 'Trollvann', 1783, -2763, 'r', 3, 40, 'A small lake in the forest behind Grefsenkollen. A pile of stones above the shore.'],
  ['linderudkollen', 'Linderudkollen', 2066, -3865, 't', 4, 80, 'The old ski jump in the woods. Climb up and look at the trees round it.'],
  ['kjelsas', 'Frysja, Kjelsås', -60, -3300, 'r', 3, 0, 'Where Akerselva starts its run to the sea, by the old factory town. Stones near the river.'],
  ['grefsenplata', 'Sverre Enevolds plass', 616, -2032, 't', 2, 0, 'A green square up at Grefsen. Under a tree.'],
  // ---- North: Sognsvann, Holmenkollen, Tryvann, Frognerseteren ----
  ['sognsvann', 'Sognsvann, the south end', -2939, -3755, 'r', 1, 20, 'Everyone walks round the lake. Start at the south end: stones near a grill place.'],
  ['sognsvann2', 'Sognsvann, the far side', -2809, -4836, 'r', 3, 40, 'The north end of the lake, where the forest starts. A pile of stones off the path.'],
  ['holmenkapell', 'Holmenkollen kapell', -5816, -3257, 'w', 2, 0, 'The dark timber chapel by the ski jump. Against a timber wall.'],
  ['holmendammen', 'Holmendammen', -5389, -1093, 't', 2, 0, 'A small pond with ducks below Holmenkollen. A tree on the bank.'],
  ['tryvann', 'Tryvannstårnet', -5990, -5385, 'r', 3, 50, 'The highest point of Oslo. Stones near the foot of the tall tower.'],
  ['frognerseteren', 'Frognerseteren', -5530, -4599, 'w', 3, 50, 'Apple cake and a dragon-head roof. Against a wall of the old restaurant.'],
  ['hovseter', 'Hovseterdalen', -7125, -1551, 't', 2, 0, 'A green valley in the west. A tree by the open field.'],
  ['lorttjern', 'Lorttjern', -3923, -6330, 'r', 5, 100, 'Deep in Nordmarka, north of Sognsvann: a small tarn in the forest. Stones near the water. Bring good shoes.'],
  // ---- West: Frognerparken, the palace, St. Hanshaugen, Bygdøy, Fornebu, Snarøya ----
  ['monolitten', 'Vigelandsparken, the Monolith', -4258, 1047, 't', 2, 30, 'Over a hundred people carved in one stone. A tree near the plateau.'],
  ['vigelandsbroen', 'Vigelandsparken, the bridge', -4104, 1127, 't', 2, 0, 'The bridge with the statues, Sinnataggen too. A tree near its west end.'],
  ['frognerparken', 'Frognerparken', -3919, 853, 't', 1, 0, 'Oslo’s biggest park. A tree near the car park by the gate.'],
  ['slottsparken', 'Slottsparken', -2550, 2100, 't', 2, 30, 'The King’s park, open to all. A tree on the slope below the palace.'],
  ['hanshaugen', 'St. Hanshaugen', -2042, 1136, 't', 2, 0, 'A hill park with a view and a tower. A tree on the slope.'],
  ['oscarshall', 'Oscarshall', -4710, 2909, 'r', 3, 50, 'A little royal summer castle on Bygdøy. Stones in the grass near the castle.'],
  ['bygdoysjobad', 'Bygdøy sjøbad', -6179, 2916, 'r', 3, 0, 'Rocks and a bathing beach on Bygdøy. A pile of stones above the water.'],
  ['huk', 'Huk', -5621, 4454, 't', 2, 30, 'The beaches at the south tip of Bygdøy. A tree on the big lawn.'],
  ['nansenparken', 'Nansenparken (the old runway)', -8929, 4437, 'r', 2, 0, 'Planes landed here until 1998. Stones in the park on the old runway.'],
  ['pelvikodden', 'Pelvikodden', -7954, 5363, 'r', 3, 0, 'A small beach at Fornebu. Stones above the sand.'],
  ['langodden', 'Langodden', -9666, 5818, 'r', 4, 60, 'A long point of rock on Snarøya. Stones near the end.'],
  ['paradisbukta', 'Paradisbukta', -10028, 6862, 'r', 4, 80, 'A nature reserve on Snarøya. A pile of stones above the bay.'],
  // ---- East: Ekeberg, Østensjøvannet, Groruddalen ----
  ['ekebergparken', 'Ekebergparken', -949, 4208, 't', 2, 30, 'Sculptures in the forest above the city. A tree near the museum.'],
  ['ekebergsletta', 'Ekebergsletta', 299, 4694, 't', 1, 0, 'Football and cricket fields. A tree on the edge of the field.'],
  ['gradmaling', 'The 1864 stone, Ekeberg', -385, 4414, 'r', 3, 40, 'Here Norway was measured in 1864. Near the old stone.'],
  ['ostensjo', 'Østensjøvannet', 2950, 4520, 'r', 3, 50, 'A lake full of birds. Stones near its north end, away from the reeds.'],
  ['lunden', 'Lunden', 2567, 2337, 't', 1, 0, 'A green corner in the east of the city. Under a tree.'],
  ['veitvet', 'Veitvetparken', 4009, -568, 'r', 1, 0, 'A long park at Veitvet. A few stones by the path.'],
  ['groruddammen', 'Groruddammen', 5562, -2416, 'r', 3, 40, 'A pond at the far end of Groruddalen. Stones on the bank.'],
  ['ulsrudvannet', 'Ulsrudvannet', 4830, 5384, 'r', 3, 0, 'A forest lake with a beach in the south-east. Stones above the shore.']
];

// ---------- The map ----------
let cached = null;
function map() {
  if (cached) return cached;
  globalThis.window = globalThis;
  for (const f of ['west-data.js', 'north-data.js', 'east-data.js', 'fjord-data.js']) require(path.join(ROOT, f));
  require(path.join(ROOT, 'map-regions.js')).joinAll(globalThis);
  require(path.join(ROOT, 'holmenkollen-data.js'));
  const Wd = require('./make-oddjobs.cjs').world();
  const {pairs, inside, dist, segPt, districts} = Wd;
  const boxOf = ring => {let x0 = 1e9, s0 = 1e9, x1 = -1e9, s1 = -1e9;for (const [x, s] of ring) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}return {x0, s0, x1, s1};};
  const ringOf = o => Array.isArray(o[0]) ? o : pairs(o);
  // The sea and the lakes: the patches' sea rings and water areas, the tiles' sea rings (the tiles' areas come with westTile).
  const patchSea = districts.flatMap(d => (d.sea || []).map(o => {const r = ringOf(o);return {ring: r, box: boxOf(r)};}));
  const tileSea = new Map();
  const seaOf = k => {if (!tileSea.has(k)) tileSea.set(k, (Wd.WT.decode(Wd.W, Wd.W.tiles[k]).sea || []).map(o => {const r = ringOf(o);return {ring: r, box: boxOf(r)};}));return tileSea.get(k);};
  const inRings = (list, p) => list.some(b => p[0] >= b.box.x0 && p[0] <= b.box.x1 && p[1] >= b.box.s0 && p[1] <= b.box.s1 && inside(p, b.ring));
  const nearRing = (list, p, m) => list.some(b => p[0] >= b.box.x0 - m && p[0] <= b.box.x1 + m && p[1] >= b.box.s0 - m && p[1] <= b.box.s1 + m && (inside(p, b.ring) || edge(p, b.ring) < m));
  const edge = (p, ring) => {let m = 1e9;for (let i = 0; i < ring.length; i++) m = Math.min(m, dist(p, segPt(p, ring[i], ring[(i + 1) % ring.length])));return m;};
  const waterAreas = p => {const k = Wd.westAt(p[0], p[1]);if (k >= 0) return Wd.westTile(k).areas.filter(a => a.k === 'water');return Wd.D.areas.filter(a => a.k === 'water').map(a => ({ring: pairs(a.o)})).concat(districts.flatMap(d => d.areas.filter(a => a.k === 'water').map(a => ({ring: ringOf(a.o)})))).map(a => ({...a, box: a.box || boxOf(a.ring)}));};
  const seaAt = p => {const k = Wd.westAt(p[0], p[1]);return k >= 0 ? seaOf(k) : patchSea;};
  // The west's and the regions' landmarks (the palace, the Monolith, Tryvannstårnet, …): kept clear.
  const marks = (Wd.W.landmarks || []).map(l => l.ring ? {ring: ringOf(l.ring)} : l.c ? {c: l.c, r: Math.max(10, (l.w || 0) / 2 + 3)} : null).filter(Boolean);
  // Why a point is not a good place for a cache box ('' = good). m: the clearance from water, roads and buildings.
  function check(p, {building = .25, road = 1, water = 1.5} = {}) {
    if (!Wd.walkable(p[0], p[1])) return 'outside';
    if (Wd.inBuilding(p, building)) return 'building';
    if (marks.some(l => l.ring ? (inside(p, l.ring) || edge(p, l.ring) < 2) : dist(p, l.c) < l.r)) return 'landmark';
    if (Wd.roadEdge(p).d < road) return 'road';
    if (Wd.inWater(p, water)) return 'river';
    if (nearRing(waterAreas(p), p, water)) return 'water';
    if (nearRing(seaAt(p), p, water)) return 'sea';
    return '';
  }
  const where = p => {const k = Wd.westAt(p[0], p[1]);if (k >= 0) {const t = Wd.W.tiles[k];return t.region || 'west';}if (Math.abs(p[0]) <= 740 && Math.abs(p[1]) <= 740) return 'old square';const d = districts.find(d => d.play && p[0] >= d.play.x0 && p[0] <= d.play.x1 && p[1] >= d.play.s0 && p[1] <= d.play.s1);return d ? d.name : '?';};
  // The trees near a point (old square, patches, the tile's).
  function treesNear(p, r) {
    const k = Wd.westAt(p[0], p[1]), list = k >= 0 ? Wd.westTile(k).trees : Wd.trees;
    return list.filter(t => Math.abs(t[0] - p[0]) < r && Math.abs(t[1] - p[1]) < r).map(t => ({t, d: dist(t, p)})).sort((a, b) => a.d - b.d).map(e => e.t);
  }
  void inRings;
  cached = {Wd, check, where, treesNear};
  return cached;
}

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
function place(M, [id, name, x, s, kind, D]) {
  const {Wd, check, treesNear} = M, A = [x, s];
  if (kind === 't') {
    for (const t of treesNear(A, 70)) {
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * 2 * Math.PI, p = [t[0] + Math.cos(a) * .8, t[1] + Math.sin(a) * .8];
        if (!check(p, {road: 2}) && Wd.pathDist(p) > 1.2) return {p, yaw: Math.atan2(p[0] - t[0], p[1] - t[1]), by: t, d: Wd.dist(p, A)};
      }
    }
    throw new Error(`${id} (${name}): no free tree within 70 m of ${x}, ${s}`);
  }
  if (kind === 'w') {
    let best = null;
    for (const b of Wd.bldg.concat(Wd.westAt(x, s) >= 0 ? Wd.westTile(Wd.westAt(x, s)).bldg : [])) {
      if (b.box.x1 < x - 80 || b.box.x0 > x + 80 || b.box.s1 < s - 80 || b.box.s0 > s + 80) continue;
      const ring = b.ring;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], L = Wd.dist(a, c);if (L < 2.5) continue;
        const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];let n = [-u[1], u[0]];
        const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];if (Wd.inside([mid[0] + n[0] * .3, mid[1] + n[1] * .3], ring)) n = [-n[0], -n[1]];
        for (let k = 1; k <= L - 1; k += .5) {
          const q = [a[0] + u[0] * k, a[1] + u[1] * k], d = Wd.dist(q, A);if (best && d >= best.d) continue;
          const p = [q[0] + n[0] * .35, q[1] + n[1] * .35], o = [q[0] + n[0] * 1.6, q[1] + n[1] * 1.6];
          if (Wd.inBuilding(p, 0) || Wd.inBuilding(o, .3) || check(p, {building: -1, road: 1.5}) || check(o, {road: 1})) continue;
          if (Wd.doors.some(e => Wd.dist(e, q) < 4) || Wd.placeDoors.some(e => Wd.dist(e, q) < 5)) continue;
          best = {p, yaw: Math.atan2(n[0], n[1]), d};
        }
      }
    }
    if (!best) throw new Error(`${id} (${name}): no free wall within 80 m of ${x}, ${s}`);
    return best;
  }
  for (let d = 0; d <= 70; d += .5) {
    const n = Math.max(1, Math.round(2 * Math.PI * d / .5));
    for (let i = 0; i < n; i++) {const a = i / n * 2 * Math.PI + d, p = [x + Math.cos(a) * d, s + Math.sin(a) * d];if (!check(p, {building: 2, road: 2.5, water: 2}) && Wd.pathDist(p) > 1.5) return {p, yaw: a, d};}
  }
  throw new Error(`${id} (${name}): no free ground within 70 m of ${x}, ${s}`);
}

function plan() {
  rows.length = fails.length = 0;const M = map(), out = {ids: [], names: [], hints: [], p: []};
  for (const row of LIST) {
    const [id, name, , , kind, D, prize, hint] = row;let r;
    try {r = place(M, row);} catch (e) {fails.push(e.message);continue;}
    out.ids.push(id);out.names.push(name);out.hints.push(hint);
    out.p.push(r1(r.p[0]), r1(r.p[1]), r2(((r.yaw % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI), 'twr'.indexOf(kind), D, prize);
    r.where = M.where(r.p);rows.push({id, kind, D, prize, where: r.where, moved: Math.round(r.d)});
  }
  return out;
}
const rows = [], fails = [];

if (require.main === module) {
  const out = plan();
  if (fails.length) {console.log(fails.join(' | '));process.exit(1);}
  const text = `/* Generated by tools/make-caches.cjs (issue #263): the geocaches. Map data (c) OpenStreetMap contributors, ODbL 1.0.
 * Local metres: x east, s south of Haarklous plass. p: per cache [x, s, yaw (the way the box faces), kind (0 tree, 1 wall,
 * 2 stones), difficulty 1-5, prize kr]; ids, names and hints in the same order. */
(function (root) {const data = ${JSON.stringify(out)};if (typeof module === 'object' && module.exports) module.exports = data;else root.CACHES = data;})(typeof window === 'undefined' ? globalThis : window);
`;
  fs.writeFileSync(OUT, text);
  for (const r of rows) console.log(`${r.id.padEnd(16)} ${'twr'[r.kind] || r.kind} D${r.D} ${String(r.prize).padStart(3)} kr  ${r.where.padEnd(12)} ${r.moved} m from the anchor`);
  const parts = {};for (const r of rows) parts[r.where] = (parts[r.where] || 0) + 1;
  console.log(`${rows.length} caches -> ${path.relative(ROOT, OUT)} (${text.length} bytes)`, parts);
}
module.exports = {LIST, map, plan};

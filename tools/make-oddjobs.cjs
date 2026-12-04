/* Makes oddjobs-data.js (issue #225): where the job boards (posters, columns, notice boards, screens) stand and where the
 * 15 odd jobs happen – each start, and the spots a job needs (bottles in a park, tagged utility boxes, a dog's sniffing
 * posts, a lost cat's hiding places, the stand of a Christmas-tree seller …).
 * Every spot is searched near a hand-picked real place (an anchor in local metres: x east, s south of Haarklous plass) and
 * must be free: not in a building or landmark, not on a carriageway or tram track, not in Akerselva, not on the river path
 * (unless asked), away from trees, lamps, stops, bike docks and street doors, and inside the walkable world.
 * Inputs: the game's own data files (no network). Run: node tools/make-oddjobs.cjs   (then python build.py)
 * Used by tests/oddjobs.test.cjs too: require('./tools/make-oddjobs.cjs').world() -> the checks.
 */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'oddjobs-data.js');

let cached = null;
function world() {
  if (cached) return cached;
  globalThis.window = globalThis;
  for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'akerselva-data.js',
    'west-data.js', 'river-path-data.js', 'jobs-data.js', 'rides-data.js']) require(path.join(ROOT, f));
  const District = require(path.join(ROOT, 'district.js')), WT = require(path.join(ROOT, 'west-tiles.js')), Kayak = require(path.join(ROOT, 'game-kayak.js'));
  const TT = require(path.join(ROOT, 'transit-timetable.js')), TRANSIT = require(path.join(ROOT, 'transit-data.js')), GP = require(path.join(ROOT, 'game-places.js')), PLACES = require(path.join(ROOT, 'places-data.js'));
  const D = window.SURROUNDINGS, districts = window.DISTRICTS.map(d => District.decode(d)), W = window.WEST, ix = WT.index(W), R = Kayak.river(window.AKERSELVA), RP = window.RIVER_PATH;
  const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
  const boxOf = ring => {let x0 = 1e9, s0 = 1e9, x1 = -1e9, s1 = -1e9;for (const [x, s] of ring) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}return {x0, s0, x1, s1};};
  const inside = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
  const segPt = (p, a, b) => {const dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L));return [a[0] + dx * t, a[1] + ds * t, t];};
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Buildings and landmarks of the old square and the patches (rings), the west's per tile when asked.
  const rings = [...D.buildings.map(b => pairs(b.r.o)), pairs(D.ownLocal)];
  for (const d of districts) {for (const b of d.buildings) rings.push(b.ring);for (const l of d.landmarks || []) rings.push(Array.isArray(l.ring[0]) ? l.ring : pairs(l.ring));}
  const bldg = rings.filter(r => r.length >= 3).map(ring => ({ring, box: boxOf(ring)}));
  const CAR = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service', 'tram', 'rail']);
  const segsOf = roads => {const o = [];for (const r of roads) {if (!r.p || r.p.length < 4) continue;for (let i = 0; i + 3 < r.p.length; i += 2) o.push({a: [r.p[i], r.p[i + 1]], b: [r.p[i + 2], r.p[i + 3]], w: r.w || 6, k: r.k, n: r.n || '', car: CAR.has(r.k)});}return o;};
  const segs = segsOf([...D.roads, ...districts.flatMap(d => d.roads)]);
  const areas = [...D.areas.map(a => ({k: a.k, ring: pairs(a.o)})), ...districts.flatMap(d => d.areas.map(a => ({k: a.k, ring: Array.isArray(a.o[0]) ? a.o : pairs(a.o)})))].map(a => ({...a, box: boxOf(a.ring)}));
  const westCache = new Map();
  function westTile(k) {
    if (!westCache.has(k)) {const d = WT.decode(W, W.tiles[k]);westCache.set(k, {bldg: d.buildings.map(b => ({ring: b.ring, box: boxOf(b.ring)})), segs: segsOf(d.roads), areas: d.areas.map(a => ({k: a.k, ring: pairs(a.o), box: boxOf(pairs(a.o))})), trees: d.trees.map(t => [t.x, t.s])});}
    return westCache.get(k);
  }
  const oldSquare = (x, s) => Math.abs(x) <= 740 && Math.abs(s) <= 740;
  const patchOf = (x, s) => districts.find(d => d.play && x >= d.play.x0 + 3 && x <= d.play.x1 - 3 && s >= d.play.s0 + 3 && s <= d.play.s1 - 3);
  const westAt = (x, s) => oldSquare(x, s) || patchOf(x, s) ? -1 : ix.at(x, s);
  const walkable = (x, s) => oldSquare(x, s) || !!patchOf(x, s) || ix.at(x, s) >= 0;
  const near = (list, p, r) => list.filter(b => p[0] > b.box.x0 - r && p[0] < b.box.x1 + r && p[1] > b.box.s0 - r && p[1] < b.box.s1 + r);
  const edgeDist = (p, ring) => {let m = 1e9;for (let i = 0; i < ring.length; i++) m = Math.min(m, dist(p, segPt(p, ring[i], ring[(i + 1) % ring.length])));return m;};
  function buildingsAt(p) {const k = westAt(p[0], p[1]);return k >= 0 ? westTile(k).bldg : bldg;}
  // In a building, or closer than margin to one.
  const inBuilding = (p, margin = 0) => near(buildingsAt(p), p, margin + 1).some(b => inside(p, b.ring) || (margin > 0 && edgeDist(p, b.ring) < margin));
  const buildingDist = p => {let m = 1e9;for (const b of near(buildingsAt(p), p, 30)) m = Math.min(m, inside(p, b.ring) ? 0 : edgeDist(p, b.ring));return m;};
  const segsAt = p => {const k = westAt(p[0], p[1]);return k >= 0 ? westTile(k).segs : segs;};
  // Distance from the edge of the nearest carriageway or track (negative: on it).
  function roadEdge(p) {let m = 1e9, best = null;for (const sg of segsAt(p)) {if (!sg.car) continue;const q = segPt(p, sg.a, sg.b), d = dist(p, q) - sg.w / 2;if (d < m) {m = d;best = {sg, q};}}return {d: m, near: best};}
  const areaAt = p => {const k = westAt(p[0], p[1]);const list = k >= 0 ? westTile(k).areas : areas;const a = near(list, p, 0).filter(a => inside(p, a.ring));return a.length ? a[a.length - 1].k : '';};
  // Akerselva: in the water (or within m of it).
  function inWater(p, m = .5) {const L = R.locate(p[0], p[1]);if (L.t <= 1 || L.t >= R.length - 1) return false;const half = L.n < 0 ? L.c.wl : L.c.wr;return Math.abs(L.n) < half + m;}
  const pathPts = pairs(RP.pts);
  const pathDist = p => {let m = 1e9;for (let i = 0; i + 1 < pathPts.length; i++) {const a = pathPts[i], b = pathPts[i + 1];if (Math.abs(a[0] - p[0]) > 40 || Math.abs(a[1] - p[1]) > 40) continue;m = Math.min(m, dist(p, segPt(p, a, b)));}return m;};
  const trees = [...pairs(D.trees.filter((v, i) => i % 3 !== 2)), ...districts.flatMap(d => (d.trees || []).map(t => [t.x, t.s]))];
  const bushes = []; for (let i = 0; i + 2 < D.bushes.length; i += 3) bushes.push([D.bushes[i], D.bushes[i + 1], D.bushes[i + 2]]);
  const lamps = pairs(D.lamps);
  const T = TT.decode(TRANSIT), poles = T.poles.map(q => [q.x, q.s]);
  const docks = (window.RIDES.docks || []).map(d => [d.x, d.s]);
  const doors = window.JOBS.doors.map(d => [d.x, d.s]);
  const placesList = GP.decode(PLACES);
  // Shop doors: the door point on the place's street wall (decode gives the wall corners, t0 / t1 along it and doorA).
  const placeDoors = placesList.filter(p => p.edge).map(p => {const [a, b] = p.edge, L = dist(a, b) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], t0 = Math.min(p.t[0], p.t[1]) * L, t1 = Math.max(p.t[0], p.t[1]) * L, d = t0 + Math.min(Math.max(p.doorA || 2, 0), t1 - t0);return [a[0] + u[0] * d, a[1] + u[1] * d];});
  const nearPt = (list, p, r) => list.some(q => Math.abs(q[0] - p[0]) < r && Math.abs(q[1] - p[1]) < r && dist(q, p) < r);
  const treeNear = (p, r) => nearPt(trees, p, r) || (westAt(p[0], p[1]) >= 0 && nearPt(westTile(westAt(p[0], p[1])).trees, p, r));
  // Everything that makes a spot not free for a thing of radius r.
  function why(p, {r = .6, path = false, road = .6, building = .4} = {}) {
    if (!walkable(p[0], p[1])) return 'outside';
    if (inBuilding(p, building + r)) return 'building';
    if (roadEdge(p).d < road + r) return 'road';
    if (inWater(p, .8 + r)) return 'water';
    if (!path && pathDist(p) < 1.5 + r) return 'path';
    if (treeNear(p, .9 + r)) return 'tree';
    if (nearPt(bushes.map(b => [b[0], b[1]]), p, .5 + r)) return 'bush';
    if (nearPt(lamps, p, .5 + r)) return 'lamp';
    if (nearPt(poles, p, 2 + r)) return 'stop';
    if (nearPt(docks, p, 4 + r)) return 'dock';
    if (nearPt(doors, p, 1.5 + r) || nearPt(placeDoors, p, 2.5 + r)) return 'door';
    return '';
  }
  cached = {D, districts, W, WT, ix, R, RP, T, placesList, placeDoors, doors, bushes, trees, inBuilding, buildingDist, roadEdge, areaAt, inWater, pathDist, walkable, why, westAt, westTile, bldg, segPt, dist, inside, pairs, pathPts};
  return cached;
}

// ---------- Searching ----------
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
// The free spot nearest to the anchor (rings of 0.5 m out to r), with an extra test.
function spot(Wd, [x, s], {R = 30, test = () => true, ...opt} = {}) {
  for (let d = 0; d <= R; d += .5) {
    const n = Math.max(1, Math.round(2 * Math.PI * d / .5));
    for (let i = 0; i < n; i++) {const a = i / n * 2 * Math.PI + d, p = [x + Math.cos(a) * d, s + Math.sin(a) * d];if (!Wd.why(p, opt) && test(p)) return p;}
  }
  throw new Error(`no free spot near ${x}, ${s}`);
}
// The way a thing faces: toward the nearest carriageway (screens, columns on the pavement), else toward the anchor.
const faceTo = (p, q) => Math.atan2(q[0] - p[0], q[1] - p[1]);// yaw in the local frame: 0 = facing +s (south), the way (dx, ds) = (sin, cos)
function facingRoad(Wd, p) {const e = Wd.roadEdge(p);return e.near ? faceTo(p, e.near.q) : 0;}
// Several free spots round a centre, at least gap apart.
function spread(Wd, c, n, {R = 60, gap = 6, seed = 1, test = () => true, ...opt} = {}) {
  let a = seed >>> 0;const rnd = () => {a = (a + 0x6D2B79F5) | 0;let t = Math.imul(a ^ (a >>> 15), 1 | a);t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};
  const out = [];
  for (let k = 0; k < 6000 && out.length < n; k++) {
    const ang = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * R, p = [c[0] + Math.cos(ang) * d, c[1] + Math.sin(ang) * d];
    if (out.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)) continue;
    if (!Wd.why(p, opt) && test(p)) out.push(p);
  }
  if (out.length < n) throw new Error(`only ${out.length} of ${n} spots near ${c}`);
  return out;
}
// A wall for a poster: the nearest building edge (old square or a patch) at least len long, with free pavement in front
// (1 m and 2 m out), not by a street door. -> [x, s, yaw] with the poster 8 cm out from the wall, facing out.
function wall(Wd, [x, s], {r = 60, len = 4, out = .08, avoid = [], ok = null} = {}) {// (ok(candidate): an extra test, e.g. the ground in front)
  let best = null;
  for (const b of Wd.bldg) {
    if (b.box.x1 < x - r || b.box.x0 > x + r || b.box.s1 < s - r || b.box.s0 > s + r) continue;
    const ring = b.ring;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], L = Wd.dist(a, c);if (L < len) continue;
      const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];let n = [-u[1], u[0]];
      const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];if (Wd.inside([mid[0] + n[0] * .3, mid[1] + n[1] * .3], ring)) n = [-n[0], -n[1]];
      for (let k = 1.2; k <= L - 1.2; k += .6) {
        const p = [a[0] + u[0] * k, a[1] + u[1] * k], d = Math.hypot(p[0] - x, p[1] - s);if (d > r || (best && d >= best.d)) continue;
        const o1 = [p[0] + n[0], p[1] + n[1]], o2 = [p[0] + n[0] * 2, p[1] + n[1] * 2], side = [-.8, .8].map(e => [o1[0] + u[0] * e, o1[1] + u[1] * e]);
        if (Wd.inBuilding(o1, .3) || Wd.inBuilding(o2) || side.some(q => Wd.inBuilding(q, .2))) continue;
        if (Wd.roadEdge(o1).d < .3) continue;
        const bad = Wd.why(o1, {r: .2, building: -1});if (bad && bad !== 'building') continue;
        if (Wd.doors.some(q => Wd.dist(q, p) < 3.5) || Wd.placeDoors.some(q => Wd.dist(q, p) < 4.5) || avoid.some(q => Wd.dist(q, p) < 3)) continue;
        const cand = {d, p: [p[0] + n[0] * out, p[1] + n[1] * out], yaw: Math.atan2(n[0], n[1]), u, n, L, k, a};if (ok && !ok(cand)) continue;
        best = cand;
      }
    }
  }
  if (!best) throw new Error(`no wall near ${x}, ${s}`);
  return best;
}

function plan() {
  const Wd = world(), P = q => [r1(q[0]), r1(q[1])];
  // The river path's point nearest to an anchor.
  const onPath = ([x, s]) => {let b = null, bd = 1e9;for (const q of Wd.pathPts) {const d = Math.hypot(q[0] - x, q[1] - s);if (d < bd) {bd = d;b = q;}}return b;};
  const boards = [];
  const board = (id, kind, anchor, opt = {}) => {
    let p, yaw;
    if (kind === 'poster') {const w = wall(Wd, anchor, opt);p = w.p;yaw = w.yaw;}
    else {p = spot(Wd, anchor, {R: 40, ...(kind === 'screen' ? {r: .5, test: q => Wd.roadEdge(q).d > 2.2 && Wd.roadEdge(q).d < 6} : {r: .6, test: q => Wd.roadEdge(q).d > 2}), ...opt});yaw = opt.yaw ?? facingRoad(Wd, p);}
    boards.push([id, kind, r1(p[0]), r1(p[1]), r2(yaw)]);
  };
  board('home', 'poster', [14, 6], {r: 40});
  board('torshov', 'screen', [-670, 175]);
  board('torshovparken', 'board', [-400, 320], {test: q => /grass|park/.test(Wd.areaAt(q))});
  board('sandaker', 'column', [-430, -305]);
  board('akerselva', 'board', onPath([-1300, 1350]), {path: false, test: q => Wd.pathDist(q) < 4.5});
  board('birkelunden', 'column', [-954, 1124]);
  board('olafryes', 'screen', [-972, 1515]);
  board('schous', 'poster', [-945, 1765], {r: 50});
  board('sofienberg', 'column', [-691, 1506]);
  board('carlberner', 'screen', [10, 1095]);
  board('youngstorget', 'poster', [-1530, 2400], {r: 50});
  board('jernbanetorget', 'screen', [-1440, 2735]);
  board('storo', 'screen', [106, -905]);
  board('nydalen', 'column', [-596, -1440]);
  board('majorstuen', 'screen', [-3384, 795]);
  board('bekkestua', 'screen', [-10406, 2125], {R: 60});
  // ---------- The jobs ----------
  const jobs = {};
  // Rats: the start beside the river path (a sign; the rats live on both banks downstream of it).
  const ratRifle = spot(Wd, onPath([-1295, 1200]), {R: 25, r: .8, test: q => Wd.pathDist(q) < 4});
  jobs['rat-rifle'] = {start: P(ratRifle), t: [2560, 3000]};
  const ratShovel = spot(Wd, onPath([-1262, 1700]), {R: 25, r: 1.4, test: q => Wd.pathDist(q) < 4.5});
  jobs['rat-shovel'] = {start: P(ratShovel), yaw: r2(facingRoad(Wd, ratShovel)), t: [3180, 3700]};
  // Bottles in Sofienbergparken; the bottle machine at its edge.
  const sofie = [-691, 1506];
  jobs.pant = {start: P(spot(Wd, [-700, 1470], {R: 40, r: .7})), spots: spread(Wd, sofie, 24, {R: 75, gap: 5, seed: 225, r: .3, test: q => /grass|park/.test(Wd.areaAt(q)) || Wd.roadEdge(q).d > 3}).map(P)};
  // Dog walking: the owner's door (a street door on Ole Bulls gate side of Torshovparken), four sniffing posts in the park.
  const dogDoor = Wd.doors.map((d, i) => ({i, d: Math.hypot(d[0] + 360, d[1] - 260)})).sort((a, b) => a.d - b.d)[0].i;
  jobs.dog = {door: dogDoor, spots: spread(Wd, [-400, 330], 4, {R: 90, gap: 30, seed: 7, r: .4, test: q => /grass|park/.test(Wd.areaAt(q))}).map(P)};
  // Paper round: the Aftenposten pick-up by Torshov tram stop (the doors are picked in the game, near it).
  jobs.paper = {start: P(spot(Wd, [-640, 165], {R: 40, r: .7}))};
  // Parking warden: Thorvald Meyers gate, Grünerløkka (the cars are the parked ones round it).
  jobs.warden = {start: P(spot(Wd, [-1000, 1300], {R: 40, r: .6}))};
  // Graffiti: grey utility boxes by the walls round Schous plass.
  jobs.graffiti = {start: P(spot(Wd, [-925, 1712], {R: 40, r: .6})), spots: spread(Wd, [-925, 1730], 6, {R: 110, gap: 14, seed: 31, r: .5, building: .1, test: q => Wd.buildingDist(q) < 2.6 && Wd.roadEdge(q).d > .8}).map(q => {const b = nearestWall(Wd, q);return [r1(q[0]), r1(q[1]), r2(b)];})};
  // Flyers: Youngstorget; the people walk between these points.
  jobs.flyers = {start: P(spot(Wd, [-1525, 2405], {R: 40, r: .6})), spots: spread(Wd, [-1525, 2405], 12, {R: 26, gap: 4, seed: 3, r: .4}).map(P)};
  // Christmas trees: a stand in Birkelunden (a free circle of 4.5 m).
  const xmas = spot(Wd, [-960, 1135], {R: 60, r: 4.5, road: 1});
  jobs.xmas = {start: P(xmas), yaw: r2(facingRoad(Wd, xmas))};
  // Snow / leaves: the pavement along a wall near home (a strip 14 m long by 2.5 m, next to the kerb).
  // The pavement part of the strip: the 2.5 m next to the kerb (the grass verge by the wall stays as it is); from = where it starts.
  {const w = stripWall(Wd, [30, 30]), kerb = Math.min(...[0, 7, 14].map(e => Wd.roadEdge([w.a[0] + w.u[0] * e, w.a[1] + w.u[1] * e]).d));
    // the sign stands on the verge (2.3 m from the wall, checked free), beside the pavement it is about
    jobs.clear = {start: P([w.a[0] + w.u[0] * 7 + w.n[0] * 2.3, w.a[1] + w.u[1] * 7 + w.n[1] * 2.3]), strip: [r2(w.a[0]), r2(w.a[1]), r2(w.u[0]), r2(w.u[1]), r2(w.n[0]), r2(w.n[1]), 14, 2.5], from: r2(Math.max(.8, kerb - 2.8))};}
  // River clean-up: from the kayak rack at Sagene (the game finds it), down to Vaterland.
  jobs.river = {rack: 1, t: [2300, 4300]};
  // Removal: the boxes on the pavement by Sandaker senter; the door is picked in the game.
  jobs.removal = {start: P(spot(Wd, [-470, -230], {R: 40, r: 1.2}))};
  // Lost cat: the owner's door at Torshov, the hiding places by bushes.
  const catDoor = Wd.doors.map((d, i) => ({i, d: Math.hypot(d[0] + 250, d[1] - 120)})).sort((a, b) => a.d - b.d)[0].i, cd = Wd.doors[catDoor];
  const hides = Wd.bushes.filter(b => Math.hypot(b[0] - cd[0], b[1] - cd[1]) < 160).map(b => [b[0] + 1.1, b[1]]).filter(q => !Wd.why(q, {r: .2, building: .2}));
  const pickH = [];for (const q of hides.sort((a, b) => Math.hypot(a[0] - cd[0], a[1] - cd[1]) - Math.hypot(b[0] - cd[0], b[1] - cd[1]))) {if (pickH.length >= 6) break;if (pickH.every(p => Math.hypot(p[0] - q[0], p[1] - q[1]) > 18)) pickH.push(q);}
  if (pickH.length < 6) pickH.push(...spread(Wd, cd, 6 - pickH.length, {R: 120, gap: 18, seed: 9, r: .3}));
  jobs.cat = {door: catDoor, spots: pickH.map(P)};
  // Street musician: Olaf Ryes plass. Hot dog stand: Majorstuen (by the station).
  jobs.music = {start: P(spot(Wd, [-1010, 1500], {R: 40, r: 1.2}))};
  const hot = spot(Wd, [-3392, 790], {R: 50, r: 1.8, test: q => Wd.roadEdge(q).d < 7});
  jobs.hotdog = {start: P(hot), yaw: r2(facingRoad(Wd, hot))};
  return {boards, jobs};
}
// The way a wall faces (the yaw of the outward normal) at the building nearest to p.
function nearestWall(Wd, p) {
  let best = null;
  for (const b of Wd.bldg.concat(Wd.westAt(p[0], p[1]) >= 0 ? Wd.westTile(Wd.westAt(p[0], p[1])).bldg : [])) {
    if (b.box.x1 < p[0] - 5 || b.box.x0 > p[0] + 5 || b.box.s1 < p[1] - 5 || b.box.s0 > p[1] + 5) continue;
    for (let i = 0; i < b.ring.length; i++) {const a = b.ring[i], c = b.ring[(i + 1) % b.ring.length], q = Wd.segPt(p, a, c), d = Wd.dist(p, q);if (!best || d < best.d) best = {d, q};}
  }
  return best ? Math.atan2(p[0] - best.q[0], p[1] - best.q[1]) : 0;
}
// A 14 m stretch of pavement along a building wall near the anchor: a = the strip's start on the wall line, u along, n out.
function stripWall(Wd, [x, s], len = 14) {
  let best = null;
  for (const b of Wd.bldg) {
    if (b.box.x1 < x - 80 || b.box.x0 > x + 80 || b.box.s1 < s - 80 || b.box.s0 > s + 80) continue;
    const ring = b.ring;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length], L = Wd.dist(a, c);if (L < len + 1) continue;
      const u = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];let n = [-u[1], u[0]];const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];if (Wd.inside([mid[0] + n[0] * .3, mid[1] + n[1] * .3], ring)) n = [-n[0], -n[1]];
      for (let k = .5; k + len <= L - .5; k += 1) {
        const st = [a[0] + u[0] * k, a[1] + u[1] * k], d = Math.hypot(st[0] + u[0] * len / 2 - x, st[1] + u[1] * len / 2 - s);if (best && d >= best.d) continue;
        let ok = true;
        for (let e = 0; e <= len && ok; e += 1) for (const o of [.8, 2.3, 3.8]) {const q = [st[0] + u[0] * e + n[0] * o, st[1] + u[1] * e + n[1] * o], w = Wd.why(q, {r: .1, building: .3});if (w && w !== 'door') ok = false;}
        if (ok) best = {d, a: st, u, n, c: [st[0] + u[0] * len / 2 + n[0] * 4.6, st[1] + u[1] * len / 2 + n[1] * 4.6]};
      }
    }
  }
  if (!best) throw new Error('no pavement strip');
  return best;
}

if (require.main === module) {
  const t0 = Date.now(), out = plan();
  const text = `/* Generated by tools/make-oddjobs.cjs (issue #225). The job boards and where the odd jobs happen, from the game's own map data
 * (OpenStreetMap contributors, ODbL; Kartverket). Local metres: x east, s south of Haarklous plass; yaw 0 faces south (+s).
 * boards: [id, kind (poster | column | board | screen), x, s, yaw]. jobs: see OddJobs.JOBS in oddjobs.js. */
(function (root) {const data = ${JSON.stringify(out)};if (typeof module === 'object' && module.exports) module.exports = data;else root.ODDJOBS = data;})(typeof window === 'undefined' ? globalThis : window);
`;
  fs.writeFileSync(OUT, text);
  console.log(`${out.boards.length} boards, ${Object.keys(out.jobs).length} job places, ${(Date.now() - t0) / 1000} s`);
  for (const b of out.boards) console.log(b.join(' '));
  for (const [k, j] of Object.entries(out.jobs)) console.log(k, JSON.stringify(j).slice(0, 160));
}
module.exports = {world, plan, spot, wall, spread};

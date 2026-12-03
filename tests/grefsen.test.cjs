// Grefsenkollen (issue #189): the patch fits among the others, its ground meets theirs, the road up is drivable, the viewpoint
// where the owner's photo was taken stands on the ground with a clear view of the centre, the far land is the real ground.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = globalThis;
if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const root = path.join(__dirname, '..');
// Every district patch the game loads (in index.html's order), the old square, the far land and Grefsenkollen's extras.
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const f of [...html.matchAll(/<script src="([^"]+-data\.js)"><\/script>/g)].map(m => m[1])) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');if (/window\.(DISTRICTS|SURROUNDINGS|FAR_LAND|GREFSEN)\b/.test(src)) require(path.join(root, f));
}
const District = require(path.join(root, 'district.js')), FarLand = require(path.join(root, 'far-land.js')), GG = require(path.join(root, 'game-grefsen.js'));
const S = window.SURROUNDINGS, patches = window.DISTRICTS.map(District.decode), g = patches.find(d => d.name === 'grefsen'), FL = FarLand.decode(window.FAR_LAND);
const old = (() => {const b = Buffer.from(S.terrain.dm, 'base64');return new Int16Array(b.buffer, b.byteOffset, S.terrain.n * S.terrain.n);})();
const DOOR = S.terrain.doorHeight;

test('the patch: east of x -800 and north of s -800 (the west builder\'s area is not touched), no overlap with another patch', () => {
  assert.ok(g, 'the grefsen patch is loaded');
  assert.ok(g.x0 >= -800 && g.s1 <= -400 && g.x1 <= 2304 && g.s0 >= -3504, `box ${g.x0}…${g.x1}, ${g.s0}…${g.s1}`);
  for (const d of patches) {
    if (d === g) continue;
    const ox = Math.min(g.x1, d.x1) - Math.max(g.x0, d.x0), os = Math.min(g.s1, d.s1) - Math.max(g.s0, d.s0);
    assert.ok(ox <= 1e-6 || os <= 1e-6, `overlaps ${d.name} (${ox.toFixed(0)} x ${os.toFixed(0)} m)`);
  }
  assert.ok(g.buildings.length > 7000 && g.roads.length > 4000, `${g.buildings.length} buildings, ${g.roads.length} roads`);
  assert.ok(g.stations.some(s => /Storo/.test(s.name)) && g.stations.some(s => /Nydalen/.test(s.name)), 'Storo and Nydalen stations');
});

test('seams: the ground meets the old square and the patches it touches (no step, no wall)', () => {
  const n = S.terrain.n, half = S.terrain.half, step = S.terrain.step;
  let worst = 0;
  for (let x = -800; x <= 800; x += 8) for (let s = -800; s <= -400; s += 8) {
    const o = old[((s + half) / step) * n + (x + half) / step] / 10;worst = Math.max(worst, Math.abs(District.height(g, x, s) - o));
  }
  assert.ok(worst < .05, `the old square's ground under the patch (worst ${worst.toFixed(2)} m)`);
  for (const d of patches) {
    if (d === g) continue;
    // Where the two boxes touch (an edge shared or crossed), compare along it.
    const x0 = Math.max(g.x0, d.x0), x1 = Math.min(g.x1, d.x1), s0 = Math.max(g.s0, d.s0), s1 = Math.min(g.s1, d.s1);
    if (x1 < x0 - 1e-6 || s1 < s0 - 1e-6) continue;
    let w = 0, k = 0;
    for (let t = 0; t <= 1; t += 1 / 64) {const x = x0 + (x1 - x0) * t, s = s0 + (s1 - s0) * t;w = Math.max(w, Math.abs(District.height(g, x, s) - District.height(d, x, s)));k++;}
    assert.ok(w < .6, `seam with ${d.name}: ${w.toFixed(2)} m`);
  }
});

test('the road up: Grefsenkollveien climbs from the houses to the car park at the top, never steeper than 25 % (the real road is steep, ~15 %)', () => {
  const ways = g.roads.filter(r => r.n === 'Grefsenkollveien');
  assert.ok(ways.length >= 3, 'Grefsenkollveien is in the patch');
  let steepest = 0, top = Infinity, low = Infinity, len = 0;
  for (const r of ways) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const ax = r.p[i], as = r.p[i + 1], bx = r.p[i + 2], bs = r.p[i + 3], L = Math.hypot(bx - ax, bs - as);len += L;
    for (let a = 0; a + 8 <= L; a += 4) {
      const p = [ax + (bx - ax) * a / L, as + (bs - as) * a / L], q = [ax + (bx - ax) * (a + 8) / L, as + (bs - as) * (a + 8) / L];
      steepest = Math.max(steepest, Math.abs(District.height(g, ...q) - District.height(g, ...p)) / 8);
    }
    top = Math.min(top, Math.hypot(bx - 1514, bs + 2320));low = Math.min(low, Math.hypot(ax - 999, as + 1609));
  }
  assert.ok(len > 1500, `${len.toFixed(0)} m of road`);
  assert.ok(top < 80, `reaches the car park at the top (${top.toFixed(0)} m)`);
  assert.ok(low < 120, `starts down among the houses (${low.toFixed(0)} m)`);
  assert.ok(steepest < .25, `steepest 8 m: ${(steepest * 100).toFixed(1)} %`);
  // Kjelsåsveien and Grefsenveien, the roads along the foot of the hill, are in the patch too.
  for (const name of ['Kjelsåsveien', 'Grefsenveien']) assert.ok(g.roads.some(r => r.n === name), name);
});

test('the viewpoint: on the ground at 331 m, as the photo (GPS 332 m), with a clear view to the centre over the real ground', () => {
  const V = GG.VIEW, ground = District.height(g, V.x, V.s) + DOOR;
  assert.ok(Math.abs(ground - 331) < 3, `ground ${ground.toFixed(1)} m a.s.l.`);
  // The sight line from the eye to Oslo Plaza (2.6 km south of home), the Opera and Storo: above the ground all the way.
  const H = (x, s) => {for (const d of patches) if (District.covers(d, x, s)) return District.height(d, x, s) + DOOR;return FarLand.height(FL, x, s);};
  const eye = ground + 1.6 + .3;// (standing on the rock slab)
  for (const [name, tx, ts, th] of [['Oslo Plaza', -942, 2621, 117], ['Storo', 106, -911, 20], ['Nydalen', -596, -1447, 20]]) {
    const ty = H(tx, ts) + th, d = Math.hypot(tx - V.x, ts - V.s);
    for (let t = .01; t < 1; t += 2 / d) {
      const x = V.x + (tx - V.x) * t, s = V.s + (ts - V.s) * t, y = eye + (ty - eye) * t;
      assert.ok(H(x, s) < y, `${name}: the ground at ${(t * d).toFixed(0)} m is in the way (${H(x, s).toFixed(1)} > ${y.toFixed(1)})`);
    }
  }
  // No tree of the forest stands in the photo's view, the left edge keeps its spruces (as in the photo).
  const F = GG.forest(window.GREFSEN.forest), eyeRel = eye - DOOR;let wedge = 0, left = 0;
  for (let j = 0; j < F.ns; j++) for (let i = 0; i < F.nx; i++) for (const t of GG.cellTrees(F, i, j)) {
    const d = Math.hypot(t.x - V.x, t.s - V.s);if (d > 700) continue;const b = GG.bearing(V.x, V.s, t.x, t.s), top = District.height(g, t.x, t.s) + t.h;
    if (GG.blocksView(t.x, t.s, top, eyeRel)) {wedge++;continue;}
    if (b > 230 && b < 290) assert.ok(top < eyeRel - d * Math.tan(10 * Math.PI / 180), `a tree at ${d.toFixed(0)} m, ${b.toFixed(0)}° reaches into the view`);
    if (b > 190 && b < 212 && d < 120) left++;
  }
  assert.ok(wedge > 20 && left > 20, `trees taken out of the view ${wedge}, spruces on the left ${left}`);
  assert.ok(GG.blocksView(V.x - 30, V.s + 2, eyeRel + 10, eyeRel) && !GG.blocksView(V.x + 30, V.s, eyeRel + 10, eyeRel), 'in front blocks, behind does not');
});

test('the forest: thousands of 8 m cells on the hill, none on the restaurant, the pistes or Trollvann', () => {
  const F = GG.forest(window.GREFSEN.forest);let n = 0;
  for (let j = 0; j < F.ns; j++) for (let i = 0; i < F.nx; i++) n += GG.cellTrees(F, i, j).length ? 1 : 0;
  assert.ok(n > 30000, `${n} forest cells`);
  assert.ok(GG.isForest(F, 1600, -2900) || GG.isForest(F, 1400, -2700), 'the woods round the top');
  for (const [name, x, s] of [['restaurant', 1512, -2504], ['Trollvann', 1783, -2763]]) assert.ok(!GG.isForest(F, x, s), name);
  const P = window.GREFSEN.pistes.find(p => p.name === 'Grefsenkleiva');
  for (let i = 0; i + 1 < P.p.length; i += 2) assert.ok(!GG.isForest(F, P.p[i], P.p[i + 1]), 'Grefsenkleiva is cleared');
  // Stable trees (the same in every browser: the photo hunt and the tree solids depend on it).
  assert.deepEqual(GG.cellTrees(F, 260, 120).map(t => +t.x.toFixed(3)), GG.cellTrees(F, 260, 120).map(t => +t.x.toFixed(3)));
});

test('no spruce on a road: every tree is clear of the carriageway of the patch roads (Grefsenkollveien too)', () => {
  const F = GG.forest(window.GREFSEN.forest), cell = 16, grid = new Map();
  for (const r of g.roads) {
    if (!/^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service|living_street)/.test(r.k || '')) continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const seg = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], (r.w || 6) / 2];
      for (let x = Math.floor(Math.min(seg[0], seg[2]) / cell) - 1; x <= Math.floor(Math.max(seg[0], seg[2]) / cell) + 1; x++)
        for (let z = Math.floor(Math.min(seg[1], seg[3]) / cell) - 1; z <= Math.floor(Math.max(seg[1], seg[3]) / cell) + 1; z++) {const k = x + ',' + z;if (!grid.has(k)) grid.set(k, []);grid.get(k).push(seg);}
    }
  }
  const dist = (x, s, [x0, s0, x1, s1]) => {const dx = x1 - x0, ds = s1 - s0, L = dx * dx + ds * ds, u = L ? Math.max(0, Math.min(1, ((x - x0) * dx + (s - s0) * ds) / L)) : 0;return Math.hypot(x - x0 - u * dx, s - s0 - u * ds);};
  let trees = 0, onRoad = [];
  for (let j = 0; j < F.ns; j++) for (let i = 0; i < F.nx; i++) for (const t of GG.cellTrees(F, i, j)) {
    trees++;for (const seg of grid.get(Math.floor(t.x / cell) + ',' + Math.floor(t.s / cell)) || []) if (dist(t.x, t.s, seg) < seg[4] + .5) {onRoad.push([Math.round(t.x), Math.round(t.s)]);break;}
  }
  assert.ok(trees > 60000, `${trees} trees`);
  assert.equal(onRoad.length, 0, `trees on a road: ${JSON.stringify(onRoad.slice(0, 8))}`);
});

test('the far land: the real fjord, islands and hills round Oslo', () => {
  assert.ok(FarLand.sea(FL, -1500, 5200) && FarLand.sea(FL, -3000, 8000), 'the inner fjord');
  assert.ok(!FarLand.sea(FL, -5400, 3500), 'Bygdøy is land');
  assert.ok(Math.abs(FarLand.height(FL, 1496, -2536) - 380) < 40, `Grefsenkollen ${FarLand.height(FL, 1496, -2536).toFixed(0)} m`);
  assert.ok(FarLand.height(FL, -5962, -5371) > 430, `Tryvannshøgda ${FarLand.height(FL, -5962, -5371).toFixed(0)} m`);
  assert.ok(FarLand.town(FL, -600, 2500) > .5 && FarLand.town(FL, -5962, -5371) < .1, 'the centre is town, Nordmarka forest');
  assert.equal(FL.door, DOOR);
});

test('the restaurant: the patch\'s plain block is replaced by the module\'s building', () => {
  const raw = window.DISTRICTS.find(d => d.name === 'grefsen'), copy = [District.decode(raw)];
  assert.ok(copy[0].buildings.some(b => b.id === 'w61815190'));
  GG.prepare(copy);
  assert.ok(!copy[0].buildings.some(b => b.id === 'w61815190'));
  const ring = [];for (let i = 0; i < window.GREFSEN.restaurant.length; i += 2) ring.push(window.GREFSEN.restaurant.slice(i, i + 2));
  // The wings cover the footprint (every corner within a wing, a metre of slack).
  for (const [x, s] of ring) assert.ok(GG.wingRects().some(w => {const a = (x - w.c[0]) * w.u[0] + (s - w.c[1]) * w.u[1], b = (x - w.c[0]) * w.n[0] + (s - w.c[1]) * w.n[1];return Math.abs(a) < w.L / 2 + 1 && Math.abs(b) < w.W / 2 + 1;}), `corner ${x}, ${s}`);
  // The terrace is outside the building, on the side toward the city (south-west).
  const D = GG.DECK, mid = [D.o[0] + D.u[0] * D.L / 2 + D.n[0] * D.D / 2, D.o[1] + D.u[1] * D.L / 2 + D.n[1] * D.D / 2];
  const inside = (p, r) => {let c = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;return c;};
  assert.ok(!inside(mid, ring), 'the deck is outside');
  const b = GG.bearing(1512, -2504, ...mid);assert.ok(b > 200 && b < 300, `faces the city (${b.toFixed(0)}°)`);
});

test('the restaurant is a walk-in café: last in the places list (before the west, issue #219), cut into the terrace wall, its floor at the terrace (issue #212)', () => {
  const GP = require(path.join(root, 'game-places.js')), PL = require(path.join(root, 'places-data.js')), list = GP.decode(PL);
  const old = list.filter(p => p.patch !== 'west'), last = old[old.length - 1];// (the west's rows come after it, issue #219)
  assert.equal(last.id, 'cafe-w61815190');assert.equal(last.kind, 'cafe');assert.equal(last.patch, 'grefsen');
  assert.equal(list.filter(p => p.patch === 'grefsen').length, 1, 'only the restaurant in the patch');
  const copy = window.DISTRICTS.map(District.decode), d = copy.find(x => x.name === 'grefsen'), prep = GP.prepare(copy, window.SURROUNDINGS, list, District);
  const q = prep.find(x => x.p.id === last.id);assert.ok(q, 'the room is cut');
  window.District = District;GG.prepare(copy, prep);
  assert.ok(!d.buildings.some(b => b.id === 'w61815190'), 'the plain block is gone');
  // The room's front lies on the terrace wall (DECK: origin and u), its door opens onto the terrace, its floor is the terrace's.
  const f = q.frame, off = (f.o[0] - GG.DECK.o[0]) * GG.DECK.n[0] + (f.o[1] - GG.DECK.o[1]) * GG.DECK.n[1];
  assert.ok(Math.abs(off) < .05 && Math.abs(Math.abs(f.u[0] * GG.DECK.u[0] + f.u[1] * GG.DECK.u[1]) - 1) < .01, 'front on the terrace wall');
  const along = (f.o[0] + f.u[0] * f.aDoor - GG.DECK.o[0]) * GG.DECK.u[0] + (f.o[1] + f.u[1] * f.aDoor - GG.DECK.o[1]) * GG.DECK.u[1];
  assert.ok(along > 3 && along < GG.DECK.L - 3, `door ${along.toFixed(1)} m along the terrace`);
  let top = -Infinity;for (let a = 0; a <= GG.DECK.L; a += 3) for (let b = 0; b <= GG.DECK.D; b += 3) top = Math.max(top, District.height(d, GG.DECK.o[0] + GG.DECK.u[0] * a + GG.DECK.n[0] * b, GG.DECK.o[1] + GG.DECK.u[1] * a + GG.DECK.n[1] * b));
  assert.ok(Math.abs(q.floorRel - (top + .3)) < .01, 'floor at the terrace');
  // In the game the room's floor is taken from the terrace's top over the drawn ground (prep.floorAt, game-places.js).
  const fake = {yLocal: (x, s) => District.height(d, x, s) + 7};
  assert.equal(typeof q.floorAt, 'function', 'the café floor comes from the terrace');
  assert.ok(Math.abs(q.floorAt(fake) - (top + 7.3)) < .01, 'floorAt = the terrace top');
});

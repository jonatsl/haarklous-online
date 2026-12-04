// IKEA Furuset (issue #313, idea 41): the real store at its real place in the east map, the road to it, the ground under it,
// the showroom's layout, the price list, and buying (the piece goes into the boxes by your door, as from the second-hand shop).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
window.DISTRICTS = window.DISTRICTS || [];
for (const f of ['surroundings-data.js', 'west-data.js', 'north-data.js', 'east-data.js', 'fjord-data.js', 'ikea-data.js']) require(path.join(ROOT, f));
const MR = require(path.join(ROOT, 'map-regions.js')), WT = require(path.join(ROOT, 'west-tiles.js')), WW = require(path.join(ROOT, 'west-world.js'));
const F = require(path.join(ROOT, 'furnish.js')), I = require(path.join(ROOT, 'ikea.js'));
MR.joinAll(window);
const W = window.WEST, D = window.IKEA_FURUSET, ter = WW.terrain(W, WT), ix = ter.ix, Fr = I.frame(D), R = I.ring(D);
const inRing = (P, x, s) => {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const [xi, si] = P[i], [xj, sj] = P[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;};
const centre = P => [P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length];

test('the store is the real one: OpenStreetMap way 25008786, its main entrance on its north wall, three car parks', () => {
  assert.equal(D.osm.way, 25008786);
  assert.equal(D.name, 'IKEA Furuset');
  assert.equal(D.address, 'Strømsveien 303');
  assert.equal(R.length, 18);
  const [a, b] = I.fab(Fr, D.door[0], D.door[1]);assert.ok(Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9);
  // the door lies on the outline and the frame's v points into the building
  assert.ok(I.ringAB(D, Fr).some(([pa, pb]) => Math.abs(pb) < .3 && Math.abs(pa) < 1e-6));
  const [ca, cb] = I.fab(Fr, ...centre(R));assert.ok(cb > 20, 'the middle of the store is inside, b ' + cb);
  assert.equal(D.parks.length, 3);
  // about 170 x 110 m (the real blue box)
  const xs = R.map(p => p[0]), ss = R.map(p => p[1]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 160 && Math.max(...ss) - Math.min(...ss) > 100);
  assert.ok(ca > -60 && ca < 120);
});

test('it stands inside the east map (tile 211), 100 m in from the map\'s east edge, with ground under it and its car parks', () => {
  const k = ix.at(...centre(R));assert.ok(k >= 0);assert.equal(W.tiles[k].region, 'east');
  const t = W.tiles[k];assert.ok(t.x1 - Math.max(...R.map(p => p[0])) > 100, 'the store is well inside the tile');
  // every corner of the store, every point of the car parks in front of it and the ground in between: on a tile, real heights
  const pts = [...R, ...D.parks.slice(0, 2).flatMap(f => I.pairs(f))];
  for (let x = 5200; x <= 5400; x += 10) for (let s = 200; s <= 300; s += 10) pts.push([x, s]);
  for (const [x, s] of pts) {const h = ter.at(x, s);assert.ok(Number.isFinite(h), `ground at ${x}, ${s}`);assert.ok(h > 30 && h < 45, `height ${h} at ${x}, ${s}`);}
  // the third car park (east of the store) reaches 8 m past the map's edge: the part on the map has ground
  for (const [x, s] of I.pairs(D.parks[2])) if (x < 5500) assert.ok(Number.isFinite(ter.at(x, s)));
});

test('the tile\'s own building there is the store (game-ikea.js puts it in WEST.removed and draws it itself)', () => {
  const k = ix.at(...centre(R)), d = WT.decode(W, W.tiles[k]);
  const hits = d.buildings.filter(b => b.ring.length >= 3 && inRing(R, ...centre(b.ring)));
  assert.equal(hits.length, 1, 'exactly one building of the tile is inside the outline');
  assert.equal(hits[0].kind, 'retail');
  // the same outline, within the tile's rounding
  for (const p of hits[0].ring) assert.ok(R.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.5), 'outline point ' + p);
});

// The car streets of the tiles round the store as one graph (ends within 1 m joined).
const CAR = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service']);
function streets(x0, s0, x1, s1) {
  const nodes = [], key = new Map(), adj = [];
  const id = (x, s) => {const k = Math.round(x) + ',' + Math.round(s);for (const dx of [-1, 0, 1]) for (const ds of [-1, 0, 1]) {const q = key.get((Math.round(x) + dx) + ',' + (Math.round(s) + ds));if (q !== undefined && Math.hypot(nodes[q][0] - x, nodes[q][1] - s) < 1) return q;}nodes.push([x, s]);adj.push([]);key.set(k, nodes.length - 1);return nodes.length - 1;};
  W.tiles.forEach(t => {
    if (t.x1 < x0 || t.x0 > x1 || t.s1 < s0 || t.s0 > s1) return;
    for (const r of WT.decode(W, t).roads) {
      if (!CAR.has(W.roadKinds[r.k] || r.k)) continue;
      for (let i = 2; i < r.p.length; i += 2) {const a = id(r.p[i - 2], r.p[i - 1]), b = id(r.p[i], r.p[i + 1]), L = Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]);adj[a].push([b, L]);adj[b].push([a, L]);}
    }
  });
  return {nodes, adj};
}
function dijkstra(G, from) {
  const dist = new Float64Array(G.nodes.length).fill(Infinity), done = new Uint8Array(G.nodes.length);dist[from] = 0;
  for (;;) {let u = -1, best = Infinity;for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < best) {best = dist[i];u = i;}if (u < 0) break;done[u] = 1;for (const [v, L] of G.adj[u]) if (dist[u] + L < dist[v]) dist[v] = dist[u] + L;}
  return dist;
}
test('you can drive there: the car park in front of the door is on the city\'s street net (Strømsveien and on towards Helsfyr)', () => {
  const G = streets(3000, -600, 5504, 1600), park = I.pairs(D.parks[1]);
  // a street point in the car park in front of the door (its service lanes)
  const inPark = G.nodes.map((p, i) => [i, p]).filter(([, p]) => inRing(park, p[0], p[1]));
  assert.ok(inPark.length > 0, 'the car park has service lanes');
  const dist = dijkstra(G, inPark[0][0]);
  // far away along the streets: Strømsveien 1.3 km and 1.7 km west of the store, by road (2.3 and 2.8 km on 4 Dec 2026)
  for (const [x, s] of [[4000, 600], [3600, 650]]) {
    let far = -1, fd = Infinity;G.nodes.forEach((p, i) => {const d = Math.hypot(p[0] - x, p[1] - s);if (d < fd && Number.isFinite(dist[i])) {fd = d;far = i;}});
    assert.ok(far >= 0 && fd < 80, `a street near ${x}, ${s} is reached from the car park`);
    assert.ok(dist[far] < 3500, 'by road ' + Math.round(dist[far]) + ' m');
  }
  // and the door is a few steps from the car park
  const [dx, ds] = D.door;assert.ok(Math.min(...park.map(p => Math.hypot(p[0] - dx, p[1] - ds))) < 20 || inRing(park, dx, ds - 3) || Math.min(...inPark.map(([, p]) => Math.hypot(p[0] - dx, p[1] - ds))) < 70);
});

test('the sign by the car park stands clear of the streets', () => {
  const [px, ps] = I.pylon(Fr), k = ix.at(px, ps), d = WT.decode(W, W.tiles[k]);
  for (const r of d.roads) {
    const kind = W.roadKinds[r.k] || r.k;if (!CAR.has(kind)) continue;const half = (W.roadWidth && W.roadWidth[kind] || 6) / 2;
    for (let i = 2; i < r.p.length; i += 2) {
      const ax = r.p[i - 2], as = r.p[i - 1], bx = r.p[i], bs = r.p[i + 1], L2 = (bx - ax) ** 2 + (bs - as) ** 2 || 1, t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (ps - as) * (bs - as)) / L2));
      assert.ok(Math.hypot(px - ax - t * (bx - ax), ps - as - t * (bs - as)) > half + 1.5, `the sign is on a ${kind}`);
    }
  }
  assert.ok(!inRing(R, px, ps));
});

test('the showroom: all 20 pieces stand in the new look with a price tag, inside their room sets, nothing overlaps', () => {
  const L = I.layout(), ids = new Set(L.items.map(it => it.p));
  assert.equal(ids.size, F.PIECES.length);
  assert.ok(L.items.every(it => it.look === 0));
  assert.equal(new Set(L.tags.map(t => t.p)).size, F.PIECES.length);
  const S = I.solids(L), ov = (a, b) => a[0] < b[1] - .005 && a[1] > b[0] + .005 && a[2] < b[3] - .005 && a[3] > b[2] + .005;
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) assert.ok(!ov(S[i], S[j]), `solids ${i} and ${j} overlap`);
  for (const it of L.items) {const f = F.foot(it), s = L.sets[it.set];assert.ok(f[0] >= s.a0 + .06 && f[1] <= s.a1 - .06 && f[2] >= s.b0 && f[3] <= s.b1, F.PIECES[it.p].id + ' in its set');}
  for (const t of L.tags) {assert.ok(I.inShop(t.a, t.b, .2));assert.ok(!S.some(r => t.a > r[0] - .05 && t.a < r[1] + .05 && t.b > r[2] - .05 && t.b < r[3] + .05), F.PIECES[t.p].id + ' tag is free');}
  // the showroom is inside the building
  const Rab = I.ringAB(D, Fr);
  for (const [a, b] of [[I.ROOM.a0, I.ROOM.b0], [I.ROOM.a1, I.ROOM.b0], [I.ROOM.a0, I.ROOM.b1], [I.ROOM.a1, I.ROOM.b1]]) assert.ok(inRing(Rab, a, b + (b < 1 ? .1 : 0)), `corner ${a}, ${b}`);
});

test('you can walk from the door to every till and to every price tag (0.3 m round you)', () => {
  const L = I.layout(), S = I.solids(L), g = .25, r = .3, A0 = I.ROOM.a0, B0 = 0, na = Math.round((I.ROOM.a1 - A0) / g), nb = Math.round((I.ROOM.b1 - B0) / g);
  const free = (a, b) => a > I.ROOM.a0 + r && a < I.ROOM.a1 - r && b < I.ROOM.b1 - r && (b > I.ROOM.b0 + r || (Math.abs(a) < I.DOOR.w / 2 - r && b > -.1)) && !S.some(q => q[5] > .2 && a > q[0] - r && a < q[1] + r && b > q[2] - r && b < q[3] + r);
  const cell = (a, b) => [Math.round((a - A0) / g), Math.round((b - B0) / g)], seen = new Uint8Array((na + 1) * (nb + 1)), q = [];
  const [i0, j0] = cell(0, .2);seen[j0 * (na + 1) + i0] = 1;q.push([i0, j0]);
  while (q.length) {const [i, j] = q.pop();for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {const a = i + di, b = j + dj;if (a < 0 || b < 0 || a > na || b > nb || seen[b * (na + 1) + a]) continue;if (!free(A0 + a * g, B0 + b * g)) continue;seen[b * (na + 1) + a] = 1;q.push([a, b]);}}
  const reach = (a, b) => {for (let da = -.5; da <= .5; da += g) for (let db = -.5; db <= .5; db += g) {const [i, j] = cell(a + da, b + db);if (i >= 0 && j >= 0 && i <= na && j <= nb && seen[j * (na + 1) + i]) return true;}return false;};
  for (const t of L.tills) assert.ok(reach(t.cust[0], t.cust[1]), 'till at ' + t.a);
  for (const t of L.tags) assert.ok(reach(t.a, t.b), F.PIECES[t.p].id + ' tag');
  // at a till's customer spot the till is found; in the doorway it is not
  for (let i = 0; i < L.tills.length; i++) assert.equal(I.tillAt(L.tills[i].cust[0], L.tills[i].cust[1]), i);
  assert.equal(I.tillAt(0, 1), -1);
  // standing at a tag, that tag (and its piece, next to it) is found
  L.tags.forEach((t, i) => {assert.equal(I.tagAt(L, t.a, t.b), i);const it = L.items[t.i];assert.equal(it.p, t.p);assert.ok(Math.hypot(t.a - it.u, t.b - it.v) < 2, F.PIECES[t.p].id + ' tag by its piece');});
  assert.equal(I.tagAt(L, 0, 1), -1);
});

test('the outer walls: the outline all round, with the door\'s gap only', () => {
  const Wl = I.walls(D, Fr), half = I.DOOR.w / 2;
  for (const w of Wl) if (Math.abs(w[1]) < .01 && Math.abs(w[3]) < .01) assert.ok(Math.max(w[0], w[2]) <= -half + 1e-6 || Math.min(w[0], w[2]) >= half - 1e-6, 'nothing across the door');
  const front = Wl.filter(w => Math.abs(w[1]) < .5 && Math.abs(w[3]) < .5).reduce((a, w) => a + Math.abs(w[2] - w[0]), 0), span = Wl.reduce((a, w) => a + Math.hypot(w[2] - w[0], w[3] - w[1]), 0);
  const Rab = I.ringAB(D, Fr);let all = 0;for (let i = 0; i < Rab.length; i++) {const p = Rab[i], q = Rab[(i + 1) % Rab.length];all += Math.hypot(q[0] - p[0], q[1] - p[1]);}
  assert.ok(Math.abs(span + I.DOOR.w - all) < .05, `walls ${span} + door = outline ${all}`);
  assert.ok(front > 160);
});

test('buying at the tills: the new price, no delivery fee; the piece goes into the boxes and stays after a reload', () => {
  const list = I.priceList();assert.equal(list.length, F.PIECES.length);
  for (const e of list) {assert.equal(e.kr, F.PIECES[e.p].kr);assert.equal(F.cost(e.p, 0, 'carry'), e.kr);assert.equal(F.cost(e.p, 0, 'deliver'), e.kr + F.DELIVERY);assert.equal(F.cost(e.p, 1), F.price(e.p, 1));}
  let s = F.load(null);s.flat = 'c01';
  s = F.bought(s, 0, 0, F.cost(0, 0, 'carry'));
  assert.deepEqual(s.boxes, [[0, 0]]);assert.equal(s.spent, 4990);
  const back = F.load(F.save(s));assert.deepEqual(back.boxes, [[0, 0]]);assert.equal(back.spent, 4990);
  // the boxes hold at most MAX_BOXES
  for (let i = 0; i < 40; i++) s = F.bought(s, 4, 0, 499);
  assert.equal(s.boxes.length, F.MAX_BOXES);
});

// The west of Oslo (issue #192): west-data.js's tiles fit the rest of the map, their ground meets the other data without a step,
// the walkable areas join, the data stays small, and the pure parts of west-tiles.js / west-world.js / west-landmarks.js work.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'holmenkollen-data.js', 'west-data.js']) require(path.join(ROOT, f));
require(path.join(ROOT, 'surroundings.js'));
const District = require(path.join(ROOT, 'district.js')), RS = require(path.join(ROOT, 'road-surface.js'));
const WT = require(path.join(ROOT, 'west-tiles.js')), WW = require(path.join(ROOT, 'west-world.js')), WL = require(path.join(ROOT, 'west-landmarks.js'));
const WC = require(path.join(ROOT, 'walk-collision.js'));
const S = window.Surroundings, D = window.SURROUNDINGS, W = window.WEST, Ds = window.DISTRICTS.map(d => District.decode(d));
const half = D.terrain.half;
const others = (x, s) => (Math.abs(x) <= half && Math.abs(s) <= half) || Ds.some(d => District.covers(d, x, s));
const NEIGHBOURS = {holmenkollen: {x0: -7008, s0: -3904, x1: -4800, s1: -1200}, grefsenkollen: {x0: -800, s0: -3504, x1: 2304, s1: -800}};
const overlap = (a, b) => Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.s1, b.s1) > Math.max(a.s0, b.s0);

test('tiles: on the 16 m lattice, not overlapping each other, the old square, the patches or the neighbours\' boxes', () => {
  assert.ok(W.tiles.length > 20, `${W.tiles.length} tiles`);
  const boxes = [{name: 'square', x0: -half, s0: -half, x1: half, s1: half}, ...Ds.map(d => ({name: d.name, x0: d.x0, s0: d.s0, x1: d.x1, s1: d.s1})),
    ...Object.entries(NEIGHBOURS).map(([name, b]) => ({name, ...b}))];
  W.tiles.forEach((t, k) => {
    for (const v of [t.x0, t.s0, t.x1, t.s1]) assert.ok(Math.abs(v % 16) === 0, `tile ${k}: ${v}`);
    assert.ok(t.x1 > t.x0 && t.s1 > t.s0);
    for (const b of boxes) assert.ok(!overlap(t, b), `tile ${k} overlaps ${b.name}`);
    for (let q = k + 1; q < W.tiles.length; q++) assert.ok(!overlap(t, W.tiles[q]), `tiles ${k} and ${q}`);
  });
  // Bekkestua, Jar, Lysaker and Majorstuen are in it
  const ix = WT.index(W);
  for (const [name, x, s] of [['Bekkestua', -10580, 2140], ['Jar', -8850, 1100], ['Lysaker', -7000, 2300], ['Majorstuen', -2900, 800], ['Bislett', -1700, 900]]) assert.ok(ix.at(x, s) >= 0, name);
});

test('data: small (budget 6.5 MB) and every tile decodes', () => {
  const bytes = fs.statSync(path.join(ROOT, 'west-data.js')).size;
  assert.ok(bytes < 6.5e6, `${(bytes / 1e6).toFixed(2)} MB`);
  let buildings = 0, roads = 0;
  W.tiles.forEach((t, k) => {
    const g = WT.heights(t, W.step), d = WT.decode(W, t);
    assert.equal(g.h.length, g.nx * g.ns);assert.equal(g.x1, t.x1, `tile ${k}`);assert.equal(g.s1, t.s1, `tile ${k}`);
    for (const v of g.h) assert.ok(Number.isFinite(v) && v > -120 && v < 400, `tile ${k}: height ${v}`);
    for (const b of d.buildings) {assert.ok(b.ring.length >= 3);assert.ok(b.h > 0 && b.h < 200);}
    for (const r of d.roads) {assert.ok(r.p.length >= 4 && r.p.length % 2 === 0);assert.ok(r.w > 0, r.k);}
    buildings += d.buildings.length;roads += d.roads.length;
  });
  assert.ok(buildings > 20000, `${buildings} buildings`);assert.ok(roads > 5000, `${roads} roads`);
});

test('ground: the same height on both sides of every seam (tile to tile, and tile to the other map data)', () => {
  const RSW = RS.world({square: {h: (() => {const b = Buffer.from(D.terrain.dm, 'base64'), raw = new Int16Array(b.buffer, b.byteOffset, b.length / 2);return Float32Array.from(raw, v => v / 10);})(), n: D.terrain.n, half, step: D.terrain.step, roads: []}, districts: Ds, DZ: District});
  const grids = W.tiles.map(t => WT.heights(t, W.step)), ix = WT.index(W);
  let worst = 0, n = 0;
  W.tiles.forEach((t, k) => {
    for (const e of WT.edges(W, k, others)) {
      if (e.what === 'none') continue;
      const ux = (e.b[0] - e.a[0]) / e.L, us = (e.b[1] - e.a[1]) / e.L;
      for (let m = e.t0; m <= e.t1; m += 8) {
        const x = e.a[0] + ux * m, s = e.a[1] + us * m, mine = WT.heightOn(grids[k], x, s), ox = {w: -1, e: 1}[e.side] || 0, os = {n: -1, s: 1}[e.side] || 0;
        if (e.tile < 0 && !others(x + ox, s + os)) continue;// (a corner of the piece)
        const there = e.tile >= 0 ? WT.heightOn(grids[e.tile], x, s) : RSW.natural(x + ox * .01, s + os * .01);
        worst = Math.max(worst, Math.abs(mine - there));n++;
      }
    }
  });
  assert.ok(n > 500, `${n} seam points`);
  assert.ok(worst < .35, `largest step at a seam ${worst.toFixed(2)} m`);
  assert.ok(ix.at(-1000, 0) < 0, 'the old square is not a west tile');
});

test('walkable areas: every west tile joins the old square; the world edge is fenced, not the seams', () => {
  const boxes = WW.playBoxes(W, others, WT), rects = S.walkRects(half, S.PLAY_HALF, [...Ds, ...boxes]);
  const touch = (a, b) => a.x0 <= b.x1 + 1e-6 && b.x0 <= a.x1 + 1e-6 && a.s0 <= b.s1 + 1e-6 && b.s0 <= a.s1 + 1e-6;
  const seen = new Set([0]), todo = [0];
  while (todo.length) {const i = todo.pop();rects.forEach((r, j) => {if (!seen.has(j) && touch(rects[i], r)) {seen.add(j);todo.push(j);}});}
  rects.forEach((r, j) => assert.ok(seen.has(j), `${r.name} is cut off`));
  // Walking west along Kirkeveien / Ring 2 latitude from home to Bekkestua: inside the walkable world all the way.
  const inAny = (x, s) => rects.some(r => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && s >= r.s0 - 1e-6 && s <= r.s1 + 1e-6);
  for (let x = 0; x >= -10500; x -= 10) {const s = x > -1200 ? 300 : x > -8000 ? 1100 : 2000;assert.ok(inAny(x, s), `x ${x}, s ${s}`);}
  for (let s = 300; s <= 2100; s += 10) assert.ok(inAny(-8000, s), `s ${s}`);
});

test('blend weights: half on a tile edge, whole B m inside, none B m outside', () => {
  const t = {x0: 0, s0: 0, x1: 800, s1: 800};
  assert.equal(WW.blendWeight(t, 0, 400), .5);
  assert.equal(WW.blendWeight(t, WW.B, 400), 1);
  assert.equal(WW.blendWeight(t, -WW.B, 400), 0);
  // two tiles side by side: the weights add to 1 across the shared edge
  const u = {x0: 800, s0: 0, x1: 1600, s1: 800};
  for (let x = 770; x <= 830; x += 3) assert.ok(Math.abs(WW.blendWeight(t, x, 400) + WW.blendWeight(u, x, 400) - 1) < 1e-9, `x ${x}`);
});

test('landmarks: the palace, Bislett, Colosseum, NRK, the Monolith, the theatre, the City Hall, the fountain and the bridge, inside the west', () => {
  const ix = WT.index(W), kinds = W.landmarks.map(l => l.kind).sort();
  assert.deepEqual(kinds, ['cityhall', 'dome', 'fountain', 'mast', 'monolith', 'palace', 'stadium', 'theatre', 'vbridge']);
  for (const l of W.landmarks) assert.ok(ix.at(l.c[0], l.c[1]) >= 0, l.name);
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.deepEqual(WL.centre(sq), [5, 5]);assert.deepEqual(WL.inset(sq, .5), [[2.5, 2.5], [7.5, 2.5], [7.5, 7.5], [2.5, 7.5]]);
  // (issue #219 round 3) a ring moved out and in by its corners, whichever way round it is given
  assert.deepEqual(WL.offset(sq, 1), [[-1, -1], [11, -1], [11, 11], [-1, 11]]);
  assert.deepEqual(WL.offset(sq.slice().reverse(), -1), [[1, 1], [9, 1], [9, 9], [1, 9]]);
  // the palace's columned front faces the Karl Johan statue on Slottsplassen (east of it), the theatre's faces Karl Johans gate
  const palace = W.landmarks.find(l => l.kind === 'palace'), ring = [];for (let i = 0; i < palace.ring.length; i += 2) ring.push([palace.ring[i], palace.ring[i + 1]]);
  const F = WL.facing(ring, palace.statue, 12);
  assert.ok(F && F.n[0] > .6, 'the front looks east');assert.ok(Math.hypot(palace.statue[0] - F.m[0], palace.statue[1] - F.m[1]) < 90, 'the statue stands in front of it');
  const th = W.landmarks.find(l => l.kind === 'theatre'), ch = W.landmarks.find(l => l.kind === 'cityhall');
  assert.ok(th.face && ch.face, 'the theatre and the City Hall know which way they face');
  const vb = W.landmarks.find(l => l.kind === 'vbridge'), L = Math.hypot(vb.b[0] - vb.a[0], vb.b[1] - vb.a[1]);
  assert.ok(L > 80 && L < 130, `Vigelandsbroen is about 100 m long (${L.toFixed(0)})`);
});

test('walk collision: static solids added and taken away again', () => {
  const floor = {points: [{x: -50, z: -50}, {x: 50, z: -50}, {x: 50, z: 50}, {x: -50, z: 50}], height: () => 0};
  const w = WC.createWorld({floors: [floor], obstacles: [], radius: .18});
  const box = [{points: [{x: 4, z: -1}, {x: 6, z: -1}, {x: 6, z: 1}, {x: 4, z: 1}], minY: -1, maxY: 5, kind: 'building'}];
  assert.ok(WC.canStand(w, {x: 5, z: 0}, 1.6, 0));
  WC.addStatic(w, box);assert.ok(!WC.canStand(w, {x: 5, z: 0}, 1.6, 0));
  WC.removeStatic(w, box);assert.ok(WC.canStand(w, {x: 5, z: 0}, 1.6, 0));
});

test('trees: no planted tree stands on a road or in a building (the Grefsen lesson)', () => {
  let n = 0;
  W.tiles.forEach((t, k) => {
    const d = WT.decode(W, t), trees = WT.seedTrees(d), C = 32, cells = new Map(), key = (i, j) => i * 100003 + j;
    const add = (o, x0, s0, x1, s1) => {for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(s0 / C); j <= Math.floor(s1 / C); j++) {const q = key(i, j);if (!cells.has(q)) cells.set(q, []);cells.get(q).push(o);}};
    for (const r of d.roads) for (let i = 0; i + 3 < r.p.length; i += 2) {const g = {r, i}, w = (r.w || 3) / 2;add(g, Math.min(r.p[i], r.p[i + 2]) - w, Math.min(r.p[i + 1], r.p[i + 3]) - w, Math.max(r.p[i], r.p[i + 2]) + w, Math.max(r.p[i + 1], r.p[i + 3]) + w);}
    for (const b of d.buildings) {const xs = b.ring.map(p => p[0]), ss = b.ring.map(p => p[1]);add({b}, Math.min(...xs), Math.min(...ss), Math.max(...xs), Math.max(...ss));}
    for (const tr of trees) {
      n++;
      for (const g of cells.get(key(Math.floor(tr.x / C), Math.floor(tr.s / C))) || []) {
        if (g.b) {assert.ok(!WT.inFlat(tr.x, tr.s, g.b.ring.flat()), `tile ${k}: tree at ${tr.x}, ${tr.s} in a building`);continue;}
        const p = g.r.p, i = g.i, ax = p[i], as = p[i + 1], dx = p[i + 2] - ax, ds = p[i + 3] - as, u = Math.max(0, Math.min(1, ((tr.x - ax) * dx + (tr.s - as) * ds) / (dx * dx + ds * ds || 1)));
        assert.ok(Math.hypot(tr.x - ax - u * dx, tr.s - as - u * ds) > (g.r.w || 3) / 2, `tile ${k}: tree at ${tr.x}, ${tr.s} on a ${g.r.k}`);
      }
    }
  });
  assert.ok(n > 1000, `${n} trees`);
});

test('ground: no spikes (the terrain model has bad values over the fjord; make-west clears them)', () => {
  let worst = 0, at = null;
  for (const t of W.tiles) {
    const g = WT.heights(t), n = g.nx;
    for (let j = 1; j < g.ns - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i, d = g.h[k] - (g.h[k - 1] + g.h[k + 1] + g.h[k - n] + g.h[k + n]) / 4;
      if (d > worst) {worst = d;at = [t.x0 + i * g.step, t.s0 + j * g.step];}
    }
  }
  assert.ok(worst < 15, `a point stands ${worst.toFixed(1)} m over its neighbours at ${at}`);
});

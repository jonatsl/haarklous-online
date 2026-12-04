/* The west of Oslo (issue #192): St. Hanshaugen, Bislett, Majorstuen, Frogner, Skøyen, Ullern, Smestad, Lysaker, Jar and
 * Bekkestua, in tiles of about 800 m that are decoded and built only when you come near (west-world.js). Pure functions,
 * also used by the Node tests and tools/make-west.py's checks.
 * Data: window.WEST from tools/make-west.py (west-data.js), a lean format for 50 km² of mostly villa suburbs:
 *   {step 8, seaRel, names, roadKinds, roadWidth, areaKinds, kinds, tiles: [{x0, s0, x1, s1, h, b, r, a, t, sea}], landmarks,
 *    places, stations}
 *   h: the 8 m height grid over the tile (corners included), decimetres relative to the stair door; each value is predicted from
 *      its west, north and north-west neighbours (w + n - nw) and the zigzag residual is Rice-coded (k = 1; 16 ones = 16 raw bits).
 *   b (buildings), r (roads), a (areas), t (trees): byte streams of unsigned varints. Coordinates are in 0.2 m from the tile's
 *      corner less 100 m; a ring or line is its first point and then zigzag steps.
 *      building: n, flags (style | 8 hip roof | kind << 4), height (0.25 m), ring;  road: kind, name + 1, n, line;
 *      area: kind, n, ring;  trees: count, then x, s of each.
 *   lit (a region's tiles, issue #245): road index step, flag (1 a lit track or steps: lamps; 2 a path without lamps);
 *   ski: the downhill slopes over the tile ([[x, s, …]]: open ground, no trees).
 * WestTiles.heights(tile) -> Float32Array (nx * ns, metres); WestTiles.decode(W, tile) -> {buildings [{ring, h, style, kind, hip}],
 *   roads [{k, w, n, p}], areas [{k, o}], trees [{x, s}], sea}; WestTiles.index(W) -> {at(x, s) -> tile index | -1, covers};
 *   WestTiles.hipOf(ring) (the smallest rectangle round a ring, for a hip roof); WestTiles.seedTrees(tile, d, seed) (trees in woods
 *   and gardens, seeded: OSM maps only a few); WestTiles.farBoxes(W, tile) (one box per building for the far view, straight from the
 *   stream); WestTiles.edges(W, i, others) (each side of a tile: the tiles or other data across it, for the seams).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WestTiles = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const STYLES = ['brick', 'plaster', 'shed', 'modern', 'industrial'];
  const Q = .2, PAD = 100;// coordinate unit (m) and the origin's offset from the tile corner
  const bytes = b64 => {
    if (typeof atob === 'function') {const bin = atob(b64), out = new Uint8Array(bin.length);for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);return out;}
    return new Uint8Array(Buffer.from(b64, 'base64'));
  };
  // A reader of unsigned varints (7 bits a byte, low first).
  function reader(b64) {
    const b = b64 ? bytes(b64) : new Uint8Array(0);let i = 0;
    const u = () => {let v = 0, m = 1, c;do {c = b[i++];v += (c & 127) * m;m *= 128;} while (c & 128);return v;};
    const z = () => {const v = u();return v % 2 ? -(v + 1) / 2 : v / 2;};
    return {u, z, get done() {return i >= b.length;}};
  }
  function heights(tile, step = 8) {
    const nx = Math.round((tile.x1 - tile.x0) / step) + 1, ns = Math.round((tile.s1 - tile.s0) / step) + 1, out = new Float32Array(nx * ns), dm = new Int32Array(nx * ns);
    const b = bytes(tile.h);let bit = 0;
    const one = () => {const v = (b[bit >> 3] >> (7 - (bit & 7))) & 1;bit++;return v;};
    for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) {
      let q = 0;while (q < 16 && one()) q++;
      let zz;if (q === 16) {zz = 0;for (let k = 0; k < 16; k++) zz = zz * 2 + one();} else zz = q * 2 + one();
      const r = zz % 2 ? -(zz + 1) / 2 : zz / 2, k = j * nx + i;
      const W = i ? dm[k - 1] : 0, N = j ? dm[k - nx] : 0, NW = i && j ? dm[k - nx - 1] : 0;
      const pred = i && j ? W + N - NW : i ? W : j ? N : 0;
      dm[k] = pred + r;out[k] = dm[k] / 10;
    }
    return {h: out, nx, ns, step, x0: tile.x0, s0: tile.s0, x1: tile.x0 + (nx - 1) * step, s1: tile.s0 + (ns - 1) * step};
  }
  // Bilinear height (metres relative to the stair door) on a decoded grid, clamped to it.
  function heightOn(g, x, s) {
    const fi = Math.min(g.nx - 1.001, Math.max(0, (x - g.x0) / g.step)), fj = Math.min(g.ns - 1.001, Math.max(0, (s - g.s0) / g.step)), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, n = g.nx, h = g.h;
    return h[j * n + i] * (1 - u) * (1 - v) + h[j * n + i + 1] * u * (1 - v) + h[(j + 1) * n + i] * (1 - u) * v + h[(j + 1) * n + i + 1] * u * v;
  }
  const origin = tile => [tile.x0 - PAD, tile.s0 - PAD];
  function line(rd, n, ox, os) {
    const p = new Array(n * 2);let x = rd.u(), s = rd.u();p[0] = ox + x * Q;p[1] = os + s * Q;
    for (let c = 1; c < n; c++) {x += rd.z();s += rd.z();p[c * 2] = ox + x * Q;p[c * 2 + 1] = os + s * Q;}
    return p;
  }
  const r2 = v => Math.round(v * 100) / 100;
  function decode(W, tile) {
    const [ox, os] = origin(tile), d = {x0: tile.x0, s0: tile.s0, x1: tile.x1, s1: tile.s1, buildings: [], roads: [], areas: [], trees: [], sea: tile.sea || [], landmarks: []};
    {const rd = reader(tile.b);while (!rd.done) {
      const n = rd.u(), flags = rd.u(), h = rd.u() / 4, p = line(rd, n, ox, os), ring = [];for (let c = 0; c < n; c++) ring.push([r2(p[c * 2]), r2(p[c * 2 + 1])]);
      d.buildings.push({id: null, ring, h, style: STYLES[flags & 7], kind: W.kinds[flags >> 4] || '', hip: flags & 8 ? hipOf(ring) : null});
    }}
    {const rd = reader(tile.r);while (!rd.done) {
      const k = W.roadKinds[rd.u()], nm = rd.u(), n = rd.u(), p = line(rd, n, ox, os).map(r2);
      d.roads.push({k, w: k === 'tram' ? 2.6 : k === 'rail' ? 3.6 : W.roadWidth[k], n: nm ? W.names[(tile.nameBase || 0) + nm - 1] : null, p});// (a region's names follow the west's, map-regions.js)
    }}
    // (a region's tiles, issue #245: `lit` marks the paths with lamps (r.lit: a lit track) and those without (r.dark: the forest,
    // ski tracks, lit=no; night-lights.js); `ski` the downhill slopes, where no trees grow)
    {const rd = reader(tile.lit);let i = 0;while (!rd.done) {i += rd.u();const f = rd.u(), r = d.roads[i];if (r) {if (f === 1) r.lit = true;else r.dark = true;}}}
    if (tile.ski) d.slopes = tile.ski;
    {const rd = reader(tile.a);while (!rd.done) {const k = W.areaKinds[rd.u()], n = rd.u();d.areas.push({k, o: line(rd, n, ox, os).map(r2)});}}
    // Car streets on bridges (issue #219): [road index, layer, under], in bridges-data.js's way format (road-surface.js).
    d.bridges = (tile.br || []).map(([i, L, under]) => {const r = d.roads[i];return r ? {id: `${tile.x0},${tile.s0}:${i}`, k: r.k, n: r.n, L, w: r.w, p: r.p, under} : null;}).filter(Boolean);
    {const rd = reader(tile.t);if (!rd.done) {const n = rd.u();for (let c = 0; c < n; c++) d.trees.push({x: r2(ox + rd.u() * Q), s: r2(os + rd.u() * Q)});}}
    return d;
  }
  // The smallest-area rectangle round a ring (rotating the hull's edges), corners in order; for a hip roof.
  function hipOf(ring) {
    let best = null;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < .3) continue;
      const ux = (b[0] - a[0]) / L, us = (b[1] - a[1]) / L;let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of ring) {const u = p[0] * ux + p[1] * us, v = -p[0] * us + p[1] * ux;u0 = Math.min(u0, u);u1 = Math.max(u1, u);v0 = Math.min(v0, v);v1 = Math.max(v1, v);}
      const area = (u1 - u0) * (v1 - v0);
      if (!best || area < best.area) best = {area, ux, us, u0, u1, v0, v1};
    }
    if (!best) return null;
    const P = (u, v) => [r2(u * best.ux - v * best.us), r2(u * best.us + v * best.ux)];
    return [P(best.u0, best.v0), P(best.u1, best.v0), P(best.u1, best.v1), P(best.u0, best.v1)];
  }
  // Tile lookup on a 32 m lattice (tile edges are multiples of 16 m). Kept per data set while its tile list is the same.
  const indexes = new WeakMap();
  function index(W) {
    const had = indexes.get(W);if (had && had.n === W.tiles.length && had.tiles === W.tiles) return had.ix;
    const ix = makeIndex(W);indexes.set(W, {n: W.tiles.length, tiles: W.tiles, ix});return ix;
  }
  function makeIndex(W) {
    const C = 32, tiles = W.tiles;let X0 = Infinity, S0 = Infinity, X1 = -Infinity, S1 = -Infinity;
    for (const t of tiles) {X0 = Math.min(X0, t.x0);S0 = Math.min(S0, t.s0);X1 = Math.max(X1, t.x1);S1 = Math.max(S1, t.s1);}
    const nx = Math.ceil((X1 - X0) / C) + 1, ns = Math.ceil((S1 - S0) / C) + 1, cells = new Int16Array(nx * ns).fill(-1);
    tiles.forEach((t, k) => {for (let j = Math.floor((t.s0 - S0) / C); j < Math.ceil((t.s1 - S0) / C); j++) for (let i = Math.floor((t.x0 - X0) / C); i < Math.ceil((t.x1 - X0) / C); i++) if (cells[j * nx + i] < 0) cells[j * nx + i] = k;});
    const inT = (t, x, s) => x >= t.x0 && x <= t.x1 && s >= t.s0 && s <= t.s1;
    function at(x, s) {
      if (x < X0 || x > X1 || s < S0 || s > S1) return -1;
      const i = Math.min(nx - 1, Math.floor((x - X0) / C)), j = Math.min(ns - 1, Math.floor((s - S0) / C)), k = cells[j * nx + i];
      if (k >= 0 && inT(tiles[k], x, s)) return k;
      // (a 32 m cell that two tiles share: 16 m wide tiles meet inside it)
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {const q = cells[Math.max(0, Math.min(ns - 1, j + b)) * nx + Math.max(0, Math.min(nx - 1, i + a))];if (q >= 0 && inT(tiles[q], x, s)) return q;}
      return -1;
    }
    return {at, covers: (x, s) => at(x, s) >= 0, box: {x0: X0, s0: S0, x1: X1, s1: S1}};
  }
  // Each side of a tile cut into pieces by what lies across it: another west tile ({tile}), other map data ({other: true}), or
  // nothing (the edge of the world). others(x, s) -> true where other ground data (the old square, a district patch) is.
  function edges(W, k, others) {
    const t = W.tiles[k], out = [], ix = index(W);
    const sides = [{side: 'n', a: [t.x0, t.s0], b: [t.x1, t.s0], o: [0, -1]}, {side: 's', a: [t.x0, t.s1], b: [t.x1, t.s1], o: [0, 1]},
      {side: 'w', a: [t.x0, t.s0], b: [t.x0, t.s1], o: [-1, 0]}, {side: 'e', a: [t.x1, t.s0], b: [t.x1, t.s1], o: [1, 0]}];
    for (const S of sides) {
      const L = Math.hypot(S.b[0] - S.a[0], S.b[1] - S.a[1]);let cur = null;
      for (let m = 0; m < L; m += 16) {
        const x = S.a[0] + (S.b[0] - S.a[0]) * (m + 8) / L + S.o[0] * 4, s = S.a[1] + (S.b[1] - S.a[1]) * (m + 8) / L + S.o[1] * 4;
        const q = ix.at(x, s), what = q >= 0 && q !== k ? 't' + q : others && others(x, s) ? 'other' : 'none';
        if (cur && cur.what === what) cur.t1 = Math.min(L, m + 16);
        else {cur = {side: S.side, what, tile: what[0] === 't' ? +what.slice(1) : -1, t0: m, t1: Math.min(L, m + 16), a: S.a, b: S.b, L};out.push(cur);}
      }
    }
    return out;
  }
  // A small deterministic hash (0..1).
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  const inFlat = (x, s, f) => {let r = false;for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {if ((f[i + 1] > s) !== (f[j + 1] > s) && x < (f[j] - f[i]) * (s - f[i + 1]) / (f[j + 1] - f[i + 1]) + f[i]) r = !r;}return r;};
  const inRing = (x, s, ring) => {let r = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};
  // Trees seeded in woods (one per ~13 m) and gardens (residential land, one per ~24 m, not in a building or on a street),
  // on a jittered lattice in world coordinates, so the same tree stands in the same place every time. OSM's own trees are kept.
  function seedTrees(d, {wood = 13, garden = 24, park = 30} = {}) {
    const out = [], cell = 32, grid = new Map(), key = (i, j) => i * 100003 + j;
    const put = (list, f) => {for (const it of list) {const b = f(it);for (let i = Math.floor(b[0] / cell); i <= Math.floor(b[2] / cell); i++) for (let j = Math.floor(b[1] / cell); j <= Math.floor(b[3] / cell); j++) {const k = key(i, j);if (!grid.has(k)) grid.set(k, []);grid.get(k).push(it);}}};
    const bb = pts => {let x0 = Infinity, s0 = Infinity, x1 = -Infinity, s1 = -Infinity;for (const p of pts) {x0 = Math.min(x0, p[0]);x1 = Math.max(x1, p[0]);s0 = Math.min(s0, p[1]);s1 = Math.max(s1, p[1]);}return [x0, s0, x1, s1];};
    const segs = [];
    for (const r of d.roads) for (let i = 0; i + 3 < r.p.length; i += 2) segs.push({kind: 'r', a: [r.p[i], r.p[i + 1]], b: [r.p[i + 2], r.p[i + 3]], w: (r.w || 3) / 2 + (r.k === 'footway' || r.k === 'path' || r.k === 'track' ? .8 : 2.2)});
    put(segs, g => [Math.min(g.a[0], g.b[0]) - g.w, Math.min(g.a[1], g.b[1]) - g.w, Math.max(g.a[0], g.b[0]) + g.w, Math.max(g.a[1], g.b[1]) + g.w]);
    const blds = d.buildings.map(b => ({kind: 'b', ring: b.ring, box: bb(b.ring)}));put(blds, b => [b.box[0] - 2.5, b.box[1] - 2.5, b.box[2] + 2.5, b.box[3] + 2.5]);
    const wet = d.areas.filter(a => a.k === 'water').concat((d.slopes || []).map(o => ({o}))).map(a => ({kind: 'w', o: a.o, box: bb(pairs(a.o))}));put(wet, w => w.box);
    const free = (x, s) => {
      for (const it of grid.get(key(Math.floor(x / cell), Math.floor(s / cell))) || []) {
        if (it.kind === 'r') {const dx = it.b[0] - it.a[0], ds = it.b[1] - it.a[1], t = Math.max(0, Math.min(1, ((x - it.a[0]) * dx + (s - it.a[1]) * ds) / (dx * dx + ds * ds || 1)));if (Math.hypot(x - it.a[0] - t * dx, s - it.a[1] - t * ds) < it.w) return false;}
        else if (it.kind === 'b') {if (x > it.box[0] - 2.5 && x < it.box[2] + 2.5 && s > it.box[1] - 2.5 && s < it.box[3] + 2.5 && (inRing(x, s, it.ring) || nearRing(x, s, it.ring, 2.5))) return false;}
        else if (inFlat(x, s, it.o)) return false;
      }
      for (const f of d.sea) if (inFlat(x, s, f)) return false;
      return true;
    };
    const fill = (o, step, salt, mix) => {
      const b = bb(pairs(o)), x0 = Math.max(d.x0, b[0]), x1 = Math.min(d.x1, b[2]), s0 = Math.max(d.s0, b[1]), s1 = Math.min(d.s1, b[3]);
      for (let i = Math.floor(x0 / step); i <= Math.floor(x1 / step); i++) for (let j = Math.floor(s0 / step); j <= Math.floor(s1 / step); j++) {
        const h0 = hash(i * 7349 + j * 1361 + salt);if (h0 < .18) continue;
        const x = (i + .15 + .7 * hash(i * 911 + j * 3571 + salt)) * step, s = (j + .15 + .7 * hash(i * 2741 + j * 613 + salt + 1)) * step;
        if (x < d.x0 || x >= d.x1 || s < d.s0 || s >= d.s1 || !inFlat(x, s, o) || !free(x, s)) continue;
        out.push({x: r2(x), s: r2(s), h: 8 + 9 * hash(i * 53 + j * 97 + salt), seeded: true, mix});// (mix: which trees grow there, tree-models.js)
      }
    };
    for (const a of d.areas) {
      if (a.k === 'wood') fill(a.o, wood, 11, 'wood');
      else if (a.k === 'garden') fill(a.o, garden, 23, 'villa');
      else if (a.k === 'grass' && park) fill(a.o, park, 37, 'city');
    }
    return out;
  }
  const pairs = flat => {const out = [];for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);return out;};
  function nearRing(x, s, ring, m) {
    for (let i = 0; i < ring.length; i++) {const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], ds = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (s - a[1]) * ds) / (dx * dx + ds * ds || 1)));if (Math.hypot(x - a[0] - t * dx, s - a[1] - t * ds) < m) return true;}
    return false;
  }
  // One box per building for the far view, read straight from the stream (no rings are made): centre, length along the longest
  // wall, width, the angle of that wall (atan2(ds, dx)), height and kind. Sheds and garages under 40 m² are left out.
  function farBoxes(W, tile) {
    const [ox, os] = origin(tile), rd = reader(tile.b), out = [];
    const xs = new Float64Array(4096), ss = new Float64Array(4096);
    while (!rd.done) {
      const n = rd.u(), flags = rd.u(), h = rd.u() / 4;let x = rd.u(), s = rd.u();xs[0] = ox + x * Q;ss[0] = os + s * Q;
      for (let c = 1; c < n; c++) {x += rd.z();s += rd.z();if (c < 4096) {xs[c] = ox + x * Q;ss[c] = os + s * Q;}}
      const m = Math.min(n, 4096);let best = 0, ux = 1, us = 0;
      for (let c = 0; c < m; c++) {const e = (c + 1) % m, dx = xs[e] - xs[c], ds = ss[e] - ss[c], L = dx * dx + ds * ds;if (L > best) {best = L;const l = Math.sqrt(L);ux = dx / l;us = ds / l;}}
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let c = 0; c < m; c++) {const u = xs[c] * ux + ss[c] * us, v = -xs[c] * us + ss[c] * ux;u0 = Math.min(u0, u);u1 = Math.max(u1, u);v0 = Math.min(v0, v);v1 = Math.max(v1, v);}
      const L = u1 - u0, Wd = v1 - v0, kind = W.kinds[flags >> 4] || '';
      if (L * Wd < 40 && (flags & 7) === 2) continue;
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      out.push({x: cu * ux - cv * us, s: cu * us + cv * ux, L, W: Wd, a: Math.atan2(us, ux), h, kind, style: STYLES[flags & 7], hip: !!(flags & 8)});
    }
    return out;
  }
  return {decode, heights, heightOn, index, edges, hipOf, seedTrees, farBoxes, reader, STYLES, Q, PAD, hash, inFlat, pairs};
});

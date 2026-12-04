/* The west of Oslo in the game (issue #192): the tiles of west-data.js (WestTiles) brought in round the player and dropped again.
 * Pure parts (Node-tested): WestWorld.terrain(W) (the real ground of every tile, decoded at the start: it is small),
 * WestWorld.playBoxes(W, others) (the walkable box of each tile for Surroundings.walkRects), WestWorld.blendWeight.
 * WestWorld.create(kit) (browser, made by surroundings.js) -> {covers, height, natural, update(x, s, flying), ensure(x, s),
 *   surfaceAt, traffic, greenery, solids(), onSolids, onTile(f), tiles, stats}. onTile(f): f({k, on, d, box, near, far}) when a tile
 *   is built (on: true; d = the decoded tile: buildings with base / top, roads, areas, trees; near / far = its groups) or dropped,
 *   e.g. for a layer of lights of its own.
 * Regions (issue #245, map-regions.js): the north and the east join W.tiles after the west's own tiles; every tile is built
 *   the same way. A tile far away holds no meshes, textures or solids of its own: only its packed data, its share of the
 *   shared far meshes (the coarse ground of its part of the map and the big buildings) and, while the high view is on, its
 *   high-view boxes. Its height grid is decoded when something asks for a height there and given back when unused (LRU).
 * Levels of a tile:
 *   0  far: nothing of its own. Within DETAIL m: far ground (32 m grid, the real ground 0.5 m low, the townscape texture) and
 *      one box per building (one instanced mesh a tile, straight from the data stream), made when it comes within DETAIL m
 *      and given back beyond DETAIL + FAR_DROP m;
 *   1  in the background, nearest first: decoded; the far ground gets its own painting (roads, parks, water, buildings);
 *   2  within NEAR m (FLY_NEAR when flying): its own flat streets (RoadSurface over the tile and 96 m round it), the near ground
 *      in 400 m pieces, the buildings with their facades, trees, sea, landmarks, the edge fence, the solids you bump into.
 *      Dropped again beyond NEAR + DROP m.
 * The ground you stand on and see is one function (height): inside a tile its own street surface; within B m of a tile edge the
 * neighbouring tiles' surfaces are blended in (each tile's weight falls from 1 at B m inside to 0 at B m outside its box), and
 * within B m of other map data (the old square, the district patches) it eases to that data's own surface at the edge, so you
 * walk and drive across every seam without a step.
 * Data (c) OpenStreetMap contributors (ODbL 1.0) and Kartverket (CC BY 4.0).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WestWorld = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const B = 24, MARGIN = 96, SUB = 400, GSUB = 200, NEAR = 650, FLY_NEAR = 1000, DROP = 450, STREET_DROP = 1.6;
  // Far away (beyond DETAIL m) a tile shows only the shared coarse ground and its big buildings (2 draw calls for the whole west).
  const DETAIL = 2000, BIG_H = 14, BIG_AREA = 900, FAR_DROP = 1200;
  const W_ = () => (typeof window === 'undefined' ? globalThis : window);
  const clamp01 = v => Math.max(0, Math.min(1, v)), smooth = t => {t = clamp01(t);return t * t * (3 - 2 * t);};
  // A tile's weight at a point: 1 from B m inside its box, 0 from B m outside, smooth between (0.5 on the edge).
  function blendWeight(t, x, s) {
    const dx = Math.max(t.x0 - x, 0, x - t.x1), ds = Math.max(t.s0 - s, 0, s - t.s1);
    const sd = dx || ds ? -Math.hypot(dx, ds) : Math.min(x - t.x0, t.x1 - x, s - t.s0, t.s1 - s);
    return smooth(.5 + sd / (2 * B));
  }
  // The real ground of every tile. A tile's 8 m grid is decoded when a height there is first asked for, and the least
  // recently used ones are given back when more than `cap` are decoded (issue #245: 40 KB a tile, 230 tiles).
  function terrain(W, WT = W_().WestTiles, cap = 48) {
    const ix = WT.index(W), grids = new Array(W.tiles.length).fill(null), last = new Float64Array(W.tiles.length), held = [];let clock = 0, decodes = 0;
    const grid = k => {
      let g = grids[k];
      if (!g) {
        g = grids[k] = WT.heights(W.tiles[k], W.step);decodes++;held.push(k);
        if (held.length > cap) {let o = 0;for (let i = 1; i < held.length; i++) if (last[held[i]] < last[held[o]]) o = i;grids[held[o]] = null;held.splice(o, 1);}
      }
      last[k] = ++clock;return g;
    };
    return {ix, grid, get held() {return held.length;}, get decodes() {return decodes;}, at(x, s) {const k = ix.at(x, s);return k < 0 ? null : WT.heightOn(grid(k), x, s);}};
  }
  // The walkable box of each tile: the whole tile, 40 m in from a side that faces nothing (the edge of the world, with a fence).
  function playBoxes(W, others, WT = W_().WestTiles) {
    return W.tiles.map((t, k) => {
      const e = WT.edges(W, k, others), inset = {};
      for (const side of ['n', 's', 'w', 'e']) {const ps = e.filter(q => q.side === side);inset[side] = ps.length && ps.every(q => q.what === 'none') ? 40 : 0;}
      return {name: 'West ' + k, x0: t.x0, s0: t.s0, x1: t.x1, s1: t.s1, play: {x0: t.x0 + inset.w, s0: t.s0 + inset.n, x1: t.x1 - inset.e, s1: t.s1 - inset.s}};
    });
  }
  const segNear = (x, s, a, b) => {const dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (s - a[1]) * ds) / L));return {d: Math.hypot(x - a[0] - u * dx, s - a[1] - u * ds), u};};
  const boxNear = (a, b, m) => a.x0 <= b.x1 + m && b.x0 <= a.x1 + m && a.s0 <= b.s1 + m && b.s0 <= a.s1 + m;
  // The high view (issue #228). highNow: is the camera high up? More than 55 m over the ground under it or 150 m over the city's
  // ground (the local origin's), and back to low below 35 / 110 m (so it does not flicker on the edge).
  function highNow(prev, above, alt) {return prev ? above > 35 || alt > 110 : above > 55 || alt > 150;}
  // The map texture of the whole west: m metres a pixel over the box of all tiles; rect(t) a tile's pixels, size(t) the square
  // painting a tile is drawn at (a power of two), uv(x, s) the texture coordinates of a point (the canvas is flipped on upload).
  const ATLAS_M = 3.125;
  function atlasLayout(W, m = ATLAS_M) {// (W: anything with tiles: the west, or one part of a region, issue #245)
    let X0 = Infinity, S0 = Infinity, X1 = -Infinity, S1 = -Infinity;
    for (const t of W.tiles) {X0 = Math.min(X0, t.x0);S0 = Math.min(S0, t.s0);X1 = Math.max(X1, t.x1);S1 = Math.max(S1, t.s1);}
    const px = x => Math.round((x - X0) / m), py = s => Math.round((s - S0) / m), w = px(X1), h = py(S1);
    const rect = t => ({x: px(t.x0), y: py(t.s0), w: px(t.x1) - px(t.x0), h: py(t.s1) - py(t.s0)});
    return {X0, S0, X1, S1, m, w, h, rect, size: t => {const r = rect(t);return 2 ** Math.ceil(Math.log2(Math.max(16, r.w, r.h)));},
      uv: (x, s) => [(x - X0) / (w * m), 1 - (s - S0) / (h * m)]};
  }

  function create(K) {
    const {T, W, ground, CT} = K, WT = W_().WestTiles, ter = K.terrain, ix = ter.ix;
    const S = W.tiles.map((t, k) => ({k, t, region: t.region || 'west', atlas: t.atlas || 'west', level: 0, d: null, R: null, G: null, near: null, farGroup: null, farGround: null, boxes: null, solids: null, job: null, cx: (t.x0 + t.x1) / 2, cs: (t.s0 + t.s1) / 2}));
    for (const A of S) {A.nb = S.filter(U => U !== A && boxNear(A.t, U.t, MARGIN));A.adj = A.nb.filter(U => boxNear(A.t, U.t, B + 1));}
    // Seams with other map data: the pieces of tile sides with other data across, with the side's outward direction.
    const pieces = [];
    for (const A of S) for (const e of WT.edges(W, A.k, K.globalCovers)) {
      if (e.what !== 'other') continue;
      const ux = (e.b[0] - e.a[0]) / e.L, us = (e.b[1] - e.a[1]) / e.L, o = {n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0]}[e.side];
      pieces.push({a: [e.a[0] + ux * e.t0, e.a[1] + us * e.t0], b: [e.a[0] + ux * e.t1, e.a[1] + us * e.t1], o});
    }
    const box = p => ({x0: Math.min(p.a[0], p.b[0]), x1: Math.max(p.a[0], p.b[0]), s0: Math.min(p.a[1], p.b[1]), s1: Math.max(p.a[1], p.b[1])});
    for (const A of S) A.seams = pieces.filter(p => boxNear(A.t, box(p), B + 1));
    // The other data's own surface just across the edge, at the nearest point of the seam piece (exact: a kerb that crosses the
    // seam meets its own kerb).
    const seamAt = (p, u) => K.globalHeight(p.a[0] + (p.b[0] - p.a[0]) * u + p.o[0] * .02, p.a[1] + (p.b[1] - p.a[1]) * u + p.o[1] * .02);
    const own = (A, x, s) => A.R ? A.R.height(x, s) : K.natural(x, s);
    function blendWest(A, x, s) {
      const t = A.t, sd = Math.min(x - t.x0, t.x1 - x, s - t.s0, t.s1 - s);
      if (sd >= B) return own(A, x, s);
      let sum = 0, ws = 0;
      for (const U of [A, ...A.adj]) {const w = blendWeight(U.t, x, s);if (w <= 0) continue;sum += w * own(U, x, s);ws += w;}
      return ws > 0 ? sum / ws : own(A, x, s);
    }
    function heightIn(A, x, s) {
      let h = blendWest(A, x, s), best = B, piece = null, pu = 0;
      for (const p of A.seams) {const q = segNear(x, s, p.a, p.b);if (q.d < best) {best = q.d;piece = p;pu = q.u;}}
      if (piece) h += (1 - smooth(best / B)) * (seamAt(piece, pu) - h);
      if (A.bumps) for (const f of A.bumps) {const v = f(x, s);if (v !== null && v > h) h = v;}// (the Monolith's steps)
      return h;
    }
    const covers = (x, s) => ix.at(x, s) >= 0;
    function height(x, s) {const k = ix.at(x, s);return k < 0 ? K.natural(x, s) : heightIn(S[k], x, s);}

    // ---------- Within DETAIL m: the tile's far ground and far building boxes (made when it comes near, given back far away) ----------
    function farGround(A) {
      const t = A.t, res = 32, ni = Math.max(1, Math.round((t.x1 - t.x0) / res)), nj = Math.max(1, Math.round((t.s1 - t.s0) / res));
      const pos = new Float32Array((ni + 1) * (nj + 1) * 3), uv = new Float32Array((ni + 1) * (nj + 1) * 2), index = [];
      for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
        const x = t.x0 + (t.x1 - t.x0) * i / ni, s = t.s0 + (t.s1 - t.s0) * j / nj, k = j * (ni + 1) + i;
        pos[k * 3] = x;pos[k * 3 + 1] = ground + K.natural(x, s) - .5;pos[k * 3 + 2] = s;uv[k * 2] = (x + 9000) / 18000;uv[k * 2 + 1] = 1 - (s + 9000) / 18000;
      }
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {const a = j * (ni + 1) + i, b = a + 1, c = a + ni + 1, d = c + 1;index.push(a, c, b, b, c, d);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(pos, 3));g.setAttribute('uv', new T.BufferAttribute(uv, 2));g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
      const m = new T.Mesh(g, K.horizonMat);m.name = 'Terrain (west far)';m.receiveShadow = true;m.userData.noMerge = true;K.geoFar.add(m);A.farGround = m;A.ni = ni;A.nj = nj;
    }
    // A unit box (walls white, roof grey: multiplied by each building's colour) and a house with a hip roof.
    const unitBox = (() => {const g = new T.BoxGeometry(1, 1, 1);g.translate(0, .5, 0);const c = [], p = g.attributes.position;for (let i = 0; i < p.count; i++) {const top = p.getY(i) > .99 && g.attributes.normal.getY(i) > .9;c.push(top ? .62 : 1, top ? .6 : 1, top ? .58 : 1);}g.setAttribute('color', new T.Float32BufferAttribute(c, 3));return g;})();
    const boxMat = new T.MeshStandardMaterial({vertexColors: true, roughness: .9, metalness: 0});boxMat.userData.farWalls = true;// (rows of windows, GameLight)
    // West of Majorstuen (and in the new regions, issue #245) a small low building OSM calls only 'yes' is a villa: wooden walls
    // (the 'house' look, as Grefsen's).
    const ringArea = r => {let a = 0;for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);return a / 2;};
    const villa = (kind, area, h, x, A) => (!kind || kind === 'yes') && (x < -4200 || A.region !== 'west') && area < 260 && h < 11 ? 'house' : kind;
    const boxLook = (A, b, i) => CT.classify({style: b.style, kind: villa(b.kind, b.L * b.W, b.h, b.x, A), h: b.h, x: b.x, s: b.s, seed: (i * 7919 + A.k * 104729) % 1000003});
    function farBoxes(A) {
      const list = WT.farBoxes(W, A.t);if (!list.length) return;
      const mesh = new T.InstancedMesh(unitBox, boxMat, list.length), m = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), col = new T.Color();
      list.forEach((b, i) => {
        const g = ground + K.natural(b.x, b.s), look = boxLook(A, b, i);
        q.setFromAxisAngle(up, -b.a);m.compose(p.set(b.x, g - 1, b.s), q, sc.set(Math.max(1, b.L), b.h + 1, Math.max(1, b.W)));mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, K.city.farColour(look.upper, col.set(look.tint)));
      });
      mesh.instanceMatrix.needsUpdate = true;if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;mesh.computeBoundingSphere();
      mesh.name = 'Buildings (' + A.region + ' far boxes)';mesh.userData.noMerge = true;K.geoFar.add(mesh);A.boxes = mesh;
    }
    // (made when the tile comes within DETAIL m; given back beyond DETAIL + FAR_DROP m, issue #245)
    function ensureFar(A) {if (!A.farGround) {farGround(A);farBoxes(A);refresh(A);}}
    function dropFar(A) {
      if (!A.farGround) return;unpaint(A);
      A.farGround.removeFromParent();A.farGround.geometry.dispose();A.farGround = null;
      if (A.boxes) {A.boxes.removeFromParent();A.boxes.dispose();A.boxes = null;}
    }
    // The whole west far away: one coarse ground (64 m, a little below the tiles' own: its corners take the lowest ground within
    // 64 m) and one mesh of the big buildings, with each tile's share switched off while the tile shows its own.
    // (one coarse ground for each part of the map, issue #245: each gets its own high-view map texture)
    const bigList = [];
    function coarseGround(list, label) {
      const res = 64, pos = [], uv = [], index = [];
      for (const A of list) {
        const t = A.t, ni = Math.max(1, Math.round((t.x1 - t.x0) / res)), nj = Math.max(1, Math.round((t.s1 - t.s0) / res)), base = pos.length / 3;
        for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
          const x = t.x0 + (t.x1 - t.x0) * i / ni, s = t.s0 + (t.s1 - t.s0) * j / nj;let lo = Infinity;
          for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) lo = Math.min(lo, K.natural(x + a * 32, s + b * 32));
          pos.push(x, ground + lo - 1.5, s);uv.push((x + 9000) / 18000, 1 - (s + 9000) / 18000);
        }
        for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {const a = base + j * (ni + 1) + i, b = a + 1, c = a + ni + 1, d = c + 1;index.push(a, c, b, b, c, d);}
      }
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
      const m = new T.Mesh(g, K.horizonMat);m.name = 'Terrain (' + label + ', far away)';m.receiveShadow = true;m.userData.noMerge = true;K.geoFar.add(m);return m;
    }
    const t0 = performance.now();
    // The big buildings of every tile (straight from the streams; the tiles' own meshes are made only near), and the count of all.
    let totalBoxes = 0;
    {
      const m = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), col = new T.Color();
      for (const A of S) {
        const list = WT.farBoxes(W, A.t);totalBoxes += list.length;
        list.forEach((b, i) => {
          if (!(b.h >= BIG_H || b.L * b.W >= BIG_AREA)) return;
          const g = ground + K.natural(b.x, b.s), look = boxLook(A, b, i);
          q.setFromAxisAngle(up, -b.a);m.compose(p.set(b.x, g - 1, b.s), q, sc.set(Math.max(1, b.L), b.h + 1, Math.max(1, b.W)));
          bigList.push({k: A.k, m: m.clone(), c: K.city.farColour(look.upper, col.set(look.tint)).clone()});
        });
      }
    }
    const groups = new Map();for (const A of S) {if (!groups.has(A.atlas)) groups.set(A.atlas, []);groups.get(A.atlas).push(A);}
    const coarses = new Map();for (const [key, list] of groups) coarses.set(key, coarseGround(list, key === 'west' ? 'west' : key.split(':')[0]));
    const coarse = coarses.get('west') || coarses.values().next().value, bigRange = new Map();
    const big = bigList.length ? new T.InstancedMesh(unitBox, boxMat, bigList.length) : null, ZERO = new T.Matrix4().makeScale(0, 0, 0);
    if (big) {
      bigList.forEach((b, i) => {big.setMatrixAt(i, b.m);if (b.c) big.setColorAt(i, b.c);const r = bigRange.get(b.k) || [i, i];r[1] = i + 1;bigRange.set(b.k, r);});
      big.computeBoundingSphere();big.name = 'Buildings (west, far away)';big.userData.noMerge = true;K.geoFar.add(big);
    }
    // Which boxes a tile shows (no two boxes in one place): within DETAIL m its own (until it is built), beyond it its big buildings
    // in the shared mesh; high up, once the high view is ready (below), neither: the high view's two meshes show them all.
    let highOn = false, highReady = false, filled = false;
    function refresh(A) {
      if (A.boxes) A.boxes.visible = A.detail && A.level < 2 && !highReady;
      const r = big && bigRange.get(A.k), bigOn = !A.detail;
      if (r && A.bigOn !== bigOn) {A.bigOn = bigOn;for (let i = r[0]; i < r[1]; i++) big.setMatrixAt(i, bigOn ? bigList[i].m : ZERO);big.instanceMatrix.needsUpdate = true;}
    }
    // detail on: the tile's own ground and boxes
    function setDetail(A, on) {if (A.detail === on) return;A.detail = on;if (on) ensureFar(A);if (A.farGround) A.farGround.visible = on;refresh(A);}
    for (const A of S) {A.detail = false;A.bigOn = true;refresh(A);}

    // ---------- The high view (issue #228): Grefsenkollen, Holmenkollen's tower, a helicopter, the Barcode's top floor ----------
    // High up (highNow) the west's buildings are shown as boxes with their hip roofs in two instanced meshes: every building of the
    // tiles within FULL_REACH m, all but the small ones (sheds, garages: under a pixel there) out to HIGH_REACH, the big ones beyond (the meshes are filled again when a tile crosses that line or is built or
    // dropped); and every tile is painted once, nearest first and a few ms a frame, into one map texture for the shared coarse
    // ground (the drawn map at 3.1 m a pixel: single streets and blocks read from the hill). Each tile's decoded data goes past the
    // onHigh listeners on the way (the street lamps at night), then {done: true}.
    // (one map texture for each part of the map, issue #245: the west's at 3.1 m a pixel as before, a region's at its own `atlasM`)
    const FULL_REACH = 2500, HIGH_REACH = 5500, SMALL_AREA = 90, CAP = Math.max(1, totalBoxes);
    const ATS = new Map();for (const [key, list] of groups) ATS.set(key, atlasLayout({tiles: list.map(A => A.t)}, list[0].t.atlasM || ATLAS_M));
    const wallBox = (() => {// a box without its bottom (10 triangles), its flat roof dark grey
      const g = new T.BoxGeometry(1, 1, 1);g.translate(0, .5, 0);g.clearGroups();const N = g.attributes.normal, c = [], keep = [], idx = g.index.array;
      for (let i = 0; i < N.count; i++) {const top = N.getY(i) > .9;c.push(top ? .5 : 1, top ? .49 : 1, top ? .48 : 1);}
      for (let t = 0; t < idx.length; t += 3) if (N.getY(idx[t]) > -.9) keep.push(idx[t], idx[t + 1], idx[t + 2]);
      g.setAttribute('color', new T.Float32BufferAttribute(c, 3));g.setIndex(keep);return g;
    })();
    const hipGeo = (() => {// a hip roof on a 1 × 1 plan (x along the house), 1 high, ridge 0.44 long (6 triangles)
      const r = .22, A = [-.5, 0, .5], B = [.5, 0, .5], C = [.5, 0, -.5], D = [-.5, 0, -.5], R1 = [r, 1, 0], R0 = [-r, 1, 0];
      const pos = [A, B, R1, A, R1, R0, C, D, R0, C, R0, R1, B, C, R1, D, A, R0].flat(), g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('color', new T.Float32BufferAttribute(new Array(pos.length).fill(1), 3));g.computeVertexNormals();return g;
    })();
    // (made the first time the high view is on, issue #245: 76 bytes a building each)
    let all = null, roofs = null;
    function highMeshes() {
      if (all) return;all = new T.InstancedMesh(wallBox, boxMat, CAP);roofs = new T.InstancedMesh(hipGeo, boxMat, CAP);
      all.name = 'Buildings (west, high view)';roofs.name = 'Roofs (west, high view)';
      for (const m of [all, roofs]) {m.setColorAt(0, new T.Color(1, 1, 1));m.count = 0;m.visible = false;m.frustumCulled = false;m.userData.noMerge = true;K.geoFar.add(m);}
    }
    // A tile's boxes and roofs, kept: matrices, colours, and their size class (0 small, 1 middle, 2 big: shown beyond HIGH_REACH too).
    function fillTile(A) {
      const list = WT.farBoxes(W, A.t), m = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), col = new T.Color();
      const box = {m: new Float32Array(list.length * 16), c: new Float32Array(list.length * 3), big: new Uint8Array(list.length), n: 0}, roof = {m: new Float32Array(list.length * 16), c: new Float32Array(list.length * 3), big: new Uint8Array(list.length), n: 0};
      list.forEach((b, i) => {
        const g = ground + K.natural(b.x, b.s), look = boxLook(A, b, i), isBig = b.h >= BIG_H || b.L * b.W >= BIG_AREA ? 2 : b.L * b.W >= SMALL_AREA ? 1 : 0;
        // (6 m into the ground: the coarse ground under it lies a little low)
        q.setFromAxisAngle(up, -b.a);m.compose(p.set(b.x, g - 6, b.s), q, sc.set(Math.max(1, b.L), b.h + 6, Math.max(1, b.W)));m.toArray(box.m, box.n * 16);
        K.city.farColour(look.upper, col.set(look.tint)).toArray(box.c, box.n * 3);box.big[box.n++] = isBig;
        if (b.hip && b.W < 30) {
          m.compose(p.set(b.x, g + b.h, b.s), q, sc.set(Math.max(1, b.L) + .6, .26 * b.W, Math.max(1, b.W) + .6));m.toArray(roof.m, roof.n * 16);
          K.city.farColour(look.roof, col.set(look.roofTint)).toArray(roof.c, roof.n * 3);roof.big[roof.n++] = isBig;
        }
      });
      A.hv = {box, roof};A.hvKey = -1;
    }
    // Fill the two meshes from the kept tiles: 0 a built tile (its own buildings show), 1 its big buildings, 2 all but the small, 3 all.
    const hvKey = (A, x, s) => {if (A.level === 2) return 0;const d = dist(A, x, s);return d < FULL_REACH ? 3 : d < HIGH_REACH ? 2 : 1;};
    function compact(x, s) {
      highMeshes();let a = 0, r = 0;const AM = all.instanceMatrix.array, AC = all.instanceColor.array, RM = roofs.instanceMatrix.array, RC = roofs.instanceColor.array;
      const put = (src, M, Cc, at, key) => {let n = at;for (let i = 0; i < src.n; i++) {if (src.big[i] < 3 - key) continue;M.set(src.m.subarray(i * 16, i * 16 + 16), n * 16);Cc.set(src.c.subarray(i * 3, i * 3 + 3), n * 3);n++;}return n;};
      for (const A of S) {const key = A.hvKey = hvKey(A, x, s);if (!A.hv || !key) continue;a = put(A.hv.box, AM, AC, a, key);r = put(A.hv.roof, RM, RC, r, key);}
      all.count = a;roofs.count = r;for (const o of [all, roofs]) {o.instanceMatrix.needsUpdate = true;o.instanceColor.needsUpdate = true;}
    }
    const highListeners = [], atlasMats = [];let highJob = null, atlasState = 'none', atlasMat = null;
    function* highWork(x, s) {
      const order = S.slice().sort((a, b) => dist(a, x, s) - dist(b, x, s));
      for (const A of order) if (!A.hv) {fillTile(A);yield 'high boxes';}
      filled = true;if (highOn) {highReady = true;compact(x, s);for (const A of S) refresh(A);}yield 'high ready';
      // each part of the map in turn (the nearest first), its texture made before the next part's canvas (issue #245)
      const keys = [...groups.keys()].sort((a, b) => Math.min(...groups.get(a).map(A => dist(A, x, s))) - Math.min(...groups.get(b).map(A => dist(A, x, s))));
      for (const key of keys) {
        const AT = ATS.get(key), atlas = document.createElement('canvas');atlas.width = AT.w;atlas.height = AT.h;const actx = atlas.getContext('2d');
        for (const A of order) {
          if (A.atlas !== key) continue;
          const d = A.d || Object.assign(WT.decode(W, A.t), {landmarks: W.landmarks.filter(l => l.ring && ix.at(l.c[0], l.c[1]) === A.k)});yield 'high decode';
          const R = AT.rect(A.t), g = K.paintSteps(d, AT.size(A.t), false, {grain: false, wood: true});let canvas;// (no grain at 3 m a pixel)
          for (;;) {const r = g.next();if (r.done) {canvas = r.value;break;}yield 'high ' + r.value;}
          actx.clearRect(R.x, R.y, R.w, R.h);actx.drawImage(canvas, R.x, R.y, R.w, R.h);
          for (const f of highListeners) f({k: A.k, d});
          yield 'high tile';
        }
        const tex = new T.CanvasTexture(atlas);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;
        const mat = new T.MeshStandardMaterial({map: tex, color: 0xa6a6a6, roughness: .97, metalness: 0, envMapIntensity: .35});mat.userData.farGround = true;atlasMats.push(mat);
        const C = coarses.get(key), P = C.geometry.attributes.position, uv = C.geometry.attributes.uv;for (let k = 0; k < uv.count; k++) {const [u, v] = AT.uv(P.getX(k), P.getZ(k));uv.setXY(k, u, v);}
        uv.needsUpdate = true;C.material = mat;
        if (key === 'west') atlasMat = mat;
        yield 'high texture';
      }
      atlasState = 'done';highJob = null;
      for (const f of highListeners) f({done: true});
    }
    const startMs = Math.round(performance.now() - t0);

    // ---------- Level 1: decoded, the far ground painted ----------
    const inRingXS = (P, x, s) => {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const [xi, si] = P[i], [xj, sj] = P[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;};
    function decode(A) {
      if (A.d) return A.d;
      const d = WT.decode(W, A.t);d.trees = d.trees.concat(WT.seedTrees(d));d.name = 'West ' + A.k;
      d.landmarks = W.landmarks.filter(l => l.ring && ix.at(l.c[0], l.c[1]) === A.k).map(l => ({...l, ring: l.ring}));
      // Walk-in places (issue #219, GamePlaces.prepareWest): their rooms cut into the buildings (after the trees are seeded).
      for (const c of (W.placeCuts && W.placeCuts[A.k]) || []) {const b = d.buildings[c.i];if (b) {b.ring = c.ring;b.hip = null;b.cut = c;}}
      // Buildings another module draws itself (W.removed: [{ring}], e.g. Frognerbadet's diving tower, game-water.js, issue #253): not drawn, not solid.
      for (const r of W.removed || []) for (const b of d.buildings) {if (b.ring.length < 3) continue;let cx = 0, cs = 0;for (const p of b.ring) {cx += p[0];cs += p[1];}if (inRingXS(r.ring, cx / b.ring.length, cs / b.ring.length)) b.ring = [];}
      A.d = d;return d;
    }
    function* level1(A) {// (in steps, as the near painting)
      ensureFar(A);const d = decode(A), size = 512;yield 'decode';
      let canvas;if (K.paintSteps) {const g = K.paintSteps(d, size, false, {wood: true});for (;;) {const r = g.next();if (r.done) {canvas = r.value;break;}yield 'far ' + r.value;}} else canvas = K.paint(d, size);
      const tex = new T.CanvasTexture(canvas);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 4;
      const mat = new T.MeshStandardMaterial({map: tex, color: 0xa6a6a6, roughness: .97, metalness: 0, envMapIntensity: .35});mat.userData.farGround = true;
      const g = A.farGround.geometry, uv = g.attributes.uv, t = A.t;
      for (let k = 0; k < uv.count; k++) {const x = g.attributes.position.getX(k), s = g.attributes.position.getZ(k);uv.setXY(k, (x - t.x0) / (t.x1 - t.x0), 1 - (s - t.s0) / (t.s1 - t.s0));}
      uv.needsUpdate = true;A.farGround.material = mat;A.painted = true;
    }
    // (a painting far behind is given back: 1 MB of video memory each)
    function unpaint(A) {
      if (!A.farGround) return;const m = A.farGround.material;if (m === K.horizonMat) return;m.map.dispose();m.dispose();A.farGround.material = K.horizonMat;A.painted = false;
      const g = A.farGround.geometry, uv = g.attributes.uv;for (let k = 0; k < uv.count; k++) {const x = g.attributes.position.getX(k), s = g.attributes.position.getZ(k);uv.setXY(k, (x + 9000) / 18000, 1 - (s + 9000) / 18000);}uv.needsUpdate = true;
    }

    // ---------- Level 2: everything near ----------
    const westOwns = (x, s) => ix.at(x, s) >= 0 && !K.globalCovers(x, s);
    function surface(A) {
      if (A.R) return A.R;
      for (const U of [A, ...A.nb]) decode(U);
      const t = A.t, x0 = t.x0 - MARGIN, s0 = t.s0 - MARGIN, x1 = t.x1 + MARGIN, s1 = t.s1 + MARGIN, bx = {x0, s0, x1, s1};
      const inBox = r => {for (let i = 0; i < r.p.length; i += 2) if (r.p[i] >= x0 - 30 && r.p[i] <= x1 + 30 && r.p[i + 1] >= s0 - 30 && r.p[i + 1] <= s1 + 30) return true;return false;};
      const G = {id: 1000 + A.k, name: 'west ' + A.k, x0, s0, step: W.step, nx: Math.round((x1 - x0) / W.step) + 1, ns: Math.round((s1 - s0) / W.step) + 1, nat: (i, j, x, s) => K.natural(x, s)};
      const sets = [{roads: [A, ...A.nb].flatMap(U => U.d.roads).filter(inBox), owns: westOwns}, ...K.globalSets.map(q => ({roads: q.roads.filter(inBox), owns: q.owns})).filter(q => q.roads.length)];
      // (the car streets' bridges of this tile and the next, issue #219: decks of their own, not on the ground)
      const bridges = K.RoadSurface.bridgesOf({ways: [A, ...A.nb].flatMap(U => U.d.bridges || []).filter(inBox).map(b => [b.id, b.k, b.n, b.L, b.w, b.p, b.under])});
      A.G = G;A.R = K.RoadSurface.create({natural: K.natural, grids: [G], gridFor: (x, s) => x >= bx.x0 && x <= bx.x1 && s >= bx.s0 && s <= bx.s1 ? G : null, sets, slabsAt: K.slabsAt, easeFrom: 0, bridges});
      return A.R;
    }
    const insideRing = (x, s, ring) => {let r = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};
    function groundPiece(A, x0, s0, x1, s1, mat) {
      const G = A.G, st = G.step, i0 = Math.round((x0 - G.x0) / st), j0 = Math.round((s0 - G.s0) / st), i1 = Math.round((x1 - G.x0) / st), j1 = Math.round((s1 - G.s0) / st);
      // cells wholly inside a building's outline are never seen
      const hid = new Set();
      for (const b of A.d.buildings) {
        const r = b.ring;let bx0 = Infinity, bx1 = -Infinity, bs0 = Infinity, bs1 = -Infinity;for (const q of r) {bx0 = Math.min(bx0, q[0]);bx1 = Math.max(bx1, q[0]);bs0 = Math.min(bs0, q[1]);bs1 = Math.max(bs1, q[1]);}
        if (bx1 - bx0 < 2 * st || bs1 - bs0 < 2 * st || bx1 < x0 || bx0 > x1 || bs1 < s0 || bs0 > s1) continue;
        for (let i = Math.ceil((bx0 - G.x0) / st); i < Math.floor((bx1 - G.x0) / st); i++) for (let j = Math.ceil((bs0 - G.s0) / st); j < Math.floor((bs1 - G.s0) / st); j++) {
          const cx = G.x0 + i * st, cs = G.s0 + j * st;
          if (insideRing(cx, cs, r) && insideRing(cx + st, cs, r) && insideRing(cx, cs + st, r) && insideRing(cx + st, cs + st, r) && !r.some(q => q[0] > cx && q[0] < cx + st && q[1] > cs && q[1] < cs + st)) hid.add(i + ',' + j);
        }
      }
      // W.cuts: holes another module draws its own ground in (a metro entrance's stair, issue #219): cells wholly inside are left
      // out, cells a hole's outline crosses are drawn in 0.5 m pieces without the inside ones (as surroundings.js does for d.cuts).
      const cuts = (W.cuts || []).map(p => ({p, x0: Math.min(...p.map(q => q[0])), x1: Math.max(...p.map(q => q[0])), s0: Math.min(...p.map(q => q[1])), s1: Math.max(...p.map(q => q[1]))})).filter(c => c.x1 > x0 && c.x0 < x1 && c.s1 > s0 && c.s0 < s1);
      const pieces = [], cutAt = (cx, cs, r) => cuts.filter(q => q.x1 > cx && q.x0 < cx + r && q.s1 > cs && q.s0 < cs + r), inAny = (hit, x, s) => hit.some(q => insideRing(x, s, q.p));
      const cutState = (i, j) => {
        const cx = G.x0 + i * st, cs = G.s0 + j * st, hit = cutAt(cx, cs, st);if (!hit.length) return 0;
        const corners = [[cx, cs], [cx + st, cs], [cx, cs + st], [cx + st, cs + st]], inside = hit.some(q => q.p.some(([x, s]) => x > cx && x < cx + st && s > cs && s < cs + st));
        if (corners.every(([x, s]) => inAny(hit, x, s)) && !inside) return 1;
        return corners.some(([x, s]) => inAny(hit, x, s)) || inside || inAny(hit, cx + st / 2, cs + st / 2) ? 2 : 0;
      };
      const t = A.R.tile(G, i0, j0, i1, j1, (i, j) => {if (hid.has(i + ',' + j)) return true;if (!cuts.length) return false;const c = cutState(i, j);if (c === 2) pieces.push([i, j]);return c !== 0;});
      if (pieces.length) {
        const pos = Array.from(t.pos), nor = Array.from(t.nor), street = Array.from(t.street), index = Array.from(t.index), n = Math.round(st / .5), q = st / n;
        const vertex = (x, s) => {const gx = (heightIn(A, x + 1, s) - heightIn(A, x - 1, s)) / 2, gs = (heightIn(A, x, s + 1) - heightIn(A, x, s - 1)) / 2, l = Math.hypot(gx, 1, gs);pos.push(x, A.R.height(x, s), s);nor.push(-gx / l, 1 / l, -gs / l);street.push(0, 99, 99, 0);return pos.length / 3 - 1;};
        for (const [i, j] of pieces) {
          const cx = G.x0 + i * st, cs = G.s0 + j * st, hit = cutAt(cx, cs, st), ids = [];
          for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) ids.push(vertex(cx + a * q, cs + b * q));
          for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {if (inAny(hit, cx + (a + .5) * q, cs + (b + .5) * q)) continue;const P = ids[b * (n + 1) + a], B2 = P + 1, C2 = P + n + 1, E = C2 + 1;index.push(P, C2, B2, B2, C2, E);}
        }
        Object.assign(t, {pos: new Float32Array(pos), nor: new Float32Array(nor), street: new Float32Array(street), index: pos.length / 3 > 65535 ? new Uint32Array(index) : new Uint16Array(index)});
      }
      // within B m of a tile edge or a seam: the blended surface (see height)
      const tt = A.t, nearSeam = A.seams.length > 0;
      for (let k = 0; k < t.pos.length / 3; k++) {
        const x = t.pos[k * 3], s = t.pos[k * 3 + 2];
        if (Math.min(x - tt.x0, tt.x1 - x, s - tt.s0, tt.s1 - s) >= B && !nearSeam) continue;
        const c = heightIn(A, x, s) - A.R.height(x, s);if (c) t.pos[k * 3 + 1] += c;
      }
      if (!t.index.length) return null;
      const m = K.streetMesh(t, mat, 'Terrain (west near)', (x, s) => [(x - tt.x0) / (tt.x1 - tt.x0), 1 - (s - tt.s0) / (tt.s1 - tt.s0)]);
      return m;
    }
    function* buildNear(A) {
      const d = decode(A), t = A.t;
      for (const U of A.adj) {if (!U.R) {surface(U);yield 'surface';}}
      surface(A);yield 'surface';
      const group = new T.Group();group.name = 'West tile ' + A.k + ' (near)';const farGroup = new T.Group();farGroup.name = 'West tile ' + A.k + ' (far detail)';
      const own = {group, farGroup, textures: [], materials: []};A.parts = own;
      // (the 1024² painting in steps of a few ms, so walking or driving west does not hitch: issue #219)
      const paintIn = function* (size, classes) {if (!K.paintSteps) return K.paint(d, size, classes);const g = K.paintSteps(d, size, classes);for (;;) {const r = g.next();if (r.done) return r.value;yield 'paint ' + r.value;}};
      const nearSize = 1024, cnv = yield* paintIn(nearSize, false), tex = new T.CanvasTexture(cnv);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;
      const mat = new T.MeshStandardMaterial({map: tex, color: 0xa6a6a6, roughness: .97, metalness: 0, envMapIntensity: .35});K.city.ground(mat);own.textures.push(tex);own.materials.push(mat);
      yield 'paint';
      const cls = (yield* paintIn(512, true)).getContext('2d').getImageData(0, 0, 512, 512).data;A.classes = new Uint8Array(512 * 512);for (let i = 0; i < A.classes.length; i++) A.classes[i] = cls[i * 4];
      yield 'paint';
      for (let x = t.x0; x < t.x1 - 1e-6; x += GSUB) for (let s = t.s0; s < t.s1 - 1e-6; s += GSUB) {const m = groundPiece(A, x, s, Math.min(t.x1, x + GSUB), Math.min(t.s1, s + GSUB), mat);A.R.release();if (m) group.add(m);yield 'ground';}
      // Buildings: near (facade atlas) in 400 m pieces, and far (vertex colours, exact outlines) while the tile is near.
      // (in 200 m pieces, one a step: a villa suburb has thousands of houses a tile)
      const bySubB = new Map(), farSet = K.builder(), fills = [];
      d.buildings.forEach((b, i) => {
        if (b.ring.length < 3) return;let cx = 0, cs = 0;for (const p of b.ring) {cx += p[0];cs += p[1];}cx /= b.ring.length;cs /= b.ring.length;b.cx = cx;b.cs = cs;b.i = i;
        const key = Math.floor((cx - t.x0) / GSUB) + ',' + Math.floor((cs - t.s0) / GSUB);if (!bySubB.has(key)) bySubB.set(key, []);bySubB.get(key).push(b);
      });
      for (const list of bySubB.values()) {
        const set = K.cityBuilder();
        for (const b of list) {
          const ring = b.ring, cx = b.cx, cs = b.cs;
          let lo = Infinity;for (const p of ring) lo = Math.min(lo, K.natural(p[0], p[1]));
          const g0 = ground + K.natural(cx, cs), bottom = ground + lo - STREET_DROP - .6, top = g0 + b.h, seed = (A.k * 104729 + b.i * 7919) % 1000003;
          Object.assign(b, {base: g0, bottom, top});
          const look = CT.classify({style: b.style, kind: villa(b.kind, Math.abs(ringArea(ring)), b.h, cx, A), h: b.h, x: cx, s: cs, seed}), tint = new T.Color(look.tint), hs = K.hashSeed(seed);
          K.cityWalls(set, ring, look, bottom, g0, top, tint, hs);K.cityRoof(set, ring, b.hip, top, look, hs);
          K.farBuilding(farSet, ring, b.hip, look, bottom, top, tint);
          if (b.cut && Number.isFinite(b.cut.fillY)) {b.city = {look, tint, seed: hs};fills.push([b, b.cut.P0, b.cut.P1, b.cut.fillY]);}// the wall above a place's front
        }
        const m = K.add(group, K.finish(set), K.cityMat);if (m) {m.name = 'Buildings (west tile)';m.userData.noMerge = true;if (K.still) K.still(m);}
        yield 'buildings';
      }
      {const m = K.add(farGroup, K.finish(farSet), K.farMat, false);if (m) {m.name = 'Buildings (west far)';if (K.still) K.still(m);}}
      if (fills.length && K.facadeFills) {const m = K.facadeFills(fills);if (m) {m.removeFromParent();group.add(m);}}
      yield 'meshes';
      // Trees (tree-models.js, issue #229): impostors near and far; the full models round the camera come from the tile's tree
      // source, added to the near field when the tile is shown and taken away when it is dropped.
      own.treeSrc = K.plantTrees(group, farGroup, d.trees, (x, s) => ground + heightIn(A, x, s), SUB);
      yield 'trees';
      // Sea, landmarks, the fence along the edge of the world.
      for (const flat of d.sea) {
        const shape = new T.Shape(WT.pairs(flat).map(([x, s]) => new T.Vector2(x, -s))), geo = new T.ShapeGeometry(shape);geo.rotateX(-Math.PI / 2);
        for (const parent of [group, farGroup]) {const m = new T.Mesh(geo, parent === farGroup && K.farWaterMat ? K.farWaterMat : K.waterMat);m.position.y = ground + W.seaRel + .25;m.receiveShadow = parent === group;m.name = 'Sea (west)';m.userData.noMerge = true;parent.add(m);}
      }
      const marks = K.landmarks ? K.landmarks(A, d.landmarks.concat(W.landmarks.filter(l => !l.ring && ix.at(l.c[0], l.c[1]) === A.k))) : null;
      if (marks) {group.add(marks.near);farGroup.add(marks.far);}
      const edges = (api.openEdges || []).filter(e => {const mx = (e.a[0] + e.b[0]) / 2, ms = (e.a[1] + e.b[1]) / 2;return mx >= t.x0 - 1e-6 && mx <= t.x1 + 1e-6 && ms >= t.s0 - 1e-6 && ms <= t.s1 + 1e-6;});
      if (edges.length) K.fence(edges, group, (x, s) => ground + heightIn(A, x, s), (x, s) => d.sea.some(f => WT.inFlat(x, s, f)) && ground + heightIn(A, x, s) < ground + W.seaRel + .35);
      yield 'extras';
      // Solids (world coordinates) and the look-ups.
      const solids = [], tw = K.toWorld;
      // (a building with a flat's hall cut into it names itself: the flat's rooms are hollowed out of it, game-main.js)
      for (const b of d.buildings) if (b.top !== undefined) solids.push({points: b.ring.map(([x, s]) => tw(x, s)), minY: b.bottom - .5, maxY: b.top + 4, kind: 'building', ...(b.cut && b.cut.flat ? {bid: `west:${A.k}:${b.i}`} : {})});
      for (const q of d.trees) {const y = ground + heightIn(A, q.x, q.s);solids.push({points: [[-.28, -.28], [.28, -.28], [.28, .28], [-.28, .28]].map(([a, c]) => tw(q.x + a, q.s + c)), minY: y - .5, maxY: y + 6, kind: 'tree'});}
      for (const r of d.sea) solids.push({points: WT.pairs(r).map(([x, s]) => tw(x, s)), minY: ground + W.seaRel - 3, maxY: ground + W.seaRel + .3, kind: 'water'});
      if (marks) {solids.push(...marks.solids);A.bumps = marks.bumps.length ? marks.bumps : null;}
      // Bridge decks (issue #219): the decks whose middle is in this tile are drawn and walked on here (road-bridges.js).
      A.deckFloors = null;
      if (K.RoadBridges && A.R.decks.length) {
        // (the point halfway along: the same whichever way the next tile's surface runs the deck)
        const half = q => {const h = q.L / 2;let k = 0;while (k + 2 < q.cum.length && q.cum[k + 1] < h) k++;const f = (h - q.cum[k]) / ((q.cum[k + 1] - q.cum[k]) || 1);return [q.p[k * 2] + (q.p[k * 2 + 2] - q.p[k * 2]) * f, q.p[k * 2 + 1] + (q.p[k * 2 + 3] - q.p[k * 2 + 1]) * f];};
        const mine = A.R.decks.filter(q => {const [mx, ms] = half(q);return ix.at(mx, ms) === A.k;});
        if (mine.length) {
          const RB = K.RoadBridges.create({T, streets: {...A.R, decks: mine}, ground, toWorld: K.toWorld, toLocal: K.toLocal});
          for (const m of RB.meshes) {m.name = 'Bridges (west)';group.add(m);if (!own.materials.includes(m.material)) own.materials.push(m.material);}
          solids.push(...RB.obstacles);A.deckFloors = RB.floors;
        }
      }
      A.deckSurface = A.R.decks.length && K.RoadBridges ? K.RoadBridges.surfaceOf(A.R) : null;
      A.traffic = new Map();
      for (const r of d.roads) {
        const w = {residential: .35, tertiary: .7, secondary: 1, primary: 1.4, trunk: 2, trunk_link: 1.2, motorway: 2.2, primary_link: 1, secondary_link: .8}[r.k];if (!w) continue;
        for (let i = 2; i < r.p.length; i += 2) {const a = [r.p[i - 2], r.p[i - 1]], b = [r.p[i], r.p[i + 1]], key = `${Math.floor((a[0] + b[0]) / 200)},${Math.floor((a[1] + b[1]) / 200)}`;if (!A.traffic.has(key)) A.traffic.set(key, []);A.traffic.get(key).push({a, b, w});}
      }
      A.green = new Map();for (const q of d.trees) {const key = `${Math.floor(q.x / 40)},${Math.floor(q.s / 40)}`;A.green.set(key, (A.green.get(key) || 0) + 1);}
      for (const U of [A, ...A.adj]) if (U.R) U.R.release();// (the street surface's work lists: ~17 MB a tile)
      K.geoNear.add(group);K.geoFar.add(farGroup);
      if (A.parts && A.parts.treeSrc && K.treeField) K.treeField.addSource(A.parts.treeSrc);
      A.solids = solids;A.level = 2;A.job = null;refresh(A);
      if (api.onSolids) api.onSolids(A.k, solids, true);
      if (A.deckFloors && api.onFloors) api.onFloors(A.k, A.deckFloors, true);
      for (const f of listeners) f({k: A.k, on: true, d, box: A.t, near: group, far: farGroup});
    }
    function drop(A) {
      if (A.parts) {
        // (the tree and water geometry is shared with surroundings.js; this tile's own geometry is freed once)
        const geos = new Set();
        if (A.parts.treeSrc && K.treeField) K.treeField.removeSource(A.parts.treeSrc);
        for (const g of [A.parts.group, A.parts.farGroup]) {g.removeFromParent();g.traverse(o => {if (o.isInstancedMesh) {o.dispose();if (o.userData.ownGeo) geos.add(o.geometry);} else if (o.isMesh && !o.userData.shared) geos.add(o.geometry);});}
        for (const g of geos) g.dispose();for (const t of A.parts.textures) t.dispose();for (const m of A.parts.materials) m.dispose();A.parts = null;
      }
      if (A.solids && api.onSolids) api.onSolids(A.k, A.solids, false);
      if (A.deckFloors && api.onFloors) api.onFloors(A.k, A.deckFloors, false);
      A.deckFloors = null;A.deckSurface = null;
      if (A.level === 2) for (const f of listeners) f({k: A.k, on: false, d: A.d, box: A.t});
      A.solids = null;A.bumps = null;A.classes = null;A.traffic = null;A.green = null;A.job = null;A.level = 0;refresh(A);
    }
    const dist = (A, x, s) => Math.hypot(x - Math.max(A.t.x0, Math.min(A.t.x1, x)), s - Math.max(A.t.s0, Math.min(A.t.s1, s)));
    const stats = {startMs, loads: 0, drops: 0, stepMs: 0, maxStepMs: 0, steps: {}};
    // One step of work a frame (and up to ~6 ms of them): the nearest tile within reach that is not built yet first; then the
    // far paintings, nearest first; tiles far behind are dropped (and their street surface when no near tile needs it).
    // (a far painting in steps of a few ms, issue #219: it was about 40 ms in one go)
    function update(x, s, flying = false, high = false) {
      const reach = flying ? FLY_NEAR : NEAR, t0 = performance.now();
      if (high !== highOn) {highOn = high;if (!high && highReady) {highReady = false;for (const A of S) refresh(A);} else if (high && filled) {highReady = true;compact(x, s);for (const A of S) refresh(A);}}
      if (highOn && atlasState === 'none') {atlasState = 'painting';highJob = highWork(x, s);}
      if (highReady && S.some(A => A.hv && A.hvKey !== hvKey(A, x, s))) compact(x, s);// (a tile built, dropped or crossing HIGH_REACH)
      if (all) all.visible = roofs.visible = highReady;if (big) big.visible = !highReady;
      for (const A of S) if (A.level === 2 && dist(A, x, s) > reach + DROP) {drop(A);stats.drops++;}
      for (const A of S) if (A.R && A.level < 2 && !A.job && dist(A, x, s) > reach + DROP && !A.adj.some(U => U.level === 2 || U.job)) {A.R = null;A.G = null;}
      for (const A of S) if (A.d && A.level < 2 && !A.job && dist(A, x, s) > reach + DROP + 800) {A.d = null;}
      for (const A of S) {const dd = dist(A, x, s);setDetail(A, dd < DETAIL);if (A.farGround && dd > DETAIL + FAR_DROP && A.level < 2 && !A.job && !A.pjob) dropFar(A);}
      let n = 0;
      while (performance.now() - t0 < 6 && n++ < 8) {
        let best = null, bd = reach;for (const A of S) if (A.level < 2) {const dd = dist(A, x, s);if (dd < bd) {bd = dd;best = A;}}
        if (best) {if (!best.job) {best.job = buildNear(best);stats.loads++;}const q0 = performance.now(), r = best.job.next(), q = Math.round(performance.now() - q0);if (r.done) best.job = null;const lab = r.done ? 'finish' : r.value;stats.steps[lab] = Math.max(stats.steps[lab] || 0, q);continue;}
        let far = null, fd = DETAIL + 400;for (const A of S) if (!A.painted) {const dd = dist(A, x, s);if (dd < fd) {fd = dd;far = A;}}
        if (far) {if (!far.pjob) far.pjob = level1(far);const q0 = performance.now(), r = far.pjob.next();if (r.done) far.pjob = null;const lab = r.value || 'far';stats.steps[lab] = Math.max(stats.steps[lab] || 0, Math.round(performance.now() - q0));continue;}
        if (highJob) {const q0 = performance.now(), r = highJob.next(), lab = r.done ? 'high done' : r.value;stats.steps[lab] = Math.max(stats.steps[lab] || 0, Math.round(performance.now() - q0));continue;}
        break;
      }
      const ms = performance.now() - t0;stats.stepMs = Math.round(ms * 10) / 10;stats.maxStepMs = Math.max(stats.maxStepMs, Math.round(ms));
    }
    // Build the tile at (x, s) and its neighbours' surfaces now (a teleport, a respawn, the start).
    function ensure(x, s, r = 60) {
      for (const A of S) if (A.level < 2 && dist(A, x, s) < r) {if (!A.job) A.job = buildNear(A);for (;;) {const q0 = performance.now(), q = A.job.next(), lab = q.done ? 'finish' : q.value;stats.steps[lab] = Math.max(stats.steps[lab] || 0, Math.round(performance.now() - q0));if (q.done) break;}A.job = null;}
    }
    // For the walk-in places (issue #219): the street surface of these tiles now (their floors are planned at the start), and a
    // building's roof height as the tile will build it (the centre of its outline, cut or not).
    // The bridge deck under (x, z) for something at height y (a vehicle gives its own): the highest deck top at most 1 m above
    // y, else null (the ground). Only in built tiles (issue #219).
    const deckList = [];
    function deckAt(x, z, y) {
      if (y === undefined) return null;
      const l = K.toLocal(x, z), k = ix.at(l.x, l.s);if (k < 0) return null;const A = S[k];if (A.level !== 2 || !A.deckSurface) return null;
      let best = null;
      for (const o of A.R.decksAt(l.x, l.s, deckList)) {if (Math.abs(o.y) > o.d.W + A.R.PARAPET) continue;const h = ground + A.deckSurface(o.d, o.t, Math.max(-o.d.W, Math.min(o.d.W, o.y)));if (h <= y + 1 && (best === null || h > best)) best = h;}
      return best;
    }
    function surfaceTiles(ks) {for (const k of ks) {const A = S[k];if (!A) continue;surface(A);A.R.release();}}
    function buildingTop(k, i) {
      const A = S[k], b = A && decode(A).buildings[i];if (!b || b.ring.length < 3) return null;
      let cx = 0, cs = 0;for (const p of b.ring) {cx += p[0];cs += p[1];}cx /= b.ring.length;cs /= b.ring.length;
      return ground + K.natural(cx, cs) + b.h;
    }
    const surfaceNames = ['grass', 'grass', 'asphalt', 'gravel', 'sand', 'none'];
    function surfaceAt(x, s) {
      const k = ix.at(x, s);if (k < 0) return null;const A = S[k];if (!A.classes) return 'grass';
      const t = A.t, i = Math.min(511, Math.floor((x - t.x0) / (t.x1 - t.x0) * 512)), j = Math.min(511, Math.floor((s - t.s0) / (t.s1 - t.s0) * 512));return surfaceNames[A.classes[j * 512 + i]] || 'grass';
    }
    function traffic(x, s, check) {const k = ix.at(x, s);if (k < 0 || !S[k].traffic) return;const i = Math.floor(x / 100), j = Math.floor(s / 100);for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const g of S[k].traffic.get(`${i + a},${j + b}`) || []) check(g);}
    function greenery(x, s) {const k = ix.at(x, s);if (k < 0 || !S[k].green) return 0;const i = Math.floor(x / 40), j = Math.floor(s / 40);let m = 0;for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) m += S[k].green.get(`${i + a},${j + b}`) || 0;return m;}
    const listeners = [];
    // (memory: what the tiles hold now, issue #245)
    const held = () => ({far: S.filter(A => A.farGround).length, painted: S.filter(A => A.painted).length, decoded: S.filter(A => A.d).length, surfaces: S.filter(A => A.R).length, built: S.filter(A => A.level === 2).length, heights: ter.held, highTiles: S.filter(A => A.hv).length, tiles: S.length});
    const api = {onTile: f => listeners.push(f), covers, height, natural: (x, s) => K.natural(x, s), update, ensure, surfaceAt, traffic, greenery, tiles: S, stats, onSolids: null, onFloors: null, deckAt, coarse, coarses, big, surfaceTiles, buildingTop,
      solids: () => S.filter(A => A.solids).map(A => ({k: A.k, list: A.solids})), level: k => S[k].level, data: W, B, NEAR, held,
      onHigh: f => highListeners.push(f), high: () => ({on: highOn, ready: highReady, atlas: atlasState, boxes: all ? all.count : 0, roofs: roofs ? roofs.count : 0, total: totalBoxes, textures: atlasMats.length}), get highMeshes() {return {all, roofs};}};
    return api;
  }
  // Night lights (night-lights.js, issue #190) for the west: from the start a few lit windows on every building of every tile (from
  // the far boxes, so the whole west glitters from far away and from the air); for a built tile its exact windows and street
  // lamps (NightLights.windowLights / roadLamps, as the district patches get them), taken away again with the tile.
  function attachLights({west, lights, NL, yAt}) {
    const W = west.data, WT = W_().WestTiles, hash = NL.hash, pos = [], col = [], info = [], WARM = [[1, .62, .3], [1, .7, .38], [.98, .76, .48]];
    W.tiles.forEach((t, k) => WT.farBoxes(W, t).forEach((b, i) => {
      const storeys = Math.max(1, Math.round(b.h / 3)), n = Math.min(10, Math.max(1, Math.round(b.L * b.W * storeys / 260))), g = yAt(b.x, b.s), ca = Math.cos(b.a), sa = Math.sin(b.a);
      for (let q = 0; q < n; q++) {
        const r = hash(k * 100003 + i * 37 + q * 3), u = (hash(k * 7919 + i * 31 + q) - .5) * b.L, side = r < .5 ? -1 : 1, v = side * (b.W / 2 + .7), y = g + 1.6 + Math.floor(hash(i * 13 + q + k) * storeys) * 3;
        // (the box's own number in the size's decimals: far away whole buildings drop out, NightLights.windowLights, issue #237)
        const c = WARM[q % 3];pos.push(b.x + u * ca - v * sa, y, b.s + u * sa + v * ca);col.push(c[0] * 1.5, c[1] * 1.5, c[2] * 1.5);info.push(1.5 + .0098 * hash(k * 7919 + i * 13 + 5), hash(k * 31 + i * 7 + q * 101), 4);
      }
    }));
    if (pos.length) lights.addField({pos, col, info, far: true, name: 'Night lights (west, far)'});
    // the big offices and towers of the west lit cool-white (the City Hall, Aker Brygge, Majorstuen; issue #228)
    if (NL.officeLights) {
      const big = [];W.tiles.forEach(t => WT.farBoxes(W, t).forEach(b => {if (b.h < 24) return;const ca = Math.cos(b.a), sa = Math.sin(b.a), g = yAt(b.x, b.s);big.push({ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.x + u * b.L / 2 * ca - v * b.W / 2 * sa, b.s + u * b.L / 2 * sa + v * b.W / 2 * ca]), base: g, top: g + b.h});}));
      const o = NL.officeLights(big, {seed: 192});if (o.pos.length) lights.addField({...o, far: true, name: 'Night lights (west offices and towers)'});
    }
    const fields = new Map();
    // High up (issue #228) the lamps of every street of the west, gathered while the high view paints the tiles, as one far field:
    // the street pattern traced in light, the main roads brighter. A built tile's own far lamps are then left off (no double).
    const wide = {pos: [], col: [], info: []};let wideField = null;
    const off = p => {p.userData.westLamps = true;p.userData.off = !!wideField;return p;};
    if (west.onHigh) west.onHigh(e => {
      if (e.done) {
        if (!wide.pos.length) return;wideField = lights.addField({...wide, far: true, name: 'Night lights (west streets, high view)'});
        for (const ps of fields.values()) for (const p of ps) if (p.userData.westLamps) p.userData.off = true;
        return;
      }
      const lp = NL.lampPoints(NL.roadLamps(e.d.roads), yAt);
      for (let i = 0; i < lp.pos.length; i++) {wide.pos.push(lp.pos[i]);wide.col.push(lp.col[i]);wide.info.push(lp.farInfo[i]);}
    });
    west.onTile(e => {
      if (e.on) {
        const blds = e.d.buildings.filter(b => b.base !== undefined).map(b => ({ring: b.ring, base: b.base, top: b.top}));
        const w = NL.windowLights(blds, {seed: 192 + e.k}), lp = NL.lampPoints(NL.roadLamps(e.d.roads), yAt);
        fields.set(e.k, [w.pos.length ? lights.addField({...w, far: true, name: 'Night lights (west tile windows)'}) : null,
          lp.pos.length ? off(lights.addField({pos: lp.pos, col: lp.col, info: lp.farInfo, far: true, name: 'Night lights (west tile lamps)'})) : null,
          lp.pos.length ? lights.addField({pos: lp.pos, col: lp.col.map(v => v * .9), info: lp.info.map((v, i) => i % 3 === 0 ? v * .55 : v), far: false, name: 'Night lights (west tile lamps, near)'}) : null].filter(Boolean));
      } else {
        for (const p of fields.get(e.k) || []) {p.removeFromParent();p.geometry.dispose();p.material.dispose();const i = lights.fields.indexOf(p);if (i >= 0) lights.fields.splice(i, 1);}
        fields.delete(e.k);
      }
    });
    return {farPoints: pos.length / 3, tiles: fields};
  }
  return {terrain, playBoxes, create, blendWeight, attachLights, highNow, atlasLayout, B, MARGIN, NEAR, DETAIL, ATLAS_M};
});

/* The neighbourhood of Haarklous plass 17A for the open-world game, built from surroundings-data.js
 * (OpenStreetMap ODbL, Kartverket DTM CC BY 4.0). Terrain from real height data; buildings stand on it; trees,
 * bushes, courtyard dressing, street lamps; sky and the hills around Oslo. Ground texture: an offline map
 * painting; when online and allowed, Esri World Imagery is fetched live and painted onto the terrain.
 * Surroundings.create({T, lib, data, renderer, onStatus}) -> {
 *   near, far, setImagery(on), setSun(dir), setOvercast(0..1), setLight({...}) (real light, issue #190), horizon (for the night
 *   lights), farMat / cityMat / lampHeads, attribution,
 *   heightWorld(x, z) -> y, toLocal(x, z) -> {x, s}, toWorld(x, s) -> {x, z},
 *   terrainFloor() (walk-collision floor), obstacles() (buildings, trees, lamp posts, bushes, hedges, in model coordinates),
 *   surfaceAt(x, z) -> 'grass'|'asphalt'|'gravel'|'sand'|'none', trafficDistance(x, z), greenery(x, z) -> 0..1,
 *   terrainFloors() (the old square, one floor per district patch and the seams between patches), update(cameraWorldPosition),
 *   yLocal(x, s) (the ground everything stands on), yNatural(x, s) (the real ground, no streets), streets (RoadSurface: flat streets
 *   with kerbs, issue #112: height, classAt, chains, decks), bridges (road-bridges.js, issue #139: the road bridges' meshes, floors,
 *   obstacles, groundAt(x, z, y), alongAt, over), geoNear, geoFar }   A wooden fence stands on the edge of the walkable world (issue #64).
 * Pure (Node-tested): Surroundings.walkRects(half, playHalf, districts), Surroundings.openEdges(rects).
 * districts: decoded district patches (District.decode of window.DISTRICTS, issue #38: Gamle Oslo, Ensjø and the way there),
 *   each with its own 8 m ground grid, buildings, streets, areas, trees and sea, drawn and walkable like the old square.
 * Coordinates: model (world) metres as in the apartment model; "local" = metres east (x) and south (s) of the address.
 */
(function (root, factory) {
  root.Surroundings = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // Everything you can walk to (±PLAY_HALF) is drawn in the near pass with detailed ground; the far pass (which clips
  // anything closer than 15 m and is drawn underneath) only fills in the distance. NEAR_REACH covers the walkable area.
  // ±760 m since 29 Oct 2026 (was ±540): the real Muselunden disc golf park, 470–815 m north-east of home, is in reach.
  const PLAY_HALF = 760, NEAR_REACH = PLAY_HALF + 60, CELL = 270;
  // ---------- Where you can walk (pure, Node-tested; issue #64) ----------
  // Walkable rectangles in the local frame: the old square (map data ±800 m, walkable ±PLAY_HALF), each district patch's play
  // box (40 m inside its data), and a seam wherever two of them have map data that meet but walkable boxes that do not: the
  // Myrens and Gamle Oslo patches meet at s 560, so the 80 m between their play boxes (s 520–600) was ground you could see
  // but not enter, an invisible wall across Akerselva's banks.
  function walkRects(half, play, districts) {
    const regions = [{name: 'Neighbourhood', x0: -play, s0: -play, x1: play, s1: play, data: {x0: -half, s0: -half, x1: half, s1: half}},
      ...districts.map(d => ({name: `District ${d.name}`, ...d.play, data: {x0: d.x0, s0: d.s0, x1: d.x1, s1: d.s1}}))];
    const inBox = (x, s, r) => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && s >= r.s0 - 1e-6 && s <= r.s1 + 1e-6;
    const seams = [];
    for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) {
      const A = regions[i], B = regions[j], ox0 = Math.max(A.x0, B.x0), ox1 = Math.min(A.x1, B.x1), os0 = Math.max(A.s0, B.s0), os1 = Math.min(A.s1, B.s1);
      let r = null;
      if (ox1 > ox0 && os1 < os0) r = {x0: ox0, x1: ox1, s0: os1, s1: os0};// one above the other, a gap in s
      else if (os1 > os0 && ox1 < ox0) r = {x0: ox1, x1: ox0, s0: os0, s1: os1};// side by side, a gap in x
      if (!r) continue;
      let ok = true;
      for (let a = 0; a <= 4 && ok; a++) for (let c = 0; c <= 4 && ok; c++) {const x = r.x0 + (r.x1 - r.x0) * a / 4, s = r.s0 + (r.s1 - r.s0) * c / 4;ok = inBox(x, s, A.data) || inBox(x, s, B.data);}
      if (ok) seams.push({name: `Seam ${A.name.replace('District ', '')} / ${B.name.replace('District ', '')}`, ...r, gap: os1 < os0 ? 's' : 'x', A, B});
    }
    // Where three patches meet (Løren, Økern and Gamle Oslo at x 1792, s 560, issue #85) a gap-in-x seam and a gap-in-s seam
    // leave the square between their ends unwalkable: add it when map data covers it.
    const near = (a, b) => Math.abs(a - b) < 1e-6, corners = [];
    for (const X of seams.filter(q => q.gap === 'x')) for (const S of seams.filter(q => q.gap === 's')) {
      const r = {x0: X.x0, x1: X.x1, s0: S.s0, s1: S.s1};
      if (!(near(X.s0, r.s1) || near(X.s1, r.s0)) || !(near(S.x0, r.x1) || near(S.x1, r.x0))) continue;
      if (corners.some(q => near(q.x0, r.x0) && near(q.s0, r.s0))) continue;
      let ok = true;
      for (let a = 0; a <= 4 && ok; a++) for (let c = 0; c <= 4 && ok; c++) {const x = r.x0 + (r.x1 - r.x0) * a / 4, s = r.s0 + (r.s1 - r.s0) * c / 4;ok = regions.some(R => inBox(x, s, R.data));}
      if (ok) corners.push({name: `Corner ${X.name.replace('Seam ', '')} · ${S.name.replace('Seam ', '')}`, ...r});
    }
    // A seam spans only where both boxes are; where one box goes on past its end (Holmenkollen's box ends at x -4840, the west's tile
    // above it at -4800) the corner between them was unwalkable, and a street crossing there met a fence (issue #231). Fill it, 8 m
    // at a time, as far as the longer box and while map data covers it, and not where it is walkable already.
    const fills = [], walkable = (x, s) => [...regions, ...seams, ...corners, ...fills].some(R => inBox(x, s, R));
    for (const q of seams) {
      const along = q.gap === 's' ? ['x0', 'x1'] : ['s0', 's1'], across = q.gap === 's' ? ['s0', 's1'] : ['x0', 'x1'];
      for (const [end, dir, far] of [[along[0], -1, Math.min(q.A[along[0]], q.B[along[0]])], [along[1], 1, Math.max(q.A[along[1]], q.B[along[1]])]]) {
        let at = q[end];
        for (; dir * (far - at) >= 8 - 1e-6; at += dir * 8) {
          let ok = true, open = false;
          for (let a = 0; a <= 4 && ok; a++) for (let c = 0; c <= 4 && ok; c++) {
            const u = at + dir * 8 * a / 4, v = q[across[0]] + (q[across[1]] - q[across[0]]) * c / 4, [x, s] = q.gap === 's' ? [u, v] : [v, u];
            ok = inBox(x, s, q.A.data) || inBox(x, s, q.B.data);if (a > 0 && a < 4 && c > 0 && c < 4 && !walkable(x, s)) open = true;
          }
          if (!ok || !open) break;
        }
        if (at === q[end]) continue;
        const r = q.gap === 's' ? {x0: Math.min(q[end], at), x1: Math.max(q[end], at), s0: q.s0, s1: q.s1} : {s0: Math.min(q[end], at), s1: Math.max(q[end], at), x0: q.x0, x1: q.x1};
        fills.push({name: `Fill ${q.name.replace('Seam ', '')}`, ...r});
      }
    }
    return [...regions.map(({name, x0, s0, x1, s1}) => ({name, x0, s0, x1, s1})), ...seams.map(({name, x0, s0, x1, s1}) => ({name, x0, s0, x1, s1})), ...corners, ...fills];
  }
  // The edges of a union of axis-aligned rectangles that no other rectangle continues: where the walkable world ends.
  // -> [{a: [x, s], b: [x, s]}], each piece once.
  function openEdges(rects) {
    const out = [], lines = new Map();
    for (const R of rects) for (const [axis, at, lo, hi, out_] of [['s', R.s0, R.x0, R.x1, -1], ['s', R.s1, R.x0, R.x1, 1], ['x', R.x0, R.s0, R.s1, -1], ['x', R.x1, R.s0, R.s1, 1]]) {
      // Just outside this edge: the other rectangles that cover it there.
      const e = at + out_ * 1e-6;let free = [[lo, hi]];
      for (const Q of rects) {
        if (Q === R) continue;
        const inside = axis === 's' ? e >= Q.s0 && e <= Q.s1 : e >= Q.x0 && e <= Q.x1;if (!inside) continue;
        const q0 = axis === 's' ? Q.x0 : Q.s0, q1 = axis === 's' ? Q.x1 : Q.s1;
        free = free.flatMap(([u, v]) => [[u, Math.min(v, q0)], [Math.max(u, q1), v]].filter(([p, q]) => q - p > 1e-6));
      }
      const key = axis + at;if (!lines.has(key)) lines.set(key, []);
      for (const [u, v] of free) {
        // Two rectangles sharing an edge line (both open there) give it once.
        let pieces = [[u, v]];for (const [p, q] of lines.get(key)) pieces = pieces.flatMap(([m, n]) => [[m, Math.min(n, p)], [Math.max(m, q), n]].filter(([g, h]) => h - g > 1e-6));
        for (const [m, n] of pieces) {lines.get(key).push([m, n]);out.push(axis === 's' ? {a: [m, at], b: [n, at]} : {a: [at, m], b: [at, n]});}
      }
    }
    return out;
  }
  // holes: rectangles of the local frame ({x0, s0, x1, s1}) kept free of trees and bushes (the paved paintball yard, the building site).
  function create({T, lib, data, renderer, onStatus = () => {}, holes = [], districts = []}) {
    const W = typeof window === 'undefined' ? globalThis : window, DZ = W.District;
    // Shared ground detail and facade atlas (issues #67 and #68).
    const CT = W.CityTextures, city = CT.create(T, renderer), looks = CT.looksOf(W.BUILDING_LOOKS);
    const near = new T.Group(), far = new T.Group();near.name = 'Surroundings (near)';far.name = 'Surroundings (far)';
    const ground = data.ground, theta = data.geo.theta, cT = Math.cos(theta), sT = Math.sin(theta);
    const geoFrame = parent => {const g = new T.Group();g.rotation.y = theta;g.position.set(data.geo.x, 0, data.geo.z);parent.add(g);return g;};
    const geoNear = geoFrame(near), geoFar = geoFrame(far);
    // Memory (issue #242): still meshes nobody reads again drop the page's copy of their numbers once on the graphics card.
    const still = m => (m && lib && lib.freeAfterUpload ? lib.freeAfterUpload(m) : m);
    const toWorld = (x, s) => ({x: x * cT + s * sT + data.geo.x, z: -x * sT + s * cT + data.geo.z});
    const toLocal = (x, z) => {const dx = x - data.geo.x, dz = z - data.geo.z;return {x: dx * cT - dz * sT, s: dx * sT + dz * cT};};
    const pairs = flat => {const out = [];for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);return out;};
    const signedArea = ring => ring.reduce((s, p, i) => {const q = ring[(i + 1) % ring.length];return s + p[0] * q[1] - q[0] * p[1];}, 0) / 2;

    // ---------- Terrain (relative heights in decimetres, 4 m grid, local frame) ----------
    const ter = data.terrain, N = ter.n, half = ter.half, step = ter.step;
    const grid = (() => {const bin = atob(ter.dm), bytes = new Uint8Array(bin.length);for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);const raw = new Int16Array(bytes.buffer), f = new Float32Array(raw.length);for (let i = 0; i < raw.length; i++) f[i] = raw[i] / 10;return f;})();
    // The real ground (natural): the old ±800 m grid first (district grids copy its values where they overlap), then the district
    // patches; outside all data the height of the nearest edge point (road-surface.js RoadSurface.world).
    // The ground everything stands on (issue #112): the same, but with flat car streets, pavements a kerb above them and the ground
    // beside them eased in (RoadSurface: the drawn terrain near you is cut from the same pieces, so it is exactly this surface).
    const RSW = W.RoadSurface.world({square: {h: grid, n: N, half, step, roads: data.roads}, districts, DZ, playHalf: PLAY_HALF});
    // The west of Oslo (issue #192, west-world.js): its real ground (decoded at the start) where no other data is; its streets,
    // buildings and the rest are built tile by tile round the player (westWorld, made below).
    const WEST = W.WEST && W.WestWorld && W.WestTiles ? W.WEST : null, westTer = WEST ? W.WestWorld.terrain(WEST) : null;
    const globalCovers = (x, s) => (Math.abs(x) <= half && Math.abs(s) <= half) || districts.some(d => DZ.covers(d, x, s));
    if (westTer) {const nat0 = RSW.natural;RSW.natural = (x, s) => {if (!globalCovers(x, s)) {const h = westTer.at(x, s);if (h !== null) return h;}return nat0(x, s);};}
    // Bridges (issue #139): the car streets' bridges of bridges-data.js are decks of their own (road-bridges.js), not ground.
    const bridgeWays = W.BRIDGES ? W.RoadSurface.bridgesOf(W.BRIDGES, {kayak: W.AKERSELVA}) : [];
    // Akerselva – turvei (issue #147, river-path.js): a 3 m band of its own in the same ground, kept clear of trees and bushes.
    const RP = W.RIVER_PATH && W.RiverPath ? W.RIVER_PATH : null, pathIx = RP ? W.RiverPath.index(RP) : null, offPath = (x, s, r) => W.RiverPath ? W.RiverPath.clear(pathIx, x, s, r) : true;
    if (pathIx) for (const d of districts) d.trees = d.trees.filter(t => offPath(t.x, t.s, .4));
    const streets = W.RoadSurface.create({...RSW, bridges: bridgeWays, paths: RP ? W.RiverPath.pieces(RP, W.AKERSELVA) : [], slabsAt: (x, s) => ['lokka', 'toyen', 'gronland', 'kampen', 'bjorvika'].includes(CT.zoneAt(x, s))});
    let westWorld = null, westHigh = false;// (westHigh: the camera is high up, the west's high view, issue #228)
    const naturalLocal = RSW.natural, streetsHeight = streets.height;
    const relLocal = westTer ? (x, s) => westWorld && !RSW.gridFor(x, s) && westWorld.covers(x, s) ? westWorld.height(x, s) : streetsHeight(x, s) : streetsHeight;
    const yLocal = (x, s) => ground + relLocal(x, s), yNatural = (x, s) => ground + naturalLocal(x, s);
    const heightWorld = (x, z) => {const l = toLocal(x, z);return yLocal(l.x, l.s);};
    // Streets through buildings (issue #231, building-passages.js): a building a street runs through gets an opening along it (b.passages,
    // its ceiling b.passTop); a shed under 40 m2 on a street's line is taken away (b.gone).
    const BP = W.BuildingPassages, passFound = {passages: 0, ends: [], gone: 0};
    if (BP) {
      const rings = [...data.buildings.map(b => b.enter !== undefined ? null : pairs(b.r.o)), ...districts.flatMap(d => d.buildings.map(b => b.ring))];
      const found = BP.find(rings, streets.chains);let k = 0;
      passFound.goneRings = [];
      const mark = b => {const i = k++;if (found.small.has(i)) {b.gone = true;passFound.gone++;passFound.goneRings.push(rings[i]);}const l = found.passages.get(i);if (l) b.passages = l;};
      data.buildings.forEach(mark);for (const d of districts) d.buildings.forEach(mark);
      passFound.passages = found.list.length;passFound.ends = found.ends.map(e => e.at);passFound.list = found.list;
    }
    // The ceiling of a building's passages: 4.5 m over the highest street point in them, at most 1 m under the roof.
    const passTopOf = (b, top) => {let f = -Infinity;for (const P of b.passages) f = Math.max(f, BP.height(P, yLocal).floor);return Math.min(f + BP.CLEAR, top - 1);};
    // The road bridges' decks, floors and solids (road-bridges.js); heightWorld stays the ground (under the decks).
    const bridges = W.RoadBridges && streets.decks.length ? W.RoadBridges.create({T, streets, ground, toWorld, toLocal}) : null;
    if (bridges) for (const m of bridges.meshes) geoNear.add(still(m));
    // A building's walls reach 0.6 m below the lowest real ground at its corners, and another STREET_DROP further (out of sight
    // under the ground), because a street eased below the real ground may lower the ground at a facade by up to ~1.6 m.
    const STREET_DROP = 1.6, lowestAlong = ring => {let m = Infinity;for (const p of ring) m = Math.min(m, naturalLocal(p[0], p[1]));return m - STREET_DROP;};
    // A street-surface tile (RoadSurface.tile arrays, heights relative) as a mesh: uv = the painting's square, aStreet for the shader.
    function streetMesh(t, mat, name, uvOf) {
      const n = t.pos.length / 3, uv = new Float32Array(n * 2);
      for (let k = 0; k < n; k++) {t.pos[k * 3 + 1] += ground;const q = uvOf(t.pos[k * 3], t.pos[k * 3 + 2]);uv[k * 2] = q[0];uv[k * 2 + 1] = q[1];}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(t.pos, 3));g.setAttribute('normal', new T.BufferAttribute(t.nor, 3));
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));g.setAttribute('aStreet', new T.BufferAttribute(t.street, 4));g.setIndex(new T.BufferAttribute(t.index, 1));g.computeBoundingSphere();
      const m = new T.Mesh(g, mat);m.receiveShadow = true;m.name = name;m.userData.noMerge = true;return still(m);
    }
    // Ground tiles are cut from the street surface when the camera first comes near (update(): the ones within 60 m at once, then
    // the nearest missing one within GROUND_REACH, one a frame), not all at the start. buildGround(x, s, r) forces them.
    const groundTiles = [], GROUND_REACH = 1000;
    const tileDist = (t, x, s) => Math.hypot(x - Math.max(t.x0, Math.min(t.x1, x)), s - Math.max(t.s0, Math.min(t.s1, s)));
    function buildGroundTile(t) {t.done = true;t.mesh = t.build();if (t.mesh) t.parent.add(t.mesh);}
    // groundStep(job): runs a stepped tile's build for about 5 ms; true when done (its mesh added, unless the tile was built at once meanwhile)
    let groundJob = null;
    function groundStep(job, ms = 5) {
      const t0 = performance.now();let r;
      do {r = job.g.next();} while (!r.done && performance.now() - t0 < ms);
      if (!r.done) return false;
      if (!job.t.done) {job.t.done = true;job.t.mesh = r.value;if (r.value) job.t.parent.add(r.value);}
      return true;
    }
    function buildGround(x, s, radius = 60) {for (const t of groundTiles) if (!t.done && tileDist(t, x, s) < radius) buildGroundTile(t);if (westWorld) westWorld.ensure(x, s, radius);}
    // The old square's walkable ground (4 m grid): the inner ±300 m and the ring out to ±PLAY_HALF in eight tiles of about 508 m
    // (so the camera skips the ones out of view), cells wholly inside a `cut` rectangle (the paintball yard, the catacomb's
    // mausoleums) left out.
    function squareTerrain(parent, extent, canvas, name, hole = 0, cut = []) {
      const tex = new T.CanvasTexture(canvas);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;
      const mat = new T.MeshStandardMaterial({map: tex, color: 0xa6a6a6, roughness: .97, metalness: 0, envMapIntensity: .35});city.ground(mat);
      const G = RSW.old, I = x => Math.round((x - G.x0) / G.step), lo = I(-extent), hi = I(extent), at = (i, j) => [G.x0 + i * G.step, G.s0 + j * G.step];
      const skip = (i, j) => {
        const [x, s] = at(i, j), x1 = x + G.step, s1 = s + G.step;
        if (hole > 0 && x >= -hole - 1e-6 && x1 <= hole + 1e-6 && s >= -hole - 1e-6 && s1 <= hole + 1e-6) return true;
        return cut.some(h => x >= h.x0 && x1 <= h.x1 && s >= h.s0 && s1 <= h.s1);
      };
      const cuts = hole > 0 ? [lo, lo + Math.round((hi - lo) / 3), hi - Math.round((hi - lo) / 3), hi] : [lo, hi];
      for (let a = 0; a + 1 < cuts.length; a++) for (let b = 0; b + 1 < cuts.length; b++) {
        const [x0, s0] = at(cuts[a], cuts[b]), [x1, s1] = at(cuts[a + 1], cuts[b + 1]);
        if (hole > 0 && x0 >= -hole && x1 <= hole && s0 >= -hole && s1 <= hole) continue;// wholly the inner ground's
        const steps = function* () {
          const t = streets.tileSteps ? yield* streets.tileSteps(G, cuts[a], cuts[b], cuts[a + 1], cuts[b + 1], skip) : streets.tile(G, cuts[a], cuts[b], cuts[a + 1], cuts[b + 1], skip);
          return t.index.length ? streetMesh(t, mat, name, (x, s) => [(x + extent) / (2 * extent), 1 - (s + extent) / (2 * extent)]) : null;
        };
        groundTiles.push({x0, s0, x1, s1, parent, done: false, steps, build: () => {const g = steps();let r;while (!(r = g.next()).done);return r.value;}});
      }
      return {tex, mat};
    }
    // The far pass's ground (8 m, drawn 0.5 m low): the real ground, no streets.
    function terrainMesh(parent, extent, res, canvas, name, drop = 0, hole = 0, cut = [], detail = true) {
      const count = Math.round(2 * extent / res) + 1, pos = new Float32Array(count * count * 3), uv = new Float32Array(count * count * 2), index = [];
      for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
        const x = -extent + i * res, s = -extent + j * res, k = j * count + i;
        pos[k * 3] = x;pos[k * 3 + 1] = yNatural(x, s) - drop;pos[k * 3 + 2] = s;uv[k * 2] = (x + extent) / (2 * extent);uv[k * 2 + 1] = 1 - (s + extent) / (2 * extent);
      }
      // Cells inside the square `hole` (outer ring) or wholly inside a `cut` rectangle (the construction site's soil) are left out.
      const inHole = (i, j) => hole > 0 && -extent + i * res >= -hole - 1e-6 && -extent + (i + 1) * res <= hole + 1e-6 && -extent + j * res >= -hole - 1e-6 && -extent + (j + 1) * res <= hole + 1e-6;
      const inCut = (i, j) => cut.some(h => -extent + i * res >= h.x0 && -extent + (i + 1) * res <= h.x1 && -extent + j * res >= h.s0 && -extent + (j + 1) * res <= h.s1);
      for (let j = 0; j < count - 1; j++) for (let i = 0; i < count - 1; i++) {if (inHole(i, j) || inCut(i, j)) continue;const a = j * count + i, b = a + 1, c = a + count, d = c + 1;index.push(a, c, b, b, c, d);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(pos, 3));g.setAttribute('uv', new T.BufferAttribute(uv, 2));g.setIndex(index);g.computeVertexNormals();
      const tex = new T.CanvasTexture(canvas);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;
      const mat = new T.MeshStandardMaterial({map: tex, color: 0xa6a6a6, roughness: .97, metalness: 0, envMapIntensity: .35});if (detail) city.ground(mat);else mat.userData.farGround = true;// (far: streets dark in the snow, issue #228)
      const m = new T.Mesh(g, mat);m.receiveShadow = true;m.name = name;m.userData.grid = {x0: -extent, s0: -extent, step: res, nx: count, ns: count};parent.add(m);
      still(m);// (game-kayak.js sinks its corners under the river at the start, before the first upload)
      return {mesh: m, tex};
    }

    // ---------- Map painting (offline ground texture) and surface classes ----------
    const colors = {grass: '#5d7a3a', wood: '#3f5a2c', playground: '#a8946a', pitch: '#4d7944', parking: '#6c6d6f', yard: '#9a958a', flowerbed: '#5e5136', water: '#4a6a80'};
    const roadOrder = ['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'service', 'track', 'living_street', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'trunk_link', 'trunk', 'tram'];
    const isPath = k => ['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track'].includes(k);
    // Issue #67: pavements of the car streets (light grey, with a granite kerb line at the road edge), gravel paths a little warmer than
    // paved footways, asphalt cycleways, each grass or park area a slightly different green, and less pixel noise (the terrain shader
    // adds the detail now). Pavement widths are typical for Oslo streets (Street View, 3 Nov 2026).
    const SIDEWALK = W.RoadSurface.SIDEWALK;// the same widths as the street surface (road-surface.js)
    const pathColour = k => ({footway: '#a9a59b', path: '#aea38e', track: '#a99c84', bridleway: '#a99c84', cycleway: '#5f6062', steps: '#a09d96', pedestrian: '#a3a099'})[k] || '#a7a296';
    // The same tone for an area in every painting (near, outer, far, and again when the aerial photo is switched off): keyed, not random.
    const jitter = (hex, amount, key) => {const c = new T.Color(hex), f = 1 + (CT.hash(key * 2 + 1) - .5) * amount, g = 1 + (CT.hash(key * 2 + 2) - .5) * amount * .6;c.r *= f;c.g *= f * g;c.b *= f;return '#' + c.getHexString();};
    // Issue #98: the road, the kerb and the pavement must read apart. The road is dark asphalt, the asphalt pavements are clearly
    // lighter than it (they were almost the same grey), slab pavements lighter still, and the granite kerb a light line at least
    // ~1.3 texels wide so it shows at every painting's resolution.
    const ROAD = '#4b4d50', KERB = '#bdbab2', PAVE_ASPHALT = '#7d7e7f', PAVE_SLABS = '#aaa69e';
    const kerbWidth = k => Math.max(.3, 1.3 / k);
    // Torshov, Sandaker, Myrens and Ensjø have asphalt pavements; Grünerløkka, Tøyen, Grønland, Kampen and Bjørvika granite slabs.
    const slabs = r => ['lokka', 'toyen', 'gronland', 'kampen', 'bjorvika'].includes(CT.zoneAt(r.p[0], r.p[1]));
    const roadPath = (ctx, r, P) => {for (let i = 0; i + 1 < r.p.length; i += 2) {const [x, y] = P(r.p[i], r.p[i + 1]);i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);}};
    // Pavements and kerbs of the car streets; with `surface` also the road itself (drawn over the aerial photo).
    function paintStreets(ctx, roads, P, k, classes, surface = false) {
      const line = (r, width, colour) => {ctx.strokeStyle = colour;ctx.lineWidth = width * k;ctx.lineCap = ctx.lineJoin = 'round';ctx.beginPath();roadPath(ctx, r, P);ctx.stroke();};
      for (const r of roads) if (SIDEWALK[r.k]) line(r, r.w + 2 * SIDEWALK[r.k], classes ? '#020000' : slabs(r) ? PAVE_SLABS : PAVE_ASPHALT);
      for (const r of roads) if (SIDEWALK[r.k]) line(r, r.w + 2 * kerbWidth(k), classes ? '#020000' : KERB);
      if (surface) for (const r of roads) if (SIDEWALK[r.k]) line(r, r.w, ROAD);
    }
    // What each texel is, for the terrain shader: kept in the painting's alpha (1 other ground, .85 pavement, .7 kerb, .55 road).
    // Each band (all streets at once) is drawn opaque into a mask, so where streets cross it is still one coverage, then cut out of
    // the painting's alpha in one go: destination-out only scales the alpha and leaves the colour. The terrain materials are
    // opaque, so the alpha is never blended.
    function streetClasses(ctx, roads, P, k, paved = []) {const g = streetClassSteps(ctx, roads, P, k, paved);while (!g.next().done);}
    function* streetClassSteps(ctx, roads, P, k, paved = []) {// (one band a step, for the west's tiles: issue #219)
      const mask = document.createElement('canvas');mask.width = ctx.canvas.width;mask.height = ctx.canvas.height;const m = mask.getContext('2d');m.lineCap = m.lineJoin = 'round';m.strokeStyle = '#000';
      const cutBand = (width, cut, areas = []) => {
        m.clearRect(0, 0, mask.width, mask.height);
        for (const r of roads) if (SIDEWALK[r.k]) {m.lineWidth = width(r) * k;m.beginPath();roadPath(m, r, P);m.stroke();}
        for (const o of areas) {m.fillStyle = '#000';m.beginPath();for (let i = 0; i < o.length; i += 2) {const [x, y] = P(o[i], o[i + 1]);i ? m.lineTo(x, y) : m.moveTo(x, y);}m.closePath();m.fill();}
        ctx.globalCompositeOperation = 'destination-out';ctx.globalAlpha = cut;ctx.drawImage(mask, 0, 0);ctx.globalAlpha = 1;ctx.globalCompositeOperation = 'source-over';
      };
      cutBand(r => r.w + 2 * SIDEWALK[r.k], .15, paved);yield 'band';// → .85 (with the paved areas that are pavement too)
      cutBand(r => r.w + 2 * kerbWidth(k), 1 - .7 / .85);yield 'band';// → .70
      cutBand(r => r.w, 1 - .55 / .7);// → .55
    }
    function paint(size, ext, classes = false) {
      const c = document.createElement('canvas');c.width = c.height = size;const ctx = c.getContext('2d'), s = size / (2 * ext), P = (x, y) => [(x + ext) * s, (y + ext) * s];
      const col = (kind, normal) => classes ? ({grass: '#010000', asphalt: '#020000', gravel: '#030000', sand: '#040000', none: '#050000'})[kind] : normal;
      ctx.fillStyle = col('grass', '#62783f');ctx.fillRect(0, 0, size, size);
      const ring = (flat, color) => {ctx.fillStyle = color;ctx.beginPath();pairs(flat).forEach((p, i) => {const [x, y] = P(p[0], p[1]);i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);});ctx.closePath();ctx.fill();};
      data.areas.forEach((a, i) => {if (a.k === 'grass' || a.k === 'wood') ring(a.o, col('grass', jitter(colors[a.k], .16, i)));});
      data.areas.forEach((a, i) => {if (a.k !== 'grass' && a.k !== 'wood') ring(a.o, col(a.k === 'parking' ? 'asphalt' : a.k === 'playground' ? 'sand' : a.k === 'yard' ? 'gravel' : 'grass', jitter(colors[a.k] || '#888', .1, i)));});
      // Footpaths first, then the streets' pavements over them (OSM often maps a pavement as its own footway: it must not turn
      // into a light path on the pavement, issue #98), then the roads.
      const sorted = data.roads.slice().sort((a, b) => roadOrder.indexOf(a.k) - roadOrder.indexOf(b.k));
      const draw = r => {
        ctx.strokeStyle = col(isPath(r.k) && r.k !== 'cycleway' ? 'gravel' : 'asphalt', r.k === 'tram' ? '#545556' : isPath(r.k) ? pathColour(r.k) : ROAD);ctx.lineWidth = r.w * s;ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();pairs(r.p).forEach((p, i) => {const [x, y] = P(p[0], p[1]);i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);});ctx.stroke();
      };
      sorted.filter(r => isPath(r.k)).forEach(draw);paintStreets(ctx, data.roads, P, s, classes);sorted.filter(r => !isPath(r.k)).forEach(draw);
      const yard = data.courtyard;
      if (yard) {ctx.lineCap = 'round';ctx.strokeStyle = col('gravel', '#b4a78f');ctx.lineWidth = yard.pathWidth * s;ctx.beginPath();pairs(yard.path).forEach((p, i) => {const [x, y] = P(p[0], p[1]);i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);});ctx.stroke();if (yard.playground) ring(yard.playground.o, col('sand', '#c9b48a'));}
      if (data.petanque) {const p = data.petanque, cx = Math.cos(p.rot), sx = Math.sin(p.rot);ring([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [p.x + cx * a * (p.length / 2 + .3) - sx * b * (p.width / 2 + .3), p.s + sx * a * (p.length / 2 + .3) + cx * b * (p.width / 2 + .3)]), col('gravel', '#c2b49a'));}
      for (const h of data.discgolf || []) {const [tx, ts] = h.tee;ctx.fillStyle = col('gravel', '#59544c');ctx.beginPath();const [px, py] = P(tx, ts);ctx.arc(px, py, 1.4 * s, 0, 7);ctx.fill();}
      for (const b of data.buildings) ring(b.r.o, col('none', '#5a5652'));
      if (!classes) {const img = ctx.getImageData(0, 0, size, size), d = img.data;for (let i = 0; i < d.length; i += 4) {const n = (lib.rand() - .5) * 12;d[i] += n;d[i + 1] += n;d[i + 2] += n;}ctx.putImageData(img, 0, 0);streetClasses(ctx, data.roads, P, s);}
      return c;
    }
    const NEAR_EXT = 300, FAR_EXT = 800;// the terrain data reaches ±800 m
    // (issue #242: no copies of the paintings are kept, and the textures hold their canvases only until they are on the graphics
    // card, texture-memory.js; the aerial photo switch paints them again. Painted in the same order as before: lib.rand.)
    const nearPaint = paint(4096, NEAR_EXT), farPaint = paint(2048, FAR_EXT), outerPaint = paint(2048, PLAY_HALF);
    // The surface classes (what you walk on, for footsteps and grip): one byte a texel.
    const classData = (() => {const d = paint(1024, PLAY_HALF, true).getContext('2d').getImageData(0, 0, 1024, 1024).data, out = new Uint8Array(1024 * 1024);for (let i = 0; i < out.length; i++) out[i] = d[i * 4];return out;})();
    const surfaceNames = ['grass', 'grass', 'asphalt', 'gravel', 'sand', 'none'];
    function surfaceAt(x, z) {
      const l = toLocal(x, z);
      if (westWorld && !RSW.gridFor(l.x, l.s)) {const w = westWorld.surfaceAt(l.x, l.s);if (w) return w;}
      if (Math.abs(l.x) > PLAY_HALF || Math.abs(l.s) > PLAY_HALF) {const P = patchAt(l.x, l.s);if (P) {const d = P.d, n = P.classSize, i = Math.min(n - 1, Math.floor((l.x - d.x0) / (d.x1 - d.x0) * n)), j = Math.min(n - 1, Math.floor((l.s - d.s0) / (d.s1 - d.s0) * n));return surfaceNames[P.classes[j * n + i]] || 'grass';}}
      const i = Math.floor((l.x + PLAY_HALF) / (2 * PLAY_HALF) * 1024), j = Math.floor((l.s + PLAY_HALF) / (2 * PLAY_HALF) * 1024);if (i < 0 || j < 0 || i > 1023 || j > 1023) return 'grass';return surfaceNames[classData[j * 1024 + i]] || 'grass';}
    const nearTerrain = squareTerrain(geoNear, NEAR_EXT, nearPaint, 'Terrain (near)', 0, holes.filter(h => h.cutGround));
    // Walkable ground from ±300 m out to ±PLAY_HALF: same 4 m grid as the walking surface, so what you see is what you stand on.
    const outerTerrain = squareTerrain(geoNear, PLAY_HALF, outerPaint, 'Terrain (outer)', NEAR_EXT, holes.filter(h => h.cutGround));
    const farTerrain = terrainMesh(geoFar, FAR_EXT, 8, farPaint, 'Terrain (district)', .5, 0, [], false);
    // (their painters: the canvas is let go once on the graphics card and painted again if three.js needs it again, texture-memory.js)
    const TXP = W.TexMemory ? W.TexMemory.painter : () => {};
    const squareMap = {near: () => paint(4096, NEAR_EXT), outer: () => paint(2048, PLAY_HALF)};
    TXP(nearTerrain.tex, squareMap.near);TXP(outerTerrain.tex, squareMap.outer);TXP(farTerrain.tex, () => paint(2048, FAR_EXT));
    // Beyond the mapped district: a generic Oslo townscape tile (blocks of roofs, streets, gardens and parks), repeated about every
    // 1.5 km, so the land seen from the aircraft is not one flat colour. The inner Oslofjord lies about 3 km to the south.
    const horizonCanvas = document.createElement('canvas');horizonCanvas.width = horizonCanvas.height = 512;
    {
      const c = horizonCanvas.getContext('2d');c.fillStyle = '#7f8574';c.fillRect(0, 0, 512, 512);
      const roofs = ['#8d8c88', '#9b6c57', '#6f7071', '#aeaca4', '#7b5d4e', '#848a7a', '#a39b8c'];
      for (let k = 0; k < 22; k++) {const x = lib.rand() * 512, y = lib.rand() * 512, r = 18 + lib.rand() * 45;c.fillStyle = lib.rand() < .7 ? '#5f7c4b' : '#4f6a40';c.beginPath();c.ellipse(x, y, r, r * (.5 + lib.rand() * .6), lib.rand() * 3, 0, 7);c.fill();}
      for (let gy = 0; gy < 512; gy += 26) for (let gx = 0; gx < 512; gx += 30) {
        if (lib.rand() < .16) continue;const w = 8 + lib.rand() * 16, h = 6 + lib.rand() * 14;
        c.fillStyle = roofs[Math.floor(lib.rand() * roofs.length)];c.fillRect(gx + 3 + lib.rand() * (24 - w), gy + 3 + lib.rand() * (20 - h), w, h);
        if (lib.rand() < .5) {c.fillStyle = '#6b8456';c.fillRect(gx + 2 + lib.rand() * 20, gy + 2 + lib.rand() * 16, 6, 5);}
      }
      c.strokeStyle = '#5d5f60';c.lineWidth = 2.2;for (let k = 0; k < 512; k += 30) {c.beginPath();c.moveTo(k, 0);c.lineTo(k, 512);c.stroke();}for (let k = 0; k < 512; k += 26) {c.beginPath();c.moveTo(0, k);c.lineTo(512, k);c.stroke();}
      const img = c.getImageData(0, 0, 512, 512), d = img.data;for (let i = 0; i < d.length; i += 4) {const n = (lib.rand() - .5) * 18;d[i] += n;d[i + 1] += n;d[i + 2] += n;}c.putImageData(img, 0, 0);
    }
    const horizonTex = new T.CanvasTexture(horizonCanvas);horizonTex.colorSpace = T.SRGBColorSpace;horizonTex.wrapS = horizonTex.wrapT = T.RepeatWrapping;horizonTex.repeat.set(12, 12);horizonTex.anisotropy = 8;
    // Live aerial imagery for the distance is drawn once over the whole ±9 km (not repeated like the townscape tile).
    const horizonImg = document.createElement('canvas');horizonImg.width = horizonImg.height = 2048;
    const horizonImgTex = new T.CanvasTexture(horizonImg);horizonImgTex.colorSpace = T.SRGBColorSpace;horizonImgTex.anisotropy = 8;
    const horizonMat = new T.MeshStandardMaterial({map: horizonTex, color: 0xb4b4b4, roughness: 1});
    // The far land's own material (issue #189): the aerial photo within ±9 km when it is on; elsewhere the town tile on low ground
    // and dark forest on the hills (aTown 1 … 0), from the attributes landTint() gives each vertex.
    const landMat = new T.MeshStandardMaterial({map: horizonTex, color: 0xffffff, roughness: 1}), landPhoto = {value: 0};
    // (the north-west of the Grefsenkollen view, nw-view.js of issue #237, is real map now: the north region of issue #245)
    landMat.onBeforeCompile = sh => {
      sh.uniforms.uPhoto = landPhoto;
      sh.vertexShader = 'attribute vec3 aTint;attribute float aTown;varying vec3 vTint;varying float vTown;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvTint = aTint;vTown = aTown;');
      sh.fragmentShader = 'varying vec3 vTint;varying float vTown;uniform float uPhoto;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);float inMap = uPhoto * step(abs(vMapUv.x - .5), .5) * step(abs(vMapUv.y - .5), .5);
        diffuseColor.rgb *= mix(mix(vTint, sampledDiffuseColor.rgb * .46, vTown), sampledDiffuseColor.rgb * .46, inMap);
        diffuseColor.a = mix(.95, .78, smoothstep(.2, .6, max(vTown, inMap)));// (GameLight's far snow leaves forest dark and towns grey-mottled, issue #228)
        #endif`);
    };
    landMat.customProgramCacheKey = () => 'farLand2';
    // Under snow the forests out to the horizon (Nordmarka, the ridges) stay dark green-grey and the towns keep some of their
    // streets and walls: not one pale flat land (issue #228).
    landMat.userData.farGround = true;
    function setHorizonMap(tex) {horizonMat.map = landMat.map = tex;horizonMat.needsUpdate = landMat.needsUpdate = true;landPhoto.value = tex === horizonImgTex ? 1 : 0;}
    let apronBox = null;
    // The flat land beyond the terrain data lies below the lowest ground in the data, so it never floats above the real ground
    // (issue #17: it used to sit at the height of one corner, 40–60 m above the low ground south-west of home). An apron
    // joins the terrain's edge to it: it starts at exactly the edge heights and eases down (or up) to that level by 3 km out.
    let lowest = Infinity;for (let i = 0; i < grid.length; i++) lowest = Math.min(lowest, grid[i]);
    for (const d of districts) for (let i = 0; i < d.h.length; i++) lowest = Math.min(lowest, Math.max(d.h[i], d.seaRel));// a pit below sea level does not count
    const BASE_Y = ground + lowest - 2, APRON = 3000, ease = t => t * t * (3 - 2 * t);
    // The real ground beyond the map data (far-land.js, issue #189: Grefsenkollen's view over the fjord, Bygdøy, Nesodden and
    // Holmenkollen): the apron eases from the data's edge to it within FAR_BLEND, a coarse mesh covers the rest of its ±17–20 km box,
    // and its sea is water. Without far-land-data.js the apron eases to the flat BASE_Y as before.
    const FL = W.FarLand && W.FAR_LAND ? W.FarLand.decode(W.FAR_LAND) : null, FAR_BLEND = 1200;
    // The water drawn in the far scene (the far land's sea, the far copies of the map's sea; fix/map-sea-and-legend): the far
    // scene has no reflections of its own and a thinner haze, so its water was a dark band with a hard edge where the near water
    // ends (the near camera's far plane). farWaterMat is the near water's material with the near scene's reflections (envMap,
    // kept in step by the game: setFarWater) and, up to that far plane, the near scene's haze on top of its own.
    const farWaterU = {uNearFog: {value: 0}, uNearFar: {value: 450}};
    const farWaterMat = new T.MeshStandardMaterial({color: 0x3e5d70, roughness: .15, metalness: .2, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
    farWaterMat.userData.noSnow = true;farWaterMat.name = 'Sea (far scene)';
    farWaterMat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, farWaterU);
      sh.fragmentShader = 'uniform float uNearFog;uniform float uNearFar;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        float wNd = min(vFogDepth, uNearFar);
        fogFactor = 1.0 - (1.0 - fogFactor) * exp(-uNearFog * uNearFog * wNd * wNd);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
      #endif`);
    };
    farWaterMat.customProgramCacheKey = () => 'farWater1';
    function setFarWater(env, nearFog, nearFar) {
      if (env && farWaterMat.envMap !== env) {if (!farWaterMat.envMap) farWaterMat.needsUpdate = true;farWaterMat.envMap = env;}
      farWaterU.uNearFog.value = nearFog;farWaterU.uNearFar.value = nearFar;
    }
    const landY = (x, z) => ground + W.FarLand.height(FL, x, z) - FL.door - .5;// (drawn .5 m low, like the far ground)
    function farTarget(x, z) {
      if (!FL) return BASE_Y;
      const cx = Math.max(FL.x0, Math.min(FL.x1, x)), cz = Math.max(FL.s0, Math.min(FL.s1, z)), o = Math.hypot(x - cx, z - cz), e = landY(cx, cz);
      return o <= 0 ? e : e + (BASE_Y - e) * ease(Math.min(1, o / APRON));
    }
    // Ground data covers the old square (far ground on an 8 m grid) and each district patch (16 m); the apron fills
    // everything else, starting at exactly the nearest data edge's height and easing to BASE_Y by 3 km out.
    const regions = [{x0: -FAR_EXT, s0: -FAR_EXT, x1: FAR_EXT, s1: FAR_EXT, step: 8}, ...districts.map(d => ({x0: d.x0, s0: d.s0, x1: d.x1, s1: d.s1, step: 16})),
      ...(WEST ? WEST.tiles.map(t => ({x0: t.x0, s0: t.s0, x1: t.x1, s1: t.s1, step: 64})) : [])];// (the west's tiles: coarse, their own far ground fills them)
    function apronY(x, z) {
      const cl = (v, a, b) => Math.max(a, Math.min(b, v));
      let out = Infinity, ex = x, ez = z;
      for (const r of regions) {const cx = cl(x, r.x0, r.x1), cz = cl(z, r.s0, r.s1), d = Math.hypot(x - cx, z - cz);if (d < out) {out = d;ex = cx;ez = cz;}}
      const edge = yNatural(ex, ez) - .5;// the far terrain's own height at the nearest edge point (it is drawn .5 m low)
      return out <= 1e-6 ? edge : edge + (farTarget(x, z) - edge) * ease(Math.min(1, out / (FL ? FAR_BLEND : APRON)));
    }
    {
      const ticksOf = (k0, k1) => {
        const set = new Set(), lo = Math.min(...regions.map(r => r[k0])), hi = Math.max(...regions.map(r => r[k1]));
        for (const r of regions) {for (let v = r[k0]; v <= r[k1] + 1e-6; v += r.step) set.add(v);set.add(r[k1]);}
        for (const d of [40, 100, 200, 400, 700, 1100, 1600, 2200, APRON]) {set.add(lo - d);set.add(hi + d);}
        return [...set].sort((a, b) => a - b);
      };
      const xt = ticksOf('x0', 'x1'), zt = ticksOf('s0', 's1'), nx = xt.length, nz = zt.length, pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), index = [];
      const inData = (i, j) => regions.some(r => xt[i] >= r.x0 - 1e-6 && xt[i + 1] <= r.x1 + 1e-6 && zt[j] >= r.s0 - 1e-6 && zt[j + 1] <= r.s1 + 1e-6);
      // (a vertex gets its height only where a cell uses it: inside the data, the west's tiles too, it is never seen, issue #192)
      const used = new Uint8Array(nx * nz);
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
        if (inData(i, j)) continue;// inside the terrain data
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;index.push(a, c, b, b, c, d);used[a] = used[b] = used[c] = used[d] = 1;
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = xt[i], z = zt[j], k = j * nx + i;
        pos[k * 3] = x;pos[k * 3 + 1] = used[k] ? apronY(x, z) : ground;pos[k * 3 + 2] = z;
        uv[k * 2] = (x + 9000) / 18000;uv[k * 2 + 1] = 1 - (z + 9000) / 18000;
      }
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(pos, 3));geo.setAttribute('uv', new T.BufferAttribute(uv, 2));geo.setIndex(index);geo.computeVertexNormals();
      if (FL) landTint(geo);
      // In 3 × 3 pieces (the same number of cells each way), so the pieces behind you are not drawn (issue #228: about half of its
      // 140,000 triangles saved, from the hills too).
      for (const part of splitCells(geo, index, nx, nz, 3)) {const apron = new T.Mesh(part, FL ? landMat : horizonMat);apron.name = 'Terrain (apron)';apron.receiveShadow = true;geoFar.add(apron);}
      apronBox = {x0: xt[0], x1: xt[nx - 1], s0: zt[0], s1: zt[nz - 1]};
    }
    if (FL) farLandMeshes();
    const horizon = new T.Mesh(new T.PlaneGeometry(18000, 18000), horizonMat);
    horizon.rotation.x = -Math.PI / 2;horizon.position.y = BASE_Y - .5;geoFar.add(horizon);
    const fjord = new T.Mesh(new T.PlaneGeometry(7000, 6000), new T.MeshStandardMaterial({color: 0x3e5d70, roughness: .18, metalness: .15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));fjord.material.userData.noSnow = true;
    fjord.rotation.x = -Math.PI / 2;fjord.position.set(-600, horizon.position.y + 2, 6200);if (!FL) geoFar.add(fjord);// (the far land has the real fjord)
    // A grid mesh's cells (two triangles each, from index) in n × n pieces by their grid column and row, each piece with only its
    // own vertices (copies of every attribute), so each has its own bounds for frustum culling.
    function splitCells(geo, index, nx, nz, n) {
      const parts = [...Array(n * n)].map(() => []);
      for (let t = 0; t < index.length; t += 6) {const a = index[t], i = a % nx, j = (a - i) / nx;parts[Math.min(n - 1, Math.floor(i * n / (nx - 1))) + n * Math.min(n - 1, Math.floor(j * n / (nz - 1)))].push(...index.slice(t, t + 6));}
      return parts.filter(p => p.length).map(p => {
        const map = new Map(), idx = new Uint32Array(p.length);for (let k = 0; k < p.length; k++) {let v = map.get(p[k]);if (v === undefined) {v = map.size;map.set(p[k], v);}idx[k] = v;}
        const g = new T.BufferGeometry();
        for (const [name, at] of Object.entries(geo.attributes)) {const w = at.itemSize, arr = new Float32Array(map.size * w);for (const [o, v] of map) for (let c = 0; c < w; c++) arr[v * w + c] = at.array[o * w + c];g.setAttribute(name, new T.BufferAttribute(arr, w));}
        g.setIndex(new T.BufferAttribute(idx, 1));g.computeBoundingSphere();return g;
      });
    }
    // Each vertex of the far land: its forest colour (a little varied) and how built-up it is.
    function landTint(geo) {
      const P = geo.attributes.position, n = P.count, tint = new Float32Array(n * 3), town = new Float32Array(n), c = new T.Color(), a = new T.Color(0x2f4027), b = new T.Color(0x45573a);
      for (let k = 0; k < n; k++) {
        const x = P.getX(k), z = P.getZ(k);town[k] = W.FarLand.covers(FL, x, z) ? W.FarLand.town(FL, x, z) : 0;
        c.copy(a).lerp(b, CT.hashXY(x / 600, z / 600, 11) * .7 + CT.hashXY(x / 170, z / 170, 12) * .3);tint[k * 3] = c.r;tint[k * 3 + 1] = c.g;tint[k * 3 + 2] = c.b;
      }
      geo.setAttribute('aTint', new T.BufferAttribute(tint, 3));geo.setAttribute('aTown', new T.BufferAttribute(town, 1));
    }
    // The far land outside the apron (its 150 m grid over FL's box) and the sea in it. Cells overlapping the apron's rectangle by
    // one cell are kept, their inner corners 4 m down under the apron, so the two meet without a crack.
    function farLandMeshes() {
      const R = apronBox, inR = (x, z) => x > R.x0 + 1e-6 && x < R.x1 - 1e-6 && z > R.s0 + 1e-6 && z < R.s1 - 1e-6;
      const nx = FL.nx, ns = FL.ns, pos = new Float32Array(nx * ns * 3), uv = new Float32Array(nx * ns * 2), index = [];
      for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) {
        const x = FL.x0 + i * FL.step, z = FL.s0 + j * FL.step, k = j * nx + i;
        pos[k * 3] = x;pos[k * 3 + 1] = 0;pos[k * 3 + 2] = z;uv[k * 2] = (x + 9000) / 18000;uv[k * 2 + 1] = 1 - (z + 9000) / 18000;
      }
      const used = new Uint8Array(nx * ns);
      for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        if ([a, b, c, d].every(q => inR(pos[q * 3], pos[q * 3 + 2]))) continue;
        index.push(a, c, b, b, c, d);used[a] = used[b] = used[c] = used[d] = 1;
      }
      for (let k = 0; k < nx * ns; k++) if (used[k]) {const x = pos[k * 3], z = pos[k * 3 + 2];pos[k * 3 + 1] = apronY(x, z) - (inR(x, z) ? 4 : 0);}
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(pos, 3));geo.setAttribute('uv', new T.BufferAttribute(uv, 2));geo.setIndex(index);geo.computeVertexNormals();landTint(geo);
      const m = new T.Mesh(geo, landMat);m.name = 'Terrain (far land)';m.receiveShadow = true;geoFar.add(m);
      // The sea: each cell with a sea corner, less the map data's boxes (their own sea polygons), 25 cm above sea level.
      const y = ground - FL.door + .25, wp = [], wi = [];
      const minus = (r, q) => {// rectangle r less rectangle q -> up to four rectangles
        if (q.x0 >= r.x1 || q.x1 <= r.x0 || q.s0 >= r.s1 || q.s1 <= r.s0) return [r];
        const out = [];if (q.s0 > r.s0) out.push({x0: r.x0, x1: r.x1, s0: r.s0, s1: q.s0});if (q.s1 < r.s1) out.push({x0: r.x0, x1: r.x1, s0: q.s1, s1: r.s1});
        const s0 = Math.max(r.s0, q.s0), s1 = Math.min(r.s1, q.s1);if (q.x0 > r.x0) out.push({x0: r.x0, x1: q.x0, s0, s1});if (q.x1 < r.x1) out.push({x0: q.x1, x1: r.x1, s0, s1});
        return out;
      };
      for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;if (FL.h[k] && FL.h[k + 1] && FL.h[k + nx] && FL.h[k + nx + 1]) continue;
        let rects = [{x0: FL.x0 + i * FL.step, x1: FL.x0 + (i + 1) * FL.step, s0: FL.s0 + j * FL.step, s1: FL.s0 + (j + 1) * FL.step}];
        for (const r of regions) rects = rects.flatMap(q => minus(q, r));
        for (const r of rects) {const b = wp.length / 3;wp.push(r.x0, y, r.s0, r.x1, y, r.s0, r.x1, y, r.s1, r.x0, y, r.s1);wi.push(b, b + 3, b + 1, b + 1, b + 3, b + 2);}
      }
      if (wi.length) {
        const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(wp, 3));g.setIndex(wi);g.computeVertexNormals();
        const w = new T.Mesh(g, farWaterMat);w.name = 'Sea (far land)';w.receiveShadow = true;geoFar.add(w);
      }
    }

    // ---------- Buildings ----------
    function builder() {return {pos: [], nor: [], uv: [], col: [], index: []};}
    function finish(b) {
      if (!b.pos.length) return null;
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));if (b.col.length) g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
      if (b.cell && b.cell.length) {g.setAttribute('aCell', new T.Float32BufferAttribute(b.cell, 3));g.setAttribute('aTint', new T.Float32BufferAttribute(b.tint, 3));}g.setIndex(b.index);g.computeBoundingSphere();
      // The lists go now (issue #242): the district patches' builders stayed reachable from closures made in the same scope
      // (the ground tiles' build functions), about 300 MB of plain number arrays kept for nothing. A builder is used once.
      b.pos = b.nor = b.uv = b.col = b.cell = b.tint = b.index = null;
      return g;
    }
    function quad(b, a, c, y0, y1, u0, u1, v0, v1, color) {
      const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len, base = b.pos.length / 3;
      b.pos.push(a[0], y0, a[1], c[0], y0, c[1], c[0], y1, c[1], a[0], y1, a[1]);
      for (let i = 0; i < 4; i++) b.nor.push(nx, 0, nz);
      b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);if (color) for (let i = 0; i < 4; i++) b.col.push(color.r, color.g, color.b);
      b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    function cap(b, ring, holes, y, color) {
      const contour = ring.map(p => new T.Vector2(p[0], p[1])), hs = (holes || []).map(h => h.map(p => new T.Vector2(p[0], p[1])));
      const tris = T.ShapeUtils.triangulateShape(contour, hs), all = contour.concat(...hs), base = b.pos.length / 3;
      for (const p of all) {b.pos.push(p.x, y, p.y);b.nor.push(0, 1, 0);b.uv.push(p.x, p.y);if (color) b.col.push(color.r, color.g, color.b);}
      for (const t of tris) b.index.push(base + t[0], base + t[2], base + t[1]);
    }
    // (cut: {list, y}: where an edge runs across a street's passage, issue #231, it is drawn only from y up)
    const pieceOf = (a, c, t0, t1) => [[a[0] + (c[0] - a[0]) * t0, a[1] + (c[1] - a[1]) * t0], [a[0] + (c[0] - a[0]) * t1, a[1] + (c[1] - a[1]) * t1]];
    function walls(b, ring, y0, y1, vBase, color, cut) {
      const r = signedArea(ring) > 0 ? ring.slice().reverse() : ring;let u = 0;
      for (let i = 0; i < r.length; i++) {
        const a = r[i], c = r[(i + 1) % r.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);if (len < .02) continue;
        if (!cut) quad(b, a, c, y0, y1, u, u + len, y0 - vBase, y1 - vBase, color);
        else for (const [t0, t1, open] of BP.cutEdge(a, c, cut.list)) {const [p, q] = pieceOf(a, c, t0, t1), lo = open ? Math.max(y0, cut.y) : y0;if (y1 - lo > .01) quad(b, p, q, lo, y1, u + len * t0, u + len * t1, lo - vBase, y1 - vBase, color);}
        u += len;
      }
    }
    function hipRoof(b, corners, eave) {
      let p = corners.map(c => new T.Vector2(c[0], c[1]));
      const centre = p.reduce((s, v) => s.add(v), new T.Vector2()).multiplyScalar(.25);
      p = p.map(v => v.clone().add(v.clone().sub(centre).normalize().multiplyScalar(.35 * Math.SQRT2)));
      let [a, bb, c, d] = p;if (a.distanceTo(bb) < bb.distanceTo(c)) [a, bb, c, d] = [bb, c, d, a];
      const width = bb.distanceTo(c), rise = width / 2 * Math.tan(27 * Math.PI / 180), axis = bb.clone().sub(a).normalize();
      const r1 = a.clone().add(d).multiplyScalar(.5).addScaledVector(axis, width / 2), r2 = bb.clone().add(c).multiplyScalar(.5).addScaledVector(axis, -width / 2), top = eave + rise;
      for (const f of [[a, bb, r2, r1], [c, d, r1, r2], [d, a, r1], [bb, c, r2]]) {
        const pts = f.map((v, i) => new T.Vector3(v.x, i < 2 ? eave : top, v.y)), n = new T.Vector3().subVectors(pts[1], pts[0]).cross(new T.Vector3().subVectors(pts[pts.length - 1], pts[0])).normalize();
        if (n.y < 0) {pts.reverse();n.negate();}
        const base = b.pos.length / 3;for (const v of pts) {b.pos.push(v.x, v.y, v.z);b.nor.push(n.x, n.y, n.z);b.uv.push(v.x, v.z);}
        b.index.push(base, base + 1, base + 2);if (pts.length === 4) b.index.push(base, base + 2, base + 3);
      }
    }
    // Facades (issue #68): every building gets a look (CityTextures.classify: its type, height, place and OSM tags) and its walls
    // are cut into plinth / ground-floor / storey / cornice bands that pick cells of one shared atlas, so a tile of buildings is
    // one mesh with one material (walls and roofs). Far away the same looks are vertex colours.
    const cityMat = city.material(), farMat = new T.MeshStandardMaterial({vertexColors: true, roughness: .9, metalness: 0});
    cityMat.userData.distWindows = true;// (rows of windows when seen from far above, GameLight WL_DISTWIN, issue #237)
    const cityBuilder = () => ({pos: [], nor: [], uv: [], col: [], cell: [], tint: [], index: []});
    // Give the vertices added by fn() their atlas cell, tint and building seed (and scale their UVs to cell units).
    function attrs(b, fn, cell, mode, seed, tint, us = 1, vs = 1) {
      const n0 = b.pos.length / 3;fn();const n1 = b.pos.length / 3, i = CT.CELLS[cell].i;
      for (let k = n0; k < n1; k++) {b.uv[k * 2] *= us;b.uv[k * 2 + 1] *= vs;b.cell.push(i, mode, seed);b.tint.push(tint.r, tint.g, tint.b);}
    }
    // Ground-floor shops and cafés (OSM nodes): each marks the nearest wall of the building it is in or next to (within 6 m).
    const shopGrid = new Map();
    for (let k = 0; k + 1 < looks.shops?.length; k += 2) {const x = looks.shops[k], s = looks.shops[k + 1], key = `${Math.floor(x / 50)},${Math.floor(s / 50)}`;if (!shopGrid.has(key)) shopGrid.set(key, []);shopGrid.get(key).push([x, s]);}
    const segDist = (p, a, c) => {const dx = c[0] - a[0], ds = c[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / (dx * dx + ds * ds || 1)));return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * ds);};
    const insideRing = (p, ring) => {let r = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], c = ring[j];if ((a[1] > p[1]) !== (c[1] > p[1]) && p[0] < (c[0] - a[0]) * (p[1] - a[1]) / (c[1] - a[1]) + a[0]) r = !r;}return r;};
    function shopEdges(ring) {
      let x0 = Infinity, s0 = Infinity, x1 = -Infinity, s1 = -Infinity;for (const [x, s] of ring) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}
      const marked = new Set();
      for (let i = Math.floor((x0 - 6) / 50); i <= Math.floor((x1 + 6) / 50); i++) for (let j = Math.floor((s0 - 6) / 50); j <= Math.floor((s1 + 6) / 50); j++) for (const p of shopGrid.get(`${i},${j}`) || []) {
        if (p[0] < x0 - 6 || p[0] > x1 + 6 || p[1] < s0 - 6 || p[1] > s1 + 6) continue;
        let best = -1, bd = 6;ring.forEach((a, e) => {const d = segDist(p, a, ring[(e + 1) % ring.length]);if (d < bd || (best < 0 && insideRing(p, ring) && d < 40)) {bd = d;best = e;}});
        if (best >= 0) marked.add(best);
      }
      return marked;
    }
    // Walls of one building in the atlas builder (near) and in a vertex-coloured builder (far).
    function cityWalls(b, ring, look, bottom, g0, top, tint, seed, cut) {
      const cw = signedArea(ring) > 0, r = cw ? ring.slice().reverse() : ring, shops = shopEdges(ring), n = r.length;
      const hasShop = shops.size > 0 && look.shops !== false, L = hasShop ? CT.shopLook(look) : look, plain = CT.wallBands(L, g0, bottom, top, false), shop = hasShop ? CT.wallBands(L, g0, bottom, top, true) : plain;
      for (let i = 0; i < n; i++) {
        const a = r[i], c = r[(i + 1) % n], len = Math.hypot(c[0] - a[0], c[1] - a[1]);if (len < .02) continue;
        const e = cw ? (n - 2 - i + n) % n : i;// the same edge in the unreversed ring
        const pieces = cut ? BP.cutEdge(a, c, cut.list) : [[0, 1, false]];
        for (const band of shops.has(e) ? shop : plain) for (const [t0, t1, open] of pieces) {
          const U = CT.edgeU(len, band.bay), lo = open ? Math.max(band.y0, cut.y) : band.y0;if (band.y1 - lo < .01) continue;
          const [p, q] = pieces.length > 1 ? pieceOf(a, c, t0, t1) : [a, c], v0 = band.v0 + (band.v1 - band.v0) * (lo - band.y0) / (band.y1 - band.y0);
          attrs(b, () => quad(b, p, q, lo, band.y1, U * t0, U * t1, v0, band.v1), band.cell, band.mode, seed, tint);
        }
      }
      if (cut) passageInside(b, ring, cut, bottom, tint, seed);
    }
    // A passage's inside (issue #231): its two side walls from the ground up to the ceiling and the ceiling, plain.
    function passageInside(b, ring, cut, bottom, tint, seed) {
      for (const P of cut.list) {
        for (const [p, q] of BP.sides(ring, P, cut.list)) {const len = Math.hypot(q[0] - p[0], q[1] - p[1]);attrs(b, () => quad(b, p, q, bottom, cut.y, 0, CT.edgeU(len, 3), 0, (cut.y - bottom) / 3), 'blank', 0, seed, tint);}
        for (const piece of BP.ceilings(ring, P)) {
          const i0 = b.index.length;attrs(b, () => cap(b, piece, null, cut.y), 'blank', 0, seed, tint);
          for (let k = (b.pos.length / 3) - piece.length; k < b.pos.length / 3; k++) b.nor[k * 3 + 1] = -1;
          // single-sided: turn the triangles to face down
          if (b.index.length > i0) {const P3 = k => [b.pos[k * 3], b.pos[k * 3 + 2]], [a, c, d] = [P3(b.index[i0]), P3(b.index[i0 + 1]), P3(b.index[i0 + 2])];
            if ((c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]) > 0) for (let k = i0; k < b.index.length; k += 3) {const tmp = b.index[k + 1];b.index[k + 1] = b.index[k + 2];b.index[k + 2] = tmp;}}
        }
      }
    }
    // The wall above a shop cut into a district building (Kiwi Storgata, game-shops.js), in the building's own look: the front edge
    // p0 -> p1 of the notch (local x, s, in the ring's order) from height y0 up to the roof. Added to the near buildings.
    function facadeFill(b, p0, p1, y0) {return facadeFills([[b, p0, p1, y0]]);}
    // Many at once (issue #200: the walk-in places) in one mesh. A building of the old square has no b.ring: its r.o is used.
    function facadeFills(list) {
      const set = cityBuilder();let n = 0;
      for (const [b, p0, p1, y0] of list) {
        if (!b || !b.city) continue;
        const ring = b.ring || pairs(b.r.o), {look, tint, seed} = b.city, [a, c] = signedArea(ring) > 0 ? [p1, p0] : [p0, p1], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        for (const band of CT.wallBands(look, b.base, b.bottom, b.top, false)) {
          const lo = Math.max(band.y0, y0), hi = Math.min(band.y1, b.top);if (hi - lo < .01) continue;
          const v = y => band.v0 + (band.v1 - band.v0) * (y - band.y0) / (band.y1 - band.y0);
          attrs(set, () => quad(set, a, c, lo, hi, 0, CT.edgeU(len, band.bay), v(lo), v(hi)), band.cell, band.mode, seed, tint);n++;
        }
      }
      if (!n) return null;
      const m = add(geoNear, finish(set), cityMat);if (m) {m.name = 'Buildings (wall above a shop)';m.userData.noMerge = true;}
      return m;
    }
    const roofTile = cell => [1 / CT.CELLS[cell].w, 1 / CT.CELLS[cell].h];
    function cityRoof(b, ring, hip, top, look, seed) {
      const t = new T.Color(look.roofTint), [us, vs] = roofTile(look.roof), i0 = b.index.length;
      attrs(b, () => hip ? hipRoof(b, hip, top) : cap(b, ring, null, top), look.roof, 0, seed, t, us, vs);
      // The atlas material is single-sided: turn a flat roof's triangles to face up if the outline ran the other way.
      if (!hip && b.index.length > i0) {
        const P = k => [b.pos[k * 3], b.pos[k * 3 + 2]], [a, c, d] = [P(b.index[i0]), P(b.index[i0 + 1]), P(b.index[i0 + 2])];
        if ((c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]) < 0) for (let k = i0; k < b.index.length; k += 3) {const tmp = b.index[k + 1];b.index[k + 1] = b.index[k + 2];b.index[k + 2] = tmp;}
      }
    }
    function farBuilding(f, ring, hip, look, bottom, top, tint, cut) {
      walls(f, ring, bottom, top, 0, city.farColour(look.upper, tint), cut);
      const rc = city.farColour(look.roof, new T.Color(look.roofTint)), n0 = f.pos.length / 3;
      if (hip) {hipRoof(f, hip, top);for (let k = n0; k < f.pos.length / 3; k++) f.col.push(rc.r, rc.g, rc.b);} else cap(f, ring, null, top, rc);
    }
    const lookCount = {}, hashSeed = n => CT.hash(n * 7919 + 17);
    const keepBrick = new Set((W.GameShops?.SHOPS || []).map(s => s.building));// the shop fills use lib.facade (district shops: facadeFill)
    const nearCells = new Map(), farSet = cityBuilder(), cellKey = (x, s) => `${Math.floor((x + CELL / 2) / CELL)},${Math.floor((s + CELL / 2) / CELL)}`;
    const nearCell = (x, s) => {const k = cellKey(x, s);if (!nearCells.has(k)) nearCells.set(k, cityBuilder());return nearCells.get(k);};
    data.buildings.forEach((b, i) => {
      if (b.gone) return;
      const ring = pairs(b.r.o), cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cs = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      const g0 = ground + (b.g || 0), bottom = ground + (b.gm ?? b.g ?? 0) - STREET_DROP - .6, top = g0 + b.h;
      b.base = g0;b.top = top;b.bottom = bottom;
      const cut = b.passages ? {list: b.passages, y: b.passTop = passTopOf(b, top)} : null;
      const tags = looks.old(i) || {}, keep = b.enter !== undefined || keepBrick.has(i) ? 'brick' : null;
      const look = CT.classify({style: b.s, kind: tags.kind || (b.s === 'brick' ? 'apartments' : ''), h: b.h, x: cx, s: cs, colour: tags.colour || b.c, roofColour: tags.roofColour, roofShape: tags.roofShape,
        material: tags.material, year: tags.year, heritage: tags.heritage, architect: tags.architect, seed: i + 1, keep});
      b.look = look.cls;lookCount[look.cls] = (lookCount[look.cls] || 0) + 1;
      const tint = new T.Color(look.tint), seed = hashSeed(i + 1), hip = b.k ? pairs(b.k) : null;b.city = {look, tint, seed};// facadeFill over a walk-in place (issue #200)
      if (Math.hypot(cx, cs) < NEAR_REACH) {const set = nearCell(cx, cs);cityWalls(set, ring, look, bottom, g0, top, tint, seed, cut);cityRoof(set, ring, hip, top, look, seed);}
      farBuilding(farSet, ring, hip, look, bottom, top, tint, cut);
    });
    const own = data.own, ownSet = {facade: builder(), plinth: builder(), roof: builder()}, plinthTop = ground + data.plinth;
    const ownBottom = ground + lowestAlong(pairs(data.ownLocal)) - .6;
    for (const part of own.lower) {walls(ownSet.plinth, pairs(part.o), ownBottom, plinthTop, ground);walls(ownSet.facade, pairs(part.o), plinthTop, -.16, plinthTop);}
    for (const part of own.band) walls(ownSet.facade, pairs(part.o), -.16, own.bandTop, plinthTop);
    for (const part of own.upper) {walls(ownSet.facade, pairs(part.o), own.bandTop, own.top, plinthTop);cap(ownSet.roof, pairs(part.o), part.h.map(pairs), own.top);}
    for (const r of own.roof) hipRoof(ownSet.roof, pairs(r), own.top);
    // The own building keeps its own materials (lib.facade / lib.plinth are painted from the same atlas cells as its neighbours).
    const facadeMat = lib.facade(), plinthMat = lib.plinth(), roofMat = lib.roof();roofMat.side = T.DoubleSide;
    const add = (parent, geometry, material, shadows = true) => {if (!geometry) return null;const m = new T.Mesh(geometry, material);m.castShadow = m.receiveShadow = shadows;parent.add(m);return m;};
    // Near buildings stay in 270 m tiles (not merged together) so the camera and the sun's shadow pass skip tiles out of view.
    for (const set of nearCells.values()) {const m = add(geoNear, finish(set), cityMat);if (m) {m.name = 'Buildings (tile)';m.userData.noMerge = true;still(m);}}
    {const m = add(geoFar, finish(farSet), farMat, false);if (m) {m.name = 'Buildings (far)';still(m);}}
    nearCells.clear();
    const ownGroup = new T.Group();ownGroup.name = 'Haarklous plass 17 (own building)';near.add(ownGroup);
    add(ownGroup, finish(ownSet.facade), facadeMat);add(ownGroup, finish(ownSet.plinth), plinthMat);add(ownGroup, finish(ownSet.roof), roofMat);

    // ---------- Aerial imagery painted onto the terrain textures ----------
    const KX = 111320 * Math.cos(data.origin.lat * Math.PI / 180);
    const tileUrl = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    const lonToX = (lon, z) => (lon + 180) / 360 * 2 ** z, latToY = (lat, z) => {const r = lat * Math.PI / 180;return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z;};
    const xToLon = (x, z) => x / 2 ** z * 360 - 180, yToLat = (y, z) => {const n = Math.PI - 2 * Math.PI * y / 2 ** z;return 180 / Math.PI * Math.atan(Math.sinh(n));};
    let imageryToken = 0, imageryState = 'off';
    function loadTiles(zoom, ext, token) {
      const lat = data.origin.lat, lon = data.origin.lon, dLon = ext / KX, dLat = ext / 111320;
      const x0 = Math.floor(lonToX(lon - dLon, zoom)), x1 = Math.floor(lonToX(lon + dLon, zoom)), y0 = Math.floor(latToY(lat + dLat, zoom)), y1 = Math.floor(latToY(lat - dLat, zoom));
      const c = document.createElement('canvas');c.width = (x1 - x0 + 1) * 256;c.height = (y1 - y0 + 1) * 256;const ctx = c.getContext('2d');
      const bounds = {west: (xToLon(x0, zoom) - lon) * KX, east: (xToLon(x1 + 1, zoom) - lon) * KX, north: (yToLat(y0, zoom) - lat) * 111320, south: (yToLat(y1 + 1, zoom) - lat) * 111320};
      let pending = (x1 - x0 + 1) * (y1 - y0 + 1), loaded = 0, failed = 0;
      return new Promise(resolve => {
        for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
          const img = new Image();img.crossOrigin = 'anonymous';img.referrerPolicy = 'no-referrer';
          const done = ok => {if (ok && token === imageryToken) {ctx.drawImage(img, (i - x0) * 256, (j - y0) * 256);loaded++;} else failed++;if (--pending === 0) resolve({canvas: c, bounds, loaded, failed});};
          img.onload = () => done(true);img.onerror = () => done(false);img.src = tileUrl(zoom, i, j);
        }
      });
    }
    // Draw an imagery mosaic into a terrain canvas covering [-ext, ext] in local metres.
    function drawInto(target, ext, mosaic, lift) {
      const ctx = target.getContext('2d'), k = target.width / (2 * ext), b = mosaic.bounds;
      const tmp = document.createElement('canvas');tmp.width = mosaic.canvas.width;tmp.height = mosaic.canvas.height;const t = tmp.getContext('2d');t.drawImage(mosaic.canvas, 0, 0);
      if (lift) {const img = t.getImageData(0, 0, tmp.width, tmp.height), d = img.data, lut = new Uint8ClampedArray(256);for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(i / 255, .58);for (let i = 0; i < d.length; i += 4) {d[i] = lut[d[i]];d[i + 1] = lut[d[i + 1]];d[i + 2] = lut[d[i + 2]];}t.putImageData(img, 0, 0);}
      ctx.drawImage(tmp, (b.west + ext) * k, (-b.north + ext) * k, (b.east - b.west) * k, (b.north - b.south) * k);
    }
    // Oblique photo: roofs lean onto the ground beside each building; cover those zones with the map painting.
    function maskLean(target, base, ext) {
      const size = target.width, k = size / (2 * ext), P = (x, s) => [(x + ext) * k, (s + ext) * k], lean = data.imageryLean || [0, 0];
      const mask = document.createElement('canvas');mask.width = mask.height = size;const m = mask.getContext('2d');m.fillStyle = '#000';
      const poly = pts => {m.beginPath();pts.forEach((p, i) => {const [u, v] = P(p[0], p[1]);i ? m.lineTo(u, v) : m.moveTo(u, v);});m.closePath();m.fill();};
      const sweep = (flat, h) => {const ring = pairs(flat), dx = lean[0] * h, dz = lean[1] * h;poly(ring);poly(ring.map(p => [p[0] + dx, p[1] + dz]));ring.forEach((a, i) => {const b = ring[(i + 1) % ring.length];poly([a, b, [b[0] + dx, b[1] + dz], [a[0] + dx, a[1] + dz]]);});};
      for (const b of data.buildings) {const o = b.r.o;if (Math.abs(o[0]) < ext + 60 && Math.abs(o[1]) < ext + 60) sweep(o, b.h + 1.5);}
      sweep(data.ownLocal, own.top - ground + 1.5);
      const fill = document.createElement('canvas');fill.width = fill.height = size;const f = fill.getContext('2d');f.drawImage(base, 0, 0);f.globalCompositeOperation = 'destination-in';f.filter = 'blur(2px)';f.drawImage(mask, 0, 0);
      target.getContext('2d').drawImage(fill, 0, 0);
    }
    // Deep shadows in the photo carry no ground detail: blend them toward the map painting (kept slightly shaded).
    function fillShadows(target, base) {
      const w = target.width, h = target.height, tc = target.getContext('2d'), img = tc.getImageData(0, 0, w, h), d = img.data, b = base.getContext('2d').getImageData(0, 0, w, h).data;
      // It also copies the map painting's alpha (what each texel is, see streetClasses), which the photo does not have.
      for (let i = 0; i < d.length; i += 4) {
        d[i + 3] = b[i + 3];const lum = .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2];if (lum >= 70) continue;
        const t = Math.min(1, (70 - lum) / 45) * .85;d[i] += (b[i] * .8 - d[i]) * t;d[i + 1] += (b[i + 1] * .8 - d[i + 1]) * t;d[i + 2] += (b[i + 2] * .8 - d[i + 2]) * t;
      }
      tc.putImageData(img, 0, 0);
    }
    // 'copy': the base's alpha (texel classes) replaces the target's instead of being blended over it.
    const copyOf = src => {const c = document.createElement('canvas');c.width = src.width;c.height = src.height;c.getContext('2d').drawImage(src, 0, 0);return c;};
    // The map's streets over the aerial photo (issue #98): its blurry roads and pavements, with the parked cars on them, get the
    // painted asphalt, kerbs and pavements at 90 %, so their edges are sharp and the photo's texture still shows a little.
    function overlayStreets(target, roads, P, k) {const c = target.getContext('2d');c.globalAlpha = .9;paintStreets(c, roads, P, k, false, true);c.globalAlpha = 1;}
    const squareP = (target, ext) => {const k = target.width / (2 * ext);return [(x, s) => [(x + ext) * k, (s + ext) * k], k];};
    // The old square's near and outer paintings with the photo on them: painted again (map, then photo) when it is switched.
    let squarePhoto = false;
    function squarePainting(tex, size, ext, tiles) {
      const target = paint(size, ext);
      if (tiles) {const base = copyOf(target);drawInto(target, ext, tiles, true);maskLean(target, base, ext);overlayStreets(target, data.roads, ...squareP(target, ext));fillShadows(target, base);}
      tex.image = target;tex.needsUpdate = true;
      TXP(tex, tiles ? null : size === 4096 ? squareMap.near : squareMap.outer);// (the photo cannot be painted again: it is kept)
    }
    async function setImagery(on) {
      const token = ++imageryToken;
      patchesImagery(on, token);
      if (!on) {if (squarePhoto) {squarePainting(nearTerrain.tex, 4096, NEAR_EXT);squarePainting(outerTerrain.tex, 2048, PLAY_HALF);squarePhoto = false;}setHorizonMap(horizonTex);imageryState = 'off';city.setPhoto(false);onStatus('Map-based ground (aerial imagery off).');return;}
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {imageryState = 'offline';onStatus('Offline: map-based ground. Aerial imagery loads when online.');return;}
      imageryState = 'loading';onStatus('Loading aerial imagery…');
      // (issue #228: what you see far away stays the drawn map even with the photo on: the view from Grefsenkollen, the air)
      const [nearTiles, outerTiles] = await Promise.all([loadTiles(18, NEAR_EXT, token), loadTiles(17, PLAY_HALF, token)]);
      if (token !== imageryToken) return;
      if (nearTiles.loaded <= nearTiles.failed) {imageryState = 'failed';onStatus('Aerial imagery could not load; map-based ground.');return;}
      squarePainting(nearTerrain.tex, 4096, NEAR_EXT, nearTiles);
      if (outerTiles.loaded > outerTiles.failed) squarePainting(outerTerrain.tex, 2048, PLAY_HALF, outerTiles);else if (squarePhoto) squarePainting(outerTerrain.tex, 2048, PLAY_HALF);
      squarePhoto = true;imageryState = 'on';city.setPhoto(true);onStatus('Aerial imagery: Esri World Imagery (loaded live, not stored).');
    }

    // ---------- Trees and bushes (issue #229: tree-models.js, one tree library for every tree in the game) ----------
    // Every tree is a record (position, height, model, size, lean, turn); each tree system gives the library its records.
    // Near the camera (60 m) the full models come from the near field (one InstancedMesh a model, filled from the sources);
    // beyond, impostors (pictures of the same models) in the near pass up to the clip distance, then in the far pass.
    const TM = W.TreeModels, TK = TM.create(T, {renderer}), treeField = TK.nearField(geoNear);
    const treeRec = (t, mix, yAt = yLocal) => TK.rec(t.x, yAt(t.x, t.s), t.s, t.h || 9 + 7 * TM.hashXS(t.x, t.s, 9), t.mix || mix);
    // Impostors in square chunks (so the camera skips those behind it), the far pass in one mesh, and the records as a source.
    function plantTrees(near, far, recs, chunk = 256, name = 'Trees') {
      if (!recs.length) return null;
      const by = new Map();for (const r of recs) {const k = Math.floor(r.x / chunk) * 4096 + Math.floor(r.s / chunk);let a = by.get(k);if (!a) by.set(k, a = []);a.push(r);}
      for (const list of by.values()) TK.impostors(near, list, {cut: 'near', name: name + ' (impostors)'});
      if (far) TK.impostors(far, recs, {cut: 'far', name: name + ' (far)'});
      return TK.listSource(recs);
    }
    const allTrees = [], inHole = (x, s) => holes.some(h => x > h.x0 && x < h.x1 && s > h.s0 && s < h.s1);
    for (let i = 0; i < data.trees.length; i += 3) {
      const t = {x: data.trees[i], s: data.trees[i + 1], h: data.trees[i + 2]};if (inHole(t.x, t.s) || !offPath(t.x, t.s, .4)) continue;allTrees.push(t);
    }
    const yard = data.courtyard;
    if (yard) for (let i = 0; i < yard.trees.length; i += 3) allTrees.push({x: yard.trees[i], s: yard.trees[i + 1], h: yard.trees[i + 2]});
    // (every tree is in the near pass too, also those in the corners beyond 820 m: the far pass clips everything within 15 m, issue #64)
    treeField.addSource(plantTrees(geoNear, geoFar, allTrees.map(t => treeRec(t, 'city')), 256, 'Trees (old square)'));
    const bushes = [];for (let i = 0; i < data.bushes.length; i += 3) if (!inHole(data.bushes[i], data.bushes[i + 1]) && offPath(data.bushes[i], data.bushes[i + 1], .6 * data.bushes[i + 2])) bushes.push({x: data.bushes[i], s: data.bushes[i + 1], r: data.bushes[i + 2]});
    const bushGeo = TK.bushGeo, bushMat = TK.bushMat;
    {
      const inst = new T.InstancedMesh(bushGeo, bushMat, bushes.length), m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3();
      bushes.forEach((b, i) => {q.setFromAxisAngle(new T.Vector3(0, 1, 0), i * 1.7);m.compose(p.set(b.x, yLocal(b.x, b.s) - .1, b.s), q, s.set(b.r * .9, b.r * .75, b.r * .9));inst.setMatrixAt(i, m);});
      inst.castShadow = true;inst.receiveShadow = true;inst.customDepthMaterial = TK.depthMaterial;inst.name = 'Bushes';geoNear.add(inst);
    }
    const poleMat = lib.metal(0x3b3f42, .5), lamps = [];// street lamps (OSM highway=street_lamp); the poles are solid
    // Oslo's wire-hung lamps: OpenStreetMap maps them where they hang, over the street. A lamp inside a car street's carriageway
    // hangs from a span wire across the street (no pole, nothing solid): 148 of the old square's 389 lamps stood as poles in the
    // lanes, and a car hit one every 25 m in Vogts gate (issue #226). streetLamps: every lamp with its head's height (night lights).
    const streetLamps = [], HUNG = 6.4, wireMat = lib.metal(0x1d1f21, .6);
    const crossDir = (x, s) => {// the direction across the nearest car street at (x, s), and its half-width
      let best = null;for (const o of streets.near(x, s, [])) {const c = streets.chains[o.c];if (c && !c.path && (!best || Math.abs(o.y) < Math.abs(best.o.y))) best = {o, c};}
      if (!best) return null;const c = best.c, t = Math.max(0, Math.min(c.L - .01, best.o.t));let k = 0;while (k < c.p.length / 2 - 2 && c.cum[k + 1] < t) k++;
      const dx = c.p[k * 2 + 2] - c.p[k * 2], ds = c.p[k * 2 + 3] - c.p[k * 2 + 1], l = Math.hypot(dx, ds) || 1;return {nx: -ds / l, ns: dx / l, hw: (c.w || 6) / 2};
    };
    for (let i = 0; i < data.lamps.length; i += 2) {
      if (inHole(data.lamps[i], data.lamps[i + 1]) || !offPath(data.lamps[i], data.lamps[i + 1], .2)) continue;
      const x = data.lamps[i], s = data.lamps[i + 1], y = yLocal(x, s), across = streets.classAt(x, s) === streets.C.ROAD ? crossDir(x, s) : null;
      if (across) {
        streetLamps.push({x, s, h: HUNG + .05});
        const head = new T.Mesh(new T.CylinderGeometry(.25, .12, .25, 10), poleMat);head.position.set(x, y + HUNG, s);geoNear.add(head);
        const span = 2 * (across.hw + 4.5), wire = new T.Mesh(new T.CylinderGeometry(.012, .012, span, 4), wireMat);
        wire.position.set(x, y + HUNG + .45, s);wire.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(across.nx, 0, across.ns));geoNear.add(wire);
        const drop = new T.Mesh(new T.CylinderGeometry(.012, .012, .35, 4), wireMat);drop.position.set(x, y + HUNG + .29, s);geoNear.add(drop);
        continue;
      }
      lamps.push({x, s});streetLamps.push({x, s, h: 5.05});
      const pole = new T.Mesh(new T.CylinderGeometry(.05, .07, 5, 8), poleMat);pole.position.set(x, y + 2.5, s);pole.castShadow = true;geoNear.add(pole);
      const head = new T.Mesh(new T.CylinderGeometry(.25, .12, .25, 10), poleMat);head.position.set(x, y + 5, s);geoNear.add(head);
    }
    // The turvei's own lamps (every 30 m beside the band) and benches (issue #147): instanced poles and heads, the benches
    // merged into one mesh per material. Their solids are in obstacles().
    const pathLamps = [], pathBenches = [], lampHeads = [];// (lampHeads: glowing lamp materials, brighter at night)
    if (RP) {
      for (let i = 0; i < RP.lamps.length; i += 2) if (!inHole(RP.lamps[i], RP.lamps[i + 1])) pathLamps.push({x: RP.lamps[i], s: RP.lamps[i + 1]});
      for (let i = 0; i < RP.benches.length; i += 3) if (!inHole(RP.benches[i], RP.benches[i + 1])) pathBenches.push({x: RP.benches[i], s: RP.benches[i + 1], h: RP.benches[i + 2]});
      if (pathLamps.length) {
        const headMat = new T.MeshStandardMaterial({color: 0xf3ead2, emissive: 0xffe2a8, emissiveIntensity: .35, roughness: .4});lampHeads.push(headMat);
        const poleGeo = new T.CylinderGeometry(.05, .07, 4.6, 8), headGeo = new T.CylinderGeometry(.18, .1, .28, 10);poleGeo.translate(0, 2.3, 0);headGeo.translate(0, 4.68, 0);
        const poles = new T.InstancedMesh(poleGeo, poleMat, pathLamps.length), heads = new T.InstancedMesh(headGeo, headMat, pathLamps.length), m = new T.Matrix4();
        pathLamps.forEach((l, i) => {m.makeTranslation(l.x, yLocal(l.x, l.s) - .05, l.s);poles.setMatrixAt(i, m);heads.setMatrixAt(i, m);});
        poles.castShadow = true;poles.name = 'Akerselva turvei (lamp posts)';heads.name = 'Akerselva turvei (lamps)';
        for (const im of [poles, heads]) {im.instanceMatrix.needsUpdate = true;if (im.computeBoundingSphere) im.computeBoundingSphere();else im.frustumCulled = false;geoNear.add(im);}
      }
      if (pathBenches.length) {
        const g = new T.Group(), wood = lib.wood(0x7a5232, .7), iron = lib.metal(0x2c3033, .5);
        for (const b of pathBenches) {
          // (local frame: the bench faces heading h, toward (sin h, cos h); seat, back, two cast-iron ends)
          const y = yLocal(b.x, b.s), bench = new T.Group();bench.position.set(b.x, y, b.s);bench.rotation.y = b.h;g.add(bench);
          const put = (geo, mat, x, yy, z, rx = 0) => {const q = new T.Mesh(geo, mat);q.position.set(x, yy, z);q.rotation.x = rx;q.castShadow = q.receiveShadow = true;bench.add(q);};
          put(new T.BoxGeometry(1.7, .05, .42), wood, 0, .45, 0);put(new T.BoxGeometry(1.7, .3, .04), wood, 0, .72, -.24, -.18);
          for (const x of [-.72, .72]) {put(new T.BoxGeometry(.06, .45, .44), iron, x, .225, 0);put(new T.BoxGeometry(.06, .45, .05), iron, x, .65, -.22, -.18);}
        }
        g.name = 'Akerselva turvei (benches)';geoNear.add(g);// (merged with the rest of the near pass below)
      }
    }
    const hedgeObstacles = [];
    if (yard) {
      const hedgeMat = lib.leaves(0x3d5a26), wood = lib.wood(0x8a5a32, .6), red = lib.paint(0xc0392b, .4), yellow = lib.paint(0xe2b13c, .35), steelM = lib.metal(0x7d8589, .4);
      const put = (geo, mat, x, y, z, ry = 0) => {const m = new T.Mesh(geo, mat);m.position.set(x, y, z);m.rotation.y = ry;m.castShadow = m.receiveShadow = true;geoNear.add(m);return m;};
      for (const [x0, z0, x1, z1] of yard.hedges) {const len = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;put(new T.BoxGeometry(len, 1.0, .75), hedgeMat, cx, yLocal(cx, cz) + .5, cz, -Math.atan2(z1 - z0, x1 - x0));hedgeObstacles.push({a: [x0, z0], b: [x1, z1], w: .75});}
      if (yard.playground) {
        const ring = pairs(yard.playground.o), cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
        ring.forEach((a, i) => {const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);put(new T.BoxGeometry(len, .8, .6), hedgeMat, (a[0] + b[0]) / 2, yLocal((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + .4, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]));});
        const g = new T.Group();g.position.set(cx, yLocal(cx, cz), cz);g.rotation.y = Math.atan2(-yard.axis[1], yard.axis[0]);geoNear.add(g);
        const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {const m = new T.Mesh(geo, mat);m.position.set(x, y, z);m.rotation.set(rx, ry, rz);m.castShadow = m.receiveShadow = true;g.add(m);return m;};
        for (const [x, z] of [[-1.6, -.6], [-.6, -.6], [-1.6, .4], [-.6, .4]]) part(new T.BoxGeometry(.1, 2.2, .1), wood, x, 1.1, z);
        part(new T.BoxGeometry(1.1, .08, 1.1), wood, -1.1, 1.2, -.1);part(new T.ConeGeometry(.75, .7, 4), red, -1.1, 2.55, -.1, 0, Math.PI / 4);part(new T.BoxGeometry(.55, .05, 2.3), yellow, -1.1, .65, 1.45, -.5);
        for (const x of [1.0, 3.0]) {part(new T.CylinderGeometry(.05, .05, 2.3, 8), steelM, x, 1.1, -1.2, 0, 0, .18);part(new T.CylinderGeometry(.05, .05, 2.3, 8), steelM, x, 1.1, .2, 0, 0, -.18);}
        part(new T.CylinderGeometry(.05, .05, 2.2, 8), steelM, 2.0, 2.2, -.5, 0, 0, Math.PI / 2);
        for (const x of [1.6, 2.4]) {part(new T.BoxGeometry(.45, .04, .18), lib.paint(0x2b2b2b, .6), x, .45, -.5);part(new T.CylinderGeometry(.008, .008, 1.7, 4), steelM, x, 1.32, -.5);}
        for (const [w, d, x, z] of [[2.4, .15, 0, 2.4], [2.4, .15, 0, 4.6], [.15, 2.3, -1.2, 3.5], [.15, 2.3, 1.2, 3.5]]) part(new T.BoxGeometry(w, .3, d), wood, x, .15, z);
      }
      for (const [x, z, r] of yard.benches) {
        const b = new T.Group();b.position.set(x, yLocal(x, z), z);b.rotation.y = -r;geoNear.add(b);
        for (const dz of [-.18, 0, .18]) {const s = new T.Mesh(new T.BoxGeometry(1.6, .04, .12), wood);s.position.set(0, .45, dz);s.castShadow = true;b.add(s);}
        const back = new T.Mesh(new T.BoxGeometry(1.6, .35, .04), wood);back.position.set(0, .75, .3);back.rotation.x = -.15;b.add(back);
        for (const dx of [-.7, .7]) {const leg = new T.Mesh(new T.BoxGeometry(.06, .45, .5), steelM);leg.position.set(dx, .22, .05);b.add(leg);}
      }
    }
    lib.mergeStatic(geoNear, o => o.isInstancedMesh || o.name.startsWith('Terrain'));

    // ---------- District patches (issue #38: Gamle Oslo, Ensjø and the way there from Torshov) ----------
    // Each patch has ground tiles on its 8 m grid (near pass, with its own map painting or aerial photo) and a 16 m far ground,
    // buildings in 400 m tiles (near: Torshov's brick facades plus windows on plaster, glass bands on tall buildings and ribbed
    // metal on halls; far: one vertex-coloured mesh per 800 m), the mapped trees (near tiles; light far crowns within 1.1 km
    // of the camera) and the sea. Everything is in tiles that the camera and the shadow pass can skip.
    // District trees: the same tree library (impostors in 400 m tiles near, 800 m tiles far within FAR_TREE_REACH, full models
    // round the camera); villa districts get more birches and conifers.
    const PATCH_TILE = 400, FAR_TREE_REACH = 1100;
    const patchColors = {...colors, cemetery: '#56703a', rail: '#7a7266', sand: '#b3a07a', rock: '#8a8780', paved: '#9a968e', garden: '#6a7653'};
    const patchClass = {parking: 'asphalt', paved: 'asphalt', playground: 'sand', sand: 'sand', yard: 'gravel', rail: 'gravel', rock: 'gravel'};
    const patchRoadOrder = [...roadOrder, 'bridleway', 'primary_link', 'secondary_link', 'tertiary_link', 'motorway_link', 'motorway', 'rail'];
    function paintPatch(d, size, classes = false, opts = {}) {const g = paintPatchSteps(d, size, classes, opts);let r;while (!(r = g.next()).done);return r.value;}
    // The same painting in steps of a few milliseconds (the west's near tiles paint 1024² while you walk or drive, issue #219).
    // opts: grain (pixel noise, default on), wood (far paintings, issue #228: forest areas get alpha .95, so the far ground's snow
    // leaves them dark: GameLight's WL_FARGROUND).
    // grainScale: the noise's strength (a half-size painting has half: a full-size one seen from as far is averaged that much)
    // (issue #272: the canvas lives in the page's memory, willReadFrequently: its pixels are read back for the grain and the
    // class maps, and a read from a canvas on the graphics card stood the page still for up to 0.8 s; the grain in strips of
    // at most 256 K pixels, a few ms each, the same random numbers in the same order)
    function* paintPatchSteps(d, size, classes = false, {grain = true, wood = false, grainScale = 1} = {}) {
      const c = document.createElement('canvas');c.width = c.height = size;const ctx = c.getContext('2d', {willReadFrequently: true}), kx = size / (d.x1 - d.x0), ks = size / (d.s1 - d.s0), P = (x, s) => [(x - d.x0) * kx, (s - d.s0) * ks];
      const col = (kind, normal) => classes ? ({grass: '#010000', asphalt: '#020000', gravel: '#030000', sand: '#040000', none: '#050000'})[kind] : normal;
      ctx.fillStyle = col('grass', '#6c7559');ctx.fillRect(0, 0, size, size);
      const ring = (flat, color) => {ctx.fillStyle = color;ctx.beginPath();for (let i = 0; i < flat.length; i += 2) {const [x, y] = P(flat[i], flat[i + 1]);i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);}ctx.closePath();ctx.fill();};
      // An area of kind 'pavement' (round the tunnel hatch outside the 7-Eleven, game-underground.js) is painted and classed as pavement.
      d.areas.forEach((a, i) => ring(a.o, a.k === 'pavement' ? col('asphalt', slabs({p: a.o}) ? PAVE_SLABS : PAVE_ASPHALT) : col(patchClass[a.k] || 'grass', jitter(patchColors[a.k] || '#888', .14, i + 7919))));
      yield 'areas';
      // Footpaths, the streets' pavements over them, then the roads (as in paint()).
      const sorted = d.roads.slice().sort((a, b) => patchRoadOrder.indexOf(a.k) - patchRoadOrder.indexOf(b.k));
      const draw = r => {
        ctx.strokeStyle = col((isPath(r.k) && r.k !== 'cycleway') || r.k === 'rail' ? 'gravel' : 'asphalt', r.k === 'rail' ? '#6a6259' : r.k === 'tram' ? '#545556' : isPath(r.k) ? pathColour(r.k) : ROAD);ctx.lineWidth = r.w * kx;ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();for (let i = 0; i < r.p.length; i += 2) {const [x, y] = P(r.p[i], r.p[i + 1]);i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);}ctx.stroke();
      };
      sorted.filter(r => isPath(r.k)).forEach(draw);yield 'paths';paintStreets(ctx, d.roads, P, kx, classes);yield 'streets';sorted.filter(r => !isPath(r.k)).forEach(draw);yield 'roads';
      for (const s of d.sea) ring(s, col('grass', '#3e5d70'));
      for (const b of d.buildings) ring(b.ring.flat(), col('none', '#5a5652'));
      for (const l of d.landmarks) ring(l.ring, col('none', '#5a5652'));
      if (classes) return c;
      yield 'buildings';
      // the grain, in strips of 256 rows
      const strip = Math.max(16, Math.min(256, Math.floor(262144 / size)));
      if (grain) for (let y0 = 0; y0 < size; y0 += strip) {
        const h = Math.min(strip, size - y0), img = ctx.getImageData(0, y0, size, h), px = img.data;
        for (let i = 0; i < px.length; i += 4) {const n = (lib.rand() - .5) * 12 * grainScale;px[i] += n;px[i + 1] += n;px[i + 2] += n;}ctx.putImageData(img, 0, y0);yield 'grain';
      }
      yield* streetClassSteps(ctx, d.roads, P, kx, d.areas.filter(a => a.k === 'pavement').map(a => a.o));
      // (and the buildings .84: seen from far, a block's walls and shadows keep a share of the snow off it)
      if (wood) {ctx.globalCompositeOperation = 'destination-out';ctx.globalAlpha = .05;for (const a of d.areas) if (a.k === 'wood') ring(a.o, '#000');ctx.globalAlpha = .16;for (const b of d.buildings) ring(b.ring.flat(), '#000');ctx.globalAlpha = 1;ctx.globalCompositeOperation = 'source-over';}
      return c;
    }
    // Ground on a regular grid with normals from the height data itself, so neighbouring tiles light the same at their seams.
    // d.cuts: map polygons ([[x, s], ...]) where a modelled building draws its own ground (Construction City, issue #85): cells
    // wholly inside are left out, cells their outline crosses are drawn in 0.5 m pieces (near ground only) without the inside ones.
    // The near ground (res = the patch's own step) is the street surface (RoadSurface tiles, issue #112); the far ground is the
    // real ground, 0.5 m low.
    function patchGround(d, x0, s0, x1, s1, res, material, name, drop, skip) {
      const near = res === d.step, G = near ? RSW.grids.find(q => q.d === d) : null;
      const ni = Math.round((x1 - x0) / res), nj = Math.round((s1 - s0) / res);
      const pos = [], nor = [], uv = [], index = [], street = [];
      const hAt = near ? (x, s) => relLocal(x, s) : (x, s) => yNatural(x, s) - drop;
      const vertex = (x, s) => {
        const gx = (hAt(x + 2, s) - hAt(x - 2, s)) / 4, gs = (hAt(x, s + 2) - hAt(x, s - 2)) / 4, l = Math.hypot(gx, 1, gs);
        pos.push(x, hAt(x, s), s);nor.push(-gx / l, 1 / l, -gs / l);uv.push((x - d.x0) / (d.x1 - d.x0), 1 - (s - d.s0) / (d.s1 - d.s0));street.push(0, 99, 99, 0);return pos.length / 3 - 1;
      };
      if (!near) for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) vertex(x0 + i * res, s0 + j * res);
      const cuts = (d.cuts || []).map(p => ({p, x0: Math.min(...p.map(q => q[0])), x1: Math.max(...p.map(q => q[0])), s0: Math.min(...p.map(q => q[1])), s1: Math.max(...p.map(q => q[1]))}));
      const inCut = (c, x, s) => {let r = false;for (let i = 0, k = c.p.length - 1; i < c.p.length; k = i++) {const a = c.p[i], b = c.p[k];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};
      // 0 drawn normally, 1 left out (the old square draws it, or wholly inside a cut), 2 drawn in 0.5 m pieces (a cut's outline crosses it)
      const state = (i, j) => {
        const cx = x0 + i * res, cs = s0 + j * res;
        if (cx >= -skip - 1e-6 && cx + res <= skip + 1e-6 && cs >= -skip - 1e-6 && cs + res <= skip + 1e-6) return 1;// the old square draws this cell
        const hit = cuts.filter(q => q.x1 > cx && q.x0 < cx + res && q.s1 > cs && q.s0 < cs + res);if (!hit.length) return 0;
        const corners = [[cx, cs], [cx + res, cs], [cx, cs + res], [cx + res, cs + res]], inAny = (x, s) => hit.some(q => inCut(q, x, s));
        const whole = corners.every(([x, s]) => inAny(x, s)) && !hit.some(q => q.p.some(([x, s]) => x > cx && x < cx + res && s > cs && s < cs + res));
        if (whole) return 1;
        if (corners.some(([x, s]) => inAny(x, s)) || hit.some(q => q.p.some(([x, s]) => x > cx && x < cx + res && s > cs && s < cs + res)) || inAny(cx + res / 2, cs + res / 2)) return res > 8 ? 0 : 2;// the far ground keeps the cell
        return 0;
      };
      const pieces = [];
      if (near) {
        const gi = Math.round((x0 - d.x0) / res), gj = Math.round((s0 - d.s0) / res);
        // Cells wholly inside a building's outline are never seen (the walls reach below the ground): left out of the mesh.
        // (the ground you stand on is unchanged; Kiwi Storgata's shop, Rathkes gate 1C's model and the other buildings with
        // their own insides are cut out of the outlines before this.)
        const owner = new Int32Array((ni + 1) * (nj + 1)).fill(-1), hasCorner = new Uint8Array(ni * nj);
        d.buildings.forEach((bd, id) => {
          const ring = bd.ring;if (!ring || ring.length < 3) return;
          let bx0 = Infinity, bx1 = -Infinity, bs0 = Infinity, bs1 = -Infinity;for (const q of ring) {bx0 = Math.min(bx0, q[0]);bx1 = Math.max(bx1, q[0]);bs0 = Math.min(bs0, q[1]);bs1 = Math.max(bs1, q[1]);}
          if (bx1 < x0 || bx0 > x0 + ni * res || bs1 < s0 || bs0 > s0 + nj * res) return;
          for (const q of ring) {const ci = Math.floor((q[0] - x0) / res), cj = Math.floor((q[1] - s0) / res);if (ci >= 0 && cj >= 0 && ci < ni && cj < nj) hasCorner[cj * ni + ci] = 1;}
          for (let j = Math.max(0, Math.ceil((bs0 - s0) / res)); j <= Math.min(nj, Math.floor((bs1 - s0) / res)); j++) for (let i = Math.max(0, Math.ceil((bx0 - x0) / res)); i <= Math.min(ni, Math.floor((bx1 - x0) / res)); i++)
            if (owner[j * (ni + 1) + i] < 0 && insideRing([x0 + i * res, s0 + j * res], ring)) owner[j * (ni + 1) + i] = id;
        });
        const hidden = (i, j) => {const o = owner[j * (ni + 1) + i];return o >= 0 && !hasCorner[j * ni + i] && owner[j * (ni + 1) + i + 1] === o && owner[(j + 1) * (ni + 1) + i] === o && owner[(j + 1) * (ni + 1) + i + 1] === o;};
        const t = streets.tile(G, gi, gj, gi + ni, gj + nj, (i, j) => {const st = state(i - gi, j - gj);if (st === 2) pieces.push([i - gi, j - gj]);return st !== 0 || hidden(i - gi, j - gj);});
        for (let k = 0; k < t.pos.length / 3; k++) {pos.push(t.pos[k * 3], t.pos[k * 3 + 1], t.pos[k * 3 + 2]);nor.push(t.nor[k * 3], t.nor[k * 3 + 1], t.nor[k * 3 + 2]);uv.push((t.pos[k * 3] - d.x0) / (d.x1 - d.x0), 1 - (t.pos[k * 3 + 2] - d.s0) / (d.s1 - d.s0));for (let q = 0; q < 4; q++) street.push(t.street[k * 4 + q]);}
        for (let k = 0; k < t.index.length; k++) index.push(t.index[k]);
      } else for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {if (state(i, j) === 1) continue;const a = j * (ni + 1) + i, b = a + 1, c = a + ni + 1, e = c + 1;index.push(a, c, b, b, c, e);}
      for (const [i, j] of pieces) {
        const cx = x0 + i * res, cs = s0 + j * res, hit = cuts.filter(q => q.x1 > cx && q.x0 < cx + res && q.s1 > cs && q.s0 < cs + res), inAny = (x, s) => hit.some(q => inCut(q, x, s));
        const n = Math.round(res / .5), st = res / n, ids = [];
        for (let q = 0; q <= n; q++) for (let p = 0; p <= n; p++) ids.push(vertex(cx + p * st, cs + q * st));
        for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) {
          if (inAny(cx + (p + .5) * st, cs + (q + .5) * st)) continue;
          const A = ids[q * (n + 1) + p], B2 = A + 1, C2 = A + n + 1, E = C2 + 1;index.push(A, C2, B2, B2, C2, E);
        }
      }
      if (!index.length) return null;
      if (near) return streetMesh({pos: new Float32Array(pos), nor: new Float32Array(nor), street: new Float32Array(street), index: pos.length / 3 > 65535 ? new Uint32Array(index) : new Uint16Array(index)}, material, name, (x, s) => [(x - d.x0) / (d.x1 - d.x0), 1 - (s - d.s0) / (d.s1 - d.s0)]);
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(index);g.computeBoundingSphere();
      const m = new T.Mesh(g, material);m.receiveShadow = true;m.name = name;m.userData.noMerge = true;m.userData.grid = {x0, s0, step: res, nx: ni + 1, ns: nj + 1, ownNormals: true};return still(m);
    }
    const patchMats = {water: new T.MeshStandardMaterial({color: 0x3e5d70, roughness: .15, metalness: .2, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2})};// always in front of the sea-level ground under it
    patchMats.water.userData.noSnow = true;// (issue #191: water takes no snow)
    const groundTex = canvas => {const tex = new T.CanvasTexture(canvas);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;return tex;};
    const groundMat = tex => ({tex, mat: new T.MeshStandardMaterial({map: tex, color: 0xa6a6a6, roughness: .97, metalness: 0, envMapIntensity: .35})});
    const groundOf = canvas => groundMat(groundTex(canvas));
    // (a painting made when it is first drawn, not at the start: TexMemory.lazyCanvas)
    const groundLazy = (size, make) => groundMat(TXM.lazyCanvas(T, size, size, make, tex => {tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;}));
    // A patch's near painting (issue #242): at full size (nearSize, up to 4096²: 85 MB on the graphics card) only while you are
    // near the patch (TXM.sharp: within 600 m, back to half size beyond 900 m), painted then in steps of a few ms
    // (paintJobs, run in update); the half-size one (lowSize) and the far painting are painted when they are first drawn (a
    // patch you never see is never painted) and then kept on the graphics card only. The random numbers the paintings used at
    // the start are skipped, so everything made after them is as before.
    const TXM = W.TexMemory, paintJobs = TXM && lib.skipRand ? TXM.Runner(() => performance.now()) : null;
    const patches = districts.map(d => {
      const P = {d, farTrees: [], nearImagery: 'none'}, W = d.x1 - d.x0, H = d.s1 - d.s0;
      P.nearSize = Math.min(4096, 2 ** Math.ceil(Math.log2(Math.max(W, H) / .8)));P.farSize = Math.min(2048, P.nearSize / 2);
      P.lowSize = paintJobs ? TXM.halfSize(P.nearSize) : P.nearSize;P.sharpTex = null;P.want = false;P.job = null;P.photo = false;
      P.lowPaint = () => paintPatch(d, P.lowSize, false, {grainScale: P.lowSize / P.nearSize});
      if (paintJobs) {
        const lowSize = P.lowSize, farSize = P.farSize;
        P.near = groundLazy(lowSize, P.lowPaint);lib.skipRand(P.nearSize * P.nearSize);
        P.far = groundLazy(farSize, () => paintPatch(d, farSize, false, {wood: true}));lib.skipRand(farSize * farSize);
      } else {P.near = groundOf(paintPatch(d, P.nearSize));P.far = groundOf(paintPatch(d, P.farSize, false, {wood: true}));}
      P.low = P.near.tex;city.ground(P.near.mat);P.far.mat.userData.farGround = true;
      // The near ground tiles are cut from the street surface when the camera first comes near (update), not all at the start.
      for (let tx = d.x0; tx < d.x1 - 1e-6; tx += PATCH_TILE) for (let ts = d.s0; ts < d.s1 - 1e-6; ts += PATCH_TILE) {
        const x1 = Math.min(d.x1, tx + PATCH_TILE), s1 = Math.min(d.s1, ts + PATCH_TILE);
        groundTiles.push({x0: tx, s0: ts, x1, s1, parent: geoNear, done: false, build: () => patchGround(d, tx, ts, x1, s1, d.step, P.near.mat, 'Terrain (district near)', 0, PLAY_HALF)});
      }
      const fm = patchGround(d, d.x0, d.s0, d.x1, d.s1, 16, P.far.mat, 'Terrain (district far)', .5, FAR_EXT);if (fm) geoFar.add(fm);
      const classSize = Math.min(2048, P.nearSize / 2), cls = paintPatch(d, classSize, true).getContext('2d').getImageData(0, 0, classSize, classSize).data;
      P.classSize = classSize;P.classes = new Uint8Array(classSize * classSize);for (let i = 0; i < P.classes.length; i++) P.classes[i] = cls[i * 4];
      // Buildings.
      const nearTiles = new Map(), farTiles = new Map(), tilesX = d.raw.tiles.nx;
      const nearSet = t => {if (!nearTiles.has(t)) nearTiles.set(t, cityBuilder());return nearTiles.get(t);};
      const farSet = t => {const k = `${Math.floor((t % tilesX) / 2)},${Math.floor(Math.floor(t / tilesX) / 2)}`;if (!farTiles.has(k)) farTiles.set(k, builder());return farTiles.get(k);};
      const STYLE_KIND = {brick: 'apartments', shed: 'shed', industrial: 'industrial', modern: '', plaster: '', house: 'house'};
      d.buildings.forEach((b, i) => {
        const ring = b.ring;if (ring.length < 3 || b.gone) return;
        let cx = 0, cs = 0;for (const p of ring) {cx += p[0];cs += p[1];}cx /= ring.length;cs /= ring.length;const gm = lowestAlong(ring);
        const g0 = ground + naturalLocal(cx, cs), bottom = ground + Math.min(gm, b.gm ?? Infinity) - .6,// the roof keeps the real ground's height (models such as Rathkes gate 1 match it)
          top = g0 + b.h, set = nearSet(b.tile), f = farSet(b.tile);
        Object.assign(b, {cx, cs, base: g0, bottom, top});
        const tags = looks.byId(b.id) || {}, num = parseInt(String(b.id).slice(1), 10) || i + 1;
        let look = CT.classify({style: b.style, kind: tags.kind || STYLE_KIND[b.style] || '', h: b.h, x: cx, s: cs, colour: tags.colour, roofColour: tags.roofColour, roofShape: tags.roofShape,
          material: tags.material, year: tags.year, heritage: tags.heritage, architect: tags.architect, seed: num});
        // A shop modelled in this building (Kiwi Storgata, game-shops.js) gets no painted shop fronts; facadeFill draws the wall above it.
        if (keepBrick.has(b.id)) look = {...look, shops: false};
        b.look = look.cls;lookCount[look.cls] = (lookCount[look.cls] || 0) + 1;
        const tint = new T.Color(look.tint), seed = hashSeed(num);b.city = {look, tint, seed};
        const cut = b.passages ? {list: b.passages, y: b.passTop = passTopOf(b, top)} : null;
        cityWalls(set, ring, look, bottom, g0, top, tint, seed, cut);cityRoof(set, ring, b.hip, top, look, seed);
        farBuilding(f, ring, b.style === 'house' ? b.hip : null, look, bottom, top, tint, cut);// villas keep their roofs far away (seen from Grefsenkollen, issue #189)
      });
      for (const set of nearTiles.values()) {const m = add(geoNear, finish(set), cityMat);if (m) {m.name = 'Buildings (district tile)';m.userData.noMerge = true;still(m);}}
      for (const set of farTiles.values()) {const m = add(geoFar, finish(set), farMat, false);if (m) {m.name = 'Buildings (district far)';still(m);}}
      nearTiles.clear();farTiles.clear();
      // Trees: impostors in the near pass (400 m tiles), in the far pass 800 m tiles shown only within FAR_TREE_REACH of the camera.
      const mix = /grefsen|holmenkoll|kjels|nordberg|tåsen|taasen|vinderen|slemdal|sogn|villa/i.test(d.name || '') ? 'villa' : 'city';
      const recs = d.trees.map(t => treeRec(t, mix)), farTreeTiles = new Map();
      treeField.addSource(plantTrees(geoNear, null, recs, PATCH_TILE, 'Trees (district)'));
      for (const r of recs) {const fk = `${Math.floor((r.x - d.x0) / (2 * PATCH_TILE))},${Math.floor((r.s - d.s0) / (2 * PATCH_TILE))}`;if (!farTreeTiles.has(fk)) farTreeTiles.set(fk, []);farTreeTiles.get(fk).push(r);}
      for (const [k, list] of farTreeTiles) {
        const g = new T.Group(), [i, j] = k.split(',').map(Number);g.name = 'Trees (district far)';geoFar.add(g);TK.impostors(g, list, {cut: 'far', name: 'Trees (district far)'});
        P.farTrees.push({group: g, x: d.x0 + (i + .5) * 2 * PATCH_TILE, s: d.s0 + (j + .5) * 2 * PATCH_TILE});
      }
      // Sea: a water surface 25 cm above sea level where the terrain model is at sea level (Bjørvika).
      for (const flatRing of d.sea) {
        const shape = new T.Shape(pairs(flatRing).map(([x, s]) => new T.Vector2(x, -s))), geo = new T.ShapeGeometry(shape);geo.rotateX(-Math.PI / 2);
        for (const [parent, nm] of [[geoNear, 'Sea (near)'], [geoFar, 'Sea (far)']]) {const m = new T.Mesh(geo, parent === geoFar ? farWaterMat : patchMats.water);m.position.y = ground + d.seaRel + .25;m.receiveShadow = parent === geoNear;m.name = nm;m.userData.noMerge = true;parent.add(m);}
      }
      // Footsteps, traffic sound and greenery look-ups.
      P.traffic = new Map();
      for (const r of d.roads) {
        const w = {residential: .35, tertiary: .7, secondary: 1, primary: 1.4, trunk: 2, trunk_link: 1.2, motorway: 2.2, primary_link: 1, secondary_link: .8}[r.k];if (!w) continue;
        for (let i = 2; i < r.p.length; i += 2) {const a = [r.p[i - 2], r.p[i - 1]], b = [r.p[i], r.p[i + 1]], k = `${Math.floor((a[0] + b[0]) / 200)},${Math.floor((a[1] + b[1]) / 200)}`;if (!P.traffic.has(k)) P.traffic.set(k, []);P.traffic.get(k).push({a, b, w});}
      }
      P.green = new Map();for (const t of d.trees) {const k = `${Math.floor(t.x / 40)},${Math.floor(t.s / 40)}`;P.green.set(k, (P.green.get(k) || 0) + 1);}
      return P;
    });
    const patchAt = (x, s) => patches.find(P => DZ.covers(P.d, x, s));
    // The west of Oslo (issue #192): built tile by tile round the player by west-world.js, with the same paintings, facades,
    // trees and street surface as the district patches.
    if (westTer) {
      westWorld = W.WestWorld.create({T, W: WEST, CT, city, ground, terrain: westTer, natural: naturalLocal, globalHeight: streetsHeight, globalCovers, globalSets: RSW.sets, RoadSurface: W.RoadSurface,
        slabsAt: (x, s) => ['lokka', 'toyen', 'gronland', 'kampen', 'bjorvika', 'frogner'].includes(CT.zoneAt(x, s)),
        geoNear, geoFar, horizonMat, paint: paintPatch, paintSteps: paintPatchSteps, streetMesh, builder, cityBuilder, finish, add, still, cityWalls, cityRoof, farBuilding, cityMat, farMat, hashSeed, toWorld, toLocal, RoadBridges: W.RoadBridges, facadeFills,
        plantTrees: (near, far, list, yAt, chunk) => plantTrees(near, far, list.map(t => treeRec(t, 'city', yAt)), chunk, 'Trees (west)'), treeField,
        waterMat: patchMats.water, farWaterMat, fence: (edges, parent, yAt, wet) => fenceAlong(edges, parent, yAt, wet),
        landmarks: W.WestLandmarks ? (A, list) => W.WestLandmarks.build({T, lib, ground, height: (x, s) => relLocal(x, s), toWorld, city, CT}, list) : null});
    }
    // Aerial imagery for a patch: tiles are drawn straight into its ground canvas (a mosaic of a whole patch would be too big).
    function patchImagery(P, target, zoom, token) {
      const d = P.d, ctx = target.getContext('2d'), kx = target.width / (d.x1 - d.x0), ks = target.height / (d.s1 - d.s0);
      const lat0 = data.origin.lat, lon0 = data.origin.lon, lonOf = x => lon0 + x / KX, latOf = s => lat0 - s / 111320;
      const x0 = Math.floor(lonToX(lonOf(d.x0), zoom)), x1 = Math.floor(lonToX(lonOf(d.x1), zoom)), y0 = Math.floor(latToY(latOf(d.s0), zoom)), y1 = Math.floor(latToY(latOf(d.s1), zoom));
      const tmp = document.createElement('canvas');tmp.width = tmp.height = 256;const t = tmp.getContext('2d', {willReadFrequently: true}), lut = new Uint8ClampedArray(256);for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(i / 255, .58);
      const queue = [];for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) queue.push([i, j]);
      let pending = queue.length, active = 0, loaded = 0, failed = 0;
      return new Promise(resolve => {
        const done = ok => {ok ? loaded++ : failed++;active--;if (--pending === 0) resolve({loaded, failed});else next();};
        const next = () => {
          while (active < 8 && queue.length) {
            const [i, j] = queue.shift(), img = new Image();active++;img.crossOrigin = 'anonymous';img.referrerPolicy = 'no-referrer';
            img.onload = () => {
              if (token !== imageryToken) return done(false);
              t.drawImage(img, 0, 0);const px = t.getImageData(0, 0, 256, 256), v = px.data;for (let q = 0; q < v.length; q += 4) {v[q] = lut[v[q]];v[q + 1] = lut[v[q + 1]];v[q + 2] = lut[v[q + 2]];}t.putImageData(px, 0, 0);
              const wx = (xToLon(i, zoom) - lon0) * KX, ex = (xToLon(i + 1, zoom) - lon0) * KX, ns = -(yToLat(j, zoom) - lat0) * 111320, ss = -(yToLat(j + 1, zoom) - lat0) * 111320;
              ctx.drawImage(tmp, (wx - d.x0) * kx - .5, (ns - d.s0) * ks - .5, (ex - wx) * kx + 1, (ss - ns) * ks + 1);done(true);
            };
            img.onerror = () => done(false);img.src = tileUrl(zoom, i, j);
          }
        };
        if (!pending) resolve({loaded, failed});else next();
      });
    }
    // Roofs lean in the photo: cover the lean zones with the map painting (as maskLean does for the old square).
    function patchLean(P, target, base) {
      const d = P.d, size = target.width, kx = size / (d.x1 - d.x0), ks = size / (d.s1 - d.s0), lean = data.imageryLean || [0, 0];
      const mask = document.createElement('canvas');mask.width = mask.height = size;const m = mask.getContext('2d');m.fillStyle = '#000';
      const poly = pts => {m.beginPath();pts.forEach((p, i) => {const u = (p[0] - d.x0) * kx, v = (p[1] - d.s0) * ks;i ? m.lineTo(u, v) : m.moveTo(u, v);});m.closePath();m.fill();};
      const sweep = (ring, h) => {const dx = lean[0] * h, dz = lean[1] * h;poly(ring);poly(ring.map(p => [p[0] + dx, p[1] + dz]));ring.forEach((a, i) => {const b = ring[(i + 1) % ring.length];poly([a, b, [b[0] + dx, b[1] + dz], [a[0] + dx, a[1] + dz]]);});};
      for (const b of d.buildings) sweep(b.ring, b.h + 1.5);
      for (const l of d.landmarks) sweep(pairs(l.ring), (l.top || l.fly || 20) * .7);
      const fill = document.createElement('canvas');fill.width = fill.height = size;const f = fill.getContext('2d');f.drawImage(base, 0, 0);f.globalCompositeOperation = 'destination-in';f.filter = 'blur(2px)';f.drawImage(mask, 0, 0);
      target.getContext('2d').drawImage(fill, 0, 0);
    }
    // The photo goes into the patch's near painting as it is now (full size when you are near): the map is painted again under it
    // (where a tile does not load), then the photo, the roofs' lean and the streets over it.
    async function loadPatchImagery(P, token) {
      const tex = P.near.tex, d = P.d, size = tex === P.low ? P.lowSize : P.nearSize, base = paintPatch(d, size, false, {grainScale: size / P.nearSize}), img = copyOf(base);
      const r = await patchImagery(P, img, 17, token);
      if (token !== imageryToken || r.loaded <= r.failed || P.near.tex !== tex) return false;
      const kx = size / (d.x1 - d.x0), ks = size / (d.s1 - d.s0);
      patchLean(P, img, base);overlayStreets(img, d.roads, (x, s) => [(x - d.x0) * kx, (s - d.s0) * ks], kx);fillShadows(img, base);
      tex.image = img;tex.needsUpdate = true;TXP(tex, null);P.photo = true;return true;// (a photo cannot be painted again: kept)
    }
    function patchesImagery(on, token) {
      for (const P of patches) {
        if (!on) {
          // (the photo goes: a full-size painting is given back, and painted again from the map by update; a half-size one now)
          if (P.photo) {if (P.sharpTex) unsharpen(P);else {P.low.image = P.lowPaint();P.low.needsUpdate = true;TXP(P.low, P.lowPaint);}P.photo = false;}
          P.nearImagery = 'none';continue;
        }
        P.nearImagery = 'wanted';// (the far ground stays drawn, issue #228)
      }
    }
    // Full size near the patch, half size far from it (see TXM.sharp above).
    function unsharpen(P) {
      if (P.job) {paintJobs.cancel(P.job);P.job = null;}
      if (!P.sharpTex) return;
      P.near.mat.map = P.near.tex = P.low;P.sharpTex.dispose();P.sharpTex = null;
      if (P.photo) {P.photo = false;if (imageryState === 'on') P.nearImagery = 'wanted';}
    }
    // (the painter is made out here: one made inside sharpen's callback kept the finished painting job, and with it the
    // 4096² canvas, 64 MB, alive for as long as the texture lived, issue #272)
    const repaintOf = (d, size) => () => paintPatch(d, size);
    function sharpen(P, dist) {
      if (!paintJobs || P.lowSize >= P.nearSize) return;
      P.want = TXM.sharp(P.want, dist);
      if (!P.want) {unsharpen(P);return;}
      if (P.sharpTex || P.job) return;
      const job = P.job = paintPatchSteps(P.d, P.nearSize);
      paintJobs.add(job, canvas => {
        if (P.job !== job) return;P.job = null;
        const tex = groundTex(canvas);TXP(tex, repaintOf(P.d, P.nearSize));P.sharpTex = P.near.tex = P.near.mat.map = tex;if (renderer && renderer.initTexture) renderer.initTexture(tex);// (sent to the graphics card now, so the canvas can go)
        if (P.photo || imageryState === 'on') {P.photo = false;P.nearImagery = 'wanted';}// (the photo again, into the full-size painting)
      });
    }
    // Near imagery for a patch loads when the camera first comes within 700 m of it (a few hundred tiles at zoom 17).
    function update(camera) {
      const l = toLocal(camera.x, camera.z);
      treeField.update(camera);
      // Ground: the tiles round the camera at once, then the nearest missing one within GROUND_REACH, one a frame.
      buildGround(l.x, l.s, 60);
      if (westWorld) {const above = camera.y - yLocal(l.x, l.s);westHigh = W.WestWorld.highNow(westHigh, above, camera.y - ground);westWorld.update(l.x, l.s, above > 40, westHigh);}
      // (a tile that can be built in steps, the old square's ring, is built a few ms a frame, issue #272: one stood still 1.2 s)
      if (groundJob && (groundJob.t.done || groundStep(groundJob))) groundJob = null;
      else if (!groundJob) {let best = null, bd = GROUND_REACH;for (const t of groundTiles) if (!t.done) {const dd = tileDist(t, l.x, l.s);if (dd < bd) {bd = dd;best = t;}}if (best) {if (best.steps) {groundJob = {t: best, g: best.steps()};if (groundStep(groundJob)) groundJob = null;} else buildGroundTile(best);}}
      if (!patches.length) return;
      for (const P of patches) {
        const d = P.d, dist = Math.hypot(l.x - Math.max(d.x0, Math.min(d.x1, l.x)), l.s - Math.max(d.s0, Math.min(d.s1, l.s)));
        sharpen(P, dist);
        if (P.nearImagery === 'wanted' && imageryState === 'on' && dist < 700 && !P.job) {P.nearImagery = 'loading';const token = imageryToken;loadPatchImagery(P, token).then(ok => {if (token === imageryToken && P.nearImagery === 'loading') P.nearImagery = ok ? 'on' : 'failed';});}
        for (const t of P.farTrees) t.group.visible = Math.hypot(l.x - t.x, l.s - t.s) < FAR_TREE_REACH;
      }
      if (paintJobs && paintJobs.busy) paintJobs.step(4);// (a full-size near painting, a few ms a frame)
    }

    // ---------- Sky and hills ----------
    const sunDirection = new T.Vector3(0, 1, 0);
    const sky = new T.Mesh(new T.SphereGeometry(20000, 48, 24), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: {sun: {value: sunDirection}, overcast: {value: 0},
        // Real light (issue #190): night = the weight of the twilight / night sky; hor / zen its colours; cloudLit the clouds lit
        // from below by the city; dusk the glow toward the sun around sunset (lowSun: on the day sky too); stars; the moon.
        night: {value: 0}, hor: {value: new T.Color(0, 0, 0)}, zen: {value: new T.Color(0, 0, 0)}, cloudLit: {value: new T.Color(0, 0, 0)}, dusk: {value: new T.Color(0, 0, 0)},
        lowSun: {value: 0}, stars: {value: 0}, moon: {value: new T.Vector3(0, -1, 0)}, moonOn: {value: 0}},
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 sun; uniform float overcast; varying vec3 vDir;
        uniform float night; uniform vec3 hor; uniform vec3 zen; uniform vec3 cloudLit; uniform vec3 dusk; uniform float lowSun; uniform float stars; uniform vec3 moon; uniform float moonOn;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){float v=0.0,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.03;a*=.5;}return v;}
        void main(){vec3 d=normalize(vDir);float up=clamp(d.y,0.0,1.0);vec3 col=mix(vec3(.70,.80,.89),vec3(.22,.42,.78),pow(up,.55));
          float s=max(dot(d,normalize(sun)),0.0);col+=(vec3(1.0,.9,.7)*pow(s,700.0)*6.0+vec3(1.0,.85,.6)*pow(s,12.0)*.25)*(1.0-overcast);
          // Real weather (issue #23): more and greyer clouds with the cloud cover; fully overcast the sky is a flat grey.
          float c=0.0,cf=.5;
          if(d.y>0.0){vec2 uv=d.xz/(d.y+.12)*1.6;c=smoothstep(.5-.42*overcast,.78-.3*overcast,fbm(uv+vec2(3.1,1.7)));cf=fbm(uv*3.0);col=mix(col,mix(vec3(1.0),vec3(.62,.65,.69),overcast)*(.92+.08*cf),c*.85*smoothstep(0.0,.18,d.y));}
          col=mix(col,vec3(.60,.63,.67),overcast*overcast*.7);
          if(d.y<0.0) col=mix(vec3(.70,.80,.89)*.92,vec3(.58,.61,.64),overcast);
          // Real light (issue #190): the low sun's glow, twilight and night (with real light off all of this is 0: the day as before).
          if(lowSun>0.0||night>0.0){
            vec2 sh=normalize(sun.xz+vec2(1e-4));float az=max(dot(normalize(d.xz+vec2(1e-4)),sh),0.0);
            vec3 warm=dusk*pow(az,3.0)*exp(-abs(d.y)*5.0);col+=warm*lowSun*(1.0-.7*overcast);
            vec3 nc=mix(hor,zen,pow(up,.5))+warm*(1.0-.8*overcast);
            if(d.y>0.0) nc=mix(nc,cloudLit*(.8+.4*cf),c*.9*smoothstep(0.0,.18,d.y));
            nc=mix(nc,cloudLit*(.9+.2*cf),overcast*overcast*.85);
            // Issue #189 (the owner's photo from Grefsenkollen): under a cloud cover the clouds low over the horizon lie beyond the
            // city's glow, a darker band, with the far towns' glow in the haze just above the land.
            {float ov2=overcast*overcast;nc=mix(nc,mix(hor,cloudLit,.38),ov2*(1.0-smoothstep(.012,.11,d.y))*.75);nc+=cloudLit*.5*ov2*exp(-max(d.y,0.0)*80.0)*smoothstep(-.03,.0,d.y);}
            if(stars>0.0&&d.y>0.0){vec3 sp=d*380.0,cell=floor(sp);float hs=fract(sin(dot(cell,vec3(12.9898,78.233,37.719)))*43758.5453);
              if(hs>.9962){float dd=length(sp-cell-.5);nc+=vec3(.9,.95,1.0)*smoothstep(.55,.0,dd)*(.3+(hs-.9962)/.0038)*1.6*stars*smoothstep(.0,.2,d.y)*(1.0-c);}}
            if(moonOn>0.0){
              float md=dot(d,moon),r=.0085;
              vec3 t=normalize(cross(moon,vec3(0.0,1.0,0.0))+vec3(1e-4,0.0,0.0)),b=cross(t,moon);vec3 o3=d-moon*md;vec2 o=vec2(dot(o3,t),dot(o3,b))/r;float oo=dot(o,o);
              float veil=(1.0-.75*c)*(1.0-.88*overcast);
              if(md>0.0&&oo<1.0){vec3 mn=o.x*t+o.y*b-sqrt(1.0-oo)*moon;float lit=smoothstep(-.06,.06,dot(mn,normalize(sun)));float mare=.82+.18*n(o*2.3+4.0);nc=mix(nc,vec3(1.0,.96,.88)*1.5*mare*(.04+.96*lit),smoothstep(1.0,.86,oo)*veil);}
              nc+=vec3(.55,.6,.7)*(pow(max(md,0.0),2500.0)*.25+pow(max(md,0.0),220.0)*.05)*moonOn*veil;
            }
            if(d.y<0.0) nc=mix(hor,cloudLit,overcast*overcast*.85);
            col=mix(col,nc,night);
          }
          gl_FragColor=vec4(col,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    sky.frustumCulled = false;far.add(sky);
    let hills = null;
    const hillList = [[30, 3200, 280, 25], [55, 6500, 260, 30], [305, 6200, 360, 25], [335, 5000, 300, 22], [150, 3600, 90, 30], [180, 9000, 180, 40], [250, 12000, 150, 50], [95, 9000, 190, 40]];
    {
      const segments = 360, rows = 6, pos = [], index = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= segments; i++) {
        const bearing = i / segments * 360, t = j / rows, r = bearing * Math.PI / 180, dx = Math.sin(r), dz = -Math.cos(r);let height = 18 + 40 * Math.sin(bearing * .07) * Math.sin(bearing * .19);
        // The ring starts at least 400 m beyond the ground data in that direction (the district patches reach 4 km south),
        // rising from the apron's own height there.
        let reach = 0;while (reach < 9000 && regions.some(g => dx * reach >= g.x0 && dx * reach <= g.x1 && dz * reach >= g.s0 && dz * reach <= g.s1)) reach += 25;
        if (FL) while (reach < 40000 && W.FarLand.covers(FL, dx * reach, dz * reach)) reach += 25;// (beyond the real far land, issue #189)
        const start = Math.max(2600, reach + 400), distance = start + t * 9000, rise = Math.min(1, t * 2.4), base = apronY(dx * start, dz * start) - 1;
        for (const [b, dist, hgt, wid] of hillList) {const d = Math.min(Math.abs(bearing - b), 360 - Math.abs(bearing - b)), w = Math.exp(-(d * d) / (2 * wid * wid));height += hgt * w * Math.max(0, 1 - Math.abs(distance - dist) / (dist * .9));}
        height *= rise;pos.push(dx * distance, (FL ? base + Math.max(0, height) * 1.4 : base + (ground - 8 - base) * rise + height), dz * distance);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < segments; i++) {const a = j * (segments + 1) + i, b = a + segments + 1;index.push(a, b, a + 1, a + 1, b, b + 1);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setIndex(index);g.computeVertexNormals();
      hills = new T.Mesh(g, new T.MeshStandardMaterial({color: 0x3f5236, roughness: 1, side: T.DoubleSide}));hills.name = 'Hills';geoFar.add(hills);
    }
    const farSun = new T.DirectionalLight(0xfff1dc, 2.4), farSky = new T.HemisphereLight(0xcfe0ee, 0x5a5a4a, 1.3);far.add(farSun, farSky);
    function setSun(direction) {sunDirection.copy(direction).normalize();farSun.position.copy(sunDirection).multiplyScalar(1000);}
    function setOvercast(v) {sky.material.uniforms.overcast.value = Math.max(0, Math.min(1, v));}// 0 clear … 1 fully overcast (real weather)
    // Real light (issue #190): the sky's night, twilight and moon, and the far pass's own sun and sky light (sun = the light's
    // direction: the sun by day, the moon or a high soft light at night; sky.sun stays the true sun for the glow and the moon's phase).
    const skyU = sky.material.uniforms;
    function setLight(o) {
      if (o.sunTrue) sunDirection.copy(o.sunTrue).normalize();
      skyU.night.value = o.night || 0;skyU.lowSun.value = o.lowSun || 0;skyU.stars.value = o.stars || 0;skyU.moonOn.value = o.moonOn || 0;
      for (const k of ['hor', 'zen', 'cloudLit', 'dusk']) if (o[k]) skyU[k].value.copy(o[k]);if (o.moon) skyU.moon.value.copy(o.moon).normalize();
      if (o.key) farSun.position.copy(o.key).normalize().multiplyScalar(1000);
      if (o.farSun) {farSun.intensity = 2.4 * o.farSun.k;farSun.color.copy(o.farSun.color);}
      if (o.farSky) {farSky.intensity = 1.3 * o.farSky.k;farSky.color.copy(o.farSky.color);farSky.groundColor.copy(o.farSky.ground);}
      for (const m of lampHeads) m.emissiveIntensity = .35 + 3 * (o.lights || 0);
    }
    const FAR_LIGHT = {sun: new T.Color(0xfff1dc), sky: new T.Color(0xcfe0ee), ground: new T.Color(0x5a5a4a)};

    // ---------- Collision and queries (model coordinates) ----------
    const westBoxes = WEST ? W.WestWorld.playBoxes(WEST, globalCovers) : [];
    const walkAreas = walkRects(half, PLAY_HALF, [...districts, ...westBoxes]);// the old square, the patches' play boxes and the seams between them
    // The edge of the walkable world gets a low wooden fence, so you can see why you stop there (issue #64: the edge was an
    // invisible wall across open ground). Posts every 2.4 m, two rails; one merged mesh per stretch of up to 100 posts; none
    // in the sea.
    const fence = new T.Group();fence.name = 'Edge fence';
    const fenceMat = lib.wood(0x6e5236, .85), inFlat = (x, s, f) => {let r = false;for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {if ((f[i + 1] > s) !== (f[j + 1] > s) && x < (f[j] - f[i]) * (s - f[i + 1]) / (f[j + 1] - f[i + 1]) + f[i]) r = !r;}return r;};
    // (a function: the west's tiles put up their own stretches when they are built)
    function fenceAlong(edges, fence, yAt, wet) {
      const mat = fenceMat;
      let pos = [], nor = [], uv = [], idx = [];
      const flush = () => {
        if (idx.length) {const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeBoundingSphere();const m = new T.Mesh(g, mat);m.receiveShadow = true;m.userData.noMerge = true;fence.add(still(m));}
        pos = [];nor = [];uv = [];idx = [];
      };
      // A beam from p to q (local x, y, s) with a w × h cross-section; `side` is the horizontal direction across it.
      const beam = (p, q, w, h, side) => {
        const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];let sd = [side[0] * w / 2, 0, side[1] * w / 2];
        const cr = () => [sd[1] * d[2] - sd[2] * d[1], sd[2] * d[0] - sd[0] * d[2], sd[0] * d[1] - sd[1] * d[0]];
        let up = cr();if (up[1] < 0) {sd = sd.map(v => -v);up = cr();}// keep "up" upward without mirroring the box
        const ul = Math.hypot(...up) || 1;up = up.map(v => v / ul * h / 2);
        const c = (e, a, b) => [e[0] + sd[0] * a + up[0] * b, e[1] + sd[1] * a + up[1] * b, e[2] + sd[2] * a + up[2] * b];
        const face = (v, n) => {const b0 = pos.length / 3;v.forEach(x => pos.push(...x));for (let k = 0; k < 4; k++) nor.push(...n);uv.push(0, 0, 1, 0, 1, 1, 0, 1);idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);};
        const nrm = v => {const l = Math.hypot(...v) || 1;return v.map(x => x / l);}, neg = v => v.map(x => -x), dn = nrm(d);
        face([c(p, 1, -1), c(q, 1, -1), c(q, 1, 1), c(p, 1, 1)], nrm(sd));face([c(q, -1, -1), c(p, -1, -1), c(p, -1, 1), c(q, -1, 1)], neg(nrm(sd)));
        face([c(p, 1, 1), c(q, 1, 1), c(q, -1, 1), c(p, -1, 1)], nrm(up));face([c(p, -1, -1), c(q, -1, -1), c(q, 1, -1), c(p, 1, -1)], neg(nrm(up)));
        face([c(q, 1, -1), c(q, -1, -1), c(q, -1, 1), c(q, 1, 1)], dn);face([c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1)], neg(dn));
      };
      for (const e of edges) {
        const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.round(L / 2.4)), ux = (e.b[0] - e.a[0]) / L, us = (e.b[1] - e.a[1]) / L, side = [-us, ux];
        let prev = null, posts = 0;
        for (let i = 0; i <= n; i++) {
          const x = e.a[0] + (e.b[0] - e.a[0]) * i / n, s = e.a[1] + (e.b[1] - e.a[1]) * i / n, y = yAt(x, s);
          if (wet(x, s)) {prev = null;continue;}
          beam([x, y - .15, s], [x, y + 1.05, s], .09, .09, side);
          if (prev) for (const hgt of [.5, .95]) beam([prev[0], prev[1] + hgt, prev[2]], [x, y + hgt, s], .045, .07, side);
          prev = [x, y, s];
          if (++posts >= 100) {flush();posts = 0;}
        }
        flush();
      }
    }
    const openWalk = openEdges(walkAreas), inWest = e => westTer && westTer.ix.at((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2) >= 0;
    fenceAlong(openWalk.filter(e => !inWest(e)), fence, yLocal, (x, s) => patches.some(P => P.d.sea.some(f => inFlat(x, s, f)) && yLocal(x, s) < ground + P.d.seaRel + .35));
    if (westWorld) westWorld.openEdges = openWalk.filter(inWest);
    geoNear.add(fence);
    const ringWorld = flat => pairs(flat).map(([x, s]) => toWorld(x, s));
    // A building blocks up to 4 m above its roof, except one dug into a slope: where the ground along its walls comes within 1 m
    // of the roof, you walk on that ground at roof height, and the 4 m above the roof was an invisible wall (issue #64); there it
    // blocks only up to the roof.
    function buildingTop(ring, top) {
      let g = -Infinity;
      ring.forEach((a, i) => {const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));for (let k = 0; k < n; k++) g = Math.max(g, yLocal(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n));});
      return g > top - 1 ? top - .1 : top + 4;// (a roof edge less than 10 cm above the ground is stepped over)
    }
    // (made once: every vehicle's walk world asked for it again, a few seconds at the start with the west's ground; issue #219)
    let obstacleList = null;
    function obstacles() {
      if (!obstacleList) obstacleList = makeObstacles();
      return obstacleList.slice();
    }
    // A building's passages in the walk world (issue #231): voids in its solid, and their sides as thin walls (pushed to list).
    function passageSolids(b, ring, list) {
      if (!b.passages || b.passTop === undefined) return {};
      const S = BP.solids(ring, b.passages.map(P => ({...P, top: b.passTop})));
      for (const w of S.walls) list.push({points: w.points.map(([x, s]) => toWorld(x, s)), minY: b.bottom - .5, maxY: b.passTop, kind: 'building'});
      return {voids: S.voids.map(v => ({points: v.points.map(([x, s]) => toWorld(x, s)), minY: -Infinity, maxY: v.maxY}))};
    }
    function makeObstacles() {
      const list = [];
      data.buildings.forEach(b => {
        const o = b.r.o;if (Math.abs(o[0]) > PLAY_HALF + 40 || Math.abs(o[1]) > PLAY_HALF + 40) return;
        if (b.gone) return;
        const rings = b.enter !== undefined ? data.enterable[b.enter].collide.map(r => r.o) : [o], top = buildingTop(pairs(o), b.top);
        for (const r of rings) list.push({points: ringWorld(r), minY: b.bottom - .5, maxY: top, kind: 'building', enter: b.enter, ...passageSolids(b, pairs(o), list)});
      });
      const ownRings = (parts, minY, maxY) => parts.forEach(p => list.push({points: pairs(p.o).map(([x, z]) => ({x, z})), minY, maxY, kind: 'building'}));
      ownRings(own.lower, ownBottom - .5, -.16);ownRings(own.band, -.16, own.bandTop);ownRings(own.upper, own.bandTop, own.top + 4);
      const square = (x, s, r, h, kind) => {const pts = [[x - r, s - r], [x + r, s - r], [x + r, s + r], [x - r, s + r]].map(([a, b]) => toWorld(a, b)), y = yLocal(x, s);list.push({points: pts, minY: y - .5, maxY: y + h, kind});};
      const walkable = (x, s) => Math.abs(x) < PLAY_HALF && Math.abs(s) < PLAY_HALF;
      allTrees.forEach(t => {if (walkable(t.x, t.s)) square(t.x, t.s, .28, 6, 'tree');});
      lamps.forEach(l => {if (walkable(l.x, l.s)) square(l.x, l.s, .1, 5.2, 'lamp');});
      bushes.forEach(b => square(b.x, b.s, .45 * b.r, 1.2, 'bush'));
      // Akerselva – turvei's lamps and benches (issue #147), beside the band.
      pathLamps.forEach(l => square(l.x, l.s, .1, 5, 'lamp'));
      pathBenches.forEach(b => {const c = Math.cos(b.h), sn = Math.sin(b.h), y = yLocal(b.x, b.s);// (along the seat: (cos h, -sin h); its depth: (sin h, cos h))
        list.push({points: [[-.88, -.3], [.88, -.3], [.88, .26], [-.88, .26]].map(([a, d]) => toWorld(b.x + c * a + sn * d, b.s - sn * a + c * d)), minY: y - .3, maxY: y + .9, kind: 'bench'});});
      hedgeObstacles.forEach(h => {const dx = h.b[0] - h.a[0], dz = h.b[1] - h.a[1], L = Math.hypot(dx, dz), nx = -dz / L * h.w / 2, nz = dx / L * h.w / 2;const pts = [[h.a[0] + nx, h.a[1] + nz], [h.b[0] + nx, h.b[1] + nz], [h.b[0] - nx, h.b[1] - nz], [h.a[0] - nx, h.a[1] - nz]].map(([a, b]) => toWorld(a, b)), y = yLocal(h.a[0], h.a[1]);list.push({points: pts, minY: y - .5, maxY: y + 1, kind: 'hedge'});});
      // District patches: their buildings (also those in the old square's outer band and the seams) and trees; the sea stops you
      // where the ground goes under its drawn surface (sea level + 0.25 m). It reached 0.8 m above the water before, so on low
      // shores you were stopped up to several metres before the water, on dry ground (issue #64).
      for (const P of patches) {
        const d = P.d, near = (x, s, m) => walkAreas.some(r => x > r.x0 - m && x < r.x1 + m && s > r.s0 - m && s < r.s1 + m);
        for (const b of d.buildings) if (b.top !== undefined && !b.gone && near(b.cx, b.cs, 40)) list.push({points: b.ring.map(([x, s]) => toWorld(x, s)), minY: b.bottom - .5, maxY: buildingTop(b.ring, b.top), kind: 'building', bid: `${d.name}:${b.id}`, ...passageSolids(b, b.ring, list)});// bid: rooms of the city flats are hollowed out of it (game-homes.js)
        for (const t of d.trees) if (near(t.x, t.s, 0)) square(t.x, t.s, .28, 6, 'tree');
        for (const r of d.sea) list.push({points: ringWorld(r), minY: ground + d.seaRel - 3, maxY: ground + d.seaRel + .3, kind: 'water'});
      }
      return list;
    }
    function terrainFloor() {
      return {name: 'Neighbourhood', points: [[-PLAY_HALF, -PLAY_HALF], [PLAY_HALF, -PLAY_HALF], [PLAY_HALF, PLAY_HALF], [-PLAY_HALF, PLAY_HALF]].map(([x, s]) => toWorld(x, s)), height: p => heightWorld(p.x, p.z), ceilingHeight: Infinity, surfaceKind: 'terrain'};
    }
    // The old square plus one walkable floor per district patch (same ground everywhere, so where they overlap they join).
    // (and the seams between patches whose map data meet, issue #64).
    function terrainFloors() {
      return [terrainFloor(), ...walkAreas.slice(1).map(r => ({name: r.name, points: [[r.x0, r.s0], [r.x1, r.s0], [r.x1, r.s1], [r.x0, r.s1]].map(([x, s]) => toWorld(x, s)),
        height: p => heightWorld(p.x, p.z), ceilingHeight: Infinity, surfaceKind: 'terrain'}))];
    }
    const traffic = data.roads.filter(r => ['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'trunk_link'].includes(r.k)).flatMap(r => {const p = pairs(r.p), w = {residential: .35, tertiary: .7, secondary: 1, primary: 1.4, trunk: 2, trunk_link: 1.2}[r.k];return p.slice(1).map((b, i) => ({a: p[i], b, w}));});
    function trafficDistance(x, z) {
      const l = toLocal(x, z);let best = 999;
      const check = sgm => {const dx = sgm.b[0] - sgm.a[0], dz = sgm.b[1] - sgm.a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((l.x - sgm.a[0]) * dx + (l.s - sgm.a[1]) * dz) / L2));const d = Math.hypot(l.x - sgm.a[0] - t * dx, l.s - sgm.a[1] - t * dz) / sgm.w;if (d < best) best = d;};
      for (const sgm of traffic) check(sgm);
      const P = patchAt(l.x, l.s);
      if (P) {const i = Math.floor(l.x / 100), j = Math.floor(l.s / 100);for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const sgm of P.traffic.get(`${i + a},${j + b}`) || []) check(sgm);}
      if (westWorld) westWorld.traffic(l.x, l.s, check);
      return best;
    }
    function greenery(x, z) {
      const l = toLocal(x, z);let n = 0;for (const t of allTrees) if (Math.abs(t.x - l.x) < 40 && Math.abs(t.s - l.s) < 40) n++;for (const b of bushes) if (Math.abs(b.x - l.x) < 25 && Math.abs(b.s - l.s) < 25) n += .3;
      const P = patchAt(l.x, l.s);if (P) {const i = Math.floor(l.x / 40), j = Math.floor(l.s / 40);let m = 0;for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) m += P.green.get(`${i + a},${j + b}`) || 0;n += m * .44;}// 120 m of cells ~ the 80 m box
      if (westWorld) n += westWorld.greenery(l.x, l.s) * .44;
      return Math.min(1, n / 18);
    }

    streets.release();
    // What lies beyond the map, for the night lights (night-lights.js): the land's height there, the map's own regions, the fjord.
    const horizonInfo = {y: (x, s) => apronY(x, s), regions, ground, hills: hills && hills.geometry,
      water: FL ? [] : [{x0: -600 - 3500, x1: -600 + 3500, s0: 6200 - 3000, s1: 6200 + 3000, y: fjord.position.y}],
      land: FL && {F: FL, seaY: ground - FL.door + .25, sea: (x, s) => W.FarLand.sea(FL, x, s), town: (x, s) => W.FarLand.town(FL, x, s)}};
    return {sky, near, far, setImagery, setSun, setOvercast, setLight, FAR_LIGHT, farMat, farWaterMat, setFarWater, cityMat, lampHeads, streetLamps, horizon: horizonInfo, get imageryState() {return imageryState;}, attribution: data.attribution, ground, heightWorld, toLocal, toWorld, terrainFloor, terrainFloors, obstacles, surfaceAt, trafficDistance, greenery, data, playHalf: PLAY_HALF, trees: allTrees, propKit: {bushGeo, bushMat, bushDepth: TK.depthMaterial, tree: TK.propTree, poleMat}, treeKit: TK, treeField,
      // (issue #231) a point (world x, z) in a street's passage through a building or on a taken-away shed: no parked vehicle there
      passageAt: (x, z) => {const l = toLocal(x, z);return !!passFound.list && (passFound.list.some(P => P.quads.some(q => BP.inside(l.x, l.s, q))) || passFound.goneRings.some(r => BP.inside(l.x, l.s, r)));},
      passages: passFound,
      west: westWorld, districts: patches.map(P => P.d), get districtImagery() {return patches.map(P => P.nearImagery);}, get groundPaintings() {return patches.map(P => ({name: P.d.name, size: P.near.tex === P.low ? P.lowSize : P.nearSize, full: P.nearSize, painting: !!P.job}));}, update, buildGround, yLocal, yNatural, streets, bridges, riverPath: RP ? {data: RP, index: pathIx, lamps: pathLamps, benches: pathBenches} : null, geoNear, geoFar, looks: lookCount, city, facadeFill, facadeFills};
  }
  return {create, walkRects, openEdges, PLAY_HALF};
});

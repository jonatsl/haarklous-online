/* Grefsenkollen (issue #189): the wooded hill north-east of Torshov, 380 m above the sea, with the view over all of Oslo.
 * The ground, roads, houses and paths of the hill come from the district patch 'grefsen' (tools/make-district.py); this module
 * adds what the patch does not have (data: grefsen-extra-data.js, tools/make-grefsen.py):
 * - the spruce forest: two conifers in every 8 m cell of the forest mask (OSM woods with their clearings, less houses, roads,
 *   paths, water, pistes and lift lines). Near the camera (within DETAIL_R) one instanced mesh of detailed trees with trunks,
 *   refilled as you move; beyond it one cheap cone per cell, in the near pass out to its end and in the far pass beyond, each
 *   copy cut by distance in its vertex shader (no CPU work per frame). Trunks near you are solids (solids(pos)).
 * - Grefsenkollen restaurant (1927, dark-stained timber in the dragon style): its real footprint (OSM way 61815190, taken out
 *   of the patch's plain buildings in prepare), two storeys of log walls with white windows, steep slate roofs with crossed
 *   dragon boards on the gables, and a walk-in terrace on the side facing the city (deck, railing, steps).
 * - The viewpoint where the owner's photo was taken (59.956572 N 10.800142 E, 22:37 on 27 Nov 2026, looking 248°): bare rock
 *   you can stand on, a bench facing the view, no trees in the way; a bench and a signpost at the top.
 * - Oslo Skisenter Grefsenkleiva: the cleared pistes (gaps in the forest, lit snow at night), the lifts' pylons and cables,
 *   a base hut, the floodlight masts; the 45 m radio mast with red lights; floodlit football pitches in the patch.
 * - Night lights beyond the map: Holmenkollbakken and the Tryvann slopes (floodlit), Tryvannstårnet's red lights.
 * GameGrefsen.prepare(DISTRICTS) (before Surroundings.create)
 * GameGrefsen.create({T, lib, world, nightLights}) -> {obstacles, floors, poi, update(camera, lights), solids(pos), atTop(x, z),
 *   photoAt (world point for the photo hunt), view {x, y, z, yaw} (where the photo was taken, world), stats()}
 * Pure (Node-tested, tests/grefsen.test.cjs): VIEW, forest(raw), isForest, cellTrees, bearing, blocksView, wingRects, DECK.
 * Local frame: metres east (x) and south (s) of Haarklous plass 17A; bearings in degrees from north (north = -s).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameGrefsen = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // Where the photo was taken (GPS of the photo), its heading and its (wide) lens; the restaurant's OSM id.
  const VIEW = {x: 1308.6, s: -2245.1, heading: 248, hfov: 106}, RESTAURANT_ID = 'w61815190', RAD = Math.PI / 180;
  const DETAIL_R = 230, VIEW_CLEAR = {from: 175, to: 302, reach: 700, crown: 36, around: 11, left: 224, leftCrown: 9};
  // How far under the eye a tree's top may reach at bearing b: on the photo's left (up to 224°) the tall dark spruces reach to 9°
  // under it; elsewhere in the view 36° (the slope falls about 38° from the rock, so the houses of Grefsen show over the crowns).
  const crownAt = b => b < VIEW_CLEAR.left ? VIEW_CLEAR.leftCrown : VIEW_CLEAR.crown;
  // The restaurant's wings (oriented rectangles fitted to its OSM footprint: c centre, u along the ridge, L length, W width) and
  // the terrace on the west side of the south wing (origin = the inner corner, along u, out along n; metres).
  const WINGS = [{c: [1512.4, -2504.55], u: [.5604, .8282], L: 36.32, W: 10.68}, {c: [1512.86, -2524.06], u: [.8686, -.4955], L: 49.04, W: 12.99},
    {c: [1532.4, -2531.57], u: [.4955, .8686], L: 16.65, W: 10.03}];
  const DECK = {o: [1497.8, -2516.6], u: [.5604, .8282], n: [-.8282, .5604], L: 36.2, D: 9, stair: [2, 5.2], stairLen: 3.6};
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  const hash3 = (a, b, c) => hash(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791));
  const bytes = b64 => {const bin = atob(b64), out = new Uint8Array(bin.length);for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);return out;};
  // The forest mask: 8 m cells, and for each set cell which of its 4 m quarters are wholly forest (rank = the cell's place among the set ones).
  const forest = raw => {
    const F = {x0: raw.x0, s0: raw.s0, step: raw.step, nx: raw.nx, ns: raw.ns, bits: bytes(raw.bits), quarters: raw.quarters ? bytes(raw.quarters) : null, rank: null};
    if (F.quarters) {F.rank = new Int32Array(F.nx * F.ns).fill(-1);let r = 0;for (let k = 0; k < F.nx * F.ns; k++) if (F.bits[k >> 3] >> (k & 7) & 1) F.rank[k] = r++;}
    return F;
  };
  const quarterSet = (F, i, j, qx, qs) => {if (!F.quarters) return true;const r = F.rank[j * F.nx + i], b = r * 4 + qs * 2 + qx;return (F.quarters[b >> 3] >> (b & 7) & 1) === 1;};
  const cellSet = (F, i, j) => {if (i < 0 || j < 0 || i >= F.nx || j >= F.ns) return false;const k = j * F.nx + i;return (F.bits[k >> 3] >> (k & 7) & 1) === 1;};
  const isForest = (F, x, s) => cellSet(F, Math.floor((x - F.x0) / F.step), Math.floor((s - F.s0) / F.step));
  // The trees of one mask cell: up to two spruces (k 0 and 1) at stable random spots, one in each half, mostly 12–24 m tall.
  function cellTrees(F, i, j, out = []) {
    if (!cellSet(F, i, j)) return out;
    for (let k = 0; k < 2; k++) {
      const a = hash3(i, j, k * 3 + 1), b = hash3(i, j, k * 3 + 2), c = hash3(i, j, k * 3 + 3);
      // Only in a wholly wooded quarter of the cell (else the other quarter of that half, mirrored; else no tree): never on a road or a path.
      let fx = .1 + a * .8;if (!quarterSet(F, i, j, fx < .5 ? 0 : 1, k)) {fx = 1 - fx;if (!quarterSet(F, i, j, fx < .5 ? 0 : 1, k)) continue;}
      out.push({x: F.x0 + (i + fx) * F.step, s: F.s0 + (j + k * .5 + .05 + b * .4) * F.step, h: c < .18 ? 5 + c * 40 : 12 + (c - .18) * 15, k, w: .85 + .3 * hash3(i, j, k + 17), c});
    }
    return out;
  }
  const bearing = (x0, s0, x1, s1) => ((Math.atan2(x1 - x0, -(s1 - s0)) / RAD) % 360 + 360) % 360;
  // Would a tree (top at y, local frame) stand in the photo's view? Close round the spot, or in the wedge the photo shows
  // (bearings 175–302°: a near spruce left of the frame reaches into it) and above its crown line (crownAt; the city lies 2–12° below the eye, the near villas 20–38°).
  function blocksView(x, s, top, eyeY, v = VIEW) {
    const d = Math.hypot(x - v.x, s - v.s);if (d < VIEW_CLEAR.around) return true;if (d > VIEW_CLEAR.reach) return false;
    const b = bearing(v.x, v.s, x, s);
    return b > VIEW_CLEAR.from && b < VIEW_CLEAR.to && top > eyeY - d * Math.tan(crownAt(b) * RAD);
  }
  const wingRects = () => WINGS.map(w => ({...w, n: [-w.u[1], w.u[0]]}));
  const deckAt = (a, b) => [DECK.o[0] + DECK.u[0] * a + DECK.n[0] * b, DECK.o[1] + DECK.u[1] * a + DECK.n[1] * b];

  // Before Surroundings.create: the patch's plain block for the restaurant goes (this module builds it), and so do the
  // patch's own trees that would stand in the photo's view.
  // The café room the places cut into the restaurant (game-places.js, issue #212), taken over by prepare: {ring (with the
  // notch), frame, deckY}. The room's floor is the terrace's, so you walk from the terrace straight in.
  let cafe = null;
  // The terrace's top in world heights: 0.3 m over the highest drawn ground under it (world.yLocal: the ground with the streets).
  const deckTop = world => {let top = -Infinity;for (let a = 0; a <= DECK.L; a += 3) for (let b = 0; b <= DECK.D; b += 3) {const [x, s] = deckAt(a, b);top = Math.max(top, world.yLocal(x, s));}return top + .3;};
  function prepare(DISTRICTS, placePrep = null) {
    const W = typeof window === 'undefined' ? globalThis : window, d = DISTRICTS.find(p => p.name === 'grefsen'), DZ = W.District;cafe = null;if (!d) return;
    const q = (placePrep || []).find(q => q.p && q.p.bkey === RESTAURANT_ID && q.patch === d), b = d.buildings.find(x => x.id === RESTAURANT_ID);
    if (q && b && DZ) {
      let top = -Infinity;for (let a = 0; a <= DECK.L; a += 3) for (let bb = 0; bb <= DECK.D; bb += 3) {const [x, s] = deckAt(a, bb);top = Math.max(top, DZ.height(d, x, s));}
      q.floorRel = top + .3;q.floorAt = deckTop;q.ownEntrance = true;cafe = {ring: b.ring.map(p => [p[0], p[1]]), frame: q.frame, deckY: top + .3, id: q.p.id};
    }
    d.buildings = d.buildings.filter(b => b.id !== RESTAURANT_ID);
    if (DZ) {const eye = DZ.height(d, VIEW.x, VIEW.s) + 1.6;d.trees = d.trees.filter(t => !blocksView(t.x, t.s, DZ.height(d, t.x, t.s) + (t.h || 12), eye));}
  }

  function create({T, lib, world, nightLights, data, lightDirector = null}) {
    const W = typeof window === 'undefined' ? globalThis : window, G = data || W.GREFSEN;
    if (!G || !world.districts.some(d => d.name === 'grefsen')) return null;
    const F = forest(G.forest), yAt = (x, s) => world.yLocal(x, s), yNat = (x, s) => world.yNatural(x, s), toW = (x, s) => world.toWorld(x, s);
    const glowMeshes = [], near = new T.Group(), farG = new T.Group();near.name = 'Grefsenkollen';farG.name = 'Grefsenkollen (far)';world.geoNear.add(near);world.geoFar.add(farG);
    const obstacles = [], floors = [], poi = [], keepOut = [];// keepOut: circles [x, s, r] without trees
    const pairs = flat => {const out = [];for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);return out;};
    const area = ring => ring.reduce((a, p, i) => {const q = ring[(i + 1) % ring.length];return a + p[0] * q[1] - q[0] * p[1];}, 0) / 2;
    const rectObstacle = (cx, cs, ux, us, hl, hw, minY, maxY, kind = 'building') => {
      const nx = -us, ns = ux;obstacles.push({points: [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([a, b]) => toW(cx + ux * a + nx * b, cs + us * a + ns * b)), minY, maxY, kind});
    };
    const canvasTex = (w, h, draw, mw, mh) => {const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.wrapS = t.wrapT = T.RepeatWrapping;if (mw) t.repeat.set(1 / mw, 1 / mh);t.anisotropy = 8;return t;};
    // A small mesh builder: quads and triangles with uv in metres (non-indexed, flat normals).
    function builder() {
      const pos = [], uv = [];
      const api = {
        tri(a, b, c, ua, ub, uc) {pos.push(...a, ...b, ...c);uv.push(...ua, ...ub, ...uc);return api;},
        // a quad a-b-c-d (in order round it); u along a->b, v along a->d, in metres
        quad(a, b, c, d) {const lu = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), lv = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);api.tri(a, b, c, [0, 0], [lu, 0], [lu, lv]);api.tri(a, c, d, [0, 0], [lu, lv], [0, lv]);return api;},
        box(cx, cy, cz, sx, sy, sz, ry = 0) {
          const C = Math.cos(ry), S = Math.sin(ry), P = (x, y, z) => [cx + x * C + z * S, cy + y, cz - x * S + z * C], X = sx / 2, Y = sy / 2, Z = sz / 2;
          const v = [P(-X, -Y, -Z), P(X, -Y, -Z), P(X, Y, -Z), P(-X, Y, -Z), P(-X, -Y, Z), P(X, -Y, Z), P(X, Y, Z), P(-X, Y, Z)];
          for (const [a, b, c, d] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) api.quad(v[a], v[b], v[c], v[d]);return api;
        },
        geo() {if (!pos.length) return null;const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.computeVertexNormals();g.computeBoundingSphere();return g;}
      };
      return api;
    }
    const add = (parent, geo, mat, name, shadow = true) => {if (!geo) return null;const m = new T.Mesh(geo, mat);m.name = name;m.castShadow = shadow;m.receiveShadow = true;parent.add(m);return m;};
    const both = (geo, mat, name) => {const m = add(near, geo, mat, name);if (m) {m.userData.noMerge = true;add(farG, geo, mat, name + ' (far)', false);}return m;};
    const std = (o) => new T.MeshStandardMaterial({roughness: .85, metalness: 0, ...o});
    const steel = std({color: 0x6c7074, roughness: .5, metalness: .6}), darkSteel = std({color: 0x3c4044, roughness: .55, metalness: .5}), plank = lib.wood(0x6b4a30, .8), greyWood = lib.wood(0x7a6e62, .85);

    // ---------------- The restaurant ----------------
    const timberTex = canvasTex(256, 224, (x, w, h) => {
      const px = w / 4, py = h / 3.5;// 4 m x 3.5 m: logs, one window per bay
      for (let i = 0; i < 16; i++) {const y0 = i * h / 16;x.fillStyle = i % 2 ? '#3a2416' : '#33200f';x.fillRect(0, y0, w, h / 16);x.fillStyle = 'rgba(0,0,0,.45)';x.fillRect(0, y0 + h / 16 - 2, w, 2);x.fillStyle = 'rgba(255,220,170,.06)';x.fillRect(0, y0 + 1, w, 2);}
      for (let k = 0; k < 400; k++) {x.fillStyle = `rgba(0,0,0,${Math.random() * .12})`;x.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 1);}
      const fw = 1.3 * px, fh = 1.7 * py, fx = (w - fw) / 2, fy = h - (1.0 * py) - fh;// window 1.0 m above the storey's floor
      x.fillStyle = '#ebe6dc';x.fillRect(fx - 5, fy - 5, fw + 10, fh + 10);x.fillStyle = '#1d2730';x.fillRect(fx + 3, fy + 3, fw - 6, fh - 6);
      const g = x.createLinearGradient(0, fy, 0, fy + fh);g.addColorStop(0, 'rgba(160,180,195,.35)');g.addColorStop(1, 'rgba(40,50,60,0)');x.fillStyle = g;x.fillRect(fx + 3, fy + 3, fw - 6, fh - 6);
      x.fillStyle = '#ebe6dc';x.fillRect(fx + fw / 2 - 2, fy, 4, fh);for (const r of [.33, .66]) x.fillRect(fx, fy + fh * r - 2, fw, 4);
    }, 4, 3.5);
    const roofTex = canvasTex(128, 128, (x, w, h) => {
      x.fillStyle = '#2f2b29';x.fillRect(0, 0, w, h);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) {const off = r % 2 ? w / 12 : 0;x.fillStyle = `hsl(20,6%,${14 + Math.random() * 7}%)`;x.fillRect(c * w / 6 + off + 1, r * h / 8 + 1, w / 6 - 2, h / 8 - 2);}
    }, 2, 2);
    const wallMat = std({map: timberTex, roughness: .9, side: T.DoubleSide}), roofMat = std({map: roofTex, roughness: .8, side: T.DoubleSide}), trimMat = std({color: 0xe8e3d8, roughness: .7});
    // The walls follow the footprint with the café's notch (when the places cut one); the windows' lights the plain footprint,
    // less those in front of the café (its own room is lit).
    const ring = cafe ? cafe.ring : pairs(G.restaurant), ring0 = pairs(G.restaurant), ringCCW = area(ring0) > 0 ? ring0 : ring0.slice().reverse();
    // The café's floor is the terrace's (deckTop; game-places.js takes it through prep.floorAt), so you walk straight in.
    const cafeY = cafe ? deckTop(world) : null;
    const inCafe = (x, s) => {if (!cafe) return false;const f = cafe.frame, a = (x - f.o[0]) * f.u[0] + (s - f.o[1]) * f.u[1], b = -(x - f.o[0]) * f.u[1] + (s - f.o[1]) * f.u[0];return a > -.8 && a < f.W + .8 && b > -1.2 && b < f.D + .5;};
    let gMin = Infinity, gMax = -Infinity;for (const [x, s] of ring) {gMin = Math.min(gMin, yNat(x, s));gMax = Math.max(gMax, yNat(x, s));}
    const eaves = gMax + 6.9, wallBase = gMin - 1.4;
    {
      const B = builder();let u = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const v0 = wallBase - (eaves - 7);// the texture's storeys end at the eaves
        B.tri([a[0], wallBase, a[1]], [c[0], wallBase, c[1]], [c[0], eaves, c[1]], [u, v0], [u + len, v0], [u + len, v0 + eaves - wallBase]);
        B.tri([a[0], wallBase, a[1]], [c[0], eaves, c[1]], [a[0], eaves, a[1]], [u, v0], [u + len, v0 + eaves - wallBase], [u, v0 + eaves - wallBase]);u += len;
      }
      // Over the café's glass front (3.4 m, game-places.js): the log wall on up to the eaves.
      if (cafe) {
        const f = cafe.frame, y0 = cafeY + 3.4, v0 = y0 - (eaves - 7), P0 = f.o, P1 = [f.o[0] + f.u[0] * f.W, f.o[1] + f.u[1] * f.W];
        B.tri([P0[0], y0, P0[1]], [P1[0], y0, P1[1]], [P1[0], eaves, P1[1]], [0, v0], [f.W, v0], [f.W, v0 + eaves - y0]);
        B.tri([P0[0], y0, P0[1]], [P1[0], eaves, P1[1]], [P0[0], eaves, P0[1]], [0, v0], [f.W, v0 + eaves - y0], [0, v0 + eaves - y0]);
      }
      both(B.geo(), wallMat, 'Grefsenkollen restaurant (walls)');
    }
    {
      const R = builder(), Gb = builder(), o = .7, tanP = 1.15;
      for (const w of wingRects()) {
        const P = (a, b, y) => [w.c[0] + w.u[0] * a + w.n[0] * b, y, w.c[1] + w.u[1] * a + w.n[1] * b], rise = w.W / 2 * tanP, A = w.L / 2 + o, Bw = w.W / 2 + o, yl = eaves - o * tanP, yr = eaves + rise;
        R.quad(P(-A, -Bw, yl), P(A, -Bw, yl), P(A, 0, yr), P(-A, 0, yr));R.quad(P(A, Bw, yl), P(-A, Bw, yl), P(-A, 0, yr), P(A, 0, yr));
        for (const sgn of [-1, 1]) {const a = sgn * w.L / 2;Gb.tri(P(a, -w.W / 2, eaves), P(a, w.W / 2, eaves), P(a, 0, yr), [0, 0], [w.W, 0], [w.W / 2, rise]);}
      }
      both(R.geo(), roofMat, 'Grefsenkollen restaurant (roofs)');both(Gb.geo(), wallMat, 'Grefsenkollen restaurant (gables)');
      // Dragon boards: built as leaned meshes (simpler with a rotation than in the builder).
      const boardGeo = new T.BoxGeometry(.16, 2.2, .24), heads = new T.Group();
      for (const w of wingRects()) for (const sgn of [-1, 1]) {
        const rise = w.W / 2 * tanP, a = sgn * (w.L / 2 + .75), x = w.c[0] + w.u[0] * a, s = w.c[1] + w.u[1] * a, y = eaves + rise;
        for (const side of [-1, 1]) {
          const m = new T.Mesh(boardGeo, wallMat);m.position.set(x + w.n[0] * side * .38, y + .8, s + w.n[1] * side * .38);
          m.rotation.order = 'YXZ';m.rotation.y = Math.atan2(w.u[0], w.u[1]);m.rotation.z = side * -.55;heads.add(m);
        }
      }
      heads.updateMatrixWorld(true);const merged = [];heads.children.forEach(m => {const g = m.geometry.clone();g.applyMatrix4(m.matrixWorld);merged.push(g);});
      both(mergeGeos(merged), wallMat, 'Grefsenkollen restaurant (dragon boards)');
    }
    function mergeGeos(list) {
      const pos = [], nor = [], uv = [];
      for (const g0 of list) {const g = g0.index ? g0.toNonIndexed() : g0;pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);uv.push(...g.attributes.uv.array);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.computeBoundingSphere();return g;
    }
    obstacles.push({points: ring.map(([x, s]) => toW(x, s)), minY: wallBase - 1, maxY: eaves + 9, kind: 'building'});
    for (const w of wingRects()) keepOut.push([w.c[0], w.c[1], Math.hypot(w.L, w.W) / 2 + 6]);
    // The open top round the restaurant (lawn and bare rock toward the city; the mapped woods reach the walls).
    keepOut.push([1514, -2514, 46], [1492.5, -2488.6, 22]);

    // ---------------- The terrace (deck, railing, steps) ----------------
    let deckY = -Infinity;for (let a = 0; a <= DECK.L; a += 3) for (let b = 0; b <= DECK.D; b += 3) {const [x, s] = deckAt(a, b);deckY = Math.max(deckY, yAt(x, s));}
    deckY = cafeY !== null ? cafeY : deckY + .3;
    {
      const B = builder(), Rl = builder(), P = (a, b, y) => {const [x, s] = deckAt(a, b);return [x, y, s];};
      B.quad(P(DECK.L, 0, deckY), P(0, 0, deckY), P(0, DECK.D, deckY), P(DECK.L, DECK.D, deckY));// (planks run along u; facing up: u × n points down)
      const low = a => Math.min(yAt(...deckAt(a, DECK.D)), yAt(...deckAt(a, DECK.D - 1))) - .4;
      for (let a = 0; a < DECK.L; a += 3) {const a1 = Math.min(DECK.L, a + 3);B.quad(P(a, DECK.D, low(a)), P(a1, DECK.D, low(a1)), P(a1, DECK.D, deckY), P(a, DECK.D, deckY));}
      {const lo = Math.min(yAt(...deckAt(DECK.L, 0)), yAt(...deckAt(DECK.L, DECK.D))) - .4;B.quad(P(DECK.L, DECK.D, lo), P(DECK.L, 0, lo), P(DECK.L, 0, deckY), P(DECK.L, DECK.D, deckY));}
      // Railing: posts every 2 m and a top rail along the outer side (open at the steps) and the far end.
      const rail = (a0, b0, a1, b1) => {
        const L = Math.hypot(a1 - a0, b1 - b0), n = Math.max(1, Math.round(L / 2));
        for (let i = 0; i <= n; i++) {const a = a0 + (a1 - a0) * i / n, b = b0 + (b1 - b0) * i / n, [x, s] = deckAt(a, b);Rl.box(x, deckY + .5, s, .09, 1, .09);}
        const [xa, sa] = deckAt(a0, b0), [xb, sb] = deckAt(a1, b1), ry = Math.atan2(xb - xa, sb - sa);
        Rl.box((xa + xb) / 2, deckY + 1.02, (sa + sb) / 2, .07, .07, L, ry);Rl.box((xa + xb) / 2, deckY + .55, (sa + sb) / 2, .04, .04, L, ry);
        const ux = (xb - xa) / L, us = (sb - sa) / L;rectObstacle((xa + xb) / 2, (sa + sb) / 2, ux, us, L / 2, .08, deckY - .2, deckY + 1.15, 'fence');
      };
      rail(0, DECK.D, DECK.stair[0], DECK.D);rail(DECK.stair[1], DECK.D, DECK.L, DECK.D);rail(DECK.L, DECK.D, DECK.L, 0);
      // Steps down to the ground from the opening.
      const [s0, s1] = DECK.stair, gEnd = yAt(...deckAt((s0 + s1) / 2, DECK.D + DECK.stairLen)), nSteps = Math.max(2, Math.round((deckY - gEnd) / .18));
      for (let i = 0; i < nSteps; i++) {
        const b = DECK.D + (i + .5) * DECK.stairLen / nSteps, y = deckY - (i + 1) * (deckY - gEnd) / nSteps, [x, s] = deckAt((s0 + s1) / 2, b);
        B.box(x, (y + Math.min(y, gEnd) - .6) / 2 + .02, s, s1 - s0, y - (Math.min(y, gEnd) - .6), DECK.stairLen / nSteps + .02, Math.atan2(-DECK.u[1], DECK.u[0]));
      }
      add(near, B.geo(), plank, 'Grefsenkollen terrace');add(near, Rl.geo(), greyWood, 'Grefsenkollen terrace (railing)');
      const pts = [[0, 0], [DECK.L, 0], [DECK.L, DECK.D], [0, DECK.D]].map(([a, b]) => toW(...deckAt(a, b)));
      floors.push({name: 'Grefsenkollen terrace', points: pts, height: () => deckY, ceilingHeight: Infinity, surfaceKind: 'wood'});
      const sp = [[s0, DECK.D - .05], [s1, DECK.D - .05], [s1, DECK.D + DECK.stairLen], [s0, DECK.D + DECK.stairLen]].map(([a, b]) => toW(...deckAt(a, b)));
      floors.push({name: 'Grefsenkollen terrace steps', points: sp, height: p => {
        const q = world.toLocal(p.x, p.z), b = (q.x - DECK.o[0]) * DECK.n[0] + (q.s - DECK.o[1]) * DECK.n[1], t = Math.min(1, Math.max(0, (b - DECK.D) / DECK.stairLen));
        return Math.max(yAt(q.x, q.s), deckY + (gEnd - deckY) * t);
      }, ceilingHeight: Infinity, surfaceKind: 'wood'});
      // Under the deck is closed (walkers on the ground meet its side; on the deck nothing is in the way).
      obstacles.push({points: pts, minY: deckY - 6, maxY: deckY - .45, kind: 'building'});
      keepOut.push([...deckAt(DECK.L / 2, DECK.D / 2), DECK.L / 2 + 8]);
    }

    // ---------------- Benches, the signpost ----------------
    const benchMat = lib.wood(0x7b5634, .75);
    function bench(x, s, facing, yOf = yAt) {
      const B = builder(), ry = Math.PI - facing * RAD, y = yOf(x, s), C = Math.cos(ry), S = Math.sin(ry), at = (a, z) => [x + a * C + z * S, s - a * S + z * C];
      for (const z of [-.1, .05, .2]) {const [px, ps] = at(0, z);B.box(px, y + .45, ps, 1.8, .05, .12, ry);}
      for (const h of [.65, .8]) {const [px, ps] = at(0, -.25);B.box(px, y + h, ps, 1.8, .1, .04, ry);}
      for (const a of [-.75, .75]) {const [px, ps] = at(a, 0);B.box(px, y + .22, ps, .08, .44, .5, ry);const [qx, qs] = at(a, -.25);B.box(qx, y + .55, qs, .08, .7, .06, ry);}
      add(near, B.geo(), benchMat, 'Bench');rectObstacle(x, s, C, -S, .95, .35, y - .2, y + .5, 'bench');keepOut.push([x, s, 3]);
      return {x, s};
    }
    function signpost(x, s, signs) {
      const y = yAt(x, s), post = builder();post.box(x, y + 1.4, s, .12, 2.8, .12);add(near, post.geo(), greyWood, 'Signpost');
      signs.forEach(([text, to], i) => {
        const tex = canvasTex(256, 48, (c, w, h) => {c.fillStyle = '#f2ede0';c.fillRect(0, 0, w, h);c.strokeStyle = '#7a1f1f';c.lineWidth = 4;c.strokeRect(3, 3, w - 6, h - 6);c.fillStyle = '#2b2b2b';c.font = 'bold 22px sans-serif';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText(text, w / 2, h / 2 + 1);});
        tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
        const m = new T.Mesh(new T.BoxGeometry(1.2, .22, .03), [greyWood, greyWood, greyWood, greyWood, std({map: tex}), std({map: tex})]);
        const b = bearing(x, s, to[0], to[1]) * RAD;m.position.set(x + Math.sin(b) * .62, y + 2.45 - i * .3, s - Math.cos(b) * .62);m.rotation.y = Math.PI / 2 - b;
        m.castShadow = true;m.userData.noMerge = true;near.add(m);
      });
      rectObstacle(x, s, 1, 0, .15, .15, y - .2, y + 2.8, 'post');keepOut.push([x, s, 3]);
    }

    // ---------------- The viewpoint: bare rock, a bench ----------------
    const rockTex = canvasTex(128, 128, (c, w, h) => {c.fillStyle = '#7a756d';c.fillRect(0, 0, w, h);for (let k = 0; k < 900; k++) {const v = 70 + Math.random() * 70;c.fillStyle = `rgba(${v},${v - 4},${v - 10},.35)`;c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 3);}for (let k = 0; k < 14; k++) {c.strokeStyle = 'rgba(40,38,34,.5)';c.beginPath();let px = Math.random() * w, py = Math.random() * h;c.moveTo(px, py);for (let q = 0; q < 5; q++) {px += (Math.random() - .5) * 40;py += (Math.random() - .5) * 40;c.lineTo(px, py);}c.stroke();}}, 3, 3);
    const rockMat = std({map: rockTex, roughness: .95});
    // The rock: a small knob (1.6 m over the slope at the photo's spot), so the slope right below it is out of sight and the
    // houses of Grefsen show over its edge, as in the photo (where it is a small dark wedge in the corner).
    const RC = {x: VIEW.x + 1.9, s: VIEW.s + 2.9, r: 5.6};// (its middle 2.5 m left of the spot: the rock fills the photo's lower left, on the right the slope falls away)
    const rockLift = (x, s) => {const d = Math.hypot(x - RC.x, s - RC.s) / RC.r;if (d >= 1) return -1;return -.35 + 2 * Math.pow(1 - d * d, .55) + .14 * (hash3(Math.round(x * 2), Math.round(s * 2), 3) - .5) * (1 - d);};
    const rockY = (x, s) => yAt(x, s) + rockLift(x, s);
    {
      const B = builder(), NR = 7, NA = 28, P = (k, a) => {const r = RC.r * k / NR * (1 + .12 * Math.sin(a * 3 + 1) * (k / NR)), x = RC.x + Math.cos(a) * r, s = RC.s + Math.sin(a) * r;return [x, rockY(x, s) + (k === NR ? -.25 : 0), s];};
      for (let k = 0; k < NR; k++) for (let j = 0; j < NA; j++) {const a0 = j / NA * 2 * Math.PI, a1 = (j + 1) / NA * 2 * Math.PI;if (k === 0) B.tri(P(0, 0), P(1, a1), P(1, a0), [0, 0], [1, 1], [1, 0]);else B.quad(P(k, a0), P(k + 1, a0), P(k + 1, a1), P(k, a1));}
      add(near, B.geo(), rockMat, 'Grefsenkollen viewpoint (rock)');
      // A few boulders round the edge (solids).
      for (let q = 0; q < 7; q++) {
        const a = hash(q * 3 + 5) * 2 * Math.PI, off = Math.abs(((a / RAD + 90 - VIEW.heading) % 360 + 540) % 360 - 180);if (off < 70) continue;// not in front of the view
        const r = RC.r + 1 + hash(q * 3 + 6) * 5, x = RC.x + Math.cos(a) * r, s = RC.s + Math.sin(a) * r, sz = .7 + hash(q * 3 + 7) * 1.1, y = yAt(x, s);
        const g = new T.DodecahedronGeometry(sz, 0);g.scale(1.3, .62, 1);g.rotateY(a);g.translate(x, y + sz * .25, s);add(near, g, rockMat, 'Boulder');
        rectObstacle(x, s, 1, 0, sz * 1.1, sz * 1.1, y - .3, y + sz * .8, 'rock');keepOut.push([x, s, sz + 2]);
      }
      floors.push({name: 'Grefsenkollen viewpoint', points: [...Array(16)].map((_, i) => toW(RC.x + Math.cos(i / 16 * 2 * Math.PI) * RC.r * .97, RC.s + Math.sin(i / 16 * 2 * Math.PI) * RC.r * .97)),
        height: p => {const q = world.toLocal(p.x, p.z);return Math.max(yAt(q.x, q.s), rockY(q.x, q.s));}, ceilingHeight: Infinity, surfaceKind: 'stone'});
    }
    const back = VIEW.heading * RAD;bench(VIEW.x - Math.sin(back) * 3.2, VIEW.s + Math.cos(back) * 3.2, VIEW.heading, (x, s) => Math.max(yAt(x, s), rockY(x, s)));
    // At the top: benches facing the city by the mapped viewpoint below the terrace, the signpost at the car park.
    for (const v of G.viewpoints) if (Math.hypot(v[0] - 1492.5, v[1] + 2488.6) < 5) {bench(v[0] - 3, v[1] - 2, 215);bench(v[0] + 3, v[1] + 2, 215);}
    signpost(1508, -2338, [['Restaurant ↑', [1514, -2514]], ['Utsikt · viewpoint', [VIEW.x, VIEW.s]], ['Trollvann 0,5 km', [1783, -2763]], ['Grefsenkleiva', [1663, -2201]]]);

    // ---------------- Oslo Skisenter Grefsenkleiva: lifts, hut, floodlights, the radio mast ----------------
    const lifts = G.lifts.map(l => {let [x0, s0, x1, s1] = l.p;if (yNat(x0, s0) > yNat(x1, s1)) [x0, s0, x1, s1] = [x1, s1, x0, s0];return {name: l.name, x0, s0, x1, s1};});
    {
      const B = builder(), Cb = builder();
      for (const l of lifts) {
        const L = Math.hypot(l.x1 - l.x0, l.s1 - l.s0), ux = (l.x1 - l.x0) / L, us = (l.s1 - l.s0) / L, nx = -us, ns = ux, n = Math.max(2, Math.round(L / 42)), ry = Math.atan2(ux, us), heads = [];
        for (let i = 0; i <= n; i++) {
          const a = L * i / n, x = l.x0 + ux * a, s = l.s0 + us * a, y = yNat(x, s), h = i === 0 || i === n ? 4.2 : 7.5;
          B.box(x, y + h / 2, s, .32, h, .32, ry);B.box(x, y + h, s, 3.4, .22, .22, ry);heads.push([x, y + h - .15, s]);
          if (i === 0 || i === n) {B.box(x - ux * 1.5, y + 1.2, s - us * 1.5, 3.2, 2.4, 2.4, ry);}// the bull wheel's housing
          rectObstacle(x, s, ux, us, .3, .3, y - .3, y + h, 'post');keepOut.push([x, s, 4]);
        }
        for (const side of [-1.5, 1.5]) for (let i = 0; i < heads.length - 1; i++) {
          const a = heads[i], b = heads[i + 1], sag = .6, mid = [(a[0] + b[0]) / 2 + nx * side, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2 + ns * side];
          for (const [p, q] of [[a, mid], [mid, b]]) {
            const P0 = [p === a ? p[0] + nx * side : p[0], p[1], p === a ? p[2] + ns * side : p[2]], Q0 = [q === b ? q[0] + nx * side : q[0], q[1], q === b ? q[2] + ns * side : q[2]];
            const len = Math.hypot(Q0[0] - P0[0], Q0[1] - P0[1], Q0[2] - P0[2]);const m = new T.Mesh(new T.CylinderGeometry(.025, .025, len, 4, 1, true));
            m.position.set((P0[0] + Q0[0]) / 2, (P0[1] + Q0[1]) / 2, (P0[2] + Q0[2]) / 2);m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(Q0[0] - P0[0], Q0[1] - P0[1], Q0[2] - P0[2]).normalize());m.updateMatrix();
            const g = m.geometry.toNonIndexed();g.applyMatrix4(m.matrix);const pp = g.attributes.position.array;for (let k = 0; k < pp.length; k += 9) Cb.tri([pp[k], pp[k + 1], pp[k + 2]], [pp[k + 3], pp[k + 4], pp[k + 5]], [pp[k + 6], pp[k + 7], pp[k + 8]], [0, 0], [1, 0], [0, 1]);
          }
        }
      }
      add(near, B.geo(), steel, 'Grefsenkleiva lifts');add(near, Cb.geo(), darkSteel, 'Grefsenkleiva lift cables', false);
    }
    const hutAt = lifts.find(l => /Grefsenheisen/.test(l.name)) || lifts[0];
    if (hutAt) {// the base hut beside Grefsenheisen's bottom station
      const L = Math.hypot(hutAt.x1 - hutAt.x0, hutAt.s1 - hutAt.s0), ux = (hutAt.x1 - hutAt.x0) / L, us = (hutAt.s1 - hutAt.s0) / L, x = hutAt.x0 - us * 11 - ux * 4, s = hutAt.s0 + ux * 11 - us * 4, y = yNat(x, s);
      const ry = Math.atan2(ux, us), B = builder(), R = builder();B.box(x, y + 1.1, s, 7, 3.4, 4.5, ry);
      const C = Math.cos(ry), S = Math.sin(ry), P = (a, b, h) => [x + a * C + b * S, y + h, s - a * S + b * C];
      R.quad(P(-3.9, -2.65, 2.7), P(3.9, -2.65, 2.7), P(3.9, 0, 4.4), P(-3.9, 0, 4.4));R.quad(P(3.9, 2.65, 2.7), P(-3.9, 2.65, 2.7), P(-3.9, 0, 4.4), P(3.9, 0, 4.4));
      B.tri(P(-3.5, -2.25, 2.8), P(-3.5, 2.25, 2.8), P(-3.5, 0, 4.4), [0, 0], [4.5, 0], [2.2, 1.6]);B.tri(P(3.5, -2.25, 2.8), P(3.5, 2.25, 2.8), P(3.5, 0, 4.4), [0, 0], [4.5, 0], [2.2, 1.6]);
      add(near, B.geo(), std({color: 0x8c2f23, roughness: .85}), 'Grefsenkleiva base hut');add(near, R.geo(), std({color: 0x2d2d2d, roughness: .7, side: T.DoubleSide}), 'Grefsenkleiva base hut (roof)');
      rectObstacle(x, s, C, -S, 3.6, 2.4, y - .5, y + 4.5);keepOut.push([x, s, 7]);
      poi.push({x, s, label: 'Grefsenkleiva (Oslo Skisenter)', glyph: '⛷', color: '#1565c0'});
    }
    // Floodlight masts along the lit pistes (every ~45 m, sides in turn), their lamps and the lit snow between them.
    const pistes = G.pistes, litNames = new Set(['Grefsenkleiva', 'Familieløypa', 'Tilbringerbakken', 'Trollkleiva']), masts = [], glow = [];
    for (const p of pistes) {
      const pts = pairs(p.p);let carry = 20, side = 1;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, as] = pts[i], [bx, bs] = pts[i + 1], L = Math.hypot(bx - ax, bs - as);if (L < .01) continue;const ux = (bx - ax) / L, us = (bs - as) / L;
        for (let a = 0; a < L; a += 6) for (let b = -p.w / 2 + 3; b <= p.w / 2 - 3; b += 6) glow.push([ax + ux * a - us * b, as + us * a + ux * b]);
        if (!litNames.has(p.name)) continue;
        for (let a = carry; a < L; a += 45) {masts.push([ax + ux * a - us * side * (p.w / 2 + 2.5), as + us * a + ux * side * (p.w / 2 + 2.5), 15]);side = -side;carry = a + 45 - L;}
        if (carry >= L) carry -= L;
      }
    }
    // Floodlit football pitches of the patch (the big ones; most of Oslo's are lit in the dark months).
    const pitchGlow = [];
    for (const d of world.districts) if (d.name === 'grefsen') for (const ar of d.areas) {
      if (ar.k !== 'pitch') continue;const r = pairs(ar.o), A = Math.abs(area(r));if (A < 3000) continue;
      let x0 = Infinity, x1 = -Infinity, s0 = Infinity, s1 = -Infinity;for (const [x, s] of r) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}
      const inside = (x, s) => {let c = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > s) !== (r[j][1] > s) && x < (r[j][0] - r[i][0]) * (s - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;return c;};
      for (let x = x0 + 2; x < x1; x += 5) for (let s = s0 + 2; s < s1; s += 5) if (inside(x, s)) pitchGlow.push([x, s]);
      // Six masts round it (at the corners and the middle of the long sides of its box, 3 m out).
      const cx = (x0 + x1) / 2, cs = (s0 + s1) / 2, wide = x1 - x0 > s1 - s0;
      for (const [fa, fb] of [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]) masts.push(wide ? [cx + fa * (x1 - x0) / 2, cs + fb * ((s1 - s0) / 2 + 3), 16] : [cx + fb * ((x1 - x0) / 2 + 3), cs + fa * (s1 - s0) / 2, 16]);
    }
    {
      const B = builder(), H = builder();
      for (const [x, s, h] of masts) {const y = yNat(x, s);B.box(x, y + h / 2, s, .26, h, .26);H.box(x, y + h, s, 1.4, .35, .5);rectObstacle(x, s, 1, 0, .2, .2, y - .3, y + h, 'post');keepOut.push([x, s, 3]);}
      add(near, B.geo(), steel, 'Floodlight masts');add(near, H.geo(), darkSteel, 'Floodlight masts (lamps)');
    }
    // The radio mast on the top (45 m, red lights).
    const radio = G.masts[0];
    if (radio) {
      const [x, s, h] = radio, y = yNat(x, s), B = builder();
      for (let k = 0; k < 6; k++) {const w = 1.6 - k * .2;B.box(x, y + (k + .5) * h / 6, s, w, h / 6 + .05, w);}
      both(B.geo(), std({color: 0xd9d9d6, roughness: .6, metalness: .3}), 'Grefsenkollen radio mast');rectObstacle(x, s, 1, 0, .9, .9, y - .3, y + h, 'post');keepOut.push([x, s, 6]);
    }

    // ---------------- The spruce forest ----------------
    const eye = rockY(VIEW.x, VIEW.s) + 1.62;
    // A spruce in the photo's view is cut down to its crown line under the eye (crownAt: dark crowns on the slope below the rock,
    // as in the photo, with the houses of Grefsen seen over them); when that leaves less than 1.2 m it is a low young spruce
    // within 90 m or left out.
    const keep = t => {
      for (const [x, s, r] of keepOut) if (Math.abs(t.x - x) < r && Math.abs(t.s - s) < r && Math.hypot(t.x - x, t.s - s) < r) return false;
      const g = yNat(t.x, t.s);if (!blocksView(t.x, t.s, g + t.h, eye)) return true;
      const d = Math.hypot(t.x - VIEW.x, t.s - VIEW.s);if (d < VIEW_CLEAR.around) return false;
      const room = eye - d * Math.tan(crownAt(bearing(VIEW.x, VIEW.s, t.x, t.s)) * RAD) - g;
      if (room >= 1.2) {t.h = Math.min(t.h, room);return true;}
      // On the steep slope just under the rock: low young spruces (2.4–4.8 m), a dark band over the snow as in the photo.
      if (d > 90) return false;t.h = 2.4 + 2.4 * hash3(Math.round(t.x * 4), Math.round(t.s * 4), 8);return true;
    };
    // A spruce: stacked crowns (y0 base, y1 tip, r base radius, all × the tree's size). jit: the crowns' edge goes in and out
    // and droops a little (each tier its own pattern), so the near trees read as spruce, not as a cone.
    function spruceGeo(tiers, seg, trunk, jit = 0) {
      const pos = [], nor = [], col = [], dark = new T.Color('#122016'), light = new T.Color('#22371f'), bark = new T.Color('#3b2b1f');
      const put = (p, n, c) => {pos.push(...p);nor.push(...n);col.push(c.r, c.g, c.b);};
      tiers.forEach(([y0, y1, r], ti) => {
        const hgt = y1 - y0, L = Math.hypot(hgt, r), N = a => [Math.cos(a) * hgt / L, r / L, Math.sin(a) * hgt / L];
        const rim = k => {const a = (k % seg) / seg * 2 * Math.PI + ti * .7, h1 = hash3(k % seg, ti, 41), h2 = hash3(k % seg, ti, 42);
          const rr = r * (1 + jit * (h1 - .5) * 1.1);return {a, p: [Math.cos(a) * rr, y0 - jit * hgt * .22 * h2, Math.sin(a) * rr]};};
        for (let k = 0; k < seg; k++) {const A = rim(k), B = rim(k + 1);put(A.p, N(A.a), dark);put([0, y1, 0], N((A.a + B.a) / 2), light);put(B.p, N(B.a), dark);}
      });
      if (trunk) for (let k = 0; k < 3; k++) {
        const a0 = k * Math.PI * 2 / 3, a1 = a0 + Math.PI * 2 / 3, P = (a, y) => [Math.cos(a) * trunk[0], y, Math.sin(a) * trunk[0]], n0 = [Math.cos(a0), 0, Math.sin(a0)], n1 = [Math.cos(a1), 0, Math.sin(a1)];
        put(P(a0, 0), n0, bark);put(P(a1, 0), n1, bark);put(P(a1, trunk[1]), n1, bark);put(P(a0, 0), n0, bark);put(P(a1, trunk[1]), n1, bark);put(P(a0, trunk[1]), n0, bark);
      }
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));g.setAttribute('color', new T.Float32BufferAttribute(col, 3));return g;
    }
    const detailGeo = spruceGeo([[.07, .4, .36], [.28, .6, .3], [.47, .79, .22], [.66, 1, .13]], 9, [.03, .2], .55), cheapGeo = spruceGeo([[.06, .6, .36], [.38, 1, .22]], 5, null), farGeo = spruceGeo([[.04, 1, .32]], 5, null);
    const cutMat = () => {
      const m = new T.MeshStandardMaterial({vertexColors: true, roughness: .92, metalness: 0, side: T.DoubleSide});m.userData.noSnow = true;m.userData.uCut = {value: new T.Vector2(0, 1e9)};
      m.onBeforeCompile = sh => {
        sh.uniforms.uCut = m.userData.uCut;
        sh.vertexShader = 'uniform vec2 uCut;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
          #ifdef USE_INSTANCING
          {vec4 gkI = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);float gkD = distance(gkI.xz, cameraPosition.xz);if (gkD < uCut.x || gkD > uCut.y) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);}
          #endif`);
      };
      m.customProgramCacheKey = () => 'grefsenSpruceCut1';return m;
    };
    const detailMat = new T.MeshStandardMaterial({vertexColors: true, roughness: .92, metalness: 0, side: T.DoubleSide});detailMat.userData.noSnow = true;
    const nearCheapMat = cutMat(), farCheapMat = cutMat();
    // The cheap trees: one per forest cell (its first tree, a little fuller), all of them, built once.
    const cheapList = [];
    for (let j = 0; j < F.ns; j++) for (let i = 0; i < F.nx; i++) {if (!cellSet(F, i, j)) continue;const t = cellTrees(F, i, j)[0];if (t && keep(t)) cheapList.push(t);}
    const m4 = new T.Matrix4(), q4 = new T.Quaternion(), p3 = new T.Vector3(), s3 = new T.Vector3(), Y = new T.Vector3(0, 1, 0), col = new T.Color();
    const shade = t => col.setRGB(.8 + t.c * .45, .82 + t.c * .4, .78 + t.w * .25);
    function setTree(im, k, t, fuller) {const h = t.h * (fuller ? 1.05 : 1), w = h * .45 * t.w * (fuller ? 1.12 : 1);q4.setFromAxisAngle(Y, t.c * 40);im.setMatrixAt(k, m4.compose(p3.set(t.x, yNat(t.x, t.s) - .15, t.s), q4, s3.set(w, h, w)));im.setColorAt(k, shade(t));}
    const cheap = [nearCheapMat, farCheapMat].map((mat, n) => {
      const im = new T.InstancedMesh(n ? farGeo : cheapGeo, mat, Math.max(1, cheapList.length));// (far away one cone is enough)cheapList.forEach((t, k) => setTree(im, k, t, true));im.count = cheapList.length;
      im.instanceMatrix.needsUpdate = true;if (im.instanceColor) im.instanceColor.needsUpdate = true;im.computeBoundingSphere();im.castShadow = false;im.receiveShadow = n === 0;
      im.name = n ? 'Grefsenkollen forest (far)' : 'Grefsenkollen forest (near, cheap)';(n ? farG : near).add(im);return im;
    });
    const DCAP = 9000, detail = new T.InstancedMesh(detailGeo, detailMat, DCAP);detail.count = 0;detail.castShadow = true;detail.receiveShadow = true;detail.frustumCulled = false;detail.name = 'Grefsenkollen forest (near)';near.add(detail);
    // Young spruces on the steep slope just under the viewpoint (the forest map has open rock there; the photo shows a dark band of
    // low trees over the snow, the houses seen over them): 1.6–3.4 m, 7–55 m out in the view's wedge, never on a path or road.
    const young = [];
    {
      const ways = ((world.districts.find(d => d.name === 'grefsen') || {}).roads || []).filter(r => r.p.some((v, i) => i % 2 === 0 && Math.hypot(v - VIEW.x, r.p[i + 1] - VIEW.s) < 90));
      const onWay = (x, s) => ways.some(r => {for (let i = 0; i + 3 < r.p.length; i += 2) {const ax = r.p[i], as = r.p[i + 1], bx = r.p[i + 2] - ax, bs = r.p[i + 3] - as, L2 = bx * bx + bs * bs || 1, t = Math.max(0, Math.min(1, ((x - ax) * bx + (s - as) * bs) / L2));if (Math.hypot(ax + bx * t - x, as + bs * t - s) < (r.w || 3) / 2 + 1.5) return true;}return false;});
      for (let k = 0; k < 500 && young.length < 110; k++) {
        const b = (VIEW_CLEAR.left - 4 + 80 * hash3(k, 1, 51)) * RAD, d = 7 + 48 * Math.sqrt(hash3(k, 2, 52)), x = VIEW.x + Math.sin(b) * d, s = VIEW.s - Math.cos(b) * d;
        if (onWay(x, s) || keepOut.some(([kx, ks, r]) => Math.hypot(x - kx, s - ks) < r)) continue;
        young.push({x, s, h: 1.6 + 1.8 * hash3(k, 3, 53), w: .85 + .3 * hash3(k, 4, 54), c: hash3(k, 5, 55)});
      }
      const im = new T.InstancedMesh(detailGeo, detailMat, Math.max(1, young.length));young.forEach((t, k) => setTree(im, k, t, false));im.count = young.length;
      im.instanceMatrix.needsUpdate = true;if (im.instanceColor) im.instanceColor.needsUpdate = true;im.computeBoundingSphere();im.castShadow = true;im.receiveShadow = true;im.name = 'Grefsenkollen young spruces';near.add(im);
    }
    let lastFill = null;
    function fillDetail(x, s) {
      let n = 0;const i0 = Math.floor((x - DETAIL_R - F.x0) / F.step), i1 = Math.floor((x + DETAIL_R - F.x0) / F.step), j0 = Math.floor((s - DETAIL_R - F.s0) / F.step), j1 = Math.floor((s + DETAIL_R - F.s0) / F.step), buf = [];
      for (let j = Math.max(0, j0); j <= Math.min(F.ns - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(F.nx - 1, i1); i++) {
        if (!cellSet(F, i, j)) continue;const cx = F.x0 + (i + .5) * F.step, cs = F.s0 + (j + .5) * F.step;if (Math.hypot(cx - x, cs - s) > DETAIL_R + 6) continue;
        buf.length = 0;for (const t of cellTrees(F, i, j, buf)) if (n < DCAP && keep(t)) setTree(detail, n++, t, false);
      }
      detail.count = n;detail.instanceMatrix.needsUpdate = true;if (detail.instanceColor) detail.instanceColor.needsUpdate = true;
    }
    // Trunks near a point (local) as solids for walkers and vehicles: cached per 6 m.
    let solidKey = '', solidList = [];
    function solids(pos) {
      if (!pos) return [];const l = world.toLocal(pos.x, pos.z), key = `${Math.round(l.x / 6)},${Math.round(l.s / 6)}`;if (key === solidKey) return solidList;
      solidKey = key;solidList = [];if (!(l.x > F.x0 - 20 && l.x < F.x0 + F.nx * F.step + 20 && l.s > F.s0 - 20 && l.s < F.s0 + F.ns * F.step + 20)) return solidList;
      const R = 16, buf = [];
      for (let j = Math.floor((l.s - R - F.s0) / F.step); j <= Math.floor((l.s + R - F.s0) / F.step); j++) for (let i = Math.floor((l.x - R - F.x0) / F.step); i <= Math.floor((l.x + R - F.x0) / F.step); i++) {
        buf.length = 0;for (const t of cellTrees(F, i, j, buf)) {
          if (Math.hypot(t.x - l.x, t.s - l.s) > R || !keep(t)) continue;const y = yNat(t.x, t.s), r = Math.max(.18, t.h * .45 * t.w * .03 * 1.2);
          solidList.push({points: [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => toW(t.x + a, t.s + b)), minY: y - .3, maxY: y + t.h, kind: 'tree'});
        }
      }
      for (const t of young) if (Math.hypot(t.x - l.x, t.s - l.s) < R) {const y = yNat(t.x, t.s), r = .25;solidList.push({points: [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => toW(t.x + a, t.s + b)), minY: y - .3, maxY: y + t.h, kind: 'tree'});}
      return solidList;
    }

    // ---------------- Night lights ----------------
    const fields = {pos: [], col: [], info: []}, light = (x, y, s, c, size, rank, kind) => {fields.pos.push(x, y, s);fields.col.push(...c);fields.info.push(size, rank, kind);};
    // The restaurant's windows (two storeys, one per 4 m bay, mostly lit in the evening).
    {
      const r = ringCCW;
      for (let i = 0; i < r.length; i++) {
        const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);if (L < 3) continue;const ux = (c[0] - a[0]) / L, us = (c[1] - a[1]) / L, ox = us * .35, os = -ux * .35;
        for (let u = 2; u < L - 1; u += 4) for (const h of [1.8, 5.3]) {const x = a[0] + ux * u + ox, s = a[1] + us * u + os, k = hash3(Math.round(x), Math.round(s), h);if (inCafe(x, s)) continue;light(x, eaves - 7 + h, s, [1.0 * 2.2, .64 * 2.2, .32 * 2.2], 1.5, k * .5, 0);}
      }
    }
    for (const [x, s, h] of masts) {const y = yNat(x, s) + h + .1;light(x, y, s, [2.8, 2.8, 2.6], 1.6, 0, 0);}
    // The lit snow and the lit pitches: soft points seen from afar only (in the far pass; up close the ground covers them).
    const glowF = {pos: [], col: [], info: []}, soft = (x, s, c, size) => {glowF.pos.push(x, yNat(x, s) + .8, s);glowF.col.push(...c);glowF.info.push(size, 0, 0);};
    for (const [x, s] of glow) soft(x, s, [.09, .095, .1], 6);
    for (const [x, s] of pitchGlow) soft(x, s, [.06, .068, .06], 5);
    if (radio) {const [x, s, h] = radio, y = yNat(x, s);light(x, y + h + .5, s, [3, .18, .12], 2.4, 0, 1);light(x, y + h * .55, s, [3, .18, .12], 1.8, .5, 1);}
    // Beyond the map: the Tryvann slopes are floodlit (seen from here as bright lines on the dark ridge), and
    // Tryvannstårnet has red lights. Positions from OpenStreetMap / the map (approximate, ±50 m), heights from the far land.
    const far = {pos: [], col: [], info: []}, H = world.horizon, hy = (x, s) => H && H.y ? H.y(x, s) : yNat(x, s);
    const farLine = (x0, s0, x1, s1, n, lift, c, size, spread = 0) => {for (let i = 0; i <= n; i++) {const t = i / n, x = x0 + (x1 - x0) * t + (hash(i * 7 + x0 | 0) - .5) * spread, s = s0 + (s1 - s0) * t + (hash(i * 9 + s0 | 0) - .5) * spread;far.pos.push(x, hy(x, s) + lift(t), s);far.col.push(...c);far.info.push(size, 0, 0);}};
    const FLOOD = [3, 2.95, 2.75];
    // (Holmenkollbakken lights itself since issue #193: holmenkollen-model.js.)
    farLine(-5999, -5298, -6946, -4742, 30, () => 10, FLOOD, 5, 30);// Tryvann: the slopes down toward Wyller
    farLine(-5999, -5298, -6500, -5744, 18, () => 10, FLOOD, 5, 24);// … and down to Tryvann
    for (const [h, size, rank] of [[118, 5, 0], [70, 4, .5]]) {far.pos.push(-5962, hy(-5962, -5371) + h, -5371);far.col.push(3, .16, .1);far.info.push(size, rank, 1);}
    // Colour in the carpet of lights (the photo has them): the big shops and offices at Storo and Nydalen lit blue-white, red and
    // green traffic lights where the main roads meet.
    const patch = world.districts.find(d => d.name === 'grefsen'), accent = {pos: [], col: [], info: []};
    {
      const area = r => {let A = 0;for (let i = 0; i < r.length; i++) {const a = r[i], b = r[(i + 1) % r.length];A += a[0] * b[1] - b[0] * a[1];}return Math.abs(A) / 2;};
      for (const b of patch.buildings) {
        if (!b.ring || b.ring.length < 3 || (b.h || 0) < 11) continue;const A = area(b.ring);if (A < 2500) continue;
        const c = b.ring.reduce((o, p) => [o[0] + p[0] / b.ring.length, o[1] + p[1] / b.ring.length], [0, 0]), d = Math.hypot(c[0] - VIEW.x, c[1] - VIEW.s);if (d < 500 || d > 3200) continue;
        const y0 = yNat(c[0], c[1]);for (let i = 0; i < b.ring.length; i++) {
          const p0 = b.ring[i], p1 = b.ring[(i + 1) % b.ring.length], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          for (let u = 4; u < L - 2; u += 9) for (let f = 1; f * 3.4 < b.h - 1; f += 2) {const t = u / L, x = p0[0] + (p1[0] - p0[0]) * t, s = p0[1] + (p1[1] - p0[1]) * t, k = hash3(Math.round(x), Math.round(s), f);if (k > .55) continue;
            accent.pos.push(x, y0 + f * 3.4, s);accent.col.push(...(k < .2 ? [1.7, 2.1, 2.9] : [2.4, 2.5, 2.6]));accent.info.push(1.4, k, 4);}
        }
      }
      // The villas and houses below the viewpoint (100–1100 m out in its view): one to three warm windows each, the photo's carpet
      // of small lights (the city's window points thin out near you, and a house wall's windows are too small to read from up here).
      for (const b of patch.buildings) {
        if (!b.ring || b.ring.length < 3) continue;const n0 = b.ring.length, c = b.ring.reduce((o, p) => [o[0] + p[0] / n0, o[1] + p[1] / n0], [0, 0]), d = Math.hypot(c[0] - VIEW.x, c[1] - VIEW.s);
        if (d < 100 || d > 1100) continue;const be = bearing(VIEW.x, VIEW.s, c[0], c[1]);if (be < 195 || be > 305) continue;
        const y0 = yNat(c[0], c[1]), h0 = hash3(Math.round(c[0] * 3), Math.round(c[1] * 3), 61), n = 1 + Math.floor(h0 * 2.99);
        for (let q = 0; q < n; q++) {
          const k = hash3(Math.round(c[0] * 3), Math.round(c[1] * 3), 62 + q), i = Math.floor(k * n0 * .999), p0 = b.ring[i], p1 = b.ring[(i + 1) % n0], t = .2 + .6 * hash3(i, q, Math.round(c[0])), x = p0[0] + (p1[0] - p0[0]) * t, s = p0[1] + (p1[1] - p0[1]) * t, ox = x - c[0], os = s - c[1], L = Math.hypot(ox, os) || 1;
          const up = (b.h || 7) > 6.5 && hash3(i, q, 63) > .5 ? 2.9 : 0, w = [[2.3, 1.45, .75], [2.2, 1.6, .95], [2.4, 1.3, .6]][q % 3];
          accent.pos.push(x + ox / L * .35, y0 + 1.5 + up, s + os / L * .35);accent.col.push(...w);accent.info.push(1.2, k * .5, 0);
        }
      }
      const ends = new Map(), MAIN = /^(primary|secondary|tertiary|trunk)/;
      for (const r of patch.roads) if (MAIN.test(r.k || '')) for (const i of [0, r.p.length - 2]) {const key = Math.round(r.p[i] / 6) + ',' + Math.round(r.p[i + 1] / 6);ends.set(key, (ends.get(key) || 0) + 1);}
      for (const [key, n] of ends) {
        if (n < 3) continue;const [i, j] = key.split(',').map(Number), x = i * 6, s = j * 6, k = hash3(i, j, 7);
        accent.pos.push(x, yNat(x, s) + 4.5, s);accent.col.push(...(k < .55 ? [2.6, .25, .15] : [.3, 2.4, .9]));accent.info.push(1.3, 0, 0);
      }
    }
    // The streets glow at night (the lamps make lines of light, as in the photo): a soft warm band along every street of the
    // patch, faded out near you (there the real lamp pools do it) and far off; lifted a little with distance so the coarser far
    // ground does not cover it.
    const glowMat = new T.ShaderMaterial({uniforms: {uNight: {value: 0}, uCol: {value: new T.Color(1, .74, .45)}}, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      vertexShader: 'attribute float aV;varying float vV;varying float vD;void main(){vec4 w = modelMatrix * vec4(position, 1.0);vD = distance(w.xz, cameraPosition.xz);w.y += min(vD * .004, 8.0);vV = aV;gl_Position = projectionMatrix * viewMatrix * w;}',
      fragmentShader: 'uniform float uNight;uniform vec3 uCol;varying float vV;varying float vD;void main(){float a = 1.0 - abs(vV);a *= a * uNight * smoothstep(60.0, 220.0, vD) * (1.0 - smoothstep(2600.0, 5200.0, vD));gl_FragColor = vec4(uCol * a * .34, 1.0);}'});
    {
      const pos = [], av = [], idx = [], STREET = /^(primary|secondary|tertiary|trunk|residential|unclassified|living_street)/;
      for (const r of patch.roads) {
        if (!STREET.test(r.k || '')) continue;const hw = (r.w || 6) / 2 + 2.5;
        for (let i = 0; i + 3 < r.p.length; i += 2) {
          const x0 = r.p[i], s0 = r.p[i + 1], x1 = r.p[i + 2], s1 = r.p[i + 3], L = Math.hypot(x1 - x0, s1 - s0);if (L < .5) continue;
          const nx = -(s1 - s0) / L * hw, ns = (x1 - x0) / L * hw, n = Math.max(1, Math.ceil(L / 16)), base = pos.length / 3;
          for (let k = 0; k <= n; k++) {const x = x0 + (x1 - x0) * k / n, s = s0 + (s1 - s0) * k / n;for (const side of [-1, 1]) {const px = x + nx * side, ps = s + ns * side;pos.push(px, yAt(px, ps) + .6, ps);av.push(side);}}
          for (let k = 0; k < n; k++) {const q = base + k * 2;idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);}
        }
      }
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('aV', new T.Float32BufferAttribute(av, 1));g.setIndex(idx);g.computeBoundingSphere();
      for (const [parent, name] of [[near, 'Grefsenkollen streets glow'], [farG, 'Grefsenkollen streets glow (far)']]) {const m = new T.Mesh(g, glowMat);m.name = name;m.userData.noMerge = true;m.frustumCulled = false;m.renderOrder = 3;m.visible = false;parent.add(m);glowMeshes.push(m);}
    }
    if (nightLights) {
      nightLights.addField({...fields, far: false, name: 'Night lights (Grefsenkollen)'});nightLights.addField({...fields, far: true, name: 'Night lights (Grefsenkollen, far)'});
      nightLights.addField({...glowF, far: true, name: 'Night lights (Grefsenkollen, lit snow and pitches)'});
      nightLights.addField({...accent, far: true, name: 'Night lights (Storo, Nydalen: shops, offices, traffic lights)'});
      // (the same in the near pass: the villas within its reach below the rock keep their lit windows, issue #228)
      nightLights.addField({...accent, far: false, name: 'Night lights (villas below the rock, near)'});
      nightLights.addField({...far, far: true, name: 'Night lights (Tryvann)'});
    }

    // ---------------- Map, the photo hunt, the top ----------------
    const rc = WINGS[0].c, viewW = toW(VIEW.x, VIEW.s), viewAim = toW(VIEW.x + Math.sin(VIEW.heading * RAD) * 100, VIEW.s - Math.cos(VIEW.heading * RAD) * 100);
    poi.push({x: VIEW.x, s: VIEW.s, label: 'Grefsenkollen viewpoint', glyph: '⛰', color: '#2e7d32'}, {x: 1514, s: -2514, label: 'Grefsenkollen restaurant', glyph: '🍽', color: '#5d4037'},
      {x: 1783, s: -2763, label: 'Trollvann', glyph: '≈', color: '#1565c0'});
    const atTop = (x, z) => {const l = world.toLocal(x, z);return Math.hypot(l.x - VIEW.x, l.s - VIEW.s) < 30 || Math.hypot(l.x - rc[0], l.s - rc[1]) < 70;};
    near.updateMatrixWorld(true);lib.mergeStatic(near, o => o.isInstancedMesh || !!o.userData.noMerge);
    let fillT = 0;
    function update(camera, dt = 0) {
      const nightV = lightDirector && lightDirector.gl ? lightDirector.gl.U.uWlNight.value : 0;glowMat.uniforms.uNight.value = nightV;for (const m of glowMeshes) m.visible = nightV > .01;
      const p = world.toLocal(camera.position.x, camera.position.z);
      nearCheapMat.userData.uCut.value.set(DETAIL_R - 8, camera.far);farCheapMat.userData.uCut.value.set(camera.far * .97, 1e9);
      fillT -= dt;
      const inBox = p.x > F.x0 - DETAIL_R && p.x < F.x0 + F.nx * F.step + DETAIL_R && p.s > F.s0 - DETAIL_R && p.s < F.s0 + F.ns * F.step + DETAIL_R;
      if (!inBox) {if (detail.count) {detail.count = 0;lastFill = null;}return;}
      if (!lastFill || Math.hypot(p.x - lastFill.x, p.s - lastFill.s) > 22) {lastFill = {x: p.x, s: p.s};fillDetail(p.x, p.s);}
    }
    const stats = () => ({cheap: cheapList.length, detail: detail.count, masts: masts.length, lights: (fields.pos.length + glowF.pos.length) / 3, far: far.pos.length / 3});
    return {group: near, far: farG, obstacles, floors, poi, update, solids, atTop, stats, deckY, eye,
      photoAt: {...toW(rc[0], rc[1]), y: eaves + 1}, view: {...viewW, y: eye, yaw: Math.atan2(-(viewAim.x - viewW.x), -(viewAim.z - viewW.z))}};
  }
  return {VIEW, WINGS, DECK, DETAIL_R, forest, isForest, cellTrees, bearing, blocksView, wingRects, prepare, create};
});

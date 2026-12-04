/* Realistic trees for the whole map (issue #229): one shared library that every tree system uses.
 *
 * Kinds (MODELS): Norway spruce (4 variants: forest, tall and narrow, open-grown, young), Scots pine (3), birch (3, one with
 * several stems) and broad-leaved city trees (lime 2, maple 2, chestnut 1), plus a garden bush. Each model is built in code
 * (unit height, trunk foot at the origin): a real trunk and limbs (bark textures), and foliage as alpha-tested cards with
 * needle / leaf textures painted on a canvas, normals bent outward (the crown shades as a volume) and darker inside the crown.
 *
 * Levels of detail (all instanced, no per-tree draw calls):
 *   near  within NEAR_R (60 m): the full model (one InstancedMesh per model, refilled round the camera from every tree source:
 *         the "near field"); casts shadows.
 *   mid / far  beyond it: impostors (three crossed cards and a top card, or two and a top far away) showing pictures of the
 *         near models rendered into an atlas at the start (and again when the season changes), lit with bent normals.
 *   Near and impostor swap over an 8 m band with a screen-space dither (no popping). Impostor meshes are cut by distance in the
 *   vertex shader (no CPU work per frame).
 * Wind: a gentle sway and leaf flutter in the vertex shader (near models only). Winter: snow on the top of the spruce and pine
 * branches and on limbs; broad-leaved trees and birches bare (the same cards show twigs). Autumn colours in late September to
 * early November when the game runs on the real date (Real light). Night: the lights of the game; dark crowns, ragged tiers.
 *
 * Pure (Node-tested, tests/tree-models.test.cjs): MODELS, MIX, NEAR_R, FADE, look(x, s, mix, h), pickModel(mix, u),
 *   lodAt(d, far), season({month, day, real, snow}), build(model) (vertex arrays), impostorGeometry(planes), hash.
 * Browser: TreeModels.create(T, {renderer}) -> kit (see the end of the file and docs/HANDOFF.md "Trees").
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TreeModels = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const NEAR_R = 60, FADE = 8, TAU = Math.PI * 2;
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  const hashXS = (x, s, k) => hash(Math.imul(Math.round(x * 20) | 0, 73856093) ^ Math.imul(Math.round(s * 20) | 0, 19349663) ^ Math.imul(k + 1, 83492791));
  const rng = seed => {let a = (seed >>> 0) || 1;return () => {a = (a + 0x6D2B79F5) >>> 0;let t = a;t = Math.imul(t ^ (t >>> 15), t | 1);t ^= t + Math.imul(t ^ (t >>> 7), t | 61);return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};};

  // ---------------- The models ----------------
  // kind: spruce | pine | birch | broad | bush; species (for the mixes); p: the shape's numbers (unit height).
  const MODELS = [
    {id: 'spruce-forest', kind: 'spruce', species: 'spruce', p: {yb: .2, R: .15, whorls: 19, nb: 5, droop: .55, gap: .14, curtain: .55, seed: 11}},
    {id: 'spruce-tall', kind: 'spruce', species: 'spruce', p: {yb: .3, R: .12, whorls: 18, nb: 4, droop: .6, gap: .2, curtain: .5, seed: 12}},
    {id: 'spruce-open', kind: 'spruce', species: 'spruce', p: {yb: .04, R: .2, whorls: 21, nb: 5, droop: .5, gap: .08, curtain: .65, seed: 13}},
    {id: 'spruce-young', kind: 'spruce', species: 'spruce', p: {yb: .08, R: .18, whorls: 13, nb: 4, droop: .35, gap: .18, curtain: .3, seed: 14}},
    {id: 'pine-a', kind: 'pine', species: 'pine', p: {yb: .62, limbs: 13, spread: .2, seed: 21}},
    {id: 'pine-b', kind: 'pine', species: 'pine', p: {yb: .55, limbs: 14, spread: .24, seed: 22}},
    {id: 'pine-c', kind: 'pine', species: 'pine', p: {yb: .68, limbs: 12, spread: .17, seed: 23}},
    {id: 'birch-a', kind: 'birch', species: 'birch', p: {stems: 1, yb: .32, R: .19, seed: 31}},
    {id: 'birch-b', kind: 'birch', species: 'birch', p: {stems: 1, yb: .4, R: .16, seed: 32}},
    {id: 'birch-c', kind: 'birch', species: 'birch', p: {stems: 3, yb: .3, R: .23, seed: 33}},
    {id: 'lime-a', kind: 'broad', species: 'lime', p: {fork: .36, rx: .27, ry: .37, cy: .64, limbs: 4, cards: 80, leaf: 'lime', seed: 41}},
    {id: 'lime-b', kind: 'broad', species: 'lime', p: {fork: .42, rx: .24, ry: .34, cy: .66, limbs: 5, cards: 74, leaf: 'lime', seed: 42}},
    {id: 'maple-a', kind: 'broad', species: 'maple', p: {fork: .3, rx: .34, ry: .33, cy: .63, limbs: 4, cards: 82, leaf: 'maple', seed: 51}},
    {id: 'maple-b', kind: 'broad', species: 'maple', p: {fork: .34, rx: .3, ry: .3, cy: .66, limbs: 3, cards: 72, leaf: 'maple', seed: 52}},
    {id: 'chestnut', kind: 'broad', species: 'chestnut', p: {fork: .28, rx: .37, ry: .34, cy: .6, limbs: 5, cards: 86, leaf: 'chestnut', seed: 61}},
    {id: 'bush', kind: 'bush', species: 'bush', p: {cards: 34, seed: 71}}
  ];
  const TREE_MODELS = MODELS.filter(m => m.kind !== 'bush').length;// (15: the impostor atlas has 16 cells)
  const SPECIES = {};MODELS.forEach((m, i) => {if (m.kind !== 'bush') (SPECIES[m.species] = SPECIES[m.species] || []).push(i);});
  // Which trees grow where (shares of each species).
  const MIX = {
    city: {lime: .3, maple: .26, chestnut: .1, birch: .26, spruce: .05, pine: .03},
    villa: {birch: .28, spruce: .26, pine: .14, maple: .13, lime: .11, chestnut: .08},
    wood: {spruce: .44, pine: .17, birch: .26, maple: .08, lime: .05},
    forest: {spruce: .85, pine: .11, birch: .04},
    edge: {spruce: .6, pine: .14, birch: .26},
    spruce: {spruce: 1},
    broad: {lime: .4, maple: .45, chestnut: .15}
  };
  function pickModel(mix, u, v = u * 7.31 % 1) {
    const M = MIX[mix] || MIX.city;let acc = 0, sp = null;const keys = Object.keys(M), total = keys.reduce((a, k) => a + M[k], 0);
    for (const k of keys) {acc += M[k] / total;if (u < acc) {sp = k;break;}}
    if (!sp) sp = keys[keys.length - 1];
    const list = SPECIES[sp];return list[Math.min(list.length - 1, Math.floor(v * list.length))];
  }
  // One tree's look from its place (stable): model, width factor, turn, lean, colour.
  function look(x, s, mix = 'city', h = 0, model = -1) {
    const a = hashXS(x, s, 1), b = hashXS(x, s, 2), c = hashXS(x, s, 3), d = hashXS(x, s, 4), e = hashXS(x, s, 5);
    const m = model >= 0 ? model : pickModel(mix, a, b), kind = MODELS[m].kind, leanMax = kind === 'spruce' ? .025 : kind === 'pine' ? .06 : .05;
    // Young spruces under ~5 m are the young model when the mix allows it (fuller, branches to the ground).
    const mm = kind === 'spruce' && h > 0 && h < 5.5 && model < 0 ? 3 : m;
    const t = .86 + .26 * e;// brightness
    const hue = (c - .5) * .1;
    return {m: mm, w: .86 + .28 * c, a: d * TAU, lx: (a * 9.7 % 1 - .5) * 2 * leanMax, lz: (b * 5.3 % 1 - .5) * 2 * leanMax,
      tint: [t * (1 + hue), t * (1 + hue * .3), t * (1 - hue * .6)]};
  }
  // Level of detail at distance d (metres): 0 near model, 1 impostor in the near pass, 2 impostor in the far pass.
  const lodAt = (d, far = 450) => d < NEAR_R ? 0 : d < far ? 1 : 2;
  // The season of the leaves: bare (0..1, leaves gone), autumn (0..1, colours). Real dates only with Real light; snow lying makes
  // the broad-leaved trees bare whatever the date.
  function season({month = 7, day = 1, real = false, snow = 0} = {}) {
    let bare = Math.min(1, Math.max(0, (snow - .08) / .12)), autumn = 0;
    if (real) {
      const doy = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][Math.max(0, Math.min(11, month - 1))] + day;// day of the year (no leap day)
      // Leaves turn from 20 Sep (263), strongest mid-October (288), gone by 8 Nov (312); bare until the buds break, 28 Apr (118).
      if (doy >= 312 || doy < 118) bare = 1;
      else if (doy >= 263) {autumn = Math.min(1, (doy - 263) / 25);if (doy > 300) bare = Math.max(bare, (doy - 300) / 12);}
    }
    return {bare: +bare.toFixed(3), autumn: +autumn.toFixed(3), snow: Math.max(0, Math.min(1, snow))};
  }

  // ---------------- Geometry (pure): unit height, trunk foot at the origin ----------------
  // Texture atlas (1024², 4 × 4 cells of 256 px): where each kind of card takes its picture from. The bare cell (twigs) is where a
  // leaf card looks in winter.
  const CELL = {sprayA: [0, 0], sprayB: [1, 0], curtain: [2, 0], core: [3, 0], tuftA: [0, 1], tuftB: [1, 1], birch: [2, 1], birchTwig: [3, 1],
    lime: [0, 2], maple: [1, 2], chestnut: [2, 2], twig: [3, 2], bush: [0, 3], spire: [1, 3], bushTwig: [2, 3], pineCore: [3, 3]};
  const BARE = {birch: 'birchTwig', lime: 'twig', maple: 'twig', chestnut: 'twig'};// (bushes keep their leaves: bare bushes read as litter)
  const PAD = 3 / 256;
  // fu across the picture (0 left, 1 right), fv up it (0 the bottom: a branch's root, 1 its tip); canvas pictures, flipY.
  const cellUV = (cell, fu, fv) => {const [cx, cy] = CELL[cell];return [(cx + PAD + fu * (1 - 2 * PAD)) / 4, 1 - (cy + 1 - PAD - fv * (1 - 2 * PAD)) / 4];};
  // Card types (aTree.x): 0 bark, 1 evergreen needles, 2 leaves (bare in winter).
  function meshBuilder() {
    const pos = [], nor = [], uvA = [], uvB = [], col = [], info = [], idx = [];
    const api = {
      v(p, n, uv, ub, c, inf) {pos.push(p[0], p[1], p[2]);const l = Math.hypot(n[0], n[1], n[2]) || 1;nor.push(n[0] / l, n[1] / l, n[2] / l);uvA.push(uv[0], uv[1]);uvB.push(ub[0], ub[1]);col.push(c, c, c);info.push(inf[0], inf[1], inf[2]);return pos.length / 3 - 1;},
      tri(a, b, c) {idx.push(a, b, c);},
      get count() {return pos.length / 3;},
      out() {return {pos: new Float32Array(pos), nor: new Float32Array(nor), uvA: new Float32Array(uvA), uvB: new Float32Array(uvB), col: new Float32Array(col), info: new Float32Array(info), index: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)};}
    };
    return api;
  }
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => mul(a, 1 / (len(a) || 1));
  // Rotate v round the unit axis k by angle t (Rodrigues).
  const rot = (v, k, t) => {const c = Math.cos(t), s = Math.sin(t), d = v[0] * k[0] + v[1] * k[1] + v[2] * k[2], x = cross(k, v);return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)];};
  // A tapered tube along a path of [x, y, z, r] (bark; u round it in repeats of `ru`, v along it in metres-of-unit × rv).
  function tube(M, path, sides, ao = .8, ru = 2, rv = 14) {
    let v0 = 0;const rings = [];
    for (let i = 0; i < path.length; i++) {
      const p = path[i], q = path[Math.min(path.length - 1, i + 1)], o = path[Math.max(0, i - 1)], dir = norm(sub(q, o).slice(0, 3).length ? [q[0] - o[0], q[1] - o[1], q[2] - o[2]] : [0, 1, 0]);
      const ref = Math.abs(dir[1]) < .9 ? [0, 1, 0] : [1, 0, 0], e1 = norm(cross(dir, ref)), e2 = cross(dir, e1);
      if (i > 0) v0 += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1], p[2] - path[i - 1][2]);
      const ring = [];
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * TAU, n = add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a)));
        ring.push(M.v(add(p, mul(n, p[3])), n, [k / sides * ru, v0 * rv], [0, 0], ao * (.75 + .25 * Math.min(1, p[1] * 3)), [0, 0, 0]));
      }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k];M.tri(a, d, c);M.tri(a, c, b);}
  }
  // A card strip along points P (the picture's fv from 0 at P[0] to 1 at the end), widths W, the card's width axis `side`
  // (unit); normals bent: nf(p) -> normal; ao(p, f) -> shade; type, wind(f), up = how much the card faces up (snow).
  function strip(M, P, W, side, cell, nf, ao, type, up, wind = f => f) {
    const bare = BARE[cell], ids = [];
    for (let i = 0; i < P.length; i++) {
      const f = i / (P.length - 1), row = [];
      for (const fu of [0, 1]) {const p = add(P[i], mul(side, (fu - .5) * W[i]));row.push(M.v(p, nf(p, f), cellUV(cell, fu, f), bare ? cellUV(bare, fu, f) : cellUV(cell, fu, f), ao(p, f), [type, wind(f), up]));}
      ids.push(row);
    }
    // The front (counter-clockwise) side faces up: snow lies on it (side × along points up for a card that lies flat).
    for (let i = 0; i + 1 < ids.length; i++) {const [a, b] = ids[i], [d, c] = ids[i + 1];M.tri(a, b, c);M.tri(a, c, d);}
  }
  // A flat card centred at c with axes u (fu) and v (fv), half sizes.
  function card(M, c, u, v, hu, hv, cell, nf, ao, type, up, windAt = .8) {
    const bare = BARE[cell], ids = [];
    for (const [fu, fv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {const p = add(c, add(mul(u, (fu * 2 - 1) * hu), mul(v, (fv * 2 - 1) * hv)));ids.push(M.v(p, nf(p), cellUV(cell, fu, fv), bare ? cellUV(bare, fu, fv) : cellUV(cell, fu, fv), ao(p), [type, windAt * (.6 + .4 * fv), up]));}
    M.tri(ids[0], ids[1], ids[2]);M.tri(ids[0], ids[2], ids[3]);
  }
  const horiz = p => Math.hypot(p[0], p[2]);

  function buildSpruce(P) {
    const r = rng(P.seed * 7919), M = meshBuilder(), top = .985, H = top - P.yb;
    const prof = t => Math.pow(Math.max(0, 1 - t), .82) * (1 + .06 * Math.sin(t * 9 + P.seed));// crown radius / R up the crown
    tube(M, [[0, -.02, 0, .0135], [0, .3, 0, .0095], [.002, .62, .001, .006], [0, .86, 0, .0032], [0, top, 0, .0012]], 6, .85, 2, 16);
    const nf = (p, up) => {const h = horiz(p), t = Math.max(0, (p[1] - P.yb) / H);return h < 1e-4 ? [0, 1, 0] : [p[0] / h, up + .3 * t, p[2] / h];};
    const aoAt = (p, rl) => (.5 + .5 * Math.pow(Math.min(1, horiz(p) / Math.max(.02, rl)), .75)) * (.78 + .22 * Math.min(1, Math.max(0, (p[1] - P.yb) / H)));
    // The core: two crossed planes with a picture of a dense, dark crown (nothing to see through near the trunk).
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI / 2 + r(), u = [Math.cos(a), 0, Math.sin(a)], w = P.R * .62, y0 = P.yb + .01, y1 = top - .02;
      card(M, [0, (y0 + y1) / 2, 0], u, [0, 1, 0], w, (y1 - y0) / 2, 'core', p => nf(p, .35), p => .42 * aoAt(p, w * 1.2) + .06, 1, .1, .1);
    }
    // The whorls: branches out from the trunk, drooping (more low in the crown), their tips turning up a little; gaps and
    // longer / shorter ones make the ragged tiers; under the lower branches hanging branchlets (curtain cards).
    for (let i = 0; i < P.whorls; i++) {
      const t = Math.min(.97, (i + .35 + r() * .5) / P.whorls), y = P.yb + t * H, Rl = P.R * prof(t), nb = t > .82 ? 3 : P.nb, a0 = r() * TAU;
      for (let b = 0; b < nb; b++) {
        if (r() < P.gap * (t < .15 ? .4 : 1)) continue;
        const a = a0 + b * TAU / nb + (r() - .5) * .9, dir = [Math.cos(a), 0, Math.sin(a)], L = Math.max(.018, Rl * (.72 + .5 * r()) + .01);
        const droop = (P.droop * (1 - t) * (.55 + .9 * r()) - .22 * t) * L, root = [dir[0] * .008, y + (r() - .5) * .012, dir[2] * .008];
        const segs = L > .06 ? 3 : 2, pts = [];
        for (let k = 0; k <= segs; k++) {const f = k / segs, dy = droop * f * f - (f > .7 ? (f - .7) * .25 * L * (1 - t) : 0) + L * .08 * f * (1 - f);pts.push(add(root, [dir[0] * L * f, -dy, dir[2] * L * f]));}
        const roll = (r() - .5) * .7, side = rot(norm(cross([0, 1, 0], dir)), dir, roll), up = Math.abs(rot([0, 1, 0], dir, roll)[1]);
        const wd = L * (.68 + .25 * r()), W = pts.map((_, k) => wd * [.3, .9, 1, .72][Math.round(k / segs * 3)]);
        strip(M, pts, W, mul(side, -1), r() < .5 ? 'sprayA' : 'sprayB', (p, f) => nf(p, .3 + .25 * f), p => aoAt(p, Rl), 1, up * .9, f => .1 + .9 * f);
        if (t < .78 && r() < P.curtain && L > .03) {
          // hanging branchlets under the outer half of the branch
          const m0 = pts[Math.floor(segs / 2)], m1 = pts[segs], hang = L * (.32 + .2 * r()), P2 = [m0, m1], down = [0, -1, 0];
          const ids = [];
          for (const q of P2) ids.push([q, add(q, add(mul(down, hang), mul(dir, hang * .15)))]);
          const sideC = norm(sub(m1, m0));const nb2 = (p, f) => nf(p, .1);
          const c0 = M.v(ids[0][0], nb2(ids[0][0]), cellUV('curtain', 0, 1), cellUV('curtain', 0, 1), aoAt(ids[0][0], Rl), [1, .5, 0]);
          const c1 = M.v(ids[1][0], nb2(ids[1][0]), cellUV('curtain', 1, 1), cellUV('curtain', 1, 1), aoAt(ids[1][0], Rl), [1, 1, 0]);
          const c2 = M.v(ids[1][1], nb2(ids[1][1]), cellUV('curtain', 1, 0), cellUV('curtain', 1, 0), aoAt(ids[1][1], Rl) * .85, [1, 1, 0]);
          const c3 = M.v(ids[0][1], nb2(ids[0][1]), cellUV('curtain', 0, 0), cellUV('curtain', 0, 0), aoAt(ids[0][1], Rl) * .85, [1, .7, 0]);
          M.tri(c0, c1, c2);M.tri(c0, c2, c3);void sideC;
        }
      }
    }
    // The leader: two crossed small cards at the top.
    for (let k = 0; k < 2; k++) {const a = k * Math.PI / 2 + .4, u = [Math.cos(a), 0, Math.sin(a)];card(M, [0, top - .035, 0], u, [0, 1, 0], .022, .045, 'spire', p => nf(p, .6), () => 1, 1, .2, .6);}
    return {M, R: P.R * 1.12, topY: P.yb + H * .3, crownY: P.yb};
  }

  function buildPine(P) {
    const r = rng(P.seed * 7919), M = meshBuilder(), top = .99, c = [0, (P.yb + top) / 2, 0];
    // a tall, slightly sinuous trunk
    const path = [];for (let k = 0; k <= 6; k++) {const y = k / 6 * top;path.push([Math.sin(k * 1.7 + P.seed) * .008 * (k / 6), y, Math.cos(k * 1.3 + P.seed) * .007 * (k / 6), .015 * (1 - .7 * y / top) + .002]);}
    tube(M, path, 7, .85, 2, 14);
    const trunkAt = y => {const f = Math.min(1, y / top) * 6, k = Math.min(5, Math.floor(f)), u = f - k, a = path[k], b = path[k + 1];return [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u];};
    const nf = p => {const d = sub(p, c);return [d[0], d[1] * .7 + .12, d[2]];};
    const ao = p => {const d = sub(p, c), e = Math.hypot(d[0] / P.spread, d[1] / ((top - P.yb) * .6), d[2] / P.spread);return .42 + .58 * Math.min(1, Math.pow(e, .9));};
    // a few dead stubs below the crown
    for (let k = 0; k < 4; k++) {const y = P.yb * (.45 + .5 * r()), a = r() * TAU, o = trunkAt(y), d = [Math.cos(a), .15, Math.sin(a)];tube(M, [[o[0], o[1], o[2], .0025], [o[0] + d[0] * .03, o[1] + .005, o[2] + d[2] * .03, .0008]], 3, .7, 1, 10);}
    const clump = (q, size, up) => {
      const a = r() * TAU, u = [Math.cos(a), 0, Math.sin(a)], w = [-u[2], 0, u[0]], tilt = .25 + .3 * r();
      card(M, q, u, norm(add(w, [0, tilt, 0])), size, size * .85, r() < .5 ? 'tuftA' : 'tuftB', nf, ao, 1, .8 * up, .8);
      card(M, add(q, [0, size * .15, 0]), norm(add(u, [0, .9, 0])), w, size * .8, size * .9, r() < .5 ? 'tuftB' : 'tuftA', nf, ao, 1, .35 * up, .8);
    };
    for (let i = 0; i < P.limbs; i++) {
      const t = (i + .3 + .4 * r()) / P.limbs, y = P.yb + t * (top - P.yb - .05), a = i * 2.39996 + r() * .6, el = (.15 + .55 * t + .2 * r()) * Math.PI / 2 * .7;
      const L = P.spread * (1.05 - .55 * t) * (.75 + .45 * r()), o = trunkAt(y), d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
      const mid = add(o, add(mul(d, L * .55), [0, -.02 * (1 - t), 0])), end = add(o, mul(d, L));
      tube(M, [[o[0], o[1], o[2], .0055 * (1.2 - t * .5)], [mid[0], mid[1], mid[2], .0035], [end[0], end[1], end[2], .0015]], 4, .75, 1, 12);
      const n = 3 + Math.round(r() * 2);
      for (let k = 0; k < n; k++) {const f = .35 + .65 * (k + 1) / n, q = add(add(o, mul(d, L * f)), [(r() - .5) * .05, .015 + (r() - .5) * .025, (r() - .5) * .05]);clump(q, .055 + .04 * r() * (1.2 - t * .5), 1);}
    }
    for (let k = 0; k < 3; k++) clump([trunkAt(top - .03)[0] + (r() - .5) * .04, top - .03 - k * .02, trunkAt(top - .03)[2] + (r() - .5) * .04], .06, 1);
    return {M, R: P.spread * 1.25, topY: P.yb + (top - P.yb) * .55, crownY: P.yb};
  }

  function buildBirch(P) {
    const r = rng(P.seed * 7919), M = meshBuilder(), c = [0, (P.yb + 1) / 2 + .04, 0], ry = (1 - P.yb) / 2;
    const nf = p => {const d = sub(p, c);return [d[0] / P.R, d[1] / ry * .6 + .25, d[2] / P.R];};
    const ao = p => {const d = sub(p, c), e = Math.hypot(d[0] / P.R, d[1] / ry, d[2] / P.R);return .5 + .5 * Math.min(1, Math.pow(e, 1.1));};
    const stems = [];
    for (let s = 0; s < P.stems; s++) {
      const a = s * TAU / P.stems + r(), lean = P.stems > 1 ? .05 + .04 * r() : .012, path = [];
      for (let k = 0; k <= 6; k++) {const y = k / 6 * .97, f = y;path.push([Math.cos(a) * lean * f + Math.sin(k * 1.9 + s) * .004, y, Math.sin(a) * lean * f + Math.cos(k * 1.4 + s) * .004, (P.stems > 1 ? .0085 : .011) * (1 - .78 * f) + .0012]);}
      tube(M, path, 6, .95, 2, 14);stems.push(path);
    }
    const stemAt = (path, y) => {const f = Math.min(.999, y / .97) * 6, k = Math.floor(f), u = f - k, a = path[k], b = path[k + 1];return [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u];};
    // Branches go up and out at a steep angle; their thin twigs hang: leaf cards hang down along them.
    const nBr = 11 + Math.round(r() * 4);
    for (let i = 0; i < nBr; i++) {
      const path = stems[i % stems.length], t = (i + .5) / nBr, y = P.yb + t * (.92 - P.yb), a = i * 2.39996 + r() * .5, o = stemAt(path, y);
      const L = P.R * (1.1 - .55 * t) * (.8 + .4 * r()) + .04, up = .55 + .35 * t, d = norm([Math.cos(a), up, Math.sin(a)]), end = add(o, mul(d, L)), mid = add(o, add(mul(d, L * .5), [0, .015, 0]));
      tube(M, [[o[0], o[1], o[2], .0032], [mid[0], mid[1], mid[2], .002], [end[0], end[1], end[2], .0009]], 3, .8, 1, 12);
      const n = 5 + Math.round(r() * 2);
      for (let k = 0; k < n; k++) {
        const f = .3 + .7 * (k + .5) / n, q = add(o, mul(d, L * f)), hang = .06 + .05 * r(), side = norm([-d[2] + (r() - .5) * .5, 0, d[0] + (r() - .5) * .5]);
        const out = norm([d[0], 0, d[2]]), down = norm(add([0, -1, 0], mul(out, .25 + .2 * r())));
        card(M, add(q, mul(down, hang * .9)), side, mul(down, -1), .026 + .014 * r(), hang, 'birch', nf, ao, 2, .2, 1);
      }
    }
    // some fill on the crown's shell
    for (let k = 0; k < 26; k++) {
      const a = r() * TAU, e = (r() - .3) * 1.2, q = add(c, [Math.cos(a) * P.R * .8 * Math.cos(e), Math.sin(e) * ry * .8, Math.sin(a) * P.R * .8 * Math.cos(e)]);
      const n = norm(sub(q, c)), u = norm(cross(n, [0, 1, 0])), v = cross(u, n);
      card(M, q, u, mul(v, -1), .05, .07, 'birch', nf, ao, 2, .3, 1);
    }
    return {M, R: P.R * 1.25, topY: c[1], crownY: P.yb};
  }

  function buildBroad(P) {
    const r = rng(P.seed * 7919), M = meshBuilder(), c = [0, P.cy, 0];
    const nf = p => {const d = sub(p, c);return [d[0] / P.rx, d[1] / P.ry * .8 + .3, d[2] / P.rx];};
    const ell = p => {const d = sub(p, c);return Math.hypot(d[0] / P.rx, d[1] / P.ry, d[2] / P.rx);};
    const ao = p => (.36 + .64 * Math.min(1, Math.pow(ell(p), 1.4))) * (.82 + .18 * Math.min(1, Math.max(0, (p[1] - c[1]) / P.ry + .5)));
    const inside = (p, k = .88) => {const e = ell(p);return e > k ? add(c, mul(sub(p, c), k / e)) : p;};
    // trunk to the fork, a little bent
    const lean = [(r() - .5) * .03, 0, (r() - .5) * .03], fork = [lean[0], P.fork, lean[2]];
    tube(M, [[0, -.02, 0, .022], [0, .05, 0, .017], [lean[0] * .5, P.fork * .55, lean[2] * .5, .015], [fork[0], fork[1], fork[2], .013]], 8, .85, 3, 12);
    const tips = [];
    for (let i = 0; i < P.limbs; i++) {
      const a = i * TAU / P.limbs + r() * .8, out = .45 + .3 * r(), d = norm([Math.cos(a) * out, 1, Math.sin(a) * out]);
      const L = (P.cy - P.fork) * (1 + .5 * r()) + P.ry * .35, mid = inside(add(fork, add(mul(d, L * .55), [Math.cos(a) * .03, 0, Math.sin(a) * .03])), .7), end = inside(add(fork, mul(d, L)), .78);
      tube(M, [[fork[0], fork[1], fork[2], .0095], [mid[0], mid[1], mid[2], .0065], [end[0], end[1], end[2], .0038]], 6, .8, 2, 12);
      // two or three sub-branches from the limb
      for (let k = 0; k < 2 + (r() < .5 ? 1 : 0); k++) {
        const from = k === 0 ? mid : end, b = a + (r() - .5) * 2.2, up = .2 + .9 * r(), sd = norm([Math.cos(b), up, Math.sin(b)]), sl = P.rx * (.45 + .45 * r());
        const sEnd = inside(add(from, mul(sd, sl))), sMid = inside(add(from, add(mul(sd, sl * .5), [0, .01, 0])), .8);
        tube(M, [[from[0], from[1], from[2], .0042], [sMid[0], sMid[1], sMid[2], .0027], [sEnd[0], sEnd[1], sEnd[2], .001]], 4, .75, 1, 12);
        tips.push(sEnd, sMid);
      }
      tips.push(end);
    }
    // Leaf clumps: round the branch tips and over the crown's shell (a full, rounded crown with depth and holes).
    const leaf = P.leaf, put = q => {
      const n = norm(sub(q, c)), t1 = norm(cross(n, Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), t2 = cross(n, t1), sp = r() * TAU;
      const tilt = (r() - .5) * 1.4, nn = norm(add(n, mul(t1, tilt))), u = norm(add(mul(t1, Math.cos(sp)), mul(t2, Math.sin(sp)))), v = norm(cross(nn, u));
      const s = (.075 + .05 * r()) * (P.rx / .3);
      card(M, q, u, v, s, s, leaf, nf, ao, 2, Math.max(0, nn[1]) * .5, 1);
    };
    for (const q of tips) for (let k = 0; k < 2; k++) put(add(q, [(r() - .5) * .08, (r() - .4) * .06, (r() - .5) * .08]));
    for (let k = tips.length * 2; k < P.cards; k++) {
      const a = r() * TAU, e = Math.asin(r() * 1.7 - .7), f = r() < .25 ? .3 + .3 * r() : .55 + .45 * Math.sqrt(r());
      put(add(c, [Math.cos(a) * Math.cos(e) * P.rx * f, Math.sin(e) * P.ry * f, Math.sin(a) * Math.cos(e) * P.rx * f]));
    }
    return {M, R: P.rx * 1.22, topY: P.cy, crownY: P.cy - P.ry};
  }

  function buildBush(P) {
    const r = rng(P.seed * 7919), M = meshBuilder(), c = [0, .35, 0];
    const nf = p => {const d = sub(p, c);return [d[0], d[1] * .8 + .3, d[2]];};
    const ao = p => .45 + .55 * Math.min(1, len(sub(p, c)) / .9);
    for (let k = 0; k < P.cards; k++) {
      const a = r() * TAU, e = Math.asin(r() * 1.3 - .3), f = .45 + .55 * Math.sqrt(r()), q = add(c, [Math.cos(a) * Math.cos(e) * f, Math.sin(e) * .55 * f, Math.sin(a) * Math.cos(e) * f]);
      const n = norm(sub(q, c)), t1 = norm(cross(n, [0, 1, 0])), t2 = cross(n, t1), sp = r() * TAU, u = norm(add(mul(t1, Math.cos(sp)), mul(t2, Math.sin(sp)))), v = norm(cross(n, u));
      card(M, q, u, v, .3 + .12 * r(), .3 + .12 * r(), 'bush', nf, ao, 2, .4, .6);
    }
    return {M, R: 1.1, topY: .5, crownY: 0};
  }

  const BUILD = {spruce: buildSpruce, pine: buildPine, birch: buildBirch, broad: buildBroad, bush: buildBush};
  // The model's vertex arrays and its size for the impostor: R (half width in units of height), topY (the top card's height).
  function build(model) {const m = typeof model === 'number' ? MODELS[model] : model, b = BUILD[m.kind](m.p);return {...b.M.out(), R: b.R, topY: b.topY, crownY: b.crownY};}

  // Impostor geometry: `planes` vertical cards through the trunk axis plus one flat card on top; x, z in units of the model's R
  // (scaled in the shader), y 0..1. aImpV = (card: 0.. planes - 1 side, 9 top; fu; fv).
  function impostorGeometry(planes = 3) {
    const pos = [], iv = [], idx = [];
    for (let k = 0; k < planes; k++) {
      const a = k * Math.PI / planes, cx = Math.cos(a), cz = Math.sin(a), b = pos.length / 3;
      for (const [fu, fv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {pos.push((fu * 2 - 1) * cx, fv, (fu * 2 - 1) * cz);iv.push(k, fu, fv);}
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    {const b = pos.length / 3;for (const [fu, fv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {pos.push(fu * 2 - 1, 0, -(fv * 2 - 1));iv.push(9, fu, fv);}idx.push(b, b + 1, b + 2, b, b + 2, b + 3);}
    return {pos: new Float32Array(pos), iv: new Float32Array(iv), index: new Uint16Array(idx)};
  }

  const pure = {MODELS, TREE_MODELS, SPECIES, MIX, NEAR_R, FADE, CELL, hash, hashXS, pickModel, look, lodAt, season, build, impostorGeometry};
  if (typeof window === 'undefined' || !window.THREE) return pure;
  return Object.assign(pure, {create: (T, opts) => createKit(T, opts)});

  // ======================================================================================================================
  // Browser
  // ======================================================================================================================
  function createKit(T, {renderer = null} = {}) {
    const R = rng(229);
    // ---------------- Pictures painted in code ----------------
    const canvas = (w, h) => {const c = document.createElement('canvas');c.width = w;c.height = h;return c;};
    const pick = a => a[Math.floor(R() * a.length)];
    const SPRUCE = ['#1c3426', '#22402d', '#294a33', '#30553a', '#3a6142', '#466e48', '#567c4f'], PINE = ['#2c4632', '#36523b', '#405e43', '#4b6b4a', '#567752', '#62835a'];
    const twigCol = ['#3a2b20', '#4a3626', '#2f241b'];
    // A line from a to b with needles along it (both sides, pointing forward), dark at the root, lighter to the tip.
    function needled(x, ax, ay, bx, by, nl, pal, dens = 1, spread = 1.1) {
      const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / (L || 1), uy = (by - ay) / (L || 1), n = Math.max(2, Math.round(L / 3.2 * dens));
      x.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const f = i / n, px = ax + (bx - ax) * f, py = ay + (by - ay) * f, l = nl * (1 - .35 * f) * (.75 + .5 * R());
        for (const sd of [-1, 1]) {
          const ang = sd * (spread + (R() - .5) * .5), c = Math.cos(ang), s = Math.sin(ang), dx = ux * c - uy * s, dy = ux * s + uy * c;
          x.strokeStyle = pal[Math.min(pal.length - 1, Math.floor((f * .6 + R() * .55) * pal.length))];x.lineWidth = 1.3 + R() * .9;
          x.beginPath();x.moveTo(px, py);x.lineTo(px + dx * l, py + dy * l);x.stroke();
        }
      }
      x.strokeStyle = pick(twigCol);x.lineWidth = 1.2;x.beginPath();x.moveTo(ax, ay);x.lineTo(bx, by);x.stroke();
    }
    // A spruce branch seen from above: the axis up the cell, side twigs at ~50° (longest in the middle), all needled.
    function spray(x, ox, oy, S, curve) {
      const cx = ox + S / 2, y0 = oy + S - 6, y1 = oy + 8, at = t => [cx + Math.sin(t * 2.2 + curve) * 7 * t, y0 - (y0 - y1) * t];
      const twigs = [];
      for (let k = 0; k < 17; k++) {
        const t = .05 + k * .056, [px, py] = at(t), sd = k % 2 ? 1 : -1, L = S * .4 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08 + .04)), .75) * (.8 + .35 * R());
        const ang = -Math.PI / 2 + sd * (.75 + R() * .3), ex = px + Math.cos(ang) * L, ey = py + Math.sin(ang) * L;
        twigs.push([px, py, ex, ey, L]);
      }
      // dark under-layer first (gives depth), then the twigs, then the light new shoots at the tips
      for (const [px, py, ex, ey, L] of twigs) needled(x, px, py, ex, ey, 9, SPRUCE.slice(0, 4), 1.1, 1.0);
      for (const [px, py, ex, ey, L] of twigs) {
        needled(x, px, py, ex, ey, 8, SPRUCE.slice(1), 1, 1.15);
        for (let j = 0; j < 3; j++) {const f = .3 + j * .22, qx = px + (ex - px) * f, qy = py + (ey - py) * f, a = Math.atan2(ey - py, ex - px) + (j % 2 ? .7 : -.7), l = L * (.35 - j * .07);needled(x, qx, qy, qx + Math.cos(a) * l, qy + Math.sin(a) * l, 7, SPRUCE.slice(2), 1, 1.1);}
        needled(x, px + (ex - px) * .8, py + (ey - py) * .8, ex + (ex - px) * .08, ey + (ey - py) * .08, 6, SPRUCE.slice(4), 1.2, 1.0);
      }
      for (let t = 0; t < 1; t += .1) {const [a, b] = at(t), [c, d] = at(t + .1);needled(x, a, b, c, d, 9, SPRUCE.slice(1), 1, 1.2);}
      x.strokeStyle = '#3b2a1d';x.lineWidth = 3;x.beginPath();x.moveTo(...at(0));for (let t = .1; t <= .6; t += .1) x.lineTo(...at(t));x.stroke();
    }
    // Hanging branchlets (the "comb" of a Norway spruce): a twig across the top, needled strings hanging from it.
    function curtain(x, ox, oy, S) {
      const top = oy + 16;
      for (let k = 0; k < 16; k++) {
        const x0 = ox + 10 + (S - 20) * (k + .5) / 16 + (R() - .5) * 8, L = S * (.35 + .5 * R()), sway = (R() - .5) * 18;
        let px = x0, py = top;
        for (let i = 1; i <= 6; i++) {const f = i / 6, nx = x0 + sway * f * f, ny = top + L * f;needled(x, px, py, nx, ny, 7.5, i < 3 ? SPRUCE.slice(0, 5) : SPRUCE.slice(2), 1.1, .9);px = nx;py = ny;}
      }
      for (let i = 0; i < 8; i++) {const a = ox + 6 + i * (S - 12) / 8, b = a + (S - 12) / 8;needled(x, a, top + Math.sin(i) * 3, b, top + Math.sin(i + 1) * 3, 8, SPRUCE.slice(0, 5), 1.2, 1.3);}
    }
    // A dense, dark young spruce seen from the side (the core planes inside every spruce crown).
    function core(x, ox, oy, S) {
      const cx = ox + S / 2, top = oy + 4, bot = oy + S - 2;
      x.fillStyle = '#0f1c14';x.beginPath();x.moveTo(cx, top + 10);x.lineTo(cx + S * .2, bot - 8);x.lineTo(cx - S * .2, bot - 8);x.closePath();x.fill();
      for (let y = top + 6; y < bot - 4; y += 5) {
        const t = (y - top) / (bot - top), w = S * .46 * t * (.75 + .45 * R());
        for (const sd of [-1, 1]) {const ex = cx + sd * w, ey = y + 8 + 22 * t * R();needled(x, cx, y, ex, ey, 7, SPRUCE.slice(0, 5), .9, 1.0);}
      }
    }
    function spire(x, ox, oy, S) {
      const cx = ox + S / 2;
      for (let y = oy + 30; y < oy + S - 10; y += 14) {const w = (y - oy) / S * 40;for (const sd of [-1, 1]) needled(x, cx, y, cx + sd * w, y + 10, 7, SPRUCE.slice(1), 1, 1.0);}
      needled(x, cx, oy + S - 4, cx, oy + 6, 7, SPRUCE.slice(2), 1.3, .7);
    }
    // Scots pine: twig ends, each with a burst of long grey-green needles.
    function tufts(x, ox, oy, S, n) {
      const cx = ox + S / 2, cy = oy + S * .62;
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (k / (n - 1) - .5) * 2.4 + (R() - .5) * .3, L = S * (.18 + .16 * R()), ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L * .9;
        x.strokeStyle = '#5a3a26';x.lineWidth = 2.6;x.beginPath();x.moveTo(cx, oy + S - 6);x.quadraticCurveTo(cx + (ex - cx) * .3, cy, ex, ey);x.stroke();
        for (let j = 0; j < 46; j++) {
          const b = a + (R() - .5) * 3.0, l = 16 + R() * 20, f = R();
          x.strokeStyle = PINE[Math.floor((f * .5 + (j / 46) * .5) * PINE.length)];x.lineWidth = 1.2 + R() * .6;
          const sx = ex + Math.cos(a) * f * 10, sy = ey + Math.sin(a) * f * 10;x.beginPath();x.moveTo(sx, sy);x.quadraticCurveTo(sx + Math.cos(b) * l * .5, sy + Math.sin(b) * l * .5 - 3, sx + Math.cos(b) * l, sy + Math.sin(b) * l);x.stroke();
        }
        x.fillStyle = '#8a6a48';x.beginPath();x.arc(ex, ey, 2.2, 0, TAU);x.fill();
      }
    }
    // Leaves
    function leafPath(x, kind, s) {
      x.beginPath();
      if (kind === 'lime') {x.moveTo(0, s * .55);x.bezierCurveTo(-s * .75, s * .2, -s * .6, -s * .45, 0, -s * .55);x.bezierCurveTo(s * .6, -s * .45, s * .75, s * .2, 0, s * .55);}
      else if (kind === 'maple') {for (let i = 0; i <= 10; i++) {const a = -Math.PI / 2 + i / 10 * TAU, rr = i % 2 ? s * .32 : s * (i === 0 || i === 10 ? .62 : .55);x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr * .95);}}
      else if (kind === 'birch') {x.moveTo(0, -s * .6);x.quadraticCurveTo(s * .55, -s * .05, s * .1, s * .5);x.lineTo(-s * .1, s * .5);x.quadraticCurveTo(-s * .55, -s * .05, 0, -s * .6);}
      else {x.ellipse(0, 0, s * .22, s * .55, 0, 0, TAU);}
      x.closePath();
    }
    const LEAVES = {lime: ['#304d23', '#3a5829', '#45652e', '#517233', '#5d7f39', '#6b8b3f'], maple: ['#2e4a20', '#385626', '#43632b', '#507131', '#5c7e37', '#6a8a3d'],
      chestnut: ['#2c461c', '#344f20', '#3e5d25', '#4a6b2a', '#56792f', '#628634'], birch: ['#4b6a2a', '#55762f', '#648636', '#73963c', '#82a545', '#91b24e'], bush: ['#2f4a20', '#3b5726', '#46652b', '#527331', '#5d7f36']};
    function branchSkeleton(x, cx, by, S, n, col = '#4a3a2e') {
      const ends = [];
      const go = (px, py, a, L, w, d) => {const ex = px + Math.cos(a) * L, ey = py + Math.sin(a) * L;x.strokeStyle = col;x.lineWidth = w;x.beginPath();x.moveTo(px, py);x.lineTo(ex, ey);x.stroke();ends.push([ex, ey, a]);if (d > 0) for (let k = 0; k < 2; k++) go(ex, ey, a + (k ? 1 : -1) * (.35 + .4 * R()), L * .68, Math.max(.8, w * .65), d - 1);};
      for (let k = 0; k < n; k++) go(cx + (R() - .5) * 20, by, -Math.PI / 2 + (k / Math.max(1, n - 1) - .5) * 1.6, S * .22, 3, 3);
      return ends;
    }
    function leafCluster(x, ox, oy, S, kind) {
      const cx = ox + S / 2, cy = oy + S / 2, pal = LEAVES[kind], big = kind === 'maple' ? 30 : kind === 'chestnut' ? 32 : kind === 'bush' ? 14 : 22;
      x.lineCap = 'round';const ends = branchSkeleton(x, cx, oy + S - 4, S, 4);
      const n = kind === 'chestnut' ? 46 : kind === 'maple' ? 70 : kind === 'bush' ? 260 : 120;
      const pts = [];for (let i = 0; i < n; i++) {const e = pick(ends), a = R() * TAU, rr = Math.sqrt(R()) * S * .2;pts.push([e[0] + Math.cos(a) * rr, e[1] + Math.sin(a) * rr - 6, e[2] + (R() - .5) * 2]);}
      pts.sort((a, b) => a[1] - b[1]).reverse();// lower ones first (they are darker and behind)
      for (const [px, py, a] of pts) {
        if (Math.hypot(px - cx, py - cy) > S * .47) continue;
        const shadeK = Math.min(pal.length - 1, Math.max(0, Math.floor((1 - (py - oy) / S) * pal.length * .8 + R() * 2.2)));
        x.save();x.translate(px, py);x.rotate(a + Math.PI / 2 + (R() - .5) * 1.2);
        const s = big * (.7 + .5 * R());
        if (kind === 'chestnut') {for (let j = 0; j < 6; j++) {x.save();x.rotate((j - 2.5) * .42);x.translate(0, -s * .5);x.fillStyle = pal[Math.min(pal.length - 1, shadeK + (j % 2))];leafPath(x, 'leaflet', s);x.fill();x.restore();}}
        else {x.fillStyle = pal[shadeK];leafPath(x, kind, s);x.fill();if (s > 16) {x.strokeStyle = 'rgba(30,45,20,.5)';x.lineWidth = .8;x.beginPath();x.moveTo(0, s * .5);x.lineTo(0, -s * .45);x.stroke();}}
        x.restore();
      }
    }
    function birchStrands(x, ox, oy, S) {
      const pal = LEAVES.birch;
      for (let k = 0; k < 15; k++) {
        let px = ox + 10 + (S - 20) * (k + .5) / 15, py = oy + 6 + R() * 20;const L = S * (.55 + .4 * R()), sway = (R() - .5) * 30;
        x.strokeStyle = '#4a352c';x.lineWidth = 1.1;x.beginPath();x.moveTo(px, py);const x2 = px + sway, y2 = Math.min(oy + S - 4, py + L);x.quadraticCurveTo(px + sway * .2, py + L * .5, x2, y2);x.stroke();
        for (let i = 0; i < 24; i++) {
          const f = i / 24, qx = px + sway * f * f, qy = py + (y2 - py) * f, s = 8 + R() * 5;
          x.save();x.translate(qx + (i % 2 ? 4 : -4), qy);x.rotate((i % 2 ? -1 : 1) * (.4 + R() * .5) + Math.PI);x.fillStyle = pal[Math.floor(R() * pal.length)];leafPath(x, 'birch', s);x.fill();x.restore();
        }
      }
    }
    function twigs(x, ox, oy, S, col, hang) {
      x.lineCap = 'round';
      const go = (px, py, a, L, w, d) => {
        const bend = hang ? .35 : (R() - .5) * .3, mx = px + Math.cos(a) * L * .5, my = py + Math.sin(a) * L * .5, a2 = a + bend, ex = mx + Math.cos(a2) * L * .5, ey = my + Math.sin(a2) * L * .5;
        x.strokeStyle = col;x.lineWidth = w;x.beginPath();x.moveTo(px, py);x.quadraticCurveTo(mx, my, ex, ey);x.stroke();
        if (d > 0) {const k = hang ? 3 : 2;for (let i = 0; i < k; i++) go(mx + (ex - mx) * R(), my + (ey - my) * R(), a2 + (i - (k - 1) / 2) * (.55 + .3 * R()) + (hang ? .25 : 0), L * (hang ? .6 : .66), Math.max(.85, w * .6), d - 1);}
        else {x.fillStyle = col;x.beginPath();x.arc(ex, ey, 1.3, 0, TAU);x.fill();}
      };
      for (let k = 0; k < 3; k++) go(ox + S / 2 + (k - 1) * 22, oy + S - 4, -Math.PI / 2 + (k - 1) * .5, S * .36, 2.4, 4);
    }
    // The atlas of all cards (1024², 4 × 4 cells; see CELL).
    const atlasCanvas = canvas(1024, 1024);
    {
      const x = atlasCanvas.getContext('2d'), at = name => {const [i, j] = CELL[name];return [i * 256, j * 256];};
      const cell = (name, f) => {const [ox, oy] = at(name);x.save();x.beginPath();x.rect(ox + 2, oy + 2, 252, 252);x.clip();f(ox, oy);x.restore();};
      cell('sprayA', (ox, oy) => spray(x, ox, oy, 256, .4));cell('sprayB', (ox, oy) => spray(x, ox, oy, 256, 2.1));
      cell('curtain', (ox, oy) => curtain(x, ox, oy, 256));cell('core', (ox, oy) => core(x, ox, oy, 256));cell('spire', (ox, oy) => spire(x, ox, oy, 256));
      cell('tuftA', (ox, oy) => tufts(x, ox, oy, 256, 7));cell('tuftB', (ox, oy) => tufts(x, ox, oy, 256, 5));cell('pineCore', (ox, oy) => tufts(x, ox, oy, 256, 9));
      cell('birch', (ox, oy) => birchStrands(x, ox, oy, 256));cell('birchTwig', (ox, oy) => twigs(x, ox, oy, 256, '#6e5d56', true));
      for (const k of ['lime', 'maple', 'chestnut', 'bush']) cell(k, (ox, oy) => leafCluster(x, ox, oy, 256, k));
      cell('twig', (ox, oy) => twigs(x, ox, oy, 256, '#6a625b', false));cell('bushTwig', (ox, oy) => twigs(x, ox, oy, 256, '#5a4c40', false));
    }
    const atlas = new T.CanvasTexture(atlasCanvas);atlas.colorSpace = T.SRGBColorSpace;atlas.anisotropy = 4;
    // Bark (repeating): spruce scales, pine plates (tinted orange up the trunk in the shader), birch white with lenticels, a
    // furrowed grey-brown for the broad-leaved trees.
    function barkTexture(kind) {
      const c = canvas(256, 256), x = c.getContext('2d'), base = {spruce: '#6e5b4b', pine: '#8c7b6d', birch: '#ebe8e1', broad: '#7b7168'}[kind];
      x.fillStyle = base;x.fillRect(0, 0, 256, 256);
      const wrap = (f) => {for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {x.save();x.translate(dx, dy);f();x.restore();}};
      if (kind === 'spruce') for (let i = 0; i < 700; i++) {const px = R() * 256, py = R() * 256, w = 5 + R() * 8, h = 3 + R() * 4, col = pick(['#806c5a', '#5b4939', '#8d7965', '#4d3d30', '#735f4d']);wrap(() => {x.fillStyle = col;x.beginPath();x.ellipse(px, py, w, h, (R() - .5) * .5, 0, TAU);x.fill();});}
      if (kind === 'pine') {for (let i = 0; i < 90; i++) {const px = R() * 256, py = R() * 256, w = 14 + R() * 22, h = 20 + R() * 40, col = pick(['#998a7c', '#857565', '#a39484', '#7a6a5b']);wrap(() => {x.fillStyle = col;x.beginPath();x.moveTo(px - w / 2, py);x.lineTo(px - w * .3, py - h / 2);x.lineTo(px + w * .4, py - h * .45);x.lineTo(px + w / 2, py + h * .1);x.lineTo(px + w * .2, py + h / 2);x.lineTo(px - w * .4, py + h * .4);x.closePath();x.fill();x.strokeStyle = '#3b2f27';x.lineWidth = 2.2;x.stroke();});}}
      if (kind === 'birch') {
        for (let i = 0; i < 160; i++) {const px = R() * 256, py = R() * 256, w = 8 + R() * 26, h = 1.2 + R() * 2.2;wrap(() => {x.fillStyle = pick(['#2b2624', '#3a3330', '#544a45']);x.fillRect(px, py, w, h);});}
        for (let i = 0; i < 14; i++) {const px = R() * 256, py = R() * 256, w = 10 + R() * 26;wrap(() => {x.fillStyle = pick(['#1f1b19', '#2e2825']);x.beginPath();x.moveTo(px, py - w * .4);x.lineTo(px + w * .6, py);x.lineTo(px, py + w * .35);x.lineTo(px - w * .6, py);x.closePath();x.fill();});}
        for (let i = 0; i < 60; i++) {const px = R() * 256, py = R() * 256;wrap(() => {x.fillStyle = 'rgba(205,200,190,.6)';x.fillRect(px, py, 20 + R() * 30, 3 + R() * 5);});}
      }
      if (kind === 'broad') for (let i = 0; i < 70; i++) {let px = R() * 256;const col = pick(['#4f463f', '#5a5048', '#968b80', '#463e38']), w = 1.5 + R() * 3.5;wrap(() => {x.strokeStyle = col;x.lineWidth = w;x.beginPath();x.moveTo(px, -4);for (let y = 0; y <= 264; y += 16) x.lineTo(px + Math.sin(y * .05 + i) * 4 + (R() - .5) * 3, y);x.stroke();});px += 1;}
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.wrapS = t.wrapT = T.RepeatWrapping;t.anisotropy = 4;return t;
    }
    const bark = {spruce: barkTexture('spruce'), pine: barkTexture('pine'), birch: barkTexture('birch'), broad: barkTexture('broad')};
    bark.bush = bark.broad;
    // Bark colour at the foot (lo) and up the trunk (hi), and where it changes (in units of height).
    const BARK_TINT = {spruce: ['#9a8775', '#9a8775', 0, 1], pine: ['#7a6656', '#e08a4e', .35, .62], birch: ['#4c4642', '#ffffff', .015, .11], broad: ['#8f857a', '#8f857a', 0, 1], bush: ['#8f857a', '#8f857a', 0, 1]};

    // ---------------- Shaders ----------------
    const U = {uTrTime: {value: 0}, uTrWind: {value: .25}, uTrSnow: {value: 0}, uTrBare: {value: 0}, uTrAutumn: {value: 0}, uTrSpring: {value: 0}, uTrBlossom: {value: 0}, uTrNearR: {value: NEAR_R}, uTrFade: {value: FADE}, uTrAtlas: {value: atlas}};
    const COMMON = `uniform float uTrTime;uniform float uTrWind;uniform float uTrSnow;uniform float uTrBare;uniform float uTrAutumn;uniform float uTrSpring;uniform float uTrBlossom;uniform float uTrNearR;uniform float uTrFade;
      float trHash(vec2 p){return fract(sin(dot(p, vec2(41.37, 289.13))) * 43758.5453);}
      float trIGN(vec2 p){return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715))));}
      float trNoise(vec2 p){vec2 i = floor(p), f = fract(p);f = f * f * (3.0 - 2.0 * f);return mix(mix(trHash(i), trHash(i + vec2(1, 0)), f.x), mix(trHash(i + vec2(0, 1)), trHash(i + vec2(1, 1)), f.x), f.y);}\n`;
    const VERT_DECL = 'attribute vec2 aUvB;attribute vec3 aTree;varying vec2 vTrUvA;varying vec2 vTrUvB;varying vec3 vTrInfo;varying vec3 vTrP;varying vec3 vTrN;varying float vTrD;varying float vTrSeed;\n';
    const FRAG_DECL = 'uniform sampler2D uTrAtlas;uniform sampler2D uTrBark;uniform vec3 uTrBarkLo;uniform vec3 uTrBarkHi;uniform vec2 uTrBarkMix;varying vec2 vTrUvA;varying vec2 vTrUvB;varying vec3 vTrInfo;varying vec3 vTrP;varying vec3 vTrN;varying float vTrD;varying float vTrSeed;\n';
    const VERT_BODY = `#include <begin_vertex>
      vTrUvA = uv;vTrUvB = aUvB;vTrInfo = aTree;vTrP = position;vTrN = normal;vTrD = 0.0;
      vec2 trI = vec2(0.0);
      #ifdef USE_INSTANCING
        trI = instanceMatrix[3].xz;vTrD = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition);
      #endif
      vTrSeed = trHash(trI * .173 + .5);
      #ifndef TR_BAKE
      {float ph = trI.x * .37 + trI.y * .23, sw = (sin(uTrTime * 1.1 + ph) * .62 + sin(uTrTime * 2.37 + ph * 1.7) * .38) * uTrWind, hh = position.y * position.y;
        transformed.x += sw * .013 * hh;transformed.z += sw * .008 * hh * cos(ph);
        transformed += aTree.y * uTrWind * .004 * vec3(sin(uTrTime * 5.3 + ph + position.y * 37.0), sin(uTrTime * 6.1 + ph + position.x * 41.0) * .6, sin(uTrTime * 4.7 + ph + position.z * 39.0));}
      #endif`;
    const FRAG_MAP = `
      #ifdef TR_NEAR
        if (vTrD > uTrNearR - uTrFade * trIGN(gl_FragCoord.xy)) discard;
      #endif
      {
        float isBark = 1.0 - step(.5, vTrInfo.x), isLeaf = step(1.5, vTrInfo.x);
        float bare = isLeaf * step(vTrSeed * .6 + .2, uTrBare);
        vec2 uvT = mix(vTrUvA, vTrUvB, bare);
        vec2 ddx = dFdx(uvT * 1024.0), ddy = dFdy(uvT * 1024.0);
        float lod = max(0.0, .5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
        vec4 tc = texture2D(uTrAtlas, uvT);
        vec4 tex = vec4(tc.rgb, tc.a * (1.0 + lod * (.32 - .14 * bare)));
        #ifndef TR_BAKE
          tex.a *= 1.0 - .28 * bare;// (bare twigs near: thin lines; in the impostors they stay a haze round the branches)
        #endif
        #ifndef TR_DEPTH
        vec3 fn = normalize(cross(dFdx(vTrP), dFdy(vTrP)));
        if (isBark < .5) tex.rgb *= mix(1.0, .55, smoothstep(.0, -.75, fn.y));// (the underside of a branch is in its own shade)
        if (isBark > .5) {vec3 bc = texture2D(uTrBark, vTrUvA).rgb;tex = vec4(bc * mix(uTrBarkLo, uTrBarkHi, smoothstep(uTrBarkMix.x, uTrBarkMix.y, vTrP.y)), 1.0);}
        #ifdef TR_BAKE
          if (isBark > .5) tex.rgb *= .72;// (far away a white birch trunk is not a bright tick)
        #endif
        // autumn: the leaves turn yellow (most), orange-red (some trees), at slightly different times
        if (isLeaf > .5 && uTrAutumn > .001 && bare < .5) {
          float k = clamp(uTrAutumn * 1.35 - vTrSeed * .45, 0.0, 1.0), n = trHash(floor(uvT * 96.0));
          vec3 au = mix(vec3(.86, .66, .16), vec3(.8, .3, .1), step(.62, vTrSeed) * (.4 + .6 * n));
          float l = dot(tex.rgb, vec3(.3, .55, .15));
          tex.rgb = mix(tex.rgb, au * (l * 2.4 + .04), k * (.55 + .45 * n));
        }
        // spring (issue #262): fresh light green leaves, and blossom (white, some pink) on some of the trees
        if (isLeaf > .5 && bare < .5 && uTrSpring > .001) tex.rgb = mix(tex.rgb, tex.rgb * vec3(1.18, 1.38, .66) + vec3(.03, .05, 0.0), uTrSpring * (.6 + .4 * vTrSeed));
        if (isLeaf > .5 && uTrBlossom > .001 && vTrSeed > .58) {
          float bn = trHash(floor(uvT * 150.0) + vTrSeed * 17.0), bd = step(.7, bn) * uTrBlossom;
          tex.rgb = mix(tex.rgb, mix(vec3(.97, .95, .93), vec3(.98, .74, .84), step(.8, vTrSeed)) * (.85 + .25 * bn), bd);
        }
        // snow on what faces up (the face you see: from below a branch stays dark), on limbs, frost on bare twigs
        if (uTrSnow > .002) {
          float up = isBark > .5 ? normalize(vTrN).y : fn.y, cap = isBark > .5 ? .9 : vTrInfo.z;
          float nz = trNoise(vTrP.xz * 140.0 + vTrP.y * 60.0) * .6 + trNoise(uvT * 300.0) * .4;
          float cover = smoothstep(.1, .4, up * cap * (.5 + .7 * nz)) * smoothstep(0.0, .45, uTrSnow);
          if (isLeaf > .5) cover *= bare * .55;
          tex.rgb = mix(tex.rgb, vec3(.84, .87, .92) * (.92 + .08 * nz), cover);
        }
        #endif
        diffuseColor *= tex;
        #ifdef TR_BAKE
          if (diffuseColor.a < .5) discard;diffuseColor.a = 1.0;// (the atlas is premultiplied: see the impostor shader)
        #endif
      }`;
    const NORMAL_BEGIN = T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '');
    // (needles and leaves are matt: without this the sun and the sky glint white off cards seen at a grazing angle)
    const MATT = `#include <lights_physical_fragment>
      material.specularColor *= .18;material.specularF90 = .25;`;
    // opts: near (dither out beyond NEAR_R), bake (no wind, no dither), depth (shadow depth)
    function treeMaterial(kind, {near = false, bake = false, depth = false} = {}) {
      const tint = BARK_TINT[kind], m = depth ? new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking, side: T.DoubleSide, alphaTest: .5})
        : bake ? new T.MeshBasicMaterial({vertexColors: true, side: T.DoubleSide, alphaTest: .5})
          : new T.MeshStandardMaterial({vertexColors: true, side: T.DoubleSide, alphaTest: .5, roughness: .88, metalness: 0});
      const own = {uTrBark: {value: bark[kind]}, uTrBarkLo: {value: new T.Color(tint[0])}, uTrBarkHi: {value: new T.Color(tint[1])}, uTrBarkMix: {value: new T.Vector2(tint[2], tint[3])}};
      const defs = (near ? '#define TR_NEAR\n' : '') + (bake ? '#define TR_BAKE\n' : '') + (depth ? '#define TR_DEPTH\n' : '');
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, U, own);
        sh.vertexShader = defs + COMMON + VERT_DECL + sh.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
        sh.fragmentShader = defs + COMMON + FRAG_DECL + sh.fragmentShader.replace('#include <map_fragment>', FRAG_MAP).replace('#include <normal_fragment_begin>', NORMAL_BEGIN).replace('#include <lights_physical_fragment>', MATT);
      };
      const key = 'tree229|' + defs.replace(/\n/g, '');m.customProgramCacheKey = () => key;
      m.userData.noSnow = true;m.userData.treeKind = kind;m.name = 'Tree ' + kind;
      return m;
    }

    // ---------------- Geometry of every model ----------------
    const KIND_MAT = {spruce: 'spruce', pine: 'pine', birch: 'birch', broad: 'broad', bush: 'bush'};
    const info = MODELS.map(m => build(m));
    const geos = info.map(b => {
      const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(b.pos, 3));g.setAttribute('normal', new T.BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new T.BufferAttribute(b.uvA, 2));g.setAttribute('aUvB', new T.BufferAttribute(b.uvB, 2));g.setAttribute('color', new T.BufferAttribute(b.col, 3));g.setAttribute('aTree', new T.BufferAttribute(b.info, 3));
      g.setIndex(new T.BufferAttribute(b.index, 1));g.computeBoundingSphere();
      // the impostor's frame: half width and height from the vertices
      let r = 0, y1 = 0;for (let i = 0; i < b.pos.length; i += 3) {r = Math.max(r, Math.hypot(b.pos[i], b.pos[i + 2]));y1 = Math.max(y1, b.pos[i + 1]);}
      b.R = r * 1.02;b.yMax = y1 * 1.01;
      return g;
    });
    const nearMats = {}, staticMats = {}, depthMat = treeMaterial('broad', {depth: true});
    const nearMat = kind => nearMats[kind] || (nearMats[kind] = treeMaterial(KIND_MAT[kind], {near: true}));
    const staticMat = kind => staticMats[kind] || (staticMats[kind] = treeMaterial(KIND_MAT[kind]));

    // ---------------- Impostors: the near models rendered into an atlas ----------------
    // 2048 × 1536: the side pictures (256 × 512, 8 a row, two rows) at the top, the pictures from above (256²) under them.
    const IMP_W = 2048, IMP_H = 1536, impData = Array.from({length: 16}, (_, i) => {const b = info[i];return i < TREE_MODELS ? new T.Vector4(b.R, b.topY, b.R, b.yMax) : new T.Vector4(.3, .5, .3, 1);});
    let rt = null, bakeSide = null, bakeTop = null, bakeCamS = null, bakeCamT = null;
    const blank = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);blank.needsUpdate = true;
    const impUniform = {value: blank};
    function bake() {
      if (!renderer) return false;
      if (!rt) {
        rt = new T.WebGLRenderTarget(IMP_W, IMP_H, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: true});
        rt.texture.colorSpace = T.SRGBColorSpace;rt.texture.anisotropy = 4;
        bakeSide = new T.Scene();bakeTop = new T.Scene();
        bakeCamS = new T.OrthographicCamera(0, IMP_W, 1024, 0, -5000, 5000);bakeCamS.position.set(0, 0, 2000);
        bakeCamT = new T.OrthographicCamera(0, IMP_W, 512, 0, 1, 8000);bakeCamT.position.set(0, 4000, 0);bakeCamT.up.set(0, 0, -1);bakeCamT.lookAt(0, 0, 0);
        const mats = {};
        for (let i = 0; i < TREE_MODELS; i++) {
          const k = MODELS[i].kind, mat = mats[k] || (mats[k] = treeMaterial(KIND_MAT[k], {bake: true})), b = info[i], col = i % 8, row = Math.floor(i / 8);
          const s = new T.Mesh(geos[i], mat);s.scale.set(122 / b.R, 500 / b.yMax, 122 / b.R);s.position.set(col * 256 + 128, row * 512 + 6, 0);s.frustumCulled = false;bakeSide.add(s);
          const t = new T.Mesh(geos[i], mat);t.scale.set(122 / b.R, 1, 122 / b.R);t.position.set(col * 256 + 128, 0, -(row * 256 + 128));t.frustumCulled = false;bakeTop.add(t);
        }
      }
      const prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear, prevCol = renderer.getClearColor(new T.Color()), prevA = renderer.getClearAlpha(), prevSh = renderer.shadowMap.autoUpdate;
      renderer.autoClear = false;renderer.shadowMap.autoUpdate = false;
      rt.viewport.set(0, 0, IMP_W, IMP_H);renderer.setRenderTarget(rt);renderer.setClearColor(0x000000, 0);renderer.clear(true, true, false);
      rt.viewport.set(0, 512, IMP_W, 1024);renderer.setRenderTarget(rt);renderer.render(bakeSide, bakeCamS);
      rt.viewport.set(0, 0, IMP_W, 512);renderer.setRenderTarget(rt);renderer.render(bakeTop, bakeCamT);
      rt.viewport.set(0, 0, IMP_W, IMP_H);
      renderer.setRenderTarget(prevRT);renderer.setClearColor(prevCol, prevA);renderer.autoClear = prevAuto;renderer.shadowMap.autoUpdate = prevSh;
      impUniform.value = rt.texture;bakes++;
      return true;
    }
    let bakes = 0;
    const IMP_VERT = `attribute float aImp;attribute vec3 aImpV;uniform vec4 uImpM[16];uniform vec4 uImpCut;varying vec2 vImpUv;varying float vImpD;varying float vImpFace;\n`;
    const IMP_FRAG = `uniform sampler2D uImpAtlas;uniform vec4 uImpCut;varying vec2 vImpUv;varying float vImpD;varying float vImpFace;\n`;
    const impMats = new Map();
    // cut: {value: Vector4(inR, inBand, outR, outBand)}: hidden nearer than inR (dithered over inBand) and beyond outR.
    function impostorMaterial(cut, planes) {
      const key = planes + '|' + cut.id;if (impMats.has(key)) return impMats.get(key);
      const m = new T.MeshStandardMaterial({side: T.DoubleSide, alphaTest: .5, roughness: .92, metalness: 0});
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, {uImpM: {value: impData}, uImpCut: cut.u, uImpAtlas: impUniform}, U);
        sh.vertexShader = COMMON + IMP_VERT + sh.vertexShader.replace('#include <beginnormal_vertex>', `
          int trCell = int(aImp + .5);vec4 trM = uImpM[trCell];
          vec3 trPos = position;
          if (aImpV.x > 8.5) {trPos.xz *= trM.z;trPos.y = trM.y;} else {trPos.xz *= trM.x;trPos.y *= trM.w;}
          mat4 trW = modelMatrix;
          #ifdef USE_INSTANCING
            trW = modelMatrix * instanceMatrix;
          #endif
          vec3 trBase = (trW * vec4(0.0, 0.0, 0.0, 1.0)).xyz, trWp = (trW * vec4(trPos, 1.0)).xyz;
          float trHgt = length(trW[1].xyz), trRw = length(trW[0].xyz) * trM.x;
          vec3 trC = trBase + vec3(0.0, trHgt * trM.y, 0.0), trToCam = cameraPosition - trC;
          vec3 trV = trToCam / max(length(trToCam), 1e-3), trHz = normalize(vec3(trV.x, 0.0, trV.z) + vec3(1e-4, 0.0, 0.0)), trSide = vec3(trHz.z, 0.0, -trHz.x), trRel = trWp - trC;
          vec3 trNW = aImpV.x > 8.5 ? normalize(vec3(0.0, 1.0, 0.0) + vec3(trRel.x, 0.0, trRel.z) / max(trRw, 1e-3) * .7)
            : normalize(trHz * .6 + trSide * (dot(trRel, trSide) / max(trRw, 1e-3)) * .8 + vec3(0.0, .35 + .45 * aImpV.z, 0.0));
          float trA = aImpV.x * 3.14159265 / float(TR_PLANES);
          vec3 trPN = aImpV.x > 8.5 ? vec3(0.0, 1.0, 0.0) : normalize(mat3(trW) * vec3(-sin(trA), 0.0, cos(trA)));
          vImpFace = abs(dot(trPN, trV));vImpD = distance(trBase, cameraPosition);
          float trCol = mod(aImp, 8.0), trRow = floor(aImp / 8.0 + .01), trFu = (6.0 + 244.0 * aImpV.y) / 256.0;
          vImpUv = aImpV.x > 8.5 ? vec2((trCol + trFu) / 8.0, (trRow + (6.0 + 244.0 * aImpV.z) / 256.0) * 256.0 / 1536.0) : vec2((trCol + trFu) / 8.0, (512.0 + trRow * 512.0 + 6.0 + 500.0 * aImpV.z) / 1536.0);
          vec3 objectNormal = trNW;`)
          .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize((viewMatrix * vec4(trNW, 0.0)).xyz);')
          .replace('#include <begin_vertex>', 'vec3 transformed = trPos;')
          .replace('#include <project_vertex>', `#include <project_vertex>
            if (vImpD < uImpCut.x - uImpCut.y - 1.0 || vImpD > uImpCut.z + 1.0) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);`);
        sh.vertexShader = '#define TR_PLANES ' + planes + '\n' + sh.vertexShader;
        sh.fragmentShader = COMMON + IMP_FRAG + sh.fragmentShader.replace('#include <map_fragment>', `{
          float n = trIGN(gl_FragCoord.xy);
          if (vImpD < uImpCut.x - uImpCut.y * n || vImpD > uImpCut.z - uImpCut.w * n) discard;
          vec2 ddx = dFdx(vImpUv * vec2(2048.0, 1536.0)), ddy = dFdy(vImpUv * vec2(2048.0, 1536.0));
          float lod = max(0.0, .5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
          vec4 tc = texture2D(uImpAtlas, vImpUv);
          tc.rgb /= max(tc.a, .004);// (empty texels are black and clear: the mipmaps far away keep the trees' own colour)
          tc.a *= (1.0 + lod * .3) * smoothstep(.1, .32, vImpFace);
          diffuseColor *= tc;}`).replace('#include <normal_fragment_begin>', NORMAL_BEGIN).replace('#include <lights_physical_fragment>', MATT);
      };
      const k = 'tree229imp|' + planes;m.customProgramCacheKey = () => k;m.userData.noSnow = true;m.name = 'Tree impostors';
      impMats.set(key, m);return m;
    }
    const cuts = {near: {id: 'near', u: {value: new T.Vector4(NEAR_R, FADE, 450, 0)}}, far: {id: 'far', u: {value: new T.Vector4(450 * .97, 0, 1e9, 0)}}};
    let cutN = 0;
    const cut = (inR, inBand, outR, outBand) => ({id: 'c' + (cutN++), u: {value: new T.Vector4(inR, inBand, outR, outBand)}});
    const impBase = {3: impostorGeometry(3), 2: impostorGeometry(2)};
    // An impostor InstancedMesh for a list of tree records (see rec). opts: cut ('near' | 'far' | a cut()), planes, cap (for refills).
    function impostors(parent, recs, {cut: c = 'near', planes = 0, cap = 0, name = 'Trees (impostors)'} = {}) {
      const cu = typeof c === 'string' ? cuts[c] : c, pl = planes || (c === 'far' ? 2 : 3), base = impBase[pl], n = Math.max(1, cap || recs.length);
      const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(base.pos.slice(), 3));g.setAttribute('aImpV', new T.BufferAttribute(base.iv.slice(), 3));g.setIndex(new T.BufferAttribute(base.index.slice(), 1));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(base.pos.length), 3));
      const ai = new T.InstancedBufferAttribute(new Float32Array(n), 1);g.setAttribute('aImp', ai);
      const im = new T.InstancedMesh(g, impostorMaterial(cu, pl), n);im.name = name;im.castShadow = false;im.receiveShadow = false;im.userData.ownGeo = true;im.userData.noMerge = true;
      im.fill = list => {let k = 0;for (const r of list) {if (k >= n) break;setMatrix(im, k, r, 1);ai.array[k] = r.m;k++;}im.count = k;im.instanceMatrix.needsUpdate = true;if (im.instanceColor) im.instanceColor.needsUpdate = true;ai.needsUpdate = true;return k;};
      im.fill(recs);
      if (cap) im.frustumCulled = false;else im.computeBoundingSphere();
      if (parent) parent.add(im);
      return im;
    }

    // ---------------- Records and matrices ----------------
    // A tree record: {x, y, s (in the parent group's frame: x, height, s), h, m (model), w, a, lx, lz, tint}.
    function rec(x, y, s, h, mix = 'city', model = -1) {const L = look(x, s, mix, h, model);return {x, y, s, h, ...L};}
    const m4 = new T.Matrix4(), q4 = new T.Quaternion(), e3 = new T.Euler(0, 0, 0, 'YXZ'), p3 = new T.Vector3(), s3 = new T.Vector3(), c3 = new T.Color();
    function setMatrix(im, k, r, fuller = 1) {
      e3.set(r.lx, r.a, r.lz);q4.setFromEuler(e3);const h = r.h * fuller, w = h * r.w * (fuller > 1 ? 1.06 : 1);
      im.setMatrixAt(k, m4.compose(p3.set(r.x, r.y - .12, r.s), q4, s3.set(w, h, w)));im.setColorAt(k, c3.setRGB(r.tint[0], r.tint[1], r.tint[2]));
    }
    // A tree source over a list of records (grid of 32 m cells) for the near field.
    function listSource(recs) {
      const grid = new Map(), C = 32;
      for (const r of recs) {const k = Math.floor(r.x / C) * 65536 + Math.floor(r.s / C);let a = grid.get(k);if (!a) grid.set(k, a = []);a.push(r);}
      return {near(x, s, rr, out) {for (let i = Math.floor((x - rr) / C); i <= Math.floor((x + rr) / C); i++) for (let j = Math.floor((s - rr) / C); j <= Math.floor((s + rr) / C); j++) {const a = grid.get(i * 65536 + j);if (a) for (const r of a) if (Math.abs(r.x - x) < rr && Math.abs(r.s - s) < rr) out.push(r);}}, size: recs.length};
    }

    // ---------------- The near field: full models round the camera ----------------
    function nearField(parent) {
      // Two meshes a model: within SHADOW_R of the camera they cast shadows (the sun's shadow covers ±42 m round you), beyond not.
      const SHADOW_R = 46, NM = MODELS.length, meshes = [], sources = new Set(), buf = [], buckets = Array.from({length: 2 * NM}, () => []), local = new T.Vector3();
      let last = null, dirty = true, total = 0;
      function meshFor(i, need) {
        let im = meshes[i];
        if (!im || im.userData.cap < need) {
          if (im) {im.removeFromParent();im.dispose();}
          const cap = Math.max(64, 1 << Math.ceil(Math.log2(need + 1)));
          const mi = i % NM, sh = i < NM;
          im = new T.InstancedMesh(geos[mi], nearMat(MODELS[mi].kind), cap);im.userData.cap = cap;im.userData.noMerge = true;im.name = 'Trees (near' + (sh ? '' : ', no shadow') + ') ' + MODELS[mi].id;
          im.castShadow = sh;im.receiveShadow = true;im.frustumCulled = false;im.customDepthMaterial = depthMat;im.count = 0;parent.add(im);meshes[i] = im;
        }
        return im;
      }
      function update(camWorld, force = false) {
        parent.updateWorldMatrix(true, false);local.copy(camWorld);parent.worldToLocal(local);
        if (!dirty && !force && last && Math.abs(local.x - last.x) < 4 && Math.abs(local.z - last.z) < 4 && Math.abs(local.y - last.y) < 4) return;
        last = local.clone();dirty = false;
        for (const b of buckets) b.length = 0;buf.length = 0;
        const rr = NEAR_R + 6, rr2 = rr * rr;
        for (const src of sources) src.near(local.x, local.z, rr, buf);
        for (const r of buf) {const dx = r.x - local.x, dy = r.y - local.y, dz = r.s - local.z;if (dx * dx + dy * dy + dz * dz < rr2) buckets[r.m + (dx * dx + dz * dz < SHADOW_R * SHADOW_R ? 0 : NM)].push(r);}
        total = 0;
        buckets.forEach((b, i) => {
          if (!b.length) {if (meshes[i]) {meshes[i].count = 0;meshes[i].visible = false;}return;}
          const im = meshFor(i, b.length);b.forEach((r, k) => setMatrix(im, k, r));im.count = b.length;im.visible = true;im.instanceMatrix.needsUpdate = true;if (im.instanceColor) im.instanceColor.needsUpdate = true;total += b.length;
        });
      }
      return {addSource(s) {sources.add(s);dirty = true;return s;}, removeSource(s) {if (s && sources.delete(s)) dirty = true;}, update, get count() {return total;}, meshes, get sources() {return sources.size;}};
    }

    // ---------------- A forest mask (Grefsenkollen, Holmenkollen) ----------------
    // F: the mask (GameGrefsen.forest), cellTrees(F, i, j, out), cellSet(i, j) -> bool, keep(t) -> bool (may lower t.h), yAt(x, s)
    // (the ground in the group's frame), near / far groups, detailR (all trees as impostors within it; beyond, one a cell), cap,
    // mixAt(t, i, j) -> mix name, extra (more records, e.g. young spruces). Adds a source to the near field.
    function maskForest({F, cellTrees, cellSet, keep, yAt, near, far, detailR = 230, cap = 9000, mixAt = () => 'forest', extra = [], name = 'Forest', field}) {
      const recOf = (t, i, j) => rec(t.x, yAt(t.x, t.s), t.s, t.h, mixAt(t, i, j));
      const firsts = [];
      for (let j = 0; j < F.ns; j++) for (let i = 0; i < F.nx; i++) {if (!cellSet(i, j)) continue;const t = cellTrees(F, i, j)[0];if (t && keep(t)) {const r = recOf(t, i, j);r.w *= 1.08;firsts.push(r);}}
      const cutMid = cut(NEAR_R, FADE, detailR, 20), cutFar = cut(detailR, 20, 450, 0), cutFarPass = cut(450 * .97, 0, 1e9, 0);
      const mid = impostors(near, [], {cut: cutMid, cap, name: name + ' (mid)'});
      // beyond detailR: one impostor a cell, in tiles (the camera skips the tiles behind it, and in the near pass those past its clip
      // distance): 700 m tiles in the near pass, 1600 m in the far pass (few draw calls)
      const tiled = size => {const m = new Map();for (const r of firsts) {const k = Math.floor(r.x / size) * 4096 + Math.floor(r.s / size);let a = m.get(k);if (!a) m.set(k, a = []);a.push(r);}return [...m.values()];};
      const farNear = tiled(700).map(list => impostors(near, list, {cut: cutFar, name: name + ' (far, near pass)'}));
      const farFar = tiled(1600).map(list => impostors(far, list, {cut: cutFarPass, planes: 2, name: name + ' (far)'}));
      const box = [F.x0, F.s0, F.x0 + F.nx * F.step, F.s0 + F.ns * F.step], buf = [];
      const each = (x, s, r, f) => {
        const i0 = Math.max(0, Math.floor((x - r - F.x0) / F.step)), i1 = Math.min(F.nx - 1, Math.floor((x + r - F.x0) / F.step)), j0 = Math.max(0, Math.floor((s - r - F.s0) / F.step)), j1 = Math.min(F.ns - 1, Math.floor((s + r - F.s0) / F.step));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {if (!cellSet(i, j)) continue;buf.length = 0;for (const t of cellTrees(F, i, j, buf)) if (Math.hypot(t.x - x, t.s - s) < r && keep(t)) f(t, i, j);}
      };
      const source = {near(x, s, r, out) {if (x < box[0] - r || x > box[2] + r || s < box[1] - r || s > box[3] + r) return;each(x, s, r, (t, i, j) => out.push(recOf(t, i, j)));for (const e of extra) if (Math.abs(e.x - x) < r && Math.abs(e.s - s) < r) out.push(e);}};
      if (field) field.addSource(source);
      let lastFill = null;const midList = [];
      function update(camLocal) {
        const p = camLocal, inBox = p.x > box[0] - detailR && p.x < box[2] + detailR && p.s > box[1] - detailR && p.s < box[3] + detailR;
        if (!inBox) {if (mid.count) {mid.count = 0;lastFill = null;}return;}
        if (lastFill && Math.hypot(p.x - lastFill.x, p.s - lastFill.s) < 22) return;
        lastFill = {x: p.x, s: p.s};midList.length = 0;
        each(p.x, p.s, detailR + 6, (t, i, j) => {if (midList.length < cap) midList.push(recOf(t, i, j));});
        for (const e of extra) if (midList.length < cap && Math.hypot(e.x - p.x, e.s - p.s) < detailR + 6) midList.push(e);
        mid.fill(midList);
      }
      const setFar = f => {cutFar.u.value.z = f;cutFarPass.u.value.x = f * .97;};
      return {update, setFar, source, mid, farNear, farFar, firsts, get midCount() {return mid.count;}};
    }

    // ---------------- Season, wind and time ----------------
    let seasonKey = '', bakeT = 0, lastSeason = null;
    // look (issue #262, game-seasons.js): {bare, autumn, spring, blossom} of the season the game shows; without it the old rule
    // (summer, or the real date with real light). Snow lying makes the broad-leaved trees bare whatever the season.
    function tick(dt, {far = 450, snow = 0, wind = 3, real = false, date = null, look: L = null} = {}) {
      U.uTrTime.value += dt;U.uTrWind.value += (Math.min(1, .12 + wind / 14) - U.uTrWind.value) * Math.min(1, dt * .5);
      cuts.near.u.value.z = far;cuts.far.u.value.x = far * .97;
      for (const f of forests) f.setFar(far);
      let S;
      if (L) {const sb = season({snow});S = {bare: Math.max(L.bare, sb.bare), autumn: L.autumn, spring: L.spring || 0, blossom: L.blossom || 0, snow: sb.snow};}
      else {const d = date || new Date();S = season({month: d.getMonth() + 1, day: d.getDate(), real, snow});S.spring = S.blossom = 0;}
      bakeT -= dt;
      const key = `${Math.round(S.bare * 20)}|${Math.round(S.autumn * 20)}|${Math.round(S.snow * 20)}|${Math.round(S.spring * 20)}|${Math.round(S.blossom * 20)}`;
      if (key !== seasonKey && bakeT <= 0) {seasonKey = key;bakeT = .5;U.uTrBare.value = S.bare;U.uTrAutumn.value = S.autumn;U.uTrSnow.value = S.snow;U.uTrSpring.value = S.spring;U.uTrBlossom.value = S.blossom;lastSeason = S;bake();}
    }
    const forests = [];
    const kit = {
      U, atlas, bark, geos, info, MODELS, impData, look, rec, setMatrix, impostors, listSource, nearField, cut, cuts, tick, bake,
      maskForest(o) {const f = maskForest(o);forests.push(f);return f;},
      material: kind => staticMat(kind), nearMaterial: kind => nearMat(kind),
      get impostorTexture() {return impUniform.value;}, get season() {return lastSeason;},
      // Garden bushes and hedges (the same leaves), and one small tree for prop hunt's disguises.
      bushGeo: geos[MODELS.findIndex(m => m.kind === 'bush')], get bushMat() {return staticMat('bush');},
      depthMaterial: depthMat, propTree: {geo: geos[MODELS.findIndex(m => m.id === 'lime-b')], get mat() {return staticMat('broad');}, depth: depthMat, model: MODELS.findIndex(m => m.id === 'lime-b')},
      stats: () => ({bakes, season: lastSeason, nearMats: Object.keys(nearMats).length, impMats: impMats.size})
    };
    bake();
    return kit;
  }
});

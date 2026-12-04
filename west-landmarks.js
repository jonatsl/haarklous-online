/* Landmarks of the west of Oslo (issue #192; better models in issue #219), a model each, built with their tile (west-world.js):
 *   palace   Det kongelige slott: pale yellow walls on a stone plinth, the white cornice, a low grey roof over the three wings,
 *            the columned front with the balcony (facing Slottsplassen), the flag on the roof, the Karl Johan statue
 *   stadium  Bislett stadion: the stands sloping down to a red running track and a green pitch, a roof over the stands
 *   dome     Colosseum kino: a round hall with a band of windows, its big dome and the little lantern on top
 *   theatre  Nationaltheatret: sandstone walls, the tall stage house with its green copper roof, the columned front with a
 *            pediment (facing Karl Johans gate), Ibsen and Bjørnson in front
 *   cityhall Oslo rådhus: the brown brick block and its two towers (66 and 63 m) on the city side
 *   fountain Fontenen in Vigelandsparken: the granite basin, the six giants holding the bowl, the tree groups round the rim
 *   vbridge  Vigelandsbroen: the granite bridge with its sculptures on the parapets (you walk over it)
 *   mast     NRK Marienlyst: the broadcasting house with its tall mast (red light on top)
 *   monolith Monolitten in Frognerparken: the granite column on its stepped plateau (you can walk up the steps)
 *   tower    Tryvannstårnet (the north region, issue #245): the tapering concrete shaft, the glass cabin, the aerial with its
 *            red light on top
 *   lift     a ski lift (issue #245: Tryvann's winter park, Wyllerløypa) along its line `p`: pylons, the cable, chairs (`lift`
 *            'chair') or T-bars ('drag'), a hut at each end; built with the tile its middle `c` is on
 * Each model is merged into one mesh per material (and one instanced mesh for the windows): a few hundred to a few thousand
 * triangles. Data from west-data.js (tools/make-west.py: OSM outlines, (c) OpenStreetMap contributors, ODbL 1.0).
 * WestLandmarks.build(kit, list) -> {near: Group, far: Group, solids: [...], bumps: [(x, s) -> ground height there or null]} (the
 *   plateau's steps and the bridge's deck are ground you walk on); kit {T, ground, height(x, s) local, toWorld}.
 * WestLandmarks.centre(ring), .inset(ring, f) and .offset(ring, d) are pure (Node-tested).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WestLandmarks = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const pairs = flat => {const out = [];for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);return out;};
  function centre(ring) {let x = 0, s = 0;for (const p of ring) {x += p[0];s += p[1];}return [x / ring.length, s / ring.length];}
  // The ring shrunk towards its centre (f = 0.7: 70 % of the size).
  function inset(ring, f) {const [cx, cs] = centre(ring);return ring.map(p => [cx + (p[0] - cx) * f, cs + (p[1] - cs) * f]);}
  const signed = ring => ring.reduce((a, p, i) => {const q = ring[(i + 1) % ring.length];return a + p[0] * q[1] - q[0] * p[1];}, 0) / 2;
  const area = ring => Math.abs(signed(ring));
  const ccw = ring => signed(ring) > 0 ? ring : ring.slice().reverse();
  // The ring moved out by d metres (in with d < 0), corner by corner (mitred, at most 3 d at a sharp corner). Same corners, in order.
  function offset(ring, d) {
    const r = ccw(ring), n = r.length;
    return r.map((p, i) => {
      const a = r[(i + n - 1) % n], b = r[(i + 1) % n];
      let e1x = p[0] - a[0], e1s = p[1] - a[1], e2x = b[0] - p[0], e2s = b[1] - p[1];const l1 = Math.hypot(e1x, e1s) || 1, l2 = Math.hypot(e2x, e2s) || 1;
      e1x /= l1;e1s /= l1;e2x /= l2;e2s /= l2;
      const n1x = e1s, n1s = -e1x, n2x = e2s, n2s = -e2x, k = Math.min(3, 1 / Math.max(.15, 1 + n1x * n2x + n1s * n2s));
      return [p[0] + (n1x + n2x) * d * k, p[1] + (n1s + n2s) * d * k];
    });
  }
  // The side whose outward normal from its middle passes nearest a point (and at least min metres long): {a, b, u, n, L, m}.
  function facing(ring, pt, min = 10) {
    const r = ccw(ring);let best = null;
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);if (L < min) return;
      const u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [u[1], -u[0]], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const t = (pt[0] - m[0]) * n[0] + (pt[1] - m[1]) * n[1], off = Math.abs((pt[0] - m[0]) * u[0] + (pt[1] - m[1]) * u[1]);
      if (t <= 0) return;const score = off - L * .25;if (!best || score < best.score) best = {a: p, b: q, u, n, L, m, score};
    });
    return best;
  }
  // The long axis of a ring (its longest side's direction) and the ring's extent along it and across it.
  function axes(ring) {
    let u = [1, 0], best = 0;ring.forEach((p, i) => {const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);if (L > best) {best = L;u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];}});
    const v = [-u[1], u[0]], [cx, cs] = centre(ring);let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of ring) {const a = (p[0] - cx) * u[0] + (p[1] - cs) * u[1], b = (p[0] - cx) * v[0] + (p[1] - cs) * v[1];u0 = Math.min(u0, a);u1 = Math.max(u1, a);v0 = Math.min(v0, b);v1 = Math.max(v1, b);}
    return {u, v, c: [cx + u[0] * (u0 + u1) / 2 + v[0] * (v0 + v1) / 2, cs + u[1] * (u0 + u1) / 2 + v[1] * (v0 + v1) / 2], lu: u1 - u0, lv: v1 - v0};
  }
  let mats = null;
  function materials(T) {
    if (mats) return mats;
    const m = (color, rough = .85, metal = 0, two = false) => new T.MeshStandardMaterial({color, roughness: rough, metalness: metal, side: two ? T.DoubleSide : T.FrontSide});
    mats = {cream: m(0xe9d6a0), plinth: m(0xcbb98d), roof: m(0x737d79, .7, .2, true), white: m(0xf1eee6), stand: m(0xbdb9b0), standD: m(0xbdb9b0, .85, 0, true), seats: m(0x50607a, .8, 0, true),
      track: m(0xa5493a, .95), pitch: m(0x4f7d3b, .95), dark: m(0x3d4246, .75, .1, true), dome: m(0x66767a, .5, .45), hall: m(0xd8d0bd),
      granite: m(0x9c9a93, .8), mast: m(0xd9dadb, .5, .5), red: new T.MeshBasicMaterial({color: 0xff2a1a}), glass: m(0x2c3a44, .25, .5),
      sand: m(0xd8c39a), stone: m(0xb5aa94), copper: m(0x5f8f76, .6, .3, true), brick: m(0x6e2f24, .9), brick2: m(0x7f3a2b, .9), bronze: m(0x3f4a3e, .45, .6),
      water: m(0x3d6676, .15, .3), flagRed: m(0xba0c2f, .8), flagWhite: m(0xf4f4f4, .8), flagBlue: m(0x00205b, .8)};
    return mats;
  }
  function build(kit, list) {
    const {T, ground, height, toWorld} = kit, M = materials(T), near = new T.Group(), far = new T.Group(), solids = [], bumps = [];
    near.name = 'Landmarks (west)';far.name = 'Landmarks (west, far)';
    // ---------- one mesh per material at the end ----------
    const bag = new Map(), windows = [];
    const add = (g, mat) => {if (!bag.has(mat)) bag.set(mat, []);bag.get(mat).push(g.index ? g.toNonIndexed() : g);};
    // A prism over a ring (local x, s) from y0 to y1, with optional holes (rings).
    const prism = (ring, y0, y1, mat, holes = []) => {
      const shape = new T.Shape(ring.map(([x, s]) => new T.Vector2(x, -s)));for (const h of holes) shape.holes.push(new T.Path(h.map(([x, s]) => new T.Vector2(x, -s))));
      const g = new T.ExtrudeGeometry(shape, {depth: y1 - y0, bevelEnabled: false});g.rotateX(-Math.PI / 2);g.translate(0, y0, 0);add(g, mat);
    };
    // A sloping band from ring r0 at y0 to ring r1 at y1 (the same corners), and a flat lid over a ring.
    const band = (r0, y0, r1, y1, mat) => {
      const pos = [];for (let i = 0; i < r0.length; i++) {const j = (i + 1) % r0.length, a = r0[i], b = r0[j], c = r1[j], d = r1[i];pos.push(a[0], y0, a[1], b[0], y0, b[1], c[0], y1, c[1], a[0], y0, a[1], c[0], y1, c[1], d[0], y1, d[1]);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.computeVertexNormals();add(g, mat);
    };
    const lid = (ring, y, mat) => {const g = new T.ShapeGeometry(new T.Shape(ring.map(([x, s]) => new T.Vector2(x, -s))));g.rotateX(-Math.PI / 2);g.translate(0, y, 0);add(g, mat);};
    // A box along u (unit, local) centred at (x, s), len along u, wid across, from y0 to y1; a cylinder; a sphere.
    const box = (x, s, u, len, wid, y0, y1, mat) => {const g = new T.BoxGeometry(len, y1 - y0, wid);g.rotateY(Math.atan2(-u[1], u[0]));g.translate(x, (y0 + y1) / 2, s);add(g, mat);};
    const cyl = (x, s, r0, r1, y0, y1, mat, seg = 10) => {const g = new T.CylinderGeometry(r1, r0, y1 - y0, seg);g.translate(x, (y0 + y1) / 2, s);add(g, mat);};
    const ball = (x, y, s, r, mat, seg = 8) => {const g = new T.SphereGeometry(r, seg, Math.max(4, seg - 2));g.translate(x, y, s);add(g, mat);};
    // Windows (one instanced box each): along a side from a to b, every `every` m, w x h, centred at y, `out` m in front of the wall.
    const winRow = (a, b, y, w, h, every, out = .05, skip = null) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < every) return;const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [u[1], -u[0]], k = Math.floor(L / every);
      for (let i = 0; i < k; i++) {const t = (i + .5) * L / k, x = a[0] + u[0] * t + n[0] * out, s = a[1] + u[1] * t + n[1] * out;if (skip && skip(x, s)) continue;windows.push({x, s, y, w, h, u});}
    };
    const solid = (ring, y0, y1, kind = 'building') => solids.push({points: ring.map(([x, s]) => toWorld(x, s)), minY: y0, maxY: y1, kind});
    const rect = (x, s, u, len, wid) => {const v = [-u[1], u[0]];return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + u[0] * a * len / 2 + v[0] * b * wid / 2, s + u[1] * a * len / 2 + v[1] * b * wid / 2]);};
    const low = ring => {let m = Infinity;for (const p of ring) m = Math.min(m, height(p[0], p[1]));return ground + m;};
    // A figure in bronze (a standing statue on its pedestal), facing n.
    const statue = (x, s, n, g0, scale = 1, mat = M.bronze) => {
      box(x, s, n, 1.6 * scale, 1.6 * scale, g0 - .5, g0 + 1.8 * scale, M.granite);
      cyl(x, s, .32 * scale, .26 * scale, g0 + 1.8 * scale, g0 + 3.3 * scale, mat, 8);ball(x, g0 + 3.55 * scale, s, .22 * scale, mat, 7);
    };
    for (const l of list) {
      const ring = l.ring ? ccw(pairs(l.ring)) : null, [cx, cs] = l.c, g0 = ground + height(cx, cs);
      if (l.kind === 'palace') {
        const b = low(ring) - 1, eave = g0 + l.eave, top = g0 + l.top;
        prism(offset(ring, .25), b, g0 + 3.2, M.plinth);prism(ring, g0 + 3.2 - .01, eave - 1, M.cream);prism(offset(ring, .6), eave - 1, eave, M.white);
        const inner = offset(ring, -4);band(offset(ring, .35), eave, inner, eave + 4.2, M.roof);lid(inner, eave + 4.2, M.roof);
        // the columned front (over the middle of the side facing the statue): the porch, the balcony on it, the columns, the attic
        const F = l.statue ? facing(ring, l.statue, 12) : null;
        const front = F ? (x, s) => Math.abs((x - F.m[0]) * F.u[0] + (s - F.m[1]) * F.u[1]) < F.L / 2 + 1 && Math.abs((x - F.m[0]) * F.n[0] + (s - F.m[1]) * F.n[1]) < 8 : null;
        ring.forEach((p, i) => {const q = ring[(i + 1) % ring.length];for (const [y, h, out] of [[g0 + 1.9, 1.9, .28], [g0 + 6.6, 2.6, .08], [g0 + 10.8, 2.6, .08], [g0 + 14.1, 1.3, .08]]) winRow(p, q, y, 1.3, h, 4.4, out, front);});
        if (F) {
          const span = Math.min(F.L * .8, 26), pm = [F.m[0] + F.n[0] * 2.5, F.m[1] + F.n[1] * 2.5], deck = g0 + 5.4;
          box(pm[0], pm[1], F.u, span, 6, b, deck, M.white);
          box(F.m[0] + F.n[0] * 5.35, F.m[1] + F.n[1] * 5.35, F.u, span, .3, deck, deck + 1.1, M.white);// the balcony's balustrade
          for (const sg of [-1, 1]) box(pm[0] + F.u[0] * sg * (span / 2 - .15), pm[1] + F.u[1] * sg * (span / 2 - .15), F.u, .3, 6, deck, deck + 1.1, M.white);
          const nc = 8;for (let i = 0; i < nc; i++) {const t = (i / (nc - 1) - .5) * (span - 3), x = F.m[0] + F.u[0] * t + F.n[0] * 1.6, s = F.m[1] + F.u[1] * t + F.n[1] * 1.6;cyl(x, s, .55, .47, deck, eave - 2, M.white, 12);}
          box(F.m[0] + F.n[0] * 1.2, F.m[1] + F.n[1] * 1.2, F.u, span - 1, 3.2, eave - 2, eave - .9, M.white);
          box(F.m[0] - F.n[0] * .5, F.m[1] - F.n[1] * .5, F.u, span * .7, 5, eave - .9, eave + 2.6, M.cream);
          box(F.m[0] - F.n[0] * .5, F.m[1] - F.n[1] * .5, F.u, span * .7 + .6, 5.6, eave + 2.6, eave + 3.1, M.white);
          solid(rect(pm[0], pm[1], F.u, span, 6), b - .5, eave + 4);
          // the flag on the roof behind the front (Norway's flag, 22 x 16, flying along the front)
          const fx = F.m[0] - F.n[0] * 9, fs = F.m[1] - F.n[1] * 9, pole = top + 9;cyl(fx, fs, .13, .09, eave + 3, pole, M.white, 6);ball(fx, pole + .15, fs, .2, M.white, 6);
          const k = .2, at = (a, y) => [fx + F.u[0] * (a * k + .2), y, fs + F.u[1] * (a * k + .2)], fy = pole - .3 - 8 * k;
          const flag = (a0, a1, b0, b1, th, mat) => {const [x, y, s] = at((a0 + a1) / 2, fy - 8 * k + (b0 + b1) / 2 * k);box(x, s, F.u, (a1 - a0) * k, th, y - (b1 - b0) * k / 2, y + (b1 - b0) * k / 2, mat);};
          flag(0, 22, 0, 16, .04, M.flagRed);flag(6, 10, 0, 16, .07, M.flagWhite);flag(0, 22, 6, 10, .07, M.flagWhite);flag(7, 9, 0, 16, .1, M.flagBlue);flag(0, 22, 7, 9, .1, M.flagBlue);
        }
        // Karl Johan on his horse, on a high granite pedestal on Slottsplassen, looking down Karl Johans gate
        if (l.statue) {
          const [sx, ss] = l.statue, y0 = ground + height(sx, ss), n = F ? F.n : [1, 0], v = [-n[1], n[0]], P = y0 + 5;
          box(sx, ss, n, 7, 4.2, y0 - .5, y0 + .6, M.granite);box(sx, ss, n, 5.6, 3, y0 + .6, P, M.granite);box(sx, ss, n, 6.2, 3.5, P - .5, P, M.stone);
          box(sx, ss, n, 3.3, 1.2, P + 2, P + 3.4, M.bronze);// the horse
          for (const [a, c] of [[1.2, .4], [1.2, -.4], [-1.2, .4], [-1.2, -.4]]) box(sx + n[0] * a + v[0] * c, ss + n[1] * a + v[1] * c, n, .3, .3, P, P + 2.2, M.bronze);
          box(sx + n[0] * 1.9, ss + n[1] * 1.9, n, .9, .6, P + 3, P + 4.4, M.bronze);box(sx + n[0] * 2.4, ss + n[1] * 2.4, n, 1, .45, P + 3.9, P + 4.4, M.bronze);
          box(sx - n[0] * .1, ss - n[1] * .1, n, .7, .8, P + 3.4, P + 5.1, M.bronze);ball(sx, P + 5.45, ss, .3, M.bronze, 7);// the rider
          solid(rect(sx, ss, n, 7, 4.2), y0 - .5, P + 5.5);
        }
        solid(ring, b - .5, top + 4);
      } else if (l.kind === 'stadium') {
        const r1 = offset(ring, -2), r2 = offset(ring, -20), roofIn = offset(ring, -15), b = low(ring) - 1;
        // (the track and the pitch over the highest ground inside, so the terrain does not show through them)
        let hi = height(cx, cs);for (const p of r2) hi = Math.max(hi, height(p[0], p[1]));for (const p of offset(ring, -32)) hi = Math.max(hi, height(p[0], p[1]));
        const y = ground + hi + .08;
        prism(ring, b, g0 + 17, M.stand, [r1.slice().reverse()]);// the outer wall
        band(r1, g0 + 15, r2, Math.max(g0 + 2.2, y + 1.2), M.seats);band(r2, Math.max(g0 + 2.2, y + 1.2), r2, b, M.standD);// the stands and their front wall
        prism(r2, b, y, M.track);prism(offset(ring, -32), b, y + .05, M.pitch);
        prism(offset(ring, .3), g0 + 17, g0 + 17.6, M.dark, [roofIn.slice().reverse()]);// the roof over the stands
        ring.forEach((p, i) => {const q = ring[(i + 1) % ring.length];winRow(p, q, g0 + 4, 2.2, 2.2, 6);});
        solid(ring, b - .5, g0 + 18);
      } else if (l.kind === 'dome') {
        const b = low(ring) - 1, r = Math.sqrt(area(ring) / Math.PI), wall = g0 + 10;
        prism(ring, b, wall - .6, M.hall);prism(offset(ring, .12), g0 + 4, g0 + 7, M.glass);prism(offset(ring, .45), wall - .6, wall, M.white);
        const dome = new T.SphereGeometry(r * .92, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2);dome.scale(1, (l.top - 10) / (r * .92), 1);dome.translate(cx, wall, cs);add(dome, M.dome);
        cyl(cx, cs, 2.4, 2.4, g0 + l.top - .4, g0 + l.top + 2.2, M.white, 12);const cone = new T.ConeGeometry(2.8, 1.6, 12);cone.translate(cx, g0 + l.top + 3, cs);add(cone, M.dome);
        solid(ring, b - .5, g0 + l.top + 2);
      } else if (l.kind === 'theatre') {
        const b = low(ring) - 1, eave = g0 + l.eave, top = g0 + l.top, A = axes(ring);
        prism(offset(ring, .2), b, g0 + 2.6, M.stone);prism(ring, g0 + 2.6 - .01, eave - .8, M.sand);prism(offset(ring, .5), eave - .8, eave, M.white);
        const inner = offset(ring, -3);band(offset(ring, .3), eave, inner, eave + 3, M.dark);lid(inner, eave + 3, M.dark);
        // the stage house: a tall block in the middle with a green copper hip roof
        const sw = A.lu * .32, sd = A.lv * .45, h0 = top - 5, sr = rect(A.c[0], A.c[1], A.u, sw, sd);
        box(A.c[0], A.c[1], A.u, sw, sd, eave, h0, M.sand);box(A.c[0], A.c[1], A.u, sw + .6, sd + .6, h0 - .6, h0, M.white);
        const sr2 = rect(A.c[0], A.c[1], A.u, sw * .45, sd * .3);band(rect(A.c[0], A.c[1], A.u, sw + .4, sd + .4), h0, sr2, top, M.copper);lid(sr2, top, M.copper);
        const F = l.face ? facing(ring, l.face, 12) : null;
        ring.forEach((p, i) => {const q = ring[(i + 1) % ring.length];for (const [y, h] of [[g0 + 1.4, 1.6], [g0 + 6, 3], [g0 + 11, 2.2]]) winRow(p, q, y, 1.4, h, 4, .1, F ? (x, s) => Math.abs((x - F.m[0]) * F.u[0] + (s - F.m[1]) * F.u[1]) < 9 && Math.abs((x - F.m[0]) * F.n[0] + (s - F.m[1]) * F.n[1]) < 6 : null);});
        if (F) {
          // the portico: steps, six columns, the entablature and the pediment; Ibsen and Bjørnson on either side in front
          const span = Math.min(16, F.L * .8), pm = [F.m[0] + F.n[0] * 2.2, F.m[1] + F.n[1] * 2.2];
          box(pm[0], pm[1], F.u, span + 2, 4.4, b, g0 + .9, M.stone);
          for (let i = 0; i < 6; i++) {const t = (i / 5 - .5) * (span - 1.5);cyl(F.m[0] + F.u[0] * t + F.n[0] * 3, F.m[1] + F.u[1] * t + F.n[1] * 3, .5, .42, g0 + .9, eave - 2.2, M.white, 12);}
          box(pm[0], pm[1], F.u, span + .6, 4.6, eave - 2.2, eave - .6, M.white);
          const tri = new T.Shape([new T.Vector2(-span / 2 - .3, 0), new T.Vector2(span / 2 + .3, 0), new T.Vector2(0, 3.2)]), pg = new T.ExtrudeGeometry(tri, {depth: 4.2, bevelEnabled: false});
          pg.translate(0, 0, -2.1);pg.rotateY(Math.atan2(-F.u[1], F.u[0]));pg.translate(pm[0], eave - .6, pm[1]);add(pg, M.white);
          for (const sg of [-1, 1]) statue(F.m[0] + F.u[0] * sg * (span / 2 + 5) + F.n[0] * 9, F.m[1] + F.u[1] * sg * (span / 2 + 5) + F.n[1] * 9, F.n, ground + height(F.m[0] + F.n[0] * 9, F.m[1] + F.n[1] * 9));
          solid(rect(pm[0], pm[1], F.u, span + 2, 4.4), b - .5, eave + 3);
        }
        solid(ring, b - .5, top + 2);
      } else if (l.kind === 'cityhall') {
        const b = low(ring) - 1, A = axes(ring), roof = g0 + l.top;
        prism(ring, b, roof - 1.2, M.brick);prism(offset(ring, .35), roof - 1.2, roof, M.brick2);
        ring.forEach((p, i) => {const q = ring[(i + 1) % ring.length];for (const y of [g0 + 3, g0 + 8, g0 + 13, g0 + 17.5]) winRow(p, q, y, 1.5, 2.6, 4.5, .08);});
        // the two towers, on the side facing the city (the theatre), the east one (66 m) a little taller than the west one
        const d = l.face ? [l.face[0] - A.c[0], l.face[1] - A.c[1]] : [0, -1], du = d[0] * A.u[0] + d[1] * A.u[1], dv = d[0] * A.v[0] + d[1] * A.v[1];
        const f = Math.abs(du) > Math.abs(dv) ? A.u.map(c => c * Math.sign(du)) : A.v.map(c => c * Math.sign(dv)), fl = Math.abs(du) > Math.abs(dv) ? A.lu : A.lv;
        const q = [-f[1], f[0]], ql = Math.abs(du) > Math.abs(dv) ? A.lv : A.lu, TW = Math.min(24, ql * .27), TD = Math.min(22, fl * .3);
        const hs = (l.towers || [66, 63]).slice().sort((a, c) => c - a), sides = [-1, 1].sort((a, c) => (A.c[0] + q[0] * c) - (A.c[0] + q[0] * a));// east (larger x) first
        sides.forEach((sg, i) => {
          const x = A.c[0] + f[0] * (fl / 2 - TD / 2 - 2) + q[0] * sg * (ql / 2 - TW / 2 - 3), s = A.c[1] + f[1] * (fl / 2 - TD / 2 - 2) + q[1] * sg * (ql / 2 - TW / 2 - 3), H = g0 + hs[i];
          box(x, s, q, TW, TD, b, H - 3, M.brick);box(x, s, q, TW + .6, TD + .6, H - 3, H - 1.6, M.brick2);box(x, s, q, TW - 1, TD - 1, H - 1.6, H, M.brick);
          const rr = rect(x, s, q, TW, TD);rr.forEach((p, j) => {const c = rr[(j + 1) % 4], L = Math.hypot(c[0] - p[0], c[1] - p[1]), k = Math.max(2, Math.round(L / 4.5));
            for (let m = 0; m < k; m++) {const t = (m + .5) / k, u = [(c[0] - p[0]) / L, (c[1] - p[1]) / L], o = [u[1], -u[0]], wx = p[0] + (c[0] - p[0]) * t + o[0] * .08, ws = p[1] + (c[1] - p[1]) * t + o[1] * .08;
              for (let y = roof + 3; y < H - 7; y += 4.2) windows.push({x: wx, s: ws, y, w: 1.1, h: 2.8, u});}});
          // the clock on the east tower's side facing the fjord
          if (i === 0) {const cx2 = x - f[0] * (TD / 2 + .1), cs2 = s - f[1] * (TD / 2 + .1), cg = new T.CylinderGeometry(3, 3, .25, 20);cg.rotateX(Math.PI / 2);cg.rotateY(Math.atan2(-f[0], -f[1]) + Math.PI);cg.translate(cx2, H - 12, cs2);add(cg, M.flagWhite);}
          solid(rr, b - .5, H + 1);
        });
        solid(ring, b - .5, roof + 2);
      } else if (l.kind === 'fountain') {
        const b = low(ring) - .5, rim = offset(ring, -1.2), C = centre(ring);
        prism(ring, b, g0 + .7, M.granite, [rim.slice().reverse()]);prism(rim, b, g0 + .35, M.water);
        cyl(C[0], C[1], 3, 2.6, g0 + .35, g0 + 1.4, M.granite, 16);
        for (let i = 0; i < 6; i++) {const a = i * Math.PI / 3;cyl(C[0] + Math.cos(a) * 1.9, C[1] + Math.sin(a) * 1.9, .5, .4, g0 + 1.4, g0 + 4.4, M.bronze, 8);}
        cyl(C[0], C[1], 2.2, 4.6, g0 + 4.4, g0 + 5.4, M.bronze, 20);
        // the tree groups round the rim
        let per = 0;const lens = ring.map((p, i) => {const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);per += L;return L;});
        const ring2 = offset(ring, -.6);for (let k = 0; k < 20; k++) {let t = (k + .5) * per / 20, i = 0;while (t > lens[i] && i < lens.length - 1) {t -= lens[i];i++;}const p = ring2[i], q = ring2[(i + 1) % ring2.length], f = t / lens[i], x = p[0] + (q[0] - p[0]) * f, s = p[1] + (q[1] - p[1]) * f;
          cyl(x, s, .2, .16, g0 + .7, g0 + 2.4, M.bronze, 6);const cone = new T.ConeGeometry(1, 2.6, 7);cone.translate(x, g0 + 3.6, s);add(cone, M.bronze);}
        solid(ring, b - .5, g0 + .7);
      } else if (l.kind === 'vbridge') {
        // a level granite deck (on the highest ground along it), granite parapets with the sculptures on them, a lamp at each corner
        const [ax, as] = l.a, [bx, bs] = l.b, L = Math.hypot(bx - ax, bs - as), u = [(bx - ax) / L, (bs - as) / L], v = [-u[1], u[0]], w = l.w || 15;
        let hi = -Infinity, lo = Infinity;for (let t = 0; t <= L; t += 4) for (const o of [-w / 2, 0, w / 2]) {const h = height(ax + u[0] * t + v[0] * o, as + u[1] * t + v[1] * o);hi = Math.max(hi, h);lo = Math.min(lo, h);}
        const topRel = hi + .15, top = ground + topRel, mx = (ax + bx) / 2, ms = (as + bs) / 2;
        box(mx, ms, u, L, w, ground + lo - 1, top, M.stone);
        for (const sg of [-1, 1]) {
          const px = mx + v[0] * sg * (w / 2 - .35), ps = ms + v[1] * sg * (w / 2 - .35);box(px, ps, u, L, .7, top - .01, top + 1, M.granite);
          solid(rect(px, ps, u, L, .7), ground + lo - 1, top + 1);
          // simple figures on the parapets, unless game-museums.js puts its statues there (l.figures === false, issue #255)
          const n = l.figures === false ? 0 : 14;for (let k = 0; k < n; k++) {const t = ((k + .5) / n - .5) * (L - 4), x = px + u[0] * t, s = ps + u[1] * t;box(x, s, u, .9, .9, top + 1, top + 1.3, M.granite);cyl(x, s, .28, .22, top + 1.3, top + 2.8, M.bronze, 7);ball(x, top + 3.05, s, .21, M.bronze, 6);}
          for (const e of [-1, 1]) {const x = px + u[0] * e * (L / 2 - .5), s = ps + u[1] * e * (L / 2 - .5);cyl(x, s, .35, .3, top + 1, top + 5.5, M.granite, 8);ball(x, top + 5.9, s, .45, M.flagWhite, 8);}
        }
        bumps.push((x, s) => {const a = (x - mx) * u[0] + (s - ms) * u[1], c = (x - mx) * v[0] + (s - ms) * v[1];return Math.abs(a) <= L / 2 && Math.abs(c) <= w / 2 ? topRel : null;});
      } else if (l.kind === 'mast') {
        const b = low(ring) - 1, top = g0 + l.top;
        prism(ring, b, top, M.white);
        cyl(cx, cs, 1.1, .35, top, g0 + l.mast, M.mast, 6);
        ball(cx, g0 + l.mast + .4, cs, .7, M.red, 8);
        solid(ring, b - .5, top + 4);
      } else if (l.kind === 'tower') {
        // a point (no outline): the shaft from 1 m under the ground, the cabin round it, the aerial (Tryvannstårnet, issue #245)
        const b = g0 - 1, top = g0 + l.top, cab = g0 + (l.cabin || l.top * .6), ant = g0 + (l.mast || l.top);
        cyl(cx, cs, 5.4, 3.2, b, top, M.stand, 16);
        cyl(cx, cs, 7.6, 7.6, cab, cab + 7, M.glass, 16);cyl(cx, cs, 8.2, 3.6, cab + 7, cab + 9, M.white, 16);cyl(cx, cs, 3.6, 7.8, cab - 2, cab, M.white, 16);
        cyl(cx, cs, 1.3, .35, top, ant, M.mast, 8);ball(cx, ant + .4, cs, .8, M.red, 8);
        const oct = [];for (let k = 0; k < 8; k++) oct.push([cx + 5.4 * Math.cos(k * Math.PI / 4), cs + 5.4 * Math.sin(k * Math.PI / 4)]);
        solid(oct, b, top);
      } else if (l.kind === 'lift') {
        // a ski lift along its line (issue #245, Tryvann's winter park): steel pylons, the cable (two on a chair lift, with
        // chairs; one on a drag lift, with T-bars), a hut at each end
        const P = pairs(l.p), chair = l.lift === 'chair', H = chair ? 9 : 6, gap = chair ? 3.2 : 0, every = chair ? 55 : 40;
        const seg = [];let L = 0;for (let i = 0; i + 1 < P.length; i++) {const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);seg.push(d);L += d;}
        const at = t => {let d = t * L;for (let i = 0; i < seg.length; i++) {if (d <= seg[i] || i === seg.length - 1) {const f = seg[i] ? Math.min(1, d / seg[i]) : 0, u = seg[i] ? [(P[i + 1][0] - P[i][0]) / seg[i], (P[i + 1][1] - P[i][1]) / seg[i]] : [1, 0];return {x: P[i][0] + (P[i + 1][0] - P[i][0]) * f, s: P[i][1] + (P[i + 1][1] - P[i][1]) * f, u};}d -= seg[i];}return {x: P[0][0], s: P[0][1], u: [1, 0]};};
        const Y = new T.Vector3(0, 1, 0), rod = (a, b, r, mat) => {const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();if (len < .01) return;const g = new T.CylinderGeometry(r, r, len, 4, 1, true);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y, d.normalize()));g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);add(g, mat);};
        const n = Math.max(1, Math.round(L / every)), tops = [];
        for (let i = 0; i <= n; i++) {
          const p = at(i / n), y0 = ground + height(p.x, p.s), v = [-p.u[1], p.u[0]], end = i === 0 || i === n;
          if (end) {box(p.x, p.s, p.u, 7, 6, y0 - .5, y0 + 3.6, M.white);box(p.x, p.s, p.u, 7.8, 6.8, y0 + 3.6, y0 + 4, M.dark);solid(rect(p.x, p.s, p.u, 7, 6), y0 - .5, y0 + 4);}
          else {box(p.x, p.s, p.u, .6, .6, y0 - .5, y0 + H, M.mast);solid(rect(p.x, p.s, p.u, .8, .8), y0 - .5, y0 + H);}
          const yt = end ? y0 + 4.6 : y0 + H;if (chair && !end) box(p.x, p.s, v, 2 * gap + 1, .35, yt - .35, yt, M.mast);
          tops.push({x: p.x, s: p.s, y: yt, v});
        }
        for (const side of chair ? [-1, 1] : [0]) for (let i = 0; i < n; i++) {
          const a = tops[i], b = tops[i + 1], A = [a.x + a.v[0] * gap * side, a.y, a.s + a.v[1] * gap * side], B = [b.x + b.v[0] * gap * side, b.y, b.s + b.v[1] * gap * side];
          rod(A, B, .05, M.dark);
          const span = Math.hypot(B[0] - A[0], B[2] - A[2]), k = Math.floor(span / (chair ? 14 : 16));
          for (let j = 1; j <= k; j++) {
            const f = j / (k + 1), c = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f], drop = chair ? 2.4 : 1.6;
            rod(c, [c[0], c[1] - drop, c[2]], .04, M.dark);
            if (chair) box(c[0], c[2], a.v, 1.8, .55, c[1] - drop - .15, c[1] - drop + .1, M.seats);
            else box(c[0], c[2], a.v, .9, .08, c[1] - drop - .06, c[1] - drop + .06, M.dark);
          }
        }
      } else if (l.kind === 'monolith') {
        // six steps of 0.3 m (walkable), each a 1.5 m narrower octagon, and the column on the top
        const b = g0 - 1;let y = g0;
        for (let k = 0; k < 6; k++) {const r = 20 - k * 1.5, step = new T.CylinderGeometry(r, r, y + .3 - b, 8);step.translate(cx, (b + y + .3) / 2, cs);add(step, M.granite);y += .3;}
        const base = g0 - ground;bumps.push((x, s) => {const d = Math.hypot(x - cx, s - cs);if (d > 20) return null;let n = 0;for (let k = 0; k < 6; k++) if (d < 20 - k * 1.5) n++;return base + n * .3;});
        const col = new T.CylinderGeometry(1.15, 1.6, l.top - 1.8, 4);col.rotateY(Math.PI / 4);col.translate(cx, y + (l.top - 1.8) / 2, cs);add(col, M.granite);
        solid([[cx - 1.6, cs - 1.6], [cx + 1.6, cs - 1.6], [cx + 1.6, cs + 1.6], [cx - 1.6, cs + 1.6]], y - .1, y + l.top);
      }
    }
    // ---------- merge ----------
    for (const [mat, geos] of bag) {
      let n = 0;for (const g of geos) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);let o = 0;
      for (const g of geos) {if (!g.attributes.normal) g.computeVertexNormals();pos.set(g.attributes.position.array, o * 3);nor.set(g.attributes.normal.array, o * 3);o += g.attributes.position.count;g.dispose();}
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(pos, 3));geo.setAttribute('normal', new T.BufferAttribute(nor, 3));geo.computeBoundingSphere();
      const a = new T.Mesh(geo, mat);a.name = 'Landmark';a.castShadow = a.receiveShadow = true;a.userData.noMerge = true;near.add(a);
      const c = a.clone();c.castShadow = false;far.add(c);
    }
    if (windows.length) {
      const g = new T.BoxGeometry(1, 1, .3), im = new T.InstancedMesh(g, M.glass, windows.length), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), sc = new T.Vector3(), p = new T.Vector3();
      windows.forEach((wd, i) => {e.set(0, Math.atan2(-wd.u[1], wd.u[0]), 0);q.setFromEuler(e);sc.set(wd.w, wd.h, 1);p.set(wd.x, wd.y, wd.s);m4.compose(p, q, sc);im.setMatrixAt(i, m4);});
      im.name = 'Landmark windows';im.userData.noMerge = true;im.computeBoundingSphere();near.add(im);
    }
    return {near, far, solids, bumps};
  }
  return {build, centre, inset, offset, facing, axes};
});

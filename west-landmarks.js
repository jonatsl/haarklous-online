/* Landmarks of the west of Oslo (issue #192), a simple model each, built with their tile (west-world.js):
 *   palace   Det kongelige slott: cream walls to the eaves, a low grey-green roof, a pale portico in the middle of the long side
 *   stadium  Bislett stadion: a ring of stands round a red running track and a green pitch
 *   dome     Colosseum kino: a round hall with its big dark dome
 *   mast     NRK Marienlyst: the broadcasting house with its tall mast (red light on top)
 *   monolith Monolitten in Frognerparken: the granite column on its stepped plateau (you can walk up the steps)
 * Data from west-data.js (tools/make-west.py: OSM outlines, (c) OpenStreetMap contributors, ODbL 1.0).
 * WestLandmarks.build(kit, list) -> {near: Group, far: Group, solids: [...], bumps: [(x, s) -> ground height there or null]} (the
 *   plateau's steps are ground you walk up); kit {T, ground, height(x, s) local, toWorld}.
 * WestLandmarks.centre(ring) and .inset(ring, f) are pure (Node-tested).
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
  const area = ring => Math.abs(ring.reduce((a, p, i) => {const q = ring[(i + 1) % ring.length];return a + p[0] * q[1] - q[0] * p[1];}, 0) / 2);
  let mats = null;
  function materials(T) {
    if (mats) return mats;
    const m = (color, rough = .85, metal = 0) => new T.MeshStandardMaterial({color, roughness: rough, metalness: metal});
    mats = {cream: m(0xe8dcc0), roof: m(0x7f8c82, .7, .2), white: m(0xf1eee6), stand: m(0xb9b6ae), track: m(0xa5493a, .95), pitch: m(0x4f7d3b, .95),
      dome: m(0x4c5555, .5, .4), hall: m(0xd8d0bd), granite: m(0x9c9a93, .8), mast: m(0xd9dadb, .5, .5), red: new T.MeshBasicMaterial({color: 0xff2a1a})};
    return mats;
  }
  function build(kit, list) {
    const {T, ground, height, toWorld} = kit, M = materials(T), near = new T.Group(), far = new T.Group(), solids = [], bumps = [];
    near.name = 'Landmarks (west)';far.name = 'Landmarks (west, far)';
    // A prism over a ring (local x, s) from y0 to y1, with optional holes (rings).
    const prism = (ring, y0, y1, mat, holes = []) => {
      const shape = new T.Shape(ring.map(([x, s]) => new T.Vector2(x, -s)));for (const h of holes) shape.holes.push(new T.Path(h.map(([x, s]) => new T.Vector2(x, -s))));
      const g = new T.ExtrudeGeometry(shape, {depth: y1 - y0, bevelEnabled: false});g.rotateX(-Math.PI / 2);g.translate(0, y0, 0);
      return put(g, mat);
    };
    const put = (g, mat, x = 0, y = 0, s = 0) => {const a = new T.Mesh(g, mat);a.position.set(x, y, s);a.castShadow = a.receiveShadow = true;a.userData.noMerge = true;near.add(a);const b = a.clone();b.castShadow = false;far.add(b);return a;};
    const solid = (ring, y0, y1, kind = 'building') => solids.push({points: ring.map(([x, s]) => toWorld(x, s)), minY: y0, maxY: y1, kind});
    const low = ring => {let m = Infinity;for (const p of ring) m = Math.min(m, height(p[0], p[1]));return ground + m;};
    for (const l of list) {
      const ring = l.ring ? pairs(l.ring) : null, [cx, cs] = l.c, g0 = ground + height(cx, cs);
      if (l.kind === 'palace') {
        const b = low(ring) - 1, eave = g0 + l.eave, top = g0 + l.top;
        prism(ring, b, eave, M.cream);prism(inset(ring, .96), eave, eave + (top - eave) * .45, M.roof);
        // the portico: a pale block in front of the middle of the longest side
        let best = 0, a = null, c = null;ring.forEach((p, i) => {const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);if (L > best) {best = L;a = p;c = q;}});
        if (a) {const ux = (c[0] - a[0]) / best, us = (c[1] - a[1]) / best, mx = (a[0] + c[0]) / 2, ms = (a[1] + c[1]) / 2, [ox, os] = [mx - cx, ms - cs], sgn = Math.sign(-us * ox + ux * os) || 1, nx = -us * sgn, ns = ux * sgn;
          const P = [[mx - ux * 9, ms - us * 9], [mx + ux * 9, ms + us * 9], [mx + ux * 9 + nx * 5, ms + us * 9 + ns * 5], [mx - ux * 9 + nx * 5, ms - us * 9 + ns * 5]];
          prism(P, b, eave + 2, M.white);solid(P, b - .5, eave + 6);}
        solid(ring, b - .5, top + 4);
      } else if (l.kind === 'stadium') {
        const b = low(ring) - 1, inner = inset(ring, .74), field = inset(ring, .6), y = g0 + .04;
        prism(ring, b, g0 + 14, M.stand, [inner.slice().reverse()]);
        prism(inner, b, y, M.track);prism(field, b, y + .02, M.pitch);
        solid(ring, b - .5, g0 + 18);
      } else if (l.kind === 'dome') {
        const b = low(ring) - 1, r = Math.sqrt(area(ring) / Math.PI), wall = g0 + 10;
        prism(ring, b, wall, M.hall);
        const dome = new T.SphereGeometry(r * .92, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);dome.scale(1, (l.top - 10) / (r * .92), 1);put(dome, M.dome, cx, wall, cs);
        solid(ring, b - .5, g0 + l.top + 2);
      } else if (l.kind === 'mast') {
        const b = low(ring) - 1, top = g0 + l.top;
        prism(ring, b, top, M.white);
        const mast = new T.CylinderGeometry(.35, 1.1, l.mast - l.top, 6);put(mast, M.mast, cx, top + (l.mast - l.top) / 2, cs);
        put(new T.SphereGeometry(.7, 8, 6), M.red, cx, g0 + l.mast + .4, cs);
        solid(ring, b - .5, top + 4);
      } else if (l.kind === 'monolith') {
        // six steps of 0.3 m (walkable), each a 1.5 m narrower octagon, and the column on the top
        const b = g0 - 1;let y = g0;
        for (let k = 0; k < 6; k++) {
          const r = 20 - k * 1.5, step = new T.CylinderGeometry(r, r, y + .3 - b, 8);put(step, M.granite, cx, (b + y + .3) / 2, cs);y += .3;
        }
        const base = g0 - ground;bumps.push((x, s) => {const d = Math.hypot(x - cx, s - cs);if (d > 20) return null;let n = 0;for (let k = 0; k < 6; k++) if (d < 20 - k * 1.5) n++;return base + n * .3;});
        const col = new T.CylinderGeometry(1.15, 1.6, l.top - 1.8, 4);col.rotateY(Math.PI / 4);put(col, M.granite, cx, y + (l.top - 1.8) / 2, cs);
        solid([[cx - 1.6, cs - 1.6], [cx + 1.6, cs - 1.6], [cx + 1.6, cs + 1.6], [cx - 1.6, cs + 1.6]], y - .1, y + l.top);
      }
    }
    return {near, far, solids, bumps};
  }
  return {build, centre, inset};
});

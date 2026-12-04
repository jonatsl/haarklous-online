/* IKEA Furuset (issue #313, idea 41: "Furnish your flat: buy furniture at IKEA Furuset or a second-hand shop"): the real store at
 * Strømsveien 303, in the east map (tile 211), with a showroom you walk into, the 20 pieces of furnish.js in their new (IKEA)
 * look, and tills where you buy them and carry them home (no delivery fee; the phone's order keeps its 199 kr delivery).
 * The data (the building, its main entrance, the car parks) is ikea-data.js (tools/make-ikea.cjs, OpenStreetMap).
 *
 * Pure (Node-tested in tests/ikea.test.cjs). The store's frame F: origin at the main entrance, `u` along the north wall (west to
 * east), `v` into the store (v = [-u[1], u[0]]); a point is (a, b): a metres along, b metres in. fpt(F, a, b) -> [x, s];
 * fab(F, x, s) -> [a, b]. Everything inside is planned in (a, b); game-ikea.js draws a group turned so its x is a and its z is b.
 *   IkeaStore.frame(D) -> {c, u, v}; ring(D) -> [[x, s]]; ringAB(D, F) -> [[a, b]];
 *   ROOM (the showroom and market hall: a0 a1 b0 b1, ceiling h), DOOR (the opening: w, h), H (the building's height);
 *   SETS (five room sets along the back wall: name, centre a, pieces [piece, da, b, turns, tag?]); layout() -> {items (Furnish
 *   items in the (a, b) frame: u = a, v = b), tags [{p, a, b}], partitions, tills, racks}; TILLS; tillAt(a, b) (the till you
 *   stand at, -1 none); pieceAt(L, a, b) (the item you look at, its index or -1); tagAt(L, a, b) (the price tag you stand at); solids(L) (rectangles [a0, a1, b0, b1, y0, y1]);
 *   priceList() -> [{p, name, kr}] (the new price, nothing for delivery); inShop(a, b); walls(D, F) (the outer walls as
 *   [a0, b0, a1, b1] pieces in the frame, the door's gap left out); pylon(F) (the sign by the car park's way in).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.IkeaStore = api;
})(typeof window === 'undefined' ? globalThis : window, function (G) {
  'use strict';
  const FN = () => G.Furnish || (typeof require === 'function' ? require('./furnish.js') : null);
  const pairs = f => {const out = [];for (let i = 0; i + 1 < f.length; i += 2) out.push([f[i], f[i + 1]]);return out;};
  const ring = D => pairs(D.ring);
  const fpt = (F, a, b) => [F.c[0] + F.u[0] * a + F.v[0] * b, F.c[1] + F.u[1] * a + F.v[1] * b];
  const fab = (F, x, s) => {const dx = x - F.c[0], ds = s - F.c[1];return [dx * F.u[0] + ds * F.u[1], dx * F.v[0] + ds * F.v[1]];};
  // The frame: the ring edge the main entrance lies on gives the wall's direction; u points so that v (= [-u1, u0]) goes into the store.
  function frame(D) {
    const R = ring(D), c = D.door.slice(0, 2);let best = null, bd = Infinity;
    for (let i = 0; i < R.length; i++) {
      const p = R[i], q = R[(i + 1) % R.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);if (L < .5) continue;
      const t = Math.max(0, Math.min(1, ((c[0] - p[0]) * (q[0] - p[0]) + (c[1] - p[1]) * (q[1] - p[1])) / (L * L))), d = Math.hypot(p[0] + (q[0] - p[0]) * t - c[0], p[1] + (q[1] - p[1]) * t - c[1]);
      if (d < bd - 1e-6 || (d < bd + 1e-6 && best && L > best.L)) {bd = d;best = {p, q, L};}
    }
    let u = [(best.q[0] - best.p[0]) / best.L, (best.q[1] - best.p[1]) / best.L];
    const cx = R.reduce((a, p) => a + p[0], 0) / R.length, cs = R.reduce((a, p) => a + p[1], 0) / R.length;
    if ((cx - c[0]) * -u[1] + (cs - c[1]) * u[0] < 0) u = [-u[0], -u[1]];
    return {c, u, v: [-u[1], u[0]]};
  }
  const ringAB = (D, F) => ring(D).map(([x, s]) => fab(F, x, s));

  // ---------- The inside (a along the front, b in from it) ----------
  const H = 16;// the blue box's height over the floor (the real store is a tall two-storey box; OSM gives no height)
  const WALL = .5;// the outer walls' thickness (inwards from the outline)
  const DOOR = {w: 3.4, h: 3.6, glass: 3.2};// the opening; glass panes on each side out to glass + w / 2
  const ROOM = {a0: -24, a1: 28, b0: WALL, b1: 30.5, h: 5.5};// the showroom and market hall (one hall, the rest of the box is the warehouse)
  // Five room sets along the back wall, 10.4 m wide each, with low walls between them. Pieces: [piece, a from the set's middle,
  // b, quarter turns (0: its front faces the aisle), tag (the price tag stands by this one: 1 in front of it, or [a, b] of its own)].
  const SET_W = (ROOM.a1 - ROOM.a0) / 5, SET_B = 21;
  const SETS = [
    {name: 'Stue', en: 'Living room', floor: 0xc9b48f, pieces: [[8, 0, 28.15, 0, [1.15, 27.25]], [0, 0, 29.9, 0, 1], [2, 0, 28.15, 0, [-.75, 27.1]], [1, -2.6, 27.9, 1, 1], [7, 1.75, 29.95, 0, 1]]},
    {name: 'Spisestue', en: 'Dining room', floor: 0xb99a6e, pieces: [[3, 0, 27.0, 0, [1.4, 25.6]], [4, -.42, 26.22, 2, [-1.1, 25.6]], [4, .42, 26.22, 2, 0], [4, -.42, 27.78, 0, 0], [4, .42, 27.78, 0, 0], [9, -3.9, 29.95, 0, 1], [9, 3.9, 29.95, 0, 0]]},
    {name: 'Soverom', en: 'Bedroom', floor: 0xd2c3a8, pieces: [[10, 0, 29.4, 0, 1], [17, -1.15, 30.0, 0, 1], [17, 1.15, 30.0, 0, 0], [18, -3.9, 30.1, 0, 1], [12, 3.7, 30.18, 0, 1]]},
    {name: 'Kontor', en: 'Study', floor: 0xa9b3b8, pieces: [[11, -1.6, 30.12, 0, 1], [4, -1.6, 29.35, 2, 0], [5, 1.0, 30.27, 0, 1], [5, 1.85, 30.27, 0, 0], [14, 1.6, 28.1, 0, 1]]},
    {name: 'Hobbyrom', en: 'Music and games', floor: 0xb7a48a, pieces: [[6, -3.3, 30.22, 0, 1], [14, -3.3, 28.4, 0, 0], [15, -.6, 30.15, 0, 1], [16, 1.45, 30.25, 0, 1], [19, 3.4, 30.05, 0, 1], [13, -4.8, 26.3, 1, 1]]}
  ];
  const setMid = i => ROOM.a0 + SET_W * (i + .5);
  // Four tills by the way out, east of the door: a counter along b with a belt; the customer stands on its west side.
  const TILLS = [8, 11.5, 15, 18.5].map(a => ({a, b0: 3.2, b1: 6.2, cust: [a - 1.0, 4.7], staff: [a + .95, 4.9]}));
  // Self-serve racks in the market hall (flat-pack boxes on orange beams).
  const RACKS = [[-21.5, -15.5], [-13.5, -7.5]].map(([a0, a1]) => ({a0, a1, b0: 13, b1: 14.4, h: 3.6}));
  function layout() {
    const items = [], tags = [], partitions = [];
    SETS.forEach((S, i) => {
      const ca = setMid(i);
      for (const [p, da, b, r, tag] of S.pieces) {items.push({p, look: 0, r, u: Math.round((ca + da) * 1000) / 1000, v: b, set: i});if (tag) tags.push({p, i: items.length - 1, at: Array.isArray(tag) ? [ca + tag[0], tag[1]] : null});}
      if (i > 0) partitions.push({a: ROOM.a0 + SET_W * i, b0: SET_B, b1: ROOM.b1, h: 2.6});
    });
    // each tag stands in front of its piece, a little to the right (in the piece's own frame), at the aisle side
    const F = FN();
    for (const t of tags) {const it = items[t.i], P = F.PIECES[it.p], [u, v] = t.at || F.toFlat(it, Math.min(.45, P.w / 2), -P.d / 2 - .32);t.a = u;t.b = v;delete t.at;}
    return {items, tags, partitions, tills: TILLS, racks: RACKS, sets: SETS.map((S, i) => ({...S, a0: ROOM.a0 + SET_W * i, a1: ROOM.a0 + SET_W * (i + 1), b0: SET_B, b1: ROOM.b1}))};
  }
  const inShop = (a, b, m = 0) => a >= ROOM.a0 + m && a <= ROOM.a1 - m && b >= ROOM.b0 + m && b <= ROOM.b1 - m;
  // The till you stand at: within 1.4 m of its customer spot (or right by the counter's west side).
  function tillAt(a, b) {
    let best = -1, bd = 1.4;
    TILLS.forEach((t, i) => {const d = Math.min(Math.hypot(a - t.cust[0], b - t.cust[1]), a < t.a && a > t.a - 1.6 && b > t.b0 - .3 && b < t.b1 + .3 ? Math.abs(a - (t.a - .45)) : Infinity);if (d < bd) {bd = d;best = i;}});
    return best;
  }
  // The piece you look at or stand by (the Furnish rule: its rectangle 25 cm bigger; rugs last), only in the room sets.
  const pieceAt = (L, a, b) => b < SET_B - 1.5 ? -1 : FN().itemAt(L.items, a, b);
  // The price tag you stand at (within 1.1 m; the nearest): its index in L.tags, or -1. □ there buys that piece.
  function tagAt(L, a, b) {let best = -1, bd = 1.1;L.tags.forEach((t, i) => {const d = Math.hypot(a - t.a, b - t.b);if (d < bd) {bd = d;best = i;}});return best;}
  // Everything you bump into inside, as rectangles in the frame [a0, a1, b0, b1, y0, y1] (y over the floor).
  function solids(L) {
    const F = FN(), out = [];
    for (const it of L.items) {const P = F.PIECES[it.p];if (!P.solid) continue;const f = F.foot(it);out.push([f[0], f[1], f[2], f[3], -.3, P.h]);}
    for (const p of L.partitions) out.push([p.a - .06, p.a + .06, p.b0, p.b1, -.3, p.h]);
    for (const t of L.tills) out.push([t.a - .45, t.a + .45, t.b0, t.b1, -.3, 1.05]);
    for (const r of L.racks) out.push([r.a0, r.a1, r.b0, r.b1, -.3, r.h]);
    return out;
  }
  // What the tills sell: every piece, new, at the IKEA price (you carry it home: no delivery fee).
  const priceList = () => FN().PIECES.map((P, p) => ({p, name: P.name, kr: FN().cost(p, 0, 'carry')}));
  // The outer walls in the frame: each outline edge, with the door's gap cut out of the edges on the front line (b ≈ 0).
  function walls(D, F) {
    const R = ringAB(D, F), out = [], half = DOOR.w / 2;
    for (let i = 0; i < R.length; i++) {
      const p = R[i], q = R[(i + 1) % R.length];if (Math.hypot(q[0] - p[0], q[1] - p[1]) < .05) continue;
      if (Math.abs(p[1]) < .4 && Math.abs(q[1]) < .4) {
        const lo = Math.min(p[0], q[0]), hi = Math.max(p[0], q[0]);
        if (hi <= -half || lo >= half) {out.push([p[0], 0, q[0], 0]);continue;}
        const dir = q[0] > p[0] ? 1 : -1, cut = dir > 0 ? [[lo, -half], [half, hi]] : [[half, hi], [lo, -half]];
        for (const [x0, x1] of cut) if (x1 - x0 > .05) out.push(dir > 0 ? [x0, 0, x1, 0] : [x1, 0, x0, 0]);
        continue;
      }
      out.push([p[0], p[1], q[0], q[1]]);
    }
    return out;
  }
  // The tall sign by the car park's way in from Strømsveien (a, b in the frame: north-west of the door, between the street and the car park).
  const PYLON = [-29, -80.5];
  const pylon = F => fpt(F, PYLON[0], PYLON[1]);
  return {pairs, ring, frame, fpt, fab, ringAB, H, WALL, DOOR, ROOM, SETS, SET_W, SET_B, setMid, TILLS, RACKS, layout, inShop, tillAt, pieceAt, tagAt, solids, priceList, walls, PYLON, pylon};
});

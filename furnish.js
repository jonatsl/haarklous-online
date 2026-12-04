/* Furnish your flat (issue #259, idea 41): furniture you buy and place in the flat you own (game-homes.js).
 * The owner's own flat (17A, apartment-data.js) and Rathkes gate 501 are never touched: only the flats players buy.
 *
 * Pure (Node-tested in tests/furnish.test.cjs):
 *   PIECES [{id, name, w, d, h, kr, solid, floor (a rug: under other things), sit: [[x, z, h, face]], parts}] in the piece's own
 *     frame: x across (−w/2 … w/2), z front (−d/2) to back (+d/2), y up; parts are boxes [x0, x1, y0, y1, z0, z1, colour] and
 *     round things {c: [x, z], r0, r1, y0, y1, k: colour}; a colour is a slot of the look ('a' body, 'b' wood / legs, 'c' cushion
 *     or cloth, 'k' black, 'w' white, 'm' metal, 'g' leaves, 'l' lamp shade, 's' screen) or a number (0xrrggbb).
 *   LOOKS new (IKEA) / used (second-hand): the colours per slot (a piece can have its own); price(piece, look) the kroner;
 *   sellBack(item) what the second-hand shop pays back. stock(date) the second-hand shop's pieces of the day.
 *   cost(piece, look, how) what you pay: + DELIVERY for an IKEA phone order ('deliver'), none when carried out of the store at
 *   Furuset ('carry', issue #313) or second-hand; bought(state, piece, look, kr) the state with the piece in the boxes.
 *   foot(item) the rectangle an item takes in the flat [u0, u1, v0, v1] (u, v: game-homes.js's flat frame), turned in quarters.
 *   snap(plan, piece, rot, u, v) -> {u, v}: on a 5 cm grid, flush to a wall when within 25 cm of it.
 *   fits(plan, items, item, skip) -> '' or why not (inside the rooms, not through walls, built-in furniture or other pieces, the
 *     doorways and the way in kept free). plan = GameHomes.plan(home) (+ entry, balcony).
 *   pack(items) / unpack(text): 6 base-36 characters per item (piece·look·turn, u and v in 2 cm), for the save and st.fu.
 *   load / save / merge 'haarklous-furnish-v1' = {v: 1, flat, items: 'packed', boxes: [[piece, look]], spent}.
 *   mesh(items, map, extra) -> {pos, nor, col} Float32Arrays for ONE merged mesh (map: u, v -> x, z of the flat's frame); boxPile(n, u, v)
 *     the moving boxes by the door (an extra), boxSpot(plan, items) where they stand; seats(items), itemAt(items, u, v).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Furnish = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-furnish-v1', MAX = 40, MAX_BOXES = 30;
  // Colours per slot: new = IKEA (white, birch, light grey), used = second-hand (teak, velvet, mustard).
  const LOOKS = {
    new: {a: 0xc9c7c2, b: 0xd8c3a0, c: 0xe9e6df, k: 0x1d1e20, w: 0xf2f1ec, m: 0xb9bdc2, g: 0x3f7a3a, l: 0xfff3dc, s: 0x1b2430},
    used: {a: 0x7a4a2a, b: 0x5e3a22, c: 0x2f5a3d, k: 0x1d1e20, w: 0xe8dfcc, m: 0xb08d3c, g: 0x4e7a33, l: 0xf3d9a0, s: 0x1b2430}
  };
  const B = (x0, x1, y0, y1, z0, z1, k) => [x0, x1, y0, y1, z0, z1, k];
  const R = (x, z, r0, r1, y0, y1, k) => ({c: [x, z], r0, r1, y0, y1, k});
  const legs = (w, d, h, t = .05, k = 'b', inset = .04) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => {const x = sx * (w / 2 - inset - t / 2), z = sz * (d / 2 - inset - t / 2);return B(x - t / 2, x + t / 2, 0, h, z - t / 2, z + t / 2, k);});
  // The pieces. Order matters: the save keeps a piece as its place in this list (new pieces go last).
  const PIECES = [
    {id: 'sofa', name: 'Sofa (3 seats)', w: 2.0, d: .9, h: .82, kr: 4990, solid: true, sit: [[-.6, -.1, .45, 0], [0, -.1, .45, 0], [.6, -.1, .45, 0]],
      parts: [B(-1, 1, .12, .42, -.45, .45, 'a'), B(-1, 1, .42, .82, .22, .45, 'a'), B(-1, -.84, .42, .62, -.45, .22, 'a'), B(.84, 1, .42, .62, -.45, .22, 'a'),
        B(-.83, -.01, .42, .52, -.43, .21, 'c'), B(.01, .83, .42, .52, -.43, .21, 'c'), ...legs(2, .9, .12, .05, 'k')]},
    {id: 'armchair', name: 'Armchair', w: .85, d: .85, h: .9, kr: 2490, solid: true, sit: [[0, -.08, .45, 0]],
      parts: [B(-.42, .42, .14, .42, -.42, .42, 'a'), B(-.42, .42, .42, .9, .24, .42, 'a'), B(-.42, -.32, .42, .62, -.42, .24, 'a'), B(.32, .42, .42, .62, -.42, .24, 'a'), B(-.31, .31, .42, .5, -.4, .23, 'c'), ...legs(.85, .85, .14, .05, 'b')]},
    {id: 'coffee', name: 'Coffee table', w: 1.1, d: .6, h: .42, kr: 999, solid: true,
      parts: [B(-.55, .55, .38, .42, -.3, .3, 'b'), B(-.5, .5, .12, .14, -.25, .25, 'b'), ...legs(1.1, .6, .38)]},
    {id: 'dining', name: 'Dining table', w: 1.6, d: .9, h: .75, kr: 2990, solid: true,
      parts: [B(-.8, .8, .71, .75, -.45, .45, 'b'), ...legs(1.6, .9, .71, .06)]},
    {id: 'chair', name: 'Chair', w: .45, d: .5, h: .9, kr: 499, solid: true, sit: [[0, -.03, .46, 0]],
      parts: [B(-.22, .22, .42, .46, -.24, .22, 'b'), B(-.22, .22, .46, .9, .19, .23, 'b'), ...legs(.45, .5, .42, .035, 'b', .02)]},
    {id: 'bookcase', name: 'Bookcase', w: .8, d: .3, h: 1.9, kr: 899, solid: true,
      parts: [B(-.4, -.38, 0, 1.9, -.15, .15, 'b'), B(.38, .4, 0, 1.9, -.15, .15, 'b'), B(-.38, .38, 0, 1.9, .13, .15, 'b'), ...[.02, .4, .78, 1.16, 1.54, 1.88].map(y => B(-.38, .38, y, y + .02, -.15, .13, 'b')),
        ...[[.04, 0x8a2e2e], [.42, 0x2f4a6a], [.8, 0xc9a64a], [1.18, 0x2e7d32], [1.56, 0x6a1b9a]].flatMap(([y, k], i) => [B(-.36, -.04 + i * .02, y, y + .26, -.12, .11, k), B(.0 + i * .02, .3, y, y + .22, -.12, .11, 0xe8dcc0)])]},
    {id: 'tvbench', name: 'TV bench with a TV', w: 1.6, d: .42, h: 1.15, kr: 6490, solid: true,
      parts: [B(-.8, .8, .08, .46, -.2, .21, 'a'), B(-.78, .78, .2, .21, -.205, -.199, 'b'), ...legs(1.6, .42, .08, .05, 'k'), B(-.06, .06, .46, .52, -.08, .04, 'k'), B(-.6, .6, .52, 1.15, -.03, .02, 'k'), B(-.57, .57, .55, 1.12, -.035, -.03, 's')]},
    {id: 'lamp', name: 'Floor lamp', w: .4, d: .4, h: 1.65, kr: 599, solid: true,
      parts: [R(0, 0, .17, .17, 0, .03, 'm'), R(0, 0, .015, .015, .03, 1.4, 'm'), R(0, 0, .19, .12, 1.32, 1.65, 'l')]},
    {id: 'rug', name: 'Rug', w: 2.0, d: 1.4, h: .015, kr: 1290, floor: true,
      parts: [B(-1, 1, .002, .012, -.7, .7, 'c'), B(-.9, .9, .012, .014, -.6, -.55, 'w'), B(-.9, .9, .012, .014, .55, .6, 'w')]},
    {id: 'plant', name: 'Big plant', w: .5, d: .5, h: 1.3, kr: 449, solid: true,
      parts: [R(0, 0, .2, .16, 0, .38, 0xb5653a), R(0, 0, .03, .03, .38, .8, 0x5a4a2a), B(-.25, .25, .6, 1.05, -.12, .12, 'g'), B(-.12, .12, .7, 1.3, -.25, .25, 'g'), B(-.18, .18, .95, 1.2, -.18, .18, 'g')]},
    {id: 'bed', name: 'Double bed', w: 1.6, d: 2.05, h: .95, kr: 5990, solid: true,
      parts: [B(-.8, .8, .1, .3, -1.02, .96, 'b'), ...legs(1.6, 2.05, .1, .06, 'b', .06), B(-.8, .8, 0, .95, .96, 1.02, 'a'), B(-.78, .78, .3, .52, -1.0, .95, 'w'), B(-.79, .79, .52, .58, -1.01, .45, 'c'), B(-.72, -.06, .52, .64, .5, .92, 'w'), B(.06, .72, .52, .64, .5, .92, 'w')]},
    {id: 'desk', name: 'Desk', w: 1.2, d: .6, h: 1.05, kr: 1290, solid: true,
      parts: [B(-.6, .6, .71, .75, -.3, .3, 'b'), B(-.58, -.54, 0, .71, -.28, .28, 'm'), B(.54, .58, 0, .71, -.28, .28, 'm'), B(-.2, .2, .75, 1.05, .1, .13, 'k'), B(-.03, .03, .75, .85, .12, .16, 'k'), B(-.18, .18, .78, 1.02, .095, .1, 's')]},
    {id: 'dresser', name: 'Chest of drawers', w: .8, d: .48, h: .8, kr: 1490, solid: true,
      parts: [B(-.4, .4, .06, .8, -.22, .22, 'a'), ...legs(.8, .45, .06, .04, 'b'), ...[.25, .48, .7].map(y => B(-.38, .38, y - .005, y, -.226, -.22, 'b')), ...[.17, .38, .6].map(y => B(-.06, .06, y, y + .02, -.24, -.225, 'm'))]},
    {id: 'sideboard', name: 'Sideboard with a record player', w: 1.6, d: .46, h: .95, kr: 3990, solid: true,
      parts: [B(-.8, .8, .18, .72, -.22, .22, 'a'), ...legs(1.6, .45, .18, .04, 'b'), B(-.002, .002, .2, .7, -.226, -.22, 'b'), B(-.45, .05, .72, .84, -.18, .15, 'k'), R(-.2, 0, .15, .15, .84, .86, 0x101010), R(-.2, 0, .04, .04, .86, .87, 0xc8102e), B(.25, .45, .72, .95, -.1, .1, 'k'), B(.55, .75, .72, .95, -.1, .1, 'k')]},
    {id: 'beanbag', name: 'Bean bag', w: .8, d: .8, h: .6, kr: 799, solid: true, sit: [[0, 0, .35, 0]],
      parts: [R(0, 0, .4, .36, 0, .32, 'c'), R(0, .12, .3, .2, .32, .6, 'c')]},
    {id: 'piano', name: 'Upright piano', w: 1.5, d: .6, h: 1.25, kr: 14900, solid: true,
      parts: [B(-.75, .75, 0, 1.25, .05, .3, 0x16120f), B(-.75, -.68, 0, .78, -.3, .05, 0x16120f), B(.68, .75, 0, .78, -.3, .05, 0x16120f), B(-.68, .68, .7, .74, -.3, .05, 0x16120f), B(-.66, .66, .74, .77, -.28, -.08, 0xf4f1e8), B(-.66, .66, .77, .79, -.12, -.08, 0x111111)]},
    {id: 'aquarium', name: 'Aquarium', w: 1.0, d: .4, h: 1.25, kr: 2490, solid: true,
      parts: [B(-.5, .5, 0, .7, -.2, .2, 'k'), B(-.5, .5, .7, 1.2, -.2, .2, 0x3d8fb8), B(-.5, .5, 1.2, 1.25, -.2, .2, 'k'), B(-.45, .45, .7, .78, -.17, .17, 0xd9c48a), B(-.3, -.22, .78, 1.0, -.05, .03, 'g'), B(.1, .16, .9, .94, -.02, .0, 0xff8c1a)]},
    {id: 'side', name: 'Side table', w: .45, d: .45, h: .55, kr: 349, solid: true,
      parts: [R(0, 0, .22, .22, .51, .55, 'b'), R(0, 0, .03, .03, .04, .51, 'm'), R(0, 0, .16, .16, 0, .04, 'm')]},
    {id: 'wardrobe', name: 'Wardrobe', w: 1.0, d: .64, h: 2.0, kr: 2290, solid: true,
      parts: [B(-.5, .5, .05, 2.0, -.3, .3, 'a'), B(-.002, .002, .1, 1.95, -.306, -.3, 'b'), B(-.08, -.05, .9, 1.2, -.32, -.306, 'm'), B(.05, .08, .9, 1.2, -.32, -.306, 'm'), ...legs(1, .6, .05, .05, 'k')]},
    {id: 'arcade', name: 'Arcade machine', w: .7, d: .8, h: 1.8, kr: 9900, solid: true,
      parts: [B(-.35, .35, 0, 1.8, 0, .4, 0x15151a), B(-.35, .35, 0, 1.0, -.4, 0, 0x15151a), B(-.3, .3, .95, 1.05, -.4, -.12, 0x2a2a35), B(-.28, .28, 1.1, 1.55, -.02, 0, 0x1e6dff), B(-.33, .33, 1.6, 1.78, -.02, 0, 0xffc21a), R(-.12, -.3, .025, .025, 1.05, 1.12, 0xe02020), R(.1, -.28, .025, .025, 1.05, 1.08, 0x20c040)]}
  ];
  const INDEX = new Map(PIECES.map((p, i) => [p.id, i]));
  const LOOK_ID = ['new', 'used'];
  // New price at IKEA; the second-hand shop's price is about 40 % of it (rounded to 50 kr).
  const price = (p, look) => {const P = typeof p === 'number' ? PIECES[p] : p;return look === 1 || look === 'used' ? Math.max(100, Math.round(P.kr * .4 / 50) * 50) : P.kr;};
  // What the second-hand shop pays for a piece you bring back: half of its second-hand price.
  const sellBack = it => Math.max(50, Math.round(price(it.p, 1) * .5 / 10) * 10);
  const DELIVERY = 199;// IKEA delivery to the door
  // What a piece costs: second-hand (look 1) its second-hand price; new (look 0) the IKEA price, + DELIVERY when IKEA brings it to
  // your door (the phone's order, how 'deliver'); bought in the store at Furuset (how 'carry', issue #313) you carry it home: no fee.
  const cost = (p, look, how = 'deliver') => price(p, look) + (look === 1 || look === 'used' || how === 'carry' ? 0 : DELIVERY);
  // A bought piece goes into the moving boxes by your door (the second-hand shop's van, or carried home from IKEA Furuset);
  // an IKEA phone order waits on the way first (game-furnish.js) and joins the boxes the same way. -> the new state.
  const bought = (s, p, look, kr) => ({...s, boxes: [...(s.boxes || []), [p, look ? 1 : 0]].slice(0, MAX_BOXES), spent: (s.spent || 0) + Math.max(0, kr || 0)});
  // The second-hand shop's pieces of the day (the same for everybody on a date): 8 of them, never the same piece twice.
  function stock(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());let k = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
    const rnd = () => {k = (k * 1103515245 + 12345) & 0x7fffffff;return k / 0x7fffffff;}, ids = PIECES.map((_, i) => i);
    for (let i = ids.length - 1; i > 0; i--) {const j = Math.floor(rnd() * (i + 1));[ids[i], ids[j]] = [ids[j], ids[i]];}
    return ids.slice(0, 8).sort((a, b) => a - b);
  }

  // ---------- Where an item stands ----------
  // item = {p (piece index), look (0 new, 1 used), r (quarter turns), u, v (the centre in the flat frame)}.
  const dims = it => {const P = PIECES[it.p], q = it.r & 1;return q ? [P.d, P.w] : [P.w, P.d];};
  function foot(it) {const [a, b] = dims(it);return [it.u - a / 2, it.u + a / 2, it.v - b / 2, it.v + b / 2];}
  // A point of the piece's own frame (x, z) in the flat frame (u, v).
  function toFlat(it, x, z) {
    switch (it.r & 3) {case 0: return [it.u + x, it.v + z];case 1: return [it.u - z, it.v + x];case 2: return [it.u - x, it.v - z];default: return [it.u + z, it.v - x];}
  }
  const overlap = (a, b, m = 0) => a[0] < b[1] - m && a[1] > b[0] + m && a[2] < b[3] - m && a[3] > b[2] + m;
  const roomRects = P => P.rooms.flatMap(r => [[r.u0, r.u1, r.v0, r.v1], ...(r.more ? [[r.more.u0, r.more.u1, r.more.v0, r.more.v1]] : [])]);
  function wallPieces(w) {
    const out = [], lo = w.axis === 'u' ? w.u0 : w.v0, hi = w.axis === 'u' ? w.u1 : w.v1;let a = lo;
    const part = (p, q) => {if (q - p > 1e-6) out.push(w.axis === 'u' ? [p, q, w.v0, w.v1] : [w.u0, w.u1, p, q]);};
    for (const [g0, g1] of [...w.gaps].sort((x, y) => x[0] - y[0])) {part(a, g0);a = g1;}
    part(a, hi);return out;
  }
  // The places that must stay free: in front of and behind each doorway (0.7 m), the way in from the stair or lift, the balcony door.
  function keepFree(P) {
    const out = [];
    for (const w of P.walls) for (const [g0, g1] of w.gaps) out.push(w.axis === 'u' ? [g0, g1, w.v0 - .7, w.v1 + .7] : [w.u0 - .7, w.u1 + .7, g0, g1]);
    if (P.entry) out.push([-.1, .95, P.entry.v0 - .1, P.entry.v1 + .1]);
    if (P.balcony && P.balcony.door) {const vf = P.floor.v1;out.push([P.balcony.door[0], P.balcony.door[1], vf - .8, vf + .1]);}
    return out;
  }
  // The flat's own furniture that stands on the floor (the plan's solid boxes and the low ones: bath, rugs …).
  const builtIn = P => P.furniture.filter(f => f.solid || (f.y0 < .3 && f.name !== 'rug')).map(f => ({r: [f.u0, f.u1, f.v0, f.v1], y0: f.y0, y1: f.y1}));
  function inRooms(P, f) {
    const rects = roomRects(P), pts = [];
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) pts.push([f[0] + (f[1] - f[0]) * i / 4, f[2] + (f[3] - f[2]) * j / 4]);
    return pts.every(([u, v]) => rects.some(q => u >= q[0] - .02 && u <= q[1] + .02 && v >= q[2] - .02 && v <= q[3] + .02));
  }
  function fits(P, items, it, skip = -1) {
    const piece = PIECES[it.p];if (!piece) return 'Unknown piece';
    const f = foot(it);
    if (!inRooms(P, f)) return 'It does not fit here';
    for (const w of P.walls) for (const q of wallPieces(w)) if (overlap(f, q, .005)) return 'A wall is in the way';
    for (const b of builtIn(P)) if (overlap(f, b.r, .005) && !(piece.floor && b.y0 > .05)) return 'Something is in the way';
    if (!piece.floor) for (const q of keepFree(P)) if (overlap(f, q, .005)) return 'Keep the doorway free';
    for (let k = 0; k < items.length; k++) {
      if (k === skip) continue;const o = items[k], O = PIECES[o.p];if (!O || O.floor || piece.floor) continue;
      if (overlap(f, foot(o), .005)) return `The ${O.name.toLowerCase()} is in the way`;
    }
    return '';
  }
  // On a 5 cm grid; a side within 25 cm of a wall (or of the room's edge) goes flush against it.
  function snap(P, it) {
    const [a, b] = dims(it), g = .05;let u = Math.round(it.u / g) * g, v = Math.round(it.v / g) * g;
    const rects = roomRects(P), here = rects.find(q => u >= q[0] && u <= q[1] && v >= q[2] && v <= q[3]);
    if (here) {
      if (Math.abs(u - a / 2 - here[0]) < .25) u = here[0] + a / 2 + .005;else if (Math.abs(u + a / 2 - here[1]) < .25) u = here[1] - a / 2 - .005;
      if (Math.abs(v - b / 2 - here[2]) < .25) v = here[2] + b / 2 + .005;else if (Math.abs(v + b / 2 - here[3]) < .25) v = here[3] - b / 2 - .005;
    }
    return {...it, u: Math.round(u * 1000) / 1000, v: Math.round(v * 1000) / 1000};
  }

  // ---------- Packing: 6 base-36 characters per item ----------
  const b36 = (n, w) => Math.max(0, Math.min(36 ** w - 1, Math.round(n))).toString(36).padStart(w, '0');
  const pack = items => (items || []).slice(0, MAX).map(it => b36((it.p * 2 + (it.look ? 1 : 0)) * 4 + (it.r & 3), 2) + b36(it.u * 50, 2) + b36(it.v * 50, 2)).join('');
  function unpack(text) {
    const s = typeof text === 'string' ? text : '', out = [];
    for (let i = 0; i + 6 <= s.length && out.length < MAX; i += 6) {
      const c = parseInt(s.slice(i, i + 2), 36), u = parseInt(s.slice(i + 2, i + 4), 36) / 50, v = parseInt(s.slice(i + 4, i + 6), 36) / 50;
      if (![c, u, v].every(Number.isFinite)) continue;const p = c >> 3;if (!PIECES[p]) continue;
      out.push({p, look: (c >> 2) & 1, r: c & 3, u, v});
    }
    return out;
  }
  // ---------- The save ----------
  function load(text) {
    let o = null;try {o = JSON.parse(text);} catch {}o = o && typeof o === 'object' ? o : {};
    const flat = typeof o.flat === 'string' ? o.flat.slice(0, 20) : '';
    const boxes = (Array.isArray(o.boxes) ? o.boxes : []).filter(b => Array.isArray(b) && PIECES[b[0]] && (b[1] === 0 || b[1] === 1)).slice(0, MAX_BOXES).map(b => [b[0], b[1]]);
    return {flat, items: flat ? unpack(o.items) : [], boxes, spent: Number.isFinite(+o.spent) ? Math.max(0, Math.round(+o.spent)) : 0};
  }
  const save = s => JSON.stringify({v: 1, flat: s.flat || '', items: pack(s.items), boxes: (s.boxes || []).slice(0, MAX_BOXES), spent: s.spent || 0});
  // Two copies (this PC and the account): the one that has spent more (it has the newer furniture).
  const merge = (a, b) => {const A = load(a), B = load(b);return save(B.spent > A.spent || (B.spent === A.spent && B.items.length > A.items.length) ? B : A);};
  // The flat changed hands (sold, or another flat bought): everything placed goes back into the boxes.
  function moveFlat(s, flat) {
    if (s.flat === flat) return s;
    const boxes = [...s.boxes, ...s.items.map(it => [it.p, it.look])].slice(0, MAX_BOXES);
    return {...s, flat: flat || '', items: [], boxes};
  }

  // ---------- One merged mesh: box and round parts as triangles with a colour per vertex ----------
  // map(u, v) -> [x, z]: the flat frame to the frame the mesh is drawn in (game-homes: x = wall ± u, z = v; an axis mirror keeps
  // boxes square to the axes, and each box is made from its own min and max, so a mirrored flat has no inside-out faces).
  function colourOf(k, look, piece) {
    if (typeof k === 'number') return k;const L = LOOKS[LOOK_ID[look] || 'new'];
    if (piece.colours && piece.colours[LOOK_ID[look]] && piece.colours[LOOK_ID[look]][k] !== undefined) return piece.colours[LOOK_ID[look]][k];
    return L[k] !== undefined ? L[k] : 0x888888;
  }
  function mesh(items, map, extra = []) {
    const pos = [], nor = [], col = [];
    const quad = (a, b, c, d, n, rgb) => {for (const p of [a, b, c, a, c, d]) {pos.push(p[0], p[1], p[2]);nor.push(n[0], n[1], n[2]);col.push(rgb[0], rgb[1], rgb[2]);}};
    const rgbOf = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    const box = (x0, x1, y0, y1, z0, z1, rgb) => {
      quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], rgb);quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], rgb);
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], rgb);quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], rgb);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], rgb);quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], rgb);
    };
    const round = (cx, cz, r0, r1, y0, y1, rgb, n = 10) => {
      const sl = (r0 - r1) / Math.max(.001, y1 - y0);
      for (let i = 0; i < n; i++) {
        const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1), cm = Math.cos((a0 + a1) / 2), sm = Math.sin((a0 + a1) / 2), L = Math.hypot(1, sl);
        quad([cx + c0 * r0, y0, cz + s0 * r0], [cx + c0 * r1, y1, cz + s0 * r1], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c1 * r0, y0, cz + s1 * r0], [cm / L, sl / L, sm / L], rgb);
        quad([cx, y1, cz], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c0 * r1, y1, cz + s0 * r1], [cx, y1, cz], [0, 1, 0], rgb);
      }
    };
    for (const it of [...items, ...extra]) {
      const P = it.parts ? it : PIECES[it.p];if (!P) continue;
      for (const q of P.parts) {
        const rgb = rgbOf(colourOf(Array.isArray(q) ? q[6] : q.k, it.look, P));
        if (Array.isArray(q)) {
          const a = toFlat(it, q[0], q[4]), b = toFlat(it, q[1], q[5]), A = map(a[0], a[1]), Bq = map(b[0], b[1]);
          box(Math.min(A[0], Bq[0]), Math.max(A[0], Bq[0]), q[2], q[3], Math.min(A[1], Bq[1]), Math.max(A[1], Bq[1]), rgb);
        } else {const c = toFlat(it, q.c[0], q.c[1]), C = map(c[0], c[1]);round(C[0], C[1], q.r0, q.r1, q.y0, q.y1, rgb);}
      }
    }
    return {pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(col), count: pos.length / 3};
  }
  // The moving boxes by the door (what you bought and have not placed yet): up to six, in stacks of two. An extra for mesh().
  const BOX_SIZE = .5;
  function boxPile(n, u, v, r = 0) {
    const parts = [], k = Math.min(6, Math.max(0, n)), tape = 0xd9c9a0, card = 0xb58a5a;
    for (let i = 0; i < k; i++) {
      const col = Math.floor(i / 2), up = i % 2, x = (col - 1) * .52, y0 = up ? .405 : 0, s = up ? .21 : .25;
      parts.push(B(x - s, x + s, y0, y0 + .4, -s, s, card), B(x - .04, x + .04, y0 + .4, y0 + .403, -s - .003, s + .003, tape));
    }
    return {parts, u, v, r, look: 0};
  }
  // Where the boxes stand: the free spot nearest the way in (never in a doorway or on furniture).
  function boxSpot(P, items) {
    const e = P.entry ? [.8, (P.entry.v0 + P.entry.v1) / 2] : [P.floor.u0 + 1, P.floor.v0 + 1], probe = {p: INDEX.get('sideboard'), look: 0, r: 0, u: 0, v: 0}, list = [];
    for (const q of roomRects(P)) for (let u = q[0] + .25; u <= q[1] - .25; u += .1) for (let v = q[2] + .25; v <= q[3] - .25; v += .1) list.push([Math.hypot(u - e[0], v - e[1]), u, v]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, u, v] of list) for (const r of [0, 1]) {const it = snap(P, {...probe, r, u, v});if (!fits(P, items, it)) return {u: it.u, v: it.v, r};}
    return null;
  }
  // The seats of the placed items (flat frame): [{i (item), u, v, h, face (turns in the flat frame: 0 = toward −v)}].
  function seats(items) {
    const out = [];
    items.forEach((it, i) => {const P = PIECES[it.p];for (const [x, z, h] of P.sit || []) {const [u, v] = toFlat(it, x, z);out.push({i, u, v, h, r: it.r & 3});}});
    return out;
  }
  // Which item is at (u, v) (the nearest whose rectangle, 25 cm bigger, holds the point; rugs last).
  function itemAt(items, u, v) {
    let best = -1, bd = Infinity;
    items.forEach((it, i) => {const f = foot(it), m = .25;if (u < f[0] - m || u > f[1] + m || v < f[2] - m || v > f[3] + m) return;const d = Math.hypot(u - it.u, v - it.v) + (PIECES[it.p].floor ? 5 : 0);if (d < bd) {bd = d;best = i;}});
    return best;
  }
  return {KEY, MAX, MAX_BOXES, LOOKS, LOOK_ID, PIECES, INDEX, DELIVERY, price, cost, bought, sellBack, stock, dims, foot, toFlat, overlap, roomRects, keepFree, fits, snap, pack, unpack,
    load, save, merge, moveFlat, mesh, seats, itemAt, boxPile, boxSpot};
});

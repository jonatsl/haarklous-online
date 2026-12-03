/* Flats you can buy (issue #106). Behind the flat doors of the eight neighbouring stair towers are real flats: a hall, a
 * bathroom, one or two bedrooms and a living room with a kitchen, with windows to the street and to the courtyard. Each flat
 * is its own place (its building, floor, side, size and finishes) and has one owner at most; the server keeps the list of
 * owners (cloud/src/homes.js). Only the owner unlocks the door; a flat that is for sale is open for a look.
 * City flats (issue #199): 50 more in real buildings of the district patches (mostly central Oslo). Each has a street door with
 * its plate at the real address, a small entrance hall cut into the ground floor (post boxes, a lift or the stair door: □ takes
 * you up with a fade), and the flat on its real floor: studios to a 144 m² penthouse, styles, some with a balcony or terrace.
 *
 * The flats lie inside the buildings' solid outlines: the walk world hollows them out (`voids`, walk-collision.js), and from
 * inside you look out through the building's outer wall because it is only drawn from the outside.
 *
 * Flat frame: u = metres from the stair tower's side wall into the flat, v = the tower's z (from the back toward the facade).
 * Tower x = wall + side × u, where wall is the tower wall's outer face (-1.45 left, 1.665 right; stairwell.js).
 * A city flat has its own frame (x = u, z = v, the facade's outer face at v = vf + 0.3): map point = o + u · (cos r, −sin r)
 * + v · (sin r, cos r) (x east, s south); its entry (the lift / stair door) is in the u = 0 wall.
 *
 * Pure (Node-tested):
 *   plan(home) -> {hw, rooms [{id, name, u0, u1, v0, v1, lamp {u, v}}], walls [{u0, u1, v0, v1, axis, gaps [[a0, a1]]}],
 *                  windows [{wall: 'front'|'back', a0, a1, door?}], furniture [{name, u0, u1, v0, v1, y0, y1, mat, solid}],
 *                  floor {u0, u1, v0, v1}, entry {v0, v1}, ceil, balcony? {u0, u1, depth, door [a0, a1]}}
 *     home.plan: undefined / 'band' (the stair-tower plan, home.beds 1–3 bedrooms) or 'studio'; city flats add their style's
 *     extra furniture (EXTRAS / PIECES) where it is free.
 *   pieces(wall) -> the wall's solid parts [{u0, u1, v0, v1}] (between its doorways)
 *   solids(home) -> {floor, voids [..], blocks [{r, y0, y1, rail?}], floors? [{name, r}] (the balcony)}   rectangles [x0, z0, x1, z1]
 *     in tower coordinates (a city flat: its own frame), for the walk world
 *   toTower(home, u, v) -> {x, z}      levelY(n)      cityFloor(n)      label(home) / floorName(n) / address(home) / describe(home)
 *   money(kr)      status(id, reg) -> 'mine' | 'taken' | 'sale'   (reg = {owners {id: name}, mine: id | null})
 *   canBuy({home, reg, money, user, online}) -> '' or why not      refund(home) -> kr you get back when you sell
 *   forSale(homes, reg) -> the flats nobody owns, cheapest first
 *   prepare(districts, notchFor, homes) -> Map id -> {d, b, nt}: before Surroundings.create, cuts each city flat's entrance hall
 *     into its building's outline (GameShops.notchFor).
 * GameHomes.create({T, lib, homes, towers [{stair, matrix, inverse}] (in SURROUNDINGS.enterable order), xf,
 *     city {world, prep (from prepare), theta, geo {x, z}} (optional)}) ->
 *   {group, hitboxes (door plates userData.homePlate = id, lifts userData.flatLift = {id, up}), floors, obstacles, doors (the
 *    street doors, game doors), voids(t) (world coordinates), cityVoids('<patch>:<building id>'), byId, inside(x, z, feet) -> {home, room, u, v,
 *    hall?} | null, lampAt(x, z, feet), tick(player, dt), setRegistry(reg), doorOf(id), doorWorld(id), hallSpot(id),
 *    streetSpot(id) (in the entrance hall, facing the street door), mapSpot(id) -> {x, s} (map metres), bedsOf(id) -> [{id, name,
 *    y, pts}] (the flat's beds in world coordinates, issue #185), wardrobesOf(id) (the same for its wardrobe, issue #197), city (the city flats that were built), built}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameHomes = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // The stair tower's measures (stairwell.js; a Node test checks they are the same).
  const XL = -1.45, XA = 1.665, STOREY = 2.85, TOP = 4, DOOR = {z0: 5.399, z1: 6.249}, DOOR_H = 2.1;
  const CEIL = 2.6, LIN = .05, TH = .1, HEAD = 2.05, OUTER = .28, SILL = .85, WIN_HEAD = 2.25, SELL_BACK = .8;
  // City flats (issue #199): floor heights in the real buildings, and the entrance hall cut into the ground floor.
  const CITY_STOREY = 3.1, CITY_FLOOR0 = .5, HALL_H = 2.7, HALL_W = 2.2;
  const levelY = n => (n - TOP) * STOREY;
  const isCity = h => h.k === 'city';
  const wallOf = h => isCity(h) ? 0 : h.side < 0 ? XL : XA;
  const sideOf = h => isCity(h) ? 1 : h.side;
  const ceilOf = h => h.ceil || CEIL;
  const cityFloor = n => CITY_FLOOR0 + (n - 1) * CITY_STOREY;
  const toTower = (h, u, v) => ({x: wallOf(h) + sideOf(h) * u, z: v});
  const hash = s => {let k = 2166136261;for (let i = 0; i < s.length; i++) {k ^= s.charCodeAt(i);k = Math.imul(k, 16777619);}return k >>> 0;};
  const money = kr => `${String(Math.round(kr)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} kr`;
  const floorName = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'} floor`;
  const label = h => isCity(h) && (h.plan === 'studio' || h.name) ? `${h.name || 'Studio'}, ${h.area} m², ${floorName(h.n)}` : `${h.rooms}-room flat, ${h.area} m², ${floorName(h.n)}`;
  const address = h => isCity(h) ? `${h.street} ${h.no}, ${h.unit}` : `${h.street}, stair ${h.stair}, ${h.unit}`;
  const STYLE_NAME = {scandi: 'Scandinavian light', loft: 'industrial loft', bourgeois: 'old bourgeois', student: 'student flat', lux: 'luxury'};
  // What the flat has, in a few words (the buy menu).
  function describe(h) {
    if (!isCity(h)) return `Hall, bathroom, ${h.rooms === 3 ? 'two bedrooms' : 'bedroom'}, living room with kitchen · windows to the street and the courtyard`;
    const beds = h.beds || 0, parts = h.plan === 'studio' ? ['One room with a kitchen corner and a bed', 'bathroom'] : ['Hall', 'bathroom', beds === 1 ? 'bedroom' : `${['', 'one', 'two', 'three'][beds]} bedrooms`, 'living room with kitchen'];
    if (h.bal) parts.push(h.bal[2] > 2 ? 'roof terrace' : 'balcony');
    return `${parts.join(', ')} · ${STYLE_NAME[h.style] || ''} · ${h.hood}`;
  }

  // ---------- Plans ----------
  // h.plan: undefined / 'band' = the stair-tower plan (h.beds bedrooms, 1–3), 'studio' = one room. City flats then get a balcony
  // door (h.bal), no courtyard windows when the back is not an outer wall, and their style's extra furniture.
  function plan(h) {
    const P = h.plan === 'studio' ? studioPlan(h) : bandPlan(h);
    if (isCity(h)) {
      if (!h.back) P.windows = P.windows.filter(w => w.wall !== 'back');
      if (h.bal) balconyDoor(h, P);
      extras(h, P);
    }
    return P;
  }
  const mid = (a, b) => (a + b) / 2;
  function bandPlan(h) {
    const W = h.W, vb = h.vb, vf = h.vf, hw = W < 4.6 && !isCity(h) ? 1.55 : 1.8, beds = h.beds || (h.rooms >= 3 ? 2 : 1), three = beds >= 2, C = ceilOf(h);
    // The walls between the bedrooms (u of their near face): one between two bedrooms, two between three.
    const each = (W - hw - TH - (beds - 1) * TH) / beds;
    const um = three ? (beds === 2 ? hw + TH + (W - hw - TH) / 2 - TH / 2 : hw + TH + each) : W, um2 = beds >= 3 ? um + TH + each : W;
    const rooms = [
      {id: 'hall', name: 'Hall', u0: LIN, u1: hw, v0: 3.7, v1: 7.0},
      {id: 'bath', name: 'Bathroom', u0: LIN, u1: hw, v0: 1.2, v1: 3.6},
      // The bedroom also has the corner behind the bathroom (the wardrobe stands there).
      {id: 'bed1', name: 'Bedroom', u0: hw + TH, u1: um, v0: vb, v1: 4.9, more: {u0: LIN, u1: hw + TH, v0: vb, v1: 1.1}},
      ...(three ? [{id: 'bed2', name: 'Small bedroom', u0: um + TH, u1: um2, v0: vb, v1: 4.9}] : []),
      ...(beds >= 3 ? [{id: 'bed3', name: 'Third bedroom', u0: um2 + TH, u1: W, v0: vb, v1: 4.9}] : []),
      // The living room: the whole street side, and the kitchen beside the hall.
      {id: 'living', name: 'Living room', u0: LIN, u1: W, v0: 7.1, v1: vf, more: {u0: hw + TH, u1: W, v0: 5.0, v1: 7.1}}
    ];
    for (const r of rooms) r.lamp = {u: mid(r.u0, r.u1), v: mid(r.v0, r.v1)};
    const doorA = hw < 1.7 ? [.4, 1.2] : [.5, 1.3];
    const walls = [
      {name: 'bath / hall', u0: LIN, u1: hw, v0: 3.6, v1: 3.7, axis: 'u', gaps: [doorA]},
      {name: 'bath back', u0: LIN, u1: hw + TH, v0: 1.1, v1: 1.2, axis: 'u', gaps: []},
      {name: 'hall / bedroom', u0: hw, u1: hw + TH, v0: 1.2, v1: 7.0, axis: 'v', gaps: [[3.9, 4.7]]},
      {name: 'bedroom / living', u0: hw + TH, u1: W, v0: 4.9, v1: 5.0, axis: 'u', gaps: three ? [[um + TH + .25, um + TH + 1.05], ...(beds >= 3 ? [[um2 + TH + .25, um2 + TH + 1.05]] : [])] : []},
      {name: 'hall / living', u0: LIN, u1: hw + TH, v0: 7.0, v1: 7.1, axis: 'u', gaps: [[.4, hw - .25]]},
      ...(three ? [{name: 'between the bedrooms', u0: um, u1: um + TH, v0: vb, v1: 4.9, axis: 'v', gaps: []}] : []),
      ...(beds >= 3 ? [{name: 'between the bedrooms 2', u0: um2, u1: um2 + TH, v0: vb, v1: 4.9, axis: 'v', gaps: []}] : [])
    ];
    // Windows: two to four to the street, one in each bedroom to the courtyard.
    const windows = [], nf = W >= 9 ? 4 : W >= 6.4 ? 3 : 2;
    for (let k = 0; k < nf; k++) {const c = LIN + (W - LIN) * (k + .5) / nf;windows.push({wall: 'front', a0: c - .62, a1: c + .62});}
    for (const r of rooms.filter(r => r.id.startsWith('bed'))) {const w = Math.min(1.2, r.u1 - r.u0 - .6) / 2, c = mid(r.u0, r.u1);windows.push({wall: 'back', a0: c - w, a1: c + w});}

    // Furniture: plain boxes. solid = you cannot walk through it.
    const F = [], add = (name, u0, u1, v0, v1, y0, y1, mat, solid = false) => F.push({name, u0, u1, v0, v1, y0, y1, mat, solid});
    // Hall: a shoe shelf and a hat shelf on the bedroom wall.
    add('shoe shelf', hw - .32, hw - .02, 5.5, 6.7, 0, .45, 'wood', true);add('hat shelf', hw - .26, hw - .02, 5.5, 6.7, 1.65, 1.69, 'wood');
    // Bathroom: shower at the far end, then the toilet and the basin along the stair-side wall (the other side stays free to walk).
    add('shower tray', LIN + .02, hw - .02, 1.22, 2.1, 0, .05, 'white');add('shower screen', LIN + .02, LIN + .95, 2.1, 2.112, .05, 1.95, 'glass', true);
    add('cistern', LIN + .02, LIN + .2, 2.28, 2.68, 0, .85, 'white', true);add('toilet', LIN + .2, LIN + .7, 2.3, 2.66, 0, .4, 'white', true);
    add('basin cabinet', LIN + .02, LIN + .47, 2.95, 3.5, .3, .8, 'front', true);add('basin', LIN + .04, LIN + .45, 2.97, 3.48, .8, .86, 'white');add('mirror', LIN + .02, LIN + .035, 3.0, 3.45, 1.15, 1.8, 'mirror');
    // Bedroom: the bed against the far wall with its head to the living-room wall, the wardrobe in the corner behind the bathroom.
    {
      const r = rooms[2], w = r.u1 - r.u0, bw = w >= 3 ? 1.6 : w >= 2.45 ? 1.2 : .9, b1 = r.u1 - .03, b0 = b1 - bw;
      add('bed', b0, b1, 2.8, 4.85, 0, .3, 'wood', true);add('mattress', b0 + .02, b1 - .02, 2.82, 4.83, .3, .5, 'linen');add('duvet', b0 + .01, b1 - .01, 2.81, 4.25, .5, .57, 'accent');
      for (let k = 0; k < (bw > 1.3 ? 2 : 1); k++) {const pw = (bw - .12) / (bw > 1.3 ? 2 : 1);add('pillow', b0 + .06 + k * pw, b0 + .02 + (k + 1) * pw, 4.36, 4.8, .5, .62, 'linen');}
      if (w >= bw + 1.45) add('bedside table', b0 - .5, b0 - .08, 4.4, 4.85, 0, .5, 'wood', true);
      // The wardrobe in the corner behind the bathroom; in a shallow flat (no such corner) against the bedroom's back wall.
      if (vb + .64 <= 1.1) add('wardrobe', LIN + .04, hw + TH - .15, vb + .04, vb + .64, 0, 2.1, 'front', true);
      else add('wardrobe', r.u0 + .04, Math.min(r.u0 + 1.24, b0 - .1), vb + .04, vb + .64, 0, 2.1, 'front', true);
    }
    if (three) {
      const r = rooms[3];
      add('bed', r.u1 - .93, r.u1 - .03, vb + .1, vb + 2.1, 0, .3, 'wood', true);add('mattress', r.u1 - .91, r.u1 - .05, vb + .12, vb + 2.08, .3, .5, 'linen');add('duvet', r.u1 - .92, r.u1 - .04, vb + .6, vb + 2.09, .5, .57, 'accent2');add('pillow', r.u1 - .85, r.u1 - .11, vb + .14, vb + .56, .5, .62, 'linen');
      if (vb + 3.8 <= 3.95) {
        add('desk', r.u0 + .05, r.u0 + .65, vb + 2.6, vb + 3.8, .7, .74, 'wood');add('desk side', r.u0 + .05, r.u0 + .65, vb + 2.6, vb + 2.64, 0, .7, 'wood');add('desk side', r.u0 + .05, r.u0 + .65, vb + 3.76, vb + 3.8, 0, .7, 'wood');
        add('desk footprint', r.u0 + .05, r.u0 + .65, vb + 2.6, vb + 3.8, 0, .74, null, true);add('chair', r.u0 + .75, r.u0 + 1.17, vb + 3.0, vb + 3.42, 0, .45, 'accent2', true);add('chair back', r.u0 + 1.13, r.u0 + 1.17, vb + 3.0, vb + 3.42, .45, .9, 'accent2');
      } else {
        // A shallow flat (a city flat): the desk against the back wall beside the bed, so the way in from the doorway stays free.
        const d1 = Math.min(r.u0 + 1.25, r.u1 - .98);
        add('desk', r.u0 + .05, d1, vb + .05, vb + .65, .7, .74, 'wood');add('desk side', r.u0 + .05, r.u0 + .09, vb + .05, vb + .65, 0, .7, 'wood');add('desk side', d1 - .04, d1, vb + .05, vb + .65, 0, .7, 'wood');
        add('desk footprint', r.u0 + .05, d1, vb + .05, vb + .65, 0, .74, null, true);const c = (r.u0 + d1) / 2;add('chair', c - .21, c + .21, vb + .75, vb + 1.17, 0, .45, 'accent2', true);add('chair back', c - .21, c + .21, vb + 1.13, vb + 1.17, .45, .9, 'accent2');
      }
    }
    if (beds >= 3) {
      // The third bedroom: a double bed (a single in a narrow room) like the main bedroom's, and a wardrobe at the back.
      const r = rooms[4], w = r.u1 - r.u0, bw = w >= 3 ? 1.6 : w >= 2.6 ? 1.4 : .9, b1 = r.u1 - .03, b0 = b1 - bw;
      add('bed', b0, b1, 2.8, 4.85, 0, .3, 'wood', true);add('mattress', b0 + .02, b1 - .02, 2.82, 4.83, .3, .5, 'linen');add('duvet', b0 + .01, b1 - .01, 2.81, 4.25, .5, .57, 'accent2');
      add('pillow', b0 + .06, b1 - .06, 4.36, 4.8, .5, .62, 'linen');
      add('wardrobe', r.u0 + .04, r.u0 + 1.24, vb + .04, vb + .64, 0, 2.1, 'front', true);
    }
    // Kitchen along the bedroom wall: cupboards, worktop, sink, hob, wall cupboards and a tall fridge at the far end.
    {
      const k0 = hw + TH + .04, k1 = three ? um + TH + .15 : W - .03, f0 = k1 - .6;
      add('kitchen plinth', k0, f0, 5.08, 5.6, 0, .1, 'dark');add('kitchen cupboards', k0, f0, 5.02, 5.62, .1, .88, 'front', false);add('worktop', k0, f0, 5.02, 5.65, .88, .92, 'worktop');
      add('kitchen footprint', k0, k1, 5.02, 5.65, 0, 1.9, null, true);
      add('wall cupboards', k0, f0, 5.02, 5.37, 1.45, 2.15, 'front');add('fridge', f0, k1, 5.02, 5.64, 0, 1.9, 'steel');
      const kw = f0 - k0;if (kw > 1.5) {add('sink', k0 + .25, k0 + .75, 5.14, 5.54, .92, .928, 'steel');add('hob', f0 - .75, f0 - .17, 5.1, 5.56, .92, .927, 'dark');}
      // Dining table where the kitchen meets the living room.
      const room = W - hw - TH, tw = room >= 2.6 ? 1.2 : .75, c = hw + TH + room / 2 + (three ? -.3 : 0), t0 = c - tw / 2, t1 = c + tw / 2;
      add('table top', t0, t1, 6.55, 7.3, .72, .76, 'wood');add('table footprint', t0, t1, 6.55, 7.3, 0, .76, null, true);
      for (const [a, b] of [[t0 + .04, 6.59], [t1 - .1, 6.59], [t0 + .04, 7.2], [t1 - .1, 7.2]]) add('table leg', a, a + .06, b, b + .06, 0, .72, 'wood');
      if (room >= 2.6) for (const s of [-1, 1]) {const a = s < 0 ? t0 - .5 : t1 + .08;add('chair', a, a + .42, 6.72, 7.14, 0, .45, 'accent2', true);add('chair back', s < 0 ? a : a + .38, s < 0 ? a + .04 : a + .42, 6.72, 7.14, .45, .9, 'accent2');}
    }
    // Living room: the sofa against the far wall facing the TV on the stair-side wall, a coffee table and a rug between.
    {
      const s1 = W - .04, s0 = s1 - .92;
      add('sofa', s0, s1, 7.9, 9.9, 0, .42, 'accent', true);add('sofa back', s1 - .22, s1, 7.9, 9.9, .42, .84, 'accent');add('sofa arm', s0, s1, 7.9, 8.08, .42, .62, 'accent');add('sofa arm', s0, s1, 9.72, 9.9, .42, .62, 'accent');
      add('TV bench', LIN + .02, LIN + .45, 8.1, 9.7, 0, .45, 'wood', true);add('TV', LIN + .16, LIN + .2, 8.3, 9.5, .55, 1.25, 'dark');
      if (W >= 4.4) {add('coffee table', s0 - .85, s0 - .35, 8.4, 9.4, .36, .4, 'wood');add('coffee table footprint', s0 - .85, s0 - .35, 8.4, 9.4, 0, .4, null, true);for (const v of [8.42, 9.34]) add('coffee table leg', s0 - .83, s0 - .37, v, v + .04, 0, .36, 'wood');}
      add('rug', Math.max(LIN + .6, s0 - 1.7), s0 + .1, 8.05, 9.75, 0, .012, 'rug');
    }
    return {hw, three, um, rooms, walls, windows, furniture: F, floor: {u0: 0, u1: W, v0: vb, v1: vf}, entry: {v0: DOOR.z0, v1: DOOR.z1}, ceil: C};
  }
  // A studio: the bathroom in the corner by the entry, one room with a kitchen corner along the back wall and the bed by the
  // far wall, its head to the street wall; a small table with a chair by the window.
  function studioPlan(h) {
    const W = h.W, vb = h.vb, vf = h.vf, hw = 1.55, bv = vb + 2.1, C = ceilOf(h);
    const rooms = [
      {id: 'bath', name: 'Bathroom', u0: LIN, u1: hw, v0: vb, v1: bv},
      {id: 'living', name: 'Studio', u0: LIN, u1: W, v0: bv + TH, v1: vf, more: {u0: hw + TH, u1: W, v0: vb, v1: bv + TH}}
    ];
    for (const r of rooms) r.lamp = {u: mid(r.u0, r.u1), v: mid(r.v0, r.v1)};
    const walls = [
      {name: 'bath / room', u0: LIN, u1: hw, v0: bv, v1: bv + TH, axis: 'u', gaps: [[.4, 1.2]]},
      {name: 'bath side', u0: hw, u1: hw + TH, v0: vb, v1: bv + TH, axis: 'v', gaps: []}
    ];
    const windows = [], nf = W >= 4.4 ? 2 : 1;
    for (let k = 0; k < nf; k++) {const c = LIN + (W - LIN) * (k + .5) / nf;windows.push({wall: 'front', a0: c - .6, a1: c + .6});}
    if (W - hw - TH > 1.6) windows.push({wall: 'back', a0: mid(hw + TH, W) - .5, a1: mid(hw + TH, W) + .5});
    const F = [], add = (name, u0, u1, v0, v1, y0, y1, mat, solid = false) => F.push({name, u0, u1, v0, v1, y0, y1, mat, solid});
    // Bathroom: shower at the far end, toilet, basin by the door (along the entry-side wall).
    add('shower tray', LIN + .02, hw - .02, vb + .02, vb + .85, 0, .05, 'white');add('shower screen', LIN + .02, LIN + .95, vb + .85, vb + .862, .05, 1.95, 'glass', true);
    add('cistern', LIN + .02, LIN + .2, vb + .95, vb + 1.35, 0, .85, 'white', true);add('toilet', LIN + .2, LIN + .7, vb + .97, vb + 1.33, 0, .4, 'white', true);
    add('basin cabinet', LIN + .02, LIN + .4, vb + 1.45, vb + 1.95, .3, .8, 'front', true);add('basin', LIN + .04, LIN + .38, vb + 1.47, vb + 1.93, .8, .86, 'white');add('mirror', LIN + .02, LIN + .035, vb + 1.5, vb + 1.9, 1.15, 1.8, 'mirror');
    // Kitchen corner along the back wall, the fridge at the far end.
    {
      const k0 = hw + TH + .04, k1 = W - .03, f0 = k1 - .6;
      add('kitchen plinth', k0, f0, vb + .08, vb + .6, 0, .1, 'dark');add('kitchen cupboards', k0, f0, vb + .02, vb + .62, .1, .88, 'front');add('worktop', k0, f0, vb + .02, vb + .65, .88, .92, 'worktop');
      add('kitchen footprint', k0, k1, vb + .02, vb + .65, 0, 1.9, null, true);add('fridge', f0, k1, vb + .02, vb + .64, 0, 1.9, 'steel');
      if (f0 - k0 > 1.2) {add('sink', k0 + .15, k0 + .6, vb + .14, vb + .54, .92, .928, 'steel');add('hob', f0 - .6, f0 - .1, vb + .1, vb + .56, .92, .927, 'dark');}
      add('wall cupboards', k0, f0, vb + .02, vb + .37, 1.45, 2.15, 'front');
    }
    {
      const bw = W >= 4.2 ? 1.2 : .9, b1 = W - .03, b0 = b1 - bw, v1 = vf - .05, v0 = v1 - 2.0;
      add('bed', b0, b1, v0, v1, 0, .3, 'wood', true);add('mattress', b0 + .02, b1 - .02, v0 + .02, v1 - .02, .3, .5, 'linen');add('duvet', b0 + .01, b1 - .01, v0 + .01, v1 - .6, .5, .57, 'accent');
      add('pillow', b0 + .06, b1 - .06, v1 - .5, v1 - .06, .5, .62, 'linen');
      const t0 = LIN + .35, t1 = t0 + .7, tv0 = vf - 1.25, tv1 = vf - .55;
      add('table top', t0, t1, tv0, tv1, .72, .76, 'wood');add('table footprint', t0, t1, tv0, tv1, 0, .76, null, true);
      for (const [a, b] of [[t0 + .04, tv0 + .04], [t1 - .1, tv0 + .04], [t0 + .04, tv1 - .1], [t1 - .1, tv1 - .1]]) add('table leg', a, a + .06, b, b + .06, 0, .72, 'wood');
      // The chair on the room's side of the table (the way in from the entry stays free).
      add('chair', t1 + .08, t1 + .5, tv0 + .14, tv0 + .56, 0, .45, 'accent2', true);add('chair back', t1 + .46, t1 + .5, tv0 + .14, tv0 + .56, .45, .9, 'accent2');
      add('rug', LIN + .3, b0 - .1, bv + .5, vf - 1.4, 0, .012, 'rug');
    }
    return {hw, three: false, um: W, rooms, walls, windows, furniture: F, floor: {u0: 0, u1: W, v0: vb, v1: vf}, entry: {v0: bv + .35, v1: bv + 1.2}, ceil: C};
  }
  // The balcony (or the penthouse's terrace) is reached through a door in the street wall; it takes the place of the windows there.
  function balconyDoor(h, P) {
    const [b0, b1, depth] = h.bal, c = mid(b0, b1), d0 = c - .45, d1 = c + .45;
    P.windows = P.windows.filter(w => w.wall !== 'front' || w.a1 < d0 - .25 || w.a0 > d1 + .25);
    P.windows.push({wall: 'front', a0: d0, a1: d1, door: true});
    P.balcony = {u0: b0, u1: b1, depth, door: [d0, d1]};
    // Nothing solid in front of the door inside.
    P.furniture = P.furniture.filter(f => !(f.u0 < d1 + .1 && f.u1 > d0 - .1 && f.v1 > h.vf - .9 && f.name !== 'rug'));
  }

  // ---------- The style's extra things (city flats) ----------
  // Each is put against a wall of a room where it is free: not on another solid thing, not in a doorway's way, not in front of the
  // entry or the balcony door, tall things not in front of a window.
  const EXTRAS = {
    scandi: [['living', 'armchair'], ['living', 'plant'], ['living', 'floor lamp'], ['bed1', 'plant'], ['living', 'low shelf']],
    bourgeois: [['living', 'tiled stove'], ['living', 'bookcase'], ['living', 'armchair'], ['living', 'piano'], ['bed1', 'chest'], ['living', 'plant']],
    loft: [['living', 'kitchen island'], ['living', 'bookcase'], ['living', 'big plant'], ['living', 'armchair'], ['living', 'bike']],
    student: [['living', 'beer crates'], ['living', 'bean bag'], ['bed1', 'clothes rack'], ['living', 'pizza boxes'], ['living', 'beer crates'], ['bed2', 'bean bag']],
    lux: [['living', 'kitchen island'], ['living', 'armchair'], ['living', 'armchair'], ['living', 'wine cabinet'], ['living', 'sculpture'], ['living', 'big plant'], ['bed1', 'chest']]
  };
  // name -> [width along the wall, depth out from it, parts [[a0, a1, b0, b1, y0, y1, mat]] (a, b in 0..1 of width / depth), top, solid]
  const PIECES = {
    'armchair': [.8, .8, [[0, 1, .22, 1, 0, .42, 'accent2'], [0, 1, 0, .22, 0, .9, 'accent2'], [0, .14, .22, 1, .42, .62, 'accent2'], [.86, 1, .22, 1, .42, .62, 'accent2']], .9],
    'plant': [.45, .45, [[.1, .9, .1, .9, 0, .4, 'pot'], [0, 1, 0, 1, .4, 1.1, 'leaf']], 1.1],
    'big plant': [.6, .6, [[.15, .85, .15, .85, 0, .45, 'pot'], [0, 1, 0, 1, .45, 1.8, 'leaf']], 1.8],
    'floor lamp': [.35, .35, [[.42, .58, .42, .58, 0, 1.45, 'dark'], [0, 1, 0, 1, 1.45, 1.75, 'shade']], 1.75],
    'low shelf': [1.6, .38, [[0, 1, 0, 1, 0, .75, 'front']], .75],
    'tiled stove': [.62, .62, [[0, 1, 0, 1, 0, .25, 'dark'], [.04, .96, .04, .96, .25, 1.75, 'stove'], [0, 1, 0, 1, 1.75, 1.82, 'stove'], [.1, .9, .1, .9, 1.82, 2.05, 'stove']], 2.05],
    'bookcase': [1.4, .36, [[0, 1, 0, .5, 0, 2.1, 'wood'], [0, .04, .5, 1, 0, 2.1, 'wood'], [.96, 1, .5, 1, 0, 2.1, 'wood'], [.04, .96, .5, .98, .3, .62, 'books'], [.04, .96, .5, .98, .75, 1.07, 'books'], [.04, .96, .5, .98, 1.2, 1.52, 'books'], [.04, .96, .5, .98, 1.65, 1.97, 'books']], 2.1],
    'piano': [1.45, .6, [[0, 1, 0, 1, 0, 1.25, 'dark'], [.05, .95, .62, .98, .72, .76, 'linen']], 1.25],
    'chest': [1.0, .48, [[0, 1, 0, 1, 0, .8, 'wood']], .8],
    'kitchen island': [1.8, .9, [[.03, .97, .03, .97, 0, .1, 'dark'], [0, 1, 0, 1, .1, .88, 'front'], [0, 1, 0, 1, .88, .92, 'marble']], .92],
    'bike': [1.7, .5, [[0, .3, .4, .6, 0, .68, 'dark'], [.7, 1, .4, .6, 0, .68, 'dark'], [.2, .8, .45, .55, .5, .9, 'accent']], .9],
    'beer crates': [.42, .32, [[0, 1, 0, 1, 0, .28, 'crate'], [0, 1, 0, 1, .28, .56, 'crate'], [0, 1, 0, 1, .56, .84, 'crate']], .84],
    'bean bag': [.85, .85, [[0, 1, 0, 1, 0, .38, 'accent'], [.1, .9, 0, .4, .38, .62, 'accent']], .62],
    'clothes rack': [1.1, .45, [[0, .04, .45, .55, 0, 1.6, 'steel'], [.96, 1, .45, .55, 0, 1.6, 'steel'], [0, 1, .48, .52, 1.56, 1.6, 'steel'], [.06, .94, .2, .8, .7, 1.5, 'accent2']], 1.6],
    'pizza boxes': [.4, .4, [[0, 1, 0, 1, 0, .12, 'cardboard']], .12, false],
    'wine cabinet': [.6, .6, [[0, 1, 0, .96, 0, 1.85, 'dark'], [.08, .92, .96, 1, .1, 1.75, 'glass']], 1.85],
    'sculpture': [.5, .5, [[.1, .9, .1, .9, 0, .9, 'white'], [.3, .7, .3, .7, .9, 1.6, 'steel']], 1.6]
  };
  function extras(h, P) {
    const list = EXTRAS[h.style];if (!list) return;
    const C = P.ceil, k0 = hash(h.id), solid = P.furniture.filter(f => f.solid), zones = [];
    // Doorways: 0.9 m on each side of the wall stays free; the entry and the balcony door too.
    for (const w of P.walls) for (const [g0, g1] of w.gaps) zones.push(w.axis === 'u' ? {u0: g0 - .1, u1: g1 + .1, v0: w.v0 - .9, v1: w.v1 + .9} : {u0: w.u0 - .9, u1: w.u1 + .9, v0: g0 - .1, v1: g1 + .1});
    zones.push({u0: 0, u1: 1.2, v0: P.entry.v0 - .25, v1: P.entry.v1 + .25});
    if (P.balcony) zones.push({u0: P.balcony.door[0] - .2, u1: P.balcony.door[1] + .2, v0: h.vf - 1.1, v1: h.vf});
    // A way between the kitchen / table and the sofa stays free: the middle of the living room across its width.
    const liv = P.rooms.find(r => r.id === 'living');if (liv && h.plan !== 'studio') zones.push({u0: liv.u0 + 1.0, u1: liv.u1 - 1.1, v0: liv.v0, v1: liv.v0 + .9});
    // In front of each window the floor stays free for tall things (0.6 m).
    const tallZones = P.windows.filter(w => !w.door).map(w => w.wall === 'front' ? {u0: w.a0, u1: w.a1, v0: h.vf - .6, v1: h.vf} : {u0: w.a0, u1: w.a1, v0: h.vb, v1: h.vb + .6});
    const hit = (r, z, m = 0) => r.u0 < z.u1 + m && r.u1 > z.u0 - m && r.v0 < z.v1 + m && r.v1 > z.v0 - m;
    let n = 0;
    for (const [roomId, name] of list) {
      const room = P.rooms.find(r => r.id === roomId), spec = PIECES[name];if (!room || !spec) continue;
      const [w, d, parts, top, block = true] = spec, cand = [];
      for (const side of ['v0', 'v1', 'u0', 'u1']) {
        if (side[0] === 'v') {for (let a = room.u0 + .03; a + w <= room.u1 - .03 + 1e-9; a += .25) {const v = side === 'v0' ? room.v0 + .02 : room.v1 - .02 - d;cand.push({u0: a, u1: a + w, v0: v, v1: v + d, side});}}
        else {for (let a = room.v0 + .03; a + w <= room.v1 - .03 + 1e-9; a += .25) {const u = side === 'u0' ? room.u0 + .02 : room.u1 - .02 - d;cand.push({u0: u, u1: u + d, v0: a, v1: a + w, side});}}
      }
      // Start the search at a place that depends on the flat (so flats of one style differ).
      const s0 = cand.length ? (k0 >>> (n * 3 % 20)) % cand.length : 0, order = cand.slice(s0).concat(cand.slice(0, s0));
      const pick = order.find(r => !solid.some(f => hit(r, f, .08)) && !zones.some(z => hit(r, z)) && !(top > SILL && tallZones.some(z => hit(r, z))) && !P.walls.some(wl => pieces(wl).some(p => hit(r, p, .02))) && top < C - .05);
      n++;if (!pick) continue;
      // Parts: a = along the wall (0..1 of w), b = out from the wall (0..1 of d).
      for (const [a0, a1, b0, b1, y0, y1, mat] of parts) {
        let u0, u1, v0, v1;
        if (pick.side[0] === 'v') {const fl = pick.side === 'v1';u0 = pick.u0 + a0 * w;u1 = pick.u0 + a1 * w;v0 = fl ? pick.v1 - b1 * d : pick.v0 + b0 * d;v1 = fl ? pick.v1 - b0 * d : pick.v0 + b1 * d;}
        else {const fl = pick.side === 'u1';v0 = pick.v0 + a0 * w;v1 = pick.v0 + a1 * w;u0 = fl ? pick.u1 - b1 * d : pick.u0 + b0 * d;u1 = fl ? pick.u1 - b0 * d : pick.u0 + b1 * d;}
        P.furniture.push({name: `${name} (part)`, u0, u1, v0, v1, y0, y1, mat, solid: false});
      }
      const r = {name, u0: pick.u0, u1: pick.u1, v0: pick.v0, v1: pick.v1, y0: 0, y1: top, mat: null, solid: block};
      P.furniture.push(r);if (block) solid.push(r);
    }
  }
  // A partition wall's solid parts (between its doorways).
  function pieces(w) {
    const out = [], lo = w.axis === 'u' ? w.u0 : w.v0, hi = w.axis === 'u' ? w.u1 : w.v1;let a = lo;
    const part = (p, q) => {if (q - p > 1e-6) out.push(w.axis === 'u' ? {u0: p, u1: q, v0: w.v0, v1: w.v1} : {u0: w.u0, u1: w.u1, v0: p, v1: q});};
    for (const [g0, g1] of [...w.gaps].sort((x, y) => x[0] - y[0])) {part(a, g0);a = g1;}
    part(a, hi);return out;
  }
  // What the walk world needs of a flat, in tower coordinates (y from the flat's floor): the floor, the rooms hollowed out of
  // the building (the flat and its doorway), and the solid things (inner walls, furniture). Rectangles [x0, z0, x1, z1].
  // A city flat (its own frame) also gets its outer walls as solids, so a room another feature cuts below never opens it, and its
  // balcony: a floor outside the facade with a railing (no jumping over it), and the door hollowed through the wall.
  function solids(h, P = plan(h)) {
    const wall = wallOf(h), side = sideOf(h), C = ceilOf(h), R = (u0, u1, v0, v1) => {const a = wall + side * u0, b = wall + side * u1;return [Math.min(a, b), v0, Math.max(a, b), v1];};
    const blocks = [];
    for (const w of P.walls) for (const p of pieces(w)) blocks.push({r: R(p.u0, p.u1, p.v0, p.v1), y0: -.1, y1: C});
    for (const f of P.furniture) if (f.solid) blocks.push({r: R(f.u0, f.u1, f.v0, f.v1), y0: f.y0, y1: f.y1});
    // The doorway is hollowed out too: in it you are within arm's reach of the building's outline (the edge of the tower's notch).
    if (!isCity(h)) return {floor: R(0, h.W, h.vb, h.vf), voids: [R(-.02, h.W + .02, h.vb - .02, h.vf + .02), R(-.3, .1, DOOR.z0, DOOR.z1)], blocks};
    const W = h.W, vb = h.vb, vf = h.vf, voids = [R(-.02, W + .02, vb - .02, vf + .02)], floors = [];
    blocks.push({r: R(-.3, 0, vb - .3, vf + .3), y0: -.1, y1: C}, {r: R(W, W + .3, vb - .3, vf + .3), y0: -.1, y1: C}, {r: R(0, W, vb - .3, vb), y0: -.1, y1: C});
    const B = P.balcony;
    if (B) {
      const [d0, d1] = B.door, out = vf + OUTER + .02, far = out + B.depth;
      blocks.push({r: R(0, d0, vf, vf + .3), y0: -.1, y1: C}, {r: R(d1, W, vf, vf + .3), y0: -.1, y1: C});
      voids.push(R(d0, d1, vf - .02, out + .3));// on through the facade until you are clear of it (the walker's radius)
      floors.push({name: 'balcony', r: R(Math.min(B.u0, d0), Math.max(B.u1, d1), vf, far)});
      blocks.push({r: R(B.u0 - .05, B.u1 + .05, far - .05, far), y0: -.1, y1: 1.1, rail: true}, {r: R(B.u0 - .05, B.u0, out, far), y0: -.1, y1: 1.1, rail: true}, {r: R(B.u1, B.u1 + .05, out, far), y0: -.1, y1: 1.1, rail: true});
    } else blocks.push({r: R(0, W, vf, vf + .3), y0: -.1, y1: C});
    return {floor: R(0, W, vb, vf), voids, blocks, floors};
  }
  const roomAt = (P, u, v) => P.rooms.find(r => (u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1) || (r.more && u >= r.more.u0 && u <= r.more.u1 && v >= r.more.v0 && v <= r.more.v1)) || null;

  // ---------- Who owns what ----------
  const status = (id, reg) => reg && reg.mine === id ? 'mine' : reg && reg.owners && reg.owners[id] !== undefined ? 'taken' : 'sale';
  const refund = h => Math.round(h.price * SELL_BACK / 100) * 100;
  function canBuy({home, reg, money: kr, user, online}) {
    if (!online) return 'Buying a flat needs the online game – it keeps the list of who owns what.';
    if (!user) return 'Log in first (pause menu → Account): a flat belongs to your account.';
    const st = status(home.id, reg);
    if (st === 'mine') return 'This flat is yours already.';
    if (st === 'taken') return `${reg.owners[home.id] || 'Somebody'} owns this flat.`;
    if (reg && reg.mine) return 'You own a flat already – sell it first (at its door).';
    if (!(kr >= home.price)) return `You need ${money(home.price)} – you have ${money(kr || 0)}.`;
    return '';
  }
  const forSale = (homes, reg) => homes.filter(h => status(h.id, reg) === 'sale').sort((a, b) => a.price - b.price || (a.id < b.id ? -1 : 1));

  // ---------- Before the world is built: the entrance halls are cut into the ground floors (like the shops) ----------
  // Map id -> {d (the patch), b (the decoded building), nt (notchFor's result)}. A flat whose building is gone or whose wall was
  // changed by something else is left out (and not built).
  // A west flat (issue #219: d 'west', b '<tile>:<i>'): its hall is cut into building i of the west's tile (decoded here, and
  // again by west-world.js when the tile is built: W.placeCuts, as the walk-in places); west = {W, WT}.
  function prepare(districts, notchFor, homes, west = null) {
    const out = new Map(), tiles = new Map();
    for (const h of homes || []) {
      if (!isCity(h)) continue;
      let d = null, b = null, wk = null;
      if (h.d === 'west') {
        if (!west || !west.W || !west.WT) continue;const [k, i] = String(h.b).split(':').map(Number), t = west.W.tiles[k];if (!t) continue;
        if (!tiles.has(k)) tiles.set(k, west.WT.decode(west.W, t));b = tiles.get(k).buildings[i];
        const taken = west.W.placeCuts && (west.W.placeCuts[k] || []).some(c => c.i === i);if (!b || taken) continue;
        d = {name: 'west'};wk = {k, i};
      } else {d = (districts || []).find(x => x && x.name === h.d);b = d && d.buildings.find(x => x.id === h.b);}
      if (!b) continue;
      const p0 = h.hall.p0, p1 = h.hall.p1, ring = b.ring;let edge = -1, t0 = 0, t1 = 0;
      for (let i = 0; i < ring.length && edge < 0; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], dx = c[0] - a[0], ds = c[1] - a[1], L2 = dx * dx + ds * ds;if (L2 < 1) continue;
        const t = p => ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L2, off = p => Math.abs((p[0] - a[0]) * ds - (p[1] - a[1]) * dx) / Math.sqrt(L2);
        const ta = t(p0), tb = t(p1);
        if (off(p0) < .06 && off(p1) < .06 && Math.min(ta, tb) > 0 && Math.max(ta, tb) < 1) {edge = i;t0 = Math.min(ta, tb);t1 = Math.max(ta, tb);}
      }
      if (edge < 0) continue;
      const nt = notchFor(ring, edge, t0, t1, h.hall.d);
      b.ring = nt.ring;b.hip = null;// a flat roof (a hip roof's outline would not fit the notch)
      if (wk) {const cut = {i: wk.i, ring: nt.ring, P0: nt.P0, P1: nt.P1, fillY: null, flat: h.id};west.W.placeCuts = west.W.placeCuts || {};(west.W.placeCuts[wk.k] = west.W.placeCuts[wk.k] || []).push(cut);out.set(h.id, {d, b, nt, west: {...wk, cut}});}
      else out.set(h.id, {d, b, nt});
    }
    return out;
  }

  // ---------- The game's part ----------
  const WALLS = [0xe6e1d6, 0xdbd2bb, 0xcbd9cf, 0xd9cddb, 0xc8d6e0, 0xe3d2b6], ACCENTS = [0x44617a, 0x7a4b3a, 0x4e6b4f, 0x6b5a7d, 0x8a6a2f, 0x37474f];
  const FRONTS = [0xf4f3ef, 0x8fa58d, 0x2f3e55, 0xb48a5a, 0xd8d2c4], FLOORS = [0xffffff, 0xe2cfae, 0xb79a78];
  // The styles of the city flats: walls, floor (wood tint, or 'concrete' / 'stone'), accents, kitchen fronts.
  const STYLES = {
    scandi: {walls: [0xf3f1ec, 0xeeeae3, 0xe9ece8], floor: [0xf1e2c8, 0xe8d4b4], accents: [0x9bae9a, 0x8aa0b4, 0xc9b79c, 0xb9a58c], fronts: [0xf6f5f1, 0xdedad2]},
    bourgeois: {walls: [0x3f5a4f, 0x7a3b3b, 0xd8c7a3, 0x2f4458], floor: [0x8a5a35, 0x7a4c2c], accents: [0x5a2d3c, 0x2f4a3a, 0x8a6a2f, 0x3a3f6b], fronts: [0xe9e4d8, 0xcfc6b2], trim: 0xf4f0e6},
    loft: {walls: [0xb8b5ae, 0xa9a6a0], floor: 'concrete', accents: [0x7a4a26, 0x2e3a2e, 0x4a4f56], fronts: [0x26282a, 0x3a3d40]},
    student: {walls: [0xece6d8, 0xe0e4e6, 0xd9e6d2], floor: [0xc2a27a, 0xb48e62], accents: [0xd84a3a, 0x3a8ad8, 0xe0b030, 0x6a3ad8], fronts: [0xd8d2c4, 0xe6e0cf]},
    lux: {walls: [0xd9d4cc, 0xcfc9bf], floor: 'stone', accents: [0x2b3a4a, 0xb08a5a, 0x5a4a6a], fronts: [0x4a3324, 0x2d2d2f]}
  };
  function create({T, lib, homes, towers, xf, city = null}) {
    const byId = new Map(homes.map(h => [h.id, h])), plans = new Map(homes.map(h => [h.id, plan(h)]));
    const tower = homes.filter(h => !isCity(h)), cityAll = homes.filter(isCity);
    const wallX = (h, u) => wallOf(h) + sideOf(h) * u;
    const floors = [], obstacles = [], voidList = towers.map(() => []), doors = new Map(), cityVoidMap = new Map(), streetDoors = [];
    const hitM = new T.MeshBasicMaterial({visible: false}), hitboxes = [];
    const root = new T.Group();root.name = 'Flats you can buy';
    // Every flat's frame: matrix (tower or flat frame -> world), inverse, y = world floor, group (where its rooms are built) and
    // gy (the floor's height in that group).
    const frames = new Map();
    const groups = towers.map(t => {const g = new T.Group();g.matrixAutoUpdate = false;g.matrix.copy(t.matrix);g.matrixWorldNeedsUpdate = true;g.name = 'Flats';root.add(g);return g;});
    for (const h of tower) {const t = towers[h.t], dy = t.matrix.elements[13];frames.set(h.id, {matrix: t.matrix, inverse: t.inverse, y: levelY(h.n) + dy, group: groups[h.t], gy: levelY(h.n), tower: h.t});}
    // ---- City flats: their frames from the map (the hall's floor is the street at the door) ----
    const cityList = [];
    if (city && city.world && city.prep) {
      const W = city.world, L = new T.Matrix4().makeRotationY(city.theta).setPosition(city.geo.x, 0, city.geo.z);
      // (the west's flats: their tiles' street surfaces first, so the hall meets the street as it is when the tile is built near
      // you, and the building's roof height as the tile will build it)
      const westPreps = cityAll.map(h => city.prep.get(h.id)).filter(pr => pr && pr.west);
      if (westPreps.length && W.west) {if (W.west.surfaceTiles) W.west.surfaceTiles([...new Set(westPreps.map(pr => pr.west.k))]);if (W.west.buildingTop) for (const pr of westPreps) pr.b.top = W.west.buildingTop(pr.west.k, pr.west.i);}
      const frameAt = (x, y, s, r) => {const m = new T.Matrix4().makeRotationY(r).setPosition(x, y, s);return new T.Matrix4().multiplyMatrices(L, m);};
      for (const h of cityAll) {
        const pr = city.prep.get(h.id);if (!pr) continue;
        const ux = [Math.cos(h.r), -Math.sin(h.r)], ad = p => (p[0] - h.o[0]) * ux[0] + (p[1] - h.o[1]) * ux[1];
        const O = ad(h.hall.p0) <= ad(h.hall.p1) ? h.hall.p0 : h.hall.p1;
        // Hall frame: x = a along the street wall (0 … HALL_W), z = c (0 = the facade, inside c < 0, the street c > 0).
        const hm0 = frameAt(O[0], 0, O[1], h.r), hw = (a, c) => xf(hm0, a, c);
        const base = W.heightWorld(hw(1.1, 1.0).x, hw(1.1, 1.0).z);
        let inner = -Infinity;for (const [a, c] of [[.2, -.3], [2.0, -.3], [.2, -2.8], [2.0, -2.8], [1.1, -1.5]]) {const p = hw(a, c);inner = Math.max(inner, W.heightWorld(p.x, p.z));}
        const hy = Math.max(base, inner) + .06;
        let fy = hy + cityFloor(h.n);const top = pr.b.top, C = ceilOf(h);
        if (Number.isFinite(top) && fy + C + .3 > top) fy = Math.max(hy + 2.9, top - C - .5);
        const hm = frameAt(O[0], hy, O[1], h.r), fm = frameAt(h.o[0], fy, h.o[1], h.r);
        const g = new T.Group();g.matrixAutoUpdate = false;g.matrix.copy(fm);g.matrixWorldNeedsUpdate = true;g.name = `City flat ${h.id}`;root.add(g);
        const hg = new T.Group();hg.matrixAutoUpdate = false;hg.matrix.copy(hm);hg.matrixWorldNeedsUpdate = true;hg.name = `Entrance hall ${h.id}`;root.add(hg);
        const F = {matrix: fm, inverse: fm.clone().invert(), y: fy, group: g, gy: 0, hall: {matrix: hm, inverse: hm.clone().invert(), y: hy, base, group: hg, b: pr.b, nt: pr.nt}};
        frames.set(h.id, F);cityList.push(h);
        const door = xf(hm, 1.1, .6);streetDoors.push({id: h.id, x: door.x, z: door.z});
      }
      // The building's wall above each entrance hall, in its own look (one mesh for all).
      // (a west flat's: drawn with its tile, west-world.js)
      for (const h of cityList) {const pr = city.prep.get(h.id);if (pr.west) pr.west.cut.fillY = frames.get(h.id).hall.y + HALL_H;}
      const fills = cityList.filter(h => !city.prep.get(h.id).west).map(h => {const H = frames.get(h.id).hall;return [H.b, H.nt.P0, H.nt.P1, H.y + HALL_H];});
      if (fills.length && W.facadeFills) W.facadeFills(fills);else if (W.facadeFill) for (const f of fills) W.facadeFill(...f);
    }
    const world4 = (F, [x0, z0, x1, z1]) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => xf(F.matrix, x, z));
    for (const h of [...tower, ...cityList]) {
      const F = frames.get(h.id), y = F.y, P = plans.get(h.id), C = ceilOf(h);
      const S = solids(h, P);
      floors.push({name: `Flat ${h.id}`, points: world4(F, S.floor), y, ceilingHeight: C, surfaceKind: 'wood', home: h.id});
      for (const f of S.floors || []) floors.push({name: `Flat ${h.id} ${f.name}`, points: world4(F, f.r), y, ceilingHeight: Infinity, surfaceKind: 'stone', home: h.id});
      const vl = S.voids.map(v => ({points: world4(F, v), minY: y - .05, maxY: y + C}));
      if (isCity(h)) {const id = `${h.d}:${h.b}`;if (!cityVoidMap.has(id)) cityVoidMap.set(id, []);cityVoidMap.get(id).push(...vl);}
      else voidList[h.t].push(...vl);
      for (const k of S.blocks) obstacles.push({points: world4(F, k.r), minY: y + k.y0, maxY: y + k.y1, kind: 'home', ...(k.rail ? {noJump: true} : {})});
    }
    towers.forEach(t => (t.stair.homeDoors || []).forEach(d => doors.set(d.home, {...d, tower: t})));
    // ---- The entrance halls' solid parts, floors and street doors (always there) ----
    const streetDoorList = [];
    const MAT = {};
    const mat = (key, make) => {if (!MAT[key]) MAT[key] = make();return MAT[key];};
    const lit = (m, e = .12) => {m.emissive = m.color.clone();m.emissiveIntensity = e;if (m.map) m.emissiveMap = m.map;return m;};
    for (const h of cityList) {
      const F = frames.get(h.id), H = F.hall, hw4 = r => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(([a, c]) => xf(H.matrix, a, c)), hy = H.y;
      floors.push({name: `Entrance hall ${h.id}`, points: hw4([0, -h.hall.d, HALL_W, 0]), y: hy, ceilingHeight: HALL_H, surfaceKind: 'stone', home: h.id});
      // A slab from the door down to the street: it falls by `rise` over `rl` metres, so its far edge meets the ground (walk floors
      // only join within 5 cm; as Oslo politihus's entrance).
      const down = c => {const p = xf(H.matrix, .76, c);return hy - city.world.heightWorld(p.x, p.z);};
      let rl = 1.2;for (let it = 0; it < 3; it++) rl = Math.max(1.2, Math.abs(down(rl)) / .22);
      const rise = down(rl), o = xf(H.matrix, .76, 0), q = xf(H.matrix, .76, 1), grad = rise / rl;
      floors.push({name: `Entrance slab ${h.id}`, points: hw4([.22, 0, 1.3, rl]), y: hy, slope: {x: -(q.x - o.x) * grad, z: -(q.z - o.z) * grad, origin: o}, ceilingHeight: Infinity, surfaceKind: 'stone', home: h.id});
      H.rise = rise;H.rl = rl;
      // The front beside the door (the door is a game door: a dynamic solid when shut), the post boxes, the lift / stair door.
      obstacles.push({points: hw4([0, -.1, .25, .02]), minY: hy - .5, maxY: hy + HALL_H, kind: 'home'}, {points: hw4([1.27, -.1, HALL_W, .02]), minY: hy - .5, maxY: hy + HALL_H, kind: 'home'});
      obstacles.push({points: hw4([.02, -2.4, .3, -.9]), minY: hy, maxY: hy + 1.6, kind: 'home'});
      // The street door: a hinge at a = 0.27, the leaf along +a, opening into the hall.
      const hinge = new T.Group();hinge.position.set(.27, 0, -.06);hinge.userData.noMerge = true;H.group.add(hinge);
      const leaf = new T.Mesh(new T.BoxGeometry(.98, 2.18, .05), hitM);leaf.position.set(.49, 1.09, 0);leaf.userData.doorId = `flat-door-${h.id}`;hinge.add(leaf);hitboxes.push(leaf);
      const vis = new T.Group();hinge.add(vis);
      const d = {id: `flat-door-${h.id}`, name: 'Street door', hinge, leaf, open: false, openAngle: 1.55, motion: 'swing', flat: h.id, vis};
      streetDoorList.push(d);H.door = d;
      // Look targets: the plate beside the door, the lift / stair door at the back, and the flat's own way out.
      const plateHit = new T.Mesh(new T.BoxGeometry(.4, .3, .12), hitM);plateHit.position.set(-.45, 1.5, .05);plateHit.userData.homePlate = h.id;H.group.add(plateHit);hitboxes.push(plateHit);
      const lift = new T.Mesh(new T.BoxGeometry(1.0, 2.1, .2), hitM);lift.position.set(1.35, 1.05, -h.hall.d + .12);lift.userData.flatLift = {id: h.id, up: true};H.group.add(lift);hitboxes.push(lift);
      const P = plans.get(h.id), out = new T.Mesh(new T.BoxGeometry(.2, 2.05, P.entry.v1 - P.entry.v0), hitM);out.position.set(.06, 1.03, mid(P.entry.v0, P.entry.v1));out.userData.flatLift = {id: h.id, up: false};F.group.add(out);hitboxes.push(out);
    }
    // ---- What you see of a city flat's entrance from the street: the door leaf (always), the hall and the plates (when near) ----
    function doorLook(h) {
      const old = h.style === 'bourgeois' || h.style === 'student' || h.style === 'loft';
      return old ? mat('doorWood', () => lib.wood(0x5a3a22, .5)) : mat('doorDark', () => lib.paint(0x2a2d30, .45));
    }
    for (const d of streetDoorList) {
      const h = byId.get(d.flat), M = doorLook(h), g = d.vis;
      const add = (w, hh, dd, x, y, z, m) => {const o = new T.Mesh(new T.BoxGeometry(w, hh, dd), m);o.position.set(x, y, z);o.castShadow = true;o.receiveShadow = true;g.add(o);};
      add(.98, 2.18, .05, .49, 1.09, 0, M);
      add(.5, 1.0, .056, .49, 1.45, 0, mat('doorGlass', () => new T.MeshStandardMaterial({color: 0x1d2429, roughness: .15, metalness: .4})));
      add(.14, .03, .08, .84, 1.05, .02, mat('brass', () => lib.metal(0xb08d3c, .3)));
      lib.mergeStatic(g);
    }
    // ---- The flats' insides ----
    const local = (F, x, z) => {const e = F.inverse.elements;return {x: e[0] * x + e[8] * z + e[12], z: e[2] * x + e[10] * z + e[14]};};
    // Which flat is (x, z, feet) in? (A city flat's entrance hall counts, with hall: true.)
    function inside(x, z, feet) {
      for (let i = 0; i < towers.length; i++) {
        const t = towers[i], e = t.inverse.elements, lx = e[0] * x + e[8] * z + e[12], lz = e[2] * x + e[10] * z + e[14];if (lx < -9.2 || lx > 9.4 || lz < -3 || lz > 10.4) continue;
        const dy = t.matrix.elements[13];
        for (const h of tower) {
          if (h.t !== i) continue;const u = (lx - wallOf(h)) * h.side, y = levelY(h.n) + dy;
          if (u >= -.01 && u <= h.W + .01 && lz >= h.vb - .01 && lz <= h.vf + .01 && feet > y - .4 && feet < y + 2.2) return {home: h, u, v: lz, room: roomAt(plans.get(h.id), u, lz)};
        }
      }
      for (const h of cityList) {
        const F = frames.get(h.id);
        if (feet > F.y - .4 && feet < F.y + ceilOf(h) - .3) {const l = local(F, x, z);if (l.x >= -.01 && l.x <= h.W + .01 && l.z >= h.vb - .01 && l.z <= h.vf + .01) return {home: h, u: l.x, v: l.z, room: roomAt(plans.get(h.id), l.x, l.z)};}
        const H = F.hall;
        if (feet > H.y - .4 && feet < H.y + 2.2) {const l = local(H, x, z);if (l.x >= -.01 && l.x <= HALL_W + .01 && l.z >= -h.hall.d - .01 && l.z <= .02) return {home: h, u: l.x, v: l.z, hall: true, room: {id: 'entrance', name: 'Entrance hall'}};}
      }
      return null;
    }
    function lampAt(x, z, feet) {
      const at = inside(x, z, feet);if (!at) return null;const F = frames.get(at.home.id);
      if (at.hall) {const p = xf(F.hall.matrix, 1.1, -1.5);return {x: p.x, y: F.hall.y + 2.45, z: p.z, power: 3, distance: 6};}
      const r = at.room || plans.get(at.home.id).rooms[0], p = toTower(at.home, r.lamp.u, r.lamp.v), w = xf(F.matrix, p.x, p.z);
      return {x: w.x, y: F.y + ceilOf(at.home) - .3, z: w.z, power: r.id === 'living' ? 5 : 3.2, distance: r.id === 'living' ? 11 : 8};
    }

    // ---- What you see: each flat is built when its door opens (or you are in it) and thrown away when you are gone ----
    // Each door plate of the stair towers can be looked at (□): an unseen box where the plate hangs.
    const hitG = new T.BoxGeometry(.1, .26, .4);
    for (const [id, d] of doors) {const m = new T.Mesh(hitG, hitM);m.position.set(d.sign.x, d.sign.y, d.sign.z);m.userData.homePlate = id;m.name = `Door plate (look) ${id}`;groups[towers.indexOf(d.tower)].add(m);hitboxes.push(m);}
    const matCache = new Map(), cmat = (key, make) => {if (!matCache.has(key)) matCache.set(key, make());return matCache.get(key);};
    function look(h) {
      const k = hash(h.id), S = isCity(h) && STYLES[h.style], pick = (list, sh) => list[(k >>> sh) % list.length];
      const wall = S ? pick(S.walls, 0) : WALLS[k % WALLS.length], accent = S ? pick(S.accents, 3) : ACCENTS[(k >>> 3) % ACCENTS.length], accent2 = S ? pick(S.accents, 6) : ACCENTS[(k >>> 6) % ACCENTS.length];
      const front = S ? pick(S.fronts, 9) : FRONTS[(k >>> 9) % FRONTS.length], floor = S ? (typeof S.floor === 'string' ? S.floor : pick(S.floor, 12)) : FLOORS[(k >>> 12) % FLOORS.length];
      const floorMat = floor === 'concrete' ? cmat('floorConcrete', () => lit(lib.concrete(0x8f8c86), .03)) : floor === 'stone' ? cmat('floorStone', () => lit(lib.concrete(0x4a4744), .02)) : cmat('floor' + floor, () => {const m = lib.woodFloor();m.color = new T.Color(floor);return lit(m, .03);});
      return {
        wall: cmat('wall' + wall, () => lit(lib.plaster(wall), .03)), ceiling: cmat('ceiling', () => lit(lib.plaster(0xefede6), .05)), trim: cmat('trim', () => lit(lib.paint(0xf3f1ea, .4), .04)),
        bathWall: cmat('bathWall', () => lit(lib.wallTiles(), .03)),
        floor: floorMat, tile: cmat('tile', () => lit(lib.paint(0x596168, .5), .03)),
        glass: cmat('glass', () => lib.glass()), white: cmat('white', () => lit(lib.ceramic(), .03)), wood: cmat('wood', () => lit(lib.wood(0x9a7448, .5), .03)),
        linen: cmat('linen', () => lit(lib.fabric(0xeeeae0), .03)), accent: cmat('a' + accent, () => lit(lib.fabric(accent), .04)), accent2: cmat('a' + accent2, () => lit(lib.fabric(accent2), .04)),
        front: cmat('f' + front, () => lit(lib.paint(front, .45), .03)), dark: cmat('dark', () => lib.paint(0x1b1c1e, .35)), steel: cmat('steel', () => lib.metal(0xc9ccce, .35)),
        worktop: cmat('worktop', () => lit(lib.wood(0x5b3d26, .4), .06)), mirror: cmat('mirror', () => lib.chrome()), rug: cmat('r' + accent2, () => lit(lib.fabric(accent2), .06)),
        lamp: cmat('lamp', () => new T.MeshStandardMaterial({color: 0xfff6e6, emissive: 0xfff1d6, emissiveIntensity: 1.3, roughness: .3})),
        // The styles' own things.
        brick: cmat('brick', () => lit(lib.brick(), .03)), beam: cmat('beam', () => lib.paint(0x232527, .4)), stove: cmat('stove', () => lit(lib.ceramic(), .02)),
        stoveTile: cmat('stoveTile', () => {const m = lib.ceramic();m.color = new T.Color(0x4f6f5c);return lit(m, .03);}), books: cmat('books', () => lit(lib.fabric(0x8a4a3a), .04)),
        pot: cmat('pot', () => lit(lib.ceramic(), .03)), leaf: cmat('leaf', () => lit(lib.fabric(0x3f6b3a), .05)), shade: cmat('shade', () => new T.MeshStandardMaterial({color: 0xfff3dc, emissive: 0xffe7c0, emissiveIntensity: .8})),
        marble: cmat('marble', () => lit(lib.terrazzo(), .05)), crate: cmat('crate', () => lit(lib.polymer(0x1f6b3a), .05)), cardboard: cmat('cardboard', () => lit(lib.paint(0xb58a5a, .9), .05)),
        poster: cmat('poster' + accent, () => lit(lib.paint(accent, .8), .12))
      };
    }
    function build(h) {
      const F = frames.get(h.id), P = plans.get(h.id), M = look(h), g = new T.Group(), C = P.ceil, WH = Math.min(C - .3, WIN_HEAD + (C - CEIL) * .7);
      g.position.y = F.gy;g.name = `Flat ${h.id}`;
      const box = (u0, u1, v0, v1, y0, y1, m, shadow = true) => {
        const a = wallX(h, u0), b = wallX(h, u1), w = Math.abs(b - a), d = v1 - v0, hh = y1 - y0;if (w <= 1e-4 || d <= 1e-4 || hh <= 1e-4) return null;
        const o = new T.Mesh(new T.BoxGeometry(w, hh, d), m);o.position.set((a + b) / 2, (y0 + y1) / 2, (v0 + v1) / 2);o.castShadow = false;o.receiveShadow = shadow;lib.boxUV(o);g.add(o);return o;
      };
      const W = h.W, vb = h.vb, vf = h.vf, E = P.entry, city = isCity(h);
      // Floor, ceiling, bathroom tiles.
      const bath = P.rooms.find(r => r.id === 'bath');
      box(.004, W, vb, vf, -.06, 0, M.floor);box(.004, W, vb, vf, C, C + .06, M.ceiling);box(bath.u0, bath.u1, bath.v0, bath.v1, 0, .006, M.tile);
      // The four outer walls' inner linings: the entry-side wall with its opening, the far (party) wall, the street and the
      // courtyard walls with their windows. (A stair tower's door leaf is a little larger than the doorway and lies in this
      // lining's plane, so the lining stops 3 cm short of it.)
      box(.004, LIN, vb, E.v0 - .06, 0, C, M.wall);box(.004, LIN, E.v1 + .06, vf, 0, C, M.wall);box(.004, LIN, E.v0 - .06, E.v1 + .06, DOOR_H + .06, C, M.wall);
      box(W, W + LIN, vb - OUTER, vf + OUTER, 0, C, h.style === 'loft' ? M.brick : M.wall);
      for (const side of ['front', 'back']) {
        const v0 = side === 'front' ? vf : vb - OUTER, v1 = side === 'front' ? vf + OUTER : vb, wins = P.windows.filter(w => w.wall === side).sort((a, b) => a.a0 - b.a0);let a = .004;
        for (const w of wins) {
          const sill = w.door ? 0 : SILL, head = w.door ? DOOR_H + .1 : WH;
          box(a, w.a0, v0, v1, 0, C, M.wall);if (sill > 0) box(w.a0, w.a1, v0, v1, 0, sill, M.wall);box(w.a0, w.a1, v0, v1, head, C, M.wall);a = w.a1;
          // Frame, a centre post, the pane, the sill board and a radiator under it (a balcony door: the frame only).
          const vm = (v0 + v1) / 2, inn = side === 'front' ? v0 : v1, s = side === 'front' ? -1 : 1;
          for (const [p, q] of [[w.a0, w.a0 + .05], [w.a1 - .05, w.a1], ...(w.door ? [] : [[(w.a0 + w.a1) / 2 - .025, (w.a0 + w.a1) / 2 + .025]])]) box(p, q, vm - .03, vm + .03, sill, head, M.trim);
          if (!w.door) box(w.a0, w.a1, vm - .03, vm + .03, sill, sill + .05, M.trim);box(w.a0, w.a1, vm - .03, vm + .03, head - .05, head, M.trim);
          if (w.door) continue;
          const pane = box(w.a0 + .05, w.a1 - .05, vm - .005, vm + .005, sill + .05, head - .05, M.glass, false);if (pane) pane.userData.noMerge = true;
          box(w.a0 - .04, w.a1 + .04, Math.min(inn, inn + s * .16), Math.max(inn, inn + s * .16), sill - .03, sill, M.trim);
          box(w.a0 + .1, w.a1 - .1, Math.min(inn + s * .03, inn + s * .11), Math.max(inn + s * .03, inn + s * .11), .14, .66, M.white);
        }
        box(a, W, v0, v1, 0, C, M.wall);
      }
      // Inner walls with their doorways (a white frame round each).
      for (const w of P.walls) {
        for (const p of pieces(w)) box(p.u0, p.u1, p.v0, p.v1, 0, C, M.wall);
        for (const [g0, g1] of w.gaps) {
          if (w.axis === 'u') {box(g0, g1, w.v0, w.v1, HEAD, C, M.wall);box(g0 - .03, g0 + .03, w.v0 - .012, w.v1 + .012, 0, HEAD, M.trim);box(g1 - .03, g1 + .03, w.v0 - .012, w.v1 + .012, 0, HEAD, M.trim);box(g0 - .03, g1 + .03, w.v0 - .012, w.v1 + .012, HEAD - .04, HEAD + .03, M.trim);}
          else {box(w.u0, w.u1, g0, g1, HEAD, C, M.wall);box(w.u0 - .012, w.u1 + .012, g0 - .03, g0 + .03, 0, HEAD, M.trim);box(w.u0 - .012, w.u1 + .012, g1 - .03, g1 + .03, 0, HEAD, M.trim);box(w.u0 - .012, w.u1 + .012, g0 - .03, g1 + .03, HEAD - .04, HEAD + .03, M.trim);}
        }
      }
      // Bathroom: white tiles on its four walls (2 cm in front of them; the doorway stays open).
      {const b = bath, d = P.walls[0].gaps[0];box(b.u0, b.u0 + .02, b.v0, b.v1, .006, C, M.bathWall);box(b.u1 - .02, b.u1, b.v0, b.v1, .006, C, M.bathWall);box(b.u0 + .02, b.u1 - .02, b.v0, b.v0 + .02, .006, C, M.bathWall);
        box(b.u0 + .02, d[0] - .04, b.v1 - .02, b.v1, .006, C, M.bathWall);box(d[1] + .04, b.u1 - .02, b.v1 - .02, b.v1, .006, C, M.bathWall);box(d[0] - .04, d[1] + .04, b.v1 - .02, b.v1, HEAD + .04, C, M.bathWall);}
      for (const f of P.furniture) if (f.mat) {const m = f.mat === 'stove' ? M.stoveTile : M[f.mat];if (!m) continue;const o = box(f.u0, f.u1, f.v0, f.v1, f.y0, f.y1, m, f.mat !== 'glass');if (o && f.mat === 'glass') o.userData.noMerge = true;}
      // A ceiling lamp in every room.
      for (const r of P.rooms) {const p = toTower(h, r.lamp.u, r.lamp.v), o = new T.Mesh(new T.SphereGeometry(.12, 12, 8), M.lamp);o.position.set(p.x, C - .13, p.z);g.add(o);}
      if (city) {
        // The way out: the lift or the stair door in the entry wall (closed).
        const lift = frames.get(h.id).hall && h.hall.lift;
        box(-.03, .01, E.v0 - .03, E.v1 + .03, 0, DOOR_H + .03, lift ? M.steel : M.front);
        if (lift) box(.008, .012, mid(E.v0, E.v1) - .005, mid(E.v0, E.v1) + .005, .05, DOOR_H - .05, M.dark);
        else box(.01, .05, E.v1 - .14, E.v1 - .06, .98, 1.02, M.steel);
        for (const [p, q] of [[E.v0 - .09, E.v0 - .03], [E.v1 + .03, E.v1 + .09]]) box(.004, .07, p, q, 0, DOOR_H + .06, M.trim);box(.004, .07, E.v0 - .09, E.v1 + .09, DOOR_H + .03, DOOR_H + .09, M.trim);
        styleTouches(h, P, M, box, C);
      }
      lib.mergeStatic(g);g.traverse(o => {if (o.isMesh) o.castShadow = false;});
      return g;
    }
    // Stucco cornices and a ceiling rose (old bourgeois), steel beams (loft), posters (students), skirting (all).
    function styleTouches(h, P, M, box, C) {
      const rooms = P.rooms;
      for (const r of rooms) {
        const rects = [r, ...(r.more ? [r.more] : [])];
        if (h.style === 'bourgeois') for (const q of rects) {box(q.u0 + .002, q.u1 - .002, q.v0 + .002, q.v0 + .1, C - .14, C - .003, M.trim);box(q.u0 + .002, q.u1 - .002, q.v1 - .1, q.v1 - .002, C - .14, C - .003, M.trim);box(q.u0 + .002, q.u0 + .1, q.v0 + .1, q.v1 - .1, C - .14, C - .003, M.trim);box(q.u1 - .1, q.u1 - .002, q.v0 + .1, q.v1 - .1, C - .14, C - .003, M.trim);}
        if (h.style === 'bourgeois' && r.id !== 'bath') {const p = r.lamp;box(p.u - .3, p.u + .3, p.v - .3, p.v + .3, C - .02, C - .003, M.trim);}
      }
      if (h.style === 'loft') for (let v = h.vb + 1.6; v < h.vf - .8; v += 2.6) box(.05, h.W, v, v + .18, C - .3, C - .003, M.beam);
      if (h.style === 'student') {
        const liv = rooms.find(r => r.id === 'living'), k = hash(h.id);
        for (let i = 0; i < 3; i++) {const u = liv.u0 + .6 + ((k >>> (i * 4)) % 10) / 10 * Math.max(.5, liv.u1 - liv.u0 - 1.8);box(u, u + .5, liv.v0 + .002, liv.v0 + .012, 1.3, 2.0, M.poster);}
      }
    }
    // The plate beside each door: the owner's name, or the for-sale notice (a city flat: its address and floor too).
    let reg = {owners: {}, mine: null}, regVersion = 0;
    function plateMesh(h, w = .3, ht = .175) {
      const st = status(h.id, reg), c = document.createElement('canvas');c.width = 384;c.height = 224;const x = c.getContext('2d');
      x.fillStyle = st === 'sale' ? '#1f6f43' : '#a8873a';x.fillRect(0, 0, 384, 224);x.strokeStyle = st === 'sale' ? '#ffffff' : '#3d300f';x.lineWidth = 8;x.strokeRect(8, 8, 368, 208);
      x.textAlign = 'center';x.fillStyle = st === 'sale' ? '#ffffff' : '#140e03';
      if (st === 'sale' && isCity(h)) {x.font = 'bold 46px system-ui, Arial';x.fillText('TIL SALGS', 192, 62);x.font = '600 27px system-ui, Arial';x.fillText(`${h.n}. etg · ${h.rooms} rom · ${h.area} m²`, 192, 106);x.fillText(`${h.street} ${h.no}`, 192, 142);x.font = 'bold 40px system-ui, Arial';x.fillText(money(h.price), 192, 196);}
      else if (st === 'sale') {x.font = 'bold 54px system-ui, Arial';x.fillText('TIL SALGS', 192, 76);x.font = '600 34px system-ui, Arial';x.fillText(`${h.unit} · ${h.rooms} rom · ${h.area} m²`, 192, 128);x.font = 'bold 44px system-ui, Arial';x.fillText(money(h.price), 192, 186);}
      else {const name = (st === 'mine' ? reg.mineName : reg.owners[h.id]) || 'Privat';x.font = '600 30px system-ui, Arial';x.fillText(isCity(h) ? `${h.street} ${h.no} · ${h.n}. etg` : h.unit, 192, 60);let px = 76;do {x.font = `bold ${px}px Georgia, serif`;px -= 4;} while (x.measureText(name).width > 330 && px > 22);x.fillText(name, 192, 158);}
      const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 4;
      const m = new T.Mesh(new T.PlaneGeometry(w, ht), new T.MeshStandardMaterial({map: tex, roughness: .5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: st === 'sale' ? .2 : .06}));
      m.name = `Door plate ${h.id}`;return m;
    }
    function plate(h, d) {const m = plateMesh(h);m.position.set(d.sign.x, d.sign.y, d.sign.z);m.rotation.y = d.sign.face > 0 ? Math.PI / 2 : -Math.PI / 2;return m;}
    // ---- A city flat's entrance hall (inside and its front) and its balcony, built when you are near ----
    let numberTex = null;
    function hallBuild(h) {
      const F = frames.get(h.id), H = F.hall, g = new T.Group();g.name = `Entrance hall ${h.id} (built)`;
      const D = h.hall.d, old = !h.hall.lift;
      const box = (a0, a1, c0, c1, y0, y1, m) => {const o = new T.Mesh(new T.BoxGeometry(a1 - a0, y1 - y0, c1 - c0), m);o.position.set((a0 + a1) / 2, (y0 + y1) / 2, (c0 + c1) / 2);o.receiveShadow = true;lib.boxUV(o);g.add(o);return o;};
      const wallM = mat('hallWall', () => lit(lib.plaster(old ? 0xd9cfb8 : 0xe9e9e6), .05)), floorM = mat('hallFloor', () => lit(lib.terrazzo(), .04)), trimM = mat('hallTrim', () => lit(lib.paint(0x6b5a45, .5), .04));
      const steel = mat('hallSteel', () => lib.metal(0xaeb3b8, .35)), frame = mat('hallFrame', () => lib.paint(0x2a2d30, .45)), lamp = mat('hallLamp', () => new T.MeshStandardMaterial({color: 0xfff6e6, emissive: 0xfff1d6, emissiveIntensity: 1.4}));
      // Floor, ceiling, linings 2 cm inside the notch's walls (the building draws them), a dado line, the lamp.
      box(0, HALL_W, -D, 0, -.06, 0, floorM);box(0, HALL_W, -D, -.1, HALL_H, HALL_H + .05, wallM);
      box(.02, .05, -D + .02, -.1, 0, HALL_H, wallM);box(HALL_W - .05, HALL_W - .02, -D + .02, -.1, 0, HALL_H, wallM);box(.05, HALL_W - .05, -D + .02, -D + .05, 0, HALL_H, wallM);
      box(.05, .07, -D + .05, -.1, .95, 1.0, trimM);box(HALL_W - .07, HALL_W - .05, -D + .05, -.1, .95, 1.0, trimM);
      box(.7, 1.5, -1.8, -1.5, HALL_H - .03, HALL_H, lamp);
      // The front above and beside the door: frame posts, a transom, the side window (dark glass).
      box(0, .25, -.1, 0, 0, HALL_H, frame);box(1.27, 1.37, -.1, 0, 0, HALL_H, frame);box(.25, 1.27, -.1, 0, 2.2, 2.3, frame);
      box(1.37, HALL_W, -.1, 0, 0, .45, frame);box(1.37, HALL_W, -.1, 0, 2.2, HALL_H, frame);
      {const o = box(1.42, HALL_W - .05, -.06, -.04, .45, 2.2, mat('hallGlass', () => new T.MeshStandardMaterial({color: 0x26313a, roughness: .12, metalness: .35})));o.userData.noMerge = false;}
      box(.25, 1.27, -.1, 0, 2.3, HALL_H, mat('hallGlass', () => new T.MeshStandardMaterial({color: 0x26313a, roughness: .12, metalness: .35})));
      // The slab down to the street (its walk floor is made in create): a wedge, its sides closed down into the ground.
      if (H.rise > .02) {
        const a0 = .22, a1 = 1.3, r = H.rise, L = H.rl, pos = new Float32Array([a0, 0, 0, a1, 0, 0, a1, -r, L, a0, -r, L, a0, -r - .4, 0, a1, -r - .4, 0]);
        const rg = new T.BufferGeometry();rg.setAttribute('position', new T.BufferAttribute(pos, 3));rg.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 1, 5, 2]);rg.computeVertexNormals();
        const ramp = new T.Mesh(rg, mat('slab', () => {const m = lit(lib.concrete(0x9c9a94), .02);m.side = T.DoubleSide;return m;}));ramp.receiveShadow = true;ramp.userData.noMerge = true;g.add(ramp);
      }
      // The plinth under the threshold (down into the ground, so no gap shows below the hall's floor).
      box(0, HALL_W, -.12, -.02, -Math.max(0, H.rise) - .5, -.06, mat('plinth', () => lit(lib.concrete(0x6f6c66), .02)));
      // Post boxes on the left wall: two rows of four, with their slots.
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {const c0 = -2.35 + c * .36, y = 1.0 + r * .3;box(.05, .28, c0, c0 + .34, y, y + .28, steel);box(.28, .285, c0 + .06, c0 + .28, y + .18, y + .2, frame);}
      // The lift (steel doors, the call button) or the stair door (wood with a window, the sign TRAPP).
      if (!old) {box(.83, 1.87, -D + .05, -D + .09, 0, 2.15, steel);box(1.345, 1.355, -D + .09, -D + .095, .05, 2.1, frame);box(.75, .85, -D + .05, -D + .1, 0, 2.25, frame);box(1.85, 1.95, -D + .05, -D + .1, 0, 2.25, frame);box(.75, 1.95, -D + .05, -D + .1, 2.15, 2.25, frame);box(2.0, 2.08, -D + .05, -D + .08, 1.0, 1.2, frame);box(2.02, 2.06, -D + .08, -D + .085, 1.08, 1.12, lamp);}
      else {box(.85, 1.85, -D + .05, -D + .1, 0, 2.1, doorLook(h));box(1.05, 1.65, -D + .1, -D + .105, 1.2, 1.9, mat('doorGlass', () => new T.MeshStandardMaterial({color: 0x1d2429, roughness: .15, metalness: .4})));box(.8, .85, -D + .05, -D + .1, 0, 2.15, trimM);box(1.85, 1.9, -D + .05, -D + .1, 0, 2.15, trimM);box(.8, 1.9, -D + .05, -D + .1, 2.1, 2.15, trimM);}
      lib.mergeStatic(g);
      // Signs: the house number over the door (white on blue, like Oslo's), the lift / stair sign.
      const sign = (w, ht, x, y, z, ry, draw) => {const c = document.createElement('canvas');c.width = 512;c.height = Math.round(512 * ht / w);draw(c.getContext('2d'), c.width, c.height);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;const m = new T.Mesh(new T.PlaneGeometry(w, ht), new T.MeshStandardMaterial({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .25, roughness: .5}));m.position.set(x, y, z);m.rotation.y = ry;g.add(m);return m;};
      sign(.7, .22, .76, 2.55, .012, 0, (x, w, ht) => {x.fillStyle = '#0b3d91';x.fillRect(0, 0, w, ht);x.strokeStyle = '#fff';x.lineWidth = 6;x.strokeRect(5, 5, w - 10, ht - 10);x.fillStyle = '#fff';x.textAlign = 'center';x.textBaseline = 'middle';x.font = `bold ${Math.round(ht * .55)}px system-ui, Arial`;x.fillText(`${h.street} ${h.no}`, w / 2, ht / 2 + 2, w - 24);});
      sign(.6, .16, 1.35, 2.42, -D + .1, 0, (x, w, ht) => {x.fillStyle = '#20262b';x.fillRect(0, 0, w, ht);x.fillStyle = '#fff';x.textAlign = 'center';x.textBaseline = 'middle';x.font = `bold ${Math.round(ht * .5)}px system-ui, Arial`;x.fillText(old ? 'TRAPP ↑' : 'HEIS ↑', w / 2, ht / 2 + 2);});
      H.group.add(g);
      // The balcony (or terrace) of the flat, outside the facade.
      let bg = null;const P = plans.get(h.id), B = P.balcony;
      if (B) {
        bg = new T.Group();bg.name = `Balcony ${h.id}`;
        const vf = h.vf, out = vf + OUTER + .02, far = out + B.depth, u0 = B.u0, u1 = B.u1, lux = h.style === 'lux' || h.style === 'scandi';
        const bx = (a0, a1, c0, c1, y0, y1, m) => {const o = new T.Mesh(new T.BoxGeometry(a1 - a0, y1 - y0, c1 - c0), m);o.position.set((a0 + a1) / 2, (y0 + y1) / 2, (c0 + c1) / 2);o.castShadow = o.receiveShadow = true;lib.boxUV(o);bg.add(o);return o;};
        const slab = mat('balSlab', () => lib.concrete(0xb9b6ae)), deck = mat('balDeck', () => lit(lib.wood(0x8a6a48, .7), .02)), rail = mat('balRail', () => lib.metal(0x2f3236, .45));
        bx(u0 - .05, u1 + .05, vf + .3, far, -.2, -.02, slab);bx(u0, u1, out, far - .05, -.02, -.002, deck);
        bx(B.door[0], B.door[1], vf, out, -.02, -.002, deck);
        bx(u0 - .05, u1 + .05, far - .05, far, 1.04, 1.1, rail);bx(u0 - .05, u0, out, far, 1.04, 1.1, rail);bx(u1, u1 + .05, out, far, 1.04, 1.1, rail);
        if (lux) {const gm = mat('balGlass', () => new T.MeshPhysicalMaterial({color: 0xbfd3dc, transparent: true, opacity: .28, roughness: .05, metalness: .1, side: T.DoubleSide, depthWrite: false}));for (const [a0, a1, c0, c1] of [[u0, u1, far - .04, far - .03], [u0 - .04, u0 - .03, out, far - .05], [u1 + .03, u1 + .04, out, far - .05]]) {const o = bx(a0, a1, c0, c1, .05, 1.04, gm);o.userData.noMerge = true;o.castShadow = false;}}
        else {for (let a = u0; a <= u1 + 1e-6; a += .12) bx(a - .01, a + .01, far - .045, far - .025, -.02, 1.04, rail);for (let c = out + .12; c < far - .05; c += .12) {bx(u0 - .035, u0 - .015, c - .01, c + .01, -.02, 1.04, rail);bx(u1 + .015, u1 + .035, c - .01, c + .01, -.02, 1.04, rail);}}
        // The door seen from outside: dark glass just in front of the facade (from inside you look through it).
        {const pane = new T.Mesh(new T.PlaneGeometry(B.door[1] - B.door[0], DOOR_H + .05), mat('balDoorGlass', () => new T.MeshStandardMaterial({color: 0x232c33, roughness: .1, metalness: .4})));pane.position.set(mid(B.door[0], B.door[1]), (DOOR_H + .05) / 2, vf + .31);bg.add(pane);}
        // Chairs, a table and plants (the terrace gets loungers).
        const chair = mat('balChair', () => lit(lib.polymer(h.style === 'lux' ? 0x2a2c2e : 0x3d6b4f), .03)), pot = mat('balPot', () => lit(lib.ceramic(), .03)), leafM = mat('balLeaf', () => lit(lib.fabric(0x3f6b3a), .05));
        if (B.depth > 2) {for (const a of [u0 + .4, u0 + 1.3]) {bx(a, a + .7, out + .3, out + 2.0, 0, .3, chair);bx(a, a + .7, out + .3, out + .6, .3, .75, chair);}bx(u1 - 1.6, u1 - .6, out + .5, out + 1.4, .7, .74, chair);bx(u1 - 1.15, u1 - 1.05, out + .9, out + 1.0, 0, .7, chair);}
        else {bx(u0 + .2, u0 + .65, out + .3, out + .75, 0, .45, chair);bx(u0 + .75, u0 + 1.35, out + .35, out + .95, .7, .74, chair);bx(u0 + 1.0, u0 + 1.1, out + .6, out + .7, 0, .7, chair);}
        for (const a of [u0 + .05, u1 - .45]) {bx(a, a + .4, far - .5, far - .1, 0, .45, pot);bx(a - .05, a + .45, far - .55, far - .05, .45, 1.0, leafM);}
        lib.mergeStatic(bg);F.group.add(bg);
      }
      return {g, bg};
    }
    const built = new Map(), plates = new Map(), halls = new Map();// id -> {group, t (last needed)}, tower index / 'c'+id -> {meshes, version}, id -> {g, bg}
    const drop = o => o.traverse(m => {if (m.isMesh) {m.geometry.dispose();if (m.material.map && (m.name.startsWith('Door plate') || m.material.map.isCanvasTexture)) {m.material.map.dispose();m.material.dispose();}}});
    // The roofs over the halls' notches (the building's flat roof leaves them open), one mesh for all.
    if (cityList.length) {
      const caps = new T.Group();caps.name = 'Roofs over the entrance halls';
      const roofM = lib.roof ? lib.roof() : lib.concrete(0x6a6a68);
      for (const h of cityList) {const H = frames.get(h.id).hall;if (H.b.hip || !Number.isFinite(H.b.top)) continue;const o = new T.Mesh(new T.BoxGeometry(HALL_W, .06, h.hall.d), roofM);o.position.set(HALL_W / 2, H.b.top - H.y - .03, -h.hall.d / 2);const p = new T.Group();p.matrixAutoUpdate = false;p.matrix.copy(H.matrix);p.add(o);caps.add(p);}
      root.add(caps);caps.updateMatrixWorld(true);lib.mergeStatic(caps);
    }
    let clock = 0;
    function tick(player, dt = 0) {
      clock += dt;
      const here = inside(player.x, player.z, player.feet);
      towers.forEach((t, i) => {
        const l = local(t, player.x, player.z), dy = t.matrix.elements[13], near = l.x > -10.5 && l.x < 10.7 && l.z > -4 && l.z < 13 && player.feet > dy - 11 && player.feet < dy + 3.5;
        // The door plates of the stair you are in (or the flat you are in).
        const P = plates.get(i);
        if (near && (!P || P.version !== regVersion)) {
          if (P) P.meshes.forEach(m => {groups[i].remove(m);drop(m);});
          const meshes = tower.filter(h => h.t === i && doors.has(h.id)).map(h => {const m = plate(h, doors.get(h.id));groups[i].add(m);return m;});plates.set(i, {meshes, version: regVersion});
        } else if (!near && P) {P.meshes.forEach(m => {groups[i].remove(m);drop(m);});plates.delete(i);}
        if (!near) return;
        for (const h of tower) {
          if (h.t !== i) continue;const d = doors.get(h.id);
          if ((here && here.home === h) || (d && (d.door.open || d.door.anim))) {
            let b = built.get(h.id);if (!b) {b = {group: build(h), group0: groups[i]};groups[i].add(b.group);built.set(h.id, b);}
            b.t = clock;
          }
        }
      });
      // City flats: the door leaf is seen within 220 m, the hall and balcony are built within 180 m, the plate within 40 m, the
      // flat itself while you are in it or its hall (at most one new hall a frame).
      let made = 0;
      for (const h of cityList) {
        const F = frames.get(h.id), H = F.hall, dx = H.matrix.elements[12] - player.x, dz = H.matrix.elements[14] - player.z, dist = Math.hypot(dx, dz);
        H.door.vis.visible = dist < 220;
        let hb = halls.get(h.id);
        if (dist < 180 && !hb && made < 1) {hb = hallBuild(h);halls.set(h.id, hb);made++;}
        else if (dist > 200 && hb) {H.group.remove(hb.g);drop(hb.g);if (hb.bg) {F.group.remove(hb.bg);drop(hb.bg);}halls.delete(h.id);}
        const key = 'c' + h.id, Pl = plates.get(key), nearDoor = dist < 40;
        if (nearDoor && (!Pl || Pl.version !== regVersion)) {
          if (Pl) Pl.meshes.forEach(m => {H.group.remove(m);drop(m);});
          const m = plateMesh(h, .36, .21);m.position.set(-.45, 1.5, .03);H.group.add(m);plates.set(key, {meshes: [m], version: regVersion});
        } else if (!nearDoor && Pl) {Pl.meshes.forEach(m => {H.group.remove(m);drop(m);});plates.delete(key);}
        if (here && here.home === h) {let b = built.get(h.id);if (!b) {b = {group: build(h), group0: F.group};F.group.add(b.group);built.set(h.id, b);}b.t = clock;}
      }
      for (const [id, b] of built) if (clock - b.t > 8) {b.group0.remove(b.group);drop(b.group);built.delete(id);}
    }
    function setRegistry(r) {reg = {owners: r.owners || {}, mine: r.mine || null, mineName: r.mineName || ''};regVersion++;}
    const yawTo = (F, ax, az, bx, bz) => {const a = xf(F.matrix, ax, az), b = xf(F.matrix, bx, bz);return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    // Where a flat's door is (world), for the map and the waypoint (a city flat: its street door).
    function doorWorld(id) {
      const h = byId.get(id), F = frames.get(id);if (!F) return null;
      if (isCity(h)) {const p = xf(F.hall.matrix, 1.1, .4);return {x: p.x, z: p.z, y: F.hall.y};}
      const p = xf(F.matrix, h.side < 0 ? -1.2 : 1.405, 5.8);return {x: p.x, z: p.z, y: F.y};
    }
    // Stand just inside the door (a city flat: by its way out), facing into the flat.
    function hallSpot(id) {
      const h = byId.get(id), F = frames.get(id);if (!F) return null;
      if (isCity(h)) {const P = plans.get(id), v = mid(P.entry.v0, P.entry.v1), w = xf(F.matrix, .55, v);return {x: w.x, z: w.z, y: F.y, yaw: yawTo(F, 0, v, 1, v)};}
      const p = toTower(h, .9, 6.3), w = xf(F.matrix, p.x, p.z);return {x: w.x, z: w.z, y: F.y};
    }
    // A city flat's entrance hall: in front of the lift, facing the street door.
    function streetSpot(id) {const F = frames.get(id);if (!F || !F.hall) return null;const H = F.hall, w = xf(H.matrix, 1.2, -2.2);return {x: w.x, z: w.z, y: H.y, yaw: Math.atan2(-(xf(H.matrix, 1.2, 0).x - w.x), -(xf(H.matrix, 1.2, 0).z - w.z))};}
    // The flat's beds (issue #185, game-beds.js): id 'flat:<flat id>:<n>', the four corners (world) and the floor height.
    function bedsOf(id) {
      const h = byId.get(id), F = h && frames.get(id);if (!F) return [];
      return plans.get(id).furniture.filter(f => f.name === 'bed').map((f, k) => ({id: `flat:${id}:${k + 1}`, name: `your bed in ${address(h)}`, y: F.y,
        pts: [[f.u0, f.v0], [f.u1, f.v0], [f.u1, f.v1], [f.u0, f.v1]].map(([u, v]) => {const p = toTower(h, u, v), w = xf(F.matrix, p.x, p.z);return [w.x, w.z];})}));
    }
    // The flat's wardrobe (issue #197): the same shape as a bed's record, for the wardrobe prompt in game-wardrobe.js.
    function wardrobesOf(id) {
      const h = byId.get(id), F = h && frames.get(id);if (!F) return [];
      return plans.get(id).furniture.filter(f => f.name === 'wardrobe').map((f, k) => ({id: `wardrobe:${id}:${k + 1}`, name: address(h), y: F.y,
        pts: [[f.u0, f.v0], [f.u1, f.v0], [f.u1, f.v1], [f.u0, f.v1]].map(([u, v]) => {const p = toTower(h, u, v), w = xf(F.matrix, p.x, p.z);return [w.x, w.z];})}));
    }
    root.updateMatrixWorld(true);
    return {bedsOf, wardrobesOf, group: root, hitboxes, floors, obstacles, doors: streetDoorList, voids: i => voidList[i], cityVoids: id => cityVoidMap.get(id) || null, byId, plans, inside, lampAt, tick, setRegistry,
      get registry() {return reg;}, doorOf: id => doors.get(id), doorWorld, hallSpot, streetSpot, built, city: cityList, frames, halls};
  }
  return {plan, pieces, solids, toTower, levelY, cityFloor, label, address, describe, floorName, money, status, canBuy, refund, forSale, prepare, create,
    XL, XA, STOREY, TOP, DOOR, DOOR_H, CEIL, LIN, SELL_BACK, CITY_STOREY, CITY_FLOOR0, HALL_W, HALL_H, PIECES, EXTRAS, STYLES};
});

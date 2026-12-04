/* A garage for the vehicles you own (issue #259, idea 42): a real row of eight lock-up garages ("garasjer") off Trondheimsveien,
 * 300 m east of Haarklous plass, on the service road between Torshov and Sinsen. OpenStreetMap way 110464737 (building=garages,
 * 24.3 × 6.8 m), read from assets/osm/torshov-osm.json (tests/garage.test.cjs checks the corners against it). The doors face
 * the 6 m lane towards the garage block across it (way 110464714), the way you drive in from the service road.
 *
 * Pure (Node-tested in tests/garage.test.cjs):
 *   ROW {osm, ring (local x east, s south, metres from Haarklous plass), n (boxes), H (height)}; frame() -> {o, u, n, L, D, at(a, b)}
 *     a along the door wall (0 … L), b out of the building (b < 0 inside, b > 0 the lane);
 *   boxRect(k) [a0, a1] of box k, spot(k) where a vehicle stands in it {a, b, yaw: the nose to the lane}, lane(k) the place in front;
 *   solids(owned, open) the walls, roof and closed doors as rectangles in (a, b) with heights;
 *   canKeep(v) -> '' or why not (cars, vans, SUVs, taxis, pickups, motorcycles, mopeds, bicycles; not lorries, police, rental,
 *     job, site or transit vehicles, aircraft); typeOf(v) the parked fleet's model type for the stand-in model in the box;
 *   BOX_KR the price of a box (once); load / save / merge 'haarklous-garage-v1' = {v: 1, own: [box numbers], cars: [{box, i
 *     (vehicle number), type, col (0xrrggbb), name, tune: [CarTuning numbers]}]}; freeBox(save), carIn(save, box).
 *   pickVehicle(vehicles, rec, busy(i), far(v)) -> the vehicle number to take out: the one you stored, or (if somebody uses it) a
 *     free vehicle of the same type that nobody is near. Old vehicle numbers never change: the garage adds no vehicles.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Garage = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-garage-v1', BOX_KR = 1200;
  // The row: ring[0] → ring[1] is the door wall (the lane side), ring[1] → ring[2] the depth.
  const ROW = {osm: 110464737, name: 'Garasjene ved Trondheimsveien', ring: [[301.16, 58.64], [319.46, 42.61], [315.01, 37.54], [296.71, 53.57]], n: 8, H: 2.55, wall: .2};
  function frame(row = ROW) {
    const [p0, p1, p2] = row.ring, L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), u = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
    // n: out of the building (away from ring[2]).
    let n = [-u[1], u[0]];if ((p2[0] - p0[0]) * n[0] + (p2[1] - p0[1]) * n[1] > 0) n = [-n[0], -n[1]];
    const D = Math.abs((p2[0] - p1[0]) * n[0] + (p2[1] - p1[1]) * n[1]);
    return {o: p0, u, n, L, D, at: (a, b) => [p0[0] + u[0] * a + n[0] * b, p0[1] + u[1] * a + n[1] * b]};
  }
  const F = frame();
  const boxW = (row = ROW) => frame(row).L / row.n;
  const boxRect = k => {const w = boxW();return [k * w, (k + 1) * w];};
  // A vehicle in box k stands in its middle, 0.4 m in from the door, its nose to the lane (it drives out forwards).
  const spot = k => {const [a0, a1] = boxRect(k);return {a: (a0 + a1) / 2, b: -F.D / 2 + .25};};
  const lane = k => {const [a0, a1] = boxRect(k);return {a: (a0 + a1) / 2, b: 2.8};};
  const DOOR = {h: 2.15, side: .3};// the door opening: 2.15 m high, 0.3 m of wall each side (a 2.4 m wide opening)
  // The solid parts in the row's frame: [a0, a1, b0, b1, y0, y1] (y from the floor). Closed doors are solid; open ones are not.
  function solids(open = () => false) {
    const t = ROW.wall, L = F.L, D = F.D, w = boxW(), out = [];
    // (the parts only meet, never overlap: drawn as they are, overlapping boxes would flicker)
    out.push([0, L, -D, -D + t, 0, ROW.H], [0, t, -D + t, -t, 0, ROW.H], [L - t, L, -D + t, -t, 0, ROW.H]);// back wall, the two ends
    for (let k = 1; k < ROW.n; k++) out.push([k * w - t / 2, k * w + t / 2, -D + t, -t, 0, ROW.H]);// the walls between the boxes
    for (let k = 0; k < ROW.n; k++) {
      const [a0, a1] = boxRect(k);out.push([a0, a0 + DOOR.side, -t, 0, 0, DOOR.h], [a1 - DOOR.side, a1, -t, 0, 0, DOOR.h], [a0, a1, -t, 0, DOOR.h, ROW.H]);
      if (!open(k)) out.push([a0 + DOOR.side, a1 - DOOR.side, -.12, -.04, 0, DOOR.h]);
    }
    out.push([0, L, -D, .3, ROW.H, ROW.H + .2]);// the roof (it reaches a little over the doors)
    return out;
  }
  // ---------- What can be kept ----------
  const CARS = new Set(['small', 'hatch', 'sedan', 'estate', 'suv', 'van', 'pickup', 'taxi', 'v70', 'motorcycle', 'moped', 'bicycle']);
  function typeOf(v) {
    if (!v) return null;if (v.type && CARS.has(v.type)) return v.type;
    if (v.kind === 'motorcycle') return 'motorcycle';if (v.kind === 'car' && !v.type) return 'hatch';
    return null;
  }
  function canKeep(v) {
    if (!v) return 'No vehicle';
    if (v.aircraft) return 'Aircraft do not fit in a garage';
    if (v.police) return 'A police car belongs to the police';
    if (v.rental) return 'A rented vehicle goes back to its dock';
    if (v.job || v.site || v.schoolOf || v.kind === 'bus' || v.kind === 'tram' || v.kind === 'excavator') return 'This vehicle is on a job – it cannot be kept';
    if (v.type === 'lorry' || v.kind === 'lorry') return 'A lorry is too tall for a garage';
    if (!typeOf(v)) return 'This vehicle cannot be kept in a garage';
    return '';
  }
  // ---------- The save ----------
  const intIn = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
  function load(text) {
    let o = null;try {o = JSON.parse(text);} catch {}o = o && typeof o === 'object' ? o : {};
    const own = [...new Set((Array.isArray(o.own) ? o.own : []).filter(k => intIn(k, 0, ROW.n - 1)))].sort((a, b) => a - b);
    const cars = [];
    for (const c of Array.isArray(o.cars) ? o.cars : []) {
      if (!c || !intIn(c.box, 0, ROW.n - 1) || !own.includes(c.box) || cars.some(x => x.box === c.box) || !intIn(c.i, 0, 1e7) || !CARS.has(c.type)) continue;
      cars.push({box: c.box, i: c.i, type: c.type, col: intIn(c.col, 0, 0xffffff) ? c.col : 0x888888, name: typeof c.name === 'string' ? c.name.slice(0, 60) : '', tune: Array.isArray(c.tune) ? c.tune.slice(0, 8).map(n => intIn(n, 0, 99) ? n : 0) : []});
    }
    return {own, cars};
  }
  const save = s => JSON.stringify({v: 1, own: s.own || [], cars: s.cars || []});
  // Two copies (this PC and the account): the one with more boxes, then more cars.
  const merge = (a, b) => {const A = load(a), B = load(b);return save(B.own.length > A.own.length || (B.own.length === A.own.length && B.cars.length > A.cars.length) ? B : A);};
  const carIn = (s, box) => s.cars.find(c => c.box === box) || null;
  const freeBox = s => s.own.find(k => !carIn(s, k)) ?? null;
  const nextToBuy = s => {for (let k = 0; k < ROW.n; k++) if (!s.own.includes(k)) return k;return null;};
  // Which vehicle number to take out: the stored one if nobody uses it, else one of the same type that is free and far from everybody.
  function pickVehicle(vehicles, rec, busy, far) {
    const v = vehicles[rec.i];if (v && typeOf(v) === rec.type && !busy(rec.i)) return rec.i;
    for (let i = 0; i < vehicles.length; i++) {const w = vehicles[i];if (w && typeOf(w) === rec.type && !canKeep(w) && !busy(i) && far(w)) return i;}
    return -1;
  }
  return {KEY, BOX_KR, ROW, DOOR, frame, boxW, boxRect, spot, lane, solids, typeOf, canKeep, load, save, merge, carIn, freeBox, nextToBuy, pickVehicle};
});

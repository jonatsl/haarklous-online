/* Driver jobs (issue #248, ideas 16–18): the pure part (Node-tested in tests/driving-jobs.test.cjs).
 * Bike courier (food delivery on a bicycle or a moped, tips for speed), the bus driver and the tram driver on Ruter's real lines
 * (the transit data of issue #111), and what the taxi needs more. The game part is game-driving-jobs.js.
 * DrivingJobs.{
 *   JOBS                       the board entries {id, icon, name, no, where, pay, text} (oddjobs.js shows them on the boards)
 *   courierTerms(m, ride)      a courier order over m metres (straight line) on a 'bicycle' | 'moped' -> {dist, limit, pay}
 *   courierTip(terms, s)       the customer's tip for a delivery that took s seconds: more the faster, none when late
 *   termini(N, inWorld)        the bus and tram stops where a line starts inside the map (the jobs' start places):
 *                              [{mode, name, x, s, dirs: [{dir, si}]}], grouped by place (within 80 m), sorted by name
 *   route(dir, si, count, opt) the shift's stops from stop si: {dir, mode, stops: [{si, k, d, name, plan, pole, last}], hold}
 *                              plan = the timetable's departure from that stop (s after the shift starts): the real line's
 *                              running times (TransitTimetable.profile) × slack, plus `hold` s at the first stop
 *   stopPay(mode, diff)        pay for one stop left diff s after the timetable (+ late, - early) -> {kr, verdict, diff}
 *   tramStep(v, inp, dt)       speed along the track: R2 power, L2 brake (hard = emergency); v = {speed}
 *   busStep(v, inp, dt)        speed, steering and heading of the bus; v = {speed, steer, yaw}
 *   riders(seed, i, n)         how many get on and off at stop i of n -> {on, off}
 *   rng(seed)                  a small seeded random generator (0..1)
 * }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DrivingJobs = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // ---------- The board entries ----------
  const JOBS = [
    {id: 'courier', icon: '🚲', name: 'Bike courier', no: 'MATBUD', where: 'Cafés and restaurants round Torshov', pay: 'the order + tips for speed',
      text: 'Ride a bicycle or a moped (the parked ones are free to ride) from real cafés and restaurants to real street doors. Stop at the door: no need to get off. Fast riders get tips.'},
    {id: 'bus', icon: '🚌', name: 'Bus driver', no: 'BUSSJÅFØR', where: 'A bus terminus (Helsfyr, Jernbanetorget, Økern …)', pay: '30–50 kr a stop on time',
      text: 'Drive a real Ruter bus line stop by stop. Stop by the pole, open the doors (✕), let people on and off, close and go. Keep the timetable.'},
    {id: 'tram', icon: '🚋', name: 'Tram driver', no: 'TRIKKEFØRER', where: 'A tram terminus (Grefsen stasjon, Majorstuen, Lilleaker, Blindern)', pay: '30–55 kr a stop on time',
      text: 'Drive the blue SL18 on its rails: R2 power, L2 brake. Stop at the stops, open the doors (✕), ring the bell (△). Too early is as bad as too late.'}
  ];
  // ---------- Courier ----------
  // Speeds along the streets (m/s) and the time at the restaurant and the door; the streets are about 1.3 × the straight line.
  const RIDE = {bicycle: {v: 4.6, pay: 1}, moped: {v: 6.8, pay: .9}};
  function courierTerms(m, ride = 'bicycle') {
    const R = RIDE[ride] || RIDE.bicycle;
    return {dist: m, ride: RIDE[ride] ? ride : 'bicycle', limit: Math.round(40 + m * 1.3 / R.v), pay: Math.round((40 + m * .06) * R.pay)};
  }
  // The tip: 45 % of the pay when it took at most half the time, falling to nothing at the limit; late: none.
  function courierTip(terms, s) {
    if (!(s >= 0) || s > terms.limit) return 0;
    const f = clamp((terms.limit - s) / (terms.limit * .5), 0, 1);
    return Math.round(terms.pay * .45 * f);
  }
  // ---------- Bus and tram lines from the transit data ----------
  // A start place: the first stop of a line that starts inside the map (not at the map's edge) and has at least 3 stops on it.
  function termini(N, inWorld = () => true) {
    const out = [];
    for (const dir of N.dirs) {
      const mode = dir.line.mode;if ((mode !== 'bus' && mode !== 'tram') || dir.line.night || dir.edge[0]) continue;
      const s0 = dir.stops[0];if (!s0 || !s0.place || !inWorld(dir.X[s0.k], dir.S[s0.k])) continue;
      if (dir.stops.filter(s => s.place).length < 3) continue;
      const x = dir.X[s0.k], s = dir.S[s0.k];
      let t = out.find(q => q.mode === mode && Math.hypot(q.x - x, q.s - s) < 80);
      if (!t) {t = {mode, name: s0.name.replace(/ \(.*\)$/, ''), x, s, dirs: []};out.push(t);}
      t.dirs.push({dir, si: 0});
    }
    for (const t of out) t.dirs.sort((a, b) => String(a.dir.line.ref).localeCompare(String(b.dir.line.ref), 'en', {numeric: true}) || a.dir.i - b.dir.i);
    return out.sort((a, b) => a.mode.localeCompare(b.mode) || a.name.localeCompare(b.name));
  }
  // The shift: `count` stops after the first (only stops inside the map; it ends earlier where the line leaves the map).
  function route(dir, si = 0, count = 7, {slack = 1.12, hold = 30} = {}) {
    const mode = dir.line.mode, out = [], TD = dir.TD, base = TD[dir.stops[si].k];
    for (let i = si; i < dir.stops.length && out.length <= count; i++) {
      const st = dir.stops[i];if (!st.place) break;
      out.push({si: i, k: st.k, d: st.d, name: st.name, pole: st.pole, plan: Math.round(hold + (TD[st.k] - base) * slack), last: false});
    }
    if (out.length) out[out.length - 1].last = true;
    return {dir, mode, stops: out, hold};
  }
  // One stop's pay. Inside the window: full pay. Late: it falls off slowly; early (leaving before the time): faster, since
  // people miss the bus. Never under a quarter.
  const PAY = {bus: {base: 30, bonus: 20, win: 30, late: 120, early: 45}, tram: {base: 30, bonus: 25, win: 15, late: 75, early: 30}};
  function stopPay(mode, diff) {
    const P = PAY[mode] || PAY.bus, a = Math.abs(diff);
    const verdict = a <= P.win ? 'on time' : diff < 0 ? 'early' : 'late';
    const f = a <= P.win ? 1 : clamp(1 - (a - P.win) / (diff < 0 ? P.early : P.late), .25, 1);
    return {kr: Math.round((P.base + P.bonus) * f), verdict, diff: Math.round(diff)};
  }
  // ---------- Driving ----------
  // The SL18: 50 km/h at most, about 1.1 m/s² up; the service brake 1.4 m/s², a hard pull on L2 is the emergency brake (2.8).
  const TRAM = {vmax: 13.9, acc: 1.15, brake: 1.4, emergency: 2.8, roll: .05, back: 1.4};
  function tramStep(v, inp, dt) {
    const thr = clamp(inp.throttle || 0, 0, 1), br = clamp(inp.brake || 0, 0, 1);let a;
    if (br > .05) a = -(br > .92 ? TRAM.emergency : TRAM.brake * br / .92) * Math.sign(v.speed || 0);
    else a = thr * TRAM.acc * clamp((TRAM.vmax - v.speed) / 2.5, 0, 1) - TRAM.roll * Math.sign(v.speed || 0);
    const before = v.speed;v.speed += a * dt;
    if (br > .05 && Math.sign(v.speed) !== Math.sign(before) && before !== 0) v.speed = 0;// the brake stops it, never backs it
    if (!thr && Math.abs(v.speed) < .05) v.speed = 0;
    v.speed = clamp(v.speed, -TRAM.back, TRAM.vmax);
    return v;
  }
  // A 12 m city bus: 60 km/h at most, about 1.3 m/s² up, 6 m/s² brakes, 2 m/s back; a 6 m wheelbase (it turns wider than a car).
  const BUS = {vmax: 16.7, acc: 1.35, brake: 6, back: 2.2, wb: 6, lock: .62, roll: .25};
  function busStep(v, inp, dt) {
    const thr = clamp(inp.throttle || 0, 0, 1), br = clamp(inp.brake || 0, 0, 1), sp = v.speed;let a;
    if (inp.doorBrake) a = -Math.sign(sp) * Math.min(Math.abs(sp) / Math.max(dt, 1e-3), BUS.brake);// the door brake holds it
    else if (br > .05 && sp > .3) a = -BUS.brake * br;
    else if (br > .05) a = -1.4 * br;// at a standstill L2 backs it
    else a = thr * BUS.acc * clamp((BUS.vmax - sp) / 4, 0, 1) - BUS.roll * Math.sign(sp) * (thr ? 0 : 1) - sp * .008;
    v.speed = clamp(sp + a * dt, -BUS.back, BUS.vmax);
    if (!thr && !br && Math.abs(v.speed) < .08) v.speed = 0;
    if (inp.doorBrake && Math.abs(v.speed) < .05) v.speed = 0;
    const steer = clamp(inp.steer || 0, -1, 1);
    v.steer = (v.steer || 0) + (steer * BUS.lock * Math.max(.4, 1 - Math.abs(v.speed) / 25) - (v.steer || 0)) * Math.min(1, dt * 4);
    v.yaw -= v.speed * Math.tan(v.steer) / BUS.wb * dt;
    return v;
  }
  // ---------- Passengers ----------
  function rng(seed) {let s = (Math.floor(seed) >>> 0) || 1;return () => {s ^= s << 13;s >>>= 0;s ^= s >> 17;s ^= s << 5;s >>>= 0;return s / 4294967296;};}
  function riders(seed, i, n) {
    const r = rng(seed * 977 + i * 131 + 7);r();
    if (i >= n - 1) return {on: 0, off: 1 + Math.floor(r() * 4)};// the last stop: everyone off
    const on = Math.floor(r() * (i === 0 ? 5 : 4)), off = i === 0 ? 0 : Math.floor(r() * 3);
    return {on, off};
  }
  return {JOBS, RIDE, courierTerms, courierTip, termini, route, PAY, stopPay, TRAM, tramStep, BUS, busStep, rng, riders};
});

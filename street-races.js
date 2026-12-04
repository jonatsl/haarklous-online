/* Street races with checkpoints and ghost times (issue #249, idea 23). Pure, Node-tested (tests/races.test.cjs).
 *
 *   decode(RACES) -> courses [{id, name, where, len, cps: [{x, s, yaw, w}], par: {gold, silver, bronze} (seconds)}]
 *   new Race(course, {now}) -> race; race.tick(t, pos) -> events ['cp' | 'finish'] when pos ({x, s}) passes the next gate.
 *     A gate is passed within its radius (gateR(w): half the street and 5 m more); the race is free between gates.
 *     race.split(i) the time at gate i; race.time(t) the clock; race.next the gate to drive to; race.done.
 *   Ghost (the best run, drawn beside you): new Rec(); rec.add(t, x, y, z, yaw) every frame (kept every STEP s);
 *     pack(rec) -> string (delta-coded integers, about 12 kB for 3 minutes); unpack(text) -> ghost {t: Float32Array, p: ...};
 *     ghostAt(ghost, t, out) -> {x, y, z, yaw} (straight lines between samples; the yaw takes the short way round).
 *   Saved: load(text) / save(state) for 'haarklous-races-v1' = {v: 1, best: {id: centiseconds}, runs: {id: n}, veh: {id: name}}
 *     (in the account progress) and the ghosts apart in 'haarklous-race-ghosts-v1' = {id: packed} (this browser only: too big
 *     for the account). medal(course, seconds) -> 'gold' | 'silver' | 'bronze' | ''; pay(course, seconds, best) -> kr.
 *   Lobby: lobbyBest(states, courses) -> {id: {cs, name}} from the others' st.rb = [centiseconds per course] (0 = none).
 *   fmt(seconds) -> '1:23.45'.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StreetRaces = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-races-v1', GHOST_KEY = 'haarklous-race-ghosts-v1', STEP = .1;
  const gateR = w => Math.max(9, w / 2 + 5);
  // Par times: the straight line from gate to gate is about 3/4 of the way the streets go (a climb gives its road length);
  // gold is 15 m/s (54 km/h) along it.
  const PAR = {gold: 15, silver: 11.5, bronze: 8.5};
  function decode(D) {
    return (D && D.courses || []).map(c => {
      const cps = [];for (let i = 0; i + 3 < c.cps.length; i += 4) cps.push({x: c.cps[i], s: c.cps[i + 1], yaw: c.cps[i + 2], w: c.cps[i + 3]});
      let L = 0;for (let i = 1; i < cps.length; i++) L += Math.hypot(cps[i].x - cps[i - 1].x, cps[i].s - cps[i - 1].s);
      const way = c.climb ? c.len : L * 1.3, par = {};for (const k of Object.keys(PAR)) par[k] = Math.round(way / PAR[k]);
      return {id: c.id, name: c.name, where: c.where, len: c.len, cps, par, loop: Math.hypot(cps[0].x - cps[cps.length - 1].x, cps[0].s - cps[cps.length - 1].s) < 1};
    });
  }
  const fmt = sec => {if (!Number.isFinite(sec)) return '–';const m = Math.floor(sec / 60), s = sec - m * 60;return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;};
  class Race {
    constructor(course, {now = 0} = {}) {this.course = course;this.t0 = now;this.next = 1;this.splits = [0];this.done = false;this.end = null;}
    time(t) {return (this.done ? this.end : t) - this.t0;}
    split(i) {return this.splits[i];}
    get gate() {return this.course.cps[this.next] || null;}
    // pos: where the vehicle is now ({x, s} local); a gate counts within its radius.
    tick(t, pos) {
      const ev = [];if (this.done) return ev;const g = this.gate;
      if (g && Math.hypot(pos.x - g.x, pos.s - g.s) < gateR(g.w)) {
        this.splits[this.next] = t - this.t0;
        if (this.next === this.course.cps.length - 1) {this.done = true;this.end = t;ev.push('finish');}
        else {this.next++;ev.push('cp');}
      }
      return ev;
    }
  }
  // ---------- Ghosts ----------
  class Rec {
    constructor() {this.t = [];this.v = [];this.last = -Infinity;}
    add(t, x, y, z, yaw) {if (t - this.last < STEP - 1e-6) return false;this.last = t;this.t.push(t);this.v.push(x, y, z, yaw);return true;}
    get length() {return this.t.length;}
  }
  // Integers: t in centiseconds, x / y / z in decimetres, yaw in centiradians (wrapped to the last one), each as a difference
  // from the one before, written in base 36 and joined by ',' (a sample is 5 numbers; mostly 1–2 characters each).
  function pack(rec) {
    const out = [];let pt = 0, px = 0, py = 0, pz = 0, pw = 0;
    for (let i = 0; i < rec.t.length; i++) {
      const t = Math.round(rec.t[i] * 100), x = Math.round(rec.v[i * 4] * 10), y = Math.round(rec.v[i * 4 + 1] * 10), z = Math.round(rec.v[i * 4 + 2] * 10);
      let w = Math.round(rec.v[i * 4 + 3] * 100);while (w - pw > 314) w -= 628;while (w - pw < -314) w += 628;
      out.push((t - pt).toString(36), (x - px).toString(36), (y - py).toString(36), (z - pz).toString(36), (w - pw).toString(36));
      pt = t;px = x;py = y;pz = z;pw = w;
    }
    return out.join(',');
  }
  function unpack(text) {
    if (typeof text !== 'string' || !text) return null;
    const a = text.split(','), n = Math.floor(a.length / 5);if (!n) return null;
    const t = new Float32Array(n), p = new Float32Array(n * 4);let pt = 0, px = 0, py = 0, pz = 0, pw = 0;
    for (let i = 0; i < n; i++) {
      const d = k => parseInt(a[i * 5 + k], 36);const v = [d(0), d(1), d(2), d(3), d(4)];if (v.some(x => !Number.isFinite(x))) return null;
      pt += v[0];px += v[1];py += v[2];pz += v[3];pw += v[4];t[i] = pt / 100;p[i * 4] = px / 10;p[i * 4 + 1] = py / 10;p[i * 4 + 2] = pz / 10;p[i * 4 + 3] = pw / 100;
    }
    return {t, p, n, end: t[n - 1]};
  }
  function ghostAt(g, t, out = {}) {
    if (!g || !g.n) return null;let lo = 0, hi = g.n - 1;
    if (t <= g.t[0]) hi = 0;else if (t >= g.t[hi]) lo = hi;else while (hi - lo > 1) {const m = (lo + hi) >> 1;if (g.t[m] <= t) lo = m;else hi = m;}
    const k = hi === lo ? 0 : (t - g.t[lo]) / (g.t[hi] - g.t[lo]), P = g.p, a = lo * 4, b = hi * 4;
    out.x = P[a] + (P[b] - P[a]) * k;out.y = P[a + 1] + (P[b + 1] - P[a + 1]) * k;out.z = P[a + 2] + (P[b + 2] - P[a + 2]) * k;out.yaw = P[a + 3] + (P[b + 3] - P[a + 3]) * k;
    return out;
  }
  // ---------- Saved ----------
  function load(text) {
    let o = null;try {o = JSON.parse(text);} catch {}
    o = o && typeof o === 'object' ? o : {};const num = v => Number.isFinite(+v) && +v > 0 ? Math.round(+v) : 0, map = (m, f) => {const r = {};if (m && typeof m === 'object') for (const [k, v] of Object.entries(m)) {const x = f(v);if (x) r[k] = x;}return r;};
    return {best: map(o.best, num), runs: map(o.runs, num), veh: map(o.veh, v => typeof v === 'string' ? v.slice(0, 40) : '')};
  }
  const save = s => JSON.stringify({v: 1, best: s.best, runs: s.runs, veh: s.veh});
  // Two copies (this PC and the account) join: the better best time (with its vehicle), the larger run count.
  function merge(a, b) {
    const A = load(a), B = load(b), out = {best: {}, runs: {}, veh: {}};
    for (const k of new Set([...Object.keys(A.best), ...Object.keys(B.best)])) {const x = A.best[k] || Infinity, y = B.best[k] || Infinity, w = x <= y ? A : B;out.best[k] = Math.min(x, y);if (w.veh[k]) out.veh[k] = w.veh[k];}
    for (const k of new Set([...Object.keys(A.runs), ...Object.keys(B.runs)])) out.runs[k] = Math.max(A.runs[k] || 0, B.runs[k] || 0);
    return save(out);
  }
  const medal = (c, sec) => sec <= c.par.gold ? 'gold' : sec <= c.par.silver ? 'silver' : sec <= c.par.bronze ? 'bronze' : '';
  // Pay: a medal pays (gold 150, silver 80, bronze 40 kr); a new best time 25 kr more. Only a finished run pays.
  function pay(c, sec, best) {const m = medal(c, sec);return (m === 'gold' ? 150 : m === 'silver' ? 80 : m === 'bronze' ? 40 : 10) + (!best || sec * 100 < best ? 25 : 0);}
  // The others' best times in this lobby (their st.rb), per course: the best one and whose it is.
  function lobbyBest(list, courses) {
    const out = {};
    for (const r of list || []) {
      const rb = r && r.st && Array.isArray(r.st.rb) ? r.st.rb : null;if (!rb) continue;
      courses.forEach((c, i) => {const cs = Math.round(+rb[i]);if (Number.isFinite(cs) && cs > 0 && (!out[c.id] || cs < out[c.id].cs)) out[c.id] = {cs, name: String(r.name || 'Player').slice(0, 24)};});
    }
    return out;
  }
  return {KEY, GHOST_KEY, STEP, PAR, gateR, decode, fmt, Race, Rec, pack, unpack, ghostAt, load, save, merge, medal, pay, lobbyBest};
});

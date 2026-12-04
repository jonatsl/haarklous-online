/* Strength and stamina (issue #260, idea 45: "a gym with strength and stamina that change how you run and climb").
 * Two numbers from 0 to 1 that grow slowly when you train in a gym (game-gym.js: treadmill, squats with a barbell, rowing) and fall back a
 * little when you do not. They help a LITTLE and never make anyone slower than an untrained player (who plays as before):
 *   run:    while you run you get up to +7 % speed (stamina) for a sprint time of 6 + 34 × stamina seconds; then the extra fades
 *           and you run at the normal 6 m/s; it fills again while you are not running.
 *   climb:  the climbing walls pump you up to 20 % slower (strength and stamina), and the body follows the holds a bit faster.
 *   carry:  a box (odd jobs) slows you down up to half as much (strength).
 * Pure (Node-tested in tests/fitness.test.cjs):
 *   KEY, newState(), load(text, now) (with the falling back applied), save(state), train(state, kind, score, now) -> {str, sta}
 *   (the gains), effects(state) -> {runBonus, sprintS, pump, follow, carry(slow)}, Sprint (the sprint time while running),
 *   merge(a, b) (account progress: the higher of each), show(v) -> 0..100.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameFitness = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-fitness-v1';
  const DAY = 864e5, GRACE = 3, LOSS = .015, FLOOR = .7, CAP = .12;// days before you lose any, the share lost a day, kept of the best, most gained a day
  // What each machine trains, at most per session (a perfect one, untrained). The gain shrinks as you get fitter.
  const MACHINES = {
    tread: {name: 'Treadmill', sta: .05, str: 0, what: 'stamina'},
    squat: {name: 'Squat rack', sta: 0, str: .05, what: 'strength'},
    row: {name: 'Rowing machine', sta: .032, str: .025, what: 'stamina and strength'}
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = v => Number.isFinite(+v) ? +v : 0;
  const dayOf = now => new Date(now).toISOString().slice(0, 10);
  const newState = () => ({v: 1, str: 0, sta: 0, peak: {str: 0, sta: 0}, last: 0, day: '', today: {str: 0, sta: 0}, sessions: 0, best: {}, pass: ''});// pass: the day of your day pass
  // Falling back: after GRACE days without training, LOSS of the value a day, never below FLOOR of the best you had.
  function decay(s, now) {
    if (!s.last || !(now > s.last)) return s;
    const idle = (now - s.last) / DAY - GRACE;if (idle <= 0) return s;
    for (const k of ['str', 'sta']) s[k] = Math.max(s.peak[k] * FLOOR, s[k] * Math.pow(1 - LOSS, idle));
    s.last = now - GRACE * DAY;// counted up to now
    return s;
  }
  function load(text, now = Date.now()) {
    let o = null;try {o = typeof text === 'string' ? JSON.parse(text) : text;} catch {o = null;}
    const s = newState();if (!o || typeof o !== 'object') return s;
    s.str = clamp(num(o.str), 0, 1);s.sta = clamp(num(o.sta), 0, 1);
    s.peak = {str: clamp(Math.max(num(o.peak && o.peak.str), s.str), 0, 1), sta: clamp(Math.max(num(o.peak && o.peak.sta), s.sta), 0, 1)};
    s.last = Math.max(0, num(o.last));s.day = typeof o.day === 'string' ? o.day : '';s.today = {str: clamp(num(o.today && o.today.str), 0, 1), sta: clamp(num(o.today && o.today.sta), 0, 1)};
    s.sessions = Math.max(0, Math.floor(num(o.sessions)));s.pass = typeof o.pass === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.pass) ? o.pass : '';
    s.best = {};if (o.best && typeof o.best === 'object') for (const k of Object.keys(MACHINES)) if (Number.isFinite(+o.best[k])) s.best[k] = clamp(+o.best[k], 0, 1);
    return decay(s, now);
  }
  const save = s => JSON.stringify({v: 1, str: +s.str.toFixed(4), sta: +s.sta.toFixed(4), peak: {str: +s.peak.str.toFixed(4), sta: +s.peak.sta.toFixed(4)}, last: s.last, day: s.day, today: s.today, sessions: s.sessions, best: s.best, pass: s.pass || ''});
  // A finished session on a machine with a score 0..1: the gains (also written into the state).
  function train(s, kind, score, now = Date.now()) {
    const M = MACHINES[kind];if (!M) return {str: 0, sta: 0};
    decay(s, now);
    const d = dayOf(now);if (s.day !== d) {s.day = d;s.today = {str: 0, sta: 0};}
    score = clamp(num(score), 0, 1);const gain = {str: 0, sta: 0};
    for (const k of ['str', 'sta']) {
      if (!M[k]) continue;
      let g = M[k] * (.25 + .75 * score) * Math.pow(1 - s[k], 1.3);
      g = Math.max(0, Math.min(g, CAP - s.today[k]));// a day's training has a limit: come back tomorrow
      s[k] = clamp(s[k] + g, 0, 1);s.today[k] += g;s.peak[k] = Math.max(s.peak[k], s[k]);gain[k] = g;
    }
    s.last = now;s.sessions++;s.best[kind] = Math.max(s.best[kind] || 0, score);
    return gain;
  }
  // The effects. Untrained (0, 0): runBonus 0, pump 1, follow 1, carry(slow) = slow: exactly as before.
  function effects(s) {
    const str = clamp(num(s && s.str), 0, 1), sta = clamp(num(s && s.sta), 0, 1);
    return {runBonus: .07 * sta, sprintS: 6 + 34 * sta, pump: 1 - .2 * (.6 * str + .4 * sta), follow: 1 + .35 * str,
      carry: slow => slow >= 1 ? slow : 1 - (1 - slow) * (1 - .5 * str)};
  }
  // The sprint while you run: the extra speed lasts sprintS seconds of running, fades over 2 s, and fills again (1 s a second)
  // while you are not running. factor(running, dt, fx) -> the speed factor (>= 1).
  class Sprint {
    constructor() {this.used = 0;}
    factor(running, dt, fx) {
      if (!fx || !(fx.runBonus > 0)) {this.used = 0;return 1;}
      if (running) this.used += dt;else this.used = Math.max(0, this.used - dt);
      const left = fx.sprintS - this.used, k = clamp(left / 2 + 1, 0, 1);
      return 1 + fx.runBonus * (running ? k : 0);
    }
  }
  function merge(a, b) {
    const x = load(a), y = load(b), s = newState();
    s.str = Math.max(x.str, y.str);s.sta = Math.max(x.sta, y.sta);s.peak = {str: Math.max(x.peak.str, y.peak.str), sta: Math.max(x.peak.sta, y.peak.sta)};
    s.last = Math.max(x.last, y.last);const later = x.day >= y.day ? x : y;s.day = later.day;s.today = {...later.today};
    s.sessions = Math.max(x.sessions, y.sessions);s.pass = x.pass > y.pass ? x.pass : y.pass;for (const k of Object.keys(MACHINES)) {const v = Math.max(x.best[k] || 0, y.best[k] || 0);if (v) s.best[k] = v;}
    return save(s);
  }
  const show = v => Math.round(clamp(num(v), 0, 1) * 100);
  const PASS = 129;// kr, a day pass: every gym, the whole day
  const hasPass = (s, now = Date.now()) => s.pass === dayOf(now);
  return {KEY, PASS, hasPass, dayOf, MACHINES, DAY, GRACE, LOSS, FLOOR, CAP, newState, load, save, decay, train, effects, Sprint, merge, show};
});

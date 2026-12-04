/* A day in Oslo (issue #263, idea 50): the rules of the story chain, Node-tested in tests/story.test.cjs. The chapters are data
 * (story-data.js); game-story.js runs them in the game.
 *   Story.KEY, fresh(), load(text), merge(a, b)       the save: {v, offered, state 'new' | 'on' | 'paused' | 'off' | 'done', at (the
 *                                                     chapter id now), phase 'go' | 'do' | 'done', done [ids], sk [the
 *                                                     ids of those skipped], kr, snap {...}, t0}
 *   Story.seasonOf(cond, date)                       'spring' | 'summer' | 'autumn' | 'winter' from the Conditions (game-seasons.js)
 *   Story.has(needs, isThere(name))                  are the chapter's modules in this build ('A|B': either)
 *   Story.chapter(ch, {season, night, isThere})      the chapter with its alternative for the season / night / a module applied
 *   Story.live(chapters, isThere)                    the chapters that can be played in this build (in order)
 *   Story.nextAfter(chapters, id, save, isThere)     the next chapter not done yet after `id` (null: the end)
 *   Story.value(obj, path)                           'a.b' / 'a.*' (sum) / 'a.#' (length) of a saved object
 *   Story.snapshot(ch, read)                         the numbers the chapter's `grow` / `changed` / `mark` ways start from
 *   Story.check(ch, snap, read, t)                   is the chapter done? t = {stay: seconds there, hooks: {name: seconds}}
 *     read(key) -> the saved text of that localStorage key (null if none)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Story = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-story-v1', STATES = ['new', 'on', 'paused', 'off', 'done'];
  const fresh = () => ({v: 1, offered: 0, state: 'new', at: null, phase: 'go', done: [], sk: [], kr: 0, snap: {}, t0: 0});
  const ids = a => Array.isArray(a) ? [...new Set(a.filter(x => typeof x === 'string').map(x => x.slice(0, 24)))] : [];
  const J = t => {try {return JSON.parse(t);} catch (e) {return null;}};
  function load(text) {
    const o = typeof text === 'string' ? J(text) : text, s = fresh();if (!o || typeof o !== 'object') return s;
    s.offered = o.offered ? 1 : 0;s.state = STATES.includes(o.state) ? o.state : 'new';s.at = typeof o.at === 'string' ? o.at.slice(0, 24) : null;
    s.phase = o.phase === 'do' || o.phase === 'done' ? o.phase : 'go';s.done = ids(o.done);s.sk = ids(o.sk).filter(x => s.done.includes(x));
    s.kr = Number.isFinite(+o.kr) && +o.kr > 0 ? Math.floor(+o.kr) : 0;s.snap = o.snap && typeof o.snap === 'object' && !Array.isArray(o.snap) ? o.snap : {};s.t0 = +o.t0 || 0;
    return s;
  }
  // Two copies (two browsers, the account): every chapter either has done; the copy further along keeps its place and state.
  function merge(a, b) {
    const x = load(a), y = load(b), far = y.done.length > x.done.length || (y.done.length === x.done.length && y.t0 > x.t0) ? y : x;
    const done = [...new Set([...x.done, ...y.done])], sk = [...new Set([...x.sk, ...y.sk])].filter(k => !(x.done.includes(k) && !x.sk.includes(k)) && !(y.done.includes(k) && !y.sk.includes(k)));
    const out = {...far, offered: x.offered || y.offered ? 1 : 0, done, sk, kr: Math.max(x.kr, y.kr)};
    if (far.at && out.done.includes(far.at)) {out.at = null;out.phase = 'go';out.snap = {};}
    return out;
  }
  // The season of the Conditions: My choice's season, or the date's (Real conditions).
  function seasonOf(cond, date = new Date()) {
    if (cond && cond.mode === 'mine' && cond.season) return cond.season === 'christmas' ? 'winter' : cond.season === 'may17' ? 'spring' : cond.season;
    const m = date.getMonth() + 1;return m >= 6 && m <= 8 ? 'summer' : m >= 3 && m <= 5 ? 'spring' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
  }
  const has = (needs, isThere) => !needs || needs.every(n => String(n).split('|').some(k => isThere(k)));
  // The chapter as it is now: the season's alternative, then night / day, then a module's (when that module is in the build).
  function chapter(ch, {season = 'summer', night = false, isThere = () => true} = {}) {
    if (!ch) return null;let out = {...ch};const A = ch.alt || {};
    if (A[season]) out = {...out, ...A[season]};
    if (night && A.night) out = {...out, ...A.night};else if (!night && A.day) out = {...out, ...A.day};
    for (const k of Object.keys(A)) if (k.startsWith('module:') && isThere(k.slice(7))) out = {...out, ...A[k]};
    delete out.alt;return out;
  }
  const live = (chapters, isThere, opt = {}) => chapters.filter(ch => has(chapter(ch, {...opt, isThere}).needs, isThere));
  function nextAfter(chapters, id, save, isThere, opt = {}) {
    let i = id === null || id === undefined ? 0 : chapters.findIndex(c => c.id === id) + 1;if (i < 0) i = 0;
    for (; i < chapters.length; i++) {const c = chapter(chapters[i], {...opt, isThere});if (has(c.needs, isThere) && !save.done.includes(c.id)) return c;}
    // wrapped: anything left earlier (a chapter skipped while its module was missing, or done out of order)
    for (let k = 0; k < chapters.length; k++) {const c = chapter(chapters[k], {...opt, isThere});if (has(c.needs, isThere) && !save.done.includes(c.id)) return c;}
    return null;
  }
  function value(o, path) {
    let v = o;for (const p of String(path).split('.')) {
      if (v === null || v === undefined) return 0;
      if (p === '*') {v = typeof v === 'object' ? Object.values(v).reduce((a, b) => a + (Number.isFinite(+b) ? +b : 0), 0) : 0;continue;}
      if (p === '#') {v = Array.isArray(v) ? v.length : typeof v === 'object' ? Object.keys(v).length : 0;continue;}
      v = typeof v === 'object' ? v[p] : undefined;
    }
    return Number.isFinite(+v) ? +v : 0;
  }
  const marksOf = read => {const r = J(read('haarklous-records-v1')) || {};return r.marks && typeof r.marks === 'object' ? r.marks : {};};
  function snapshot(ch, read) {
    const s = {};
    for (const d of ch.done || []) {
      if (d.grow) s['g:' + d.grow[0] + ':' + d.grow[1]] = value(J(read(d.grow[0])) || {}, d.grow[1]);
      if (d.changed) s['c:' + d.changed] = read(d.changed) || '';
      if (d.mark) s['m:' + d.mark] = marksOf(read)[d.mark] ? 1 : 0;
    }
    return s;
  }
  // Done? Any one way is enough. A mark set before the chapter started does not count (then its `stay` way is the way).
  function check(ch, snap, read, t = {}) {
    for (const d of ch.done || []) {
      if (d.stay && (t.stay || 0) >= d.stay) return true;
      if (d.hook && ((t.hooks || {})[d.hook] || 0) >= (d.s || 1)) return true;
      if (d.grow) {const k = 'g:' + d.grow[0] + ':' + d.grow[1], now = value(J(read(d.grow[0])) || {}, d.grow[1]);if (now >= (snap[k] ?? now + 1) + (d.grow[2] || 1)) return true;}
      if (d.changed) {const k = 'c:' + d.changed, now = read(d.changed) || '';if (k in snap && now !== snap[k]) return true;}
      if (d.mark) {const k = 'm:' + d.mark;if (snap[k] === 0 && marksOf(read)[d.mark]) return true;}
    }
    return false;
  }
  return {KEY, STATES, fresh, load, merge, seasonOf, has, chapter, live, nextAfter, value, snapshot, check};
});

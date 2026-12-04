/* Geocaching (issue #263, idea 20): the pure rules, Node-tested in tests/caches.test.cjs.
 * The caches themselves are data (caches-data.js, window.CACHES, made by tools/make-caches.cjs from the map data).
 *   Geocache.decode(data) -> [{i, id, name, hint, x, s, yaw, kind 0 tree | 1 wall | 2 stones, D 1-5, prize kr}]
 *   Geocache.zone(c) -> {x, s, r}: the search circle the phone and the map show (the box is somewhere inside it; harder caches
 *     have a bigger circle and the box is further from its middle)
 *   Geocache.warmth(d) -> {level 0-5, word, colour}: the phone's warm / cold meter for a distance to the box (m)
 *   Geocache.KEY, fresh(), load(text), merge(a, b), sign(save, cache, ms) -> {ok, kr, badges}, badges(save, total), count(save)
 *   Geocache.day(ms) (Oslo date as a day number), dateText(day)
 *   Geocache.netPack(save, list) / netRead(text, n): the found caches as a short hex string of bits (st.sl.cf), so other players in
 *     the lobby can be shown in a cache's log ("also found by"); nothing is kept on the server.
 *   Geocache.finders(i, peers) -> names of the lobby players whose st.sl.cf has cache i
 *   Geocache.nearest(list, x, s, save, n) -> the n nearest caches not found yet, with their distance to the zone's middle
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Geocache = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-caches-v1', KINDS = ['tree', 'wall', 'stones'];
  const hash = s => {let h = 2166136261;for (let i = 0; i < s.length; i++) {h ^= s.charCodeAt(i);h = Math.imul(h, 16777619);}return h >>> 0;};
  function decode(data) {
    const out = [];if (!data || !Array.isArray(data.p)) return out;
    for (let i = 0; i * 6 < data.p.length; i++) {
      const p = data.p.slice(i * 6, i * 6 + 6);
      out.push({i, id: data.ids[i], name: data.names[i], hint: data.hints[i], x: p[0], s: p[1], yaw: p[2], kind: p[3], D: p[4], prize: p[5]});
    }
    return out;
  }
  // The search circle: radius 6 + 5 × difficulty (11-31 m); the box sits up to 60 % of the radius from its middle.
  function zone(c) {
    const r = 6 + 5 * c.D, h = hash(c.id), a = (h % 3600) / 3600 * 2 * Math.PI, d = r * .6 * (((h >>> 12) % 1000) / 1000);
    return {x: Math.round((c.x + Math.cos(a) * d) * 10) / 10, s: Math.round((c.s + Math.sin(a) * d) * 10) / 10, r};
  }
  const WORDS = [['Freezing', '#4fc3f7'], ['Cold', '#81d4fa'], ['Cool', '#b0bec5'], ['Warm', '#ffb74d'], ['Hot', '#ff7043'], ['Burning hot!', '#e53935']];
  function warmth(d) {
    const level = d > 150 ? 0 : d > 80 ? 1 : d > 40 ? 2 : d > 18 ? 3 : d > 6 ? 4 : 5;
    return {level, word: WORDS[level][0], colour: WORDS[level][1], k: Math.max(0, Math.min(1, 1 - d / 150))};
  }
  // ---------- Saves ----------
  const fresh = () => ({v: 1, f: {}, kr: 0});
  const num = v => Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0;
  function load(text) {
    let o = null;try {o = JSON.parse(text || 'null');} catch (e) {o = null;}
    const s = fresh();if (!o || typeof o !== 'object') return s;
    for (const [k, v] of Object.entries(o.f && typeof o.f === 'object' ? o.f : {})) if (/^[a-z0-9]{1,24}$/.test(k) && num(v)) s.f[k] = num(v);
    s.kr = num(o.kr);return s;
  }
  // Two copies (two browsers, the account): every cache either has found, the earlier day; the larger prize total.
  function merge(a, b) {
    const x = typeof a === 'string' ? load(a) : load(JSON.stringify(a)), y = typeof b === 'string' ? load(b) : load(JSON.stringify(b)), out = fresh();
    for (const k of new Set([...Object.keys(x.f), ...Object.keys(y.f)])) out.f[k] = Math.min(x.f[k] || Infinity, y.f[k] || Infinity);
    out.kr = Math.max(x.kr, y.kr);return out;
  }
  const count = save => Object.keys(save.f).length;
  // The Oslo date (UTC + 1, or + 2 in summer: near enough for a log book) as a day number.
  const day = ms => {const d = new Date(ms), y = d.getUTCFullYear(), summer = d >= Date.UTC(y, 2, 31 - (new Date(Date.UTC(y, 2, 31)).getUTCDay()), 1) && d < Date.UTC(y, 9, 31 - (new Date(Date.UTC(y, 9, 31)).getUTCDay()), 1);return Math.floor((ms + (summer ? 2 : 1) * 3600e3) / 864e5);};
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dateText = n => {const d = new Date(n * 864e5);return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;};
  function badges(save, total) {const n = count(save), out = [];if (n >= 1) out.push('cache-1');if (n >= 10) out.push('cache-10');if (total && n >= total) out.push('cache-all');return out;}
  // Signing the log: the first time pays the prize (if the box has one).
  function sign(save, c, ms) {
    if (save.f[c.id]) return {ok: false, kr: 0, badges: []};
    save.f[c.id] = day(ms);const kr = c.prize || 0;save.kr += kr;return {ok: true, kr, badges: null};
  }
  // ---------- Online ----------
  function netPack(save, list) {
    let out = '';for (let i = 0; i < list.length; i += 4) {let v = 0;for (let b = 0; b < 4; b++) if (list[i + b] && save.f[list[i + b].id]) v |= 1 << b;out += v.toString(16);}
    return out.replace(/0+$/, '');
  }
  function netRead(text, n) {
    const set = new Set();if (typeof text !== 'string' || !/^[0-9a-f]{0,64}$/.test(text)) return set;
    for (let k = 0; k < text.length; k++) {const v = parseInt(text[k], 16);for (let b = 0; b < 4; b++) if (v & (1 << b) && k * 4 + b < n) set.add(k * 4 + b);}
    return set;
  }
  function finders(i, peers, n = 1e9) {
    const out = [];for (const r of peers || []) {const st = r && r.st, cf = st && st.sl && st.sl.cf;if (cf && netRead(cf, n).has(i)) out.push(r.name || 'a player');}
    return out;
  }
  function nearest(list, x, s, save, n = 10) {
    return list.filter(c => !save.f[c.id]).map(c => {const z = zone(c);return {c, z, d: Math.hypot(z.x - x, z.s - s)};}).sort((a, b) => a.d - b.d).slice(0, n);
  }
  return {KEY, KINDS, decode, zone, warmth, fresh, load, merge, count, day, dateText, badges, sign, netPack, netRead, finders, nearest, hash};
});

/* Street life (issue #258): the pure parts of the graffiti walls, busking on Karl Johan, the 17 May parade and house parties.
 * Node-tested in tests/street-life.test.cjs. The game parts are game-graffiti.js, game-busking.js, game-parade.js and game-party.js;
 * the places come from street-life-data.js (tools/make-street-life.cjs).
 *
 * Graffiti (strokes only: no pictures, no text tool):
 *   PALETTE (12 spray colours), WIDTHS (3 nozzle sizes, metres), MAX_PTS (points in one stroke; a long drag makes several)
 *   packStroke({c, w, p: [u, v, u, v, ...]}) -> 'cw' + 3 characters a point (u 0..1023 across the wall, v 0..255 up)
 *   unpackStroke(text) -> {c, w, p} | null (anything malformed is null: the server uses the same rules, cloud/src/graffiti-rules.js)
 *   addPoint(p, u, v, step) -> true when the point was far enough from the last one to be added
 * Busking (built on the street musician odd job: OddJobs.judge / OddJobs.coins are its timing and coin rules):
 *   TUNES (three old songs everyone knows), INSTRUMENTS, buskSong(tune, bpm) -> [{t, b, f, d, i}] (seconds, button, Hz, length)
 *   Passer: a person walking by who stops and listens; listen(grade, combo) -> kr they throw in the case (0 = not yet)
 * 17 May:
 *   isMay17(month, day), paradeOn(cond, oslo {month, day, hour}) -> bool (Real conditions: 17 May 09-19; My choice: '17 May')
 *   Route(points, hw) -> {length, at(d) -> {x, s, ux, us, nx, ns, hw}}
 *   GROUPS, paradeAt(seconds, length) -> [{g, kind, name, d}] (where each band / school is on the route: the same for everyone)
 *   groupLayout(kind) -> [{row, col, role}]   MARCH: the brass band's tune (bars of [melody, bass] notes); marchBar(i)
 * House parties:
 *   PARTY_TRACKS, DANCES, dancePose(kind, phase) / playPose(instrument, k) / sprayPose(u, v) / flagPose(t) -> joint angles
 *   freeRect(room, blocks, {min}) -> the biggest free rectangle of a room for the dance floor
 *   partyNet(p) / partyRead(a), guestOk(party, id)
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StreetLife = api;
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // looked up when first used: oddjobs.js may load after this file in the page
  let oj = null;const OJ_ = () => oj || (oj = root.OddJobs || (typeof require === 'function' ? (() => {try {return require('./oddjobs.js');} catch {return null;}})() : null));

  // ================================================== Graffiti ==================================================
  const PALETTE = ['#151515', '#f4f4f0', '#e53935', '#ff8f00', '#fdd835', '#76c043', '#00a383', '#1e88e5', '#3d3fb8', '#8e24aa', '#ec407a', '#7b4a2d', '#8f8b84'];// the last: the wall's own grey, to cover a piece
  const COLOUR_NAMES = ['black', 'white', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'indigo', 'purple', 'pink', 'brown', 'wall grey'];
  const WIDTHS = [.04, .09, .18, .5], WIDTH_NAMES = ['thin', 'medium', 'fat', 'roller'];// the roller: paint over a piece
  const ROLLER = 3, GREY = 12;
  const MAX_PTS = 64, U = 1024, V = 256;
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const IDX = {};for (let i = 0; i < 64; i++) IDX[B64[i]] = i;
  function packStroke({c, w, p}) {
    let s = B64[c | 0] + B64[w | 0];
    for (let i = 0; i + 1 < p.length && i < MAX_PTS * 2; i += 2) {const n = clamp(Math.round(p[i]), 0, U - 1) * V + clamp(Math.round(p[i + 1]), 0, V - 1);s += B64[n >> 12] + B64[(n >> 6) & 63] + B64[n & 63];}
    return s;
  }
  function unpackStroke(s) {
    if (typeof s !== 'string' || s.length < 5 || s.length > 2 + MAX_PTS * 3 || (s.length - 2) % 3) return null;
    const c = IDX[s[0]], w = IDX[s[1]];if (c === undefined || w === undefined || c >= PALETTE.length || w >= WIDTHS.length) return null;
    const p = [];
    for (let i = 2; i < s.length; i += 3) {const a = IDX[s[i]], b = IDX[s[i + 1]], d = IDX[s[i + 2]];if (a === undefined || b === undefined || d === undefined) return null;const n = (a << 12) | (b << 6) | d;p.push(Math.floor(n / V), n % V);}
    return {c, w, p};
  }
  // A new point only when the nozzle moved at least `step` (grid units) since the last one; a full stroke takes no more.
  function addPoint(p, u, v, step = 6) {
    if (p.length >= MAX_PTS * 2) return false;
    const n = p.length;if (n && Math.hypot(u - p[n - 2], (v - p[n - 1]) * 2) < step) return false;
    p.push(clamp(Math.round(u), 0, U - 1), clamp(Math.round(v), 0, V - 1));return true;
  }

  // ================================================== Busking ==================================================
  // Old songs (no one owns them): Bæ, bæ, lille lam (Twinkle), Fader Jakob (Frère Jacques), Ode to Joy (Beethoven). [midi, beats]
  const TUNES = {
    bae: {name: 'Bæ, bæ, lille lam', bpm: 100, notes: [[60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2], [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
      [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2], [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2],
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2], [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]]},
    jakob: {name: 'Fader Jakob', bpm: 104, notes: [[60, 1], [62, 1], [64, 1], [60, 1], [60, 1], [62, 1], [64, 1], [60, 1], [64, 1], [65, 1], [67, 2], [64, 1], [65, 1], [67, 2],
      [67, .5], [69, .5], [67, .5], [65, .5], [64, 1], [60, 1], [67, .5], [69, .5], [67, .5], [65, .5], [64, 1], [60, 1], [60, 1], [55, 1], [60, 2], [60, 1], [55, 1], [60, 2]]},
    ode: {name: 'Ode to Joy', bpm: 108, notes: [[64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, .5], [62, 2],
      [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, .5], [60, 2]]}
  };
  const TUNE_IDS = Object.keys(TUNES);
  const INSTRUMENTS = [{id: 'guitar', name: 'Guitar', icon: '🎸'}, {id: 'accordion', name: 'Accordion', icon: '🪗'}, {id: 'steelpan', name: 'Steel pan', icon: '🥁'}];
  const BTN = ['cross', 'circle', 'square', 'triangle'];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // The notes of a tune as button presses: low notes on ✕, higher ones on ○, □, △ (the pitch's rank among the tune's notes).
  function buskSong(id, {lead = 2, bpm, times = 1} = {}) {
    const T = TUNES[id] || TUNES.bae, beat = 60 / (bpm || T.bpm), pitches = [...new Set(T.notes.map(n => n[0]))].sort((a, b) => a - b);
    const btnOf = m => BTN[Math.min(3, Math.floor(pitches.indexOf(m) * 4 / pitches.length))];
    const out = [];let t = lead;
    for (let k = 0; k < times; k++) {T.notes.forEach(([m, b], i) => {out.push({t: Math.round(t * 1000) / 1000, b: btnOf(m), f: Math.round(hz(m) * 100) / 100, d: b * beat, i});t += b * beat;});t += beat;}
    return out;
  }
  const judge = off => OJ_() ? OJ_().judge(off) : Math.abs(off) <= .09 ? 'perfect' : Math.abs(off) <= .18 ? 'good' : 'miss';
  // Someone walking by on Karl Johan: they slow down when it sounds good, listen, and throw a coin (or a note) in the case.
  // listen(grade, combo) -> kr thrown now (0: not yet). A miss makes them lose interest; a long run of good notes makes them generous.
  class Passer {
    constructor(rnd = Math.random) {this.need = 4 + Math.floor(rnd() * 5);this.heard = 0;this.bored = 0;this.done = false;this.rnd = rnd;}
    listen(grade, combo) {
      if (this.done) return 0;
      if (grade === 'miss') {this.bored++;if (this.bored >= 4) this.done = true;return 0;}
      this.heard += grade === 'perfect' ? 1 : .6;if (this.heard < this.need) return 0;
      this.done = true;const r = this.rnd();
      return combo >= 24 ? (r < .3 ? 50 : 20) : combo >= 12 ? (r < .4 ? 20 : 10) : r < .5 ? 10 : 5;
    }
    get interest() {return this.done ? 0 : clamp(this.heard / this.need, 0, 1);}
  }

  // ================================================== 17 May ==================================================
  const isMay17 = (month, day) => month === 5 && day === 17;
  // cond: the Conditions (game-seasons.js); oslo: today's date and hour in Oslo.
  function paradeOn(cond, oslo) {
    if (!cond) return false;
    if (cond.mode === 'real') return !!oslo && isMay17(oslo.month, oslo.day) && oslo.hour >= 9 && oslo.hour < 19;
    return cond.season === 'may17';
  }
  // A walking way: points [x, s, ...] and the half widths; at(d) -> the point d metres along it with its direction and left normal.
  function Route(pts, hw = []) {
    const n = pts.length / 2, cum = new Float64Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    const length = cum[n - 1];
    function at(d) {
      d = clamp(d, 0, length);let lo = 1, hi = n - 1;while (lo < hi) {const m = (lo + hi) >> 1;if (cum[m] < d) lo = m + 1;else hi = m;}
      const i = lo, L = cum[i] - cum[i - 1] || 1, t = (d - cum[i - 1]) / L, ux = (pts[2 * i] - pts[2 * i - 2]) / L, us = (pts[2 * i + 1] - pts[2 * i - 1]) / L;
      return {x: pts[2 * i - 2] + (pts[2 * i] - pts[2 * i - 2]) * t, s: pts[2 * i - 1] + (pts[2 * i + 1] - pts[2 * i - 1]) * t, ux, us, nx: us, ns: -ux, hw: hw[i - 1] ?? 6};
    }
    return {length, at, cum};
  }
  // The parade: school bands and schools in turn (real Oslo schools near the route and round Torshov); each group is a block of rows.
  const GROUPS = [
    {kind: 'band', name: 'Oslo Sentrum skolekorps'}, {kind: 'school', name: 'Lakkegata skole'}, {kind: 'school', name: 'Sagene skole'},
    {kind: 'band', name: 'Torshov skolekorps'}, {kind: 'school', name: 'Torshov skole'}, {kind: 'school', name: 'Grünerløkka skole'},
    {kind: 'band', name: 'Uranienborg skolekorps'}, {kind: 'school', name: 'Uranienborg skole'}, {kind: 'school', name: 'Majorstuen skole'},
    {kind: 'band', name: 'Lilleborg skolekorps'}, {kind: 'school', name: 'Lilleborg skole'}, {kind: 'school', name: 'Kampen skole'}
  ];
  const SPEED = .95, ROW = 1.15, GAP = 9;// m/s; metres between rows and between groups
  // The rows of each kind: a band = a drum major, 4 rows of 4 musicians, a big drum row; a school = the banner, 6 rows of 4 children.
  function groupLayout(kind) {
    const out = [];
    if (kind === 'band') {
      out.push({row: 0, col: 0, role: 'major'});
      for (let r = 1; r <= 4; r++) for (let c = 0; c < 4; c++) out.push({row: r, col: c - 1.5, role: r <= 2 ? 'trumpet' : 'tuba'});
      for (let c = 0; c < 4; c++) out.push({row: 5, col: c - 1.5, role: c === 1 ? 'bigdrum' : 'drum'});
    } else {
      out.push({row: 0, col: -1.6, role: 'banner'}, {row: 0, col: 1.6, role: 'banner'});
      for (let r = 1; r <= 6; r++) for (let c = 0; c < 4; c++) out.push({row: r + .4, col: c - 1.5, role: 'child'});
    }
    return out;
  }
  const groupLen = kind => (kind === 'band' ? 5 : 6.4) * ROW;
  // Where each group is at time t (seconds on the lobby clock): the parade comes up the route without end, group after group.
  function paradeAt(t, length) {
    let total = 0;const offs = GROUPS.map(g => {const o = total;total += groupLen(g.kind) + GAP;return o;});
    const cycle = length + total + 30, head = ((t * SPEED) % cycle + cycle) % cycle, out = [];
    // head: how far the first group's front has come; the whole train repeats behind it every `cycle` metres.
    for (let k = -1; k <= 1; k++) GROUPS.forEach((g, i) => {const d = head - offs[i] + k * cycle;if (d > -groupLen(g.kind) && d < length + 1) out.push({g: i, kind: g.kind, name: g.name, d});});
    return out;
  }
  // The brass band's march: an own tune in C, 2/4, 16 bars; each bar = melody [midi, eighths] and the tuba's two beats.
  const MARCH = {bpm: 116, melody: [
    [[67, 1], [72, 1], [72, 1], [76, 1]], [[79, 2], [76, 1], [72, 1]], [[74, 1], [76, 1], [77, 1], [74, 1]], [[76, 2], [72, 2]],
    [[67, 1], [72, 1], [72, 1], [76, 1]], [[79, 2], [81, 1], [79, 1]], [[77, 1], [76, 1], [74, 1], [71, 1]], [[72, 3], [67, 1]],
    [[69, 1], [69, 1], [72, 1], [69, 1]], [[67, 2], [64, 1], [67, 1]], [[65, 1], [69, 1], [74, 1], [72, 1]], [[71, 2], [67, 2]],
    [[67, 1], [72, 1], [72, 1], [76, 1]], [[79, 2], [81, 1], [77, 1]], [[76, 1], [74, 1], [67, 1], [71, 1]], [[72, 4]]],
  bass: [[36, 43], [36, 43], [43, 38], [36, 43], [36, 43], [41, 36], [43, 38], [36, 43], [41, 36], [36, 43], [38, 45], [43, 38], [36, 43], [41, 36], [43, 38], [36, 36]]};
  // One bar of the march: notes [{t (beats from the bar's start), m, d (beats), v: 'tp' | 'hn' | 'tb' | 'sn' | 'bd'}].
  function marchBar(i) {
    const b = ((i % 16) + 16) % 16, out = [];let t = 0;
    for (const [m, e] of MARCH.melody[b]) {out.push({t, m, d: e / 2, v: 'tp'});out.push({t, m: m - (m % 12 === 0 || m % 12 === 7 ? 4 : 3), d: e / 2, v: 'hn'});t += e / 2;}
    MARCH.bass[b].forEach((m, k) => out.push({t: k, m, d: .9, v: 'tb'}));
    out.push({t: 0, v: 'bd', d: .2}, {t: 1, v: 'bd', d: .2}, {t: .5, v: 'sn', d: .1}, {t: 1.5, v: 'sn', d: .1});if (b % 4 === 3) out.push({t: 1.75, v: 'sn', d: .1});
    return out;
  }

  // ================================================== Poses ==================================================
  // Joint angles for game-avatars.js figures: arm = [sh.x, sh.y, sh.z, el.x] (L and R), legs [hip.x, kn.x], torso [x, y, z], drop (hips down, m).
  const DANCES = [{id: 'bounce', name: 'Bounce'}, {id: 'hands', name: 'Hands up'}, {id: 'twist', name: 'Twist'}, {id: 'robot', name: 'Robot'}];
  function dancePose(kind, ph) {
    const s = Math.sin(ph * Math.PI * 2), c = Math.cos(ph * Math.PI * 2), b = Math.abs(Math.sin(ph * Math.PI * 2));
    switch (kind) {
      case 'hands': return {L: [2.9 + .2 * s, 0, .35 + .2 * c, .25], R: [2.9 - .2 * s, 0, -.35 + .2 * c, .25], legL: [.15 * b, -.3 * b], legR: [.15 * b, -.3 * b], torso: [0, 0, .12 * s], drop: .05 * b, head: [.1 * b, 0]};
      case 'twist': return {L: [.9, 0, .5, 1.6], R: [.9, 0, -.5, 1.6], legL: [.25 * b, -.5 * b], legR: [.25 * b, -.5 * b], torso: [.1, .55 * s, 0], drop: .12 * b, hips: .45 * -s, head: [0, -.3 * s]};
      case 'robot': {const q = Math.round(s * 2) / 2;return {L: [1.55, 0, .05, 1.55 * (q > 0 ? 1 : .2)], R: [1.55, 0, -.05, 1.55 * (q < 0 ? 1 : .2)], legL: [0, 0], legR: [0, 0], torso: [0, .25 * q, 0], drop: 0, head: [0, -.6 * q]};}
      default: return {L: [.6 + .5 * s, 0, .15, 1.9], R: [.6 - .5 * s, 0, -.15, 1.9], legL: [.35 * b, -.7 * b], legR: [.35 * b, -.7 * b], torso: [-.1 * b, 0, 0], drop: .1 * b, head: [.15 * b, 0]};
    }
  }
  // Playing: the guitar (left hand on the neck, right hand strums), the accordion (both hands, the bellows in and out), the steel pan (sticks).
  function playPose(instrument, k) {
    const s = Math.sin(k * Math.PI * 2);
    if (instrument === 'accordion') return {L: [.75, 0, .35 + .18 * s, 1.75], R: [.75, 0, -.35 - .18 * s, 1.75], torso: [0, 0, 0]};
    if (instrument === 'steelpan') return {L: [.75 + .25 * Math.max(0, s), 0, .2, 1.3], R: [.75 + .25 * Math.max(0, -s), 0, -.2, 1.3], torso: [-.15, 0, 0]};
    return {L: [1.0, -.5, .45, 1.65], R: [.55 + .14 * s, .3, -.15, 1.55], torso: [0, .1, 0]};
  }
  // Spraying: the right arm up toward the nozzle's spot (u 0..1 across, v 0..1 up, seen from the painter standing 1.4 m back).
  const sprayPose = (u, v) => ({R: [1.1 + 1.2 * clamp(v, 0, 1), 0, -.55 * (u - .5) - .1, .15], L: [.25, 0, .15, .5], torso: [0, -.4 * (u - .5), 0]});
  // A flag held up and waved.
  const flagPose = t => ({R: [2.35 + .1 * Math.sin(t * 5), 0, -.25 + .2 * Math.sin(t * 2.5), .5]});

  // ================================================== House parties ==================================================
  const PARTY_TRACKS = [{id: 'lp3', name: 'Disco and soul'}, {id: 'lp2', name: 'Bossa nova'}, {id: 'lp1', name: 'Jazz'}, {id: 'lp4', name: 'Folk waltz'}, {id: 'main', name: 'Lo-fi (the game\'s own)'}];
  // The biggest free rectangle in a room [x0, z0, x1, z1] that keeps `gap` from every block [x0, z0, x1, z1] (furniture).
  // A 10 cm grid; -> [x0, z0, x1, z1] | null (null: no room of at least min × min).
  function freeRect(room, blocks, {min = .9, gap = .15, step = .1} = {}) {
    const [X0, Z0, X1, Z1] = room, nx = Math.max(0, Math.floor((X1 - X0) / step)), nz = Math.max(0, Math.floor((Z1 - Z0) / step));
    if (!nx || !nz) return null;
    const free = new Uint8Array(nx * nz);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = X0 + (i + .5) * step, z = Z0 + (j + .5) * step;let ok = x > X0 + gap && x < X1 - gap && z > Z0 + gap && z < Z1 - gap;
      if (ok) for (const b of blocks) if (x > b[0] - gap && x < b[2] + gap && z > b[1] - gap && z < b[3] + gap) {ok = false;break;}
      free[i * nz + j] = ok ? 1 : 0;
    }
    // the largest rectangle of ones (histogram method over columns), area first, then the squarer one
    const h = new Int32Array(nz);let best = null, bestA = 0;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) h[j] = free[i * nz + j] ? h[j] + 1 : 0;
      for (let j0 = 0; j0 < nz; j0++) {let w = Infinity;for (let j1 = j0; j1 < nz; j1++) {w = Math.min(w, h[j1]);if (!w) break;const a = w * (j1 - j0 + 1), sq = Math.min(w, j1 - j0 + 1);if (a > bestA + 1e-9 || (a === bestA && best && sq > best.sq)) {bestA = a;best = {i0: i - w + 1, i1: i, j0, j1, sq};}}}
    }
    if (!best) return null;
    const r = [X0 + best.i0 * step, Z0 + best.j0 * step, X0 + (best.i1 + 1) * step, Z0 + (best.j1 + 1) * step];
    return r[2] - r[0] >= min - 1e-9 && r[3] - r[1] >= min - 1e-9 ? r.map(v => Math.round(v * 100) / 100) : null;
  }
  // The party in the player state: [place ('17a' or a flat id), started (ms, lobby clock), track index, open (1: everyone in the lobby), ...guest ids]
  const partyNet = p => p ? [p.place, Math.round(p.t0), p.track | 0, p.open ? 1 : 0, ...(p.guests || []).slice(0, 11)] : null;
  function partyRead(a) {
    if (!Array.isArray(a) || typeof a[0] !== 'string' || a[0].length > 12 || !Number.isFinite(a[1])) return null;
    return {place: a[0], t0: a[1], track: clamp(a[2] | 0, 0, PARTY_TRACKS.length - 1), open: a[3] === 1, guests: a.slice(4, 15).filter(Number.isFinite)};
  }
  const guestOk = (p, id) => !!p && (p.open || p.guests.includes(id));

  return {PALETTE, COLOUR_NAMES, WIDTHS, WIDTH_NAMES, ROLLER, GREY, MAX_PTS, U, V, packStroke, unpackStroke, addPoint,
    TUNES, TUNE_IDS, INSTRUMENTS, BTN, hz, buskSong, judge, Passer,
    isMay17, paradeOn, Route, GROUPS, SPEED, ROW, GAP, groupLayout, groupLen, paradeAt, MARCH, marchBar,
    DANCES, dancePose, playPose, sprayPose, flagPose, PARTY_TRACKS, freeRect, partyNet, partyRead, guestOk};
});

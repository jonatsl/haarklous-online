/* Winter sports in the north (issue #251): the pure parts (Node-tested in tests/winter.test.cjs). The game round them is
 * game-winter.js; the downhill skiing itself is ski-slope.js's (SkiSlope.step), the gear and poses ski-kit.js's.
 * Local frame as everywhere (x east, s south, metres); a line is SkiSlope.line (a = metres along, o = metres to its right).
 *
 * - GRADES: the slope colours (0 green, 1 blue, 2 red, 3 black).
 * - season(cond, ms) -> {snow, hill, why}. hill: the winter park (Tryvann) and Korketrekkeren have made snow all year, so
 *   they are always open (open-rule.js, issue #332). snow: the ski tracks have snow from November to March with Real
 *   conditions, and whenever My choice is winter or Christmas; else the ski rounds and the biathlon are on roller skis.
 *   The player's choice is never changed.
 * - Cross-country (classic): stroke(N, kind 'stride' | 'pole', side, t, v, grade) -> {dv, q, rating}. A diagonal stride is one
 *   kick (L2 and R2 in turn); double poling is both poles (✕). Each stroke gives speed by how well it keeps the rhythm (the time
 *   since the last stroke against RHYTHM[kind].ideal): too quick gives little, too slow loses the glide. Striding is strong
 *   uphill and slow on the flat; double poling is fast on the flat and weak uphill. heart(N, dt, effort) -> beats a minute.
 * - Toboggan: sledTrack(line, ground(x, s), lift) -> track; sled() -> state, sledStep(S, dt, inp, track) -> events. One metre after another down the run's line: gravity
 *   along it, runner friction, air, the brake (heels in the snow), and sideways: the banks hold a turn up to HOLD m/s²; faster
 *   than that you slide out unless you lean into it (steer); over the edge at speed you crash into the snow bank. The run has
 *   gentle stretches (330–470 m from the top: about 1 %, with a 1 m rise): with SLED.mu = 0.03 a rider who only steers and
 *   brakes in the bends carries speed through them; if you stop there, ✕ (push) gets you going again.
 *   track {L, h(a) height, k(a) curvature 1/m (+ = turning right), half (m)}.
 * - Rounds: lap(L, closed) -> tracker {prog, laps, tick(a, o) -> 'lap' | 'finish' | null}: forward progress along a line,
 *   counted only near it and in small steps (no short cuts).
 * - Biathlon: range(stadium ring, jump [x, s]) -> the layout (30 lanes, mats, targets 50 m away toward the jump, the 150 m
 *   penalty loop); sway(t, hr, posture, hold) -> [x, y] (m on the target); hitDisc(px, py, posture) -> disc 0..4 or -1;
 *   DISC (spacing, radii); RACE {laps, stages}.
 * - Records: STORE 'haarklous-winter-v1', readSave(store), record(save, kind, t, extra, date), merge(a, b), prize(kind, t, extra),
 *   badgesFor(kind, t, extra), fmt(t).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WinterSports = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const OR = (typeof window !== 'undefined' && window.OpenRule) || (typeof require === 'function' ? require('./open-rule.js') : null);// the one rule: everything is always open (issue #332)
  const G = 9.81, RHO = 1.15, STORE = 'haarklous-winter-v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clamp01 = v => clamp(v, 0, 1);
  const GRADES = [{name: 'green', color: '#2e7d32'}, {name: 'blue', color: '#1565c0'}, {name: 'red', color: '#c62828'}, {name: 'black', color: '#111111'}];

  // ---------------- The season ----------------
  // (the month in Oslo; Oslo is UTC+1 in winter, +2 in summer: near enough for a month)
  const osloMonth = ms => new Date(ms + 3600e3 * 1.5).getUTCMonth() + 1;
  function season(cond, ms = Date.now()) {
    const hill = OR.open('season');// made snow on the downhill pistes and the toboggan run: all year
    if (cond && cond.mode === 'mine') {
      const on = cond.season === 'winter' || cond.season === 'christmas';
      return {snow: on, hill, why: on ? 'winter (your choice)' : `${cond.season || 'summer'} (your choice): made snow on the hill, roller skis on the tracks`};
    }
    const m = osloMonth(ms), on = m >= 11 || m <= 3;
    return {snow: on, hill, why: on ? 'made snow, November to March' : 'made snow on the hill all year in the game, roller skis on the tracks'};
  }

  // ---------------- Cross-country skiing ----------------
  // ideal: seconds between strokes for a good rhythm; dv: the speed a perfect stroke adds at a standstill; vmax: the speed at which
  // a stroke adds nothing more (the skis are faster than the push).
  const RHYTHM = {stride: {ideal: .55, dv: .85, vmax: 6.2}, pole: {ideal: .95, dv: 1.35, vmax: 9.5}};
  function nordic() {return {last: {stride: -9, pole: -9}, side: 0, hr: 70, streak: 0, q: 0};}
  // grade: rise over run along the way you go (+ = uphill)
  function stroke(N, kind, side, t, v, grade) {
    const R = RHYTHM[kind] || RHYTHM.stride, gap = t - N.last[kind];
    let q;
    if (gap > R.ideal * 2.6) q = .55;// starting again after a pause
    else q = Math.exp(-(((gap - R.ideal) / (R.ideal * (gap < R.ideal ? .28 : .45))) ** 2));
    if (kind === 'stride' && side && side === N.side && gap < R.ideal * 2.6) q *= .35;// the same leg twice: a stumble
    N.last[kind] = t;if (kind === 'stride') N.side = side;
    // uphill the stride holds on (grip wax); double poling loses its push on a climb
    const eff = kind === 'stride' ? clamp(.75 + grade * 5, .75, 1.7) : clamp(1 - grade * 9, .15, 1.1);
    const room = clamp01(1 - Math.max(0, v) / R.vmax) ** .7;
    const dv = R.dv * q * eff * room;
    N.streak = q > .75 ? N.streak + 1 : 0;N.q = q;
    return {dv, q, rating: q > .85 ? 'perfect' : q > .6 ? 'good' : gap < R.ideal ? 'too quick' : 'too slow'};
  }
  // the heart rate: toward 70 at rest, up with every stroke (effort 0..1 a second), and the climb
  function heart(N, dt, effort) {const want = 70 + 115 * clamp01(effort);N.hr += (want - N.hr) * (1 - Math.exp(-dt / (want > N.hr ? 9 : 14)));return N.hr;}

  // ---------------- The toboggan ----------------
  // mu: steel runners on the iced, groomed run (0.03; it was 0.05, the skis' figure, and then the toboggan stopped dead on the
  // run's long gentle stretches below Frognerseteren, issue #304); muSummer: on gravel and grass.
  const SLED = {mu: .03, muSummer: .3, cdA: .42, cdTuck: .3, mass: 85, brake: 3.4, hold: 2.4, holdTuck: 1.7, steer: 3.0, half: 2.1};
  // the run's track from its line (SkiSlope.line) and the ground (x, s) -> m: heights every metre smoothed ±3 m (+ lift: the snow),
  // bends = the heading's change over ±3 m
  function sledTrack(ln, ground, lift = 0) {
    const L = ln.L, n = Math.ceil(L) + 1, h = new Float32Array(n), hs = new Float32Array(n);
    for (let i = 0; i < n; i++) {const p = ln.at(i);h[i] = ground(p.x, p.s);}
    for (let i = 0; i < n; i++) {let a = 0;for (let k = -3; k <= 3; k++) a += h[clamp(i + k, 0, n - 1)];hs[i] = a / 7 + lift;}
    const head = a => {const p = ln.at(a);return Math.atan2(p.ux, -p.us);};
    const wrap = a => {while (a > Math.PI) a -= 2 * Math.PI;while (a < -Math.PI) a += 2 * Math.PI;return a;};
    return {L, half: SLED.half, h: a => {const f = clamp(a, 0, n - 1.001), i = Math.floor(f), t = f - i;return hs[i] + (hs[i + 1] - hs[i]) * t;}, k: a => wrap(head(a + 3) - head(a - 3)) / 6};
  }
  function sled() {return {a: 0, o: 0, v: 0, vo: 0, fall: 0, t: 0, top: 0, crashes: 0, scrape: 0};}
  function sledStep(S, dt, inp, T) {
    const ev = [], steer = clamp(inp.steer || 0, -1, 1), brake = clamp01(inp.brake || 0), tuck = clamp01(inp.tuck || 0), half = T.half || SLED.half;
    S.t += dt;
    if (S.fall > 0) {S.fall -= dt;S.v = Math.max(0, S.v - 6 * dt);S.vo = 0;S.o += (0 - S.o) * Math.min(1, dt * 1.5);if (S.fall <= 0) {S.fall = 0;ev.push({type: 'up'});}S.a = Math.min(T.L, S.a + S.v * dt);return ev;}
    const g = (T.h(S.a + 1) - T.h(S.a - 1)) / 2, cos = 1 / Math.sqrt(1 + g * g);
    let acc = -G * g * cos - (T.mu || SLED.mu) * G * cos - .5 * RHO * (SLED.cdA + (SLED.cdTuck - SLED.cdA) * tuck) * S.v * S.v / SLED.mass - SLED.brake * brake - .5 * Math.abs(steer) * Math.min(1, S.v / 4);
    if (inp.push && S.v < 2.5) acc += 1.4;// paddling with the hands
    S.v = Math.max(0, S.v + acc * dt);S.top = Math.max(S.top, S.v);
    // sideways: the banks hold the turn up to `hold`; beyond it the sled slides to the outside unless you lean into the turn
    const k = T.k(S.a), out = S.v * S.v * k, hold = SLED.hold + (SLED.holdTuck - SLED.hold) * tuck, excess = Math.sign(out) * Math.max(0, Math.abs(out) - hold);
    S.vo += (-excess + steer * SLED.steer) * dt;S.vo *= Math.exp(-2.4 * dt);
    S.o += S.vo * dt;
    if (Math.abs(S.o) > half) {
      const side = Math.sign(S.o);
      if (Math.abs(S.vo) > 1.5 && S.v > 5) {S.fall = 1.8;S.crashes++;S.v *= .25;S.o = side * half;ev.push({type: 'crash', v: S.v});}
      else {S.o = side * half;S.vo = -S.vo * .2;S.v *= Math.exp(-1.2 * dt);S.scrape += dt;if (S.scrape > .25) {S.scrape = 0;ev.push({type: 'scrape'});}}
    }
    S.a = Math.min(T.L, S.a + S.v * dt);
    if (S.a >= T.L - .01) ev.push({type: 'end'});
    return ev;
  }

  // ---------------- A round on a line ----------------
  // L: the line's length; closed: a loop (the end meets the start). tick(a, o): the projected place; counts forward metres only
  // when |o| < near and a step is under 25 m (a jump of the projection or a short cut counts nothing).
  function lap(L, closed = true, near = 25) {
    const R = {prog: 0, laps: 0, last: null, off: false};
    R.tick = (a, o) => {
      if (Math.abs(o) > near) {R.off = true;R.last = a;return null;}
      R.off = false;
      if (R.last === null) {R.last = a;return null;}
      let d = a - R.last;if (closed) {if (d > L / 2) d -= L;else if (d < -L / 2) d += L;}
      R.last = a;
      if (Math.abs(d) < 25) R.prog = Math.max(R.prog - 60, R.prog + d);// (back-tracking counts back, a little)
      if (R.prog >= (R.laps + 1) * L) {R.laps++;return 'lap';}
      return null;
    };
    R.reset = (laps, a) => {R.laps = laps;R.prog = laps * L;R.last = a === undefined ? null : a;};
    return R;
  }

  // ---------------- Biathlon ----------------
  // The targets (IBU): a black disc of 115 mm; prone hits inside 45 mm, standing inside 115 mm; 50 m from the firing line.
  const DISC = {gap: .2, r: .0575, prone: .0225, standing: .0575, dist: 50, lanes: 30, laneW: 2.6};
  const RACE = {laps: 3, stages: ['prone', 'standing'], penalty: 150, oval: 75};// a miss: 150 m = two rounds of the 75 m oval
  // A target plate's discs: x of disc i (metres from the plate's middle), y = 0 (the discs' centre line).
  const discX = i => (i - 2) * DISC.gap;
  function hitDisc(px, py, posture) {
    const r = posture === 'prone' ? DISC.prone : DISC.standing;
    for (let i = 0; i < 5; i++) if (Math.hypot(px - discX(i), py) <= r) return i;
    return -1;
  }
  // The rifle's sway (m on the target 50 m away): breathing and the pulse; prone is steady, standing much less so; holding your
  // breath (L2) steadies it for a few seconds (`hold` = seconds held: after 6 s it gets worse again).
  function sway(t, hr, posture, hold = 0) {
    const base = posture === 'prone' ? .009 : .028, pulse = (Math.max(60, hr) / 75) ** 1.4;
    const steady = hold > 0 ? (hold < 6 ? .32 : .32 + (hold - 6) * .5) : 1;
    const A = base * pulse * steady, beat = Math.max(60, hr) / 60;
    const x = A * (.8 * Math.sin(t * 1.3 + .4) + .45 * Math.sin(t * 2.9 + 1.7) + .25 * Math.sin(t * 6.28 * beat));
    const y = A * (.9 * Math.sin(t * 1.05 + 2.1) + .4 * Math.sin(t * 3.7) + .3 * Math.sin(t * 6.28 * beat + 1));
    return [x, y];
  }
  // The range: on the stadium's floor (a four-sided ring). You shoot along the floor's axis that points most toward the jump (into
  // the hill) and is long enough for the 50 m; the firing line 4 m in from the floor's edge, the targets 50 m on, as many lanes
  // (up to 30) as fit across the floor; the penalty oval (75 m: two rounds a miss) on the floor beyond the targets (the floor is
  // open; round it are trees).
  // -> {c, u (along the firing line), n (the way you shoot), fire (the firing line, metres along n from c), lanes, pen, penC, len, width}
  function range(ring, jump, loopStart) {
    const P = [];for (let i = 0; i + 1 < ring.length; i += 2) P.push([ring[i], ring[i + 1]]);
    let cx = 0, cs = 0;for (const p of P) {cx += p[0];cs += p[1];}cx /= P.length;cs /= P.length;
    let A = [1, 0], best = 0;// the long axis: the longest side
    P.forEach((p, i) => {const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);if (L > best) {best = L;A = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];}});
    const ext = d => {let lo = Infinity, hi = -Infinity;for (const p of P) {const v = (p[0] - cx) * d[0] + (p[1] - cs) * d[1];lo = Math.min(lo, v);hi = Math.max(hi, v);}return [lo, hi];};
    const jd = [jump[0] - cx, jump[1] - cs], jl = Math.hypot(jd[0], jd[1]) || 1;
    const axes = [A, [-A[1], A[0]]].map(d => {const k = (jd[0] * d[0] + jd[1] * d[1]) / jl < 0 ? -1 : 1, dd = [d[0] * k, d[1] * k], [lo, hi] = ext(dd);return {d: dd, dot: (jd[0] * dd[0] + jd[1] * dd[1]) / jl, len: hi - lo};});
    const fits = axes.filter(a => a.len >= DISC.dist + 8), pick = (fits.length ? fits : axes).sort((p, q) => q.dot - p.dot)[0];
    const n = pick.d, u = [-n[1], n[0]], [w0, w1] = ext(n), [l0, l1] = ext(u);
    const fire = w0 + 4, mid = (l0 + l1) / 2, count = Math.max(1, Math.min(DISC.lanes, Math.floor((l1 - l0 - 6) / DISC.laneW))), lanes = [];
    for (let k = 0; k < count; k++) {
      const t = mid + (k - (count - 1) / 2) * DISC.laneW;
      lanes.push({n: k + 1, mat: [cx + n[0] * fire + u[0] * t, cs + n[1] * fire + u[1] * t], target: [cx + n[0] * (fire + DISC.dist) + u[0] * t, cs + n[1] * (fire + DISC.dist) + u[1] * t]});
    }
    // the penalty oval: straights of 15 m along the firing line, ends of radius r (2 × 15 + 2πr = 75), beyond the targets' berm
    const SL = 15, r = (RACE.oval - 2 * SL) / (2 * Math.PI), on = Math.min(fire + DISC.dist + 9 + r, w1 - r - 2);void loopStart;
    const pc = [cx + u[0] * mid + n[0] * on, cs + u[1] * mid + n[1] * on];
    const pen = [];
    for (let k = 0; k <= 60; k++) {
      const d = k / 60 * RACE.oval, h = SL / 2;let a, b;
      if (d < SL) {a = -h + d;b = -r;}
      else if (d < SL + Math.PI * r) {const th = (d - SL) / r;a = h + r * Math.sin(th);b = -r * Math.cos(th);}
      else if (d < 2 * SL + Math.PI * r) {a = h - (d - SL - Math.PI * r);b = r;}
      else {const th = (d - 2 * SL - Math.PI * r) / r;a = -h - r * Math.sin(th);b = r * Math.cos(th);}
      pen.push(pc[0] + u[0] * a + n[0] * b, pc[1] + u[1] * a + n[1] * b);
    }
    return {c: [cx, cs], u, n, fire, lanes, pen, penC: pc, len: l1 - l0, width: w1 - w0};
  }

  // ---------------- Records ----------------
  // kinds: 'sled' (Korketrekkeren), 'xc0', 'xc1' … (the rounds), 'bia' (the biathlon race: extra = misses), 'tryvann' (runs down)
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1, best: {}, n: {}, today: null, card: '', sledCard: ''};
    s.best = s.best && typeof s.best === 'object' ? s.best : {};s.n = s.n && typeof s.n === 'object' ? s.n : {};
    s.card = typeof s.card === 'string' ? s.card : '';s.sledCard = typeof s.sledCard === 'string' ? s.sledCard : '';
    return s;
  }
  function record(save, kind, t, extra, date) {
    const s = {...save, best: {...save.best}, n: {...save.n}};s.n[kind] = (s.n[kind] | 0) + 1;
    const b = s.best[kind], isBest = !b || t < b.t;if (isBest) s.best[kind] = {t: Math.round(t * 100) / 100, x: extra | 0, at: date};
    const day = date.slice(0, 10);if (!s.today || s.today.date !== day) s.today = {date: day};s.today = {...s.today};
    if (!(s.today[kind] > 0) || t < s.today[kind]) s.today[kind] = Math.round(t * 100) / 100;
    return {save: s, isBest};
  }
  function merge(a, b) {
    const A = readSave({getItem: () => JSON.stringify(a)}), B = readSave({getItem: () => JSON.stringify(b)}), out = {v: 1, best: {}, n: {}, today: null};
    for (const k of new Set([...Object.keys(A.best), ...Object.keys(B.best)])) out.best[k] = [A.best[k], B.best[k]].filter(e => e && e.t > 0).sort((p, q) => p.t - q.t)[0];
    for (const k of new Set([...Object.keys(A.n), ...Object.keys(B.n)])) out.n[k] = Math.max(A.n[k] | 0, B.n[k] | 0);
    const ta = A.today, tb = B.today;out.today = !ta ? tb : !tb ? ta : ta.date > tb.date ? ta : tb.date > ta.date ? tb : {...ta, ...tb};
    out.card = A.card > B.card ? A.card : B.card;out.sledCard = A.sledCard > B.sledCard ? A.sledCard : B.sledCard;
    return out;
  }
  // prize money: a little for finishing, more for a fast or clean one
  const PAR = {sled: 240, xc: 330, bia: 720};
  function prize(kind, t, extra = 0) {
    if (kind === 'sled') return clamp(Math.round((PAR.sled * 1.5 - t) / 3), 10, 60);
    if (kind === 'bia') return clamp(Math.round((PAR.bia * 1.4 - t) / 6) + (10 - extra) * 5, 15, 120);
    if (/^xc/.test(kind)) return 40;
    return 0;
  }
  function badgesFor(kind, t, extra = 0) {
    const out = [];
    if (kind === 'sled') {out.push('korketrekkeren');if (t <= PAR.sled) out.push('korketrekkeren-fast');}
    if (/^xc/.test(kind)) out.push('xc-round');
    if (kind === 'bia') {out.push('biathlon');if (extra === 0) out.push('biathlon-clean');}
    if (kind === 'tryvann') out.push('tryvann');
    return out;
  }
  const fmt = t => {if (!(t >= 0)) return '–';const m = Math.floor(t / 60), s = t - m * 60;return m ? `${m}:${s.toFixed(1).padStart(4, '0')}` : s.toFixed(1);};

  return {GRADES, season, osloMonth, RHYTHM, nordic, stroke, heart, SLED, sledTrack, sled, sledStep, lap, DISC, RACE, discX, hitDisc, sway, range, STORE, readSave, record, merge, PAR, prize, badgesFor, fmt};
});

/* Pennyboard tricks and the combo meter (issue #249, idea 25). Pure, Node-tested (tests/skate.test.cjs).
 *
 * Tricks (on the pink pennyboard, game-pennyboard.js; anywhere, best at the skate parks):
 *   ✕ ollie (the board's own pop: a trick of its own); in the air L1 / R1 spin (tap: a 180; hold: 360, 540 …; let go and the
 *   board finishes its half turn), △ kickflip, ○ heelflip (one flip at a time, a second after the first is a double); land with
 *   the board within ~40° of straight (forward or fakie) and the flip (nearly) done, or you bail. On the ground hold ○ for a manual (balance with the left stick ↑↓). Landing on a rail or a ledge from the air
 *   grinds it (50-50 along it, a boardslide across it; balance with the left stick ←→; ✕ pops off).
 * Combo: every trick adds its points; the combo's score is the sum times the number of tricks (at most ×10). It goes on while
 *   you are in the air, grinding or in a manual, and for LINK s after a landing; then it is banked. A bail loses it.
 *
 *   newState() -> S; airStart(S, b) when the board leaves the ground; air(S, inp, dt) in the air
 *   (inp = {spinL, spinR (held), kick, heel (pressed)}); land(S, b) -> {ok, tricks} (ok false: a bail);
 *   manual(S, inp, dt, speed) -> 'start' | 'on' | 'end' | 'bail' | null (inp.hold, inp.stick); grindStart(S, kind, cross);
 *   grind(S, dt, stick) -> 'bail' | null; grindEnd(S); tick(S, dt, ground) -> {banked: points} | null; bail(S).
 *   visual(S) -> {spin, roll, pitch}: the board's (and the rider's) spin, the flip's roll, the manual's nose-up.
 *   comboText(S) -> {list, pts, mult, total, link 0..1, bal -1..1 | null}.
 *   load / save / merge 'haarklous-skate-v1' = {v: 1, best: {park id | 'street': points}, combos, tricks}.
 * Parks: layout(park) -> obstacles in the park's own frame (a along its long side, b across, metres from its centre):
 *   {k: 'kicker' | 'bank' | 'funbox' | 'ledge' | 'rail' | 'manualpad', a, b, yaw (0 = up the ramp along +a), L, W, H}.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SkateTricks = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-skate-v1', TAU = Math.PI * 2;
  // (issue #302: forgiving enough for a person: a spin finishes its half turn by itself when you let go, a flip that is nearly
  // round counts, the landing may be 40° off, a manual drifts slowly, and the combo waits 1.5 s for the next trick)
  const T = {SPIN: 9.5, FLIP: .36, FLIP_DONE: .7, LAND: .7, LINK: 1.5, MAXMULT: 10, BAL_DRIFT: .6, BAL_GROW: .25, BAL_STICK: 2.6, MANUAL_MIN: 1, MANUAL_T: .3};
  const PTS = {ollie: 50, spin180: 200, spin360: 500, spin540: 900, kickflip: 300, heelflip: 300, double: 400, grind: 150, grindS: 220, slide: 200, slideS: 260, manual: 100, manualS: 130, air: 120};
  const wrap = a => {a %= TAU;if (a > Math.PI) a -= TAU;if (a < -Math.PI) a += TAU;return a;};
  const newState = () => ({combo: null, link: 0, inAir: false, spin: 0, spinDir: 0, base: 0, flips: [], flipT: 0, flip: null, airT: 0, man: null, grind: null, last: null, banked: 0});
  function addTrick(S, name, pts) {
    if (!S.combo) S.combo = {list: [], pts: 0};
    S.combo.list.push(name);S.combo.pts += Math.round(pts);S.link = 0;S.last = name;
  }
  // ---------- In the air ----------
  function airStart(S) {S.inAir = true;S.spin = 0;S.spinDir = 0;S.flips = [];S.flipT = 0;S.flip = null;S.airT = 0;S.link = 0;}
  // A flip that is nearly round when the wheels touch counts as done.
  const flipDone = S => {if (S.flip && S.flipT >= T.FLIP * T.FLIP_DONE) {S.flips.push(S.flip);S.flip = null;S.flipT = 0;}};
  function air(S, inp, dt) {
    if (!S.inAir) return;S.airT += dt;
    // Spin while L1 / R1 is held; let go and the board finishes the half turn it is in (a short tap is a clean 180).
    const dir = (inp.spinR ? 1 : 0) - (inp.spinL ? 1 : 0);
    if (dir) {S.spin += dir * T.SPIN * dt;S.spinDir = dir;}
    else if (S.spinDir) {
      const k = S.spinDir, goal = k * Math.max(1, Math.ceil(k * S.spin / Math.PI - .12)) * Math.PI, left = goal - S.spin;
      if (k * left <= T.SPIN * dt) {S.spin = goal;S.spinDir = 0;} else S.spin += k * T.SPIN * dt;
    }
    if (S.flip) {S.flipT += dt;if (S.flipT >= T.FLIP) {S.flips.push(S.flip);S.flip = null;S.flipT = 0;}}
    else if (inp.kick || inp.heel) {S.flip = inp.kick ? 'kickflip' : 'heelflip';S.flipT = 0;}
  }
  // Landing: the board's spin must be near a multiple of 180° and no flip half-way.
  function land(S) {
    if (!S.inAir) return {ok: true, tricks: []};S.inAir = false;flipDone(S);
    const half = Math.round(S.spin / Math.PI), off = Math.abs(S.spin - half * Math.PI);
    if (S.flip || off > T.LAND) {const why = S.flip ? 'flip' : 'spin';bail(S);return {ok: false, why, tricks: []};}
    const tricks = [], deg = Math.abs(half) * 180, side = S.spin > 0 ? 'Frontside' : 'Backside';
    const flipName = S.flips.length >= 2 ? `Double ${S.flips[0]}` : S.flips[0] || '';
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    if (deg && flipName) tricks.push([`${deg} ${cap(flipName)}`, (deg >= 540 ? PTS.spin540 : deg >= 360 ? PTS.spin360 : PTS.spin180) + PTS[S.flips[0]] + (S.flips.length >= 2 ? PTS.double : 0)]);
    else if (deg) tricks.push([`${side} ${deg}`, deg >= 540 ? PTS.spin540 : deg >= 360 ? PTS.spin360 : PTS.spin180]);
    else if (flipName) tricks.push([cap(flipName), PTS[S.flips[0]] + (S.flips.length >= 2 ? PTS.double : 0)]);
    else if (S.airT > .7) tricks.push(['Big air', PTS.air + Math.round((S.airT - .7) * 300)]);
    else if (S.airT > .35) tricks.push(['Ollie', PTS.ollie]);
    // A long flight adds to a spin or a flip too.
    if (tricks.length && S.airT > .7 && (deg || flipName)) tricks[0][1] += Math.round((S.airT - .7) * 200);
    for (const [n, p] of tricks) addTrick(S, n, p);
    S.base = wrap(S.base + half * Math.PI);S.spin = 0;S.spinDir = 0;S.flips = [];S.link = 0;
    return {ok: true, tricks: tricks.map(t => t[0])};
  }
  // ---------- Manual and grinds: a balance that drifts more and more; the stick holds it ----------
  function balance(B, dt, stick) {
    B.t += dt;B.v += (B.push * (T.BAL_DRIFT + B.t * T.BAL_GROW) - stick * T.BAL_STICK) * dt;
    if (Math.sign(B.v) !== Math.sign(B.push) && Math.abs(B.v) > .15) B.push = Math.sign(B.v) || 1;
    return Math.abs(B.v) >= 1;
  }
  const newBal = seed => ({t: 0, v: 0, push: seed >= .5 ? 1 : -1});
  function manual(S, inp, dt, speed, rnd = Math.random) {
    if (S.inAir || S.grind) return null;
    if (!S.man) {if (inp.hold && speed > T.MANUAL_MIN) {S.man = newBal(rnd());return 'start';}return null;}
    if (!inp.hold || speed < .6) {const t = S.man.t;S.man = null;if (t > T.MANUAL_T) addTrick(S, 'Manual', PTS.manual + PTS.manualS * t);return 'end';}
    if (balance(S.man, dt, inp.stick || 0)) {S.man = null;bail(S);return 'bail';}
    return 'on';
  }
  // kind: 'rail' | 'ledge'; cross: the board's angle to it (0 along, π/2 across).
  function grindStart(S, kind, cross, rnd = Math.random) {
    S.inAir = false;flipDone(S);if (S.flip || Math.abs(S.spin - Math.round(S.spin / Math.PI) * Math.PI) > T.LAND) {bail(S);return false;}
    const half = Math.round(S.spin / Math.PI);S.base = wrap(S.base + half * Math.PI);S.spin = 0;S.spinDir = 0;S.flips = [];
    S.grind = {kind, slide: cross > .8, ...newBal(rnd())};S.man = null;return true;
  }
  function grind(S, dt, stick) {if (!S.grind) return null;if (balance(S.grind, dt, stick || 0)) {S.grind = null;bail(S);return 'bail';}return null;}
  const grindName = G => G.slide ? (G.kind === 'rail' ? 'Boardslide' : 'Ledge slide') : (G.kind === 'rail' ? '50-50 grind' : '5-0 on the ledge');
  function grindEnd(S) {
    const G = S.grind;if (!G) return;S.grind = null;
    addTrick(S, grindName(G), (G.slide ? PTS.slide + PTS.slideS * G.t : PTS.grind + PTS.grindS * G.t));
  }
  function bail(S) {S.combo = null;S.link = 0;S.man = null;S.grind = null;S.flip = null;S.flips = [];S.spin = 0;S.spinDir = 0;S.inAir = false;}
  // Every frame: after LINK s on the ground (no manual, no grind) the combo is banked.
  function tick(S, dt) {
    if (!S.combo || S.inAir || S.man || S.grind) return null;
    S.link += dt;if (S.link < T.LINK) return null;
    const c = S.combo, mult = Math.min(T.MAXMULT, c.list.length), total = c.pts * mult;S.combo = null;S.link = 0;S.banked += total;
    return {banked: total, list: c.list, mult};
  }
  const visual = S => ({spin: S.base + S.spin, roll: S.flip ? (S.flip === 'kickflip' ? -1 : 1) * TAU * Math.min(1, S.flipT / T.FLIP) : 0, pitch: S.man ? .22 + S.man.v * .1 : 0, slide: S.grind && S.grind.slide});
  function comboText(S) {
    const c = S.combo, bal = S.man ? S.man.v : S.grind ? S.grind.v : null;
    if (!c && bal === null) return null;
    const list = c ? c.list : [], pts = c ? c.pts : 0, mult = Math.min(T.MAXMULT, Math.max(1, list.length));
    return {list, pts, mult, total: pts * mult, now: S.grind ? grindName(S.grind) : S.man ? 'Manual' : '', link: S.inAir || S.man || S.grind ? 0 : Math.min(1, S.link / T.LINK), bal};
  }
  // ---------- Saved ----------
  function load(text) {
    let o = null;try {o = JSON.parse(text);} catch {}o = o && typeof o === 'object' ? o : {};
    const best = {};if (o.best && typeof o.best === 'object') for (const [k, v] of Object.entries(o.best)) if (Number.isFinite(+v) && +v > 0) best[k] = Math.round(+v);
    return {best, combos: Math.max(0, Math.round(+o.combos || 0)), tricks: Math.max(0, Math.round(+o.tricks || 0))};
  }
  const save = s => JSON.stringify({v: 1, best: s.best, combos: s.combos, tricks: s.tricks});
  function merge(a, b) {
    const A = load(a), B = load(b), best = {...A.best};for (const [k, v] of Object.entries(B.best)) best[k] = Math.max(best[k] || 0, v);
    return save({best, combos: Math.max(A.combos, B.combos), tricks: Math.max(A.tricks, B.tricks)});
  }
  // ---------- The parks: obstacles by the park's kind and size (the real parks' layouts are not in the map data) ----------
  // a along the park's long side, b across (metres from its centre); yaw 0 = the ramp rises along +a.
  function layout(p) {
    const L = p.L, W = p.W, o = [];
    if (p.kind === 'plaza') {
      // Jordal (78 × 36 m, round at one end): a street plaza – a funbox with a rail in the middle, kickers facing it, banks at
      // the ends, ledges and a flat rail along the sides, a manual pad.
      o.push({k: 'funbox', a: 0, b: 0, yaw: 0, L: 8, W: 4, H: .55});
      o.push({k: 'rail', a: 0, b: 3.2, yaw: 0, L: 6, W: .06, H: .4});
      o.push({k: 'kicker', a: -13, b: -3, yaw: 0, L: 1.8, W: 2, H: .5}, {k: 'kicker', a: 13, b: 3, yaw: Math.PI, L: 1.8, W: 2, H: .5});
      // The bank sits toward the straight side (+b): the round end narrows toward -b.
      o.push({k: 'bank', a: -L / 2 + 9, b: W / 2 - 9, yaw: Math.PI, L: 3, W: Math.min(14, W - 10), H: 1});
      o.push({k: 'ledge', a: -6, b: -W / 2 + 7, yaw: 0, L: 7, W: .6, H: .42}, {k: 'ledge', a: 8, b: -W / 2 + 7, yaw: 0, L: 5, W: .6, H: .32});
      o.push({k: 'rail', a: 4, b: W / 2 - 8, yaw: 0, L: 7, W: .06, H: .35});
      o.push({k: 'manualpad', a: 22, b: -2, yaw: 0, L: 4, W: 2.4, H: .16});
      o.push({k: 'kicker', a: 24, b: 6, yaw: -Math.PI / 2, L: 1.6, W: 1.8, H: .45});
    } else if (p.kind === 'ramp') {
      // Thorsovrampen (wood, 25 × 17 m): a wooden funbox, banks at both ends, a kicker and a flat rail.
      o.push({k: 'funbox', a: 0, b: -1.5, yaw: 0, L: 6, W: 3.2, H: .5, wood: true});
      o.push({k: 'bank', a: -L / 2 + 3, b: 0, yaw: Math.PI, L: 2.6, W: W - 5, H: .9, wood: true}, {k: 'bank', a: L / 2 - 3.6, b: -2.8, yaw: 0, L: 2.4, W: 6, H: .8, wood: true}); // the +a end has a cut corner
      o.push({k: 'rail', a: 0, b: 3.4, yaw: 0, L: 5, W: .06, H: .35});
      o.push({k: 'kicker', a: -5, b: 4.5, yaw: 0, L: 1.6, W: 1.6, H: .45, wood: true});
    } else {
      // The small spot (15 × 12 m): a ledge, a flat rail and a kicker.
      o.push({k: 'ledge', a: 0, b: -2.5, yaw: 0, L: 5, W: .6, H: .4});
      o.push({k: 'rail', a: 0, b: 1.2, yaw: 0, L: 4.5, W: .06, H: .33});
      o.push({k: 'kicker', a: -5.2, b: 3.4, yaw: 0, L: 1.6, W: 1.6, H: .45});
    }
    return o;
  }
  // Where a pennyboard lies at each park (so you can start there), facing along +a: on open ground with a clear run-up to the
  // first thing to try (issue #302: it lay in a corner right behind Jordal's bank, so the first push rolled you into its back
  // wall). Jordal: 8 m to the kicker in front of the funbox; Thorsovrampen: 3.5 m to the funbox; the small spot: between the
  // ledge and the rail.
  const BOARD_SPOT = {plaza: {a: -22, b: -3}, ramp: {a: -6.5, b: -1.5}, spot: {a: -6, b: -.6}};
  const boardSpot = p => ({...(BOARD_SPOT[p.kind] || BOARD_SPOT.spot)});
  return {KEY, T, PTS, newState, airStart, air, land, manual, grindStart, grind, grindEnd, bail, tick, visual, comboText, load, save, merge, layout, boardSpot, wrap};
});

/* Paragliding from Grefsenkollen (issue #263, idea 30): the pure flight model, Node-tested in tests/paraglide.test.cjs.
 * A forgiving school wing: trim 38 km/h (10.5 m/s) with 1.1 m/s sink (a glide of about 9.5), the speed bar to 50 km/h (more
 * sink), the brakes slow it to 26 km/h; one brake (or the weight shift) banks and turns it; both brakes all the way just before
 * the ground is the flare (the speed becomes lift for about 1.5 s, then the wing stalls gently and sinks at 2.2 m/s, slow enough to land softly; it never spins).
 * Lift: thermals (columns of warm rising air over sun-warmed places, leaning with the wind, weak at night and in winter) and
 * ridge lift (wind blowing up a slope rises with it: the wind times the slope of the ground, fading with the height above it).
 *   Paraglide.P                 the wing's numbers
 *   Paraglide.LAUNCH, TARGET     the take-off at the Grefsenkollen viewpoint and the landing target on Disenjordet by Storo (local m)
 *   Paraglide.THERMALS           [{name, x, s, r, w}]: the sun-warmed places between the hill and Storo (local m, m/s at full sun)
 *   Paraglide.sunPower({season, day, overcast}) -> 0..1 (how strong the thermals are now)
 *   Paraglide.thermalLift(T, x, s, agl, wind, power) -> m/s (wind {x, s} in local m/s; the column drifts downwind as it rises)
 *   Paraglide.ridgeLift(wind, grad, agl) -> m/s (grad = the ground's slope {x, s}: metres up per metre)
 *   Paraglide.Glider({x, y, z, yaw}) -> {state 'stand' | 'run' | 'fly' | 'landed' | 'crashed', pos, vel, yaw, V (air speed),
 *     bank, inflate 0..1, agl, landing ('soft' | 'hard'), why ('building' | 'trees'), flareT, start(), update(dt, inp, env) -> event}
 *     inp: {shift -1..1 (weight shift), bl, br 0..1 (left / right brake), bar 0..1 (speed bar), flare (both brakes, all the way),
 *     abort}; env: {ground(x, z), wind {x, z} (world m/s), lift(x, y, z) m/s, blocked(x, y, z) -> false | true | 'trees',
 *     canopy(x, z) -> m (trees)}
 *     events: 'run', 'inflate', 'takeoff', 'land', 'crash', 'abort'. World frame: yaw 0 faces -z (like the player's).
 *   Paraglide.score(d) -> points for a landing d metres from the target (100 at the cross, 0 from 30 m)
 *   Paraglide.netPack(g) / netRead(a): the wing for the others in the lobby (st.sl.pg = [yaw, bank, state, inflate])
 *   Paraglide.KEY, load(text), merge(a, b): saved flights (haarklous-glide-v1)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Paraglide = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81;
  const P = {trim: 10.5, sinkTrim: 1.1, bar: 14, sinkBar: 2.1, slow: 7.2, sinkSlow: 1.35, stallV: 6, sinkStall: 2.2, maxBank: .62, bankRate: 1.3,
    accel: 1.8, runV: 7.6, runAccel: 3.4, inflateS: 1.1, takeoffV: 6.6, flareS: 1.5, softVy: 2.4, softGs: 9};
  // Local metres: x east, s south of Haarklous plass. The viewpoint rock (game-grefsen.js VIEW: 1308.6, -2245.1, looking 248°).
  const LAUNCH = {x: 1305.6, s: -2249.1, heading: 248, name: 'Grefsenkollen viewpoint'};
  const TARGET = {x: 612, s: -970, name: 'Disenjordet, by Storo', r: 30};// no building within 120 m on the way in from Grefsenkollen
  const THERMALS = [
    {name: 'Grefsenkollen car park', x: 1514, s: -2320, r: 34, w: 2.6},
    {name: 'Grefsen stadion', x: 450, s: -2654, r: 45, w: 2},
    {name: 'Kjelsåsmyra pitches', x: 656, s: -3113, r: 40, w: 1.6},
    {name: 'Storo senter', x: -60, s: -1077, r: 50, w: 2.4},
    {name: 'Disenjordet', x: 700, s: -1100, r: 48, w: 1.5},
    {name: 'Nydalen', x: -500, s: -1500, r: 50, w: 2.1},
    {name: 'Grefsen platå', x: 700, s: -2000, r: 42, w: 1.8},
    {name: 'Sinsenkrysset', x: 372, s: -300, r: 45, w: 1.9}
  ];
  const SEASON = {summer: 1, spring: .85, may17: .9, autumn: .55, winter: .22, christmas: .2};
  function sunPower({season = 'summer', day = 1, overcast = 0} = {}) {
    const s = SEASON[season] ?? .6;return Math.max(.06, Math.min(1, s * (.12 + .88 * Math.max(0, Math.min(1, day))) * (1 - .45 * Math.max(0, Math.min(1, overcast)))));
  }
  // A thermal: a column (Gaussian, radius r) that leans downwind as it rises (about wind / 2.5 metres sideways a metre up),
  // full strength from 30 m to 500 m above the ground, then fading to nothing at 900 m; a ring of light sink round it.
  function thermalLift(T, x, s, agl, wind, power) {
    const up = Math.max(0, agl), lean = up / 2.5 / Math.max(1, T.w * power + .5);
    const cx = T.x + (wind ? wind.x : 0) * lean, cs = T.s + (wind ? wind.s : 0) * lean, d = Math.hypot(x - cx, s - cs);
    const h = up < 30 ? .4 + .6 * up / 30 : up < 500 ? 1 : up < 900 ? 1 - (up - 500) / 400 : 0;
    const k = d / T.r;return T.w * power * h * (Math.exp(-k * k) - .18 * Math.exp(-(k - 1.8) * (k - 1.8)));
  }
  // Ridge lift: the air the wind pushes up the slope (wind · slope), strongest near the ground; sink on the lee side is gentler.
  function ridgeLift(wind, grad, agl) {
    const v = (wind.x * grad.x + wind.s * grad.s), fade = Math.exp(-Math.max(0, agl) / 140);
    return Math.max(-1.2, Math.min(3.2, (v > 0 ? 1.1 * v : .5 * v) * fade));
  }
  // The sink at an air speed (the wing's polar: slow 7.2 → 1.35, trim 10.5 → 1.1, bar 14 → 2.1 m/s).
  function sinkAt(V) {
    if (V <= P.slow) return P.sinkSlow + (P.slow - V) * .9;
    if (V <= P.trim) return P.sinkSlow + (P.sinkTrim - P.sinkSlow) * (V - P.slow) / (P.trim - P.slow);
    return P.sinkTrim + (P.sinkBar - P.sinkTrim) * Math.pow((V - P.trim) / (P.bar - P.trim), 1.4);
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  class Glider {
    constructor({x, y, z, yaw}) {
      this.state = 'stand';this.pos = {x, y, z};this.vel = {x: 0, y: 0, z: 0};this.yaw = yaw;this.V = 0;this.bank = 0;this.inflate = 0;
      this.run = 0;this.runT = 0;this.flareT = 0;this.agl = 0;this.landing = null;this.why = null;this.t = 0;this.maxAgl = 0;this.dist = 0;
    }
    start() {if (this.state !== 'stand') return false;this.state = 'run';this.runT = 0;return true;}
    get fwd() {return {x: -Math.sin(this.yaw), z: -Math.cos(this.yaw)};}
    update(dt, inp, env) {
      if (this.state === 'landed' || this.state === 'crashed' || this.state === 'stand') return null;
      const f = this.fwd, w = env.wind || {x: 0, z: 0};this.t += dt;
      if (this.state === 'run') {
        if (inp.abort && this.inflate < .9) {this.state = 'stand';this.run = 0;this.inflate = 0;return 'abort';}
        this.runT += dt;const was = this.inflate;this.inflate = Math.min(1, this.inflate + dt / P.inflateS);
        this.run = Math.min(P.runV, this.run + P.runAccel * dt);
        // the turn on the run: a little, with the stick
        this.yaw -= (inp.shift || 0) * .35 * dt;
        this.pos.x += f.x * this.run * dt;this.pos.z += f.z * this.run * dt;
        const g = env.ground(this.pos.x, this.pos.z), headwind = -(w.x * f.x + w.z * f.z), air = this.run + Math.max(0, headwind) * this.inflate;
        this.pos.y = g;this.agl = 0;this.vel = {x: f.x * this.run, y: 0, z: f.z * this.run};
        if (was < 1 && this.inflate >= 1) return 'inflate';
        // airborne: fast enough through the air with the wing up, or (forgiving) after 3.5 s of running anyway
        if ((this.inflate >= 1 && air >= P.takeoffV) || this.runT > 3.5) {this.state = 'fly';this.V = Math.max(P.slow + .8, air + 1.2);this.pos.y = g + .25;return 'takeoff';}
        return null;
      }
      // ---- Flying ----
      let bl = clamp(inp.bl || 0, 0, 1), br = clamp(inp.br || 0, 0, 1);if (inp.flare) bl = br = 1;
      const b = (bl + br) / 2, bar = b > .05 ? 0 : clamp(inp.bar || 0, 0, 1);
      let Vt = bar > 0 ? P.trim + (P.bar - P.trim) * bar : P.trim + (P.slow - P.trim) * Math.min(1, b / .8);
      let flareLift = 0;
      if (b > .85) {
        this.flareT += dt;
        if (this.flareT < P.flareS) flareLift = Math.min(sinkAt(this.V) + .2, Math.max(0, this.V - P.slow) * 1.15 + .6);// the speed turns into lift (the sink stops)
        else Vt = P.stallV;
      } else this.flareT = Math.max(0, this.flareT - dt * 2);
      this.V += clamp(Vt - this.V, -P.accel * 1.6 * dt, P.accel * dt);
      const want = clamp((inp.shift || 0) * .42 + (br - bl) * .62, -P.maxBank, P.maxBank);
      this.bank += clamp(want - this.bank, -P.bankRate * dt, P.bankRate * dt);
      this.yaw -= G * Math.tan(this.bank) / Math.max(4, this.V) * dt;
      let sink = sinkAt(this.V) / Math.pow(Math.cos(this.bank), 1.5);
      if (this.flareT >= P.flareS && b > .85) sink = P.sinkStall;
      const lift = env.lift ? env.lift(this.pos.x, this.pos.y, this.pos.z) : 0;
      const F = this.fwd;
      this.vel = {x: F.x * this.V + w.x, y: -sink + lift + flareLift, z: F.z * this.V + w.z};
      const ox = this.pos.x, oz = this.pos.z;
      this.pos.x += this.vel.x * dt;this.pos.y += this.vel.y * dt;this.pos.z += this.vel.z * dt;this.dist += Math.hypot(this.pos.x - ox, this.pos.z - oz);
      const g = env.ground(this.pos.x, this.pos.z);this.agl = this.pos.y - g;this.maxAgl = Math.max(this.maxAgl, this.agl);
      // a building or the trees: a soft crash (you are put down beside it)
      // (env.blocked may say what it was: 'trees' for a trunk, anything else is a building)
      const hit = env.blocked && env.blocked(this.pos.x, this.pos.y, this.pos.z);
      if (hit) {this.state = 'crashed';this.why = hit === 'trees' ? 'trees' : 'building';return 'crash';}
      const top = env.canopy ? env.canopy(this.pos.x, this.pos.z) : 0;
      if (top > 0 && this.agl < top - 1) {this.state = 'crashed';this.why = 'trees';this.pos.y = g;return 'crash';}
      if (this.agl <= 0) {
        const gs = Math.hypot(this.vel.x, this.vel.z), down = -this.vel.y;
        this.pos.y = g;this.agl = 0;this.state = 'landed';this.landing = down < P.softVy && gs < P.softGs ? 'soft' : 'hard';this.touch = {down, gs};
        return 'land';
      }
      return null;
    }
  }
  const score = d => d >= 30 ? 0 : Math.round(100 * (1 - d / 30) * (1 - d / 30));
  const netPack = g => [Math.round(g.yaw * 100), Math.round(g.bank * 100), g.state === 'run' ? 1 : g.state === 'fly' ? 2 : 0, Math.round(g.inflate * 10)];
  function netRead(a) {
    if (!Array.isArray(a) || a.length < 4) return null;const n = a.map(Number);if (!n.every(Number.isFinite)) return null;
    return {yaw: n[0] / 100, bank: clamp(n[1] / 100, -1, 1), state: n[2] === 1 ? 'run' : n[2] === 2 ? 'fly' : 'stand', inflate: clamp(n[3] / 10, 0, 1)};
  }
  // ---------- Saves: {v, flights, landings (on the field), best (points), longest (s in the air), high (m above the launch)} ----------
  const KEY = 'haarklous-glide-v1', fresh = () => ({v: 1, flights: 0, landings: 0, best: 0, longest: 0, high: 0});
  const num = v => Number.isFinite(+v) && +v > 0 ? +v : 0;
  function load(text) {let o = null;try {o = JSON.parse(text || 'null');} catch (e) {o = null;}const s = fresh();if (o && typeof o === 'object') for (const k of Object.keys(s)) if (k !== 'v') s[k] = num(o[k]);return s;}
  function merge(a, b) {const x = load(typeof a === 'string' ? a : JSON.stringify(a)), y = load(typeof b === 'string' ? b : JSON.stringify(b)), o = fresh();for (const k of Object.keys(o)) if (k !== 'v') o[k] = Math.max(x[k], y[k]);return o;}
  return {P, LAUNCH, TARGET, THERMALS, sunPower, thermalLift, ridgeLift, sinkAt, Glider, score, netPack, netRead, KEY, fresh, load, merge};
});

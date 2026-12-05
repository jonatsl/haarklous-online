/* Better game sounds (issue #324): the recipes of the sounds a player hears most, all synthesised (no sound files).
 * game-audio.js owns the engine (context, voices, beds, buses, limiter); this file only says what a sound is made of.
 * Every builder gets H, the engine's helpers: {ctx, now(), rand(a, b), fin(v, d), noise(loop), voice(pan, verb),
 * vsend(V, node, reverb), play(V, src, at, end), commit(V), out(node, reverb), bed(g, node), glide(param, v, t, tau),
 * kr(...params), pacer(), env(g, t, peak, attack, decay)}. One-shots go through voice / play / commit (they let go when
 * ended); loops are engine sounds with stop(), or beds.
 * Pure parts (Node-tested in tests/sound-recipes.test.cjs): gait(soft), stepPlan(surface, soft, rnd), crashTier(speed),
 *   carGear(state, speed, throttle, dt), ENGINES, engineWave(spec, rnd), birdPlan(state), traffic(state).
 * Builders: footstep(H, surface, inStair, soft), SFX[name](H, V, t, level, opts), engine(H, kind) for the piston engines,
 *   passingCar(H, level, opts), bird(H, level, muffled, plan), ambience(H) -> {tick(state, t, dt)} (extra layers),
 *   passBy(H) -> {set({d, pan, approach, speed, kind, level} | null)} (the nearest passing car, van, tram or bus); hear(...).
 *   motor(H, kind) -> {set(level 0..1.3, power 0..1, speed m/s (optional), brake)} for the electric things you ride (MOTORS:
 *   ecar, ebus, tram, metro, train); carEngine(type) = the engine kind of a car type; shore(seaFn, x, s) = how near the sea is.
 * Cheap on a slow PC (issue #333). A filter costs the sound card's thread about as much as a source and its gain together,
 * so the noise layers of the engines, motors and the passing vehicle (combustion, intake, tyres, wind) play loops of noise
 * that were filtered ONCE when first needed (bakeNoise / noiseLoop: plain arithmetic on the page, no sound file); a
 * filter that moved with the speed is the loop's playing speed now. Each layer is a bed: off the output while it is silent
 * (no intake off the throttle, no tyres standing still). With light sound (H.light()) an engine is its note and its tyres only.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SoundRecipes = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- Footsteps ----------
  // The game's softness: sneaking .45, walking .8, a soft landing .5-.7, running 1.2, a jump's landing up to 1.6.
  function gait(soft) {return soft >= 1.35 ? 'land' : soft >= 1.05 ? 'run' : soft >= .6 ? 'walk' : 'sneak';}
  // Each surface: heel = the low thump [low-pass Hz, peak, decay s]; tex = the surface's own sound [filter, Hz, Q, peak,
  // attack s, decay s]; grains = small crunches in one train [count, low Hz, high Hz, peak, spacing s, length s];
  // tone = a hollow body [Hz, peak, decay s]; ring = metal partials [[Hz, peak, decay s]]; toe = the toe's share.
  const STEP = {
    asphalt: {heel: [300, .5, .05], tex: ['bandpass', 1700, .8, .3, .002, .055], grains: [3, 2600, 6500, .16, .011, .006], toe: .5},
    grass: {heel: [200, .4, .07], tex: ['highpass', 1800, .4, .11, .01, .12], grains: [6, 2200, 6500, .1, .017, .014], toe: .55},
    gravel: {heel: [280, .38, .05], tex: ['bandpass', 2200, .6, .14, .004, .08], grains: [10, 1400, 6500, .36, .011, .01], toe: .65},
    sand: {heel: [240, .5, .065], tex: ['lowpass', 1500, 0, .45, .008, .1], grains: [4, 1800, 4200, .07, .02, .014], toe: .5},
    snow: {heel: [220, .36, .08], tex: ['bandpass', 1400, .7, .12, .012, .11], grains: [13, 1200, 3300, .3, .012, .012], toe: .45},
    wood: {heel: [420, .5, .05], tex: ['bandpass', 620, 2, .38, .002, .07], tone: [150, .24, .08], toe: .5, creak: .12},
    tile: {heel: [450, .4, .03], tex: ['bandpass', 3300, 1.4, .38, .001, .028], tone: [220, .14, .045], toe: .6},
    stone: {heel: [400, .45, .035], tex: ['bandpass', 2700, 1.2, .36, .001, .032], grains: [2, 3200, 6500, .12, .01, .005], tone: [180, .16, .05], toe: .5},
    metal: {heel: [320, .5, .05], tex: ['bandpass', 1300, 2.5, .3, .001, .05], ring: [[430, .1, .28], [1160, .06, .18], [2390, .03, .1]], toe: .5},
    terrain: {heel: [230, .45, .06], tex: ['bandpass', 1200, .6, .2, .006, .08], grains: [4, 1800, 5200, .1, .016, .01], toe: .5}
  };
  const SURFACE_ALIAS = {apron: 'asphalt', portal: 'asphalt', gym: 'tile', mat: 'sand'};
  // sneak: quiet and slow; walk: heel then toe; run: harder, shorter, the toe close behind; land: a heavy heel, no toe.
  const GAIT = {sneak: {level: .42, heel: .7, attack: 2, decay: 1.25, toe: 0, toeAt: 0}, walk: {level: 1, heel: 1, attack: 1, decay: 1, toe: 1, toeAt: .075},
    run: {level: 1.3, heel: 1.3, attack: .6, decay: .8, toe: .7, toeAt: .045}, land: {level: 1.6, heel: 2, attack: .7, decay: 1.5, toe: 0, toeAt: 0}};
  const STEP_LEVEL = .42;// the whole footstep family (before: asphalt peaked at -35 dBFS, grass at -41: hard to hear over the street)
  // A concrete plan for one footstep (pure; rnd() in 0..1): every number a player would hear vary a little each step.
  function stepPlan(surface, soft = 1, rnd = Math.random) {
    const name = STEP[surface] ? surface : STEP[SURFACE_ALIAS[surface]] ? SURFACE_ALIAS[surface] : 'terrain', S = STEP[name], g = gait(soft), G = GAIT[g];
    const v = (a, b) => a + (b - a) * rnd(), level = STEP_LEVEL * G.level * v(.82, 1.12) * clamp(soft / ({sneak: .45, walk: .8, run: 1.2, land: 1.4}[g]), .7, 1.25);
    const plan = {surface: name, gait: g, level, pan: v(-.07, .07),
      heel: {f: S.heel[0] * v(.85, 1.2) * (g === 'run' ? 1.15 : 1), peak: S.heel[1] * G.heel, attack: .0025 * G.attack, decay: S.heel[2] * G.decay * v(.85, 1.15)},
      tex: {type: S.tex[0], f: S.tex[1] * v(.85, 1.18) * (g === 'run' ? 1.12 : g === 'sneak' ? .9 : 1), q: S.tex[2], peak: S.tex[3] * v(.8, 1.15), attack: Math.max(.0012, S.tex[4] * G.attack), decay: S.tex[5] * G.decay * v(.85, 1.2)},
      grains: [], tone: null, ring: null, creak: null, toe: null};
    if (S.grains && S.grains[0]) {
      const [n0, lo, hi, pk, sp, len] = S.grains, n = Math.max(1, Math.round(n0 * (g === 'sneak' ? .6 : g === 'run' ? .8 : 1) * v(.8, 1.2)));
      let at = .003 + v(0, .006);for (let i = 0; i < n; i++) {plan.grains.push({at, f: lo + (hi - lo) * rnd(), peak: pk * v(.4, 1) * (1 - .5 * i / n), len: len * v(.6, 1.3)});at += sp * v(.6, 1.5);}
    }
    if (S.tone) plan.tone = {f: S.tone[0] * v(.9, 1.12), peak: S.tone[1] * G.heel, decay: S.tone[2] * G.decay};
    if (S.ring) plan.ring = S.ring.map(([f, pk, d]) => ({f: f * v(.97, 1.04), peak: pk * v(.7, 1.1) * G.heel, decay: d * G.decay}));
    if (S.creak && g === 'walk' && rnd() < S.creak) plan.creak = {at: v(.04, .09), f: v(32, 48), peak: .12, len: v(.12, .2)};
    if (G.toe > 0 && S.toe > 0) plan.toe = {at: G.toeAt * v(.8, 1.25), peak: S.toe * G.toe * v(.7, 1.1)};
    return plan;
  }

  // ---------- Crashes ----------
  // How hard a vehicle hit something (m/s): 0 nothing, 1 a bump, 2 a knock, 3 a crunch, 4 a smash with glass.
  function crashTier(speed) {const v = Math.abs(Number(speed) || 0);return v < 1 ? 0 : v < 4 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4;}

  // ---------- Car gearbox (for the engine note only) ----------
  // Five gears like a small hatchback: m/s per 1000 rpm in each gear. Up at 2,600 rpm when cruising and up to 5,600 at full
  // throttle; down under 1,300; while a shift is on (0.22 s) the throttle is cut and the rpm falls to the next gear.
  const GEARS = [2.1, 3.7, 5.4, 7.1, 8.8];
  function carGear(st, speed, throttle = 0, dt = 1 / 30) {
    const v = Math.abs(Number(speed) || 0), th = clamp(Number(throttle) || 0, 0, 1);dt = clamp(Number(dt) || 0, 0, .3);
    if (!st.gear) {st.gear = 1;st.rpm = 800;st.shiftT = 0;}
    const idle = 800, red = 6200, rpmIn = g => v / GEARS[g - 1] * 1000;
    let shifted = 0;
    if (st.shiftT > 0) st.shiftT = Math.max(0, st.shiftT - dt);
    else {
      const up = 2600 + 3000 * th;
      if (st.gear < GEARS.length && rpmIn(st.gear) > up) {st.gear++;st.shiftT = .22;shifted = 1;}
      else if (st.gear > 1 && rpmIn(st.gear) < (th > .7 ? 2200 : 1300)) {st.gear--;st.shiftT = .18;shifted = -1;}
    }
    if (v < .3 && th < .05) st.gear = 1;
    // The clutch slips below about 2 m/s: the engine runs on its own (idle, or revving with the throttle).
    const wheel = rpmIn(st.gear), free = idle + th * 2200, slip = clamp(1 - v / 2, 0, 1), target = Math.min(red, Math.max(idle, wheel * (1 - slip) + free * slip, st.gear === 1 ? 0 : idle));
    st.rpm += (target - st.rpm) * Math.min(1, dt * (st.shiftT > 0 ? 9 : 7));
    return {rpm: st.rpm, gear: st.gear, cut: st.shiftT > 0, shifted};
  }

  // ---------- Engines ----------
  // Piston engines: one oscillator at the engine's cycle frequency (rpm / 120: two turns of the crank) with a made-up
  // spectrum: strong firing harmonics (multiples of the cylinder count), weaker uneven ones (the lope and roughness of a
  // real engine), random but fixed phases. Exhaust low-pass, combustion noise beating with the engine itself, intake
  // noise under load; and the road: tyre rumble and wind that grow with speed (were missing).
  const ENGINES = {
    car: {cyl: 4, idle: 800, max: 6200, n: 220, tilt: .85, rough: .22, gain: .26, lp: [380, 2600], q: 3, noise: .28, intake: .05, road: .07, wind: .055, jitter: 12},
    bike: {cyl: 4, idle: 1300, max: 11500, n: 150, tilt: .75, rough: .16, gain: .3, lp: [600, 4200], q: 4, noise: .25, intake: .07, road: .03, wind: .09, jitter: 20},
    moped: {cyl: 1, idle: 1800, max: 8500, n: 200, tilt: .7, rough: .5, gain: .2, lp: [700, 3200], q: 5, noise: .35, intake: .03, road: .02, wind: .05, jitter: 40},
    // Diesels (span: the car gearbox's 800..6200 rpm is fitted to this engine's own range): lower, rougher, more clatter.
    van: {cyl: 4, idle: 750, max: 4400, n: 220, tilt: .7, rough: .42, gain: .27, lp: [300, 1900], q: 2.5, noise: .5, intake: .03, road: .085, wind: .065, jitter: 14, span: true},
    lorry: {cyl: 6, idle: 600, max: 2600, n: 240, tilt: .65, rough: .38, gain: .3, lp: [240, 1500], q: 2, noise: .55, intake: .04, road: .1, wind: .07, jitter: 9, span: true},
    ecar: {motor: 'ecar'}// electric: no pistons, see MOTORS
  };
  // The engine kind of a car type (game-parking.js TYPES; pure): the electric hatchback and saloon, the diesels, the rest.
  function carEngine(type) {return type === 'hatch' || type === 'sedan' ? 'ecar' : type === 'van' || type === 'pickup' ? 'van' : type === 'lorry' ? 'lorry' : 'car';}
  // The engine's harmonic amplitudes and phases (pure; rnd() in 0..1): [real, imag] for createPeriodicWave.
  function engineWave(spec, rnd = Math.random) {
    const n = spec.n, real = new Float32Array(n + 1), imag = new Float32Array(n + 1);
    for (let k = 1; k <= n; k++) {
      const firing = k % spec.cyl === 0, m = k / spec.cyl;
      let a = firing ? 1 / Math.pow(m, spec.tilt) : spec.rough * (.5 + rnd()) / Math.pow(Math.max(1, m), spec.tilt + .2);
      if (k < spec.cyl) a = spec.rough * .8;// below the firing order: the slow lope
      const ph = rnd() * 2 * Math.PI;real[k] = a * Math.cos(ph);imag[k] = a * Math.sin(ph);
    }
    return {real, imag};
  }
  // ---------- Noise loops, filtered once (issue #333) ----------
  // name: [filter, Hz, Q] as the live filter was (Web Audio's own formulas: a low-pass's Q is in dB, a band-pass's is not).
  const BAKED = {comb: ['bandpass', 1100, .7], intake: ['bandpass', 2400, 1.2], road: ['lowpass', 400, 0], wind: ['bandpass', 900, .35]};
  const BAKE_S = 2;
  function biquad(type, f, q, sr) {
    const w = 2 * Math.PI * clamp(f, 1, sr * .45) / sr, c = Math.cos(w), sn = Math.sin(w), a = type === 'lowpass' ? sn / (2 * Math.pow(10, q / 20)) : sn / (2 * Math.max(1e-3, q));
    const b = type === 'lowpass' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [a, 0, -a];
    return [b[0] / (1 + a), b[1] / (1 + a), b[2] / (1 + a), -2 * c / (1 + a), (1 - a) / (1 + a)];
  }
  // `secs` of white noise through that filter (pure). The filter runs over the noise twice and the second round is kept:
  // the end of the loop runs into its start as if the noise went round for ever (no click at the seam).
  function bakeNoise(sr, type, f, q, secs = BAKE_S, rnd = Math.random) {
    const n = Math.max(8, Math.round(sr * secs)), x = new Float32Array(n), y = new Float32Array(n), [b0, b1, b2, a1, a2] = biquad(type, f, q, sr);
    for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;x2 = x1;x1 = x[i];y2 = y1;y1 = v;y[i] = v;}
    return y;
  }
  // A looping source of one of them (made when first needed, kept for the context: 2 s of mono each).
  const loopBufs = new WeakMap();
  function noiseLoop(H, name) {
    const ctx = H.ctx;let L = loopBufs.get(ctx);if (!L) loopBufs.set(ctx, L = {});
    if (!L[name]) {const [type, f, q] = BAKED[name], d = bakeNoise(ctx.sampleRate, type, f, q), b = ctx.createBuffer(1, d.length, ctx.sampleRate);b.getChannelData(0).set(d);L[name] = b;}
    const s = ctx.createBufferSource();s.buffer = L[name];s.loop = true;return s;
  }
  // A filter that glided to `f` Hz is the loop played at f / (the Hz it was filtered at); a wider band of the same noise is
  // louder by the root of that, so the level gets it too. tune(source, name, f, t, tau) -> that factor for the level.
  function tune(H, s, name, f, t, tau) {const r = f / BAKED[name][1];if (s.playbackRate) {if (t === undefined) s.playbackRate.value = r;else H.glide(s.playbackRate, r, t, tau);}return Math.sqrt(r);}
  const thin = H => !!(H.light && H.light());
  const unbed = (H, ...gs) => {if (H.unbed) for (const g of gs) H.unbed(g);};
  const QUIET = 2e-4;// a layer under this level (-74 dB) is not heard: it counts as silent, so its bed goes off the output

  function seeded(seed) {let s = seed >>> 0 || 1;return () => {s ^= s << 13;s >>>= 0;s ^= s >> 17;s ^= s << 5;s >>>= 0;return s / 4294967296;};}
  const waves = new WeakMap();
  function engine(H, kind) {
    const spec = ENGINES[kind];if (!spec) return null;
    if (spec.motor) {const m = motor(H, spec.motor);return {spec: MOTORS[spec.motor], set: (rpm, throttle = 0, speed = 0, brake = 0) => m.set(0, throttle, speed, brake), stop: m.stop};}
    const ctx = H.ctx, t = H.now(), fit = spec.span ? (spec.max - spec.idle) / 5400 : 1;
    let W = waves.get(ctx);if (!W) {W = {};waves.set(ctx, W);}
    if (!W[kind]) {const w = engineWave(spec, seeded(kind.length * 7919 + spec.cyl));W[kind] = ctx.createPeriodicWave(w.real, w.imag);}
    const osc = ctx.createOscillator();osc.setPeriodicWave(W[kind]);
    const lp = ctx.createBiquadFilter();lp.type = 'lowpass';lp.Q.value = spec.q;
    const g = ctx.createGain();g.gain.value = 0;
    // Combustion noise, its loudness beating with the engine's own waveform (no extra oscillator). The noise's level
    // (spec.noise) is in the two gains that set it; `am` is a bed on the exhaust filter (light sound: no combustion noise).
    const cn = noiseLoop(H, 'comb'), am = ctx.createGain(), depth = ctx.createGain();
    am.gain.value = .35 * spec.noise;depth.gain.value = .3 * spec.noise;
    osc.connect(depth).connect(am.gain);cn.connect(am).connect(lp);osc.connect(lp);lp.connect(g);H.out(g);H.bed(am, am, lp, false);// (false: am.gain stays at audio rate, the engine's wave beats on it)
    // Intake under load.
    const inS = noiseLoop(H, 'intake'), iG = ctx.createGain();iG.gain.value = 0;inS.connect(iG);H.out(H.bed(iG));
    // The road: tyre rumble (low) and wind (wide, from about 40 km/h).
    const rdS = noiseLoop(H, 'road'), rG = ctx.createGain();rG.gain.value = 0;tune(H, rdS, 'road', 160);rdS.connect(rG);H.out(H.bed(rG));
    const wdS = noiseLoop(H, 'wind'), wG = ctx.createGain();wG.gain.value = 0;tune(H, wdS, 'wind', 450);wdS.connect(wG);H.out(H.bed(wG));
    H.kr(osc.frequency, lp.frequency, g.gain, depth.gain, rdS.playbackRate, wdS.playbackRate);// (not am.gain)
    const src = [osc, cn, inS, rdS, wdS];osc.start(t);for (const x of src.slice(1)) x.start(t, H.rand(0, BAKE_S * .9));
    const pace = H.pacer();let lastRpm = 0, dipT = 0, jit = 0;
    return {
      spec,
      // set(rpm, throttle 0..1, speed m/s (optional: tyres and wind), brake 0..1)
      set(rpm, throttle = 0, speed = 0, brake = 0) {
        const tt = H.now(), k = pace(), f = Math.max(.03, k), q = Math.max(.05, k);
        rpm = H.fin(rpm, spec.idle);if (spec.span) rpm = spec.idle + (rpm - 800) * fit;rpm = Math.max(200, rpm);throttle = clamp(H.fin(throttle), 0, 1);speed = Math.abs(H.fin(speed));
        // A quick fall of the revs under power is a gear change: the note dips for a moment.
        if (lastRpm && lastRpm - rpm > 140 * fit && speed > 2) dipT = tt + .14;lastRpm = rpm;
        jit += (H.rand(-1, 1) * spec.jitter - jit) * .3;// the idle is never quite still
        const r = rpm / spec.max, dip = tt < dipT ? .8 : 1, few = thin(H);// light sound: the engine's note and the tyres only
        H.glide(osc.frequency, (rpm + jit * (1 - r)) / 120, tt, f);
        H.glide(lp.frequency, spec.lp[0] + spec.lp[1] * (.25 + .75 * throttle) * Math.min(1, r + .15), tt, q);
        H.glide(g.gain, spec.gain * (.4 + .6 * throttle) * (.65 + .35 * r) * dip, tt, q);
        H.glide(am.gain, few ? 0 : spec.noise * (.25 + .2 * throttle), tt, q);H.glide(depth.gain, few ? 0 : .3 * spec.noise, tt, q);
        H.glide(iG.gain, few ? 0 : spec.intake * throttle * Math.pow(r, 1.3) * dip, tt, q);
        const sv = Math.min(1.3, speed / 30), rl = spec.road * Math.pow(sv, 1.1) * (1 + .4 * clamp(brake, 0, 1)) * tune(H, rdS, 'road', 160 + speed * 22, tt, q);
        H.glide(rG.gain, rl < QUIET ? 0 : rl, tt, q);
        const wl = spec.wind * Math.min(1.4, Math.pow(speed / 35, 2)) * tune(H, wdS, 'wind', 450 + speed * 28, tt, q);
        H.glide(wG.gain, few || wl < QUIET ? 0 : wl, tt, q);
      },
      stop() {const tt = H.now();for (const x of [g, am, depth, iG, rG, wG]) H.glide(x.gain, 0, tt, .15);setTimeout(() => {for (const s of src) try {s.stop();} catch {}unbed(H, am, iG, rG, wG);for (const x of [g, am, iG, rG, wG]) try {x.disconnect();} catch {}}, 900);}
    };
  }

  // ---------- Electric motors: the electric car, the bus, the tram, the metro, a train (as the one who rides hears it) ----------
  // whine = the motor and its gears [wave, Hz standing, Hz per m/s, second partial, low-pass Hz, level coasting, level under
  // power]; rumble = tyres or wheels [level at top speed, low-pass Hz standing, Hz per m/s]; wind = level at top speed;
  // clack = the rail joints and points under the bogies [level, metres between]; top = m/s at level 1 (callers without a speed).
  const MOTORS = {
    ecar: {whine: ['triangle', 90, 34, 2.01, 2600, .004, .03], rumble: [.46, 150, 22], wind: .11, top: 30},
    ebus: {whine: ['triangle', 70, 30, 1.5, 1800, .008, .04], rumble: [.5, 120, 22], wind: .035, top: 14},
    tram: {whine: ['sawtooth', 110, 42, 2, 1500, .008, .04], rumble: [.55, 110, 26], wind: .02, clack: [.28, 9], top: 14},
    metro: {whine: ['sawtooth', 90, 36, 2, 1300, .008, .04], rumble: [.66, 100, 22], wind: .06, clack: [.24, 11], top: 14},
    train: {whine: ['sawtooth', 70, 14, 3, 1200, .006, .03], rumble: [.6, 90, 9], wind: .09, clack: [.2, 19], top: 40}
  };
  // Two short thumps a period (the two axles of a bogie): the shape the rail-joint noise is switched with (pure).
  function clackWave(n = 40) {
    const real = new Float32Array(n + 1), imag = new Float32Array(n + 1), gap = .11;
    for (let k = 1; k <= n; k++) {const w = .5 + .5 * Math.cos(Math.PI * k / (n + 1));real[k] = w * (1 + Math.cos(2 * Math.PI * k * gap));imag[k] = w * Math.sin(2 * Math.PI * k * gap);}
    return {real, imag};
  }
  function motor(H, kind) {
    const M = MOTORS[kind] || MOTORS.ecar, ctx = H.ctx, t = H.now(), W = M.whine;
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), o2G = ctx.createGain(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = W[0];o2.type = 'sine';o2G.gain.value = .45;lp.type = 'lowpass';lp.frequency.value = W[4];lp.Q.value = .5;g.gain.value = 0;o.frequency.value = W[1];o2.frequency.value = W[1] * W[3];
    o.connect(lp);o2.connect(o2G).connect(lp);lp.connect(g);H.out(g);
    // Tyres or wheels, and the wind: loops of noise filtered once, each a bed (issue #333).
    const rdS = noiseLoop(H, 'road'), rG = ctx.createGain(), wdS = noiseLoop(H, 'wind'), wG = ctx.createGain();
    rG.gain.value = 0;wG.gain.value = 0;tune(H, rdS, 'road', M.rumble[1]);tune(H, wdS, 'wind', 700);
    rdS.connect(rG);H.out(H.bed(rG));wdS.connect(wG);H.out(H.bed(wG));
    const src = [o, o2], loops = [rdS, wdS], outs = [g, rG, wG], bedded = [rG, wG];let C = null;
    if (M.clack) {
      // The noise of the joints goes through a gain that an oscillator with the two-thump shape opens (audio rate: not k-rate).
      const w = clackWave(), n = H.noise(), co = ctx.createOscillator(), depth = ctx.createGain(), cG = ctx.createGain(), clp = ctx.createBiquadFilter(), cOut = ctx.createGain();
      co.setPeriodicWave(ctx.createPeriodicWave(w.real, w.imag));co.frequency.value = 1;depth.gain.value = 1;cG.gain.value = .04;clp.type = 'lowpass';clp.frequency.value = 330;clp.Q.value = 1.2;cOut.gain.value = 0;
      co.connect(depth).connect(cG.gain);n.connect(clp).connect(cG).connect(cOut);H.out(H.bed(cOut));H.kr(co.frequency);src.push(co, n);outs.push(cOut);bedded.push(cOut);C = {co, cOut};
    }
    H.kr(o.frequency, o2.frequency, g.gain, rdS.playbackRate, wdS.playbackRate);for (const s of src) s.start(t);for (const s of loops) s.start(t, H.rand(0, BAKE_S * .9));
    const pace = H.pacer();
    return {
      spec: M,
      // set(level 0..1.3 of the top speed, power 0..1, speed m/s (optional: instead of the level), brake 0..1)
      set(level, power = 0, speed, brake = 0) {
        const tt = H.now(), k = Math.max(.06, pace()), v = speed === undefined ? clamp(H.fin(level), 0, 1.5) * M.top : Math.abs(H.fin(speed)), sv = v / M.top, f = W[1] + W[2] * v;
        power = Math.max(clamp(H.fin(power), 0, 1), .6 * clamp(H.fin(brake), 0, 1));// braking feeds power back: the motor sings then too
        H.glide(o.frequency, f, tt, k);H.glide(o2.frequency, f * W[3], tt, k);
        H.glide(g.gain, (W[5] + W[6] * power) * Math.min(1, v / 2 + .12), tt, k);
        const few = thin(H), rl = M.rumble[0] * Math.pow(Math.min(1.3, sv), 1.1) * tune(H, rdS, 'road', M.rumble[1] + M.rumble[2] * v, tt, k);// light sound: the motor and the wheels only
        H.glide(rG.gain, rl < QUIET ? 0 : rl, tt, k);
        const wl = M.wind * Math.min(1.5, sv * sv) * tune(H, wdS, 'wind', 450 + v * 28, tt, k);
        H.glide(wG.gain, few || wl < QUIET ? 0 : wl, tt, k);
        if (C) {H.glide(C.co.frequency, Math.max(.15, v / M.clack[1]), tt, k);H.glide(C.cOut.gain, few ? 0 : M.clack[0] * Math.min(1, v / 5), tt, k);}
      },
      stop() {const tt = H.now();for (const x of outs) H.glide(x.gain, 0, tt, .15);setTimeout(() => {for (const s of [...src, ...loops]) try {s.stop();} catch {}unbed(H, ...bedded);for (const x of outs) try {x.disconnect();} catch {}}, 900);}
    };
  }

  // ---------- One-shot building blocks (inside a voice V) ----------
  function kit(H, V, sink) {
    const ctx = H.ctx;
    const filt = (type, f, q) => {const b = ctx.createBiquadFilter();b.type = type;b.frequency.value = f;b.Q.value = q;return b;};
    // Noise through a filter, with an attack / decay envelope.
    const burst = (at, type, f, q, peak, attack, decay) => {const s = H.noise(false), b = filt(type, f, q), e = ctx.createGain();e.gain.value = 0;s.connect(b).connect(e);sink(e);H.env(e, at, peak, attack, decay);H.play(V, s, at, at + attack + decay + .03);return {s, b, e};};
    // A tone gliding f0 -> f1.
    const tone = (at, type, f0, f1, peak, attack, decay, dest) => {const o = ctx.createOscillator(), e = ctx.createGain();e.gain.value = 0;o.type = type;o.frequency.setValueAtTime(f0, at);o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + attack + decay);o.connect(e);if (dest) e.connect(dest);else sink(e);H.env(e, at, peak, attack, decay);H.play(V, o, at, at + attack + decay + .03);return {o, e};};
    // Many small crackles in ONE noise source + filter + gain (grains never overlap): cheap rubble, gravel, glass.
    const grains = (at, type, q, list, dest) => {
      const s = H.noise(false), b = filt(type, list.length ? list[0].f : 2000, q), e = ctx.createGain();e.gain.value = 0;s.connect(b).connect(e);if (dest) e.connect(dest);else sink(e);
      let end = at, last = at;
      for (const gr of list) {const a = Math.max(last, at + gr.at), p = gr.peak, L = Math.max(.003, gr.len);b.frequency.setValueAtTime(gr.f, a);e.gain.setValueAtTime(0, a);e.gain.linearRampToValueAtTime(p, a + .0007);e.gain.linearRampToValueAtTime(p * .3, a + L * .35);e.gain.linearRampToValueAtTime(0, a + L);last = end = a + L;}
      H.play(V, s, at, end + .02);return {s, b, e};
    };
    // A ringing partial (sine, exponential decay).
    const ring = (at, f, peak, decay, dest) => tone(at, 'sine', f, f * .998, peak, .002, decay, dest);
    return {filt, burst, tone, grains, ring};
  }
  const R = (H, a, b) => H.rand(a, b);

  // ---------- Footstep ----------
  function footstep(H, surface, inStair = false, soft = 1) {
    const ctx = H.ctx, p = stepPlan(surface, H.fin(soft, 1), Math.random), t = H.now() + .002, V = H.voice(), verb = inStair ? .9 : p.surface === 'tile' || p.surface === 'wood' ? .06 : 0;
    const P = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();if (P.pan) P.pan.value = p.pan;
    const lvl = ctx.createGain();lvl.gain.value = p.level;lvl.connect(P);H.vsend(V, P, verb);
    const K = kit(H, V, e => e.connect(lvl)), dest = lvl;
    // One noise source feeds the heel, the texture and the toe (they are different bands of it).
    const end = t + Math.max(p.heel.attack + p.heel.decay, p.tex.attack + p.tex.decay, p.toe ? p.toe.at + p.tex.decay * .7 + .002 : 0) + .03, s = H.noise(false);
    const band = (type, f, q, peak, at, attack, decay) => {const b = K.filt(type, f, q), e = ctx.createGain();e.gain.value = 0;s.connect(b).connect(e);e.connect(dest);H.env(e, at, peak, attack, decay);return b;};
    band('lowpass', p.heel.f, 0, p.heel.peak, t, p.heel.attack, p.heel.decay);
    band(p.tex.type, p.tex.f, p.tex.q, p.tex.peak, t + .001, p.tex.attack, p.tex.decay);
    if (p.toe) {const at = t + p.toe.at;band(p.tex.type, p.tex.f * 1.15, p.tex.q, p.tex.peak * p.toe.peak, at, .0015, p.tex.decay * .7);band('lowpass', p.heel.f * 1.3, 0, p.heel.peak * p.toe.peak * .5, at, .002, p.heel.decay * .6);}
    H.play(V, s, t, end);
    if (p.grains.length) K.grains(t, 'bandpass', 1.2, p.grains, dest);
    if (p.tone) K.tone(t, 'sine', p.tone.f * 1.25, p.tone.f, p.tone.peak, .002, p.tone.decay, dest);
    if (p.ring) for (const r of p.ring) K.ring(t + .001, r.f, r.peak, r.decay, dest);
    if (p.creak) {const o = ctx.createOscillator(), b = K.filt('bandpass', 900, 5), e = ctx.createGain();o.type = 'sawtooth';o.frequency.setValueAtTime(p.creak.f, t + p.creak.at);o.frequency.linearRampToValueAtTime(p.creak.f * 1.4, t + p.creak.at + p.creak.len);o.connect(b).connect(e);e.connect(dest);H.env(e, t + p.creak.at, p.creak.peak, .03, p.creak.len);H.play(V, o, t + p.creak.at, t + p.creak.at + p.creak.len + .06);}
    H.commit(V);
    return p;
  }

  // ---------- One-shot effects that were improved (sfx names; the rest stay in game-audio.js) ----------
  // Each: (H, V, t, level, opts, sink) with sink(node) = into the voice (with its echo share).
  const SFX = {
    // A soft UI tick (menus, buttons: the most played effect; was a 20 ms noise tick at -35 dBFS).
    click(H, V, t, L, o, sink) {const K = kit(H, V, sink), f = R(H, 1750, 1950);K.tone(t, 'triangle', f, f * .7, .075 * L, .002, .028);K.burst(t, 'highpass', 4500, .7, .02 * L, .0015, .008);},
    // A countdown / notice beep: a round sine-triangle blend instead of a harsh square.
    beep(H, V, t, L, o, sink) {const K = kit(H, V, sink), lp = K.filt('lowpass', 3500, 0);sink(lp);K.tone(t, 'triangle', 1318, 1316, .13 * L, .006, .11, lp);K.tone(t, 'sine', 2636, 2632, .03 * L, .004, .06, lp);},
    // A success / arrival chime: two bell strokes with real bell partials.
    ding(H, V, t, L, o, sink) {const K = kit(H, V, sink);for (const [f, at, pk] of [[1568, 0, .1], [1245, .26, .085]]) {K.ring(t + at, f, pk * L, .9);K.ring(t + at, f * 2.01, pk * .35 * L, .45);K.ring(t + at, f * 2.76, pk * .18 * L, .25);K.burst(t + at, 'highpass', 5000, .7, pk * .25 * L, .0008, .01);}},
    // A locked door / "no": the handle rattles twice against the latch.
    locked(H, V, t, L, o, sink) {const K = kit(H, V, sink);for (let i = 0; i < 2; i++) {const at = t + i * R(H, .11, .14);K.burst(at, 'lowpass', 500, 0, .25 * L, .002, .06);K.burst(at + .004, 'bandpass', 2600, 4, .13 * L, .0008, .02);K.ring(at, R(H, 1180, 1260), .025 * L, .06);}},
    // The till: a bright "ching" (bell partials), the drawer rolling out and a few coins.
    register(H, V, t, L, o, sink) {
      L *= .55;const K = kit(H, V, sink);K.burst(t, 'bandpass', 2400, 3, .12 * L, .001, .015);
      for (const [f, pk, d] of [[2640, .12, .7], [3960, .07, .45], [5310, .04, .3], [1760, .05, .5]]) K.ring(t + .03, f, pk * L, d);
      const dr = K.burst(t + .12, 'bandpass', 300, 1.2, .35 * L, .03, .2);dr.b.frequency.setValueAtTime(260, t + .12);dr.b.frequency.linearRampToValueAtTime(520, t + .3);K.burst(t + .33, 'lowpass', 220, 0, .45 * L, .002, .1);
      const g = [];let at = .36;for (let i = 0; i < 5; i++) {g.push({at, f: R(H, 4000, 7000), peak: R(H, .05, .12) * L, len: R(H, .01, .03)});at += R(H, .02, .06);}K.grains(t, 'bandpass', 6, g);
    },
    // A coin: two bright, rounded notes with a little shimmer.
    coin(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.ring(t, 1319, .11 * L, .14);K.ring(t, 2638, .03 * L, .08);K.ring(t + .085, 1760, .12 * L, .35);K.ring(t + .085, 3520, .035 * L, .2);K.ring(t + .085, 5270, .015 * L, .12);},
    // Something heavy lands (catching, dropping, bumps): a body thump, a low pitch drop and a soft contact click.
    thud(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.burst(t, 'lowpass', R(H, 220, 300), 0, .22 * L, .003, R(H, .1, .14));K.tone(t, 'sine', R(H, 110, 130), 55, .14 * L, .003, .12);K.burst(t, 'bandpass', 1200, 1, .03 * L, .001, .02);},
    // A hit (fists, a car's soft bump): a sharper thump.
    hit(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.burst(t, 'lowpass', 520, 0, .45 * L, .002, .13);K.tone(t, 'sine', 160, 70, .25 * L, .002, .1);K.burst(t, 'bandpass', 1800, 1.2, .1 * L, .001, .03);},
    // People cheering: a swelling "aah" of many voices (noise through two vowel formants), some voices and hand claps.
    cheer(H, V, t, L, o, sink) {cheerCore(H, V, t, L * .75, sink, 1.6, 4, 10);},
    crowd(H, V, t, L, o, sink) {cheerCore(H, V, t, L * 1.1, sink, 3.2, 6, 22);},
    // A car door: the door's body thump, the latch, a little rattle.
    carDoor(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.burst(t, 'lowpass', 240, 0, .6 * L, .004, .2);K.tone(t, 'sine', 85, 42, .4 * L, .003, .18);K.burst(t + .008, 'bandpass', 2600, 3, .2 * L, .0008, .025);K.ring(t + .01, R(H, 640, 700), .03 * L, .12);K.burst(t + .03, 'bandpass', 900, 1.5, .08 * L, .002, .08);},
    // A house door: the handle and latch, then a soft creak while it swings.
    doorOpen(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.burst(t, 'bandpass', 2200, 3, .18 * L, .001, .03);K.ring(t + .002, 1500, .03 * L, .06);creak(H, V, K, sink, t + .12, R(H, 38, 52), .55, .1 * L);K.burst(t + .1, 'bandpass', 600, 1, .05 * L, .05, .4);},
    doorClose(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.burst(t, 'lowpass', 180, 0, .55 * L, .004, .22);K.tone(t, 'sine', 95, 48, .3 * L, .003, .18);K.burst(t + .012, 'bandpass', 2400, 3, .18 * L, .0008, .03);K.ring(t + .014, 1700, .025 * L, .05);},
    // A car horn: two disc horns a third apart (about 420 and 525 Hz), buzzy, through the horn's bell.
    horn(H, V, t, L, o, sink) {
      const K = kit(H, V, sink), bp = K.filt('peaking', 2200, 1.2), lp = K.filt('lowpass', 4200, 0), d = .48;bp.gain.value = 8;bp.connect(lp);sink(lp);
      for (const f of [420, 524]) {const x = H.ctx.createOscillator(), e = H.ctx.createGain();x.type = 'sawtooth';x.frequency.value = f * R(H, .995, 1.005);x.connect(e).connect(bp);e.gain.value = 0;e.gain.setValueAtTime(0, t);e.gain.linearRampToValueAtTime(.055 * L, t + .012);e.gain.setValueAtTime(.055 * L, t + d);e.gain.linearRampToValueAtTime(0, t + d + .05);H.play(V, x, t, t + d + .07);}
    },
    // Into the water: the slap, the spray and a few bubbles.
    splash(H, V, t, L, o, sink) {
      const K = kit(H, V, sink);K.burst(t, 'lowpass', 600, 0, .5 * L, .006, .35);K.burst(t + .01, 'bandpass', 2600, .5, .22 * L, .01, .5);
      const g = [];let at = .03;for (let i = 0; i < 14; i++) {g.push({at, f: R(H, 1500, 6000), peak: R(H, .05, .16) * L, len: R(H, .01, .04)});at += R(H, .015, .05);}K.grains(t, 'bandpass', 1.5, g);
      for (let i = 0; i < 3; i++) {const at2 = t + R(H, .08, .35), f = R(H, 350, 800);K.tone(at2, 'sine', f, f * 1.9, .07 * L, .003, .05);}
    },
    // A big crash: the boom, crunching metal (ringing partials), breaking glass and debris.
    crash(H, V, t, L, o, sink) {crashCore(H, V, t, L, sink, 4);},
    // A vehicle hits something; how it sounds goes by speed (opts.speed m/s): bump, knock, crunch, smash.
    carHit(H, V, t, L, o, sink) {const tier = crashTier(o.speed);if (tier) crashCore(H, V, t, L, sink, tier, Math.abs(o.speed));},
    // A jump's landing: the body's thump and the shoes' slap (the footstep comes with it).
    jumpLand(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.burst(t, 'lowpass', 170, 0, .55 * L, .003, .16);K.tone(t, 'sine', 90, 48, .32 * L, .003, .14);K.burst(t, 'bandpass', 1100, .8, .1 * L, .002, .05);},
    // Menus and the phone (they were silent): moving the cursor, choosing, going back / closing, a menu opening.
    uiMove(H, V, t, L, o, sink) {const K = kit(H, V, sink), f = R(H, 1180, 1300);K.tone(t, 'sine', f, f * .9, .04 * L, .002, .022);},
    uiSelect(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.tone(t, 'triangle', 1480, 1900, .06 * L, .003, .045);K.tone(t + .012, 'sine', 2960, 3000, .014 * L, .003, .05);},
    uiBack(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.tone(t, 'triangle', 1320, 820, .05 * L, .003, .06);},
    uiOpen(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.tone(t, 'sine', 880, 890, .04 * L, .004, .07);K.tone(t + .055, 'sine', 1320, 1330, .045 * L, .004, .12);},
    // A starter motor turning the engine over a few times before it catches (was one square-wave beep); the engine's own
    // sound comes in under it.
    starter(H, V, t, L, o, sink) {
      const K = kit(H, V, sink), ctx = H.ctx, d = R(H, .5, .62), n = Math.round(d * R(H, 8, 9.5)), f = R(H, 235, 265), bp = K.filt('bandpass', 760, .9), lp = K.filt('lowpass', 2800, 0), e = ctx.createGain(), pk = .11 * L;bp.connect(lp).connect(e);sink(e);
      for (const [m, lv] of [[1, 1], [1.5, .4], [2.02, .3]]) {const x = ctx.createOscillator(), xg = ctx.createGain();x.type = 'sawtooth';xg.gain.value = lv;x.frequency.setValueAtTime(f * m * .9, t);x.frequency.linearRampToValueAtTime(f * m * 1.12, t + d);x.connect(xg).connect(bp);H.play(V, x, t, t + d + .08);}
      // every compression stroke loads the starter: the whine dips, and the engine gives a soft thump
      e.gain.value = 0;e.gain.setValueAtTime(0, t);e.gain.linearRampToValueAtTime(pk, t + .015);const thumps = [];
      for (let i = 0; i < n; i++) {const a = t + .02 + (i + .5) * (d - .03) / n;e.gain.linearRampToValueAtTime(pk * .45, a);e.gain.linearRampToValueAtTime(pk, a + (d - .03) / n * .45);thumps.push({at: a - t, f: R(H, 150, 230), peak: R(H, .2, .32) * L, len: .045});}
      e.gain.linearRampToValueAtTime(pk * .8, t + d);e.gain.linearRampToValueAtTime(0, t + d + .06);K.grains(t, 'lowpass', .7, thumps);
      K.burst(t, 'bandpass', 2600, .8, .03 * L, .02, d);// the gear's whirr
    },
    // An electric car wakes up: two soft notes.
    evReady(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.ring(t, 660, .05 * L, .25);K.ring(t + .14, 990, .055 * L, .45);K.ring(t + .14, 1980, .012 * L, .2);},
    // A shop's sliding doors: the motor's hum, the rollers and the air, a soft stop.
    shopDoor(H, V, t, L, o, sink) {
      const K = kit(H, V, sink), a = K.burst(t, 'bandpass', 750, .6, .1 * L, .1, .5);a.b.frequency.linearRampToValueAtTime(R(H, 1250, 1450), t + .5);
      K.tone(t, 'triangle', 96, 104, .05 * L, .06, .5);K.burst(t, 'lowpass', 300, 0, .05 * L, .05, .5);K.burst(t + .56, 'lowpass', 240, 0, .14 * L, .004, .07);K.burst(t + .562, 'bandpass', 1700, 2, .03 * L, .001, .02);
    },
    // A bus or tram door: the air of the door engine, the leaves folding, the thump at the end.
    busDoor(H, V, t, L, o, sink) {
      const K = kit(H, V, sink), a = K.burst(t, 'highpass', 2800, .5, .13 * L, .012, .4);a.b.frequency.linearRampToValueAtTime(4200, t + .4);
      K.burst(t + .01, 'bandpass', 1100, .8, .07 * L, .02, .35);K.grains(t, 'bandpass', 3, [{at: .16, f: R(H, 700, 1000), peak: .07 * L, len: .03}, {at: R(H, .26, .32), f: R(H, 900, 1300), peak: .06 * L, len: .03}]);
      K.burst(t + .46, 'lowpass', 210, 0, .3 * L, .004, .1);K.tone(t + .46, 'sine', 110, 60, .12 * L, .003, .09);K.burst(t + .465, 'bandpass', 1900, 2.5, .05 * L, .001, .02);
    },
    // A bike or scooter lock opening: two soft beeps and the latch (was two square waves).
    unlock(H, V, t, L, o, sink) {const K = kit(H, V, sink);K.tone(t, 'triangle', 1700, 1702, .09 * L, .004, .07);K.tone(t + .1, 'triangle', 2300, 2302, .09 * L, .004, .1);K.burst(t + .25, 'bandpass', 1300, 3, .22 * L, .002, .05);K.burst(t + .25, 'lowpass', 300, 0, .12 * L, .002, .05);}
  };
  function creak(H, V, K, sink, at, f, len, peak) {const o = H.ctx.createOscillator(), b = K.filt('bandpass', 820, 6), b2 = K.filt('bandpass', 1650, 8), e = H.ctx.createGain();o.type = 'sawtooth';o.frequency.setValueAtTime(f, at);o.frequency.linearRampToValueAtTime(f * 1.5, at + len * .6);o.frequency.linearRampToValueAtTime(f * 1.2, at + len);o.connect(b).connect(e);o.connect(b2).connect(e);sink(e);H.env(e, at, peak, .05, len);H.play(V, o, at, at + len + .08);}
  function cheerCore(H, V, t, L, sink, len, voices, claps) {
    const K = kit(H, V, sink);
    for (const [f, q, pk] of [[750, 3, .5], [1200, 4, .3], [2600, 3, .12]]) {const b = K.burst(t, 'bandpass', f, q, pk * L, len * .18, len * .8);b.b.frequency.linearRampToValueAtTime(f * 1.06, t + len * .3);}
    for (let i = 0; i < voices; i++) {
      const at = t + R(H, 0, .3), f = R(H, 190, 420), o = H.ctx.createOscillator(), vib = H.ctx.createOscillator(), vd = H.ctx.createGain(), b = K.filt('bandpass', R(H, 700, 1100), 2.5), e = H.ctx.createGain(), d = len * R(H, .5, .8);
      o.type = 'sawtooth';o.frequency.setValueAtTime(f, at);o.frequency.linearRampToValueAtTime(f * R(H, 1.25, 1.5), at + .18);o.frequency.linearRampToValueAtTime(f * R(H, 1.05, 1.2), at + d);
      vib.frequency.value = R(H, 5, 7);vd.gain.value = f * .03;vib.connect(vd).connect(o.frequency);o.connect(b).connect(e);sink(e);H.env(e, at, .05 * L, .06, d);H.play(V, o, at, at + d + .05);H.play(V, vib, at, at + d + .05);
    }
    const g = [];for (let i = 0; i < claps; i++) g.push({at: R(H, .05, len * .8), f: R(H, 1000, 2200), peak: R(H, .1, .3) * L, len: R(H, .015, .03)});g.sort((a, b) => a.at - b.at);K.grains(t, 'bandpass', 1.6, g);
  }
  function crashCore(H, V, t, L, sink, tier, speed) {
    const K = kit(H, V, sink), k = tier >= 4 ? 1 : tier === 3 ? .75 : tier === 2 ? .55 : .4, lv = L * (speed ? clamp(.45 + speed / 30, .45, 1) : 1);
    // The boom: the body of the hit.
    K.burst(t, 'lowpass', tier >= 3 ? 200 : 320, 0, (tier >= 3 ? .9 : .6) * lv, .003, tier >= 3 ? 1.1 : tier === 2 ? .35 : .18);
    K.tone(t, 'sine', tier >= 3 ? 75 : 120, tier >= 3 ? 32 : 55, .55 * k * lv, .003, tier >= 3 ? .7 : .2);
    if (tier === 1) {K.burst(t, 'bandpass', 900, 1.2, .12 * lv, .002, .06);return;}// a bump: plastic, no metal
    // Metal: inharmonic partials that ring and a crunching band.
    for (const [f, pk, d] of [[310, .1, .5], [740, .08, .4], [1370, .06, .3], [2210, .04, .25]]) K.ring(t + .004, f * R(H, .92, 1.08), pk * k * lv, d * (tier >= 3 ? 1 : .5));
    const crunch = [];let at = .005;for (let i = 0; i < (tier >= 3 ? 16 : 6); i++) {crunch.push({at, f: R(H, 700, 3500), peak: R(H, .15, .4) * k * lv, len: R(H, .015, .05)});at += R(H, .008, .035);}K.grains(t, 'bandpass', 2.5, crunch);
    if (tier < 4) return;
    // Glass: many short, bright pieces, then debris settling.
    const glass = [];at = .06;for (let i = 0; i < 26; i++) {glass.push({at, f: R(H, 3500, 9000), peak: R(H, .05, .22) * lv * (1 - i / 34), len: R(H, .006, .03)});at += R(H, .008, .05);}K.grains(t, 'highpass', 1, glass);
    const deb = [];at = .45;for (let i = 0; i < 8; i++) {deb.push({at, f: R(H, 1500, 5000), peak: R(H, .03, .09) * lv, len: R(H, .01, .03)});at += R(H, .05, .15);}K.grains(t, 'bandpass', 3, deb);
  }

  // ---------- Ambience ----------
  // Birds by place, season and hour (pure): rate (calls per s at full green), weights of the species, level factor.
  // state: green 0..1, day 0..1 (daylight), night 0..1, bare 0..1 (bare trees: winter), indoor 0..1, near water 0..1.
  const SPECIES = ['tit', 'blackbird', 'sparrow', 'magpie', 'chaffinch', 'crow', 'owl'];
  function birdPlan(s) {
    const day = clamp(s.day ?? 1, 0, 1), night = clamp(s.night ?? 0, 0, 1), bare = clamp(s.bare ?? 0, 0, 1), green = clamp(s.green ?? .5, 0, 1);
    // Songbirds sing in daylight (most at dawn and dusk: twilight), little in winter; at night only an owl in the green.
    const twilight = Math.max(0, 1 - day - night), song = (day + twilight * 1.6) * (1 - .7 * bare);
    const w = {tit: 1 + bare, blackbird: 1.4 * (1 - bare) * (1 + twilight * 2), sparrow: 1.2 * (1 - .3 * bare) * (1 - green * .4), magpie: .6 + .6 * bare, chaffinch: 1.3 * (1 - bare) * green, crow: .35 + .4 * bare, owl: 0};
    for (const k of Object.keys(w)) w[k] *= song;
    w.owl = night * green * .6;
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    return {rate: total, weights: w, level: .55 + .45 * green};
  }
  function pickSpecies(plan, rnd = Math.random) {let x = rnd() * plan.rate;for (const k of SPECIES) {x -= plan.weights[k] || 0;if (x <= 0) return k;}return 'tit';}
  // The street bed by the hour (pure): share = how many windows are lit (game-light.js: .45 deep in the night, 1 in the day).
  // Snow on the ground (s.snow 0..1) swallows the street's sound: quieter, and most of the tyre hiss is gone.
  function traffic(s) {const act = clamp(((s.share ?? 1) - .45) / .55, 0, 1), night = clamp(s.night ?? 0, 0, 1), snow = clamp(s.snow ?? 0, 0, 1);return {level: (.35 + .65 * Math.max(act, 1 - night)) * (1 - .3 * snow), hiss: (.5 + .5 * (1 - night * (1 - act))) * (1 - .6 * snow)};}
  // How near the sea is (pure): sea(x, s) -> true on water; rings of 10, 25, 45 and 70 m round the listener. 1 at the
  // water's edge (or on it), 0 from 70 m.
  const RINGS = [10, 25, 45, 70];
  function shore(sea, x, s) {
    if (sea(x, s)) return 1;
    for (const r of RINGS) for (let k = 0; k < 8; k++) {const a = k * Math.PI / 4 + r;if (sea(x + Math.cos(a) * r, s + Math.sin(a) * r)) return 1 - (r - 10) / 75;}
    return 0;
  }

  function bird(H, level, muffled, plan) {
    const ctx = H.ctx, t = H.now() + .05, V = H.voice(), pan = ctx.createStereoPanner();pan.pan.value = R(H, -.9, .9);const g = ctx.createGain();g.gain.value = H.fin(level) * R(H, .05, .12);
    if (muffled) {const lp = ctx.createBiquadFilter();lp.type = 'lowpass';lp.frequency.value = 1400;pan.connect(lp).connect(g);H.vsend(V, g);} else {pan.connect(g);H.vsend(V, g, .15);}
    const K = kit(H, V, e => e.connect(pan));
    const chirp = (at, f0, f1, pk, a, d, type = 'sine') => {const o = ctx.createOscillator(), e = ctx.createGain();o.type = type;o.frequency.setValueAtTime(f0, at);o.frequency.exponentialRampToValueAtTime(f1, at + a + d);o.connect(e).connect(pan);H.env(e, at, pk, a, d);H.play(V, o, at, at + a + d + .03);};
    const sp = plan ? pickSpecies(plan) : SPECIES[Math.floor(Math.random() * 4)];
    if (sp === 'tit') {for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {chirp(t + i * .3, 5600, 5200, 1, .008, .08);chirp(t + i * .3 + .14, 4300, 3900, .9, .008, .09);}}
    else if (sp === 'blackbird') {let at = t;for (let i = 0; i < 5 + Math.floor(Math.random() * 4); i++) {const f = R(H, 1500, 3000), d = R(H, .07, .2);chirp(at, f, f * R(H, .7, 1.4), 1, .015, d);if (Math.random() < .4) chirp(at + d * .5, f * 1.5, f * 1.3, .4, .01, d * .5);at += d * R(H, .95, 1.4);}}
    else if (sp === 'sparrow') {for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) {const at = t + i * R(H, .12, .25), f = R(H, 3500, 4800);chirp(at, f, f * 1.25, .8, .006, .025, 'triangle');chirp(at + .03, f * 1.2, f * .8, .8, .004, .035, 'triangle');}}
    else if (sp === 'magpie') {const gr = [];for (let i = 0; i < 6; i++) gr.push({at: i * .085, f: R(H, 1700, 2500), peak: R(H, 1, 1.6), len: .06});K.grains(t, 'bandpass', 3, gr, pan);}
    else if (sp === 'chaffinch') {let at = t;const n = 8 + Math.floor(Math.random() * 5);for (let i = 0; i < n; i++) {const f = 5200 - i * 180;chirp(at, f, f * .85, .7, .004, .04);at += .06 - i * .002;}chirp(at + .02, 3200, 4600, .9, .01, .12);chirp(at + .16, 4400, 2600, .8, .01, .15);}
    else if (sp === 'crow') {for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {const at = t + i * .45, o = ctx.createOscillator(), b = K.filt('bandpass', 1100, 3), e = ctx.createGain();o.type = 'sawtooth';o.frequency.setValueAtTime(R(H, 560, 640), at);o.frequency.linearRampToValueAtTime(R(H, 470, 520), at + .3);o.connect(b).connect(e).connect(pan);H.env(e, at, 1.6, .03, .3);H.play(V, o, at, at + .36);K.grains(at, 'bandpass', 2, [{at: 0, f: 1400, peak: .5, len: .28}], pan);}}
    else {// owl: the tawny owl's "hoo ... hu-hu-hoooo"
      chirp(t, 400, 380, 1.4, .05, .45);for (let i = 0; i < 3; i++) chirp(t + 1.1 + i * .12, 420, 400, .9, .02, .08);chirp(t + 1.5, 420, 370, 1.3, .05, .7);
    }
    H.commit(V);
  }
  // A car passing in the street: tyre roar and an engine note that falls in pitch as it passes (Doppler), moving across.
  function passingCar(H, level, o = {}) {
    const ctx = H.ctx, t = H.now(), V = H.voice(), dir = o.dir || (Math.random() < .5 ? 1 : -1), T = o.len || R(H, 3, 4.2), mid = T * R(H, .45, .55), v = R(H, 9, 16), dopp = v / 343;
    const pan = ctx.createStereoPanner();pan.pan.setValueAtTime(-.85 * dir, t);pan.pan.linearRampToValueAtTime(.85 * dir, t + T);
    const g = ctx.createGain();g.gain.value = 0;g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.35 * H.fin(level), t + mid * .7);g.gain.linearRampToValueAtTime(H.fin(level), t + mid);g.gain.linearRampToValueAtTime(.3 * H.fin(level), t + mid + (T - mid) * .4);g.gain.linearRampToValueAtTime(0, t + T);
    g.connect(pan);H.vsend(V, pan, .05);
    const n = H.noise(false), lp = ctx.createBiquadFilter(), nG = ctx.createGain();lp.type = 'lowpass';lp.Q.value = 0;lp.frequency.setValueAtTime(350, t);lp.frequency.linearRampToValueAtTime(1300, t + mid);lp.frequency.linearRampToValueAtTime(300, t + T);nG.gain.value = .09;n.connect(lp).connect(nG).connect(g);H.play(V, n, t, t + T + .05);
    const f0 = R(H, 48, 75), e = ctx.createOscillator(), elp = ctx.createBiquadFilter(), eG = ctx.createGain();e.type = 'sawtooth';e.frequency.setValueAtTime(f0 * (1 + dopp), t);e.frequency.setValueAtTime(f0 * (1 + dopp), t + mid - .25);e.frequency.linearRampToValueAtTime(f0 * (1 - dopp), t + mid + .25);elp.type = 'lowpass';elp.frequency.value = 420;elp.Q.value = 0;eG.gain.value = .02;e.connect(elp).connect(eG).connect(g);H.play(V, e, t, t + T + .05);
    H.commit(V);
  }
  // Where a sound source is for the listener (pure): distance, pan from the camera's right vector (rx, rz) and the speed
  // it comes closer at (m/s, + = coming), for the level and the Doppler pitch of a passing vehicle.
  function hear(cx, cz, rx, rz, x, z, vx = 0, vz = 0) {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1e-6, rl = Math.hypot(rx, rz) || 1;
    return {d, pan: clamp((dx * rx + dz * rz) / rl / Math.max(3, d), -.9, .9), approach: -(dx * vx + dz * vz) / d};
  }
  // The vehicle passing nearest to you (the traffic's cars and vans, trams and buses): a bed with its own engine or motor,
  // tyres or wheels on the rails, its distance (level and air), side (pan) and Doppler. set(null) = none near.
  const PASS = {car: {tone: 'sawtooth', f: [32, 3.2], tlp: 650, tg: .05, nlp: [300, 45], ng: .2}, van: {tone: 'sawtooth', f: [26, 2.6], tlp: 520, tg: .07, nlp: [260, 40], ng: .24},
    tram: {tone: 'triangle', f: [240, 55], tlp: 2400, tg: .025, nlp: [180, 22], ng: .32, clack: 1}, bus: {tone: 'triangle', f: [300, 60], tlp: 2600, tg: .02, nlp: [260, 38], ng: .22}};
  PASS.artic = PASS.bus;PASS.metro = PASS.tram;
  function passBy(H) {
    // (Issue #333: the tyres are a loop of noise filtered once, its playing speed is the filter that moved with the speed;
    // the rail joints' beat is only made for a tram.)
    const ctx = H.ctx, o = ctx.createOscillator(), olp = ctx.createBiquadFilter(), oG = ctx.createGain(), n = noiseLoop(H, 'road'), nG = ctx.createGain(), air = ctx.createBiquadFilter(), g = ctx.createGain(), P = ctx.createStereoPanner();
    o.type = 'sawtooth';olp.type = 'lowpass';olp.Q.value = 0;air.type = 'lowpass';air.Q.value = 0;air.frequency.value = 2000;g.gain.value = 0;oG.gain.value = 0;nG.gain.value = 0;o.frequency.value = 60;olp.frequency.value = 600;
    o.connect(olp).connect(oG).connect(air);n.connect(nG).connect(air);air.connect(g).connect(P);H.out(P);H.bed(g, P);// (no echo send: a bed must leave the output whole while silent)
    H.kr(o.frequency, olp.frequency, oG.gain, n.playbackRate, air.frequency, g.gain, P.pan);o.start();n.start(0, H.rand(0, BAKE_S * .9));
    // Rail joints (trams): the wheels' rumble beats a little (an LFO on the noise level), faster with speed.
    let kind = '', lfo = null, ld = null;
    const beat = () => {lfo = ctx.createOscillator();ld = ctx.createGain();lfo.type = 'sine';lfo.frequency.value = 2;ld.gain.value = 0;lfo.connect(ld).connect(nG.gain);H.kr(lfo.frequency, ld.gain);lfo.start();};
    return {
      set(src, t = H.now()) {
        if (!src) {H.glide(g.gain, 0, t, .4);return;}
        const K = PASS[src.kind] || PASS.car;if (src.kind !== kind) {kind = src.kind;o.type = K.tone;H.glide(olp.frequency, K.tlp, t, .05);}
        const sp = Math.abs(src.speed || 0), dop = 343 / (343 - clamp(src.approach || 0, -40, 40)), d = Math.max(2, src.d);
        H.glide(o.frequency, (K.f[0] + K.f[1] * sp) * dop, t, .08);H.glide(oG.gain, K.tg * (.4 + Math.min(1, sp / 12)), t, .1);
        const wide = tune(H, n, 'road', K.nlp[0] + K.nlp[1] * sp, t, .1);H.glide(nG.gain, K.ng * Math.min(1, sp / 10) * wide, t, .1);
        if (K.clack && !lfo) beat();
        if (lfo) {H.glide(ld.gain, K.clack ? K.ng * .5 * Math.min(1, sp / 6) * wide : 0, t, .2);H.glide(lfo.frequency, Math.max(.5, sp / 9), t, .2);}
        H.glide(air.frequency, 700 + 7000 * Math.min(1, 12 / d), t, .1);H.glide(P.pan, src.pan || 0, t, .06);
        H.glide(g.gain, clamp(5 / d, 0, 1) * (src.level ?? 1), t, .08);
      }
    };
  }
  // Extra ambience layers (made when first needed): the street's tyre hiss over the old rumble, gusts in the wind, rain
  // drops (a looping buffer of synthesised drops; louder and lower on a car's roof).
  function ambience(H) {
    const ctx = H.ctx;let hiss = null, drops = null, wat = null, gust = 1, gustTo = 1, dens = 1, densTo = 1;
    // Water (was silent everywhere but in the kayak): small waves lapping at the fjord (two slow swells that never line
    // up the same way), a steadier, brighter rush at the river.
    function makeWater() {
      const n = H.noise(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), sw = ctx.createGain(), g = ctx.createGain(), depth = ctx.createGain();hp.type = 'highpass';hp.frequency.value = 240;hp.Q.value = 0;lp.type = 'lowpass';lp.frequency.value = 1000;lp.Q.value = 0;sw.gain.value = .55;g.gain.value = 0;depth.gain.value = 0;
      const lf = [.13, .31].map(f => {const o = ctx.createOscillator();o.type = 'sine';o.frequency.value = f * R(H, .9, 1.1);o.connect(depth);o.start();return o;});
      depth.connect(sw.gain);n.connect(hp).connect(lp).connect(sw).connect(g);H.out(H.bed(g));n.start();H.kr(lp.frequency, sw.gain, depth.gain);return {g, lp, depth, lf};
    }
    function makeHiss() {const n = H.noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain();bp.type = 'bandpass';bp.frequency.value = 900;bp.Q.value = .5;g.gain.value = 0;n.connect(bp).connect(g);H.out(H.bed(g));n.start();H.kr(bp.frequency);return {g, bp};}
    function makeDrops() {
      // 3 s of drops: a few hundred short decaying clicks of random size, written once into a buffer and looped.
      const sr = ctx.sampleRate, len = Math.round(sr * 3), buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
      for (let k = 0; k < 420; k++) {const at = Math.floor(Math.random() * (len - 600)), a = Math.pow(Math.random(), 2) * .9 + .1, f = 2 * Math.PI * (1800 + Math.random() * 3500) / sr, tau = sr * (.0015 + Math.random() * .004);for (let i = 0; i < 600; i++) d[at + i] += a * Math.sin(f * i) * Math.exp(-i / tau);}
      let pk = 0;for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));for (let i = 0; i < len; i++) d[i] /= pk || 1;
      for (let i = 0; i < 400; i++) {const k = i / 400;d[i] *= k;d[len - 1 - i] *= k;}// no click at the loop's seam
      const s = ctx.createBufferSource();s.buffer = buf;s.loop = true;const lp = ctx.createBiquadFilter(), g = ctx.createGain();lp.type = 'lowpass';lp.frequency.value = 7000;lp.Q.value = 0;g.gain.value = 0;s.connect(lp).connect(g);H.out(H.bed(g));s.start();H.kr(lp.frequency, s.playbackRate);return {g, lp, s};
    }
    return {
      // Called from the ambience tick: returns {gust, dens} (multipliers for the old wind and traffic beds).
      tick(s, t, dt) {
        const outdoors = 1 - (s.indoor || 0), tr = traffic(s), near = Math.max(0, 1 - (s.traffic ?? 1e3) / 70);
        if (Math.random() < dt / 2.5) gustTo = R(H, .6, 1.6);gust += (gustTo - gust) * Math.min(1, dt * .8);
        if (Math.random() < dt / 4) densTo = R(H, .6, 1.3);dens += (densTo - dens) * Math.min(1, dt * .5);
        const few = thin(H);// light sound: none of these extra layers (the old beds stay: street, room, rain)
        const hl = few ? 0 : .018 * near * near * tr.hiss * dens * (outdoors + .15 * (s.indoor || 0));
        if (hl > 1e-4 && !hiss) hiss = makeHiss();
        if (hiss) {H.glide(hiss.g.gain, hl, t, .5);H.glide(hiss.bp.frequency, 700 + 500 * near, t, .5);}
        const rain = s.rain || 0, roof = !!s.roof, dl = few ? 0 : rain * (roof ? .16 : .05 * outdoors + .006 * (s.indoor || 0));
        if (dl > 1e-4 && !drops) drops = makeDrops();
        if (drops) {H.glide(drops.g.gain, dl, t, .4);H.glide(drops.lp.frequency, roof ? 1600 : (s.indoor || 0) > .5 ? 1200 : 7000, t, .3);H.glide(drops.s.playbackRate, roof ? .6 : .8 + .4 * Math.min(1, rain), t, .5);}
        const sea = clamp(s.sea || 0, 0, 1) * outdoors, river = clamp(s.river || 0, 0, 1) * outdoors, wl = few ? 0 : .05 * sea + .045 * river;
        if (wl > 1e-4 && !wat) wat = makeWater();
        if (wat) {H.glide(wat.g.gain, wl, t, .6);const k = river / (sea + river || 1);H.glide(wat.lp.frequency, 950 + 1700 * k, t, .6);H.glide(wat.depth.gain, .2 - .16 * k, t, .6);}
        return {gust, dens, level: tr.level};
      }
    };
  }

  return {BAKED, BAKE_S, biquad, bakeNoise, noiseLoop, hear, passBy, PASS, MOTORS, motor, clackWave, carEngine, shore, gait, stepPlan, STEP, GAIT, crashTier, carGear, GEARS, ENGINES, engineWave, engine, footstep, SFX, birdPlan, pickSpecies, SPECIES, traffic, bird, passingCar, ambience, kit};
});

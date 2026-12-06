/* Procedural game audio (Web Audio API, no sound files).
 * Ambience: birds (more near trees and in the park), wind (stronger outdoors and up high), traffic hum and passing cars
 * near streets, indoor room tone, a fridge hum in the kitchen, echo in stairwells.
 * Interaction sounds: footsteps per surface, doors, drinks, camera shutter, disc golf chains, boules, excavator.
 * Engines: inline-four motorcycle (CBF600), four-cylinder car, diesel excavator with hydraulics, helicopter (rotor slap
 * and turbine), light-aircraft piston engine and propeller, FPV drone motors.
 * GameAudio.create() -> {resume(), ambience(state), footstep(surface, inStair), sfx(name, opts), engine(kind), hydraulics(), water(level), siren(level, pan), rush(level) (the wind at a jump plane's open door)}
 *   sfx opts: gain, reverb, pan (-1 left … 1 right: a sound from somewhere, e.g. a prop hunt whistle)
 *   output: the node every other sound in the game connects to (music, the catacomb, the flat's record and TV, the mission)
 *   ondevicechange: set by the game; called when a sound device was connected or removed (for a notice)
 * Steady sound (issue #150): one context with a large output buffer ('playback'), one master limiter, at most MAX_VOICES
 * one-shot sounds at once (the oldest gives way), engines glide (smoother when the frame rate is low) and only write a value
 * that changed, nothing non-finite reaches an AudioParam, and the sound starts again by itself after the browser or a
 * device change paused it (issue #244: a device change no longer stops and starts the output).
 * Issue #323: a watchdog (once a second: a context that is not running, a clock that stands still, an output level that is
 * not what was set) repairs and counts; stats() gives the numbers for the sound meter; loop() / glide() let another module's
 * forever-looping sound go off the output while it is silent; a limit on sources as well as voices.
 *   stats() -> {state, voices, sources, beds, engines, underruns, underrunS, totalS, wakes, restarts, reopens, levels, ...}
 *   onproblem: set by the game; called once with 'blocked' (the browser wants a click or a key) or 'dead' (no repair helped)
 * Better sounds (issue #324): footsteps, the car / motorbike / moped engines (with tyres and wind), crashes by speed, UI and
 * door sounds, birds by season and hour, passing cars and the street, rain drops are built in sound-recipes.js
 * (window.SoundRecipes, loaded before this file); this file hands it the helpers `H` and keeps the engine.
 * A slow PC (issue #333: crackle in a car while the PC ran at a tenth of its speed for some seconds). Measured: the dearest
 * thing on the sound card's thread is the echo (a convolver: about 5 % of that thread at full speed while it has sound to
 * work on, an engine about 0.5 %). In a car the echo's send was open a little (the car counts as indoors), so every car
 * passing in the street and every bird woke it, for an echo 47 dB under the sound: not heard, but paid for. So:
 *   - a sound gets an echo send only where the echo can be heard (echo(): its share times the echo's level is at least
 *     HALL_MIN); nothing else feeds the convolver, and with nothing to work on it sleeps;
 *   - the tyre squeal is a bed (off the output while the tyres hold), the engines' noise layers are loops filtered once;
 *   - light sound also thins what plays all the time (H.light(): engines, the passing vehicle, the ambience's layers),
 *     with the sounds' own short glides;
 *   - 'auto' goes light when the PC itself turns slow (a fixed piece of work timed once a second against this PC's own best;
 *     AudioContext.renderCapacity where the browser has it), before the sound card runs dry, and back when it is fast again.
 *   create({probe}): probe() -> the milliseconds that piece of work took (the tests give their own).
 */
(function (root, factory) {
  root.GameAudio = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const MAX_VOICES = 40, MAX_SOURCES = 160, LIGHT_VOICES = 16, LIGHT_SOURCES = 56, LIGHT_HOLD_S = 45;
  // An echo under this share of its sound (-40 dB) is not heard and not made. The PC is slow when the timed work takes
  // SLOW_K times this PC's best for SLOW_S seconds running; light sound for that reason ends after FAST_HOLD_S fast seconds.
  const HALL_MIN = .01, SLOW_K = 2.5, FAST_K = 1.6, SLOW_S = 2, FAST_HOLD_S = 20, REPAIR_S = .03;
  // The timed work: sums over a small array, the same every time; sized once so it takes about 1.5 ms on this PC at its best
  // (the browser's clock has steps of 0.1 ms). Returns milliseconds, or 0 when the clock did not move.
  function makeProbe() {
    const a = new Float64Array(2048);for (let i = 0; i < a.length; i++) a[i] = (i * 7919 % 1013) / 1013;
    const work = n => {let x = 0;const t0 = performance.now();for (let k = 0; k < n; k++) for (let i = 0; i < a.length; i++) x += a[i] * a[(i + k) & 2047];return performance.now() - t0 + (x > 1e300 ? 1 : 0);};
    let n = 0;
    return () => {
      if (!n) {n = 8;let ms = work(n);for (let i = 0; i < 9 && ms > 0 && ms < 1.2; i++) {n *= 2;ms = work(n);}return ms;}
      return work(n);
    };
  }
  function create(opts = {}) {
    const SR = (typeof window !== 'undefined' && window.SoundRecipes) || globalThis.SoundRecipes || null;// sound-recipes.js (issue #324)
    let ctx = null, bus, master, dry, reverbSend, convolver, noiseBuf, amb = null;
    let hall = 0;// the level the echo's send glides to: 0 outdoors, up to .12 in a room, .6 in a stairwell (tickAmbience)
    const rand = (a, b) => a + Math.random() * (b - a);
    const fin = (v, d = 0) => Number.isFinite(v) ? v : d;// nothing non-finite ever goes to an AudioParam
    function init() {
      if (ctx) return true;
      const AC = window.AudioContext || window.webkitAudioContext;if (!AC) return false;
      // 'playback' = a larger output buffer: a slow frame on a busy PC no longer starves the sound card (crackle, drop-outs).
      try {ctx = new AC({latencyHint: 'playback'});} catch {try {ctx = new AC();} catch {return false;}}
      // One output for everything: bus -> limiter -> speakers. The limiter only works near full scale (no pumping); the
      // bus gain cancels the compressor's built-in make-up gain (about +1.7 dB with these settings), so the level is as before.
      const lim = ctx.createDynamicsCompressor();lim.threshold.value = -3;lim.knee.value = 0;lim.ratio.value = 20;lim.attack.value = .003;lim.release.value = .25;
      bus = ctx.createGain();bus.gain.value = .82;bus.connect(lim).connect(ctx.destination);
      master = ctx.createGain();master.gain.value = .8;master.connect(bus);
      dry = ctx.createGain();dry.connect(master);
      levels.push([bus.gain, .82], [master.gain, .8], [dry.gain, 1]);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);const d = noiseBuf.getChannelData(0);for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // Stairwell/indoor echo: a generated decaying impulse response.
      convolver = ctx.createConvolver();const len = ctx.sampleRate * 1.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {const ch = ir.getChannelData(c);for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < 400 ? i / 400 : 1);}
      convolver.buffer = ir;reverbSend = ctx.createGain();reverbSend.gain.value = 0;if (!light) reverbSend.connect(convolver);convolver.connect(master);
      // The browser's own number for the sound thread's load, where it has one (not in Chrome 158).
      const rc = ctx.renderCapacity;
      if (rc && rc.start && rc.addEventListener) try {rc.addEventListener('update', e => {cap = {load: fin(e.averageLoad, 0), peak: fin(e.peakLoad, 0), ms: performance.now()};});rc.start({updateInterval: 1});} catch {}
      startAmbience();watch();return true;
    }
    // ---------- Keeping the sound on ----------
    // The browser can pause the context (no click yet, a hidden tab, a device change); every way back calls wake().
    let wakeMs = -1e9, restarting = false, devTimer = 0;
    // What the watchdog saw and did (issue #323): wakes = a stopped context started again, restarts = the output stopped and
    // started, reopens = the output device opened again, levels = an output gain put back, blockedS / stuckS = seconds the
    // context was not running / its clock stood still (tab visible), told = problems the player was told about,
    // stolen = one-shot sounds cut short by the voice and source limits.
    // lights = times the sound went light, early = of those, the times because the PC turned slow (before any gap).
    const stats = {wakes: 0, restarts: 0, reopens: 0, levels: 0, blockedS: 0, stuckS: 0, told: 0, stolen: 0, lights: 0, early: 0};
    const levels = [];// [AudioParam, value]: the output chain's fixed levels (the watchdog puts them back)
    function wake(force) {
      if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || restarting) return;
      const ms = performance.now();if (!force && ms - wakeMs < 250) return;wakeMs = ms;
      try {const r = ctx.resume();if (r && r.catch) r.catch(() => {});} catch {}
    }
    function resume() {if (!init()) return;wake();}
    // The output device failed ('error', newer browsers): stop and start the output, so it opens again on the device Windows
    // uses now. (A device that only came or went is not a reason: the browser moves the sound to the new default device by
    // itself, and stopping the output for it made a cut of 0.1-0.5 s at every 'devicechange', issue #244.)
    function restart() {
      if (!ctx || ctx.state !== 'running' || restarting) return;restarting = true;stats.restarts++;
      // A device that is gone can leave suspend() or resume() unanswered: after 3 s wake() may try again (it used to wait for ever).
      const done = () => {if (!restarting) return;restarting = false;if (ctx.state !== 'running') wake(true);};setTimeout(done, 3000);
      ctx.suspend().then(() => ctx.resume()).catch(() => {}).then(done);
    }
    // Open the output device again (it went away without a word): to no device and back to the PC's own.
    function reopen() {if (!ctx.setSinkId) return;stats.reopens++;try {ctx.setSinkId({type: 'none'}).then(() => ctx.setSinkId('')).catch(() => {});} catch {}}
    // The watchdog (issue #323): once a second, while the tab is visible, the sound is checked and brought back.
    //  - The context is not running (the browser paused it: no click yet, another app or the PC's sleep took the device):
    //    wake(); after 3 s the player is told once that a click or a key starts the sound (the browser asks for that).
    //  - The context says "running" but its clock stands still (the output device went away without a word): after 2 s the
    //    output is stopped and started, after 6 s the device is opened again, after 10 s the player is told once. Not for a
    //    clock that only runs slow: that is a busy PC, and a restart would only add a cut (0.1-0.5 s, issue #244).
    //  - A level of the output chain is not what the engine set (a gain left at 0): it is put back.
    const wd = {ms: 0, t: 0, down: 0, stuck: 0, ran: false, fell: false, said: {}, u: -1, bad: [], clean: 0, hold: LIGHT_HOLD_S, why: ''};
    // Sound quality (issue #323). 'light' = fewer one-shot sounds at once and no echo (the echo is the dearest single thing
    // on the sound card's thread); 'full' = everything; 'auto' (the default) = full, and light for a while when the browser
    // reports that the sound card ran dry (underruns) in 3 of the last 10 seconds. It goes back to full after LIGHT_HOLD_S
    // without an underrun; each time it has to go light again that wait doubles (to 12 minutes at most), so it does not flap.
    // Issue #333: light also thins what plays all the time (the recipes ask light(): an engine is its note and its tyres,
    // no passing vehicle, the ambience without its extra layers and its wind and street as one bed); every one of these
    // glides out in a fraction of a second and is then off the output. And 'auto' does not wait for the sound card to run
    // dry: it goes light when the PC itself has turned slow (see slowPc), and back after FAST_HOLD_S fast seconds.
    let quality = 'auto', light = false, cap = null;
    function setLight(on) {
      if (light === on) return;light = on;if (on) stats.lights++;
      if (!ctx) return;
      // The echo: its send fades in 0.1 s, then it is taken off the convolver (which sleeps with nothing to work on).
      try {if (on) {glide(reverbSend.gain, 0, now(), .03);setTimeout(() => {if (light) try {reverbSend.disconnect(convolver);} catch {}}, 150);} else reverbSend.connect(convolver);} catch {}
    }
    function setQuality(q) {quality = q === 'full' || q === 'light' ? q : 'auto';wd.bad.length = 0;wd.clean = 0;wd.hold = LIGHT_HOLD_S;wd.why = '';sp.n = 0;setLight(quality === 'light');return quality;}
    // How fast the PC is now (once a second): the timed work against the best this PC has done. ratio 1 = at its best,
    // 9 = nine times slower (a laptop that saves power or is too warm does this for seconds: every thread slows, the sound
    // card's too). slow = seconds running that it was SLOW_K times slower, or that the browser's own load number was high.
    const probe = opts.probe || makeProbe(), sp = {best: Infinity, ratio: 1, n: 0, fast: true};
    function slowPc() {
      let ms = 0;try {ms = +probe();} catch {}
      if (ms > 0) {if (ms < sp.best) sp.best = ms;sp.ratio = ms / sp.best;}
      const busy = cap && performance.now() - cap.ms < 3000 && cap.load > .5;
      sp.fast = !busy && sp.ratio < FAST_K;sp.n = busy || sp.ratio >= SLOW_K ? sp.n + 1 : 0;
      return sp.n >= SLOW_S;
    }
    function loadGuard(fair) {
      const pb = ctx.playbackStats, u = pb ? pb.underrunEvents : 0, d = pb && wd.u >= 0 && fair ? u - wd.u : 0;wd.u = u;
      if (quality !== 'auto' || !fair) return;
      const slow = slowPc();
      wd.bad.push(d > 0 ? 1 : 0);if (wd.bad.length > 10) wd.bad.shift();
      if (!light) {
        if (wd.bad.reduce((a, b) => a + b, 0) >= 3) {setLight(true);wd.clean = 0;wd.why = 'gaps';}
        else if (slow) {setLight(true);wd.clean = 0;wd.why = 'slow';stats.early++;}
      }
      else if (d > 0) {wd.clean = 0;wd.why = 'gaps';}
      else if (!sp.fast) wd.clean = 0;
      else if (++wd.clean >= (wd.why === 'slow' ? FAST_HOLD_S : wd.hold)) {setLight(false);wd.bad.length = 0;if (wd.why !== 'slow') wd.hold = Math.min(720, wd.hold * 2);wd.why = '';}
    }
    function tell(kind) {if (wd.said[kind]) return;wd.said[kind] = true;stats.told++;if (api.onproblem) try {api.onproblem(kind);} catch {}}
    function watchdog() {
      if (!ctx || ctx.state === 'closed' || document.hidden) {wd.ms = 0;return;}
      const ms = performance.now(), t = ctx.currentTime, dMs = wd.ms ? ms - wd.ms : 0, dT = t - wd.t;wd.ms = ms;wd.t = t;
      const fair = dMs > 500 && dMs < 2500;// a fair second: the timer itself did not stand still
      if (ctx.state !== 'running') {
        wake();if (fair) {wd.down++;stats.blockedS += dMs / 1000;if (wd.down >= 3) tell('blocked');}
        wd.stuck = 0;return;
      }
      if (wd.down) {wd.down = 0;wd.said.blocked = false;}
      loadGuard(fair);
      if (fair && !restarting) {
        if (dT < dMs / 1000 * .05) {wd.stuck++;stats.stuckS += dMs / 1000;if (wd.stuck === 2) restart();else if (wd.stuck === 6) reopen();else if (wd.stuck === 10) tell('dead');}
        else {wd.stuck = 0;wd.said.dead = false;}
      }
      // (Issue #333: the level goes back over 30 ms. Put back in one step it made a click, a jump of 0.05 at -26 dBFS.)
      for (const [p, v] of levels) if (!(Math.abs(p.value - v) <= 1e-3)) {repair(p, v, t);stats.levels++;}
    }
    function repair(p, v, t) {
      const from = p.value;
      try {p.cancelScheduledValues(t);if (!Number.isFinite(from)) throw 0;p.setValueAtTime(from, t);p.linearRampToValueAtTime(v, t + REPAIR_S);} catch {try {p.value = v;} catch {}}
    }
    function watch() {
      ctx.onstatechange = () => {if (ctx.state !== 'running') {wd.fell = wd.ran;wake(true);} else {if (wd.fell) stats.wakes++;wd.fell = false;wd.ran = true;}};// a wake = it ran, stopped and runs again (not the first start)
      if (ctx.addEventListener) ctx.addEventListener('error', restart);
      document.addEventListener('visibilitychange', () => {if (!document.hidden) wake(true);});
      for (const e of ['focus', 'pageshow', 'gamepadconnected']) window.addEventListener(e, () => wake(true));
      // The browser starts the sound only at the player's own touch: a mouse button or a finger (down or up), or a key that
      // is not Shift, Ctrl or Alt alone. Which of these it takes differs by browser and version, so every one tries; the
      // first the browser accepts starts the sound (issue #333). A controller button is not one of them in Chrome.
      for (const e of ['pointerdown', 'mousedown', 'pointerup', 'click', 'keydown', 'keyup', 'touchstart', 'touchend']) window.addEventListener(e, () => wake(true), {capture: true, passive: true});
      // A resume the browser turned down is tried again every second (before, only a click, key or focus tried again).
      if (ctx.state === 'running') wd.ran = true;setInterval(watchdog, 1000);
      const md = navigator.mediaDevices;
      if (md && md.addEventListener) md.addEventListener('devicechange', () => {clearTimeout(devTimer);devTimer = setTimeout(() => {wake(true);if (api.ondevicechange) try {api.ondevicechange();} catch {}}, 1200);});
    }
    const now = () => ctx.currentTime;
    function noise(loop = true) {const s = ctx.createBufferSource();s.buffer = noiseBuf;s.loop = loop;s.loopStart = Math.random();return s;}
    // The echo of a sound is only made where it can be heard (issue #333): `v` is the share of the sound that goes to the
    // echo; times the echo's level now it must be at least HALL_MIN (-40 dB under the sound itself). Outdoors and in a car,
    // bus or tram that is never so; in a room for a door, in a stairwell for everything. No echo with light sound.
    let echoT = -1e9;// when a sound last went to the echo (the meter: the echo works for some seconds after that)
    const echo = v => {if (light || !(v * hall >= HALL_MIN)) return 0;echoT = ctx.currentTime;return v;};
    function out(node, reverb = 0) {node.connect(dry);reverb = echo(reverb);if (reverb) {const g = ctx.createGain();g.gain.value = reverb;node.connect(g);g.connect(reverbSend);}return node;}
    // (The gain is 0 from the start: a new gain node is 1 until its first event, and Chrome lets one sample of a source
    // that starts in the same instant through at full level - a click, up to -4 dBFS on the old gravel step; issue #324.)
    function env(gainNode, t, peak, attack, decay) {peak = fin(peak);gainNode.gain.value = 0;gainNode.gain.setValueAtTime(0, t);gainNode.gain.linearRampToValueAtTime(peak, t + attack);gainNode.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);}
    // Glide a parameter to v; skipped when v is not finite or (nearly) the value it already glides to, so a sound that
    // is updated every frame does not pile up automation events.
    function glide(param, v, t, tau) {
      if (!Number.isFinite(v)) return;const last = param._to;
      if (last !== undefined && Math.abs(v - last) <= 1e-4 + Math.abs(last) * 2e-3) return;
      param._to = v;param.setTargetAtTime(v, t, tau);
      const b = param._bed;if (b) {if (v > 1e-6) {b.zeroT = -1;if (!b.on) {b.on = true;b.node.connect(b.to);}} else if (b.zeroT < 0) b.zeroT = t;}
    }
    // Sounds that glide all the time (engines, beds, the ambience) work out their values once per 128 samples ('k-rate')
    // instead of for every sample: a filter whose cutoff glides worked out its coefficients 48,000 times a second, an
    // oscillator whose pitch glides left its fast path. At 20 fps a glide is never shorter than a frame (0.05-0.3 s), so these
    // were gliding nearly all the time (issue #244). Steps of 2.7 ms are not heard. Not for audio-rate modulation (am.gain).
    function kr(...ps) {for (const p of ps) try {p.automationRate = 'k-rate';} catch {}}
    // Beds: sounds that loop for ever (room tone, rain, a fire, the river, the jump plane's door, skis, a siren). A bed whose
    // level has been 0 for 3 s is taken off the output, so the sound card's thread does no work for it while it is silent;
    // it is put back the moment its level rises (issue #244: less work on that thread when the PC is busy).
    const beds = [];
    // (k = false: the level stays at audio rate, for a gain that another sound beats on.)
    function bed(g, node = g, to = dry, k = true) {if (k) kr(g.gain);const b = {node, to, on: true, zeroT: -1};g.gain._bed = b;beds.push(b);return g;}
    // A bed that is over (an engine that stopped): out of the list.
    function unbed(g) {const b = g && g.gain && g.gain._bed;if (!b) return;const i = beds.indexOf(b);if (i >= 0) beds.splice(i, 1);g.gain._bed = null;}
    function tendBeds(t) {for (const b of beds) if (b.on && b.zeroT >= 0 && t - b.zeroT > 3) {b.on = false;try {b.node.disconnect(b.to);} catch {}}}
    // For another module's forever-looping sound (the catacomb, the tunnels, the flat's record, TV and dehumidifier): `g` is
    // the gain that sets its level, `node` what is connected to `output` (g itself, or the last node after it). It becomes a
    // bed on the output; the module sets its level with glide(g.gain, v, t, tau) (issue #323).
    function loop(g, node = g) {if (!init()) return g;return bed(g, node, bus);}
    // One-shot sounds are voices with their own gain. When more than MAX_VOICES play at once, the oldest fades out in
    // 30 ms and its sources stop (a storm of paintballs or footsteps cannot overload the sound). The same when the voices
    // together have more than MAX_SOURCES oscillators and noise players: a few rich effects cost as much as many plain ones
    // (issue #323: whatever effects are added, a burst cannot take more of the sound card's thread than this).
    // With light sound (see setQuality) the limits are LIGHT_VOICES and LIGHT_SOURCES.
    const voices = [];
    function voice(pan, verb = 0) {
      const g = ctx.createGain(), V = {g, w: null, p: null, src: [], end: 0};verb = echo(verb);
      // (The panner's own echo send is V.w: release() takes it off too. It was left on the echo's input before, issue #323.)
      if (pan != null && ctx.createStereoPanner) {const P = ctx.createStereoPanner();P.pan.value = Math.max(-1, Math.min(1, fin(pan)));g.connect(P);P.connect(dry);if (verb) {V.w = ctx.createGain();V.w.gain.value = verb;P.connect(V.w);V.w.connect(reverbSend);}V.p = P;}
      else g.connect(dry);
      return V;
    }
    // Into a voice: dry, plus `reverb` of it to the echo (with a pan, the panner already has the voice's echo).
    function vsend(V, node, reverb = 0) {
      node.connect(V.g);if (V.p) return node;reverb = echo(reverb);if (!reverb) return node;
      if (!V.w) {V.w = ctx.createGain();V.w.connect(reverbSend);}
      const r = ctx.createGain();r.gain.value = reverb;node.connect(r);r.connect(V.w);return node;
    }
    function play(V, src, at, end) {src.start(at);src.stop(end);V.src.push(src);if (end >= V.end) {V.end = end;V.last = src;}}
    // A finished voice stays connected to the output, and the browser keeps working on it (on the sound card's thread, every
    // 128 samples) until the garbage collector frees it, which in a game this size can take minutes: thousands of finished
    // footsteps, birds and effects made the sound fall behind (crackle, drop-outs; issue #244, measured on a real output).
    // So a voice is taken off the output as soon as its last sound has ended.
    function release(V) {if (V.off) return;V.off = true;for (const n of [V.g, V.p, V.w]) if (n) try {n.disconnect();} catch {}}
    function commit(V) {
      const t = now();let n = V.src.length;for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < t) voices.splice(i, 1);else n += voices[i].src.length;
      if (V.last) V.last.addEventListener('ended', () => release(V));else release(V);
      voices.push(V);
      const maxV = light ? LIGHT_VOICES : MAX_VOICES, maxS = light ? LIGHT_SOURCES : MAX_SOURCES;
      while (voices.length > maxV || (n > maxS && voices.length > 1)) {
        const old = voices.shift();n -= old.src.length;stats.stolen++;
        for (const g of [old.g, old.w]) if (g) {const p = g.gain;p.cancelScheduledValues(t);p.setValueAtTime(p.value, t);p.linearRampToValueAtTime(0, t + .03);}
        for (const s of old.src) try {s.stop(t + .04);} catch {}
      }
    }

    // ---------- Ambience ----------
    function startAmbience() {
      const wind = noise(), windF = ctx.createBiquadFilter(), windG = ctx.createGain();windF.type = 'lowpass';windF.frequency.value = 420;windG.gain.value = 0;wind.connect(windF).connect(windG);out(bed(windG));wind.start();
      const traffic = noise(), trafF = ctx.createBiquadFilter(), trafG = ctx.createGain();trafF.type = 'lowpass';trafF.frequency.value = 260;trafG.gain.value = 0;traffic.connect(trafF).connect(trafG);out(trafG);traffic.start();
      const room = noise(), roomF = ctx.createBiquadFilter(), roomG = ctx.createGain();roomF.type = 'lowpass';roomF.frequency.value = 140;roomG.gain.value = 0;room.connect(roomF).connect(roomG);out(bed(roomG));room.start();
      const hum = ctx.createOscillator(), humG = ctx.createGain();hum.frequency.value = 100;hum.type = 'sine';humG.gain.value = 0;hum.connect(humG);out(bed(humG));hum.start();
      // Rain (real weather, issue #23): a soft hiss, louder in heavier rain, muffled indoors.
      const rain = noise(), rainF = ctx.createBiquadFilter(), rainG = ctx.createGain();rainF.type = 'bandpass';rainF.frequency.value = 2600;rainF.Q.value = .5;rainG.gain.value = 0;rain.connect(rainF).connect(rainG);out(bed(rainG));rain.start();
      kr(windF.frequency, trafG.gain, rainF.frequency, reverbSend.gain);
      amb = {windG, windF, trafG, roomG, humG, rainG, rainF, state: {indoor: 0, green: .5, traffic: 0, height: 0, stair: false, kitchen: false, rain: 0, windSpeed: 4, day: 1, night: 0, share: 1, bare: 0, roof: false}, birdTimer: 0, carTimer: 3, last: now()};
      setInterval(tickAmbience, 120);// a timer, not the frame loop: the ambience goes on at any frame rate
    }
    function ambience(state) {if (amb) Object.assign(amb.state, state);}
    function tickAmbience() {
      if (!amb || ctx.state !== 'running') return;
      const s = amb.state, t = now(), dt = Math.min(.5, t - amb.last);amb.last = t;const outdoors = 1 - s.indoor;
      const set = (param, v) => glide(param, v, t, .4);
      // Extra layers and the hour (issue #324): gusts, the street's ebb and flow and its hiss, quieter at night, rain drops.
      const X = SR ? (amb.x ||= SR.ambience(H)).tick(s, t, dt) : {gust: 1, dens: 1, level: 1};
      const windK = Math.min(2.2, .45 + (s.windSpeed || 0) / 7);// the real wind speed (m/s) makes the wind louder or quieter
      // Light sound: the wind and the street are one bed (both are low noise; the street's bed takes the wind's level).
      const windL = ((.012 + .03 * Math.min(1, s.height / 12)) * outdoors + .004 * s.indoor) * windK * X.gust;
      set(amb.windG.gain, light ? 0 : windL);
      set(amb.rainG.gain, (s.rain || 0) * (.05 * outdoors + .012 * s.indoor));glide(amb.rainF.frequency, s.indoor > .5 ? 900 : 2600, t, .3);
      amb.windF.frequency.setTargetAtTime(300 + 260 * (.5 + .5 * Math.sin(t * .23)) + 200 * Math.sin(t * .071), t, .8);
      const tr = Math.max(0, 1 - s.traffic / 70), trafL = (.012 + .05 * tr * tr * X.dens) * X.level * (outdoors + .25 * s.indoor);set(amb.trafG.gain, light ? Math.hypot(trafL, windL) : trafL);
      set(amb.roomG.gain, .03 * s.indoor);set(amb.humG.gain, s.kitchen ? .006 : 0);
      hall = fin(s.stair ? .6 : s.indoor * .12);glide(reverbSend.gain, light ? 0 : hall, t, .3);tendBeds(t);
      for (const k in passers) if (performance.now() - passers[k].ms > 400) passers[k].set(null, t);// not told for a while (paused, off): quiet
      // Birds: more frequent near trees and in the park, rare indoors.
      amb.birdTimer -= dt;
      // Indoors only an occasional faint, muffled call through the windows.
      // Which birds, and how often, go by the season and the hour (issue #324): a dawn chorus, few in winter, an owl at night.
      const plan = SR ? SR.birdPlan(s) : null;
      if (amb.birdTimer <= 0) {amb.birdTimer = rand(2.5, 9) / ((.4 + s.green * .9) * (plan ? Math.max(.03, Math.min(1.6, plan.rate / 3)) : 1));if (Math.random() < outdoors * .85 + .12 * s.indoor) (SR ? (l, m) => SR.bird(H, l, m, plan) : bird)(outdoors * (.3 + s.green * .5) * (plan ? plan.level / .8 : 1) + .025 * s.indoor, s.indoor > .5);}
      // Campfire crackles (see fire()).
      if (fireState.gain > .02 && Math.random() < .1 + fireState.level * .08) crackle(fireState.gain);
      amb.carTimer -= dt;
      if (amb.carTimer <= 0) {amb.carTimer = rand(3, 12) / X.level;if (tr > .15 && outdoors > .3) (SR ? l => SR.passingCar(H, l) : passingCar)(tr * outdoors);}
    }
    function bird(level, muffled = false) {
      const t = now() + .05, V = voice(), pan = ctx.createStereoPanner();pan.pan.value = rand(-.9, .9);const g = ctx.createGain();g.gain.value = fin(level) * rand(.05, .12);
      if (muffled) {const lp = ctx.createBiquadFilter();lp.type = 'lowpass';lp.frequency.value = 1400;pan.connect(lp).connect(g);vsend(V, g);} else {pan.connect(g);vsend(V, g, .15);}
      const species = Math.floor(Math.random() * 4);
      if (species === 0) {// great tit "ti-ta ti-ta"
        for (let i = 0; i < 4; i++) {const o = ctx.createOscillator(), e = ctx.createGain(), f = i % 2 ? 4200 : 5600, at = t + i * .16;o.frequency.setValueAtTime(f, at);o.frequency.exponentialRampToValueAtTime(f * .85, at + .08);o.connect(e).connect(pan);env(e, at, 1, .01, .09);play(V, o, at, at + .12);}
      } else if (species === 1) {// blackbird warble
        let at = t;for (let i = 0; i < 6; i++) {const o = ctx.createOscillator(), e = ctx.createGain(), f = rand(1600, 3200), d = rand(.08, .2);o.frequency.setValueAtTime(f, at);o.frequency.exponentialRampToValueAtTime(f * rand(.7, 1.4), at + d);o.connect(e).connect(pan);env(e, at, 1, .02, d);play(V, o, at, at + d + .05);at += d * rand(.9, 1.3);}
      } else if (species === 2) {// sparrow chirps
        for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) {const o = ctx.createOscillator(), e = ctx.createGain(), at = t + i * rand(.12, .25), f = rand(3500, 4800);o.type = 'triangle';o.frequency.setValueAtTime(f, at);o.frequency.linearRampToValueAtTime(f * 1.2, at + .03);o.frequency.linearRampToValueAtTime(f * .8, at + .06);o.connect(e).connect(pan);env(e, at, 1, .005, .06);play(V, o, at, at + .09);}
      } else {// magpie chatter: harsh noise bursts
        for (let i = 0; i < 5; i++) {const n = noise(false), f = ctx.createBiquadFilter(), e = ctx.createGain(), at = t + i * .09;f.type = 'bandpass';f.frequency.value = rand(1800, 2600);f.Q.value = 3;n.connect(f).connect(e).connect(pan);env(e, at, 1.6, .004, .06);play(V, n, at, at + .08);}
      }
      commit(V);
    }
    // Campfire: a soft roar plus random crackles, louder for a bigger fire and closer to it. fire(level 0..6, gain 0..1)
    let fireNode = null;const fireState = {level: 0, gain: 0};
    function fire(level, gain) {
      if (!ctx || ctx.state !== 'running') return;
      if (!fireNode) {const n = noise(), lp = ctx.createBiquadFilter(), g = ctx.createGain();lp.type = 'lowpass';lp.frequency.value = 500;g.gain.value = 0;n.connect(lp).connect(g);out(bed(g));n.start();kr(lp.frequency);fireNode = {g, lp};}
      level = fin(level);gain = fin(gain);fireState.level = level;fireState.gain = gain;const t = now();glide(fireNode.g.gain, .05 * gain * Math.min(1.4, level / 3), t, .3);glide(fireNode.lp.frequency, 320 + level * 110, t, .3);
    }
    function crackle(gain) {
      const t = now() + Math.random() * .1, V = voice();
      for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) {const s = noise(false), f = ctx.createBiquadFilter(), e = ctx.createGain(), at = t + i * rand(.01, .05);f.type = 'bandpass';f.frequency.value = rand(1800, 5200);f.Q.value = 2;s.connect(f).connect(e);vsend(V, e);env(e, at, rand(.08, .3) * gain, .001, rand(.02, .07));play(V, s, at, at + .12);}
      commit(V);
    }
    function passingCar(level) {
      const t = now(), V = voice(), n = noise(false), f = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();f.type = 'lowpass';f.frequency.setValueAtTime(300, t);f.frequency.linearRampToValueAtTime(900, t + 1.6);f.frequency.linearRampToValueAtTime(250, t + 3.4);
      g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.09 * fin(level), t + 1.6);g.gain.linearRampToValueAtTime(0, t + 3.5);pan.pan.setValueAtTime(-.8, t);pan.pan.linearRampToValueAtTime(.8, t + 3.4);
      n.connect(f).connect(g).connect(pan);vsend(V, pan);play(V, n, t, t + 3.6);commit(V);
    }

    // Rushing water (Akerselva): a hiss that rises with the current; water(level 0..1), 0 = silent.
    let waterNode = null;
    function water(level) {
      if (!ctx || ctx.state !== 'running') return;
      if (!waterNode) {const n = noise(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();bp.type = 'highpass';bp.frequency.value = 300;lp.type = 'lowpass';lp.frequency.value = 1200;g.gain.value = 0;n.connect(bp).connect(lp).connect(g);out(bed(g));n.start();kr(lp.frequency);waterNode = {g, lp};}
      level = fin(level);const t = now();glide(waterNode.g.gain, .07 * level, t, .3);glide(waterNode.lp.frequency, 900 + level * 2600, t, .3);
    }

    // The wind roaring in at a jump plane's open door (issue #165): a low, gusting rush; rush(level 0..1), 0 = silent.
    let rushNode = null;
    function rush(level) {
      if (!ctx || ctx.state !== 'running') return;
      level = Math.max(0, Math.min(1, fin(level)));
      if (!rushNode) {if (!(level > 0)) return;const n = noise(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();bp.type = 'highpass';bp.frequency.value = 90;lp.type = 'lowpass';lp.frequency.value = 700;g.gain.value = 0;n.connect(bp).connect(lp).connect(g);out(bed(g));n.start();kr(lp.frequency);rushNode = {g, lp};}
      const t = now(), gust = .85 + .15 * Math.sin(t * 1.7) * Math.sin(t * .63);glide(rushNode.g.gain, .16 * level * gust, t, .25);glide(rushNode.lp.frequency, 500 + 1500 * level * gust, t, .3);
    }

    // Skis on snow or the in-run's ice tracks (issue #193): a bright hiss that grows with speed; skiHiss(level 0..1), 0 = silent.
    let hissNode = null;
    function skiHiss(level) {
      if (!ctx || ctx.state !== 'running') return;
      level = Math.max(0, Math.min(1, fin(level)));
      if (!hissNode) {if (!(level > 0)) return;const n = noise(), hp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter(), g = ctx.createGain();hp.type = 'highpass';hp.frequency.value = 1800;bp.type = 'bandpass';bp.frequency.value = 4200;bp.Q.value = .6;g.gain.value = 0;n.connect(hp).connect(bp).connect(g);out(bed(g));n.start();kr(bp.frequency);hissNode = {g, bp};}
      const t = now();glide(hissNode.g.gain, .09 * level, t, .12);glide(hissNode.bp.frequency, 2600 + 3400 * level, t, .2);
    }

    // Police siren (issue #140): the two-tone of Norwegian emergency vehicles (about B♭4 / E♭5, 0.6 s each), one voice for the
    // loudest police car with the siren on; siren(level 0..1 by distance, pan -1..1). Farther away it is quieter and duller.
    let sirenNode = null;
    function siren(level, pan = 0) {
      if (!ctx || ctx.state !== 'running') return;
      if (!sirenNode) {
        if (!(level > 0)) return;
        const o = ctx.createOscillator(), o2 = ctx.createOscillator(), m2 = ctx.createGain(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), P = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        o.type = 'sawtooth';o2.type = 'square';m2.gain.value = .3;lp.type = 'lowpass';lp.frequency.value = 2400;g.gain.value = 0;
        o.connect(lp);o2.connect(m2).connect(lp);lp.connect(g);if (P) {g.connect(P);out(P);bed(g, P);} else out(bed(g));o.start();o2.start();kr(o.frequency, o2.frequency, lp.frequency);if (P) kr(P.pan);sirenNode = {o, o2, lp, g, P};
      }
      const t = now(), l = Math.max(0, Math.min(1, fin(level))), f = Math.floor(t / .6) % 2 ? 622 : 466;
      glide(sirenNode.o.frequency, f, t, .012);glide(sirenNode.o2.frequency, f * 1.004, t, .012);
      glide(sirenNode.g.gain, .075 * l, t, .08);glide(sirenNode.lp.frequency, 900 + 2300 * l, t, .1);
      if (sirenNode.P) glide(sirenNode.P.pan, Math.max(-1, Math.min(1, fin(pan))), t, .05);
    }

    // The vehicle passing nearest to you (issue #324): slot 'car' (the traffic) or 'transit' (trams, buses); src = {x, z, vx,
    // vz, kind ('car' | 'van' | 'tram' | 'bus' | 'artic' | 'metro'), level} in the world, or null; camera = the three.js camera.
    const passers = {};
    function passBy(slot, src, camera) {
      if (!ctx || ctx.state !== 'running' || !SR) return;
      if (!passers[slot]) {if (!src) return;passers[slot] = SR.passBy(H);}
      passers[slot].ms = performance.now();if (!src || !camera || light) {passers[slot].set(null);return;}// (light sound: no passing vehicle; it glides out and its bed leaves the output)
      const e = camera.matrixWorld.elements, c = camera.position, h = SR.hear(c.x, c.z, e[0], e[2], fin(src.x), fin(src.z), fin(src.vx), fin(src.vz));
      passers[slot].set({...h, speed: Math.hypot(fin(src.vx), fin(src.vz)), kind: src.kind, level: src.level});
    }

    // ---------- Footsteps ----------
    // Footsteps per surface and gait (walk, run, sneak, land): sound-recipes.js stepPlan / footstep (issue #324).
    function footstep(surface, inStair = false, softness = 1) {
      if (!ctx || ctx.state !== 'running' || !SR) return;
      SR.footstep(H, surface, inStair, fin(softness, 1));
    }

    // ---------- One-shot effects ----------
    function sfx(name, opts = {}) {
      if (!ctx || ctx.state !== 'running') return;
      const t = now(), level = fin(opts.gain ?? 1, 1), verb = fin(opts.reverb ?? 0);
      // One voice per effect; from a direction (opts.pan) everything goes through one stereo panner.
      const V = voice(opts.pan, verb), sink = e => vsend(V, e, verb);
      const burst = (freq, q, peak, attack, decay, type = 'bandpass', at = t) => {const n = noise(false), f = ctx.createBiquadFilter(), e = ctx.createGain();f.type = type;f.frequency.value = freq;f.Q.value = q;n.connect(f).connect(e);sink(e);env(e, at, peak * level, attack, decay);play(V, n, at, at + attack + decay + .05);};
      const tone = (f0, f1, peak, attack, decay, type = 'sine', at = t) => {const o = ctx.createOscillator(), e = ctx.createGain();o.type = type;o.frequency.setValueAtTime(f0, at);o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + attack + decay);o.connect(e);sink(e);env(e, at, peak * level, attack, decay);play(V, o, at, at + attack + decay + .05);};
      if (SR && SR.SFX[name]) SR.SFX[name](H, V, t, level, opts, sink);// the improved ones (issue #324)
      else switch (name) {
        // The barber's scissors (issue #197): two quick metal snips; the clippers: a short buzz.
        case 'snip': for (let i = 0; i < 2; i++) {burst(6500, 5, .22, .001, .035, 'bandpass', t + i * .13);tone(3900, 3600, .04, .001, .03, 'triangle', t + i * .13);}break;
        case 'clipper': tone(118, 122, .05, .02, .7, 'sawtooth');burst(3000, 1.5, .04, .02, .7, 'bandpass');break;
        case 'bottleOpen': burst(5000, .7, .25, .01, .35, 'highpass');tone(1800, 1200, .05, .002, .04);break;
        case 'gulp': for (let i = 0; i < 3; i++) tone(160, 90, .25, .02, .12, 'sine', t + .25 + i * .32);break;
        case 'shutter': burst(4000, 2, .3, .001, .03);burst(1500, 2, .2, .001, .05, 'bandpass', t + .07);break;
        // Ski jumping (issue #193): the landing (a heavy thump and the skis slapping the snow); the crowd (a roar that swells, cheers).
        // Downhill skiing (issue #194): a hockey stop's spray of snow (a hissing scrape); a slalom pole knocked (a plastic clack).
        case 'skiSpray': burst(3800, .7, .38, .02, .7, 'highpass');burst(900, .6, .18, .02, .5, 'bandpass');break;
        // Ice (issue #227): a skate's stroke (a short scrape of the blade), the ice cracking, the puck on the stick and the boards,
        // the shuttlecock (a soft hollow pock) and the smash.
        case 'skate': burst(5200, 1.4, .1, .01, .16, 'bandpass');burst(2600, 2, .05, .005, .1);break;
        case 'crack': tone(180, 60, .3, .002, .5, 'sawtooth');burst(900, 1, .4, .002, .5, 'lowpass');for (let i = 0; i < 5; i++) burst(rand(2500, 6000), 4, .2, .001, .06, 'bandpass', t + .05 + i * rand(.04, .12));break;
        case 'puck': burst(1400, 2.5, .45, .001, .04);tone(500, 300, .15, .001, .05, 'triangle');break;
        case 'boards': burst(160, .8, .55, .003, .22, 'lowpass');burst(1000, 1.2, .18, .002, .1);break;
        case 'shuttle': tone(900, 620, .12, .001, .04, 'triangle');burst(3200, 3, .14, .001, .02);break;
        case 'smash': burst(2600, 1.5, .35, .001, .05);tone(700, 300, .18, .001, .06, 'triangle');break;
        case 'pole': burst(1800, 3, .4, .001, .05);tone(620, 380, .12, .002, .09, 'triangle');break;
        case 'skiLand': burst(140, .7, .7, .004, .22, 'lowpass');burst(2400, .8, .25, .002, .3, 'highpass');tone(80, 45, .35, .003, .18);break;
        case 'throw': burst(900, .7, .12, .05, .25);break;
        case 'chains': for (let i = 0; i < 9; i++) tone(rand(1200, 4800), rand(1100, 4600), .05, .002, rand(.2, .7), 'triangle', t + i * .025);burst(3000, 1, .2, .002, .2);break;
        case 'boule': tone(2600, 2500, .25, .001, .25, 'triangle');tone(5200, 5100, .1, .001, .15);burst(3500, 3, .2, .001, .03);break;
        case 'gravel': burst(2500, .8, .15, .01, .18);break;
        case 'scrape': burst(800, .6, .25, .05, .4);break;
        case 'dump': burst(180, .7, .5, .01, .6, 'lowpass');burst(1200, .5, .2, .02, .5);break;
        case 'starter': tone(220, 320, .08, .02, .5, 'square');break;
        // The pennyboard (issue #195): a push (shoe on the road), the pop of an ollie, landing, a fall.
        case 'boardPush': burst(700, .8, .18, .02, .16, 'lowpass');burst(2400, .7, .05, .01, .1);break;
        case 'boardPop': tone(900, 500, .12, .001, .05, 'triangle');burst(1800, 3, .25, .001, .04);burst(220, 1, .25, .002, .08, 'lowpass');break;
        case 'boardLand': burst(300, .9, .35, .002, .14, 'lowpass');burst(2200, 2, .12, .001, .05);break;
        case 'boardFall': burst(400, .7, .45, .003, .3, 'lowpass');burst(1500, .8, .2, .01, .35);tone(160, 70, .2, .003, .25);break;
        case 'alarm': for (let i = 0; i < 6; i++) tone(i % 2 ? 1500 : 1900, i % 2 ? 1500 : 1900, .12, .004, .16, 'square', t + i * .18);break;
        case 'pant': burst(180, .7, .5, .004, .25, 'lowpass');for (let i = 0; i < 4; i++) burst(rand(2000, 4500), 4, .1, .001, .05, 'bandpass', t + .25 + i * .07);tone(880, 880, .05, .004, .12, 'sine', t + .6);break;
        case 'shopDoor': burst(700, .5, .08, .15, .45, 'bandpass');break;
        case 'sniff': burst(3200, .8, .35, .18, .35);burst(5200, 1, .18, .1, .25, 'bandpass', t + .05);break;
        case 'needle': burst(4000, 6, .1, .001, .03);for (let i = 0; i < 4; i++) {tone(62, 48, .55, .01, .16, 'sine', t + .35 + i * .55);tone(58, 44, .35, .01, .14, 'sine', t + .55 + i * .55);}break;
        case 'arm': tone(880, 880, .05, .005, .07, 'square');tone(1320, 1320, .05, .005, .1, 'square', t + .12);break;
        // Paintball (ported from the Unreal version): the marker's shot, a ball breaking, a bounce, the referee's whistle, an empty hopper.
        case 'pbShot': burst(1400, .9, .35, .001, .05);burst(180, 1, .3, .002, .07, 'lowpass');burst(5000, 2, .06, .01, .09);break;
        case 'pbSplat': burst(700, .8, .3, .001, .08);burst(2200, 1.5, .1, .004, .05);break;
        case 'pbBounce': burst(1800, 3, .15, .001, .03);break;
        case 'whistle': tone(2900, 3000, .12, .02, .5, 'sine');tone(3150, 3100, .06, .02, .5, 'sine');break;
        case 'pistolClick': burst(3000, 5, .15, .001, .02);break;
        // Grünerløkka (issues #44, #45, #47): the librarian's shush, a page, table tennis, the kayak.
        case 'shush': burst(3400, 1.3, .55, .06, 1.1);burst(6200, 1, .18, .08, .9);break;
        case 'pageTurn': burst(2600, .7, .12, .03, .22);burst(5200, 1, .05, .01, .12, 'bandpass', t + .12);break;
        case 'pingHit': tone(1400, 900, .16, .001, .05, 'triangle');burst(2800, 4, .25, .001, .025);break;
        case 'pingBounce': tone(1900, 1500, .14, .001, .04, 'triangle');burst(4200, 5, .12, .001, .015);break;
        case 'unlock': tone(1700, 1700, .07, .004, .07, 'square');tone(2300, 2300, .07, .004, .09, 'square', t + .1);burst(1200, 3, .25, .002, .06, 'bandpass', t + .25);break;
        case 'bell': for (let i = 0; i < 2; i++) {tone(3100, 3080, .12, .002, .6, 'sine', t + i * .14);tone(4650, 4600, .05, .002, .4, 'sine', t + i * .14);}break;
        // The driver jobs (issue #248): the tram's bell (two strokes of a deep gong-like bell) and a city bus's horn.
        case 'tramBell': for (let i = 0; i < 2; i++) {tone(1050, 1040, .22, .002, 1.1, 'sine', t + i * .32);tone(2630, 2600, .07, .002, .5, 'sine', t + i * .32);tone(1575, 1570, .06, .002, .7, 'triangle', t + i * .32);}break;
        case 'paddle': burst(900, .8, .12, .04, .28);burst(2600, 1.2, .05, .02, .15, 'bandpass', t + .05);break;
        // KIWI Storgata (issue #65): the people, the wizard and the four magic powers.
        case 'hm': tone(180, 150, .05, .03, .25, 'triangle');tone(240, 200, .04, .03, .2, 'triangle', t + .18);break;
        case 'mystic': for (let i = 0; i < 5; i++) tone([523, 659, 784, 988, 1175][i], [523, 659, 784, 988, 1175][i] * 1.01, .05, .02, .55, 'sine', t + i * .09);break;
        case 'quest': tone(660, 660, .08, .01, .18, 'triangle');tone(880, 880, .08, .01, .3, 'triangle', t + .12);break;
        case 'harmonica': for (let i = 0; i < 6; i++) {const f = [392, 440, 494, 440, 392, 523][i];tone(f, f, .06, .03, .22, 'sawtooth', t + i * .2);tone(f * 2, f * 2, .03, .03, .2, 'square', t + i * .2);}break;
        case 'bark': for (let i = 0; i < 2; i++) {tone(520, 260, .16, .005, .09, 'sawtooth', t + i * .22);burst(900, 2, .12, .002, .06, 'bandpass', t + i * .22);}break;
        case 'flap': for (let i = 0; i < 10; i++) burst(rand(700, 1600), 1.2, .09, .004, .05, 'bandpass', t + i * rand(.03, .07));break;
        // The odd jobs (issue #225): a rat's squeak, a cat's meow, the air rifle, a shovel's bonk and swish, a puff, a thrown paper, scrubbing.
        case 'squeak': for (let i = 0; i < 2; i++) tone(rand(2600, 3400), rand(3600, 4400), .05, .004, .07, 'triangle', t + i * rand(.08, .12));break;
        case 'meow': tone(520, 760, .07, .08, .25, 'sawtooth');tone(760, 430, .06, .02, .35, 'sawtooth', t + .3);burst(1400, 2, .03, .05, .5, 'bandpass');break;
        case 'airgun': burst(2600, .8, .3, .001, .06, 'highpass');burst(700, 1.2, .18, .002, .05);tone(900, 300, .06, .001, .04, 'triangle');break;
        case 'bonk': tone(420, 160, .3, .002, .16, 'triangle');burst(900, 1.5, .25, .002, .08, 'lowpass');tone(1900, 1500, .05, .002, .2, 'sine', t + .02);break;
        case 'swish': burst(1500, .7, .16, .03, .16, 'bandpass');break;
        case 'puff': burst(900, .6, .2, .01, .3, 'lowpass');burst(3000, .8, .06, .02, .2, 'highpass');break;
        case 'paper': burst(2200, .8, .14, .01, .12, 'bandpass');burst(400, 1, .1, .003, .06, 'lowpass', t + .5);break;
        case 'scrub': for (let i = 0; i < 3; i++) burst(rand(2500, 4200), 1.5, .07, .01, .06, 'bandpass', t + i * .07);break;
        case 'pluck': {const f = opts.freq || 330;tone(f, f * .995, .14, .003, .7, 'triangle');tone(f * 2, f * 1.99, .04, .003, .35, 'sine');}break;
        case 'mushroom': tone(1320, 1980, .07, .005, .25, 'sine');tone(1760, 2640, .05, .005, .3, 'sine', t + .08);break;
        case 'learn': for (let i = 0; i < 8; i++) tone(440 * Math.pow(2, i / 4), 440 * Math.pow(2, i / 4) * 1.02, .06, .02, .6, 'sine', t + i * .07);burst(5000, 1, .08, .3, .8, 'highpass', t + .2);break;
        case 'levitate': tone(300, 620, .07, .2, .7, 'sine');burst(2200, .6, .06, .25, .6, 'bandpass');break;
        case 'land': burst(400, .8, .12, .005, .15, 'lowpass');break;
        // Jumping (issue #144): a short breath and a whoosh at take-off; a thud on landing (gain grows with the fall).
        case 'jump': burst(1400, .9, .05, .02, .16, 'bandpass');burst(700, 1.2, .07, .01, .09, 'bandpass');tone(190, 150, .03, .01, .08, 'triangle');break;
        case 'blink': tone(1800, 240, .12, .002, .22, 'sawtooth');burst(4000, 1.5, .18, .002, .18, 'highpass');tone(240, 1600, .08, .005, .18, 'sine', t + .12);break;
        case 'gust': burst(500, .5, .5, .05, .9, 'lowpass');burst(1800, .4, .25, .1, .8, 'bandpass');burst(3600, .6, .1, .05, .5, 'highpass', t + .1);break;
        case 'orbOn': tone(880, 1320, .07, .02, .4, 'sine');tone(1320, 1760, .05, .02, .5, 'sine', t + .1);break;
        case 'orbOff': tone(1320, 660, .05, .01, .3, 'sine');break;
        // Minigolf (issue #114): the putter's click, the ball against a rail, rattling round the rim, dropping in, the loop.
        case 'putt': tone(1050, 900, .18, .001, .05, 'triangle');burst(2400, 3, .22, .001, .025);break;
        case 'golfWall': tone(820, 640, .14, .001, .06, 'square');burst(3200, 4, .14, .001, .02);break;
        case 'golfLip': for (let i = 0; i < 3; i++) tone(1500 - i * 200, 1300 - i * 200, .06, .001, .04, 'triangle', t + i * .05);break;
        case 'golfCup': tone(420, 300, .2, .002, .12, 'triangle');tone(980, 760, .1, .001, .07, 'square', t + .08);burst(1800, 3, .15, .001, .05, 'bandpass', t + .14);tone(330, 260, .18, .002, .18, 'sine', t + .18);break;
        case 'golfLoop': tone(300, 900, .06, .05, .45, 'sine');burst(1200, 1, .05, .1, .35);break;
        case 'noMana': tone(220, 180, .06, .01, .18, 'square');break;
        // Prop hunt (issue #124): a hider's whistle (from where it stands), a taunt, hits, a wrong hit, found, the round's horns.
        case 'phWhistle': tone(1650, 2350, .16, .04, .26, 'sine');tone(2350, 1550, .14, .02, .38, 'sine', t + .34);break;
        case 'phTaunt': if (Math.random() < .5) {tone(784, 770, .16, .01, .22, 'sine');tone(622, 610, .16, .01, .3, 'sine', t + .3);tone(784, 770, .12, .01, .2, 'sine', t + .75);tone(622, 610, .12, .01, .3, 'sine', t + 1.05);}
          else for (let i = 0; i < 3; i++) {tone(520, 300, .14, .005, .1, 'sawtooth', t + i * .18);burst(1400, 2, .08, .003, .06, 'bandpass', t + i * .18);}break;
        case 'phHit': tone(900, 560, .2, .002, .08, 'triangle');burst(2200, 2, .25, .001, .05);break;
        case 'phHurt': burst(420, 1, .35, .002, .14, 'lowpass');tone(320, 180, .12, .002, .12, 'square');break;
        case 'phWrong': tone(190, 150, .14, .005, .3, 'square');burst(700, 1, .2, .002, .12, 'lowpass');break;
        case 'phFound': burst(1300, 1, .35, .001, .08);for (let i = 0; i < 4; i++) tone(880 / (1 + i * .25), 840 / (1 + i * .25), .1, .005, .16, 'triangle', t + .1 + i * .13);break;
        case 'phPoof': burst(900, .6, .3, .01, .28);tone(380, 920, .05, .01, .16, 'sine');break;
        case 'phStart': [392, 523, 659].forEach((f, i) => tone(f, f, .1, .01, .3, 'triangle', t + i * .16));break;
        case 'phGo': tone(1046, 1046, .1, .005, .2, 'square');tone(1568, 1568, .1, .005, .35, 'square', t + .22);break;
        case 'phEnd': [659, 523, 392, 523].forEach((f, i) => tone(f, f, .1, .01, .3, 'triangle', t + i * .2));break;
      }
      if (V.src.length) commit(V);else release(V);// (an effect that made no sound, as a crash too slow to hear: the voice, its panner and its echo send all come off)
    }

    // ---------- Engines ----------
    // Engines are set from the frame loop. pace() is the time since the last set (s): a glide is never shorter than one
    // frame, so at 20 fps or after a hitch the pitch slides instead of jumping in steps (at 60 fps it is as before).
    function pacer() {let last = 0;return () => {const ms = performance.now(), s = last ? Math.min(.3, (ms - last) / 1000) : 0;last = ms;return s;};}
    function engine(kind) {
      if (!init()) return {set() {}, stop() {}};
      if (kind === 'heli') return heliEngine();
      if (kind === 'drone') return droneMotors();
      if (kind === 'emotor') return eMotor();
      if (kind === 'squeal') return squeal();
      if (kind === 'board') return boardRoll();
      if (SR && SR.ENGINES[kind]) return SR.engine(H, kind);// car, van, lorry, electric car, motorbike, moped (issue #324)
      if (SR && SR.MOTORS[kind]) return SR.motor(H, kind);// what you ride: ebus, tram, metro, train
      const spec = {moped: {cyl: 1, idle: 1800, max: 8500, tone: .95, gain: .13}, bike: {cyl: 4, idle: 1300, max: 11500, tone: 1, gain: .22}, car: {cyl: 4, idle: 800, max: 6200, tone: .6, gain: .16}, excavator: {cyl: 4, idle: 900, max: 2100, tone: .45, gain: .2}, plane: {cyl: 4, idle: 700, max: 2750, tone: .85, gain: .22}, diesel: {cyl: 6, idle: 650, max: 2200, tone: .4, gain: .22}}[kind] || {cyl: 4, idle: 800, max: 6200, tone: .6, gain: .16};
      const t = now(), saw = ctx.createOscillator(), sq = ctx.createOscillator(), sub = ctx.createOscillator();saw.type = 'sawtooth';sq.type = 'square';sub.type = 'sine';
      const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);for (let i = 0; i < 1024; i++) {const x = i / 512 - 1;curve[i] = Math.tanh(x * 3);}shaper.curve = curve;
      const lp = ctx.createBiquadFilter();lp.type = 'lowpass';const g = ctx.createGain();g.gain.value = 0;
      const mix = ctx.createGain();mix.gain.value = .5;saw.connect(mix);const sqG = ctx.createGain();sqG.gain.value = .25;sq.connect(sqG).connect(mix);const subG = ctx.createGain();subG.gain.value = .6;sub.connect(subG).connect(mix);
      // Exhaust roughness: noise amplitude-modulated at the firing frequency.
      const n = noise(), nf = ctx.createBiquadFilter(), nG = ctx.createGain(), am = ctx.createGain();nf.type = 'bandpass';nf.frequency.value = 900;nf.Q.value = .7;nG.gain.value = .25;n.connect(nf).connect(am).connect(nG).connect(mix);
      const amOsc = ctx.createOscillator();amOsc.type = 'square';const amDepth = ctx.createGain();amDepth.gain.value = .5;amOsc.connect(amDepth).connect(am.gain);am.gain.value = .5;
      mix.connect(shaper).connect(lp).connect(g);out(g);
      kr(saw.frequency, sq.frequency, sub.frequency, amOsc.frequency, lp.frequency, g.gain);[saw, sq, sub, amOsc].forEach(o => o.start(t));n.start(t);
      let hyd = null;const pace = pacer();
      const api = {
        set(rpm, throttle = 0) {
          const tt = now(), k = pace(), fire = rpm / 60 * spec.cyl / 2, f = Math.max(.03, k), q = Math.max(.05, k);
          glide(saw.frequency, fire, tt, f);glide(sq.frequency, fire * 2.01, tt, f);glide(sub.frequency, fire * .5, tt, f);glide(amOsc.frequency, fire, tt, f);
          glide(lp.frequency, 300 + 2600 * spec.tone * (.25 + .75 * throttle) * Math.min(1, rpm / spec.max + .2), tt, q);
          glide(g.gain, spec.gain * (.35 + .65 * throttle) * (.7 + .3 * rpm / spec.max), tt, q);
        },
        hydraulics(flow) {
          if (!hyd) {const o = ctx.createOscillator(), hg = ctx.createGain(), hn = noise(), hf = ctx.createBiquadFilter();o.type = 'sawtooth';hf.type = 'bandpass';hf.frequency.value = 1400;hf.Q.value = 2;hg.gain.value = 0;o.connect(hg);hn.connect(hf).connect(hg);out(hg);o.start();hn.start();kr(o.frequency, hg.gain);hyd = {o, hn, hg};}
          const tt = now();glide(hyd.o.frequency, 380 + 260 * flow, tt, .05);glide(hyd.hg.gain, .05 * flow, tt, .08);
        },
        // Stop: fade out, then stop every source (the hydraulics' noise too: it used to run on, silent, for ever) and let go.
        stop() {const tt = now();glide(g.gain, 0, tt, .15);if (hyd) glide(hyd.hg.gain, 0, tt, .08);setTimeout(() => {[saw, sq, sub, amOsc, n].forEach(o => {try {o.stop();} catch {}});if (hyd) {try {hyd.o.stop();hyd.hn.stop();} catch {}try {hyd.hg.disconnect();} catch {}}try {g.disconnect();} catch {}}, 900);},
        spec
      };
      return api;
    }
    // Helicopter: main-rotor blade slap (noise, amplitude-modulated at the blade-passing rate), turbine whine, tail-rotor buzz.
    // set(rotor 0..1, load 0..1)
    function heliEngine() {
      const t = now(), n = noise(), bp = ctx.createBiquadFilter(), am = ctx.createGain(), slapG = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      bp.type = 'bandpass';bp.frequency.value = 260;bp.Q.value = .9;am.gain.value = .35;lfo.type = 'sawtooth';depth.gain.value = .65;lfo.connect(depth).connect(am.gain);
      slapG.gain.value = 0;n.connect(bp).connect(am).connect(slapG);out(slapG);// (it had an echo send of .08: 48 dB under the rotor in an aircraft, never heard, and it kept the convolver awake; issue #333)
      const rumble = noise(), rlp = ctx.createBiquadFilter(), rG = ctx.createGain();rlp.type = 'lowpass';rlp.frequency.value = 110;rG.gain.value = 0;rumble.connect(rlp).connect(rG);out(rG);
      const tur = ctx.createOscillator(), tur2 = ctx.createOscillator(), tG = ctx.createGain();tur.type = 'sine';tur2.type = 'triangle';tG.gain.value = 0;tur.connect(tG);tur2.connect(tG);out(tG);
      const tail = ctx.createOscillator(), tlp = ctx.createBiquadFilter(), tailG = ctx.createGain();tail.type = 'sawtooth';tlp.type = 'lowpass';tlp.frequency.value = 420;tailG.gain.value = 0;tail.connect(tlp).connect(tailG);out(tailG);
      kr(lfo.frequency, tail.frequency, tur.frequency, tur2.frequency, slapG.gain, rG.gain, tG.gain, tailG.gain);[lfo, tur, tur2, tail].forEach(o => o.start(t));n.start(t);rumble.start(t);const pace = pacer();
      return {
        set(rpm, load = 0) {
          const tt = now(), k = pace(), a = Math.max(.1, k), b = Math.max(.2, k), blade = 3 * 6.4 * rpm;
          glide(lfo.frequency, Math.max(.5, blade), tt, a);glide(tail.frequency, 30 + 85 * rpm, tt, a);
          glide(tur.frequency, 500 + 1150 * rpm, tt, b);glide(tur2.frequency, 1000 + 2300 * rpm, tt, b);
          glide(slapG.gain, .32 * rpm * rpm * (.6 + .5 * load), tt, a);glide(rG.gain, .22 * rpm * (.5 + .5 * load), tt, a);
          glide(tG.gain, .012 * rpm, tt, b);glide(tailG.gain, .025 * rpm, tt, a);
        },
        stop() {const tt = now();[slapG, rG, tG, tailG].forEach(g => glide(g.gain, 0, tt, .4));setTimeout(() => {[lfo, tur, tur2, tail, n, rumble].forEach(o => {try {o.stop();} catch {}});[slapG, rG, tG, tailG].forEach(g => {try {g.disconnect();} catch {}});}, 2500);}
      };
    }
    // Tyre squeal (issue #196): narrow-band noise and a wavering tone that follow how hard the tyres slide. set(level 0..1, speed m/s)
    function squeal() {
      const t = now(), n = noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), o = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain(), of = ctx.createBiquadFilter(), og = ctx.createGain();
      bp.type = 'bandpass';bp.frequency.value = 1500;bp.Q.value = 7;g.gain.value = 0;n.connect(bp).connect(g);
      o.type = 'sawtooth';o.frequency.value = 780;lfo.frequency.value = 6.5;depth.gain.value = 35;lfo.connect(depth).connect(o.frequency);of.type = 'bandpass';of.frequency.value = 1600;of.Q.value = 2;og.gain.value = .35;o.connect(of).connect(og).connect(g);
      // A bed (issue #333): the tyres hold nearly all the time, and its nine nodes ran on the output for the whole drive.
      kr(bp.frequency, o.frequency);out(bed(g));n.start(t);o.start(t);lfo.start(t);const pace = pacer();
      return {
        set(level, speed = 0) {const tt = now(), k = Math.max(.05, pace()), l = Math.max(0, Math.min(1, fin(level)));glide(g.gain, .085 * l * Math.min(1, .4 + l), tt, k);if (!(l > 0)) return;glide(bp.frequency, 1150 + Math.min(900, fin(speed) * 35), tt, k);glide(o.frequency, 700 + Math.min(300, fin(speed) * 12), tt, k);},
        stop() {const tt = now();glide(g.gain, 0, tt, .08);setTimeout(() => {try {n.stop();o.stop();lfo.stop();} catch {}unbed(g);try {g.disconnect();} catch {}}, 700);}
      };
    }
    // Pennyboard wheels (issue #195): a rumble that rises with the speed and gets rougher on gravel and grass, and the
    // shoe's scrape while you foot-brake. set(speed m/s, rough 0..1, brake 0..1)
    function boardRoll() {
      const t = now(), n = noise(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      lp.type = 'lowpass';lp.frequency.value = 300;lp.Q.value = .8;g.gain.value = 0;am.gain.value = .7;lfo.type = 'square';lfo.frequency.value = 3;depth.gain.value = .25;lfo.connect(depth).connect(am.gain);n.connect(lp).connect(am).connect(g);out(g);
      const s = noise(), hp = ctx.createBiquadFilter(), sg = ctx.createGain();hp.type = 'bandpass';hp.frequency.value = 2200;hp.Q.value = .6;sg.gain.value = 0;s.connect(hp).connect(sg);out(sg);
      kr(lp.frequency, g.gain, lfo.frequency, sg.gain);n.start(t);s.start(t);lfo.start(t);const pace = pacer();
      return {
        set(speed, rough = 0, brake = 0) {const tt = now(), k = Math.max(.05, pace()), v = Math.max(0, fin(speed)), r = Math.max(0, Math.min(1, fin(rough)));glide(lp.frequency, 180 + v * 45 + r * 900, tt, k);glide(g.gain, Math.min(.16, v * .018) * (1 + r * 1.4), tt, k);glide(lfo.frequency, 1 + v * 1.6, tt, k);glide(sg.gain, Math.min(1, fin(brake)) * Math.min(1, v / 2) * .07, tt, k);},
        stop() {const tt = now();glide(g.gain, 0, tt, .1);glide(sg.gain, 0, tt, .1);setTimeout(() => {try {n.stop();s.stop();lfo.stop();} catch {}try {g.disconnect();sg.disconnect();} catch {}}, 700);}
      };
    }
    // FPV quad: four slightly detuned motors (whine) plus propeller wash. set(thrust 0..1, level 0..1 = distance from the pilot)
    // E-scooter / e-bike hub motor (issue #57): a soft whine rising with the speed, louder under power, and a little tyre hiss.
    function eMotor() {
      const t = now(), o = ctx.createOscillator(), o2 = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();o.type = 'triangle';o2.type = 'sine';bp.type = 'bandpass';bp.frequency.value = 900;bp.Q.value = 1.2;g.gain.value = 0;
      o.connect(bp);o2.connect(bp);bp.connect(g);out(g);o.start(t);o2.start(t);
      const hiss = noise(), hf = ctx.createBiquadFilter(), hG = ctx.createGain();hf.type = 'highpass';hf.frequency.value = 2500;hG.gain.value = 0;hiss.connect(hf).connect(hG);out(hG);hiss.start(t);kr(o.frequency, o2.frequency, bp.frequency, g.gain, hG.gain);
      const pace = pacer();
      return {
        set(level, power = 0) {const tt = now(), k = pace(), l = Math.max(0, Math.min(1.4, level));glide(o.frequency, 180 + 900 * l, tt, Math.max(.05, k));glide(o2.frequency, 360 + 1800 * l, tt, Math.max(.05, k));glide(bp.frequency, 500 + 1400 * l, tt, Math.max(.08, k));glide(g.gain, (.004 + .03 * power) * Math.min(1, l * 3 + .2), tt, Math.max(.06, k));glide(hG.gain, .012 * Math.min(1, l), tt, Math.max(.1, k));},
        stop() {const tt = now();glide(g.gain, 0, tt, .1);glide(hG.gain, 0, tt, .1);setTimeout(() => {try {o.stop();o2.stop();hiss.stop();} catch {}try {g.disconnect();hG.disconnect();} catch {}}, 800);}
      };
    }
    function droneMotors() {
      const t = now(), bp = ctx.createBiquadFilter(), g = ctx.createGain();bp.type = 'bandpass';bp.frequency.value = 1400;bp.Q.value = .5;g.gain.value = 0;bp.connect(g);out(g);
      const motors = [1, 1.013, .987, 1.021].map(k => {const o = ctx.createOscillator();o.type = 'sawtooth';o.connect(bp);o.start(t);return {o, k};});
      const wash = noise(), wf = ctx.createBiquadFilter(), wG = ctx.createGain();wf.type = 'bandpass';wf.frequency.value = 2600;wf.Q.value = .6;wG.gain.value = 0;wash.connect(wf).connect(wG);out(wG);wash.start(t);kr(g.gain, wG.gain, ...motors.map(m => m.o.frequency));
      const pace = pacer();
      return {
        set(thrust, level = 1) {const tt = now(), k = pace(), f = Math.max(.04, k), q = Math.max(.05, k);for (let i = 0; i < motors.length; i++) glide(motors[i].o.frequency, (150 + 560 * thrust) * motors[i].k, tt, f);glide(g.gain, (.02 + .07 * thrust) * level, tt, q);glide(wG.gain, .05 * thrust * level, tt, q);},
        stop() {const tt = now();glide(g.gain, 0, tt, .1);glide(wG.gain, 0, tt, .1);setTimeout(() => {motors.forEach(m => {try {m.o.stop();} catch {}});try {wash.stop();} catch {}try {g.disconnect();wG.disconnect();} catch {}}, 800);}
      };
    }
    // Bullet time: the world sounds muffled and low (a low-pass on everything except the music).
    let muffleF = null;
    function muffle(on) {
      if (!init()) return;if (!muffleF) {muffleF = ctx.createBiquadFilter();muffleF.type = 'lowpass';muffleF.frequency.value = 20000;master.disconnect();master.connect(muffleF).connect(bus);}
      muffleF.frequency.setTargetAtTime(on ? 700 : 20000, now(), .25);
    }
    // The numbers for the sound meter and the tests (issue #323). sources = oscillators and noise players of the one-shot
    // sounds playing now; beds / engines = looping sounds on the output; underruns from the browser (playbackStats).
    let engines = 0;
    const counted = e => {if (!ctx) return e;engines++;const stop = e.stop;let off = false;e.stop = function () {if (!off) {off = true;engines--;}return stop.apply(this, arguments);};return e;};
    function snapshot() {
      let v = 0, n = 0;if (ctx) {const t = now();for (const V of voices) if (V.end >= t) {v++;n += V.src.length;}}
      const pb = ctx && ctx.playbackStats;let on = 0;for (const b of beds) if (b.on) on++;
      // pcSlow = how many times slower than its best the PC is now (1 = at its best); load / peak = the browser's own
      // number for the sound thread (null where it has none); echo = the echo's level now; echoOn = a sound went to
      // the echo in the last 4 s (it is at work: the dearest single thing on the sound thread).
      return {state: ctx ? ctx.state : 'off', time: ctx ? ctx.currentTime : 0, voices: v, sources: n, maxVoices: light ? LIGHT_VOICES : MAX_VOICES, maxSources: light ? LIGHT_SOURCES : MAX_SOURCES, beds: on, engines, quality, light, why: wd.why,
        pcSlow: Math.round(sp.ratio * 10) / 10, load: cap ? cap.load : null, peak: cap ? cap.peak : null, echo: hall, echoOn: !!ctx && !light && ctx.currentTime - echoT < 4,
        underruns: pb ? pb.underrunEvents : null, underrunS: pb ? pb.underrunDuration : null, totalS: pb ? pb.totalDuration : null, ...stats, repairs: stats.wakes + stats.restarts + stats.reopens + stats.levels};
    }
    // The helpers sound-recipes.js builds its sounds with (issue #324): the engine's own, nothing new.
    const H = {get ctx() {return ctx;}, now, rand, fin, noise, voice, vsend, play, commit, out, bed, unbed, glide, kr, pacer, env, light: () => light};
    const api = {resume, ambience, footstep, sfx, engine: kind => counted(engine(kind)), passBy, fire, water, siren, rush, skiHiss, muffle, loop, glide, stats: snapshot, setQuality, get quality() {return quality;}, ondevicechange: null, onproblem: null, get context() {return ctx;}, get output() {return bus || null;}};
    return api;
  }
  return {create, MAX_VOICES, MAX_SOURCES, LIGHT_VOICES, LIGHT_SOURCES, HALL_MIN, SLOW_K, SLOW_S, FAST_HOLD_S, REPAIR_S};
});

/* Procedural soundtrack (Web Audio API, no sound files). Every track is composed here as notes and synthesised live,
 * scheduled bar by bar 8 s ahead on the audio clock (see `due`), and loops seamlessly. Since issue #323 the bars are
 * worked out off the sound card's thread (an OfflineAudioContext renders a few bars into a buffer, see `renderBars`); the
 * sound card's thread only plays the buffers. Live synthesis stays as the way back when that is not possible.
 *   main      "Torshov Evening" – calm lo-fi / ambient (electric piano, pad, soft bass, brushed drums, bells), D major,
 *                                  72 bpm, 45 bars = exactly 150 s (2.5 minutes)
 *   discgolf  "Fairway Breeze"  – breezy acoustic guitar picking, shaker, claps, whistled tune, G major, 96 bpm, 32 bars = 80 s
 *   petanque  "Café du parc"    – French musette waltz (accordion, oom-pah-pah, mandolin), A minor / C major, 160 bpm 3/4,
 *                                  64 bars = 72 s
 *   mission   "Stairwell"       – tense pulse ostinato, drone, heartbeat kick, strings, low brass, D minor, 100 bpm,
 *                                  32 bars = 76.8 s
 *   minigolf  "Putting Green Swing" – swing with walking bass, brushes, ride, electric piano, whistle and bells, F major,
 *                                  120 bpm, AABA 32 bars = 64 s (issue #114; also plays inside Oslo Camping)
 *   prophunt  "Tiptoe"          – sneaky pizzicato bass on tiptoe, muted hats, a chromatic creeping tune on pluck, whistle and bells,
 *                                  E minor, 112 bpm, 32 bars = 68.6 s (issue #124, during a prop hunt match)
 * Records for the LP player in Rathkes gate 1C (issue #116; GameMusic.records): lp1 "Søndagsjazz" (jazz trio, 73.8 s),
 * lp2 "Bossa på Løkka" (bossa nova, 72.7 s), lp3 "Lavalampe" (soul and disco, 68.6 s), lp4 "Fjellvise" (folk waltz, 80 s).
 * GameMusic.create() -> {attach(audioContext, output), play(name|null), setVolume(0..1), volume, current, position(),
 *   recordPlay(name, pos, needle), recordStop(fade), recordOutput (GainNode to route), record, duck(0..1), context}
 * GameMusic.tracks -> {name: {title, artist, style, record, bpm, beats, bars, seconds}}
 * GameMusic.renderOffline(name, seconds) -> Promise<AudioBuffer> (tests and previews)
 * Issue #333: prepare(name, bar, pieces, urgent) makes a tune's first pieces ahead in quiet moments (the playlist says
 * which tunes can come next); a tune starts with a whole piece or two pieces ready; a piece that is late is bridged
 * (the bar before it once more, softer) instead of a silence. See "pieces made ahead" and bridge() below.
 */
(function (root, factory) {
  root.GameMusic = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function mulberry32(a) {return function () {a |= 0;a = a + 0x6D2B79F5 | 0;let t = Math.imul(a ^ a >>> 15, 1 | a);t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;return ((t ^ t >>> 14) >>> 0) / 4294967296;};}

  // ---------- Instruments ----------
  function makeKit(ctx) {
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    // Pitches and filter cutoffs are worked out once per 128 samples ('k-rate'), not for every sample: the same sound for much
    // less work on the sound card's thread (issue #244). Not the electric piano's carrier: its frequency is modulated at audio rate.
    const kr = p => {try {p.automationRate = 'k-rate';} catch {}};
    // (Issue #333: the pitch is set on the oscillator itself, not only as an event at the note's start. A 'k-rate' value
    // is read once per 128 samples, at the block's first sample; an event at the note's start, inside a block, came too late
    // for that block, so every note began with up to 2.7 ms at the oscillator's own 440 Hz. That moved the note's phase by
    // an amount that depends on where its start falls in the blocks, which is different in every render: the same drone
    // from two pieces added up to a bump of 2-6.6 dB where they overlap. The same for a filter: at() below.)
    const osc = (type, f, t) => {const o = ctx.createOscillator();o.type = type;kr(o.frequency);o.frequency.value = f;o.frequency.setValueAtTime(f, t);return o;};
    // A value from the first sample on, and as an event at t (for the ramps that follow it).
    const at = (p, v, t) => {p.value = v;p.setValueAtTime(v, t);};
    const gain = v => {const g = ctx.createGain();g.gain.value = v;return g;};
    const filt = (type, f, q = .7) => {const b = ctx.createBiquadFilter();kr(b.frequency);kr(b.Q);kr(b.gain);b.type = type;b.frequency.value = f;b.Q.value = q;return b;};
    const noise = (t, dur) => {const s = ctx.createBufferSource();s.buffer = noiseBuf;s.start(t, Math.random() * 1.5);s.stop(t + dur);return s;};
    // Every voice goes to the track's dry bus and, scaled, to its reverb bus.
    // A note's last node stays connected to the bus after the note has ended, and the browser keeps working on it (on the
    // sound card's thread, every 128 samples) until the garbage collector frees it, which in a game this size can be minutes:
    // thousands of finished notes made the sound fall behind (crackle, drop-outs; issue #244, measured on a real output). So each
    // note says when it ends (`end`, on the audio clock) and sweep() takes ended notes off the bus.
    const ended = [];let lastEnd = 0;// lastEnd: when the last note of all ends (a rendered piece must be that long)
    function send(node, bus, wet, end) {if (end > lastEnd) lastEnd = end;node.connect(bus.dry);let g = null;if (wet) {g = gain(wet);node.connect(g);g.connect(bus.wet);}ended.push([end + .1, node, g]);}
    function sweep(now) {let k = 0;for (const e of ended) {if (e[0] < now) {try {e[1].disconnect();} catch {}if (e[2]) try {e[2].disconnect();} catch {}} else ended[k++] = e;}ended.length = k;}
    // Attack to a level, hold, then release (linear ramps: no clicks, and they always reach zero).
    function hold(p, t, level, attack, dur, release) {p.setValueAtTime(0, t);p.linearRampToValueAtTime(level, t + attack);p.setValueAtTime(level, t + Math.max(attack, dur));p.linearRampToValueAtTime(0, t + Math.max(attack, dur) + release);}
    return {sweep, get pending() {return ended.length;}, get lastEnd() {return lastEnd;},
      // Rhodes-like electric piano: two-operator FM with a decaying index plus a short tine.
      epiano(bus, t, m, dur, vel = .5) {
        const f = mtof(m), car = osc('sine', f, t), mod = osc('sine', f, t), mg = gain(0), amp = gain(0), tine = osc('sine', f * 4.02, t), tg = gain(0);
        try {car.frequency.automationRate = 'a-rate';} catch {}mg.gain.setValueAtTime(f * (.3 + 1.4 * vel), t);mg.gain.setTargetAtTime(f * .12, t, .35);mod.connect(mg).connect(car.frequency);
        tg.gain.setValueAtTime(.16 * vel, t);tg.gain.setTargetAtTime(0, t, .05);tine.connect(tg).connect(amp);car.connect(amp);
        const p = amp.gain, pk = .1 * vel;p.setValueAtTime(0, t);p.linearRampToValueAtTime(pk, t + .005);p.setTargetAtTime(pk * .35, t + .005, .5);p.setTargetAtTime(0, t + dur, .12);
        send(amp, bus, .35, t + dur + .9);const end = t + dur + .9;[car, mod, tine].forEach(o => {o.start(t);o.stop(end);});
      },
      // Warm detuned-saw pad behind a slowly opening low-pass.
      pad(bus, t, m, dur, vel = .5, bright = 900) {
        const f = mtof(m), lp = filt('lowpass', bright * .5, .4), amp = gain(0);
        lp.frequency.setValueAtTime(bright * .5, t);lp.frequency.linearRampToValueAtTime(bright, t + dur * .5);lp.frequency.linearRampToValueAtTime(bright * .6, t + dur + 1.2);
        const os = [-7, 7].map(c => {const o = osc('sawtooth', f * Math.pow(2, c / 1200), t);o.connect(lp);return o;});
        lp.connect(amp);hold(amp.gain, t, .028 * vel, Math.min(1.2, dur * .4), dur, 1.4);
        send(amp, bus, .6, t + dur + 1.5);os.forEach(o => {o.start(t);o.stop(t + dur + 1.5);});
      },
      bass(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o1 = osc('sine', f, t), o2 = osc('triangle', f * 2, t), g2 = gain(.18), lp = filt('lowpass', 520), amp = gain(0);
        o1.connect(lp);o2.connect(g2).connect(lp);lp.connect(amp);
        const p = amp.gain;p.setValueAtTime(0, t);p.linearRampToValueAtTime(.24 * vel, t + .012);p.setTargetAtTime(.17 * vel, t + .012, .25);p.setValueAtTime(.17 * vel, t + dur);p.linearRampToValueAtTime(0, t + dur + .08);
        send(amp, bus, 0, t + dur + .15);[o1, o2].forEach(o => {o.start(t);o.stop(t + dur + .15);});
      },
      kick(bus, t, vel = .6) {
        const o = osc('sine', 120, t), amp = gain(0);o.frequency.exponentialRampToValueAtTime(42, t + .12);
        amp.gain.setValueAtTime(.55 * vel, t);amp.gain.setTargetAtTime(0, t + .02, .09);o.connect(amp);send(amp, bus, 0, t + .6);o.start(t);o.stop(t + .6);
      },
      brush(bus, t, vel = .5) {const n = noise(t, .35), bp = filt('bandpass', 2600, .6), amp = gain(0);n.connect(bp).connect(amp);amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.09 * vel, t + .006);amp.gain.setTargetAtTime(0, t + .01, .07);send(amp, bus, .25, t + .35);},
      hat(bus, t, vel = .4, open = false) {const n = noise(t, open ? .45 : .12), hp = filt('highpass', 7500), amp = gain(0);n.connect(hp).connect(amp);amp.gain.setValueAtTime(.05 * vel, t);amp.gain.setTargetAtTime(0, t + .002, open ? .08 : .018);send(amp, bus, .1, t + (open ? .45 : .12));},
      shaker(bus, t, vel = .4) {const n = noise(t, .12), bp = filt('bandpass', 6500, 1.2), amp = gain(0);n.connect(bp).connect(amp);amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.06 * vel, t + .015);amp.gain.setTargetAtTime(0, t + .02, .025);send(amp, bus, .1, t + .12);},
      clap(bus, t, vel = .5) {const bp = filt('bandpass', 1300, .9), amp = gain(0);bp.connect(amp);for (let i = 0; i < 3; i++) noise(t + i * .011, .02).connect(bp);amp.gain.setValueAtTime(.12 * vel, t);amp.gain.setTargetAtTime(0, t + .03, .05);send(amp, bus, .3, t + .05);},
      // Soft mallet bell / celesta.
      bell(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o1 = osc('sine', f, t), o2 = osc('sine', f * 4, t), g2 = gain(0), amp = gain(0);
        g2.gain.setValueAtTime(.3, t);g2.gain.setTargetAtTime(0, t, .06);o1.connect(amp);o2.connect(g2).connect(amp);
        amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.075 * vel, t + .003);amp.gain.setTargetAtTime(0, t + .003, Math.min(.6, dur * .5 + .15));
        send(amp, bus, .45, t + dur + 2.5);[o1, o2].forEach(o => {o.start(t);o.stop(t + dur + 2.5);});
      },
      // Plucked steel string (guitar, mandolin): bright attack that darkens quickly.
      pluck(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o = osc('sawtooth', f, t), o2 = osc('triangle', f * 1.003, t), lp = filt('lowpass', 3200, 1.5), amp = gain(0);
        at(lp.frequency, 800 + 3200 * vel, t);lp.frequency.setTargetAtTime(f * 1.5 + 200, t, .07);
        o.connect(lp);o2.connect(lp);lp.connect(amp);amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.1 * vel, t + .003);amp.gain.setTargetAtTime(0, t + .003, Math.min(.45, dur * .4));
        send(amp, bus, .3, t + dur + 2);[o, o2].forEach(x => {x.start(t);x.stop(t + dur + 2);});
      },
      // Whistled melody: sine with a small scoop into the note and delayed vibrato.
      whistle(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o = osc('sine', f * .985, t), lfo = osc('sine', 5.2, t), lg = gain(0), amp = gain(0);
        o.frequency.linearRampToValueAtTime(f, t + .05);lg.gain.setValueAtTime(0, t);lg.gain.linearRampToValueAtTime(f * .007, t + Math.min(.5, dur));lfo.connect(lg).connect(o.frequency);
        o.connect(amp);hold(amp.gain, t, .055 * vel, .04, Math.max(.05, dur - .05), .08);
        send(amp, bus, .4, t + dur + .2);[o, lfo].forEach(x => {x.start(t);x.stop(t + dur + .2);});
      },
      // Musette accordion: three reeds (one flat, one sharp, one in tune) beating against each other.
      accordion(bus, t, m, dur, vel = .5) {
        const f = mtof(m), lp = filt('lowpass', 2600, .8), pk = filt('peaking', 1200, 1), amp = gain(0);pk.gain.value = 4;
        const os = [['sawtooth', -14, .5], ['sawtooth', 13, .5], ['square', 0, .25]].map(([ty, c, g]) => {const o = osc(ty, f * Math.pow(2, c / 1200), t), gg = gain(g);o.connect(gg).connect(lp);return o;});
        lp.connect(pk).connect(amp);hold(amp.gain, t, .085 * vel, .025, Math.max(.03, dur - .04), .05);
        send(amp, bus, .25, t + dur + .1);os.forEach(o => {o.start(t);o.stop(t + dur + .1);});
      },
      drone(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o = osc('sawtooth', f, t), s = osc('sine', f / 2, t), lp = filt('lowpass', 160, 2), amp = gain(0), sg = gain(.8);
        at(lp.frequency, 140, t);lp.frequency.linearRampToValueAtTime(280, t + dur / 2);lp.frequency.linearRampToValueAtTime(140, t + dur);
        o.connect(lp);s.connect(sg).connect(amp);lp.connect(amp);hold(amp.gain, t, .1 * vel, .6, dur, .8);
        send(amp, bus, .3, t + dur + .9);[o, s].forEach(x => {x.start(t);x.stop(t + dur + .9);});
      },
      // Resonant saw pulse for the ostinato.
      pulse(bus, t, m, dur, vel = .5, cut = 1400) {
        const f = mtof(m), o = osc('sawtooth', f, t), lp = filt('lowpass', cut, 7), amp = gain(0);
        lp.frequency.setValueAtTime(cut, t);lp.frequency.setTargetAtTime(220, t, .05);o.connect(lp).connect(amp);
        amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.05 * vel, t + .004);amp.gain.setTargetAtTime(0, t + .01, dur * .35);
        send(amp, bus, .2, t + dur + .3);o.start(t);o.stop(t + dur + .3);
      },
      strings(bus, t, m, dur, vel = .5) {
        const f = mtof(m), lp = filt('lowpass', 1600, .5), amp = gain(0), lfo = osc('sine', 4.8, t), lg = gain(f * .004);lfo.connect(lg);
        const os = [-9, 0, 9].map(c => {const o = osc('sawtooth', f * Math.pow(2, c / 1200), t);lg.connect(o.frequency);o.connect(lp);return o;});
        lp.connect(amp);hold(amp.gain, t, .018 * vel, Math.min(1, dur * .5), dur, 1);
        send(amp, bus, .5, t + dur + 1.1);[...os, lfo].forEach(o => {o.start(t);o.stop(t + dur + 1.1);});
      },
      // Low brass swell ("braam").
      braam(bus, t, m, dur, vel = .5) {
        const lp = filt('lowpass', 120, 3), amp = gain(0);lp.frequency.setValueAtTime(120, t);lp.frequency.linearRampToValueAtTime(900, t + .5);lp.frequency.setTargetAtTime(150, t + .6, dur * .4);
        const os = [0, 12, 7, -12].map((iv, i) => {const o = osc('sawtooth', mtof(m + iv) * (1 + (i - 1.5) * .002), t);o.connect(lp);return o;});
        lp.connect(amp);amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.065 * vel, t + .25);amp.gain.setTargetAtTime(0, t + dur * .6, dur * .3);
        send(amp, bus, .5, t + dur + 1.5);os.forEach(o => {o.start(t);o.stop(t + dur + 1.5);});
      },
      tom(bus, t, m, vel = .5) {
        const o = osc('sine', mtof(m) * 1.6, t), amp = gain(0);o.frequency.exponentialRampToValueAtTime(mtof(m), t + .15);o.connect(amp);
        amp.gain.setValueAtTime(.3 * vel, t);amp.gain.setTargetAtTime(0, t + .02, .14);send(amp, bus, .35, t + .9);o.start(t);o.stop(t + .9);
      },
      // A few vinyl crackles per bar (lo-fi character).
      crackle(bus, t, len, rnd, vel = .5) {
        const hp = filt('highpass', 2500, .5), amp = gain(.03 * vel);hp.connect(amp);send(amp, bus, 0, t + len + .01);
        const n = 3 + Math.floor(rnd() * 5);for (let i = 0; i < n; i++) noise(t + rnd() * len, .0025).connect(hp);
      },
      // ---------- Added for the open-world soundtracks (music-tracks.js, issue #325); every note says when it ends ----------
      // Saw lead (synthwave, funk): two detuned saws behind a low-pass that opens with the note, a late vibrato.
      sawlead(bus, t, m, dur, vel = .5, cut = 2400) {
        const f = mtof(m), lp = filt('lowpass', cut, 2), amp = gain(0), lfo = osc('sine', 5.5, t), lg = gain(0);
        at(lp.frequency, cut * .35, t);lp.frequency.linearRampToValueAtTime(cut, t + .04);lp.frequency.setTargetAtTime(cut * .55, t + .05, .3);
        lg.gain.setValueAtTime(0, t);lg.gain.linearRampToValueAtTime(f * .006, t + Math.min(.6, dur));lfo.connect(lg);
        const os = [-6, 6].map(c => {const o = osc('sawtooth', f * Math.pow(2, c / 1200), t);lg.connect(o.frequency);o.connect(lp);return o;});
        lp.connect(amp);hold(amp.gain, t, .04 * vel, .01, Math.max(.02, dur - .03), .12);
        const end = t + dur + .15;send(amp, bus, .35, end);[...os, lfo].forEach(o => {o.start(t);o.stop(end);});
      },
      // Gated pad: a saw pad chopped into steps (seconds) by its own volume.
      gpad(bus, t, m, dur, vel = .5, step = .25, bright = 1500) {
        const f = mtof(m), lp = filt('lowpass', bright, .6), amp = gain(0), p = amp.gain, lv = .026 * vel, on = Math.max(.03, step * .55);
        const os = [-9, 9].map(c => {const o = osc('sawtooth', f * Math.pow(2, c / 1200), t);o.connect(lp);return o;});
        lp.connect(amp);p.setValueAtTime(0, t);
        for (let s = t; s < t + dur - 1e-6; s += step) {p.setValueAtTime(0, s);p.linearRampToValueAtTime(lv, s + .006);p.setValueAtTime(lv, s + on);p.linearRampToValueAtTime(0, s + on + .02);}
        const end = t + dur + .05;send(amp, bus, .45, end);os.forEach(o => {o.start(t);o.stop(end);});
      },
      // Marimba: a sine with a short wooden overtone.
      marimba(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o1 = osc('sine', f, t), o2 = osc('sine', f * 3.93, t), g2 = gain(0), amp = gain(0);
        g2.gain.setValueAtTime(.35, t);g2.gain.setTargetAtTime(0, t, .025);o1.connect(amp);o2.connect(g2).connect(amp);
        amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.1 * vel, t + .002);amp.gain.setTargetAtTime(0, t + .002, Math.min(.32, .1 + dur * .2));
        const end = t + 2;send(amp, bus, .3, end);[o1, o2].forEach(o => {o.start(t);o.stop(end);});
      },
      // Bowed fiddle: two saws, a bright body (peaking filter), a slow bow attack, vibrato that comes in late.
      fiddle(bus, t, m, dur, vel = .5) {
        const f = mtof(m), hp = filt('highpass', 260, .7), pk = filt('peaking', 2800, 1.2), lp = filt('lowpass', 4200, .7), amp = gain(0), lfo = osc('sine', 5.8, t), lg = gain(0);pk.gain.value = 6;
        lg.gain.setValueAtTime(0, t);lg.gain.linearRampToValueAtTime(f * .008, t + Math.min(.45, dur * .7));lfo.connect(lg);
        const os = [-4, 4].map(c => {const o = osc('sawtooth', f * Math.pow(2, c / 1200), t);lg.connect(o.frequency);o.connect(hp);return o;});
        hp.connect(pk).connect(lp).connect(amp);hold(amp.gain, t, .036 * vel, Math.min(.07, dur * .3), Math.max(.03, dur - .05), .1);
        const end = t + dur + .15;send(amp, bus, .4, end);[...os, lfo].forEach(o => {o.start(t);o.stop(end);});
      },
      // Upright (double) bass: a plucked round tone that dies away.
      upright(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o1 = osc('triangle', f, t), o2 = osc('sine', f * 2, t), g2 = gain(0), lp = filt('lowpass', 1400, .8), amp = gain(0);
        lp.frequency.setValueAtTime(1400, t);lp.frequency.setTargetAtTime(420, t, .08);g2.gain.setValueAtTime(.4, t);g2.gain.setTargetAtTime(.05, t, .06);
        o1.connect(lp);o2.connect(g2).connect(lp);lp.connect(amp);
        const p = amp.gain, pk = .3 * vel;p.setValueAtTime(0, t);p.linearRampToValueAtTime(pk, t + .006);p.setTargetAtTime(pk * .3, t + .006, .2);p.setTargetAtTime(0, t + dur, .05);
        const end = t + dur + .4;send(amp, bus, .08, end);[o1, o2].forEach(o => {o.start(t);o.stop(end);});
      },
      // Synth bass: a saw with a closing filter and a sine under it.
      sub(bus, t, m, dur, vel = .5, cut = 800) {
        const f = mtof(m), o = osc('sawtooth', f, t), s = osc('sine', f, t), lp = filt('lowpass', cut, 3), sg = gain(.6), amp = gain(0);
        lp.frequency.setValueAtTime(cut, t);lp.frequency.setTargetAtTime(180 + f, t, .08);o.connect(lp).connect(amp);s.connect(sg).connect(amp);
        hold(amp.gain, t, .13 * vel, .005, Math.max(.02, dur - .03), .04);const end = t + dur + .08;send(amp, bus, 0, end);[o, s].forEach(x => {x.start(t);x.stop(end);});
      },
      // Felt piano: soft hammer, a decay that is longer for low notes.
      piano(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o1 = osc('triangle', f, t), o2 = osc('sine', f * 2.003, t), g2 = gain(.25), lp = filt('lowpass', 900 + 1800 * vel, .5), amp = gain(0);
        lp.frequency.setTargetAtTime(500 + f, t, .4);o1.connect(lp);o2.connect(g2).connect(lp);lp.connect(amp);
        const p = amp.gain, pk = .12 * vel;p.setValueAtTime(0, t);p.linearRampToValueAtTime(pk, t + .004);p.setTargetAtTime(pk * .25, t + .004, .45 + .3 * Math.max(0, 84 - m) / 36);p.setTargetAtTime(0, t + dur, .18);
        const end = t + dur + 1;send(amp, bus, .45, end);[o1, o2].forEach(o => {o.start(t);o.stop(end);});
      },
      // Clavinet: a square through a band-pass that closes (a small "wah"), short.
      clav(bus, t, m, dur, vel = .5) {
        const f = mtof(m), o = osc('square', f, t), bp = filt('bandpass', f * 6, 1.8), amp = gain(0);
        at(bp.frequency, Math.min(6000, f * 6), t);bp.frequency.setTargetAtTime(f * 2.5, t, .05);o.connect(bp).connect(amp);
        amp.gain.setValueAtTime(0, t);amp.gain.linearRampToValueAtTime(.16 * vel, t + .002);amp.gain.setTargetAtTime(0, t + .002, Math.min(.12, dur * .5));
        const end = t + dur + .4;send(amp, bus, .15, end);o.start(t);o.stop(end);
      },
      // Brass stab: two saws, the filter opens fast and closes.
      stab(bus, t, m, dur, vel = .5) {
        const f = mtof(m), lp = filt('lowpass', 500, 1.2), amp = gain(0);
        lp.frequency.setValueAtTime(500, t);lp.frequency.linearRampToValueAtTime(2600, t + .04);lp.frequency.setTargetAtTime(900, t + .05, .12);
        const os = [-8, 8].map(c => {const o = osc('sawtooth', f * Math.pow(2, c / 1200), t);o.connect(lp);return o;});
        lp.connect(amp);hold(amp.gain, t, .034 * vel, .015, Math.max(.02, dur - .04), .06);const end = t + dur + .1;send(amp, bus, .3, end);os.forEach(o => {o.start(t);o.stop(end);});
      },
      // Chip voice (square or triangle, nothing else), for the chiptune.
      chip(bus, t, m, dur, vel = .5, type = 'square') {
        const o = osc(type, mtof(m), t), amp = gain(0);o.connect(amp);hold(amp.gain, t, (type === 'triangle' ? .13 : .032) * vel, .003, Math.max(.01, dur - .02), .015);
        const end = t + dur + .03;send(amp, bus, .12, end);o.start(t);o.stop(end);
      },
      // 808-style kick: a long sine that drops in pitch.
      kick808(bus, t, vel = .6, len = .7) {
        const o = osc('sine', 150, t), amp = gain(0);o.frequency.exponentialRampToValueAtTime(48, t + .09);
        amp.gain.setValueAtTime(.6 * vel, t);amp.gain.setTargetAtTime(0, t + .03, len * .3);o.connect(amp);const end = t + len + .3;send(amp, bus, 0, end);o.start(t);o.stop(end);
      },
      snare(bus, t, vel = .5) {
        const n = noise(t, .3), bp = filt('bandpass', 1900, .8), amp = gain(0), b = osc('triangle', 185, t), bg = gain(0);
        b.frequency.exponentialRampToValueAtTime(150, t + .05);bg.gain.setValueAtTime(.8, t);bg.gain.setTargetAtTime(0, t, .03);
        n.connect(bp).connect(amp);b.connect(bg).connect(amp);amp.gain.setValueAtTime(.15 * vel, t);amp.gain.setTargetAtTime(0, t + .005, .06);
        send(amp, bus, .35, t + .3);b.start(t);b.stop(t + .3);
      },
      // Ride cymbal: high noise and one metallic ping.
      ride(bus, t, vel = .4) {
        const n = noise(t, .8), hp = filt('highpass', 6000, .5), amp = gain(0), o = osc('square', 3150, t), og = gain(0);
        n.loop = true;og.gain.setValueAtTime(.25, t);og.gain.setTargetAtTime(0, t, .12);n.connect(hp).connect(amp);o.connect(og).connect(amp);
        amp.gain.setValueAtTime(.05 * vel, t);amp.gain.setTargetAtTime(0, t + .002, .22);send(amp, bus, .2, t + .8);o.start(t);o.stop(t + .8);
      },
      // Sleigh bells: three fast, high little bursts.
      jingle(bus, t, vel = .4) {
        const bp = filt('bandpass', 7200, 3), amp = gain(0);bp.connect(amp);for (let i = 0; i < 3; i++) noise(t + i * .013, .03).connect(bp);
        amp.gain.setValueAtTime(.09 * vel, t);amp.gain.setTargetAtTime(0, t + .03, .05);send(amp, bus, .3, t + .3);
      },
      // Soft rain on a window: a quiet hiss for the bar (one noise source).
      drizzle(bus, t, len, vel = .5) {
        const n = noise(t, len + .3), hp = filt('highpass', 2600, .5), lp = filt('lowpass', 9000, .5), amp = gain(0);n.loop = true;n.connect(hp).connect(lp).connect(amp);
        hold(amp.gain, t, .012 * vel, .15, len, .15);send(amp, bus, .2, t + len + .3);
      }
    };
  }
  // Notes as [beat, midi, beats]; plays them with one instrument.
  function line(k, bus, voice, t, beat, notes, vel, shift = 0) {notes.forEach(([b, m, d]) => k[voice](bus, t + b * beat, m + shift, d * beat, vel));}

  // ---------- Open world: "Torshov Evening" (D major, 72 bpm, 45 bars = 150 s) ----------
  // Intro (4 bars) · A (16) · B with bell melody (16) · A' with a second melody (8) · one bar of pad that leads back to the intro.
  // (Issue #333: the intro was pad and one long chord for 13 s, 6 dB and more under the tune. Now only its first bar is
  // that, with a bass note under it; from the second bar the chords, the bass and a hat on the beats play as in the A part.)
  const MAIN = (() => {
    const A = [{b: 38, v: [54, 57, 61, 64]}, {b: 35, v: [57, 61, 62, 66]}, {b: 43, v: [54, 57, 59, 62]}, {b: 45, v: [55, 59, 62, 64]}]; // Dmaj9 Bm9 Gmaj9 A9sus4
    const B = [{b: 43, v: [54, 57, 59, 62]}, {b: 42, v: [57, 61, 64, 66]}, {b: 40, v: [55, 59, 62, 66]}, {b: 45, v: [55, 59, 62, 64]}, // Gmaj9 F#m7 Em9 A9sus4
      {b: 35, v: [57, 61, 62, 66]}, {b: 43, v: [54, 57, 59, 62]}, {b: 40, v: [55, 59, 62, 66]}, {b: 45, v: [55, 59, 61, 66]}]; // Bm9 Gmaj9 Em9 A13
    const MB = [
      [[0, 74, 1.5], [1.5, 76, .5], [2, 78, 1], [3, 76, 1]], [[0, 73, 2], [2.5, 71, .5], [3, 69, 1]],
      [[0, 71, 1], [1, 74, 1], [2, 78, 1.5], [3.5, 76, .5]], [[0, 76, 3], [3, 74, .5], [3.5, 76, .5]],
      [[0, 78, 1.5], [1.5, 81, .5], [2, 78, 1], [3, 76, 1]], [[0, 74, 2], [2, 71, 1], [3, 74, 1]],
      [[0, 76, 1], [1, 74, .5], [1.5, 71, .5], [2, 69, 2]], [[0, 73, 1], [1, 76, 1], [2, 74, 2]]];
    const MA2 = [
      [[0, 69, 1], [1, 73, 1], [2, 76, 2]], [[0, 74, 1.5], [1.5, 73, .5], [2, 71, 2]], [[0, 71, 1], [1, 74, 1], [2, 78, 1], [3, 76, 1]], [[0, 74, 3]],
      [[0, 81, 1.5], [1.5, 78, .5], [2, 76, 1], [3, 73, 1]], [[0, 74, 2], [2, 71, 1], [3, 69, 1]], [[0, 71, 1], [1, 69, 1], [2, 66, 2]], [[0, 69, 4]]];
    return {title: 'Torshov Evening', artist: 'Kveldsro', style: 'calm lo-fi', bpm: 72, beats: 4, bars: 45, render(k, bus, bar, t, beat, rnd) {
      const sec = bar < 4 ? 'intro' : bar < 20 ? 'A' : bar < 36 ? 'B' : bar < 44 ? 'A2' : 'outro', len = beat * 4, sw = beat * .08;
      const ch = sec === 'B' ? B[(bar - 20) % 8] : sec === 'outro' ? A[0] : A[bar % 4];
      const calm = bar === 0 || sec === 'outro';
      ch.v.forEach(m => k.pad(bus, t, m, len + .2, calm ? .9 : .6));
      k.crackle(bus, t, len, rnd, .6);
      const strum = (at, d, vel) => ch.v.forEach((m, i) => k.epiano(bus, at + i * .014, m, d, vel));
      if (calm) {strum(t, len * .95, .42);k.bass(bus, t, ch.b, len * .9, sec === 'outro' ? .35 : .5);return;}
      strum(t, beat * 1.4, .5);strum(t + beat * 2.5, beat * 1.3, .38);
      if (rnd() < .4) k.epiano(bus, t + beat * 3.5, ch.v[3] + 12, beat * .5, .22);
      k.bass(bus, t, ch.b, beat * 2.3, .55);k.bass(bus, t + beat * 2.5, ch.b + (bar % 2 ? 12 : 7), beat * 1.3, .45);
      if (bar < 6) {for (let i = 0; i < 4; i++) k.hat(bus, t + i * beat, .25);}
      else {
        k.kick(bus, t, .6);k.kick(bus, t + beat * 2.5, .5);if (rnd() < .3) k.kick(bus, t + beat * 1.75, .3);
        k.brush(bus, t + beat, .7);k.brush(bus, t + beat * 3, .75);
        for (let i = 0; i < 8; i++) k.hat(bus, t + i * beat / 2 + (i % 2 ? sw : 0), i % 2 ? .3 : .5);
        if (sec === 'B') for (let i = 0; i < 4; i++) if (rnd() < .5) k.hat(bus, t + (i + .75) * beat, .15);
      }
      if (sec === 'A' && bar >= 12) ch.v.concat(ch.v.map(m => m + 12)).forEach((m, i) => k.bell(bus, t + i * beat / 2 + (i % 2 ? sw : 0), m, beat * .5, .2));
      if (sec === 'B') {const mel = MB[(bar - 20) % 8];line(k, bus, 'bell', t, beat, mel, .55);if (bar >= 28) line(k, bus, 'epiano', t, beat, mel, .25, -12);}
      if (sec === 'A2') line(k, bus, 'bell', t, beat, MA2[bar - 36], .45);
    }};
  })();

  // ---------- Disc golf: "Fairway Breeze" (G major, 96 bpm, 32 bars = 80 s) ----------
  const DISC = (() => {
    const C = [{g: [43, 47, 50, 55, 59, 67], bl: [43, 43, 47, 50]}, {g: [42, 50, 54, 57, 62, 66], bl: [42, 42, 45, 50]}, // G, D/F#
      {g: [40, 47, 52, 55, 59, 62], bl: [40, 40, 43, 47]}, {g: [48, 52, 55, 62, 64, 67], bl: [36, 36, 43, 48]}]; // Em7, Cadd9
    const ARP = [0, 2, 3, 4, 5, 4, 3, 2];
    const MEL = [
      [[0, 74, 1], [1, 76, .5], [1.5, 79, 1.5], [3, 76, 1]], [[0, 74, 2], [2, 71, 1], [3, 69, 1]],
      [[0, 71, 1], [1, 74, 1], [2, 76, 1], [3, 79, 1]], [[0, 76, 3], [3, 74, 1]],
      [[0, 79, 1], [1, 81, .5], [1.5, 83, 1.5], [3, 81, 1]], [[0, 78, 2], [2, 76, 1], [3, 74, 1]],
      [[0, 76, 1], [1, 74, 1], [2, 71, 1], [3, 69, 1]], [[0, 67, 4]]];
    return {title: 'Fairway Breeze', bpm: 96, beats: 4, bars: 32, render(k, bus, bar, t, beat, rnd) {
      const ch = C[bar % 4], e = beat / 2;
      ARP.forEach((idx, i) => k.pluck(bus, t + i * e + (i % 2 ? e * .06 : 0), ch.g[idx], beat * 1.5, i === 0 ? .7 : .45 + rnd() * .1));
      if (bar >= 4) for (let i = 0; i < 16; i++) k.shaker(bus, t + i * beat / 4, i % 4 === 2 ? .8 : i % 2 ? .3 : .5);
      if (bar >= 8) {
        [[0, .9, .55], [1.5, .45, .4], [2, .9, .5], [3, .9, .45]].forEach(([b, d, v], i) => k.bass(bus, t + b * beat, ch.bl[i], d * beat, v));
        k.kick(bus, t, .55);k.kick(bus, t + beat * 2, .5);k.clap(bus, t + beat, .5);k.clap(bus, t + beat * 3, .55);
      }
      if (bar >= 16) {line(k, bus, 'whistle', t, beat, MEL[bar % 8], .75);if (bar >= 24) line(k, bus, 'bell', t, beat, MEL[bar % 8], .3);}
      if (bar === 31) k.hat(bus, t + beat * 3.5, .5, true);
    }};
  })();

  // ---------- Petanque: "Café du parc" (musette waltz, 160 bpm 3/4, 64 bars = 72 s) ----------
  const PET = (() => {
    const CH = {Am: {b: [45, 52], v: [57, 60, 64]}, E7: {b: [40, 47], v: [56, 62, 64]}, Dm: {b: [38, 45], v: [57, 62, 65]}, C: {b: [48, 43], v: [55, 60, 64]},
      G7: {b: [43, 50], v: [55, 59, 65]}, F: {b: [41, 48], v: [57, 60, 65]}, A7: {b: [45, 52], v: [55, 61, 64]}};
    const PA = 'Am Am E7 E7 E7 E7 Am Am Dm Dm Am Am E7 E7 Am Am'.split(' '), PB = 'C C G7 G7 G7 G7 C C F F C A7 Dm E7 Am Am'.split(' ');
    const MA = [
      [[0, 76, 1], [1, 77, 1], [2, 76, 1]], [[0, 72, 2], [2, 69, 1]], [[0, 71, 1], [1, 72, 1], [2, 71, 1]], [[0, 68, 2], [2, 64, 1]],
      [[0, 71, 1], [1, 74, 1], [2, 77, 1]], [[0, 76, 1], [1, 74, 1], [2, 71, 1]], [[0, 72, 1], [1, 71, 1], [2, 72, 1]], [[0, 69, 3]],
      [[0, 74, 1], [1, 77, 1], [2, 81, 1]], [[0, 79, 1.5], [1.5, 77, .5], [2, 74, 1]], [[0, 76, 1], [1, 72, 1], [2, 69, 1]], [[0, 72, 1], [1, 76, 1], [2, 81, 1]],
      [[0, 80, 2], [2, 77, 1]], [[0, 76, 1], [1, 74, 1], [2, 71, 1]], [[0, 72, 1], [1, 71, 1], [2, 68, 1]], [[0, 69, 3]]];
    const MBm = [
      [[0, 79, 1], [1, 76, 1], [2, 72, 1]], [[0, 79, 2], [2, 81, 1]], [[0, 79, 1], [1, 77, 1], [2, 74, 1]], [[0, 71, 2], [2, 74, 1]],
      [[0, 77, 1], [1, 76, 1], [2, 74, 1]], [[0, 79, 1], [1, 77, 1], [2, 74, 1]], [[0, 76, 1], [1, 74, 1], [2, 76, 1]], [[0, 72, 3]],
      [[0, 77, 1], [1, 81, 1], [2, 84, 1]], [[0, 81, 2], [2, 77, 1]], [[0, 79, 1], [1, 76, 1], [2, 72, 1]], [[0, 73, 1], [1, 76, 1], [2, 79, 1]],
      [[0, 77, 2], [2, 74, 1]], [[0, 76, 1], [1, 80, 1], [2, 83, 1]], [[0, 81, 1], [1, 76, 1], [2, 72, 1]], [[0, 69, 3]]];
    return {title: 'Café du parc', bpm: 160, beats: 3, bars: 64, render(k, bus, bar, t, beat) {
      const partB = bar >= 32 && bar < 48, i = bar % 16, ch = CH[(partB ? PB : PA)[i]], mel = (partB ? MBm : MA)[i];
      k.bass(bus, t, ch.b[bar % 2], beat * .8, .8);
      for (const bt of [1, 2]) {ch.v.forEach(m => k.accordion(bus, t + bt * beat, m, beat * .42, .3));k.brush(bus, t + bt * beat, .35);}
      line(k, bus, 'accordion', t, beat, mel, .6);
      if (bar >= 16 && bar < 32) line(k, bus, 'pluck', t, beat, mel, .3, 12);
    }};
  })();

  // ---------- Hostage rescue: "Stairwell" (D minor, 100 bpm, 32 bars = 76.8 s) ----------
  const MISSION = (() => {
    const P = [{r: 50, d: 38, cl: [62, 65, 69]}, {r: 46, d: 34, cl: [62, 65, 70]}, {r: 43, d: 31, cl: [62, 67, 70]}, {r: 45, d: 33, cl: [61, 64, 69]}]; // Dm Bb Gm A
    const PAT = [0, 12, 0, 7, 0, 12, 0, 10, 0, 12, 0, 7, 0, 15, 12, 7];
    return {title: 'Stairwell', bpm: 100, beats: 4, bars: 32, render(k, bus, bar, t, beat) {
      const ci = Math.floor(bar / 2) % 4, ch = P[ci], s = beat / 4, len = beat * 4, sec = Math.floor(bar / 8);
      if (bar % 2 === 0) k.drone(bus, t, ch.d, len * 2, .8);
      const cut = 700 + sec * 350 + (bar % 8) * 40, n = bar === 31 ? 8 : 16;
      for (let i = 0; i < n; i++) k.pulse(bus, t + i * s, ch.r + (ci === 3 && PAT[i] === 15 ? 16 : PAT[i]), s * 1.6, i % 4 === 0 ? .8 : .5, cut);
      if (sec >= 1) {
        k.kick(bus, t, .75);k.kick(bus, t + beat * .35, .5);k.kick(bus, t + beat * 2, .7);k.kick(bus, t + beat * 2.35, .45);
        for (let i = 0; i < 8; i++) k.hat(bus, t + i * beat / 2, i % 2 ? .45 : .25);
      }
      if (sec >= 2 && bar % 2 === 0) (sec === 3 ? ch.cl.concat([ch.cl[2] + 1]) : ch.cl).forEach(m => k.strings(bus, t, m, len * 2, .7));
      if (sec >= 2 && bar % 2 === 1) {k.tom(bus, t + beat * 3, 45, .6);k.tom(bus, t + beat * 3.5, 41, .7);}
      if (sec === 3 && bar % 4 === 0) k.braam(bus, t, ch.d + 12, len * 1.5, .8);
    }};
  })();

  // ---------- Minigolf: "Putting Green Swing" (F major, 120 bpm swing, AABA 32 bars = 64 s; issue #114) ----------
  // Walking bass, brushes and a ride cymbal, electric piano comping on the off-beats, a whistled tune with bells over the A parts.
  const GOLF = (() => {
    const C = {F: {b: 41, v: [57, 60, 64, 65], t: 4}, Dm: {b: 38, v: [57, 60, 62, 65], t: 3}, Gm: {b: 43, v: [58, 62, 65, 67], t: 3}, C7: {b: 36, v: [58, 60, 64, 67], t: 4},
      Bb: {b: 46, v: [57, 62, 65, 70], t: 4}, Bbm: {b: 46, v: [58, 61, 65, 67], t: 3}, D7: {b: 38, v: [57, 60, 62, 66], t: 4}};
    const A = 'F Dm Gm C7 F Dm Gm C7'.split(' '), B = 'Bb Bbm F D7 Gm C7 F C7'.split(' ');
    const MA = [
      [[0, 72, .67], [.67, 74, .33], [1, 77, 1], [2, 76, .67], [2.67, 74, .33], [3, 72, 1]], [[0, 69, 1.5], [2, 72, .67], [2.67, 74, .33], [3, 77, 1]],
      [[0, 79, 1], [1, 77, .67], [1.67, 74, .33], [2, 70, 2]], [[0, 72, 2.5], [3, 76, .67], [3.67, 77, .33]],
      [[0, 81, .67], [.67, 79, .33], [1, 77, 1], [2, 74, .67], [2.67, 77, .33], [3, 81, 1]], [[0, 79, 1.5], [2, 77, .67], [2.67, 74, .33], [3, 72, 1]],
      [[0, 74, .67], [.67, 77, .33], [1, 79, .67], [1.67, 77, .33], [2, 74, 1], [3, 70, 1]], [[0, 72, 3]]];
    return {title: 'Putting Green Swing', bpm: 120, beats: 4, bars: 32, render(k, bus, bar, t, beat, rnd) {
      const part = bar < 16 ? 'A' : bar < 24 ? 'B' : 'A', i = bar % 8, name = (part === 'A' ? A : B)[i], ch = C[name], next = C[(part === 'A' ? A : B)[(i + 1) % 8]];
      const sw = beat * .33;// swung eighths: the off-beat comes a third late
      // Walking bass: root, third, fifth, a step into the next chord.
      [ch.b, ch.b + ch.t, ch.b + 7, next.b + (next.b > ch.b ? -1 : 1)].forEach((m, q) => k.bass(bus, t + q * beat, m, beat * .85, q ? .5 : .62));
      // Comping: short chords on the "and" of 2 and on 4.
      for (const at of [1 + .67, 3]) ch.v.forEach((m, j) => k.epiano(bus, t + at * beat + j * .01, m, beat * .45, .28));
      // Ride cymbal (swung), brush on 2 and 4, a soft kick on 1.
      for (let q = 0; q < 4; q++) {k.hat(bus, t + q * beat, .38, q % 2 === 1);if (q % 2 === 1) k.hat(bus, t + q * beat + beat - sw, .2);}
      k.brush(bus, t + beat, .55);k.brush(bus, t + beat * 3, .6);k.kick(bus, t, .35);if (rnd() < .3) k.kick(bus, t + beat * 2.67, .2);
      if (part === 'A' && bar >= 8) {line(k, bus, 'whistle', t, beat, MA[i], .7);if (bar >= 24) line(k, bus, 'bell', t, beat, MA[i], .25);}
      else if (part === 'A' && bar >= 2) line(k, bus, 'bell', t, beat, MA[i], .4);
      if (part === 'B') ch.v.forEach((m, j) => k.pluck(bus, t + j * beat * .5 + (j % 2 ? sw * .5 : 0), m + 12, beat * .5, .32));
    }};
  })();

  // ---------- Prop hunt: "Tiptoe" (E minor, 112 bpm, 32 bars = 68.6 s; issue #124) ----------
  // A staccato bass that tiptoes on every beat, muted hats, soft piano stabs off the beat, and a creeping chromatic tune
  // (pluck in bars 8–15, whistle with bells in 16–23, bells alone in 24–31). Em Em C C Am Am B7 B7.
  const SNEAK = (() => {
    const CH = [{b: 40, v: [64, 67, 71]}, {b: 40, v: [64, 67, 71]}, {b: 36, v: [64, 67, 72]}, {b: 36, v: [64, 67, 72]}, {b: 45, v: [64, 69, 72]}, {b: 45, v: [64, 69, 72]}, {b: 47, v: [63, 66, 69]}, {b: 47, v: [63, 66, 71]}];
    const M = [
      [[0, 64, .4], [.75, 63, .2], [1, 64, .4], [2, 67, .4], [2.75, 66, .2], [3, 67, .4]], [[0, 71, .3], [.5, 70, .3], [1, 69, .3], [1.5, 68, .3], [2, 67, 1.5]],
      [[0, 64, .4], [.75, 63, .2], [1, 64, .4], [2, 72, .4], [2.75, 71, .2], [3, 72, .4]], [[0, 76, .3], [.5, 75, .3], [1, 74, .3], [1.5, 73, .3], [2, 72, 1.5]],
      [[0, 69, .4], [.75, 68, .2], [1, 69, .4], [2, 72, .4], [2.75, 71, .2], [3, 72, .4]], [[0, 76, .4], [1, 74, .4], [2, 72, .4], [3, 71, .4]],
      [[0, 71, .4], [.75, 70, .2], [1, 71, .4], [2, 75, .4], [2.75, 74, .2], [3, 75, .4]], [[0, 78, .3], [.5, 77, .3], [1, 76, .3], [1.5, 75, .3], [2, 71, 1], [3.5, 59, .25]]];
    return {title: 'Tiptoe', bpm: 112, beats: 4, bars: 32, render(k, bus, bar, t, beat, rnd) {
      const i = bar % 8, ch = CH[i], sec = Math.floor(bar / 8);
      // Tiptoe bass: root, fifth, octave, a step toward the next chord; short as a pizzicato.
      const nx = CH[(i + 1) % 8].b;[ch.b, ch.b + 7, ch.b + 12, nx + (nx > ch.b ? -1 : 1)].forEach((m, q) => k.pluck(bus, t + q * beat, m, beat * .22, q ? .85 : 1));
      k.bass(bus, t, ch.b, beat * .7, .55);k.bass(bus, t + 2 * beat, ch.b + 7, beat * .6, .45);// a soft body under the tiptoe
      for (let q = 0; q < 4; q++) k.hat(bus, t + q * beat + beat / 2, .22 + (q === 3 ? .08 : 0));
      k.brush(bus, t + beat * 2, .3);if (sec >= 1) {k.kick(bus, t, .3);if (rnd() < .4) k.kick(bus, t + beat * 2.5, .18);}
      if (bar % 2 === 1) ch.v.forEach((m, j) => k.epiano(bus, t + 1.5 * beat + j * .012, m, beat * .3, .2));
      if (sec === 1) line(k, bus, 'pluck', t, beat, M[i], .5);
      if (sec === 2) {line(k, bus, 'whistle', t, beat, M[i], .55);line(k, bus, 'bell', t, beat, M[i], .18, 12);}
      if (sec === 3) line(k, bus, 'bell', t, beat, M[i], .35);
      if (sec === 0 && i >= 4) line(k, bus, 'bell', t, beat, M[i].slice(0, 2), .2);
    }};
  })();

  // ---------- Records for the LP player in Rathkes gate 1C (issue #116): four original pieces, each with vinyl crackle ----------
  // Swung eighths: an off-beat note (x.5) comes a little late.
  const swing = (b, amt = .16) => Math.abs(b % 1 - .5) < 1e-6 ? b + amt : b;
  function sline(k, bus, voice, t, beat, notes, vel, shift = 0) {notes.forEach(([b, m, d]) => k[voice](bus, t + swing(b) * beat, m + shift, d * beat, vel));}
  const strumAt = (k, bus, voice, t, notes, dur, vel, spread = .012) => notes.forEach((m, i) => k[voice](bus, t + i * spread, m, dur, vel));
  // A bass note near the last one (walking lines stay in one octave).
  const near = (n, r) => {while (n - r > 6) n -= 12;while (r - n > 6) n += 12;return n;};

  // "Søndagsjazz" – Trio Herslebs: a swinging jazz trio (electric piano, walking bass, brushes and ride, vibes melody),
  // F major, 104 bpm, AABA of 8 bars = 32 bars (73.8 s).
  const JAZZ = (() => {
    const C = {Gm9: [43, [58, 62, 65, 69], 3], C13: [36, [58, 62, 64, 69], 4], Fmaj9: [41, [57, 60, 64, 67], 4], Dm9: [38, [57, 60, 64, 65], 3],
      C7b9: [36, [58, 61, 64, 67], 4], F6: [41, [57, 60, 62, 65], 4], Bbmaj7: [46, [57, 62, 65, 69], 4], Eb9: [39, [55, 58, 61, 65], 4],
      Am7: [45, [55, 60, 64, 67], 3], D7b9: [38, [54, 57, 60, 63], 4], Gm7: [43, [58, 62, 65, 67], 3], C7sus: [36, [55, 58, 60, 65], 5]};
    const A = 'Gm9 C13 Fmaj9 Dm9 Gm9 C7b9 F6 F6'.split(' '), B = 'Bbmaj7 Eb9 Am7 D7b9 Gm7 C7b9 F6 C7sus'.split(' ');
    const MA = [[[0, 74, 1.5], [1.5, 72, .5], [2, 70, 1], [3, 69, 1]], [[0, 67, 2], [2.5, 69, .5], [3, 70, 1]], [[0, 72, 1.5], [1.5, 69, .5], [2, 67, 2]], [[0, 69, 3], [3, 65, 1]],
      [[0, 70, 1], [1, 74, 1], [2, 77, 1.5], [3.5, 76, .5]], [[0, 73, 1], [1, 70, 1], [2, 67, 1], [3, 64, 1]], [[0, 65, 1.5], [1.5, 67, .5], [2, 69, 2]], [[0, 65, 3]]];
    const MB = [[[0, 74, 1], [1, 77, 1], [2, 81, 2]], [[0, 79, 1.5], [1.5, 77, .5], [2, 73, 2]], [[0, 76, 1], [1, 72, 1], [2, 79, 2]], [[0, 78, 1.5], [1.5, 75, .5], [2, 72, 2]],
      [[0, 74, 1], [1, 70, 1], [2, 77, 2]], [[0, 76, 2], [2, 70, 1], [3, 72, 1]], [[0, 69, 2], [2, 74, 2]], [[0, 72, 3], [3, 79, 1]]];
    const chordAt = bar => {const sec = Math.floor(bar / 8) % 4, list = sec === 2 ? B : A;return C[list[bar % 8]];};
    return {title: 'Søndagsjazz', artist: 'Trio Herslebs', style: 'jazz trio', bpm: 104, beats: 4, bars: 32, record: true, render(k, bus, bar, t, beat, rnd) {
      const sec = Math.floor(bar / 8), [r, v, third] = chordAt(bar), [nr] = chordAt((bar + 1) % 32);
      k.crackle(bus, t, beat * 4, rnd, .7);
      // Walking bass: root, third, fifth, a step into the next chord.
      const walk = [r, r + third, r + 7, near(nr, r) + (bar % 2 ? 1 : -1)].map(n => n > 55 ? n - 12 : n);
      walk.forEach((n, i) => k.bass(bus, t + i * beat, n, beat * .9, i ? .5 : .6));
      // Comping (the Charleston rhythm, turned round every other bar).
      for (const [b, d, vel] of bar % 2 ? [[1, .5, .3], [2.5, 1.2, .34]] : [[0, .9, .36], [1.5, .4, .28]]) strumAt(k, bus, 'epiano', t + swing(b) * beat, v, d * beat, vel);
      // Ride cymbal (ding, ding-da), brushes on 2 and 4, a soft kick.
      for (const b of [0, 1, 1.5, 2, 3, 3.5]) k.hat(bus, t + swing(b) * beat, b % 1 ? .25 : .38, b === 0 || b === 2);
      k.brush(bus, t + beat, .55);k.brush(bus, t + beat * 3, .6);k.kick(bus, t, .22);
      const mel = (sec === 2 ? MB : MA)[bar % 8];
      if (sec === 1) {sline(k, bus, 'epiano', t, beat, mel, .42, 12);sline(k, bus, 'bell', t, beat, mel, .18);}
      else sline(k, bus, 'bell', t, beat, mel, sec === 3 ? .55 : .5);
    }};
  })();

  // "Bossa på Løkka" – Akerselva Kvartett: bossa nova (nylon-string guitar, bass, shaker and rim, whistled tune), D minor,
  // 132 bpm, intro 8 + AABA = 40 bars (72.7 s).
  const BOSSA = (() => {
    const C = {Dm9: [38, [53, 57, 60, 64]], G13: [43, [53, 57, 59, 64]], Cmaj9: [36, [52, 55, 59, 62]], A7b13: [45, [55, 61, 65, 69]],
      Fmaj7: [41, [57, 60, 64, 65]], Bb9: [46, [56, 60, 62, 65]], Em7b5: [40, [55, 58, 62, 64]], A7: [45, [55, 61, 64, 69]], Gm9: [43, [53, 57, 58, 62]]};
    const A = 'Dm9 Dm9 G13 G13 Cmaj9 Cmaj9 A7b13 A7b13'.split(' '), B = 'Fmaj7 Bb9 Em7b5 A7 Dm9 G13 Gm9 A7b13'.split(' ');
    const MA = [[[0, 69, 1.5], [1.5, 72, .5], [2, 74, 1], [3, 76, 1]], [[0, 77, 3], [3, 76, 1]], [[0, 74, 1], [1, 71, 1], [2, 76, 2]], [[0, 74, 3]],
      [[0, 71, 1.5], [1.5, 74, .5], [2, 76, 1], [3, 79, 1]], [[0, 76, 2], [2, 74, 1], [3, 72, 1]], [[0, 73, 1], [1, 77, 1], [2, 76, 2]], [[0, 73, 3]]];
    const MB = [[[0, 76, 1.5], [1.5, 77, .5], [2, 81, 2]], [[0, 80, 1.5], [1.5, 77, .5], [2, 74, 2]], [[0, 74, 1], [1, 72, 1], [2, 70, 2]], [[0, 73, 2], [2, 76, 2]],
      [[0, 77, 1.5], [1.5, 76, .5], [2, 74, 1], [3, 72, 1]], [[0, 71, 2], [2, 76, 2]], [[0, 74, 1.5], [1.5, 70, .5], [2, 69, 2]], [[0, 73, 1], [1, 76, 1], [2, 77, 2]]];
    return {title: 'Bossa på Løkka', artist: 'Akerselva Kvartett', style: 'bossa nova', bpm: 132, beats: 4, bars: 40, record: true, render(k, bus, bar, t, beat, rnd) {
      const sec = bar < 8 ? 'intro' : bar < 16 ? 'A' : bar < 24 ? 'A2' : bar < 32 ? 'B' : 'A3', [r, v] = C[(sec === 'B' ? B : A)[bar % 8]];
      k.crackle(bus, t, beat * 4, rnd, .7);
      const fifth = r + 7 > 50 ? r - 5 : r + 7;
      for (const [b, n, d] of [[0, r, 1.4], [1.5, r, .4], [2, fifth, 1.4], [3.5, fifth, .4]]) k.bass(bus, t + b * beat, n, d * beat, b % 1 ? .38 : .5);
      // The guitar's two-bar pattern; the rim clicks between its chords.
      const hits = bar % 2 ? [1, 2.5] : [0, 1.5, 3], rim = bar % 2 ? [0, 1.5, 3] : [1, 2.5];
      for (const b of hits) strumAt(k, bus, 'pluck', t + b * beat, v, beat * .5, .32, .008);
      for (const b of rim) k.clap(bus, t + b * beat, .16);
      for (let i = 0; i < 8; i++) k.shaker(bus, t + i * beat / 2, i % 2 ? .35 : .55);
      k.kick(bus, t, .28);k.kick(bus, t + beat * 2, .22);
      if (sec === 'A' || sec === 'A2') {sline(k, bus, 'whistle', t, beat, MA[bar % 8], .7);if (sec === 'A2') sline(k, bus, 'bell', t, beat, MA[bar % 8], .2, 12);}
      if (sec === 'B') sline(k, bus, 'whistle', t, beat, MB[bar % 8], .7);
      if (sec === 'A3') sline(k, bus, 'bell', t, beat, MA[bar % 8], .45);
    }};
  })();

  // "Lavalampe" – Disko Herslebs: seventies soul and disco (four on the floor, octave bass, electric piano stabs, strings,
  // vibes lead), A minor, 112 bpm, 32 bars (68.6 s).
  const DISCO = (() => {
    const C = {Am9: [33, [55, 59, 60, 64], 10], D9: [38, [54, 57, 60, 64], 10], Fmaj7: [41, [53, 57, 60, 64], 7], E7: [40, [56, 59, 62, 67], 10]};
    const A = 'Am9 Am9 D9 D9'.split(' '), B = 'Fmaj7 Fmaj7 E7 E7'.split(' ');
    const LEAD = [[[0, 76, .5], [.5, 79, .5], [1, 81, 1], [2.5, 79, .5], [3, 76, 1]], [[0, 74, .75], [.75, 72, .75], [1.5, 69, 2.5]], [[0, 72, .5], [.5, 74, .5], [1, 76, 1], [2.5, 78, .5], [3, 76, 1]], [[0, 74, 2], [2, 72, 1], [3, 69, 1]],
      [[0, 81, .5], [.5, 84, .5], [1, 83, 1], [2, 81, 1], [3, 79, 1]], [[0, 76, 3], [3, 79, 1]], [[0, 78, 1], [1, 76, .5], [1.5, 74, .5], [2, 72, 1], [3, 74, 1]], [[0, 69, 4]]];
    const RIFF = [[[0, 77, .5], [.5, 76, .5], [1, 72, 1.5]], [], [[0, 74, .5], [.5, 71, .5], [1, 68, 1.5]], []];
    return {title: 'Lavalampe', artist: 'Disko Herslebs', style: 'soul and disco', bpm: 112, beats: 4, bars: 32, record: true, render(k, bus, bar, t, beat, rnd) {
      const sec = bar < 16 ? 'A' : bar < 24 ? 'B' : 'A2', [r, v, step] = C[(sec === 'B' ? B : A)[bar % 4]], e = beat / 2;
      k.crackle(bus, t, beat * 4, rnd, .7);
      [0, 12, 0, 12, 0, 12, step, 12].forEach((o, i) => k.bass(bus, t + i * e, r + o, e * .8, i % 2 ? .42 : .55));
      for (let i = 0; i < 4; i++) {k.kick(bus, t + i * beat, .55);k.hat(bus, t + (i + .5) * beat, .38, true);k.hat(bus, t + (i + .25) * beat, .15);k.hat(bus, t + (i + .75) * beat, .15);}
      k.clap(bus, t + beat, .45);k.clap(bus, t + beat * 3, .5);
      if (bar >= 4) for (const b of [.5, 1.75, 2.5, 3.75]) strumAt(k, bus, 'epiano', t + b * beat, v, beat * .3, .26, .006);
      if (sec === 'B') {v.forEach(m => k.strings(bus, t, m + 12, beat * 4, .55));sline(k, bus, 'bell', t, beat, RIFF[bar % 4], .45);}
      else if (bar % 2 === 1) v.forEach(m => k.strings(bus, t + beat * 3.5, m + 12, beat * .45, .7));
      if (sec === 'A2') sline(k, bus, 'bell', t, beat, LEAD[bar % 8], .55);
      if (sec === 'A' && bar >= 8) sline(k, bus, 'epiano', t, beat, LEAD[bar % 8], .3, -12);
    }};
  })();

  // "Fjellvise" – Rathkes Spellemenn: a folk waltz (plucked strings, drone, whistled tune with a Lydian C#, bells), G major,
  // 3/4, 108 bpm, 48 bars (80 s).
  const FOLK = (() => {
    const C = {G: [43, [55, 59, 62]], C: [36, [55, 60, 64]], Em: [40, [55, 59, 64]], D: [38, [54, 57, 62]], Am: [45, [57, 60, 64]]};
    const A = 'G G C G Em C D G'.split(' '), B = 'C G Am D G Em D G'.split(' '), INTRO = 'G G G G'.split(' '), OUTRO = 'G C G G'.split(' ');
    const MA = [[[0, 74, 1], [1, 76, 1], [2, 78, 1]], [[0, 79, 2], [2, 74, 1]], [[0, 76, 1], [1, 73, 1], [2, 74, 1]], [[0, 71, 3]],
      [[0, 71, 1], [1, 74, 1], [2, 79, 1]], [[0, 76, 2], [2, 72, 1]], [[0, 74, 1], [1, 72, 1], [2, 69, 1]], [[0, 67, 3]]];
    const MB = [[[0, 76, 1], [1, 79, 1], [2, 81, 1]], [[0, 83, 2], [2, 81, 1]], [[0, 81, 1], [1, 79, 1], [2, 76, 1]], [[0, 78, 2], [2, 74, 1]],
      [[0, 79, 1], [1, 78, 1], [2, 79, 1]], [[0, 76, 2], [2, 71, 1]], [[0, 72, 1], [1, 74, 1], [2, 78, 1]], [[0, 79, 3]]];
    const part = bar => bar < 4 ? ['intro', INTRO[bar]] : bar < 12 ? ['A', A[(bar - 4) % 8]] : bar < 20 ? ['A2', A[(bar - 4) % 8]] : bar < 28 ? ['B', B[(bar - 4) % 8]] : bar < 36 ? ['A3', A[(bar - 4) % 8]] : bar < 44 ? ['B2', B[(bar - 4) % 8]] : ['outro', OUTRO[bar - 44]];
    return {title: 'Fjellvise', artist: 'Rathkes Spellemenn', style: 'folk waltz', bpm: 108, beats: 3, bars: 48, record: true, render(k, bus, bar, t, beat, rnd) {
      const [sec, name] = part(bar), [r, v] = C[name], i = (bar - 4) % 8;
      k.crackle(bus, t, beat * 3, rnd, .7);
      if (bar % 2 === 0) {k.pad(bus, t, 55, beat * 6 + .2, .55, 700);k.pad(bus, t, 62, beat * 6 + .2, .45, 700);}
      k.bass(bus, t, r, beat * .9, .62);
      for (const b of [1, 2]) strumAt(k, bus, 'pluck', t + b * beat, v, beat * .45, .34, .01);
      if (bar % 4 === 3) k.shaker(bus, t + beat * 2.5, .4);
      if (sec === 'A' || sec === 'A2') {line(k, bus, 'whistle', t, beat, MA[i], sec === 'A2' ? .6 : .9);if (sec === 'A2') line(k, bus, 'pluck', t, beat, MA[i], .55, 12);}
      if (sec === 'B' || sec === 'B2') {line(k, bus, 'whistle', t, beat, MB[i], .85);if (sec === 'B') line(k, bus, 'bell', t, beat, MB[i], .32);}
      if (sec === 'A3') {line(k, bus, 'bell', t, beat, MA[i], .65);line(k, bus, 'whistle', t, beat, MA[i], .4, -12);}
      if (sec === 'outro' && bar === 47) k.whistle(bus, t, 67, beat * 2.5, .45);
    }};
  })();

  const TRACKS = {main: MAIN, discgolf: DISC, petanque: PET, mission: MISSION, minigolf: GOLF, prophunt: SNEAK, lp1: JAZZ, lp2: BOSSA, lp3: DISCO, lp4: FOLK};
  const RECORDS = ['lp1', 'lp2', 'lp3', 'lp4'];
  const info = {};
  const describe = (name, d) => {info[name] = {title: d.title, artist: d.artist, style: d.style, record: !!d.record, bpm: d.bpm, beats: d.beats, bars: d.bars, seconds: d.bars * d.beats * 60 / d.bpm, open: !!d.open, when: d.when || null};};
  for (const [name, d] of Object.entries(TRACKS)) describe(name, d);
  // More tracks from other files (music-tracks.js, issue #325): GameMusic.addTrack(name, def), def like the ones above
  // ({title, artist, style, bpm, beats, bars, render(k, bus, bar, t, beat, rnd)} plus `open` (an open-world tune), `when`, `meta`).
  function addTrack(name, def) {if (!name || TRACKS[name] || !def || typeof def.render !== 'function' || !(def.bars > 0 && def.bpm > 0 && def.beats > 0)) return false;TRACKS[name] = def;describe(name, def);return true;}
  const trackDef = name => TRACKS[name] || null;
  const barSeed = (name, bar) => mulberry32(bar * 977 + name.length * 31 + 13);

  // Shared output chain: master volume -> gentle compressor -> speakers; one generated hall reverb.
  function chain(ctx, volume, dest = ctx.destination) {
    const master = ctx.createGain();master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor();comp.threshold.value = -18;comp.ratio.value = 3;comp.attack.value = .01;comp.release.value = .25;
    master.connect(comp).connect(dest);
    const reverb = ctx.createConvolver(), len = Math.floor(ctx.sampleRate * 3.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {const ch = ir.getChannelData(c);let lp = 0;for (let i = 0; i < len; i++) {lp += ((Math.random() * 2 - 1) - lp) * .35;ch[i] = lp * Math.pow(1 - i / len, 2.6) * (i < 600 ? i / 600 : 1);}}
    reverb.buffer = ir;const wet = ctx.createGain();wet.gain.value = .55;reverb.connect(wet).connect(master);
    return {master, reverb, ir, wet: .55};
  }

  // ---------- The music's clock (issue #244) ----------
  // Bars are put on the audio clock (ctx.currentTime, which the sound card keeps) AHEAD seconds before they sound, by a timer.
  // The page can stand still for a long moment (a big memory clean-up, a map piece being built, a very slow frame: up to
  // 6 s measured); the sound card plays on what is already on the clock, so a stand-still shorter than AHEAD is not heard.
  // It used to be 1.2 s, so every longer stand-still made a hole. After a still longer one the music goes on at once, never with a burst of late notes.
  // s = {nextT, bar} (changed in place); keepGrid: skip the missed bars and stay on the bar lines (the record: in step with
  // the lobby). -> {list: [[bar, t], ...] to render, lost: seconds of music that were not played (0 = no hole)}
  const AHEAD = 8;
  function due(s, now, barLen, bars, ahead = AHEAD, keepGrid = false) {
    let lost = 0;
    if (s.nextT < now) {
      if (keepGrid) {const n = Math.ceil((now - s.nextT) / barLen);s.nextT += n * barLen;s.bar = (s.bar + n) % bars;lost = n * barLen;}
      else {lost = now + .05 - s.nextT;s.nextT = now + .05;}
    }
    const list = [];
    while (s.nextT < now + ahead) {list.push([s.bar, s.nextT]);s.nextT += barLen;s.bar = (s.bar + 1) % bars;}
    return {list, lost};
  }

  // ---------- Bars rendered ahead, off the sound card's thread (issue #323) ----------
  // Synthesised live, the music was most of the work of the sound card's thread (measured: 13-30 % of its time, against 2 %
  // without the music). When the PC slows down for a few seconds (measured on the owner's PC: every thread about five times
  // slower for 6-9 s at a time) that thread could not keep up: crackle and drop-outs for seconds. So the notes of the next
  // bars are now worked out by an OfflineAudioContext (a thread of its own, not the sound card's) into one stereo buffer, with
  // the hall's echo in it, and the sound card's thread only plays that buffer. A piece is PIECE_S long plus TAIL_S for the
  // notes and the echo that ring on; the next piece starts on the bar line, over that tail. The next piece is asked for while
  // AHEAD + AHEAD_MORE seconds (12 s) of music are still on the audio clock, so a page that stands still for up to 12 s less
  // the time a render takes (0.3-2 s) is not heard. A piece that is ready late (a longer stand-still, a PC that cannot render
  // fast enough) starts the moment it is ready: the music waits and goes on, it never plays two bars at once.
  const PIECE_S = 7, TAIL_S = 5, TAIL_MAX_S = 16, LEAD_S = .02, AHEAD_MORE = 4, RENDER_LIMIT_S = 25, DUCK_HOLD_S = 20, KEEP_BYTES = 96e6;
  // How many bars the next piece has: about FIRST_S of music at first (so a track starts soon), then about PIECE_S.
  const FIRST_S = 3, HOLD_K = .4, REPAIR_S = .03;
  // Issue #333. A tune starts when enough of it is ready: a first piece with START_S of music or more starts at once, a
  // shorter one (or one that took long to make) waits for the piece after it, HOLD_MAX_S at most. A piece that is not
  // ready BRIDGE_LEAD_S before its bar line: the bar before it is played again at BRIDGE_K of its level (each further
  // time BRIDGE_FALL of the last, BRIDGE_MAX times at most). Pieces made ahead: PREP_GAP_S apart, PREP_MAX waiting at most.
  const START_S = 5.5, HOLD_MAX_S = 2.5, BRIDGE_LEAD_S = .8, BRIDGE_K = .6, BRIDGE_FALL = .8, BRIDGE_MAX = 6, PREP_GAP_S = 1.5, PREP_MAX = 16;
  const pieceBars = (barLen, first) => Math.max(1, Math.round((first ? FIRST_S : PIECE_S) / barLen));
  // A piece planned to start at t is ready at `now`: when it starts, and by how much it is late (0 = on time).
  function settle(t, now) {const at = t - LEAD_S;return at >= now + .02 ? {at, slip: 0} : {at: now + .05, slip: now + .05 - at};}
  // n bars from bar0 -> Promise<AudioBuffer> (stereo, LEAD_S of silence, the bars, TAIL_S of ringing; the last 0.25 s fades).
  // No note is cut off: a piece is made as long as its notes need (a tail of TAIL_S at least, TAIL_MAX_S at most; a track
  // may also say `tail: seconds`). tests/sound-guard.test.cjs checks every track.
  const tails = {};// track -> the tail its pieces need (learned from its notes; at least TAIL_S)
  function renderBars(name, def, bar0, n, sampleRate, ir, wetLevel, Offline = OfflineAudioContext) {
    const beat = 60 / def.bpm, barLen = beat * def.beats, bars = LEAD_S + n * barLen;
    for (let pass = 0; ; pass++) {
      const tail = Math.max(TAIL_S, def.tail || 0, tails[name] || 0), len = bars + tail;
      const c = new Offline(2, Math.ceil(len * sampleRate), sampleRate), kit = makeKit(c);
      const end = c.createGain(), dry = c.createGain(), wet = c.createGain();end.connect(c.destination);dry.connect(end);
      let verb = null;
      if (ir && wetLevel) {const wg = c.createGain();verb = c.createConvolver();verb.buffer = ir;wg.gain.value = wetLevel;wet.connect(verb);verb.connect(wg);wg.connect(end);}
      // The hall of a finished piece is given back at once. A convolver with its hall holds about 45 MB, and the browser
      // would free that only at its next big memory clean-up: half a gigabyte in one go after ten pieces.
      const free = () => {if (verb) try {verb.buffer = null;} catch {}};
      for (let i = 0; i < n; i++) {const bar = (bar0 + i) % def.bars;def.render(kit, {dry, wet}, bar, LEAD_S + i * barLen, beat, barSeed(name, bar));}
      // No note may be cut off by its piece: a piece whose notes ring longer than the tail (plus a second for the echo of
      // their end) is built again with a tail that fits, and the track's later pieces get that tail at once.
      const need = kit.lastEnd + 1 - bars;
      if (pass === 0 && need > tail + 1e-6 && tail < TAIL_MAX_S) {free();tails[name] = Math.min(TAIL_MAX_S, Math.ceil(need * 2) / 2);continue;}
      end.gain.setValueAtTime(1, len - .25);end.gain.linearRampToValueAtTime(0, len);
      const p = c.startRendering();
      return verb && p && p.then ? p.then(b => {free();return b;}, e => {free();throw e;}) : p;
    }
  }

  function create({keepBytes = KEEP_BYTES} = {}) {
    let ctx = null, kit = null, out = null, current = null, volume = .5, duckK = 1;
    const loadVolume = () => {try {const v = localStorage.getItem('haarklous-music-volume-v1');if (v !== null && v !== '') volume = Math.max(0, Math.min(1, +v));} catch {}};
    loadVolume();
    const lanes = {};
    // Test handle: bars scheduled, times the look-ahead ran out (the music had a hole), seconds of music lost that way;
    // pieces rendered ahead and pieces played again from memory (kept), how long the last and the slowest render took (ms), the longest the page itself worked on one
    // (putting its notes on the offline clock, ms), times rendering ahead was given up (live synthesis from then on), and
    // what watch() had to put right.
    // (Issue #333: prepared = pieces made ahead for a tune that did not play yet; bridges / bridgeS = bars played once
    // more because the piece after them was late, and their seconds: not a silence, so not a skip.)
    const stats = {bars: 0, skips: 0, lostS: 0, pieces: 0, kept: 0, renderMs: 0, renderMaxMs: 0, buildMaxMs: 0, live: 0, fixes: 0, prepared: 0, bridges: 0, bridgeS: 0};
    const level = () => volume * .8 * duckK;
    // Bars are rendered ahead when the browser can (see renderBars); `live` = it failed once, so the notes are synthesised
    // live from then on (as before issue #323).
    let live = false;
    const rendering = () => !live && typeof OfflineAudioContext === 'function';
    const ms = () => typeof performance !== 'undefined' ? performance.now() : Date.now();
    // The record player (issue #116): its own lane into `recOut` (not the soundtrack's master), which the game routes through
    // the room (volume by distance, pan, walls); a small room reverb of its own.
    let rec = null, recOut = null, recVerb = null, recIr = null;
    // dest: the game's one output (game-audio.js `output`, through its limiter); the speakers when not given.
    function attach(c, dest) {
      if (ctx || !c) return;ctx = c;kit = makeKit(ctx);out = chain(ctx, level(), dest || ctx.destination);
      recOut = ctx.createGain();recVerb = ctx.createConvolver();
      {const len = Math.floor(ctx.sampleRate * 1.1), ir = ctx.createBuffer(2, len, ctx.sampleRate);for (let ch = 0; ch < 2; ch++) {const d = ir.getChannelData(ch);for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * (i < 300 ? i / 300 : 1);}recVerb.buffer = recIr = ir;const wet = ctx.createGain();wet.gain.value = .35;recVerb.connect(wet).connect(recOut);}
      // The timer only tops up what is on the audio clock; coming back to the tab or the sound starting again tops up at once.
      setInterval(tick, 100);ctx.addEventListener('statechange', tick);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {if (!document.hidden) tick();});
      const want = current;current = undefined;play(want);
    }
    // What a lane needs for its pieces: the ones on the clock, a count that drops the answer of an old render, the render
    // in flight (when it began, what it renders), and two flags for a lane that starts (a first, short piece; no "hole" counted).
    // `held`: a first piece that took long to render (a busy PC, as when the game loads) waits for the piece after it, so
    // the track starts a little later instead of starting and stopping again.
    const pieced = L => Object.assign(L, {pieces: [], gen: 0, busy: 0, pend: null, held: null, fresh: true, first: true, bridged: 0});
    // Put a record on: `pos` = seconds into it (it loops); a negative pos = seconds until the music starts, with the needle's
    // thump and crackle from `needle` seconds before that. The music starts on a bar line, so every player is in step.
    function recordPlay(name, pos, needle = 1.4) {
      if (!ctx || !TRACKS[name]) return false;
      recordStop(.08);
      const def = TRACKS[name], beat = 60 / def.bpm, barLen = beat * def.beats, len = def.bars * barLen, now = ctx.currentTime;
      const bus = {dry: ctx.createGain(), wet: ctx.createGain()};bus.dry.connect(recOut);bus.wet.connect(recVerb);
      let bar = 0, startT = now - pos;
      if (pos >= 0) {const p = pos % len;bar = Math.ceil(p / barLen - 1e-6);startT = now + bar * barLen - p;bar %= def.bars;}
      else {const rnd = mulberry32(7), from = Math.max(now, startT - needle);if (startT - needle >= now - .05) kit.kick(bus, from + .02, .18);for (let t = from; t < startT; t += .5) kit.crackle(bus, t, .5, rnd, 1.6);}
      rec = pieced({name, def, bus, bar, nextT: startT, barLen, keepGrid: true, ir: recIr, wet: .35});tick();return true;
    }
    function recordStop(fadeS = .35) {
      if (!rec || !ctx) {rec = null;return;}
      const r = rec, now = ctx.currentTime;rec = null;r.gen++;
      for (const g of [r.bus.dry.gain, r.bus.wet.gain]) {g.cancelScheduledValues(now);g.setValueAtTime(g.value, now);g.linearRampToValueAtTime(0, now + fadeS);}
      setTimeout(() => {for (const p of r.pieces) {try {p.src.stop();} catch {}try {p.src.disconnect();} catch {}}r.pieces.length = 0;try {r.bus.dry.disconnect();r.bus.wet.disconnect();} catch {}}, (fadeS + 3) * 1000);
    }
    // The soundtrack steps back (0..1) while a record or the TV is heard.
    let levelT = -1e9;// when the master's level was last changed on purpose (watch() waits for the glide)
    const setLevel = tau => {if (!out) return;out.master.gain.setTargetAtTime(level(), ctx.currentTime, tau);levelT = ctx.currentTime;};
    // The module that ducks says so again and again (the flat: every frame); a duck nobody has asked for in DUCK_HOLD_S is
    // let go by watch(), so the soundtrack cannot stay turned down after its reason is gone (issue #323).
    let duckT = -1e9;
    function duck(k) {k = Math.max(0, Math.min(1, k));if (ctx) duckT = ctx.currentTime;if (Math.abs(k - duckK) < .01) return;duckK = k;setLevel(.4);}
    function lane(name) {
      if (!lanes[name]) {const dry = ctx.createGain(), wet = ctx.createGain();dry.gain.value = 0;wet.gain.value = 0;lanes[name] = pieced({name, def: TRACKS[name], bus: {dry, wet}, bar: 0, nextT: 0, active: false, until: 0, on: false, fadeT: 0});}
      return lanes[name];
    }
    // A lane that has faded out is taken off the output, so the bars it had already put on the clock cost nothing.
    function wire(L, on) {if (L.on === on) return;L.on = on;try {if (on) {L.bus.dry.connect(out.master);L.bus.wet.connect(out.reverb);} else {L.bus.dry.disconnect();L.bus.wet.disconnect();}} catch {}}
    function fade(L, to, dur) {const now = ctx.currentTime;L.fadeT = now;for (const g of [L.bus.dry.gain, L.bus.wet.gain]) {g.cancelScheduledValues(now);g.setValueAtTime(g.value, now);g.linearRampToValueAtTime(to, now + dur);}}
    // Crossfade to a track (null = silence). A track that comes back continues where it left off (after the bars it had
    // already put on the clock, so two bars never play over each other).
    function play(name) {
      if (name !== null && !TRACKS[name]) name = null;
      if (name === current) return;current = name;if (!ctx) return;
      for (const L of Object.values(lanes)) if (L.name !== name && L.active && !L.until) {fade(L, 0, 2.5);L.until = ctx.currentTime + 2.6;}
      if (name) {const L = lane(name);wire(L, true);if (!L.active) {L.active = true;L.nextT = Math.max(L.nextT, ctx.currentTime + .12);}L.until = 0;fade(L, 1, L.bar === 0 && L.nextT > ctx.currentTime ? 1.2 : 2.5);}
      tick();
    }
    // ---- pieces rendered ahead (see renderBars) ----
    // Rendering ahead does not work here (an error, or no answer in RENDER_LIMIT_S): live synthesis from now on.
    function giveUp() {if (!live) {live = true;stats.live++;}}
    const back = L => {const p = L.held || L.pend;if (p) {L.bar = p.bar0;L.nextT = p.t;}L.pend = L.held = null;L.busy = 0;L.gen++;};
    // ---- pieces kept for the next time round (issue #323) ----
    // A track is a loop, so a rendered piece is kept (16-bit, about 0.2 MB for a second of music) and played again the next time
    // its bars come: after a track's first time round nothing is rendered any more (no work, and no garbage: every render
    // left some 50 MB for the browser's memory clean-up, measured). Pieces are cut on a fixed grid of bars so they come
    // round again; a track's first piece (one bar, wherever it starts) is not kept. At most KEEP_BYTES (96 MB) in all; the track
    // not played for the longest time goes first. The buffers that play are used again too (`spare`).
    const keptTracks = new Map(), spare = [];let keptBytes = 0;
    const keyOf = L => (L.keepGrid ? 'r:' : 't:') + L.name;
    const give = (buf, now) => {if (buf && buf.getChannelData && spare.length < 4) spare.push({buf, at: now + 1});};
    // A piece leaves its lane: off the output; its buffer can be used again (not one that a bridge plays, see bridge()).
    const letGo = (p, now, stop) => {if (stop) try {p.src.stop();} catch {}try {p.src.disconnect();} catch {}if (p.out) try {p.out.disconnect();} catch {}if (!p.noGive) give(p.buf, now);};
    const unkeep = (T, bar0) => {const e = T.map.get(bar0);if (e) {T.map.delete(bar0);T.bytes -= e.frames * 4;keptBytes -= e.frames * 4;}};
    const has = (name, bar0, n) => {const T = keptTracks.get('t:' + name), e = T && T.map.get(bar0);return !!e && e.n === n;};
    function take(frames, now) {
      for (let i = 0; i < spare.length; i++) if (spare[i].buf.length === frames && spare[i].at <= now) return spare.splice(i, 1)[0].buf;
      return ctx.createBuffer(2, frames, ctx.sampleRate);
    }
    function keep(L, bar0, n, buf) {
      if (!buf.getChannelData || buf.numberOfChannels !== 2) return;
      const key = keyOf(L);let T = keptTracks.get(key);if (!T) keptTracks.set(key, T = {map: new Map(), bytes: 0, t: 0});
      if (T.map.has(bar0)) return;
      const frames = buf.length, chs = [buf.getChannelData(0), buf.getChannelData(1)];let peak = 1;
      for (const d of chs) for (let i = 0; i < frames; i++) {const a = d[i] < 0 ? -d[i] : d[i];if (a > peak) peak = a;}
      const k = 32767 / peak, data = chs.map(d => {const o = new Int16Array(frames);for (let i = 0; i < frames; i++) o[i] = d[i] * k;return o;});
      T.map.set(bar0, {data, k: 1 / k, frames, n});T.bytes += frames * 4;keptBytes += frames * 4;T.t = ms();
      // (a piece that starts between the grid's lines was made ahead for a tune that waits in the middle: one per tune)
      const def = TRACKS[L.name];
      if (def && bar0 % pieceBars(60 / def.bpm * def.beats, false)) {const old = T.part;T.part = bar0;if (old !== undefined && old !== bar0) unkeep(T, old);}
      // over the limit: the track not played for the longest time goes (never one that plays now); if none can go, this piece is not kept
      while (keptBytes > keepBytes) {
        let old = null;for (const [k2, T2] of keptTracks) if (k2 !== key && !(rec && keyOf(rec) === k2) && !(current && k2 === 't:' + current) && (!old || T2.t < keptTracks.get(old).t)) old = k2;
        if (old) {keptBytes -= keptTracks.get(old).bytes;keptTracks.delete(old);} else {T.map.delete(bar0);T.bytes -= frames * 4;keptBytes -= frames * 4;break;}
      }
    }
    function fromKept(L, bar0, n, now) {
      const T = keptTracks.get(keyOf(L)), e = T && T.map.get(bar0);if (!e || e.n !== n) return null;
      T.t = ms();const buf = take(e.frames, now);
      for (let c = 0; c < 2; c++) {const d = buf.getChannelData(c), s = e.data[c], k = e.k;for (let i = 0; i < e.frames; i++) d[i] = s[i] * k;}
      return buf;
    }
    // ---- pieces made ahead for a tune that does not play yet (issue #333) ----
    // A tune that started had nothing ready: its first piece was made while the player waited, and the second had to be
    // ready within the first one's few seconds. On a slow stretch of the PC it was not (music missing for 5 s). So the
    // playlist says which tunes can come next (its next tune, the car radio's, the tune that waits while the other deck
    // plays), and their first pieces are made in quiet moments: one at a time, only while no lane waits for a render of
    // its own and what plays has AHEAD seconds on the clock, PREP_GAP_S apart. They go to the kept pieces, where a lane
    // that starts finds them. bar: where the tune will start (null = where its lane stands: a tune that goes on later);
    // urgent: the tune starts in a moment (made at once, first in the line).
    const prep = {q: [], cur: null, busy: 0, gen: 0, lastMs: -1e9};
    function prepare(name, bar = 0, pieces = 2, urgent = false) {
      if (!ctx || !TRACKS[name] || !rendering()) return false;
      const def = TRACKS[name], barLen = 60 / def.bpm * def.beats, grid = pieceBars(barLen, false), L = lanes[name];
      if (bar === null) {if (!L || L.active) return false;bar = L.bar;}
      bar = ((Math.round(bar) % def.bars) + def.bars) % def.bars;
      const jobs = [];
      for (let i = 0; i < pieces; i++) {
        const n = Math.min(grid - bar % grid, def.bars - bar);
        if (!has(name, bar, n) && !(prep.cur && prep.cur.name === name && prep.cur.bar0 === bar)) {
          const k = prep.q.findIndex(j => j.name === name && j.bar0 === bar);
          if (k < 0) jobs.push({name, bar0: bar, n});else if (urgent) jobs.push(prep.q.splice(k, 1)[0]);
        }
        bar = (bar + n) % def.bars;
      }
      if (urgent) {for (const j of jobs) j.urgent = true;prep.q.unshift(...jobs);} else prep.q.push(...jobs);
      if (prep.q.length > PREP_MAX) prep.q.length = PREP_MAX;
      return true;
    }
    function pump(now) {
      if (prep.busy) {if (ms() - prep.busy > RENDER_LIMIT_S * 1000) {prep.busy = 0;prep.cur = null;prep.gen++;}return;}
      if (!prep.q.length || !rendering()) return;
      const j = prep.q[0];
      if (!j.urgent) {
        if (ms() - prep.lastMs < PREP_GAP_S * 1000) return;
        if (rec && (rec.busy || rec.held)) return;
        for (const L of Object.values(lanes)) if (L.active && !L.until && (L.busy || L.held || L.nextT - now < AHEAD)) return;
      }
      prep.q.shift();
      const L = lanes[j.name];
      if (has(j.name, j.bar0, j.n) || (L && L.active && !L.until)) return;// (it is there already; a tune that plays makes its own pieces)
      const gen = prep.gen, t0 = ms();prep.cur = j;prep.busy = t0;prep.lastMs = t0;
      const done = () => {if (gen === prep.gen) {prep.busy = 0;prep.cur = null;prep.lastMs = ms();}};
      let p;try {p = renderBars(j.name, TRACKS[j.name], j.bar0, j.n, ctx.sampleRate, out.ir, out.wet);} catch {done();giveUp();return;}
      const built = ms() - t0;if (built > stats.buildMaxMs) stats.buildMaxMs = Math.round(built);
      p.then(buf => {done();stats.prepared++;try {keep({name: j.name, keepGrid: false}, j.bar0, j.n, buf);} catch {}tick();}, done);
    }
    // The first piece that waited goes on the clock; it is late by some time, and the piece planned after it (P) moves by as much.
    function release(L, P) {const h = L.held;L.held = null;const slip = settle(h.t, ctx.currentTime).slip;place(L, h.buf, h.t, h.bar0, h.n, h.barLen);if (P) P.t += slip;}
    // A piece that will not be ready when its bars should start (issue #333): the last bar of the piece before it is played
    // once more, softer, on the bar line, and the late piece comes one bar later; again while it is still not there (softer
    // each time, BRIDGE_MAX times at most). So a late piece is a bar that repeats and fades, not a silence. The lane's
    // time moves on by that bar. Not for the record (it keeps its place in time and starts inside its late piece).
    // (When the page itself is slow the timer comes late: the bridge is then decided earlier, up to 2 s before the bar line.)
    let tickMs = 0, tickGap = .1;
    function bridge(L, now) {
      const P = L.pend;if (!P || L.held || L.keepGrid || L.first || L.bridged >= BRIDGE_MAX) return;
      const d = P.t - now;if (d < .05 || d > Math.min(2, Math.max(BRIDGE_LEAD_S, 2.5 * tickGap))) return;
      let p = null;for (const q of L.pieces) if (Math.abs(q.at + q.n * q.barLen - P.t) < 1e-3) p = q;// the piece whose bars end there
      const buf = p && (p.from || p.buf);if (!buf) return;
      const off = p.from ? p.off : (p.n - 1) * p.barLen, k = p.from ? p.k * BRIDGE_FALL : BRIDGE_K, at = P.t - LEAD_S;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;g.gain.value = 0;g.gain.setValueAtTime(0, at);g.gain.linearRampToValueAtTime(k, at + .03);
      src.connect(g);g.connect(L.bus.dry);src.start(at, off);
      p.noGive = true;// (its buffer plays on in the bridge: not to be used again for another piece)
      L.pieces.push({end: at + buf.duration - off + .1, at: P.t, bar0: (P.bar0 - 1 + L.def.bars) % L.def.bars, n: 1, barLen: p.barLen, src, out: g, buf: null, from: buf, off, k, noGive: true});
      P.t += p.barLen;L.nextT += p.barLen;L.bridged++;stats.bridges++;stats.bridgeS += p.barLen;
    }
    // Ask for the lane's next piece when, with it, less than AHEAD + AHEAD_MORE seconds would be left on the clock by the
    // time the piece after it is asked for (one render at a time per lane).
    function feed(L, now) {
      const def = L.def, barLen = 60 / def.bpm * def.beats;
      if (L.held && ms() - L.held.ms > HOLD_MAX_S * 1000) release(L, L.pend);// the wait for the second piece has its limit
      if (L.busy) {if (ms() - L.busy > RENDER_LIMIT_S * 1000) {back(L);giveUp();}return;}
      // A lane that has run dry (a long stand-still) starts again with a short piece, as a track that starts: it is ready sooner.
      if (L.nextT < now + .5) L.fresh = true;
      // The record stays on its bar lines (in step with the lobby): bars missed while the page stood still are left out.
      if (L.keepGrid && L.nextT < now) {const k = Math.ceil((now - L.nextT) / barLen);L.nextT += k * barLen;L.bar = (L.bar + k) % def.bars;}
      // The grid: pieces of `grid` bars from bar 0; a piece ends at the next grid line or at the end of the loop.
      // A lane that starts (issue #333): the soundtrack's first piece goes to the next grid line too (from a tune's first
      // bar that is a whole piece: it may have been made ahead, and it is kept); the record's is short, so it starts soon.
      const grid = pieceBars(barLen, false), n = L.fresh && L.keepGrid ? Math.min(pieceBars(barLen, true), def.bars - L.bar) : Math.min(grid - L.bar % grid, def.bars - L.bar);
      if (L.nextT - now > AHEAD + AHEAD_MORE + (L.fresh ? 0 : n * barLen)) return;
      if (!L.keepGrid && prep.cur && prep.cur.name === L.name && prep.cur.bar0 === L.bar) return;// this very piece is being made ahead: it comes from there
      if (prep.busy && !L.fresh && L.nextT - now > AHEAD) return;// one render at a time while there is time: the piece made ahead first
      const bar0 = L.bar, gen = L.gen, t0 = ms(), whole = bar0 % grid === 0 && n === Math.min(grid, def.bars - bar0), P = {bar0, t: L.nextT};
      L.fresh = false;L.bar = (bar0 + n) % def.bars;L.nextT = P.t + n * barLen;
      const had = fromKept(L, bar0, n, now);
      if (had) {stats.kept++;if (L.held) release(L, P);place(L, had, P.t, bar0, n, barLen);return;}
      L.pend = P;L.busy = t0;
      const fail = () => {if (gen === L.gen) back(L);giveUp();};
      let p;try {p = renderBars(L.name, def, bar0, n, ctx.sampleRate, L.ir || out.ir, L.wet ?? out.wet);} catch {fail();return;}
      const built = ms() - t0;if (built > stats.buildMaxMs) stats.buildMaxMs = Math.round(built);
      p.then(buf => {
        if (whole) setTimeout(() => {try {keep(L, bar0, n, buf);} catch {}}, 30);// (kept also when the lane has moved on: the bars come again)
        if (gen !== L.gen) return;L.busy = 0;L.pend = null;
        const took = Math.round(ms() - t0);stats.pieces++;stats.renderMs = took;if (took > stats.renderMaxMs) stats.renderMaxMs = took;
        // (P.t: the piece's bar line now; it has moved when a first piece started late or a bar was played again, see bridge)
        if (L.held) {release(L, P);place(L, buf, P.t, bar0, n, barLen);}// the first piece waited for this one: both go on the clock now, one after the other
        else if (L.first && !L.keepGrid && (n * barLen < START_S || took > HOLD_K * n * barLen * 1000)) L.held = {buf, t: P.t, bar0, n, barLen, ms: ms()};
        else place(L, buf, P.t, bar0, n, barLen);
        tick();
      }, fail);
    }
    // A rendered piece goes on the audio clock at its bar line; late, it starts at once (the lane slips by that much; the
    // record starts inside the piece instead and stays on its bar lines).
    function place(L, buf, t, bar0, n, barLen) {
      const now = ctx.currentTime, s = settle(t, now);let off = 0;
      if (s.slip > 0) {
        if (L.keepGrid) {off = s.slip;if (off > buf.duration - .2) return;}
        else {L.nextT += s.slip;if (!L.first) {stats.skips++;stats.lostS += s.slip;}}
      }
      L.first = false;L.bridged = 0;
      const src = ctx.createBufferSource();src.buffer = buf;src.connect(L.bus.dry);src.start(s.at, off);
      L.pieces.push({end: s.at + buf.duration - off + .1, at: s.at - off + LEAD_S, bar0, n, barLen, src, buf});stats.bars += n;
    }
    // A piece that has played to its end is taken off its lane (a finished node left on the output costs work, issue #244).
    function sweepPieces(L, now) {let k = 0;for (const p of L.pieces) {if (p.end < now) letGo(p, now, false);else L.pieces[k++] = p;}L.pieces.length = k;}
    // A lane that went silent lets its pieces go. When it comes back it goes on with the bar after the one that was sounding.
    function drop(L, now) {
      let bar = L.held ? L.held.bar0 : L.pend ? L.pend.bar0 : L.bar;// nothing on the clock: the first bar that was not heard
      for (let i = L.pieces.length - 1; i >= 0; i--) {const p = L.pieces[i];if (now < p.at + p.n * p.barLen) bar = now <= p.at ? p.bar0 : (p.bar0 + Math.ceil((now - p.at) / p.barLen)) % L.def.bars;}
      L.bar = bar;
      for (const p of L.pieces) letGo(p, now, true);
      L.pieces.length = 0;
      L.gen++;L.busy = 0;L.pend = L.held = null;L.fresh = L.first = true;L.nextT = 0;L.bridged = 0;
    }
    // Once a second: is the music where it should be? The master's level as set (volume, a record's duck), the current
    // track's lane on the output and faded in. Anything else is put right and counted (issue #323: the music must not stay gone).
    let watchT = 0;
    function watch(now) {
      if (duckK < 1 && now - duckT > DUCK_HOLD_S && !(typeof document !== 'undefined' && document.hidden)) {duckK = 1;setLevel(.8);stats.fixes++;}
      const want = level(), g = out.master.gain;
      // (Issue #333: the level goes back over 30 ms; put back in one step it made a click.)
      if (now - levelT > 3 && !(Math.abs(g.value - want) <= .02 + want * .1)) {
        const from = g.value;g.cancelScheduledValues(now);
        if (Number.isFinite(from)) {g.setValueAtTime(from, now);g.linearRampToValueAtTime(want, now + REPAIR_S);} else g.value = want;
        levelT = now;stats.fixes++;
      }
      const L = current ? lanes[current] : null;
      if (current && !(L && L.active && L.on && !L.until)) {const name = current;current = undefined;play(name);stats.fixes++;}
      else if (L && now - L.fadeT > 4 && L.bus.dry.gain.value < .9) {fade(L, 1, .5);stats.fixes++;}
    }
    function tick() {
      // (A context the browser has not started yet, or has paused: its clock stands still, so pieces can be made and put on
      // it already, and the music is there the moment the sound starts. Live notes wait for a running context, as before.)
      if (!ctx || ctx.state === 'closed' || (ctx.state !== 'running' && !rendering())) return;
      const now = ctx.currentTime;kit.sweep(now);
      {const m = ms();tickGap = Math.max(0, Math.min(5, (m - tickMs) / 1000));tickMs = m;}
      if (now - watchT > 1 || now < watchT) {watchT = now;watch(now);}
      for (const L of Object.values(lanes)) {
        sweepPieces(L, now);
        if (!L.active) continue;
        if (L.until && now > L.until) {L.active = false;L.until = 0;wire(L, false);if (L.pieces.length || L.busy) drop(L, now);continue;}
        if (rendering()) {if (!L.until) {feed(L, now);bridge(L, now);}continue;}
        const beat = 60 / L.def.bpm, d = due(L, now, beat * L.def.beats, L.def.bars);
        if (d.lost > 0) {stats.skips++;stats.lostS += d.lost;}
        for (const [bar, t] of d.list) {stats.bars++;L.def.render(kit, L.bus, bar, t, beat, barSeed(L.name, bar));}
      }
      // The record keeps its own clock (in step with the lobby): bars missed while the page stood still are skipped, not squeezed in.
      if (rec) {
        sweepPieces(rec, now);
        if (rendering()) feed(rec, now);
        else {const beat = 60 / rec.def.bpm, d = due(rec, now, rec.barLen, rec.def.bars, AHEAD, true);for (const [bar, t] of d.list) rec.def.render(kit, rec.bus, bar, t, beat, barSeed(rec.name, bar));}
      }
      pump(now);
    }
    function setVolume(v) {
      volume = Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;try {localStorage.setItem('haarklous-music-volume-v1', String(volume));} catch {}
      setLevel(.1);
    }
    // Where the current track is: bar, seconds into the loop, loop length.
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('haarklous-progress', () => {loadVolume();setLevel(.1);});
    // Where a lane is on the audio clock (the soundtrack's playlist reads it to know when a tune ends: issue #325), and a seek
    // (the playlist starts a tune from its first bar; tests jump near a tune's end). Live bars already on the clock still play.
    // With pieces: the piece that sounds now plays to the end of its bars, the ones only waiting on the clock are let go, so
    // the new bar comes next (within one piece, about 7 s) and the lane's bar and nextT stay true for laneInfo().
    function laneInfo(name) {const L = lanes[name];if (!L) return null;return {bar: L.bar, nextT: L.nextT, barLen: 60 / L.def.bpm * L.def.beats, bars: L.def.bars, active: L.active, fading: !!L.until};}
    function seek(name, bar = 0) {
      if (!ctx || !TRACKS[name]) return;const L = lane(name), n = L.def.bars, now = ctx.currentTime;L.bar = ((Math.round(bar) % n) + n) % n;
      if (!rendering()) return;
      let end = 0, k = 0;
      for (const p of L.pieces) {if (p.at <= now) {L.pieces[k++] = p;end = Math.max(end, p.at + p.n * p.barLen);} else letGo(p, now, true);}
      L.pieces.length = k;L.gen++;L.busy = 0;L.pend = L.held = null;L.fresh = true;L.bridged = 0;L.nextT = end > now ? end : L.active ? now + .12 : 0;
    }
    function position() {const L = current && lanes[current];if (!L) return null;const i = info[current];return {track: current, title: i.title, bar: L.bar, seconds: L.bar * i.seconds / i.bars, length: i.seconds};}
    return {attach, play, setVolume, position, laneInfo, seek, prepare, get preparing() {return prep.q.length + (prep.cur ? 1 : 0);}, recordPlay, recordStop, duck, get volume() {return volume;}, get current() {return current;}, tracks: info, records: RECORDS,
      get context() {return ctx;}, get recordOutput() {return recOut;}, get record() {return rec ? rec.name : null;}, get ducked() {return duckK;}, stats, get notesPending() {return kit ? kit.pending : 0;},
      get rendering() {return rendering();}, get keptMB() {return Math.round(keptBytes / 1048576);}, get piecesPending() {let n = rec ? rec.pieces.length : 0;for (const L of Object.values(lanes)) n += L.pieces.length;return n;}};
  }

  // Renders a track without the game (tests / previews): every bar is scheduled up front on an offline context.
  // (Offline cost grows with the number of queued notes, so render long tracks in segments with startBar.)
  function renderOffline(name, seconds, sampleRate = 44100, startBar = 0) {
    const c = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate), kit = makeKit(c), out = chain(c, .8);
    const bus = {dry: c.createGain(), wet: c.createGain()};bus.dry.connect(out.master);bus.wet.connect(out.reverb);
    const def = TRACKS[name], beat = 60 / def.bpm, barLen = beat * def.beats;
    for (let t = .05, bar = startBar % def.bars; t < seconds; t += barLen, bar = (bar + 1) % def.bars) def.render(kit, bus, bar, t, beat, barSeed(name, bar));
    return c.startRendering();
  }
  return {create, tracks: info, records: RECORDS, renderOffline, due, AHEAD, addTrack, trackDef, settle, pieceBars, renderBars, makeKit, barSeed, PIECE_S, TAIL_S, TAIL_MAX_S, START_S, HOLD_MAX_S, BRIDGE_LEAD_S, BRIDGE_K, BRIDGE_MAX, tailOf: name => Math.max(TAIL_S, TRACKS[name] && TRACKS[name].tail || 0, tails[name] || 0)};
});

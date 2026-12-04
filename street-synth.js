/* The street's own little synthesiser (issue #258): no sound files. Busking instruments (guitar, accordion, steel pan), the
 * 17 May brass band (trumpets, horns, tubas, snare and big drums) and coins in a case. Every note is put on the audio clock
 * (start time in AudioContext seconds), never timed from the frame loop.
 * StreetSynth.create(audioContext, destination) -> {source(), note(src, kind, t, freq, dur, gain), coin(src, t), ctx}
 *   source() -> {gain (GainNode: the distance volume), pan (StereoPannerNode), set(level, pan), close()}: one per thing that sounds
 *   (your busker, another player's busker, the nearest band); its level is set from the frame loop with a short glide.
 */
(function (root, factory) {
  root.StreetSynth = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function create(A, dest) {
    let noise = null;
    const noiseBuf = () => {if (!noise) {noise = A.createBuffer(1, A.sampleRate, A.sampleRate);const d = noise.getChannelData(0);for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;}return noise;};
    function source() {
      const gain = A.createGain(), pan = A.createStereoPanner ? A.createStereoPanner() : null;gain.gain.value = 0;
      if (pan) {gain.connect(pan);pan.connect(dest);} else gain.connect(dest);
      let level = 0;
      return {gain, pan, get level() {return level;},
        set(l, p = 0) {l = Number.isFinite(l) ? Math.max(0, Math.min(1.5, l)) : 0;if (Math.abs(l - level) > .005) {gain.gain.setTargetAtTime(l, A.currentTime, .08);level = l;}if (pan && Number.isFinite(p)) pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, p)), A.currentTime, .08);},
        close() {try {gain.disconnect();if (pan) pan.disconnect();} catch {}}};
    }
    const fin = (v, d) => Number.isFinite(v) ? v : d;
    function env(g, t, a, peak, d, rel) {g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(peak, t + a);g.gain.setTargetAtTime(peak * .0001, t + a + d, rel);}
    function osc(type, f, t, end, out, detune = 0) {const o = A.createOscillator();o.type = type;o.frequency.setValueAtTime(f, t);o.detune.value = detune;o.connect(out);o.start(t);o.stop(end);return o;}
    // kind: guitar | accordion | steelpan | trumpet | horn | tuba | snare | bigdrum | bassdrum
    function note(src, kind, t, f, dur = .4, gain = 1) {
      if (!src) return;t = Math.max(A.currentTime + .005, fin(t, A.currentTime));f = fin(f, 220);dur = Math.max(.05, fin(dur, .3));
      const g = A.createGain();g.gain.value = 0;g.connect(src.gain);const v = gain;let end = t + dur + .6;
      if (kind === 'guitar') {
        const lp = A.createBiquadFilter();lp.type = 'lowpass';lp.frequency.setValueAtTime(f * 7, t);lp.frequency.exponentialRampToValueAtTime(f * 1.6, t + .35);lp.connect(g);
        osc('sawtooth', f, t, t + 1.4, lp);osc('triangle', f * 2, t, t + 1.4, lp, 3);g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.32 * v, t + .004);g.gain.setTargetAtTime(0, t + .01, .38);end = t + 1.4;
      } else if (kind === 'accordion') {
        const lp = A.createBiquadFilter();lp.type = 'lowpass';lp.frequency.value = 2600;lp.connect(g);
        osc('sawtooth', f, t, t + dur + .2, lp, -6);osc('sawtooth', f, t, t + dur + .2, lp, 7);osc('square', f / 2, t, t + dur + .2, lp);
        g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.12 * v, t + .04);g.gain.setValueAtTime(.12 * v, t + dur);g.gain.linearRampToValueAtTime(0, t + dur + .15);end = t + dur + .2;
      } else if (kind === 'steelpan') {
        osc('sine', f, t, t + 1.6, g);const g2 = A.createGain();g2.gain.value = .35;g2.connect(g);osc('sine', f * 2.01, t, t + 1.6, g2);const g3 = A.createGain();g3.gain.value = .12;g3.connect(g);osc('sine', f * 3.97, t, t + 1.6, g3);
        g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.34 * v, t + .006);g.gain.setTargetAtTime(0, t + .02, .45);end = t + 1.6;
      } else if (kind === 'trumpet' || kind === 'horn') {
        const lp = A.createBiquadFilter();lp.type = 'lowpass';const top = kind === 'trumpet' ? f * 6 : f * 3;lp.frequency.setValueAtTime(f * 1.2, t);lp.frequency.linearRampToValueAtTime(top, t + .05);lp.frequency.setTargetAtTime(top * .7, t + .08, .2);lp.connect(g);
        osc('sawtooth', f, t, t + dur + .15, lp);if (kind === 'horn') osc('triangle', f, t, t + dur + .15, lp, 4);
        const pk = (kind === 'trumpet' ? .11 : .07) * v;g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(pk, t + .03);g.gain.setValueAtTime(pk * .8, t + Math.max(.04, dur - .04));g.gain.linearRampToValueAtTime(0, t + dur + .08);end = t + dur + .15;
      } else if (kind === 'tuba') {
        const lp = A.createBiquadFilter();lp.type = 'lowpass';lp.frequency.value = 520;lp.connect(g);osc('sawtooth', f, t, t + dur + .15, lp);osc('sine', f, t, t + dur + .15, g);
        g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.2 * v, t + .03);g.gain.linearRampToValueAtTime(0, t + dur + .05);end = t + dur + .15;
      } else if (kind === 'snare') {
        const n = A.createBufferSource();n.buffer = noiseBuf();const hp = A.createBiquadFilter();hp.type = 'highpass';hp.frequency.value = 1500;n.connect(hp).connect(g);n.start(t, Math.random() * .5);n.stop(t + .2);
        osc('triangle', 190, t, t + .1, g);g.gain.setValueAtTime(.24 * v, t);g.gain.exponentialRampToValueAtTime(.001, t + .16);end = t + .22;
      } else if (kind === 'bassdrum' || kind === 'bigdrum') {
        const o = A.createOscillator();o.type = 'sine';o.frequency.setValueAtTime(kind === 'bigdrum' ? 95 : 120, t);o.frequency.exponentialRampToValueAtTime(42, t + .25);o.connect(g);o.start(t);o.stop(t + .45);
        g.gain.setValueAtTime(.5 * v, t);g.gain.exponentialRampToValueAtTime(.001, t + .42);end = t + .45;
      }
      setTimeout(() => {try {g.disconnect();} catch {}}, Math.max(0, (end - A.currentTime + .3) * 1000));
    }
    // A coin dropping into a case: two short metal pings.
    function coin(src, t = A.currentTime) {
      if (!src) return;const g = A.createGain();g.connect(src.gain);
      for (const [dt, f] of [[0, 2900], [.07, 3700]]) {const o = A.createOscillator();o.type = 'sine';o.frequency.value = f;const e = A.createGain();e.gain.setValueAtTime(0, t + dt);e.gain.linearRampToValueAtTime(.12, t + dt + .003);e.gain.exponentialRampToValueAtTime(.001, t + dt + .25);o.connect(e).connect(g);o.start(t + dt);o.stop(t + dt + .3);}
      setTimeout(() => {try {g.disconnect();} catch {}}, 800);
    }
    return {source, note, coin, ctx: A};
  }
  return {create};
});

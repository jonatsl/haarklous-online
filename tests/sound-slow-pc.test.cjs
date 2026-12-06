// The sound on a slow PC (issue #333), the parts that are measured from the sound itself with the small offline renderer
// (tests/fixtures/offline-audio.cjs): a tune starts at its level, two pieces of a tune join without a bump, the noise
// loops of the engines are small and have no seam. (The engine's rules, the music's pieces and the meter are in
// tests/sound-continuous.test.cjs.)
const test = require('node:test');
const assert = require('node:assert/strict');
const {Offline} = require('./fixtures/offline-audio.cjs');
const C = require('../tools/music-check.cjs');
const SR = require('../sound-recipes.js');
const ST = require('../soundtrack.js');
const M = globalThis.GameMusic;
const db = v => v > 0 ? 10 * Math.log10(v) : -120;

test('every open-world tune is at its level 3 s after it starts (it was 10-15 dB under for 4 to 16 s)', async () => {
  assert.equal(C.START_S, 3);assert.equal(C.START_DB, 6);
  assert.deepEqual(Object.keys(C.USUAL).sort(), C.OPEN().sort(), 'a usual level for every open-world tune');
  // the rule itself, on the old starts of two tunes (measured before the fix)
  assert.equal(C.startRule([-37, -35, -37, -37, -33, -34, -37, -34], -21.2).ok, false, 'summer as it was: 12-16 dB under');
  assert.equal(C.startRule([-27, -27, -26, -26, -27, -27, -25, -26], -21.1).ok, true, 'the old main tune was 6 dB under: just inside');
  assert.equal(C.startRule([-38, -38, -39, -26, -25, -25, -22, -22], -20.9).ok, true, 'a pick-up of 3 s is fine');
  assert.equal(C.startRule([-22, -22, -22, -29, -22, -22], -21).ok, false, 'a hole later counts too');
  for (const name of C.OPEN()) {
    const lv = await C.levels(name, 6), r = C.startRule(lv, C.USUAL[name]);
    assert.ok(r.ok, `${name}: ${r.worst} dB at second ${r.at}, its usual level is ${r.usual} (${lv.join(' ')})`);
    // and not a wall from the first sample: the first second may be a pick-up, but it is never louder than the tune
    assert.ok(lv[0] <= C.USUAL[name] + 3, `${name}: starts no louder than it plays (${lv[0]})`);
  }
  // the main tune is not only "just inside": its first seconds are within 3 dB now
  const main = await C.levels('main', 6);
  for (let s = 0; s < 6; s++) assert.ok(main[s] >= C.USUAL.main - 3, `main, second ${s}: ${main[s]}`);
});

test('two pieces of the folk tune join as the same bars made in one go (a bump of 2-6 dB for 0.1 s before)', async () => {
  const name = 'folk', def = M.trackDef(name), sr = 8000, n = 4, barLen = 60 / def.bpm * def.beats;
  const mono = b => {const L = b.getChannelData(0), R = b.getChannelData(1), m = new Float64Array(L.length);for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) / 2;return m;};
  const a = mono(await M.renderBars(name, def, 0, n, sr, null, 0, Offline)), b = mono(await M.renderBars(name, def, n, n, sr, null, 0, Offline)), one = mono(await M.renderBars(name, def, 0, 2 * n, sr, null, 0, Offline));
  const off = Math.round(n * barLen * sr), w = Math.round(.1 * sr);let worst = 0, at = 0;
  for (let k = -10; k < 30; k++) {
    let e1 = 0, e2 = 0;
    for (let i = off + k * w; i < off + (k + 1) * w; i++) {const s = (i < a.length ? a[i] : 0) + (i >= off && i - off < b.length ? b[i - off] : 0);e1 += s * s;e2 += one[i] * one[i];}
    const d = db(e1 / w) - db(e2 / w);if (Math.abs(d) > Math.abs(worst)) {worst = d;at = k / 10;}
  }
  assert.ok(Math.abs(worst) < .5, `the join differs from one go by ${worst.toFixed(2)} dB at ${at} s`);
});

test('a note has its pitch from its first sample: the oscillator is made with it, not only told it at the start', async () => {
  // (a 'k-rate' value set only by an event inside a block is still the default 440 Hz until the next block)
  const c = new Offline(2, 8000, 8000), made = [], real = c.createOscillator.bind(c);
  c.createOscillator = () => {const o = real(), start = o.start.bind(o);o.start = (...a) => {made.push({value: o.frequency.value, first: o.frequency.ev[0]});return start(...a);};return o;};
  const kit = M.makeKit(c), dry = c.createGain(), wet = c.createGain(), def = M.trackDef('folk');dry.connect(c.destination);
  def.render(kit, {dry, wet}, 4, .013, 60 / def.bpm, M.barSeed('folk', 4));
  assert.ok(made.length > 8, `${made.length} oscillators in a folk bar`);
  let own = 0;
  for (const o of made) if (o.first && o.first.type === 'set') {own++;assert.equal(o.value, o.first.value, 'the pitch on the oscillator is the pitch of its first event');}
  assert.ok(own > 8);
});

test('the tuning noise between stations: its whistle slides and its hiss sweeps, from the first sample', () => {
  const log = [];
  const param = (name, v) => {const p = {value: v, name, calls: []};for (const f of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) p[f] = (...a) => {p.calls.push([f, ...a]);return p;};return p;};
  const node = (kind, ps = {}) => {const n = {kind, connect: to => to, disconnect() {}, start() {}, stop() {}};for (const k in ps) n[k] = param(kind + '.' + k, ps[k]);log.push(n);return n;};
  const ctx = {sampleRate: 8000, currentTime: 0, createBuffer: (ch, len) => ({getChannelData: () => new Float32Array(len)}), createBufferSource: () => node('src'), createBiquadFilter: () => node('filter', {frequency: 350, Q: 1}), createOscillator: () => node('osc', {frequency: 440}), createGain: () => node('gain', {gain: 1})};
  const dur = ST.tuneNoise(ctx, node('out'), 1.2345, 1);
  assert.ok(dur > .4 && dur < .7, 'about half a second');
  const w = log.find(n => n.kind === 'osc').frequency, bp = log.find(n => n.kind === 'filter').frequency;
  assert.equal(w.value, 2600, 'the whistle starts at its pitch (not at 440 Hz)');
  assert.deepEqual(w.calls.map(c => c[0]), ['setValueAtTime', 'exponentialRampToValueAtTime', 'exponentialRampToValueAtTime'], 'the whistle slides down and up again');
  assert.deepEqual(w.calls.map(c => c[1]), [2600, 700, 1900]);
  assert.equal(bp.value, 900);
  assert.deepEqual(bp.calls.map(c => c[1]), [900, 3400, 1500], 'the hiss sweeps up and back');
});

test('the noise loops of the engines: filtered once, small, steady, and the end runs into the start', () => {
  const sr = 48000;let bytes = 0;
  assert.deepEqual(Object.keys(SR.BAKED).sort(), ['comb', 'intake', 'road', 'wind']);
  for (const name in SR.BAKED) {
    const [type, f, q] = SR.BAKED[name];let s = 7;const rnd = () => {s = (s * 16807) % 2147483647;return s / 2147483647;};
    const d = SR.bakeNoise(sr, type, f, q, SR.BAKE_S, rnd);bytes += d.length * 4;
    assert.equal(d.length, sr * SR.BAKE_S);
    let e = 0, peak = 0;const steps = new Float32Array(d.length - 1);
    for (let i = 0; i < d.length; i++) {assert.ok(Number.isFinite(d[i]));e += d[i] * d[i];peak = Math.max(peak, Math.abs(d[i]));if (i) steps[i - 1] = Math.abs(d[i] - d[i - 1]);}
    assert.ok(Math.sqrt(e / d.length) > .01 && peak < 1, `${name}: a level to work with (${Math.sqrt(e / d.length).toFixed(3)}, peak ${peak.toFixed(2)})`);
    // the seam: the step from the last sample to the first is a step like the others (no click every 2 s)
    steps.sort();const usual = steps[Math.floor(steps.length * .999)];
    assert.ok(Math.abs(d[0] - d[d.length - 1]) <= usual * 1.2, `${name}: the seam ${Math.abs(d[0] - d[d.length - 1]).toFixed(4)} against ${usual.toFixed(4)}`);
    // steady: no half second is more than 1.5 dB from the whole (it would be heard as a pulse every 2 s)
    for (let k = 0; k < 4; k++) {let h = 0;for (let i = k * sr / 2; i < (k + 1) * sr / 2; i++) h += d[i] * d[i];assert.ok(Math.abs(db(h / (sr / 2)) - db(e / d.length)) < 1.5, `${name}: half second ${k}`);}
  }
  assert.ok(bytes <= 2 * 1024 * 1024, `the loops take ${(bytes / 1048576).toFixed(2)} MB at 48 kHz`);
  // the same numbers as the live filter of Web Audio: a low-pass passes 0 Hz whole, a band-pass nothing
  const lp = SR.biquad('lowpass', 400, 0, sr), bpq = SR.biquad('bandpass', 1100, .7, sr);
  assert.ok(Math.abs((lp[0] + lp[1] + lp[2]) / (1 + lp[3] + lp[4]) - 1) < 1e-6);
  assert.ok(Math.abs(bpq[0] + bpq[1] + bpq[2]) < 1e-9);
});

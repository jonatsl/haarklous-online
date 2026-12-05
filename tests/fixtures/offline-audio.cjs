// A small offline Web Audio renderer for Node (tests and the sound harness; issue #324).
// It renders the game's sound recipes (game-audio.js) to samples without a browser, close to the Web Audio spec:
// AudioParam automation (set, linear / exponential ramps, setTarget, cancel, k-rate), oscillators (band-limited saw and
// square), buffer sources (loop, playback rate), biquad filters (the spec's formulas), gain, stereo panner, wave shaper,
// convolver (partitioned FFT, the spec's normalisation) and a simple compressor (Chrome's curve and make-up gain; its
// envelope is only close). Timers (setInterval / setTimeout) and performance.now() follow the render clock, so the
// ambience tick and the engines' set() calls run as in the game.
// sim(opts) -> {ctx, window, run(seconds, everyFrame?), out (Float32Array[2]), stats(), restore()}
'use strict';
const BLOCK = 128;

class Param {
  constructor(ctx, value, min = -3.4e38, max = 3.4e38) {this.ctx = ctx;this.def = value;this.min = min;this.max = max;this.ev = [];this.inputs = [];this.automationRate = 'a-rate';this.seg = null;this.i = 0;this._last = value;}
  check(v) {if (!Number.isFinite(v)) throw new TypeError('The provided value is non-finite');}
  insert(e) {
    // Events at the same time keep their order; a new event replaces nothing (as in browsers, except setValue at an equal time).
    let k = this.ev.length;while (k > this.i && this.ev[k - 1].time > e.time) k--;this.ev.splice(k, 0, e);
  }
  get value() {return this._last;}
  set value(v) {this.check(v);if (!this.ev.length && !this.seg) {this.def = v;this._last = v;} else this.setValueAtTime(v, this.ctx.currentTime);}
  setValueAtTime(v, t) {this.check(v);this.check(t);this.insert({type: 'set', time: Math.max(0, t), value: v});return this;}
  linearRampToValueAtTime(v, t) {this.check(v);this.check(t);this.anchor();this.insert({type: 'lin', time: t, value: v});return this;}
  exponentialRampToValueAtTime(v, t) {this.check(v);this.check(t);if (v === 0) throw new RangeError('exponential ramp to 0');this.anchor();this.insert({type: 'exp', time: t, value: v});return this;}
  setTargetAtTime(v, t, tau) {this.check(v);this.check(t);this.check(tau);if (tau < 0) throw new RangeError('tau < 0');this.insert({type: 'target', time: Math.max(0, t), value: v, tau});return this;}
  cancelScheduledValues(t) {this.check(t);for (let k = this.ev.length - 1; k >= this.i; k--) if (this.ev[k].time >= t) this.ev.splice(k, 1);return this;}
  // A ramp with no event before it starts from the value now (as browsers do).
  anchor() {if (!this.seg && this.i >= this.ev.length && !this.ev.length) this.insert({type: 'set', time: this.ctx.currentTime, value: this._last});}
  segValue(t) {
    const s = this.seg;if (!s) return this.def;
    if (s.type === 'target') return s.value + (s.v0 - s.value) * (s.tau > 0 ? Math.exp(-(t - s.time) / s.tau) : 0);
    return s.value;
  }
  at(t) {
    const ev = this.ev;
    while (this.i < ev.length && ev[this.i].time <= t) {
      const e = ev[this.i], v0 = this.segValue(e.time);
      this.seg = e.type === 'target' ? {type: 'target', time: e.time, v0, value: e.value, tau: e.tau} : {type: 'hold', time: e.time, value: e.value};
      this.i++;
    }
    // Let go of events already passed (keeps long glides cheap).
    if (this.i > 64) {ev.splice(0, this.i);this.i = 0;}
    const n = ev[this.i];let v;
    if (n && (n.type === 'lin' || n.type === 'exp')) {
      const t0 = this.seg ? this.seg.time : 0, v0 = this.seg ? this.segValue(t0) : this.def, k = n.time > t0 ? (t - t0) / (n.time - t0) : 1;
      if (n.type === 'lin') v = v0 + (n.value - v0) * k;
      else v = v0 * n.value > 0 ? v0 * Math.pow(n.value / v0, k) : v0;
    } else v = this.segValue(t);
    return v;
  }
  // Values for one block: k-rate one value, a-rate one per sample; plus audio-rate inputs (modulation).
  block(t0, sr) {
    const out = new Float32Array(BLOCK);
    if (this.automationRate === 'k-rate') {const v = this.at(t0);out.fill(v);} else for (let j = 0; j < BLOCK; j++) out[j] = this.at(t0 + j / sr);
    for (const src of this.inputs) {const b = src.pull();const c = b[0];for (let j = 0; j < BLOCK; j++) out[j] += c[j];}
    for (let j = 0; j < BLOCK; j++) {let v = out[j];if (v < this.min) v = this.min;else if (v > this.max) v = this.max;out[j] = v;}
    this._last = out[BLOCK - 1];
    return out;
  }
}

class Node {
  constructor(ctx, outCh = 1) {this.ctx = ctx;this.inputs = new Set();this.outs = new Set();this.outCh = outCh;this.memo = -1;this.buf = null;ctx.nodes.add(this);ctx.made++;}
  connect(d) {if (d instanceof Param) {d.inputs.push(this);this.outs.add(d);return undefined;}d.inputs.add(this);this.outs.add(d);return d;}
  disconnect(d) {
    const list = d === undefined ? [...this.outs] : [d];
    if (d !== undefined && !this.outs.has(d)) throw new Error('InvalidAccessError: not connected');
    for (const x of list) {if (x instanceof Param) x.inputs = x.inputs.filter(n => n !== this);else x.inputs.delete(this);this.outs.delete(x);}
  }
  mixInputs() {
    let ch = 0;const bufs = [];for (const n of this.inputs) {const b = n.pull();bufs.push(b);ch = Math.max(ch, b.length);}
    if (!bufs.length) return null;
    const out = [];for (let c = 0; c < ch; c++) out.push(new Float32Array(BLOCK));
    for (const b of bufs) for (let c = 0; c < ch; c++) {const s = b.length === 1 ? b[0] : b[c], o = out[c];for (let j = 0; j < BLOCK; j++) o[j] += s[j];}
    return out;
  }
  pull() {
    const id = this.ctx.blockId;if (this.memo === id) return this.buf;
    if (this.busy) return [new Float32Array(BLOCK)];// a cycle without a delay: silence (browsers do the same)
    this.busy = true;this.ctx.work++;
    try {this.buf = this.process(this.ctx.blockT, this.ctx.sampleRate);} finally {this.busy = false;}
    this.memo = id;return this.buf;
  }
  addEventListener(e, f) {if (e === 'ended') (this.endedFns ||= []).push(f);}
  removeEventListener() {}
}

class Gain extends Node {
  constructor(ctx) {super(ctx);this.gain = new Param(ctx, 1);}
  process(t, sr) {const inp = this.mixInputs(), g = this.gain.block(t, sr);if (!inp) return [new Float32Array(BLOCK)];for (const c of inp) for (let j = 0; j < BLOCK; j++) c[j] *= g[j];return inp;}
}

const TYPES = ['lowpass', 'highpass', 'bandpass', 'lowshelf', 'highshelf', 'peaking', 'notch', 'allpass'];
class Biquad extends Node {
  constructor(ctx) {super(ctx);this.type = 'lowpass';this.frequency = new Param(ctx, 350, 0, ctx.sampleRate / 2);this.Q = new Param(ctx, 1);this.gain = new Param(ctx, 0);this.detune = new Param(ctx, 0);this.st = [];}
  coef(f0, Q, G, sr) {
    const nyq = sr / 2, f = Math.max(0, Math.min(nyq, f0)) / nyq, A = Math.pow(10, G / 40), w0 = Math.PI * f, cw = Math.cos(w0), sw = Math.sin(w0);
    let b0, b1, b2, a0, a1, a2;
    switch (this.type) {
      case 'lowpass': {if (f >= 1) return [1, 0, 0, 0, 0];if (f <= 0) return [0, 0, 0, 0, 0];const al = sw / (2 * Math.pow(10, Q / 20));b0 = (1 - cw) / 2;b1 = 1 - cw;b2 = b0;a0 = 1 + al;a1 = -2 * cw;a2 = 1 - al;break;}
      case 'highpass': {if (f >= 1) return [0, 0, 0, 0, 0];if (f <= 0) return [1, 0, 0, 0, 0];const al = sw / (2 * Math.pow(10, Q / 20));b0 = (1 + cw) / 2;b1 = -(1 + cw);b2 = b0;a0 = 1 + al;a1 = -2 * cw;a2 = 1 - al;break;}
      case 'bandpass': {if (f <= 0 || f >= 1) return [0, 0, 0, 0, 0];if (Q <= 0) return [1, 0, 0, 0, 0];const al = sw / (2 * Q);b0 = al;b1 = 0;b2 = -al;a0 = 1 + al;a1 = -2 * cw;a2 = 1 - al;break;}
      case 'notch': {const al = sw / (2 * Math.max(1e-4, Q));b0 = 1;b1 = -2 * cw;b2 = 1;a0 = 1 + al;a1 = -2 * cw;a2 = 1 - al;break;}
      case 'allpass': {const al = sw / (2 * Math.max(1e-4, Q));b0 = 1 - al;b1 = -2 * cw;b2 = 1 + al;a0 = 1 + al;a1 = -2 * cw;a2 = 1 - al;break;}
      case 'peaking': {const al = sw / (2 * Math.max(1e-4, Q));b0 = 1 + al * A;b1 = -2 * cw;b2 = 1 - al * A;a0 = 1 + al / A;a1 = -2 * cw;a2 = 1 - al / A;break;}
      case 'lowshelf': {const al = sw / 2 * Math.SQRT2, s = 2 * Math.sqrt(A) * al;b0 = A * ((A + 1) - (A - 1) * cw + s);b1 = 2 * A * ((A - 1) - (A + 1) * cw);b2 = A * ((A + 1) - (A - 1) * cw - s);a0 = (A + 1) + (A - 1) * cw + s;a1 = -2 * ((A - 1) + (A + 1) * cw);a2 = (A + 1) + (A - 1) * cw - s;break;}
      case 'highshelf': {const al = sw / 2 * Math.SQRT2, s = 2 * Math.sqrt(A) * al;b0 = A * ((A + 1) + (A - 1) * cw + s);b1 = -2 * A * ((A - 1) + (A + 1) * cw);b2 = A * ((A + 1) + (A - 1) * cw - s);a0 = (A + 1) - (A - 1) * cw + s;a1 = 2 * ((A - 1) - (A + 1) * cw);a2 = (A + 1) - (A - 1) * cw - s;break;}
      default: throw new TypeError('bad filter type ' + this.type);
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  process(t, sr) {
    if (!TYPES.includes(this.type)) throw new TypeError('bad filter type ' + this.type);
    const inp = this.mixInputs(), F = this.frequency.block(t, sr), Q = this.Q.block(t, sr), G = this.gain.block(t, sr), D = this.detune.block(t, sr);
    if (!inp) {// keep ringing out (a filter's tail) only if it has state
      if (!this.st.length) return [new Float32Array(BLOCK)];
    }
    const x = inp || this.st.map(() => new Float32Array(BLOCK));
    while (this.st.length < x.length) this.st.push([0, 0, 0, 0]);
    let c = null;
    for (let j = 0; j < BLOCK; j++) {
      if (j % 8 === 0) c = this.coef(F[j] * Math.pow(2, D[j] / 1200), Q[j], G[j], sr);
      for (let ch = 0; ch < x.length; ch++) {
        const s = this.st[ch], xi = x[ch][j], y = c[0] * xi + c[1] * s[0] + c[2] * s[1] - c[3] * s[2] - c[4] * s[3];
        s[1] = s[0];s[0] = xi;s[3] = s[2];s[2] = Math.abs(y) < 1e-30 ? 0 : y;x[ch][j] = y;
      }
    }
    return x;
  }
}

class Source extends Node {
  constructor(ctx) {super(ctx);this.startT = null;this.stopT = Infinity;this.ended = false;this.onended = null;}
  start(when = 0, offset = 0, dur) {if (this.startT !== null) throw new Error('InvalidStateError: start twice');this.check(when);this.startT = Math.max(when, 0);this.offset = offset || 0;if (dur !== undefined) this.stopT = this.startT + dur;this.ctx.sources.add(this);}
  stop(when = 0) {if (this.startT === null) throw new Error('InvalidStateError: stop before start');this.check(when);this.stopT = Math.max(when, 0);}
  check(v) {if (!Number.isFinite(v)) throw new TypeError('non-finite time');}
  fireEnded() {if (this.ended) return;this.ended = true;this.ctx.sources.delete(this);for (const f of this.endedFns || []) f({target: this});if (this.onended) this.onended({target: this});}
}

function blep(t, dt) {
  if (t < dt) {t /= dt;return t + t - t * t - 1;}
  if (t > 1 - dt) {t = (t - 1) / dt;return t * t + t + t + 1;}
  return 0;
}
class Osc extends Node {
  constructor(ctx) {super(ctx);this.type = 'sine';this.frequency = new Param(ctx, 440, -ctx.sampleRate / 2, ctx.sampleRate / 2);this.detune = new Param(ctx, 0);this.ph = 0;this.startT = null;this.stopT = Infinity;this.ended = false;this.onended = null;this.tri = 0;}
  setPeriodicWave(w) {this.type = 'custom';this.wave = w;}
  process(t, sr) {
    const o = new Float32Array(BLOCK), F = this.frequency.block(t, sr), D = this.detune.block(t, sr);
    for (let j = 0; j < BLOCK; j++) {
      const tt = t + j / sr;if (tt < this.startT || tt >= this.stopT) continue;
      const f = F[j] * (D[j] ? Math.pow(2, D[j] / 1200) : 1), dt = Math.min(.5, Math.abs(f) / sr), p = this.ph;let v;
      switch (this.type) {
        case 'sine': v = Math.sin(2 * Math.PI * p);break;
        case 'sawtooth': v = 2 * ((p + .5) % 1) - 1 - blep((p + .5) % 1, dt);break;
        case 'square': v = (p < .5 ? 1 : -1) + blep(p, dt) - blep((p + .5) % 1, dt);break;
        case 'triangle': v = p < .25 ? 4 * p : p < .75 ? 2 - 4 * p : 4 * p - 4;break;
        case 'custom': {const tb = this.wave.table, x = p * tb.length, i = Math.floor(x), fr = x - i;v = tb[i % tb.length] * (1 - fr) + tb[(i + 1) % tb.length] * fr;break;}
        default: throw new TypeError('bad oscillator type ' + this.type);
      }
      o[j] = v;this.ph = (p + f / sr) % 1;if (this.ph < 0) this.ph += 1;
    }
    return [o];
  }
}
for (const k of ['start', 'stop', 'check', 'fireEnded']) Osc.prototype[k] = Source.prototype[k];

class BufSrc extends Node {
  constructor(ctx) {super(ctx);this.buffer = null;this.loop = false;this.loopStart = 0;this.loopEnd = 0;this.playbackRate = new Param(ctx, 1);this.detune = new Param(ctx, 0);this.pos = null;this.startT = null;this.stopT = Infinity;this.ended = false;this.onended = null;this.playbackRate.automationRate = this.detune.automationRate = 'k-rate';}
  process(t, sr) {
    const b = this.buffer, chs = b ? b.numberOfChannels : 1, out = [];for (let c = 0; c < chs; c++) out.push(new Float32Array(BLOCK));
    if (!b) return out;
    const R = this.playbackRate.block(t, sr)[0] * Math.pow(2, this.detune.block(t, sr)[0] / 1200) * b.sampleRate / sr, len = b.length;
    let ls = 0, le = len;if (this.loop && (this.loopStart || this.loopEnd)) {ls = Math.max(0, Math.min(len, this.loopStart * b.sampleRate));le = this.loopEnd > 0 ? Math.max(ls + 1, Math.min(len, this.loopEnd * b.sampleRate)) : len;}
    for (let j = 0; j < BLOCK; j++) {
      const tt = t + j / sr;if (tt < this.startT || tt >= this.stopT || this.done) continue;
      if (this.pos === null) this.pos = this.offset * b.sampleRate;
      let p = this.pos;
      if (this.loop) {while (p >= le) p -= le - ls;} else if (p >= len) {this.done = true;this.stopT = Math.min(this.stopT, tt);continue;}
      const i = Math.floor(p), fr = p - i;
      for (let c = 0; c < chs; c++) {const d = b.ch[c];const a = d[i] || 0, n = (this.loop && i + 1 >= le) ? d[Math.floor(ls)] : (d[i + 1] || 0);out[c][j] = a + (n - a) * fr;}
      this.pos = p + R;
    }
    return out;
  }
}
for (const k of ['start', 'stop', 'check', 'fireEnded']) BufSrc.prototype[k] = Source.prototype[k];

class Panner extends Node {
  constructor(ctx) {super(ctx, 2);this.pan = new Param(ctx, 0, -1, 1);}
  process(t, sr) {
    const inp = this.mixInputs(), P = this.pan.block(t, sr), L = new Float32Array(BLOCK), R = new Float32Array(BLOCK);if (!inp) return [L, R];
    for (let j = 0; j < BLOCK; j++) {
      const p = P[j];
      if (inp.length === 1) {const x = (p + 1) / 2, v = inp[0][j];L[j] = v * Math.cos(x * Math.PI / 2);R[j] = v * Math.sin(x * Math.PI / 2);}
      else {const l = inp[0][j], r = inp[1][j];if (p <= 0) {const x = p + 1;L[j] = l + r * Math.cos(x * Math.PI / 2);R[j] = r * Math.sin(x * Math.PI / 2);} else {L[j] = l * Math.cos(p * Math.PI / 2);R[j] = r + l * Math.sin(p * Math.PI / 2);}}
    }
    return [L, R];
  }
}

class Shaper extends Node {
  constructor(ctx) {super(ctx);this.curve = null;this.oversample = 'none';}
  process() {
    const inp = this.mixInputs();if (!inp) return [new Float32Array(BLOCK)];const c = this.curve;if (!c) return inp;const n = c.length;
    for (const x of inp) for (let j = 0; j < BLOCK; j++) {const v = (n - 1) / 2 * (x[j] + 1);if (v <= 0) x[j] = c[0];else if (v >= n - 1) x[j] = c[n - 1];else {const k = Math.floor(v), f = v - k;x[j] = (1 - f) * c[k] + f * c[k + 1];}}
    return inp;
  }
}

// Radix-2 FFT (in place) for the convolver.
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {let bit = n >> 1;for (; j & bit; bit >>= 1) j ^= bit;j ^= bit;if (i < j) {[re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]];}}
  for (let len = 2; len <= n; len <<= 1) {
    const a = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {let cr = 1, ci = 0;for (let k = 0; k < len / 2; k++) {const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;re[i + k + len / 2] = re[i + k] - ar;im[i + k + len / 2] = im[i + k] - ai;re[i + k] += ar;im[i + k] += ai;const nr = cr * wr - ci * wi;ci = cr * wi + ci * wr;cr = nr;}}
  }
  if (inv) for (let i = 0; i < n; i++) {re[i] /= n;im[i] /= n;}
}
class Convolver extends Node {
  constructor(ctx) {super(ctx, 2);this._buffer = null;this.normalize = true;}
  set buffer(b) {
    this._buffer = b;if (!b) return;const N = 2 * BLOCK;
    let pw = 0;for (const d of b.ch) for (const v of d) pw += v * v;pw = Math.sqrt(pw / (b.numberOfChannels * b.length));
    let scale = 1;if (this.normalize) {scale = 1 / Math.max(pw, .000125) * .00125 * 44100 / b.sampleRate;}
    // Partitions of the impulse response, each one block, in the frequency domain.
    this.parts = b.ch.map(d => {const P = [];for (let k = 0; k * BLOCK < d.length; k++) {const re = new Float64Array(N), im = new Float64Array(N);for (let j = 0; j < BLOCK && k * BLOCK + j < d.length; j++) re[j] = d[k * BLOCK + j] * scale;fft(re, im, false);P.push([re, im]);}return P;});
    this.hist = [];this.tail = this.parts.map(() => new Float64Array(BLOCK));this.silentBlocks = 0;
  }
  get buffer() {return this._buffer;}
  process() {
    const inp = this.mixInputs(), N = 2 * BLOCK, L = new Float32Array(BLOCK), R = new Float32Array(BLOCK);if (!this.parts) return [L, R];
    let x = inp ? (inp.length === 1 ? inp[0] : inp[0].map((v, j) => (v + inp[1][j]) / 2)) : null;
    const loud = x && x.some(v => v !== 0);
    if (!loud) {this.silentBlocks++;if (this.silentBlocks > this.parts[0].length + 2) return [L, R];}else this.silentBlocks = 0;
    const re = new Float64Array(N), im = new Float64Array(N);if (x) for (let j = 0; j < BLOCK; j++) re[j] = x[j];fft(re, im, false);
    this.hist.unshift([re, im]);if (this.hist.length > this.parts[0].length) this.hist.pop();
    const outs = [L, R];
    for (let c = 0; c < 2; c++) {
      const P = this.parts[Math.min(c, this.parts.length - 1)], ar = new Float64Array(N), ai = new Float64Array(N);
      for (let k = 0; k < this.hist.length; k++) {const [hr, hi] = this.hist[k], [pr, pi] = P[k];for (let j = 0; j < N; j++) {ar[j] += hr[j] * pr[j] - hi[j] * pi[j];ai[j] += hr[j] * pi[j] + hi[j] * pr[j];}}
      fft(ar, ai, true);const tl = this.tail[Math.min(c, this.tail.length - 1)];
      for (let j = 0; j < BLOCK; j++) outs[c][j] = ar[j] + (c < this.tail.length ? tl[j] : 0);
      if (c < this.tail.length) for (let j = 0; j < BLOCK; j++) tl[j] = ar[BLOCK + j];
    }
    return outs;
  }
}

class Compressor extends Node {
  constructor(ctx) {super(ctx);const p = (v, a, b) => new Param(ctx, v, a, b);this.threshold = p(-24, -100, 0);this.knee = p(30, 0, 40);this.ratio = p(12, 1, 20);this.attack = p(.003, 0, 1);this.release = p(.25, 0, 1);this.env = 1;this.reduction = 0;}
  curve(xDb, T, K, R) {if (xDb < T - K / 2) return xDb;if (xDb > T + K / 2 || K === 0) return xDb <= T ? xDb : T + (xDb - T) / R;const d = xDb - T + K / 2;return xDb + (1 / R - 1) * d * d / (2 * K);}
  process(t, sr) {
    const inp = this.mixInputs(), T = this.threshold.block(t, sr)[0], K = this.knee.block(t, sr)[0], R = this.ratio.block(t, sr)[0], at = this.attack.block(t, sr)[0], rl = this.release.block(t, sr)[0];
    if (!inp) return [new Float32Array(BLOCK)];
    const makeup = Math.pow(1 / Math.pow(10, this.curve(0, T, K, R) / 20), .6), ka = Math.exp(-1 / Math.max(1, at * sr)), kr = Math.exp(-1 / Math.max(1, rl * sr));
    for (let j = 0; j < BLOCK; j++) {
      let pk = 0;for (const c of inp) pk = Math.max(pk, Math.abs(c[j]));
      const xDb = 20 * Math.log10(Math.max(1e-9, pk)), want = Math.pow(10, (this.curve(xDb, T, K, R) - xDb) / 20);
      this.env = want < this.env ? want + (this.env - want) * ka : want + (this.env - want) * kr;
      for (const c of inp) c[j] *= this.env * makeup;
    }
    this.reduction = 20 * Math.log10(this.env);return inp;
  }
}

class Dest extends Node {
  constructor(ctx) {super(ctx, 2);this.channelCount = 2;this.maxChannelCount = 2;}
  process() {const inp = this.mixInputs();if (!inp) return [new Float32Array(BLOCK), new Float32Array(BLOCK)];return inp.length === 1 ? [inp[0], Float32Array.from(inp[0])] : inp;}
}

class AudioBuf {
  constructor(ch, len, sr) {if (!(len > 0)) throw new Error('NotSupportedError: buffer length');this.numberOfChannels = ch;this.length = len;this.sampleRate = sr;this.duration = len / sr;this.ch = [];for (let c = 0; c < ch; c++) this.ch.push(new Float32Array(len));}
  getChannelData(c) {return this.ch[c];}
}

class Context {
  constructor(sampleRate = 48000) {this.sampleRate = sampleRate;this.currentTime = 0;this.state = 'running';this.nodes = new Set();this.sources = new Set();this.made = 0;this.work = 0;this.blockId = 0;this.blockT = 0;this.destination = new Dest(this);this.listeners = {};this.onstatechange = null;}
  createGain() {return new Gain(this);} createBiquadFilter() {return new Biquad(this);} createOscillator() {return new Osc(this);}
  createBufferSource() {return new BufSrc(this);} createStereoPanner() {return new Panner(this);} createWaveShaper() {return new Shaper(this);}
  createConvolver() {return new Convolver(this);} createDynamicsCompressor() {return new Compressor(this);}
  createBuffer(c, l, sr) {return new AudioBuf(c, l, sr);}
  createPeriodicWave(real, imag, o = {}) {
    const n = 2048, table = new Float32Array(n);
    for (let i = 0; i < n; i++) {let v = 0;for (let k = 1; k < Math.max(real.length, imag.length); k++) v += (real[k] || 0) * Math.cos(2 * Math.PI * k * i / n) + (imag[k] || 0) * Math.sin(2 * Math.PI * k * i / n);table[i] = v;}
    if (!o.disableNormalization) {let m = 0;for (const v of table) m = Math.max(m, Math.abs(v));if (m > 0) for (let i = 0; i < n; i++) table[i] /= m;}
    return {table};
  }
  resume() {this.state = 'running';return Promise.resolve();} suspend() {this.state = 'suspended';return Promise.resolve();} close() {this.state = 'closed';return Promise.resolve();}
  addEventListener(e, f) {(this.listeners[e] ||= []).push(f);}
}

// An OfflineAudioContext on this renderer (issue #333): the music's pieces (game-music.js renderBars) and whole tunes can be
// rendered in Node, for the level rule of a tune's start and for the join of two pieces. new Offline(channels, frames, rate).
class Offline extends Context {
  constructor(ch, len, sampleRate) {super(sampleRate);this.length = len;}
  startRendering() {
    const n = Math.ceil(this.length / BLOCK), sr = this.sampleRate, L = new Float32Array(n * BLOCK), R = new Float32Array(n * BLOCK);
    for (let b = 0; b < n; b++) {
      this.blockId++;this.blockT = this.currentTime;this.work = 0;
      const o = this.destination.pull();L.set(o[0], b * BLOCK);R.set(o[1], b * BLOCK);
      this.currentTime += BLOCK / sr;
      for (const src of [...this.sources]) if (src.stopT <= this.currentTime) src.fireEnded();
    }
    const buf = new AudioBuf(2, this.length, sr);buf.ch[0].set(L.subarray(0, this.length));buf.ch[1].set(R.subarray(0, this.length));
    return Promise.resolve(buf);
  }
}

// The whole sandbox: a context plus window / document / timers on the render clock.
function sim({sampleRate = 48000, seed = 1} = {}) {
  const ctx = new Context(sampleRate);
  let s = seed >>> 0 || 1;const rnd = () => {s ^= s << 13;s >>>= 0;s ^= s >> 17;s ^= s << 5;s >>>= 0;return s / 4294967296;};
  const timers = [];let tid = 0;
  const saved = {Math_random: Math.random, setInterval: globalThis.setInterval, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval, window: globalThis.window, document: globalThis.document, performance: globalThis.performance, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator')};
  const nowMs = () => ctx.currentTime * 1000;
  Math.random = rnd;
  globalThis.setInterval = (f, ms = 0) => {const id = ++tid;timers.push({id, f, at: nowMs() + Math.max(1, ms), every: Math.max(1, ms)});return id;};
  globalThis.setTimeout = (f, ms = 0) => {const id = ++tid;timers.push({id, f, at: nowMs() + Math.max(0, ms), every: 0});return id;};
  globalThis.clearTimeout = globalThis.clearInterval = id => {const k = timers.findIndex(x => x.id === id);if (k >= 0) timers.splice(k, 1);};
  const win = {AudioContext: function () {return ctx;}, addEventListener() {}, removeEventListener() {}};
  globalThis.window = win;globalThis.document = {hidden: false, addEventListener() {}};
  Object.defineProperty(globalThis, 'performance', {value: {now: nowMs}, configurable: true, writable: true});
  Object.defineProperty(globalThis, 'navigator', {value: {mediaDevices: null}, configurable: true, writable: true});
  const out = [[], []];let peakNodes = 0, nodeBlocks = 0;
  // Render `seconds`; everyFrame(t) is called every `frame` s (the game's frame loop).
  function run(seconds, everyFrame, frame = 1 / 30) {
    const end = ctx.currentTime + seconds;let nextFrame = ctx.currentTime;
    while (ctx.currentTime < end - 1e-9) {
      while (everyFrame && nextFrame <= ctx.currentTime + 1e-9) {everyFrame(ctx.currentTime);nextFrame += frame;}
      for (;;) {timers.sort((a, b) => a.at - b.at);const x = timers[0];if (!x || x.at > nowMs()) break;if (x.every) x.at += x.every;else timers.shift();x.f();}
      ctx.blockId++;ctx.blockT = ctx.currentTime;ctx.work = 0;
      const b = ctx.destination.pull();out[0].push(b[0]);out[1].push(b[1]);
      nodeBlocks += ctx.work;peakNodes = Math.max(peakNodes, ctx.work);
      ctx.currentTime += BLOCK / sampleRate;
      for (const src of [...ctx.sources]) if (src.stopT <= ctx.currentTime) src.fireEnded();
    }
  }
  function samples() {const n = out[0].length * BLOCK, L = new Float32Array(n), R = new Float32Array(n);out[0].forEach((b, i) => L.set(b, i * BLOCK));out[1].forEach((b, i) => R.set(b, i * BLOCK));return [L, R];}
  function restore() {
    Math.random = saved.Math_random;globalThis.setInterval = saved.setInterval;globalThis.setTimeout = saved.setTimeout;globalThis.clearTimeout = saved.clearTimeout;globalThis.clearInterval = saved.clearInterval;
    globalThis.window = saved.window;globalThis.document = saved.document;Object.defineProperty(globalThis, 'performance', {value: saved.performance, configurable: true, writable: true});
    if (saved.navigator) Object.defineProperty(globalThis, 'navigator', saved.navigator);else delete globalThis.navigator;
  }
  // Load: work = node-blocks processed (a node pulled in one 128-sample block); live = sources still playing.
  const stats = () => ({nodeBlocks, peakNodes, secs: ctx.currentTime, perBlock: nodeBlocks / Math.max(1, ctx.blockId), liveSources: ctx.sources.size, made: ctx.made});
  return {ctx, window: win, run, samples, stats, restore, timers};
}

// Numbers for a rendered sound: peak, RMS (dBFS), clipped samples, DC offset, click at the start / end (share of the peak), NaN.
function measure([L, R], sr = 48000) {
  let pk = 0, ss = 0, clip = 0, dc = 0, nan = 0, n = L.length;
  for (const d of [L, R]) for (let i = 0; i < n; i++) {const v = d[i];if (!Number.isFinite(v)) {nan++;continue;}const a = Math.abs(v);if (a > pk) pk = a;ss += v * v;if (a >= .999) clip++;dc += v;}
  // Length: from the first to the last sample within 60 dB of the peak.
  const th = Math.max(1e-6, pk * .001);
  let last = 0;for (let i = n - 1; i >= 0; i--) if (Math.abs(L[i]) > th || Math.abs(R[i]) > th) {last = i;break;}
  let first = -1;for (let i = 0; i < n; i++) if (Math.abs(L[i]) > th || Math.abs(R[i]) > th) {first = i;break;}
  // A click: the sound is already loud in its first 0.5 ms (a step from silence), or still loud in its last 0.5 ms (cut off).
  // Both as a share of the peak: a 2 ms attack gives about 0.25, a sound cut off at full level gives 1.
  const w = Math.max(1, Math.round(sr * .0005)), most = (a, b) => {let m = 0;for (const d of [L, R]) for (let i = Math.max(0, a); i < Math.min(n, b); i++) m = Math.max(m, Math.abs(d[i]));return m;};
  const startJump = first < 0 || !pk ? 0 : most(first, first + w) / pk, endJump = first < 0 || !pk ? 0 : most(last - w, last + 1) / pk;
  const db = v => v > 0 ? 20 * Math.log10(v) : -Infinity;
  return {peak: pk, peakDb: db(pk), rmsDb: db(Math.sqrt(ss / (2 * n))), clipped: clip, dc: dc / (2 * n), nan, length: (last - Math.max(0, first)) / sr, startJump, endJump, onset: first / sr};
}

function wav(path, chans, sr = 48000) {
  const fs = require('fs'), n = chans[0].length, c = chans.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0);b.writeUInt32LE(36 + n * c * 2, 4);b.write('WAVEfmt ', 8);b.writeUInt32LE(16, 16);b.writeUInt16LE(1, 20);b.writeUInt16LE(c, 22);b.writeUInt32LE(sr, 24);b.writeUInt32LE(sr * c * 2, 28);b.writeUInt16LE(c * 2, 32);b.writeUInt16LE(16, 34);b.write('data', 36);b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) {const v = Math.max(-1, Math.min(1, chans[k][i] || 0));b.writeInt16LE(Math.round(v * 32767), 44 + (i * c + k) * 2);}
  fs.writeFileSync(path, b);
}

module.exports = {sim, measure, wav, BLOCK, Offline, Context};

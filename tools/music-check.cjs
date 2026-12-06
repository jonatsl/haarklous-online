// Music check without ears (issue #325): every tune's notes against simple rules a musician would accept, and the voices
// (oscillators and noise sources) sounding at once, counted with a fake audio context that runs the real synth kit.
//   node tools/music-check.cjs [--json out.json] [--sections]
//   node tools/music-check.cjs --levels [whole]   how every tune starts (issue #333): the level of each of its first 16 s
//                                                 against its usual level; "whole" measures the usual levels again (minutes)
// It prints one line per tune (the old tunes, marked *, are the reference for "sounds fine") and then what it found:
//   outKey(chord)  notes outside the key, and how many of them are tones of the bar's chord (a deliberate chromatic note)
//   clash/strong   pairs of notes a semitone apart sounding together on a strong beat, of so many strong beats
//   bass1          bars where the bass plays a chord tone on beat one, of the bars where it plays on beat one
//   melody         lowest-highest melody note (midi) and the range in semitones; step = share of melody moves of a tone or
//                  less, leap = the largest jump, bars = different melody bars / bars with melody
//   voices         sound sources (oscillators, noise) alive at once: the thickest bar, the mean of the bars' peaks
// For the old tunes the chord of a bar is guessed from the notes held on beat one, so their bass and key columns are rough.
// tests/music-tracks.test.cjs runs the same checks on the new tunes.
const path = require('path');
require(path.join(__dirname, '..', 'game-music.js'));
const MT = require(path.join(__dirname, '..', 'music-tracks.js'));
const M = globalThis.GameMusic;
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const pc = m => ((m % 12) + 12) % 12;
const sc = s => s.split(' ').map(n => ({C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11})[n]);
// The old tunes: their key, strong beats, melody and bass voices (the reference for "sounds fine").
const OLD = {
  main: {key: 'D major', scale: sc('D E F# G A B C#'), strong: [0, 2], melody: ['bell'], bass: ['bass']},
  discgolf: {key: 'G major', scale: sc('G A B C D E F#'), strong: [0, 2], melody: ['whistle'], bass: ['bass']},
  petanque: {key: 'A minor', scale: sc('A B C D E F G'), strong: [0], melody: ['accordion'], bass: ['bass']},
  mission: {key: 'D minor', scale: sc('D E F G A Bb C'), strong: [0, 2], melody: ['strings'], bass: ['drone']},
  minigolf: {key: 'F major', scale: sc('F G A Bb C D E'), strong: [0, 2], melody: ['whistle'], bass: ['bass']},
  prophunt: {key: 'E minor', scale: sc('E F# G A B C D'), strong: [0, 2], melody: ['whistle', 'pluck'], bass: ['bass']},
  lp1: {key: 'F major', scale: sc('F G A Bb C D E'), strong: [0, 2], melody: ['bell'], bass: ['bass']},
  lp2: {key: 'D minor', scale: sc('D E F G A Bb C'), strong: [0, 2], melody: ['whistle'], bass: ['bass']},
  lp3: {key: 'A minor', scale: sc('A B C D E F G'), strong: [0, 2], melody: ['bell'], bass: ['bass']},
  lp4: {key: 'G major', scale: sc('G A B C D E F#'), strong: [0], melody: ['whistle'], bass: ['bass']}};
const DRUMS = new Set(['kick', 'brush', 'hat', 'shaker', 'clap', 'crackle', 'kick808', 'snare', 'ride', 'jingle', 'drizzle', 'tom']);
function mulberry32(a) {return function () {a |= 0;a = a + 0x6D2B79F5 | 0;let t = Math.imul(a ^ a >>> 15, 1 | a);t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;return ((t ^ t >>> 14) >>> 0) / 4294967296;};}

// ---- 1. The notes: a kit that writes down every call. ----
function record(name) {
  const def = M.trackDef(name), beat = 60 / def.bpm, barLen = beat * def.beats, ev = [];let bar = 0;
  const kit = new Proxy({}, {get: (_, voice) => (...a) => {
    if (DRUMS.has(voice)) {ev.push({voice, t: a[1], bar, drum: true});return;}
    ev.push({voice, t: a[1], m: a[2], dur: a[3], vel: a[4], bar});
  }});
  const bus = {dry: {}, wet: {}};
  for (bar = 0; bar < def.bars; bar++) def.render(kit, bus, bar, bar * barLen, beat, mulberry32(bar * 977 + name.length * 31 + 13));
  return {def, beat, barLen, ev};
}
function check(name) {
  const {def, beat, barLen, ev} = record(name), meta = def.meta || OLD[name];
  const notes = ev.filter(e => !e.drum), bad = [];
  const isMel = e => meta.melody.includes(e.voice) && e.vel >= (meta.melodyVel || .4) * (meta.gain || 1) && e.m >= (meta.melodyLow || 0), isBass = e => meta.bass.includes(e.voice) && e.m < (meta.bassBelow || 128);
  // The chord of a bar: the tune's own (new tunes), or the notes of the other voices on its first beat (old tunes).
  const chordPcs = bar => {
    if (meta.chord) {const [r, v] = meta.chord(bar);return new Set([pc(r), ...v.map(pc)]);}
    const t0 = bar * barLen;return new Set(notes.filter(e => !isMel(e) && !isBass(e) && e.t <= t0 + .03 && e.t + e.dur > t0 + .03).map(e => pc(e.m)));
  };
  const scale = new Set(meta.scale);
  let out = 0, outChord = 0;const outList = {};
  for (const e of notes) if (!scale.has(pc(e.m))) {out++;const ch = chordPcs(e.bar);if (ch.has(pc(e.m))) outChord++;else outList[`${e.voice} ${NAMES[pc(e.m)]} bar ${e.bar}`] = 1;}
  // Semitone clashes on strong beats (two notes exactly a semitone apart sounding at once).
  let clashes = 0, strongPoints = 0, ninths = 0;const clashList = [], ninthList = [];
  for (let bar = 0; bar < def.bars; bar++) for (const sb of meta.strong) {
    const T = bar * barLen + (meta.lilt ? meta.lilt(sb) : sb) * beat + .01;strongPoints++;
    const on = notes.filter(e => e.t <= T && (e.t + e.dur > T + .3 || e.t > T - .04)).map(e => [e.m, e.voice]);// (held through the beat or struck on it; not a tail that ends on it)
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) {
      const d = Math.abs(on[a][0] - on[b][0]);
      if (d === 1) {clashes++;if (clashList.length < 40) clashList.push(`bar ${bar} beat ${sb}: ${on[a][1]} ${on[a][0]} / ${on[b][1]} ${on[b][0]}`);}
      // A minor ninth (an octave and a semitone, or two octaves and one) between a melody note and another voice: the "avoid note".
      else if (d % 12 === 1 && (meta.melody.includes(on[a][1]) || meta.melody.includes(on[b][1])) && on[a][1] !== on[b][1]) {ninths++;if (ninthList.length < 12) ninthList.push(`bar ${bar} beat ${sb}: ${on[a][1]} ${on[a][0]} / ${on[b][1]} ${on[b][0]}`);}
    }
  }
  // Bass on a chord tone on beat one.
  let bassOne = 0, bassOk = 0;const bassBad = [];
  for (let bar = 0; bar < def.bars; bar++) {
    const t0 = bar * barLen, b = notes.filter(e => isBass(e) && Math.abs(e.t - t0) < .03);if (!b.length) continue;
    const ch = chordPcs(bar);if (!ch.size) continue;bassOne++;if (b.every(e => ch.has(pc(e.m)))) bassOk++;else if (bassBad.length < 5) bassBad.push(`bar ${bar}: ${b.map(e => NAMES[pc(e.m)]).join(',')} on {${[...ch].map(p => NAMES[p]).join(' ')}}`);
  }
  const mel = notes.filter(isMel).map(e => e.m), lo = Math.min(...mel), hi = Math.max(...mel);
  // The melody as one line (the loudest melody note at each moment): how it moves, and how many different bars it has.
  const byT = new Map();for (const e of notes.filter(isMel)) {const k = Math.round(e.t * 1000), o = byT.get(k);if (!o || e.vel > o.vel) byT.set(k, e);}
  const lineM = [...byT.values()].sort((a, b) => a.t - b.t);let steps = 0, moves = 0, maxLeap = 0, bigLeaps = 0;
  for (let i = 1; i < lineM.length; i++) {if (lineM[i].bar - lineM[i - 1].bar > 1) continue;const d = Math.abs(lineM[i].m - lineM[i - 1].m);moves++;if (d <= 2) steps++;if (d > 7) bigLeaps++;if (d > maxLeap) maxLeap = d;}
  const barSig = new Map();for (const e of lineM) {const k = e.bar;barSig.set(k, (barSig.get(k) || '') + `${Math.round((e.t - e.bar * barLen) / beat * 100)}:${e.m}:${Math.round(e.dur / beat * 100)} `);}
  const melodyBars = barSig.size, melodyDistinct = new Set(barSig.values()).size;
  // The melody's note on beat one: a tone of the bar's chord?
  let melOne = 0, melOneOk = 0;const melOneBad = [];
  for (const e of lineM) {if (Math.abs(e.t - e.bar * barLen) > .03) continue;const ch = chordPcs(e.bar);if (!ch.size) continue;melOne++;if (ch.has(pc(e.m))) melOneOk++;else if (melOneBad.length < 8) melOneBad.push(`bar ${e.bar}: ${NAMES[pc(e.m)]} on {${[...ch].map(q => NAMES[q]).join(' ')}}`);}
  // Notes per bar in each section (a build and a rest show as different numbers).
  const perSection = [];if (meta.sections) {let b0 = 0;for (const [sn, len] of meta.sections) {const n = ev.filter(e => e.bar >= b0 && e.bar < b0 + len).length;perSection.push(`${sn} ${len}×${Math.round(n / len)}`);b0 += len;}}
  const secSum = meta.sections ? meta.sections.reduce((a, s) => a + s[1], 0) : def.bars;
  // Notes and times well formed.
  for (const e of notes) if (!(Number.isFinite(e.m) && e.m >= 24 && e.m <= 108 && e.dur > 0 && Number.isFinite(e.t))) bad.push(e);
  return {name, title: def.title, key: meta.key, bpm: def.bpm, beats: def.beats, bars: def.bars, seconds: +(def.bars * barLen).toFixed(1), notes: notes.length,
    outOfKey: out, outOfKeyChordTones: outChord, outOfKeyOther: Object.keys(outList).slice(0, 6), strongClashes: clashes, strongPoints, clashList, minorNinths: ninths, ninthList,
    bassBeatOne: `${bassOk}/${bassOne}`, bassOk, bassOne, bassBad, melodyRange: mel.length ? `${lo}-${hi} (${hi - lo})` : '-', melodyLow: lo, melodyHigh: hi, melodySteps: moves ? +(steps / moves).toFixed(2) : 0, melodyMaxLeap: maxLeap, melodyBigLeaps: moves ? +(bigLeaps / moves).toFixed(2) : 0,
    melodyBars, melodyDistinct, melodyOnChord: `${melOneOk}/${melOne}`, melOne, melOneOk, melOneBad, perSection, sectionsSum: secSum, malformed: bad.length};
}

// ---- 2. Voices at once: the real kit on a fake offline context that writes down every source's start and stop. ----
function fakeAudio() {
  const log = [];let nodes = 0;
  const param = v => ({value: v, automationRate: 'a-rate', setValueAtTime() {return this;}, linearRampToValueAtTime() {return this;}, exponentialRampToValueAtTime() {return this;}, setTargetAtTime() {return this;}, cancelScheduledValues() {return this;}});
  const node = extra => {nodes++;return Object.assign({connect: d => d, disconnect() {}}, extra);};
  const src = kind => {const s = node({kind, t0: null, t1: Infinity, loop: false, start(t) {this.t0 = t;log.push(this);}, stop(t) {this.t1 = t;}, frequency: param(440), detune: param(0), type: 'sine', buffer: null, addEventListener() {}});return s;};
  class Ctx {
    constructor(ch, len, sr) {this.sampleRate = sr || 44100;this.length = len;this.currentTime = 0;this.destination = node({});}
    createBuffer(ch, len) {return {getChannelData: () => new Float32Array(len), length: len};}
    createGain() {return node({gain: param(1)});}
    createOscillator() {return src('osc');}
    createBufferSource() {return src('noise');}
    createBiquadFilter() {return node({frequency: param(350), Q: param(1), gain: param(0), type: 'lowpass'});}
    createConvolver() {return node({buffer: null});}
    createDynamicsCompressor() {return node({threshold: param(-24), ratio: param(12), attack: param(.003), release: param(.25), knee: param(30)});}
    startRendering() {return Promise.resolve({log, nodes: () => nodes});}
  }
  return {Ctx, log, nodes: () => nodes};
}
async function voices(name) {
  const def = M.trackDef(name), barLen = 60 / def.bpm * def.beats, secs = def.bars * barLen + .05;
  const F = fakeAudio();globalThis.OfflineAudioContext = F.Ctx;
  await M.renderOffline(name, secs, 8000);
  // The sweep: concurrent sources, max per bar (one point every 10 ms).
  const evs = [];for (const s of F.log) {if (s.t0 === null) continue;const end = s.loop ? s.t1 : Math.min(s.t1, s.t0 + (s.kind === 'noise' ? 2 : Infinity));evs.push([s.t0, 1, s.kind], [end, -1, s.kind]);}
  evs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const perBar = new Array(def.bars).fill(0), perBarOsc = new Array(def.bars).fill(0);let cur = 0, osc = 0;
  for (const [t, d, k] of evs) {cur += d;if (k === 'osc') osc += d;const bar = Math.floor((t - .05) / barLen);if (bar >= 0 && bar < def.bars && d > 0) {perBar[bar] = Math.max(perBar[bar], cur);perBarOsc[bar] = Math.max(perBarOsc[bar], osc);}}
  // Settled loop: count the first bars again with the tails of the last bars (render a second time from the end).
  const max = Math.max(...perBar), at = perBar.indexOf(max), mean = perBar.reduce((a, b) => a + b, 0) / perBar.length;
  return {voicesMax: max, thickestBar: at, voicesMean: +mean.toFixed(1), oscMax: Math.max(...perBarOsc), sourcesPerMinute: Math.round(F.log.length / (secs / 60)), nodesPerMinute: Math.round(F.nodes() / (secs / 60))};
}

// ---- 3. How a tune starts (issue #333): the level of each of its first seconds. ----
// The tunes had written quiet starts: 10-15 dB under their usual level for 4 to 16 s, heard at every tune change as "the
// music is gone". The rule: no later than START_S after its start a tune is within START_DB of its usual level (a short
// pick-up is fine, a long thin intro is not). Measured with the small Node renderer (tests/fixtures/offline-audio.cjs: the
// real kit, the real notes; dry, mono, 8 kHz so it is fast). USUAL: each open-world tune's level over its whole length,
// measured the same way (`--levels whole` prints them again: do that after changing a tune's mix).
const START_S = 3, START_DB = 6, LEVEL_RATE = 8000;
const USUAL = {main: -21.1, morning: -21.1, nightdrive: -20.8, rain: -21.3, winter: -21.1, summer: -21, jazzhop: -20.9, funk: -20.9, folk: -21.6, night: -21.3, chip: -20.9};
const OPEN = () => ['main', ...MT.NAMES];
const dB = e => 10 * Math.log10(e + 1e-12);
// `n` bars from bar0 as one mono signal, with `tail` seconds after them for what rings on.
async function renderMono(name, bar0, n, sr = LEVEL_RATE, tail = 0) {
  const {Offline} = require(path.join(__dirname, '..', 'tests', 'fixtures', 'offline-audio.cjs'));
  const def = M.trackDef(name), beat = 60 / def.bpm, barLen = beat * def.beats, c = new Offline(2, Math.ceil((.02 + n * barLen + tail) * sr), sr), kit = M.makeKit(c);
  const dry = c.createGain(), wet = c.createGain();dry.connect(c.destination);
  for (let i = 0; i < n; i++) {const bar = (bar0 + i) % def.bars;def.render(kit, {dry, wet}, bar, .02 + i * barLen, beat, M.barSeed(name, bar));}
  const b = await c.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), m = new Float64Array(L.length);
  for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) / 2;
  return m;
}
const perSecond = (m, secs, sr) => {const out = [];for (let s = 0; s < secs; s++) {let e = 0;const i0 = Math.round((s + .02) * sr), i1 = Math.min(m.length, Math.round((s + 1.02) * sr));for (let i = i0; i < i1; i++) e += m[i] * m[i];out.push(+dB(e / Math.max(1, i1 - i0)).toFixed(1));}return out;};
// The level (dB) of each of a tune's first `secs` seconds.
async function levels(name, secs = 8, sr = LEVEL_RATE) {
  const def = M.trackDef(name), barLen = 60 / def.bpm * def.beats;
  return perSecond(await renderMono(name, 0, Math.ceil(secs / barLen), sr), secs, sr);
}
// The tune's level over its whole length (four bars at a time, each over the last one's tail), dB.
async function usualLevel(name, sr = LEVEL_RATE) {
  const def = M.trackDef(name), barLen = 60 / def.bpm * def.beats, len = def.bars * barLen, sum = new Float64Array(Math.ceil((len + 8) * sr));
  for (let b = 0; b < def.bars; b += 4) {const m = await renderMono(name, b, Math.min(4, def.bars - b), sr, 6), o = Math.round(b * barLen * sr);for (let i = 0; i < m.length && o + i < sum.length; i++) sum[o + i] += m[i];}
  const all = perSecond(sum, Math.floor(len), sr);let e = 0;for (const v of all) e += Math.pow(10, v / 10);
  return +dB(e / all.length).toFixed(1);
}
// -> {ok, worst: the lowest second from START_S on, at: which second, usual}
function startRule(lv, usual) {
  let worst = Infinity, at = -1;for (let s = START_S; s < lv.length; s++) if (lv[s] < worst) {worst = lv[s];at = s;}
  return {ok: worst >= usual - START_DB, worst, at, usual};
}

const names = () => [...Object.keys(OLD), ...MT.NAMES];
module.exports = {OLD, check, voices, record, names, levels, usualLevel, startRule, renderMono, USUAL, OPEN, START_S, START_DB, LEVEL_RATE};

if (require.main === module && process.argv.includes('--levels')) (async () => {
  const whole = process.argv.includes('whole'), fresh = {};
  console.log(`name         usual  the first 16 seconds (dB)${' '.repeat(42)} from ${START_S} s on`);
  for (const n of OPEN()) {
    const u = whole ? (fresh[n] = await usualLevel(n)) : USUAL[n], lv = await levels(n, 16), r = startRule(lv, u);
    console.log(`${n.padEnd(11)} ${u.toFixed(1).padStart(6)}  ${lv.map(v => v.toFixed(0).padStart(4)).join('')}   lowest ${r.worst.toFixed(1)} at ${r.at} s: ${r.ok ? 'fine' : `MORE THAN ${START_DB} dB UNDER`}`);
  }
  if (whole) console.log('const USUAL = ' + JSON.stringify(fresh).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': ') + ';');
})();
else if (require.main === module) (async () => {
  const rows = [];
  for (const n of names()) {const c = check(n), v = await voices(n);rows.push({...c, ...v, old: !!OLD[n]});}
  const out = process.argv.indexOf('--json');if (out > 0) require('fs').writeFileSync(process.argv[out + 1], JSON.stringify(rows, null, 1));
  console.log('name        key              bpm  bars    sec notes outKey(chord) clash/strong   bass1 melody       step leap  bars    voices(bar) mean  src/min');
  for (const r of rows) console.log(`${(r.old ? '*' : ' ') + r.name.padEnd(10)} ${r.key.padEnd(16)} ${String(r.bpm).padStart(3)} ${String(r.bars).padStart(4)} ${String(r.seconds).padStart(6)} ${String(r.notes).padStart(5)} ${String(r.outOfKey).padStart(4)}(${String(r.outOfKeyChordTones).padEnd(2)})   ${String(r.strongClashes).padStart(5)}/${String(r.strongPoints).padEnd(4)} ${r.bassBeatOne.padStart(7)} ${r.melodyRange.padEnd(11)} ${String(r.melodySteps).padStart(5)} ${String(r.melodyMaxLeap).padStart(4)} ${(r.melodyDistinct + '/' + r.melodyBars).padStart(6)} ${String(r.voicesMax).padStart(7)}(${String(r.thickestBar).padEnd(2)}) ${String(r.voicesMean).padStart(5)} ${String(r.sourcesPerMinute).padStart(6)}`);
  if (process.argv.includes('--sections')) for (const r of rows) if (r.perSection.length) console.log(`${r.name}: notes per bar by section: ${r.perSection.join(' · ')}`);
  if (process.argv.includes('--melody')) for (const r of rows) console.log(`${r.name}: melody on a chord tone on beat one ${r.melodyOnChord}${r.old ? '' : ' · not: ' + r.melOneBad.join(', ')} · minor ninths against the melody on strong beats: ${r.minorNinths}${r.ninthList.length ? ' (' + r.ninthList.slice(0, 6).join(', ') + ')' : ''}`);
  for (const r of rows) {if (r.outOfKeyOther.length || r.clashList.length || r.bassBad.length || r.malformed || r.sectionsSum !== r.bars) console.log(`
${r.name}: other out-of-key ${JSON.stringify(r.outOfKeyOther)} clashes ${JSON.stringify(r.clashList.slice(0, 6))}${r.clashList.length > 6 ? ' …' : ''} bass ${JSON.stringify(r.bassBad)} malformed ${r.malformed} sections ${r.sectionsSum}/${r.bars}`);}
})();

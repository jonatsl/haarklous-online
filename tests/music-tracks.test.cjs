// The open-world soundtracks (issue #325, music-tracks.js): every tune's data is well formed and passes the music check
// (tools/music-check.cjs: the notes against rules a musician would accept, and the voices sounding at once).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../tools/music-check.cjs');
const MT = require('../music-tracks.js');
const M = globalThis.GameMusic;

test('ten new open-world tunes are added to the music, each with a title, an artist and a style of its own', () => {
  assert.ok(MT.NAMES.length >= 8, 'at least eight new tunes');
  const titles = new Set(), artists = new Set(), styles = new Set(), keys = new Set(), tempos = new Set();
  for (const n of MT.NAMES) {
    const i = M.tracks[n], d = M.trackDef(n);
    assert.ok(i && d, `${n} is in GameMusic.tracks`);
    assert.equal(i.open, true, `${n} is an open-world tune`);
    assert.equal(i.record, false);
    for (const f of ['title', 'artist', 'style']) assert.ok(typeof i[f] === 'string' && i[f].length > 2, `${n} has a ${f}`);
    titles.add(i.title);artists.add(i.artist);styles.add(i.style);keys.add(d.meta.key);tempos.add(`${i.bpm}/${i.beats}`);
  }
  assert.equal(titles.size, MT.NAMES.length, 'no title twice');
  assert.equal(artists.size, MT.NAMES.length, 'no artist twice');
  assert.equal(styles.size, MT.NAMES.length, 'no style twice');
  assert.equal(keys.size, MT.NAMES.length, 'every tune in its own key');
  assert.equal(tempos.size, MT.NAMES.length, 'every tune at its own tempo');
  // The old open-world tune is still there, and the hook does not replace a tune.
  assert.equal(M.tracks.main.title, 'Torshov Evening');
  assert.equal(M.addTrack('main', M.trackDef('morning')), false);
  assert.equal(M.addTrack('x', {title: 'x'}), false, 'a tune needs render, bars, bpm and beats');
});

test('each tune is 2 to 3 minutes, its sections add up to the loop, and every note is well formed', () => {
  for (const n of MT.NAMES) {
    const r = C.check(n), d = M.trackDef(n);
    assert.ok(r.seconds >= 120 && r.seconds <= 180, `${n}: ${r.seconds} s is between 2 and 3 minutes`);
    assert.equal(r.sectionsSum, r.bars, `${n}: the sections add up to ${r.bars} bars`);
    assert.ok(d.meta.sections.length >= 5, `${n}: an intro, A and B parts, an ending`);
    assert.ok(d.meta.sections.some(s => /^A/.test(s[0])) && d.meta.sections.some(s => /^B/.test(s[0])), `${n}: an A and a B part`);
    assert.equal(r.malformed, 0, `${n}: every note has a pitch from C1 to C8, a length and a time`);
    assert.ok(r.notes > 150, `${n}: it has notes (${r.notes})`);
    // The same bar gives the same notes every time (the random bits are seeded per bar), so the loop is the same loop.
    const a = C.record(n).ev, b = C.record(n).ev;
    assert.deepEqual(a.map(e => [e.voice, e.t, e.m]), b.map(e => [e.voice, e.t, e.m]), `${n}: rendering twice gives the same notes`);
    // Nothing is scheduled before its bar starts, and nothing starts after the bar's end (a bar owns its notes).
    const barLen = 60 / d.bpm * d.beats;
    for (const e of a) assert.ok(e.t >= e.bar * barLen - 1e-6 && e.t < (e.bar + 1) * barLen + .12, `${n}: a ${e.voice} note of bar ${e.bar} starts inside the bar`);
  }
});

test('the notes pass the music check: in the key or a chord tone, no clash on a strong beat, the bass on the chord, a singable tune', () => {
  for (const n of MT.NAMES) {
    const r = C.check(n);
    assert.deepEqual(r.outOfKeyOther, [], `${n}: a note outside the key is a tone of the bar's chord (${r.outOfKey} of them, ${r.outOfKeyChordTones} chord tones)`);
    assert.equal(r.strongClashes, 0, `${n}: no two notes a semitone apart on a strong beat: ${r.clashList.slice(0, 3)}`);
    assert.equal(r.minorNinths, 0, `${n}: no minor ninth against the tune on a strong beat: ${r.ninthList.slice(0, 3)}`);
    assert.equal(r.bassOk, r.bassOne, `${n}: the bass plays a chord tone on beat one (${r.bassBeatOne}): ${r.bassBad}`);
    assert.ok(r.bassOne >= r.bars * .55, `${n}: there is a bass in most bars`);
    assert.ok(r.melodyHigh - r.melodyLow <= 19, `${n}: the tune stays within an octave and a fifth (${r.melodyRange})`);
    assert.ok(r.melodyLow >= 60 && r.melodyHigh <= 88, `${n}: the tune is in a singable place (${r.melodyRange})`);
    assert.ok(r.melodyMaxLeap <= 14, `${n}: no jump in the tune larger than a ninth (${r.melodyMaxLeap})`);
    assert.ok(r.melOneOk >= r.melOne * .75, `${n}: the tune lands on a chord tone on most first beats (${r.melodyOnChord}; the others are colour notes: a ninth, a sus4)`);
    assert.ok(r.melodyDistinct >= 11, `${n}: at least eleven different bars of tune (${r.melodyDistinct})`);
    assert.ok(r.melodyBars >= r.bars * .5, `${n}: there is a tune in at least half of the bars (${r.melodyBars} of ${r.bars})`);
  }
});

test('no tune needs many more voices at once than "Torshov Evening"', async () => {
  const main = await C.voices('main');
  for (const n of MT.NAMES) {
    const v = await C.voices(n);
    assert.ok(v.voicesMax <= main.voicesMax + 4, `${n}: thickest bar ${v.voicesMax} voices (Torshov Evening: ${main.voicesMax})`);
    assert.ok(v.voicesMean <= main.voicesMean + 2, `${n}: mean ${v.voicesMean} voices (Torshov Evening: ${main.voicesMean})`);
  }
});

test('the new instruments follow the kit\'s rule: every source they start also stops (a note ends)', async () => {
  // The fake audio context of the music check writes down every source's start and stop.
  const seen = [];
  class Ctx {
    constructor() {this.sampleRate = 8000;this.currentTime = 0;this.destination = this.node();}
    param() {return {value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}};}
    node(x) {return Object.assign({connect: d => d, disconnect() {}}, x);}
    src(kind) {const s = this.node({kind, t0: null, t1: null, loop: false, start(t) {this.t0 = t;seen.push(this);}, stop(t) {this.t1 = t;}, frequency: this.param(), detune: this.param()});return s;}
    createBuffer(ch, len) {return {getChannelData: () => new Float32Array(len), length: len};}
    createGain() {return this.node({gain: this.param()});}
    createOscillator() {return this.src('osc');}
    createBufferSource() {return this.src('noise');}
    createBiquadFilter() {return this.node({frequency: this.param(), Q: this.param(), gain: this.param()});}
    createConvolver() {return this.node({});}
    createDynamicsCompressor() {return this.node({threshold: this.param(), ratio: this.param(), attack: this.param(), release: this.param()});}
    startRendering() {return Promise.resolve();}
  }
  const keep = globalThis.OfflineAudioContext;globalThis.OfflineAudioContext = Ctx;
  try {for (const n of MT.NAMES) await M.renderOffline(n, M.tracks[n].seconds, 8000);} finally {globalThis.OfflineAudioContext = keep;}
  assert.ok(seen.length > 10000);
  for (const s of seen) assert.ok(s.t1 !== null && s.t1 > s.t0 && s.t1 - s.t0 < 30, `a ${s.kind} source that starts at ${s.t0} stops (${s.t1})`);
});

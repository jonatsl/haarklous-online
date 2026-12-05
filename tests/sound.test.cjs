// Continuous sound (issue #244): the music's clock keeps playing through a page that stands still.
const test = require('node:test');
const assert = require('node:assert');
require('../game-music.js');
const M = globalThis.GameMusic;

// Run the scheduler like the game does: a timer every 100 ms, except while the page stands still.
function simulate(stalls, ahead = M.AHEAD, barLen = 60 / 72 * 4, keepGrid = false) {
  const s = {nextT: .12, bar: 0}, played = [];let lost = 0, holes = 0, now = 0;
  const stallAt = new Map(stalls.map(([at, len]) => [Math.round(at * 10), len]));
  while (now < 120) {
    const d = M.due(s, now, barLen, 45, ahead, keepGrid);
    if (d.lost > 0) {holes++;lost += d.lost;}
    for (const [bar, t] of d.list) {assert.ok(t >= now, 'never a note in the past (it would sound late)');played.push([bar, t]);}
    now += .1;const st = stallAt.get(Math.round(now * 10));if (st) now += st;
  }
  return {played, lost, holes};
}

test('the music is on the audio clock 8 s ahead: stand-stills up to almost 8 s make no hole and no shift', () => {
  assert.ok(M.AHEAD >= 8);
  const {played, holes, lost} = simulate([[10, .5], [20, 1.5], [33, 3.5], [50, 6.2], [80, 7.85]]);
  assert.strictEqual(holes, 0);assert.strictEqual(lost, 0);
  const barLen = 60 / 72 * 4;
  for (let i = 1; i < played.length; i++) {
    assert.ok(Math.abs(played[i][1] - played[i - 1][1] - barLen) < 1e-9, 'bars follow each other exactly');
    assert.strictEqual(played[i][0], (played[i - 1][0] + 1) % 45, 'no bar is left out or played twice');
  }
});

test('the old 1.2 s look-ahead made holes in the music at stand-stills of 1.5–3.9 s (one of the causes)', () => {
  const st = [];for (let i = 0; i < 20; i++) st.push([5 + i * 5.3, 1.5 + (i % 6) * .48]);
  assert.ok(simulate(st, 1.2).holes >= 5);
  assert.strictEqual(simulate(st).holes, 0);
});

test('after a stand-still longer than the look-ahead the music goes on at once, with no burst of missed notes', () => {
  const {played, holes, lost} = simulate([[30, 12]]);
  assert.strictEqual(holes, 1);assert.ok(lost > 0 && lost < 12);
  // No two bars start closer than a bar apart (no squeezed-in catch-up).
  for (let i = 1; i < played.length; i++) assert.ok(played[i][1] - played[i - 1][1] > 60 / 72 * 4 - 1e-9);
});

test('the record player keeps its bar lines (in step with the lobby) after a stand-still', () => {
  const barLen = 2.5, {played} = simulate([[30, 14]], M.AHEAD, barLen, true);
  for (const [bar, t] of played) {const k = Math.round((t - .12) / barLen);assert.ok(Math.abs(t - .12 - k * barLen) < 1e-9);assert.strictEqual(bar, k % 45);}
});

// ---------- game-audio.js against a small fake Web Audio API ----------
function fakeAudio() {
  const log = {disconnects: 0, connects: 0, suspends: 0, resumes: 0}, timers = [], listeners = {};
  const param = () => ({value: 0, setTargetAtTime(v) {if (!Number.isFinite(v)) throw new TypeError('non-finite');}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}});
  const sources = [];
  const node = o => Object.assign(o, {connect(d) {log.connects++;return d;}, disconnect() {log.disconnects++;}, addEventListener(e, f) {if (e === 'ended') (this.ended ||= []).push(f);}});
  const src = o => {const n = node(o);n.addEventListener = function (e, f) {if (e === 'ended') (this.ended ||= []).push(f);};sources.push(n);return n;};
  class Ctx {
    constructor() {this.state = 'running';this.currentTime = 0;this.sampleRate = 8000;this.destination = {};}
    createGain() {return node({gain: param()});} createBiquadFilter() {return node({frequency: param(), Q: param(), gain: param()});}
    createDynamicsCompressor() {return node({threshold: param(), knee: param(), ratio: param(), attack: param(), release: param()});}
    createConvolver() {return node({});} createBuffer(c, l) {return {getChannelData: () => new Float32Array(l)};}
    createBufferSource() {return src({start() {}, stop() {}});} createOscillator() {return src({frequency: param(), start() {}, stop() {}});}
    createStereoPanner() {return node({pan: param()});} createWaveShaper() {return node({});}
    resume() {log.resumes++;this.state = 'running';return Promise.resolve();} suspend() {log.suspends++;this.state = 'suspended';return Promise.resolve();}
    addEventListener() {}
  }
  const md = {addEventListener(e, f) {listeners[e] = f;}};
  Object.assign(globalThis, {window: {AudioContext: Ctx, addEventListener() {}}, document: {hidden: false, addEventListener() {}}});
  Object.defineProperty(globalThis, 'navigator', {value: {mediaDevices: md}, configurable: true, writable: true});
  const st = globalThis.setTimeout, si = globalThis.setInterval;
  globalThis.setInterval = f => {timers.push(f);return 0;};globalThis.setTimeout = f => {timers.push(f);return 0;};
  delete require.cache[require.resolve('../sound-recipes.js')];require('../sound-recipes.js');// the recipes (issue #324) come before the engine, as in index.html
  delete require.cache[require.resolve('../game-audio.js')];require('../game-audio.js');
  const A = globalThis.window.GameAudio.create();A.resume();
  globalThis.setTimeout = st;globalThis.setInterval = si;
  // end(): every source made so far has ended (the browser's 'ended' event).
  const end = () => {for (const s of sources.splice(0)) for (const f of s.ended || []) f();};
  return {A, ctx: A.context, log, run: () => timers.forEach(f => f()), listeners, end};
}

test('a silent bed (fire, siren, rain, room tone) is taken off the output after 3 s and comes back when it sounds', () => {
  const {A, ctx, log, run} = fakeAudio();
  A.fire(3, 1);A.siren(1, 0);
  for (let i = 0; i < 10; i++) {ctx.currentTime += .12;run();}
  assert.strictEqual(log.disconnects, 0, 'nothing is taken off within 3 s');
  for (let i = 0; i < 40; i++) {ctx.currentTime += .12;A.fire(0, 0);A.siren(0, 0);run();}
  assert.strictEqual(log.disconnects, 5, 'room tone, kitchen hum, rain, fire and siren are off');
  const c = log.connects;A.fire(3, 1);A.siren(1, .3);
  assert.strictEqual(log.connects - c, 2, 'the fire and the siren are back at once');
});

test('a sound device that comes or goes does not stop and start the output (it made a cut)', () => {
  const {ctx, log, run, listeners} = fakeAudio();
  listeners.devicechange();run();run();
  assert.strictEqual(log.suspends, 0);assert.strictEqual(ctx.state, 'running');
});

test('a one-shot sound is taken off the output when it has ended (finished sounds made the sound fall behind)', () => {
  const {A, log, end} = fakeAudio();
  for (let i = 0; i < 20; i++) A.footstep('gravel');
  for (let i = 0; i < 10; i++) A.sfx('doorClose', {pan: .5});
  const d = log.disconnects;end();
  // A footstep is one gain; an effect from a direction a gain and a panner.
  assert.strictEqual(log.disconnects - d, 20 + 10 * 2);
});

test('the music takes each note off its bus when the note has ended, so they do not pile up', () => {
  const log = {connects: 0, disconnects: 0}, timers = [];
  const param = () => ({value: 0, automationRate: 'a-rate', setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}});
  const node = o => Object.assign(o, {connect(d) {log.connects++;return d;}, disconnect() {log.disconnects++;}});
  const ctx = {state: 'running', currentTime: 0, sampleRate: 4000, destination: {}, addEventListener() {},
    createGain: () => node({gain: param()}), createBiquadFilter: () => node({frequency: param(), Q: param(), gain: param()}),
    createOscillator: () => node({frequency: param(), start() {}, stop() {}}), createBufferSource: () => node({start() {}, stop() {}}),
    createBuffer: (c, l) => ({getChannelData: () => new Float32Array(l)}), createConvolver: () => node({}),
    createDynamicsCompressor: () => node({threshold: param(), knee: param(), ratio: param(), attack: param(), release: param()})};
  globalThis.document = {hidden: false, addEventListener() {}};
  const si = globalThis.setInterval;globalThis.setInterval = f => {timers.push(f);return 0;};
  const m = M.create();try {m.attach(ctx, node({}));} finally {globalThis.setInterval = si;}
  m.play('main');
  const at = s => {while (ctx.currentTime < s) {ctx.currentTime += .1;timers.forEach(f => f());}return m.notesPending;};
  const p30 = at(30), d30 = log.disconnects, p300 = at(300);
  assert.ok(p30 > 0, 'notes are planned ahead');
  assert.ok(log.disconnects - d30 > 500, 'ended notes are taken off');
  assert.ok(p300 < p30 * 2, `the notes waiting stay about the same (${p30} at 30 s, ${p300} at 300 s), they do not pile up`);
});

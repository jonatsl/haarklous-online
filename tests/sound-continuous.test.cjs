// Continuous sound, round 3 (issue #323): the music rendered ahead off the sound card's thread, the engine's watchdog,
// the load guard (light sound), looping sounds of other modules as beds, the source limit, the sound meter.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
require('../game-music.js');
const M = globalThis.GameMusic;

// ---------- a small fake Web Audio (values follow the last automation call at once) ----------
function fakeCtx(log, clock) {
  const param = v => ({value: v || 0, automationRate: 'a-rate', setTargetAtTime(x) {this.value = x;}, setValueAtTime(x) {this.value = x;}, linearRampToValueAtTime(x) {this.value = x;}, exponentialRampToValueAtTime(x) {this.value = x;}, cancelScheduledValues() {}});
  const node = o => Object.assign(o, {outs: [], connect(d) {log.connects++;this.outs.push(d);return d;}, disconnect(d) {log.disconnects++;this.outs = d ? this.outs.filter(x => x !== d) : [];}, addEventListener(e, f) {if (e === 'ended') (this.ended ||= []).push(f);}});
  const ctx = {state: 'running', currentTime: 0, sampleRate: 4000, destination: node({dest: true}), made: {gains: [], sources: [], conv: [], stereo: 0}, addEventListener() {},
    createGain() {const g = node({gain: param(1)});ctx.made.gains.push(g);return g;},
    createBiquadFilter: () => node({frequency: param(), Q: param(), gain: param()}),
    createOscillator() {const o = node({frequency: param(), detune: param(), start() {}, stop() {}, setPeriodicWave() {}});ctx.made.sources.push(o);return o;}, createPeriodicWave: () => ({}),
    createBufferSource() {
      // (to: what the source plays into at its start; a finished piece is taken off its lane later)
      const s = node({playbackRate: param(1), start(at, off) {if (this.buffer && this.buffer.piece) log.starts.push({at, off: off || 0, dur: this.buffer.duration, now: ctx.currentTime, src: this, to: this.outs[0]});}, stop(at) {log.stops++;this.stopped = at === undefined ? ctx.currentTime : at;}});
      ctx.made.sources.push(s);return s;
    },
    createBuffer(c, l) {const ch = [];if (c === 2) ctx.made.stereo++;return {getChannelData: i => ch[i] || (ch[i] = new Float32Array(l)), duration: l / ctx.sampleRate, length: l, numberOfChannels: c, piece: c === 2};}, createConvolver() {const c = node({conv: true});ctx.made.conv.push(c);return c;},
    createStereoPanner: () => node({pan: param()}), createWaveShaper: () => node({}),
    createDynamicsCompressor: () => node({comp: true, threshold: param(), knee: param(), ratio: param(), attack: param(), release: param()}),
    resume() {log.resumes++;if (!log.refuse) ctx.state = 'running';return Promise.resolve();},
    suspend() {log.suspends++;ctx.state = 'suspended';return Promise.resolve();},
    setSinkId(id) {log.sinks.push(id);return Promise.resolve();},
    playbackStats: {underrunEvents: 0, underrunDuration: 0, totalDuration: 0}};
  return ctx;
}
const newLog = () => ({connects: 0, disconnects: 0, starts: [], stops: 0, resumes: 0, suspends: 0, sinks: [], refuse: false});
const flush = async () => {for (let i = 0; i < 6; i++) await null;};
// performance.now() is the tests' own clock while a test runs.
function fakeClock(t) {
  const clock = {ms: 1000}, real = performance.now;
  performance.now = () => clock.ms;
  t.after(() => {performance.now = real;});
  return clock;
}

// ---------- the music, rendered ahead ----------
// The game's music engine on a fake context; a fake OfflineAudioContext whose render is ready `delay` seconds later.
function musicRig(t, {delay = .3, keepBytes} = {}) {
  const log = newLog(), clock = fakeClock(t), ctx = fakeCtx(log, clock), timers = [], jobs = [];
  const rig = {log, ctx, clock, delay, fail: null, offline: 0, inFlightMax: 0};
  class Offline {
    constructor(ch, len, rate) {
      if (rig.fail === 'throw') throw new Error('no offline rendering');
      rig.offline++;const c = fakeCtx(newLog(), clock);c.sampleRate = rate;
      c.startRendering = () => {const job = {dur: len / rate, at: ctx.currentTime + rig.delay};jobs.push(job);rig.inFlightMax = Math.max(rig.inFlightMax, jobs.length);return new Promise((res, rej) => {job.res = res;job.rej = rej;});};
      return c;
    }
  }
  const old = {doc: globalThis.document, off: globalThis.OfflineAudioContext, si: globalThis.setInterval};
  globalThis.document = {hidden: false, addEventListener() {}};globalThis.OfflineAudioContext = Offline;
  t.after(() => {globalThis.document = old.doc;globalThis.OfflineAudioContext = old.off;});
  globalThis.setInterval = f => {timers.push(f);return 0;};
  // (timeouts of the engine run at the next step of the test's clock)
  const later = [], st = globalThis.setTimeout;globalThis.setTimeout = f => {later.push(f);return 0;};t.after(() => {globalThis.setTimeout = st;});
  const m = M.create(keepBytes ? {keepBytes} : undefined), dest = fakeCtx(newLog()).createGain();
  try {m.attach(ctx, dest);} finally {globalThis.setInterval = old.si;}
  // Time goes on in steps of 0.1 s: renders that are ready answer, then the engine's timer runs.
  rig.to = async s => {
    while (ctx.currentTime < s - 1e-9) {
      ctx.currentTime += .1;clock.ms += 100;
      for (const j of jobs.splice(0)) {
        if (rig.fail === 'never' || j.at > ctx.currentTime) jobs.push(j);
        else if (rig.fail === 'reject') j.rej(new Error('render failed'));
        else {const n = Math.round(j.dur * ctx.sampleRate), ch = [new Float32Array(n).fill(.25), new Float32Array(n).fill(-.5)];j.res({duration: j.dur, piece: true, length: n, numberOfChannels: 2, getChannelData: i => ch[i]});}
      }
      await flush();for (const f of later.splice(0)) f();timers.forEach(f => f());await flush();
    }
  };
  // The page stands still: the sound card plays on, no timer runs, no render answers.
  rig.stall = s => {ctx.currentTime += s;clock.ms += s * 1000;};
  rig.master = () => ctx.made.gains.find(g => g.outs.some(o => o.comp));
  rig.laneDry = () => ctx.made.gains.filter(g => g.outs.includes(rig.master()) && !ctx.made.conv.some(c => c.outs.includes(g)));
  return Object.assign(rig, {m});
}
const barLen = name => 60 / M.tracks[name].bpm * M.tracks[name].beats;
// The seconds of bars in a piece (its length without the lead-in and the ringing tail).
const barsS = p => p.dur - .02 - M.TAIL_S;

test('the music is rendered ahead in pieces off the sound thread: every piece starts on the bar line where the last one ended', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(180);
  const s = r.log.starts;
  assert.ok(s.length > 20, `pieces were played (${s.length})`);
  assert.equal(r.m.rendering, true);assert.equal(r.m.stats.live, 0);assert.equal(r.m.stats.skips, 0, 'no piece was late');
  assert.equal(r.inFlightMax, 1, 'one render at a time');
  for (let i = 0; i < s.length; i++) {
    assert.ok(s[i].at >= s[i].now, 'never a piece in the past');assert.equal(s[i].off, 0);
    if (i) assert.ok(Math.abs(s[i].at - s[i - 1].at - barsS(s[i - 1])) < 1e-3, `piece ${i} starts where piece ${i - 1}'s bars end`);
    const n = barsS(s[i]) / barLen('main');assert.ok(Math.abs(n - Math.round(n)) < 1e-3, 'a piece is whole bars');
    if (i >= 3) assert.ok(s[i].at - s[i].now > M.AHEAD + 3, `piece ${i} is on the clock well ahead (${(s[i].at - s[i].now).toFixed(1)} s)`);
  }
  assert.ok(Math.abs(barsS(s[0]) - M.pieceBars(barLen('main'), false) * barLen('main')) < 1e-3, 'the first piece is a whole piece from the first bar (it can be made ahead, and it is kept)');
  assert.ok(s[0].at < 1, 'the track starts within a second');
  // Played pieces are taken off their lane; no live notes are made (nothing for the sound thread to synthesise).
  assert.ok(r.m.piecesPending <= 5, `pieces on the clock stay few (${r.m.piecesPending})`);
  assert.equal(r.m.notesPending, 0, 'no note is synthesised on the live context');
  assert.equal(r.m.stats.pieces + r.m.stats.kept, s.length, 'every piece played was rendered ahead or came from memory');
});

test('a page that stands still for up to 11 s makes no hole in the rendered music', async t => {
  const r = musicRig(t);r.m.play('main');
  for (const [at, len] of [[20, .5], [30, 3.5], [50, 7.85], [80, 11], [120, 9]]) {await r.to(at);r.stall(len);}
  await r.to(170);
  assert.equal(r.m.stats.skips, 0);assert.equal(r.m.stats.lostS, 0);
  const s = r.log.starts;for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].at - s[i - 1].at - barsS(s[i - 1])) < 1e-3);
});

test('after a longer stand-still the music goes on at once: a counted hole, never two bars over each other', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(40);r.stall(45);await r.to(140);
  assert.equal(r.m.stats.skips, 1);assert.ok(r.m.stats.lostS > 10 && r.m.stats.lostS < 45, `lost ${r.m.stats.lostS.toFixed(1)} s`);
  const s = r.log.starts;let late = 0;
  for (let i = 1; i < s.length; i++) {
    assert.ok(s[i].at >= s[i].now);
    assert.ok(s[i].at - s[i - 1].at > barsS(s[i - 1]) - 1e-3, 'no piece starts before the bars of the one before have ended');
    if (s[i].at - s[i - 1].at > barsS(s[i - 1]) + 1e-3) {late++;assert.ok(s[i].at - s[i].now < .2, 'the late piece starts the moment it is ready');}
  }
  assert.equal(late, 1);
});

// (Issue #333. Before, a late piece was a silence: this PC had more than three holes in two minutes.)
test('a PC that renders slower than the music plays: the bar before a late piece is played once more, softer; no silence, nothing piles up', async t => {
  const r = musicRig(t, {delay: 9});r.m.play('main');await r.to(120);
  const s = r.log.starts, pieces = s.filter(p => !p.off), again = s.filter(p => p.off), bl = barLen('main');
  assert.equal(r.m.stats.live, 0);
  assert.ok(again.length > 3, `bars played again: ${again.length}`);assert.equal(r.m.stats.bridges, again.length);
  assert.ok(Math.abs(r.m.stats.bridgeS - again.length * bl) < 1e-6);
  assert.equal(r.m.stats.skips, 0, 'no silence');assert.equal(r.m.stats.lostS, 0);
  for (let i = 1; i < pieces.length; i++) assert.ok(pieces[i].at - pieces[i - 1].at > barsS(pieces[i - 1]) - 1e-3, 'no piece starts before the bars of the one before have ended');
  // every bar that is played again: on the bar line where the bars before it end, the last bar of that piece, softer
  for (const b of again) {
    const p = pieces.filter(q => q.at < b.at).pop(), k = (b.at - p.at - barsS(p)) / bl;
    assert.ok(k > -1e-3 && Math.abs(k - Math.round(k)) < 1e-3, 'on a bar line, after the piece');assert.equal(b.src.buffer, p.src.buffer);
    assert.ok(Math.abs(b.off - (barsS(p) - bl)) < 1e-3, 'the last bar of that piece');
    const g = b.to.gain.value;assert.ok(g <= M.BRIDGE_K + 1e-9 && g > .1, `softer (${g})`);
  }
  // and the piece that was late starts where the last repeated bar ends
  for (const b of again) {const next = s[s.indexOf(b) + 1];if (next) assert.ok(Math.abs(next.at - b.at - bl) < 1e-3);}
});

test('one piece that is late (the PC turned slow for some seconds): one bar again, then the music goes on; the lane stays true', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(40);
  const n0 = r.offline;r.delay = 21;while (r.offline === n0) await r.to(r.ctx.currentTime + .1);r.delay = .3;
  await r.to(r.ctx.currentTime + 45);
  assert.equal(r.m.stats.bridges, 1);assert.equal(r.m.stats.skips, 0);assert.equal(r.m.stats.lostS, 0);assert.equal(r.m.stats.live, 0);
  const s = r.log.starts, b = s.find(p => p.off), i = s.indexOf(b), bl = barLen('main');
  assert.ok(Math.abs(b.at - s[i - 1].at - barsS(s[i - 1])) < 1e-3, 'the bar again starts where the bars before it end');
  assert.ok(Math.abs(s[i + 1].at - b.at - bl) < 1e-3, 'the late piece one bar later');assert.equal(s[i + 1].off, 0);
  for (let j = i + 2; j < s.length; j++) assert.ok(Math.abs(s[j].at - s[j - 1].at - barsS(s[j - 1])) < 1e-3, 'and the pieces after it follow');
  // the lane's time has moved by that bar (the playlist works out the tune's end from it)
  const L = r.m.laneInfo('main'), d = (L.nextT - b.at - .02) / bl;assert.ok(d > 1 && Math.abs(d - Math.round(d)) < 1e-3, 'its bar lines are whole bars after the bar that was played again');
  assert.equal(b.to.gain.value, M.BRIDGE_K);
});

test('a first piece that took long to render (a busy PC, the game loading) waits for the next, but 2.5 s at most: the track does not start and stop', async t => {
  const r = musicRig(t, {delay: 3});r.m.play('main');await r.to(60);
  const s = r.log.starts;
  // the first piece is ready at 3 s, the second would be at 6 s: the first starts when its wait is over
  assert.ok(s[0].at > 3 + M.HOLD_MAX_S && s[0].at < 3 + M.HOLD_MAX_S + .4, `the track starts ${s[0].at.toFixed(2)} s in`);
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].at - s[i - 1].at - barsS(s[i - 1])) < 1e-3, 'and every piece follows the one before');
  assert.equal(r.m.stats.skips, 0, 'no hole');assert.equal(r.m.stats.bridges, 0);
  // A first piece with enough music in it that was made fast starts at once.
  const q = musicRig(t, {delay: .3});q.m.play('main');await q.to(5);
  assert.ok(q.log.starts[0].at < .5);
});

test('a tune starts when enough of it is ready: a short first piece (a tune that goes on one bar before a grid line) waits for the piece after it', async t => {
  const r = musicRig(t, {delay: .3});r.m.seek('main', 1);r.m.play('main');await r.to(8);
  const s = r.log.starts;
  assert.ok(Math.abs(barsS(s[0]) - barLen('main')) < 1e-3, 'one bar, to the grid line');
  assert.equal(s[0].now, s[1].now, 'both go on the clock together');assert.ok(s[0].at < 1.2, `soon (${s[0].at.toFixed(2)} s)`);
  assert.ok(Math.abs(s[1].at - s[0].at - barsS(s[0])) < 1e-3);assert.equal(r.m.stats.skips, 0);
});

test('pieces made ahead: a tune the playlist expects next starts at once from memory, also when the PC has turned slow', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(20);
  assert.equal(r.m.prepare('nothing'), false);
  assert.equal(r.m.prepare('mission', 0, 2), true);assert.equal(r.m.preparing, 2);
  await r.to(30);
  assert.equal(r.m.stats.prepared, 2);assert.equal(r.m.preparing, 0);assert.equal(r.inFlightMax, 1, 'made in quiet moments: never beside another render');
  assert.equal(r.m.stats.skips, 0);assert.equal(r.m.stats.bridges, 0);
  const made = r.offline;r.m.prepare('mission', 0, 2);assert.equal(r.m.preparing, 0, 'what is there is not made again');
  // the PC turns slow (a render takes 12 s now) and the playlist changes the tune
  r.delay = 12;const n0 = r.log.starts.length, t0 = r.ctx.currentTime, kept0 = r.m.stats.kept;r.m.play('mission');await r.to(t0 + .5);
  const s = r.log.starts.slice(n0);
  assert.ok(s.length >= 2 && s[0].at - t0 < .3, 'it starts at once');assert.equal(r.m.stats.kept - kept0, 2, 'both pieces from memory');
  assert.ok(Math.abs(s[1].at - s[0].at - barsS(s[0])) < 1e-3);assert.ok(barsS(s[0]) + barsS(s[1]) > 12, 'with 14 s on the clock');
  assert.equal(r.offline, made + 1, 'only the third piece is being made');
  r.delay = .3;await r.to(t0 + 30);assert.equal(r.m.stats.skips, 0, 'and no hole after it');
});

test('a tune that starts while its first piece is being made ahead waits for that piece: nothing is made twice', async t => {
  const r = musicRig(t, {delay: 1});
  assert.equal(r.m.prepare('mission', 0, 2, true), true);await r.to(.5);assert.equal(r.offline, 1, 'urgent: made at once');
  r.m.play('mission');await r.to(.9);assert.equal(r.offline, 1, 'no second render of the same bars');
  await r.to(4);
  const s = r.log.starts;assert.ok(s[0].at > 1 && s[0].at < 1.4, `it starts when that piece is ready (${s[0].at.toFixed(2)} s)`);
  assert.equal(r.m.stats.prepared, 1);assert.equal(r.m.stats.kept, 1);assert.equal(r.m.stats.skips, 0);
});

test('a tune that waits in the middle (the other deck plays) has its next pieces made ahead from where it stands', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(33);r.m.play('mission');
  assert.equal(r.m.prepare('main', null), false, 'not while it still sounds');assert.equal(r.m.prepare('mission', null), false);
  await r.to(38);
  const L = r.m.laneInfo('main'), grid = M.pieceBars(barLen('main'), false);assert.equal(L.active, false);assert.equal(L.bar % grid, 1, 'it stands between two grid lines');
  assert.equal(r.m.prepare('main', null, 2), true);await r.to(47);
  assert.ok(r.m.stats.prepared >= 1, 'the piece to the next grid line was made');assert.equal(r.m.preparing, 0);
  r.delay = 12;const n0 = r.log.starts.length, t0 = r.ctx.currentTime, kept0 = r.m.stats.kept;r.m.play('main');await r.to(t0 + .5);
  const s = r.log.starts.slice(n0);
  assert.ok(s.length >= 2 && s[0].at - t0 < .3, 'it goes on at once');assert.ok(r.m.stats.kept - kept0 >= 2, 'from memory');
  assert.ok(Math.abs(barsS(s[0]) - barLen('main')) < 1e-3, 'with the bar to the grid line, then a whole piece');
  assert.ok(Math.abs(s[1].at - s[0].at - barsS(s[0])) < 1e-3);
});

for (const how of ['throw', 'reject', 'never']) test(`rendering ahead that does not work (${how}) falls back to notes synthesised live, from the same bar`, async t => {
  const r = musicRig(t);r.fail = how;r.m.play('main');await r.to(how === 'never' ? 40 : 12);
  assert.equal(r.m.stats.live, 1);assert.equal(r.m.rendering, false);
  assert.equal(r.log.starts.length, 0);assert.ok(r.m.notesPending > 0, 'live notes are on the clock');
  assert.ok(r.m.stats.bars >= 3, 'bars are scheduled the old way');
  if (how === 'throw') assert.equal(r.m.stats.skips, 0, 'the first bar is on time');else assert.ok(r.m.stats.skips <= 1);
});

test('the hall of a finished piece is given back at once (a convolver with its hall holds about 45 MB until the browser cleans up)', async () => {
  const made = [];
  class Offline {constructor(ch, len, rate) {const c = fakeCtx(newLog(), {ms: 0});c.verbs = [];const cc = c.createConvolver;c.createConvolver = () => {const v = cc.call(c);c.verbs.push(v);return v;};
    c.startRendering = () => {c.hallWhileRendering = c.verbs.map(v => v.buffer);return c.fail ? Promise.reject(new Error('no')) : Promise.resolve({duration: len / rate});};made.push(c);return c;}}
  const def = dur => ({bpm: 120, beats: 4, bars: 8, render(k, bus, bar, t) {k.pad(bus, t, 60, dur, .5, 700);}}), hall = {hall: true};
  await M.renderBars('hall-a', def(1), 0, 2, 1000, hall, .3, Offline);
  assert.equal(made.length, 1);assert.equal(made[0].verbs.length, 1);assert.equal(made[0].hallWhileRendering[0], hall, 'the piece is rendered through the hall');
  assert.equal(made[0].verbs[0].buffer, null, 'and the hall is let go when the piece is done');
  // a piece that is built again for a longer tail lets the first one's hall go too
  made.length = 0;await M.renderBars('hall-b', def(9), 0, 2, 1000, hall, .3, Offline);
  assert.equal(made.length, 2);assert.equal(made[0].verbs[0].buffer, null);assert.equal(made[1].verbs[0].buffer, null);
  // and so does a piece that fails
  made.length = 0;const OfflineBad = class extends Offline {constructor(...a) {const c = super(...a);c.fail = true;return c;}};
  await assert.rejects(M.renderBars('hall-a', def(1), 0, 2, 1000, hall, .3, OfflineBad));assert.equal(made[0].verbs[0].buffer, null);
});

test('no note is cut off by its piece: a piece whose notes ring longer than the tail is made again with a tail that fits', async () => {
  const made = [];
  class Offline {constructor(ch, len, rate) {const c = fakeCtx(newLog(), {ms: 0});c.len = len / rate;c.startRendering = () => {c.rendered = true;return Promise.resolve({duration: c.len});};made.push(c);return c;}}
  const def = dur => ({bpm: 120, beats: 4, bars: 8, render(k, bus, bar, t) {if (bar === 1) k.pad(bus, t, 60, dur, .5, 700);}});
  // bars of 2 s; a pad of 3 s in the last bar of the piece: the usual tail is enough
  await M.renderBars('short-notes', def(3), 0, 2, 1000, null, 0, Offline);
  assert.equal(made.length, 1);assert.ok(Math.abs(made[0].len - (.02 + 4 + M.TAIL_S)) < .01);
  // a pad of 9 s: it would be cut at 5 s. The piece is built again, longer; only the second one is rendered.
  made.length = 0;await M.renderBars('long-notes', def(9), 0, 2, 1000, null, 0, Offline);
  assert.equal(made.length, 2);assert.equal(!!made[0].rendered, false);assert.equal(made[1].rendered, true);
  assert.ok(made[1].len >= .02 + 2 + 9 + 1 - .01, `the piece (${made[1].len} s) holds the note (it starts at 2 s and is 9 s long) and a second of echo`);
  assert.ok(made[1].len <= .02 + 4 + M.TAIL_MAX_S + .01);
  // the track's next piece gets that tail at once
  made.length = 0;await M.renderBars('long-notes', def(9), 0, 2, 1000, null, 0, Offline);assert.equal(made.length, 1);assert.equal(made[0].rendered, true);
});

test('the playlist can jump to a bar (seek): the piece that sounds ends, the pieces only waiting are let go, the new bar comes next', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(30);
  const n0 = r.log.starts.length, now = r.ctx.currentTime;
  assert.ok(r.m.laneInfo('main').nextT - now > M.AHEAD, 'the lane is well ahead');
  r.m.seek('main', 40);
  const L = r.m.laneInfo('main');assert.equal(L.bar, 40);
  assert.ok(L.nextT > now && L.nextT - now <= 7.5, `the new bar comes within one piece (${(L.nextT - now).toFixed(1)} s)`);
  await r.to(34);
  const s = r.log.starts.slice(n0);assert.ok(s.length >= 1, 'the new bars were rendered at once');
  assert.ok(Math.abs(s[0].at + .02 - L.nextT) < 1e-3, 'bar 40 starts on the bar line where the sounding piece ends');
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].at - s[i - 1].at - barsS(s[i - 1])) < 1e-3, 'and the pieces after it follow on their bar lines');
  // the lane's bar and time stay true (the playlist works out the tune's end from them)
  const put = s.reduce((a, p) => a + Math.round(barsS(p) / barLen('main')), 0), L2 = r.m.laneInfo('main');
  assert.equal(L2.bar, (40 + put) % M.tracks.main.bars);assert.ok(Math.abs(L2.nextT - (L.nextT + put * barLen('main'))) < 1e-3);
  assert.equal(r.m.stats.skips, 0);assert.equal(r.m.stats.live, 0);
});

test('while the browser has not started the sound yet, the first pieces are made already: the music is there the moment it starts', async t => {
  const r = musicRig(t, {delay: 0});r.ctx.state = 'suspended';r.m.play('main');
  // the sound's clock stands still; the page's timers and the renders go on
  const t0 = r.ctx.currentTime;for (let i = 0; i < 30; i++) {await r.to(r.ctx.currentTime + .1);r.ctx.currentTime = t0;}
  assert.ok(r.log.starts.length >= 2, `pieces are on the clock (${r.log.starts.length})`);
  assert.ok(r.log.starts[0].at - t0 < .5, 'the first one right at the time of the clock');
  assert.ok(r.m.laneInfo('main').nextT - t0 <= M.AHEAD + 4 + 2 * 7.5, 'and not more than the usual look-ahead (12 s and two pieces)');
  assert.equal(r.m.stats.skips, 0);
});

test('a track that fades out lets its pieces go, and comes back at the bar after the one that sounded', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(30);
  const stops = r.log.stops;r.m.play('mission');await r.to(34);
  assert.ok(r.log.stops > stops, 'the faded-out track\'s pieces are stopped');
  const mine = r.log.starts.filter(p => p.src.stopped !== undefined);
  assert.ok(mine.length >= 1);for (const p of mine) assert.equal(p.src.outs.length, 0, 'and taken off the lane');
  // It was let go 2.6 s after the change (the fade), at 32.7 s; the bar sounding then, and the one after it:
  const sounding = Math.floor((32.7 - r.log.starts[0].at - .02) / barLen('main'));
  const grid = M.pieceBars(barLen('main'), false), want = sounding + 1, n = grid - want % grid;
  r.m.play('main');const bar = r.m.position().bar - n;// (the first piece, to the next grid line, is asked for at once)
  assert.equal(bar, want, 'it goes on with the bar after the one that sounded');
  await r.to(36);
  const first = r.log.starts.filter(p => p.now > 34)[0];
  assert.ok(first && Math.abs(barsS(first) - n * barLen('main')) < 1e-3, 'the track starts again with a piece to the next grid line');
});

test('the record player stays on its bar lines: a piece that is ready late starts inside itself', async t => {
  const r = musicRig(t, {delay: .4});
  const name = M.records[0], bl = barLen(name);
  assert.ok(r.m.recordPlay(name, 0));await r.to(3);
  const s = r.log.starts;assert.ok(s.length >= 1);
  // The first piece was asked for at t = 0 for a start at t = 0 and was ready 0.4 s late: it starts at once, 0.4 s into the piece.
  assert.ok(s[0].off > .3 && s[0].off < .7, `starts ${s[0].off.toFixed(2)} s into the piece`);
  assert.ok(Math.abs(s[0].at - s[0].off - (0 - .02)) < 1e-6, 'so its bars are where they would have been');
  await r.to(40);
  for (let i = 1; i < s.length; i++) {const k = (s[i].at + .02 - s[i].off) / bl;assert.ok(Math.abs(k - Math.round(k)) < 1e-3, 'every piece is on a bar line');}
  r.m.recordStop(.1);assert.equal(r.m.record, null);
});

test('the music\'s own watch puts back a master level or a lane that was left at 0', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(10);
  const master = r.master(), want = master.gain.value;assert.ok(want > 0);
  master.gain.value = 0;await r.to(15);
  assert.ok(Math.abs(master.gain.value - want) < 1e-6, 'the master level is back');assert.equal(r.m.stats.fixes, 1);
  // (issue #333) over 30 ms, not in one step: a step is a click
  const calls = [], p = master.gain;for (const k of ['setValueAtTime', 'linearRampToValueAtTime']) {const f = p[k];p[k] = function (v, at) {calls.push([k, v, at]);return f.apply(this, arguments);};}
  p.value = 0;await r.to(18);
  assert.deepEqual(calls.map(c => c[0]), ['setValueAtTime', 'linearRampToValueAtTime']);assert.equal(calls[0][1], 0, 'from where it is');
  assert.ok(Math.abs(calls[1][1] - want) < 1e-6);assert.ok(Math.abs(calls[1][2] - calls[0][2] - .03) < 1e-9, 'a ramp of 30 ms');assert.equal(r.m.stats.fixes, 2);
  r.m.stats.fixes = 1;
  // A duck (a record or the TV is heard) is a level set on purpose: it stays.
  r.m.duck(.2);await r.to(22);assert.ok(Math.abs(master.gain.value - want * .2) < 1e-6);assert.equal(r.m.stats.fixes, 1);
  r.m.duck(1);await r.to(24);
  const lane = r.laneDry()[0];assert.equal(lane.gain.value, 1);lane.gain.value = 0;await r.to(30);
  assert.equal(lane.gain.value, 1, 'the lane is faded in again');assert.equal(r.m.stats.fixes, 2);
});

test('a duck nobody asks for any more is let go after 20 s: the soundtrack cannot stay turned down', async t => {
  const r = musicRig(t);r.m.play('main');await r.to(5);
  const master = r.master(), want = master.gain.value;
  // The flat says it every frame while its record is heard: the duck stays.
  for (let s = 5; s < 40; s += .5) {r.m.duck(.1);await r.to(s + .5);}
  assert.ok(Math.abs(master.gain.value - want * .1) < 1e-6);assert.equal(r.m.stats.fixes, 0);
  // Then nobody says anything (a module that left early).
  await r.to(58);assert.equal(r.m.ducked, .1);
  await r.to(62);assert.equal(r.m.ducked, 1);assert.ok(Math.abs(master.gain.value - want) < 1e-6);assert.equal(r.m.stats.fixes, 1);
  // Not in a hidden tab (the record may play on there, with the soundtrack down).
  r.m.duck(.3);globalThis.document.hidden = true;await r.to(100);assert.equal(r.m.ducked, .3);
  globalThis.document.hidden = false;
});

test('a track is a loop: the second time round its pieces come from memory, nothing is rendered and no new buffers are made', async t => {
  const r = musicRig(t), loop = M.tracks.main.seconds;r.m.play('main');
  await r.to(loop + 25);const rendered = r.offline, made = r.ctx.made.stereo;
  assert.ok(r.m.stats.kept >= 1, 'the loop has come round');
  await r.to(loop * 3 + 25);
  assert.ok(r.offline - rendered <= 1, `nothing more is rendered (${r.offline - rendered})`);
  assert.ok(r.m.stats.kept > 40, `pieces from memory: ${r.m.stats.kept}`);
  assert.ok(r.ctx.made.stereo - made <= 6, `the buffers that play are used again (${r.ctx.made.stereo - made} new ones in two loops)`);
  assert.equal(r.m.stats.skips, 0);
  const s = r.log.starts;for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].at - s[i - 1].at - barsS(s[i - 1])) < 1e-3, 'still one piece after the other on the bar lines');
  // What is played from memory is what was rendered (16-bit: the fake's 0.25 and -0.5 come back within 1/30000).
  const last = s[s.length - 1].src.buffer;assert.ok(Math.abs(last.getChannelData(0)[100] - .25) < 1e-4);assert.ok(Math.abs(last.getChannelData(1)[100] + .5) < 1e-4);
  // The pieces are cut on a fixed grid and the loop ends on a piece's end: bar 0 always starts a piece.
  assert.ok(s.some(p => Math.abs((p.at - s[0].at) - loop) < 1e-3), 'a piece starts exactly one loop after the start');
  assert.ok(r.m.keptMB >= 0);
});

test('kept pieces have a limit: the track not played for the longest time goes first, never the one that plays', async t => {
  // 4000 samples a second in the test: a 2-bar piece of the main track is 46,750 frames = 187 kB kept; the limit here is 3 MB
  const r = musicRig(t, {keepBytes: 3e6});
  r.m.play('main');await r.to(M.tracks.main.seconds + 20);
  const a = r.offline;r.m.play('mission');await r.to(r.ctx.currentTime + M.tracks.mission.seconds + 20);
  r.m.play('prophunt');await r.to(r.ctx.currentTime + M.tracks.prophunt.seconds + 20);
  const b = r.offline, k = r.m.stats.kept;
  // prophunt again: all from memory
  await r.to(r.ctx.currentTime + 60);assert.ok(r.offline - b <= 1);assert.ok(r.m.stats.kept > k);
  // main had to go (the oldest): it is rendered again
  r.m.play('main');await r.to(r.ctx.currentTime + 40);assert.ok(r.offline - b >= 4, 'main is rendered again');
});

// ---------- the engine (game-audio.js) ----------
function engineRig(t, opts) {
  const log = newLog(), clock = fakeClock(t), timers = [], listeners = {};let ctx = null;
  class Ctx {constructor() {return ctx = fakeCtx(log, clock);}}
  const old = {window: globalThis.window, document: globalThis.document, si: globalThis.setInterval, st: globalThis.setTimeout, nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator')};
  globalThis.window = {AudioContext: Ctx, addEventListener(e, f) {(listeners[e] ||= []).push(f);}};
  globalThis.document = {hidden: false, addEventListener(e, f) {(listeners[e] ||= []).push(f);}};
  Object.defineProperty(globalThis, 'navigator', {value: {mediaDevices: {addEventListener() {}}}, configurable: true, writable: true});
  globalThis.setInterval = (f, ms) => {timers.push([f, ms]);return 0;};globalThis.setTimeout = (f, ms) => {timers.push([f, -ms]);return 0;};
  t.after(() => {globalThis.window = old.window;globalThis.document = old.document;globalThis.setInterval = old.si;globalThis.setTimeout = old.st;if (old.nav) Object.defineProperty(globalThis, 'navigator', old.nav);});
  globalThis.SoundRecipes = require('../sound-recipes.js');// (issue #324: most effects are built there with the engine's helpers)
  delete require.cache[require.resolve('../game-audio.js')];require('../game-audio.js');
  const G = globalThis.window.GameAudio, A = G.create(opts);A.resume();
  const every = ms => timers.filter(x => x[1] === ms).forEach(x => x[0]());
  // One second passes: the sound's clock goes on by `audioS`, the engine's timers run.
  const second = async (audioS = 1) => {clock.ms += 1000;ctx.currentTime += audioS;every(1000);for (let i = 0; i < 8; i++) every(120);await flush();};
  return {G, A, get ctx() {return ctx;}, log, clock, second, listeners};
}

test('the watchdog starts a paused sound context again, and tells the player once when the browser will not', async t => {
  const r = engineRig(t), told = [];r.A.onproblem = k => told.push(k);
  await r.second();await r.second();
  r.ctx.state = 'suspended';await r.second();
  assert.equal(r.ctx.state, 'running', 'woken within a second');assert.equal(told.length, 0);
  // The browser turns the resume down (no click or key yet): tried again every second, told once after 3 s.
  r.log.refuse = true;r.ctx.state = 'suspended';const n = r.log.resumes;
  for (let i = 0; i < 8; i++) await r.second(0);
  assert.ok(r.log.resumes - n >= 8, 'a resume every second');assert.deepEqual(told, ['blocked']);
  assert.ok(r.A.stats().blockedS >= 7);
  r.log.refuse = false;await r.second(0);assert.equal(r.ctx.state, 'running');
  assert.equal(r.log.suspends, 0, 'never a stop-and-start for this (it would make a cut)');
});

test('a wake is counted when the sound ran, stopped and runs again: the first start is not a repair', async t => {
  const r = engineRig(t);
  r.ctx.state = 'running';r.ctx.onstatechange();// the browser's own 'running' event of a normal start
  assert.equal(r.A.stats().wakes, 0);assert.equal(r.A.stats().repairs, 0, 'the meter must not show a repair for a normal start');
  r.ctx.state = 'suspended';r.ctx.onstatechange();// the engine resumes at once (the fake sets 'running')
  assert.equal(r.ctx.state, 'running');r.ctx.onstatechange();
  assert.equal(r.A.stats().wakes, 1);
  r.ctx.onstatechange();assert.equal(r.A.stats().wakes, 1, 'a second "running" event is not a wake');
});

test('the watchdog: a sound clock that stands still gets a restart, then the device opened again, then the player is told once', async t => {
  const r = engineRig(t), told = [];r.A.onproblem = k => told.push(k);
  for (let i = 0; i < 3; i++) await r.second();
  // A clock that only runs slow is a busy PC: no restart (it would only add a cut).
  for (let i = 0; i < 10; i++) await r.second(.3);
  assert.equal(r.log.suspends, 0);assert.equal(r.A.stats().restarts, 0);
  await r.second(0);assert.equal(r.log.suspends, 0, 'not after one second');
  await r.second(0);assert.equal(r.log.suspends, 1, 'stopped and started after 2 s');assert.equal(r.ctx.state, 'running');
  for (let i = 0; i < 4; i++) await r.second(0);
  assert.deepEqual(r.log.sinks, [{type: 'none'}, ''], 'the output device is opened again after 6 s');
  for (let i = 0; i < 10; i++) await r.second(0);
  assert.deepEqual(told, ['dead']);assert.equal(r.log.suspends, 1, 'no repair loop');
  const s = r.A.stats();assert.equal(s.restarts, 1);assert.equal(s.reopens, 1);assert.ok(s.stuckS >= 10);assert.equal(s.repairs, 2);
  await r.second(1);await r.second(1);assert.equal(r.log.suspends, 1);
});

test('the watchdog does nothing in a hidden tab, and a timer that stood still itself is not taken for a dead sound', async t => {
  const r = engineRig(t);await r.second();await r.second();
  globalThis.document.hidden = true;r.ctx.state = 'suspended';const n = r.log.resumes;
  for (let i = 0; i < 5; i++) await r.second(0);
  assert.equal(r.log.resumes, n);assert.equal(r.A.stats().blockedS, 0);
  globalThis.document.hidden = false;r.ctx.state = 'running';await r.second();
  // The page stood still for 20 s (the sound's clock too, say): one odd reading, no restart.
  r.clock.ms += 20000;await r.second(0);await r.second(1);await r.second(1);
  assert.equal(r.log.suspends, 0);
});

test('the watchdog puts an output level back that something left at 0', async t => {
  const r = engineRig(t);await r.second();
  const bus = r.A.output;assert.ok(Math.abs(bus.gain.value - .82) < 1e-9);
  bus.gain.value = 0;await r.second();
  assert.ok(Math.abs(bus.gain.value - .82) < 1e-9);assert.equal(r.A.stats().levels, 1);assert.equal(r.A.stats().repairs, 1);
});

test('the watchdog puts a level back over 30 ms, not in one step (issue #333: the step was a click)', async t => {
  const r = engineRig(t);await r.second();
  const p = r.A.output.gain, calls = [];
  for (const k of ['cancelScheduledValues', 'setValueAtTime', 'linearRampToValueAtTime']) {const f = p[k];p[k] = function (v, at) {calls.push([k, v, at]);return f.apply(this, arguments);};}
  p.value = 0;await r.second();
  assert.deepEqual(calls.map(c => c[0]), ['cancelScheduledValues', 'setValueAtTime', 'linearRampToValueAtTime']);
  assert.equal(calls[1][1], 0, 'from where it is');assert.ok(Math.abs(calls[2][1] - .82) < 1e-9, 'to the level the engine set');
  assert.ok(Math.abs(calls[2][2] - calls[1][2] - r.G.REPAIR_S) < 1e-9);assert.equal(r.G.REPAIR_S, .03);
  // a level that is right (within a thousandth) is left alone
  calls.length = 0;p.value = .8205;await r.second();assert.equal(calls.length, 0);
});

test('the sound starts at the first touch the browser accepts: a mouse button, a key, a finger (issue #333)', async t => {
  const r = engineRig(t);await r.second();
  for (const e of ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'touchend', 'click']) {
    assert.ok(r.listeners[e] && r.listeners[e].length, `the engine listens for ${e}`);
    r.ctx.state = 'suspended';r.clock.ms += 1000;const n = r.log.resumes;r.listeners[e].forEach(f => f({}));
    assert.equal(r.log.resumes, n + 1, `${e} starts the sound`);assert.equal(r.ctx.state, 'running');
  }
  // the notice says what is true: a letter key, not "a key" (Shift alone does not count), and it names the controller
  const main = fs.readFileSync(path.join(root, 'game-main.js'), 'utf8'), m = /audio\.onproblem = kind => notice\(kind === 'blocked' \? '([^']+)'/.exec(main);
  assert.ok(m, 'the notice is there');assert.match(m[1], /Click the game or press a letter key/);assert.match(m[1], /controller/);assert.doesNotMatch(m[1], /press a key/);
});

test('a player with only a controller is told how to start the sound (the browser does not take a controller button)', async t => {
  const r = engineRig(t), told = [];r.A.onproblem = k => told.push(k);
  // the controller's first button made the engine (game-main.js calls resume()); the browser keeps the context paused
  r.log.refuse = true;r.ctx.state = 'suspended';
  for (let i = 0; i < 5; i++) await r.second(0);
  assert.deepEqual(told, ['blocked']);
});

test('the echo is made only where it is heard: not in a car or outdoors, in a stairwell yes; never with light sound (issue #333)', async t => {
  const r = engineRig(t);await r.second();
  const conv = r.ctx.made.conv[0], send = r.ctx.made.gains.find(g => g.outs.includes(conv)), feeds = () => r.ctx.made.gains.filter(g => g.outs.includes(send)).length;
  assert.ok(send, 'the echo is in the output chain');
  // In a car the echo's level is .084: the echo of a door (a tenth of the door goes to it) would be 41 dB under the door.
  r.A.ambience({indoor: .7, stair: false});await r.second();
  assert.ok(Math.abs(r.A.stats().echo - .084) < 1e-9);
  r.A.sfx('doorClose', {reverb: .1});assert.equal(feeds(), 0, 'nothing goes to the echo: it sleeps');assert.equal(r.A.stats().echoOn, false);
  r.A.ambience({indoor: 0});await r.second();r.A.sfx('doorClose', {reverb: .6});assert.equal(feeds(), 0, 'nor outdoors');
  // In a stairwell everything echoes.
  r.A.ambience({indoor: 1, stair: true});await r.second();
  r.A.sfx('doorClose', {reverb: .6});assert.ok(feeds() >= 1, 'in the stairwell the door echoes');assert.equal(r.A.stats().echoOn, true);
  const n = feeds();r.A.setQuality('light');r.A.sfx('doorClose', {reverb: .6});assert.equal(feeds(), n, 'light sound: no echo');assert.equal(r.A.stats().echoOn, false);
});

test('driving costs little: an engine\'s layers and the tyre squeal are off the output while they are silent, and light sound thins them (issue #333)', async t => {
  const r = engineRig(t);for (let i = 0; i < 6; i++) await r.second();
  const master = r.ctx.made.gains.find(g => g.outs.includes(r.A.output)), dry = r.ctx.made.gains.find(g => g.outs.length === 1 && g.outs[0] === master);
  assert.ok(dry);
  const before = new Set(r.ctx.made.gains), e = r.A.engine('car'), sq = r.A.engine('squeal');
  const mine = r.ctx.made.gains.filter(g => !before.has(g)), on = () => mine.filter(g => g.outs.includes(dry)).length;
  const drive = async (rpm, thr, v, n = 5) => {for (let i = 0; i < n; i++) {e.set(rpm, thr, v, 0);sq.set(0, v);await r.second();}};
  await drive(3000, .6, 15);
  assert.equal(on(), 4, 'driving: the engine, its intake, the road and the wind; the squeal is not on the output');
  await drive(800, 0, 0);
  assert.equal(on(), 1, 'standing with the engine on: the engine alone');
  await drive(3000, .6, 15, 2);assert.equal(on(), 4, 'back at once');
  sq.set(1, 15);assert.equal(on(), 5, 'the squeal is back the moment the tyres let go');sq.set(0, 15);
  r.A.setQuality('light');await drive(3000, .6, 15);
  assert.equal(on(), 2, 'light sound: the engine and the tyres on the road');
  r.A.setQuality('full');await drive(3000, .6, 15, 1);assert.equal(on(), 4);
  e.stop();sq.stop();
});

test('Automatic goes to light sound when the PC itself turns slow, before any gap, and back after 20 fast seconds (issue #333)', async t => {
  let ms = 1.5;const r = engineRig(t, {probe: () => ms}), s = () => r.A.stats();
  for (let i = 0; i < 5; i++) await r.second();
  assert.equal(s().light, false);assert.equal(s().pcSlow, 1);
  ms = 3;for (let i = 0; i < 6; i++) await r.second();assert.equal(s().light, false, 'half the speed is not slow enough');assert.equal(s().pcSlow, 2);
  ms = 13.5;await r.second();assert.equal(s().light, false, 'one slow second: not yet');assert.equal(s().pcSlow, 9);
  await r.second();assert.equal(s().light, true, 'light in the second slow second');
  assert.equal(s().why, 'slow');assert.equal(s().early, 1);assert.equal(s().lights, 1);assert.equal(s().underruns, 0, 'before the sound card ran dry');
  // not fast for 20 s running: it stays light
  ms = 1.5;for (let i = 0; i < 19; i++) await r.second();assert.equal(s().light, true);
  ms = 13.5;await r.second();ms = 1.5;for (let i = 0; i < 19; i++) await r.second();assert.equal(s().light, true);
  await r.second();assert.equal(s().light, false, 'full again after 20 fast seconds');assert.equal(s().lights, 1);assert.equal(s().why, '');
  // a quality the player chose is not touched
  r.A.setQuality('full');ms = 30;for (let i = 0; i < 5; i++) await r.second();assert.equal(s().light, false);
  r.A.setQuality('auto');for (let i = 0; i < 3; i++) await r.second();assert.equal(s().light, true);
});

test('light sound: by itself when the sound card keeps running dry, back to full after a quiet while, and by choice', async t => {
  const r = engineRig(t), s = () => r.A.stats();
  for (let i = 0; i < 5; i++) await r.second();
  assert.equal(s().light, false);assert.equal(s().maxVoices, r.G.MAX_VOICES);
  // Two seconds with underruns in ten: not yet. A third: light.
  const under = async () => {r.ctx.playbackStats.underrunEvents += 4;await r.second();};
  await under();await r.second();await under();await r.second();assert.equal(s().light, false);
  await under();assert.equal(s().light, true);
  assert.equal(s().maxVoices, r.G.LIGHT_VOICES);assert.equal(s().maxSources, r.G.LIGHT_SOURCES);assert.equal(s().lights, 1);
  for (let i = 0; i < 44; i++) await r.second();assert.equal(s().light, true);
  await r.second();await r.second();assert.equal(s().light, false, 'full again after 45 quiet seconds');
  // It has to go light again: now it stays light twice as long.
  await under();await under();await under();assert.equal(s().light, true);
  for (let i = 0; i < 60; i++) await r.second();assert.equal(s().light, true);
  for (let i = 0; i < 32; i++) await r.second();assert.equal(s().light, false);
  // By choice.
  assert.equal(r.A.setQuality('light'), 'light');assert.equal(s().light, true);
  for (let i = 0; i < 100; i++) await r.second();assert.equal(s().light, true, 'a chosen quality stays');
  r.A.setQuality('full');await under();await under();await under();await under();assert.equal(s().light, false);
  assert.equal(r.A.setQuality('nonsense'), 'auto');
});

test('a burst of rich effects cannot pile up: at most MAX_SOURCES oscillators and noise players at once', async t => {
  const r = engineRig(t);
  for (let i = 0; i < 200; i++) r.A.sfx('doorClose');
  let s = r.A.stats();
  assert.ok(s.voices <= r.G.MAX_VOICES);assert.ok(s.sources <= r.G.MAX_SOURCES, `${s.sources} sources`);assert.ok(s.stolen > 0);
  r.A.setQuality('light');for (let i = 0; i < 50; i++) r.A.sfx('doorClose');
  s = r.A.stats();assert.ok(s.voices <= r.G.LIGHT_VOICES);assert.ok(s.sources <= r.G.LIGHT_SOURCES);
});

test('another module\'s forever-looping sound is a bed: off the output 3 s after it went silent, back when it sounds', async t => {
  const r = engineRig(t), g = r.ctx.createGain();
  g.gain.value = 0;g.connect(r.A.output);r.A.loop(g);
  r.A.glide(g.gain, .3, r.ctx.currentTime, .4);await r.second();await r.second();
  assert.deepEqual(g.outs, [r.A.output]);
  r.A.glide(g.gain, 0, r.ctx.currentTime, .4);
  for (let i = 0; i < 5; i++) await r.second();
  assert.deepEqual(g.outs, [], 'taken off the output');
  r.A.glide(g.gain, .2, r.ctx.currentTime, .4);
  assert.deepEqual(g.outs, [r.A.output], 'back at once');
});

test('the catacomb and the tunnels use it (they ran for ever on the output before)', () => {
  for (const f of ['game-catacomb.js', 'game-underground.js']) {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    assert.match(s, /audio\.loop\(out\)/, f);assert.match(s, /audio\.glide\(/, f);
  }
});

// ---------- the sound meter ----------
const SM = require('../game-sound-meter.js');
const store = () => {const m = new Map();return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m};};
const box = () => ({checked: false, value: '', on: null, addEventListener(type, fn) {this.on = fn;}});

test('the sound meter: text, load', () => {
  assert.equal(SM.format({state: 'running', load: .123, underruns: 0, underrunS: 0, repairs: 0, late: 0, light: false}), 'sound running · load 12 %\ngaps 0 · repairs 0\nmusic late 0 · full');
  // (issue #333) an estimate is marked with ~; the browser's own number is shown plain
  assert.equal(SM.format({state: 'running', load: .123, exact: false, underruns: 0, underrunS: 0, repairs: 0, late: 0, light: true}), 'sound running · load ~12 %\ngaps 0 · repairs 0\nmusic late 0 · light');
  assert.deepEqual(SM.pick(.31, .05, 1), {load: .31, exact: true}, 'the browser\'s own number wins');assert.deepEqual(SM.pick(null, .05, 1), {load: .05, exact: false});
  assert.deepEqual(SM.pick(.31, .05, .8), {load: 1, exact: true}, 'a sound clock that fell behind is 100 % in both cases');
  // light sound has less on the output, so the estimate reads lower: driving, full against light (no echo, two beds fewer)
  const full = SM.units({sources: 8, beds: 6, engines: 1, echoOn: true}, {pieces: 3, live: false}), lightU = SM.units({sources: 4, beds: 3, engines: 1, echoOn: false}, {pieces: 3, live: false});
  assert.ok(lightU < full * .5, `light ${lightU.toFixed(2)} against full ${full.toFixed(2)}`);
  assert.equal(SM.format({state: 'suspended', load: null, underruns: 31, underrunS: 2.345, repairs: 2, late: 1, light: true}), 'sound suspended · load – %\ngaps 31 (2.3 s) · repairs 2\nmusic late 1 · light');
  assert.equal(SM.load(10, 2, 1), .2, 'what plays (in percent on the reference PC) times how much slower this PC is now');assert.equal(SM.load(1000, 2, 1), 1);
  assert.equal(SM.load(10, 2, .8), 1, 'a sound clock that falls behind is 100 %');
  assert.equal(SM.load(10, 0, 1), null);
  // the PC's speed: a fixed piece of work timed, the best of three tries (a moment of waiting does not count)
  const times = [0, 5, 5, 6, 6, 9];let k = 0;assert.equal(SM.bench(() => times[k++], 1), 1);assert.equal(SM.bench(() => 7, 1), .05, 'never 0');
  const u = SM.units({sources: 10, beds: 2, engines: 1}, {pieces: 3, live: false});
  assert.ok(SM.units({sources: 10, beds: 2, engines: 1}, {pieces: 0, live: true}) > u * 2, 'music synthesised live is the big part');
});

test('the sound meter is off by default and costs nothing then; on, it reads the engine once a second', async () => {
  const s = store(), el = {hidden: false, textContent: ''}, b = box(), sel = box();
  let calls = 0, t = 0, reads = 0, q = null;
  const now = () => {calls++;return t;};
  const st = {state: 'running', time: 0, sources: 6, beds: 2, engines: 1, underruns: 3, underrunS: .25, repairs: 1, light: false};
  const audio = {stats() {reads++;return {...st};}, context: {sampleRate: 4000}, setQuality(v) {q = v;}};
  const music = {piecesPending: 3, rendering: true, current: 'main', stats: {skips: 2, fixes: 1}};
  let benches = 0;const bench = () => {benches++;return SM.REF_MS * 2;};// this PC: half the speed of the reference PC
  const m = SM.create({el, boxes: [b], select: sel, storage: s, audio, music, now, bench});
  assert.equal(m.on, false);assert.equal(el.hidden, true);assert.equal(q, 'auto');assert.equal(sel.value, 'auto');
  for (let i = 0; i < 100; i++) m.tick();
  assert.equal(calls, 0);assert.equal(reads, 0);assert.equal(benches, 0);
  b.on({target: {checked: true}});assert.equal(m.on, true);assert.equal(el.hidden, false);assert.equal(s.getItem(SM.KEY), 'on');
  m.tick();await flush();
  for (let i = 0; i < 62; i++) {t += 1000 / 60;st.time += 1 / 60;m.tick();}
  assert.equal(reads, 2, 'one reading a second, not one a frame');
  // what plays is 2.79 % on the reference PC (1.5 + 6 x .1 + 2 x .15 + .3 + 3 x .03); this PC is half as fast: 6 %, an estimate
  assert.match(el.textContent, /^sound running · load ~6 %\ngaps 3 \(0\.3 s\) · repairs 2\nmusic late 2 · full$/);
  // where the browser has its own number (the engine reads AudioContext.renderCapacity) that one is shown
  st.load = .37;t += 1001;st.time += 1.001;m.tick();assert.match(el.textContent, /load 37 %/);st.load = null;
  // The sound's clock stood nearly still for a second: 100 %.
  t += 1001;st.time += .5;m.tick();assert.match(el.textContent, /load 100 %/);
  // The quality choice is remembered and given to the engine.
  sel.on({target: {value: 'light'}});assert.equal(q, 'light');assert.equal(s.getItem(SM.QKEY), 'light');
  const again = SM.create({el: {hidden: true}, boxes: [], select: box(), storage: s, audio, music, now, bench});
  assert.equal(again.on, true);assert.equal(again.quality, 'light');assert.equal(q, 'light');
});

test('the sound meter is wired: script, box, pause-menu settings, the controls table, the game loop', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<script src="game-sound-meter\.js"><\/script>/);
  for (const id of ['soundBox', 'soundMeterOn', 'soundQuality']) assert.match(html, new RegExp(`id="${id}"`));
  const main = fs.readFileSync(path.join(root, 'game-main.js'), 'utf8');
  assert.match(main, /soundMeter\.tick\(\)/);assert.match(main, /audio\.onproblem = /);
  const text = JSON.stringify(require('../controls-data.js'));
  assert.match(text, /Sound meter/);assert.match(text, /Sound quality/);
  // (issue #333) the pause menu says what the load number is, and what Automatic and Light do now
  assert.match(html, /the number from the browser where it has one, else an estimate by the game, shown with ~/);assert.match(text, /shown with ~/);
  assert.match(html, /Automatic – lighter by itself when the PC turns slow or the sound stutters/);assert.match(html, /plainer engines and street/);
});

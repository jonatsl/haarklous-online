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
    createOscillator() {const o = node({frequency: param(), start() {}, stop() {}});ctx.made.sources.push(o);return o;},
    createBufferSource() {
      const s = node({start(at, off) {if (this.buffer && this.buffer.piece) log.starts.push({at, off: off || 0, dur: this.buffer.duration, now: ctx.currentTime, src: this});}, stop(at) {log.stops++;this.stopped = at === undefined ? ctx.currentTime : at;}});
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
  assert.ok(barsS(s[0]) < barLen('main') + 1e-3, 'the first piece is one bar, so the track starts soon');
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

test('a PC that renders slower than the music plays: the music waits for each piece, it does not pile up', async t => {
  const r = musicRig(t, {delay: 9});r.m.play('main');await r.to(120);
  const s = r.log.starts;
  assert.ok(r.m.stats.skips > 3);assert.equal(r.m.stats.live, 0);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].at - s[i - 1].at > barsS(s[i - 1]) - 1e-3);
});

test('a first piece that took long to render (a busy PC, the game loading) waits for the next: the track starts later, it does not start and stop', async t => {
  const r = musicRig(t, {delay: 2});r.m.play('main');await r.to(60);
  const s = r.log.starts;
  assert.ok(s[0].at > 3.9 && s[0].at < 4.5, `the track starts when two pieces are ready (${s[0].at.toFixed(2)} s)`);
  assert.equal(s[0].now, s[1].now, 'both go on the clock together');
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].at - s[i - 1].at - barsS(s[i - 1])) < 1e-3, 'and every piece follows the one before');
  assert.equal(r.m.stats.skips, 0, 'no hole');
  // A fast first piece starts at once.
  const q = musicRig(t, {delay: .3});q.m.play('main');await q.to(5);
  assert.ok(q.log.starts[0].at < .5);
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
  r.m.play('main');const bar = r.m.position().bar - 1;// (the first piece, one bar, is asked for at once)
  assert.equal(bar, sounding + 1, 'it goes on with the bar after the one that sounded');
  await r.to(36);
  const first = r.log.starts.filter(p => p.now > 34)[0];
  assert.ok(first && barsS(first) < barLen('main') + 1e-3, 'the track starts again with a short first piece');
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
function engineRig(t) {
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
  const G = globalThis.window.GameAudio, A = G.create();A.resume();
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
  // what plays is 4.69 % on the reference PC (1.8 + 6 x .1 + 2 x .1 + 2 + 3 x .03); this PC is half as fast: 9 %
  assert.match(el.textContent, /^sound running · load 9 %\ngaps 3 \(0\.3 s\) · repairs 2\nmusic late 2 · full$/);
  // The sound's clock stood nearly still for a second: 100 %.
  t += 1000;st.time += .5;m.tick();assert.match(el.textContent, /load 100 %/);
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
});

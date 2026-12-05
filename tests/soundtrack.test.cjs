// Which soundtrack plays (issue #325, soundtrack.js): the playlist rule, the car radio's stations, saving your pick.
const test = require('node:test');
const assert = require('node:assert/strict');
require('../game-music.js');
const MT = require('../music-tracks.js');
const S = require('../soundtrack.js');
const GP = require('../game-progress.js');
const T = globalThis.GameMusic.tracks;

const store = (init = {}) => {const m = new Map(Object.entries(init));return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m};};
function seeded(a) {return function () {a |= 0;a = a + 0x6D2B79F5 | 0;let t = Math.imul(a ^ a >>> 15, 1 | a);t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;return ((t ^ t >>> 14) >>> 0) / 4294967296;};}
// A music engine that only keeps the clock and the lanes' bars (what soundtrack.js reads): 8 s of bars ahead, as in the game.
function fakeMusic() {
  const lanes = {}, m = {context: {currentTime: 0}, current: null, plays: [],
    laneInfo(n) {const L = lanes[n];return L ? {bar: L.bar, nextT: L.nextT, barLen: L.barLen, bars: L.bars, active: L.active} : null;},
    seek(n, bar) {const i = T[n];const L = lanes[n] || (lanes[n] = {bar: 0, nextT: 0, barLen: i.seconds / i.bars, bars: i.bars, active: false});L.bar = bar % L.bars;},
    play(n) {
      if (n === m.current) return;m.plays.push(n);
      if (m.current && lanes[m.current]) lanes[m.current].active = false;
      m.current = n;if (!n) return;
      const i = T[n], L = lanes[n] || (lanes[n] = {bar: 0, nextT: 0, barLen: i.seconds / i.bars, bars: i.bars, active: false});
      if (!L.active) {L.active = true;L.nextT = Math.max(L.nextT, m.context.currentTime + .12);}
    },
    run(dt) {m.context.currentTime += dt;for (const L of Object.values(lanes)) if (L.active) while (L.nextT < m.context.currentTime + 8) {L.nextT += L.barLen;L.bar = (L.bar + 1) % L.bars;}}};
  return m;
}
const DAY = {time: 'day', season: 'summer', weather: 'clear', place: 'city', drive: false};
const names = l => l.map(e => e.name).sort();

test('the time of day comes from the game\'s clock; no clock (always day) is day', () => {
  assert.equal(S.timeOfDay(null), 'day');
  assert.equal(S.timeOfDay(undefined), 'day');
  assert.deepEqual([5, 9.9, 10, 16.9, 17, 21.9, 22, 3, 4.99].map(h => S.timeOfDay(h)), ['morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night', 'night']);
  assert.equal(S.timeOfDay(15.5, true), 'evening', 'dark in the afternoon (winter) is evening');
  assert.equal(S.timeOfDay(12, true), 'day');
});

test('the open-world tunes: "Torshov Evening" and the ten new ones, not the small games\' loops or the records', () => {
  assert.deepEqual(S.openTracks(T), ['main', ...MT.NAMES]);
  for (const n of ['discgolf', 'petanque', 'mission', 'minigolf', 'prophunt', 'lp1', 'lp4']) assert.ok(!S.openTracks(T).includes(n));
});

test('the playlist follows the time, the season, the weather, the place and riding', () => {
  // The rain tune only when it rains, the winter tune only in winter, the late-night tune only at night.
  assert.ok(!names(S.pool(T, DAY)).includes('rain'));
  assert.ok(names(S.pool(T, {...DAY, weather: 'rain'})).includes('rain'));
  assert.ok(names(S.pool(T, {...DAY, weather: 'sleet'})).includes('rain'));
  assert.ok(!names(S.pool(T, DAY)).includes('winter'));
  assert.ok(names(S.pool(T, {...DAY, season: 'winter'})).includes('winter'));
  assert.ok(names(S.pool(T, {...DAY, season: 'christmas'})).includes('winter'));
  assert.ok(!names(S.pool(T, {...DAY, season: 'winter'})).includes('summer'), 'the summer tune is not in the winter list');
  assert.ok(!names(S.pool(T, DAY)).includes('night'));
  assert.ok(names(S.pool(T, {...DAY, time: 'night'})).includes('night'));
  // A tune made for exactly this is three times as likely as one that only fits.
  const w = Object.fromEntries(S.pool(T, {...DAY, weather: 'rain'}).map(e => [e.name, e.weight]));
  assert.equal(w.rain, 3);assert.equal(w.jazzhop, 1);
  // City by day on foot: the city tunes; nature: the folk and the fjord tune, no city beats.
  assert.deepEqual(names(S.pool(T, DAY)), ['chip', 'funk', 'jazzhop', 'main', 'morning', 'summer']);
  const nat = names(S.pool(T, {...DAY, place: 'nature'}));
  assert.ok(nat.includes('folk') && nat.includes('summer') && nat.includes('morning'));
  assert.ok(!nat.includes('jazzhop') && !nat.includes('chip') && !nat.includes('nightdrive'));
  // Riding at night: the night-drive tune fits fully; on foot by day it is not in the list.
  assert.equal(S.fit(T.nightdrive.when, {...DAY, time: 'night', drive: true}), 1);
  assert.ok(S.fit(T.nightdrive.when, DAY) < .65);
  assert.equal(S.fit(T.winter.when, DAY), 0, 'a tune whose need is not met is never played');
  assert.ok(S.fit(T.funk.when, {...DAY, drive: true}) > S.fit(T.funk.when, DAY));
  // Every condition gives at least three tunes, so there is always another one.
  for (const time of ['morning', 'day', 'evening', 'night']) for (const season of ['spring', 'summer', 'autumn', 'winter', 'christmas', 'may17'])
    for (const weather of ['clear', 'cloudy', 'rain', 'snow', 'fog']) for (const place of ['city', 'nature']) for (const drive of [false, true]) {
      const p = S.pool(T, {time, season, weather, place, drive});
      assert.ok(p.length >= 3, `${time} ${season} ${weather} ${place} ${drive}: ${p.length} tunes`);
      for (const e of p) assert.ok(e.fit > 0 && e.weight > 0);
    }
});

test('no tune twice in a row, and every tune of the list gets its turn', () => {
  const rnd = seeded(7), recent = [], seen = {};
  for (let i = 0; i < 400; i++) {
    const n = S.choose(T, DAY, recent, rnd);
    assert.notEqual(n, recent[0], 'not the tune that just played');
    if (i > 1) assert.notEqual(n, recent[1], 'and not the one before it (the list has six)');
    recent.unshift(n);seen[n] = (seen[n] || 0) + 1;
  }
  assert.deepEqual(Object.keys(seen).sort(), ['chip', 'funk', 'jazzhop', 'main', 'morning', 'summer']);
  assert.ok(seen.chip < seen.main, 'the chiptune is rarer');
  // One tune only: it goes on (there is nothing else).
  assert.equal(S.choose({main: T.main}, DAY, ['main'], rnd), 'main');
});

test('the car radio: three invented stations and "Radio off"; every open tune is on exactly one station', () => {
  assert.deepEqual(S.STATIONS.map(s => s.id), ['neon', 'lofi', 'fjell', 'off']);
  assert.equal(S.STATIONS[3].name, 'Radio off');
  const all = S.STATIONS.flatMap(s => s.tracks);
  assert.deepEqual(all.slice().sort(), S.openTracks(T).slice().sort());
  assert.equal(new Set(all).size, all.length);
  for (const s of S.STATIONS.slice(0, 3)) assert.ok(s.tracks.length >= 3 && s.name && s.about);
  // The winter bells are not on the radio in July; the summer tune not in January.
  const fjell = S.STATIONS[2];
  assert.deepEqual(S.stationTracks(fjell, T, DAY), ['morning', 'summer', 'folk']);
  assert.deepEqual(S.stationTracks(fjell, T, {...DAY, season: 'winter'}), ['morning', 'folk', 'winter']);
  assert.deepEqual(S.stationTracks(fjell, T, {...DAY, season: 'autumn'}), ['morning', 'folk']);
});

test('your pick is saved; an old save without a pick is Automatic; a pick that is no tune is Automatic', () => {
  assert.equal(S.KEY, 'haarklous-soundtrack-v1');
  assert.ok(GP.KEYS.includes(S.KEY), 'the pick goes into the account progress');
  assert.ok(GP.KEYS.length <= 100);
  assert.equal(S.read(store(), T).pick, 'auto');
  assert.equal(S.read(store({[S.KEY]: 'not json'}), T).pick, 'auto');
  assert.equal(S.read(store({[S.KEY]: '{"v":1,"pick":"gone-tune"}'}), T).pick, 'auto');
  assert.equal(S.read(store({[S.KEY]: '{"v":1,"pick":"discgolf"}'}), T).pick, 'auto', 'a small game\'s loop is not a soundtrack');
  const st = store(), a = S.create({music: fakeMusic(), tracks: T, store: st});
  assert.equal(a.pick, 'auto');
  assert.equal(a.setPick('folk'), 'folk');
  assert.deepEqual(JSON.parse(st.m.get(S.KEY)), {v: 1, pick: 'folk'});
  assert.equal(S.create({music: fakeMusic(), tracks: T, store: st}).pick, 'folk', 'still there after a reload');
  a.setPick('off');assert.equal(S.create({music: fakeMusic(), tracks: T, store: st}).pick, 'off');
  assert.equal(a.tick(false, () => DAY), null, 'Off plays nothing');
  a.setPick('folk');assert.equal(a.tick(false, () => DAY), 'folk');assert.equal(a.tick(true, () => DAY), 'folk', 'your own pick plays in the car too');
});

// Plays the game's loop: 4 ticks a second for `seconds`.
function play(st, m, seconds, radio = false, cond = () => DAY) {
  const heard = [];
  for (let t = 0; t < seconds; t += .25) {const n = st.tick(radio, cond);m.play(n);m.run(.25);if (heard[heard.length - 1] !== n) heard.push(n);}
  return heard;
}

test('Automatic: a tune plays through once, then a short breath, then another tune from its first bar', () => {
  const m = fakeMusic(), st = S.create({music: m, tracks: T, store: store(), rnd: seeded(3)}), events = [];
  st.onChange(e => events.push(e));
  const first = st.tick(false, () => DAY);m.play(first);
  assert.ok(names(S.pool(T, DAY)).includes(first));
  assert.deepEqual(events, [{name: first, why: 'next'}]);
  const len = T[first].seconds, t0 = m.context.currentTime;
  let heard = play(st, m, len - S.LEAD - 1);
  assert.deepEqual(heard, [first], 'the same tune until just before its end');
  heard = play(st, m, 6);
  assert.equal(heard[0], first);assert.equal(heard[1], null, 'a breath of silence while the old tune fades');
  const second = heard[2];
  assert.ok(second && second !== first, 'then another tune');
  const changedAt = m.context.currentTime - t0;
  assert.ok(Math.abs(changedAt - len) < 8, `the change came at the end of the tune (${changedAt.toFixed(1)} s of ${len.toFixed(1)})`);
  assert.equal(st.now().name, second);
  assert.equal(st.now().title, T[second].title);
  // A whole hour: never the same tune twice in a row, no long silence.
  const hour = play(st, m, 3600).filter(Boolean);
  for (let i = 1; i < hour.length; i++) assert.notEqual(hour[i], hour[i - 1]);
  assert.ok(hour.length >= 20 && hour.length <= 32, `${hour.length} tunes in an hour`);
  assert.ok(new Set(hour).size >= 5, 'at least five different tunes in the hour');
});

test('a small game takes the music and gives it back: the playlist goes on where it was, it does not jump on', () => {
  const m = fakeMusic(), st = S.create({music: m, tracks: T, store: store(), rnd: seeded(5)});
  const first = play(st, m, 30)[0];
  // Ten minutes of minigolf: the playlist is not asked.
  for (let t = 0; t < 600; t += .25) {st.idle();m.play('minigolf');m.run(.25);}
  const back = play(st, m, 20);
  assert.deepEqual(back, [first], 'the same tune goes on');
  const left = T[first].seconds - 30 - 20;
  const rest = play(st, m, left + 10).filter(Boolean);
  assert.equal(rest.length, 2, 'and it ends after the rest of its length, not at once');
});

test('the skip button: the next tune at once (no breath), the tune before comes back with "previous"', () => {
  const m = fakeMusic(), st = S.create({music: m, tracks: T, store: store(), rnd: seeded(11)});
  const a = play(st, m, 10)[0];
  const b = st.skip();
  assert.ok(b && b.name !== a && b.title && b.artist);
  assert.equal(st.tick(false, () => DAY), b.name, 'it plays at once');
  play(st, m, 10);
  const c = st.skip();assert.ok(c.name !== b.name && c.name !== a, 'not one of the last two');
  assert.equal(st.prev().name, b.name);
  assert.equal(st.tick(false, () => DAY), b.name);
  // With one tune picked, skip moves the pick to the next tune in the list and saves it.
  st.setPick('main');assert.equal(st.skip().name, 'morning');assert.equal(st.pick, 'morning');assert.equal(st.prev().name, 'main');
  st.setPick('off');assert.equal(st.skip(), null);
});

test('the car radio: the station\'s tunes in the car, the station is kept, the walking tune comes back on foot', () => {
  const m = fakeMusic(), stations = [], st = S.create({music: m, tracks: T, store: store(), rnd: seeded(2), onStation: s => stations.push(s.id)}), events = [];
  const walk = play(st, m, 20)[0];
  st.onChange(e => events.push(e.why));
  const car = play(st, m, 20, true)[0];
  assert.ok(S.STATIONS[0].tracks.includes(car), 'the first station is Neon 108');
  assert.equal(st.station, 'neon');assert.equal(st.now().radio, true);assert.equal(st.now().station.name, 'Neon 108');
  assert.deepEqual(events, ['radio']);
  // The next station: a short gap for the tuning noise, then one of its tunes.
  assert.equal(st.nextStation().id, 'lofi');
  assert.deepEqual(stations, ['lofi']);
  const lofi = play(st, m, 20, true);
  assert.equal(lofi[0], null);assert.ok(S.STATIONS[1].tracks.includes(lofi[1]));assert.notEqual(lofi[1], walk, 'not the tune the walk was on');
  // Out of the car: the walking tune, where it was. Back in: the same station and its tune.
  assert.deepEqual(play(st, m, 10, false), [walk]);
  assert.deepEqual(play(st, m, 10, true), [lofi[1]]);
  assert.equal(st.station, 'lofi');
  // A station's tune ends: another tune of the same station.
  const more = play(st, m, 400, true).filter(Boolean);
  assert.ok(more.length >= 2);for (const n of more) assert.ok(S.STATIONS[1].tracks.includes(n));
  // Radio off: silence in the car, the walking tune on foot; skip does nothing in the car.
  st.nextStation();assert.equal(st.nextStation().id, 'off');
  play(st, m, 3, true);
  assert.equal(st.tick(true, () => DAY), null);assert.equal(st.skip(), null);
  assert.equal(st.tick(false, () => DAY), walk);
  assert.equal(st.nextStation().id, 'neon', 'and round again');
  // The station is for the session only: nothing about it is saved.
  const st2 = S.create({music: fakeMusic(), tracks: T, store: store()});assert.equal(st2.station, null);
});

test('the test hook jumps near a tune\'s end; the rule that changes the tune is the same', () => {
  const m = fakeMusic(), st = S.create({music: m, tracks: T, store: store(), rnd: seeded(9)});
  const a = play(st, m, 12)[0];
  const j = st.test.nearEnd(2);
  assert.equal(j.name, a);assert.ok(j.endsIn > 5 && j.endsIn < 30, `ends in ${j.endsIn} s`);
  const heard = play(st, m, j.endsIn + 4);
  assert.equal(heard[0], a);assert.equal(heard[1], null);assert.ok(heard[2] && heard[2] !== a);
});

test('the phone\'s Music app: now playing, next and before, the mode and the list', () => {
  const m = fakeMusic(), st = S.create({music: m, tracks: T, store: store(), rnd: seeded(4)});
  const a = play(st, m, 5)[0];
  let items = st.phoneItems();
  assert.ok(st.phoneTitle().includes(T[a].title));
  assert.ok(items[0].text.includes(T[a].title) && items[0].sub.includes(T[a].artist) && items[0].off);
  assert.equal(items.filter(i => i.text.startsWith('○ ') || i.text.startsWith('● ')).length, 13, 'Automatic, eleven tunes, Off');
  assert.ok(items.find(i => i.text === '● Automatic'));
  items.find(i => i.text.includes('Next tune')).act();
  assert.notEqual(st.now().name, a);
  items.find(i => i.text.includes('Seterdans')).act();
  assert.equal(st.pick, 'folk');
  assert.ok(st.phoneItems().find(i => i.text === '● Seterdans'));
  st.phoneItems().find(i => i.text.endsWith('Off')).act();
  assert.equal(st.pick, 'off');assert.ok(st.phoneTitle().includes('off'));
  assert.ok(!st.phoneItems().some(i => i.text.includes('Next tune')));
  // In the car the app has a line for the station.
  st.setPick('auto');play(st, m, 3, true);
  const radio = st.phoneItems().find(i => i.text.includes('Neon 108'));
  assert.ok(radio);radio.act();assert.equal(st.station, 'lofi');
});

test('the tuning noise between stations is a one-shot: every source stops and it takes itself off the output', () => {
  const made = [], node = x => Object.assign({connect(d) {this.to = d;return d;}, disconnect() {this.off = true;}}, x);
  const p = () => ({value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}});
  const src = () => {const s = node({start(t) {this.t0 = t;}, stop(t) {this.t1 = t;}, frequency: p()});made.push(s);return s;};
  const amps = [], ctx = {sampleRate: 8000, createBuffer: (c, len) => ({getChannelData: () => new Float32Array(len)}), createBufferSource: src, createOscillator: src,
    createBiquadFilter: () => node({frequency: p(), Q: p()}), createGain: () => {const g = node({gain: p()});amps.push(g);return g;}};
  const out = {};
  const dur = S.tuneNoise(ctx, out, 10, 1);
  assert.ok(dur > .2 && dur < 1);
  assert.equal(made.length, 2);
  for (const s of made) assert.ok(s.t0 === 10 && s.t1 > 10 && s.t1 <= 10 + dur + .05);
  const last = amps.find(g => g.to === out);assert.ok(last, 'one node goes to the output');
  made.find(s => s.onended).onended();
  assert.equal(last.off, true, 'and it is disconnected when the sound has ended');
});

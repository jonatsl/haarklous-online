// Issue #262: seasons you can choose (Conditions), Christmas, the northern lights: the pure parts.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../game-seasons.js');
const X = require('../game-xmas.js');
const W = require('../game-weather.js');

const mem = (init = {}) => {const m = new Map(Object.entries(init));return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m};};

test('season from a date (Oslo)', () => {
  assert.equal(S.seasonOf(1, 15), 'winter');
  assert.equal(S.seasonOf(3, 31), 'winter');
  assert.equal(S.seasonOf(4, 10), 'winter');
  assert.equal(S.seasonOf(4, 20), 'spring');
  assert.equal(S.seasonOf(5, 17), 'spring');
  assert.equal(S.seasonOf(7, 1), 'summer');
  assert.equal(S.seasonOf(9, 20), 'autumn');
  assert.equal(S.seasonOf(11, 10), 'autumn');
  assert.equal(S.seasonOf(11, 25), 'christmas');
  assert.equal(S.seasonOf(12, 24), 'christmas');
});

test('the look of each season: summer is all zero (the game as before)', () => {
  const sum = S.look(7, 10);
  assert.deepEqual(sum, {bare: 0, autumn: 0, spring: 0, blossom: 0, grass: [0, 0, 0]});
  const spr = S.look(5, 14);assert.equal(spr.bare, 0);assert.ok(spr.spring > .5);assert.ok(spr.blossom > .9);assert.ok(spr.grass[0] > .5);
  const aut = S.look(10, 14);assert.equal(aut.bare, 0);assert.ok(aut.autumn > .9);assert.ok(aut.grass[1] > .9);
  const win = S.look(1, 22);assert.equal(win.bare, 1);assert.equal(win.grass[2], 1);
  const dec = S.look(12, 14);assert.equal(dec.bare, 1);assert.equal(dec.grass[2], 1);
  // every season's day in My choice is the season it says
  for (const s of S.SEASONS) {const {month, day} = S.dateOf(s);assert.equal(S.seasonOf(month, day), s === 'may17' ? 'spring' : s, s);}// 17 May (issue #258) is a spring day
  // smooth through the year: no value outside 0..1
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d += 3) {const l = S.look(m, d);for (const v of [l.bare, l.autumn, l.spring, l.blossom, ...l.grass]) assert.ok(v >= 0 && v <= 1, `${m}/${d}`);}
});

test('daylight length by date', () => {
  const mid = S.daylight(6, 21), dark = S.daylight(12, 21), eq = S.daylight(3, 20);
  assert.ok(mid > 18.4 && mid < 19.2, `midsummer ${mid}`);
  assert.ok(dark > 5.7 && dark < 6.3, `midwinter ${dark}`);
  assert.ok(eq > 11.9 && eq < 12.5, `equinox ${eq}`);
});

test('Christmas: lights from 20 November to Twelfth Night, the market to 30 December', () => {
  assert.deepEqual(S.christmas(11, 19), {lights: false, market: false});
  assert.deepEqual(S.christmas(11, 20), {lights: true, market: true});
  assert.deepEqual(S.christmas(12, 31), {lights: true, market: false});
  assert.deepEqual(S.christmas(1, 6), {lights: true, market: false});
  assert.deepEqual(S.christmas(1, 7), {lights: false, market: false});
});

test('the northern lights: seeded by the night, more often in winter, the same for everyone', () => {
  const at = (y, m, d, h) => Date.UTC(y, m - 1, d, h);
  // the same night from 18:00 to 06:00 next morning (Oslo) is one key
  const a = S.auroraNight(at(2026, 12, 4, 19)), b = S.auroraNight(at(2026, 12, 5, 4));
  assert.equal(a.key, 20261204);assert.equal(b.key, 20261204);assert.deepEqual(a, b);
  assert.equal(S.auroraNight(at(2026, 12, 5, 13)).key, 20261205);
  // how many nights a year: more in the dark half of the year
  let win = 0, sum = 0;
  for (let y = 2026; y < 2036; y++) for (let d = 1; d <= 28; d++) {
    if (S.auroraNight(at(y, 1, d, 22)).on) win++;if (S.auroraNight(at(y, 12, d, 22)).on) win++;
    if (S.auroraNight(at(y, 6, d, 22)).on) sum++;if (S.auroraNight(at(y, 7, d, 22)).on) sum++;
  }
  assert.ok(win > 40 && win < 130, `winter nights ${win} of 560`);
  assert.ok(sum < 25, `summer nights ${sum} of 560`);
  assert.ok(win > sum * 4);
  // strength 0.55..1 on a night with them
  for (let d = 1; d <= 300; d++) {const n = S.auroraNight(at(2027, 1, 1, 22) + d * 864e5);if (n.on) assert.ok(n.strength >= .55 && n.strength <= 1);else assert.equal(n.strength, 0);}
  // only in a dark, clear sky
  assert.equal(S.auroraLevel({night: 1, clouds: 0, on: false}), 0);
  assert.equal(S.auroraLevel({night: 0, clouds: 0, on: true}), 0);
  assert.equal(S.auroraLevel({night: 1, clouds: 1, on: true}), 0);
  assert.equal(S.auroraLevel({night: 1, clouds: 0, kind: 'snow', on: true}), 0);
  assert.equal(S.auroraLevel({night: 1, clouds: 0, kind: 'clear', on: true, strength: 1}), 1);
  assert.ok(S.auroraLevel({night: 1, clouds: .4, kind: 'partly', on: true}) > .3);
});

test('the setting: defaults, the move from the old Real light, saving', () => {
  assert.deepEqual(S.read(mem()), {v: 1, mode: 'mine', season: 'summer', weather: 'real', time: 'day', aurora: false});
  assert.equal(S.read(mem({'haarklous-real-light-v1': 'on'})).mode, 'real');
  assert.equal(S.read(mem({'haarklous-real-light-v1': 'off'})).mode, 'mine');
  const st = mem({'haarklous-real-light-v1': 'on'});
  S.write(st, {mode: 'mine', season: 'autumn', weather: 'rain', time: '19', aurora: true});
  assert.deepEqual(S.read(st), {v: 1, mode: 'mine', season: 'autumn', weather: 'rain', time: '19', aurora: true});// (the new key wins)
  S.write(st, {mode: 'nonsense', season: 'monsoon', weather: 'hail', time: 25});
  assert.deepEqual(S.read(st), {v: 1, mode: 'mine', season: 'summer', weather: 'real', time: 'day', aurora: false});
  assert.deepEqual(S.read(mem({[S.KEY]: '{broken'})), S.defaults());
  assert.ok(require('../game-progress.js').SETTINGS.includes(S.KEY), 'the setting goes with the account');
});

test('My choice weather: a state the game reads like the real one', () => {
  for (const k of S.WEATHERS.filter(k => k !== 'real')) for (const s of S.SEASONS) {
    const w = S.preset(k, s);assert.ok(w && w.mine);assert.ok(Number.isFinite(w.temp));assert.ok(w.clouds >= 0 && w.clouds <= 1);
    assert.ok(['clear', 'partly', 'cloudy', 'rain', 'snow', 'fog'].includes(w.kind));assert.ok(W.describe(w).length > 5);
  }
  assert.ok(S.preset('snow', 'summer').temp < 0);assert.ok(S.preset('rain', 'winter').temp > 2);assert.ok(S.preset('clear', 'winter').temp < 0);
  assert.equal(S.preset('real', 'summer'), null);
});

test('Christmas lights across the streets, the market layout', () => {
  // a straight 100 m way: lights every 17 m, starting half a step in, across it
  const g = X.garlands([[6, 0, 0, 100, 0]]);
  assert.equal(g.length, 6);assert.ok(Math.abs(g[0][0] - 8.5) < 1e-9);assert.ok(Math.abs(g[1][0] - g[0][0] - 17) < 1e-9);
  assert.deepEqual(g[0].slice(2), [-0, 1, 6]);
  // the step carries over the way's corners and short pieces
  const g2 = X.garlands([[6, 0, 0, 3, 0, 20, 0, 60, 0]]);const xs = g2.map(p => p[0]);
  for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i] - xs[i - 1] - 17) < 1e-9, xs.join());
  // the data: every street has lights, every tree a place
  global.window = global.window || {};require('../seasons-data.js');require('../sports-data.js');
  const D = global.window.SEASONS_DATA;assert.ok(D.streets.length >= 5);assert.ok(D.trees.length >= 4);
  for (const [name, ways] of D.streets) assert.ok(X.garlands(ways).length > 10, name);
  const M = X.marketLayout(global.window.SPORTS.rinks.find(r => r.name === 'Spikersuppa').ring);
  assert.equal(M.stalls.length, 10);assert.ok(M.ns < 0, 'the lane is on the Karl Johan (north) side');
  // the stalls do not overlap each other, and gløgg and waffles are sold there
  for (let i = 0; i < M.stalls.length; i++) for (let j = i + 1; j < M.stalls.length; j++) assert.ok(Math.hypot(M.stalls[i].x - M.stalls[j].x, M.stalls[i].s - M.stalls[j].s) > 3.6);
  assert.ok(M.stalls.some(s => s.kind === 'glogg') && M.stalls.some(s => s.kind === 'vaffel'));
  // each stall faces the lane
  for (const s of M.stalls) {const toLane = (M.cx + M.nx * M.lane - s.x) * M.nx + (M.cs + M.ns * M.lane - s.s) * M.ns;assert.ok(toLane * (s.fx * M.nx + s.fs * M.ns) > 0);}
  // the market is about 3 km south-west of Haarklous plass, by Karl Johans gate
  assert.ok(M.cx < -2000 && M.cx > -2400 && M.cs > 2400 && M.cs < 2600);
});

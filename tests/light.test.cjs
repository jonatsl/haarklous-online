const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../game-light.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test("Oslo's clock: winter and summer time by the EU rule, whatever the PC's time zone", () => {
  assert.equal(L.osloOffset(Date.parse('2026-12-03T12:00:00Z')), 60);
  assert.equal(L.osloOffset(Date.parse('2026-07-01T12:00:00Z')), 120);
  // 2026: summer time from Sunday 29 March 01:00 UTC to Sunday 25 October 01:00 UTC.
  assert.equal(L.osloOffset(Date.parse('2026-03-29T00:59:00Z')), 60);assert.equal(L.osloOffset(Date.parse('2026-03-29T01:00:00Z')), 120);
  assert.equal(L.osloOffset(Date.parse('2026-10-25T00:59:00Z')), 120);assert.equal(L.osloOffset(Date.parse('2026-10-25T01:00:00Z')), 60);
  near(L.osloHour(Date.parse('2026-12-03T21:30:00Z')), 22.5, 1e-9, 'winter hour');
  near(L.osloHour(Date.parse('2026-06-21T21:30:00Z')), 23.5, 1e-9, 'summer hour');
  // The test override: 22:00 on the Oslo day of a moment.
  assert.equal(new Date(L.atOsloHour(22, Date.parse('2026-12-03T08:00:00Z'))).toISOString(), '2026-12-03T21:00:00.000Z');
  assert.equal(new Date(L.atOsloHour(9.5, Date.parse('2026-07-10T23:30:00Z'))).toISOString(), '2026-07-11T07:30:00.000Z');
});

test('the sun over Haarklous plass', () => {
  // Midsummer: highest about 53.5° (90 − 59.94 + 23.44) at about 13:20 summer time, in the south.
  let best = {el: -90};for (let m = 0; m < 24 * 60; m += 2) {const t = Date.parse('2026-06-21T00:00:00Z') + m * 60000, s = L.sun(t);if (s.el > best.el) best = {...s, t};}
  near(best.el, 53.5, .4, 'midsummer noon height');near(best.az, 180, 1.5, 'midsummer noon direction');near(L.osloHour(best.t), 13.3, .15, 'solar noon in summer time');
  // 3 December: low (about 8° at noon: the sun is 22° south of the equator); sunrise about 08:55 and sunset about 15:15 Oslo time; deep night at 22:00.
  near(L.sun(L.atOsloHour(12.25, Date.parse('2026-12-03T10:00:00Z'))).el, 8, .6, 'December noon');
  const rise = L.sun(L.atOsloHour(8.9, Date.parse('2026-12-03T10:00:00Z'))), set = L.sun(L.atOsloHour(15.25, Date.parse('2026-12-03T10:00:00Z')));
  near(rise.el, 0, 1.2, 'sunrise');near(set.el, 0, 1.2, 'sunset');assert.ok(rise.az > 120 && rise.az < 150, 'rises in the south-east');assert.ok(set.az > 210 && set.az < 240, 'sets in the south-west');
  assert.equal(L.phase(L.sun(L.atOsloHour(22, Date.parse('2026-12-03T10:00:00Z'))).el), 'night');
  assert.equal(L.phase(-3), 'civil');assert.equal(L.phase(-9), 'nautical');assert.equal(L.phase(5), 'day');
});

test('the moon: full and new, and the eclipse of 8 April 2024', () => {
  assert.ok(L.moon(Date.parse('2024-04-23T23:49:00Z')).fraction > .98, 'full moon 23 April 2024');
  const eclipse = Date.parse('2024-04-08T18:18:00Z'), m = L.moon(eclipse, 25.3, -104.1), s = L.sun(eclipse, 25.3, -104.1);
  assert.ok(m.fraction < .01, 'new moon');const dir = p => [Math.cos(p.el * Math.PI / 180) * Math.sin(p.az * Math.PI / 180), Math.sin(p.el * Math.PI / 180), Math.cos(p.el * Math.PI / 180) * Math.cos(p.az * Math.PI / 180)];
  const [a, b] = [dir(m), dir(s)];near(Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 180 / Math.PI, 0, 2, 'moon in front of the sun (within 2°, no parallax in the simple formula)');
  assert.equal(L.moon(Date.parse('2024-04-12T20:00:00Z')).waxing, true);assert.equal(L.moon(Date.parse('2024-04-28T20:00:00Z')).waxing, false);
});

test('day, dusk and night light', () => {
  const day = L.light({sunEl: 38}), dusk = L.light({sunEl: -4}), night = L.light({sunEl: -30}), cloudyNight = L.light({sunEl: -30, overcast: 1});
  near(day.day, 1, 1e-9, 'day weight');assert.equal(day.lights, 0);near(day.exposure, 1.05, 1e-9, 'day exposure');near(day.sun, 1, .01, 'full sun');
  assert.ok(dusk.twilight > .5 && dusk.sun === 0 && dusk.lights > .5, 'dusk: twilight, no sun, the lights are coming on');
  near(night.night, 1, 1e-9, 'night weight');assert.equal(night.lights, 1);assert.ok(night.sky > .15 && night.sky < .5, 'you can still see at night');assert.ok(night.exposure > 1.5);
  assert.ok(night.stars > .9 && cloudyNight.stars === 0, 'stars only under a clear sky');assert.ok(cloudyNight.glow === 1 && cloudyNight.sky > night.sky, 'the city lights a cloudy night');
  assert.ok(L.light({sunEl: -30, hour: 3}).share < L.light({sunEl: -30, hour: 21}).share, 'fewer windows lit at 3 at night');
  assert.ok(L.light({sunEl: -30, moonEl: 40, moonFraction: 1}).moon > .9 && L.light({sunEl: -30, moonEl: 40, moonFraction: 1, overcast: 1}).moon < .2, 'moonlight, unless it is cloudy');
  assert.ok(L.light({sunEl: -30, snow: 1}).sky > night.sky, 'snow makes a night brighter');
});

test('snow on the ground: settles while it snows, melts slowly when it is warm', () => {
  const step = (c, min, w) => L.snowStep(c, min * 60, w);
  assert.equal(step(.5, 1, {mode: 'off'}), 0);assert.equal(step(0, 1, {mode: 'always'}), 1);
  const snow = {kind: 'snow', intensity: .65, temp: -2};
  assert.ok(step(0, 10, snow) > .3 && step(0, 10, snow) < .7, 'half white after ten minutes of snow');assert.equal(step(0, 40, snow), 1);
  assert.ok(step(0, 10, {...snow, intensity: .95}) > step(0, 10, {...snow, intensity: .35}), 'heavy snow settles faster');
  assert.equal(step(0, 30, {...snow, temp: 4}), 0, 'snow at 4 °C does not settle');
  assert.equal(step(.8, 600, {kind: 'cloudy', temp: -5}), .8, 'frost keeps it');
  assert.ok(step(1, 60, {kind: 'clear', temp: 2}) > .7, 'slow melting at 2 °C');assert.ok(step(1, 60, {kind: 'clear', temp: 8}) < step(1, 60, {kind: 'clear', temp: 2}), 'faster when warmer');
  assert.ok(step(1, 60, {kind: 'rain', intensity: .65, temp: 5}) < step(1, 60, {kind: 'cloudy', temp: 5}), 'rain melts it faster');
  assert.equal(step(.6, 120, {kind: 'clear', temp: null}), .6, 'no temperature: no melting');
  assert.deepEqual(L.SNOW_MODES, ['off', 'auto', 'always']);
});

test('night lights: windows on every wall and lamps along the streets', () => {
  const N = require('../night-lights.js');
  // A 20 m x 10 m block, 4 storeys: about 76 bays of 3.2 m; a point for each of the ~36 % that can be lit, 0.7 m outside its wall.
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]], w = N.windowLights([{ring, base: 0, top: 12}]);
  const n = w.pos.length / 3, late = [];for (let i = 0; i < n; i++) if (w.info[i * 3 + 1] < .45) late.push(i);
  assert.ok(n >= 15 && n <= 40, `${n} windows`);assert.ok(w.info.every((v, i) => i % 3 !== 1 || v < 1));assert.ok(late.length > n * .2 && late.length < n * .7, `${late.length} of ${n} still lit late at night`);
  for (let i = 0; i < n; i++) {const x = w.pos[i * 3], s = w.pos[i * 3 + 2], out = Math.min(Math.abs(x), Math.abs(x - 20), Math.abs(s), Math.abs(s - 10));assert.ok(out > .5 && out < .9, 'just outside a wall');assert.equal(w.info[i * 3 + 2], 4);}
  assert.deepEqual(N.windowLights([{ring, base: 0, top: 12}]), w, 'stable: the same windows lit every time');
  const tall = N.windowLights([{ring, base: 0, top: 60}]);assert.ok(tall.info.some((v, i) => i % 3 === 2 && v === 1), 'a blinking red light on a tall roof');
  // A 280 m street gets about ten lamps hung over it; a mapped lamp keeps the made-up ones 12 m away.
  const road = {k: 'residential', p: [0, 0, 280, 0]};
  const lamps = N.roadLamps([road]);assert.ok(lamps.length >= 9 && lamps.length <= 12, `${lamps.length} lamps`);
  assert.ok(N.roadLamps([road], {avoid: [140, 0]}).every(l => Math.hypot(l.x - 140, l.s) >= 12));
});

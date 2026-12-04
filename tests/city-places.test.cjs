// Issue #254: Oslo S fast travel, the Ullevaal penalties, the Akershus ghost walk, the Botanical garden and MUNCH (pure part).
const test = require('node:test'), assert = require('node:assert');
const CP = require('../city-places.js');
const seeded = (k = 7) => () => {k = (k * 16807) % 2147483647;return k / 2147483647;};

test('every station is on a line from Oslo S, and Oslo S reaches every station', () => {
  const from = CP.trips('oslos'), ids = new Set(from.map(t => t.to));
  for (const s of CP.STATIONS) if (s.id !== 'oslos') assert.ok(ids.has(s.id), s.name);
  assert.ok(ids.has('airport'));
  for (const t of from) {assert.ok(t.min > 0);assert.ok(CP.rideSeconds(t) >= 5 && CP.rideSeconds(t) <= 14);assert.ok(CP.fare(t) > 0);}
});
test('Flytoget is faster and stops at fewer stations; it never goes to Bryn', () => {
  const from = CP.trips('oslos'), local = from.find(t => t.to === 'lysaker' && !t.fly), fly = from.find(t => t.to === 'lysaker' && t.fly);
  assert.ok(local && fly);assert.ok(fly.min < local.min);assert.ok(!fly.via.includes('stabekk'));assert.ok(!from.some(t => t.fly && t.to === 'stabekk'));assert.ok(CP.rideSeconds(fly) < CP.rideSeconds(local));
  assert.ok(!from.some(t => t.fly && t.to === 'bryn'));
  assert.strictEqual(CP.fare(from.find(t => t.airport)), CP.FARE.flyAirport);assert.strictEqual(CP.fare(local), CP.FARE.ruter);
});
test('from a station you can ride back to Oslo S and on; no airport train back from the airport', () => {
  const t = CP.trips('skoyen');
  assert.ok(t.some(x => x.to === 'oslos' && !x.fly));assert.ok(t.some(x => x.to === 'oslos' && x.fly));
  assert.ok(t.some(x => x.to === 'hovik'));assert.ok(t.find(x => x.to === 'oslos' && !x.fly).via.includes('nth'));
  assert.ok(CP.trips('bryn').some(x => x.to === 'nyland'));assert.ok(CP.trips('kjelsas').some(x => x.to === 'oslos'));
});
test('the departure board is sorted, in the future, in Oslo time', () => {
  const ms = Date.UTC(2026, 11, 4, 13, 2, 30), d = CP.departures(ms, 8);
  assert.strictEqual(d.length, 8);for (let i = 1; i < d.length; i++) assert.ok(d[i].ms >= d[i - 1].ms);
  assert.ok(d[0].ms >= ms - 60e3);assert.match(d[0].time, /^14:\d\d$/);// winter: UTC+1
  assert.strictEqual(CP.hhmm(Date.UTC(2026, 6, 1, 10, 0)), '12:00');// summer: UTC+2
  assert.ok(CP.nextFrom(ms, 'FLYa', 'oslos') >= ms - 60e3);
});
test('the keeper reads a player who always shoots to the same corner', () => {
  let left = 0;const r = seeded();
  for (let i = 0; i < 300; i++) if (CP.keeperDive([0, 0, 0, 0], r).side === 0) left++;
  assert.ok(left / 300 > .7, `dives left ${left}/300`);
  let mid = 0;for (let i = 0; i < 300; i++) if (CP.keeperDive([], r).side === 1) mid++;assert.ok(mid > 30 && mid < 140);
});
test('shots: wide, over, the post, a save in the middle, a goal in the far corner', () => {
  const r = () => .5;
  assert.strictEqual(CP.shotOutcome({u: 4.2, h: 1, speed: 25}, {side: 0}, r), 'wide');
  assert.strictEqual(CP.shotOutcome({u: 0, h: 2.9, speed: 25}, {side: 1}, r), 'over');
  assert.strictEqual(CP.shotOutcome({u: 3.6, h: 1, speed: 25}, {side: 0}, r), 'post');
  assert.strictEqual(CP.shotOutcome({u: .3, h: 1, speed: 20}, {side: 1}, r), 'save');
  assert.strictEqual(CP.shotOutcome({u: 3.0, h: .4, speed: 26}, {side: 0}, r), 'goal');
  assert.strictEqual(CP.shotOutcome({u: -2.2, h: .5, speed: 18}, {side: 0}, r), 'save');
  // a perfect release lands near the aim; a bad one scatters and a very hard one goes over
  const f = CP.shotFlight({u: -2.5, h: .6, power: .72, sweet: 0}, () => .5);assert.ok(Math.abs(f.u + 2.5) < .01 && f.speed > 20);
  assert.ok(CP.shotFlight({u: 0, h: 1.5, power: 1, sweet: 1}, () => .5).h > 2.44);
});
test('in goal: the right side in time saves most; too early and the taker goes the other way', () => {
  const shot = {side: 0, u: -2.4, h: .5, speed: 24};
  assert.strictEqual(CP.saveOutcome({side: 0, t: 0}, shot, () => .3), 'save');
  assert.strictEqual(CP.saveOutcome({side: 2, t: 0}, shot, () => .3), 'goal');
  assert.strictEqual(CP.saveOutcome({side: 0, t: -.6}, shot, () => .3), 'goal');
  assert.strictEqual(CP.saveOutcome(null, shot, () => .3), 'goal');
  for (let i = 0; i < 50; i++) {const s = CP.aiShot(Math.random, 1);assert.ok([0, 1, 2].includes(s.side) && Math.abs(s.u) < 3.66 && s.h >= 0 && s.h < 2.44);}
});
test('the shoot-out: five shots, five saves, early end, sudden death', () => {
  let S = new CP.Shootout();for (let i = 0; i < 5; i++) S.shot('goal', 0);
  assert.strictEqual(S.phase, 'save');for (let i = 0; i < 4; i++) S.faced('save');
  assert.ok(S.done && S.won, 'five goals, four saves: they cannot catch up');
  S = new CP.Shootout();for (let i = 0; i < 5; i++) S.shot('save');S.faced('goal');assert.ok(S.done && !S.won);
  S = new CP.Shootout();for (let i = 0; i < 5; i++) S.shot(i < 3 ? 'goal' : 'save');for (let i = 0; i < 5; i++) S.faced(i < 3 ? 'goal' : 'save');
  assert.ok(!S.done);assert.strictEqual(S.phase, 'shoot');assert.ok(!S.suddenDeath);
  S.shot('goal');assert.strictEqual(S.phase, 'save');assert.ok(S.suddenDeath);S.faced('save');assert.ok(S.done && S.won);
  S = new CP.Shootout();for (let k = 0; k < 10; k++) {S.shot('goal');S.done || S.phase === 'save' ? 0 : 0;}
  for (let i = 0; i < 10 && !S.done; i++) {if (S.phase === 'shoot') S.shot('goal');else S.faced('goal');}
});
test('match day: weekend afternoons in Oslo', () => {
  assert.ok(CP.matchDay(Date.UTC(2026, 11, 5, 14)));// Saturday 15:00
  assert.ok(!CP.matchDay(Date.UTC(2026, 11, 4, 14)));// Friday
  assert.ok(!CP.matchDay(Date.UTC(2026, 11, 6, 22, 30)));// Sunday 23:30
});
test('the ghost walk: 6 to 8 stops, two sentences at most, one quiet stop without a ghost', () => {
  const S = CP.GHOST.stops;assert.ok(S.length >= 6 && S.length <= 8);
  for (const s of S) {for (const t of [s.day, s.night]) assert.ok(t.split(/[.!?]( |$)/).filter(x => x && x.trim().length > 2).length <= 2, t);}
  assert.ok(S.some(s => s.quiet && !s.scare));
  for (let i = 1; i < S.length; i++) {const d = Math.hypot(S[i].at[0] - S[i - 1].at[0], S[i].at[1] - S[i - 1].at[1]);assert.ok(d > 20 && d < 200, `${S[i].id} ${d}`);}
  assert.ok(CP.isNight(.1) && !CP.isNight(.8));
});
test('the garden, the painting outline and the save', () => {
  assert.ok(CP.GARDEN.trees.length >= 6);assert.strictEqual(new Set(CP.GARDEN.trees.map(t => t.id)).size, CP.GARDEN.trees.length);
  const O = CP.outline();assert.ok(O.length > 20);for (const s of O) for (const [x, y] of s) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
  const mem = {}, store = {getItem: k => mem[k] ?? null, setItem: (k, v) => {mem[k] = v;}};
  const s = CP.readSave(store);s.garden.trees.push('lime');s.pens.wins = 2;CP.writeSave(store, s);
  const t = CP.readSave(store);assert.deepStrictEqual(t.garden.trees, ['lime']);assert.strictEqual(t.pens.wins, 2);
  const m = CP.mergeSave({v: 1, garden: {trees: ['lime']}, pens: {wins: 1}}, {v: 1, garden: {trees: ['pine']}, pens: {wins: 3}});
  assert.deepStrictEqual(m.garden.trees.sort(), ['lime', 'pine']);assert.strictEqual(m.pens.wins, 3);
  assert.deepStrictEqual(CP.readSave({getItem: () => '{bad'}), CP.fresh());
});

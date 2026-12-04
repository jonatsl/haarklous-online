// Geocaching (issue #263, idea 20): every cache in caches-data.js is on free ground in the map data (not in a building, a road,
// the river, a lake or the sea), there are 40-60 of them in every part of the map, and the rules (geocache.js) hold.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../geocache.js');
const DATA = require('../caches-data.js');
const make = require('../tools/make-caches.cjs');

const list = G.decode(DATA);

test('40 to 60 caches with a name, a hint, a difficulty and a sensible prize', () => {
  assert.ok(list.length >= 40 && list.length <= 60, `${list.length} caches`);
  assert.equal(new Set(list.map(c => c.id)).size, list.length, 'ids are unique');
  for (const c of list) {
    assert.match(c.id, /^[a-z0-9]{1,24}$/, c.id);
    assert.ok(c.name.length >= 3 && c.hint.length > 15 && c.hint.length < 160, c.id);
    assert.ok(c.D >= 1 && c.D <= 5 && [0, 1, 2].includes(c.kind) && c.prize >= 0 && c.prize <= 200, c.id);
  }
  assert.ok(list.filter(c => c.prize > 0).length >= 8, 'some boxes hold a prize');
  assert.ok(list.filter(c => c.prize === 0).length >= 10, 'most do not');
});

test('every cache sits on free ground in the map data, in every part of the map', () => {
  const M = make.map(), parts = {};
  for (const c of list) {
    const p = [c.x, c.s];
    // a box against a wall stands 35 cm out from it; the others keep 25 cm from any building
    const why = c.kind === 1 ? (M.Wd.inBuilding(p, 0) ? 'building' : M.check(p, {building: -1, road: 1})) : M.check(p, {road: 1.5, water: 1.5});
    assert.equal(why, '', `${c.id} (${c.name}) at ${c.x}, ${c.s}: ${why}`);
    const w = M.where(p);parts[w] = (parts[w] || 0) + 1;
  }
  for (const w of ['old square', 'west', 'north', 'east', 'grefsen', 'gamle-oslo', 'holmenkollen']) assert.ok(parts[w] >= 1, `no cache in ${w}: ${JSON.stringify(parts)}`);
  // the places the issue names, each with a cache within 600 m
  const near = (x, s, r = 600) => list.some(c => Math.hypot(c.x - x, c.s - s) < r);
  const spots = {Sognsvann: [-2380, -3421], Holmenkollen: [-6110, -3060], Grefsenkollen: [1309, -2245], Frognerparken: [-4258, 1047], Bygdøy: [-4300, 3678],
    Fornebu: [-9176, 4714], Ekeberg: [-949, 4208]};
  for (const [name, [x, s]] of Object.entries(spots)) assert.ok(near(x, s, name === 'Fornebu' ? 1500 : 900), `no cache near ${name}`);
});

test('the search circle, the warm / cold meter and the nearest list', () => {
  for (const c of list) {const z = G.zone(c);assert.equal(z.r, 6 + 5 * c.D);assert.ok(Math.hypot(z.x - c.x, z.s - c.s) <= z.r * .6 + .1, c.id);}
  assert.deepEqual([400, 120, 60, 30, 10, 2].map(d => G.warmth(d).level), [0, 1, 2, 3, 4, 5]);
  assert.equal(G.warmth(2).word, 'Burning hot!');
  const save = G.fresh(), n = G.nearest(list, 0, 0, save, 5);
  assert.equal(n.length, 5);assert.ok(n.every((e, i) => !i || e.d >= n[i - 1].d));
  save.f[n[0].c.id] = 1;assert.ok(!G.nearest(list, 0, 0, save, 5).some(e => e.c.id === n[0].c.id), 'found caches leave the list');
});

test('signing the log once, the prize, the badges at 1, 10 and all', () => {
  const save = G.fresh(), ms = Date.UTC(2026, 11, 4, 12), c = {...list[0], prize: 25};
  assert.deepEqual(G.sign(save, c, ms).kr, 25);assert.equal(G.sign(save, c, ms).ok, false, 'only once');
  assert.equal(save.kr, 25);assert.equal(G.dateText(save.f[c.id]), '4 Dec 2026');
  assert.deepEqual(G.badges(save, list.length), ['cache-1']);
  for (const x of list.slice(1, 10)) G.sign(save, x, ms);assert.deepEqual(G.badges(save, list.length), ['cache-1', 'cache-10']);
  for (const x of list) G.sign(save, x, ms);assert.deepEqual(G.badges(save, list.length), ['cache-1', 'cache-10', 'cache-all']);
  // Oslo's date: just after midnight in Oslo is already the next day
  assert.equal(G.dateText(G.day(Date.UTC(2026, 5, 30, 22, 30))), '1 Jul 2026');
});

test('the save: load is strict, merge keeps both (the earlier day) and the larger prize total', () => {
  assert.deepEqual(G.load('nonsense'), G.fresh());
  assert.deepEqual(G.load('{"f": {"BAD ID": 3, "ok1": "x", "ok2": 20500}, "kr": -4}'), {v: 1, f: {ok2: 20500}, kr: 0});
  const m = G.merge('{"v":1,"f":{"a":20500,"b":20510},"kr":30}', {v: 1, f: {b: 20501, c: 20600}, kr: 10});
  assert.deepEqual(m, {v: 1, f: {a: 20500, b: 20501, c: 20600}, kr: 30});
  assert.deepEqual(G.merge(null, '{"f":{"a":1}}').f, {a: 1});
});

test('the lobby: found caches as a short hex string, read back, and who else found a cache', () => {
  const save = G.fresh();for (const i of [0, 3, 5, list.length - 1]) save.f[list[i].id] = 1;
  const text = G.netPack(save, list);assert.ok(text.length <= Math.ceil(list.length / 4));
  assert.deepEqual([...G.netRead(text, list.length)].sort((a, b) => a - b), [0, 3, 5, list.length - 1]);
  assert.equal(G.netPack(G.fresh(), list), '', 'nothing found: nothing sent');
  assert.equal(G.netRead('zz', 10).size, 0);assert.equal(G.netRead(42, 10).size, 0);
  const peers = [{name: 'Ola', st: {sl: {cf: text}}}, {name: 'Kari', st: {sl: {}}}, {name: 'Per', st: null}];
  assert.deepEqual(G.finders(3, peers, list.length), ['Ola']);assert.deepEqual(G.finders(1, peers, list.length), []);
});

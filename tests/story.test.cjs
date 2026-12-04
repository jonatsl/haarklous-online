// A day in Oslo (issue #263, idea 50): the story chain's data (story-data.js), its rules (story.js) and the game part
// (game-story.js) run with a fake game: the order, skipping a chapter whose feature is not in the build, the seasons, saving.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../story.js');
const DATA = require('../story-data.js');

const root = path.join(__dirname, '..');
// The game modules in this build: the globals the game's files define.
const BUILD = new Set();
for (const f of fs.readdirSync(root).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/\broot\.(Game[A-Z]\w*) = |window\.(Game[A-Z]\w*) = /g)) BUILD.add(m[1] || m[2]);
const inBuild = n => BUILD.has(n);
const memory = (o = {}) => {const m = new Map(Object.entries(o));return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m};};

test('the chapters: real places, short texts, ways to finish, a little pay', () => {
  const ch = DATA.chapters, WAYS = ['stay', 'grow', 'mark', 'hook', 'changed'], HOOKS = ['transit', 'minigame', 'vehicle', 'inside', 'swim', 'glide'];
  assert.equal(new Set(ch.map(c => c.id)).size, ch.length, 'ids are unique');
  assert.ok(DATA.guide && DATA.welcome.length > 20);
  const all = [];
  for (const c of ch) {
    all.push(c);for (const [k, a] of Object.entries(c.alt || {})) {assert.ok(['spring', 'summer', 'autumn', 'winter', 'night', 'day'].includes(k) || /^module:Game\w+$/.test(k), `${c.id}: alt ${k}`);all.push({...c, ...a, id: `${c.id} (${k})`});}
  }
  for (const c of all) {
    assert.match(c.id, /^[a-z]+/);assert.ok(c.title && c.place && c.intro.length > 20 && c.task.length > 10 && c.task.length < 90 && c.arrive && c.outro, c.id);
    assert.ok(Array.isArray(c.at) && c.at.every(Number.isFinite) && c.r >= 10 && c.r <= 150, c.id);
    assert.ok(c.pay >= 10 && c.pay <= 100, `${c.id}: pay ${c.pay}`);
    assert.ok(Array.isArray(c.done) && c.done.length, c.id);
    for (const d of c.done) {
      const ways = Object.keys(d).filter(k => WAYS.includes(k));assert.equal(ways.length, 1, `${c.id}: ${JSON.stringify(d)}`);
      if (d.hook) assert.ok(HOOKS.includes(d.hook), `${c.id}: hook ${d.hook}`);
      if (d.grow) assert.ok(/^haarklous-[a-z0-9-]+-v\d$/.test(d.grow[0]) && typeof d.grow[1] === 'string' && d.grow[2] > 0, c.id);
      if (d.changed) assert.match(d.changed, /^haarklous-[a-z0-9-]+-v\d$/);
    }
    for (const n of c.needs || []) assert.match(n, /^Game\w+(\|Game\w+)*$/);
  }
  // the places are in the played map (the old square, the west tiles, the patches)
  const M = require('../tools/make-caches.cjs').map();
  for (const c of all) assert.ok(M.Wd.walkable(c.at[0], c.at[1]), `${c.id}: ${c.at} is outside the map`);
});

test('12 to 17 chapters can be played in this build; the rest wait for their feature', () => {
  const live = S.live(DATA.chapters, inBuild, {season: 'summer'});
  assert.ok(live.length >= 12 && live.length <= 17, `${live.length} live: ${live.map(c => c.id)}`);// 16 now, 17 with the Fornebu module
  assert.ok(DATA.chapters.length <= 18, `${DATA.chapters.length} chapters in all`);
  // every chapter needs only modules that exist or are named in the issue (other branches)
  const PLANNED = ['GameHarbour', 'GameMuseums', 'GameFornebu', 'GameFurnish', 'GameTraffic'];
  for (const c of DATA.chapters) for (const n of c.needs || []) assert.ok(n.split('|').some(k => inBuild(k) || PLANNED.includes(k)), `${c.id}: ${n}`);
  assert.ok(live.some(c => c.id === 'glide') && live.some(c => c.id === 'grefsen'), 'paragliding and the view are in');
});

test('the order: the next chapter not done, skipping one whose feature is missing, wrapping round to one left earlier', () => {
  const ch = DATA.chapters, save = S.fresh(), ids = () => S.live(ch, inBuild).map(c => c.id);
  assert.equal(S.nextAfter(ch, null, save, inBuild).id, ids()[0]);
  // without the transit module, the coffee chapter is followed by the one after the tram
  const noTram = n => inBuild(n) && n !== 'GameTransit';
  assert.equal(S.nextAfter(ch, 'coffee', save, noTram).id, 'graffiti');
  assert.equal(S.nextAfter(ch, 'coffee', save, inBuild).id, 'tram');
  // 'A|B': either is enough
  assert.ok(S.has(['GameSkatepark|GameRaces'], n => n === 'GameRaces'));assert.ok(!S.has(['GameX|GameY'], () => false));
  // wrapping: everything after done, one early chapter left
  const live = ids(), s2 = {...S.fresh(), done: live.filter(id => id !== live[1])};
  assert.equal(S.nextAfter(ch, live[live.length - 1], s2, inBuild).id, live[1]);
  assert.equal(S.nextAfter(ch, null, {...S.fresh(), done: live}, inBuild), null, 'all done: the end');
});

test('the seasons, night and a module change a chapter', () => {
  const ch = id => DATA.chapters.find(c => c.id === id);
  assert.equal(S.chapter(ch('swim'), {season: 'summer'}).place, 'Frognerbadet');
  for (const season of ['spring', 'autumn', 'winter']) assert.equal(S.chapter(ch('swim'), {season}).place, 'Tøyenbadet');
  assert.equal(S.chapter(ch('north'), {season: 'winter'}).title, 'Korketrekkeren');
  assert.equal(S.chapter(ch('north'), {season: 'summer'}).place, 'Sognsvann');
  assert.equal(S.chapter(ch('north'), {season: 'autumn'}).place, 'Holmenkollbakken');
  assert.match(S.chapter(ch('grefsen'), {night: true}).arrive, /lights/);
  assert.doesNotMatch(S.chapter(ch('grefsen'), {night: false}).arrive, /lights/);
  assert.equal(S.chapter(ch('opera'), {isThere: () => false}).place, 'Operahuset, Bjørvika');
  assert.match(S.chapter(ch('opera'), {isThere: n => n === 'GameHarbour'}).task, /sauna/);
  assert.equal(S.chapter(ch('opera'), {isThere: () => true}).alt, undefined);
  // the Conditions' season: My choice, or the date
  assert.equal(S.seasonOf({mode: 'mine', season: 'christmas'}), 'winter');assert.equal(S.seasonOf({mode: 'mine', season: 'may17'}), 'spring');
  assert.equal(S.seasonOf({mode: 'real'}, new Date(2026, 6, 1)), 'summer');assert.equal(S.seasonOf(null, new Date(2026, 11, 4)), 'winter');
  // every season has 12 or more chapters live (day and night)
  for (const season of ['spring', 'summer', 'autumn', 'winter']) for (const night of [false, true]) assert.ok(S.live(DATA.chapters, inBuild, {season, night}).length >= 12, season);
});

test('done: being there, a game state, a number that grows, a new badge mark, a changed save', () => {
  const store = memory({'haarklous-busking-v1': '{"v":1,"n":2}', 'haarklous-records-v1': '{"marks":{"graffiti":1}}'}), read = k => store.getItem(k);
  const c = {done: [{grow: ['haarklous-busking-v1', 'n', 1]}, {mark: 'busker'}, {stay: 10}, {hook: 'minigame', s: 5}, {changed: 'haarklous-harbour-v1'}]};
  const snap = S.snapshot(c, read);
  assert.equal(S.check(c, snap, read, {}), false);
  assert.equal(S.check(c, snap, read, {stay: 10}), true);
  assert.equal(S.check(c, snap, read, {hooks: {minigame: 4.9}}), false);assert.equal(S.check(c, snap, read, {hooks: {minigame: 5}}), true);
  store.setItem('haarklous-busking-v1', '{"v":1,"n":3}');assert.equal(S.check(c, snap, read), true);store.setItem('haarklous-busking-v1', '{"v":1,"n":2}');
  store.setItem('haarklous-records-v1', '{"marks":{"graffiti":1,"busker":1}}');assert.equal(S.check(c, snap, read), true);
  store.setItem('haarklous-records-v1', '{"marks":{"graffiti":1}}');
  store.setItem('haarklous-harbour-v1', '{"x":1}');assert.equal(S.check(c, snap, read), true);
  // a mark you had before the chapter started does not count
  const g = {done: [{mark: 'graffiti'}]};assert.equal(S.check(g, S.snapshot(g, read), read), false);
  // paths: a.b, a.* (sum), a.# (length); broken saves count as 0
  assert.equal(S.value({a: {b: 3}}, 'a.b'), 3);assert.equal(S.value({n: {x: 2, y: 5}}, 'n.*'), 7);assert.equal(S.value({l: [1, 2]}, 'l.#'), 2);assert.equal(S.value(null, 'a.b'), 0);
  const w = {done: [{grow: ['haarklous-winter-v1', 'n.*', 1]}]}, s0 = S.snapshot(w, () => 'garbage');assert.equal(S.check(w, s0, () => '{"n":{"sled":1}}'), true);
});

test('the save: loaded strictly, two copies merged (every chapter done, the copy further along keeps its place)', () => {
  assert.deepEqual(S.load('nope'), S.fresh());
  const l = S.load({state: 'weird', done: ['a', 'a', 3, 'b'], sk: ['b', 'zz'], kr: -3, at: 'b', phase: 'done'});
  assert.deepEqual([l.state, l.done, l.sk, l.kr, l.phase], ['new', ['a', 'b'], ['b'], 0, 'done']);
  const a = {...S.fresh(), state: 'on', at: 'tram', done: ['coffee'], kr: 30, t0: 5}, b = {...S.fresh(), state: 'paused', offered: 1, at: 'busking', done: ['coffee', 'tram', 'graffiti'], kr: 110, t0: 3};
  const m = S.merge(JSON.stringify(a), b);
  assert.deepEqual([m.state, m.at, m.done, m.kr, m.offered], ['paused', 'busking', ['coffee', 'tram', 'graffiti'], 110, 1]);
  const m2 = S.merge({...b, at: 'swim'}, {...a, done: ['swim'], t0: 9});assert.equal(m2.at, null, 'a chapter the other copy did: on to the next');
  // a skip in one copy, really done in the other: it counts as done
  assert.deepEqual(S.merge({...S.fresh(), done: ['x'], sk: ['x']}, {...S.fresh(), done: ['x']}).sk, []);
});

test('in the game: the offer once, "not now" kept, chapters one after another, pay, pause, leave, skip, the end', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  globalThis.Story = S;globalThis.STORY = DATA;
  for (const n of BUILD) if (!globalThis[n]) globalThis[n] = {};
  require('../game-story.js');
  const store = memory(), notes = [], paid = [], marks = [];let menu = null, wp = null, started = true;
  const player = {x: 0, z: 0, mode: 'foot'}, mode = {v: 'foot'};
  const ctx = {world: {toLocal: (x, z) => ({x, s: z})}, store, player, notice: t => notes.push(t), earn: (k, why) => paid.push([k, why]), waypoint: (x, s) => {wp = x === null ? null : [x, s];},
    menu: {show: m => {menu = m;}, open: false}, cond: () => ({mode: 'mine', season: 'summer'}), night: () => false, started: () => started, busy: () => false, markBadge: id => marks.push(id),
    hooks: {transit: () => mode.v === 'transit', minigame: () => mode.v === 'minigame', vehicle: () => false, inside: () => mode.v === 'inside'}};
  const G = globalThis.GameStory.create(ctx);assert.ok(G);
  const go = (s, dt = .1) => {for (let i = 0; i < s / dt; i++) G.update(dt);};
  const at = c => {player.x = c.at[0];player.z = c.at[1];};
  // the offer: once, a few seconds after the start; "not now" keeps it off and is saved
  go(3);assert.equal(menu, null);go(4);assert.ok(menu, 'offered');
  assert.match(menu.note(), /Mia/);menu.items()[1].act();assert.equal(G.save.state, 'off');assert.equal(JSON.parse(store.getItem(S.KEY)).offered, 1);
  menu = null;go(20);assert.equal(menu, null, 'not asked again');
  const again = globalThis.GameStory.create(ctx);again.update(10);assert.equal(menu, null, 'not asked again after a reload');
  // started later from the menu (the pause menu / the phone)
  G.open();menu.items()[0].act();assert.equal(G.save.state, 'on');
  const live = G.test.liveList();assert.equal(G.save.at, live[0].id);assert.deepEqual(wp, live[0].at);
  assert.ok(notes.at(-1).includes(DATA.welcome), 'the welcome on the first chapter');
  // coffee: walk in (the 'inside' hook for 8 s)
  at(live[0]);go(1);assert.equal(G.save.phase, 'do');mode.v = 'inside';go(9);assert.equal(G.save.phase, 'done');assert.equal(paid.at(-1)[0], live[0].pay);mode.v = 'foot';
  go(7);assert.equal(G.save.at, live[1].id, 'the next chapter after a moment');
  // the tram: riding for 25 s anywhere (not only at the stop)
  mode.v = 'transit';go(26);assert.equal(G.save.phase, 'done');mode.v = 'foot';go(7);assert.equal(G.save.at, live[2].id);
  // pause and go on: the waypoint goes and comes back, nothing is lost
  G.test.pause();assert.equal(wp, null);go(30);assert.equal(G.save.at, live[2].id);G.test.start();assert.deepEqual(wp, S.chapter(live[2], {season: 'summer', isThere: inBuild}).at);
  // a reload during the moment between chapters goes straight on
  at(live[2]);mode.v = 'minigame';go(20);mode.v = 'foot';assert.equal(G.save.phase, 'done');
  const re = globalThis.GameStory.create(ctx);re.update(.1);assert.equal(re.save.at, live[3].id);
  // skip the rest: the end comes, but the badge only without skips
  while (re.save.state === 'on') {re.open();const sk = menu.items().find(i => /Skip/.test(i.label));sk.act();re.update(.1);}
  assert.equal(re.save.state, 'done');assert.equal(re.save.done.length, live.length);assert.deepEqual(marks, [], 'skipped stops: no badge');
  // leave: off, and it can be started again
  re.open();assert.match(menu.items()[0].label, /again/);menu.items()[0].act();assert.equal(re.save.done.length, 0);re.test.leave();assert.equal(re.save.state, 'off');
  // what others see: only your chapter while it runs
  assert.equal(re.localState(), null);re.test.start();assert.deepEqual(re.localState(), {ch: re.save.at});
  void started;
});

test('in the game: a chapter whose feature is missing is skipped without an error', () => {
  globalThis.Story = S;globalThis.STORY = DATA;require('../game-story.js');
  const keep = globalThis.GameTransit;delete globalThis.GameTransit;
  try {
    const store = memory({[S.KEY]: JSON.stringify({...S.fresh(), offered: 1, state: 'on', at: 'tram', done: ['coffee']})});
    const G = globalThis.GameStory.create({world: {toLocal: (x, z) => ({x, s: z})}, store, player: {x: 0, z: 0, mode: 'foot'}, notice() {}, earn() {}, waypoint() {}, menu: {show() {}}, cond: () => null, night: () => false, started: () => true});
    G.update(.1);assert.equal(G.save.at, 'graffiti');
  } finally {globalThis.GameTransit = keep;}
});

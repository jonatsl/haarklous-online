// Odd jobs (issue #225): the job list, the boards, pay, the shared shift, saving, the rats, the street musician, hot dogs,
// the snow / leaves grid, the dog's lead, and the boards' and jobs' places (inside the map, not inside buildings).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const OJ = require('../oddjobs.js');
const DATA = require('../oddjobs-data.js');

test('fifteen jobs, each with a name, a place, pay, a time and a poster title', () => {
  assert.equal(OJ.JOBS.length, 15);
  assert.equal(new Set(OJ.JOBS.map(j => j.id)).size, 15);
  for (const j of OJ.JOBS) {
    for (const f of ['id', 'icon', 'name', 'no', 'where', 'pay', 'text']) assert.ok(j[f] && String(j[f]).length > 1, `${j.id}: ${f}`);
    assert.ok(j.time >= 60 && j.time <= 600, `${j.id}: time`);
    assert.ok(DATA.jobs[j.id], `${j.id} has its place in oddjobs-data.js`);
  }
  assert.ok(OJ.job('rat-rifle') && OJ.job('rat-shovel'), 'the two rat jobs by Akerselva');
  assert.equal(OJ.job('nope'), null);
});

test('every board is placed, the big screen shows all, every job is on at least two boards', () => {
  const placed = new Set(DATA.boards.map(b => b[0]));
  assert.deepEqual([...placed].sort(), Object.keys(OJ.BOARDS).sort());
  for (const b of DATA.boards) assert.ok(['poster', 'column', 'board', 'screen'].includes(b[1]), `${b[0]}: kind`);
  const kinds = new Set(DATA.boards.map(b => b[1]));assert.equal(kinds.size, 4, 'posters, columns, park boards and screens');
  assert.equal(OJ.boardJobs('jernbanetorget').length, 20, 'all fifteen, the two older jobs and the three driver jobs (issue #248)');
  for (const id of ['courier', 'bus', 'tram']) assert.ok(Object.keys(OJ.BOARDS).filter(b => b !== 'jernbanetorget' && OJ.boardJobs(b).includes(id)).length >= 2, `${id} on two boards`);
  for (const j of OJ.JOBS) assert.ok(Object.keys(OJ.BOARDS).filter(b => b !== 'jernbanetorget' && OJ.boardJobs(b).includes(j.id)).length >= 2, `${j.id} on two boards`);
  for (const b of Object.keys(OJ.BOARDS)) for (const id of OJ.boardJobs(b)) assert.ok(OJ.job(id) || OJ.OLD[id], `${b}: ${id}`);
  for (const b of Object.keys(OJ.BOARDS)) if (b !== 'jernbanetorget') assert.ok(OJ.boardJobs(b).length < 9, `${b} shows only some jobs`);
});

test('Christmas trees only from the 1st to the 24th of December', () => {
  const x = OJ.job('xmas');
  assert.ok(OJ.inSeason(x, new Date(2026, 11, 3)));assert.ok(OJ.inSeason(x, new Date(2026, 11, 24)));
  assert.ok(!OJ.inSeason(x, new Date(2026, 11, 25)));assert.ok(!OJ.inSeason(x, new Date(2026, 10, 30)));
  assert.ok(OJ.inSeason(OJ.job('pant'), new Date(2026, 6, 1)));
});

test('pay', () => {
  const P = OJ.PAY;
  assert.equal(P.ratRifle(3), 75);assert.equal(P.ratRifle(10), 300, '50 kr more for ten');
  assert.equal(P.ratShovel(4), 160);assert.equal(P.pant(5, 2), 16);
  assert.equal(P.dog(100), 250);assert.equal(P.dog(50, 1), 160);assert.equal(P.dog(0, 3), 150, 'the tip is never below nothing');assert.equal(P.dog(90, 0, true), 75, 'late: half');
  assert.equal(P.paper(10, 4), 190);assert.equal(P.warden(6), 360);assert.equal(P.graffiti(6), 270);assert.equal(P.flyers(5), 60);
  assert.equal(P.xmas('small'), 60);assert.equal(P.xmas('big'), 140);
  assert.equal(P.clear(1), 200);assert.equal(P.clear(.5), 90);assert.equal(P.clear(0), 0);
  assert.equal(P.river(10, true), 400);assert.equal(P.removal(7, 1), 195);assert.equal(P.removal(0, 1), 0);
  assert.equal(P.cat(false), 300);assert.equal(P.cat(true), 150);
  assert.equal(P.hotdog(0), 30);assert.equal(P.hotdog(30), 20, 'slow: no tip');
});

test('a shift: progress, the time limit (once), finish (once)', () => {
  const s = new OJ.Shift('rat-rifle');
  assert.equal(s.limit, 120);s.add(1, 25);s.add(2, 50);assert.equal(s.n, 3);assert.equal(s.kr, 75);
  assert.equal(s.tick(100), false);assert.equal(s.left, 20);assert.equal(s.tick(25), true);assert.equal(s.tick(1), false, 'only once');assert.ok(s.timeUp);
  const r = s.finish('time');assert.deepEqual({...r, t: 0}, {id: 'rat-rifle', n: 3, kr: 75, t: 0, why: 'time'});
  assert.equal(s.finish('again'), null);assert.equal(s.add(1, 25), 0, 'nothing after the end');
});

test('saving: the best shift, counts, two copies join, badges', () => {
  const save = OJ.fresh();
  assert.deepEqual(OJ.record(save, {id: 'pant', n: 10, kr: 22}), {best: true, old: 0});
  assert.deepEqual(OJ.record(save, {id: 'pant', n: 5, kr: 11}), {best: false, old: 22});
  assert.equal(OJ.record(save, {id: 'cat', n: 0, kr: 0}).best, false, 'nothing earned is never a best');
  assert.equal(save.done.pant, 2);assert.equal(save.done.cat, undefined);assert.equal(save.items.pant, 15);assert.equal(save.kr, 33);
  assert.deepEqual(OJ.marks(save), ['oddjob-first']);
  const back = OJ.load(JSON.stringify(save));assert.deepEqual(back, save);
  assert.deepEqual(OJ.load('not json'), OJ.fresh());
  const other = {v: 1, best: {pant: 30, dog: 200}, done: {pant: 1, dog: 1}, items: {pant: 12}, kr: 230};
  const m = OJ.merge(save, other);
  assert.deepEqual(m.best, {pant: 30, dog: 200});assert.deepEqual(m.done, {pant: 2, dog: 1});assert.equal(m.items.pant, 15);assert.equal(m.kr, 230);
  const all = OJ.fresh();for (const j of OJ.JOBS) OJ.record(all, {id: j.id, n: j.id.startsWith('rat') ? 25 : 1, kr: 10});
  assert.deepEqual(OJ.marks(all), ['oddjob-first', 'oddjob-five', 'oddjob-all', 'oddjob-rats']);
});

// A row of holes along a bank (s = 0), 4 m apart.
const seeded = (a = 5) => () => {a = (a * 16807) % 2147483647;return a / 2147483647;};
const HOLES = Array.from({length: 12}, (_, i) => ({x: i * 4, s: 0}));

test('rats come out of their holes, run from you and hide again', () => {
  const pack = new OJ.RatPack({holes: HOLES, n: 6, rnd: seeded(), maxOut: 3});
  const ev = [];for (let i = 0; i < 100; i++) ev.push(...pack.step(.1, []));
  assert.ok(ev.some(e => e.kind === 'out'), 'some came out');assert.ok(pack.out <= 3, 'never more than maxOut');
  const r = pack.rats.find(q => q.mode === 'out');assert.ok(r, 'a rat is out');
  const you = {x: r.x + 3, s: r.s};const sq = pack.step(.05, [you]);
  assert.ok(sq.some(e => e.kind === 'squeak' && pack.rats[e.i] === r), 'it squeaks');assert.equal(r.mode, 'flee');
  const d0 = Math.hypot(r.x - you.x, r.s - you.s);for (let i = 0; i < 5; i++) pack.step(.05, [you]);
  assert.ok(Math.hypot(r.x - you.x, r.s - you.s) > d0, 'it runs away from you');
  let hid = false;for (let i = 0; i < 300 && !hid; i++) {pack.step(.05, [you]);hid = r.mode === 'hide';}
  assert.ok(hid, 'and hides in a hole');assert.ok(HOLES.some(h => h.x === r.x && h.s === r.s));
});

test('rats: a rifle hit takes it out, a shovel knocks it out, it wakes up, you can sack it', () => {
  const pack = new OJ.RatPack({holes: HOLES, n: 3, rnd: seeded(9)});
  for (const r of pack.rats) {r.mode = 'out';r.to = {x: r.x, s: r.s};r.t = 99;}
  assert.equal(pack.hit(0, 'rifle'), true);assert.equal(pack.rats[0].mode, 'gone');assert.equal(pack.visible(0), false);assert.equal(pack.hit(0), false, 'once');
  assert.equal(pack.hit(1, 'shovel'), true);assert.equal(pack.rats[1].mode, 'stunned');assert.ok(pack.visible(1));
  const ev = [];for (let i = 0; i < 100; i++) ev.push(...pack.step(.1, [{x: 100, s: 100}]));
  assert.ok(ev.some(e => e.kind === 'wake' && e.i === 1), 'it wakes up after a while');
  pack.rats[2].mode = 'out';pack.hit(2, 'shovel');assert.equal(pack.take(2), true);assert.equal(pack.rats[2].mode, 'gone');assert.equal(pack.take(2), false);
  pack.rats[1].mode = 'hide';assert.equal(pack.hit(1), false, 'not through the ground');
  const n = pack.rats.length;pack.spawn();assert.equal(pack.rats.length, n + 1);
});

test('street musician: a song, timing and coins', () => {
  const s = OJ.song(7, 56, 100);
  assert.ok(s.length > 60 && s.length < 140);assert.equal(s[0].t, 2);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].t > s[i - 1].t);
  assert.ok(s.every(n => OJ.BTN.includes(n.b)));assert.ok(new Set(s.map(n => n.b)).size >= 3);
  assert.deepEqual(OJ.song(7, 56, 100), s, 'the same seed, the same song');
  assert.equal(OJ.judge(.05), 'perfect');assert.equal(OJ.judge(-.15), 'good');assert.equal(OJ.judge(.3), 'miss');
  assert.equal(OJ.coins('miss', 20), 0);assert.ok(OJ.coins('perfect', 32) > OJ.coins('perfect', 0));
});

test('hot dogs: an order fits only what was asked for', () => {
  const o = new OJ.Order(seeded(3));
  assert.ok(['lompe', 'bread'].includes(o.bread));assert.ok(o.tops.every(t => OJ.TOPS.includes(t)));
  assert.ok(o.fits({bread: o.bread, tops: new Set(o.tops)}));
  assert.ok(!o.fits({bread: o.bread === 'lompe' ? 'bread' : 'lompe', tops: new Set(o.tops)}));
  assert.ok(!o.fits({bread: o.bread, tops: new Set([...o.tops, ...OJ.TOPS.filter(t => !o.tops.includes(t)).slice(0, 1)])}) || o.tops.length === 3);
  assert.ok(/^Pølse i (lompe|brød)/.test(o.text()));assert.ok(/^in (a lompe|bread)/.test(o.english()));
});

test('snow / leaves: a grid along the wall, cleared where you push', () => {
  const g = new OJ.Grid([0, 0, 1, 0, 0, 1, 14, 3]);
  assert.equal(g.left.length, 28 * 6);assert.equal(g.done, 0);
  const c = g.centre(0);assert.ok(Math.abs(c.x - .25) < 1e-9 && Math.abs(c.s - 1.05) < 1e-9);
  assert.ok(g.clear(.25, 1.05, .6) > 0);assert.equal(g.clear(.25, 1.05, .6), 0, 'already clear');
  for (let x = 0; x <= 14; x += .4) for (let s = .8; s <= 4; s += .4) g.clear(x, s, .6);
  assert.equal(g.done, 1);
});

test('the dog\'s lead: slack within 3 m, pulls beyond', () => {
  assert.equal(OJ.lead({x: 0, s: 0}, {x: 2, s: 0}).tight, 0);
  const p = OJ.lead({x: 0, s: 0}, {x: 4, s: 0});assert.ok(p.tight > 0 && p.px > 0 && p.ps === 0);
  assert.ok(OJ.lead({x: 0, s: 0}, {x: 20, s: 0}).px <= 1.6, 'at most 1.6 m/s');
});

test('the game part has a runtime for every job (site, begin, tick)', () => {
  globalThis.window = globalThis;require('../game-oddjobs.js');require('../game-oddjobs-more.js');
  const RT = globalThis.GameOddJobs.RT;
  for (const j of OJ.JOBS) {assert.ok(RT[j.id], j.id);for (const f of ['site', 'begin', 'tick']) assert.equal(typeof RT[j.id][f], 'function', `${j.id}.${f}`);}
});

test('the boards and the job places are inside the map, on free ground, not inside buildings', () => {
  const {world} = require(path.join(__dirname, '..', 'tools', 'make-oddjobs.cjs'));
  const Wd = world();
  for (const [id, kind, x, s] of DATA.boards) {
    assert.ok(Wd.walkable(x, s), `${id}: inside the map`);
    if (kind === 'poster') {assert.ok(!Wd.inBuilding([x, s], 0), `${id}: on the wall, not in it`);assert.ok(Wd.buildingDist([x, s]) < .6, `${id}: on a wall`);}
    else assert.equal(Wd.why([x, s], {r: .5, path: true, road: .2, building: .2}), '', `${id}: free spot`);
  }
  for (const [id, j] of Object.entries(DATA.jobs)) {
    const pts = [...(j.start ? [j.start] : []), ...(j.spots || []).map(q => [q[0], q[1]])];
    for (const p of pts) {assert.ok(Wd.walkable(p[0], p[1]), `${id}: ${p} inside the map`);assert.ok(!Wd.inBuilding(p, .1), `${id}: ${p} not in a building`);}
  }
  assert.ok(DATA.boards.length >= 14);
});

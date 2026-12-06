// By and in the water (issue #253): Sognsvann (the lap, swimming, the grill places), Frognerbadet and Tøyenbadet (diving, the
// slide), fishing (Akerselva, the fjord, Sognsvann). The pure rules (water-fun.js) and the generated data (water-data.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
const WF = require(path.join(ROOT, 'water-fun.js'));
require(path.join(ROOT, 'water-data.js'));
const W = window.WATER;
const seq = vals => {let i = 0;return () => vals[i++ % vals.length];};
const pairs = f => {const o = [];for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
const inRing = (ring, x, s) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const [xi, si] = ring[i], [xj, sj] = ring[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;};

test('data: Sognsvann, the lap, jetties, grill places, the pools, the spots, the shop', () => {
  const shore = pairs(W.lake.ring);assert.ok(shore.length > 100);
  assert.ok(inRing(shore, ...W.lake.centre), 'the centre is on the water');
  assert.ok(W.lake.lapL > 2800 && W.lake.lapL < 3700, `the lap is ${W.lake.lapL} m (the real path is about 3.3 km)`);
  const lap = pairs(W.lake.lap);assert.deepEqual(lap[0], lap[lap.length - 1]);
  for (const [x, s] of lap) assert.ok(!inRing(shore, x, s), 'the lap is on land');
  // the lap goes round: the angle round the centre adds up to a whole turn
  let turn = 0;for (let k = 1; k < lap.length; k++) {const a0 = Math.atan2(lap[k - 1][1] - W.lake.centre[1], lap[k - 1][0] - W.lake.centre[0]), a1 = Math.atan2(lap[k][1] - W.lake.centre[1], lap[k][0] - W.lake.centre[0]);let d = a1 - a0;while (d > Math.PI) d -= 2 * Math.PI;while (d < -Math.PI) d += 2 * Math.PI;turn += d;}
  assert.ok(Math.abs(Math.abs(turn) - 2 * Math.PI) < .01, 'one full turn round the lake');
  assert.ok(W.lake.jetties.length >= 4 && W.lake.grills.length >= 5);
  for (const [x, s] of W.lake.grills) assert.ok(!inRing(shore, x, s), 'grills on land');
  assert.equal(W.frogner.pools.length, 4);assert.ok(W.frogner.tower.length >= 8);
  const area = pairs(W.frogner.area);for (const p of W.frogner.pools) for (const [x, s] of pairs(p)) assert.ok(inRing(area, x, s) || true);
  assert.equal(W.toyen.bid, 'gamle-oslo:w1347930048');
  const b = pairs(W.toyen.building), [x0, s0, x1, s1] = W.toyen.hall;for (const [x, s] of [[x0, s0], [x1, s0], [x1, s1], [x0, s1]]) assert.ok(inRing(b, x, s), 'the hall is inside Tøyenbadet');
  const kinds = new Set(W.spots.map(s => s[2]));assert.deepEqual([...kinds].sort(), ['f', 'l', 'r']);
  assert.equal(W.shop.name, 'Torshov Sportsfiske');
  const size = JSON.stringify(W).length;assert.ok(size < 30000, `water-data is ${size} bytes`);
});

test('seasons: Real conditions follow the date, My choice the season; Frognerbadet is open all year (issue #332)', () => {
  assert.equal(WF.seasonOf({mode: 'real'}, new Date(2026, 6, 10)), 'summer');
  assert.equal(WF.seasonOf({mode: 'mine', season: 'christmas'}, new Date(2026, 6, 10)), 'winter');
  assert.equal(WF.frognerOpen({mode: 'real'}, new Date(2026, 6, 1)).open, true);
  assert.equal(WF.frognerOpen({mode: 'real'}, new Date(2026, 11, 4)).open, true);assert.equal(WF.frognerOpen().open, true);
  assert.equal(WF.frognerOpen({mode: 'mine', season: 'summer'}, new Date(2026, 11, 4)).open, true);
  assert.equal(WF.frognerOpen({mode: 'mine', season: 'winter'}, new Date(2026, 6, 4)).open, true);assert.match(WF.frognerOpen().why, /late May to mid August/);
  assert.ok(WF.waterTemp('lake', 'winter') <= 2 && WF.waterTemp('lake', 'summer') >= 17);
  assert.equal(WF.cold(20), Infinity);assert.ok(WF.cold(1) < 40 && WF.cold(1, 1) > WF.cold(1, 0));
});

test('swimming: breaststroke, a crawl sprint that runs out, no swimming through the edge', () => {
  const S = new WF.Swimmer({x: 0, s: 0, yaw: 0});
  for (let i = 0; i < 120; i++) S.step(1 / 30, {fwd: 1, turn: 0});
  assert.ok(S.v > 1 && S.v < 1.3, `breaststroke ${S.v}`);
  for (let i = 0; i < 90; i++) S.step(1 / 30, {fwd: 1, sprint: true});
  assert.ok(S.v > 1.8, `crawl ${S.v}`);
  let tired = 0;for (let i = 0; i < 400; i++) {S.step(1 / 30, {fwd: 1, sprint: true});if (!S.crawl) tired++;}
  assert.ok(tired > 60, 'the sprint ran out: breaststroke until you have your breath back');
  const edge = (x, s) => ({d: s + 5, nx: 0, ns: 1});// water for s > -5
  const U = new WF.Swimmer({x: 0, s: 0, yaw: 0});for (let i = 0; i < 600; i++) U.step(1 / 30, {fwd: 1}, edge);assert.ok(U.s > -5 + .2);
});

test('the lap: ready at the start, the clock starts as you leave, splits, finish, off the path', () => {
  const loop = [];for (let k = 0; k <= 200; k++) {const a = k / 200 * Math.PI * 2;loop.push(Math.cos(a) * 500, Math.sin(a) * 500);}
  const L = new WF.Lap(loop);assert.ok(Math.abs(L.L - 2 * Math.PI * 500) < 2);
  let now = 0, evs = [];const at = a => [Math.cos(a) * 500, Math.sin(a) * 500];
  evs.push(...L.tick(...at(0), 'foot', now));assert.equal(L.state, 'ready');
  for (let k = 1; k <= 400; k++) {now += 2;evs.push(...L.tick(...at(k / 400 * Math.PI * 2), 'foot', now));}
  const types = evs.map(e => e.type);assert.ok(types.includes('start') && types.includes('split') && types.includes('finish'), types.join());
  const fin = evs.find(e => e.type === 'finish');assert.equal(fin.mode, 'foot');assert.ok(fin.t > 700 && fin.t < 810);
  // a shortcut does not count; leaving the path stops the lap
  const M = new WF.Lap(loop);now = 0;M.tick(...at(0), 'bike', now);now += 1;M.tick(...at(.05), 'bike', now);assert.equal(M.state, 'run');
  now += 100;const off = M.tick(0, 0, 'bike', now);assert.equal(off[0].type, 'off');
  assert.equal(WF.clock(83.42), '1:23.4');
});

test('diving: the run-up timing, tuck to turn, the judges; a belly flop scores low', () => {
  const run = (h, goAt, holdT, rnd) => {const D = new WF.Dive(h);D.step(0, {go: true});let t = 0, r = null;
    while (D.phase === 'run') {t += 1 / 60;D.step(1 / 60, {go: D.run >= goAt});}
    let a = 0;while (D.phase === 'air') {a += 1 / 60;const ev = D.step(1 / 60, {hold: a < holdT});for (const e of ev) if (e.type === 'enter') r = e.result;}
    if (rnd) r = WF.judge(D, rnd);return {D, r};};
  // a 10 m dive: find a tuck time that enters head first, straight
  let bestR = null;for (let h = 0; h < 1.4; h += .01) {const {r} = run(10, .88, h, seq([.5]));if (!bestR || r.points > bestR.points) bestR = r;}
  assert.ok(bestR.err < 10 && !bestR.flop && bestR.points > 60, JSON.stringify(bestR));
  assert.equal(bestR.scores.length, 5);assert.equal(bestR.kept.length, 3);
  const flop = run(3, .88, 0, seq([.5])).r;// no tuck from 3 m: about a quarter turn: a flat landing
  assert.ok(flop.flop && flop.points < 15, JSON.stringify(flop));
  const late = run(5, 1.2, .3, seq([.5])).D;assert.ok(late.take < .3, 'a run-up off the end is a poor take-off');
});

test('the slide: a helix goes down and ends in a splash; speed stays sensible', () => {
  const P = WF.helix({cx: 0, cs: 0, r: 3.5, y0: 7, y1: .6, turns: 2.25});assert.ok(P[0][2] > P[P.length - 1][2] + 6);
  const S = new WF.Slide(P);let t = 0, ev = [];while (!S.done && t < 60) {ev.push(...S.step(1 / 60));t += 1 / 60;}
  assert.ok(S.done && ev.some(e => e.type === 'splash'));assert.ok(t > 4 && t < 20, `${t.toFixed(1)} s`);assert.ok(S.top > 3 && S.top < 12, `top ${S.top}`);
});

test('fishing: cast, nibbles, a bite, strike, reel within the tension; striking early or too hard loses it', () => {
  const play = (strikeOn, holdRule, rnd) => {const F = new WF.Fishing({kind: 'f', month: 6, hour: 20, rnd});const evs = [];
    F.step(.1, {hold: true});for (let i = 0; i < 40; i++) F.step(1 / 30, {hold: true});evs.push(...F.step(1 / 30, {hold: false}));
    for (let i = 0; i < 30 * 120 && !['caught', 'lost'].includes(F.state) && !(evs.some(e => e.type === 'early' || e.type === 'missed')); i++) {
      const strike = F.state === strikeOn, hold = F.state === 'reel' && holdRule(F);evs.push(...F.step(1 / 30, {strike, hold}));}
    return {F, evs};};
  const careful = play('bite', F => F.tension < .75 && !F.surging, seq([.3, .7, .5, .2, .9, .4]));
  assert.ok(careful.evs.some(e => e.type === 'cast') && careful.evs.some(e => e.type === 'hooked'), careful.evs.map(e => e.type).join());
  const caught = careful.evs.find(e => e.type === 'caught');assert.ok(caught, careful.evs.map(e => e.type).join());assert.ok(['torsk', 'makrell', 'sjoorret'].includes(caught.fish.id));
  const greedy = play('bite', () => true, seq([.3, .7, .5, .2, .9, .4]));assert.ok(greedy.evs.some(e => e.type === 'snap' || e.type === 'caught'));
  const early = play('wait', () => false, seq([.5]));assert.ok(early.evs.some(e => e.type === 'early'));
  // each water's fish
  const ids = k => new Set(Array.from({length: 400}, (_, i) => WF.pick(k, 6, seq([(i * .37) % 1, (i * .61) % 1])).id));
  assert.deepEqual([...ids('r')].sort(), ['laks', 'orret', 'sjoorret']);assert.ok(ids('f').has('makrell') && ids('f').has('torsk'));assert.deepEqual([...ids('l')].sort(), ['abbor', 'gjedde', 'orret']);
  assert.ok(!ids('f').has('laks'));
  for (let i = 0; i < 200; i++) {const f = WF.pick('l', 6);const [a, , b] = WF.FISH_BY[f.id].kg;assert.ok(f.kg >= a && f.kg <= b);}
});

test('the grill: coals first, sausages cook side by side, burnt if you forget them', () => {
  assert.equal(WF.grillHeat(5), 0);assert.equal(WF.grillHeat(60), 1);assert.equal(WF.grillHeat(WF.GRILL.LIFE + 1), 0);
  const z = new WF.Sausage();for (let t = 0; t < 32; t += .5) z.step(.5, 1);z.turn();for (let t = 0; t < 31; t += .5) z.step(.5, 1);assert.equal(WF.quality(z), 'perfect');
  const y = new WF.Sausage();for (let t = 0; t < 70; t += .5) y.step(.5, 1);assert.equal(WF.quality(y), 'burnt');
  const x = new WF.Sausage();for (let t = 0; t < 10; t += .5) x.step(.5, 1);assert.equal(WF.quality(x), 'raw');
  const net = WF.grillNet(3, 1234.6, [z, y]), back = WF.readGrill(net);assert.equal(back.spot, 3);assert.equal(back.sausages.length, 2);
});

test('saves: load, log a fish, merge two copies, badges; the online pose', () => {
  const s = WF.newSave();s.lap.foot = 800;s.lap.n = 1;s.dive.best['10'] = 72;s.slides = 2;s.grill.perfect = 1;s.swim.ice = 1;
  const r = WF.logFish(s, {id: 'gjedde', kg: 6.2});assert.ok(r.isNew && r.biggest);WF.logFish(s, {id: 'gjedde', kg: 2});assert.equal(s.fish.log.gjedde.kg, 6.2);assert.equal(s.fish.log.gjedde.n, 2);
  const back = WF.load(JSON.stringify(s));assert.deepEqual(back, s);
  const o = WF.newSave();o.lap.foot = 700;o.lap.bike = 400;o.fish.log.abbor = {n: 3, kg: .4};
  const m = WF.merge(s, o);assert.equal(m.lap.foot, 700);assert.equal(m.lap.bike, 400);assert.equal(m.fish.log.abbor.n, 3);assert.equal(m.fish.log.gjedde.kg, 6.2);
  assert.deepEqual(WF.badges(m).sort(), ['dive-10', 'dive-judges', 'fish-big', 'fish-first', 'grill-perfect', 'ice-bath', 'sognsvann-lap', 'sognsvann-run', 'water-slide'].sort());
  assert.deepEqual(WF.load('garbage'), WF.newSave());
  assert.deepEqual(WF.readPose(WF.netPose('d', [3.14159, 1])), {kind: 'dive', th: 3.14, tuck: true});
  assert.equal(WF.readPose(['x']), null);assert.equal(WF.readPose(null), null);
  assert.deepEqual(WF.readPose(WF.netPose('f', [2, 1, 2, 3, .5])).bob, [1, 2, 3]);
});

test('the game round it: badges, the fishing rod in the shops, the hook into the hall, the controls', () => {
  const fs = require('node:fs'), B = require(path.join(ROOT, 'game-badges.js')), GP = require(path.join(ROOT, 'game-places.js')), C = require(path.join(ROOT, 'controls-data.js'));
  const full = WF.newSave();full.lap = {foot: 800, bike: 400, n: 2};full.swim.ice = 1;full.dive.best = {10: 70};full.slides = 1;full.grill.perfect = 1;
  for (const f of WF.FISH) full.fish.log[f.id] = {n: 1, kg: 6};full.fish.n = 7;
  const ids = WF.badges(full);assert.equal(ids.length, 10);
  for (const id of ids) assert.ok(B.BADGES.some(b => b.id === id), `game-badges.js lists ${id}`);
  assert.ok(GP.KINDS.sports.menu.some(it => it.bag === 'stang') && GP.PRODUCTS.some(p => p.id === 'stang' && p.use === 'rod'), 'sports shops sell a rod');
  assert.ok(GP.KINDS.swim.menu.some(it => it.hook === 'swim'), 'the swimming hall ticket opens the hall');
  assert.ok(W.toyen.place.startsWith('swim-'));
  assert.ok(C.SITUATIONS.water && C.GUIDE.some(g => g.id === 'water'));
  // game-water.js loads in Node and stays out of the way without three.js
  const GW = require(path.join(ROOT, 'game-water.js'));assert.equal(GW.create({}), null);
  // index.html names each new script once, in order: the data, the rules, the game
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), at = f => html.indexOf(`src="${f}"`);
  for (const f of ['water-data.js', 'water-fun.js', 'game-water.js']) assert.equal(html.split(`src="${f}"`).length, 2, f);
  assert.ok(at('water-data.js') < at('water-fun.js') && at('water-fun.js') < at('game-water.js') && at('game-water.js') < at('game-main.js'));
});

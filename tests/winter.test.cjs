// Issue #251: winter sports in the north (winter-sports.js, winter-north-data.js, game-winter.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
global.window = globalThis;if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const WS = require('../winter-sports.js'), SS = require('../ski-slope.js');
require('../winter-north-data.js');
const D = window.WINTER_NORTH;

test('the data is small and has the real places', () => {
  const size = fs.statSync(path.join(root, 'winter-north-data.js')).size;
  assert.ok(size < 40000, `winter-north-data.js is ${size} bytes`);
  const names = D.pistes.map(p => p[0]);
  for (const n of ['Tryvannskleiva', 'Wyllerløypa', 'Tårnbakken', 'Hyttlibakken']) assert.ok(names.includes(n), `no ${n}`);
  for (const [, g] of D.pistes) assert.ok(g >= 0 && g <= 3);
  assert.ok(SS.line(D.sled).L > 2300 && SS.line(D.sled).L < 2600, 'Korketrekkeren is about 2.5 km (Frognerseteren to Midtstuen station)');
  assert.ok(D.rounds.length >= 3);
  for (const r of D.rounds) {const L = SS.line(r.p).L;assert.ok(Math.abs(L - r.km * 1000) < 60, `${r.name}: ${L} m, says ${r.km} km`);}
  assert.ok(D.rounds[D.bia.loop] && SS.line(D.rounds[D.bia.loop].p).L > 600 && SS.line(D.rounds[D.bia.loop].p).L < 1000, 'the biathlon loop is about 750 m');
});

test('the season: snow at Tryvann from November to March, or the winter you choose', () => {
  const at = m => Date.UTC(2026, m - 1, 15, 12);
  assert.equal(WS.season(null, at(1)).snow, true);assert.equal(WS.season(null, at(3)).snow, true);assert.equal(WS.season(null, at(11)).snow, true);
  assert.equal(WS.season(null, at(4)).snow, false);assert.equal(WS.season(null, at(7)).snow, false);assert.equal(WS.season({mode: 'real'}, at(10)).snow, false);
  assert.equal(WS.season({mode: 'mine', season: 'winter'}, at(7)).snow, true);assert.equal(WS.season({mode: 'mine', season: 'christmas'}, at(7)).snow, true);
  assert.equal(WS.season({mode: 'mine', season: 'summer'}, at(1)).snow, false);
  // The hill (Tryvann and Korketrekkeren) has made snow all year (issue #332); only the ski tracks follow the season.
  for (const c of [null, {mode: 'real'}, {mode: 'mine', season: 'summer'}, {mode: 'mine', season: 'winter'}]) for (const m of [1, 4, 7, 10]) assert.equal(WS.season(c, at(m)).hill, true);
});

test('cross-country: a stroke in rhythm is worth more than one too quick, too slow or on the same side', () => {
  const run = (gap, sides) => {const N = WS.nordic();let t = 0, last;for (let i = 0; i < 6; i++) {last = WS.stroke(N, 'stride', sides[i % sides.length], t, 2, .03);t += gap;}return last;};
  const good = run(WS.RHYTHM.stride.ideal, [-1, 1]), quick = run(.2, [-1, 1]), slow = run(1.6, [-1, 1]), same = run(WS.RHYTHM.stride.ideal, [1]);
  assert.ok(good.dv > quick.dv && good.dv > slow.dv && good.dv > same.dv, JSON.stringify({good, quick, slow, same}));
  assert.equal(good.rating, 'perfect');
  // double poling: good on the flat, poor up a steep hill; the stride the other way round
  const N1 = WS.nordic(), N2 = WS.nordic();WS.stroke(N1, 'pole', 0, 0, 3, 0);WS.stroke(N2, 'pole', 0, 0, 3, .12);
  assert.ok(WS.stroke(N1, 'pole', 0, WS.RHYTHM.pole.ideal, 3, 0).dv > WS.stroke(N2, 'pole', 0, WS.RHYTHM.pole.ideal, 3, .12).dv);
  // near top speed a stroke adds little
  const N3 = WS.nordic();WS.stroke(N3, 'pole', 0, 0, 9, 0);assert.ok(WS.stroke(N3, 'pole', 0, WS.RHYTHM.pole.ideal, 9.4, 0).dv < .15);
  const N = WS.nordic();for (let i = 0; i < 200; i++) WS.heart(N, .1, 1);assert.ok(N.hr > 170);for (let i = 0; i < 600; i++) WS.heart(N, .1, 0);assert.ok(N.hr < 80);
});

test('the toboggan: down a test run, a bend too fast slides out, the brake holds it', () => {
  const L = 400, T = {L, h: a => 100 - a * .12, k: a => (a > 200 && a < 230 ? .08 : 0), half: 2.1};
  const ride = inp => {const S = WS.sled();let t = 0, crashes = 0, end = false;while (!end && t < 300) {for (const e of WS.sledStep(S, 1 / 60, inp(S), T)) {if (e.type === 'crash') crashes++;if (e.type === 'end') end = true;}t += 1 / 60;}return {t, crashes, end, top: S.top};};
  const wild = ride(() => ({push: true})), careful = ride(S => ({brake: S.a > 140 && S.a < 230 && S.v > 6 ? 1 : 0, steer: S.a > 195 && S.a < 235 ? 1 : 0, push: S.v < 1}));
  assert.ok(wild.end && careful.end);
  assert.ok(wild.crashes >= 1, 'flat out into the bend: into the snow bank');
  assert.equal(careful.crashes, 0);
  assert.ok(wild.top > 10, `top ${wild.top}`);
  // summer (no snow): it hardly moves on a gentle slope
  const S = WS.sled();for (let i = 0; i < 600; i++) WS.sledStep(S, 1 / 60, {}, {...T, h: a => 100 - a * .05, mu: WS.SLED.muSummer});assert.ok(S.v < .5);
});

test('a round counts laps only on the track, forward, without short cuts', () => {
  const R = WS.lap(1000, true);let laps = 0;
  for (let k = 0; k <= 2100; k += 5) if (R.tick(k % 1000, 2) === 'lap') laps++;
  assert.equal(laps, 2);
  const C = WS.lap(1000, true);C.tick(0, 0);C.tick(10, 0);assert.equal(C.tick(600, 0), null);assert.ok(C.prog < 30, 'a jump of 590 m counts nothing');
  const O = WS.lap(1000, true);O.tick(0, 0);O.tick(10, 40);assert.ok(O.off);
});

test('the range: lanes across the floor, targets 50 m toward the jump and on the floor, a 150 m penalty loop', () => {
  const jump = [-6161.5, -3121.5], loop = D.rounds[D.bia.loop].p, R = WS.range(D.bia.stadium, jump, [loop[0], loop[1]]);
  assert.ok(R.lanes.length >= 12 && R.lanes.length <= 30, `${R.lanes.length} lanes`);
  const inside = ([x, s]) => {const P = D.bia.stadium;let c = false;for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > s) !== (P[j + 1] > s) && x < (P[j] - P[i]) * (s - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;return c;};
  for (const L of R.lanes) {assert.ok(inside(L.mat), `mat ${L.n} off the floor`);assert.ok(inside(L.target), `target ${L.n} off the floor`);}
  for (const L of R.lanes) assert.ok(Math.abs(Math.hypot(L.target[0] - L.mat[0], L.target[1] - L.mat[1]) - 50) < 1e-6);
  const L0 = R.lanes[15], toJump = (jump[0] - L0.mat[0]) * R.n[0] + (jump[1] - L0.mat[1]) * R.n[1];assert.ok(toJump > 0, 'you shoot toward the jump');
  let pen = 0;for (let i = 2; i < R.pen.length; i += 2) pen += Math.hypot(R.pen[i] - R.pen[i - 2], R.pen[i + 1] - R.pen[i - 1]);
  assert.ok(Math.abs(pen - WS.RACE.oval) < 2, `penalty oval ${pen} m`);assert.equal(WS.RACE.penalty / WS.RACE.oval, 2);
  for (let i = 0; i < R.pen.length; i += 2) assert.ok(inside([R.pen[i], R.pen[i + 1]]), 'the penalty oval is on the floor');
  // the penalty loop is off the stadium floor's lanes
  for (const L of R.lanes) assert.ok(Math.hypot(L.mat[0] - R.penC[0], L.mat[1] - R.penC[1]) > 20);
});

test('shooting: prone needs the small ring, standing the whole disc; the sway grows with the pulse and steadies with a held breath', () => {
  assert.equal(WS.hitDisc(WS.discX(2), 0, 'prone'), 2);assert.equal(WS.hitDisc(WS.discX(0) + .03, 0, 'prone'), -1);assert.equal(WS.hitDisc(WS.discX(0) + .03, 0, 'standing'), 0);
  assert.equal(WS.hitDisc(1, 1, 'standing'), -1);
  const amp = (hr, posture, hold) => {let m = 0;for (let t = 0; t < 20; t += .05) m = Math.max(m, Math.hypot(...WS.sway(t, hr, posture, hold)));return m;};
  assert.ok(amp(170, 'standing') > amp(80, 'standing'));assert.ok(amp(80, 'standing') > amp(80, 'prone'));assert.ok(amp(120, 'standing', 2) < amp(120, 'standing', 0));
  assert.ok(amp(80, 'prone', 2) < WS.DISC.prone, 'prone, rested, holding your breath: you can hit');
});

test('records: best times, today, the merge of two saves', () => {
  const store = {v: null, getItem() {return this.v;}, setItem(k, v) {this.v = v;}};
  let s = WS.readSave(store);assert.deepEqual(s.best, {});
  let r = WS.record(s, 'sled', 250, 0, '2026-12-04T10:00:00Z');assert.ok(r.isBest);s = r.save;
  r = WS.record(s, 'sled', 260, 0, '2026-12-04T11:00:00Z');assert.equal(r.isBest, false);s = r.save;assert.equal(s.best.sled.t, 250);assert.equal(s.n.sled, 2);assert.equal(s.today.sled, 250);
  r = WS.record(s, 'sled', 270, 0, '2026-12-05T11:00:00Z');assert.equal(r.save.today.sled, 270);assert.equal(r.save.today.date, '2026-12-05');
  const m = WS.merge({v: 1, best: {sled: {t: 240}, bia: {t: 800, x: 2}}, n: {sled: 3}, card: '2026-12-01'}, {v: 1, best: {sled: {t: 230}}, n: {sled: 1, xc0: 2}, card: '2026-12-04'});
  assert.equal(m.best.sled.t, 230);assert.equal(m.best.bia.t, 800);assert.equal(m.n.sled, 3);assert.equal(m.n.xc0, 2);assert.equal(m.card, '2026-12-04');
  assert.deepEqual(WS.badgesFor('sled', 230), ['korketrekkeren', 'korketrekkeren-fast']);assert.deepEqual(WS.badgesFor('bia', 900, 0), ['biathlon', 'biathlon-clean']);
  assert.ok(WS.prize('bia', 700, 0) > WS.prize('bia', 700, 6));
  // progress sync: the key is saved and merged
  const P = fs.readFileSync(path.join(root, 'game-progress.js'), 'utf8');assert.match(P, /'haarklous-winter-v1'/);assert.equal(WS.STORE, 'haarklous-winter-v1');
});

test('the browser module loads, needs its data, and is wired in', () => {
  const GW = require('../game-winter.js');assert.equal(typeof GW.create, 'function');
  assert.equal(GW.create({T: {}, world: null}), null);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const f of ['winter-north-data.js', 'winter-sports.js', 'game-winter.js']) assert.equal(html.split(`src="${f}"`).length, 2, `${f} once in index.html`);
  assert.ok(html.indexOf('src="winter-sports.js"') < html.indexOf('src="game-winter.js"') && html.indexOf('src="game-winter.js"') < html.indexOf('src="game-main.js"'));
  const main = fs.readFileSync(path.join(root, 'game-main.js'), 'utf8');
  assert.match(main, /GameWinter\.create/);assert.match(main, /player\.mode === 'winter'/);
  const C = require('../controls-data.js');assert.ok(C.SITUATIONS.winter);assert.ok(C.GUIDE.some(g => g.id === 'winter'));
});

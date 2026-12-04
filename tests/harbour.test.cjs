// Issue #252: the fjord (harbour.js, harbour-data.js, game-harbour.js): the sauna, the boat taxi and ferry B1, the islands, the regattas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
global.window = globalThis;if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const H = require('../harbour.js');
require('../harbour-data.js');
const D = window.HARBOUR;
const islands = D.islands.map(H.island);

// The sea where the boats go: the map's own sea (the west's tiles and the district patches), the islands, the far land.
let mask = null;
function seaMask() {
  if (mask) return mask;
  for (const f of ['gamle-oslo-data.js', 'far-land-data.js', 'north-data.js', 'east-data.js', 'west-data.js']) if (fs.existsSync(path.join(root, f))) require(path.join(root, f));
  const District = require('../district.js'), WT = require('../west-tiles.js'), FL = require('../far-land.js'), MR = require('../map-regions.js');
  if (MR.joinAll) MR.joinAll(window);
  mask = H.seaMask({islands, W: window.WEST, WT, districts: (window.DISTRICTS || []).map(District.decode), far: window.FAR_LAND ? FL.decode(window.FAR_LAND) : null, FarLand: FL});
  return mask;
}

test('the data is small and has the two islands, the ruin and the real places', () => {
  const size = fs.statSync(path.join(root, 'harbour-data.js')).size;
  assert.ok(size < 120000, `harbour-data.js is ${size} bytes`);
  assert.deepEqual(islands.map(I => I.key), ['hovedoya', 'gressholmen']);
  for (const I of islands) {
    let land = 0;for (const v of I.h) if (v > .15) land++;
    const ha = land * I.step * I.step / 1e4;assert.ok(ha > 20 && ha < 60, `${I.name}: ${ha} ha of land`);
    assert.ok(I.paths.length > 30, `${I.name}: paths`);assert.ok(I.areas.some(a => a.k === 'beach'), `${I.name}: a beach`);
    assert.ok(Math.max(...I.h) < 60, `${I.name}: no spikes`);
  }
  const hov = islands[0];assert.ok(hov.ruin && hov.ruin.length > 6, 'Hovedøya kloster');
  assert.ok(H.inRing(-2692, 4462, hov.ruin) || hov.ruin.some(p => Math.hypot(p[0] + 2692, p[1] - 4462) < 60), 'the ruin is where the monastery is');
  assert.equal(islands[1].ruin, null);
  assert.ok(D.places.sauna.length > 0 && D.places.ferry.length > 0);
});

test('the islands meet the map: Hovedøya\'s north half is the west tile, the boxes do not overlap', () => {
  const [a, b] = islands;
  assert.ok(a.x1 < b.x0 || b.x1 < a.x0 || a.s1 < b.s0 || b.s1 < a.s0, 'the boxes are apart');
  assert.equal(a.s0, 4400, 'Hovedøya starts at the west tile\'s edge');
  assert.ok(H.heightOn(a, -2692, 4462) > 3, 'the ruin stands on land');
  assert.ok(H.heightOn(a, -2200, a.s1 - 4) < .15 && H.heightOn(a, -2900, a.s1 - 4) < .15, 'sea south of Hovedøya');
});

test('jetties: the boat lies in the sea and you stand on land; the taxi routes keep to the water', () => {
  const M = seaMask();
  assert.ok(H.JETTIES.length >= 7);
  for (const id of ['aker', 'radhus', 'tjuv', 'opera', 'vipp', 'hoved', 'gress']) assert.ok(H.JETTIES.find(j => j.id === id), id);
  for (const J of H.JETTIES) {
    assert.ok(M.sea(...J.boat), `${J.name}: the boat lies in the water (${M.why(...J.boat)})`);
    assert.ok(!M.sea(...J.land), `${J.name}: the jetty starts on land (${M.why(...J.land)})`);
    assert.ok(Math.hypot(J.boat[0] - J.land[0], J.boat[1] - J.land[1]) < 30, `${J.name}: a short jetty`);
  }
  for (const A of H.JETTIES) for (const B of H.JETTIES) {
    if (A === B) continue;
    const R = H.route(A.id, B.id);assert.ok(R, `${A.id} → ${B.id}`);
    const T = H.trip(R.pts);let land = 0;
    for (let d = 0; d < T.L; d += 3) {const p = H.along(T, d);if (!M.sea(p.x, p.s)) land++;}
    assert.equal(land, 0, `${A.id} → ${B.id}: ${land} samples on land`);
    assert.ok(T.L < 6000, `${A.id} → ${B.id}: ${T.L} m`);
  }
});

test('the race courses and the sauna raft lie in the sea: the rowing lane is 500 m of open water, the sailing area too', () => {
  const M = seaMask(), GH = require('../game-harbour.js'), R = GH.ROWING, sea = (x, s) => (M.sea ? M.sea(x, s) : M(x, s));
  const L = Math.hypot(R.finish[0] - R.start[0], R.finish[1] - R.start[1]), u = [(R.finish[0] - R.start[0]) / L, (R.finish[1] - R.start[1]) / L], n = [-u[1], u[0]];
  assert.ok(Math.abs(L - 500) < 1, `the rowing lane is ${L} m`);
  let land = 0;for (let d = 0; d <= L; d += 5) for (const off of [-12, 0, 12]) if (!sea(R.start[0] + u[0] * d + n[0] * off, R.start[1] + u[1] * d + n[1] * off)) land++;
  assert.equal(land, 0, 'the rowing lane is open water (the boat would stop on land)');
  const S = GH.SAILING;let sl = 0;for (let k = 0; k < 24; k++) {const t = k / 24 * 2 * Math.PI;if (!sea(S.centre[0] + Math.cos(t) * S.r, S.centre[1] + Math.sin(t) * S.r)) sl++;}
  assert.ok(sl <= 2, `the sailing area has ${sl} of 24 points on land`);
  assert.ok(sea(GH.RAFT.x, GH.RAFT.s), 'the sauna raft floats');
});
test('boats at the quays: the taxi at every jetty and the ferry at its three stops lie in the water, the ferry alongside the quay', () => {
  const M = seaMask(), sea = (x, s) => M.sea(x, s), P = (c, h, a, b) => [c[0] + Math.cos(h) * a + Math.sin(h) * b, c[1] + Math.sin(h) * a - Math.cos(h) * b];
  const landIn = (c, h, L, B) => {let n = 0;for (let b = -L / 2; b <= L / 2; b += 1) for (let a = -B / 2; a <= B / 2; a += 1) {const p = P(c, h, a, b);if (!sea(p[0], p[1])) n++;}return n;};
  for (const J of H.JETTIES) assert.equal(landIn(J.boat, J.h, 9, 3), 0, `the taxi at ${J.name}`);
  for (const id of H.FERRY.stops) {
    const b = H.FERRY.berth[id];assert.ok(b, id);assert.equal(landIn(b, b[2], 25, 7.4), 0, `the ferry's hull at ${id}`);
    let quay = 0;for (let k = -10; k <= 10; k += 2.5) {const p = P(b, b[2], 3.3 + 2.4, k);if (!sea(p[0], p[1])) quay++;}
    assert.ok(quay >= 7, `the ferry lies alongside the quay at ${id} (${quay} of 9)`);
  }
  // the ferry's legs between the berths keep to the water (its middle line, every 4 m)
  let land = 0, n = 0;for (let t = 0; t < H.FERRY.period * 1000; t += 2000) {const f = H.ferryAt(t);n++;if (!sea(f.x, f.s)) land++;}
  assert.equal(land, 0, `the ferry on land ${land} of ${n} times`);
});
test('the taxi trip: smooth speed and heading, it ends at the jetty', () => {
  const R = H.route('aker', 'gress'), T = H.trip(R.pts), dur = H.tripTime(T, 9, 1.2);
  assert.ok(dur > T.L / 9 && dur < T.L / 9 + 20);
  let last = H.along(T, 0), maxJump = 0;
  for (let t = .5; t <= dur; t += .5) {const p = H.along(T, H.tripAt(T, t, 9, 1.2));maxJump = Math.max(maxJump, Math.hypot(p.x - last.x, p.s - last.s));last = p;}
  assert.ok(maxJump < 9 * .5 + .5, `at most 9 m/s (${maxJump})`);
  const end = H.along(T, H.tripAt(T, dur, 9, 1.2));assert.ok(Math.hypot(end.x - R.pts.at(-1)[0], end.s - R.pts.at(-1)[1]) < 1);
});

test('ferry B1: Rådhusbrygge 4 – Hovedøya – Gressholmen, the same for everyone on the clock', () => {
  const at = H.ferryAt(0);assert.equal(at.dock, 'radhus');
  const seen = new Set();let moving = 0;
  for (let t = 0; t < H.FERRY.period * 1000; t += 5000) {const f = H.ferryAt(t);if (f.dock) seen.add(f.dock);else moving++;assert.ok(Number.isFinite(f.x) && Number.isFinite(f.s));}
  assert.deepEqual([...seen].sort(), ['gress', 'hoved', 'radhus']);assert.ok(moving > 0);
  assert.deepEqual(H.ferryAt(1234567), H.ferryAt(1234567 + H.FERRY.period * 1000));
  for (const id of H.FERRY.stops) {const w = H.ferryNext(777000, id);assert.ok(w >= 0 && w <= H.FERRY.period, `${id}: ${w}`);}
});

test('the sauna: the bench warms you, löyly more, the fjord cools you', () => {
  const S = {heat: 0};for (let i = 0; i < 60; i++) H.saunaStep(S, 1, 'bench', 4);
  const plain = S.heat;assert.ok(plain > .3 && plain < 1, `a minute on the bench: ${plain}`);
  const S2 = {heat: 0};for (let i = 0; i < 60; i++) {if (i % 15 === 0) H.loyly(S2);H.saunaStep(S2, 1, 'bench', 4);}assert.ok(S2.heat > plain, 'löyly makes it hotter');
  const S3 = {heat: .9};for (let i = 0; i < 10; i++) H.saunaStep(S3, 1, 'water', 4);assert.ok(S3.heat < .5, `ten seconds in a cold fjord: ${S3.heat}`);
  const S4 = {heat: .9};for (let i = 0; i < 10; i++) H.saunaStep(S4, 1, 'water', 20);assert.ok(S4.heat > S3.heat, 'warm water cools less');
});

test('the kayak: stick right turns right, it paddles forward and stops at land', () => {
  const B = {x: 0, s: 0, h: 0, v: 0, w: 0};for (let i = 0; i < 30; i++) H.paddleStep(B, 1 / 30, {fwd: 1, turn: 1}, () => true);
  assert.ok(B.h > .1, `turned right: ${B.h}`);
  const C = {x: 0, s: 0, h: 0, v: 0, w: 0};for (let i = 0; i < 600; i++) H.paddleStep(C, 1 / 30, {fwd: 1}, (x, s) => s > -20);
  assert.ok(C.s > -20.5 && C.s < -15, `stopped at the shore: ${C.s}`);
});

test('rowing: in rhythm is fastest; one oar turns the boat', () => {
  const race = (gap, both = true) => {
    const B = {x: 0, s: 0, h: 0, v: 0, w: 0}, R = {};let t = 0, next = 0;
    while (t < 60) {
      let st = null;if (t >= next) {st = H.rowStroke(R, t, -1);if (both) st = H.rowStroke(R, t + .02, 1) || st;next += gap;}
      st = st || H.rowSingle(R, t);H.rowStep(B, 1 / 30, st, 0, () => true);t += 1 / 30;
    }
    return B;
  };
  const ideal = race(H.ROW.ideal), rushed = race(.7), slow = race(4);
  assert.ok(-ideal.s > -rushed.s, `rhythm beats rushing: ${-ideal.s} vs ${-rushed.s}`);
  assert.ok(-ideal.s > -slow.s, `rhythm beats slow strokes: ${-ideal.s} vs ${-slow.s}`);
  assert.ok(-ideal.s > 120 && -ideal.s < 400, `a minute of rowing: ${-ideal.s} m`);
  const one = race(H.ROW.ideal, false);assert.ok(Math.abs(one.h) > .3, 'one oar turns the boat');
});

test('sailing: no sailing into the wind, a reach is fast, too much sheet in a gale capsizes', () => {
  const sail = (h, sheetFn, v = 6, secs = 40) => {
    const B = {x: 0, s: 0, h, v: 0, w: 0, boom: 40};let ev = null;
    for (let i = 0; i < secs * 30; i++) {const e = H.sailStep(B, 1 / 30, {steer: 0, sheet: sheetFn(B)}, {from: 0, v}, () => true);if (e && e.kind === 'capsize') ev = e;}
    return {B, ev};
  };
  const trim = B => {const best = Math.max(8, Math.min(85, Math.abs(B.twa || 1) * 180 / Math.PI / 2 - 6));return Math.max(-1, Math.min(1, ((B.boom ?? 40) - best) / 10));};
  const head = sail(0, trim), reach = sail(Math.PI / 2, trim), run = sail(Math.PI, trim);
  assert.ok(head.B.v < .3, `head to wind: ${head.B.v}`);
  assert.ok(reach.B.v > 2, `a beam reach: ${reach.B.v}`);
  assert.ok(reach.B.v > run.B.v, 'a reach beats a run');
  assert.ok(H.polar(30 * Math.PI / 180) === 0 && H.polar(90 * Math.PI / 180) > H.polar(50 * Math.PI / 180));
  const gale = sail(Math.PI / 2, trim, 13, 10);assert.ok(gale.ev, 'full sail on a reach in a gale: capsize');
  assert.ok(!reach.ev, 'a fresh breeze does not capsize a trimmed boat');const eased = sail(Math.PI / 2, () => -1, 13, 10);assert.ok(!eased.ev, 'easing the sheet keeps her up');
});

test('the shared start and the course', () => {
  const s = H.nextStart(100000);assert.equal(s % 20000, 0);assert.ok(s - 100000 >= 6000 && s - 100000 <= 26000);
  assert.equal(H.nextStart(100500), H.nextStart(103000), 'two boats asking a moment apart start together');
  const C = {marks: [{x: 0, s: -100, r: 20}, {x: 50, s: -50, r: 20}], next: 0};
  assert.equal(H.courseTick(C, 0, 0), null);assert.equal(H.courseTick(C, 0, -90), 'mark');assert.equal(H.courseTick(C, 0, -90), null);assert.equal(H.courseTick(C, 45, -48), 'finish');
});

test('the save: best times, merges and the progress key', () => {
  const store = {d: {}, getItem(k) {return this.d[k] ?? null;}, setItem(k, v) {this.d[k] = v;}};
  let s = H.readSave(store);assert.equal(s.v, 1);
  let r = H.record(s, 'row500', 130, 'a');assert.ok(r.isBest);r = H.record(r.save, 'row500', 140, 'b');assert.ok(!r.isBest);assert.equal(r.save.best.row500.t, 130);assert.equal(r.save.n.row500, 2);
  store.setItem(H.STORE, JSON.stringify(r.save));assert.equal(H.readSave(store).best.row500.t, 130);
  const m = H.merge({...r.save, swims: {hovedoya: 'x'}}, {v: 1, best: {row500: {t: 120}, sail: {t: 300}}, n: {row500: 1, sail: 4}, swims: {gressholmen: 'y'}, sunset: 5});
  assert.equal(m.best.row500.t, 120);assert.equal(m.n.row500, 2);assert.equal(m.n.sail, 4);assert.deepEqual(Object.keys(m.swims).sort(), ['gressholmen', 'hovedoya']);assert.equal(m.sunset, 5);
  assert.equal(H.fmt(83.42), '1:23.4');
  const P = fs.readFileSync(path.join(root, 'game-progress.js'), 'utf8');assert.ok(P.includes("'haarklous-harbour-v1'"), 'the save goes with the account');
});

test('the game wiring: the scripts, the controls, the badges', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const f of ['harbour-data.js', 'harbour.js', 'game-harbour.js']) assert.equal(html.split(`src="${f}"`).length - 1, 1, f);
  assert.ok(html.indexOf('game-harbour.js') < html.indexOf('game-main.js'));
  const C = require('../controls-data.js');assert.ok(C.SITUATIONS.harbour);assert.ok(C.GUIDE.some(g => g.id === 'harbour'));
  for (const b of ['square', 'circle', 'r2', 'l2', 'leftStick']) assert.ok(C.BUTTONS.find(x => x.id === b).uses.some(u => u[0] === 'harbour'), b);
  const GH = require('../game-harbour.js');assert.equal(typeof GH.create, 'function');
  // swimming is the shared one (game-water.js): no second swim mode here
  assert.ok(!/kind: 'swim'/.test(fs.readFileSync(path.join(root, 'game-harbour.js'), 'utf8')), 'no swim ride of our own');
  const GW = fs.readFileSync(path.join(root, 'game-water.js'), 'utf8');assert.ok(GW.includes('swimIn') && GW.includes('B.out'), 'game-water.js takes the fjord as a body');
  const src = fs.readFileSync(path.join(root, 'game-harbour.js'), 'utf8');
  for (const id of ['opera-sunset', 'sauna-dip', 'boat-taxi', 'ferry-b1', 'regatta-row', 'regatta-sail']) assert.ok(src.includes(`'${id}'`), id);
  const B = fs.readFileSync(path.join(root, 'game-badges.js'), 'utf8');for (const id of ['opera-sunset', 'sauna-dip', 'hovedoya-swim', 'gressholmen-swim', 'regatta-row-fast']) assert.ok(B.includes(`id: '${id}'`), id);
});

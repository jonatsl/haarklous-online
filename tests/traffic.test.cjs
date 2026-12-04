// Moving traffic and walkers on the main streets (issue #261): traffic.js, the pure logic.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../traffic.js');

// A crossing of a primary street (west-east, s = 0) and a secondary street (north-south, x = 0): traffic lights.
const CROSS = [
  {k: 'primary', w: 11, p: [-200, 0, 0, 0, 200, 0], src: 0},
  {k: 'secondary', w: 9, p: [0, -200, 0, 0, 0, 200], src: 0}
];
// A T crossing of small streets (tertiary): no lights, give way.
const TEE = [
  {k: 'tertiary', w: 8, p: [-200, 0, 0, 0, 200, 0], src: 0},
  {k: 'tertiary', w: 8, p: [0, -200, 0, 0], src: 0}
];
const nodeAt = (G, x, s) => G.nodes.find(n => Math.hypot(n.x - x, n.s - s) < 1);
// the lane that runs from (x0, s0) towards (x1, s1)
const laneTo = (G, x0, s0, x1, s1) => G.lanes.find(l => {
  if (l.wrong) return false;const a = T.pointAt(l.pts, l.c, 0, {}), b = T.pointAt(l.pts, l.c, l.L, {});
  return Math.hypot(a.x - x0, a.s - s0) < 8 && Math.hypot(b.x - x1, b.s - s1) < 8;
});
function env(over = {}) {
  return {t: 0, px: 0, ps: 0, obstacles: [], cars: 0, walkers: 0, visible: () => true, pyOk: false, car: false, carSpeed: 0, quiet: false,
    probeLane: () => true, probeWalk: () => true, ...over};
}
function sim(ways, e) {
  const G = T.build(ways), S = new T.Sim({seed: 7});S.setGraph(G);S.validate(e, 1e9);S.fresh = 0;return {G, S};
}
function run(S, e, seconds, dt = 1 / 30, each) {for (let i = 0; i < seconds / dt; i++) {e.t += dt;S.step(dt, e);if (each) each();}}
// a time when the light for lane l at node N has just turned red (and stays red 24 s)
function redStart(G, N, l) {for (let t = 0; t < T.CYCLE; t += .25) if (T.signalState(G, N, l.id, t) === 2 && T.signalState(G, N, l.id, t - .25) === 1) return t;throw new Error('no red');}

test('the setting: off, some (the default) or a lot; fewer people at night and in rain or snow', () => {
  assert.equal(T.readAmount(null), 'some');
  assert.equal(T.readAmount('lots'), 'lots');
  assert.equal(T.readAmount('nonsense'), 'some');
  assert.deepEqual(T.targets('off'), {cars: 0, walkers: 0});
  const some = T.targets('some'), lots = T.targets('lots');
  assert.ok(some.cars > 10 && some.walkers > 15);
  assert.ok(Math.abs(lots.cars - 2 * some.cars) <= 1 && Math.abs(lots.walkers - 2 * some.walkers) <= 1);
  const night = T.targets('some', {day: 0}), rain = T.targets('some', {rain: 1}), snow = T.targets('some', {snow: 1});
  assert.ok(night.cars < some.cars && night.walkers < some.walkers / 2);
  assert.ok(rain.walkers < some.walkers / 2 && rain.cars === some.cars);
  assert.ok(snow.walkers < some.walkers && snow.walkers > rain.walkers);
});

test('lanes keep to the right; a wide street leaves room for parked cars', () => {
  assert.equal(T.laneOffset(6.5), 1.15);
  assert.ok(Math.abs(T.laneOffset(11) - 2.45) < 1e-9);
  assert.equal(T.laneOffset(30), 7.5);
  const G = T.build(CROSS);
  const east = laneTo(G, -200, 2.45, 0, 2.45), west = laneTo(G, 200, -2.45, 0, -2.45), south = laneTo(G, 2, -200, 2, 0);
  assert.ok(east && west && south, 'right-hand lanes (south of the line going east, north of it going west)');
  assert.ok(Math.abs(T.pointAt(east.pts, east.c, 50, {}).s - 2.45) < .01);
  assert.ok(T.pointAt(south.pts, south.c, 50, {}).x < 0, 'going south: on the west side');
  // walkers down the middle of the pavement the game draws (primary 3.2 m); a trunk road has none
  const wk = G.walks.find(w => G.edges[w.e].k === 'primary' && w.side > 0);
  assert.ok(Math.abs(Math.abs(T.pointAt(wk.pts, wk.c, 50, {}).s) - (5.5 + 1.6 + .1)) < .01);
  const trunk = T.build([{k: 'trunk', w: 12, p: [-100, 0, 100, 0], src: 0}]);assert.ok(trunk.walks.every(w => w.out) && trunk.lanes.length === 2);
});

test('the crossing of two big streets gets traffic lights; the two ways are never green together', () => {
  const G = T.build(CROSS), N = nodeAt(G, 0, 0);
  assert.equal(N.deg, 4);assert.ok(N.signal);
  const ew = laneTo(G, -200, 2.45, 0, 2.45), ns = G.lanes.find(l => l.to === N.id && G.edges[l.e].k === 'secondary');
  assert.notEqual(N.signal.group.get(ew.id), N.signal.group.get(ns.id));
  for (let t = 0; t < T.CYCLE * 2; t += .1) assert.ok(T.signalState(G, N, ew.id, t) === 2 || T.signalState(G, N, ns.id, t) === 2, 'one way red at ' + t);
  // the lights come from the lobby clock and the place: the same for everyone
  const G2 = T.build(CROSS), N2 = nodeAt(G2, 0, 0);
  assert.equal(N2.signal.offset, N.signal.offset);
  assert.equal(T.signalState(G2, N2, ew.id, 1234.5), T.signalState(G, N, ew.id, 1234.5));
  assert.equal(T.CYCLE, 44);
  // small streets: no lights
  assert.equal(nodeAt(T.build(TEE), 0, 0).signal, null);
});

test('a car stops at a red light and goes on green', () => {
  const e = env(), {G, S} = sim(CROSS, e), N = nodeAt(G, 0, 0), l = laneTo(G, -200, 2.45, 0, 2.45);
  e.t = redStart(G, N, l);
  const c = S.place(l.id, 120, 10);
  run(S, e, 15);
  assert.equal(c.lane, l.id);assert.equal(c.mode, 0);
  assert.ok(c.v < .05, 'stopped: ' + c.v);assert.equal(c.why, 'red');
  const line = l.L - l.r1;assert.ok(c.u + T.CAR.hl <= line + .05 && c.u + T.CAR.hl > line - 3, 'at the stop line');
  run(S, e, 15);// green
  assert.ok(c.lane !== l.id || c.mode === 1, 'over the crossing');
});

test('cars keep their distance; a car waits behind a tram and behind the car in front', () => {
  const e = env(), {G, S} = sim(CROSS, e), l = laneTo(G, -200, 2.45, 0, 2.45);
  const tram = T.pointAt(l.pts, l.c, 140, {});
  e.obstacles = [-6, -3, 0, 3, 6].map(k => ({x: tram.x + k, s: tram.s, r: 1.3, vx: 0, vs: 0, kind: 'transit'}));
  const a = S.place(l.id, 70, 10), b = S.place(l.id, 40, 10);
  run(S, e, 20, 1 / 30, () => assert.ok(Math.hypot(a.x - b.x, a.s - b.s) > 4.6, 'no overlap'));
  assert.ok(a.v < .05 && b.v < .05);assert.equal(a.why, 'transit');assert.equal(b.why, 'car');
  assert.ok(a.u < 140 - 6 - 1.3 - T.CAR.hl + .1 && a.u > 140 - 6 - 1.3 - T.CAR.hl - 4, 'behind the tram: ' + a.u);
  assert.ok(a.u - b.u > 4.4 + 1 && a.u - b.u < 4.4 + 4, 'a gap of 1–4 m: ' + (a.u - b.u));
  e.obstacles = [];run(S, e, 8);
  assert.ok(a.v > 3 && b.v > 2, 'off again when it has gone');
});

test('a car stops for you on foot and for your car, and honks after a while', () => {
  for (const kind of ['player', 'playerCar']) {
    let horns = 0;const e = env({horn: () => horns++}), {G, S} = sim(CROSS, e), l = laneTo(G, -200, 2.45, 0, 2.45);
    const p = T.pointAt(l.pts, l.c, 110, {});e.obstacles = [{x: p.x, s: p.s, r: kind === 'player' ? .45 : 1.1, vx: 0, vs: 0, kind}];
    const c = S.place(l.id, 40, 12);
    run(S, e, 20);
    assert.ok(c.v < .05, kind + ' stopped');assert.equal(c.why, kind);
    assert.ok(c.u + T.CAR.hl < 110, kind + ' not into you');
    assert.ok(horns >= 1, kind + ' honked');
  }
});

test('cars turn at crossings, onto the right lane, and never down a one-way street the wrong way', () => {
  const e = env(), {G, S} = sim(CROSS, e), N = nodeAt(G, 0, 0), l = laneTo(G, -200, 2.45, 0, 2.45);
  const right = G.lanes.find(m => m.from === N.id && G.edges[m.e].k === 'secondary' && T.pointAt(m.pts, m.c, m.L, {}).s > 100);
  e.t = redStart(G, N, l) + 24;// green
  const c = S.place(l.id, 150, 8, {next: right.id});
  run(S, e, 8);
  assert.equal(c.lane, right.id);assert.equal(c.mode, 0);
  assert.ok(c.hs > .99 && Math.abs(c.x + T.laneOffset(9)) < .1, 'going south on its right side');
  const Tn = T.turnOf(G, l.id, right.id);assert.ok(Tn.vmax < 10 && Tn.L > 3 && Tn.L < 20);
  assert.ok(T.turnOf(G, l.id, laneTo(G, 0, 2.45, 200, 2.45).id).vmax > 20, 'straight on: no slowing');
});

test('a dual carriageway: each half is one-way, traffic on the right', () => {
  const ways = [
    {k: 'primary', w: 8, p: [-300, -4.5, 300, -4.5], src: 0},// drawn east
    {k: 'primary', w: 8, p: [300, 4.5, -300, 4.5], src: 0}// drawn west
  ];
  const G = T.build(ways), north = G.edges.find(e => e.p[1] < 0), south = G.edges.find(e => e.p[1] > 0);
  // the south half carries the cars going east (it is drawn west: against its drawing)
  assert.equal(south.one, -1);assert.equal(north.one, -1);
  const ok = G.lanes.filter(l => !l.wrong);assert.equal(ok.length, 2);
  for (const l of ok) {const q = T.pointAt(l.pts, l.c, 10, {});assert.equal(Math.sign(q.hx), Math.sign(q.s), 'east in the south, west in the north');}
  assert.ok(G.walks[south.walks[0]].out !== G.walks[south.walks[1]].out, 'a pavement on the outer side only');
});

test('give way: a car from a side street waits for a car on the street it comes out on', () => {
  const e = env(), {G, S} = sim(TEE, e), N = nodeAt(G, 0, 0);
  assert.equal(N.signal, null);
  const side = G.lanes.find(l => l.to === N.id && G.edges[l.e].p[1] < -10 && !l.wrong), main = laneTo(G, -200, 1.15, 0, 1.15);
  const sl = side.L - side.r1 - T.CAR.hl - 1;
  const a = S.place(side.id, sl, 0), b = S.place(main.id, main.L - main.r1 - 30, 8, {next: laneTo(G, 0, 1.15, 200, 1.15).id});
  let waited = false, gap = Infinity;
  run(S, e, 10, 1 / 30, () => {if (a.why === 'give way' && b.mode === 0 && b.lane === main.id) waited = true;gap = Math.min(gap, Math.hypot(a.x - b.x, a.s - b.s));});
  assert.ok(waited, 'waited');assert.ok(gap > 3, 'did not meet: ' + gap);
  assert.ok(a.mode === 1 || a.lane !== side.id, 'went after it had passed');
});

test('cars come and go in a ring round you; none when it is off or in a race', () => {
  // a grid of streets 100 m apart
  const ways = [];for (let i = -4; i <= 4; i++) {ways.push({k: 'secondary', w: 9, p: [-400, i * 100, 400, i * 100], src: 0});ways.push({k: 'tertiary', w: 8, p: [i * 100, -400, i * 100, 400], src: 0});}
  const e = env({cars: 16, walkers: 20, visible: () => false}), G = T.build(ways), S = new T.Sim({seed: 3});S.setGraph(G);S.validate(e, 1e9);
  S.refill(3);run(S, e, 30, 1 / 20);
  assert.ok(S.cars.length >= 12 && S.cars.length <= 16, 'cars ' + S.cars.length);
  assert.ok(S.walkers.length >= 14, 'walkers ' + S.walkers.length);
  for (const c of S.cars) assert.ok(Math.hypot(c.x, c.s) < T.RING.car + 25);
  for (const w of S.walkers) assert.ok(Math.hypot(w.x, w.s) < T.RING.walker + 25);
  for (let i = 0; i < S.cars.length; i++) for (let j = i + 1; j < S.cars.length; j++) assert.ok(Math.hypot(S.cars[i].x - S.cars[j].x, S.cars[i].s - S.cars[j].s) > 2.5, 'two cars in one place');
  // the graph is made again (you moved on): the cars stay, nothing breaks
  const before = S.cars.length;S.setGraph(T.build(ways));S.validate(e, 1e9);run(S, e, 2, 1 / 20);assert.ok(S.cars.length >= before - 2);
  // you moved far off: they go
  e.px = 5000;run(S, e, 1, 1 / 20);assert.equal(S.cars.length, 0);assert.equal(S.walkers.length, 0);
  // a race on: no cars
  e.px = 0;S.refill(3);run(S, e, 5, 1 / 20);assert.ok(S.cars.length > 0);
  e.quiet = true;run(S, e, .2, 1 / 20);assert.equal(S.cars.length, 0);
  // off
  e.quiet = false;Object.assign(e, T.targets('off'));run(S, e, 2, 1 / 20);assert.equal(S.cars.length, 0);
});

test('lanes and pavements with a building or a tree on them are left out or gone round', () => {
  const ways = [{k: 'primary', w: 11, p: [-200, 0, 200, 0], src: 0}];
  // a wall across the eastbound lane at x 40..44; a tree on the north pavement at x 0
  const e = env({walkers: 1, probeLane: (x, s) => !(x > 40 && x < 44 && s > 0), probeWalk: (x, s) => !(Math.abs(x) < 1 && s < 0 && Math.abs(s + 7.2) < .5)});
  const {G, S} = sim(ways, e);
  const east = G.lanes.find(l => T.pointAt(l.pts, l.c, 1, {}).hx > 0), west = G.lanes.find(l => l.id !== east.id);
  assert.equal(east.ok, false);assert.equal(west.ok, true);
  const north = G.walks.find(w => T.pointAt(w.pts, w.c, 1, {}).s < 0), i = Math.round(200 / 2);
  assert.ok(north.shift[i] > 0, 'the walkers step round the tree');
  assert.equal(S.stats.validated > 0, true);
});

test('walkers cross at a light on the green of the other way, and step aside for you', () => {
  const e = env(), {G, S} = sim(CROSS, e), N = nodeAt(G, 0, 0), eastEdge = G.edges.find(f => f.k === 'primary' && f.p[0] + f.p[2] > 0);
  const into = eastEdge.lanes.map(id => G.lanes[id]).find(l => l.to === N.id), g = N.signal.group.get(into.id);
  const w = {link: {x0: 8, s0: -7, x1: 8, s1: 7, L: 14, cross: true, node: N.id, edge: eastEdge.id}};
  // the street it crosses has green: wait; the other way has just got green: go
  let tGreen = 0;for (let t = 0; t < T.CYCLE; t += .25) if (T.greenLeft(N, g, t) > 16) {tGreen = t;break;}
  e.t = tGreen;assert.equal(S.canCross(w, e), false);
  let tOther = 0;for (let t = 0; t < T.CYCLE; t += .25) if (T.greenLeft(N, 1 - g, t) > 16) {tOther = t;break;}
  e.t = tOther;assert.equal(S.canCross(w, e), true);
  e.t = tOther + 12;assert.equal(S.canCross(w, e), false, 'not with too little green left');
  // a walker on the pavement, you in its way: it slows and steps aside
  const e2 = env({walkers: 4, pyOk: true, px: 9999, ps: 0}), A = sim(CROSS, e2), Sw = A.S;
  const P = A.G.walks.find(p => !p.out && p.b - p.a > 100);
  const q = T.pointAt(P.pts, P.c, P.a + 40, {});e2.px = q.x;e2.ps = q.s;
  Sw.nearEdges = A.G.near(q.x, q.s, 200);Sw.nearT = 99;
  const W = {id: 1, walk: P.id, u: P.a + 38, dir: 1, mode: 0, link: null, v: 1.3, vWant: 1.3, lat: .45, latWant: .45, shiftNow: 0, phase: 0, wait: 0, x: 0, s: 0, hx: 1, hs: 0, y: 0, size: 1};
  Sw.walkPoint(W, W);Sw.walkers.push(W);e2.walkers = 1;
  const lat0 = W.lat;let side = 0, near = Infinity;
  run(Sw, e2, 3, 1 / 30, () => {side = Math.max(side, Math.abs(W.lat - lat0));near = Math.min(near, Math.hypot(W.x - q.x, W.s - q.s));});
  assert.ok(side > .5, 'stepped aside: ' + side);
  assert.ok(near > .8, 'not into you: ' + near);
});

test('the same start and the same clock give the same traffic', () => {
  const ways = [];for (let i = -2; i <= 2; i++) {ways.push({k: 'primary', w: 11, p: [-300, i * 120, 300, i * 120], src: 0});ways.push({k: 'secondary', w: 9, p: [i * 120, -300, i * 120, 300], src: 0});}
  const go = () => {const e = env({cars: 14, walkers: 10, visible: () => false}), G = T.build(ways), S = new T.Sim({seed: 11});S.setGraph(G);S.validate(e, 1e9);S.refill(3);run(S, e, 20, 1 / 20);return S.cars.map(c => [c.id, c.x.toFixed(3), c.s.toFixed(3)].join()).join('|');};
  assert.equal(go(), go());
});

test('a closed street (the 17 May parade): cars stop before it, walkers turn round', () => {
  const ways = [{k: 'primary', w: 11, p: [-200, 0, 200, 0], src: 0}];
  const closed = [-6, 0, 6].map(s => ({x: 60, s, r: 9, vx: 0, vs: 0, kind: 'closed'}));
  const e = env({obstacles: closed, walkers: 1}), {G, S} = sim(ways, e);
  const east = G.lanes.find(l => !l.wrong && T.pointAt(l.pts, l.c, 1, {}).hx > 0);
  const c = S.place(east.id, 120, 10);// (u 120 = x -80)
  run(S, e, 25);
  assert.ok(c.v < .05 && c.why === 'closed' && c.x < 60 - 9, 'stopped before it: ' + c.x);
  const P = G.walks.find(w => !w.out);S.nearEdges = [];S.nearT = 99;
  const W = {id: 1, walk: P.id, u: 0, dir: 1, mode: 0, link: null, v: 1.3, vWant: 1.3, lat: .45, latWant: .45, shiftNow: 0, phase: 0, wait: 0, x: 0, s: 0, hx: 1, hs: 0, y: 0, size: 1};
  const right = T.pointAt(P.pts, P.c, 10, {}).hx > 0;W.dir = right ? 1 : -1;W.u = right ? 200 : P.L - 200;// (x 0, walking east)
  S.walkPoint(W, W);S.walkers.push(W);
  let maxX = -Infinity;run(S, e, 60, 1 / 20, () => {maxX = Math.max(maxX, W.x);});
  assert.ok(maxX < 60 - 9 + .5, 'turned round before it: ' + maxX);
});

// Call a taxi on the phone (issue #301): taxi-call.js, the pure part (street graph, route, driving, fare, the call's states,
// the places on the list) and the real map's streets.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const TC = require('../taxi-call.js');
const J = require('../game-jobs.js');

// a straight way from (x0, s0) to (x1, s1) in points every `step` m
const line = (k, x0, s0, x1, s1, step = 20) => {const n = Math.max(1, Math.round(Math.hypot(x1 - x0, s1 - s0) / step)), p = [];for (let i = 0; i <= n; i++) p.push(x0 + (x1 - x0) * i / n, s0 + (s1 - s0) * i / n);return {k, p};};

test('the fare: start fee plus a price per km, the same as the taxi driver job', () => {
  assert.equal(TC.fare(0), 65);
  assert.equal(TC.fare(1000), 85);
  assert.equal(TC.fare(10000), 265);
  // the driver job's fare is for the straight line times its street factor
  for (const m of [300, 1200, 4000]) assert.equal(TC.fare(m * J.ROAD), J.taxiFare(m));
  assert.ok(TC.guess(1000) > TC.fare(1000));
});

test('a tile\'s car streets read straight from its packed stream are the same as the full decode', () => {
  globalThis.window = globalThis;
  require('../west-data.js');
  const WT = require('../west-tiles.js'), W = window.WEST;
  for (const k of [0, 17, 40, 69, W.tiles.length - 1]) {
    const a = TC.tileRoads(W, W.tiles[k]), b = WT.decode(W, W.tiles[k]).roads.filter(r => TC.KINDS.includes(r.k));
    assert.equal(a.length, b.length);
    a.forEach((r, i) => {assert.equal(r.k, b[i].k);assert.deepEqual(r.p, b[i].p);});
  }
});

test('the graph: shared points join ways, seams and short underpasses are closed, cul-de-sacs stay apart', () => {
  const G = TC.graph([[
    line('primary', 0, 0, 400, 0), line('residential', 200, 0, 200, 300),
    line('primary', 404, 3, 800, 3),// a seam: 5 m from the first primary's end
    line('secondary', 0, -100, 300, -100), line('secondary', 330, -100, 700, -100),// an underpass: 30 m gap, pointing at each other
    line('tertiary', 0, -400, 300, -400), line('tertiary', 600, -400, 900, -400),// a tunnel: 300 m
    line('residential', 0, 500, 200, 500), line('residential', 300, 500, 500, 500)// two cul-de-sacs 100 m apart: never joined
  ]]);
  const at = (x, s) => {for (let n = 0; n < G.N; n++) if (Math.hypot(G.x[n] - x, G.s[n] - s) < 1) return n;return -1;};
  const linked = (a, b) => {for (let q = G.off[a]; q < G.off[a + 1]; q++) {const e = G.adj[q];if (G.a[e] === b || G.b[e] === b) return G.kind[e];}return -1;};
  assert.ok(at(200, 0) >= 0 && G.off[at(200, 0) + 1] - G.off[at(200, 0)] === 3, 'the side street joins the main street');
  assert.ok(linked(at(400, 0), at(404, 3)) >= 0, 'the seam is closed');
  assert.equal(TC.KINDS[linked(at(300, -100), at(330, -100))], 'secondary', 'the underpass is driven at grade');
  assert.equal(linked(at(300, -400), at(600, -400)), TC.TUN, 'the tunnel piece');
  assert.equal(linked(at(200, 500), at(300, 500)), -1, 'cul-de-sacs stay apart');
});

test('the route takes the faster streets; pick-ups are never on a motorway', () => {
  // A square: a slow residential way straight across, a primary way round (longer but faster); a motorway beside.
  const G = TC.graph([[
    line('residential', 0, 0, 1000, 0), line('primary', 0, 0, 0, -150), line('primary', 0, -150, 1000, -150), line('primary', 1000, -150, 1000, 0),
    line('motorway', -20, 40, 1020, 40), line('motorway_link', 1000, 0, 1020, 40)
  ]]);
  const A = TC.nearest(G, 0, 30, {small: true}), B = TC.nearest(G, 1000, 30, {small: true});
  assert.notEqual(TC.KINDS[G.kind[A.e]], 'motorway');assert.ok(A.d > 25);
  const R = TC.route(G, A, B);
  assert.ok(R.L > 1200, `round the primary way (${R.L})`);
  assert.ok(R.time < 1000 / TC.SPEED[TC.KINDS.indexOf('residential')]);
  // the near motorway is found without `small`
  assert.equal(TC.KINDS[G.kind[TC.nearest(G, 500, 35).e]], 'motorway');
});

test('driving: never faster than the street, slow in a sharp bend, stops at the end and behind an obstacle, keeps right', () => {
  const R = TC.finishRoute([0, 0, 0, -300, 300, -300], [TC.KINDS.indexOf('primary'), TC.KINDS.indexOf('primary')]);
  const D = new TC.Drive(R), lim = TC.SPEED[TC.KINDS.indexOf('primary')], bend = TC.bends(R)[1];
  let vBend = Infinity, t = 0;
  while (!D.done && t < 200) {D.step(1 / 30);t += 1 / 30;assert.ok(D.v <= lim + 1e-6);if (Math.abs(D.d - 300) < 1) vBend = Math.min(vBend, D.v);}
  assert.ok(D.done && Math.abs(D.d - R.L) < 1e-6 && D.v === 0, 'arrived and stopped');
  assert.ok(vBend <= bend + .3, `slow in the bend: ${vBend.toFixed(1)} m/s (limit ${bend.toFixed(1)})`);
  assert.ok(t > R.L / lim && t < R.L / lim * 1.8, `a sensible time: ${t.toFixed(0)} s`);
  // going north (-s), the right is +x
  const D2 = new TC.Drive(R);D2.d = 100;D2.i = D2.seg(100);const p = D2.pose();assert.ok(p.x > 1 && Math.abs(p.s + 100) < .01);
  // an obstacle in the lane 60 m ahead: the taxi stops before it
  const D3 = new TC.Drive(R), obst = [{x: 2.5, s: -160}];
  for (let i = 0; i < 60 * 30; i++) D3.step(1 / 30, TC.gapAhead(D3, obst));
  assert.ok(D3.d < 160 - 3 && D3.d > 120, `stopped behind it at ${D3.d.toFixed(1)}`);
  assert.ok(D3.v < .05);
  // the time left goes down as it drives
  const D4 = new TC.Drive(R), e0 = D4.eta();for (let i = 0; i < 300; i++) D4.step(1 / 30);assert.ok(D4.eta() < e0);
});

test('the call: called, coming, waiting, riding, arrived; cancel only before the ride; the fare is paid at the end', () => {
  const C = new TC.Call({name: 'Oslo S'}, {money: 500});
  assert.equal(C.phase, 'finding');assert.ok(C.active);
  assert.ok(C.found(4000));assert.equal(C.phase, 'coming');assert.equal(C.quote, TC.fare(4000));
  assert.ok(C.go('arrive'));assert.equal(C.phase, 'waiting');
  assert.ok(C.go('board'));assert.equal(C.phase, 'riding');assert.ok(!C.can('cancel'), 'no cancel during the ride');
  C.driven = 1500;assert.equal(C.meter, TC.fare(1500));
  assert.equal(C.end('out', 1500), TC.fare(1500), 'out early: the distance driven');
  assert.equal(C.phase, 'arrived');assert.ok(C.go('leave'));assert.ok(C.go('gone'));assert.ok(!C.busy);
  // skip: the whole fare
  const S = new TC.Call({}, {money: 999});S.found(9000);S.go('arrive');S.go('board');assert.equal(S.end('skip'), TC.fare(9000));
  // not enough money: the taxi is not sent
  const P = new TC.Call({}, {money: 100});assert.ok(!P.found(9000));assert.equal(P.phase, 'failed');assert.equal(P.why, 'money');
  // cancel while it comes, and the wait at the pick-up runs out
  const X = new TC.Call({}, {money: 999});X.found(2000);assert.ok(X.go('cancel'));assert.equal(X.phase, 'cancelled');
  const Y = new TC.Call({}, {money: 999});Y.found(2000);Y.go('arrive');assert.ok(!Y.tickWait(TC.WAIT_S - 1));assert.ok(Y.tickWait(2));assert.equal(Y.phase, 'cancelled');
  // every move goes to a known phase
  for (const [from, m] of Object.entries(TC.MOVES)) {assert.ok(TC.PHASES.includes(from));for (const to of Object.values(m)) assert.ok(TC.PHASES.includes(to));}
});

test('the real map: every place on the list is found in the game\'s data and a taxi can drive there from home', () => {
  globalThis.window = globalThis;
  for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'grefsen-extra-data.js', 'holmenkollen-data.js', 'holmenkollen-extra-data.js', 'west-data.js', 'north-data.js', 'east-data.js', 'fjord-data.js']) require(path.join(__dirname, '..', f));
  require('../map-regions.js').joinAll(globalThis);
  const District = require('../district.js'), TT = require('../transit-timetable.js'), SL = require('../street-life-data.js');
  const D = window.SURROUNDINGS, districts = window.DISTRICTS.map(d => District.decode(d)), W = window.WEST;
  // the game sends the worker the same: packed lists and the tiles' road streams
  const handle = TC.service(), t0 = Date.now();
  const built = handle({op: 'build', lists: [TC.packWays(D.roads), ...districts.map(d => TC.packWays(d.roads))], tiles: W.tiles.map(t => ({r: t.r, x0: t.x0, s0: t.s0})), W: {q: W.q, pad: W.pad, roadKinds: W.roadKinds}});
  assert.equal(built.op, 'built');assert.ok(built.N > 40000 && built.tunnels > 10, JSON.stringify(built));
  assert.ok(Date.now() - t0 < 6000, 'built in a few seconds');
  const tt = TT.decode(require('../transit-data.js'));
  const sources = {home: {x: 0, s: 0}, stops: tt.places.filter(p => p.poles[0]).map(p => ({name: p.name, x: p.poles[0].x, s: p.poles[0].s})),
    stations: [...W.stations, ...districts.flatMap(d => d.stations || [])], places: [...W.places, ...districts.flatMap(d => d.places || [])], spots: W.spots, eger: SL.eger};
  const list = TC.resolve(sources);
  assert.deepEqual(list.map(p => p.id), TC.PLACES.map(p => p.id), 'every place is found');
  let turns = 0;
  for (const P of list.slice(1)) {
    const r = handle({op: 'plan', id: 1, from: {x: 0, s: 0}, to: P, seed: 3});
    assert.ok(r.ok, `${P.id}: ${r.why}`);
    const straight = Math.hypot(P.x, P.s);
    assert.ok(r.ride.L < straight * 1.9 + 1000, `${P.id}: ${Math.round(r.ride.L)} m by the streets, ${Math.round(straight)} m straight`);
    assert.ok(r.drop.d < 160, `${P.id}: dropped ${Math.round(r.drop.d)} m from it`);
    assert.equal(r.fare, TC.fare(r.ride.L));
    // the taxi comes a few hundred metres along the streets and ends where the ride starts
    assert.ok(r.come.L > 300 && r.come.L < 700, `${P.id}: comes ${Math.round(r.come.L)} m`);
    const n = r.come.pts.length;assert.ok(Math.hypot(r.come.pts[n - 2] - r.ride.pts[0], r.come.pts[n - 1] - r.ride.pts[1]) < .01);
    // it comes from behind (it need not turn round to drive you), and it has a way to drive off from both ends
    const cx = r.come.pts[n - 2] - r.come.pts[n - 4], cs = r.come.pts[n - 1] - r.come.pts[n - 3];
    if (Math.hypot(r.ride.pts[2] - r.ride.pts[0], r.ride.pts[3] - r.ride.pts[1]) > 3) turns += cx * (r.ride.pts[2] - r.ride.pts[0]) + cs * (r.ride.pts[3] - r.ride.pts[1]) < 0;
    for (const [w, at] of [[r.away0, r.pickup], [r.away1, r.drop]]) {assert.ok(w && w.L > 150, `${P.id}: a way away`);assert.ok(Math.hypot(w.pts[0] - at.x, w.pts[1] - at.s) < .01);}
  }
  assert.ok(turns <= 2, `the taxi turned round at ${turns} pick-ups`);
  // nowhere near a street (the middle of Østensjøvannet is far off the map's streets? use a point far out in the sea)
  assert.equal(handle({op: 'plan', id: 2, from: {x: -3000, s: 9000}, to: list[1], seed: 1}).why, 'street');
  assert.equal(handle({op: 'plan', id: 3, from: {x: 0, s: 0}, to: {x: 10, s: 5}, seed: 1}).why, 'here');
});

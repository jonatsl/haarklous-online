// The tunnels under Oslo (issue #188): the network from the real streets, its entrances, and the walk from the street down the
// shaft outside the 7-Eleven in Storgata into the tunnel (with the game's walk collision). The inputs are the game's own: the
// decoded Gamle Oslo patch, the metro from the timetable data, the road surface as the ground.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.join(__dirname, '..');
const R = require(path.join(root, 'tools/road-roughness.cjs'));
const W = R.load();
globalThis.window = globalThis;
const DATA = require(path.join(root, 'transit-data.js'));
const TT = require(path.join(root, 'transit-timetable.js'));
const UL = require(path.join(root, 'underground-layout.js'));
const CL = require(path.join(root, 'catacomb-layout.js'));
const collision = require(path.join(root, 'walk-collision.js'));
const {D, districts} = W;
const go = districts.find(d => d.name === 'gamle-oslo');
const net = TT.decode(DATA);
const heightLocal = (x, s) => D.ground + W.surface.height(x, s);
const input = UL.inputs(go, net);
const L = UL.build({...input, heightLocal});
const toWorld = (x, s) => ({x, z: s});// the collision does not care about the frame: the map's own is used
const segDist = (px, ps, ax, as, bx, bs) => {const dx = bx - ax, ds = bs - as, l2 = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (ps - as) * ds) / l2));return Math.hypot(px - ax - dx * t, ps - as - ds * t);};
const lineDist = (x, s, p) => {let b = Infinity;for (let i = 0; i + 3 < p.length; i += 2) b = Math.min(b, segDist(x, s, p[i], p[i + 1], p[i + 2], p[i + 3]));return b;};
const inPoly = (x, s, P) => {let r = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const a = P[i], b = P[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};

test('an extensive network: several km of tunnel, every hatch and room placed, the same on every computer', () => {
  assert.ok(L.total > 4000, `${L.total.toFixed(0)} m`);
  assert.ok(L.hatches.length >= 8, `${L.hatches.length} hatches`);
  assert.deepEqual(L.rooms.map(r => r.kind).sort(), ['break', 'graffiti', 'heating', 'pump', 'store', 'transformer', 'valve']);
  for (const k of ['utility', 'dark', 'brick', 'wide']) assert.ok(L.pieces.some(p => p.style === k), `no ${k} tunnel`);
  assert.ok(L.pieces.some(p => p.stair), 'no stairs between levels');
  const again = UL.build({...input, heightLocal});
  assert.equal(again.spaces.length, L.spaces.length);
  assert.deepEqual(again.spaces.map(s => s.loop.flat().map(v => +v.toFixed(3))), L.spaces.map(s => s.loop.flat().map(v => +v.toFixed(3))));
});

test('everything is connected: every space, and every way out reaches every other', () => {
  const seenFrom = start => {const seen = new Uint8Array(L.spaces.length), q = [start];seen[start] = 1;while (q.length) {const i = q.pop();for (const e of L.spaces[i].edges) if (e.open && e.to >= 0 && !seen[e.to]) {seen[e.to] = 1;q.push(e.to);}}return seen;};
  for (const e of L.exits) {
    const seen = seenFrom(e.space);
    L.spaces.forEach((s, i) => assert.ok(seen[i], `space ${i} (${s.name}) not reachable from ${e.id}`));
    for (const o of L.exits) assert.ok(seen[o.space], `${e.id} does not reach ${o.id}`);
  }
  // Openings are two-way and every space knows how far the nearest exit is.
  L.spaces.forEach((s, i) => s.edges.forEach(e => {if (e.open && e.to >= 0) assert.ok(L.spaces[e.to].edges.some(f => f.open && f.to === i), `${i} -> ${e.to} one way`);}));
  assert.ok(L.toExit.every(Number.isFinite));
});

test('the tunnels run under streets, stay under the ground, and keep away from the metro and the catacomb', () => {
  const named = go.roads.filter(r => r.n);
  for (const p of L.pieces) {
    const m = p.at(.5, 0), ground = heightLocal(m[0], m[1]), y = (p.y0 + p.y1) / 2;
    assert.ok(ground - (y + p.h) > 1.2, `piece ${p.i} under ${p.name}: ${(ground - y - p.h).toFixed(2)} m of ground over its ceiling`);
    if (p.style === 'stub' || p.style === 'shaftlink' || p.c.deep) continue;
    const d = Math.min(...named.filter(r => r.n === p.name).map(r => lineDist(m[0], m[1], r.p)));
    assert.ok(d < 12, `piece ${p.i} is ${d.toFixed(1)} m from ${p.name} (the street it is named after)`);
  }
  // Hatches are on the pavement: not in a building, not on the carriageway.
  for (const h of L.hatches) {
    assert.ok(!go.buildings.some(b => inPoly(h.x, h.s, b.ring)), `${h.id} in a building`);
    assert.ok(!go.roads.some(r => ['primary', 'secondary', 'tertiary', 'residential', 'unclassified'].includes(r.k) && lineDist(h.x, h.s, r.p) < r.w / 2 + .5), `${h.id} on a road`);
  }
  // The metro: tunnels at least 10 m from its lines, 50 m from its stations.
  const metro = net.dirs.filter(d => d.line && d.line.mode === 'metro').map(d => {const p = [];for (let k = 0; k < d.n; k++) p.push(d.X[k], d.S[k]);return p;});
  for (const s of L.spaces) for (const q of s.loop) {
    for (const p of metro) assert.ok(lineDist(q[0], q[1], p) > 10, `space ${s.idx} within 10 m of the metro`);
    for (const st of go.stations || []) assert.ok(Math.hypot(q[0] - st.x, q[1] - st.s) > 50, `space ${s.idx} within 50 m of ${st.name || 'a station'}`);
  }
  // The catacomb is under Torshovdalen, far away.
  const C = CL.build({heightLocal: CL.terrainSampler(D)}), cx = C.X0 + C.NX * C.CELL / 2, cs = C.S0 + C.NS * C.CELL / 2;
  for (const s of L.spaces) assert.ok(Math.hypot(s.cx - cx, s.cs - cs) > 400, 'too near the catacomb');
});

test('the Storgata entrance: an open hatch on the pavement outside the 7-Eleven, the long corridor south-west, the wide room north-east', () => {
  const E = L.entrance, H = L.stair.hatch;
  assert.ok(Math.hypot(H.x - L.SHOP.x, H.s - L.SHOP.s) < 9, `${Math.hypot(H.x - L.SHOP.x, H.s - L.SHOP.s).toFixed(1)} m from the shop`);
  assert.ok(!go.buildings.some(b => b.ring.some((q, i) => segDist(H.x, H.s, q[0], q[1], b.ring[(i + 1) % b.ring.length][0], b.ring[(i + 1) % b.ring.length][1]) < H.collar)), 'the hatch collar touches a building');
  assert.ok(E.f[0] < 0 && E.f[1] > 0, 'the corridor runs south-west');
  const wide = L.pieces.filter(p => p.style === 'wide');assert.ok(wide.length);
  for (const p of wide) {const m = p.at(.5, 0);assert.ok((m[0] - E.street[0]) * E.f[0] + (m[1] - E.street[1]) * E.f[1] < 0, 'the wide room is to the north-east');}
  assert.ok(L.stair.n % 2 === 0 && L.stair.depth > 5, `${L.stair.n} flights, ${L.stair.depth.toFixed(1)} m`);
  for (const fl of L.stair.flights) {const run = Math.abs(fl.u1 - fl.u0), rise = fl.yTop - fl.yBot;assert.ok(rise / run < 1.4, `flight ${fl.k} too steep`);}
});

test('walking in at the hatch, down the stair, through the passage and along the corridor (game collision code)', () => {
  const ground = {name: 'Street', points: [[-1600, 1400], [-700, 1400], [-700, 2700], [-1600, 2700]].map(([x, s]) => toWorld(x, s)), ceilingHeight: Infinity, surfaceKind: 'terrain',
    height: p => L.cutsGround(p.x, p.z) ? -1e4 : heightLocal(p.x, p.z)};
  const world = collision.createWorld({floors: [...L.floors(toWorld), ground], obstacles: L.obstacles(toWorld), radius: .18, clearance: .08});
  const S = L.stair, P = (u, v) => S.P(u, v), f0 = S.flights[0];
  // The route: the pavement before the gap in the railing, the top step, each flight and landing, the shaft floor, the passage, the corridor.
  const route = [P(f0.u0 - f0.dirU * 2.6, f0.v), P(f0.u0 - f0.dirU * .5, f0.v)];
  S.flights.forEach((fl, k) => {route.push(P(fl.u1, fl.v));const nx = S.flights[k + 1];if (nx) {const ue = fl.dirU > 0 ? 1.25 : -1.25;route.push(P(ue, fl.v), P(ue, nx.v));}});
  const last = S.flights[S.flights.length - 1];route.push(P(last.u1 + .3, last.v), P(last.u1 + .3, last.v + .7), P(.7, 1.75));// off the stair, round the end of its rail, into the passage
  const sh = L.shaft, arm = sh.arms[0].dir, j0 = L.joints.find(j => j.node && j.node.name === 'Storgata, at the 7-Eleven');
  route.push([sh.x + arm[0] * 3, sh.s + arm[1] * 3], [j0.x, j0.s], [j0.x + L.entrance.f[0] * 15, j0.s + L.entrance.f[1] * 15]);
  let p = {x: route[0][0], z: route[0][1], y: heightLocal(route[0][0], route[0][1])};
  for (const [k, q] of route.entries()) {
    for (let i = 0; i < 600; i++) {const dx = q[0] - p.x, dz = q[1] - p.z, d = Math.hypot(dx, dz);if (d < .15) break;const step = Math.min(.1, d), n = collision.move(world, p, {x: dx / d * step, z: dz / d * step}, 1.65, p.y);p = {x: n.x, z: n.z, y: n.y};}
    assert.ok(Math.hypot(q[0] - p.x, q[1] - p.z) < .3, `stuck before waypoint ${k} at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}, ${p.y.toFixed(2)})`);
  }
  const end = route[route.length - 1], i = L.spaceAt(end[0], end[1]);
  assert.ok(i >= 0 && Math.abs(p.y - L.floorAt(i, p.x, p.z)) < .05, `feet ${p.y.toFixed(2)} on the corridor floor ${i >= 0 && L.floorAt(i, p.x, p.z).toFixed(2)}`);
  assert.ok(L.deep(p.x, p.z, p.y) && L.inside(p.x, p.z, p.y));
  // Walls hold: from the corridor you cannot step into the racks or through the wall.
  const sp = L.spaces[i], side = sp.at(.5, sp.w + .5);assert.ok(!collision.canStand(world, toWorld(side[0], side[1]), 1.65, L.floorAt(i, side[0], side[1])));
  // You cannot fall into the open hatch from the side: the railing is in the way.
  const away = [-S.enterDir[0], -S.enterDir[1]], l = [away[1], -away[0]];
  let q = {x: S.hatch.x + l[0] * 2.4, z: S.hatch.s + l[1] * 2.4, y: S.hatch.top};
  for (let k = 0; k < 40; k++) {const n = collision.move(world, q, {x: -l[0] * .1, z: -l[1] * .1}, 1.65, q.y);q = {x: n.x, z: n.z, y: n.y};}
  assert.ok(Math.hypot(q.x - S.hatch.x, q.z - S.hatch.s) > S.hatch.r, 'walked into the hatch past the railing');
});

test('the explorer map: blank at first, fills in with what you can see, saved and loaded', () => {
  const ex = UL.explorer(L, null);assert.equal(ex.count, 0);
  const j0 = L.joints.find(j => j.node && j.node.name === 'Storgata, at the 7-Eleven');
  assert.ok(ex.reveal(j0.x, j0.s, 18) > 3);
  assert.ok(ex.seen[j0.space] && ex.seen[L.shaft.space] === 0 || ex.seen[j0.space], 'the junction is seen');
  // Nothing far away or round a corner: every seen space has a corner within the radius.
  L.spaces.forEach((s, i) => {if (ex.seen[i]) assert.ok(s.loop.some(q => Math.hypot(q[0] - j0.x, q[1] - j0.s) <= 18.01), `space ${i} seen from too far`);});
  const far = L.spaces.findIndex(s => Math.hypot(s.cx - j0.x, s.cs - j0.s) > 200);assert.equal(ex.seen[far], 0);
  const saved = ex.save(), ex2 = UL.explorer(L, saved);assert.equal(ex2.count, ex.count);assert.deepEqual(Array.from(ex2.seen), Array.from(ex.seen));
  assert.equal(UL.explorer(L, 'not base64!!').count, 0);
});

test('the street outside the 7-Eleven: the hatch is in paving, no tree beside it, the ground cut round it', () => {
  window.UndergroundLayout = UL;
  require(path.join(root, 'game-underground.js'));// sets window.GameUnderground
  const copy = districts.map(d => ({...d, trees: d.trees.slice(), areas: d.areas.slice(), cuts: (d.cuts || []).slice()}));
  const E = UL.entrancePoint(go.roads), near = d => d.trees.filter(t => Math.hypot(t.x - E.x, t.s - E.s) < 3.5).length;
  assert.ok(copy.some(near), 'a mapped tree stands beside the hatch before');
  const got = window.GameUnderground.prepare(copy);
  assert.ok(got && Math.hypot(got.x - E.x, got.s - E.s) < 1e-9);
  assert.equal(copy.reduce((a, d) => a + near(d), 0), 0, 'no tree within 3.5 m of the hatch');
  const g2 = copy.find(d => d.name === 'gamle-oslo'), pave = g2.areas.find(a => a.k === 'pavement');
  assert.ok(pave, 'a pavement area round the hatch');
  const P = [];for (let i = 0; i < pave.o.length; i += 2) P.push([pave.o[i], pave.o[i + 1]]);
  for (const [dx, ds] of [[0, 0], [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]]) assert.ok(inPoly(E.x + dx, E.s + ds, P), 'the paving reaches round the collar');
  assert.ok(g2.cuts.some(c => c.every(([x, s]) => Math.abs(Math.hypot(x - E.x, s - E.s) - 1.35) < 1e-6)), 'the hole in the ground');
});

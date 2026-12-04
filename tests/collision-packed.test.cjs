// The packed collision world (issue #242): walk-collision.js keeps the static solids in typed arrays with a grid of index
// lists, not one object per solid. It must give exactly the same answers as the old world (one object per solid, a Map of
// cells). The old module is kept here only, in tests/fixtures/walk-collision-old.cjs; both are given the same made-up town
// (floors on a hilly ground, rooms, storeys, a ramp, a slab you step onto, ~2,000 solids of every kind: thin walls, lintels,
// slanted ones, water, solids with rooms hollowed out, huge ones over many cells; solids added later, moving and parked
// ones, floors added later) and a few thousand random moves and questions, and every answer is compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const NEW = require('../walk-collision.js');
const OLD = require('./fixtures/walk-collision-old.cjs');

function rng(seed) {let s = seed >>> 0;return () => {s = (s + 0x6D2B79F5) >>> 0;let t = s;t = Math.imul(t ^ (t >>> 15), t | 1);t ^= t + Math.imul(t ^ (t >>> 7), t | 61);return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};}
const rect = (x, z, w, d) => [{x, z}, {x: x + w, z}, {x: x + w, z: z + d}, {x, z: z + d}];
const turned = (cx, cz, w, d, a) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => ({x: cx + u * Math.cos(a) - v * Math.sin(a), z: cz + u * Math.sin(a) + v * Math.cos(a)}));
const hill = p => 2 * Math.sin(p.x / 37) + 1.5 * Math.cos(p.z / 23);

function town(seed) {
  const r = rng(seed), R = (a, b) => a + (b - a) * r();
  const floors = [{name: 'ground', points: rect(-200, -200, 400, 400), height: hill, ceilingHeight: Infinity, surfaceKind: 'terrain'}];
  const obstacles = [];
  // Rooms with ceilings, two storeys and a ramp between them, a slab you step onto.
  for (let k = 0; k < 25; k++) {
    const x = R(-150, 130), z = R(-150, 130), y = Math.round(R(-1, 3) * 10) / 10;
    floors.push({name: 'room ' + k, points: rect(x, z, 8, 6), y, ceilingHeight: 2.5});
    floors.push({name: 'upper ' + k, points: rect(x, z, 8, 6), y: y + 2.85, ceilingHeight: 2.5});
    floors.push({name: 'ramp ' + k, points: rect(x + 8, z, 4, 6), y, slope: {x: 2.85 / 4, z: 0, origin: {x: x + 8, z}}, ceilingHeight: 2.3});
    obstacles.push({points: rect(x - .1, z - .1, 8.2, .1), minY: y, maxY: y + 6, kind: 'wall'});
    obstacles.push({points: rect(x + 3, z + 2, 1, 1), minY: y + 2.04, maxY: y + 2.5, kind: 'lintel'});
    obstacles.push({points: rect(x + 1, z + 4, 1.2, .8), minY: y, maxY: y + .75, kind: 'table'});
  }
  floors.push({name: 'slab', points: rect(10, 10, 3, 2), y: hill({x: 11.5, z: 11}) + .15, ceilingHeight: Infinity, steppable: true});
  for (let k = 0; k < 2000; k++) {
    const x = R(-190, 190), z = R(-190, 190), y = hill({x, z}), t = r();
    if (t < .3) obstacles.push({points: rect(x, z, R(.3, 12), R(.3, 12)), minY: y - .5, maxY: y + R(.3, 15), kind: 'building'});
    else if (t < .5) obstacles.push({points: turned(x, z, R(.02, 4), R(.02, .2), R(0, Math.PI)), minY: y - .2, maxY: y + R(.5, 3), kind: 'fence'});
    else if (t < .65) obstacles.push({points: turned(x, z, .28, .28, R(0, 1)), minY: y - .5, maxY: y + 6, kind: 'tree'});
    else if (t < .72) obstacles.push({points: rect(x, z, R(1, 3), R(1, 3)), minY: y + R(1.5, 2.5), maxY: y + 3, kind: 'roof'});
    else if (t < .77) obstacles.push({points: rect(x, z, R(2, 9), R(2, 9)), minY: y - 3, maxY: y + .3, kind: 'water'});
    else if (t < .82) obstacles.push({points: rect(x, z, R(.5, 2), R(.5, 2)), minY: y, maxY: y + 1.1, noJump: true, kind: 'counter'});
    else if (t < .87) obstacles.push({points: rect(x, z, 10, 10), minY: y - .5, maxY: y + 12, kind: 'building', voids: [{points: rect(x + 2, z + 2, 6, 6), minY: -Infinity, maxY: y + 4}, {points: rect(x + 1, z + 1, 2, 8), minY: y + 4, maxY: y + 7}]});
    else if (t < .9) obstacles.push({points: [{x, z}, {x: x + R(1, 5), z: z + R(-2, 2)}, {x: x + R(0, 3), z: z + R(2, 5)}, {x: x - R(0, 2), z: z + R(1, 3)}, {x: x - 1, z: z + .5}], minY: y - .5, maxY: y + R(.4, 1.5), kind: 'rock'});
    else obstacles.push({points: rect(x, z, R(.4, 2.5), R(.4, 2.5)), minY: y - .2, maxY: y + R(.3, 1.4), kind: 'crate'});
  }
  // Huge ones over many cells, and odd ones: a point, a line, no height limits.
  obstacles.push({points: rect(-195, -60, 390, 1.5), minY: -50, maxY: hill({x: 0, z: -60}) + 1, kind: 'long wall'});
  obstacles.push({points: rect(60, 60, 70, 70), kind: 'water'});
  obstacles.push({points: [{x: 5, z: 5}], minY: 0, maxY: 3, kind: 'point'});
  obstacles.push({points: [{x: 7, z: 5}, {x: 9, z: 7}], minY: -5, maxY: 5, kind: 'line'});
  const added = [];
  for (let k = 0; k < 120; k++) {const x = R(-180, 180), z = R(-180, 180), y = hill({x, z});added.push({points: rect(x, z, R(.5, 6), R(.5, 6)), minY: y - .5, maxY: y + R(.5, 8), kind: 'west', ...(k % 9 ? {} : {voids: [{points: rect(x + .2, z + .2, .3, .3), minY: -Infinity, maxY: y + 2}]})});}
  const mk = (k, x, z) => {const y = hill({x, z}), points = turned(x, z, 2.2, 1, R(0, 3));return {points, minY: y, maxY: y + 1.5, owner: 'car' + k};};
  const withBounds = o => ({...o, bounds: {minX: Math.min(...o.points.map(p => p.x)), maxX: Math.max(...o.points.map(p => p.x)), minZ: Math.min(...o.points.map(p => p.z)), maxZ: Math.max(...o.points.map(p => p.z))}});
  const dynamic = Array.from({length: 30}, (_, k) => withBounds(mk(k, R(-100, 100), R(-100, 100))));
  const parked = Array.from({length: 200}, (_, k) => withBounds(mk(100 + k, R(-190, 190), R(-190, 190))));
  const moving = Array.from({length: 5}, (_, k) => withBounds(mk(500 + k, R(-60, 60), R(-60, 60))));
  const decks = [{name: 'deck', points: rect(-40, 30, 60, 8), y: 6, ceilingHeight: Infinity}];
  return {floors, obstacles, added, dynamic, parked, moving, decks, rand: R, r};
}

// The same world in both modules (the parked layer, the moving solids, solids and floors added after the start).
function pair(T, radius, share) {
  const make = (C, obstacles) => {
    const w = C.createWorld({floors: T.floors, obstacles, radius, clearance: .08});
    C.addStatic(w, T.added);C.setDynamic(w, T.dynamic);C.setParked(w, C.parkedLayer(T.parked));C.setMoving(w, T.moving);C.addFloors(w, T.decks);
    return w;
  };
  return {o: make(OLD, T.obstacles), n: make(NEW, share || T.obstacles)};
}
// Answers made comparable: a floor by its number in its world, a static solid by its number (the old world's objects are
// copies; the new world gives the number), a shared solid (added, moving) as it is.
function plain(v, w, seen = new Map()) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(x => plain(x, w, seen));
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'floor') out.floor = x ? w.floors.indexOf(x) : x;
    else if (k === 'solid') out.solid = typeof x === 'number' ? x : Array.isArray(w.obstacles) && w.obstacles.includes(x) ? w.obstacles.indexOf(x) : x && (x.owner || x.kind);
    else out[k] = plain(x, w, seen);
  }
  return out;
}
const same = (w, fn, what) => {const a = plain(fn(OLD, w.o), w.o), b = plain(fn(NEW, w.n), w.n);assert.deepStrictEqual(b, a, what);};

function askEverything(w, T, n, label) {
  const R = T.rand;let moves = 0;
  for (let k = 0; k < n; k++) {
    const p = {x: R(-195, 195), z: R(-195, 195)}, d = {x: R(-1.5, 1.5), z: R(-1.5, 1.5)}, eye = R() < .7 ? 1.6 : .9;
    // feet: on the ground, on a room's floor, on the upper storey, or in the air
    const g = OLD.supportAt(w.o, p, hill(p)), y = [hill(p), g ? g.y : hill(p), hill(p) + 2.85, hill(p) + R(0, 4), R(-1, 9)][k % 5];
    const at = `${label} #${k} (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) y ${y.toFixed(2)}`;
    same(w, (C, W) => C.supportAt(W, p, y), 'supportAt ' + at);
    same(w, (C, W) => C.canStand(W, p, eye, y), 'canStand ' + at);
    same(w, (C, W) => C.canStand(W, p, eye, y, true), 'canStand static ' + at);
    same(w, (C, W) => C.hitsSolid(W, p, y, y + 1.2), 'hitsSolid ' + at);
    same(w, (C, W) => C.hitsSolid(W, p, y, y + 1.2, 'car' + (k % 40)), 'hitsSolid owner ' + at);
    same(w, (C, W) => C.hitsSolid(W, p, y, y + 1.2, null, true), 'hitsSolid static ' + at);
    same(w, (C, W) => {const nn = {x: 0, z: 0};return [C.overlapDepth(W, p, y - 1, y + 2, nn, 'car3'), nn];}, 'overlapDepth ' + at);
    same(w, (C, W) => [C.groundBelow(W, p, y), C.headroom(W, p, y), C.ceilingAt(W, p, y), C.roofAt(W, p, y), C.floorAt(W, p, y)], 'heights ' + at);
    same(w, (C, W) => C.clampEyeHeight(W, p, eye, .3, y), 'clampEyeHeight ' + at);
    same(w, (C, W) => C.canPass(W, p, eye, y), 'canPass ' + at);
    same(w, (C, W) => C.canPass(W, p, eye, y, Infinity), 'canPass any drop ' + at);
    if (g) {
      same(w, (C, W) => C.move(W, p, d, eye, g.y), 'move ' + at);
      same(w, (C, W) => C.walk(W, p, d, eye, g.y), 'walk ' + at);
      if (OLD.canStand(w.o, p, eye, g.y)) moves++;
    }
    same(w, (C, W) => C.airMove(W, p, d, eye, y), 'airMove ' + at);
    if (k % 10 === 0) {
      const dir = {x: Math.cos(k), z: Math.sin(k)};
      same(w, (C, W) => C.climbAt(W, p, dir, eye, y + .1, y + 1.6, y + 1.25), 'climbAt ' + at);
      same(w, (C, W) => C.findSafeSpawn(W, p, eye, {maxDistance: 1.5, step: .1, y}), 'findSafeSpawn ' + at);
    }
  }
  return moves;
}

test('the packed world answers every question exactly as the old one (a made-up town, random places and moves)', () => {
  const T = town(242);
  for (const radius of [.18, .6, 1.25, 7]) {
    const w = pair(T, radius);
    const moves = askEverything(w, T, radius === .18 ? 2500 : 600, 'r ' + radius);
    assert.ok(moves > (radius === .18 ? 500 : radius === 7 ? 5 : 30), `only ${moves} real moves at r ${radius}`);console.log(`r ${radius}: ${moves} moves from a place you can stand`);
  }
});

test('long walks and jumps go the same way, step by step', () => {
  const T = town(7), w = pair(T, .18), R = T.rand;
  for (let k = 0; k < 120; k++) {
    let a = {x: R(-150, 150), z: R(-150, 150)};const g = OLD.supportAt(w.o, a, hill(a));if (!g) continue;
    let b = {...a}, ya = g.y, yb = g.y;const dir = R(0, 2 * Math.PI);
    for (let s = 0; s < 60; s++) {
      const d = {x: Math.cos(dir + s * .05) * .3, z: Math.sin(dir + s * .05) * .3};
      const na = OLD.walk(w.o, a, d, 1.6, ya), nb = NEW.walk(w.n, b, d, 1.6, yb);
      assert.deepStrictEqual(nb, na, `walk ${k} step ${s}`);a = na;b = nb;ya = na.y;yb = nb.y;
    }
    // a jump from there, running the same way
    const sa = OLD.startJump({x: a.x, z: a.z, y: ya, vx: Math.cos(dir) * 3.5, vz: Math.sin(dir) * 3.5}), sb = NEW.startJump({...sa});
    for (let s = 0; s < 90; s++) {
      const o = {eye: 1.6, held: s < 10, wish: {x: Math.cos(dir) * 3.5, z: Math.sin(dir) * 3.5}};
      const ea = OLD.stepAir(w.o, sa, 1 / 60, o), eb = NEW.stepAir(w.n, sb, 1 / 60, o);
      assert.deepStrictEqual(plain(eb, w.n), plain(ea, w.o), `jump ${k} step ${s}`);
      assert.deepStrictEqual(plain(sb, w.n), plain(sa, w.o), `jump ${k} state ${s}`);
      if (ea.landed || ea.stuck) break;
    }
  }
});

test('worlds sharing one packed list (the vehicle worlds) answer as worlds of their own; solids come and go the same way', () => {
  const T = town(99), store = NEW.packSolids(T.obstacles);
  for (const radius of [.6, 1.25]) {
    const w = pair(T, radius, store);
    assert.equal(w.n.obstacles, store);
    askEverything(w, T, 400, 'shared r ' + radius);
  }
  // packSolids(list, like) gives like back for the same solids made again (game-main.js worldFor), a new list when one differs
  const copy = () => T.obstacles.map(o => JSON.parse(JSON.stringify(o, (k, v) => v === Infinity ? 'inf' : v === -Infinity ? '-inf' : v), (k, v) => v === 'inf' ? Infinity : v === '-inf' ? -Infinity : v));
  assert.equal(NEW.packSolids(copy(), store), store);
  for (const change of [L => {L[5].points[1].x += 1e-9;}, L => {L[7].maxY += .01;}, L => {L[9].kind = 'water';}, L => {L.pop();}, L => {const v = L.find(o => o.voids);v.voids[1].maxY += 1;}]) {
    const L = copy();change(L);assert.notEqual(NEW.packSolids(L, store), store);
  }
  // a world made from another world's obstacles (case-game.js) gets the same packed list
  const a = NEW.createWorld({floors: T.floors, obstacles: T.obstacles, radius: .18}), b = NEW.createWorld({floors: T.floors, obstacles: a.obstacles, radius: .24});
  assert.equal(b.obstacles, a.obstacles);
  // west tiles: added, taken away, added again
  const w = pair(T, .18), half = T.added.slice(0, 60);
  OLD.removeStatic(w.o, half);NEW.removeStatic(w.n, half);askEverything(w, T, 300, 'removed');
  OLD.addStatic(w.o, half);NEW.addStatic(w.n, half);askEverything(w, T, 300, 'added again');
  const h = {o: OLD.addFloors(w.o, [{points: rect(-10, -10, 20, 20), y: 3}]), n: NEW.addFloors(w.n, [{points: rect(-10, -10, 20, 20), y: 3}])};
  askEverything(w, T, 200, 'deck added');OLD.removeFloors(w.o, h.o);NEW.removeFloors(w.n, h.n);askEverything(w, T, 200, 'deck removed');
});

test('a packed world is much smaller than the old one, and its questions are not slower', () => {
  const T = town(5);
  const size = list => {let s = 0;for (const k of ['start', 'xz', 'box', 'minY', 'maxY', 'w', 'flag']) s += list[k].byteLength;return s;};
  const w = NEW.createWorld({floors: T.floors, obstacles: T.obstacles, radius: .18}), g = w.grid;
  const bytes = size(w.obstacles) + (g.cid ? g.cid.byteLength : 0) + g.sOff.byteLength + g.sList.byteLength + g.bOff.byteLength + g.bList.byteLength;
  assert.ok(bytes < T.obstacles.length * 200, `${bytes} bytes for ${T.obstacles.length} solids`);
  // (the speed is measured in docs/DECISIONS.md on the real map; here only that a batch is not far slower than the old one)
  const ws = pair(T, .18), R = T.rand, P = Array.from({length: 4000}, () => ({x: R(-190, 190), z: R(-190, 190)}));
  const time = (C, W) => {const t0 = process.hrtime.bigint();let c = 0;for (let rep = 0; rep < 3; rep++) for (const p of P) {const y = hill(p);if (C.canStand(W, p, 1.6, y)) c++;if (C.hitsSolid(W, p, y, y + 1)) c++;C.move(W, p, {x: .3, z: .2}, 1.6, y);}return [Number(process.hrtime.bigint() - t0) / 1e6, c];};
  time(OLD, ws.o);time(NEW, ws.n);// (warm up)
  const [to, co] = time(OLD, ws.o), [tn, cn] = time(NEW, ws.n);
  assert.equal(cn, co);
  assert.ok(tn < to * 1.5, `new ${tn.toFixed(1)} ms, old ${to.toFixed(1)} ms`);
});

test('vehicle worlds from one base (issue #272) share floors, edges and two grids, and answer as worlds of their own', () => {
  const T = town(272), store = NEW.packSolids(T.obstacles), base = NEW.worldBase(T.floors);
  const pad = r => r <= 1.25 ? 2.05 : r <= 7 ? 7.8 : 0;
  const made = [];
  for (const radius of [.45, .6, .95, 1.25, 1.6, 3.6, 7]) {
    const n = NEW.createWorld({floors: [], base, gridPad: pad(radius), obstacles: store, radius, clearance: .08});
    NEW.addStatic(n, T.added);NEW.setDynamic(n, T.dynamic);NEW.setParked(n, NEW.parkedLayer(T.parked));NEW.setMoving(n, T.moving);NEW.addFloors(n, T.decks);
    const o = OLD.createWorld({floors: T.floors, obstacles: T.obstacles, radius, clearance: .08});
    OLD.addStatic(o, T.added);OLD.setDynamic(o, T.dynamic);OLD.setParked(o, OLD.parkedLayer(T.parked));OLD.setMoving(o, T.moving);OLD.addFloors(o, T.decks);
    askEverything({o, n}, T, radius < 1.3 ? 500 : 250, 'base r ' + radius);
    made.push(n);
  }
  // one boundary for all; one grid for the small radii and one for the big ones
  assert.ok(made.every(w => w.boundary === made[0].boundary));
  assert.equal(new Set(made.map(w => w.grid)).size, 2);
  assert.equal(made[0].grid, made[3].grid);assert.equal(made[4].grid, made[6].grid);
  // a deck added in one world is not in another
  assert.ok(made[0].floors.length !== made[1].floors.length || made[0].floors[made[0].floors.length - 1] !== made[1].floors[made[1].floors.length - 1]);
  // new packed solids: the grid is made again for them
  const other = NEW.packSolids(T.obstacles.slice(1)), w2 = NEW.createWorld({base, gridPad: 2.05, obstacles: other, radius: .6});
  assert.notEqual(w2.grid, made[0].grid);
});

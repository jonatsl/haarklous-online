// Walk-in places in the west of Oslo (issue #219): the rows come after every older place, each room is cut into its real
// building at least 30 m inside its tile, the tile takes the cut outline when it is decoded, and you can walk from the street
// through the door to the counter.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const ROOT = path.join(__dirname, '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'west-data.js'));
const GP = require('../game-places.js'), WT = require('../west-tiles.js'), PLACES = require('../places-data.js'), WC = require('../walk-collision.js');
const W = window.WEST;
const list = GP.decode(PLACES), west = list.filter(p => p.patch === 'west');
const inside = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
const preps = GP.prepareWest(list, {W, WT});
const ix = WT.index(W), grids = new Map(), grid = k => {if (!grids.has(k)) grids.set(k, WT.heights(W.tiles[k], W.step));return grids.get(k);};
const natural = (x, s) => {const k = ix.at(x, s);return k < 0 ? 0 : WT.heightOn(grid(k), x, s);};
// The ground as the game builds it: each tile's street surface, as west-world.js makes it (the rows are 30 m inside their tile,
// so no blending with the next tile there).
const RS = require('../road-surface.js'), surfaces = new Map(), MARGIN = 96;
const surfaceOf = k => {
  if (surfaces.has(k)) return surfaces.get(k);
  const t = W.tiles[k], x0 = t.x0 - MARGIN, s0 = t.s0 - MARGIN, x1 = t.x1 + MARGIN, s1 = t.s1 + MARGIN;
  const inBox = r => {for (let i = 0; i < r.p.length; i += 2) if (r.p[i] >= x0 - 30 && r.p[i] <= x1 + 30 && r.p[i + 1] >= s0 - 30 && r.p[i + 1] <= s1 + 30) return true;return false;};
  const near = W.tiles.filter(u => u.x0 <= x1 && x0 <= u.x1 && u.s0 <= s1 && s0 <= u.s1).map(u => WT.decode(W, u)), roads = near.flatMap(d => d.roads).filter(inBox);
  // (with the bridges' decks, as west-world.js builds it)
  const bridges = RS.bridgesOf({ways: near.flatMap(d => d.bridges || []).filter(inBox).map(b => [b.id, b.k, b.n, b.L, b.w, b.p, b.under])});
  const G = {id: 1000 + k, name: 'west ' + k, x0, s0, step: W.step, nx: Math.round((x1 - x0) / W.step) + 1, ns: Math.round((s1 - s0) / W.step) + 1, nat: (i, j, x, s) => natural(x, s)};
  const R = RS.create({natural, grids: [G], gridFor: (x, s) => x >= x0 && x <= x1 && s >= s0 && s <= s1 ? G : null, sets: [{roads, owns: (x, s) => ix.at(x, s) >= 0}], easeFrom: 0, bridges});
  surfaces.set(k, R);return R;
};
const height = (x, s) => {const k = ix.at(x, s);return k < 0 ? 0 : surfaceOf(k).height(x, s);};

test('the west rows: after every older place, 25 or more, spread over the west, with clothes shops and barbers', () => {
  const firstWest = list.findIndex(p => p.patch === 'west');
  assert.ok(firstWest > 0 && list.slice(firstWest).every(p => p.patch === 'west'), 'the west rows come last');
  assert.ok(west.length >= 25, `${west.length} places`);
  const areas = new Set(west.map(p => p.area));
  for (const a of ['Majorstuen', 'Frogner', 'Vika', 'Skøyen', 'Røa', 'Lysaker', 'Jar', 'Bekkestua']) assert.ok(areas.has(a), `no place at ${a}`);
  assert.ok(west.filter(p => p.kind === 'clothes').length >= 3, 'clothes shops');
  assert.ok(west.filter(p => p.kind === 'barber').length >= 2, 'barbers');
  for (const k of ['cafe', 'pub', 'grocery', 'library', 'church']) assert.ok(west.some(p => p.kind === k), `no ${k}`);
  for (const p of west) assert.ok(GP.KINDS[p.kind] && p.name.length >= 3 && Number.isInteger(p.tile), p.id);
});

test('every west room is cut into its building, 30 m inside its tile, and no two rooms overlap', () => {
  assert.equal(preps.length, west.length, `cut: ${preps.length} of ${west.length}`);
  const rooms = [];
  for (const q of preps) {
    const F = q.frame, at = q.at, t = W.tiles[q.west.k], orig = WT.decode(W, t).buildings[q.west.i].ring;
    assert.ok(F.W >= 3.5 && F.D >= 4.4, `${q.p.id}: room ${F.W.toFixed(1)} × ${F.D.toFixed(1)} m`);
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) assert.ok(inside(at(F.W * i / 8, F.D * j / 8), orig), `${q.p.id}: the room inside its building`);
    for (const a of [.5, F.W / 2, F.W - .5]) assert.ok(!inside(at(a, -.3), orig), `${q.p.id}: the front on the street wall`);
    for (const p of [at(0, 0), at(F.W, 0), at(F.W, F.D), at(0, F.D), at(F.aDoor, -8)]) assert.ok(Math.min(p[0] - t.x0, t.x1 - p[0], p[1] - t.s0, t.s1 - p[1]) >= 29.9, `${q.p.id}: 30 m inside its tile`);
    // The tile takes the cut outline (west-world's decode reads W.placeCuts).
    assert.ok(W.placeCuts[q.west.k].some(c => c.i === q.west.i && c.ring.length === orig.length + 4), `${q.p.id}: the cut is kept for the tile`);
    rooms.push({id: q.p.id, room: [at(0, 0), at(F.W, 0), at(F.W, F.D), at(0, F.D)]});
  }
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const A = rooms[i], B = rooms[j];if (Math.hypot(A.room[0][0] - B.room[0][0], A.room[0][1] - B.room[0][1]) > 60) continue;
    for (let k = 0; k < 4; k++) {const m = [(A.room[k][0] * 3 + A.room[(k + 2) % 4][0]) / 4, (A.room[k][1] * 3 + A.room[(k + 2) % 4][1]) / 4];assert.ok(!inside(m, B.room), `${A.id} overlaps ${B.id}`);}
  }
});

test('from the street through the door to the counter (on the tile\'s street surface), and back out', () => {
  const toWorld = (x, s) => ({x, z: s}), fails = [];
  for (const q of preps) {
    const P = GP.plan(q, {toWorld, height: (x, z) => height(x, z)}), F = q.frame, o = q.at(F.W / 2, F.D / 2);
    const near = WT.decode(W, W.tiles[q.west.k]).buildings.map((b, i) => i === q.west.i ? W.placeCuts[q.west.k].find(c => c.i === i).ring : b.ring)
      .filter(r => r.some(p => Math.hypot(p[0] - o[0], p[1] - o[1]) < 60)).map(r => ({points: r.map(([x, s]) => ({x, z: s})), minY: -1e3, maxY: 1e3, kind: 'building'}));
    const ground = {points: [{x: -2e4, z: -5e3}, {x: 5e3, z: -5e3}, {x: 5e3, z: 6e3}, {x: -2e4, z: 6e3}], height: p => height(p.x, p.z), ceilingHeight: Infinity};
    const wd = WC.createWorld({floors: [...P.floors, ground], obstacles: [...P.obstacles, ...near], radius: .18, clearance: .08});
    const S = .5, A0 = -1.5, B0 = -3, nA = Math.ceil((F.W + 3) / S), nB = Math.ceil((F.D - B0 + .5) / S), Wd = (a, b) => toWorld(...q.at(a, b));
    const i0 = Math.round((F.aDoor - A0) / S), sp = Wd(A0 + i0 * S, B0), cu = P.lay.counter.customer;
    const step = (p0, i, j) => {
      const t = Wd(A0 + i * S, B0 + j * S), p = {...p0};
      for (let k = 0; k < 6; k++) {const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);if (d < .01) break;const s = Math.min(.25, d) / d, n = WC.move(wd, p, {x: dx * s, z: dz * s}, 1.65, p.feet);p.x = n.x;p.z = n.z;p.feet = n.y;}
      return Math.hypot(t.x - p.x, t.z - p.z) < .05 ? p : null;
    };
    const search = (i, j, pos, goal) => {
      const seen = new Set([`${i},${j},${Math.round(pos.feet * 4)}`]), queue = [{i, j, pos}];
      while (queue.length) {
        const n = queue.shift();if (goal(n.i, n.j, n.pos.feet)) return n;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = n.i + di, b = n.j + dj;if (a < 0 || b < 0 || a > nA || b > nB) continue;
          const r = step(n.pos, a, b);if (!r) continue;const k = `${a},${b},${Math.round(r.feet * 4)}`;if (seen.has(k)) continue;seen.add(k);queue.push({i: a, j: b, pos: r});
        }
      }
      return null;
    };
    const there = search(i0, 0, {...sp, feet: height(sp.x, sp.z)}, (i, j, y) => Math.hypot(A0 + i * S - cu.a, B0 + j * S - cu.b) < .55 && Math.abs(y - P.floorY) < .3);
    if (!there) {fails.push(`${q.p.id}: cannot walk to the counter`);continue;}
    if (!search(there.i, there.j, there.pos, (i, j) => j === 0)) fails.push(`${q.p.id}: no way back out`);
  }
  assert.deepEqual(fails, []);
});

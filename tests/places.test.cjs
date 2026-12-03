// Shops, cafés, pubs and public buildings you can walk into (issue #200): the list, the opening-hours rules, every room cut into
// its real building's street wall without touching another room, and a walk from the street through the door to the counter.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const GP = require('../game-places.js');
const PLACES = require('../places-data.js');

const list = GP.decode(PLACES);
const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
const inside = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};

test('the list: at least 60 places, known kinds, names, and the 7-Eleven by the tunnel hatch', () => {
  assert.ok(list.length >= 60, `${list.length} places`);
  const ids = new Set();
  for (const p of list) {
    assert.ok(GP.KINDS[p.kind], `${p.id}: kind ${p.kind}`);
    assert.ok(typeof p.name === 'string' && p.name.length >= 3 && !/undefined|null/.test(p.name), `${p.id}: name "${p.name}"`);
    assert.ok(!ids.has(p.id), `${p.id} twice`);ids.add(p.id);
    assert.ok(p.week, `${p.id}: opening hours`);
  }
  const kinds = new Set(list.map(p => p.kind));
  for (const k of ['grocery', 'kiosk', 'bakery', 'cafe', 'fastfood', 'pub', 'monopolet', 'pharmacy', 'books', 'sports', 'flowers', 'hardware', 'records', 'clothes', 'barber', 'church', 'cinema', 'swim', 'library', 'post', 'bank'])
    assert.ok(kinds.has(k), `no ${k}`);
  assert.ok(list.filter(p => p.kind === 'clothes').length >= 6, 'six or more clothes shops');
  assert.ok(list.filter(p => p.kind === 'barber').length >= 4, 'four or more barbers');
  assert.ok(list.filter(p => p.kind === 'church').length >= 2, 'two or more churches');
  assert.ok(list.some(p => p.kind === 'kiosk' && /^7-Elleven/.test(p.name) && /Storgata/.test(p.name + p.street)), 'the 7-Eleven in Storgata');
  for (const p of list) for (const it of GP.KINDS[p.kind].menu || []) if (it.bag) assert.ok(GP.PRODUCTS.some(q => q.id === it.bag), `${p.kind}: ${it.bag} is a product`);
});

test('opening hours: the OpenStreetMap forms, past midnight, the plate', () => {
  const w = GP.hours('Mo-Fr 07:00-23:00; Sa 08:00-22:00; Su off');
  const at = (day, h, m = 0) => new Date(2026, 11, 6 + day, h, m);// 6 Dec 2026 is a Sunday
  assert.equal(GP.openAt(w, at(1, 7)), true);assert.equal(GP.openAt(w, at(1, 6, 59)), false);assert.equal(GP.openAt(w, at(0, 12)), false);
  assert.equal(GP.hoursText(w), 'man–fre 07–23 · lør 08–22 · søn stengt');
  const pub = GP.hours('Mo-Th 15:00-01:00; Fr-Sa 13:00-03:00');
  assert.equal(GP.openAt(pub, at(2, 0, 30)), true, 'Monday night runs past midnight');assert.equal(GP.openAt(pub, at(6, 2, 30)), true, 'Friday night to 03');
  assert.equal(GP.openAt(pub, at(1, 12)), false);
  assert.equal(GP.hoursText(GP.hours('24/7')), 'Døgnåpent');
  assert.equal(GP.hours('by appointment'), null);
});

test('Vinmonopolet and the pubs follow the alcohol act', () => {
  const at = (day, h, m = 0) => new Date(2026, 11, 6 + day, h, m), wk = GP.hours('Mo-Fr 10:00-20:00; Sa 10:00-18:00');
  assert.equal(GP.monopolet(wk, at(1, 12)).ok, true);
  assert.equal(GP.monopolet(wk, at(1, 18, 30)).why, 'law', 'weekdays to 18 by law even if the shop says 20');
  assert.equal(GP.monopolet(wk, at(6, 16, 30)).why, 'law', 'Saturdays to 16');
  assert.equal(GP.monopolet(wk, at(0, 12)).why, 'sunday');
  assert.equal(GP.monopolet(wk, at(1, 9)).why, 'closed');
  const pub = GP.hours('Mo-Su 06:00-03:00'), pils = {group: 1}, akevitt = {group: 3};
  assert.equal(GP.serving(pub, at(2, 10), pils, 0).ok, true);
  assert.equal(GP.serving(pub, at(2, 10), akevitt, 0).why, 'hours', 'spirits from 13');
  assert.equal(GP.serving(pub, at(2, 14), akevitt, 0).ok, true);
  assert.equal(GP.serving(pub, at(2, 4), pils, 0).why, 'closed');
  assert.equal(GP.serving(pub, at(2, 14), pils, GP.DRUNK_LIMIT).why, 'drunk');
  assert.equal(GP.serving(pub, at(2, 14), {name: 'brus'}, GP.DRUNK_LIMIT).ok, true, 'a soda is fine');
});

// The world as game-main has it before Surroundings.create (tools/make-places.cjs loads it the same way).
let W = null;
function world() {
  if (W) return W;
  const tool = require('../tools/make-places.cjs'), w = tool.load();
  const before = new Map();for (const d of w.DS) for (const b of d.buildings) before.set(d.name + ':' + b.id, b.ring.map(p => p.slice()));
  const oldBefore = new Map();w.D.buildings.forEach((b, i) => oldBefore.set(i, pairs(b.r.o)));
  const preps = GP.prepare(w.DS, w.D, list, w.District);
  const CL = require('../catacomb-layout.js'), oldH = CL.terrainSampler(w.D);
  const patchOf = (x, s) => w.DS.find(d => x >= d.play.x0 && x <= d.play.x1 && s >= d.play.s0 && s <= d.play.s1);
  const half = w.D.terrain.half, height = (x, s) => {if (Math.abs(x) <= half && Math.abs(s) <= half) return oldH(x, s);const d = patchOf(x, s);return d ? w.District.height(d, x, s) : 0;};
  W = {...w, before, oldBefore, preps, height};return W;
}
const toWorld = (x, s) => ({x, z: s});
function planOf(q) {
  const {height} = world();
  return GP.plan(q, {toWorld, height: (x, z) => height(x, z), floorY: q.floorRel});
}

test('every place is cut into its real building, behind a street wall, and no room overlaps another', () => {
  const {preps, before, oldBefore, taken, oldTaken} = world();
  assert.ok(preps.length >= 60, `${preps.length} rooms cut`);
  const here = list.filter(p => p.patch !== 'west');// (the west's rooms: tests/west-places.test.cjs)
  assert.ok(preps.length >= here.length - 3, `only ${preps.length} of ${here.length} places fit (${here.filter(p => !preps.some(q => q.p === p)).map(p => p.id).join(', ')})`);
  const rects = [];
  for (const q of preps) {
    const F = q.frame, at = q.at, room = [at(0, 0), at(F.W, 0), at(F.W, F.D), at(0, F.D)];
    assert.ok(F.W >= 3.5 && F.D >= 4.4, `${q.p.id}: room ${F.W.toFixed(1)} × ${F.D.toFixed(1)} m`);
    if (q.landmark) {const ring = pairs(q.landmark.ring);for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) assert.ok(inside(at(F.W * i / 6, F.D * j / 6), ring), `${q.p.id}: the nave inside the church`);}
    else {
      const orig = q.patch ? before.get(q.patch.name + ':' + q.p.bkey) : oldBefore.get(q.p.bkey);assert.ok(orig, `${q.p.id}: its building`);
      for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) assert.ok(inside(at(F.W * i / 8, F.D * j / 8), orig), `${q.p.id}: the room inside its building`);
      // The front lies on the building's wall: just outside it is outside the building.
      for (const a of [.5, F.W / 2, F.W - .5]) assert.ok(!inside(at(a, -.3), orig), `${q.p.id}: the front on the street wall`);
      assert.ok(q.patch ? !taken.has(q.p.bkey) : !oldTaken.has(q.p.bkey), `${q.p.id}: the building is not cut by anything else`);
    }
    rects.push({id: q.p.id, room});
  }
  // No two rooms overlap (sample points of one inside the other).
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const A = rects[i], B = rects[j];if (Math.hypot(A.room[0][0] - B.room[0][0], A.room[0][1] - B.room[0][1]) > 60) continue;
    for (let k = 0; k < 4; k++) {const m = [(A.room[k][0] * 3 + A.room[(k + 2) % 4][0]) / 4, (A.room[k][1] * 3 + A.room[(k + 2) % 4][1]) / 4];assert.ok(!inside(m, B.room), `${A.id} overlaps ${B.id}`);}
  }
});

// Walk test: the room's floors and solids, the ground (lowered under the room), the buildings round it as solids; from the
// street in front of the door to the counter's customer spot and back, in 0.5 m steps (as tests/climbing-gyms.test.cjs).
test('from the street through the door to the counter, and back out', () => {
  const WC = require('../walk-collision.js'), {preps, DS, D, height} = world();
  const rings = [...DS.flatMap(d => d.buildings.map(b => b.ring)), ...pairs(D.ownLocal).length ? [pairs(D.ownLocal)] : [], ...D.buildings.map(b => pairs(b.r.o))];
  const churchSolids = DS.flatMap(d => d.landmarks.filter(l => l.kind === 'church').map(l => ({ring: l.door ? l.door.ring : pairs(l.ring), voids: l.door ? [{points: l.door.room.map(([x, s]) => ({x, z: s})), minY: -1e3, maxY: 1e3}] : null})));
  const fails = [];
  for (const q of preps) {
    const P = planOf(q), F = q.frame, o = q.at(F.W / 2, F.D / 2);
    const near = rings.filter(r => r.some(p => Math.hypot(p[0] - o[0], p[1] - o[1]) < 60)).map(r => ({points: r.map(([x, s]) => ({x, z: s})), minY: -1e3, maxY: 1e3, kind: 'building'}));
    const ch = churchSolids.filter(c => c.ring.some(p => Math.hypot(p[0] - o[0], p[1] - o[1]) < 80)).map(c => ({points: c.ring.map(([x, s]) => ({x, z: s})), minY: -1e3, maxY: 1e3, voids: c.voids, kind: 'building'}));
    const ground = {points: [{x: -5e3, z: -5e3}, {x: 5e3, z: -5e3}, {x: 5e3, z: 5e3}, {x: -5e3, z: 5e3}], height: p => height(p.x, p.z), ceilingHeight: Infinity};
    const wd = WC.createWorld({floors: [...P.floors, ground], obstacles: [...P.obstacles, ...near, ...ch], radius: .18, clearance: .08});
    // (the slab's outer edge: its two corners farthest from the door; its sides are in 0.4 m pieces since issue #231)
    const ent = wd.floors.find(f => /entrance/.test(f.name)), dr = toWorld(...q.at(F.aDoor, 0)), out2 = [...ent.points].sort((u, v) => Math.hypot(v.x - dr.x, v.z - dr.z) - Math.hypot(u.x - dr.x, u.z - dr.z)).slice(0, 2);
    const far = {x: (out2[0].x + out2[1].x) / 2, z: (out2[0].z + out2[1].z) / 2};
    if (Math.abs(ent.surface(far) - height(far.x, far.z)) > .03) {fails.push(`${q.p.id}: the entrance slab does not meet the street`);continue;}
    const S = .5, A0 = -1.5, B0 = -(q.passage || 0) - 3, nA = Math.ceil((F.W + 3) / S), nB = Math.ceil((F.D - B0 + .5) / S), Wd = (a, b) => toWorld(...q.at(a, b));
    const i0 = Math.round((F.aDoor - A0) / S), sp = Wd(A0 + i0 * S, B0), cu = P.lay.counter.customer;
    const step = (p0, i, j) => {
      const t = Wd(A0 + i * S, B0 + j * S), p = {...p0};
      for (let k = 0; k < 6; k++) {const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);if (d < .01) break;const s = Math.min(.25, d) / d, n = WC.move(wd, p, {x: dx * s, z: dz * s}, 1.65, p.feet);p.x = n.x;p.z = n.z;p.feet = n.y;}
      return Math.hypot(t.x - p.x, t.z - p.z) < .05 ? p : null;
    };
    // Breadth-first over 0.5 m grid points (each with the height you stand at), until goal(i, j, y) holds.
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
    const atCounter = (i, j, y) => Math.hypot(A0 + i * S - cu.a, B0 + j * S - cu.b) < .55 && Math.abs(y - P.floorY) < .3;
    const there = search(i0, 0, {...sp, feet: height(sp.x, sp.z)}, atCounter);
    if (!there) {fails.push(`${q.p.id}: cannot walk to the counter (a ${cu.a.toFixed(1)}, b ${cu.b.toFixed(1)})`);continue;}
    if (!search(there.i, there.j, there.pos, (i, j) => j === 0)) fails.push(`${q.p.id}: no way back out from the counter`);
  }
  assert.deepEqual(fails, []);
});

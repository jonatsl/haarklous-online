// The west of Oslo's traffic (issue #219): parked vehicles in the west (west-parking-data.js from tools/make-west-parking.cjs) and
// its metro and tram lines in transit-data.js. Vehicle numbers: the game puts these after every older vehicle (game-main.js),
// so the stored plan must be the one the map gives (else the numbers online would differ between versions of the map).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
const MWP = require(path.join(ROOT, 'tools/make-west-parking.cjs'));
const GP = require(path.join(ROOT, 'game-parking.js'));
const STORED = require(path.join(ROOT, 'west-parking-data.js'));
const made = MWP.make(), map = MWP.westMap(), W = window.WEST, WT = map.WT, ix = WT.index(W);

test('west-parking-data.js holds the plan the west map gives today (else run node tools/make-west-parking.cjs)', () => {
  assert.deepEqual(GP.unpack(STORED.cars), GP.unpack(GP.pack(made.plan.cars)), 'out of date: run node tools/make-west-parking.cjs');
  assert.deepEqual(GP.unpack(STORED.small), GP.unpack(GP.pack(made.plan.small)));
});

test('about 3,000 motor vehicles and some bicycles and mopeds, busiest in the centres', () => {
  const cars = GP.unpack(STORED.cars), small = GP.unpack(STORED.small);
  assert.ok(cars.length >= 2000 && cars.length <= 4500, `${cars.length} motor vehicles`);
  assert.ok(small.length >= 150, `${small.length} bicycles and mopeds`);
  const zones = {Majorstuen: [-3600, 400, -2800, 1100, 80], Frogner: [-3600, 1300, -2400, 2400, 150], 'Skøyen': [-5900, 1200, -5000, 2000, 60], Lysaker: [-7500, 1900, -6600, 2700, 30],
    Jar: [-9300, 700, -8400, 1600, 40], Bekkestua: [-10900, 1700, -10000, 2600, 60]};
  for (const [name, [x0, s0, x1, s1, min]] of Object.entries(zones)) {const n = cars.filter(c => c.x > x0 && c.x < x1 && c.s > s0 && c.s < s1).length;assert.ok(n >= min, `${name}: ${n}`);}
  // a villa street is much quieter than the centre
  const per = (x0, s0, x1, s1) => cars.filter(c => c.x > x0 && c.x < x1 && c.s > s0 && c.s < s1).length / ((x1 - x0) * (s1 - s0) / 1e6);
  assert.ok(per(-3600, 1300, -2400, 2400) > 4 * per(-8300, -400, -7700, 300), 'Frogner is busier than Ullernåsen\'s villas');
  const by = {};for (const c of [...cars, ...small]) by[c.type] = (by[c.type] || 0) + 1;
  for (const t of ['small', 'hatch', 'sedan', 'estate', 'suv', 'van', 'taxi', 'motorcycle', 'v70', 'bicycle', 'moped']) assert.ok(by[t] >= 10, `${t}: ${by[t]}`);
});

test('every one in a west tile, on the ground: not in a building, not in the sea or a lake', () => {
  const tiles = map.tiles;
  const inRing = (x, s, r) => {let o = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const a = r[i], b = r[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) o = !o;}return o;};
  const inFlat = (x, s, o) => {let r = false;for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) if ((o[i + 1] > s) !== (o[j + 1] > s) && x < (o[j] - o[i]) * (s - o[i + 1]) / (o[j + 1] - o[i + 1]) + o[i]) r = !r;return r;};
  for (const c of [...GP.unpack(STORED.cars), ...GP.unpack(STORED.small)]) {
    const k = ix.at(c.x, c.s);assert.ok(k >= 0, `${c.type} at ${c.x}, ${c.s} is outside the west`);
    const T = GP.TYPES[c.type], b = GP.box(c.x, c.s, c.heading, T.L, T.W), pts = [[c.x, c.s]];for (let i = 0; i < 8; i += 2) pts.push([b.corners[i], b.corners[i + 1]]);
    // (a vehicle by a tile's edge may stand next to the neighbour tile's buildings)
    for (const d of tiles.filter((t, q) => q === k || Math.abs(t.x0 - c.x) < 30 || Math.abs(t.x1 - c.x) < 30 || Math.abs(t.s0 - c.s) < 30 || Math.abs(t.s1 - c.s) < 30)) {
      for (const bd of d.buildings) {const r = bd.ring;if (Math.abs(r[0][0] - c.x) > 300 || Math.abs(r[0][1] - c.s) > 300) continue;for (const [x, s] of pts) assert.ok(!inRing(x, s, r), `${c.type} at ${c.x}, ${c.s} in a building`);}
      for (const o of [...d.sea, ...d.areas.filter(a => a.k === 'water').map(a => a.o)]) assert.ok(!inFlat(c.x, c.s, o), `${c.type} at ${c.x}, ${c.s} in the water`);
    }
  }
});

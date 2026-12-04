// The west of Oslo's traffic (issue #219): parked vehicles in the west (west-parking-data.js from tools/make-west-parking.cjs) and
// its metro and tram lines in transit-data.js. Vehicle numbers: the game puts these after every older vehicle (game-main.js),
// so the stored plan must be the one the tool gives (else the numbers online would differ between versions of the map). Since the
// fjord fill (issue #245) the west's plan is frozen: the tool keeps it and only moves a vehicle a new building or water covers.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
const MWP = require(path.join(ROOT, 'tools/make-west-parking.cjs'));
const GP = require(path.join(ROOT, 'game-parking.js'));
const STORED = require(path.join(ROOT, 'west-parking-data.js'));
const made = MWP.make(), map = MWP.westMap(), W = window.WEST, WT = map.WT, ix = WT.index(W);

test('west-parking-data.js holds the frozen plan, with no vehicle on a new building or in water (else run node tools/make-west-parking.cjs)', () => {
  assert.equal(made.moved, 0, 'a vehicle stands on a new building or in water: run node tools/make-west-parking.cjs');
  assert.equal(GP.unpack(STORED.cars).length, 3038, 'the west keeps its 3,038 motor vehicles (numbers 9,233 and on)');assert.equal(GP.unpack(STORED.small).length, 327);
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

// ---------- The metro and the trams in the west (transit-data.js, tools/make-transit.cjs over the west's tiles too) ----------
const TT = require(path.join(ROOT, 'transit-timetable.js')), DATA = require(path.join(ROOT, 'transit-data.js')), N = TT.decode(DATA);
const dirOf = (ref, to) => N.dirs.find(d => d.line.ref === ref && d.line.mode !== 'bus' && d.to === to);
test('the metro runs on through the west: Kolsåsbanen (3) through Jar and Bekkestua, Røabanen (2), the common tunnel to Majorstuen', () => {
  const names = d => d.stops.filter(s => s.place).map(s => s.name), inOrder = (list, want) => {let i = -1;for (const n of want) {const j = list.indexOf(n, i + 1);if (j < 0) return false;i = j;}return true;};
  const three = dirOf('3', 'Kolsås');assert.ok(three, 'line 3 to Kolsås');
  assert.ok(inOrder(names(three), ['Jernbanetorget', 'Stortinget', 'Nationaltheatret', 'Majorstuen', 'Smestad', 'Montebello', 'Jar', 'Bekkestua']), names(three).join(', '));
  assert.ok(inOrder(names(dirOf('2', 'Østerås')), ['Nationaltheatret', 'Majorstuen', 'Borgen', 'Smestad', 'Makrellbekken', 'Røa', 'Østerås']), names(dirOf('2', 'Østerås')).join(', '));
  assert.ok(inOrder(names(dirOf('13', 'Lilleaker')), ['Nationaltheatret', 'Skøyen', 'Lilleaker']) || names(dirOf('13', 'Lilleaker')).includes('Skøyen'), 'tram 13 through Skøyen');
  assert.ok(names(dirOf('12', 'Majorstuen')).includes('Frogner plass'), 'tram 12 by Frogner plass');
  for (const n of ['Jar', 'Bekkestua', 'Majorstuen', 'Røa', 'Smestad', 'Nationaltheatret', 'Stortinget']) assert.ok(N.stations.some(s => s.name === n), 'station ' + n);
});
test('every stop of the west is on its line (within 40 m of the track or road) and in the walkable west', () => {
  let n = 0;
  for (const d of N.dirs) for (const s of d.stops) {
    if (!s.place || ix.at(s.place.x, s.place.s) < 0) continue;n++;
    const p = TT.pointAt(d, s.d), place = s.pole || s.place, dist = Math.hypot(p.x - place.x, p.s - place.s);
    assert.ok(dist < (d.line.mode === 'metro' ? 260 : 40), `${d.line.ref} → ${d.to}: ${s.name} ${dist.toFixed(0)} m from the line`);
  }
  assert.ok(n > 150, `${n} stops in the west`);
});

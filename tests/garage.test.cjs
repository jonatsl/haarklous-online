// The garage (issue #259, idea 42): garage.js (the real garage row, the boxes, what can be kept, the save).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
global.window = globalThis;
require(path.join(__dirname, '..', 'surroundings-data.js'));
const G = require('../garage.js');

test('the row is the real one: OpenStreetMap way 110464737 (building=garages) and the drawn building it replaces', () => {
  const osm = require('../assets/osm/torshov-osm.json');
  const w = osm.elements.find(e => e.type === 'way' && e.id === G.ROW.osm);
  assert.ok(w, 'the way is in the OSM file');assert.equal(w.tags.building, 'garages');
  const {lat: LAT0, lon: LON0} = window.SURROUNDINGS.origin, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
  const pts = w.geometry.slice(0, 4).map(g => [(g.lon - LON0) * KX, -(g.lat - LAT0) * 111320]);
  for (let k = 0; k < 4; k++) assert.ok(Math.hypot(pts[k][0] - G.ROW.ring[k][0], pts[k][1] - G.ROW.ring[k][1]) < 1, `corner ${k}`);
  // The surroundings draw it as building 196 (a shed); the game takes it away and draws its own garage row.
  const B = window.SURROUNDINGS.buildings, i = B.findIndex(b => b.r && b.r.o && Math.abs(b.r.o[0] - G.ROW.ring[0][0]) < .05 && Math.abs(b.r.o[1] - G.ROW.ring[0][1]) < .05);
  assert.ok(i >= 0, 'found in the surroundings');assert.equal(B[i].r.o.length, 8);
  const F = G.frame();assert.ok(Math.abs(F.L - 24.33) < .1 && Math.abs(F.D - 6.75) < .1, `${F.L} × ${F.D}`);
  assert.ok(Math.abs(G.boxW() - F.L / 8) < 1e-9 && G.boxW() > 2.9, 'eight boxes, each a car wide');
  // The doors face the lane: the building across it is at least 5 m away from the door wall, and nothing stands in the lane.
  let nearest = 1e9;
  for (let k = 0; k < B.length; k++) {
    if (k === i || !B[k].r || !B[k].r.o) continue;const o = B[k].r.o;
    for (let j = 0; j < o.length; j += 2) {
      const d = o[j] - F.o[0], e = o[j + 1] - F.o[1], a = d * F.u[0] + e * F.u[1], b = d * F.n[0] + e * F.n[1];
      if (a > 0 && a < F.L && b > 0) nearest = Math.min(nearest, b);
    }
  }
  assert.ok(nearest > 5, `the lane is ${nearest.toFixed(1)} m wide`);
});

test('each box holds a car: the spot is inside, the door is wide and high enough, closed doors are solid', () => {
  const F = G.frame(), t = G.ROW.wall;
  for (let k = 0; k < G.ROW.n; k++) {
    const [a0, a1] = G.boxRect(k), s = G.spot(k), l = G.lane(k);
    assert.ok(s.a > a0 + 1 && s.a < a1 - 1 && s.b < -2 && s.b > -F.D + 2, `spot ${k}`);
    assert.ok(l.b > 1 && l.a === s.a, `lane ${k}`);
    assert.ok(a1 - a0 - 2 * G.DOOR.side > 2.3, 'a 2.3 m wide opening at least');
  }
  const shut = G.solids(), open = G.solids(k => k === 2);
  assert.equal(shut.length - open.length, 1, 'opening a door takes away one solid');
  const [a0, a1] = G.boxRect(2), mid = (a0 + a1) / 2;
  const blocks = (list, b) => list.some(q => mid >= q[0] && mid <= q[1] && b >= q[2] && b <= q[3] && q[4] < 1);
  assert.ok(blocks(shut, -.08) && !blocks(open, -.08), 'the door shuts box 2 and opens it');
  assert.ok(!blocks(open, -2), 'nothing low inside an open box');
  assert.ok(shut.every(q => q[0] >= -1e-9 && q[1] <= F.L + 1e-9 && q[2] >= -F.D - 1e-9 && q[4] < q[5]), 'all inside the row');
  assert.ok(shut.some(q => q[2] <= -F.D + 1e-9 && q[3] >= -F.D + t - 1e-9 && q[1] - q[0] > F.L - .01), 'a back wall');
});

test('what can be kept: cars, vans, motorcycles, bicycles; not police, rental, job, transit vehicles, lorries or aircraft', () => {
  assert.equal(G.canKeep({kind: 'car', type: 'sedan'}), '');
  assert.equal(G.canKeep({kind: 'car', type: 'van'}), '');
  assert.equal(G.canKeep({kind: 'motorcycle'}), '');
  assert.equal(G.canKeep({kind: 'bike', type: 'bicycle'}), '');
  assert.equal(G.canKeep({kind: 'car'}), '', 'an old car with no fleet type is a hatchback');
  assert.equal(G.typeOf({kind: 'car'}), 'hatch');
  for (const v of [{kind: 'car', police: true}, {kind: 'car', type: 'sedan', rental: true}, {kind: 'car', type: 'van', job: 'post'}, {kind: 'bus'}, {kind: 'tram'},
    {kind: 'car', type: 'lorry'}, {kind: 'plane', aircraft: true}, {kind: 'excavator'}, {kind: 'boat'}, null]) assert.notEqual(G.canKeep(v), '', JSON.stringify(v));
});

test('the save: load / save / merge; boxes you do not own hold no cars; junk is dropped', () => {
  const s = {own: [3, 0, 3], cars: [{box: 0, i: 4021, type: 'sedan', col: 0xc8102e, name: 'Volvo', tune: [2, 1, 0, 0, 1]}, {box: 5, i: 7, type: 'van'}, {box: 3, i: 9, type: 'lorry'}]};
  const t = G.load(G.save(s));
  assert.deepEqual(t.own, [0, 3]);assert.equal(t.cars.length, 1);assert.deepEqual(t.cars[0].tune, [2, 1, 0, 0, 1]);
  assert.equal(G.carIn(t, 0).i, 4021);assert.equal(G.carIn(t, 3), null);assert.equal(G.freeBox(t), 3);assert.equal(G.nextToBuy(t), 1);
  assert.deepEqual(G.load('nonsense'), {own: [], cars: []});
  const more = G.save({own: [0, 1, 2], cars: []});assert.deepEqual(G.load(G.merge(G.save(t), more)).own, [0, 1, 2]);
  assert.equal(G.load(G.merge(G.save(t), G.save({own: [0, 3], cars: []}))).cars.length, 1, 'same boxes: the one with more cars');
  const P = require('../game-progress.js');
  assert.ok(P.KEYS.includes(G.KEY));assert.ok(P.hasProgress({[G.KEY]: G.save({own: [1], cars: []})}));assert.ok(!P.hasProgress({[G.KEY]: G.save({own: [], cars: []})}));
});

test('taking a vehicle out never adds or moves vehicle numbers: the stored one, or a free one of the same type', () => {
  const vehicles = [{kind: 'car', type: 'sedan'}, {kind: 'car', type: 'van'}, {kind: 'car', type: 'sedan', police: true}, {kind: 'car', type: 'sedan'}];
  const before = JSON.stringify(vehicles);
  assert.equal(G.pickVehicle(vehicles, {i: 0, type: 'sedan'}, () => false, () => true), 0);
  assert.equal(G.pickVehicle(vehicles, {i: 0, type: 'sedan'}, i => i === 0, () => true), 3, 'somebody drives it: another sedan, not the police one');
  assert.equal(G.pickVehicle(vehicles, {i: 0, type: 'sedan'}, i => i === 0, () => false), -1, 'none free and far away');
  assert.equal(G.pickVehicle(vehicles, {i: 1, type: 'sedan'}, () => false, () => true), 0, 'the number now holds another type');
  assert.equal(JSON.stringify(vehicles), before);
});

// Riding the parked bicycles and mopeds (issue #195): how fast they go, and which licence they need.
const test = require('node:test');
const assert = require('node:assert/strict');
const BK = require('../game-bikes.js');
const L = require('../game-licences.js');

const ride = (accel, inp, pitch = 0, T = 60, v = 0) => {for (let i = 0; i < T * 60; i++) v = Math.max(0, v + accel(v, inp, pitch) / 60);return v;};
const kmh = v => v * 3.6;

test('a bicycle is pedalled to about 25 km/h on the flat, rolls faster downhill and slows uphill', () => {
  const flat = ride(BK.bikeAccel, {throttle: 1});assert.ok(kmh(flat) > 22 && kmh(flat) < 28, `flat: ${kmh(flat).toFixed(1)} km/h`);
  const down = ride(BK.bikeAccel, {throttle: 0}, -Math.atan(.06));assert.ok(kmh(down) > 32, `6 % downhill, not pedalling: ${kmh(down).toFixed(1)} km/h`);
  const up = ride(BK.bikeAccel, {throttle: 1}, Math.atan(.06));assert.ok(kmh(up) < 14 && kmh(up) > 5, `6 % uphill: ${kmh(up).toFixed(1)} km/h`);
  let v = 7, t = 0;while (v > .25 && t < 5) {v = Math.max(0, v + BK.bikeAccel(v, {brake: 1}) / 60);t += 1 / 60;}assert.ok(t < 2, `brakes from 25 km/h in ${t.toFixed(2)} s`);
});

test('a moped is governed to 45 km/h and gets there briskly', () => {
  let v = 0, t40 = 0;for (let i = 0; i < 60 * 60; i++) {v += BK.mopedAccel(v, {throttle: 1}, 0) / 60;if (!t40 && v > 40 / 3.6) t40 = i / 60;}
  assert.ok(kmh(v) > 42 && kmh(v) <= 45.5, `top: ${kmh(v).toFixed(1)} km/h`);assert.ok(t40 > 3 && t40 < 12, `0–40 km/h in ${t40.toFixed(1)} s`);
  const down = ride(BK.mopedAccel, {throttle: 1}, -Math.atan(.08));assert.ok(kmh(down) < 50, `8 % downhill at full throttle: ${kmh(down).toFixed(1)} km/h`);
});

test('licences: a bicycle needs none, a moped needs class B (it includes AM)', () => {
  assert.equal(L.need({kind: 'bicycle'}), null);
  assert.equal(L.need({kind: 'moped'}), 'B');
  assert.equal(L.need({kind: 'bicycle', rental: 'bike'}), null);
});

// Issue #304: Korketrekkeren is ridden from the top at Frognerseteren all the way down to Midtstuen station.
// The run's line (winter-north-data.js, OSM's route relation), the real ground under it (the north's tiles and the Holmenkollen
// patch, as in the game) and the toboggan (WinterSports.sledTrack / sledStep, as game-winter.js uses them).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const ROOT = path.join(__dirname, '..');
window.DISTRICTS = window.DISTRICTS || [];
for (const f of ['surroundings-data.js', 'holmenkollen-data.js', 'west-data.js', 'north-data.js', 'winter-north-data.js']) require(path.join(ROOT, f));
const MR = require(path.join(ROOT, 'map-regions.js')), WT = require(path.join(ROOT, 'west-tiles.js')), WW = require(path.join(ROOT, 'west-world.js')), District = require(path.join(ROOT, 'district.js'));
const WS = require(path.join(ROOT, 'winter-sports.js')), SS = require(path.join(ROOT, 'ski-slope.js'));
MR.joinAll(window);
const D = window.WINTER_NORTH, ter = WW.terrain(window.WEST, WT), HK = District.decode(window.DISTRICTS.find(d => d.name === 'holmenkollen'));
const ground = (x, s) => District.covers(HK, x, s) ? District.height(HK, x, s) : ter.at(x, s);
const line = SS.line(D.sled), track = WS.sledTrack(line, ground, .12);

// One ride: push off for 2 s, then hands off the push. steer: back toward the centre line; brake (the careful rider): when the
// bend just ahead is too sharp for the speed.
function ride(brakes) {
  const S = WS.sled();S.a = .5;let t = 0, end = false, crashes = 0, still = 0, maxStill = 0, minV = Infinity, minAt = 0;
  while (!end && t < 900) {
    const k = Math.max(Math.abs(track.k(S.a + 3)), Math.abs(track.k(S.a + S.v * .5)), Math.abs(track.k(S.a + S.v))), safe = k > 0 ? Math.sqrt(4 / k) : Infinity;
    const inp = {steer: Math.max(-1, Math.min(1, -S.o * .6 - S.vo * .3)), brake: brakes && S.v > safe ? 1 : 0, push: t < 2};
    for (const e of WS.sledStep(S, 1 / 120, inp, {...track, mu: WS.SLED.mu})) {if (e.type === 'end') end = true;if (e.type === 'crash') crashes++;}
    t += 1 / 120;
    if (S.a > 30 && !S.fall && S.v < minV) {minV = S.v;minAt = S.a;}
    still = S.v < .05 ? still + 1 / 120 : 0;maxStill = Math.max(maxStill, still);if (still > 10) break;
  }
  return {end, t, a: S.a, crashes, minV, minAt, maxStill, top: S.top};
}

test('the run is the whole of Korketrekkeren: from Frognerseteren down to Midtstuen station', () => {
  const n = D.sled.length, top = [D.sled[0], D.sled[1]], bottom = [D.sled[n - 2], D.sled[n - 1]];
  const fr = D.spots.frognerseteren, mi = D.spots.midtstuen;
  assert.ok(Math.hypot(top[0] - fr[0], top[1] - fr[1]) < 40, 'the top is by Frognerseteren station');
  const toStation = Math.hypot(bottom[0] - mi[0], bottom[1] - mi[1]);
  assert.ok(toStation < 50, `the finish is ${toStation.toFixed(0)} m from Midtstuen station`);
  assert.ok(line.L > 2300 && line.L < 2600, `the run is ${line.L.toFixed(0)} m`);
  const drop = track.h(0) - track.h(track.L);
  assert.ok(drop > 220 && drop < 270, `it drops ${drop.toFixed(0)} m`);
});

test('a rider who steers and brakes in the bends rides to the finish without pushing and never stops', () => {
  const r = ride(true);
  assert.ok(r.end, `stopped at ${r.a.toFixed(0)} m of ${track.L.toFixed(0)} (slowest ${r.minV.toFixed(2)} m/s at ${r.minAt.toFixed(0)} m)`);
  assert.equal(r.crashes, 0);
  assert.ok(r.minV > 1.5, `slowest ${r.minV.toFixed(2)} m/s at ${r.minAt.toFixed(0)} m`);
  assert.ok(r.t > 150 && r.t < 360, `${r.t.toFixed(0)} s`);
  assert.ok(r.top * 3.6 > 40 && r.top * 3.6 < 75, `top ${(r.top * 3.6).toFixed(0)} km/h`);
});

test('a rider who only steers (no brake, no push) also reaches the finish: a crash in a bend is only a short stop', () => {
  const r = ride(false);
  assert.ok(r.end, `stopped at ${r.a.toFixed(0)} m`);
  assert.ok(r.t < 360, `${r.t.toFixed(0)} s`);
  assert.ok(r.maxStill < 3, `stood still for ${r.maxStill.toFixed(1)} s`);
});

test('if you do stop on the gentle stretch below Frognerseteren, the push gets you going again', () => {
  // standing still where the tester's toboggan stopped (415 m; the gentle stretch is 330–470 m): hold ✕ until 480 m, then let go
  const S = WS.sled();S.a = 415;let t = 0;const T = {...track, mu: WS.SLED.mu};
  while (t < 40 && S.a < 480) {WS.sledStep(S, 1 / 120, {push: true}, T);t += 1 / 120;}
  assert.ok(S.a >= 480, `pushed from 415 m to ${S.a.toFixed(0)} m in 40 s`);
  for (let i = 0; i < 120 * 20; i++) WS.sledStep(S, 1 / 120, {}, T);
  assert.ok(S.a > 650 && S.v > 5, `then it rolls on by itself: ${S.a.toFixed(0)} m, ${S.v.toFixed(1)} m/s`);
});

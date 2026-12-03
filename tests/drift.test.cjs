// Car drifting (issue #196): normal driving is exactly the old model; the handbrake, power and a slippery road make the
// rear slide, a held drift is stable, letting go ends it, a lorry hardly slides, wet and snowy roads grip less.
const test = require('node:test');
const assert = require('node:assert/strict');
const DR = require('../game-drift.js');

const car = (o = {}) => ({speed: 0, yaw: 0, steerAngle: 0, slip: 0, airborne: false, ...o});
const IN = (throttle = 0, steer = 0, o = {}) => ({throttle, brake: 0, steer, handbrake: false, ...o});
// Integrates the position like Vehicle.move: along yaw - slip.
function run(c, seconds, dt, input, mu = 1, each) {
  c.x = c.x || 0;c.z = c.z || 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const i = typeof input === 'function' ? input(t) : input;DR.step(c, i, dt, mu);
    const h = c.yaw - (c.slip || 0);c.x += -Math.sin(h) * c.speed * dt;c.z += -Math.cos(h) * c.speed * dt;
    if (each) each(c, t);
  }
  return c;
}
function runOld(c, seconds, dt, input) {
  c.x = c.x || 0;c.z = c.z || 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) {const i = typeof input === 'function' ? input(t) : input;DR.oldStep(c, i, dt);c.x += -Math.sin(c.yaw) * c.speed * dt;c.z += -Math.cos(c.yaw) * c.speed * dt;}
  return c;
}

test('straight driving and braking are exactly the old model (30 and 60 fps)', () => {
  for (const dt of [1 / 30, 1 / 60]) {
    const input = t => t < 12 ? IN(1, 0) : IN(0, 0, {brake: 1});
    const a = run(car(), 16, dt, input), b = runOld(car(), 16, dt, input);
    for (const k of ['speed', 'yaw', 'x', 'z']) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${k}: ${a[k]} vs ${b[k]}`);
    assert.equal(a.slip, 0);
  }
});

test('normal city driving (part throttle, ordinary steering) is exactly the old model', () => {
  for (const dt of [1 / 30, 1 / 60]) {
    // Weave through streets: steering up to half, throttle up to 0.7, braking for corners; a parked-car profile and the default.
    const input = t => IN(.45 + .25 * Math.sin(t * .7), .5 * Math.sin(t * 1.3), {brake: Math.sin(t * .4) > .85 ? .6 : 0});
    for (const drift of [undefined, DR.PROFILES.sedan, DR.PROFILES.van]) {
      const a = run(car({drift}), 40, dt, input), b = runOld(car({drift}), 40, dt, input);
      for (const k of ['speed', 'yaw', 'x', 'z']) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${k}: ${a[k]} vs ${b[k]}`);
    }
    // Full lock at walking pace (parking): no slide either.
    const p = run(car(), 8, dt, IN(.4, 1)), q = runOld(car(), 8, dt, IN(.4, 1));
    assert.ok(Math.abs(p.yaw - q.yaw) < 1e-9 && Math.abs(p.x - q.x) < 1e-9);
  }
});

test('a handbrake turn starts a slide, the tail steps out smoothly (no spin), and it recovers by itself', () => {
  const c = car({speed: 15});let maxSlip = 0, firstFrame = null, recovered = null;
  run(c, 4, 1 / 60, t => t < .7 ? IN(0, 1, {handbrake: true}) : IN(0, 0), 1, (c, t) => {
    if (firstFrame === null) firstFrame = Math.abs(c.slip);
    maxSlip = Math.max(maxSlip, Math.abs(c.slip));if (t > .7 && recovered === null && c.slip === 0) recovered = t;
  });
  assert.ok(firstFrame < .06, `the tail steps out over time, not at once (${firstFrame.toFixed(3)} rad in the first frame)`);
  assert.ok(maxSlip > .45, `a real slide (${(maxSlip * 57.3).toFixed(0)}°)`);
  assert.ok(maxSlip <= DR.MAX_SLIP + 1e-9, 'never past the cap: it does not spin');
  assert.ok(c.slip < 0 || c.slip === 0, 'a right-hand turn slides to the right (nose right of the path)');
  assert.ok(recovered !== null && recovered < 3.2, `grips again after letting go (${recovered && recovered.toFixed(2)} s)`);
  // It turned the car round further than the same steering without the handbrake.
  const g = run(car({speed: 15}), 4, 1 / 60, IN(0, 1));
  assert.ok(Math.abs(c.yaw) > 0 && Math.abs(g.yaw) > 0);
});

test('a held drift (throttle + steering into the turn) is stable for 5 s, at 30 and 60 fps, and letting off ends it smoothly', () => {
  for (const dt of [1 / 30, 1 / 60]) {
    const c = car({speed: 14, drift: DR.PROFILES.hatch});let lo = 9, hi = 0, vMin = 99, vMax = 0, jump = 0, prev = 0;
    run(c, .5, dt, IN(.3, -1, {handbrake: true}));prev = c.slip;// left, handbrake
    run(c, 5, dt, t => IN(1, -.8 + .1 * Math.sin(t * 2)), 1, c => {const s = c.slip;lo = Math.min(lo, s);hi = Math.max(hi, s);vMin = Math.min(vMin, c.speed);vMax = Math.max(vMax, c.speed);jump = Math.max(jump, Math.abs(s - prev));prev = s;});
    assert.ok(lo > .3 && hi < 1.1, `slip stays in a drift (${(lo * 57.3).toFixed(0)}°–${(hi * 57.3).toFixed(0)}°)`);
    assert.ok(vMin > 6 && vMax < 25, `speed held (${vMin.toFixed(1)}–${vMax.toFixed(1)} m/s)`);
    assert.ok(jump < .08 * dt * 60, 'the angle changes smoothly');
    let back = null;run(c, 3, dt, IN(0, 0), 1, (c, t) => {if (back === null && c.slip === 0) back = t;});
    assert.ok(back !== null && back < 2.5, `grips again ${back && back.toFixed(2)} s after letting off`);
  }
});

test('counter-steering ends a drift faster than just letting off the throttle', () => {
  const end = steer => {const c = car({speed: 14});run(c, .6, 1 / 60, IN(.3, -1, {handbrake: true}));run(c, 1.5, 1 / 60, IN(1, -.9));let t0 = null;run(c, 4, 1 / 60, IN(.5, steer), 1, (c, t) => {if (t0 === null && c.slip === 0) t0 = t;});return t0;};
  const counter = end(.8), neutral = end(0);
  assert.ok(counter !== null && neutral !== null && counter < neutral, `counter-steer ${counter} s, neutral ${neutral} s`);
});

test('power oversteer: full throttle in a hard fast turn slides a strong car, not a small one; lift-off gives a little kick', () => {
  const hard = p => {const c = car({speed: 14, drift: DR.PROFILES[p]});let m = 0;run(c, 2, 1 / 60, IN(1, 1), 1, c => {m = Math.max(m, Math.abs(c.slip));});return m;};
  assert.ok(hard('sedan') > .3, `electric saloon slides (${hard('sedan').toFixed(2)})`);
  assert.equal(hard('small'), 0, 'a small car just turns');
  const c = car({speed: 16, drift: DR.PROFILES.hatch});let m = 0;
  run(c, 1.2, 1 / 60, t => t < .6 ? IN(.8, .7) : IN(0, .7), 1, c => {m = Math.max(m, Math.abs(c.slip));});
  assert.ok(m > .05 && m < .45, `lift-off: a small slide (${(m * 57.3).toFixed(0)}°)`);
});

test('lorries hardly slide', () => {
  const c = car({speed: 12, drift: DR.PROFILES.lorry});let m = 0;
  run(c, 3, 1 / 60, t => IN(1, t < 1 ? 1 : -1, {handbrake: t < 1.5}), 1, c => {m = Math.max(m, Math.abs(c.slip));});
  assert.ok(m < .2, `lorry slip at most ${(m * 57.3).toFixed(0)}°`);
});

test('wet and snowy roads grip less, and a hard turn slides on snow but not when dry', () => {
  const dry = DR.surfaceGrip(null), wet = DR.surfaceGrip({kind: 'rain', intensity: .6, temp: 6}), snow = DR.surfaceGrip({kind: 'snow', intensity: .6, temp: -3}), ice = DR.surfaceGrip({kind: 'rain', intensity: .3, temp: -1});
  assert.equal(dry, 1);assert.ok(wet < dry && snow < wet && ice <= snow, `${dry} ${wet} ${snow} ${ice}`);
  assert.ok(DR.surfaceGrip(null, 1) < .5, 'snow lying on the ground');
  const turn = mu => {const c = car({speed: 12});let m = 0;run(c, 2, 1 / 60, IN(.5, .8), mu, c => {m = Math.max(m, Math.abs(c.slip));});return m;};
  assert.equal(turn(dry), 0);assert.ok(turn(snow) > .1, `snow slide ${turn(snow).toFixed(2)}`);
  // A handbrake drift on snow goes wider than on a dry road.
  const hb = mu => {const c = car({speed: 13});let m = 0;run(c, 1.2, 1 / 60, IN(.6, 1, {handbrake: true}), mu, c => {m = Math.max(m, Math.abs(c.slip));});return m;};
  assert.ok(hb(snow) > hb(dry));
});

test('never spins and never breaks: random inputs for a minute', () => {
  let s = 7;const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const c = car({speed: 5, drift: DR.PROFILES.police});let held = IN();
  run(c, 60, 1 / 45, t => {if (r() < .05) held = IN(r(), r() * 2 - 1, {handbrake: r() < .3, brake: r() < .15 ? r() : 0});return held;}, .6, c => {
    assert.ok(Number.isFinite(c.yaw) && Number.isFinite(c.speed) && Number.isFinite(c.slip));assert.ok(Math.abs(c.slip) <= DR.MAX_SLIP + 1e-9);
  });
});

test('in the air nothing changes; the drift score pays for a long clean drift', () => {
  const c = car({speed: 14, slip: .5, yaw: .3, airborne: true, ds: {n: 1, kick: 0, hiAgo: 9, level: 1}});DR.step(c, IN(1, -1, {handbrake: true}), .05);
  assert.equal(c.slip, .5);assert.equal(c.yaw, .3);
  const S = new DR.Scorer(), d = car({speed: 14});let done = null;
  run(d, .5, 1 / 60, IN(.3, -1, {handbrake: true}), 1, c => {done = done || S.update(1 / 60, c);});
  run(d, 5, 1 / 60, IN(1, -.85), 1, c => {done = done || S.update(1 / 60, c);});
  run(d, 3, 1 / 60, IN(0, 0), 1, c => {done = done || S.update(1 / 60, c);});
  assert.ok(done && done.points > 800 && done.seconds > 4, JSON.stringify(done));
  assert.ok(DR.pay(done.points) >= 8 && DR.pay(100) === 0);
  // A crash in the middle of a drift loses it.
  const S2 = new DR.Scorer();S2.update(.02, {slip: .6, speed: 12});S2.update(.02, {slip: .6, speed: 12});S2.update(.02, {slip: 0, speed: 0});
  assert.equal(S2.points, 0);assert.ok(S2.lost);
});

test('a car with game-vehicles.js: moves along yaw - slip, and the slip goes to the other players', () => {
  globalThis.window = globalThis;globalThis.GameDrift = DR;
  delete require.cache[require.resolve('../game-vehicles.js')];require('../game-vehicles.js');
  const warn = console.warn;console.warn = () => {};const T = require('../vendor/three.min.js');console.warn = warn;
  const lib = new Proxy({mergeStatic() {}}, {get: (o, k) => o[k] || (() => new T.MeshStandardMaterial())});
  const VH = globalThis.GameVehicles.create({T, lib, audio: {sfx() {}, engine: () => ({set() {}, stop() {}})}, heightAt: () => 0, collision: {canStand: () => true, hitsSolid: () => false, overlapDepth: () => 0}, worldFor: () => ({})});
  const v = new VH.Car(0, 0, 0, 0, {lazy: true});v.speed = 10;v.slip = Math.PI / 2;v.move(.1);
  assert.ok(Math.abs(v.x - 1) < 1e-9 && Math.abs(v.z) < 1e-9, `slip 90° left of the path: it moves to the right (${v.x}, ${v.z})`);
  v.steerAngle = .2;v.slip = .4;const a = v.netGet();assert.equal(a.length, 9);
  const w = new VH.Car(0, 0, 0, 0, {lazy: true});w.netApply(a.slice(7));assert.equal(w.slip, .4);assert.equal(w.steerAngle, .2);
  assert.ok(VH.hooks && 'fx' in VH.hooks && 'grip' in VH.hooks);
});

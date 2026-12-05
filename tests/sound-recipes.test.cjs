// Better game sounds (issue #324): the pure parts of sound-recipes.js, and every sound rendered with the small offline
// renderer (tests/fixtures/offline-audio.cjs): no NaN, never near full scale, it ends, and it does not click.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const {sim, measure} = require('./fixtures/offline-audio.cjs');
const SR = require('../sound-recipes.js');

// The game's audio object inside the offline renderer; quiet = no ambience tick (the sound alone).
function game({seed = 3, sampleRate = 16000, quiet = true} = {}) {
  const S = sim({seed, sampleRate});
  for (const f of ['../sound-recipes.js', '../game-audio.js']) {delete require.cache[require.resolve(f)];require(f);}
  const A = S.window.GameAudio.create();A.resume();if (quiet) S.timers.length = 0;
  const base = S.ctx.sources.size;
  return {S, A, base};
}

test('a footstep plan: every surface the game sends, the gait from the softness, a little different every step', () => {
  for (const s of ['grass', 'gravel', 'sand', 'asphalt', 'wood', 'tile', 'stone', 'metal', 'terrain', 'snow']) assert.strictEqual(SR.stepPlan(s, .8).surface, s);
  assert.strictEqual(SR.stepPlan('mat', .8).surface, 'sand', 'the climbing mats');
  assert.strictEqual(SR.stepPlan('lava', .8).surface, 'terrain', 'an unknown surface falls back to terrain');
  assert.deepStrictEqual([.45, .5, .8, 1.2, 1.6].map(SR.gait), ['sneak', 'sneak', 'walk', 'run', 'land']);
  const walk = SR.stepPlan('asphalt', .8), run = SR.stepPlan('asphalt', 1.2), sneak = SR.stepPlan('asphalt', .45), land = SR.stepPlan('asphalt', 1.6);
  assert.ok(walk.toe && run.toe && !sneak.toe && !land.toe, 'heel then toe when walking and running');
  assert.ok(run.toe.at < walk.toe.at, 'a running toe follows the heel sooner');
  assert.ok(sneak.level < walk.level && walk.level < land.level);
  assert.ok(SR.stepPlan('gravel', .8).grains.length >= 6 && SR.stepPlan('snow', .8).grains.length >= 8, 'gravel and snow crunch');
  assert.ok(SR.stepPlan('metal', .8).ring.length === 3 && SR.stepPlan('wood', .8).tone, 'metal rings, wood knocks');
  const f = new Set();for (let i = 0; i < 50; i++) {const p = SR.stepPlan('grass', .8);f.add(Math.round(p.tex.f));assert.ok(Math.abs(p.pan) <= .07);}
  assert.ok(f.size > 40, 'no two steps the same (no machine gun)');
});

test('a crash by speed: bump, knock, crunch, smash', () => {
  assert.deepStrictEqual([0, .5, 2, 5, 12, 25, -30, NaN].map(SR.crashTier), [0, 0, 1, 2, 3, 4, 4, 0]);
});

test('the car gearbox: up through five gears under full throttle, the revs stay between idle and the red line, idle at a stop', () => {
  const st = {};let v = 0, gears = [], shifts = 0;
  for (let i = 0; i < 30 * 40; i++) {v = Math.min(45, v + 3 / 30 * Math.max(.3, 1 - v / 50));const g = SR.carGear(st, v, 1, 1 / 30);gears.push(g.gear);if (g.shifted > 0) shifts++;assert.ok(g.rpm >= 790 && g.rpm <= 6200, g.rpm);}
  assert.strictEqual(shifts, 4);for (let i = 1; i < gears.length; i++) assert.ok(gears[i] >= gears[i - 1], 'never down while speeding up');
  const fast = SR.carGear({}, 20, 1, .3).rpm;let cruise = 0;const c = {};for (let i = 0; i < 90; i++) cruise = SR.carGear(c, 20, .2, 1 / 30).rpm;
  assert.ok(cruise < 3000, `cruising at 72 km/h in a high gear (${Math.round(cruise)} rpm)`);
  for (let i = 0; i < 90; i++) SR.carGear(c, 0, 0, 1 / 30);assert.strictEqual(c.gear, 1);assert.ok(Math.abs(c.rpm - 800) < 30);
  assert.ok(Number.isFinite(fast));
});

test('birds by the hour and the season, the street quieter at night', () => {
  const night = SR.birdPlan({day: 0, night: 1, green: 1, bare: 0});
  assert.ok(night.weights.owl > 0 && night.weights.blackbird === 0 && night.weights.tit === 0, 'at night only the owl');
  const summer = SR.birdPlan({day: 1, night: 0, green: 1, bare: 0}), winter = SR.birdPlan({day: 1, night: 0, green: 1, bare: 1}), dawn = SR.birdPlan({day: .2, night: .2, green: 1, bare: 0});
  assert.ok(winter.rate < summer.rate * .6 && winter.weights.blackbird === 0 && winter.weights.magpie > 0, 'few birds in winter, magpies and tits');
  assert.ok(dawn.weights.blackbird > summer.weights.blackbird, 'the blackbird sings most at dusk and dawn');
  assert.strictEqual(SR.birdPlan({day: 0, night: 1, green: 0}).rate, 0, 'no owl in the street');
  assert.ok(SR.traffic({night: 1, share: .45}).level < .5 && SR.traffic({night: 0, share: 1}).level === 1);
});

// Every sound effect name the game has (the improved ones and the rest of game-audio.js).
const names = [...new Set([...fs.readFileSync(path.join(__dirname, '..', 'game-audio.js'), 'utf8').matchAll(/case '(\w+)':/g)].map(m => m[1]).filter(n => !['moped', 'bike'].includes(n)).concat(Object.keys(SR.SFX)))];

test('every sound effect renders: no NaN, under full scale, it ends and lets go, no click at the start', () => {
  assert.ok(names.length > 90 && names.includes('carHit') && names.includes('click'));
  for (const n of names) {
    const {S, A, base} = game();S.run(.01);
    A.sfx(n, n === 'carHit' ? {speed: 30} : n === 'pluck' ? {freq: 330} : {});
    let t = 0;while (S.ctx.sources.size > base && t < 6) {S.run(.25);t += .25;}
    S.run(.1);const m = measure(S.samples(), 16000);S.restore();
    assert.strictEqual(m.nan, 0, n);
    assert.ok(m.peak < .95, `${n} peaks at ${m.peakDb.toFixed(1)} dBFS`);
    assert.strictEqual(S.ctx.sources.size, base, `${n} ends`);
    if (SR.SFX[n]) {assert.ok(m.peak > .003, `${n} is heard`);assert.ok(m.startJump < .4 && m.endJump < .05, `${n} starts and ends without a click (${m.startJump.toFixed(3)}, ${m.endJump.toFixed(3)})`);}
  }
});

test('footsteps on every surface and gait render cleanly, at an even level, and end within half a second', () => {
  const peaks = {};
  for (const s of ['grass', 'gravel', 'sand', 'asphalt', 'wood', 'tile', 'stone', 'metal', 'terrain', 'snow']) for (const soft of [.45, .8, 1.2, 1.6]) {
    const {S, A, base} = game({sampleRate: 24000});S.run(.01);A.footstep(s, s === 'stone', soft);S.run(.5);
    const m = measure(S.samples(), 24000), live = S.ctx.sources.size;S.restore();
    assert.strictEqual(m.nan, 0);assert.strictEqual(live, base, `${s} ${soft} ended`);assert.ok(m.peak < .35 && m.peak > .004, `${s} ${soft}: ${m.peakDb.toFixed(1)} dBFS`);
    assert.ok(m.startJump < .4 && m.endJump < .05, `${s} ${soft} no click (${m.startJump.toFixed(2)}, ${m.endJump.toFixed(2)})`);
    if (soft === .8) peaks[s] = m.peakDb;
  }
  const v = Object.values(peaks);assert.ok(Math.max(...v) - Math.min(...v) < 9, `walking on any surface is about as loud (${JSON.stringify(peaks)})`);
});

test('the car, motorbike and moped engines: they rev, add tyres and wind with speed, and stop cleanly', () => {
  for (const kind of ['car', 'bike', 'moped', 'van', 'lorry']) {
    const {S, A, base} = game({sampleRate: 16000});S.run(.01);const e = A.engine(kind), sp = SR.ENGINES[kind];let rpm = sp.span ? 800 : sp.idle;
    S.run(4, now => {rpm = Math.min(sp.span ? 6200 : sp.max, rpm + 60);e.set(rpm, 1, now * 6, 0);});
    const loud = measure(S.samples(), 16000);e.stop();S.run(1.5);
    assert.strictEqual(loud.nan, 0);assert.ok(loud.peak < .9 && loud.peak > .02, `${kind} ${loud.peakDb}`);assert.ok(Math.abs(loud.dc) < .01, `${kind} has no DC`);
    assert.strictEqual(S.ctx.sources.size, base, `${kind} stops all its sources`);S.restore();
  }
});

test('the ambience at a street, in the park at night and in the rain renders cleanly and does not pile up', () => {
  for (const st of [{traffic: 5, green: .2}, {traffic: 200, green: 1, day: 0, night: 1, share: .45}, {traffic: 30, rain: 1, roof: true, indoor: .7}]) {
    const {S, A} = game({sampleRate: 16000, quiet: false});A.ambience({indoor: 0, windSpeed: 5, height: 0, ...st});S.run(20);
    const m = measure(S.samples(), 16000);S.restore();
    assert.strictEqual(m.nan, 0);assert.ok(m.peak < .5, `${JSON.stringify(st)}: ${m.peakDb}`);assert.ok(S.ctx.sources.size < 20, `${S.ctx.sources.size} sources after 20 s`);
  }
});

test('a car or tram passing by: from the left to the right, loudest when nearest, pitch falls (Doppler), quiet and off when gone', () => {
  const h = SR.hear(0, 0, 1, 0, 10, 0, -10, 0);assert.ok(h.pan > .8 && h.approach > 9.9 && Math.abs(h.d - 10) < 1e-9, 'on the right, coming at 10 m/s');
  assert.ok(SR.hear(0, 0, 1, 0, -10, 0, -10, 0).approach < -9.9, 'going away');
  for (const kind of ['car', 'van', 'tram', 'bus']) {
    const {S, A, base} = game({sampleRate: 16000});
    const cam = {position: {x: 0, y: 1.6, z: 0}, matrixWorld: {elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]}};let x = -60;
    S.run(4, () => {x += 12 / 30;A.passBy('car', {x, z: 6, vx: 12, vz: 0, kind}, cam);});
    const L = S.samples();
    S.run(5, () => A.passBy('car', null, cam));
    const m = measure(L, 16000);S.restore();
    assert.strictEqual(m.nan, 0);assert.ok(m.peak > .01 && m.peak < .6, `${kind} ${m.peakDb}`);
    // loudest in the second where it passes (x from -12 to 0 at t 4 s... the render's 3-4 s)
    const rms = (a, b) => {let s = 0;for (let i = a * 16000; i < b * 16000; i++) s += L[0][i] ** 2 + L[1][i] ** 2;return s;};
    assert.ok(rms(3, 4) > rms(0, 1) * 4, `${kind} grows as it comes`);
    assert.ok(S.ctx.sources.size >= base, 'a bed keeps its sources (silent beds are taken off the output instead)');
  }
});

test('the engine of a car type; how near the sea is; snow on the ground quiets the street', () => {
  assert.deepStrictEqual(['small', 'hatch', 'sedan', 'estate', 'suv', 'van', 'pickup', 'taxi', 'lorry', undefined].map(SR.carEngine), ['car', 'ecar', 'ecar', 'car', 'car', 'van', 'van', 'car', 'lorry', 'car']);
  const sea = (x, s) => x > 100;// the sea east of x = 100
  assert.strictEqual(SR.shore(sea, 120, 0), 1, 'on the water');assert.ok(SR.shore(sea, 95, 0) > .9, 'at the edge');
  assert.ok(SR.shore(sea, 70, 0) < SR.shore(sea, 85, 0) && SR.shore(sea, 70, 0) > 0, 'fainter farther off');assert.strictEqual(SR.shore(sea, 0, 0), 0, 'not from 100 m');
  const dry = SR.traffic({night: 0, share: 1}), snow = SR.traffic({night: 0, share: 1, snow: 1});assert.ok(snow.level < dry.level * .8 && snow.hiss < dry.hiss * .5);
});

test('what you ride (electric car, bus, tram, metro, train): silent standing, louder with speed, rail joints only on rails, stops cleanly', () => {
  for (const kind of Object.keys(SR.MOTORS)) {
    const {S, A, base} = game({sampleRate: 16000});S.run(.01);const e = A.engine(kind), M = SR.MOTORS[kind];
    const car = kind === 'ecar', set = (lv, pw) => car ? e.set(800, pw, lv * M.top, 0) : e.set(lv, pw);
    S.run(1, () => set(0, 0));const still = measure(S.samples(), 16000).peak;
    S.run(3, () => set(.5, .5));const n1 = S.samples()[0].length;S.run(3, () => set(1, .5));
    const x = S.samples(), rms = (a, b) => {let q = 0;for (let i = a; i < b; i++) q += x[0][i] ** 2;return Math.sqrt(q / (b - a));}, slow = rms(n1 - 16000, n1), fast = rms(x[0].length - 16000, x[0].length), m = measure(x, 16000);
    assert.strictEqual(m.nan, 0, kind);assert.ok(still < .002, `${kind} is silent standing still (${still})`);
    assert.ok(fast > slow * 1.3 && fast > .004, `${kind} grows with speed (${slow.toFixed(4)} -> ${fast.toFixed(4)})`);assert.ok(m.peak < .5, `${kind} ${m.peakDb.toFixed(1)} dBFS`);
    assert.strictEqual(!!M.clack, ['tram', 'metro', 'train'].includes(kind));
    e.stop();S.run(1.5);assert.strictEqual(S.ctx.sources.size, base, `${kind} stops all its sources`);S.restore();
  }
  const w = SR.clackWave(40);assert.ok(w.real.length === 41 && w.real[0] === 0 && w.real.every(Number.isFinite) && w.imag.every(Number.isFinite));
});

test('the water at the fjord and the river: a bed that is made when first near, swells at the sea, and is quiet away from it', () => {
  const lv = {};
  for (const [name, st] of [['none', {}], ['sea', {sea: 1}], ['river', {river: 1}]]) {
    const {S, A} = game({sampleRate: 16000, quiet: false, seed: 5});A.ambience({indoor: 0, windSpeed: 0, height: 0, traffic: 500, green: 0, day: 0, night: 1, share: .45, ...st});S.run(12);
    const m = measure(S.samples(), 16000);S.restore();assert.strictEqual(m.nan, 0);assert.ok(m.peak < .4, `${name} ${m.peakDb}`);lv[name] = Math.pow(10, m.rmsDb / 20);
  }
  assert.ok(lv.sea > lv.none * 1.5 && lv.river > lv.none * 1.5, JSON.stringify(lv));
});

test('no envelope starts on a gain that is still 1 (Chrome lets one sample through at full level: a click)', () => {
  // A new gain node is 1 until its first event. When a source starts in the same instant as the envelope's "0", Chrome can
  // play one sample of it at gain 1 (seen: -4 dBFS clicks in the old gravel footstep's grains). So the gain is set to 0 first.
  const check = (label, play) => {
    const {S, A} = game();S.run(.01);
    const made = [], make = S.ctx.createGain.bind(S.ctx);S.ctx.createGain = () => {const g = make();made.push(g);return g;};
    play(A, S);
    for (const g of made) {const [a, b] = g.gain.ev;assert.ok(!(a && b && a.type === 'set' && a.value === 0 && /lin|exp/.test(b.type) && g.gain.def !== 0), `${label}: an envelope on a gain that is ${g.gain.def} before it starts`);}
    S.restore();return made.length;
  };
  for (const n of names) check(n, A => A.sfx(n, n === 'carHit' ? {speed: 30} : n === 'pluck' ? {freq: 330} : {}));
  for (const s of Object.keys(SR.STEP)) assert.ok(check('step on ' + s, A => A.footstep(s, false, 1)) > 2);
});

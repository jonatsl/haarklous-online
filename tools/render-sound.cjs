// Render one game sound to a WAV file without a browser, and print its numbers (issue #324).
//   node tools/render-sound.cjs sfx carDoor [out.wav]          an effect (audio.sfx name); options as JSON: sfx carHit '{"speed":8}'
//   node tools/render-sound.cjs step grass [out.wav]           six footsteps on a ground (asphalt, grass, gravel, snow, wood, ...)
//   node tools/render-sound.cjs engine tram [out.wav]          an engine: stands, speeds up, slows down (car, van, ecar, tram, ...)
// The renderer is tests/fixtures/offline-audio.cjs (close to Web Audio, not the same: Chrome is the truth for levels).
// The numbers: peak and RMS in dBFS, clipped samples, DC, length, and how loud the first / last 0.5 ms are (a click).
'use strict';
const path = require('path'), root = path.join(__dirname, '..');
const {sim, measure, wav} = require(path.join(root, 'tests/fixtures/offline-audio.cjs'));
const [kind, name, ...rest] = process.argv.slice(2);
if (!kind || !name) {console.log('use: node tools/render-sound.cjs sfx|step|engine <name> [options as JSON] [out.wav]');process.exit(1);}
const json = rest.find(a => a.startsWith('{')), file = rest.find(a => a.endsWith('.wav')) || `${kind}-${name}.wav`, opts = json ? JSON.parse(json) : {};
const S = sim({seed: 7});
require(path.join(root, 'sound-recipes.js'));require(path.join(root, 'game-audio.js'));
const A = S.window.GameAudio.create();A.resume();S.timers.length = 0;// no ambience: the sound alone
S.run(.02);
if (kind === 'sfx') {A.sfx(name, opts);S.run(2.5);}
else if (kind === 'step') {for (let i = 0; i < 6; i++) {A.footstep(name, false, 1);S.run(.3);}S.run(.6);}
else if (kind === 'engine') {
  const e = A.engine(name), SR = S.window.SoundRecipes, gear = {}, M = SR.MOTORS[name], top = M ? M.top * .9 : 20;let v = 0, t = 0;
  S.run(10, () => {
    const dt = 1 / 30;t += dt;const want = t < 1.5 ? 0 : t < 6.5 ? top : 0, th = want > v ? 1 : 0;v += (want - v) * Math.min(1, dt * (want > v ? .4 : 1));
    if (M) e.set(0, th, v, th ? 0 : .5);
    else {const g = SR.carGear(gear, v, th, dt);e.set(g.rpm, g.cut ? 0 : th, v, th ? 0 : .5);}
  });
  e.stop();S.run(1);
} else {console.log('unknown kind: ' + kind);process.exit(1);}
const x = S.samples(), m = measure(x), st = S.stats();S.restore();wav(file, x);
console.log(`${kind} ${name}: peak ${m.peakDb.toFixed(1)} dBFS, RMS ${m.rmsDb.toFixed(1)} dBFS, clipped ${m.clipped}, DC ${m.dc.toFixed(4)}, length ${m.length.toFixed(2)} s, start ${m.startJump.toFixed(3)}, end ${m.endJump.toFixed(3)}, NaN ${m.nan}, still playing ${st.liveSources}`);
console.log('written: ' + file);

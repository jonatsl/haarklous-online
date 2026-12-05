// The sound guard (issue #323): the rules every sound must follow, checked on the game's own source files, so a new sound
// that breaks one fails here and not on the owner's PC (a finished sound left on the output costs the sound card's thread
// work until the browser frees it, which can be minutes: crackle and drop-outs, issue #244).
// What is checked:
//  1. Nothing connects straight to the speakers past the sound engine: `.destination` and `new AudioContext` only in the
//     engine (game-audio.js, game-music.js), or as the fallback after the engine's own (`engine.output || ctx.destination`).
//  2. Outside the engine, a function that makes a one-shot sound (a source with a stop time) also takes it off the output
//     (it has a `disconnect`, in an 'ended' handler or a timer). A small named helper that only makes the source may leave
//     that to its callers: then every function that calls it must have the `disconnect`.
//  3. Outside the engine, a module with a looping source gives its loop to the engine as a bed (`loop(...)`: off the output
//     while silent) or stops and disconnects it.
//  4. In the engine, every effect (every `case` of sfx(), every footstep surface) is run on a fake Web Audio that follows
//     the connections: every source has a stop time, and when all have ended nothing of the effect is left on the output.
//  5. Every music track (also tracks added by other files) is played through on the same fake: every node on a track's bus
//     was sent through the kit's send() (so it has an end time), and when the notes have ended the bus is empty.
//  6. Every music track rendered ahead in pieces (as in the browser): each source has a stop time, and no note rings on
//     past the end of its piece (a piece is its bars plus a tail of GameMusic.TAIL_S; a longer note would be cut off).
// What it cannot check: how a sound sounds, how much work it is for the sound thread (see the sound meter and
// docs/HANDOFF.md "How to measure the sound"), and a one-shot built in a way no rule above describes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// Every script of the game (index.html's script tags), without the libraries in vendor/.
const html = read('index.html');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]).filter(s => !s.startsWith('vendor/'));
const ENGINE = ['game-audio.js', 'game-music.js'];

// The source with strings, comments and regular expressions blanked (same length), so that braces and words inside them
// do not count.
function blank(src) {
  const out = src.split(''), n = src.length, stack = [];// stack: brace depth at which a template's ${ } closes
  const wipe = (a, b) => {for (let k = a; k < b; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';};
  let i = 0, depth = 0, lastSig = '', lastWord = '';
  const template = from => {// from: just after the opening ` or after a closing } of ${ }; returns the index after it
    let k = from;
    while (k < n) {
      if (src[k] === '\\') {k += 2;continue;}
      if (src[k] === '`') {wipe(from, k);return k + 1;}
      if (src[k] === '$' && src[k + 1] === '{') {wipe(from, k);stack.push(depth);depth++;return k + 2;}
      k++;
    }
    return n;
  };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') {let k = i;while (k < n && src[k] !== '\n') k++;wipe(i, k);i = k;continue;}
    if (c === '/' && d === '*') {let k = src.indexOf('*/', i + 2);k = k < 0 ? n : k + 2;wipe(i, k);i = k;continue;}
    if (c === '\'' || c === '"') {let k = i + 1;while (k < n && src[k] !== c && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;wipe(i + 1, k);i = k + 1;lastSig = c;continue;}
    if (c === '`') {i = template(i + 1);lastSig = '`';continue;}
    if (c === '/') {
      const regexAfter = lastSig === '' || '(,=:[!&|?{};+-*%<>~^'.includes(lastSig) || (/[A-Za-z]/.test(lastSig) && /^(return|typeof|case|in|of|void|delete|throw|else|do)$/.test(lastWord));
      if (regexAfter) {let k = i + 1, cls = false;while (k < n && src[k] !== '\n' && (cls || src[k] !== '/')) {if (src[k] === '\\') k++;else if (src[k] === '[') cls = true;else if (src[k] === ']') cls = false;k++;}wipe(i + 1, k);i = k + 1;lastSig = '/';continue;}
    }
    if (c === '{') depth++;
    else if (c === '}') {depth--;if (stack.length && stack[stack.length - 1] === depth) {stack.pop();i = template(i + 1);lastSig = '`';continue;}}
    if (!/\s/.test(c)) {
      if (/[A-Za-z0-9_$]/.test(c)) {let k = i;while (k < n && /[A-Za-z0-9_$]/.test(src[k])) k++;lastWord = src.slice(i, k);lastSig = src[k - 1];i = k;continue;}
      lastSig = c;
    }
    i++;
  }
  return out.join('');
}
// The body of the function around `at` in blanked source `s` ([start, end) of the text between its braces).
function functionAround(s, at) {
  let i = at;
  for (;;) {
    let depth = 0, open = -1;
    for (let k = i - 1; k >= 0; k--) {if (s[k] === '}') depth++;else if (s[k] === '{') {if (depth === 0) {open = k;break;}depth--;}}
    if (open < 0) return [0, s.length];
    const before = s.slice(Math.max(0, open - 400), open).trimEnd();
    let isFn = /=>$/.test(before);
    if (!isFn && before.endsWith(')')) {
      let d = 0, k = before.length - 1;for (; k >= 0; k--) {if (before[k] === ')') d++;else if (before[k] === '(') {d--;if (d === 0) break;}}
      const word = (before.slice(0, Math.max(0, k)).match(/([A-Za-z_$][\w$]*)\s*$/) || [])[1] || '';
      isFn = !/^(if|for|while|switch|catch|with)$/.test(word);
    }
    if (isFn) {
      let d = 0, close = s.length;for (let k = open; k < s.length; k++) {if (s[k] === '{') d++;else if (s[k] === '}') {d--;if (d === 0) {close = k;break;}}}
      return [open + 1, close];
    }
    i = open;
  }
}
const lineOf = (s, at) => s.slice(0, at).split('\n').length;

test('the guard\'s own reader: strings, comments and regular expressions do not hide or fake a brace', () => {
  const s = blank('function a() {const x = \'}\', r = /[{]\\//, t = `a${b ? `{` : 1}}`;// }\n  o.stop(t + 1);g.disconnect();}\nfunction b() {if (x) {o.stop(2);}}');
  const at = s.indexOf('.stop('), [a, b] = functionAround(s, at);
  assert.match(s.slice(a, b), /disconnect/);
  const at2 = s.lastIndexOf('.stop('), [c, d] = functionAround(s, at2);
  assert.doesNotMatch(s.slice(c, d), /disconnect/);assert.match(s.slice(c, d), /if \(x\)/);
});

test('every script of the game is read, and each one is named once', () => {
  assert.ok(scripts.length > 150);
  assert.equal(new Set(scripts).size, scripts.length);
  for (const f of ENGINE) assert.ok(scripts.includes(f), f);
});

test('1. nothing connects straight to the speakers past the sound engine', () => {
  const bad = [];
  for (const f of scripts) {
    if (ENGINE.includes(f)) continue;
    const s = blank(read(f));
    for (const m of s.matchAll(/\.destination\b/g)) {
      const before = s.slice(Math.max(0, m.index - 80), m.index);
      // allowed: `... || ctx.destination` (the fallback when the engine has no output yet), and an OfflineAudioContext's own
      if (/\|\|\s*[\w$.]+$/.test(before)) continue;
      const [a, b] = functionAround(s, m.index);if (/new Offline\(|OfflineAudioContext\(/.test(s.slice(a, b))) continue;
      bad.push(`${f}:${lineOf(s, m.index)} connects to .destination`);
    }
    for (const m of s.matchAll(/new\s+\(?\s*(?:window\.)?(?:webkit)?AudioContext\b/g)) {
      const before = s.slice(Math.max(0, m.index - 80), m.index);
      if (/\|\|\s*$/.test(before)) continue;// the fallback after the engine's context
      bad.push(`${f}:${lineOf(s, m.index)} makes its own AudioContext`);
    }
    for (const m of s.matchAll(/audioWorklet|createScriptProcessor/g)) bad.push(`${f}:${lineOf(s, m.index)} runs script on the sound thread (${m[0]})`);
  }
  assert.deepEqual(bad, []);
});

// Modules outside the engine that make sound themselves.
const makers = scripts.filter(f => !ENGINE.includes(f) && /createOscillator|createBufferSource/.test(read(f)));

test('2. outside the engine, a function that makes a one-shot sound also takes it off the output', () => {
  const bad = [];
  for (const f of makers) {
    const s = blank(read(f));
    for (const m of s.matchAll(/\.stop\(\s*[^)\s]/g)) {
      const [a, b] = functionAround(s, m.index), body = s.slice(a, b);
      if (!/createOscillator|createBufferSource|\.start\(/.test(body)) continue;// not a sound made here
      if (/\.disconnect\(/.test(body)) continue;
      // a named helper (function osc(...) {...} / const osc = (...) => {...}): its callers must disconnect
      const head = s.slice(Math.max(0, a - 300), a), name = (head.match(/function\s+([\w$]+)\s*\([^()]*\)\s*\{$/) || head.match(/(?:const|let)\s+([\w$]+)\s*=\s*(?:\([^()]*\)|[\w$]+)\s*=>\s*\{$/) || [])[1];
      const calls = name ? [...s.matchAll(new RegExp('(?<![A-Za-z0-9_$.])' + name.replace(/[$]/g, '[$]') + '[(]', 'g'))].filter(c => (c.index < a - 300 || c.index > b) && !/function\s+$/.test(s.slice(Math.max(0, c.index - 12), c.index))) : [];
      const ok = calls.length > 0 && calls.every(c => {const [x, y] = functionAround(s, c.index);return /\.disconnect\(/.test(s.slice(x, y));});
      if (!ok) bad.push(`${f}:${lineOf(s, m.index)} a source gets a stop time, but nothing in this function${name ? ` (or in every caller of ${name}())` : ''} disconnects it when it has ended`);
    }
  }
  assert.deepEqual(bad, []);
});

test('3. outside the engine, a looping sound is a bed of the engine or is stopped and disconnected', () => {
  const bad = [];
  for (const f of makers) {
    const s = blank(read(f));
    if (!/\.loop\s*=\s*true/.test(s)) continue;
    if (!/\b(?:audio\.loop|audioLoop)\(/.test(s) && !/\.disconnect\(/.test(s)) bad.push(`${f} has a looping source that is never a bed and never disconnected`);
  }
  assert.deepEqual(bad, []);
});

// ---------- a fake Web Audio that follows the connections ----------
function fakeCtx() {
  const all = [];
  const param = v => ({value: v || 0, automationRate: 'a-rate', setTargetAtTime(x) {this.value = x;}, setValueAtTime(x) {this.value = x;}, linearRampToValueAtTime(x) {this.value = x;}, exponentialRampToValueAtTime(x) {this.value = x;}, cancelScheduledValues() {}});
  const node = o => {const n = Object.assign(o, {outs: [], connect(d) {if (d && d.outs) this.outs.push(d);return d;}, disconnect(d) {this.outs = d ? this.outs.filter(x => x !== d) : [];}, addEventListener(e, f) {if (e === 'ended') (this.ended ||= []).push(f);}});all.push(n);return n;};
  const source = o => node(Object.assign(o, {source: true, start() {this.started = true;}, stop(at) {this.stopAt = at === undefined ? ctx.currentTime : at;}}));
  const ctx = {state: 'running', currentTime: 0, sampleRate: 4000, all, addEventListener() {},
    createGain: () => node({gain: param(1)}), createBiquadFilter: () => node({frequency: param(), Q: param(), gain: param(), detune: param()}),
    createOscillator: () => source({frequency: param(), detune: param()}), createBufferSource: () => source({playbackRate: param(), detune: param()}),
    createBuffer: (c, l) => ({getChannelData: () => new Float32Array(l), duration: l / 4000, length: l, numberOfChannels: c, sampleRate: 4000}),
    createConvolver: () => node({conv: true}), createStereoPanner: () => node({pan: param()}), createWaveShaper: () => node({}), createDelay: () => node({delayTime: param()}),
    createDynamicsCompressor: () => node({comp: true, threshold: param(), knee: param(), ratio: param(), attack: param(), release: param()}),
    resume: () => Promise.resolve(), suspend: () => Promise.resolve()};
  ctx.destination = node({});
  return ctx;
}
// Fire 'ended' on the given sources (the browser does when a source has played to its stop time).
const endAll = nodes => {for (const n of nodes) if (n.source) {for (const f of n.ended || []) f();if (typeof n.onended === 'function') n.onended();}};

test('4. every effect of the engine: each source has a stop time, and nothing of it is left on the output when it has ended', () => {
  let ctx = null;const timers = [];
  class Ctx {constructor() {return ctx = fakeCtx();}}
  const old = {window: globalThis.window, document: globalThis.document, si: globalThis.setInterval, st: globalThis.setTimeout, nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator')};
  globalThis.window = {AudioContext: Ctx, addEventListener() {}};globalThis.document = {hidden: false, addEventListener() {}};
  Object.defineProperty(globalThis, 'navigator', {value: {mediaDevices: {addEventListener() {}}}, configurable: true, writable: true});
  globalThis.setInterval = f => {timers.push(f);return 0;};globalThis.setTimeout = () => 0;
  try {
    // the recipes (sound-recipes.js, issue #324) build most effects and the footsteps with the engine's own helpers
    const SR = require('../sound-recipes.js');globalThis.SoundRecipes = SR;delete require.cache[require.resolve('../game-audio.js')];
    require('../game-audio.js');
    const A = globalThis.window.GameAudio.create();A.resume();
    const src = read('game-audio.js'), s = blank(src);
    // the names: every `case '...'` inside sfx(), every key of the footsteps table
    const at = s.search(/function sfx\(/), [a, b] = functionAround(s, s.indexOf('switch', at) + 12);
    const names = [...new Set([...[...src.slice(a, b).matchAll(/case '([^']+)'/g)].map(m => m[1]), ...Object.keys(SR.SFX)])];
    assert.ok(names.length >= 100, `the effects were found (${names.length})`);
    const surfaces = Object.keys(SR.STEP);assert.ok(surfaces.length >= 5, 'the footstep surfaces were found');
    const bad = [];
    const check = (label, make) => {
      const fixed = new Set(ctx.all);make();
      const mine = ctx.all.filter(n => !fixed.has(n));
      if (!mine.length) {bad.push(`${label}: made no sound`);return;}
      for (const n of mine) if (n.source && !(Number.isFinite(n.stopAt))) bad.push(`${label}: a source has no stop time (a one-shot must end)`);
      endAll(mine);
      for (const n of mine) if (n.outs.some(o => fixed.has(o))) {bad.push(`${label}: still connected to the output after it has ended`);break;}
      ctx.currentTime += 30;// the next effect starts with no voices playing
    };
    for (const name of names) for (const opts of [{}, {pan: .4, reverb: .5}, {gain: .5, reverb: .3}]) check(`sfx('${name}', ${JSON.stringify(opts)})`, () => A.sfx(name, opts));
    for (const sf of surfaces) for (const stair of [false, true]) for (const soft of [1, .5, 1.6]) check(`footstep('${sf}'${stair ? ', in a stairwell' : ''}, ${soft})`, () => A.footstep(sf, stair, soft));
    assert.deepEqual(bad, []);
    // A burst of the richest effect stays inside the voice and source limits.
    const G = globalThis.window.GameAudio;
    for (const name of names) {ctx.currentTime += 30;for (let i = 0; i < 60; i++) A.sfx(name);const q = A.stats();assert.ok(q.voices <= G.MAX_VOICES && q.sources <= G.MAX_SOURCES, `${name}: ${q.voices} voices, ${q.sources} sources`);}
  } finally {
    globalThis.window = old.window;globalThis.document = old.document;globalThis.setInterval = old.si;globalThis.setTimeout = old.st;if (old.nav) Object.defineProperty(globalThis, 'navigator', old.nav);
  }
});

test('5. every music track: all notes go through the kit\'s send(), and the bus is empty when they have ended', () => {
  require('../game-music.js');
  const M = globalThis.GameMusic;
  // tracks that other files add
  for (const f of scripts) if (!ENGINE.includes(f) && /GameMusic\.add[A-Za-z]*\(/.test(read(f))) require(path.join(root, f));
  const names = Object.keys(M.tracks);assert.ok(names.length >= 5);
  const old = {document: globalThis.document, si: globalThis.setInterval};
  globalThis.document = {hidden: false, addEventListener() {}};
  try {
    for (const name of names) {
      const ctx = fakeCtx(), timers = [];
      globalThis.setInterval = f => {timers.push(f);return 0;};
      const m = M.create();try {m.attach(ctx, ctx.createGain());} finally {globalThis.setInterval = old.si;}
      assert.equal(m.rendering, false, 'in Node the notes are synthesised live (as in a browser without OfflineAudioContext)');
      const master = ctx.all.find(n => n.gain && n.outs.some(o => o.comp)), hall = ctx.all.find(n => n.conv && n.outs.some(o => o.outs.includes(master)));
      m.play(name);
      const buses = ctx.all.filter(n => n.gain && (n.outs.includes(master) || n.outs.includes(hall)) && !ctx.all.some(c => c.conv && c.outs.includes(n)));
      assert.equal(buses.length, 2, `${name}: the track's dry and wet bus`);
      const onBus = () => ctx.all.filter(n => n.outs.some(o => buses.includes(o)));
      const len = M.tracks[name].seconds;let most = 0;
      for (let t = 0; t < len + 10; t += .1) {
        ctx.currentTime += .1;timers.forEach(f => f());
        // every send() is one entry: a node on the dry bus, and with echo a second node on the wet bus
        const n = onBus().length, p = m.notesPending;most = Math.max(most, n);
        assert.ok(n <= p * 2 && n >= p, `${name} at ${t.toFixed(1)} s: ${n} nodes on the bus, ${p} sent through send()`);
      }
      assert.ok(most > 0, `${name} plays notes`);
      // The track stops; its last notes end (the browser's 'ended'), time passes, the timer sweeps.
      m.play(null);
      for (let t = 0; t < 40; t += .1) {ctx.currentTime += .1;timers.forEach(f => f());}
      assert.equal(m.notesPending, 0, `${name}: every note was swept`);
      assert.equal(onBus().length, 0, `${name}: nothing is left on the bus`);
    }
  } finally {globalThis.document = old.document;globalThis.setInterval = old.si;}
});

test('6. every music track rendered ahead: each source has a stop time, and no note rings on past the end of its piece', async () => {
  require('../game-music.js');
  const M = globalThis.GameMusic;
  for (const f of scripts) if (!ENGINE.includes(f) && /GameMusic\.add[A-Za-z]*\(/.test(read(f))) require(path.join(root, f));
  const old = {document: globalThis.document, si: globalThis.setInterval, off: globalThis.OfflineAudioContext};
  globalThis.document = {hidden: false, addEventListener() {}};
  try {
    for (const name of Object.keys(M.tracks)) {
      const info = M.tracks[name], pieces = [];
      // a render answers at once with a buffer as long as the piece
      globalThis.OfflineAudioContext = class {constructor(ch, len, rate) {const c = fakeCtx();c.len = len / rate;c.startRendering = () => {pieces.push(c);return Promise.resolve({duration: c.len});};return c;}};
      const ctx = fakeCtx(), timers = [];
      globalThis.setInterval = f => {timers.push(f);return 0;};
      const m = M.create();try {m.attach(ctx, ctx.createGain());} finally {globalThis.setInterval = old.si;}
      assert.equal(m.rendering, true);
      m.play(name);
      for (let t = 0; t < info.seconds + 25; t += .1) {ctx.currentTime += .1;timers.forEach(f => f());for (let i = 0; i < 6; i++) await null;}
      assert.ok(pieces.length * 7 > info.seconds, `${name}: the whole loop was rendered (${pieces.length} pieces)`);
      assert.equal(m.stats.skips, 0, name);assert.equal(m.notesPending, 0, `${name}: no note on the live context`);
      for (const c of pieces) for (const s of c.all) if (s.source) {
        assert.ok(Number.isFinite(s.stopAt), `${name}: a source in a piece has no stop time`);
        // (the last second of a piece is left for the echo of the note's end)
        assert.ok(s.stopAt <= c.len - 1 + 1e-6, `${name}: a note ends ${(c.len - s.stopAt).toFixed(2)} s before the end of its piece; under 1 s it is cut off. A piece is made as long as its notes need (see renderBars); the longest tail is ${M.TAIL_MAX_S} s: make the note shorter`);
      }
    }
  } finally {globalThis.document = old.document;globalThis.setInterval = old.si;globalThis.OfflineAudioContext = old.off;}
});

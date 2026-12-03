// The fps display (issue #243): text, remembered setting, nothing done when off.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../game-fps.js');
const root = path.join(__dirname, '..');

const store = () => {const m = new Map();return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m};};
const box = () => ({checked: false, on: null, addEventListener(type, fn) {this.on = fn;}});

test('format: frames per second and ms a frame', () => {
  assert.equal(F.format(15, .25), '60 fps · 16.7 ms');
  assert.equal(F.format(5, .25), '20 fps · 50.0 ms');
  assert.equal(F.format(1, .4), '3 fps · 400 ms');
  assert.equal(F.format(0, .25), '– fps');
});

test('off by default, remembered, the boxes follow, nothing measured when off', () => {
  const s = store(), el = {hidden: false, textContent: ''}, b1 = box(), b2 = box();
  let calls = 0, t = 0;
  const now = () => {calls++;return t;};
  const f = F.create({el, boxes: [b1, b2], storage: s, now});
  assert.equal(f.on, false);assert.equal(el.hidden, true);
  for (let i = 0; i < 100; i++) f.tick();
  assert.equal(calls, 0, 'no timing when off');
  f.toggle();
  assert.equal(f.on, true);assert.equal(el.hidden, false);assert.equal(b1.checked, true);assert.equal(b2.checked, true);
  assert.equal(s.getItem(F.KEY), 'on');
  // 30 frames of 20 ms: the text says 50 fps · 20.0 ms
  for (let i = 0; i <= 30; i++) {f.tick();t += 20;}
  assert.equal(el.textContent, '50 fps · 20.0 ms');
  // a new display reads the saved setting
  const g = F.create({el: {hidden: true}, boxes: [], storage: s, now});
  assert.equal(g.on, true);
  // a box switches it off
  b2.on({target: {checked: false}});
  assert.equal(f.on, false);assert.equal(b1.checked, false);assert.equal(s.getItem(F.KEY), 'off');assert.equal(el.hidden, true);
});

test('wired: script in index.html, the boxes, the key in the controls table', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<script src="game-fps\.js"><\/script>/);
  for (const id of ['fpsBox', 'fpsOn', 'fpsOnStart']) assert.match(html, new RegExp(`id="${id}"`));
  const data = require('../controls-data.js');
  assert.equal(data.KEYMAP.KeyI, 'fps');assert.equal(data.ALIAS.fps, 'share');
  const main = fs.readFileSync(path.join(root, 'game-main.js'), 'utf8');
  assert.match(main, /fpsShow\.tick\(\)/);
});

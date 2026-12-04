// Every script the game page loads must parse. A bad merge once left the same `let` twice in game-main.js
// (4 Dec 2026): the Node tests passed, but the game did not start. This test reads the script list from
// index.html the same way build.py does and compiles each file (it does not run them).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);

test('index.html lists the game scripts', () => {
  assert.ok(scripts.length > 150, `only ${scripts.length} scripts found`);
  assert.ok(scripts.includes('game-main.js'));
});

test('every script of the game parses', () => {
  const bad = [];
  for (const file of scripts) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    if (/^(<<<<<<<|>>>>>>>) /m.test(source)) {bad.push(`${file}: merge conflict marks`);continue;}
    try {new vm.Script(source, {filename: file});} catch (e) {bad.push(`${file}: ${e.message}`);}
  }
  assert.deepStrictEqual(bad, []);
});

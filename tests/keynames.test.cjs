// Issue #198: one bindings table (controls-data.js) and the button names for the device in use (game-keynames.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const data = require('../controls-data.js');
const KN = require('../game-keynames.js');
const pad = require('../gamepad-controls.js');
const {literals} = require('./string-literals.cjs');

// What a controller name looks like (left in a keyboard player's text = a bug).
const PAD_LEFT = /[□✕○△]|(?<![\w-])[LR][123](?!\w)|D-pad|\bOptions\b|\bShare\b|\b[Tt]ouchpad\b|\b[Ll]eft stick|\b[Rr]ight stick|\[\[/;
// What a keyboard name looks like (left in a controller player's text = a bug).
const KEY_LEFT = /\b(Space|Shift|Esc|Enter|Delete|Backspace|WASD|left mouse|right mouse|mouse buttons|mouse wheel)\b| \/ [A-Z]\b|\[\[/;

test('every controller button has an entry with uses, and every entry is a real button', () => {
  const ids = new Set(data.BUTTONS.map(b => b.id));
  const real = [...Object.keys({cross: 0, circle: 0, square: 0, triangle: 0, l1: 0, r1: 0, l2: 0, r2: 0, share: 0, options: 0, l3: 0, r3: 0, up: 0, down: 0, left: 0, right: 0, ps: 0, touchpad: 0}), 'leftStick', 'rightStick'];
  for (const id of real) assert.ok(ids.has(id), `no entry for ${id}`);
  const read = pad.read({mapping: 'standard', id: 'x', axes: [0, 0, 0, 0], buttons: Array.from({length: 18}, () => ({pressed: false, value: 0}))});
  for (const name of Object.keys(read.buttons)) assert.ok(ids.has(name), `gamepad-controls reads ${name}, the table has no entry`);
  for (const b of data.BUTTONS) {
    assert.ok(real.includes(b.id), `${b.id} is not a controller button`);
    assert.ok(b.uses.length, `${b.id} has no uses`);
    for (const [sit, text] of b.uses) {assert.ok(data.SITUATIONS[sit], `${b.id}: unknown situation ${sit}`);assert.ok(text.length > 2);}
  }
});

test('every keyboard key maps to the same action as its controller button', () => {
  const ids = new Set(data.BUTTONS.map(b => b.id));
  for (const [code, action] of Object.entries(data.KEYMAP)) {
    const k = data.KEYS[code];
    assert.ok(k, `${code} is used by the game but not in the keyboard picture`);
    if (ids.has(action)) assert.equal(k.pad, action, `${code} sets ${action}; the table says it is ${k.pad}`);
    else {// a keyboard-only shortcut: it stands for a button somewhere (ALIAS) and says where (its own uses), unless it is that button everywhere
      assert.ok(data.ALIAS[action], `${code}: the shortcut ${action} stands for no controller button`);
      if (k.pad) assert.equal(k.pad, data.ALIAS[action], `${code}: ${action} stands for ${data.ALIAS[action]}, the table says ${k.pad}`);
      else assert.ok(k.uses && k.uses.length, `${code}: a shortcut key needs its own uses`);
    }
  }
  // The keyboard name shown for a button is a key that really does that button.
  const codeFor = {Space: 'Space', C: 'KeyC', E: 'KeyE', F: 'KeyF', Q: 'KeyQ', V: 'KeyV', Esc: 'Escape', Y: 'KeyY', M: 'KeyM', Shift: 'ShiftLeft', '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight'};
  for (const [button, name] of Object.entries(data.KEY_FOR)) {
    const code = codeFor[name];
    if (code) {const a = data.KEYMAP[code];assert.ok(a === button || data.ALIAS[a] === button, `${button} is shown as ${name}, but ${code} does ${a}`);}
  }
  assert.equal(data.KEYMAP.KeyX, 'cast');assert.equal(data.ALIAS.cast, 'r1');// R1 is shown as X: X casts, like R1 (and is R1 for the excavator)
  assert.equal(data.KEY_FOR.r2, 'left mouse');assert.equal(data.KEY_FOR.l2, 'right mouse');// readInput: left mouse = R2, right mouse = L2
  for (const [code, k] of Object.entries(data.KEYS)) {
    if (k.pad) assert.ok(ids.has(k.pad), `${code}: unknown button ${k.pad}`);
    for (const [sit] of k.uses || []) assert.ok(data.SITUATIONS[sit], `${code}: unknown situation ${sit}`);
  }
  // game-main.js reads the table instead of its own copy.
  const main = fs.readFileSync(path.join(root, 'game-main.js'), 'utf8');
  assert.match(main, /ControlsData\.KEYMAP/);
  assert.doesNotMatch(main, /\{Space: 'cross', KeyC: 'circle'/);
});

test('names: pairs, defaults and the [[controller|keyboard]] markup', () => {
  const k = t => KN.translate(t, 'keys'), p = t => KN.translate(t, 'pad');
  assert.equal(k('□ Open the door'), 'E Open the door');
  assert.equal(p('□ Open the door'), '□ Open the door');
  assert.equal(k('□ / E become it'), 'E become it');assert.equal(p('□ / E become it'), '□ become it');
  assert.equal(k('R2 / W go · L2 / S brake'), 'W go · S brake');assert.equal(p('R2 / W go · L2 / S brake'), 'R2 go · L2 brake');
  assert.equal(k('R2 / L3 / Shift run'), 'Shift run');assert.equal(p('R2 / L3 / Shift run'), 'R2 / L3 run');
  assert.equal(k('D-pad → / P phone'), 'P phone');assert.equal(k('D-pad ↓ bag'), '↓ bag');
  assert.equal(k('Hold R2 to throw'), 'Hold left mouse to throw');
  assert.equal(k('left stick ↑↓ thrust'), 'W/S thrust');assert.equal(k('look with the right stick'), 'look with the mouse');
  assert.equal(k('←→ / A D turn'), 'A D turn');assert.equal(p('←→ / A D turn'), '←→ turn');
  assert.equal(k('✕ / Space / Enter take'), 'Space / Enter take');
  assert.equal(k('Share / Enter or T: chat'), 'Enter or T: chat');
  assert.equal(k('○ / □ / Esc close'), 'Esc close');assert.equal(p('○ / □ / Esc close'), '○ / □ close');
  assert.equal(k('[[Hold L2 + R2|Hold both mouse buttons]] to grip'), 'Hold both mouse buttons to grip');
  assert.equal(p('[[Hold L2 + R2|Hold both mouse buttons]] to grip'), 'Hold L2 + R2 to grip');
  assert.equal(p('R1[[| (or 1)]]'), 'R1');assert.equal(k('R1[[| (or 1)]]'), 'X (or 1)');
  assert.equal(p('✕ / click sets it'), '✕ sets it');assert.equal(k('✕ / click sets it'), 'click sets it');
  assert.equal(k('Options / Esc'), 'Esc');assert.equal(k('Touchpad: map'), 'M: map');
  assert.equal(k('PPL(A) and A1/A3, class B'), 'PPL(A) and A1/A3, class B');// not button names
  assert.equal(KN.html('□ / E open', 'keys'), '<kbd class="kc">E</kbd> open');
  assert.equal(KN.html('<b>', 'keys'), '&lt;b&gt;');
  for (const t of ['□ Open', 'R2 / W go', '[[a|b]]']) {assert.equal(p(p(t)), p(t));assert.equal(k(k(t)), k(t));}// the page may translate twice
});

// Every string literal in the game's sources that names a button, and every text node of index.html.
function promptTexts() {
  const skip = /^(vendor|tests|tools|cloud|game-keynames\.js)/;
  const files = fs.readdirSync(root).filter(f => f.endsWith('.js') && !/-data\.js$|-images\.js$/.test(f) && !skip.test(f));
  files.push('controls-data.js');
  const out = [];
  for (const f of files) for (const l of literals(fs.readFileSync(path.join(root, f), 'utf8'))) {
    const t = l.text;
    if (!KN.has(t)) continue;
    if (/^[a-z][\w-]*$/.test(t)) continue;// an identifier ('touchpad', 'r2')
    if (/^data:/.test(t)) continue;
    out.push({where: `${f}:${l.line}`, text: t});
  }
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  for (const m of html.matchAll(/>([^<>]+)</g)) if (KN.has(m[1])) out.push({where: 'index.html', text: m[1]});
  for (const m of html.matchAll(/(?:placeholder|title|aria-label)="([^"]+)"/g)) if (KN.has(m[1])) out.push({where: 'index.html attr', text: m[1]});
  return out;
}

test('no controller name is left for a keyboard player, and no keyboard name for a controller player', () => {
  const texts = promptTexts();
  assert.ok(texts.length > 250, `only ${texts.length} texts found`);
  const bad = [];
  // Texts that may name the other device on purpose (they say what the other device does).
  const ok = [/on-screen keyboard|type on a keyboard|Enter sends, Esc cancels/, /Keyboard and mouse/];
  for (const {where, text} of texts) {
    const keys = KN.translate(text, 'keys'), pads = KN.translate(text, 'pad');
    const m = PAD_LEFT.exec(keys);if (m) bad.push(`${where} keyboard shows "${m[0]}": ${keys.slice(0, 160)}`);
    const n = KEY_LEFT.exec(pads);if (n && !ok.some(re => re.test(pads))) bad.push(`${where} controller shows "${n[0]}": ${pads.slice(0, 160)}`);
  }
  assert.deepEqual(bad, []);
});

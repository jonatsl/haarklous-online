/* Button names for the device the player uses (issue #198): "I play with" controller / keyboard and mouse / automatic.
 * Every text in the game is written with the controller's names (□ ✕ ○ △ L1 R2 "D-pad ↑" "left stick" "Options" …).
 * This module turns such a text into the names of the current device, in one place:
 *   translate(text, device) -> plain text            device: 'pad' | 'keys'
 *   parts(text, device)     -> [{s, key}]            key = true: a key name (shown as a small key cap)
 *   html(text, device)      -> HTML with <kbd class="kc"> key caps (the text is escaped)
 * The rules, for the people who write texts (see docs/HANDOFF.md, "How to add a control"):
 *   - Write the controller's name: "□ Open the door", "Hold R2 to throw", "D-pad ↓ opens your bag".
 *     On a keyboard each name becomes the key from the bindings table (controls-data.js, KEY_FOR): □ → E, R2 → left mouse …
 *   - Where the keyboard key differs from that default, give both, controller first: "R2 / W go", "D-pad → / P phone",
 *     "R2 / L3 / Shift run". The controller player sees "R2 go", the keyboard player "W go".
 *   - Where the texts differ more, write [[controller text|keyboard text]]: "[[Hold L2 + R2|Hold both mouse buttons]] to grip".
 *     Either side may be empty. The markup must be inside one text node (do not split it with HTML tags).
 * In the page (not in Node) the module also keeps the chosen device (localStorage haarklous-input-device-v1:
 * 'auto' | 'pad' | 'keys'), follows the last used device in 'auto', and translates every text that appears in the page
 * through a MutationObserver (elements with data-raw, and their children, are left alone: chat, player names).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameKeyNames = api;
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const data = typeof module === 'object' && module.exports && typeof require === 'function' ? require('./controls-data.js') : root.ControlsData;
  const KEY_FOR = data.KEY_FOR;
  // Controller names, longest first. [regex source, keyboard name]
  const ARROWS = '(?:↑↓|↓↑|←→|←/→|↑/↓|↑ ↓|← →|↑|↓|←|→)';
  const PAD = [
    ['D-pad ↑↓', '↑↓'], ['D-pad ↑/↓', '↑/↓'], ['D-pad ←→', '←→'], ['D-pad ←/→', '←/→'],
    ['D-pad ↑', '↑'], ['D-pad ↓', '↓'], ['D-pad ←', '←'], ['D-pad →', '→'], ['D-pad', 'arrow keys'],
    ['[Ll]eft stick ↑↓', 'W/S'], ['[Ll]eft stick ←→', 'A/D'], ['[Ll]eft stick ←/→', 'A/D'], ['[Ll]eft stick X', 'A/D'],
    ['[Ll]eft stick ↑', 'W'], ['[Ll]eft stick ↓', 'S'], ['[Ll]eft stick ←', 'A'], ['[Ll]eft stick →', 'D'], ['[Ll]eft stick', 'WASD'],
    ['[Rr]ight stick', 'mouse'],
    ['✕', KEY_FOR.cross], ['○', KEY_FOR.circle], ['□', KEY_FOR.square], ['△', KEY_FOR.triangle],
    ['L1', KEY_FOR.l1], ['R1', KEY_FOR.r1], ['L2', KEY_FOR.l2], ['R2', KEY_FOR.r2], ['L3', KEY_FOR.l3], ['R3', KEY_FOR.r3],
    ['Options', KEY_FOR.options], ['Share', KEY_FOR.share], ['[Tt]ouchpad', KEY_FOR.touchpad]
  ];
  // Keyboard and mouse names that may stand after a " / " beside a controller name.
  const KEY = ['left mouse button', 'right mouse button', 'left mouse', 'right mouse', 'both mouse buttons', 'mouse buttons', 'the mouse wheel', 'mouse wheel', 'wheel', 'mouse', 'drag',
    'Space', 'Shift', 'Esc', 'Enter', 'Delete', 'Backspace', 'Tab', 'WASD', 'W/S', 'A/D', 'A D', 'W S', '\\+ −', '\\+', '−', '[A-Z]', '[0-9]'];
  const B = '(?![\\w’\'])';// no letter straight after a name
  const padRe = new RegExp('^(?:' + PAD.map(p => p[0] + B).join('|') + ')');
  const padArrowRe = new RegExp('^' + ARROWS);
  const keyRe = new RegExp('^(?:(?:' + KEY.join('|') + ')' + B + '(?: or (?:' + KEY.join('|') + ')' + B + ')*|' + ARROWS + ')');
  const ANY = new RegExp('[□✕○△]|\\b[LR][123]\\b|D-pad|\\bOptions\\b|\\bShare\\b|\\b[Tt]ouchpad\\b|\\b[Ll]eft stick|\\b[Rr]ight stick|\\[\\[');
  const keyName = pad => {for (const [re, k] of PAD) if (new RegExp('^(?:' + re + ')$').test(pad)) return k;return pad;};
  const wordStart = (s, i) => i === 0 || !/[\w’']/.test(s[i - 1]);
  // Key names inside the keyboard side of [[…|…]] get key caps too.
  const CAP = new RegExp('(?:Space|Shift|Esc|Enter|Delete|Backspace|Tab|WASD|left mouse(?: button)?|right mouse(?: button)?|both mouse buttons|mouse wheel|[A-Z]|[0-9])' + B + '|[↑↓←→]+');
  function capParts(s, out) {
    let i = 0, plain = '';
    while (i < s.length) {
      const m = wordStart(s, i) ? CAP.exec(s.slice(i)) : null;
      if (m && m.index === 0) {if (plain) out.push({s: plain, key: false});plain = '';out.push({s: m[0], key: true});i += m[0].length;}
      else plain += s[i++];
    }
    if (plain) out.push({s: plain, key: false});
  }
  // The text in pieces for one device; the keyboard's key names are marked {key: true}.
  function parts(text, device) {
    const out = [];if (text == null) return out;text = String(text);
    const keys = device === 'keys';let plain = '';
    const flush = () => {if (plain) out.push({s: plain, key: false});plain = '';};
    let i = 0;
    while (i < text.length) {
      if (text.startsWith('[[', i)) {// [[controller|keyboard]]
        const bar = text.indexOf('|', i + 2), end = text.indexOf(']]', i + 2);
        if (bar > 0 && end > bar) {
          flush();const side = keys ? text.slice(bar + 1, end) : text.slice(i + 2, bar);
          if (keys) capParts(translate(side, 'keys'), out);else out.push(...parts(side, 'pad'));
          i = end + 2;continue;
        }
      }
      const rest = text.slice(i);
      let m = wordStart(text, i) ? padRe.exec(rest) : null;
      if (!m) {// a bare arrow starts a group only when a " / " pair follows it
        const a = padArrowRe.exec(rest);
        if (a && /^ \/ /.test(rest.slice(a[0].length))) m = a;
      }
      if (!m) {plain += text[i++];continue;}
      // A group: name ( / name)* – controller names and keyboard names, controller first.
      const pads = [m[0]], keyNames = [];let j = i + m[0].length;
      while (text.startsWith(' / ', j)) {
        const r = text.slice(j + 3), p = keyNames.length ? null : padRe.exec(r), k = p ? null : keyRe.exec(r);
        if (p) {pads.push(p[0]);j += 3 + p[0].length;} else if (k) {keyNames.push(k[0]);j += 3 + k[0].length;} else break;
      }
      flush();
      if (!keys) out.push({s: pads.join(' / '), key: false});
      else {
        const names = keyNames.length ? keyNames : [...new Set(pads.map(keyName))];
        names.forEach((k, n) => {if (n) out.push({s: ' / ', key: false});splitOr(k, out);});
      }
      i = j;
    }
    flush();
    return merge(out);
  }
  function splitOr(k, out) {k.split(' or ').forEach((x, n) => {if (n) out.push({s: ' or ', key: false});out.push({s: x, key: !/^(mouse|drag|wheel|the mouse wheel|arrow keys)$/.test(x) || x === 'arrow keys'});});}
  function merge(list) {const out = [];for (const p of list) {const last = out[out.length - 1];if (last && !last.key && !p.key) last.s += p.s;else out.push({...p});}return out;}
  function translate(text, device) {return parts(text, device).map(p => p.s).join('');}
  const esc = s => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  function html(text, device) {return parts(text, device).map(p => p.key ? `<kbd class="kc">${esc(p.s)}</kbd>` : esc(p.s)).join('');}
  const has = text => ANY.test(String(text || ''));

  // ---------- In the page: the chosen device and the live translation ----------
  const STORE = 'haarklous-input-device-v1';
  const state = {choice: 'auto', last: 'pad', listeners: []};
  const api = {translate, parts, html, has, STORE, PAD, KEY_FOR,
    get choice() {return state.choice;},
    get device() {return state.choice === 'auto' ? state.last : state.choice;},
    text: t => translate(t, api.device), htmlNow: t => html(t, api.device),
    onChange(fn) {state.listeners.push(fn);}
  };
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return api;
  try {const v = localStorage.getItem(STORE);if (v === 'pad' || v === 'keys' || v === 'auto') state.choice = v;} catch {}
  // Automatic starts with the controller when one is plugged in, otherwise the keyboard.
  try {state.last = navigator.getGamepads && [...navigator.getGamepads()].some(p => p && p.connected) ? 'pad' : 'keys';} catch {state.last = 'keys';}
  let current = api.device;
  function changed() {const d = api.device;if (d === current) return;current = d;retranslate();document.documentElement.dataset.input = d;for (const fn of state.listeners) try {fn(d);} catch (e) {console.error(e);}}
  api.choose = c => {state.choice = c === 'pad' || c === 'keys' ? c : 'auto';try {localStorage.setItem(STORE, state.choice);} catch {}changed();for (const fn of state.listeners) try {fn(api.device, true);} catch (e) {console.error(e);}};
  api.used = d => {if (state.last === d) return;state.last = d;if (state.choice === 'auto') changed();};
  // A key, a mouse button, the wheel or a mouse move in the game (pointer locked) means the keyboard; game-main reports the controller.
  document.addEventListener('keydown', () => api.used('keys'), true);
  document.addEventListener('mousedown', () => api.used('keys'), true);
  document.addEventListener('wheel', () => api.used('keys'), {capture: true, passive: true});
  document.addEventListener('mousemove', e => {if (document.pointerLockElement && Math.abs(e.movementX) + Math.abs(e.movementY) > 3) api.used('keys');}, true);
  window.addEventListener('gamepadconnected', () => api.used('pad'));
  document.documentElement.dataset.input = current;

  // Text nodes we wrote: node -> {src, out}. A node is re-rendered from its source when the device changes.
  const own = new WeakMap(), tracked = new Set();
  const skip = node => {const p = node.parentElement;return !p || p.closest('[data-raw], script, style, textarea, kbd.kc') !== null;};
  function render(node, src) {
    const ps = parts(src, current), plainOut = ps.every(p => !p.key);
    if (plainOut) {
      const s = ps.map(p => p.s).join('');
      if (node.nodeType === 3) {if (node.data !== s) node.data = s;own.set(node, {src, out: s});tracked.add(node);return node;}
      const t = document.createTextNode(s);own.set(t, {src, out: s});tracked.add(t);tracked.delete(node);node.replaceWith(t);return t;
    }
    const span = document.createElement('span');span.className = 'kn';
    for (const p of ps) {if (p.key) {const k = document.createElement('kbd');k.className = 'kc';k.textContent = p.s;span.appendChild(k);} else span.appendChild(document.createTextNode(p.s));}
    own.set(span, {src});tracked.add(span);tracked.delete(node);node.replaceWith(span);return span;
  }
  function visit(node) {
    if (node.nodeType === 3) {
      const o = own.get(node);if (o && node.data === o.out) return;// ours, unchanged
      if (!has(node.data) || skip(node)) return;
      render(node, node.data);return;
    }
    if (node.nodeType !== 1 || own.has(node) || node.closest('[data-raw]')) return;
    if (/^(SCRIPT|STYLE|TEXTAREA|CANVAS|SVG)$/i.test(node.nodeName)) return;
    const walker = document.createTreeWalker(node, 4), list = [];
    for (let t = walker.nextNode(); t; t = walker.nextNode()) if (has(t.data)) list.push(t);
    for (const t of list) visit(t);
  }
  function retranslate() {
    for (const n of [...tracked]) {if (!n.isConnected) {tracked.delete(n);continue;}render(n, own.get(n).src);}
    visit(document.body);
  }
  const mo = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'characterData') visit(r.target);
      else for (const n of r.addedNodes) if (n.isConnected) visit(n);
    }
    if (tracked.size > 400) for (const n of tracked) if (!n.isConnected) tracked.delete(n);
  });
  function startObserving() {visit(document.body);mo.observe(document.body, {childList: true, characterData: true, subtree: true});}
  if (document.body) startObserving();else document.addEventListener('DOMContentLoaded', startObserving);
  return api;
});

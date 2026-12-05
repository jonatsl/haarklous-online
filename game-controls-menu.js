/* The controls in the start screen and the pause menu (issue #198):
 *  - "I play with": automatic / controller / keyboard and mouse (game-keynames.js keeps and saves the choice)
 *  - the controls picture: a drawn DualShock 4 and a drawn keyboard + mouse; a button or key opens what it does in each situation
 *  - the "How to play" lists, every section collapsed at first (the open ones are remembered for the session)
 *  - a cursor for the controller (and the arrow keys) in both screens: ↑↓ / left stick move, ✕ opens / presses,
 *    ←→ change a slider, a choice or a tab, the right stick scrolls; on the picture ✕ starts choosing a button, ○ stops.
 * Everything comes from controls-data.js. Hooks for game-main.js:
 *   GameControlsMenu.mount(hostElement, {id}) -> builds the block into hostElement
 *   GameControlsMenu.nav(panelElement, {first}) -> {input(input, dt) -> Set of consumed button names, reset(), cur}
 * Test handle: window.GameControlsMenu (pictureSelect(id), guideOpen(id)).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameControlsMenu = api;
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const data = root.ControlsData, KN = root.GameKeyNames;
  if (!data || !KN || typeof document === 'undefined') return {};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const BTN = Object.fromEntries(data.BUTTONS.map(b => [b.id, b]));
  const OPEN_KEY = 'haarklous-guide-open-v1';
  // The picture is open at first; every "How to play" part is closed until the player opens it.
  const openSet = new Set((() => {try {return JSON.parse(sessionStorage.getItem(OPEN_KEY) || '["picture"]');} catch {return ['picture'];}})());
  const saveOpen = () => {try {sessionStorage.setItem(OPEN_KEY, JSON.stringify([...openSet]));} catch {}};
  const blocks = [];// every mounted block: {el, tab, sel}

  // ---------- The DualShock 4 (front, with the shoulder buttons drawn above it) ----------
  function padSvg() {
    const face = (id, x, y, glyph, color) => `<g class="hs" data-b="${id}"><circle cx="${x}" cy="${y}" r="18" class="cap"/><text x="${x}" y="${y + 6}" class="gl" style="fill:${color}">${glyph}</text></g>`;
    const dpad = (id, x, y, w, h, arrow) => `<g class="hs" data-b="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" class="cap"/><text x="${x + w / 2}" y="${y + h / 2 + 5}" class="gl sm">${arrow}</text></g>`;
    const shoulder = (id, x, y, w, h, r, label) => `<g class="hs" data-b="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" class="cap"/><text x="${x + w / 2}" y="${y + h / 2 + 5}" class="gl sm">${label}</text></g>`;
    const stick = (id, l3, x, y, label) => `<g class="hs" data-b="${id}"><circle cx="${x}" cy="${y}" r="36" class="cap ring"/><text x="${x}" y="${y + 52}" class="lbl">${label}</text></g><g class="hs" data-b="${l3}"><circle cx="${x}" cy="${y}" r="17" class="cap"/><text x="${x}" y="${y + 5}" class="gl sm">${l3.toUpperCase()}</text></g>`;
    return `<svg viewBox="0 0 640 372" class="pic-svg" role="img" aria-label="DualShock 4 controller">
      <text x="125" y="10" class="lbl">shoulder buttons (top)</text><text x="515" y="10" class="lbl">shoulder buttons (top)</text>
      ${shoulder('l2', 60, 16, 130, 28, 12, 'L2')}${shoulder('l1', 60, 48, 130, 22, 8, 'L1')}
      ${shoulder('r2', 450, 16, 130, 28, 12, 'R2')}${shoulder('r1', 450, 48, 130, 22, 8, 'R1')}
      <path class="body" d="M150 78H490C540 78 565 92 578 130L615 262C628 312 600 345 565 340C540 336 520 318 500 290L462 240H178L140 290C120 318 100 336 75 340C40 345 12 312 25 262L62 130C75 92 100 78 150 78Z"/>
      <g class="hs" data-b="touchpad"><rect x="232" y="84" width="176" height="90" rx="10" class="cap"/><text x="320" y="134" class="lbl">Touchpad</text></g>
      <g class="hs" data-b="share"><rect x="194" y="92" width="16" height="36" rx="8" class="cap"/><text x="202" y="146" class="lbl">Share</text></g>
      <g class="hs" data-b="options"><rect x="430" y="92" width="16" height="36" rx="8" class="cap"/><text x="438" y="146" class="lbl">Options</text></g>
      ${dpad('up', 127, 128, 26, 30, '▲')}${dpad('down', 127, 180, 26, 30, '▼')}${dpad('left', 95, 156, 30, 26, '◀')}${dpad('right', 155, 156, 30, 26, '▶')}
      <text x="140" y="228" class="lbl">D-pad</text>
      ${face('triangle', 500, 130, '△', '#3fd0a0')}${face('circle', 538, 168, '○', '#ff6b7a')}${face('cross', 500, 206, '✕', '#7ab0ff')}${face('square', 462, 168, '□', '#ef8fd0')}
      ${stick('leftStick', 'l3', 238, 238, 'left stick')}${stick('rightStick', 'r3', 402, 238, 'right stick')}
      <g class="hs dim" data-b="ps"><circle cx="320" cy="238" r="12" class="cap"/><text x="320" y="242" class="gl xs">PS</text></g>
    </svg>`;
  }
  // ---------- The keyboard and the mouse ----------
  const KB_ROWS = [
    [8, [['Escape', 'Esc', 8, 44], ...'1234567890'.split('').map((c, i) => ['Digit' + c, c, 64 + i * 44]), ['Minus', '−', 504], ['Equal', '+', 548]]],
    [52, [['Tab', 'Tab', 8, 60], ...'QWERTYUIOP'.split('').map((c, i) => ['Key' + c, c, 72 + i * 44])]],
    [96, [['CapsLock', 'Caps', 8, 70], ...'ASDFGHJKL'.split('').map((c, i) => ['Key' + c, c, 82 + i * 44]), ['Enter', 'Enter', 478, 74]]],
    [140, [['ShiftLeft', 'Shift', 8, 92], ...'ZXCVBNM'.split('').map((c, i) => ['Key' + c, c, 104 + i * 44])]],
    [184, [['ControlLeft', 'Ctrl', 8, 56], ['Space', 'Space', 112, 260]]],
    [96, [['Delete', 'Delete', 584, 72]]],
    [140, [['ArrowUp', '↑', 612]]],
    [184, [['ArrowLeft', '←', 568], ['ArrowDown', '↓', 612], ['ArrowRight', '→', 656]]]
  ];
  function keysSvg() {
    let s = '<svg viewBox="0 0 820 236" class="pic-svg" role="img" aria-label="Keyboard and mouse">';
    for (const [y, keys] of KB_ROWS) for (const [code, label, x, w = 40] of keys) {
      const used = !!data.KEYS[code];
      s += `<g class="hs${used ? '' : ' dim'}"${used ? ` data-k="${code}"` : ''}><rect x="${x}" y="${y}" width="${w}" height="40" rx="6" class="cap"/><text x="${x + w / 2}" y="${y + 25}" class="gl ${label.length > 2 ? 'xs' : 'sm'}">${esc(label)}</text></g>`;
    }
    // The mouse: left and right buttons, the wheel, and the body (moving it looks around).
    s += `<g class="hs" data-k="MouseMove"><rect x="730" y="40" width="80" height="150" rx="40" class="cap"/><text x="770" y="160" class="gl xs">move</text></g>
      <g class="hs" data-k="MouseLeft"><path d="M770 40C748 40 730 58 730 80V104H768V40Z" class="cap"/><text x="750" y="86" class="gl xs">L</text></g>
      <g class="hs" data-k="MouseRight"><path d="M772 40C794 40 810 58 810 80V104H772Z" class="cap"/><text x="791" y="86" class="gl xs">R</text></g>
      <g class="hs" data-k="Wheel"><rect x="763" y="56" width="14" height="30" rx="7" class="cap"/></g>
      <text x="770" y="214" class="lbl">mouse</text></svg>`;
    return s;
  }
  // ---------- What a button or key does ----------
  function infoHtml(tab, id) {
    const rows = uses => uses.map(([sit, text]) => `<dt>${esc(data.SITUATIONS[sit] || sit)}</dt><dd>${KN.html(text, tab)}</dd>`).join('');
    if (!id) return `<p class="small">${tab === 'pad' ? 'Click a button on the controller' : 'Click a key or the mouse'} to see what it does – or move the cursor onto the picture, press ${KN.html('✕', KN.device)} and choose with ${KN.html('D-pad', KN.device)} or ${KN.html('left stick', KN.device)} (${KN.html('○', KN.device)} back).</p>`;
    if (tab === 'pad') {
      const b = BTN[id], key = data.KEY_FOR[id];
      return `<h4><span class="pg">${esc(b.glyph)}</span>${b.name && !b.name.startsWith(b.glyph) && !b.glyph.startsWith('D-pad') ? ' ' + esc(b.name) : ''}${key ? ` <small>keyboard: ${KN.html(b.glyph, 'keys')}</small>` : ''}</h4><dl>${rows(b.uses)}</dl>`;
    }
    const k = data.KEYS[id], b = k.pad && BTN[k.pad], own = k.uses || [];
    const list = b && !(own.length && /Stick$/.test(k.pad)) ? [...own, ...b.uses.filter(u => !own.some(o => o[0] === u[0]))] : own;
    return `<h4><kbd class="kc">${esc(k.label)}</kbd>${b ? ` <small>does what ${esc(b.glyph)} does on the controller</small>` : ''}</h4><dl>${rows(list)}</dl>`;
  }
  // ---------- Mounting a block (start screen or pause menu) ----------
  function mount(host, opts = {}) {
    const B = {el: host, tab: null, sel: {pad: null, keys: null}};blocks.push(B);
    host.classList.add('ctl-block');
    host.innerHTML = `<div class="ctl-device" data-nav-row><span>I play with</span><button type="button" data-dev="auto">Automatic</button><button type="button" data-dev="pad">Controller</button><button type="button" data-dev="keys">Keyboard and mouse</button><small class="ctl-now"></small></div>
      <details class="ctl-pic" data-sec="picture"><summary tabindex="-1">Controls picture <small>– click a button to see what it does</small></summary>
        <div class="ctl-tabs" data-nav-row><button type="button" data-tab="pad">Controller</button><button type="button" data-tab="keys">Keyboard and mouse</button></div>
        <div class="ctl-svg" data-raw data-nav="picture"></div><div class="ctl-info" data-raw></div>
</details>
      <h3 class="ctl-head">How to play <small>– open a part to read it</small></h3><div class="guide">${data.GUIDE.map(sec => `<details data-sec="${sec.id}"><summary tabindex="-1">${esc(sec.title)}</summary><dl class="controls">${sec.items.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl></details>`).join('')}</div>`;
    for (const d of host.querySelectorAll('details[data-sec]')) {
      d.open = openSet.has(d.dataset.sec);
      d.addEventListener('toggle', () => {if (d.open) openSet.add(d.dataset.sec);else openSet.delete(d.dataset.sec);saveOpen();for (const o of blocks) for (const x of o.el.querySelectorAll(`details[data-sec="${d.dataset.sec}"]`)) if (x !== d && x.open !== d.open) x.open = d.open;});
    }
    host.querySelectorAll('[data-dev]').forEach(b => b.addEventListener('click', () => KN.choose(b.dataset.dev)));
    host.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {B.tab = b.dataset.tab;renderPic(B);}));
    host.querySelector('.ctl-svg').addEventListener('click', e => {const h = e.target.closest('.hs[data-b], .hs[data-k]');if (h) select(B, h.dataset.b || h.dataset.k);});
    renderDevice(B);renderPic(B);
    return B;
  }
  function renderDevice(B) {
    for (const b of B.el.querySelectorAll('[data-dev]')) b.classList.toggle('on', b.dataset.dev === KN.choice);
    B.el.querySelector('.ctl-now').textContent = KN.choice === 'auto' ? `now: ${KN.device === 'pad' ? 'controller' : 'keyboard and mouse'}` : '';
  }
  function renderPic(B) {
    const tab = B.tab || KN.device;
    for (const b of B.el.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    const box = B.el.querySelector('.ctl-svg');
    if (box.dataset.tab !== tab) {box.dataset.tab = tab;box.innerHTML = tab === 'pad' ? padSvg() : keysSvg();}
    const id = B.sel[tab];
    for (const h of box.querySelectorAll('.hs')) h.classList.toggle('sel', (h.dataset.b || h.dataset.k) === id);
    B.el.querySelector('.ctl-info').innerHTML = infoHtml(tab, id);
  }
  function select(B, id) {const tab = B.tab || KN.device;B.sel[tab] = id;renderPic(B);}
  KN.onChange(() => {for (const B of blocks) {renderDevice(B);renderPic(B);}});

  // ---------- The cursor: controller and arrow keys in a menu panel ----------
  const SEL = 'button, summary, input[type=checkbox], input[type=range], select, [data-nav]';
  function visibleItems(panel) {
    return [...panel.querySelectorAll(SEL)].filter(el => {
      if (el.offsetParent === null || el.disabled || el.closest('[hidden]')) return false;
      const closed = el.closest('details:not([open])');
      return !closed || (el.tagName === 'SUMMARY' && el.parentElement === closed);
    });
  }
  function nav(panel, opts = {}) {
    let cur = null, pic = null, rep = {dir: 0, t: 0};
    // A mouse click moves the cursor there; buttons lose the focus so Space does not press them a second time.
    panel.addEventListener('click', e => {
      const el = e.target.closest(SEL);if (el && panel.contains(el)) set(el, false);
      if (el && /^(BUTTON|SUMMARY)$/.test(el.tagName)) setTimeout(() => el.blur(), 0);
    });
    function set(el, scroll = true) {
      if (cur) cur.classList.remove('nav-cur');cur = el;
      if (el) {el.classList.add('nav-cur');if (scroll) el.scrollIntoView({block: 'nearest'});}
      if (!el || el.dataset.nav !== 'picture') leavePic();
    }
    function blockOf(el) {return blocks.find(b => b.el.contains(el));}
    function leavePic() {if (!pic) return;pic.box.classList.remove('choosing');pic = null;}
    function picMove(dx, dy) {
      const B = blockOf(pic.box), hs = [...pic.box.querySelectorAll('.hs[data-b]:not(.dim), .hs[data-k]')];if (!hs.length) return;
      const center = h => {const r = h.getBoundingClientRect();return {x: r.left + r.width / 2, y: r.top + r.height / 2};};
      const tab = B.tab || KN.device, now = hs.find(h => (h.dataset.b || h.dataset.k) === B.sel[tab]);
      if (!now) {select(B, hs[0].dataset.b || hs[0].dataset.k);return;}
      const c = center(now);let best = null, bestS = Infinity;
      for (const h of hs) {if (h === now) continue;const p = center(h), ax = p.x - c.x, ay = p.y - c.y, along = ax * dx + ay * dy, side = Math.abs(ax * dy - ay * dx);if (along <= 2) continue;const s = along + side * 2.2;if (s < bestS) {bestS = s;best = h;}}
      if (best) select(B, best.dataset.b || best.dataset.k);
    }
    function step(d) {
      const list = visibleItems(panel);if (!list.length) return;
      let i = list.indexOf(cur);
      if (i < 0) {// start at the first item that is on screen
        const top = panel.getBoundingClientRect().top;i = list.findIndex(el => el.getBoundingClientRect().bottom > top + 10);if (i < 0) i = 0;set(list[i]);return;
      }
      set(list[Math.max(0, Math.min(list.length - 1, i + d))]);
    }
    function side(d) {// ←→ on the cursor; false when it has no use for it
      if (!cur) return false;
      if (cur.type === 'range') {const min = +cur.min, max = +cur.max, s = (max - min) / 20;cur.value = Math.max(min, Math.min(max, +cur.value + d * s));cur.dispatchEvent(new Event('input', {bubbles: true}));return true;}
      if (cur.tagName === 'SELECT') {cur.selectedIndex = Math.max(0, Math.min(cur.options.length - 1, cur.selectedIndex + d));cur.dispatchEvent(new Event('change', {bubbles: true}));return true;}
      const row = cur.closest('[data-nav-row]');
      if (row) {const bs = [...row.querySelectorAll('button')], j = bs.indexOf(cur) + d;if (bs[j]) {set(bs[j]);bs[j].click();}return true;}
      return false;
    }
    function press() {
      if (!cur) return false;
      if (cur.dataset.nav === 'picture') {if (!pic) {pic = {box: cur};cur.classList.add('choosing');picMove(0, 0);}return true;}
      if (cur.tagName === 'SUMMARY') {// open or close it; an opened part is scrolled into view (as much of it as fits)
        const d = cur.parentElement;d.open = !d.open;
        if (d.open) {const r = d.getBoundingClientRect(), pr = panel.getBoundingClientRect();if (r.bottom > pr.bottom) panel.scrollTop += Math.min(r.bottom - pr.bottom + 12, r.top - pr.top - 8);}
        return true;
      }
      if (cur.type === 'range' || cur.tagName === 'SELECT') return true;
      cur.click();return true;
    }
    function input(inp, dt) {
      const used = new Set(), p = inp.pressed;
      if (!panel.offsetParent && panel.closest('[hidden]')) return used;
      if (cur && !cur.isConnected) set(null);
      // The left stick repeats like a held key; the D-pad and the arrow keys step once a press.
      const sy = inp.move.y, sx = inp.move.x;let dir = Math.abs(sy) > .55 ? (sy > 0 ? 2 : -2) : Math.abs(sx) > .6 ? (sx > 0 ? 1 : -1) : 0, fire = false;
      if (dir !== rep.dir) {rep.dir = dir;rep.t = .38;fire = !!dir;} else if (dir && (rep.t -= dt) <= 0) {rep.t = .12;fire = true;}
      let dy = p.has('up') ? -1 : p.has('down') ? 1 : 0, dx = p.has('left') ? -1 : p.has('right') ? 1 : 0;
      if (fire) {if (Math.abs(dir) === 2) dy = Math.sign(dir);else dx = dir;}
      if (pic) {
        if (dx || dy) picMove(dx, dy);
        if (p.has('circle')) leavePic();
        ['up', 'down', 'left', 'right', 'cross', 'circle', 'triangle', 'square'].forEach(n => {if (p.has(n)) used.add(n);});
        return used;
      }
      // opts.sound(what): 'move' when the cursor moved or a value changed, 'select' when ✕ did something (issue #324)
      const was = cur, snd = opts.sound || (() => {});
      if (dy) {step(dy);used.add(dy < 0 ? 'up' : 'down');if (cur !== was) snd('move');}
      if (dx && side(dx)) {used.add(dx < 0 ? 'left' : 'right');snd('move');}
      if (p.has('cross') && press()) {used.add('cross');snd('select');}
      if (inp.look.y) panel.scrollTop += inp.look.y * 900 * dt;
      return used;
    }
    function reset() {set(opts.first ? opts.first() : null, false);panel.scrollTop = 0;}
    return {input, reset, get cur() {return cur;}, get choosing() {return !!pic;}};
  }
  return {mount, nav, padSvg, keysSvg, infoHtml,
    pictureSelect(id, tab) {for (const B of blocks) {if (tab) B.tab = tab;select(B, id);}},
    guideOpen(id, on = true) {for (const B of blocks) for (const d of B.el.querySelectorAll(`details[data-sec="${id}"]`)) d.open = on;}};
});

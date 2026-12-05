/* Four real city places made playable (issue #254): the browser part that joins them, so game-main has one set of hooks.
 *   Oslo S's hall and the trains (game-trains.js), Ullevaal stadion and the penalty shoot-out (game-ullevaal.js), MUNCH's
 *   painting room and the Botanical garden (game-munch.js), Akershus festning and the ghost walk (game-akershus.js).
 *   The pure part (stations, lines, penalties, the walk's stops, the garden's trees, saves) is city-places.js (CityPlaces).
 *
 * GameCityPlaces.prepare(districts, {W, WT}) – before Surroundings.create (after the walk-in places and the flats): the hall is cut
 *   into Oslo S, MUNCH gets its door, Palmehuset's plain block goes, and the plain blocks the map has for Ullevaal stadion and
 *   Akershus slott are taken out of their west tiles (W.placeCuts: an empty outline, west-world.js then builds nothing for them).
 * GameCityPlaces.create({T, lib, world, audio, store}) -> {ctx (filled by game-main), poi(), prompt(player), input(dt, input),
 *   update(dt, camera), menu, busy, parts {trains, ullevaal, munch, akershus}, save(), test}
 * ctx (game-main): player, camera, notice(t, s), earn(kr, why), pay(kr) -> bool, money(), now() (ms), day() (0 night … 1 day),
 *   travel(x, s, yaw) (a teleport: the ground built first), play(minigame), solids {add, remove}, floors(key, list, on), waypoint(x, s),
 *   ticket {get until, set until} (Ruter's ticket, shared with the metro), phone {shoot(canvas, place), open(app)}, markBadge(id),
 *   avatars, treeKit, treeField, unlock(), lock(), season() (the look: {bare, autumn, spring}), snow().
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameCityPlaces = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const W_ = () => (typeof window === 'undefined' ? globalThis : window);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  const inRing = (x, s, r) => {let o = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const a = r[i], b = r[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) o = !o;}return o;};
  const ringArea = r => Math.abs(r.reduce((a, p, i) => {const q = r[(i + 1) % r.length];return a + p[0] * q[1] - q[0] * p[1];}, 0) / 2);

  // A west tile's building that another model replaces: its outline becomes empty (west-world.js skips outlines under 3 points).
  function westCut(west, x, s, minArea) {
    if (!west || !west.W || !west.WT) return null;
    const {W, WT} = west, k = WT.index(W).at(x, s);if (k < 0) return null;
    const d = WT.decode(W, W.tiles[k]), i = d.buildings.findIndex(b => inRing(x, s, b.ring) && ringArea(b.ring) >= minArea);if (i < 0) return null;
    W.placeCuts = W.placeCuts || {};(W.placeCuts[k] = W.placeCuts[k] || []).push({i, ring: [], P0: null, P1: null, fillY: null, gone: true});
    return {k, i, ring: d.buildings[i].ring, h: d.buildings[i].h};
  }
  const PREP = {};
  function prepare(districts, west) {
    const W = W_();
    PREP.trains = W.GameTrains ? W.GameTrains.prepare(districts) : null;
    PREP.munch = W.GameMunch ? W.GameMunch.prepare(districts) : null;
    const CP = W.CityPlaces;
    if (CP) {
      PREP.stadium = westCut(west, CP.STADIUM.c[0], CP.STADIUM.c[1], 20000);// Ullevaal stadion: one 6 m block over the pitch
      PREP.castle = westCut(west, -2262, 3300, 2000);// Akershus slott: one 6 m block over the castle and its yard
    }
    return PREP;
  }

  function create(o) {
    const {T, lib, world} = o, W = W_(), CP = W.CityPlaces;
    if (!CP || !world || !world.geoNear) return null;
    const audio = o.audio || {sfx() {}}, store = o.store || null, ctx = {};
    let save = CP.readSave(store);const persist = () => CP.writeSave(store, save);
    const doc = typeof document !== 'undefined' ? document : null;
    const sfx = (n, x) => {try {if (audio && audio.sfx) audio.sfx(n, x);} catch (e) {/* no sound */}};
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    const yAt = (x, s) => world.yLocal(x, s);
    const mk = (p, noSnow = true) => {const m = new T.MeshStandardMaterial(p);if (noSnow) m.userData.noSnow = true;return m;};
    const canvasTex = (w, h, draw, repeat) => {
      if (!doc) return null;const c = doc.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;if (repeat) {t.wrapS = t.wrapT = T.RepeatWrapping;}return t;
    };
    const me = () => {const p = ctx.player;return p ? toL(p.x, p.z) : {x: 1e9, s: 1e9};};
    // Free a group: its geometries and its own materials / textures (shared ones are listed in keep).
    const freeGroup = (g, keep) => {
      if (!g) return;if (g.parent) g.parent.remove(g);
      g.traverse(m => {
        if (m.geometry && !(keep && keep.has(m.geometry))) m.geometry.dispose();
        for (const mat of [].concat(m.material || [])) if (!(keep && keep.has(mat))) {for (const k of ['map', 'emissiveMap', 'alphaMap']) if (mat[k] && !(keep && keep.has(mat[k]))) mat[k].dispose();mat.dispose();}
      });
    };

    // ---------------- The shared menu (the arsenal's look: ↑↓ choose, ✕ pick, ○ close) ----------------
    const menuEl = doc ? Object.assign(doc.createElement('div'), {id: 'cpMenu', hidden: true}) : null;
    const hudEl = doc ? Object.assign(doc.createElement('div'), {id: 'cpHud', hidden: true}) : null;
    const fadeEl = doc ? Object.assign(doc.createElement('div'), {id: 'cpFade'}) : null;
    if (doc) {
      const css = doc.createElement('style');
      css.textContent = '#cpMenu{position:absolute;inset:0;display:grid;place-items:center;background:rgba(8,10,13,.55);color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif;z-index:6}#cpMenu[hidden],#cpHud[hidden]{display:none}'
        + '#cpMenu small.dim{opacity:.7}#cpMenu .tag{display:inline-block;min-width:34px;padding:1px 5px;margin-right:6px;border-radius:4px;font-weight:800;font-size:12px;text-align:center;color:#fff}'
        + '#cpHud{position:absolute;right:18px;top:120px;width:min(360px,calc(100% - 36px));display:grid;gap:4px;padding:10px 14px;border-radius:10px;background:var(--card,rgba(18,22,28,.84));color:#fff;pointer-events:none;font-size:14px;font-family:system-ui,Segoe UI,Arial,sans-serif;z-index:3}'
        + '#cpHud b{font-size:15px}#cpHud small{opacity:.8}#cpHud .big{font-size:22px;font-weight:800}#cpHud .meter{display:block;height:9px;border-radius:5px;background:rgba(255,255,255,.18);overflow:hidden;position:relative}'
        + '#cpHud .meter u{position:absolute;left:0;top:0;bottom:0;background:#ffd27a}#cpHud .meter i{position:absolute;top:0;bottom:0;background:rgba(126,231,135,.45)}#cpHud .ghost{color:#cfe3ff;font-style:italic}'
        + '#cpFade{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .45s;z-index:7}#cpFade.on{opacity:1}';
      doc.head.appendChild(css);
    }
    const mountUi = view => {for (const el of [menuEl, hudEl, fadeEl]) if (el && !el.parentNode) (view || doc.body).append(el);};
    let hudHtml = '';
    const hud = h => {if (!hudEl) return;h = h || '';if (h === hudHtml) return;hudHtml = h;hudEl.innerHTML = h;hudEl.hidden = !h;};
    const fade = on => {if (fadeEl) fadeEl.classList.toggle('on', !!on);};
    const menu = {open: false, sel: 0, stick: false, items: [], spec: null,
      show(spec) {this.spec = spec;this.items = spec.items;this.sel = Math.max(0, this.items.findIndex(i => !i.off));this.open = true;if (menuEl) menuEl.hidden = false;this.render();sfx('click', {gain: .4});if (ctx.unlock) ctx.unlock();},
      close() {if (!this.open) return;this.open = false;if (menuEl) menuEl.hidden = true;if (this.spec && this.spec.onClose) this.spec.onClose();if (ctx.lock) ctx.lock();},
      render() {
        if (!menuEl || !this.spec) return;const it = this.items[this.sel] || {};
        const list = this.items.map((x, i) => `<li class="${i === this.sel ? 'sel' : ''}" data-i="${i}">${x.tag ? `<span class="tag" data-raw style="background:${x.colour || '#555'}">${esc(x.tag)}</span>` : ''}${esc(x.text)}${x.sub ? `<br><small class="dim">${esc(x.sub)}</small>` : ''}</li>`).join('');
        const card = this.spec.card ? this.spec.card(it) : (it.card || '');
        menuEl.innerHTML = `<div class="ar-m"><header>${esc(this.spec.title)}</header><div class="ar-mb"><ul>${list}</ul><section>${card}</section></div><footer>${esc(this.spec.footer || '↑↓ choose · ✕ / Space pick · ○ / C close')}</footer></div>`;
        menuEl.querySelectorAll('li').forEach(li => li.onclick = () => {this.sel = +li.dataset.i;this.pick();});
      },
      pick() {const it = this.items[this.sel];if (!it || it.off) {sfx('locked');return;}const keep = it.keep;if (!keep) this.close();if (it.act) it.act();if (keep) this.render();},
      input(input) {
        const p = input.pressed, y = input.move.y, n = this.items.length;let step = 0;
        if (p.has('up') || (y < -.5 && !this.stick)) step = -1;if (p.has('down') || (y > .5 && !this.stick)) step = 1;this.stick = Math.abs(y) > .5;if (input.mouse && input.mouse.wheel) step = Math.sign(input.mouse.wheel);
        if (step && n) {this.sel = (this.sel + step + n) % n;this.render();sfx('click', {gain: .2});}
        if (p.has('cross') || p.has('enter')) this.pick();else if (p.has('circle') || p.has('options') || p.has('square')) this.close();
        input.move.x = input.move.y = 0;input.look.x = input.look.y = 0;if (input.mouse) input.mouse.dx = input.mouse.dy = 0;input.r2 = input.l2 = 0;
        for (const k of ['cross', 'square', 'circle', 'triangle', 'up', 'down', 'left', 'right', 'reload', 'options', 'l3', 'touchpad', 'phone', 'enter']) p.delete(k);
      }};

    const K = {T, lib, world, audio, CP, ctx, store, PREP, sfx, toW, toL, yAt, mk, canvasTex, me, freeGroup, esc, menu, hud, fade, inRing,
      get save() {return save;}, persist, root: world.geoNear, doc};
    const parts = {};
    for (const [id, mod] of [['trains', W.GameTrains], ['ullevaal', W.GameUllevaal], ['munch', W.GameMunch], ['akershus', W.GameAkershus]]) {
      if (!mod) continue;try {parts[id] = mod.create(K);} catch (e) {console.error(`city places: ${id}`, e);}
    }
    const list = Object.values(parts).filter(Boolean);
    // Job boards (oddjobs.js): one entry each that sets a waypoint (as the lobby games do).
    {const OJ = W.OddJobs;if (OJ && OJ.OLD && OJ.BOARDS && !OJ.OLD.citytrains) {
      const go = (x, s, line) => () => {if (ctx.waypoint) ctx.waypoint(x, s);if (ctx.notice) ctx.notice(line, 5);};
      OJ.OLD.citytrains = {id: 'citytrains', icon: '🚆', name: 'Fast travel by train', where: 'Oslo S (Østbanehallen)', pay: 'a ticket: 46 kr, Flytoget 110 – 230 kr', hint: '✕ sets a waypoint to the station hall.',
        text: 'Walk into Oslo S, buy a ticket at a machine and take a local train or Flytoget to Nationaltheatret, Skøyen, Lysaker, Stabekk, Høvik, Bryn, Alna, Nyland, Grefsen or Kjelsås – or the airport.', go: go(-1446, 2840, '🚆 The waypoint shows the doors of Oslo S on Jernbanetorget.')};
      OJ.OLD.penalties = {id: 'penalties', icon: '⚽', name: 'Penalty shoot-out at Ullevaal', where: 'Ullevaal stadion', pay: '150 kr for a win', hint: '✕ sets a waypoint to the stadium gate.',
        text: 'Five penalties against the keeper, then you in goal for five. The keeper learns your favourite corner. Match day at the weekend: a full stadium.', go: go(CP.STADIUM.gate ? CP.STADIUM.gate[0] : -2290, CP.STADIUM.gate ? CP.STADIUM.gate[1] : -1340, '⚽ The waypoint shows the gate of Ullevaal stadion.')};
      OJ.OLD.ghostwalk = {id: 'ghostwalk', icon: '🏮', name: 'Ghost walk at Akershus', where: 'Akershus festning', pay: '75 kr and a badge', hint: '✕ sets a waypoint to the lantern at the gate.',
        text: 'Take a lantern and walk seven stops round the old fortress: the ghost walk with its ghost stories at any time (by day night falls for your walk), or the history walk by daylight.', go: go(CP.GHOST.start[0], CP.GHOST.start[1], '🏮 The waypoint shows the lantern at the fortress gate.')};
      OJ.OLD.munchpaint = {id: 'munchpaint', icon: '🎨', name: 'Paint your own Scream at MUNCH', where: 'MUNCH, Bjørvika', pay: 'a picture to share', hint: '✕ sets a waypoint to MUNCH\'s door.',
        text: 'Walk into MUNCH and paint your own version of a figure on a bridge, save it to your phone and share it with your friends.', go: go(-1178, 3372, '🎨 The waypoint shows the door of MUNCH.')};
      for (const [b, ids] of Object.entries({home: ['citytrains', 'ghostwalk'], youngstorget: ['munchpaint', 'ghostwalk', 'citytrains'], carlberner: ['citytrains'], majorstuen: ['penalties', 'citytrains'], nydalen: ['penalties'], storo: ['penalties'], sofienberg: ['munchpaint'], schous: ['munchpaint'], bekkestua: ['citytrains']})) {const B = OJ.BOARDS[b];if (B && Array.isArray(B.jobs)) for (const id of ids) if (!B.jobs.includes(id)) B.jobs.push(id);}
    }}
    let legendDone = false;
    const legend = () => {
      if (legendDone || !doc) return;const box = doc.querySelector('.map-legend');if (!box) return;legendDone = true;
      const s = doc.createElement('span');s.className = 'cityplaces-legend';
      s.innerHTML = '<i class="lg" style="background:#c62828"></i>City places: 🚆 Oslo S trains and Flytoget · ⚽ Ullevaal penalties · 🏮 Akershus ghost walk · 🎨 MUNCH painting · 🌿 Botanical garden trees';
      box.insertBefore(s, box.querySelector('small'));
    };
    function poi() {legend();return list.flatMap(p => p.poi ? p.poi() : []);}
    function prompt(pl) {
      if (!pl || (pl.mode !== 'foot')) return null;
      for (const p of list) {const r = p.prompt ? p.prompt(pl) : null;if (r) return r;}
      return null;
    }
    function input(dt, inp) {if (menu.open) {menu.input(inp);return true;}for (const p of list) if (p.input && p.input(dt, inp)) return true;return false;}
    let tick = 0;
    function update(dt, camera) {
      tick += dt;const L = me();
      for (const p of list) if (p.update) {try {p.update(dt, camera, L);} catch (e) {if (!p.failed) {p.failed = true;console.error('city places update', e);}}}
    }
    return {ctx, mountUi, poi, prompt, input, update, menu, parts, get busy() {return menu.open || list.some(p => p.busy);}, get save() {return save;},
      test: {K, PREP, reload: () => {save = CP.readSave(store);}, parts}};
  }
  return {prepare, create, westCut, PREP};
});

/* Geocaching (issue #263, idea 20): small boxes hidden all over the map (caches-data.js, rules in geocache.js).
 *   - The phone's Geocaching app lists the nearest caches you have not found: name, difficulty, distance, the hint; ✕ on one sets it
 *     as your target and the waypoint to its search circle. Near the target a warm / cold meter shows how close you are to the box
 *     (a line at the top of the screen, and the first row of the app).
 *   - The box (an olive ammo can, at the foot of a tree, against a wall or under a little pile of stones) is built only within
 *     60 m of you and dropped beyond 90 m: one mesh of a shared geometry (one draw call).
 *   - □ at the box opens it: the log book (your name and the date once you sign it, and who in your lobby has found it: their
 *     st.sl.cf, nothing on the server); ✕ signs it, some boxes hold a small prize (kroner). Badges at 1, 10 and all caches.
 *   - The big map shows each cache's search circle (📦, brown; green once found) with a legend line.
 * Saved: haarklous-caches-v1 (Geocache.load / merge; in game-progress.js KEYS).
 * GameCaches.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, phoneItems, phoneTitle, hud, test}
 *   ctx: {T, world, audio, notice, earn, markBadge, menu, player, store, peers(), myName(), waypoint(x, s), root}
 * GameCaches.bake(T, parts) -> one BufferGeometry with vertex colours from [{geo, color, m (Matrix4)}] (also used by the paraglider).
 */
(function (root, factory) {
  root.GameCaches = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const BUILD = 60, FREE = 90, OPEN = 1.7, HUNT = 220;
  // Several small geometries in one (non-indexed, positions + normals + colours); the inputs are disposed.
  function bake(T, parts) {
    let n = 0;const gs = parts.map(p => {const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone());if (p.m) g.applyMatrix4(p.m);p.geo.dispose();n += g.attributes.position.count;return {g, c: new T.Color(p.color)};});
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);let o = 0;
    for (const {g, c} of gs) {
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++, o++) {pos[o * 3] = P.getX(i);pos[o * 3 + 1] = P.getY(i);pos[o * 3 + 2] = P.getZ(i);if (N) {nor[o * 3] = N.getX(i);nor[o * 3 + 1] = N.getY(i);nor[o * 3 + 2] = N.getZ(i);}col[o * 3] = c.r;col[o * 3 + 1] = c.g;col[o * 3 + 2] = c.b;}
      g.dispose();
    }
    const out = new T.BufferGeometry();out.setAttribute('position', new T.BufferAttribute(pos, 3));out.setAttribute('normal', new T.BufferAttribute(nor, 3));out.setAttribute('color', new T.BufferAttribute(col, 3));
    out.computeBoundingSphere();return out;
  }
  function create(ctx) {
    const G = root.Geocache, data = root.CACHES;if (!G || !data) return null;
    const {T, world} = ctx, geo = world.geoNear, list = G.decode(data), zones = list.map(G.zone);
    const store = ctx.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    let save = G.load(store && store.getItem(G.KEY));
    const persist = () => {try {if (store) store.setItem(G.KEY, JSON.stringify(save));} catch (e) {/* private mode */}};
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    // ---------- The box: three shared geometries (by a tree / against a wall / under stones), one material ----------
    let kit = null;
    function boxKit() {
      if (kit) return kit;
      const M = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
      const can = (lean) => [
        {geo: new T.BoxGeometry(.3, .17, .15), color: 0x556b2f, m: M(0, .085, 0, lean, 0, 0)},
        {geo: new T.BoxGeometry(.31, .03, .16), color: 0x4a5d28, m: M(0, .18, 0, lean, 0, 0)},
        {geo: new T.BoxGeometry(.1, .02, .03), color: 0x2b2b2b, m: M(0, .2, 0, lean, 0, 0)},
        {geo: new T.PlaneGeometry(.12, .07), color: 0xf2ead2, m: M(0, .1, .0755, lean, 0, 0)}
      ];
      const stones = [];for (let i = 0; i < 6; i++) {const a = i * 1.2, r = .14 + (i % 3) * .05;stones.push({geo: new T.DodecahedronGeometry(.09 + (i % 2) * .04, 0), color: [0x8d8a83, 0x7a776f, 0x9b978e][i % 3], m: M(Math.cos(a) * r, .05 + (i % 2) * .09, Math.sin(a) * r * .7, i, i * .7, 0, 1, .7, 1)});}
      kit = {mat: new T.MeshStandardMaterial({vertexColors: true, roughness: .85}), geos: [bake(T, can(0)), bake(T, can(-.12)), bake(T, [...can(0), ...stones])]};
      return kit;
    }
    const built = new Map();// cache index -> mesh
    function build(c) {
      const K = boxKit(), m = new T.Mesh(K.geos[c.kind] || K.geos[0], K.mat);
      // the box faces away from the tree / the wall; against a wall it stands 0.1 m out
      m.position.set(c.x, ground(c.x, c.s) + .01, c.s);m.rotation.y = c.yaw;m.castShadow = false;m.receiveShadow = true;m.name = 'Geocache ' + c.id;
      geo.add(m);m.updateMatrixWorld(true);built.set(c.i, m);
    }
    function drop(i) {const m = built.get(i);if (!m) return;m.removeFromParent();built.delete(i);}
    // ---------- Where you are ----------
    const here = () => {const p = ctx.player;return world.toLocal(p.x, p.z);};
    let target = -1, checkT = 0, hudEl = null, hudSig = '';
    function update(dt) {
      if ((checkT -= dt) > 0) return;checkT = .5;
      const l = here();
      for (const c of list) {const d = Math.hypot(c.x - l.x, c.s - l.s);if (d < BUILD && !built.has(c.i)) build(c);else if (d > FREE && built.has(c.i)) drop(c.i);}
      renderHud(l);
    }
    // The line at the top of the screen while you hunt a cache (within 220 m of its circle).
    function renderHud(l) {
      if (!hudEl && typeof document !== 'undefined' && ctx.root) {
        hudEl = document.createElement('div');hudEl.id = 'cacheHud';hudEl.hidden = true;ctx.root.append(hudEl);
        const css = document.createElement('style');css.textContent = '#cacheHud{position:absolute;left:50%;top:44px;transform:translateX(-50%);padding:5px 12px;border-radius:9px;background:var(--card,rgba(18,22,28,.84));color:#fff;font:13px system-ui,Segoe UI,Arial,sans-serif;pointer-events:none;display:flex;gap:8px;align-items:center;z-index:3;white-space:nowrap}#cacheHud[hidden]{display:none}#cacheHud i{display:inline-block;width:90px;height:7px;border-radius:4px;background:#ffffff22;overflow:hidden}#cacheHud i u{display:block;height:100%}.hp-camera #cacheHud{visibility:hidden}';document.head.append(css);
      }
      if (!hudEl) return;
      const h = hud(l), sig = h ? h.text + h.k + h.colour : '';if (sig === hudSig) return;hudSig = sig;
      hudEl.hidden = !h;if (h) hudEl.innerHTML = `📦 ${esc(h.name)} <i><u style="width:${Math.round(h.k * 100)}%;background:${h.colour}"></u></i> <b style="color:${h.colour}">${h.word}</b> <small>${h.text}</small>`;
    }
    const esc = t => String(t).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
    function hud(l = here()) {
      const c = list[target];if (!c || save.f[c.id]) return null;const z = zones[c.i], dz = Math.hypot(z.x - l.x, z.s - l.s);if (dz > HUNT + z.r) return null;
      const w = G.warmth(Math.hypot(c.x - l.x, c.s - l.s));return {name: c.name, word: w.word, colour: w.colour, k: w.k, level: w.level, text: dz > z.r ? `${Math.round(dz - z.r)} m to the circle` : 'in the circle: look round'};
    }
    // ---------- Opening a box ----------
    function nearBox() {
      const p = ctx.player;if (p.mode !== 'foot') return null;const l = here();let best = null, bd = OPEN;
      for (const i of built.keys()) {const c = list[i], d = Math.hypot(c.x - l.x, c.s - l.s);if (d < bd && Math.abs(ground(c.x, c.s) - p.feet) < 2.5) {bd = d;best = c;}}
      return best;
    }
    function prompt() {const c = nearBox();if (!c) return null;return {text: `📦 A geocache! ${c.name} · □ Open it`, act: () => openLog(c)};}
    function openLog(c) {
      if (ctx.audio) ctx.audio.sfx('click');
      const others = () => G.finders(c.i, ctx.peers ? ctx.peers() : [], list.length);
      const note = () => {
        const mine = save.f[c.id], o = others();
        return `${['At the foot of a tree', 'Against a wall', 'Under a pile of stones'][c.kind]} · difficulty ${'★'.repeat(c.D)}${'☆'.repeat(5 - c.D)} · ${c.prize ? (mine ? 'the prize is taken' : `a small prize inside (${c.prize} kr)`) : 'no prize, just the log'}<br>`
          + `📓 The log: ${mine ? `<b>${esc(ctx.myName ? ctx.myName() : 'You')}</b> · ${G.dateText(mine)}` : 'not signed by you yet'}${o.length ? `<br>Also found by (your lobby): ${o.map(esc).join(', ')}` : ''}`;
      };
      const items = () => save.f[c.id] ? [{label: '✔ Close the box and put it back', act: () => {}}] : [{label: '✍️ Sign the log', sub: 'Your name and today’s date', act: () => signIt(c)}, {label: 'Close the box', act: () => {}}];
      ctx.menu.show({title: () => `📦 ${c.name}`, note, items});
    }
    function signIt(c) {
      const r = G.sign(save, c, Date.now());if (!r.ok) return;persist();
      const n = G.count(save);if (target === c.i) target = -1;
      if (r.kr && ctx.earn) ctx.earn(r.kr, `A prize in the geocache at ${c.name}`);
      if (ctx.audio) ctx.audio.sfx('coin');
      ctx.notice(`📦 You signed the log at ${c.name}! ${n} of ${list.length} caches found.${r.kr ? ` Inside: ${r.kr} kr.` : ''}`, 6);
      for (const b of G.badges(save, list.length)) if (ctx.markBadge) ctx.markBadge(b);
    }
    // ---------- The phone app ----------
    function setTarget(c) {
      target = c.i;const z = zones[c.i];if (ctx.waypoint) ctx.waypoint(z.x, z.s);
      ctx.notice(`📦 Target: ${c.name} (difficulty ${c.D}). The waypoint shows its search circle; the box is somewhere inside it. Hint: ${c.hint}`, 8);
    }
    function phoneItems() {
      const l = here(), items = [], h = hud(l), dist = d => d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`;
      if (h) items.push({text: `<b style="color:${h.colour}">${h.word}</b> · ${esc(h.name)}`, sub: h.text, keep: true, act: () => {}});
      else if (list[target] && !save.f[list[target].id]) {const c = list[target], z = zones[c.i];items.push({text: `🎯 ${esc(c.name)}`, sub: `${dist(Math.hypot(z.x - l.x, z.s - l.s))} · ✕ the waypoint again`, act: () => setTarget(c)});}
      for (const e of G.nearest(list, l.x, l.s, save, 10)) items.push({text: `📦 ${esc(e.c.name)} · ${dist(e.d)}`, sub: `${'★'.repeat(e.c.D)}${e.c.prize ? ' · a prize inside' : ''} · ${esc(e.c.hint)}`, act: () => setTarget(e.c)});
      if (!items.length) items.push({text: 'You have found every cache! 🏆', off: true, act: () => {}});
      items.push({text: 'Close', act: () => {}});
      return items;
    }
    const phoneTitle = () => `📦 Geocaching · ${G.count(save)} of ${list.length} found`;
    // ---------- The map ----------
    function poi() {
      legend();
      return list.map(c => {
        const z = zones[c.i], got = !!save.f[c.id];
        return {x: z.x, s: z.s, color: got ? '#43a047' : '#8d6e63', label: c.name, zoomLabel: 4, glyph: '📦', info: [`Geocache: ${c.name}${got ? ' · found ✔' : ''}`, `Difficulty ${c.D} of 5 · the box is within ${z.r} m of here`, c.hint]};
      });
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.cache-legend')) return;
      const s = document.createElement('span');s.className = 'cache-legend';s.innerHTML = '<i class="lg" style="background:#8d6e63"></i>Geocaches (📦): a hidden box near each; the phone’s Geocaching app has the hints (green: found)';box.insertBefore(s, box.querySelector('small'));
    }
    // ---------- Online: what you have found (for the logs of the others) ----------
    const localState = () => {const cf = G.netPack(save, list);return cf ? {cf} : null;};
    return {prompt, update, localState, afterPose() {}, onDrop() {}, poi, phoneItems, phoneTitle, hud, get save() {return save;},
      test: {list, zones, built, openLog, signIt, setTarget, get target() {return target;}, reset() {save = G.fresh();persist();}, nearBox}};
  }
  return {create, bake};
});

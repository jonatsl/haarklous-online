/* MUNCH's painting room and the Botanical garden at Tøyen (issue #254, idea 13).
 * MUNCH: a door in the glass base on the north-east side (game-landmarks.js cuts the passage, l.door), a small white room inside
 * with an easel. □ at the easel: paint your own picture over a faint outline of our own simple drawing (a figure on a bridge
 * under a swirling sky: not a copy of any painting). The left stick or the mouse moves the brush, R2 / the left button paints,
 * D-pad ←→ colour, ↑↓ brush, △ undo, □ clear, ✕ save (to the phone's Pictures, from where you can share it), ○ leave.
 * The last picture you saved stands on the easel (a small copy in localStorage 'haarklous-munch-painting-v1').
 * The Botanical garden: Palmehuset (OSM way 33208853) is a glass house you can walk into, with palms; eight named trees stand
 * along the paths with a sign each: walk up to them to find them all (a badge and 100 kr). Flower beds in the warm months.
 * Built near, freed far.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameMunch = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const W_ = () => (typeof window === 'undefined' ? globalThis : window);
  const DOOR = [-1178.5, 3376.3], ROOM = {a: 7, b0: .6, b1: 10.6, door: 1.3}, PICTURE = 'haarklous-munch-painting-v1';
  const PALM = 'w33208853', GARDEN_C = [-380, 2040];
  const pairs = r => {if (!r.length || Array.isArray(r[0])) return r.map(p => [p[0], p[1]]);const o = [];for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]);return o;};

  function prepare(districts) {
    const out = {munch: null, palm: null};
    for (const d of districts || []) {
      // Palmehuset: the plain shed goes (its glass house is built here)
      const pb = d.buildings.find(b => b.id === PALM);if (pb) {out.palm = {ring: pb.ring.map(p => [p[0], p[1]]), d};d.buildings = d.buildings.filter(b => b.id !== PALM);}
      const l = (d.landmarks || []).find(x => x.kind === 'munch');if (!l || l.door) continue;
      const ring = pairs(l.ring);let best = -1, bd = 1e9;
      for (let i = 0; i < ring.length; i++) {const a = ring[i], b = ring[(i + 1) % ring.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dd = Math.hypot(m[0] - DOOR[0], m[1] - DOOR[1]);if (dd < bd) {bd = dd;best = i;}}
      if (best < 0 || bd > 8) continue;
      const A = ring[best], B = ring[(best + 1) % ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cs = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      let n = [-u[1], u[0]];if ((cx - M[0]) * n[0] + (cs - M[1]) * n[1] < 0) n = [-n[0], -n[1]];
      const at = (a, b) => [M[0] + u[0] * a + n[0] * b, M[1] + u[1] * a + n[1] * b];
      const P0 = at(-ROOM.door, 0), P1 = at(ROOM.door, 0), Q0 = at(-ROOM.door, ROOM.b0), Q1 = at(ROOM.door, ROOM.b0);
      const shell = [...ring.slice(0, best + 1), P0, Q0, Q1, P1, ...ring.slice(best + 1)];
      const District = W_().District;let floorRel = null;
      if (District) {floorRel = District.height(d, M[0] - n[0] * 1.5, M[1] - n[1] * 1.5) + .05;District.flatten(d, [at(-ROOM.a - .3, ROOM.b0 - .2), at(ROOM.a + .3, ROOM.b0 - .2), at(ROOM.a + .3, ROOM.b1 + .3), at(-ROOM.a - .3, ROOM.b1 + .3)], floorRel - .25, 3);}
      l.door = {ring: shell, E0: P0, E1: P1, n, top: null, room: [at(-ROOM.a, ROOM.b0), at(ROOM.a, ROOM.b0), at(ROOM.a, ROOM.b1), at(-ROOM.a, ROOM.b1)]};
      out.munch = {l, d, u, n, M, at, floorRel};
    }
    return out;
  }

  function create(K) {
    const {T, lib, CP, ctx, mk, canvasTex, toW, yAt, sfx, hud, esc, freeGroup, doc} = K, PR = K.PREP.munch || {};
    const store = K.store, nowMs = () => (ctx.now ? ctx.now() : Date.now());
    const box = (p, w, h, d, mat, x, y, z) => {const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);m.position.set(x, y, z);m.castShadow = m.receiveShadow = true;p.add(m);return m;};
    // the group's +z must point along n (into the building); its +x is then u or -u (the room is mirror-symmetric)
    const frameGroup = (at, n, y) => {const g = new T.Group(), o = at(0, 0);g.position.set(o[0], y, o[1]);g.rotation.y = Math.atan2(n[0], n[1]);K.root.add(g);return g;};

    // ================= MUNCH: the painting room =================
    const R = PR.munch;let room = null;
    const lastPicture = () => {try {return store && store.getItem(PICTURE);} catch (e) {return null;}};
    function drawCanvasArt(g, w, h, seed) {
      // our own abstract colour studies for the walls (swirls and bands, nothing copied)
      let k = seed;const r = () => {k = (k * 16807) % 2147483647;return k / 2147483647;};
      const pal = [['#f08a24', '#d9381e', '#1f3b73', '#f4c430'], ['#2f6b3a', '#7fb3d5', '#f4efe4', '#6b4a2b'], ['#e86f9a', '#3d7cc9', '#f4c430', '#1a1a1a']][seed % 3];
      g.fillStyle = pal[0];g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {g.strokeStyle = pal[1 + (i % 3)];g.lineWidth = 6 + r() * 14;g.globalAlpha = .7;g.beginPath();const y = r() * h;g.moveTo(-10, y);g.bezierCurveTo(w * .3, y + (r() - .5) * h * .5, w * .7, y + (r() - .5) * h * .5, w + 10, y + (r() - .5) * 60);g.stroke();}
      g.globalAlpha = 1;
    }
    function buildRoom() {
      if (!R) return;const fy = R.floorRel !== null && R.floorRel !== undefined ? K.world.ground + R.floorRel : yAt(...R.at(0, -1.5)) + .05;
      const baseTop = yAt(R.l.c[0], R.l.c[1]) + 4.5, H = Math.max(2.8, baseTop - .18 - fy), g = frameGroup(R.at, R.n, fy), st = new T.Group();g.add(st);
      const a = ROOM.a, b0 = ROOM.b0, b1 = ROOM.b1, e = .1;
      const wood = canvasTex(256, 256, (c, w, h) => {c.fillStyle = '#c69c6d';c.fillRect(0, 0, w, h);for (let i = 0; i < 16; i++) {c.fillStyle = i % 2 ? 'rgba(90,60,30,.12)' : 'rgba(255,240,220,.08)';c.fillRect(0, i * 16, w, 15);}c.fillStyle = 'rgba(60,40,20,.3)';for (let i = 0; i < 16; i++) c.fillRect(((i * 97) % w), i * 16, 2, 16);}, true);
      wood.repeat.set(2 * a / 4, (b1 - b0) / 4);
      const M = {floor: mk({map: wood, roughness: .5, emissive: 0x2a1a0c, emissiveIntensity: .35}), wall: mk({color: 0xf4f2ee, roughness: .9, emissive: 0x77756f, emissiveIntensity: .5}), ceil: mk({color: 0xfafafa, emissive: 0x9a9894, emissiveIntensity: .6}),
        dark: mk({color: 0x2a2c30, roughness: .5}), light: mk({color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.1}), red: mk({color: 0xe4002b, emissive: 0x550010, emissiveIntensity: .6, roughness: .5}), easel: mk({color: 0x8a5a33, roughness: .6, emissive: 0x1c0f05, emissiveIntensity: .3})};
      box(st, 2 * a, .14, b1 - b0 + .6, M.floor, 0, -.07, (b0 + b1) / 2 - .3);
      box(st, 2 * a, .15, b1 - b0, M.ceil, 0, H + .075, (b0 + b1) / 2);
      for (const s of [-1, 1]) box(st, .14, H, b1 - b0, M.wall, s * (a - e), H / 2, (b0 + b1) / 2);
      box(st, 2 * a, H, .14, M.wall, 0, H / 2, b1 - e);
      const dw = ROOM.door + .15;for (const s of [-1, 1]) box(st, a - dw, H, .14, M.wall, s * (dw + (a - dw) / 2), H / 2, b0 + .12);
      box(st, 2 * dw, H - 2.7, .14, M.wall, 0, 2.7 + (H - 2.7) / 2, b0 + .12);
      for (const z of [b0 + 2.5, (b0 + b1) / 2, b1 - 2.5]) box(st, 2 * a - 2, .04, .3, M.light, 0, H - .01, z);
      // the sign, our own pictures on the walls, a bench
      const sign = canvasTex(512, 128, (c, w, h) => {c.fillStyle = '#f4f2ee';c.fillRect(0, 0, w, h);c.fillStyle = '#e4002b';c.font = 'bold 64px Arial, Helvetica, sans-serif';c.textAlign = 'center';c.fillText('MUNCH', w / 2, 66);c.fillStyle = '#333';c.font = '26px Segoe UI, Arial, sans-serif';c.fillText('Paint your own · Mal ditt eget bilde', w / 2, 108);});
      const signM = mk({map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: .25});const sm = new T.Mesh(new T.PlaneGeometry(3.6, .9), signM);sm.position.set(0, H - .7, b1 - e - .08);sm.rotation.y = Math.PI;sm.userData.noMerge = true;g.add(sm);
      const arts = [];
      for (const [k, x, z, ry, w, h] of [[1, -a + e + .08, b0 + 3.4, Math.PI / 2, 1.6, 2], [2, -a + e + .08, b1 - 3.2, Math.PI / 2, 2.2, 1.5], [3, a - e - .08, b0 + 3.4, -Math.PI / 2, 1.5, 1.9], [4, a - e - .08, b1 - 3.2, -Math.PI / 2, 2, 1.4]]) {
        const t = canvasTex(256, 256, (c, ww, hh) => drawCanvasArt(c, ww, hh, k * 7919));const m = mk({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .2, roughness: .7});arts.push(m, t);
        const p = new T.Mesh(new T.PlaneGeometry(w, h), m);p.position.set(x, 1.65, z);p.rotation.y = ry;p.userData.noMerge = true;g.add(p);
        box(st, .04, h + .12, w + .12, M.dark, x - Math.sign(x) * .01, 1.65, z);
      }
      box(st, 2.6, .1, .55, M.easel, 0, .46, b0 + 3.4);for (const s of [-1, 1]) box(st, .08, .42, .45, M.dark, s * 1.1, .21, b0 + 3.4);
      // the easel and its canvas (the painting shows on it)
      const E = {b: b0 + 6.6};
      for (const s of [-1, 1]) {const leg = box(st, .06, 2.1, .06, M.easel, s * .45, 1.0, E.b);leg.rotation.z = s * .12;}
      const back = box(st, .06, 1.9, .06, M.easel, 0, .95, E.b + .45);back.rotation.x = -.25;box(st, 1.1, .06, .1, M.easel, 0, .62, E.b - .05);
      const paintTex = new T.CanvasTexture(paper());paintTex.colorSpace = T.SRGBColorSpace;
      const paintM = mk({map: paintTex, emissive: 0xffffff, emissiveMap: paintTex, emissiveIntensity: .25, roughness: .8});
      const cv = new T.Mesh(new T.PlaneGeometry(.88, 1.1), paintM);cv.position.set(0, 1.25, E.b - .1);cv.rotation.set(-.08, Math.PI, 0);cv.userData.noMerge = true;g.add(cv);
      const pic = lastPicture();if (pic && doc) {const im = new Image();im.onload = () => {if (room && room.paintTex === paintTex) {const c = paintTex.image, x = c.getContext('2d');x.drawImage(im, 0, 0, c.width, c.height);paintTex.needsUpdate = true;}};im.src = pic;}
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      const pw = (aa, bb) => {const p = R.at(aa, bb), w = toW(p[0], p[1]);return {x: w.x, z: w.z};};
      const rect = (a0, bb0, a1, bb1, y1) => ({points: [pw(a0, bb0), pw(a1, bb0), pw(a1, bb1), pw(a0, bb1)], minY: fy - 1, maxY: fy + y1, kind: 'munch-room'});
      const floors = [{name: 'MUNCH painting room', points: [pw(-ROOM.door - .2, -1), pw(ROOM.door + .2, -1), pw(ROOM.door + .2, b0), pw(a, b0), pw(a, b1), pw(-a, b1), pw(-a, b0), pw(-ROOM.door - .2, b0)], y: fy, ceilingHeight: H - .1, surfaceKind: 'wood'}];
      const solids = [rect(-a, b0, -dw, b0 + .2, H), rect(dw, b0, a, b0 + .2, H), rect(-a, b0, -a + .2, b1, H), rect(a - .2, b0, a, b1, H), rect(-a, b1 - .2, a, b1, H),
        rect(-1.3, b0 + 3.1, 1.3, b0 + 3.7, .5), rect(-.6, E.b - .2, .6, E.b + .5, 2.1)];
      if (ctx.floors) ctx.floors('munch-room', floors, true);if (ctx.solids) ctx.solids.add(solids);
      room = {g, fy, H, floors, solids, paintTex, paintM, E, own: arts};
    }
    function freeRoom() {if (!room) return;if (ctx.floors) ctx.floors('munch-room', room.floors, false);if (ctx.solids) ctx.solids.remove(room.solids);freeGroup(room.g);room = null;}

    // ---------------- The painting ----------------
    const PW = CP.PAINT.w, PH = CP.PAINT.h;
    function paper() {const c = doc ? doc.createElement('canvas') : {width: PW, height: PH, getContext: () => null};c.width = PW / 2;c.height = PH / 2;const g = c.getContext && c.getContext('2d');if (g) {g.fillStyle = '#f4efe4';g.fillRect(0, 0, c.width, c.height);drawOutline(g, c.width, c.height, .28);}return c;}
    function drawOutline(g, w, h, alpha) {g.save();g.strokeStyle = `rgba(70,70,80,${alpha})`;g.lineWidth = Math.max(1.5, w / 200);g.lineCap = g.lineJoin = 'round';for (const s of CP.outline()) {g.beginPath();s.forEach(([x, y], i) => i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h));g.stroke();}g.restore();}
    let PT = null;// the painting: {el, view, layer, undo, col, brush, x, y, down, last, dirty}
    const paintGame = {name: 'Painting', walk: null, music: null};
    function ui() {
      if (!doc) return null;
      const el = doc.createElement('div');el.id = 'cpPaint';
      const css = doc.createElement('style');css.textContent = '#cpPaint{position:absolute;inset:0;display:flex;gap:18px;align-items:center;justify-content:center;background:rgba(14,16,20,.86);z-index:6;color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif}'
        + '#cpPaint .pc{position:relative;height:min(84vh,720px);aspect-ratio:4/5;box-shadow:0 12px 50px rgba(0,0,0,.6);background:#f4efe4;cursor:none}#cpPaint canvas{position:absolute;inset:0;width:100%;height:100%}'
        + '#cpPaint .side{width:230px;display:grid;gap:10px}#cpPaint .sw{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}#cpPaint .sw i{display:block;height:34px;border-radius:6px;border:3px solid transparent;cursor:pointer}#cpPaint .sw i.on{border-color:#fff}'
        + '#cpPaint .br{display:grid;gap:4px}#cpPaint .br span{padding:5px 8px;border-radius:6px;background:rgba(255,255,255,.08);cursor:pointer}#cpPaint .br span.on{background:#ffd27a;color:#111}#cpPaint small{opacity:.8;line-height:1.45}#cpPaint button{font:inherit;padding:7px 10px;border-radius:7px;border:0;cursor:pointer}';
      el.append(css);
      el.insertAdjacentHTML('beforeend', `<div class="pc"><canvas class="view" width="${PW}" height="${PH}"></canvas><canvas class="cur" width="${PW}" height="${PH}"></canvas></div><div class="side"><b>🎨 Paint your own picture</b><div class="sw">${CP.PAINT.colours.map((c, i) => `<i data-c="${i}" style="background:${c}"></i>`).join('')}</div><div class="br">${CP.PAINT.brushes.map((b, i) => `<span data-b="${i}">${esc(b.name)}</span>`).join('')}</div><small>Left stick / mouse: move the brush<br>R2 / left button: paint<br>D-pad ←→ colour · ↑↓ brush<br>△ undo · □ clear<br>✕ save to your phone's Pictures<br>○ leave</small><div><button data-k="save">✕ Save</button> <button data-k="share">📱 Pictures</button></div><small class="msg"></small></div>`);
      return el;
    }
    function startPainting() {if (!room || PT) return;ctx.play(paintGame);}
    paintGame.start = () => {
      const el = ui();PT = {el, layer: null, undo: [], col: 0, brush: 0, x: PW / 2, y: PH * .55, down: false, last: null, dirty: true, mouse: false, saved: false, t: 0};
      if (doc) {
        const L = doc.createElement('canvas');L.width = PW;L.height = PH;PT.layer = L;PT.lg = L.getContext('2d');
        (doc.querySelector('#game') || doc.body).append(el);PT.view = el.querySelector('.view');PT.cur = el.querySelector('.cur');
        el.querySelectorAll('.sw i').forEach(i => i.onclick = () => {PT.col = +i.dataset.c;renderSide();});
        el.querySelectorAll('.br span').forEach(s => s.onclick = () => {PT.brush = +s.dataset.b;renderSide();});
        el.querySelector('[data-k=save]').onclick = save;el.querySelector('[data-k=share]').onclick = () => {leave();if (ctx.phone) ctx.phone.open('roll');};
        const pos = e => {const r = PT.cur.getBoundingClientRect();PT.x = (e.clientX - r.left) / r.width * PW;PT.y = (e.clientY - r.top) / r.height * PH;PT.mouse = true;};
        PT.cur.onpointerdown = e => {pos(e);PT.mdown = true;PT.cur.setPointerCapture(e.pointerId);};PT.cur.onpointermove = pos;PT.cur.onpointerup = e => {PT.mdown = false;try {PT.cur.releasePointerCapture(e.pointerId);} catch (x) {/* gone */}};
        renderSide();if (ctx.unlock) ctx.unlock();
      }
      sfx('doorOpen');return null;
    };
    function renderSide() {if (!PT || !PT.el) return;PT.el.querySelectorAll('.sw i').forEach(i => i.classList.toggle('on', +i.dataset.c === PT.col));PT.el.querySelectorAll('.br span').forEach(s => s.classList.toggle('on', +s.dataset.b === PT.brush));}
    function compose(c) {const g = c.getContext('2d');g.fillStyle = '#f4efe4';g.fillRect(0, 0, c.width, c.height);drawOutline(g, c.width, c.height, .32);g.drawImage(PT.layer, 0, 0, c.width, c.height);}
    function dab(x, y, dx, dy) {
      const g = PT.lg, b = CP.PAINT.brushes[PT.brush], col = CP.PAINT.colours[PT.col];g.fillStyle = col;
      if (b.flat) {g.save();g.translate(x, y);g.rotate(-.5);g.globalAlpha = .9;g.fillRect(-b.r, -b.r / 3.5, 2 * b.r, b.r / 1.75);g.restore();return;}
      if (b.swirl) {const t = (PT.t * 9) % (Math.PI * 2), n = Math.hypot(dx, dy) || 1, ox = -dy / n, oy = dx / n, w = Math.sin(t + (x + y) * .05) * b.r;g.globalAlpha = .85;g.beginPath();g.arc(x + ox * w, y + oy * w, b.r * .55, 0, 7);g.fill();g.globalAlpha = 1;return;}
      g.globalAlpha = b.r > 12 ? .8 : 1;g.beginPath();g.arc(x, y, b.r, 0, 7);g.fill();g.globalAlpha = 1;
    }
    function stroke(x, y) {
      const l = PT.last || {x, y}, dx = x - l.x, dy = y - l.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
      for (let k = 1; k <= n; k++) dab(l.x + dx * k / n, l.y + dy * k / n, dx, dy);PT.last = {x, y};PT.dirty = true;
    }
    function snapshot() {if (!PT.lg) return;PT.undo.push(PT.lg.getImageData(0, 0, PW, PH));if (PT.undo.length > 6) PT.undo.shift();}
    function save() {
      if (!PT || !doc) return;const c = doc.createElement('canvas');c.width = PW;c.height = PH;compose(c);
      const g = c.getContext('2d');g.fillStyle = 'rgba(40,40,40,.55)';g.font = '14px Segoe UI, Arial, sans-serif';g.textAlign = 'right';g.fillText(`Haarklous online · MUNCH · ${new Date(nowMs()).toLocaleDateString('en-GB')}`, PW - 10, PH - 10);
      if (ctx.phone) ctx.phone.shoot(c, 'MUNCH');
      try {const s = doc.createElement('canvas');s.width = PW / 2;s.height = PH / 2;s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);if (store) store.setItem(PICTURE, s.toDataURL('image/jpeg', .72));} catch (e) {/* full */}
      if (room) {const t = room.paintTex, x = t.image.getContext('2d');x.drawImage(c, 0, 0, t.image.width, t.image.height);t.needsUpdate = true;}
      const sv = K.save;sv.munch.paintings++;K.persist();if (ctx.markBadge) ctx.markBadge('munch');
      PT.saved = true;const m = PT.el && PT.el.querySelector('.msg');if (m) m.textContent = 'Saved in your phone\'s Pictures: open Pictures to share it with your friends.';sfx('ding');
    }
    function leave() {
      if (!PT) return;if (PT.el && PT.el.parentNode) PT.el.parentNode.removeChild(PT.el);PT = null;if (ctx.lock) ctx.lock();
    }
    paintGame.update = (dt, inp) => {
      if (!PT) return {done: ' '};
      PT.t += dt;const raw = inp.raw || {pressed: new Set(), r2: 0}, p = raw.pressed || new Set(), mv = inp.move || {x: 0, y: 0};
      if (p.has('circle')) {p.delete('circle');const saved = PT.saved;leave();return {done: saved ? 'Your picture is in the phone\'s Pictures (and on the easel).' : 'You left the easel.'};}
      if (Math.abs(mv.x) > .12 || Math.abs(mv.y) > .12) {PT.x = Math.max(0, Math.min(PW, PT.x + mv.x * 330 * dt));PT.y = Math.max(0, Math.min(PH, PT.y + mv.y * 330 * dt));PT.mouse = false;}
      if (p.has('left')) {PT.col = (PT.col + CP.PAINT.colours.length - 1) % CP.PAINT.colours.length;renderSide();sfx('click', {gain: .3});}
      if (p.has('right')) {PT.col = (PT.col + 1) % CP.PAINT.colours.length;renderSide();sfx('click', {gain: .3});}
      if (p.has('up')) {PT.brush = (PT.brush + CP.PAINT.brushes.length - 1) % CP.PAINT.brushes.length;renderSide();}
      if (p.has('down')) {PT.brush = (PT.brush + 1) % CP.PAINT.brushes.length;renderSide();}
      if (p.has('triangle') && PT.undo.length) {PT.lg.putImageData(PT.undo.pop(), 0, 0);PT.dirty = true;sfx('click', {gain: .3});}
      if (p.has('square')) {snapshot();PT.lg.clearRect(0, 0, PW, PH);PT.dirty = true;sfx('shush');}
      if (p.has('cross')) save();
      for (const k of ['left', 'right', 'up', 'down', 'triangle', 'square', 'cross']) p.delete(k);
      const down = (raw.r2 || 0) > .4 || PT.mdown;
      if (down && !PT.down) {snapshot();PT.last = null;}PT.down = down;
      if (down && PT.lg) stroke(PT.x, PT.y);else PT.last = null;
      if (PT.view && PT.dirty) {compose(PT.view);PT.dirty = false;PT.easelT = (PT.easelT || 0) - dt;if (room && PT.easelT <= 0) {PT.easelT = .25;const t = room.paintTex;compose(t.image);t.needsUpdate = true;}}
      if (PT.cur) {const g = PT.cur.getContext('2d'), b = CP.PAINT.brushes[PT.brush];g.clearRect(0, 0, PW, PH);g.strokeStyle = '#111';g.lineWidth = 2;g.beginPath();g.arc(PT.x, PT.y, b.r, 0, 7);g.stroke();g.strokeStyle = CP.PAINT.colours[PT.col];g.lineWidth = 3;g.beginPath();g.arc(PT.x, PT.y, b.r + 3, 0, 7);g.stroke();}
      hud('');
      if (room) {room.g.updateWorldMatrix(true, false);const eye = room.g.localToWorld(new T.Vector3(0, 1.6, room.E.b - 2.2)), look = room.g.localToWorld(new T.Vector3(0, 1.25, room.E.b));return {camera: {x: eye.x, y: eye.y, z: eye.z, lookAt: look}};}
      return {};
    };
    paintGame.stop = leave;

    // ================= The Botanical garden =================
    const G = CP.GARDEN, palm = (K.PREP.munch || {}).palm;let garden = null;
    function buildGarden() {
      const g = new T.Group();g.name = 'Botanisk hage';K.root.add(g);const st = new T.Group();g.add(st);const own = [];
      // ---- Palmehuset: a glass house with a barrel roof, palms inside ----
      let floors = [], solids = [];
      if (palm) {
        const r = palm.ring, e0 = [r[1][0] - r[0][0], r[1][1] - r[0][1]], e1 = [r[2][0] - r[1][0], r[2][1] - r[1][1]], l0 = Math.hypot(...e0), l1 = Math.hypot(...e1);
        const longE = l1 > l0 ? e1 : e0, Lg = Math.max(l0, l1), Wd = Math.min(l0, l1), u = [longE[0] / Lg, longE[1] / Lg];
        const c = [(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2];let hi = -Infinity;for (const p of r) hi = Math.max(hi, yAt(p[0], p[1]));const y0 = hi + .1;
        const hg = new T.Group();hg.position.set(c[0], y0, c[1]);hg.rotation.y = Math.atan2(-u[1], u[0]);g.add(hg);const hs = new T.Group();hg.add(hs);
        const frames = canvasTex(128, 128, (x, w, h) => {x.clearRect(0, 0, w, h);x.fillStyle = 'rgba(190,220,215,.22)';x.fillRect(0, 0, w, h);x.fillStyle = '#f4f4f0';x.fillRect(0, 0, 6, h);x.fillRect(0, 0, w, 5);x.fillRect(w / 2 - 2, 0, 4, h);}, true);
        const glass = mk({map: frames, transparent: true, depthWrite: false, side: T.DoubleSide, roughness: .15, metalness: .1}), white = mk({color: 0xf2f0ea, roughness: .6}), stone = mk({color: 0xd9d4c8, roughness: .9});
        own.push(frames);
        const L2 = Lg / 2, W2 = Wd / 2, wallH = 4.2;
        box(hs, Lg + .4, .25, Wd + .4, stone, 0, -.125 + .02, 0);for (const s of [-1, 1]) {box(hs, Lg, .8, .3, stone, 0, .4, s * (W2 - .15));}box(hs, .3, .8, Wd, stone, -L2 + .15, .4, 0);
        for (const s of [-1, 1]) {box(hs, .3, .8, W2 - 1.1, stone, L2 - .15, .4, s * (W2 + 1.1) / 2);}
        // glass walls (one geometry with uvs in 1.5 m panels) and the barrel roof
        const gw = (w, h, x, y, z, ry) => {const p = new T.PlaneGeometry(w, h), uv = p.attributes.uv;for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 1.5, uv.getY(k) * h / 1.5);p.rotateY(ry);p.translate(x, y, z);return p;};
        const parts = [gw(Lg, wallH - .8, 0, .8 + (wallH - .8) / 2, W2 - .15, 0), gw(Lg, wallH - .8, 0, .8 + (wallH - .8) / 2, -W2 + .15, 0), gw(Wd, wallH - .8, -L2 + .15, .8 + (wallH - .8) / 2, 0, Math.PI / 2),
          gw(W2 - 1.1, wallH - .8, L2 - .15, .8 + (wallH - .8) / 2, (W2 + 1.1) / 2, Math.PI / 2), gw(W2 - 1.1, wallH - .8, L2 - .15, .8 + (wallH - .8) / 2, -(W2 + 1.1) / 2, Math.PI / 2), gw(2.2, wallH - 3, L2 - .15, 3 + (wallH - 3) / 2, 0, Math.PI / 2)];
        const vault = new T.CylinderGeometry(W2 - .15, W2 - .15, Lg, 20, 1, true, 0, Math.PI);{const uv = vault.attributes.uv;for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * Math.PI * W2 / 1.5, uv.getY(k) * Lg / 1.5);}vault.rotateZ(Math.PI / 2);vault.scale(1, .75, 1);vault.translate(0, wallH, 0);
        const gG = new T.Group();hg.add(gG);for (const p of [...parts, vault]) gG.add(new T.Mesh(p, glass));if (lib && lib.mergeStatic) lib.mergeStatic(gG);gG.userData.noMerge = true;gG.traverse(m => {m.renderOrder = 2;});
        for (let a = -L2 + 2; a < L2 - 1; a += 3) {const rib = new T.Mesh(new T.TorusGeometry(W2 - .15, .06, 4, 16, Math.PI), white);rib.rotation.y = Math.PI / 2;rib.scale.set(1, .75, 1);rib.position.set(a, wallH, 0);hs.add(rib);for (const s of [-1, 1]) box(hs, .1, wallH, .1, white, a, wallH / 2, s * (W2 - .12));}
        // palms: trunks and crowns of long leaves (two materials)
        const trunk = mk({color: 0x7a5b3a, roughness: .9}), leaf = mk({color: 0x3f7f3a, roughness: .7, side: T.DoubleSide, emissive: 0x0c1a08, emissiveIntensity: .4});
        let k = 5;const rnd = () => {k = (k * 16807) % 2147483647;return k / 2147483647;};
        for (let i = 0; i < 9; i++) {
          const a = -L2 + 3 + i * (Lg - 6) / 8, b = (i % 2 ? 1 : -1) * (W2 - 2.2) * (.4 + rnd() * .5), h = 3 + rnd() * 3.5;
          const t = new T.Mesh(new T.CylinderGeometry(.12, .2, h, 6), trunk);t.position.set(a, h / 2, b);hs.add(t);
          for (let f = 0; f < 7; f++) {const l = new T.Mesh(new T.PlaneGeometry(.5, 2.2), leaf), ang = f / 7 * Math.PI * 2;l.geometry.translate(0, 1.1, 0);l.position.set(a, h, b);l.rotation.set(1.1, ang, 0, 'YXZ');hs.add(l);}
          const pot = new T.Mesh(new T.CylinderGeometry(.5, .4, .5, 10), stone);pot.position.set(a, .25, b);hs.add(pot);
        }
        for (let i = 0; i < 14; i++) {const bush = new T.Mesh(new T.IcosahedronGeometry(.5 + rnd() * .4, 0), leaf);bush.position.set(-L2 + 1.5 + rnd() * (Lg - 3), .45, (rnd() < .5 ? -1 : 1) * (W2 - .9));hs.add(bush);}
        const sign = canvasTex(256, 64, (x, w, h) => {x.fillStyle = '#1f3b2a';x.fillRect(0, 0, w, h);x.fillStyle = '#fff';x.font = 'bold 34px Georgia, serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText('Palmehuset', w / 2, h / 2 + 2);});own.push(sign);
        const sm = new T.Mesh(new T.PlaneGeometry(2.4, .6), mk({map: sign}));sm.position.set(L2 + .02, 3.5, 0);sm.rotation.y = Math.PI / 2;sm.userData.noMerge = true;hg.add(sm);
        if (lib && lib.mergeStatic) lib.mergeStatic(hs);
        const pw = (a, b) => {const p = [c[0] + u[0] * a - u[1] * b, c[1] + u[1] * a + u[0] * b], w = toW(p[0], p[1]);return {x: w.x, z: w.z};};
        const rect = (a0, b0, a1, b1) => ({points: [pw(a0, b0), pw(a1, b0), pw(a1, b1), pw(a0, b1)], minY: y0 - 1, maxY: y0 + 8, kind: 'palm-house'});
        floors = [{name: 'Palmehuset', points: [pw(-L2 - .2, -W2 - .2), pw(L2 + 1.2, -W2 - .2), pw(L2 + 1.2, W2 + .2), pw(-L2 - .2, W2 + .2)], y: y0 + .02, surfaceKind: 'stone'}];
        solids = [rect(-L2, W2 - .3, L2, W2), rect(-L2, -W2, L2, -W2 + .3), rect(-L2, -W2, -L2 + .3, W2), rect(L2 - .3, 1.1, L2, W2), rect(L2 - .3, -W2, L2, -1.1)];
        if (ctx.floors) ctx.floors('palm-house', floors, true);if (ctx.solids) ctx.solids.add(solids);
      }
      // ---- The named trees and their signs ----
      const MODELS = (W_().TreeModels && W_().TreeModels.MODELS) || null, kit = ctx.treeKit, field = ctx.treeField;let src = null;
      if (kit && field && kit.rec && kit.listSource) {
        const idOf = id => {const list = MODELS || kit.MODELS || [];const i = list.findIndex(m => m.id === id);return i;};
        const recs = G.trees.map(t => kit.rec(t.at[0], yAt(t.at[0], t.at[1]) - .05, t.at[1], t.h, 'city', idOf(t.model)));
        src = field.addSource(kit.listSource(recs));
      }
      const plate = mk({color: 0x1f3b2a, roughness: .6}), post = mk({color: 0x5b4a36, roughness: .8});
      // all the tree signs share one picture (one row each), so they merge into one draw call
      const NT = G.trees.length, atlas = canvasTex(256, 128 * NT, (x, w) => {G.trees.forEach((t, i) => {const o = i * 128;x.fillStyle = '#1f3b2a';x.fillRect(0, o, w, 128);x.fillStyle = '#fff';x.font = 'bold 30px Georgia, serif';x.fillText(t.name, 12, o + 46);x.font = 'italic 24px Georgia, serif';x.fillStyle = '#cfe3cf';x.fillText(t.latin, 12, o + 88);});});
      own.push(atlas);const atlasM = mk({map: atlas});
      const signs = [];
      G.trees.forEach((t, i) => {
        const p = [t.at[0] + 3.2, t.at[1] + 1.2], y = yAt(p[0], p[1]);
        const s = new T.Group();s.position.set(p[0], y, p[1]);s.rotation.y = Math.PI / 4;
        box(s, .08, 1.0, .08, post, 0, .5, 0);const m = box(s, .9, .45, .04, plate, 0, 1.05, 0);m.rotation.x = -.35;
        const f = new T.PlaneGeometry(.86, .41), uv = f.attributes.uv, v0 = 1 - (i + 1) / NT;for (let k = 0; k < uv.count; k++) uv.setY(k, v0 + uv.getY(k) / NT);
        const face = new T.Mesh(f, atlasM);face.position.set(0, 1.05 + .021 * Math.sin(.35), .021 * Math.cos(.35));face.rotation.x = -.35;s.add(face);
        st.add(s);signs.push(s);
      });
      // ---- Flower beds (not in the cold months) ----
      const month = new Date(nowMs()).getMonth(), warm = month >= 4 && month <= 9;
      const bedTex = canvasTex(128, 128, (x, w, h) => {x.fillStyle = warm ? '#4b6b2f' : '#5a4632';x.fillRect(0, 0, w, h);if (warm) for (let i = 0; i < 160; i++) {x.fillStyle = ['#e4002b', '#f4c430', '#e86f9a', '#ffffff', '#7b4bc4', '#f08a24'][i % 6];x.beginPath();x.arc(Math.random() * w, Math.random() * h, 2.5 + Math.random() * 2.5, 0, 7);x.fill();}}, true);own.push(bedTex);
      const bedM = mk({map: bedTex, roughness: .9}), edge = mk({color: 0x8d877c, roughness: .9});
      for (const [x, s, len, wid] of G.beds) {const y = yAt(x, s);const b = new T.Mesh(new T.BoxGeometry(len, .5, wid), [edge, edge, bedM, edge, edge, edge]);b.position.set(x, y + .02, s);st.add(b);}
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      garden = {g, floors, solids, src, own};
    }
    function freeGarden() {
      if (!garden) return;if (ctx.floors && garden.floors.length) ctx.floors('palm-house', garden.floors, false);if (ctx.solids && garden.solids.length) ctx.solids.remove(garden.solids);
      if (garden.src && ctx.treeField) ctx.treeField.removeSource(garden.src);for (const t of garden.own) t.dispose && t.dispose();freeGroup(garden.g);garden = null;
    }
    function findTrees(L) {
      const sv = K.save;let found = null;
      for (const t of G.trees) if (!sv.garden.trees.includes(t.id) && Math.hypot(L.x - t.at[0], L.s - t.at[1]) < 6) {sv.garden.trees.push(t.id);found = t;}
      if (!found) return;K.persist();const n = sv.garden.trees.length;sfx('ding');
      ctx.notice(`🌳 Found: ${found.name} (${found.latin}) · ${n} of ${G.trees.length} trees`, 5);
      if (n >= G.trees.length) {if (ctx.earn) ctx.earn(100, 'found all the named trees in the Botanical garden');if (ctx.markBadge) ctx.markBadge('botanist');}
    }

    // ---------------- Prompts, the frame, the map ----------------
    function prompt() {
      const L = K.me();
      if (room) {const e = R.at(0, room.E.b - 1.6);if (Math.hypot(L.x - e[0], L.s - e[1]) < 1.8) return {text: '□ Paint your own picture at the easel', act: startPainting};}
      return null;
    }
    let keepT = 0;
    function update(dt, camera, L) {
      keepT -= dt;if (keepT > 0) return;keepT = .5;
      if (R) {const c = R.at(0, 5), d = Math.hypot(L.x - c[0], L.s - c[1]);if (!room && d < 130) buildRoom();else if (room && d > 200 && !PT) freeRoom();}
      const dg = Math.hypot(L.x - GARDEN_C[0], L.s - GARDEN_C[1]);if (!garden && dg < 260) buildGarden();else if (garden && dg > 360) freeGarden();
      if (garden && dg < 220) findTrees(L);
    }
    function poi() {
      const out = [];if (R) {const d = R.at(0, -1.5);out.push({x: d[0], s: d[1], label: 'MUNCH: paint your own picture', glyph: '🎨', color: '#c62828', kind: 'munch'});}
      const n = K.save.garden.trees.length;out.push({x: GARDEN_C[0], s: GARDEN_C[1], label: `Botanical garden: find the named trees (${n}/${G.trees.length})`, glyph: '🌿', color: '#2e7d32', kind: 'garden'});
      if (palm) {const c = palm.ring.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);out.push({x: c[0], s: c[1], label: 'Palmehuset (walk in)', glyph: '🌴', color: '#2e7d32', kind: 'garden', zoomLabel: 3});}
      return out;
    }
    return {poi, prompt, update, game: paintGame, get busy() {return !!PT;}, test: {get room() {return room;}, get garden() {return garden;}, get PT() {return PT;}, R, palm, buildRoom, freeRoom, buildGarden, freeGarden, start: startPainting, stroke: (x, y) => PT && stroke(x, y), save}};
  }
  return {prepare, create, DOOR, ROOM, PICTURE};
});

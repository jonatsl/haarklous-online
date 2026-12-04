/* Winter sports in the north (issue #251): Tryvann's winter park, the Korketrekkeren toboggan run, cross-country rounds on the lit
 * tracks and biathlon at Holmenkollen. The places are already on the map (north-data.js: Tryvannstårnet, the lifts as landmarks,
 * the open slopes, the lit tracks with lamps; holmenkollen-data.js: the stadium); this module makes them playable.
 * Pure parts: winter-sports.js (season, rhythm, toboggan, rounds, range, records). The downhill skiing is ski-slope.js's physics
 * (SkiSlope.step, the same as Grefsenkleiva), the gear and poses ski-kit.js's. Data: winter-north-data.js (WINTER_NORTH).
 *
 * - Tryvann: □ on the slopes (or at a lift's bottom) hires skis with a day card; the chair lifts (Tryvann Ekspress, Wyller express,
 *   Hyttliheisen) carry you up sitting in a chair (✕ held: faster); the drag lifts pull you up; the named slopes with their grades
 *   are shown as you ski them. Made snow on the slopes (a snow surface over them) while the park is open.
 * - Korketrekkeren: □ at the hire at Frognerseteren (the top) sits you on a toboggan; the clock runs from the top to Midtstuen;
 *   left stick lean into the bends, L2 brake (heels), R2 lie back (faster, less grip), ✕ paddle; too fast in a bend and you
 *   slide out into the snow bank. At the bottom: ✕ line 1 back up to Frognerseteren (the ride is skipped) or ○ get off.
 * - Cross-country: □ on a marked round's start (or on its track) puts on skis (roller skis in summer); alternate L2 and R2 (or
 *   L1 / R1) for the diagonal stride, ✕ for double poling, in rhythm; L3 tuck downhill, left stick ↓ snow-plough; the skis keep to
 *   the track by themselves when the stick is let go. A round has a clock and a best time.
 * - Biathlon at Holmenkollen's stadium: a sprint of 3 laps of the 750 m loop, prone after lap 1, standing after lap 2, a 150 m
 *   penalty loop for each miss (two rounds of the 75 m oval beyond the targets). At the range: stop on a mat, □: the sight; right stick / mouse aim, L2 hold your breath (steadier
 *   for a few seconds), R2 fire. Your pulse from the skiing makes the rifle sway. Shooting practice on any mat.
 * Everything is built only near you and freed when you go away (snow surfaces, ribbons, the range, the signs).
 * Online: st.ski = SkiKit.netState (kind 2 alpine, 3 cross-country, 4 toboggan, 5 biathlon), st.p, st.y, st.kkb (your best
 * Korketrekkeren today), st.bib (your best biathlon today).
 * GameWinter.create({T, world, nightLights, audio, store, notice, earn, pay(kr) -> bool, markBadge, season() -> conditions, hits(x, z, y0, y1),
 *   lobby(), myName(), onStart(), waypoint(x, s)}) -> null | {update(camera, dt, light), prompt(player), ride(dt, input, camera),
 *   poseOwn(av), netState(), poi(), end(), active, riding, stats(), test}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameWinter = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const RAD = Math.PI / 180, CELL = 4, DEPTH = .2, CHAIR_V = 5, DRAG_V = 3.2, CARD = 150, SLED_HIRE = 80;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clamp01 = v => clamp(v, 0, 1);
  const wrap = a => {while (a > Math.PI) a -= 2 * Math.PI;while (a < -Math.PI) a += 2 * Math.PI;return a;};
  const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};

  function create(o) {
    const W = typeof window === 'undefined' ? globalThis : window, D = W.WINTER_NORTH, WS = W.WinterSports, SS = W.SkiSlope, Kit = W.SkiKit;
    if (!D || !WS || !SS || !Kit || !o.world || !o.world.toWorld) return null;
    const {T, world} = o, audio = o.audio || {sfx() {}}, store = o.store || null, kit = Kit.create({T});
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z), ground = (x, s) => world.yLocal(x, s);
    const near = new T.Group();near.name = 'Winter sports (north)';(world.near || world.geoNear.parent).add(near);
    let save = WS.readSave(store), night = 0, snowWorld = 0, open = WS.season(o.season ? o.season() : null), seasonT = 0;
    const today = () => new Date().toISOString().slice(0, 10);
    const keep = () => {try {if (store) store.setItem(WS.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};

    // ---------------- Data ----------------
    const pistes = D.pistes.map(([name, grade, w, p]) => ({name, grade, w, p, ln: SS.line(p), oriented: false}));
    const liftsRaw = ((W.WEST && W.WEST.landmarks) || []).filter(l => l.kind === 'lift');
    const lifts = liftsRaw.map(l => {
      const P = pairs(l.p), seg = [];let L = 0;for (let i = 0; i + 1 < P.length; i++) {const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);seg.push(d);L += d;}
      return {name: l.name || 'Lift', chair: l.lift === 'chair', P, seg, L, ready: false};
    });
    // along the landmark's polyline from P[0] (as west-landmarks.js builds it): {x, s, u}
    const along = (l, d) => {for (let i = 0; i < l.seg.length; i++) {if (d <= l.seg[i] || i === l.seg.length - 1) {const f = l.seg[i] ? clamp(d / l.seg[i], 0, 1) : 0, u = l.seg[i] ? [(l.P[i + 1][0] - l.P[i][0]) / l.seg[i], (l.P[i + 1][1] - l.P[i][1]) / l.seg[i]] : [1, 0];return {x: l.P[i][0] + (l.P[i + 1][0] - l.P[i][0]) * f, s: l.P[i][1] + (l.P[i + 1][1] - l.P[i][1]) * f, u};}d -= l.seg[i];}return {x: l.P[0][0], s: l.P[0][1], u: [1, 0]};};
    // The heights need the north's tiles (decoded on demand): a lift is set up the first time you come near it.
    function readyLift(l) {
      if (l.ready) return l;l.ready = true;
      const a = along(l, 0), b = along(l, l.L);l.rev = ground(a.x, a.s) > ground(b.x, b.s);// (P[0] is the top: ride from the end)
      const H = l.chair ? 9 : 6, every = l.chair ? 55 : 40, n = Math.max(1, Math.round(l.L / every));l.tops = [];
      for (let i = 0; i <= n; i++) {const p = along(l, l.L * i / n), y0 = ground(p.x, p.s);l.tops.push({d: l.L * i / n, y: i === 0 || i === n ? y0 + 4.6 : y0 + H});}
      l.side = l.rev ? -1 : 1;l.gap = l.chair ? 3.2 : 0;
      return l;
    }
    // d metres up from the bottom -> {x, s (under the cable on the up side), y (the cable), yaw (bearing up the lift), u}
    function liftAt(l, d) {
      const q = l.rev ? l.L - d : d, p = along(l, q), v = [-p.u[1], p.u[0]];
      let i = 0;while (i + 1 < l.tops.length - 1 && l.tops[i + 1].d < q) i++;const A = l.tops[i], B = l.tops[i + 1] || A, f = B.d > A.d ? clamp((q - A.d) / (B.d - A.d), 0, 1) : 0;
      const ux = l.rev ? -p.u[0] : p.u[0], us = l.rev ? -p.u[1] : p.u[1];
      return {x: p.x + v[0] * l.gap * l.side, s: p.s + v[1] * l.gap * l.side, y: A.y + (B.y - A.y) * f, ux, us, yaw: Math.atan2(ux, -us)};
    }
    const liftBottom = l => {readyLift(l);const p = liftAt(l, 0);return {x: p.x - p.ux * 4, s: p.s - p.us * 4};};
    const sledLine = SS.line(D.sled), rounds = D.rounds.map((r, i) => ({...r, i, ln: SS.line(r.p), bia: i === D.bia.loop}));
    const jump = W.HOLMENKOLLEN && W.HOLMENKOLLEN.jump ? W.HOLMENKOLLEN.jump.edge : [-6161.5, -3121.5];
    const R = WS.range(D.bia.stadium, jump, rounds[D.bia.loop] ? [rounds[D.bia.loop].p[0], rounds[D.bia.loop].p[1]] : null), penLine = SS.line(R.pen);
    // the biathlon's start (and its sign): behind the firing line, near the range's end (the Holmenkollen round starts at the loop's start)
    const BIA = (() => {const e = [R.lanes[0], R.lanes[R.lanes.length - 1]].map(L => L.mat).sort((p, q) => Math.hypot(q[0] - R.penC[0], q[1] - R.penC[1]) - Math.hypot(p[0] - R.penC[0], p[1] - R.penC[1]))[0], k = (e[0] - R.c[0]) * R.u[0] + (e[1] - R.c[1]) * R.u[1] > 0 ? 1 : -1;return {x: e[0] + R.u[0] * 4 * k, s: e[1] + R.u[1] * 4 * k};})();
    const bbox = (pts, pad) => {let x0 = Infinity, s0 = Infinity, x1 = -Infinity, s1 = -Infinity;for (const [x, s] of pts) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}return {x0: x0 - pad, s0: s0 - pad, x1: x1 + pad, s1: s1 + pad};};
    const distBox = (b, x, s) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.s0 - s, 0, s - b.s1));
    const tryLifts = lifts.filter(l => l.P.some(([x, s]) => x < -5800 && x > -8300 && s < -5550 && s > -6900));
    const tryBox = bbox([...pistes.flatMap(p => pairs(p.p)), ...tryLifts.flatMap(l => l.P)], 30);
    let skiSpot = null;
    const SPOT = {
      // the ski hire: beside the bottom of Tryvann Ekspress (the lower end by the ground; worked out when first asked for, as the
      // north's heights are decoded on demand)
      get ski() {
        if (skiSpot) return skiSpot;const l = tryLifts.find(q => q.name === 'Tryvann Ekspress');if (!l) return (skiSpot = {x: -6118, s: -6732});
        const a = l.P[0], b = l.P[l.P.length - 1], ha = ground(a[0], a[1]), hb = ground(b[0], b[1]), lo = ha === hb ? (a[1] < b[1] ? a : b) : ha < hb ? a : b, hi = lo === a ? b : a;
        const d = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) || 1, ux = (hi[0] - lo[0]) / d, us = (hi[1] - lo[1]) / d;
        return (skiSpot = {x: lo[0] - ux * 9 - us * 7, s: lo[1] - us * 9 + ux * 7, face: {x: lo[0], s: lo[1]}});
      },
      sled: {x: D.sled[0], s: D.sled[1]}, sledEnd: {x: D.sled[D.sled.length - 2], s: D.sled[D.sled.length - 1]},
      frogner: {x: D.spots.frognerseteren[0], s: D.spots.frognerseteren[1]}, midtstuen: {x: D.spots.midtstuen[0], s: D.spots.midtstuen[1]}
    };

    // ---------------- Materials and textures (small canvases, drawn once) ----------------
    const doc = typeof document !== 'undefined' ? document : null;
    const canvasTex = (w, h, draw, repeat = true) => {if (!doc) return null;const c = doc.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;t.colorSpace = T.SRGBColorSpace;return t;};
    const grain = (x, w, h, n) => {for (let k = 0; k < n; k++) {const v = 222 + Math.random() * 30 | 0;x.fillStyle = `rgba(${v - 8},${v - 3},${v},.5)`;x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1);}};
    let mats = null;
    function materials() {
      if (mats) return mats;
      const snowT = canvasTex(64, 64, (x, w, h) => {x.fillStyle = '#eef3f7';x.fillRect(0, 0, w, h);grain(x, w, h, 300);for (let i = 0; i < h; i += 4) {x.fillStyle = 'rgba(160,175,190,.10)';x.fillRect(0, i, w, 1);}});
      // the classic tracks: two pairs of grooves at a quarter and three quarters across, the skating lane between them
      const trackT = canvasTex(64, 64, (x, w, h) => {x.fillStyle = '#edf2f6';x.fillRect(0, 0, w, h);grain(x, w, h, 260);for (const c of [.18, .3, .7, .82]) {x.fillStyle = 'rgba(120,140,160,.55)';x.fillRect(c * w - 1.5, 0, 3, h);x.fillStyle = 'rgba(255,255,255,.7)';x.fillRect(c * w + 1.5, 0, 1, h);}});
      const m = (map, rough = .85) => {const mm = new T.MeshStandardMaterial({color: 0xffffff, map, roughness: rough, metalness: 0, emissive: 0xdfe8f0, emissiveIntensity: 0});mm.userData.noSnow = true;return mm;};
      mats = {snow: m(snowT), track: m(trackT, .8), sled: m(snowT, .7), wood: new T.MeshStandardMaterial({color: 0x6d4a2b, roughness: .8}), dark: new T.MeshStandardMaterial({color: 0x2b2f33, roughness: .6, metalness: .3}),
        white: new T.MeshStandardMaterial({color: 0xf1f1ee, roughness: .6}), black: new T.MeshStandardMaterial({color: 0x111214, roughness: .7}), mat: new T.MeshStandardMaterial({color: 0x2f5d8a, roughness: .9}),
        steel: new T.MeshStandardMaterial({color: 0x7d858c, roughness: .45, metalness: .6}), seat: new T.MeshStandardMaterial({color: 0x37474f, roughness: .7}), berm: new T.MeshStandardMaterial({color: 0x6b6f63, roughness: .95})};
      return mats;
    }
    const upFix = (g, idx) => {g.computeVertexNormals();const nrm = g.attributes.normal;let up = 0;for (let k = 0; k < nrm.count; k += 5) up += nrm.getY(k);if (up < 0) {for (let k = 0; k < idx.length; k += 3) {const t = idx[k + 1];idx[k + 1] = idx[k + 2];idx[k + 2] = t;}g.setIndex(idx);g.computeVertexNormals();}};
    // A ribbon of snow along a line: `w` m wide, 3 columns across (it follows the ground across too), every 2 m.
    function ribbon(ln, w, lift, mat, name) {
      const pos = [], uv = [], idx = [], n = Math.ceil(ln.L / 2);
      for (let k = 0; k <= n; k++) {
        const a = Math.min(ln.L, k * 2), p = ln.at(a);
        for (const [j, f] of [-.5, 0, .5].entries()) {const x = p.x - p.us * f * w, s = p.s + p.ux * f * w, q = toW(x, s);pos.push(q.x, ground(x, s) + lift, q.z);uv.push(j / 2, a / (w * 1.1));}
        if (k) for (let j = 0; j < 2; j++) {const a0 = (k - 1) * 3 + j, b0 = k * 3 + j;idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);}
      }
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);upFix(g, idx);
      const m = new T.Mesh(g, mat);m.name = name;m.receiveShadow = true;m.userData.noMerge = true;return m;
    }
    const disposeObj = obj => {if (!obj) return;near.remove(obj);obj.traverse(c => {if (c.geometry) c.geometry.dispose();if (c.material && !Object.values(mats || {}).includes(c.material)) {for (const m of [].concat(c.material)) {if (m.map) m.map.dispose();m.dispose();}}});};
    // one merged mesh of boxes (cx, cy, cz world; sx, sy, sz; yaw)
    function boxes(list, mat, name, shadow = true) {
      if (!list.length) return null;let n = 0;const gs = list.map(([cx, cy, cz, sx, sy, sz, ry]) => {const g = new T.BoxGeometry(sx, sy, sz);g.rotateY(ry || 0);g.translate(cx, cy, cz);n += g.attributes.position.count;return g;});
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = [];let off = 0;
      for (const g of gs) {pos.set(g.attributes.position.array, off * 3);nor.set(g.attributes.normal.array, off * 3);for (const k of g.index.array) idx.push(k + off);off += g.attributes.position.count;g.dispose();}
      const m = new T.BufferGeometry();m.setAttribute('position', new T.BufferAttribute(pos, 3));m.setAttribute('normal', new T.BufferAttribute(nor, 3));m.setIndex(idx);
      const mesh = new T.Mesh(m, mat);mesh.name = name;mesh.castShadow = shadow;mesh.receiveShadow = true;mesh.userData.noMerge = true;return mesh;
    }
    // the world yaw of a local direction (ux, us) for an object whose +x runs along it
    const yawAlong = (x, s, ux, us) => {const a = toW(x, s), b = toW(x + ux, s + us);return Math.atan2(-(b.z - a.z), b.x - a.x);};
    // game-main's yaw (facing (-sin, -cos) in x, z) of a local bearing
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const localHeading = (x, s, yaw) => {const w0 = toW(x, s), a = toL(w0.x - Math.sin(yaw), w0.z - Math.cos(yaw));return Math.atan2(a.x - x, -(a.s - s));};

    // ---------------- Signs (a post and a board at each place) ----------------
    // beside a line (d m to its left, a m along it), facing it
    const beside = (ln, a, d) => {const p = ln.at(a);return {at: {x: p.x + p.us * d, s: p.s - p.ux * d}, face: {x: p.x, s: p.s}};};
    const SIGNS = [
      {get at() {return SPOT.ski;}, get face() {return SPOT.ski.face;}, title: 'TRYVANN VINTERPARK', lines: ['Skiutleie · heiskort', `Ski hire and day card ${CARD} kr`], col: '#0d47a1'},
      {...beside(sledLine, 3, 5), title: 'KORKETREKKEREN', lines: ['Akeutleie · toboggan hire', `${SLED_HIRE} kr · 2 km to Midtstuen`], col: '#6a1b9a'},
      ...rounds.filter(r => !r.bia).map(r => ({...beside(r.ln, 3, 4.5), title: r.name.toUpperCase(), lines: ['Lysløype · lit ski track', `${r.km.toFixed(1)} km round · clock`], col: '#1b5e20'})),
      {at: {x: BIA.x - R.n[0] * 3, s: BIA.s - R.n[1] * 3}, face: BIA, title: 'SKISKYTING', lines: ['Biathlon · Holmenkollen', 'Sprint 3 × 750 m · range']}
    ];
    for (const g of SIGNS) {g.obj = null;if (!g.col) g.col = '#b71c1c';}
    function buildSign(g) {
      const M = materials(), y = ground(g.at.x, g.at.s), w = toW(g.at.x, g.at.s), grp = new T.Group();grp.name = 'Winter sign';
      const tex = canvasTex(256, 128, (x, W2, H2) => {x.fillStyle = g.col;x.fillRect(0, 0, W2, H2);x.fillStyle = '#fff';x.textAlign = 'center';x.font = 'bold 26px Arial, sans-serif';x.fillText(g.title, W2 / 2, 38);x.font = '19px Arial, sans-serif';g.lines.forEach((l, i) => x.fillText(l, W2 / 2, 74 + i * 26));}, false);
      let ry = 0;if (g.face) {const f = toW(g.face.x, g.face.s);ry = Math.atan2(f.x - w.x, f.z - w.z);}
      // the post and the board's back in one mesh; the face a plane 5 mm in front of the board (2 draw calls a sign)
      grp.add(boxes([[w.x, y + 1.3, w.z, .12, 2.6, .12, ry], [w.x, y + 2.4, w.z, 1.6, .8, .05, ry]], M.dark, 'Winter sign post'));
      const board = new T.Mesh(new T.PlaneGeometry(1.56, .76), new T.MeshStandardMaterial({map: tex, roughness: .6}));
      board.position.set(w.x + Math.sin(ry) * .03, y + 2.4, w.z + Math.cos(ry) * .03);board.rotation.y = ry;grp.add(board);near.add(grp);g.obj = grp;
    }

    // ---------------- Tryvann: the snow on the slopes ----------------
    let tryv = null;// {mesh, mask, X0, S0, MX, MS}
    function orientPistes() {for (const p of pistes) if (!p.oriented) {p.oriented = true;const a = p.ln.at(0), b = p.ln.at(p.ln.L);if (ground(a.x, a.s) < ground(b.x, b.s)) {p.p = pairs(p.p).reverse().flat();p.ln = SS.line(p.p);}}}
    function buildTryvann() {
      orientPistes();tryLifts.forEach(readyLift);
      const X0 = Math.floor(tryBox.x0 / CELL) * CELL, S0 = Math.floor(tryBox.s0 / CELL) * CELL, MX = Math.ceil((tryBox.x1 - X0) / CELL), MS = Math.ceil((tryBox.s1 - S0) / CELL), mask = new Uint8Array(MX * MS);
      const mark = (x, s) => {const i = Math.floor((x - X0) / CELL), j = Math.floor((s - S0) / CELL);if (i >= 0 && j >= 0 && i < MX && j < MS) mask[j * MX + i] = 1;};
      for (const p of pistes) {const half = p.w / 2 + .5;for (let a = -3; a <= p.ln.L + 3; a += 1) {const q = p.ln.at(a);for (let oo = -half; oo <= half; oo += 1) mark(q.x - q.us * oo, q.s + q.ux * oo);}}
      for (const l of tryLifts) {
        if (!l.chair) for (let d = 0; d <= l.L; d += 1) {const q = liftAt(l, d);for (let oo = -3; oo <= 3; oo += 1) mark(q.x - q.us * oo, q.s + q.ux * oo);}
        for (const d of [0, l.L]) {const q = liftAt(l, d);for (let dx = -12; dx <= 12; dx += 1) for (let ds = -12; ds <= 12; ds += 1) if (dx * dx + ds * ds < 144) mark(q.x + dx, q.s + ds);}
      }
      tryv = {mesh: null, mask, X0, S0, MX, MS, tris: 0};
    }
    // The snow surface is drawn only while the ground itself is not white (Real conditions before real snow lies): with snow
    // lying everywhere it would look the same and only cost triangles.
    function buildTryvannMesh() {
      const {mask, X0, S0, MX, MS} = tryv;
      const vid = new Int32Array((MX + 1) * (MS + 1)).fill(-1), pos = [], uv = [], idx = [];
      const V = (i, j) => {const k = j * (MX + 1) + i;if (vid[k] < 0) {const x = X0 + i * CELL, s = S0 + j * CELL, w = toW(x, s);pos.push(w.x, ground(x, s) + DEPTH, w.z);uv.push(x / 6, s / 6);vid[k] = pos.length / 3 - 1;}return vid[k];};
      for (let j = 0; j < MS; j++) for (let i = 0; i < MX; i++) if (mask[j * MX + i]) {const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1);idx.push(a, c, b, a, d, c);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);upFix(g, idx);
      const mesh = new T.Mesh(g, materials().snow);mesh.name = 'Tryvann snow';mesh.receiveShadow = true;mesh.userData.noMerge = true;near.add(mesh);
      tryv.mesh = mesh;tryv.tris = idx.length / 3;
    }
    const onTrySnow = (x, s) => {if (!tryv) return false;const i = Math.floor((x - tryv.X0) / CELL), j = Math.floor((s - tryv.S0) / CELL);return i >= 0 && j >= 0 && i < tryv.MX && j < tryv.MS && tryv.mask[j * tryv.MX + i] === 1;};

    // ---------------- Ribbons: the toboggan run and the ski tracks (made snow); the range ----------------
    const ribbons = [
      {key: 'sled', ln: sledLine, w: 4.4, lift: .12, mat: 'sled', box: bbox(pairs(D.sled), 0), obj: null},
      ...rounds.map(r => ({key: 'r' + r.i, ln: r.ln, w: 3.6, lift: .1 + r.i * .01, mat: 'track', box: bbox(pairs(r.p), 0), obj: null})),
      {key: 'pen', ln: penLine, w: 3.2, lift: .13, mat: 'track', box: bbox(pairs(R.pen), 0), obj: null}
    ];
    // the toboggan run's heights along it (every metre, smoothed ±3 m) and its bends: made when you come near
    let sledT = null;
    function sledTrack() {
      if (sledT) return sledT;const L = sledLine.L, n = Math.ceil(L) + 1, h = new Float32Array(n), hs = new Float32Array(n);
      for (let i = 0; i < n; i++) {const p = sledLine.at(i);h[i] = ground(p.x, p.s);}
      for (let i = 0; i < n; i++) {let a = 0;for (let k = -3; k <= 3; k++) a += h[clamp(i + k, 0, n - 1)];hs[i] = a / 7 + .12;}
      const head = a => {const p = sledLine.at(a);return Math.atan2(p.ux, -p.us);};
      sledT = {L, half: WS.SLED.half, h: a => {const f = clamp(a, 0, n - 1.001), i = Math.floor(f), t = f - i;return hs[i] + (hs[i + 1] - hs[i]) * t;}, k: a => wrap(head(a + 3) - head(a - 3)) / 6};
      return sledT;
    }
    let range = null;// the meshes: mats, plates, discs (instanced), the berm
    const DISC_W = new T.Color(0xf4f4f4), DISC_B = new T.Color(0x111214);
    function buildRange() {
      const M = materials(), grp = new T.Group();grp.name = 'Biathlon range';
      const ry = yawAlong(R.c[0], R.c[1], R.u[0], R.u[1]), mats = [], plates = [], berm = [];
      for (const L of R.lanes) {
        const m = toW(L.mat[0], L.mat[1]), t = toW(L.target[0], L.target[1]), gm = ground(L.mat[0], L.mat[1]), gt = ground(L.target[0], L.target[1]);
        mats.push([m.x, gm + .03, m.z, 1.6, .06, 2.0, ry]);
        plates.push([t.x, gt + .5, t.z, 1.15, .8, .12, ry]);
        L.y = gt + .62;L.my = gm;
      }
      // a low berm behind the targets (the bullet catcher)
      const bc = [R.c[0] + R.n[0] * (R.fire + 54), R.c[1] + R.n[1] * (R.fire + 54)], bw = toW(bc[0], bc[1]);berm.push([bw.x, ground(bc[0], bc[1]) + 1.2, bw.z, R.lanes.length * 2.6 + 6, 2.6, 2.4, ry]);
      for (const [list, mat, name] of [[mats, M.mat, 'Shooting mats'], [plates, M.white, 'Target plates'], [berm, M.berm, 'Range berm']]) {const mesh = boxes(list, mat, name, name !== 'Shooting mats');if (mesh) grp.add(mesh);}
      // the discs: 5 per lane, facing the firing line (black; white when hit)
      const dg = new T.CircleGeometry(WS.DISC.r, 14), di = new T.InstancedMesh(dg, new T.MeshStandardMaterial({color: 0xffffff, roughness: .8}), R.lanes.length * 5);
      const M4 = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), ONE = new T.Vector3(1, 1, 1);
      // (a disc's face toward the firing line: -n; the plate's front face is 6 cm in front of its middle)
      const face = Math.atan2(-(toW(R.c[0] - R.n[0], R.c[1] - R.n[1]).x - toW(R.c[0], R.c[1]).x), -(toW(R.c[0] - R.n[0], R.c[1] - R.n[1]).z - toW(R.c[0], R.c[1]).z));
      R.lanes.forEach((L, li) => {
        for (let k = 0; k < 5; k++) {
          const off = WS.discX(k), x = L.target[0] + R.u[0] * off - R.n[0] * .065, s = L.target[1] + R.u[1] * off - R.n[1] * .065, w = toW(x, s);
          Q.setFromAxisAngle(V.set(0, 1, 0), face + Math.PI);M4.compose(V.set(w.x, L.y, w.z), Q, ONE);di.setMatrixAt(li * 5 + k, M4);di.setColorAt(li * 5 + k, DISC_B);
        }
      });
      di.name = 'Target discs';di.userData.noMerge = true;grp.add(di);near.add(grp);
      range = {grp, discs: di};
    }
    const setDisc = (lane, k, hit) => {if (!range) return;range.discs.setColorAt(lane * 5 + k, hit ? DISC_W : DISC_B);range.discs.instanceColor.needsUpdate = true;};

    // ---------------- Building near, freeing far ----------------
    let checkT = 0;const camL = {x: 0, s: 0};
    function areas(force) {
      const snow = open.snow;
      // Tryvann's snow (built within 900 m while the park is open, freed beyond 1400 m)
      const dt = distBox(tryBox, camL.x, camL.s);
      if (!tryv && snow && dt < 900) buildTryvann();else if (tryv && (!snow || dt > 1400)) {disposeObj(tryv.mesh);tryv = null;}
      if (tryv && !tryv.mesh && snowWorld < .6) buildTryvannMesh();else if (tryv && tryv.mesh && snowWorld > .8) {disposeObj(tryv.mesh);tryv.mesh = null;tryv.tris = 0;}
      for (const r of ribbons) {
        const d = distBox(r.box, camL.x, camL.s);
        if (!r.obj && snow && d < 700) {r.obj = ribbon(r.ln, r.w, r.lift, materials()[r.mat], `Snow: ${r.key}`);near.add(r.obj);}
        else if (r.obj && (!snow || d > 1000)) {disposeObj(r.obj);r.obj = null;}
        if (r.key === 'sled' && d > 1000 && sledT && !(ride && ride.kind === 'sled')) sledT = null;
      }
      const dr = Math.hypot(R.c[0] - camL.x, R.c[1] - camL.s);
      if (!range && dr < 600) buildRange();else if (range && dr > 900 && !(ride && ride.race)) {disposeObj(range.grp);range = null;}
      for (const g of SIGNS) {const d = Math.hypot(g.at.x - camL.x, g.at.s - camL.s);if (!g.obj && d < 350) buildSign(g);else if (g.obj && d > 500) {disposeObj(g.obj);g.obj = null;}}
      void force;
    }

    // ---------------- The ride ----------------
    let testFire = false;// (the browser check fires the rifle through test.fire())
    let ride = null;// {kind: 'alpine' | 'lift' | 'sled' | 'xc', ...}
    let cam = 0, camInit = false, lookYaw = 0, lookPitch = 0;const camPos = new T.Vector3(), tmp = new T.Vector3();
    let ownGear = null, ownAvRef = null, ownKey = '', ownVisible = true;
    const hud = doc ? Object.assign(doc.createElement('div'), {id: 'wnHud'}) : null, board = doc ? Object.assign(doc.createElement('div'), {id: 'wnBoard'}) : null, scope = doc ? Object.assign(doc.createElement('div'), {id: 'wnScope'}) : null;
    const css = 'position:fixed;left:50%;transform:translateX(-50%);z-index:30;font:600 15px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;';
    if (hud) {hud.style.cssText = css + 'top:14px;text-align:center;background:rgba(10,20,35,.62);border-radius:10px;padding:8px 16px;min-width:320px;';hud.hidden = true;doc.body.appendChild(hud);}
    if (board) {board.style.cssText = css + 'top:9%;width:min(560px,92vw);background:rgba(8,16,30,.9);border:2px solid #1565c0;border-radius:12px;padding:14px 20px;';board.hidden = true;doc.body.appendChild(board);}
    if (scope) {scope.style.cssText = 'position:fixed;inset:0;z-index:29;pointer-events:none;background:radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 26vh, rgba(0,0,0,.94) 26.4vh);';scope.innerHTML = '<div style="position:absolute;left:50%;top:50%;width:52.8vh;height:52.8vh;transform:translate(-50%,-50%);border-radius:50%;box-shadow:inset 0 0 0 3px rgba(20,20,20,.9),inset 0 0 40px rgba(0,0,0,.6)"></div><div style="position:absolute;left:50%;top:50%;width:13vh;height:13vh;transform:translate(-50%,-50%);border-radius:50%;border:2px solid rgba(15,15,15,.85)"></div>';scope.hidden = true;doc.body.appendChild(scope);}
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]), ft = WS.fmt;
    const say = (R0, msg, t = 2.5) => {R0.msg = msg;R0.msgT = t;};

    // a skier (SkiSlope's state) on the ground or snow here
    const envAlpine = {
      h: (x, s) => onTrySnow(x, s) ? ground(x, s) + DEPTH : ground(x, s) + (snowWorld > .3 ? DEPTH * snowWorld : 0),
      mu: (x, s) => onTrySnow(x, s) ? .05 : snowWorld > .3 ? .11 : .55,
      hit: (x, s, y) => {if (!o.hits) return false;const w = toW(x, s);return o.hits(w.x, w.z, y + .35, y + 1.6);}
    };
    // cross-country: on a round's line (the track) good glide; beside it powder (winter) or grass (summer: roller skis on the track)
    const onTrack = (x, s) => {for (const r of rounds) {const b = ribbons[r.i + 1].box;if (distBox(b, x, s) > 6) continue;}return trackNear(x, s) < 3;};
    let trackHint = {r: -1, a: 0};
    function trackNear(x, s) {
      // the nearest round line within 8 m (with the last answer as a hint): distance
      let best = Infinity;
      for (const r of rounds) {if (distBox(ribbons[r.i + 1].box, x, s) > 8) continue;const pr = r.ln.project(x, s, trackHint.r === r.i ? trackHint.a : undefined);if (Math.abs(pr.o) < best) {best = Math.abs(pr.o);trackHint = {r: r.i, a: pr.a};}}
      if (Math.hypot(x - R.penC[0], s - R.penC[1]) < 45) {const pr = penLine.project(x, s);best = Math.min(best, Math.abs(pr.o));}
      return best;
    }
    const envXC = {
      h: (x, s) => ground(x, s) + (open.snow ? .12 : 0),
      mu: (x, s) => open.snow ? (trackNear(x, s) < 2.5 ? .035 : .09) : (trackNear(x, s) < 2.5 ? .03 : .35),
      hit: envAlpine.hit
    };
    void onTrack;

    function beginAlpine(x, s, yaw) {
      const S = SS.skier({x, s, yaw});S.y = envAlpine.h(x, s);
      ride = {kind: 'alpine', S, msg: '', msgT: 0, help: 6, fromTop: 0};camInit = false;lookYaw = lookPitch = 0;if (hud) hud.hidden = false;if (board) board.hidden = true;return ride;
    }
    function startLift(l) {
      readyLift(l);const p = liftAt(l, 0);if (!ride || ride.kind !== 'alpine') beginAlpine(p.x, p.s, p.yaw);
      const chair = l.chair ? chairMesh() : null;
      ride = {kind: 'lift', l, d: 0, S: ride.S, prev: ride, chair, msg: '', msgT: 0};ride.S.vx = ride.S.vs = ride.S.vy = 0;ride.S.fall = 0;ride.S.air = false;camInit = false;audio.sfx('click');
      if (!l.chair) {const M = materials();ride.rod = new T.Mesh(new T.CylinderGeometry(.012, .012, 1, 4).translate(0, -.5, 0), M.steel);ride.bar = new T.Mesh(new T.BoxGeometry(.62, .045, .045), M.steel);near.add(ride.rod, ride.bar);}
      return true;
    }
    // A four-seat chair: the hanger, the seat, the back, the foot bar (yours only: the landmark's chairs stand still)
    function chairMesh() {
      const M = materials(), g = new T.Group();g.name = 'Your chair';
      const add = (geo, mat, x, y, z) => {const m = new T.Mesh(geo, mat);m.position.set(x, y, z);m.castShadow = true;g.add(m);};
      add(new T.CylinderGeometry(.04, .04, 2.4, 6), M.steel, 0, 1.2, 0);add(new T.BoxGeometry(1.9, .08, .55), M.seat, 0, 0, .05);add(new T.BoxGeometry(1.9, .6, .06), M.seat, 0, .32, .3);
      add(new T.BoxGeometry(1.9, .04, .04), M.steel, 0, .45, -.45);add(new T.BoxGeometry(.06, .06, 2.0), M.steel, .98, .25, -.25);
      near.add(g);return g;
    }
    function liftTick(dt, input, camera) {
      const Rd = ride, l = Rd.l, S = Rd.S, fast = input.held && input.held.cross, v = (l.chair ? CHAIR_V : DRAG_V) * (fast ? 5 : 1);
      Rd.d = Math.min(l.L - 2, Rd.d + v * dt);const q = liftAt(l, Rd.d);
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.6, 2.6);
      if (l.chair) {
        const seat = q.y - 2.4 - .1, w = toW(q.x, q.s);S.x = q.x;S.s = q.s;S.yaw = q.yaw;S.y = seat - .62;S.v = v;
        Rd.chair.position.set(w.x, seat, w.z);Rd.chair.rotation.y = worldYaw(q.x, q.s, q.yaw);
      } else {
        S.x = q.x;S.s = q.s;S.yaw = q.yaw;S.y = envAlpine.h(q.x, q.s);S.v = v;
        const w = toW(q.x, q.s), hip = S.y + .85;Rd.rod.scale.set(1, Math.max(.3, q.y - hip), 1);Rd.rod.position.set(w.x, q.y, w.z);Rd.bar.position.set(w.x, hip, w.z);Rd.bar.rotation.y = worldYaw(q.x, q.s, q.yaw);
        if (input.pressed.has('circle')) {endLift();ride = Rd.prev;ride.S = S;say(ride, 'You let go of the lift');return frame(dt, camera);}
      }
      if (Rd.d >= l.L - 2) {liftEnd();return frame(dt, camera);}
      if (hud) {hud.hidden = false;hud.innerHTML = `${l.chair ? 'Chairlift' : 'Drag lift'} · ${esc(l.name)} · ${Math.round(l.L - Rd.d)} m to the top<div style="font-size:13px;opacity:.85;margin-top:3px">hold ✕ faster${l.chair ? '' : ' · ○ let go'} · right stick look round</div>`;}
      if (audio.skiHiss) audio.skiHiss(l.chair ? 0 : .18);
      return frame(dt, camera);
    }
    function endLift() {const Rd = ride;if (Rd.chair) disposeObj(Rd.chair);if (Rd.rod) {disposeObj(Rd.rod);disposeObj(Rd.bar);}Rd.chair = Rd.rod = Rd.bar = null;}
    function liftEnd() {
      const Rd = ride, l = Rd.l, top = liftAt(l, l.L);endLift();
      let x = top.x + top.ux * 7, s = top.s + top.us * 7;orientPistes();
      let best = null;for (const p of pistes) {const q = p.ln.at(0), d = Math.hypot(q.x - x, q.s - s);if (d < 120 && (!best || d < best.d)) best = {d, p};}
      const below = pistes.filter(p => Math.hypot(p.ln.at(0).x - x, p.ln.at(0).s - s) < 120).map(p => p.name).filter((n, i, a) => a.indexOf(n) === i);
      // set down at the start of the nearest slope (the ground round a top station can be built over), facing down it
      if (best) {const q = best.p.ln.at(Math.min(6, best.p.ln.L / 2));x = q.x;s = q.s;}
      const aim = best ? best.p.ln.at(Math.min(30, best.p.ln.L)) : {x: x + top.ux * 10, s: s + top.us * 10}, yaw = Math.atan2(aim.x - x, -(aim.s - s));
      const S = Rd.S;Object.assign(S, SS.skier({x, s, yaw}));S.y = envAlpine.h(x, s);
      ride = Rd.prev && Rd.prev.kind === 'alpine' ? Rd.prev : beginAlpine(x, s, yaw);ride.S = S;ride.fromTop = 1;camInit = false;
      say(ride, `The top of ${l.name}${below.length ? ` · below you: ${below.map(n => {const p = pistes.find(q => q.name === n);return `${n} (${WS.GRADES[p.grade].name})`;}).join(', ')}` : ''}`, 5);audio.sfx('click');
    }
    function pisteAt(x, s) {let best = null;for (const p of pistes) {if (Math.abs(p.ln.at(p.ln.L / 2).x - x) > p.ln.L && Math.abs(p.ln.at(p.ln.L / 2).s - s) > p.ln.L) continue;const pr = p.ln.project(x, s);if (Math.abs(pr.o) < p.w / 2 + 3 && pr.a > -3 && pr.a < p.ln.L + 3 && (!best || Math.abs(pr.o) < best.o)) best = {p, o: Math.abs(pr.o)};}return best ? best.p : null;}
    function nearLiftBottom(x, s, r = 10) {for (const l of tryLifts) {const b = liftBottom(l);if (Math.hypot(b.x - x, b.s - s) < r) return l;}return null;}
    const hasCard = () => save.card === today();
    function buyCard(then) {
      if (hasCard()) {then();return true;}
      if (o.pay && !o.pay(CARD)) {o.notice && o.notice(`A day card with ski hire costs ${CARD} kr: not enough money`, 3);return false;}
      save = {...save, card: today()};keep();audio.sfx('register');o.notice && o.notice(`Day card and skis hired: ${CARD} kr (all day, every lift)`, 3.5);then();return true;
    }

    // --- cross-country / biathlon ---
    function beginXC(x, s, yaw, opts = {}) {
      const S = SS.skier({x, s, yaw});S.y = envXC.h(x, s);
      ride = {kind: 'xc', S, N: WS.nordic(), cyc: 0, phase: 'stride', lastStroke: -9, strokes: [], t: 0, round: null, race: null, msg: '', msgT: 0, help: 7, rating: '', ratingT: 0, trig: {l: 0, r: 0}, bia: !!opts.bia};
      camInit = false;lookYaw = lookPitch = 0;if (hud) hud.hidden = false;if (board) board.hidden = true;return ride;
    }
    function startRound(r) {
      const p = r.ln.at(0), q = r.ln.at(6), yaw = Math.atan2(q.x - p.x, -(q.s - p.s));
      beginXC(p.x, p.s, yaw, {bia: r.bia});ride.round = {r, lap: WS.lap(r.ln.L, true), a: 0, state: 'ready', t: 0};
      say(ride, `${r.name}: ${r.km.toFixed(1)} km · the clock starts with your first stroke`, 5);return ride;
    }
    function startRace() {
      const r = rounds[D.bia.loop];startRound(r);ride.bia = true;
      ride.race = {stage: 0, phase: 'ski', misses: 0, penLeft: 0, pen: null, shots: [], hits: 0};
      for (let li = 0; li < R.lanes.length; li++) for (let k = 0; k < 5; k++) setDisc(li, k, false);
      say(ride, `Biathlon sprint: 3 laps of ${Math.round(r.ln.L)} m · prone after lap 1, standing after lap 2 · each miss: 150 m of penalty loop (2 rounds of the oval)`, 6);
    }
    function nearestLane(x, s) {let best = null;R.lanes.forEach((L, i) => {const d = Math.hypot(L.mat[0] - x, L.mat[1] - s);if (!best || d < best.d) best = {d, i, L};});return best;}
    function beginShoot(lane, posture, practice) {
      const Rd = ride;Rd.shoot = {lane, posture, shots: 0, hits: [0, 0, 0, 0, 0], ax: -.3 + Math.random() * .15, ay: -.18 + Math.random() * .08, t: 0, hold: 0, done: 0, practice, flash: 0};
      for (let k = 0; k < 5; k++) setDisc(lane, k, false);
      const L = R.lanes[lane], S = Rd.S;S.x = L.mat[0];S.s = L.mat[1];S.vx = S.vs = 0;S.yaw = Math.atan2(R.n[0], -R.n[1]);S.y = ground(S.x, S.s);
      if (scope) scope.hidden = false;audio.sfx('click');
    }
    function endShoot() {const Rd = ride;if (scope) scope.hidden = true;const sh = Rd.shoot;Rd.shoot = null;if (o.camera && o.camera.fov !== 70) {o.camera.fov = 70;o.camera.updateProjectionMatrix();}return sh;}
    // the sight: aim on the target plane (x along the plate, y up), the sway from your pulse, R2 fires
    function shootTick(dt, input, camera) {
      const Rd = ride, sh = Rd.shoot, L = R.lanes[sh.lane], p = input.pressed;sh.t += dt;
      const mv = input.move || {x: 0, y: 0}, lk = input.look || {x: 0, y: 0}, ms = input.mouse || {dx: 0, dy: 0};
      sh.ax += ((lk.x + mv.x * .6) * .32 * dt) + ms.dx * .00045;sh.ay -= ((lk.y + mv.y * .6) * .32 * dt) + ms.dy * .00045;sh.ax = clamp(sh.ax, -1.2, 1.2);sh.ay = clamp(sh.ay, -.8, .8);
      const holding = (input.l2 || 0) > .4 || (input.held && input.held.l1);sh.hold = holding ? sh.hold + dt : 0;if (sh.hold > 9) {sh.hold = 0;say(Rd, 'You had to breathe!', 1.5);}
      Rd.N.hr += (70 - Rd.N.hr) * (1 - Math.exp(-dt / 22));// the pulse falls while you lie still
      const [sx, sy] = WS.sway(sh.t + Rd.t, Rd.N.hr, sh.posture, sh.hold), px = sh.ax + sx, py = sh.ay + sy;
      const fire = ((input.r2 || 0) > .5 && !(sh.trig > .5)) || testFire;sh.trig = input.r2 || 0;testFire = false;
      if ((fire || p.has('mouseLeft')) && sh.shots < 5 && sh.done <= 0) {
        sh.shots++;const k = WS.hitDisc(px, py, sh.posture);audio.sfx('airgun');sh.flash = .08;
        if (k >= 0 && !sh.hits[k]) {sh.hits[k] = 1;setDisc(sh.lane, k, true);audio.sfx('pingHit');}
        if (sh.shots >= 5) sh.done = 1.2;
      }
      if (sh.done > 0) {sh.done -= dt;if (sh.done <= 0) return finishShoot(dt, camera);}
      if (p.has('circle') && (sh.practice || Rd.race === null)) {endShoot();return frame(dt, camera);}
      // the camera: the eye over the mat, looking at the aim point (the target plate's middle + aim + sway)
      const eyeY = (L.my || ground(L.mat[0], L.mat[1])) + (sh.posture === 'prone' ? .42 : 1.55), e = toW(L.mat[0] - R.n[0] * .3, L.mat[1] - R.n[1] * .3);
      const tx = L.target[0] + R.u[0] * px, ts = L.target[1] + R.u[1] * px, tw = toW(tx, ts);
      camera.position.set(e.x, eyeY, e.z);camera.lookAt(tw.x, L.y + py, tw.z);if (camera.fov !== 2.3) {camera.fov = 2.3;camera.updateProjectionMatrix();}
      ownVisible = false;
      if (hud) {const dots = `${sh.shots}/5`, hit = sh.hits.reduce((a, b) => a + b, 0);
        hud.hidden = false;hud.innerHTML = `${Rd.msgT > 0 ? `<div style="font-size:18px;color:#ffd54f">${esc(Rd.msg)}</div>` : ''}<div>${sh.posture === 'prone' ? 'Prone' : 'Standing'} · lane ${L.n} · shots ${dots} · hits ${hit}${Rd.race ? ` · race ${ft(Rd.round.t)}` : ''}</div><div style="font-size:13px;opacity:.85;margin-top:3px">right stick aim · hold L2 breathe in (steadier) · R2 fire · pulse ${Math.round(Rd.N.hr)}${sh.practice ? ' · ○ stop' : ''}</div>`;}
      Rd.msgT = Math.max(0, Rd.msgT - dt);if (Rd.round && Rd.round.state === 'running') Rd.round.t += dt;
      const S = Rd.S;return {x: toW(S.x, S.s).x, y: S.y, z: toW(S.x, S.s).z, yaw: worldYaw(S.x, S.s, S.yaw)};
    }
    function finishShoot(dt, camera) {
      const Rd = ride, sh = endShoot(), hits = sh.hits.reduce((a, b) => a + b, 0), miss = 5 - hits;
      if (Rd.race) {
        const rc = Rd.race;rc.misses += miss;rc.hits += hits;rc.shots.push(hits);rc.stage++;
        if (miss) {rc.phase = 'penalty';rc.penLeft = miss * Math.round(WS.RACE.penalty / WS.RACE.oval);rc.pen = WS.lap(penLine.L, true, 12);say(Rd, `${hits} of 5: ${rc.penLeft} rounds of the penalty oval (beyond the targets: ski round the range)`, 4);if (o.waypoint) o.waypoint(R.penC[0], R.penC[1]);}
        else {rc.phase = 'ski';Rd.round.lap.reset(rc.stage);say(Rd, 'Clean! 5 of 5 · off you go', 3);audio.sfx('crowd', {gain: .5});}
      } else say(Rd, `${hits} of 5 ${sh.posture}${hits === 5 ? ' · clean!' : ''} · △ changes prone / standing · □ shoot again`, 4);
      Rd.lastShoot = {lane: sh.lane, posture: sh.posture};
      return frame(dt, camera);
    }

    // --- the toboggan ---
    function startSled() {
      const T0 = sledTrack(), S = WS.sled();S.a = .5;ride = {kind: 'sled', S, T: T0, run: {state: 'ready', t: 0}, msg: '', msgT: 0, help: 8, push: 0};
      camInit = false;lookYaw = lookPitch = 0;if (hud) hud.hidden = false;if (board) board.hidden = true;
      say(ride, 'Korketrekkeren: 1.9 km and 200 m down to Midtstuen · ✕ or left stick ↑ push off: the clock starts', 5);
      return ride;
    }
    const sledPos = Rd => {const S = Rd.S, p = sledLine.at(S.a);return {x: p.x - p.us * S.o, s: p.s + p.ux * S.o, y: Rd.T.h(S.a), yaw: Math.atan2(p.ux, -p.us) + clamp(S.vo * .15, -.5, .5), ux: p.ux, us: p.us};};
    function sledTick(dt, input, camera) {
      const Rd = ride, S = Rd.S, p = input.pressed, mv = input.move || {x: 0, y: 0};
      if (p.has('r3') || p.has('view')) {cam = (cam + 1) % 2;camInit = false;}
      look(dt, input);
      if (Rd.board) {
        if (p.has('cross')) {endBoard();const st = SPOT.frogner;o.notice && o.notice('Line 1 from Midtstuen back up to Frognerseteren (the ride is skipped)', 4);audio.sfx('tramBell');finish({x: st.x, s: st.s, yaw: 0});return {done: true, at: atLocal(SPOT.sled.x + 2, SPOT.sled.s + 2, Math.PI)};}
        if (p.has('circle')) {endBoard();const pos = sledPos(Rd);finish(null);if (o.waypoint) o.waypoint(SPOT.midtstuen.x, SPOT.midtstuen.s);o.notice && o.notice('Midtstuen station is down the road (waypoint): line 1 goes back up to Frognerseteren', 4);return {done: true, at: atLocal(pos.x + pos.us * 2, pos.s - pos.ux * 2, 0)};}
        return frame(dt, camera);
      }
      if (p.has('circle') && S.v < 2) {const pos = sledPos(Rd);finish(null);return {done: true, at: atLocal(pos.x - pos.us * 1.5, pos.s + pos.ux * 1.5, 0)};}
      const inp = {steer: clamp(mv.x, -1, 1), brake: Math.max(input.l2 || 0, mv.y > .35 ? (mv.y - .35) / .65 : 0), tuck: Math.max(input.r2 || 0, input.held && input.held.l3 ? 1 : 0), push: (input.held && input.held.cross) || mv.y < -.5};
      if (Rd.run.state === 'ready' && inp.push) {Rd.run.state = 'running';audio.sfx('beep');say(Rd, 'Go!', 1);}
      if (Rd.run.state !== 'ready') {
        const n = Math.max(1, Math.ceil(dt / (1 / 120)));
        for (let i = 0; i < n; i++) for (const e of WS.sledStep(S, dt / n, inp, {...Rd.T, mu: open.snow ? WS.SLED.mu : WS.SLED.muSummer})) {
          if (e.type === 'crash') {say(Rd, 'Off the track! Into the snow bank', 2);audio.sfx('skiLand', {gain: 1.1});}
          else if (e.type === 'scrape') audio.sfx('skiSpray');
          else if (e.type === 'end' && Rd.run.state === 'running') sledFinish();
        }
        if (Rd.run.state === 'running') Rd.run.t += dt;
      }
      if (audio.skiHiss) audio.skiHiss(clamp(S.v / 16, 0, 1) * .8);if (audio.rush) audio.rush(clamp((S.v - 8) / 14, 0, 1) * .6);
      Rd.msgT = Math.max(0, Rd.msgT - dt);Rd.help = Math.max(0, Rd.help - dt);
      if (hud && !Rd.board) {
        const msg = Rd.msgT > 0 ? `<div style="font-size:19px;color:${/Off|snow bank/.test(Rd.msg) ? '#ef5350' : '#ffd54f'}">${esc(Rd.msg)}</div>` : '', b = save.best.sled;
        hud.innerHTML = `${msg}<div><span style="font-size:24px;font-variant-numeric:tabular-nums">${ft(Rd.run.t)}</span> · ${(S.v * 3.6).toFixed(0)} km/h · ${Math.round(Rd.T.L - S.a)} m to go${b ? ` · best ${ft(b.t)}` : ''}</div><div style="font-size:13px;opacity:.85;margin-top:3px">${Rd.help > 0 || Rd.run.state === 'ready' ? 'left stick lean into the bends · L2 brake · R2 lie back (faster) · ✕ push · ○ get off (slow)' : S.v < 2 ? '✕ push · ○ get off' : ''}</div>`;
      }
      return frame(dt, camera);
    }
    function sledFinish() {
      const Rd = ride, t = Rd.run.t;Rd.run.state = 'done';
      const rec = WS.record(save, 'sled', t, Rd.S.crashes, new Date().toISOString());save = rec.save;keep();
      for (const b of WS.badgesFor('sled', t)) o.markBadge && o.markBadge(b);
      const kr = WS.prize('sled', t);if (kr && o.earn) o.earn(kr, `Korketrekkeren in ${ft(t)}`);audio.sfx('ding');
      showBoard('KORKETREKKEREN · Frognerseteren → Midtstuen', t, rec.isBest, `${Rd.S.crashes ? `${Rd.S.crashes} time${Rd.S.crashes > 1 ? 's' : ''} in the snow bank · ` : ''}top speed ${(Rd.S.top * 3.6).toFixed(0)} km/h`, 'sled', kr, '✕ Line 1 back up to Frognerseteren · ○ Get off (Midtstuen station is down the road)');
    }

    // --- the board ---
    function lobbyBest(key, mine) {let best = mine > 0 ? {name: o.myName ? o.myName() : 'You', t: mine} : null;for (const r of o.lobby ? o.lobby() : []) {const t = r.st && +r.st[key];if (t > 0 && (!best || t < best.t)) best = {name: r.name, t};}return best;}
    function showBoard(title, t, isBest, line, kind, kr, keys) {
      const Rd = ride;Rd.board = true;if (!board) return;const b = save.best[kind], td = save.today && save.today.date === today() ? save.today[kind] : 0;
      const lead = kind === 'sled' ? lobbyBest('kkb', td) : kind === 'bia' ? lobbyBest('bib', td) : null;
      board.innerHTML = `<div style="font-size:13px;opacity:.8">${esc(title)}</div><div style="font-size:36px;font-weight:800;margin:2px 0">${ft(t)} ${isBest ? '<span style="color:#ffd54f;font-size:18px">personal best!</span>' : ''}</div><div>${line}</div>
        <div style="margin-top:8px;font-size:14px"><b>Your best</b>: ${b ? ft(b.t) : '–'} · times: ${save.n[kind] || 0}${lead ? `<br><b>Best today in this lobby</b>: <span data-raw>${esc(lead.name)}</span>, ${ft(lead.t)}` : ''}${kr ? `<br>Prize money: ${kr} kr` : ''}</div>
        <div style="margin-top:10px;text-align:center">${keys}</div>`;
      board.hidden = false;if (hud) hud.hidden = true;
    }
    const endBoard = () => {if (ride) ride.board = false;if (board) board.hidden = true;};

    // --- the cross-country tick (rounds and the biathlon race) ---
    function xcTick(dt, input, camera) {
      const Rd = ride, S = Rd.S, p = input.pressed, mv = input.move || {x: 0, y: 0};Rd.t += dt;
      if (Rd.shoot) return shootTick(dt, input, camera);
      if (p.has('r3') || p.has('view')) {cam = (cam + 1) % 2;camInit = false;}
      look(dt, input);
      if (Rd.board) {
        if (p.has('cross')) {endBoard();if (Rd.race) startRace();else if (Rd.round) startRound(Rd.round.r);return frame(dt, camera);}
        if (p.has('circle')) {endBoard();Rd.round = null;Rd.race = null;return frame(dt, camera);}
        return frame(dt, camera);
      }
      // □: shoot at a mat (in the race's range phase, or practice), a round's start
      const lane = nearestLane(S.x, S.s), atMat = lane && lane.d < 3 && S.v < 1.6;
      if (p.has('square') && atMat) {
        if (Rd.race && Rd.race.phase === 'range') {beginShoot(lane.i, WS.RACE.stages[Rd.race.stage] || 'standing', false);return shootTick(0, input, camera);}
        if (!Rd.race) {const post = Rd.lastShoot && Rd.lastShoot.lane === lane.i ? Rd.lastShoot.posture : 'prone';beginShoot(lane.i, post, true);return shootTick(0, input, camera);}
      }
      if (p.has('triangle') && atMat && !Rd.race && Rd.lastShoot) {Rd.lastShoot.posture = Rd.lastShoot.posture === 'prone' ? 'standing' : 'prone';say(Rd, `Shooting practice: ${Rd.lastShoot.posture} · □ shoot`, 2);}
      if (p.has('circle')) {
        if (Rd.round && Rd.round.state === 'running') {Rd.round = null;Rd.race = null;say(Rd, 'Round given up', 2);}
        else if (S.v < 2.5) {const at = feet(S);finish(null);return {done: true, at: {x: at.x, y: ground(S.x, S.s) + .05, z: at.z, yaw: worldYaw(S.x, S.s, S.yaw)}};}
        else say(Rd, 'Slow down to take your skis off', 2);
      }
      // strokes: L2 / R2 (or L1 / R1) in turn = the diagonal stride; ✕ = double poling
      const edge = (k, v) => {const was = Rd.trig[k];Rd.trig[k] = v;return v > .55 && was <= .55;};
      const left = edge('l', input.l2 || 0) || p.has('l1'), right = edge('r', input.r2 || 0) || p.has('r1') || p.has('cast'), pole = p.has('cross');
      const fx = Math.sin(S.yaw), fs = -Math.cos(S.yaw), grade = (envXC.h(S.x + fx, S.s + fs) - envXC.h(S.x - fx, S.s - fs)) / 2;
      const doStroke = (kind, side) => {
        if (S.fall || S.air) return;
        const st = WS.stroke(Rd.N, kind, side, Rd.t, S.v, grade), v = Math.hypot(S.vx, S.vs);
        if (v > .2 && (S.vx * fx + S.vs * fs) > 0) {S.vx += S.vx / v * st.dv;S.vs += S.vs / v * st.dv;} else {S.vx += fx * st.dv;S.vs += fs * st.dv;}
        Rd.lastStroke = Rd.t;Rd.phase = kind;Rd.cyc = kind === 'pole' ? 0 : side < 0 ? 0 : .5;Rd.rating = st.rating;Rd.ratingT = 1.2;Rd.strokes.push(Rd.t);
        audio.sfx('pole', {gain: .5});
        if (Rd.round && Rd.round.state === 'ready') {Rd.round.state = 'running';audio.sfx('beep');say(Rd, 'Go! The clock runs', 1.2);}
      };
      if (pole) doStroke('pole', 0);else if (left) doStroke('stride', -1);else if (right) doStroke('stride', 1);
      while (Rd.strokes.length && Rd.strokes[0] < Rd.t - 3) Rd.strokes.shift();
      WS.heart(Rd.N, dt, clamp(Rd.strokes.length / 5 * (1 + Math.max(0, grade) * 4), 0, 1));
      // steering: the stick, or (let go) keep to the track ahead
      let steer = clamp(mv.x, -1, 1);
      const lineR = Rd.race && Rd.race.phase === 'penalty' ? {ln: penLine} : Rd.round ? Rd.round.r : null;
      if (Math.abs(mv.x) < .2 && lineR) {
        const pr = lineR.ln.project(S.x, S.s, Rd.round && lineR === Rd.round.r ? Rd.round.a : undefined);
        if (Math.abs(pr.o) < 10 && S.v > .3) {const q = lineR.ln.at(pr.a + 7 + S.v * .6), want = Math.atan2(q.x - S.x, -(q.s - S.s));steer = clamp(wrap(want - S.yaw) * 2.2, -1, 1) * .9;}
      } else if (Math.abs(mv.x) < .2 && S.v > .3) {
        // free skiing: keep to the nearest track
        const d = trackNear(S.x, S.s);if (d < 6 && trackHint.r >= 0) {const r = rounds[trackHint.r], pr = r.ln.project(S.x, S.s, trackHint.a), q1 = r.ln.at(pr.a + 8), q0 = r.ln.at(pr.a - 8);const fwd = (q1.x - q0.x) * fx + (q1.s - q0.s) * fs > 0 ? q1 : q0, want = Math.atan2(fwd.x - S.x, -(fwd.s - S.s));steer = clamp(wrap(want - S.yaw) * 2.2, -1, 1) * .9;}
      }
      const inp = {steer, tuck: input.held && input.held.l3 ? 1 : 0, brake: mv.y > .35 ? (mv.y - .35) / .65 : 0, push: 0};
      const n = Math.max(1, Math.ceil(dt / (1 / 120)));
      for (let i = 0; i < n; i++) for (const e of SS.step(S, dt / n, inp, envXC)) if (e.type === 'fall') {say(Rd, e.why === 'crash' ? 'Crash!' : `Fall: ${e.why}`, 2);audio.sfx('skiLand', {gain: 1});}
      // grip wax (and the herring-bone): a kick does not slide back uphill
      {const vf = S.vx * fx + S.vs * fs;if (vf < 0 && grade > 0 && Rd.t - Rd.lastStroke < 1.5) {S.vx -= fx * vf;S.vs -= fs * vf;}}
      // the stroke's animation cycle
      Rd.cyc = (Rd.cyc + dt / (Rd.phase === 'pole' ? WS.RHYTHM.pole.ideal * 2 : WS.RHYTHM.stride.ideal * 2)) % 1;
      if (Rd.t - Rd.lastStroke > 1.4) Rd.phase = 'glide';
      // the round and the race
      const rd = Rd.round;
      if (rd && rd.state === 'running') {
        rd.t += dt;const rc = Rd.race;
        if (!rc || rc.phase === 'ski') {
          let pr = rd.r.ln.project(S.x, S.s, rd.a);if (rd.a > rd.r.ln.L - 40) {const p0 = rd.r.ln.project(S.x, S.s, 0);if (Math.abs(p0.o) < Math.abs(pr.o)) pr = p0;}
          rd.a = pr.a;const ev = rd.lap.tick(pr.a, pr.o);
          if (rd.lap.off && !Rd.offT) {Rd.offT = 3;say(Rd, 'Back to the track: the round only counts on it', 2.5);}
          if (ev === 'lap') {
            if (rc && rd.lap.laps < WS.RACE.laps) {rc.phase = 'range';const L = R.lanes[Math.floor(R.lanes.length / 2)];if (o.waypoint) o.waypoint(L.mat[0], L.mat[1]);say(Rd, `Lap ${rd.lap.laps} done · to the range: stop on a mat, □ shoot ${WS.RACE.stages[rc.stage]}`, 5);audio.sfx('beep');}
            else roundFinish();
          }
        } else if (rc.phase === 'penalty') {
          const pr = penLine.project(S.x, S.s);if (rc.pen.tick(pr.a, pr.o) === 'lap') {rc.penLeft--;audio.sfx('beep');if (rc.penLeft <= 0) {rc.phase = 'ski';rd.lap.reset(rc.stage);if (o.waypoint) o.waypoint(null);say(Rd, 'Penalty done · on with the next lap', 2.5);} else say(Rd, `${rc.penLeft} penalty round${rc.penLeft > 1 ? 's' : ''} left`, 2);}
        }
      }
      Rd.offT = Math.max(0, (Rd.offT || 0) - dt);
      if (audio.skiHiss) audio.skiHiss(S.air || S.fall ? 0 : clamp(S.v / 14, 0, 1) * (open.snow ? .8 : .35));
      Rd.msgT = Math.max(0, Rd.msgT - dt);Rd.help = Math.max(0, Rd.help - dt);Rd.ratingT = Math.max(0, Rd.ratingT - dt);
      xcHud(Rd, atMat);
      return frame(dt, camera);
    }
    function roundFinish() {
      const Rd = ride, rd = Rd.round, rc = Rd.race;rd.state = 'done';
      const kind = rc ? 'bia' : 'xc' + rd.r.i, t = rd.t, extra = rc ? rc.misses : 0;
      const rec = WS.record(save, kind, t, extra, new Date().toISOString());save = rec.save;keep();
      for (const b of WS.badgesFor(kind, t, extra)) o.markBadge && o.markBadge(b);
      const kr = WS.prize(kind, t, extra);if (kr && o.earn) o.earn(kr, `${rc ? 'Biathlon sprint' : rd.r.name} in ${ft(t)}`);audio.sfx('ding');if (rc && !rc.misses) audio.sfx('crowd', {gain: .6});
      showBoard(rc ? `BIATHLON SPRINT · Holmenkollen · 3 × ${Math.round(rd.r.ln.L)} m` : `${rd.r.name.toUpperCase()} · ${rd.r.km.toFixed(1)} km`, t, rec.isBest,
        rc ? `Shooting ${rc.shots.join(' + ')} of 10 · ${rc.misses} penalty loop${rc.misses === 1 ? '' : 's'}` : `${(rd.r.ln.L / t * 3.6).toFixed(1)} km/h on average`, kind, kr, '✕ Again · ○ Ski on');
    }
    function xcHud(Rd, atMat) {
      if (!hud) return;hud.hidden = false;const S = Rd.S, rd = Rd.round, rc = Rd.race;
      const msg = Rd.msgT > 0 ? `<div style="font-size:19px;color:${/Crash|Fall|Back/.test(Rd.msg) ? '#ef5350' : /Go|Clean|done/.test(Rd.msg) ? '#69f0ae' : '#ffd54f'}">${esc(Rd.msg)}</div>` : '';
      // the rhythm: how far into the next stroke's window you are (green = now)
      const kind = Rd.phase === 'pole' ? 'pole' : 'stride', ideal = WS.RHYTHM[kind].ideal, since = Rd.t - Rd.lastStroke, f = clamp(since / (ideal * 1.6), 0, 1), inWin = Math.abs(since - ideal) < ideal * .25;
      const bar = `<span style="display:inline-block;width:120px;height:9px;background:rgba(255,255,255,.18);border-radius:5px;position:relative;vertical-align:middle;margin:0 6px"><span style="position:absolute;left:${(.75 / 1.6 * 100).toFixed(0)}%;width:${(.5 / 1.6 * 100).toFixed(0)}%;top:0;bottom:0;background:rgba(105,240,174,.35)"></span><span style="position:absolute;left:${(f * 100).toFixed(0)}%;top:-2px;width:4px;height:13px;margin-left:-2px;background:${inWin ? '#69f0ae' : '#fff'}"></span></span>`;
      const rating = Rd.ratingT > 0 ? `<span style="color:${Rd.rating === 'perfect' ? '#69f0ae' : Rd.rating === 'good' ? '#c5e1a5' : '#ffb74d'}">${Rd.rating}</span>` : '';
      let line = `${(S.v * 3.6).toFixed(0)} km/h · ♥ ${Math.round(Rd.N.hr)}`, help = '';
      if (rd && rd.state === 'running') {
        const L = rd.r.ln.L, done = rc ? rd.lap.prog - (rd.lap.laps) * L : rd.lap.prog;
        line = `<span style="font-size:24px;font-variant-numeric:tabular-nums">${ft(rd.t)}</span> · ${line}`;
        if (rc) line += rc.phase === 'ski' ? ` · lap ${Math.min(3, rd.lap.laps + 1)} of 3 · ${Math.max(0, Math.round(L - done))} m` : rc.phase === 'range' ? ' · <b>to the range</b>' : ` · penalty rounds left: ${rc.penLeft}`;
        else line += ` · ${Math.max(0, Math.round(L - done))} m to go`;
        if (rc) line += ` · misses ${rc.misses}`;
      } else if (rd && rd.state === 'ready') line = `${esc(rd.r.name)} · ${rd.r.km.toFixed(1)} km${save.best[Rd.race ? 'bia' : 'xc' + rd.r.i] ? ` · your best ${ft(save.best[Rd.race ? 'bia' : 'xc' + rd.r.i].t)}` : ''} · ${line}`;
      if (atMat) help = rc ? (rc.phase === 'range' ? '□ shoot' : '') : `□ shooting practice${Rd.lastShoot ? ` (${Rd.lastShoot.posture}) · △ prone / standing` : ''}`;
      else if (Rd.help > 0 || (rd && rd.state === 'ready')) help = 'L2 and R2 in turn: diagonal stride (uphill) · ✕ double poling (flat) · keep the rhythm · L3 tuck · ↓ brake · ○ skis off';
      hud.innerHTML = `${msg}<div>${line}</div><div style="font-size:13px;margin-top:4px">${Rd.phase === 'pole' ? 'Double poling' : Rd.phase === 'stride' ? 'Diagonal stride' : 'Gliding'}${bar}${rating}</div>${help ? `<div style="font-size:13px;opacity:.85;margin-top:3px">${help}</div>` : ''}`;
    }

    // --- downhill at Tryvann ---
    function alpineTick(dt, input, camera) {
      const Rd = ride, S = Rd.S, p = input.pressed, mv = input.move || {x: 0, y: 0};
      if (p.has('r3') || p.has('view')) {cam = (cam + 1) % 2;camInit = false;}
      look(dt, input);
      const lift = S.v < 4 && !S.fall ? nearLiftBottom(S.x, S.s, 11) : null;
      if (p.has('square') && lift) {startLift(lift);return liftTick(0, input, camera);}
      if (p.has('circle')) {if (S.v < 3 && !S.fall) {const at = feet(S);finish(null);return {done: true, at: {x: at.x, y: ground(S.x, S.s) + .05, z: at.z, yaw: worldYaw(S.x, S.s, S.yaw)}};}say(Rd, 'Slow down to take your skis off', 2);}
      const inp = {steer: clamp(mv.x, -1, 1), tuck: Math.max(input.r2 || 0, input.held && input.held.l3 ? 1 : 0), brake: Math.max(input.l2 || 0, mv.y > .35 ? (mv.y - .35) / .65 : 0), push: mv.y < -.35 ? (-mv.y - .35) / .65 : 0};
      inp.hop = p.has('cross') && !S.air && !S.fall && S.v > .5;
      const n = Math.max(1, Math.ceil(dt / (1 / 120)));
      for (let i = 0; i < n; i++) for (const e of SS.step(S, dt / n, i === 0 ? inp : {...inp, hop: false}, envAlpine)) {
        if (e.type === 'spray') audio.sfx('skiSpray');else if (e.type === 'land' && e.vn > 1.5) audio.sfx('skiLand', {gain: clamp(.3 + e.vn / 10, .3, 1.2)});else if (e.type === 'fall') {say(Rd, e.why === 'crash' ? 'Crash!' : `Fall: ${e.why}`, 2);audio.sfx('skiLand', {gain: 1.2});}
      }
      // down from a lift's top to a lift's bottom: a run (the badge, the count)
      if (Rd.fromTop && nearLiftBottom(S.x, S.s, 16)) {Rd.fromTop = 0;const rec = WS.record(save, 'tryvann', 1, 0, new Date().toISOString());save = rec.save;keep();o.markBadge && o.markBadge('tryvann');say(Rd, `Run ${save.n.tryvann} down at Tryvann`, 2.5);}
      if (audio.skiHiss) audio.skiHiss(S.air || S.fall ? 0 : clamp(S.v / 22, 0, 1) * (onTrySnow(S.x, S.s) ? 1 : .4));if (audio.rush) audio.rush(clamp((S.v - 9) / 22, 0, 1) * .7);
      Rd.msgT = Math.max(0, Rd.msgT - dt);Rd.help = Math.max(0, Rd.help - dt);
      if (hud) {
        const pi = pisteAt(S.x, S.s), msg = Rd.msgT > 0 ? `<div style="font-size:19px;color:${/Crash|Fall/.test(Rd.msg) ? '#ef5350' : '#ffd54f'}">${esc(Rd.msg)}</div>` : '';
        const where = pi ? `<span style="display:inline-block;width:11px;height:11px;border-radius:2px;background:${WS.GRADES[pi.grade].color};border:1px solid #fff;margin-right:5px;vertical-align:-1px"></span>${esc(pi.name)} (${WS.GRADES[pi.grade].name})` : onTrySnow(S.x, S.s) ? 'Tryvann' : 'off the slopes';
        hud.hidden = false;hud.innerHTML = `${msg}<div>${(S.v * 3.6).toFixed(0)} km/h · ${where}</div><div style="font-size:13px;opacity:.85;margin-top:3px">${lift ? `□ up with ${esc(lift.name)} (${lift.chair ? 'chairlift' : 'drag lift'})` : Rd.help > 0 ? 'left stick turn · R2 tuck · L2 brake · ↑ skate · ✕ jump · ○ skis off · R3 camera' : S.v < 3 ? '○ skis off · □ at a lift' : ''}</div>`;
      }
      return frame(dt, camera);
    }

    // ---------------- Pose, camera, the frame ----------------
    const feet = S => {const w = toW(S.x, S.s);return {x: w.x, y: S.y, z: w.z};};
    function poseOf() {
      const Rd = ride;if (!Rd) return null;
      if (Rd.kind === 'lift') return Rd.l.chair ? {phase: 'bar', crouch: 0, lean: 0} : {phase: 'turn', crouch: .1, lean: -6};
      if (Rd.kind === 'sled') return {phase: 'sled', crouch: clamp(Rd.S.v > 0 ? (Rd.lastTuck || 0) : 0, 0, 1), lean: 0, roll: clamp(Rd.S.vo * 8, -15, 15)};
      const S = Rd.S;if (S.fall > 0) return {phase: 'fall', spin: S.spin};
      if (Rd.kind === 'xc') {
        if (Rd.shoot) return {phase: Rd.shoot.posture === 'prone' ? 'prone' : 'aim'};
        if (S.tuck > .3) return {phase: 'tuck', crouch: .4 + .4 * S.tuck, lean: 10};
        if (Rd.phase === 'stride' || Rd.phase === 'pole') return {phase: Rd.phase, crouch: .2, tele: Rd.cyc, lean: 0};
        return {phase: 'turn', crouch: .15, lean: 4, roll: S.edge * .4, vee: S.plough ? -22 * S.plough : 0};
      }
      if (S.air) return {phase: 'tuck', crouch: .45 + .3 * S.tuck, lean: 12, roll: S.edge * .3};
      return {phase: 'turn', crouch: clamp(.18 + .62 * S.tuck + (S.hockey ? .3 : 0) + Math.abs(S.edge) / 200, 0, 1), lean: 8 * S.tuck - (S.hockey ? 8 : 0), roll: S.edge * .65, vee: S.plough ? -26 * S.plough : 0};
    }
    // where the figure stands and which way: {x, s, y, yaw (bearing)}
    function placeOf() {
      const Rd = ride;if (Rd.kind === 'sled') {const q = sledPos(Rd);return {x: q.x, s: q.s, y: q.y, yaw: q.yaw};}
      const S = Rd.S;return {x: S.x, s: S.s, y: S.y, yaw: S.yaw};
    }
    function gearKey() {const Rd = ride;if (!Rd) return '';if (Rd.kind === 'sled') return 'sled';if (Rd.kind === 'xc') return (Rd.bia ? 'bia' : 'xc') + (open.snow ? '' : 'r');return 'alpine';}
    function poseOwn(av) {
      if (!ride) {if (ownGear) {ownGear.dispose();ownGear = null;}return false;}
      if (ride.kind === 'view') {av.group.visible = false;return true;}
      const key = gearKey();
      if (ownAvRef !== av || ownKey !== key) {if (ownGear) ownGear.dispose();ownGear = null;ownAvRef = av;ownKey = key;}
      if (!ownGear) {const roller = !open.snow;ownGear = key === 'sled' ? kit.skier(av, {sled: true, helmet: 0x6d4c41, suit: 0xd84315}) : key === 'alpine' ? kit.skier(av, {suit: 0x1565c0, helmet: 0xf5f5f5, ski: 1, alpine: true})
        : kit.skier(av, {suit: key.startsWith('bia') ? 0x00695c : 0x283593, helmet: key.startsWith('bia') ? 0xfdd835 : 0xc62828, ski: 4, nordic: !roller, roller, rifle: key.startsWith('bia')});}
      const pl = placeOf(), g = av.group, w = toW(pl.x, pl.s);g.visible = true;g.position.set(w.x, pl.y, w.z);g.rotation.set(0, worldYaw(pl.x, pl.s, pl.yaw), 0);
      ownGear.pose(poseOf());ownGear.body(ownVisible);return true;
    }
    function look(dt, input) {
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.6, 2.6);lookPitch = clamp(lookPitch - (input.look ? input.look.y : 0) * 1.2 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -.8, .6);
      if (!(input.look && (input.look.x || input.look.y)) && !(input.mouse && (input.mouse.dx || input.mouse.dy))) {lookYaw *= Math.max(0, 1 - dt * 1.5);lookPitch *= Math.max(0, 1 - dt * 1.5);}
    }
    function frame(dt, camera) {
      const Rd = ride;if (!Rd) return {done: true, at: null};
      const pl = placeOf(), w = toW(pl.x, pl.s), wy = worldYaw(pl.x, pl.s, pl.yaw), sitting = Rd.kind === 'sled' || (Rd.kind === 'lift' && Rd.l.chair);
      if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
      const fall = Rd.S && Rd.S.fall > 0;
      if (cam === 1 && !fall) {
        ownVisible = false;camera.position.set(w.x, pl.y + (sitting ? (Rd.kind === 'sled' ? .85 : 1.25) : 1.62), w.z);camera.rotation.order = 'YXZ';camera.rotation.set(clamp(-.12 + lookPitch, -1.3, 1), wy + lookYaw, 0);camInit = false;
      } else {
        ownVisible = true;
        let hx = Math.sin(pl.yaw), hs = -Math.cos(pl.yaw);const S = Rd.S, v = Rd.kind === 'sled' ? 0 : Math.hypot(S.vx || 0, S.vs || 0);
        if (v > 3) {const k = clamp((v - 3) / 6, 0, 1) * .7;hx = hx * (1 - k) + S.vx / v * k;hs = hs * (1 - k) + S.vs / v * k;const m = Math.hypot(hx, hs);hx /= m;hs /= m;}
        const back = Rd.kind === 'lift' && Rd.l.chair ? 6.5 : 5.2, yawC = Math.atan2(hx, -hs) + lookYaw, bx = pl.x - Math.sin(yawC) * back, bs = pl.s + Math.cos(yawC) * back, bw = toW(bx, bs);
        const up = Rd.kind === 'lift' && Rd.l.chair ? 1.8 : 2.2, want = tmp.set(bw.x, Math.max(pl.y + up + lookPitch * 3, ground(bx, bs) + 1.3), bw.z);
        if (!camInit) {camPos.copy(want);camInit = true;} else camPos.lerp(want, 1 - Math.exp(-dt * 6));
        const ah = toW(pl.x + Math.sin(yawC) * 4, pl.s - Math.cos(yawC) * 4);camera.position.copy(camPos);camera.lookAt(ah.x, pl.y + .8, ah.z);
      }
      return {x: w.x, y: pl.y, z: w.z, yaw: wy};
    }
    const atLocal = (x, s, yaw) => {const w = toW(x, s);return {x: w.x, y: ground(x, s) + .05, z: w.z, yaw};};
    function finish(spot) {
      const Rd = ride;if (Rd && Rd.kind === 'lift') endLift();if (Rd && Rd.shoot) endShoot();
      if (ownGear) {ownGear.dispose();ownGear = null;}if (ownAvRef) ownAvRef.group.visible = false;
      ride = null;if (hud) hud.hidden = true;if (board) board.hidden = true;if (scope) scope.hidden = true;if (audio.rush) audio.rush(0);if (audio.skiHiss) audio.skiHiss(0);
      void spot;
    }
    function rideTick(dt, input, camera) {
      if (!ride) return {done: true, at: null};o.camera = camera;
      if (ride.kind === 'view') {
        const v = ride.v, e = toW(v.x, v.s), a = toW(v.lx, v.ls);camera.position.set(e.x, ground(v.x, v.s) + v.y, e.z);camera.lookAt(a.x, ground(v.lx, v.ls) + (v.ly || 0), a.z);
        if (camera.fov !== (v.fov || 70)) {camera.fov = v.fov || 70;camera.updateProjectionMatrix();}
        if (input.pressed.has('circle')) {ride = null;return {done: true, at: {x: e.x, z: e.z, y: undefined, yaw: 0}};}
        return {x: e.x, y: camera.position.y - 1.6, z: e.z, yaw: 0};
      }
      if (ride.kind === 'sled') ride.lastTuck = Math.max(input.r2 || 0, input.held && input.held.l3 ? 1 : 0);
      return ride.kind === 'lift' ? liftTick(dt, input, camera) : ride.kind === 'sled' ? sledTick(dt, input, camera) : ride.kind === 'xc' ? xcTick(dt, input, camera) : alpineTick(dt, input, camera);
    }

    // ---------------- Prompts on foot ----------------
    const closedText = what => `${what}: closed for the summer (snow from November to March, or choose winter in Conditions)`;
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const l = toL(player.x, player.z), x = l.x, s = l.s;
      // the toboggan hire at Frognerseteren
      if (Math.hypot(x - SPOT.sled.x, s - SPOT.sled.s) < 14) {
        if (!open.snow) return {text: closedText('Korketrekkeren'), act: () => {}};
        const paid = save.sledCard === today();
        return {text: paid ? '□ A toboggan down Korketrekkeren (hired for today)' : `□ Hire a toboggan (${SLED_HIRE} kr): Korketrekkeren, 1.9 km to Midtstuen`, act: () => {
          if (!paid) {if (o.pay && !o.pay(SLED_HIRE)) {o.notice && o.notice(`A toboggan costs ${SLED_HIRE} kr: not enough money`, 3);return;}save = {...save, sledCard: today()};keep();audio.sfx('register');}
          startSled();o.onStart && o.onStart();
        }};
      }
      // the biathlon start and the range
      const r0 = rounds[D.bia.loop];
      if (r0 && Math.hypot(x - BIA.x, s - BIA.s) < 8) return {text: `□ Biathlon sprint: 3 × ${Math.round(r0.ln.L)} m, prone and standing (skis and rifle free)${open.snow ? '' : ' · roller skis'}`, act: () => {startRace();o.onStart && o.onStart();}};
      const lane = nearestLane(x, s);if (lane && lane.d < 2.5) return {text: '□ Shooting practice (skis and rifle free)', act: () => {beginXC(x, s, Math.atan2(R.n[0], -R.n[1]), {bia: true});beginShoot(lane.i, 'prone', true);ride.lastShoot = {lane: lane.i, posture: 'prone'};o.onStart && o.onStart();}};
      // the ski rounds
      for (const r of rounds) if (!r.bia && Math.hypot(x - r.p[0], s - r.p[1]) < 14) return {text: `□ Ski round: ${r.name} (${r.km.toFixed(1)} km, lit) · ${open.snow ? 'cross-country skis' : 'roller skis'} free`, act: () => {startRound(r);o.onStart && o.onStart();}};
      // Tryvann: a lift's bottom, or the snow
      const lift = nearLiftBottom(x, s, 10) || (Math.hypot(x - SPOT.ski.x, s - SPOT.ski.s) < 10 ? tryLifts.find(q => q.name === 'Tryvann Ekspress') : null);
      if (lift) {if (!open.snow) return {text: closedText('Tryvann winter park'), act: () => {}};return {text: `□ ${hasCard() ? '' : `Ski hire and day card (${CARD} kr) · `}up with ${lift.name} (${lift.chair ? 'chairlift' : 'drag lift'})`, act: () => buyCard(() => {const b = liftBottom(lift);beginAlpine(b.x, b.s, 0);startLift(lift);o.onStart && o.onStart();})};}
      if (Math.hypot(x - SPOT.ski.x, s - SPOT.ski.s) < 10 && !open.snow) return {text: closedText('Tryvann winter park'), act: () => {}};
      if (onTrySnow(x, s)) return {text: hasCard() ? '□ Skis on (your day card)' : `□ Ski hire and day card (${CARD} kr): skis on`, act: () => buyCard(() => {beginAlpine(x, s, localHeading(x, s, player.yaw));o.onStart && o.onStart();})};
      // any lit track of a round: skis on
      if (distBox(tryBox, x, s) > 0 && trackNear(x, s) < 3) return {text: `□ ${open.snow ? 'Cross-country skis' : 'Roller skis'} on (free, a marked round's track)`, act: () => {beginXC(x, s, localHeading(x, s, player.yaw));o.onStart && o.onStart();}};
      return null;
    }

    // ---------------- Update (every frame) ----------------
    function update(camera, dt = 0, light) {
      night = light && light.state ? light.state.lights || 0 : 0;snowWorld = light ? light.snow || 0 : 0;
      if (mats) {mats.snow.emissiveIntensity = .3 * night;mats.track.emissiveIntensity = .3 * night;mats.sled.emissiveIntensity = .3 * night;}// floodlit and lit tracks
      seasonT -= dt;if (seasonT <= 0) {seasonT = 2;const was = open.snow;open = WS.season(o.season ? o.season() : null);if (was !== open.snow) checkT = 0;}
      checkT -= dt;if (checkT <= 0) {checkT = .7;const l = toL(camera.position.x, camera.position.z);camL.x = l.x;camL.s = l.s;areas();}
    }
    function netState() {
      const out = {}, td = save.today && save.today.date === today() ? save.today : null;
      if (td && td.sled > 0) out.kkb = td.sled;if (td && td.bia > 0) out.bib = td.bia;
      if (ride && ride.kind !== 'view') {
        const pz = poseOf(), pl = placeOf(), w = toW(pl.x, pl.s), r = v => Math.round(v * 100) / 100, key = gearKey();
        const kind = key === 'sled' ? 4 : key === 'alpine' ? 2 : key.startsWith('bia') ? 5 : 3;
        out.ski = Kit.netState({kind, phase: pz.phase, lean: pz.lean || 0, roll: pz.roll || 0, crouch: pz.crouch || 0, skiPitch: 0, vee: pz.vee || 0, tele: pz.tele || 0, roller: key.endsWith('r') ? 1 : 0});
        out.p = [r(w.x), r(pl.y), r(w.z)];out.y = r(worldYaw(pl.x, pl.s, pl.yaw));out.st = 'stand';
      }
      return out;
    }
    let legendDone = false;
    function poi() {
      if (!legendDone && doc) {const box = doc.querySelector('.map-legend');if (box && !box.querySelector('.winter-legend')) {const sp = doc.createElement('span');sp.className = 'winter-legend';sp.innerHTML = '<i class="lg" style="background:#0d47a1"></i>Winter sports in the north (⛷ Tryvann, 🛷 Korketrekkeren, 🎿 ski rounds, 🎯 biathlon): snow from November to March';box.insertBefore(sp, box.querySelector('small'));legendDone = true;}}
      const out = [
        {x: SPOT.ski.x, s: SPOT.ski.s, label: `Tryvann winter park: ski hire, chairlifts${open.snow ? '' : ' (closed for the summer)'}`, glyph: '⛷', color: '#0d47a1'},
        {x: SPOT.sled.x, s: SPOT.sled.s, label: `Korketrekkeren: toboggan hire${open.snow ? '' : ' (closed for the summer)'}`, glyph: '🛷', color: '#6a1b9a'},
        ...rounds.filter(r => !r.bia).map(r => ({x: r.p[0], s: r.p[1], label: `Ski round: ${r.name} (${r.km.toFixed(1)} km)`, glyph: '🎿', color: '#1b5e20'})),
        {x: BIA.x, s: BIA.s, label: 'Biathlon at Holmenkollen (sprint, shooting range)', glyph: '🎯', color: '#b71c1c'}
      ];
      return out;
    }
    near.updateMatrixWorld(true);
    const stats = () => ({tryvann: tryv ? {tris: tryv.tris} : null, ribbons: ribbons.filter(r => r.obj).map(r => r.key), range: !!range, signs: SIGNS.filter(g => g.obj).length, open: open.snow, pistes: pistes.length, lifts: tryLifts.length, rounds: rounds.map(r => ({name: r.name, L: Math.round(r.ln.L)})), sledL: Math.round(sledLine.L), children: near.children.length});
    return {update, prompt, ride: rideTick, poseOwn, netState, poi, end: () => finish(null), get active() {return !!ride;}, get riding() {return ride ? ride.kind : null;}, get save() {return save;}, stats, range: R, get spots() {return {...SPOT, bia: BIA};}, rounds, pistes, lifts: tryLifts,
      poseRemote: (av, st, g, dt, key) => kit.poseRemote(av, st, g, dt, key), drop: key => kit.drop(key),
      test: {get ride() {return ride;}, startSled: () => {startSled();o.onStart && o.onStart();}, startRound: i => {startRound(rounds[i]);o.onStart && o.onStart();}, startRace: () => {startRace();o.onStart && o.onStart();},
        beginAlpine: (x, s, yaw) => {beginAlpine(x, s, yaw);o.onStart && o.onStart();}, startLift: name => {const l = tryLifts.find(q => q.name === name) || tryLifts[0];const b = liftBottom(l);beginAlpine(b.x, b.s, 0);startLift(l);o.onStart && o.onStart();},
        shoot: (lane, posture) => {beginXC(R.lanes[lane].mat[0], R.lanes[lane].mat[1], 0, {bia: true});beginShoot(lane, posture || 'prone', true);o.onStart && o.onStart();},
        fire() {testFire = true;}, view(v) {ride = {kind: 'view', v};o.onStart && o.onStart();}, setCam(c) {cam = c;camInit = false;}, areas: () => {checkT = 0;}, sledTrack, liftAt, readyLift, onTrySnow, open: () => open, setOpen(v) {open = {snow: !!v, why: 'test'};checkT = 0;seasonT = 1e9;}}};
  }
  return {create};
});

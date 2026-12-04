/* The Bygdøy museums, the Vigeland statue hunt and Ekebergparken (issue #255). The places are in museums-data.js
 * (tools/make-museums.cjs, OpenStreetMap); the rules, poses and the save are pure in museums.js (Museums).
 * - Frammuseet: the A-shaped hall with the polar ship Fram; stairs up to a gallery and a gangway onto her deck.
 * - Kon-Tiki Museet: the hall with the balsa raft (you can step onto it), the whale shark and the stone head.
 * - Norsk Folkemuseum: its small old houses are drawn as log houses with turf roofs, Gol stave church as a stave church; a
 *   ticket booth at the gate. Each museum: a ticket (today) and a stamp card of five things to find (□ at each).
 * - Vigelandsparken: the bridge figures and the granite groups round the Monolith as plain smooth figures (bronze, granite),
 *   bodies on the Monolith, the Wheel of Life; 20 of them are the statue hunt: □ copies the pose (others see it, st.vp).
 * - Ekebergparken: ten made-up abstract sculptures along the real paths (□ notes each on the trail card), and
 *   Ekebergrestauranten as a walk-in place: the table by the window (sit, look at the city, buy a dinner).
 * Each site is built when you come near and freed when you are far (BUILD / FREE), one mesh per material.
 * At load: the buildings the module draws itself go into WEST.removed (west-world.js leaves them out), and the Monolith
 * landmark is put at its real place (OpenStreetMap's Monolitten; make-west.py's old fallback was 110 m off).
 * Browser only: GameMuseums.create(o) -> {update(camera, dt), prompt(player), ride(dt, input, camera), poseOwn(av, dt, camera),
 *   poseRemote(av, st), netState(), poi(), groundAt(x, z) (the Kon-Tiki hall's floor as the ground inside it, or null), sites, save, test}.
 */
(function (root, factory) {
  root.GameMuseums = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (G) {
  'use strict';
  const M = G.Museums, D = G.MUSEUMS;
  let BRIDGE = null;// the west map's Vigelandsbroen ({a, b, w}): its parapets carry the bridge statues
  // A bridge statue from OpenStreetMap onto the game's parapet (the middle of its top), facing across the bridge; the
  // mapped figures stand up to 2 m off the game bridge (a group at its end 8 m). -> [x, s, heading] (as it was when not by the bridge)
  function onParapet(x, s, h) {
    const B = BRIDGE;if (!B) return [x, s, h];
    const [ax, as] = B.a, [bx, bs] = B.b, L = Math.hypot(bx - ax, bs - as), u = [(bx - ax) / L, (bs - as) / L], v = [-u[1], u[0]], w = B.w || 15, mx = (ax + bx) / 2, ms = (as + bs) / 2;
    const a = (x - mx) * u[0] + (s - ms) * u[1], c = (x - mx) * v[0] + (s - ms) * v[1];
    if (Math.abs(a) > L / 2 + 3 || Math.abs(c) < w / 2 - 3 || Math.abs(c) > w / 2 + 9) return [x, s, h];
    const sg = Math.sign(c) || 1, a2 = Math.max(-L / 2 + 2.5, Math.min(L / 2 - 2.5, a)), c2 = sg * (w / 2 - .35);
    return [mx + u[0] * a2 + v[0] * c2, ms + u[1] * a2 + v[1] * c2, M.heading(-v[0] * sg, -v[1] * sg)];
  }
  // ---------------- At load: what the west map must not draw, the Monolith's place ----------------
  if (M && D && G.WEST) {
    const W = G.WEST, rm = W.removed = W.removed || [], P = M.pairs;
    for (const [ring, why] of [[D.fram.ring, 'Frammuseet'], [D.kontiki.ring, 'Kon-Tiki Museet'], [D.eke.rest, 'Ekebergrestauranten'], [D.folk.church, 'Gol stavkirke']]) rm.push({ring: P(ring), why: why + ' (game-museums.js)'});
    const H = D.folk.houses;
    for (let i = 0; i < H.length; i += 6) {const [cx, cs, L, Wd, h] = H.slice(i, i + 5), u = [Math.sin(h), -Math.cos(h)], v = [-u[1], u[0]], a = L / 2 + .3, b = Wd / 2 + .3;rm.push({ring: [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => [cx + u[0] * p + v[0] * q, cs + u[1] * p + v[1] * q]), why: 'Folkemuseum house (game-museums.js)'});}
    const mono = (W.landmarks || []).find(l => l.kind === 'monolith');if (mono) mono.c = D.vig.mono.slice();
    // Vigelandsbroen: this module puts the statues on its parapets, so the landmark leaves out its simple figures
    const vb = (W.landmarks || []).find(l => l.kind === 'vbridge');if (vb) {vb.figures = false;BRIDGE = vb;}
  }
  // (Kon-Tiki: its hall is cut into the slope and the west tile leaves the ground inside it out (WEST.cuts), so the hall is
  // built whenever that tile's near ground is: up to 650 m on foot, 1,000 m in the air; issue #303)
  const BUILD = {fram: 230, kontiki: 1200, folk: 420, vig: 430, eke: 460}, FREE = {fram: 340, kontiki: 1300, folk: 600, vig: 620, eke: 650};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;

  function create(o) {
    const {T, lib, world} = o;
    if (!M || !D || !T || !world) return null;
    const doc = typeof document !== 'undefined' ? document : null, notice = (t, s) => o.notice && o.notice(t, s), KR = v => (o.kr ? o.kr(v) : `${v} kr`);
    const sfx = (n, v) => {try {if (o.audio && o.audio.sfx) o.audio.sfx(n, v);} catch (e) {/* no sound */}};
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    // The ground you walk on and see (the street surface; issue #303: the higher of it and the bare height model left things
    // floating where a street is cut into a slope).
    const ground = (x, s) => world.yLocal(x, s);
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const localHeading = (x, s, yaw) => {const w0 = toW(x, s), a = toL(w0.x - Math.sin(yaw), w0.z - Math.cos(yaw));return Math.atan2(a.x - x, -(a.s - s));};
    const WT = G.WestTiles, wix = WT && G.WEST ? WT.index(G.WEST) : null;
    const tileReady = (x, s) => {if (!wix || !world.west) return true;const k = wix.at(x, s);return k < 0 || world.west.level(k) === 2;};
    let save = M.load(o.store ? o.store.getItem(M.KEY) : null);
    const persist = () => {try {if (o.store) o.store.setItem(M.KEY, JSON.stringify(save));} catch (e) {/* private mode */}};
    const markAll = () => {if (o.markBadge) for (const id of M.badges(save)) o.markBadge(id);};
    const nowMs = () => (o.now ? o.now() : Date.now());

    // ---------------- Materials, textures ----------------
    const canvasTex = (w, h, draw, rep) => {if (!doc) return null;const c = doc.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;if (rep) {t.wrapS = t.wrapT = T.RepeatWrapping;}t.anisotropy = 4;return t;};
    const noise = (g, w, h, base, dots, n) => {g.fillStyle = base;g.fillRect(0, 0, w, h);for (let i = 0; i < n; i++) {g.fillStyle = dots[i % dots.length];g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2);}};
    const logTex = canvasTex(64, 64, (g, w, h) => {noise(g, w, h, '#6a4a30', ['#563a24', '#7b5838', '#4a3220'], 260);g.fillStyle = 'rgba(25,14,6,.75)';for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 3);}, 1);
    const turfTex = canvasTex(64, 64, (g, w, h) => noise(g, w, h, '#5d6b33', ['#4d5a2a', '#6f7d3d', '#7a6a3a', '#3e4a22'], 500), 1);
    const plankTex = canvasTex(64, 64, (g, w, h) => {noise(g, w, h, '#b48f62', ['#a3804f', '#c29d6e'], 200);g.fillStyle = 'rgba(70,45,20,.55)';for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h);}, 1);
    const mats = [];
    const mk = (p, glow = 0) => {const m = new T.MeshStandardMaterial(p);if (glow) {m.emissive = new T.Color(p.color);m.emissiveIntensity = glow;m.userData.noSnow = true;}mats.push(m);return m;};
    const C = {
      bronze: mk({color: 0x4a3f2e, roughness: .42, metalness: .55}), granite: mk({color: 0xaaa69d, roughness: .92}), plinth: mk({color: 0x8f8b84, roughness: .9}), plaque: null,
      steel: mk({color: 0xd4d8dc, roughness: .18, metalness: .9}), red: mk({color: 0xb3261e, roughness: .5}), marble: mk({color: 0xf1eee6, roughness: .35}), concrete: mk({color: 0xa9a7a1, roughness: .9}),
      log: mk({color: 0xffffff, map: logTex, roughness: .9}), turf: mk({color: 0xffffff, map: turfTex, roughness: 1}), tar: mk({color: 0x2f2219, roughness: .8}), shingle: mk({color: 0x3a2a1d, roughness: .85}),
      redWood: mk({color: 0x8e2a1c, roughness: .8}), ochre: mk({color: 0xc49a3c, roughness: .8}), white: mk({color: 0xece8de, roughness: .8}), stone: mk({color: 0x8a8378, roughness: .95}),
      goat: mk({color: 0xe8e2d4, roughness: .9}), dark: mk({color: 0x26211c, roughness: .8}), brass: mk({color: 0xc9a43a, roughness: .35, metalness: .7}),
      // inside the halls: lit from inside (emissive), not by the sun through the roof
      roofOut: mk({color: 0x55595e, roughness: .7, side: T.DoubleSide}), gable: mk({color: 0xe9e6df, roughness: .8, side: T.DoubleSide}),
      inWood: mk({color: 0x8d6e4c, roughness: .8, side: T.DoubleSide}, .32), inWall: mk({color: 0xd8d1c3, roughness: .85, side: T.DoubleSide}, .3), inFloor: mk({color: 0x6f7173, roughness: .7}, .26),
      hull: mk({color: 0x1e1e1e, roughness: .6, side: T.DoubleSide}, .25), hullWood: mk({color: 0x6b4a2e, roughness: .7, side: T.DoubleSide}, .3), deck: mk({color: 0xffffff, map: plankTex, roughness: .8, side: T.DoubleSide}, .22),
      mast: mk({color: 0xbf9a62, roughness: .7}, .3), rope: mk({color: 0x3d3226, roughness: .9}, .2), cabin: mk({color: 0xe9e2d0, roughness: .8}, .3), ice: mk({color: 0xdcecf2, roughness: .3}, .35), bear: mk({color: 0xf2efe6, roughness: .9}, .35),
      balsa: mk({color: 0xc8a36a, roughness: .9}, .3), bamboo: mk({color: 0xb59a52, roughness: .8}, .3), leaf: mk({color: 0x7d6a3a, roughness: 1}, .25), sea: mk({color: 0x1f4f6e, roughness: .3, metalness: .2}, .3),
      shark: mk({color: 0x5a6f80, roughness: .6}, .3), spots: mk({color: 0xe0e6ea, roughness: .6}, .35), parrot: mk({color: 0x2e9e3e, roughness: .6}, .4), desk: mk({color: 0x3b3f45, roughness: .6}, .3),
      kontiOut: mk({color: 0xd7d2c5, roughness: .85, side: T.DoubleSide}), roofFlat: mk({color: 0x4b4f54, roughness: .8, side: T.DoubleSide}),
      render: mk({color: 0xf3f1ea, roughness: .8, side: T.DoubleSide}), glass: mk({color: 0x9fc2d6, roughness: .08, metalness: .3, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false}),
      frameDark: mk({color: 0x2c2f33, roughness: .6}), parquet: mk({color: 0x9a6b40, roughness: .6}, .25), cloth: mk({color: 0xf7f5ef, roughness: .9}, .3), chair: mk({color: 0x5a3b26, roughness: .7}, .25),
      warm: mk({color: 0xfff1d0, roughness: .9}, 1.0), inWarm: mk({color: 0xe9dcc4, roughness: .85, side: T.DoubleSide}, .34), food: mk({color: 0xf2e3c6, roughness: .7}, .35)};
    C.plaque = mk({color: 0xffffff, roughness: .5, metalness: .3, map: canvasTex(256, 128, (g, w, h) => {g.fillStyle = '#7a5f22';g.fillRect(0, 0, w, h);g.fillStyle = '#f3dc8a';g.font = 'bold 22px Arial';g.textAlign = 'center';for (let i = 0; i < 20; i++) g.fillText(String(i + 1), (i % 5 + .5) * w / 5, (Math.floor(i / 5) + .7) * h / 4);})});
    const shared = new Set(mats);
    function signTex(lines, bg = '#123a5a', w = 512, h = 128, fg = '#fff') {return canvasTex(w, h, g => {g.fillStyle = bg;g.fillRect(0, 0, w, h);g.fillStyle = fg;g.textAlign = 'center';const n = lines.length;lines.forEach((t, i) => {const sz = Math.round(h / (n + .7) * (i ? .55 : .78));g.font = `${i ? '' : 'bold '}${sz}px Arial`;let f = sz;while (g.measureText(t).width > w - 16 && f > 8) {f--;g.font = `${i ? '' : 'bold '}${f}px Arial`;}g.fillText(t, w / 2, h * (i + .8) / (n + .2));});});}
    function sign(parent, lines, w, h, x, y, z, rotY, opt = {}) {
      const tex = signTex(lines, opt.bg, opt.pw || 512, opt.ph || Math.round(512 * h / w), opt.fg), m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map: tex, roughness: .6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: opt.glow ?? .3, side: T.DoubleSide}));
      m.position.set(x, y, z);m.rotation.y = rotY;parent.add(m);return m;
    }
    function dispose(g) {g.traverse(m => {if (m.geometry) m.geometry.dispose();if (m.material && !shared.has(m.material)) {if (m.material.map) m.material.map.dispose();m.material.dispose();}});}

    // ---------------- Geometry helpers (a group's own frame: a along, y up, b across) ----------------
    function box(parent, mat, w, h, d, x, y, z, rotY = 0) {const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);m.position.set(x, y + h / 2, z);m.rotation.y = rotY;parent.add(m);return m;}
    function cyl(parent, mat, r0, r1, h, x, y, z, n = 8) {const m = new T.Mesh(new T.CylinderGeometry(r0, r1, h, n), mat);m.position.set(x, y + h / 2, z);parent.add(m);return m;}
    function ball(parent, mat, r, x, y, z, sx = 1, sy = 1, sz = 1) {const m = new T.Mesh(new T.SphereGeometry(r, 10, 7), mat);m.position.set(x, y, z);m.scale.set(sx, sy, sz);parent.add(m);return m;}
    function rod(parent, mat, a, b, r, n = 6) {const v = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = v.length(), m = new T.Mesh(new T.CylinderGeometry(r, r, L, n), mat);m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());parent.add(m);return m;}
    // quads and triangles collected per material, one mesh each (uv in metres along / up)
    function sheets() {
      const L = new Map(), get = m => {if (!L.has(m)) L.set(m, {p: [], u: []});return L.get(m);};
      const api = {
        tri(m, a, b, c) {const g = get(m);g.p.push(...a, ...b, ...c);g.u.push(0, 0, 1, 0, 0, 1);},
        quad(m, a, b, c, d, s = 2) {const g = get(m), w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / s, h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / s;g.p.push(...a, ...b, ...c, ...a, ...c, ...d);g.u.push(0, 0, w, 0, w, h, 0, 0, w, h, 0, h);},
        flush(parent) {for (const [m, g] of L) {const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(g.p, 3));geo.setAttribute('uv', new T.Float32BufferAttribute(g.u, 2));geo.computeVertexNormals();parent.add(new T.Mesh(geo, m));}L.clear();}};
      return api;
    }
    // A group in a frame F (Museums.frame): its a axis along F.u, b along F.v, origin at F.c, in the map's local frame.
    function holder(name) {const g = new T.Group();g.name = name;const r = world.geoNear;r.updateWorldMatrix(true, false);r.matrixWorld.decompose(g.position, g.quaternion, g.scale);o.scene.add(g);return g;}
    function framed(parent, F) {const g = new T.Group();g.position.set(F.c[0], 0, F.c[1]);g.rotation.y = Math.atan2(-F.u[1], F.u[0]);parent.add(g);return g;}
    const wp = (F, a, b) => {const [x, s] = M.fpt(F, a, b), w = toW(x, s);return {x: w.x, z: w.z};};
    const rectPts = (F, a0, b0, a1, b1) => [wp(F, a0, b0), wp(F, a1, b0), wp(F, a1, b1), wp(F, a0, b1)];
    const solidRect = (F, a0, b0, a1, b1, minY, maxY, kind = 'museum') => ({points: rectPts(F, Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)), minY, maxY, kind});
    // A wall from (a0, b0) to (a1, b1) as a solid of thickness t.
    function wallSolid(F, a0, b0, a1, b1, t, minY, maxY) {const L = Math.hypot(a1 - a0, b1 - b0) || 1, na = -(b1 - b0) / L * t / 2, nb = (a1 - a0) / L * t / 2;return {points: [wp(F, a0 + na, b0 + nb), wp(F, a1 + na, b1 + nb), wp(F, a1 - na, b1 - nb), wp(F, a0 - na, b0 - nb)], minY, maxY, kind: 'museum wall'};}
    const floorRect = (F, name, a0, b0, a1, b1, y, ceil = 4) => ({name, points: rectPts(F, a0, b0, a1, b1), y, ceilingHeight: ceil});
    // A ramp floor rising along a from a0 (y0) to a1 (y1).
    function rampFloor(F, name, a0, b0, a1, b1, y0, y1) {
      const p0 = wp(F, a0, b0), p1 = wp(F, a0 + 1, b0), k = (y1 - y0) / (a1 - a0);
      return {name, points: rectPts(F, a0, b0, a1, b1), y: y0, slope: {x: (p1.x - p0.x) * k, z: (p1.z - p0.z) * k, origin: p0}, ceilingHeight: 2.6};
    }
    // The highest and lowest ground over a frame's rectangle.
    function groundSpan(F, a0, b0, a1, b1, step = 3) {let hi = -Infinity, lo = Infinity;for (let a = a0; a <= a1 + 1e-6; a += step) for (let b = b0; b <= b1 + 1e-6; b += step) {const [x, s] = M.fpt(F, a, b), g = ground(x, s);hi = Math.max(hi, g);lo = Math.min(lo, g);}return {hi, lo};}
    const done = (g, keep) => {if (lib && lib.mergeStatic) lib.mergeStatic(g, keep || (() => false));g.traverse(m => {if (m.isMesh) {m.castShadow = !!g.userData.shadows && !(m.material && m.material.transparent);m.receiveShadow = true;}});if (lib && lib.freeAfterUpload) lib.freeAfterUpload(g);};
    // A walk up to a door when the floor is above the ground outside: a ramp floor (and its wedge) from 4 m out.
    function entrance(F, g, sh, aDoor, dir, half, Y, solids, floors, key) {
      const out = aDoor + dir * 4.5, [x, s] = M.fpt(F, out, 0), gy = ground(x, s);if (Y - gy < .22) return;
      floors.push(rampFloor(F, key + ' entrance', Math.min(out, aDoor), -half, Math.max(out, aDoor), half, dir > 0 ? Y : gy, dir > 0 ? gy : Y));
      const A = [out, gy - .3], B = [aDoor, Y];for (const sd of [-half, half]) sh.quad(C.concrete, [A[0], A[1], sd], [B[0], A[1], sd], [B[0], B[1], sd], [A[0], A[1] + .3, sd]);
      sh.quad(C.concrete, [A[0], gy + .02, -half], [B[0], Y + .01, -half], [B[0], Y + .01, half], [A[0], gy + .02, half]);
    }

    // A group at (x, y, s) turned so its -z faces heading h (0 = toward -s); l2m: its local (x, z) -> the map's [x, s].
    function turned(parent, x, y, s, h) {const t = new T.Group();t.position.set(x, y, s);t.rotation.y = -h;parent.add(t);return t;}
    const l2m = (cx, cs, h, lx, lz) => [cx + lx * Math.cos(h) - lz * Math.sin(h), cs + lx * Math.sin(h) + lz * Math.cos(h)];
    // a turned box's outline (half sizes hx across, hz along) as a solid's world points
    const boxPts = (cx, cs, h, hx, hz) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([a, b]) => {const [x, s] = l2m(cx, cs, h, a, b), w = toW(x, s);return {x: w.x, z: w.z};});

    // ---------------- Statue figures (pure skeleton -> capsules) ----------------
    // lo: the many figures that are not in the hunt are a little coarser (5 sides, not 6: about 20 % fewer triangles)
    const capGeo = new Map();let lo = false;
    function figureInto(parent, mat, pose, sc, x, y, z, yaw = 0, pitch = 0, roll = 0) {
      const f = M.figure(pose, sc), g = new T.Group();g.position.set(x, y, z);g.rotation.set(pitch, yaw, roll, 'YXZ');parent.add(g);
      for (const [ax, ay, az, bx, by, bz, r] of f.caps) {
        const L = Math.hypot(bx - ax, by - ay, bz - az), key = `${r.toFixed(3)}:${L.toFixed(2)}:${lo ? 5 : 6}`;if (!capGeo.has(key)) capGeo.set(key, new T.CapsuleGeometry(r, Math.max(.01, L), 1, lo ? 5 : 6));
        const m = new T.Mesh(capGeo.get(key), mat);m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);if (L > 1e-4) m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(bx - ax, by - ay, bz - az).normalize());g.add(m);
      }
      for (const [bx, by, bz, r] of f.balls) {const m = new T.Mesh((lo ? new T.SphereGeometry(r, 7, 5) : new T.SphereGeometry(r, 8, 6)), mat);m.position.set(bx, by, bz);if (r > .1 * sc) m.scale.set(.92, 1.1, 1);g.add(m);}
      return g;
    }
    // A statue group: the main figure (pose) and GROUPS' extras, standing on y (their lowest part on it).
    function statue(parent, mat, pose, sc, x, y, z, yaw) {
      const g = new T.Group();g.position.set(x, y, z);g.rotation.y = yaw;parent.add(g);
      const lift = -M.lowest(M.figure(pose, sc));figureInto(g, mat, pose, sc, 0, lift, 0);
      for (const [dx, dy, dz, ya, pi, ps, s2] of M.GROUPS[pose] || []) {const l2 = dy ? 0 : -M.lowest(M.figure(ps, s2));figureInto(g, mat, ps, s2, dx, dy + l2, dz, ya, pi);}
      return g;
    }

    // ================= Frammuseet =================
    const sites = {};
    const pr = M.pairs, centroid = P => {let x = 0, s = 0;for (const p of P) {x += p[0];s += p[1];}return [x / P.length, s / P.length];};
    function hallFrame(ring, towards) {const F = M.frame(pr(ring));if (M.fab(F, towards[0], towards[1])[0] > 0) {F.u = [-F.u[0], -F.u[1]];F.v = [-F.v[0], -F.v[1]];}return F;}
    const PLAZA = (() => {const a = centroid(pr(D.fram.ring)), b = centroid(pr(D.kontiki.ring));return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];})();
    const FRAM = (() => {const F = hallFrame(D.fram.ring, PLAZA);return {F, L: F.L, W: F.W, H: 17, WL: 1.2, ship: 19.5};})();
    const hw = a => {const t = Math.abs(a) / FRAM.ship;return t >= 1 ? 0 : 5.5 * Math.pow(1 - Math.pow(t, 2.2), .55);};
    function buildFram() {
      const {F, L, W, H, WL} = FRAM, sp = groundSpan(F, -L / 2, -W / 2, L / 2, W / 2), Y = sp.hi + .12, lo = sp.lo, Yd = Y + 5.2;
      const root = holder('Museum: Frammuseet'), g = framed(root, F), sh = sheets(), floors = [], solids = [];
      const roofY = b => Y + WL + (W / 2 - Math.abs(b)) / (W / 2) * (H - WL);
      // the hall: floor, low walls, the A roof (outside and inside), the gables (the front with the door and FRAM over it)
      box(g, C.inFloor, L, .3, W, 0, Y - .3, 0);
      for (const sd of [-1, 1]) {
        box(g, C.gable, L + .6, Y + WL - lo + .3, .35, 0, lo - .3, sd * (W / 2 + .2));
        sh.quad(C.roofOut, [-L / 2 - .4, Y + WL - .2, sd * (W / 2 + .45)], [L / 2 + .4, Y + WL - .2, sd * (W / 2 + .45)], [L / 2 + .4, Y + H + .35, 0], [-L / 2 - .4, Y + H + .35, 0]);
        sh.quad(C.inWood, [-L / 2, Y + WL, sd * W / 2], [L / 2, Y + WL, sd * W / 2], [L / 2, Y + H, 0], [-L / 2, Y + H, 0], 1.5);
      }
      const gableShape = (door) => {const s = new T.Shape([[-W / 2 - .45, lo - .3], [W / 2 + .45, lo - .3], [W / 2 + .45, Y + WL - .2], [0, Y + H + .35], [-W / 2 - .45, Y + WL - .2]].map(([x, y]) => new T.Vector2(x, y)));if (door) s.holes.push(new T.Path([[-1.7, Y], [1.7, Y], [1.7, Y + 3.5], [-1.7, Y + 3.5]].map(([x, y]) => new T.Vector2(x, y))));return s;};
      for (const [aa, door, mat] of [[-L / 2 - .12, true, C.gable], [-L / 2 + .14, true, C.inWall], [L / 2 + .12, false, C.gable], [L / 2 - .14, false, C.inWall]]) {const geo = new T.ShapeGeometry(gableShape(door));geo.rotateY(-Math.PI / 2);geo.translate(aa, 0, 0);g.add(new T.Mesh(geo, mat));}
      sign(g, ['FRAM'], 9, 2.4, -L / 2 - .25, Y + 7.5, 0, -Math.PI / 2, {bg: '#e9e6df', fg: '#1d2a3a', pw: 512, ph: 136, glow: .1});
      sign(g, ['FRAMMUSEET', 'The polar ship Fram · walk her deck'], 5.2, 1.2, -L / 2 - .25, Y + 4.4, 0, -Math.PI / 2, {bg: '#1d2a3a'});
      // the ship: the round hull (Fram was built to be lifted by the ice, not crushed), the deck, bulwarks, masts, the deckhouse
      const N = 26, Mn = 10, kY = a => Y + .9 + 1.4 * Math.pow(Math.abs(a) / FRAM.ship, 3), pos = [], idx = [];
      for (let k = 0; k <= N; k++) {const a = -FRAM.ship + k / N * 2 * FRAM.ship, w = hw(a), kb = kY(a);for (let j = 0; j <= Mn; j++) {const f = j / Mn * Math.PI;pos.push(a, Yd - (Yd - kb) * Math.pow(Math.sin(f), .7), w * Math.cos(f));}}
      for (let k = 0; k < N; k++) for (let j = 0; j < Mn; j++) {const p = k * (Mn + 1) + j, q = p + Mn + 1;idx.push(p, q, p + 1, p + 1, q, q + 1);}
      {const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));geo.setIndex(idx);geo.computeVertexNormals();g.add(new T.Mesh(geo, C.hull));}
      const outline = [];for (let k = 0; k <= N; k++) {const a = -FRAM.ship + k / N * 2 * FRAM.ship;outline.push([a, hw(a)]);}for (let k = N; k >= 0; k--) {const a = -FRAM.ship + k / N * 2 * FRAM.ship;outline.push([a, -hw(a)]);}
      {const geo = new T.ShapeGeometry(new T.Shape(outline.map(([a, b]) => new T.Vector2(a, b))));geo.rotateX(Math.PI / 2);geo.translate(0, Yd, 0);g.add(new T.Mesh(geo, C.deck));}
      for (let k = 0; k < outline.length - 1; k++) {const [a0, b0] = outline[k], [a1, b1] = outline[k + 1];if (Math.hypot(a1 - a0, b1 - b0) < .01) continue;sh.quad(C.hullWood, [a0, Yd - .05, b0], [a1, Yd - .05, b1], [a1, Yd + 1.05, b1], [a0, Yd + 1.05, b0]);}
      for (const [a, top] of [[9.5, Y + 14.6], [1.5, Y + 16.2], [-8, Y + 13.2]]) {
        cyl(g, C.mast, .16, .27, top - Yd, a, Yd, 0, 8);
        for (const sd of [-1, 1]) for (const da of [-1.2, 1.2]) rod(g, C.rope, [a, top - 1.4, 0], [a + da, Yd + 1, sd * (hw(a + da) - .1)], .025, 4);
        if (a > 0) for (const yy of [top - 4.2, top - 2]) {const half = Math.min(3.8, (W / 2) * (Y + H - yy) / (H - WL) - .6);rod(g, C.mast, [a + .25, yy, -half], [a + .25, yy, half], .09, 6);}
      }
      cyl(g, C.hullWood, .55, .45, .8, 1.5, Y + 12.6, 0, 10);// the crow's nest
      rod(g, C.mast, [FRAM.ship - .6, Yd + .7, 0], [FRAM.ship + 4.4, Yd + 2.4, 0], .17, 8);
      box(g, C.cabin, 5.5, 2.1, 4.6, -9.75, Yd, 0);box(g, C.hullWood, 5.9, .15, 5, -9.75, Yd + 2.1, 0);box(g, C.hullWood, 1.4, .5, 1.2, -9.2, Yd + 2.25, 0);
      // the wheel (aft), the bell (by the foremast)
      {const wh = new T.Mesh(new T.TorusGeometry(.55, .05, 6, 18), C.hullWood);wh.position.set(-14.2, Yd + 1.25, 0);wh.rotation.y = Math.PI / 2;g.add(wh);for (let k = 0; k < 4; k++) {const f = k * Math.PI / 4;rod(g, C.hullWood, [-14.2, Yd + 1.25 + Math.sin(f) * .7, Math.cos(f) * .7], [-14.2, Yd + 1.25 - Math.sin(f) * .7, -Math.cos(f) * .7], .025, 4);}box(g, C.hullWood, .3, 1.2, .3, -13.9, Yd, 0);}
      box(g, C.hullWood, .12, 1.8, .12, 10.2, Yd, 1.1);box(g, C.hullWood, .12, 1.8, .12, 10.2, Yd, 2.1);box(g, C.hullWood, .14, .14, 1.2, 10.2, Yd + 1.8, 1.6);cyl(g, C.brass, .16, .26, .38, 10.2, Yd + 1.32, 1.6, 10);
      // the cradle under the hull
      for (const a of [-14, -7, 0, 7, 14]) box(g, C.hullWood, .8, kY(a) - Y + .1, Math.min(7, hw(a) * 1.3), a, Y, 0);
      // stairs and gallery on the +b side, a gangway to the deck
      const G0 = 6.0, G1 = 7.8, ra0 = -L / 2 + 3.2, ra1 = -7, gal1 = 2;
      sh.quad(C.inWood, [ra0, Y + .02, G0], [ra1, Yd, G0], [ra1, Yd, G1], [ra0, Y + .02, G1]);
      for (const bb of [G0, G1]) sh.tri(C.inWood, [ra0, Y, bb], [ra1, Y, bb], [ra1, Yd, bb]);
      box(g, C.inWood, gal1 - ra1, .25, G1 - G0, (gal1 + ra1) / 2, Yd - .25, (G0 + G1) / 2);
      for (const a of [ra1, (ra1 + gal1) / 2, gal1]) box(g, C.mast, .2, Yd - Y, .2, a, Y, G1 - .2);
      box(g, C.inWood, 1.6, .2, G0 - hw(-1) + .4, -1, Yd - .2, (G0 + hw(-1)) / 2 - .2);
      for (const [a0, b0, a1, b1, y0, y1] of [[ra0, G0, ra1, G0, Y, Yd], [ra0, G1, ra1, G1, Y, Yd], [ra1, G1, gal1, G1, Yd, Yd], [gal1, G0, gal1, G1, Yd, Yd], [ra1, G0, -1.8, G0, Yd, Yd], [-.2, G0, gal1, G0, Yd, Yd]]) {rod(g, C.hullWood, [a0, y0 + 1, b0], [a1, y1 + 1, b1], .04, 5);}
      // things to find on the hall floor: the dog sledge, the polar bear on its ice, the skin kayak
      {const a = -9, b = -8.1;for (const sd of [-.45, .45]) {box(g, C.hullWood, 2.6, .08, .08, a, Y + .05, b + sd);box(g, C.hullWood, .08, .4, .08, a - .9, Y, b + sd);box(g, C.hullWood, .08, .4, .08, a + .9, Y, b + sd);}box(g, C.hullWood, 2.3, .06, 1.0, a, Y + .4, b);
        for (let d = 0; d < 4; d++) {const da = a + 2.2 + d * 1.0, db = b + (d % 2 ? .45 : -.45);ball(g, C.stone, .3, da, Y + .45, db, 1.5, .8, .7);ball(g, C.stone, .16, da + .5, Y + .62, db);for (const [la, lb] of [[-.25, -.12], [-.25, .12], [.25, -.12], [.25, .12]]) box(g, C.stone, .07, .35, .07, da + la, Y, db + lb);}}
      {const a = 18.5, b = -7.0;box(g, C.ice, 3.2, .5, 2.2, a, Y, b);ball(g, C.bear, .55, a, Y + 1.15, b, 1.7, .95, .95);ball(g, C.bear, .3, a + 1.05, Y + 1.32, b, 1.2, .9, .9);ball(g, C.dark, .06, a + 1.42, Y + 1.32, b);for (const [la, lb] of [[-.6, -.3], [-.6, .3], [.55, -.3], [.55, .3]]) box(g, C.bear, .26, .75, .26, a + la, Y + .5, b + lb);}
      {const a = 4, b = -8.9;ball(g, C.hullWood, .3, a, Y + .9, b, 9, .7, 1.4);for (const da of [-1.4, 1.4]) box(g, C.inWood, .12, .6, .6, a + da, Y, b);}
      // the ticket desk inside the door (left as you come in), signs
      const desk = {a: -L / 2 + 3.6, b: -5};box(g, C.desk, 2.6, 1.05, .8, desk.a, Y, desk.b);
      sign(g, ['Billetter · Tickets', `Frammuseet ${M.MUSEUMS.fram.price} kr`], 2.4, .6, desk.a, Y + 2.2, desk.b - .3, 0, {bg: '#1d2a3a'});
      sign(g, ['Stamp card: find 5 things', 'wheel · bell · sledge · polar bear · kayak'], 3.2, .8, -L / 2 + .3, Y + 2.2, -4.5, Math.PI / 2, {bg: '#5d4037'});
      sign(g, ['FRAM 1892', 'A polar ship of wood: to the ice in the north and the south'], 4, .9, -FRAM.ship - 1.2, Y + 1.6, -4.6, -Math.PI / 2 - .5, {bg: '#1d2a3a'});
      const plates = stampPlates(g, 'fram', Y, Yd);
      // collision: the floor, the deck, gallery, gangway, the stairs; walls in and out; the hull; masts; deckhouse; things
      const iw = W / 2 - 1.4;
      floors.push(floorRect(F, 'Frammuseet hall', -L / 2 + .2, -iw, L / 2 - .2, iw, Y, 5));
      floors.push({name: 'Fram deck', points: outline.slice(0, -1).map(([a, b]) => wp(F, a, b * .98)), y: Yd, ceilingHeight: 3});
      floors.push(floorRect(F, 'Fram gallery', ra1, G0, gal1, G1, Yd, 2.2), floorRect(F, 'Fram gangway', -1.8, hw(-1) - .6, -.2, G0 + .05, Yd, 2.6), rampFloor(F, 'Fram stairs', ra0, G0, ra1, G1, Y, Yd));
      for (const sd of [-1, 1]) {solids.push(wallSolid(F, -L / 2, sd * iw, L / 2, sd * iw, .3, lo - 1, Y + 20), wallSolid(F, -L / 2, sd * (W / 2 + .25), L / 2, sd * (W / 2 + .25), .4, lo - 1, Y + 20));}
      solids.push(wallSolid(F, L / 2, -W / 2, L / 2, W / 2, .4, lo - 1, Y + 20), wallSolid(F, -L / 2, -W / 2, -L / 2, -1.7, .4, lo - 1, Y + 20), wallSolid(F, -L / 2, 1.7, -L / 2, W / 2, .4, lo - 1, Y + 20), wallSolid(F, -L / 2, -1.7, -L / 2, 1.7, .4, Y + 3.4, Y + 20));
      solids.push({points: outline.slice(0, -1).map(([a, b]) => wp(F, a, b)), minY: lo - 1, maxY: Yd - .45, kind: 'ship hull'});
      for (let k = 0; k < outline.length - 1; k++) {const [a0, b0] = outline[k], [a1, b1] = outline[k + 1];if (Math.hypot(a1 - a0, b1 - b0) < .05) continue;if (b0 > 0 && b1 > 0 && Math.max(a0, a1) > -1.9 && Math.min(a0, a1) < -.1) continue;solids.push(wallSolid(F, a0, b0 * .97, a1, b1 * .97, .14, Yd - .2, Yd + 1.1));}
      for (const [a0, b0, a1, b1, y0, y1] of [[ra0, G0, ra1, G0, Y - 1, Yd + 1.1], [ra0, G1, gal1, G1, Y - 1, Yd + 1.1], [gal1, G0, gal1, G1, Y - 1, Yd + 1.1], [ra1, G0, -1.8, G0, Y - 1, Yd + 1.1], [-.2, G0, gal1, G0, Y - 1, Yd + 1.1]]) solids.push(wallSolid(F, a0, b0, a1, b1, .12, y0, y1));
      for (const a of [9.5, 1.5, -8]) solids.push(solidRect(F, a - .3, -.3, a + .3, .3, Yd - .3, Y + 16));
      solids.push(solidRect(F, -12.5, -2.3, -7, 2.3, Yd - .2, Yd + 2.3), solidRect(F, desk.a - 1.3, desk.b - .4, desk.a + 1.3, desk.b + .4, Y - .5, Y + 1.05));
      for (const [a, b, r] of [[-9, -8.1, [-1.3, -.6, 5.7, .6]], [18.5, -7.0, [-1.6, -1.1, 1.6, 1.1]], [4, -8.9, [-2.8, -.5, 2.8, .5]]]) solids.push(solidRect(F, a + r[0], b + r[1], a + r[2], b + r[3], Y - .5, Y + 1.6));
      entrance(F, g, sh, -L / 2, -1, 1.7, Y, solids, floors, 'Frammuseet');sh.flush(g);done(g);
      o.onFloors('museum-fram', floors, true);o.onSolids('museum-fram', solids, true);
      const sx = M.fpt(F, desk.a, desk.b - .9);
      return {g: root, floors, solids, F, Y, Yd, desk, deskSpot: M.fpt(F, desk.a, desk.b + 1.1), plates, staff: [{x: sx[0], s: sx[1], y: Y, h: M.heading(F.v[0], F.v[1])}]};
    }
    // A small brass plate with the thing's number by each thing (where you press □).
    function stampPlates(g, id, Y, Yd, ext = null) {
      const out = [];M.MUSEUMS[id].things.forEach(([tid, label, where, a, b], i) => {
        const y = where === 'deck' ? Yd : where === 'raft' ? Yd : Y, at = ext ? ext[i] : [a, b];
        cyl(g, C.brass, .04, .04, 1.0, at[0], y, at[1], 6);box(g, C.brass, .34, .26, .06, at[0], y + 1.0, at[1]);
        out.push({i, a: at[0], b: at[1], y, label});
      });
      return out;
    }

    // ================= Kon-Tiki Museet =================
    const KON = (() => {const F = hallFrame(D.kontiki.ring, PLAZA), ring = pr(D.kontiki.ring), R = ring.map(([x, s]) => M.fab(F, x, s)), [pa, pb] = M.fab(F, PLAZA[0], PLAZA[1]);
      // the door: the edge (4.5 m or longer) whose middle is nearest the plaza between the two museums
      let di = 0, dd = Infinity;R.forEach((p, i) => {const q = R[(i + 1) % R.length];if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 4.5) return;const d = Math.hypot((p[0] + q[0]) / 2 - pa, (p[1] + q[1]) / 2 - pb);if (d < dd) {dd = d;di = i;}});
      // The ground rises 8 m across the hall (the real museum is built into the slope): the floor is at the door's ground, and
      // the west tile leaves its ground out inside the walls (cut: the outline 0.15 m in, in map metres; issue #303).
      const cut = inset(R, .15).map(([a, b]) => M.fpt(F, a, b)), box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, s] of cut) {box[0] = Math.min(box[0], x);box[1] = Math.min(box[1], s);box[2] = Math.max(box[2], x);box[3] = Math.max(box[3], s);}
      return {F, ring, R, di, cut, box};})();
    if (G.WEST) G.WEST.cuts = (G.WEST.cuts || []).concat([KON.cut]);// (after game-transit's prepare, which starts the list afresh)
    // The ground inside the Kon-Tiki hall is its floor while the hall stands (for walking, the camera, vehicles: game-main's
    // terrainAt asks this first), else null. x, z: world metres.
    function groundAt(x, z) {
      const B = SITES.kontiki.built;if (!B) return null;const l = toL(x, z), b = KON.box;
      if (l.x < b[0] || l.x > b[2] || l.s < b[1] || l.s > b[3]) return null;return inPoly(KON.cut, l.x, l.s) ? B.Y : null;
    }
    function buildKontiki() {
      const {F, ring} = KON, R = ring.map(([x, s]) => M.fab(F, x, s));// the ring in the hall's frame
      const E = edgeFrame(R, KON.di);
      let lo = Infinity;for (let a = -F.L / 2; a <= F.L / 2; a += 3) for (let b = -F.W / 2; b <= F.W / 2; b += 3) {const [x, s] = M.fpt(F, a, b);if (!inPoly(R, a, b)) continue;lo = Math.min(lo, ground(x, s));}
      // the highest ground at the walls (the roof stays 2.4 m over it), the door's ground (the sill: in and just outside the gap)
      let hiRing = -Infinity;for (let i = 0; i < R.length; i++) {const p = R[i], q = R[(i + 1) % R.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));for (let k = 0; k < n; k++) {const [x, s] = M.fpt(F, p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n), gy = ground(x, s);hiRing = Math.max(hiRing, gy);lo = Math.min(lo, gy);}}
      let sill = -Infinity;for (let t = -1.4; t <= 1.41; t += .7) for (const d of [-1.2, -.4, .4]) {const [a, b] = E.at(t, d), [x, s] = M.fpt(F, a, b);sill = Math.max(sill, ground(x, s));}
      const Y = sill + .06, Hh = Math.max(8, hiRing - Y + 2.4), root = holder('Museum: Kon-Tiki Museet'), g = framed(root, F), sh = sheets(), floors = [], solids = [], di = KON.di;
      lo = Math.min(lo, Y - .4);
      const Rin = inset(R, .5);// (the inside walls: clear of the ground's 0.5 m pieces along the cut)
      for (let i = 0; i < R.length; i++) {
        const p = R[i], q = R[(i + 1) % R.length], pi = Rin[i], qi = Rin[(i + 1) % R.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const parts = i === di ? [[0, L / 2 - 1.4], [L / 2 + 1.4, L]] : [[0, L]], lerp = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
        for (const [t0, t1] of parts) {const A = lerp(p, q, t0 / L), B = lerp(p, q, t1 / L), Ai = lerp(pi, qi, t0 / L), Bi = lerp(pi, qi, t1 / L);
          sh.quad(C.kontiOut, [A[0], lo - .3, A[1]], [B[0], lo - .3, B[1]], [B[0], Y + Hh + .4, B[1]], [A[0], Y + Hh + .4, A[1]]);sh.quad(C.inWall, [Ai[0], Y, Ai[1]], [Bi[0], Y, Bi[1]], [Bi[0], Y + Hh, Bi[1]], [Ai[0], Y + Hh, Ai[1]]);
          solids.push(wallSolid(F, A[0], A[1], B[0], B[1], .5, lo - 1, Y + Hh + 1));}
        if (i === di) {const A = lerp(p, q, (L / 2 - 1.4) / L), B = lerp(p, q, (L / 2 + 1.4) / L), Ai = lerp(pi, qi, (L / 2 - 1.4) / L), Bi = lerp(pi, qi, (L / 2 + 1.4) / L);
          sh.quad(C.kontiOut, [A[0], Y + 3.3, A[1]], [B[0], Y + 3.3, B[1]], [B[0], Y + Hh + .4, B[1]], [A[0], Y + Hh + .4, A[1]]);sh.quad(C.inWall, [Ai[0], Y + 3.3, Ai[1]], [Bi[0], Y + 3.3, Bi[1]], [Bi[0], Y + Hh, Bi[1]], [Ai[0], Y + Hh, Ai[1]]);
          sh.quad(C.kontiOut, [A[0], lo - .3, A[1]], [B[0], lo - .3, B[1]], [B[0], Y - .02, B[1]], [A[0], Y - .02, A[1]]);
          // the threshold across the wall's thickness (issue #309: the ground's cut edge showed there in 0.5 m pieces)
          sh.quad(C.kontiOut, [A[0], Y - .02, A[1]], [B[0], Y - .02, B[1]], [Bi[0], Y - .02, Bi[1]], [Ai[0], Y - .02, Ai[1]]);
          // and the opening's sides and top (the wall is 0.5 m thick: you looked into it)
          sh.quad(C.kontiOut, [A[0], Y - .02, A[1]], [Ai[0], Y - .02, Ai[1]], [Ai[0], Y + 3.3, Ai[1]], [A[0], Y + 3.3, A[1]]);sh.quad(C.kontiOut, [B[0], Y - .02, B[1]], [Bi[0], Y - .02, Bi[1]], [Bi[0], Y + 3.3, Bi[1]], [B[0], Y + 3.3, B[1]]);
          sh.quad(C.kontiOut, [A[0], Y + 3.3, A[1]], [B[0], Y + 3.3, B[1]], [Bi[0], Y + 3.3, Bi[1]], [Ai[0], Y + 3.3, Ai[1]]);
          solids.push(wallSolid(F, A[0], A[1], B[0], B[1], .5, Y + 3.3, Y + Hh + 1));}
      }
      const shapeOf = P => new T.Shape(P.map(([a, b]) => new T.Vector2(a, b)));
      // the roof and the ceiling face down (rotateX +90°), the floor up (its outline mirrored, rotateX -90°)
      for (const [P, y, mat, up] of [[R, Y + Hh + .4, C.roofFlat, 0], [Rin, Y + Hh, C.inWall, 0], [Rin, Y, C.inFloor, 1]]) {const geo = new T.ShapeGeometry(shapeOf(up ? P.map(([a, b]) => [a, -b]) : P));geo.rotateX(up ? -Math.PI / 2 : Math.PI / 2);geo.translate(0, y, 0);g.add(new T.Mesh(geo, mat));}
      // the sea round the raft (a dark blue floor), the raft of nine balsa logs, the bamboo cabin, the two-legged mast, the sail
      box(g, C.sea, 19, .05, 9.5, 0, Y, 0);
      const Yr = Y + .34;
      for (let k = 0; k < 9; k++) {const b = -2.66 + k * .665, len = 13.6 - Math.abs(k - 4) * .55;const m = new T.Mesh(new T.CylinderGeometry(.31, .3, len, 9), C.balsa);m.rotation.z = Math.PI / 2;m.position.set(-.3, Y + .03 + .3, b);g.add(m);}
      for (const a of [-5, -1.5, 2, 5.4]) box(g, C.balsa, .22, .08, 6.2, a, Yr - .05, 0);
      box(g, C.bamboo, 4.2, .08, 2.8, -.6, Yr, 0);
      for (const [a0, a1, b0, b1] of [[-2.7, 1.5, -1.4, -1.4], [-2.7, 1.5, 1.4, 1.4], [-2.7, -2.7, -1.4, 1.4]]) {const L = Math.hypot(a1 - a0, b1 - b0);box(g, C.bamboo, a0 === a1 ? .1 : L, 1.4, b0 === b1 ? .1 : L, (a0 + a1) / 2, Yr, (b0 + b1) / 2);}
      sh.quad(C.leaf, [-2.9, Yr + 1.4, -1.6], [1.7, Yr + 1.4, -1.6], [1.7, Yr + 2.0, 0], [-2.9, Yr + 2.0, 0]);sh.quad(C.leaf, [1.7, Yr + 1.4, 1.6], [-2.9, Yr + 1.4, 1.6], [-2.9, Yr + 2.0, 0], [1.7, Yr + 2.0, 0]);
      const mtop = Yr + 8.6, ma = 2.6;rod(g, C.mast, [ma, Yr, -2.4], [ma, mtop, 0], .12, 7);rod(g, C.mast, [ma, Yr, 2.4], [ma, mtop, 0], .12, 7);rod(g, C.mast, [ma - .15, mtop - 1.2, -2.7], [ma - .15, mtop - 1.2, 2.7], .07, 6);
      {const tex = canvasTex(256, 256, (cg, w, h) => {cg.fillStyle = '#d9c7a2';cg.fillRect(0, 0, w, h);cg.strokeStyle = 'rgba(120,100,70,.4)';for (let y = 0; y < h; y += 22) {cg.beginPath();cg.moveTo(0, y);cg.lineTo(w, y);cg.stroke();}
        cg.fillStyle = '#a3261c';cg.beginPath();cg.arc(w / 2, h / 2, 82, 0, TAU);cg.fill();cg.fillStyle = '#d9c7a2';cg.fillRect(w / 2 - 44, h / 2 - 30, 26, 14);cg.fillRect(w / 2 + 18, h / 2 - 30, 26, 14);cg.fillRect(w / 2 - 36, h / 2 + 28, 72, 12);for (let k = 0; k < 12; k++) {const f = k / 12 * TAU;cg.fillStyle = '#a3261c';cg.beginPath();cg.moveTo(w / 2 + Math.cos(f) * 86, h / 2 + Math.sin(f) * 86);cg.lineTo(w / 2 + Math.cos(f + .14) * 112, h / 2 + Math.sin(f + .14) * 112);cg.lineTo(w / 2 + Math.cos(f + .28) * 86, h / 2 + Math.sin(f + .28) * 86);cg.fill();}});
        const s = new T.Mesh(new T.PlaneGeometry(5.2, 4.6), new T.MeshStandardMaterial({map: tex, side: T.DoubleSide, roughness: .9, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .3}));s.position.set(ma - .25, mtop - 3.5, 0);s.rotation.y = Math.PI / 2;g.add(s);}
      {const a = -7.6;rod(g, C.balsa, [a + 1.2, Yr + 1.6, 0], [a - 4.5, Y + .1, 0], .08, 6);box(g, C.balsa, .1, .9, .5, a - 4.3, Y + .05, 0);box(g, C.balsa, .3, 1.4, .3, a + 1, Yr, 0);}
      ball(g, C.parrot, .13, -1.6, Yr + 2.05, -.35, 1, 1.3, 1);ball(g, C.red, .05, -1.72, Yr + 2.15, -.35);
      {const a = 9, b = 6.3;box(g, C.inWood, .3, 1.1, .3, a - 2, Y, b);box(g, C.inWood, .3, 1.1, .3, a + 2, Y, b);ball(g, C.shark, .9, a, Y + 1.9, b, 4.2, .85, 1.1);ball(g, C.spots, .2, a + 1.5, Y + 2.3, b - .5);ball(g, C.spots, .2, a - .8, Y + 2.5, b + .3);
        const fin = new T.Mesh(new T.ConeGeometry(.5, 1.1, 4), C.shark);fin.position.set(a + .2, Y + 2.9, b);fin.rotation.z = -.4;g.add(fin);const tail = new T.Mesh(new T.ConeGeometry(.7, 1.6, 4), C.shark);tail.position.set(a - 4.1, Y + 2.1, b);tail.rotation.z = Math.PI / 2;g.add(tail);}
      {const a = -10, b = -6.8;box(g, C.stone, 1.5, .6, 1.5, a, Y, b);box(g, C.stone, 1.2, 2.6, 1.0, a, Y + .6, b);box(g, C.stone, 1.3, .45, .6, a + .05, Y + 2.25, b + .4);box(g, C.stone, .3, .9, .35, a, Y + 1.6, b + .55);box(g, C.dark, .9, .12, .05, a, Y + 1.35, b + .52);}
      // the door edge's frame: along it (e), into the room (n); a sign facing into the room turns by faceIn, out by faceOut
      const faceIn = Math.atan2(E.n[0], E.n[1]), faceOut = faceIn + Math.PI, deskRot = Math.atan2(-E.e[1], E.e[0]);
      const desk = {a: E.at(3.4, 3.6)[0], b: E.at(3.4, 3.6)[1]};
      box(g, C.desk, 2.4, 1.05, .8, desk.a, Y, desk.b, deskRot);
      {const [sa, sb] = E.at(3.4, 4.4);sign(g, ['Billetter · Tickets', `Kon-Tiki ${M.MUSEUMS.kontiki.price} kr`], 2.2, .55, sa, Y + 2.2, sb, faceOut, {bg: '#7a2414'});}
      {const [sa, sb] = E.at(-3.4, 1.0);sign(g, ['Stamp card: find 5 things', 'steering oar · cabin · parrot · whale shark · stone head'], 3.4, .8, sa, Y + 2.2, sb, faceOut, {bg: '#bf360c'});}
      sign(g, ['KON-TIKI 1947', 'A raft of balsa logs: 101 days over the Pacific'], 4.2, .9, -8.6, Y + 2.0, 3.2, -Math.PI / 2, {bg: '#7a2414'});
      {const [ea, eb] = E.at(0, -.5);sign(g, ['KON-TIKI MUSEET'], 6, 1.2, ea, Y + 4.4, eb, faceOut, {bg: '#7a2414', ph: 102});}
      const plates = stampPlates(g, 'kontiki', Y, Yr);
      // collision: the floor (the hall), the raft (a low solid you step onto), cabin, mast feet, the things, the desk
      floors.push({name: 'Kon-Tiki hall', points: Rin.map(([a, b]) => wp(F, a, b)), y: Y, ceilingHeight: Hh});
      solids.push(solidRect(F, -7.1, -3, 6.5, 3, Y - .6, Yr), solidRect(F, -2.75, -1.45, 1.55, 1.45, Yr - .1, Yr + 2), solidRect(F, ma - .25, -2.6, ma + .25, -2.2, Yr, Yr + 8), solidRect(F, ma - .25, 2.2, ma + .25, 2.6, Yr, Yr + 8));
      solids.push(solidRect(F, 9 - 4.5, 6.3 - 1, 9 + 3.8, 6.3 + 1, Y - .5, Y + 2.8), solidRect(F, -10 - .8, -6.8 - .8, -10 + .8, -6.8 + .8, Y - .5, Y + 3));
      {const c = [[-1.2, -.4], [1.2, -.4], [1.2, .4], [-1.2, .4]].map(([p, q]) => wp(F, desk.a + E.e[0] * p + E.n[0] * q, desk.b + E.e[1] * p + E.n[1] * q));solids.push({points: c, minY: Y - .5, maxY: Y + 1.05, kind: 'desk'});}
      // a slope up to the door when the floor is above the ground outside
      {const mid = E.at(0, 0), out = E.at(0, -4.5), [x, s] = M.fpt(F, out[0], out[1]), gy = ground(x, s);
        if (Y - gy > .22) {const pts = [E.at(-1.5, .1), E.at(1.5, .1), E.at(1.5, -4.5), E.at(-1.5, -4.5)], p0 = wp(F, mid[0], mid[1]), p1 = wp(F, out[0], out[1]), d2 = (p1.x - p0.x) ** 2 + (p1.z - p0.z) ** 2;
          floors.push({name: 'Kon-Tiki entrance', points: pts.map(([a, b]) => wp(F, a, b)), y: Y, slope: {x: (p1.x - p0.x) / d2 * (gy - Y), z: (p1.z - p0.z) / d2 * (gy - Y), origin: p0}, ceilingHeight: 3});
          sh.quad(C.concrete, [pts[0][0], Y + .01, pts[0][1]], [pts[1][0], Y + .01, pts[1][1]], [pts[2][0], gy + .02, pts[2][1]], [pts[3][0], gy + .02, pts[3][1]]);}}
      sh.flush(g);done(g);
      o.onFloors('museum-kontiki', floors, true);o.onSolids('museum-kontiki', solids, true);
      const st = E.at(3.4, 4.4), sx = M.fpt(F, st[0], st[1]), toDoor = [-E.n[0], -E.n[1]], hd = (() => {const a = M.fpt(F, st[0] + toDoor[0], st[1] + toDoor[1]);return M.heading(a[0] - sx[0], a[1] - sx[1]);})();
      return {g: root, floors, solids, F, Y, Yd: Yr, desk, deskSpot: M.fpt(F, ...E.at(3.4, 2.7)), plates, R: Rin, staff: [{x: sx[0], s: sx[1], y: Y, h: hd}]};
    }
    function inPoly(P, x, s) {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const [xi, si] = P[i], [xj, sj] = P[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;}
    function inset(P, d) {// every edge moved inwards by d (the corners where the moved edges meet)
      let A = 0;for (let i = 0; i < P.length; i++) {const [x0, s0] = P[i], [x1, s1] = P[(i + 1) % P.length];A += x0 * s1 - x1 * s0;}const sg = A > 0 ? 1 : -1, n = P.length, out = [];
      const nrm = (a, b) => {const dx = b[0] - a[0], ds = b[1] - a[1], L = Math.hypot(dx, ds) || 1;return [-ds / L * sg, dx / L * sg];};
      for (let i = 0; i < n; i++) {const p = P[(i + n - 1) % n], c = P[i], q = P[(i + 1) % n], n1 = nrm(p, c), n2 = nrm(c, q);let mx = n1[0] + n2[0], ms = n1[1] + n2[1];const ml = Math.hypot(mx, ms) || 1;mx /= ml;ms /= ml;const k = 1 / Math.max(.35, mx * n1[0] + ms * n1[1]);out.push([c[0] + mx * d * k, c[1] + ms * d * k]);}
      return out;
    }
    // The frame of a ring's edge di: e along it, n into the room; at(t, d): t m along from its middle, d m in.
    function edgeFrame(R, di) {const p = R[di], q = R[(di + 1) % R.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), e = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];let n = [-e[1], e[0]];if (!inPoly(R, m[0] + n[0] * 2, m[1] + n[1] * 2)) n = [-n[0], -n[1]];return {e, n, m, L, at: (t, d) => [m[0] + e[0] * t + n[0] * d, m[1] + e[1] * t + n[1] * d]};}

    // ================= Norsk Folkemuseum =================
    const FOLK = (() => {const area = pr(D.folk.area), c = centroid(area);return {area, c, church: M.frame(pr(D.folk.church)), stamps: pr(D.folk.stamps), booth: D.folk.booth, gate: D.folk.gate};})();
    function buildFolk() {
      const root = holder('Museum: Norsk Folkemuseum'), g = new T.Group();root.add(g);g.userData.shadows = true;const sh = sheets(), solids = [], H = D.folk.houses;
      // quads and triangles given in a house's frame (a, y, b) go into the one collector in the map's frame
      const via = F => {const t = ([a, y, b]) => {const [x, s] = M.fpt(F, a, b);return [x, y, s];};return {quad: (m, A, B, Cq, Dq, k) => sh.quad(m, t(A), t(B), t(Cq), t(Dq), k), tri: (m, A, B, Cq) => sh.tri(m, t(A), t(B), t(Cq))};};
      const paints = [C.log, C.log, C.log, C.redWood, C.log, C.ochre, C.log, C.white];
      for (let i = 0; i < H.length; i += 6) {
        const [cx, cs, L, Wd, hd, kind] = H.slice(i, i + 6), F = {c: [cx, cs], u: [Math.sin(hd), -Math.cos(hd)], v: [Math.cos(hd), Math.sin(hd)], L, W: Wd}, hf = framed(g, F), hsh = via(F);
        let lo = Infinity, hi = -Infinity;for (const [a, b] of [[-L / 2, -Wd / 2], [L / 2, -Wd / 2], [L / 2, Wd / 2], [-L / 2, Wd / 2], [0, 0]]) {const [x, s] = M.fpt(F, a, b), gy = ground(x, s);lo = Math.min(lo, gy);hi = Math.max(hi, gy);}
        const paint = paints[(i / 6 * 7 + 3) % paints.length], posts = kind === 2 ? 1.0 : 0, wallH = kind === 2 ? 2.2 : Math.min(3.4, 2.5 + L * .03), y0 = hi + posts, roofH = Wd * (kind === 2 ? .42 : .3), turf = kind !== 2 && paint === C.log;
        if (kind === 2) {for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(hf, C.log, .3, posts + hi - lo + .3, .3, a * (L / 2 - .4), lo - .3, b * (Wd / 2 - .4));box(hf, paint, L, wallH * .45, Wd, 0, y0, 0);box(hf, paint, L + .5, wallH * .55, Wd + .5, 0, y0 + wallH * .45, 0);}
        else box(hf, paint, L, wallH + hi - lo + .3, Wd, 0, lo - .3, 0);
        const top = y0 + wallH, ov = .45, rw = (kind === 2 ? Wd + .5 : Wd) / 2 + ov, rm = turf ? C.turf : C.shingle;
        for (const sd of [-1, 1]) {hsh.quad(rm, [-L / 2 - ov, top - .12, sd * rw], [L / 2 + ov, top - .12, sd * rw], [L / 2 + ov, top + roofH, 0], [-L / 2 - ov, top + roofH, 0]);hsh.quad(C.tar, [L / 2 + ov, top - .3, sd * rw], [-L / 2 - ov, top - .3, sd * rw], [-L / 2 - ov, top + roofH - .18, 0], [L / 2 + ov, top + roofH - .18, 0]);}
        for (const sd of [-1, 1]) hsh.tri(paint === C.log ? C.log : paint, [sd * L / 2, top, -Wd / 2 * (kind === 2 ? 1.04 : 1)], [sd * L / 2, top, Wd / 2 * (kind === 2 ? 1.04 : 1)], [sd * L / 2, top + roofH - .1, 0]);
        if (L > 5 && kind !== 2) {box(hf, C.dark, 1.0, 1.9, .06, -L / 4, hi, Wd / 2 + .02);box(hf, C.dark, .8, .7, .06, L / 5, hi + 1.1, Wd / 2 + .02);box(hf, C.dark, .8, .7, .06, L / 5, hi + 1.1, -Wd / 2 - .02);}
        solids.push(Object.assign(solidRect(F, -L / 2, -Wd / 2, L / 2, Wd / 2, lo - 1, top + roofH), {kind: 'old house'}));
      }
      // Gol stave church: tarred wood, the low gallery round it, three tiers of steep roofs, the spire, dragon heads
      {const F = FOLK.church, cf = framed(g, F), csh = via(F), L = Math.max(9, F.L), Wd = Math.max(6.5, F.W);let lo = Infinity, hi = -Infinity;for (const [a, b] of [[-L / 2, -Wd / 2], [L / 2, -Wd / 2], [L / 2, Wd / 2], [-L / 2, Wd / 2]]) {const [x, s] = M.fpt(F, a, b), gy = ground(x, s);lo = Math.min(lo, gy);hi = Math.max(hi, gy);}
        const y = hi, gab = (l, w, top, h, mat, mat2 = C.tar) => {for (const sd of [-1, 1]) {csh.quad(mat, [-l / 2, top, sd * w / 2], [l / 2, top, sd * w / 2], [l / 2, top + h, 0], [-l / 2, top + h, 0]);csh.quad(mat2, [l / 2, top - .15, sd * w / 2], [-l / 2, top - .15, sd * w / 2], [-l / 2, top + h - .15, 0], [l / 2, top + h - .15, 0]);csh.tri(mat2, [sd * l / 2, top, -w / 2], [sd * l / 2, top, w / 2], [sd * l / 2, top + h, 0]);}};
        box(cf, C.tar, L + 1.4, y - lo + 2.0, Wd + 1.4, 0, lo - .3, 0);gab(L + 2.2, Wd + 2.2, y + 1.9, 1.1, C.shingle);
        box(cf, C.tar, L * .82, 5.2, Wd * .78, 0, y + 1.8, 0);gab(L * .82 + .6, Wd * .78 + .6, y + 7, Wd * .7, C.shingle);
        box(cf, C.tar, L * .45, 2.4, Wd * .5, 0, y + 7 + Wd * .45, 0);gab(L * .45 + .5, Wd * .5 + .5, y + 9.4 + Wd * .45, Wd * .45, C.shingle);
        const spire = new T.Mesh(new T.ConeGeometry(1.0, 5.5, 4), C.shingle);spire.position.set(0, y + 9.4 + Wd * .9 + 2.6, 0);spire.rotation.y = Math.PI / 4;cf.add(spire);
        for (const sd of [-1, 1]) for (const [hh, l] of [[y + 7 + Wd * .7, L * .82 / 2 + .3], [y + 9.4 + Wd * .9, L * .45 / 2 + .25]]) {const d = new T.Mesh(new T.ConeGeometry(.16, 1.5, 5), C.shingle);d.position.set(sd * (l + .45), hh + .35, 0);d.rotation.z = sd * -1.1;cf.add(d);}
        box(cf, C.dark, 1.2, 2.2, .08, -L / 2 - .7, y, 0, Math.PI / 2);
        solids.push(Object.assign(solidRect(F, -L / 2 - .7, -Wd / 2 - .7, L / 2 + .7, Wd / 2 + .7, lo - 1, y + 20), {kind: 'stave church'}));
      }
      // the well, the goat, the stamp posts, the ticket booth at the gate
      const [wx, ws] = FOLK.stamps[3], wy = ground(wx, ws);cyl(g, C.stone, .85, .95, .8, wx, wy - .1, ws, 12);cyl(g, C.dark, .62, .62, .05, wx, wy + .68, ws, 12);for (const d of [-.8, .8]) box(g, C.log, .14, 2.1, .14, wx + d, wy, ws);rod(g, C.log, [wx - .9, wy + 1.9, ws], [wx + .9, wy + 1.9, ws], .07, 6);
      sh.quad(C.shingle, [wx - 1.1, wy + 1.9, ws - .8], [wx + 1.1, wy + 1.9, ws - .8], [wx + 1.1, wy + 2.5, ws], [wx - 1.1, wy + 2.5, ws]);sh.quad(C.shingle, [wx + 1.1, wy + 1.9, ws + .8], [wx - 1.1, wy + 1.9, ws + .8], [wx - 1.1, wy + 2.5, ws], [wx + 1.1, wy + 2.5, ws]);cyl(g, C.log, .18, .14, .3, wx + .2, wy + 1.2, ws, 8);
      solids.push({points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {const w = toW(wx + a, ws + b);return {x: w.x, z: w.z};}), minY: wy - 1, maxY: wy + 2.6, kind: 'well'});
      const [gx, gs] = FOLK.stamps[4], gy = ground(gx, gs), gh = -.7, gt = turned(g, gx, gy, gs, gh);
      ball(gt, C.goat, .3, 0, .72, 0, .85, .9, 1.6);ball(gt, C.goat, .15, 0, .98, -.55, .9, 1, 1.3);for (const [la, lb] of [[-.14, -.32], [.14, -.32], [-.14, .3], [.14, .3]]) box(gt, C.goat, .08, .55, .08, la, 0, lb);
      for (const sd of [-.06, .06]) {const h = new T.Mesh(new T.ConeGeometry(.035, .25, 5), C.dark);h.position.set(sd, 1.15, -.5);h.rotation.x = .6;gt.add(h);}ball(gt, C.goat, .06, 0, .84, -.72, 1, 1.6, 1);
      solids.push({points: boxPts(gx, gs, gh, .5, .9), minY: gy - 1, maxY: gy + 1.2, kind: 'goat'});
      const plates = FOLK.stamps.map(([x, s], i) => {const y = ground(x, s);cyl(g, C.log, .07, .07, 1.1, x, y, s, 6);box(g, C.brass, .36, .26, .06, x, y + 1.05, s);return {i, x, s, y, label: M.MUSEUMS.folk.things[i][1]};});
      // the ticket booth, its window toward the gate; the gate's frame with the name
      const [bx, bs] = FOLK.booth, by = ground(bx, bs), [ex, es] = FOLK.gate, bh = M.heading(ex - bx, es - bs), bt = turned(g, bx, by, bs, bh);
      box(bt, C.redWood, 2.6, 2.4, 2.0, 0, -.2, 0);box(bt, C.shingle, 3.1, .14, 2.6, 0, 2.2, 0);box(bt, C.shingle, 3.1, .3, .3, 0, 2.34, 0);
      box(bt, C.dark, 1.4, .9, .06, 0, 1.0, -1.02);sign(bt, ['Billetter', `Folkemuseet ${M.MUSEUMS.folk.price} kr`], 2.2, .55, 0, 2.0, -1.06, Math.PI, {bg: '#5d2a1a'});
      solids.push({points: boxPts(bx, bs, bh, 1.3, 1.0), minY: by - 1, maxY: by + 2.6, kind: 'ticket booth'});
      // (the gate across the way in: FOLK.gate[2] is the heading out of the museum; data before 4 Dec 2026 had none)
      const gateH = Number.isFinite(D.folk.gate[2]) ? D.folk.gate[2] : bh, gw = turned(g, ex, ground(ex, es), es, gateH);for (const d of [-2.4, 2.4]) box(gw, C.log, .3, 3.2, .3, d, -.3, 0);box(gw, C.log, 5.2, .35, .35, 0, 2.9, 0);
      sign(gw, ['NORSK FOLKEMUSEUM', 'Old houses from all over Norway'], 4.2, .8, 0, 2.4, -.2, Math.PI, {bg: '#5d2a1a'});sign(gw, ['NORSK FOLKEMUSEUM'], 4.2, .5, 0, 2.55, .2, 0, {bg: '#5d2a1a', ph: 61});
      for (const d of [-2.4, 2.4]) solids.push({points: boxPts(...l2m(ex, es, gateH, d, 0), gateH, .2, .2), minY: ground(ex, es) - 1, maxY: ground(ex, es) + 3.2, kind: 'gate'});
      const front = l2m(bx, bs, bh, 0, -1.7);
      sh.flush(g);done(g);
      o.onSolids('museum-folk', solids, true);
      return {g: root, floors: [], solids, plates, booth: {x: front[0], s: front[1]}, staff: [{x: bx, s: bs, h: bh}]};
    }

    // ================= Vigelandsparken =================
    const VIG = (() => {
      const hunt = D.vig.hunt.map(([x0, s0, h0, kind, pose, label], i) => {const [x, s, h] = kind === 0 ? onParapet(x0, s0, h0) : [x0, s0, h0];return {i, x, s, h, kind, pose, label};});
      const bridge = [];for (let i = 0; i < D.vig.bridge.length; i += 3) {const p = onParapet(D.vig.bridge[i], D.vig.bridge[i + 1], D.vig.bridge[i + 2]);if (!hunt.some(t => Math.hypot(t.x - p[0], t.s - p[1]) < 2.2) && !bridge.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.2)) bridge.push(p);}
      return {hunt, bridge, c: [-4200, 1040], mono: D.vig.mono};})();
    // Where you stand to copy a statue: in front of it (on the bridge deck, on the plateau's step), facing its way; on the
    // crowded plateau a little further out or to one side when another statue stands there (the first free of a few places).
    const OTHERS = (() => {const out = VIG.hunt.filter(t => t.kind < 2).map(t => [t.x, t.s]);for (const p of VIG.bridge) out.push([p[0], p[1]]);for (let i = 0; i < D.vig.plateau.length; i += 3) out.push([D.vig.plateau[i], D.vig.plateau[i + 1]]);return out;})();
    const SPOTS = VIG.hunt.map(t => {
      const d = t.kind === 2 ? 2.6 : t.kind === 3 ? 3.2 : t.kind === 1 ? 1.9 : 1.5, tries = [[0, d], [0, d + .7], [.55, d], [-.55, d], [.9, d + .4], [-.9, d + .4], [0, d + 1.4]];
      let first = null;
      for (const [turn, r] of tries) {const a = t.h + turn, p = [t.x + Math.sin(a) * r, t.s - Math.cos(a) * r];first = first || p;if (OTHERS.every(([x, s]) => (x === t.x && s === t.s) || Math.hypot(x - p[0], s - p[1]) > 1.6)) return p;}
      return first;
    });
    const poseSpot = t => SPOTS[t.i];
    // a figure that is not in the hunt is left out where it would stand on a pose spot
    const clearOfSpots = (x, s) => SPOTS.every(p => Math.hypot(p[0] - x, p[1] - s) > 1.6);
    function buildVig() {
      const root = holder('Park: Vigelandsparken statues'), g = new T.Group();root.add(g);g.userData.shadows = true;const solids = [], sh = sheets();
      const plaqueAt = (parent, i, x, y, z, yaw) => {const m = new T.Mesh(new T.PlaneGeometry(.32, .2), C.plaque);const uv = m.geometry.attributes.uv, cx = i % 5, cy = Math.floor(i / 5);for (let k = 0; k < 4; k++) uv.setXY(k, (cx + uv.getX(k)) / 5, 1 - (cy + 1 - uv.getY(k)) / 4);m.position.set(x, y, z);m.rotation.y = yaw;parent.add(m);};
      const placeStatue = (x, s, h, pose, sc, mat, base, idx, single) => {
        const bronze = mat === C.bronze, f = [Math.sin(h), -Math.cos(h)], gIn = ground(x + f[0], s + f[1]), gy = ground(x, s), low = Math.min(gy, gIn), top = (bronze ? Math.max(gy, gIn) : gy) + base, pg = turned(g, x, 0, s, h);
        const bw = bronze ? .9 : 1.7, bd = bronze ? .9 : 1.5;box(pg, C.granite, bw, top - low + .3, bd, 0, low - .3, 0);
        if (single) figureInto(pg, mat, pose, sc, 0, top - M.lowest(M.figure(pose, sc)), 0);else statue(pg, mat, pose, sc, 0, top, 0, 0);
        if (idx !== undefined) plaqueAt(pg, idx, 0, top - Math.min(.3, base / 2), -bd / 2 - .012, Math.PI);
        solids.push({points: boxPts(x, s, h, bw / 2 + .05, bd / 2 + .05), minY: low - 1, maxY: top + 1.6, kind: 'statue'});
      };
      // The 20 of the hunt (bronze on the bridge, granite on the plateau), the Monolith's bodies, the Wheel of Life
      for (const t of VIG.hunt) {
        if (t.kind === 0) placeStatue(t.x, t.s, t.h, t.pose, M.SCALE[t.pose] || 1, C.bronze, 1.05, t.i);
        else if (t.kind === 1) placeStatue(t.x, t.s, t.h, t.pose, (M.SCALE[t.pose] || 1) * 1.15, C.granite, .45, t.i);
        else if (t.kind === 3) {lo = true;// the Wheel of Life: seven figures in a ring on a granite block
          const gy = ground(t.x, t.s), wg = turned(g, t.x, gy, t.s, t.h);box(wg, C.granite, 4.2, 1.3, 1.4, 0, -.3, 0);
          const ring = new T.Group();ring.position.set(0, 1.0 + 1.95, 0);wg.add(ring);
          for (let k = 0; k < 7; k++) {const f = k / 7 * TAU;figureInto(ring, C.bronze, k % 2 ? 'wheel' : 'leap', .8, Math.sin(f) * 1.5, Math.cos(f) * 1.5, 0, 0, 0, Math.atan2(-Math.cos(f), -Math.sin(f)));}
          plaqueAt(wg, t.i, 0, .65, -.712, Math.PI);solids.push({points: boxPts(t.x, t.s, t.h, 2.15, .75), minY: gy - 1, maxY: gy + 5, kind: 'statue'});lo = false;
        } else {lo = true;// the Monolith: bodies up its four faces (the column itself is the west map's landmark)
          const [mx, ms] = VIG.mono, top = ground(mx + 1.9, ms), mg = new T.Group();mg.position.set(mx, top, ms);g.add(mg);
          for (let f = 0; f < 4; f++) for (let k = 0; k < 6; k++) {const y = .2 + k * 2.4 + (f % 2) * 1.0, r = (1.6 - .45 * y / 15.5) * .707 + .16, ang = f * Math.PI / 2 + (k % 2 ? .22 : -.22);
            figureInto(mg, C.granite, ['reach', 'stretch', 'wheel', 'lookup', 'leap', 'reach'][(k + f) % 6], .62, Math.sin(ang) * r, y, Math.cos(ang) * r, ang + Math.PI, -.08);}
          const pm = turned(g, mx, top, ms, 0);plaqueAt(pm, t.i, 0, .9, -1.35, Math.PI);lo = false;
        }
      }
      // the other figures: the bridge (bronze on granite posts) and the plateau's groups (granite), one figure each
      const PL = D.vig.plateau;lo = true;
      VIG.bridge.forEach(([x, s, h], k) => {if (clearOfSpots(x, s)) placeStatue(x, s, h, M.DECOR[(k * 5 + 1) % M.DECOR.length], .9, C.bronze, 1.05, undefined, true);});
      for (let i = 0; i < PL.length; i += 3) if (clearOfSpots(PL[i], PL[i + 1])) placeStatue(PL[i], PL[i + 1], PL[i + 2], ['hug', 'kneel', 'sitback', 'stoop', 'carry', 'lift', 'wrestle', 'think'][(i / 3) % 8], 1.1, C.granite, .45, undefined, (i / 3) % 3 !== 0);
      lo = false;sh.flush(g);done(g);
      for (const q of capGeo.values()) q.dispose();capGeo.clear();
      o.onSolids('park-vigeland', solids, true);
      return {g: root, floors: [], solids};
    }

    // ================= Ekebergparken =================
    const EKE = (() => {const T3 = D.eke.trail, trail = [];for (let i = 0; i < T3.length; i += 3) trail.push({i: i / 3, x: T3[i], s: T3[i + 1], h: T3[i + 2]});const F = M.frame(pr(D.eke.rest));return {trail, F, c: [-760, 4250]};})();
    // The restaurant: which long side looks at the city (the Opera, Bjørvika: north-north-west) gets the window table.
    const OPERA = [-1314, 3218];
    function buildEke() {
      const root = holder('Park: Ekebergparken'), g = new T.Group();root.add(g);g.userData.shadows = true;const solids = [], floors = [], sh = sheets();
      // ---- the sculptures (shapes of the game's own; the names are made up) ----
      for (const t of EKE.trail) {
        const [kind, , mat0] = M.TRAIL[t.i], mat = C[mat0] || C.steel, gy = ground(t.x, t.s), sg = new T.Group();sg.position.set(t.x, gy, t.s);sg.rotation.y = -t.h;g.add(sg);
        box(sg, C.concrete, 2.2, .35, 2.2, 0, -.25, 0);const y = .1;
        if (kind === 'stack') for (let k = 0; k < 6; k++) box(sg, mat, 1.2 - k * .12, .62, 1.2 - k * .12, Math.sin(k * 1.7) * .25, y + k * .62, Math.cos(k * 1.3) * .2, k * .4);
        else if (kind === 'ring') {const m = new T.Mesh(new T.TorusGeometry(1.25, .22, 10, 28), mat);m.position.set(0, y + 1.7, 0);sg.add(m);box(sg, mat, .5, .45, .5, 0, y, 0);}
        else if (kind === 'twist') for (let k = 0; k < 10; k++) box(sg, mat, .75, .34, .75, 0, y + k * .34, 0, k * .17);
        else if (kind === 'slabs') for (let k = 0; k < 3; k++) {const m = box(sg, mat, .35, 2.6 - k * .4, 1.3, (k - 1) * .7, y, 0);m.rotation.z = (k - 1) * .22;}
        else if (kind === 'arch') {const m = new T.Mesh(new T.TorusGeometry(1.3, .2, 8, 20, Math.PI), mat);m.position.set(0, y, 0);sg.add(m);}
        else if (kind === 'spheres') for (let k = 0; k < 7; k++) ball(sg, mat, .42 - k * .03, Math.cos(k * 2.4) * .55, y + .4 + k * .42, Math.sin(k * 2.4) * .55);
        else if (kind === 'ribbon') for (let k = 0; k < 14; k++) {const f = k / 14 * TAU * 1.2;box(sg, mat, .9, .16, .16, Math.cos(f) * .45, y + .2 + k * .2, Math.sin(f) * .45, -f);}
        else if (kind === 'disc') {cyl(sg, mat, .09, .12, 2.1, 0, y, 0, 8);cyl(sg, mat, 1.35, 1.35, .14, 0, y + 2.1, 0, 24);}
        else if (kind === 'cone') {const m = new T.Mesh(new T.ConeGeometry(.9, 2.6, 7, 1, true), mat);m.material.side = T.DoubleSide;m.position.set(0, y + 1.3, 0);m.rotation.z = .35;sg.add(m);}
        else if (kind === 'frame') {for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {box(sg, mat, .12, 1.9, .12, a * .9, y, b * .9);box(sg, mat, 1.92, .12, .12, 0, y + (a > 0 ? 1.84 : 0), b * .9);box(sg, mat, .12, .12, 1.92, a * .9, y + (b > 0 ? 1.84 : 0), 0);}}
        // a small plate on a post, toward the path
        cyl(sg, C.dark, .04, .04, .9, 1.4, 0, -.9, 6);box(sg, C.brass, .4, .26, .06, 1.4, .88, -.9);
        solids.push({points: [[-1.1, -1.1], [1.1, -1.1], [1.1, 1.1], [-1.1, 1.1]].map(([a, b]) => {const w = toW(t.x + a * Math.cos(t.h) - b * Math.sin(t.h), t.s + a * Math.sin(t.h) + b * Math.cos(t.h));return {x: w.x, z: w.z};}), minY: gy - 1, maxY: gy + 3.2, kind: 'sculpture'});
      }
      // ---- Ekebergrestauranten: a white building of the 1920s, long window bands toward the city; the dining room ----
      const F = EKE.F, L = F.L, Wd = F.W, sp = groundSpan(F, -L / 2, -Wd / 2, L / 2, Wd / 2, 2), Y = sp.hi + .15, lo = sp.lo, H1 = 4.0, H2 = 3.4, rf = framed(g, F);
      // the four sides (k 0..3, round the frame): P -> Q, along e, outward n (in the frame); nm: outward in the map
      const corners = [[-L / 2, -Wd / 2], [L / 2, -Wd / 2], [L / 2, Wd / 2], [-L / 2, Wd / 2]];
      const sides = corners.map((P, k) => {const Q = corners[(k + 1) % 4], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]), e = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len], n = [e[1], -e[0]];return {P, Q, len, e, n, nm: [F.u[0] * n[0] + F.v[0] * n[1], F.u[1] * n[0] + F.v[1] * n[1]]};});
      const at = (k, t, d = 0) => {const S = sides[k];return [S.P[0] + S.e[0] * t + S.n[0] * d, S.P[1] + S.e[1] * t + S.n[1] * d];};
      const toCity = (() => {const dx = OPERA[0] - F.c[0], ds = OPERA[1] - F.c[1], l = Math.hypot(dx, ds);return [dx / l, ds / l];})();
      const look = sides.map(S => S.nm[0] * toCity[0] + S.nm[1] * toCity[1]), best = look.indexOf(Math.max(...look)), win = look.map((v, k) => v > -.2 || k === best), doorSide = look.indexOf(Math.min(...look));
      const doorT = sides[doorSide].len * .7, faceOf = k => Math.atan2(sides[k].n[0], sides[k].n[1]), alongOf = k => Math.atan2(-sides[k].e[1], sides[k].e[0]);
      for (let k = 0; k < 4; k++) {
        const len = sides[k].len, cuts = win[k] ? [[.9, len - .9, Y + .85, Y + 3.3], [.9, len - .9, Y + H1 + .7, Y + H1 + 2.8]] : [];if (k === doorSide) cuts.push([doorT - 1.1, doorT + 1.1, Y, Y + 2.6]);
        const seg = (t0, t1, y0, y1, mat, d = 0) => {const A = at(k, t0, d), B = at(k, t1, d);sh.quad(mat, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]);};
        const ys = [...new Set([lo - .4, Y, Y + H1, Y + H1 + H2 + .9, ...cuts.flatMap(c => [c[2], c[3]])])].sort((p, q) => p - q);
        for (let r = 0; r + 1 < ys.length; r++) {
          const y0 = ys[r], y1 = ys[r + 1], gaps = cuts.filter(c => c[2] <= y0 + 1e-6 && c[3] >= y1 - 1e-6).sort((p, q) => p[0] - q[0]), room = y0 >= Y - 1e-6 && y1 <= Y + H1 + 1e-6;let t = 0;
          for (const c of [...gaps, [len, len]]) {if (c[0] > t + 1e-3) {seg(t, c[0], y0, y1, C.render, 0);if (room) seg(t, c[0], y0, y1, C.inWarm, -.3);}t = Math.max(t, c[1]);}
        }
        for (const [t0, t1, y0, y1] of cuts) {
          if (y0 <= Y + 1e-6) {for (const t of [t0, t1]) {const A = at(k, t, -.15);box(rf, C.frameDark, .12, 2.6, .34, A[0], Y, A[1], alongOf(k));}continue;}// the door's frame
          seg(t0, t1, y0, y1, C.glass, -.08);if (y0 > Y + H1) seg(t0, t1, y0, y1, C.inWarm, -.7);
          const n = Math.max(1, Math.round((t1 - t0) / 1.6));for (let j = 0; j <= n; j++) {const A = at(k, t0 + (t1 - t0) * j / n, -.08);box(rf, C.frameDark, .09, y1 - y0, .09, A[0], y0, A[1]);}
        }
        const A0 = at(k, 0), A1 = at(k, len);
        if (k === doorSide) {const D0 = at(k, doorT - 1.1), D1 = at(k, doorT + 1.1);solids.push(wallSolid(F, A0[0], A0[1], D0[0], D0[1], .45, lo - 1, Y + 9), wallSolid(F, D1[0], D1[1], A1[0], A1[1], .45, lo - 1, Y + 9), wallSolid(F, D0[0], D0[1], D1[0], D1[1], .45, Y + 2.6, Y + 9));}
        else solids.push(wallSolid(F, A0[0], A0[1], A1[0], A1[1], .45, lo - 1, Y + 9));
      }
      box(rf, C.roofFlat, L + .3, .3, Wd + .3, 0, Y + H1 + H2 + .6, 0);box(rf, C.render, L + .4, .35, Wd + .4, 0, Y + H1 - .15, 0);
      box(rf, C.parquet, L - .5, .2, Wd - .5, 0, Y - .2, 0);box(rf, C.inWarm, L - .6, .05, Wd - .6, 0, Y + H1 - .3, 0);
      {const [sa, sb] = at(doorSide, doorT, .26);sign(rf, ['EKEBERGRESTAURANTEN'], 7, .8, sa, Y + 3.25, sb, faceOf(doorSide), {bg: '#f3f1ea', fg: '#3a2a1a', ph: 58, glow: .15});}
      // the tables: a row along each window side, more in the middle; the bar on a side wall; lamps over every table
      const barSide = [(doorSide + 1) % 4, (doorSide + 3) % 4].sort((p, q) => look[p] - look[q])[0], bar = at(barSide, sides[barSide].len / 2, -1.2), doorIn = at(doorSide, doorT, -1.5);
      const tables = [];
      for (let k = 0; k < 4; k++) if (win[k]) for (let t = 2.4; t < sides[k].len - 2.1; t += 3.4) {const [a, b] = at(k, t, -1.5);tables.push({k, t, a, b});}
      for (let a = -L / 2 + 4.5; a < L / 2 - 4.4; a += 4.2) for (let b = -Wd / 2 + 5; b < Wd / 2 - 4.9; b += 4.5) if (!tables.some(q => Math.hypot(q.a - a, q.b - b) < 3)) tables.push({k: -1, t: 0, a, b});
      const kept = tables.filter(q => Math.hypot(q.a - bar[0], q.b - bar[1]) > 3.6 && Math.hypot(q.a - doorIn[0], q.b - doorIn[1]) > 3);
      const wt = kept.filter(q => q.k === best).sort((p, q) => Math.abs(p.t - sides[best].len / 2) - Math.abs(q.t - sides[best].len / 2))[0] || kept[0];
      for (const q of kept) {
        cyl(rf, C.chair, .05, .05, .72, q.a, Y, q.b, 6);cyl(rf, C.cloth, .55, .55, .05, q.a, Y + .72, q.b, 14);
        const e = q.k >= 0 ? sides[q.k].e : [1, 0], n = q.k >= 0 ? sides[q.k].n : [0, 1];
        for (const [p, d] of [[.85, 0], [-.85, 0], ...(q.k >= 0 ? [[0, -.85]] : [])]) box(rf, C.chair, .44, .46, .44, q.a + e[0] * p + n[0] * d, Y, q.b + e[1] * p + n[1] * d);
        ball(rf, C.warm, .16, q.a, Y + H1 - 1.0, q.b);rod(rf, C.dark, [q.a, Y + H1 - .3, q.b], [q.a, Y + H1 - .85, q.b], .012, 3);
        solids.push(solidRect(F, q.a - .6, q.b - .6, q.a + .6, q.b + .6, Y - .3, Y + .78));
      }
      box(rf, C.chair, 5, 1.1, .8, bar[0], Y, bar[1], alongOf(barSide));box(rf, C.dark, 5, 1.6, .3, ...at(barSide, sides[barSide].len / 2, -.25).flatMap((v, i) => i ? [v] : [v, Y + 1.0]), alongOf(barSide));
      {const c = [[-2.6, -.5], [2.6, -.5], [2.6, .5], [-2.6, .5]].map(([p, d]) => {const S = sides[barSide];return wp(F, bar[0] + S.e[0] * p + S.n[0] * d, bar[1] + S.e[1] * p + S.n[1] * d);});solids.push({points: c, minY: Y - .3, maxY: Y + 1.1, kind: 'bar'});}
      // the window seat: on the room side of the table, facing the window (and the city)
      const S0 = sides[wt.k >= 0 ? wt.k : best], seatAB = [wt.a - S0.n[0] * .85, wt.b - S0.n[1] * .85], [sx, ss] = M.fpt(F, seatAB[0], seatAB[1]);
      const plate = new T.Group();{const [px, ps] = M.fpt(F, wt.a - S0.n[0] * .28, wt.b - S0.n[1] * .28);plate.position.set(px, Y + .775, ps);cyl(plate, C.cloth, .17, .14, .03, 0, 0, 0, 14);ball(plate, C.food, .09, -.03, .06, 0, 1.6, .5, 1);ball(plate, C.ochre, .05, .07, .05, .05);ball(plate, C.ochre, .05, .06, .05, -.06);plate.visible = false;root.add(plate);}
      // the floor inside, the way in (a slope when the floor is above the ground at the door)
      floors.push(floorRect(F, 'Ekebergrestauranten', -L / 2 + .3, -Wd / 2 + .3, L / 2 - .3, Wd / 2 - .3, Y, H1 - .3));
      {const D0 = at(doorSide, doorT, 0), Dout = at(doorSide, doorT, 4.5), [x, s] = M.fpt(F, Dout[0], Dout[1]), gy = ground(x, s);
        if (Y - gy > .2) {const pts = [at(doorSide, doorT - 1.2, -.3), at(doorSide, doorT + 1.2, -.3), at(doorSide, doorT + 1.2, 4.5), at(doorSide, doorT - 1.2, 4.5)], p0 = wp(F, D0[0], D0[1]), p1 = wp(F, Dout[0], Dout[1]), d2 = (p1.x - p0.x) ** 2 + (p1.z - p0.z) ** 2;
          floors.push({name: 'Ekebergrestauranten steps', points: pts.map(([a, b]) => wp(F, a, b)), y: Y, slope: {x: (p1.x - p0.x) / d2 * (gy - Y), z: (p1.z - p0.z) / d2 * (gy - Y), origin: p0}, ceilingHeight: 3});
          sh.quad(C.concrete, [pts[0][0], Y + .01, pts[0][1]], [pts[1][0], Y + .01, pts[1][1]], [pts[2][0], gy + .02, pts[2][1]], [pts[3][0], gy + .02, pts[3][1]]);}}
      sh.flush(rf);done(g);
      for (const q of capGeo.values()) q.dispose();capGeo.clear();
      o.onFloors('park-ekeberg', floors, true);o.onSolids('park-ekeberg', solids, true);
      const barFront = M.fpt(F, ...at(barSide, sides[barSide].len / 2, -2.2)), barMan = M.fpt(F, ...at(barSide, sides[barSide].len / 2, -.7)), inward = [-sides[barSide].nm[0], -sides[barSide].nm[1]];
      return {g: root, floors, solids, Y, seat: {x: sx, s: ss, h: M.heading(S0.nm[0], S0.nm[1])}, plate, bar: barFront, staff: [{x: barMan[0], s: barMan[1], y: Y, h: M.heading(inward[0], inward[1])}], doorOut: M.fpt(F, ...at(doorSide, doorT, 3))};
    }

    // ---------------- Sites: built near, freed far ----------------
    const SITES = {
      fram: {c: FRAM.F.c, build: buildFram, built: null}, kontiki: {c: KON.F.c, build: buildKontiki, built: null},
      folk: {c: FOLK.c, build: buildFolk, built: null}, vig: {c: VIG.c, build: buildVig, built: null}, eke: {c: EKE.c, build: buildEke, built: null}};
    const keyOf = id => id === 'vig' ? 'park-vigeland' : id === 'eke' ? 'park-ekeberg' : 'museum-' + id;
    function free(id) {const S = SITES[id], B = S.built;if (!B) return;if (B.floors.length) o.onFloors(keyOf(id), B.floors, false);o.onSolids(keyOf(id), B.solids, false);
      for (const a of B.avs || []) {a.av.group.parent && a.av.group.parent.remove(a.av.group);a.av.dispose && a.av.dispose();}B.g.parent && B.g.parent.remove(B.g);dispose(B.g);S.built = null;}
    // The people at the desks (GameAvatars), made within 40 m, gone beyond 60 m.
    const AV = G.GameAvatars ? G.GameAvatars.create({T, lib}) : null;
    function staffTick(id, B, l, camera, dt) {
      const near = B.staff || [], d = near.length ? Math.min(...near.map(q => Math.hypot(q.x - l.x, q.s - l.s))) : Infinity;
      if (!B.avs && d < 40 && AV) {B.avs = near.map((p, k) => {const av = AV.avatar(k + 3, '', id === 'eke' ? 0x1b1b1b : 0x2b4a6b), w = toW(p.x, p.s), y = p.y ?? ground(p.x, p.s);
        av.group.position.set(w.x, y, w.z);av.group.rotation.y = worldYaw(p.x, p.s, p.h || 0);o.scene.add(av.group);return {av};});}
      else if (B.avs && d > 60) {for (const a of B.avs) {a.av.group.parent && a.av.group.parent.remove(a.av.group);a.av.dispose && a.av.dispose();}B.avs = null;}
      if (B.avs) for (const a of B.avs) {a.av.pose({stance: 'stand', speed: 0, dt});a.av.update(dt, camera, false);}
    }
    let checkT = 0;
    function update(camera, dt) {
      const l = toL(camera.position.x, camera.position.z);checkT -= dt;
      if (checkT <= 0) {checkT = .5;
        for (const [id, S] of Object.entries(SITES)) {const d = Math.hypot(l.x - S.c[0], l.s - S.c[1]);
          if (!S.built && d < BUILD[id] && tileReady(S.c[0], S.c[1])) {try {S.built = S.build();} catch (e) {console.error('museums: ' + id, e);S.built = null;S.broken = true;}}
          else if (S.built && (d > FREE[id] || (id === 'kontiki' && !tileReady(S.c[0], S.c[1]))) && !(ride && ride.site === id)) free(id);}}
      for (const [id, S] of Object.entries(SITES)) if (S.built && S.built.staff) staffTick(id, S.built, l, camera, dt);
      if (eat && (eat.t -= dt) <= 0) finishMeal();
    }

    // ---------------- Prompts ----------------
    function museumPrompt(id, B, l, feet) {
      const mu = M.MUSEUMS[id], ticket = M.hasTicket(save, id, nowMs()), n = M.count(save.st[id]);
      // the desk
      const dk = id === 'folk' ? [B.booth.x, B.booth.s] : B.deskSpot, dd = Math.hypot(l.x - dk[0], l.s - dk[1]);
      if (dd < 1.8 && Math.abs(feet - (B.Y ?? ground(dk[0], dk[1]))) < 1.5) {
        if (ticket) return {text: `□ ${mu.name}: your ticket is good all day · stamp card ${n}/5`, act: () => notice(`🎟 ${mu.name}: ${mu.hello} Stamp card ${n}/5.`, 6)};
        return {text: `□ Buy a ticket · ${KR(mu.price)} (${mu.name}, all day)`, act: () => buyTicket(id)};
      }
      // the things to find
      for (const p of B.plates) {
        const [x, s] = p.x !== undefined ? [p.x, p.s] : M.fpt(B.F, p.a, p.b);if (Math.hypot(l.x - x, l.s - s) > 2.2 || Math.abs(feet - p.y) > 1.6) continue;
        const had = save.st[id][p.i];
        return {text: had ? `□ ${p.label} ✓ (stamp card ${n}/5)` : ticket ? `□ Stamp your card: ${p.label} (${n}/5)` : `□ ${p.label} – buy a ticket at the desk for the stamp card`, act: () => stampAt(id, p.i)};
      }
      return null;
    }
    function buyTicket(id) {
      const mu = M.MUSEUMS[id];if (o.pay && !o.pay(mu.price)) {notice(`Not enough money for a ticket (${KR(mu.price)}).`, 4);sfx('locked');return;}
      save.tk[id] = M.dayOf(nowMs());persist();sfx('ding', .5);notice(`🎟 Ticket for ${mu.name} – good all day. ${mu.hello} Find the five things for your stamp card (□ at each brass plate).`, 8);
    }
    function stampAt(id, i) {
      const mu = M.MUSEUMS[id], th = mu.things[i], r = M.stamp(save, id, i, nowMs());
      if (r === 'ticket') {notice(`${th[1]}: ${th[5]} · Buy a ticket at the desk (${KR(mu.price)}) for the stamp card.`, 6);return;}
      if (r === 'had') {notice(`${th[1]}: ${th[5]}`, 5);return;}
      persist();sfx('click', .6);const n = M.count(save.st[id]);
      notice(`✔ ${th[1]} – ${th[5]} · ${mu.short} stamp card ${n}/5${n === 5 ? ' – full! 🏅' : ''}`, 7);markAll();
    }
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const l = toL(player.x, player.z), feet = player.feet;
      for (const id of M.MUSEUM_IDS) {const B = SITES[id].built;if (!B) continue;const r = museumPrompt(id, B, l, feet);if (r) return r;}
      if (SITES.vig.built) {
        let best = null, bd = 2.6;for (const t of VIG.hunt) {const [x, s] = poseSpot(t), d = Math.min(Math.hypot(l.x - x, l.s - s), Math.hypot(l.x - t.x, l.s - t.s) - .6);if (d < bd) {bd = d;best = t;}}
        if (best) {const n = M.count(save.vig);return {text: `□ Pose like the statue: ${best.label}${save.vig[best.i] ? ' ✓' : ''} (${n}/20)`, act: () => startPose(best)};}
      }
      const E = SITES.eke.built;
      if (E) {
        for (const t of EKE.trail) {const px = t.x + Math.cos(t.h) * 1.4 + Math.sin(t.h) * .9, ps = t.s + Math.sin(t.h) * 1.4 - Math.cos(t.h) * .9;if (Math.hypot(l.x - t.x, l.s - t.s) < 3.4 || Math.hypot(l.x - px, l.s - ps) < 1.6) {const [, name, mat] = M.TRAIL[t.i], n = M.count(save.eke);return {text: `□ Look: “${name}”${save.eke[t.i] ? ' ✓' : ''} (sculpture trail ${n}/10)`, act: () => trailAt(t.i, name, mat)};}}
        if (Math.abs(feet - E.Y) < 1.2) {
          if (Math.hypot(l.x - E.seat.x, l.s - E.seat.s) < 1.3) return {text: '□ Sit at the window table (the view over the city)', act: () => startSit()};
          if (Math.hypot(l.x - E.bar[0], l.s - E.bar[1]) < 1.6) return {text: `□ Talk to the waiter · ${M.MEAL.name} ${KR(M.MEAL.price)}`, act: () => notice(`“Velkommen! Sit down at the table by the window, and I'll bring the menu.” · ${M.MEAL.name}: ${M.MEAL.text}, ${KR(M.MEAL.price)}`, 7)};
        }
      }
      return null;
    }
    const SHAPE_TEXT = {stack: 'Six steel blocks, each turned a little more than the one below.', ring: 'A ring you can look through: frame the fjord in it.', twist: 'Ten stone blocks, every one turned a little: the column turns as you walk round it.', slabs: 'Three stones lean on the air, as if they talk together.', arch: 'A red half-circle: a gate that leads nowhere – or to the view.', spheres: 'Seven bronze balls stacked into the sky.', ribbon: 'A red ribbon that the wind seems to lift.', disc: 'A wide bronze lid on a thin stem. Stand under it in the rain.', cone: 'A white cone, broken open and tipped over.', frame: 'The edges of a cube and nothing inside: what do you see through it?'};
    function trailAt(i, name) {
      const was = save.eke[i];save.eke[i] = 1;persist();const n = M.count(save.eke);if (!was) sfx('click', .6);
      notice(`◆ “${name}” – ${SHAPE_TEXT[M.TRAIL[i][0]]}${was ? '' : ` · trail card ${n}/10${n === 10 ? ' – the whole trail! 🏅' : ''}`}`, 7);if (!was) markAll();
    }

    // ---------------- The museum mode: posing like a statue, sitting at the window table ----------------
    let ride = null, eat = null;
    function startPose(t) {
      const player = o.player();if (!player) return;const [x, s] = poseSpot(t), y = ground(x, s);
      const was = save.vig[t.i];save.vig[t.i] = 1;persist();if (!was) {sfx('click', .7);markAll();}
      ride = {kind: 'pose', site: 'vig', t, x, s, y, yaw: worldYaw(x, s, t.h), cam: 0, camP: .15, k: 0, back: {x: player.x, z: player.z, feet: player.feet, yaw: player.yaw}};
      if (o.place) {const w = toW(x, s);o.place(w.x, w.z, ride.yaw, y + .02);}
      if (o.onStart) o.onStart();const n = M.count(save.vig);
      notice(`🗿 ${t.label} – you hold the pose${was ? '' : ` · statue hunt ${n}/20${n === 20 ? ' – all twenty! 🏅' : ''}`} · right stick: look round · ○ / □ let go`, 7);
    }
    function startSit() {
      const E = SITES.eke.built, player = o.player();if (!E || !player) return;
      ride = {kind: 'sit', site: 'eke', x: E.seat.x, s: E.seat.s, y: E.Y + .47, yaw: worldYaw(E.seat.x, E.seat.s, E.seat.h), look: 0, pitch: -.05, meal: false};
      if (o.onStart) o.onStart();notice(`🍽 Ekebergrestauranten – the view over the city and the fjord · □ order ${M.MEAL.name} (${KR(M.MEAL.price)}) · right stick: look · ○ stand up`, 8);
    }
    function order() {
      const E = SITES.eke.built;if (!E || !ride || ride.kind !== 'sit') return;if (ride.meal) {notice('Your dinner is on its way – or already in front of you.', 3);return;}
      if (o.pay && !o.pay(M.MEAL.price)) {notice(`Not enough money for ${M.MEAL.name} (${KR(M.MEAL.price)}).`, 4);sfx('locked');return;}
      ride.meal = true;eat = {t: 7};notice(`🍽 ${M.MEAL.name}: ${M.MEAL.text}. The waiter brings it now.`, 5);setTimeout(() => {if (E.plate) E.plate.visible = true;}, 1500);
    }
    function finishMeal() {
      eat = null;const E = SITES.eke.built;save.meals++;persist();markAll();if (o.eat) o.eat(.5);sfx('gulp', .5);
      notice('😋 That was good. A meal with a view over the whole city.', 5);setTimeout(() => {if (E && E.plate) E.plate.visible = false;}, 6000);
    }
    function end() {
      const player = o.player(), r = ride;ride = null;if (!player || !r) return;
      player.mode = 'foot';player.lookYaw = player.lookPitch = 0;
      if (r.kind === 'sit') {const E = SITES.eke.built;if (E && o.place) {const w = toW(E.seat.x, E.seat.s);o.place(w.x, w.z, r.yaw, E.Y + .02);}}
    }
    const V = new T.Vector3();
    function rideTick(dt, input, camera) {
      if (!ride) {const player = o.player();if (player && player.mode === 'museum') player.mode = 'foot';return;}
      const p = input.pressed, player = o.player();
      const lx = (input.look && input.look.x) || 0, ly = (input.look && input.look.y) || 0, mdx = input.mouse ? input.mouse.dx || 0 : 0, mdy = input.mouse ? input.mouse.dy || 0 : 0;
      if (ride.kind === 'pose') {
        if (p.has('circle') || p.has('square')) {end();return;}
        ride.k = Math.min(1, ride.k + dt * 2.5);ride.cam -= lx * dt * 1.6 + mdx * .004;ride.camP = clamp(ride.camP + ly * dt * .9 + mdy * .003, -.2, .9);
        const w = toW(ride.x, ride.s), st = toW(ride.t.x, ride.t.s), yaw = ride.yaw + ride.cam, d = 4.4;
        camera.position.set(w.x - Math.sin(yaw) * d * Math.cos(ride.camP), ride.y + 1.3 + Math.sin(ride.camP) * d, w.z - Math.cos(yaw) * d * Math.cos(ride.camP));camera.up.set(0, 1, 0);
        camera.lookAt((w.x * 2 + st.x) / 3, ride.y + 1.25, (w.z * 2 + st.z) / 3);
        player.x = w.x;player.z = w.z;player.feet = ride.y;player.yaw = ride.yaw;
      } else {
        if (p.has('circle')) {end();return;}if (p.has('square') || p.has('cross')) order();
        ride.look = clamp(ride.look - lx * dt * 1.5 - mdx * .003, -1.6, 1.6);ride.pitch = clamp(ride.pitch - ly * dt * 1.1 - mdy * .003, -.7, .6);
        const w = toW(ride.x, ride.s), yaw = ride.yaw + ride.look;camera.position.set(w.x, ride.y + .75, w.z);camera.up.set(0, 1, 0);
        V.set(w.x - Math.sin(yaw) * Math.cos(ride.pitch), ride.y + .75 + Math.sin(ride.pitch), w.z - Math.cos(yaw) * Math.cos(ride.pitch));camera.lookAt(V);
        player.x = w.x;player.z = w.z;player.feet = ride.y - .47;player.yaw = ride.yaw;
      }
    }
    function poseOwn(av, dt = 1 / 60, camera) {
      if (!ride || !av) return;
      if (ride.kind === 'sit') {av.group.visible = false;return;}
      const w = toW(ride.x, ride.s);av.group.visible = true;av.group.position.set(w.x, ride.y, w.z);av.group.rotation.set(0, ride.yaw, 0);
      av.pose({stance: 'stand', speed: 0, dt});M.applyPose(av, ride.t.pose, ride.k);av.group.updateMatrixWorld(true);if (av.update && camera) av.update(dt, camera, false);
    }
    // Others: st.vp = the statue (index) whose pose they hold; sitting at the window table is st.st 'sit' (game-main poses it).
    function poseRemote(av, st) {const i = M.readPose(st);if (i < 0 || !av) return;M.applyPose(av, VIG.hunt[i].pose, 1);}
    function netState() {
      if (!ride) return null;const r = v => Math.round(v * 100) / 100;
      if (ride.kind === 'pose') return {vp: M.netPose(ride.t.i), st: 'stand'};
      const w = toW(ride.x, ride.s);return {st: 'sit', p: [r(w.x), r(ride.y), r(w.z)], y: r(ride.yaw)};
    }

    // ---------------- The big map ----------------
    function legend() {
      const box2 = doc && doc.querySelector('.map-legend');if (!box2 || box2.querySelector('.museums-legend')) return;
      const s = doc.createElement('span');s.className = 'museums-legend';s.innerHTML = '<i class="lg" style="background:#6d4c41"></i>Museums 🏛 (ticket, stamp card), 🗿 Vigeland statue hunt, ◆ Ekeberg sculpture trail, 🍽 Ekebergrestauranten';box2.insertBefore(s, box2.querySelector('small'));
    }
    function poi() {
      legend();const out = [];
      for (const id of M.MUSEUM_IDS) {const mu = M.MUSEUMS[id], c = id === 'folk' ? D.folk.gate : SITES[id].c;out.push({x: c[0], s: c[1], color: mu.colour, label: `${mu.name} · stamp card ${M.count(save.st[id])}/5`, glyph: '🏛', zoomLabel: 2.5});}
      const b = D.vig.hunt[0];out.push({x: b[0], s: b[1], color: '#4a3f2e', label: `Vigeland statue hunt · ${M.count(save.vig)}/20 (start at Sinnataggen on the bridge)`, glyph: '🗿', zoomLabel: 2});
      const t0 = EKE.trail[0];out.push({x: t0.x, s: t0.s, color: '#b3261e', label: `Ekeberg sculpture trail · ${M.count(save.eke)}/10`, glyph: '◆', zoomLabel: 2.5});
      out.push({x: EKE.F.c[0], s: EKE.F.c[1], color: '#3a2a1a', label: `Ekebergrestauranten · the view, ${M.MEAL.name} ${KR(M.MEAL.price)}`, glyph: '🍽', zoomLabel: 3});
      return out;
    }
    markAll();

    return {update, prompt, ride: rideTick, poseOwn, poseRemote, netState, poi, groundAt, sites: SITES, get save() {return save;}, get riding() {return ride;}, end,
      test: {
        build: id => {const S = SITES[id];if (!S.built) S.built = S.build();return S.built;}, free,
        // where to stand: a museum's door (outside), a thing's plate, a statue's pose spot, a trail sculpture, the window seat
        door: (id, d = 3) => {if (id === 'fram') return M.fpt(FRAM.F, -FRAM.L / 2 - d, 0);if (id === 'folk') return D.folk.gate.slice(0, 2);const e = edgeFrame(KON.R, KON.di).at(0, -d);return M.fpt(KON.F, e[0], e[1]);},// (d m out)
        plate: (id, i) => {const B = SITES[id].built;if (!B) return null;const p = B.plates[i];return p.x !== undefined ? [p.x, p.s, p.y] : [...M.fpt(B.F, p.a, p.b), p.y];},
        desk: id => {const B = SITES[id].built;if (!B) return null;if (id === 'folk') return [B.booth.x, B.booth.s, ground(B.booth.x, B.booth.s)];return [...B.deskSpot, B.Y];},
        poseSpot: i => poseSpot(VIG.hunt[i]), statue: i => VIG.hunt[i], hunt: VIG.hunt, trail: EKE.trail, seat: () => SITES.eke.built && SITES.eke.built.seat, frames: {fram: FRAM.F, kontiki: KON.F, eke: EKE.F},
        startPose: i => startPose(VIG.hunt[i]), startSit, order, end, toW, ground, setSave: s => {save = M.load(JSON.stringify(s));persist();}}};
  }
  return {create, BUILD, FREE};
});

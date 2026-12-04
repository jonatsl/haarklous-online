/* IKEA Furuset in the game (issue #313, idea 41): the real store at Strømsveien 303 (east map, tile 211). The plan is pure in
 * ikea.js (IkeaStore), the data in ikea-data.js (OpenStreetMap). What you see and do:
 * - the big blue box with the yellow band and the IKEA sign on three sides, the yellow canopy over the main entrance (where
 *   OpenStreetMap has it, on the north wall facing the car park), glass beside the door, the tall sign by the car park's way in;
 * - inside: one hall (52 x 30 m) with the market hall's racks, four tills by the way out, and five room sets along the back
 *   wall where the 20 pieces of furnish.js stand in their new (IKEA) look, each with a price tag;
 * - □ at a till: the whole list (the IKEA price, no delivery fee: you carry it home); □ at a price tag: that piece. A bought
 *   piece goes into the boxes by your flat's door, as from the second-hand shop (game-furnish.js buy(p, 0, 'carry')).
 * Built in two levels: the building (walls, roof, the hall's walls, floor and ceiling, signs; its solids and floors) while the
 * map's tile is built near you (tile 211 is within 650 m on foot, 1,000 m in the air); the things inside (furniture, tags,
 * tills, racks, three lamps that join the light pool, two people at the tills) within 170 m, freed beyond 240 m.
 * At load the tile's own building there goes into WEST.removed (west-world.js leaves it out): this module draws it.
 * Browser only: GameIkea.create(o) -> {update(camera, dt), prompt(player), poi(), where(), groundAt (none), test}.
 * o: {T, lib, world, scene, notice, player(), furnish() (game-furnish's api, made later), kr(v), sfx(name), onSolids(k, list, on),
 *   onFloors(k, list, on)}.
 */
(function (root, factory) {
  root.GameIkea = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (G) {
  'use strict';
  const I = G.IkeaStore, D = G.IKEA_FURUSET;
  // At load: the map's own building is left out (this module draws the store; west-world.js decode reads WEST.removed).
  if (I && D && G.WEST) (G.WEST.removed = G.WEST.removed || []).push({ring: I.ring(D), why: 'IKEA Furuset (game-ikea.js)'});
  const SHELL = {build: 1250, free: 1400}, INSIDE = {build: 170, free: 240};
  const BLUE = 0x0058a3, YELLOW = 0xffda1a;

  function create(o) {
    const {T, lib, world} = o, FN = G.Furnish;
    if (!I || !D || !FN || !T || !world || !world.toWorld) return null;
    const doc = typeof document !== 'undefined' ? document : null, notice = (t, s) => o.notice && o.notice(t, s);
    const sfx = n => {try {if (o.sfx) o.sfx(n);} catch (e) {/* no sound */}};
    const KR = v => (o.kr ? o.kr(v) : `${v} kr`);
    const F = I.frame(D), R = I.ring(D), Rab = I.ringAB(D, F), L = I.layout(), ROOM = I.ROOM, DOOR = I.DOOR;
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z), ground = (x, s) => world.yLocal(x, s);
    const gab = (a, b) => ground(...I.fpt(F, a, b));
    const wp = (a, b) => {const [x, s] = I.fpt(F, a, b), w = toW(x, s);return {x: w.x, z: w.z};};
    const centre = [R.reduce((a, p) => a + p[0], 0) / R.length, R.reduce((a, p) => a + p[1], 0) / R.length];
    const WT = G.WestTiles, wix = WT && G.WEST ? WT.index(G.WEST) : null, tileK = wix ? wix.at(centre[0], centre[1]) : -1;
    const tileReady = () => !world.west || tileK < 0 || world.west.level(tileK) === 2;

    // ---------------- Materials (made once, kept) and canvas pictures ----------------
    const mats = [], mk = (p, glow = 0) => {const m = new T.MeshStandardMaterial(p);if (glow) {m.emissive = new T.Color(p.color);m.emissiveIntensity = glow;m.userData.noSnow = true;}mats.push(m);return m;};
    const C = {
      blue: mk({color: BLUE, roughness: .62, side: T.DoubleSide}), yellow: mk({color: YELLOW, roughness: .5, side: T.DoubleSide}, .12), roof: mk({color: 0x5d6166, roughness: .9, side: T.DoubleSide}),
      grey: mk({color: 0x8d9196, roughness: .6, metalness: .3, side: T.DoubleSide}), dark: mk({color: 0x23272c, roughness: .5}),
      glass: mk({color: 0x9fc6e0, roughness: .1, metalness: .2, side: T.DoubleSide}, .35),
      // inside: a little light of their own and less of the sky's (the first browser run showed a white-out: pale colours, the
      // sky's light from every side and a strong glow; now mid-tone colours, a weak glow and 40 % of the sky's light)
      inWall: mk({color: 0xd9d6cf, roughness: .85, side: T.DoubleSide, envMapIntensity: .4}, .1), ceil: mk({color: 0xc4c2bd, roughness: .9, side: T.DoubleSide, envMapIntensity: .4}, .1),
      panel: mk({color: 0xfffbf0, roughness: .9}, 1.0), part: mk({color: 0xcdc5b6, roughness: .85, envMapIntensity: .4}, .08), path: mk({color: 0x80837f, roughness: .7, envMapIntensity: .4}, .05),
      tillBody: mk({color: 0xa9adb1, roughness: .5, envMapIntensity: .4}, .08), belt: mk({color: 0x1a1a1a, roughness: .7}, .05), screen: mk({color: 0x1b2430, roughness: .3}, .3),
      rack: mk({color: 0x6d7278, roughness: .5, metalness: .4, envMapIntensity: .5}, .06), beam: mk({color: 0xe8711a, roughness: .5, envMapIntensity: .5}, .12), board: mk({color: 0xb39467, roughness: .8, envMapIntensity: .5}, .08), carton: mk({color: 0xa57a4c, roughness: .9, envMapIntensity: .5}, .1),
      bagBlue: mk({color: BLUE, roughness: .6, envMapIntensity: .5}, .12), bagYellow: mk({color: YELLOW, roughness: .6, envMapIntensity: .5}, .15)};
    const floorMat = mk({color: 0x9a9b98, roughness: .55, envMapIntensity: .4}, .05);
    const setMats = L.sets.map(S => mk({color: new T.Color(S.floor).multiplyScalar(.85).getHex(), roughness: .7, envMapIntensity: .4}, .06));
    // each room set's back wall in a colour of its own (sage, terracotta, dusty blue, mustard, lilac), so the sets read as rooms
    const backMats = [0x7f9c8a, 0xc98b6b, 0x8aa1b8, 0xd9b45a, 0x9b7fb0].map(c => mk({color: c, roughness: .85, side: T.DoubleSide, envMapIntensity: .4}, .08));
    const furnMat = new T.MeshStandardMaterial({vertexColors: true, roughness: .8, metalness: 0, emissive: 0x141414, envMapIntensity: .5});mats.push(furnMat);
    const shared = new Set(mats);
    const canvasTex = (w, h, draw) => {if (!doc) return null;const c = doc.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;return t;};
    // The IKEA sign: blue field, yellow oval, the name in blue (drawn, no picture file)
    function logo(g, w, h) {
      g.fillStyle = '#0058a3';g.fillRect(0, 0, w, h);g.fillStyle = '#ffda1a';g.beginPath();g.ellipse(w / 2, h / 2, w * .44, h * .36, 0, 0, Math.PI * 2);g.fill();
      g.fillStyle = '#0058a3';let f = Math.round(h * .5);g.font = `900 ${f}px Arial Black, Arial, sans-serif`;g.textAlign = 'center';g.textBaseline = 'middle';
      while (g.measureText('IKEA').width > w * .66 && f > 10) {f--;g.font = `900 ${f}px Arial Black, Arial, sans-serif`;}g.fillText('IKEA', w / 2, h / 2 + f * .04);
    }
    function textTex(lines, bg, fg, w = 512, h = 128) {
      return canvasTex(w, h, (g) => {g.fillStyle = bg;g.fillRect(0, 0, w, h);g.fillStyle = fg;g.textAlign = 'center';g.textBaseline = 'middle';const n = lines.length;
        lines.forEach((t, i) => {let f = Math.round(h / (n + .6) * (i ? .62 : .82));const font = () => `${i ? '' : 'bold '}${f}px Arial, sans-serif`;g.font = font();while (g.measureText(t).width > w - 24 && f > 8) {f--;g.font = font();}g.fillText(t, w / 2, h * (i + .8) / (n + .6));});});
    }
    function plane(parent, tex, w, h, x, y, z, rotY, glow = .45, own) {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map: tex, roughness: .6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow, side: T.DoubleSide}));
      m.position.set(x, y, z);m.rotation.y = rotY;m.material.userData.noSnow = true;parent.add(m);if (own) own.push(m.material);return m;
    }
    function box(parent, mat, w, h, d, x, y, z, rotY = 0) {const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);m.position.set(x, y + h / 2, z);m.rotation.y = rotY;parent.add(m);return m;}
    // quads per material, one mesh each (uv in metres)
    function sheets() {
      const Lm = new Map(), get = m => {if (!Lm.has(m)) Lm.set(m, {p: [], u: []});return Lm.get(m);};
      return {quad(m, a, b, c, d, s = 2) {const g = get(m), w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / s, h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / s;g.p.push(...a, ...b, ...c, ...a, ...c, ...d);g.u.push(0, 0, w, 0, w, h, 0, 0, w, h, 0, h);},
        flush(parent) {for (const [m, g] of Lm) {const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(g.p, 3));geo.setAttribute('uv', new T.Float32BufferAttribute(g.u, 2));geo.computeVertexNormals();parent.add(new T.Mesh(geo, m));}Lm.clear();}};
    }
    // A flat (a, b) rectangle at height y facing up (two triangles; a sheets quad wound for an upward normal).
    const flat = (sh, m, a0, b0, a1, b1, y) => sh.quad(m, [a0, y, b0], [a0, y, b1], [a1, y, b1], [a1, y, b0]);
    function holder(name) {const g = new T.Group();g.name = name;const r = world.geoNear;if (r) {r.updateWorldMatrix(true, false);r.matrixWorld.decompose(g.position, g.quaternion, g.scale);}o.scene.add(g);return g;}
    function framed(parent) {const g = new T.Group();g.position.set(F.c[0], 0, F.c[1]);g.rotation.y = Math.atan2(-F.u[1], F.u[0]);parent.add(g);return g;}
    const done = (g, shadows) => {if (lib && lib.mergeStatic) lib.mergeStatic(g, m => !!m.userData.keep);g.traverse(m => {if (m.isMesh) {m.castShadow = !!shadows && !(m.material && m.material.transparent);m.receiveShadow = true;}});if (lib && lib.freeAfterUpload) lib.freeAfterUpload(g);};
    function dispose(g) {g.traverse(m => {if (m.isLight) return;if (m.geometry) m.geometry.dispose();if (m.material && !shared.has(m.material)) {if (m.material.map) m.material.map.dispose();m.material.dispose();}});}
    const rect = (a0, b0, a1, b1) => [wp(a0, b0), wp(a1, b0), wp(a1, b1), wp(a0, b1)];
    const solidRect = (a0, a1, b0, b1, minY, maxY, kind = 'ikea') => ({points: rect(Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)), minY, maxY, kind});
    // a wall from (a0, b0) to (a1, b1) as a solid of thickness t, on the inner side of the line by `inward` (+1: towards +n)
    function wallSolid(a0, b0, a1, b1, t, minY, maxY, off = 0) {
      const Lw = Math.hypot(a1 - a0, b1 - b0) || 1, na = -(b1 - b0) / Lw, nb = (a1 - a0) / Lw, ca = na * off, cb = nb * off, ha = na * t / 2, hb = nb * t / 2;
      return {points: [wp(a0 + ca + ha, b0 + cb + hb), wp(a1 + ca + ha, b1 + cb + hb), wp(a1 + ca - ha, b1 + cb - hb), wp(a0 + ca - ha, b0 + cb - hb)], minY, maxY, kind: 'ikea wall'};
    }
    const inPoly = (P, a, b) => {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const [xi, si] = P[i], [xj, sj] = P[j];if ((si > b) !== (sj > b) && a < (xj - xi) * (b - si) / (sj - si) + xi) c = !c;}return c;};

    // ---------------- Level 1: the building ----------------
    const KEY = 'ikea-furuset';
    let shell = null, inside = null;
    function buildShell() {
      // the floor: over the highest ground under the hall (and 8 m round it: the ground's grid), so no ground shows through it
      let hi = -Infinity;for (let a = ROOM.a0 - 8; a <= ROOM.a1 + 8; a += 1) for (let b = -4; b <= ROOM.b1 + 8; b += 1) if (inPoly(Rab, a, b) || b < 1) hi = Math.max(hi, gab(a, b));
      const Y = hi + .1, H = I.H, top = Y + H;
      let lo = Infinity;for (let i = 0; i < Rab.length; i++) {const p = Rab[i], q = Rab[(i + 1) % Rab.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2));for (let k = 0; k <= n; k++) lo = Math.min(lo, gab(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n));}
      lo = Math.min(lo, Y) - .5;
      const root = holder('IKEA Furuset'), g = framed(root), sh = sheets(), floors = [], solids = [], own = [];
      // the outer walls: blue, the yellow band near the top (one plane, three bands next to each other: no overlap)
      const bands = [[lo, top - 2.4, C.blue], [top - 2.4, top - 1.3, C.yellow], [top - 1.3, top + .4, C.blue]];
      for (const [a0, b0, a1, b1] of I.walls(D, F)) {
        for (const [y0, y1, m] of bands) sh.quad(m, [a0, y0, b0], [a1, y0, b1], [a1, y1, b1], [a0, y1, b0], 3);
        solids.push(wallSolid(a0, b0, a1, b1, I.WALL, lo - 1, top + 1, 0));
      }
      // over the door: the wall from the opening's top; the opening's sides and top through the wall (0.5 m deep)
      const hw = DOOR.w / 2, Yd = Y + DOOR.h;
      for (const [y0, y1, m] of [[Yd, top - 2.4, C.blue], ...bands.slice(1)]) sh.quad(m, [-hw, y0, 0], [hw, y0, 0], [hw, y1, 0], [-hw, y1, 0], 3);
      sh.quad(C.blue, [-hw, lo, -.002], [hw, lo, -.002], [hw, Y - .02, -.002], [-hw, Y - .02, -.002]);
      for (const sd of [-1, 1]) sh.quad(C.grey, [sd * hw, Y, 0], [sd * hw, Y, I.WALL], [sd * hw, Yd, I.WALL], [sd * hw, Yd, 0], 1);
      sh.quad(C.grey, [-hw, Yd, 0], [hw, Yd, 0], [hw, Yd, I.WALL], [-hw, Yd, I.WALL], 1);
      solids.push(solidRect(-hw - .1, hw + .1, -.05, I.WALL, Yd, top + 1));
      // the roof
      {const geo = new T.ShapeGeometry(new T.Shape(Rab.map(([a, b]) => new T.Vector2(a, -b))));geo.rotateX(-Math.PI / 2);geo.translate(0, top + .4, 0);g.add(new T.Mesh(geo, C.roof));}
      // glass either side of the door (a lit lobby behind), its frame, the yellow canopy on two posts
      for (const sd of [-1, 1]) {
        const a0 = sd * hw, a1 = sd * (hw + DOOR.glass);sh.quad(C.glass, [a0, Y, -.03], [a1, Y, -.03], [a1, Yd, -.03], [a0, Yd, -.03], 1);
        for (const a of [a0, (a0 + a1) / 2, a1]) box(g, C.grey, .12, DOOR.h, .1, a, Y, -.08);
      }
      box(g, C.grey, 2 * (hw + DOOR.glass) + .12, .14, .1, 0, Yd, -.08);
      box(g, C.yellow, 2 * (hw + DOOR.glass) + 2, .4, 3.2, 0, Y + 4.0, -1.65);
      for (const sd of [-1, 1]) {const a = sd * (hw + DOOR.glass + .6), gy = gab(a, -3);box(g, C.grey, .2, Y + 4.1 - gy, .2, a, gy - .1, -3.0);solids.push(solidRect(a - .15, a + .15, -3.15, -2.85, gy - 1, Y + 4));}
      // the IKEA signs: over the door, and on the west and east walls (the ways in from the city and from the E6)
      const logoTex = canvasTex(1024, 420, logo);own.push(logoTex);
      plane(g, logoTex, 24, 9.8, 0, Y + 9.2, -.06, Math.PI, .55, own);
      {const wW = Rab.reduce((m, p) => Math.min(m, p[0]), Infinity), wE = Rab.reduce((m, p) => Math.max(m, p[0]), -Infinity);
        plane(g, logoTex, 20, 8.2, wW - .3, Y + 9.6, 30, -Math.PI / 2, .55, own);plane(g, logoTex, 18, 7.4, wE + .08, Y + 9.6, 35, Math.PI / 2, .55, own);}
      {const t = textTex(['IKEA Furuset', 'Strømsveien 303 · Mo-Fr 10-21 · Sa 10-20'], '#0058a3', '#ffda1a', 512, 112);own.push(t);plane(g, t, 6.4, 1.4, 0, Y + 4.85, -3.28, Math.PI, .5, own);}
      // the tall sign by the car park's way in (two blue posts, the sign on both faces)
      {const [pa, pb] = I.PYLON, gy = gab(pa, pb);for (const d of [-2.2, 2.2]) box(g, C.blue, .45, 15, .45, pa + d, gy - .3, pb);
        box(g, C.blue, 6.4, 3.2, .5, pa, gy + 14.6, pb);plane(g, logoTex, 6, 2.6, pa, gy + 16.2, pb - .27, Math.PI, .6, own);plane(g, logoTex, 6, 2.6, pa, gy + 16.2, pb + .27, 0, .6, own);
        for (const d of [-2.2, 2.2]) solids.push(solidRect(pa + d - .25, pa + d + .25, pb - .25, pb + .25, gy - 1, gy + 15));}
      // ---- the hall: floor, path, room-set floors, walls, ceiling with light panels ----
      flat(sh, floorMat, ROOM.a0, 0, ROOM.a1, ROOM.b1, Y);
      flat(sh, C.path, -1.5, ROOM.b0, 1.5, 20.7, Y + .012);flat(sh, C.path, ROOM.a0 + 1, 19.3, -1.5, 20.7, Y + .012);flat(sh, C.path, 1.5, 19.3, ROOM.a1 - 1, 20.7, Y + .012);
      L.sets.forEach((S, i) => flat(sh, setMats[i], S.a0 + (i ? .06 : 0), S.b0, S.a1 - (i < L.sets.length - 1 ? .06 : 0), S.b1, Y + .02));
      const Hc = Y + ROOM.h, iw = (a0, b0, a1, b1) => sh.quad(C.inWall, [a0, Y, b0], [a1, Y, b1], [a1, Hc, b1], [a0, Hc, b0], 2);
      iw(ROOM.a0, ROOM.b0, -hw, ROOM.b0);iw(hw, ROOM.b0, ROOM.a1, ROOM.b0);sh.quad(C.inWall, [-hw, Yd, ROOM.b0], [hw, Yd, ROOM.b0], [hw, Hc, ROOM.b0], [-hw, Hc, ROOM.b0]);
      iw(ROOM.a0, ROOM.b0, ROOM.a0, ROOM.b1);iw(ROOM.a1, ROOM.b0, ROOM.a1, ROOM.b1);iw(ROOM.a0, ROOM.b1, ROOM.a1, ROOM.b1);
      sh.quad(C.ceil, [ROOM.a0, Hc, ROOM.b0], [ROOM.a1, Hc, ROOM.b0], [ROOM.a1, Hc, ROOM.b1], [ROOM.a0, Hc, ROOM.b1]);
      for (let a = ROOM.a0 + 3; a < ROOM.a1 - 1; a += 5) for (let b = 3; b < ROOM.b1 - 1; b += 5) box(g, C.panel, 1.5, .05, .4, a, Hc - .08, b);
      for (const [a0, b0, a1, b1] of [[ROOM.a0, ROOM.b0, ROOM.a0, ROOM.b1], [ROOM.a1, ROOM.b0, ROOM.a1, ROOM.b1], [ROOM.a0, ROOM.b1, ROOM.a1, ROOM.b1]]) solids.push(wallSolid(a0, b0, a1, b1, .3, Y - 1, Hc + .5, 0));
      // signs in the hall
      const signs = [[['Velkommen til IKEA Furuset', 'Welcome · Showroom ahead, tills on the right'], 7, 1.1, 0, Y + 4.2, ROOM.b0 + .05, 0, '#0058a3', '#ffda1a'],
        [['Kasser · Tills', 'Pay here: you carry it home'], 4.4, .9, 13.25, Y + 3.3, 4.7, Math.PI, '#ffda1a', '#0058a3'],
        [['Utstilling · Showroom', 'Room sets: □ at a price tag'], 4.4, .9, 0, Y + 3.3, 19.6, Math.PI, '#0058a3', '#ffffff'],
        [['Selvbetjening', 'Self-serve furniture area'], 4.4, .9, -14.5, Y + 4.4, 13.7, Math.PI, '#0058a3', '#ffda1a']];
      // (hanging signs have the same picture on their back, 3 cm behind, so they read the right way from both sides)
      for (const [lines, w, h, a, y, b, rot, bg, fg] of signs) {const t = textTex(lines, bg, fg);own.push(t);plane(g, t, w, h, a, y, b, rot, .5, own);
        if (y > Y + 3) {plane(g, t, w, h, a - Math.sin(rot) * .03, y, b - Math.cos(rot) * .03, rot + Math.PI, .5, own);box(g, C.dark, .03, Hc - y - h / 2, .03, a, y + h / 2, b);}}
      L.sets.forEach((S, i) => {const t = textTex([`${S.name} · ${S.en}`], '#0058a3', '#ffda1a', 512, 80);own.push(t);plane(g, t, 4.6, .72, (S.a0 + S.a1) / 2, Y + 3.25, ROOM.b1 - .08, Math.PI, .45, own);
        sh.quad(backMats[i % backMats.length], [S.a1 - .3, Y + .02, ROOM.b1 - .03], [S.a0 + .3, Y + .02, ROOM.b1 - .03], [S.a0 + .3, Y + 2.8, ROOM.b1 - .03], [S.a1 - .3, Y + 2.8, ROOM.b1 - .03], 2);});
      for (const p of L.partitions) {box(g, C.part, .12, p.h, p.b1 - p.b0, p.a, Y, (p.b0 + p.b1) / 2);}
      // floors: the hall, the doorway, a slope up from the car park when the floor is above it
      floors.push({name: 'IKEA Furuset', points: rect(ROOM.a0, -.02, ROOM.a1, ROOM.b1), y: Y, ceilingHeight: ROOM.h});
      {const out = -4.5, gy = Math.max(gab(-hw, out), gab(0, out), gab(hw, out));
        if (Y - gy > .04) {const p0 = wp(0, 0), p1 = wp(0, out), d2 = (p1.x - p0.x) ** 2 + (p1.z - p0.z) ** 2;
          floors.push({name: 'IKEA Furuset entrance', points: rect(-hw - .6, out, hw + .6, 0), y: Y, slope: {x: (p1.x - p0.x) / d2 * (gy - Y), z: (p1.z - p0.z) / d2 * (gy - Y), origin: p0}, ceilingHeight: 3.5});
          sh.quad(C.grey, [-hw - .6, Y + .005, -.01], [hw + .6, Y + .005, -.01], [hw + .6, gy + .02, out], [-hw - .6, gy + .02, out]);
          for (const sd of [-1, 1]) sh.quad(C.grey, [sd * (hw + .6), gy - .3, out], [sd * (hw + .6), gy - .3, 0], [sd * (hw + .6), Y, 0], [sd * (hw + .6), gy + .02, out], 1);}}
      sh.flush(g);g.userData.shadows = true;done(g, true);
      o.onFloors(KEY, floors, true);o.onSolids(KEY, solids, true);
      return {root, g, floors, solids, own, Y};
    }

    // ---------------- Level 2: the things inside ----------------
    const KEY2 = 'ikea-furuset-inside';
    function buildInside(S) {
      const Y = S.Y, g = new T.Group();g.name = 'IKEA Furuset (inside)';S.g.add(g);const solids = [], own = [];
      // the furniture: one mesh (vertex colours), the 20 pieces and their extra chairs, bedside tables and plants
      {const m = FN.mesh(L.items, (u, v) => [u, v]), geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(m.pos, 3));geo.setAttribute('normal', new T.BufferAttribute(m.nor, 3));geo.setAttribute('color', new T.BufferAttribute(m.col, 3));geo.computeBoundingSphere();
        const mesh = new T.Mesh(geo, furnMat);mesh.position.y = Y + .02;mesh.name = 'IKEA furniture';mesh.userData.keep = true;mesh.castShadow = true;mesh.receiveShadow = true;g.add(mesh);}
      // the price tags: one picture with all twenty (yellow head with the name, the price), one mesh of small double-sided signs on poles
      const cols = 5, rows = 4, tw = 1024 / cols, th = 512 / rows;
      const tagTex = canvasTex(1024, 512, (c) => {c.fillStyle = '#ffffff';c.fillRect(0, 0, 1024, 512);
        FN.PIECES.forEach((P, p) => {const x = (p % cols) * tw, y = Math.floor(p / cols) * th;c.fillStyle = '#ffda1a';c.fillRect(x + 3, y + 3, tw - 6, 40);c.fillStyle = '#0058a3';c.textAlign = 'center';c.textBaseline = 'middle';
          let f = 22;c.font = `bold ${f}px Arial`;while (c.measureText(P.name).width > tw - 16 && f > 9) {f--;c.font = `bold ${f}px Arial`;}c.fillText(P.name, x + tw / 2, y + 24);
          c.fillStyle = '#111';c.font = 'bold 46px Arial';c.fillText(`${String(FN.cost(p, 0, 'carry')).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},-`, x + tw / 2, y + 78);c.font = '15px Arial';c.fillStyle = '#0058a3';c.fillText('□ buy · carry it home', x + tw / 2, y + 112);
          c.strokeStyle = '#c9c9c9';c.lineWidth = 3;c.strokeRect(x + 1.5, y + 1.5, tw - 3, th - 3);});});
      own.push(tagTex);
      {const pos = [], uv = [], idx = [];
        for (const t of L.tags) {const p = t.p, u0 = (p % cols) / cols, v1 = 1 - Math.floor(p / cols) / rows, u1 = u0 + 1 / cols, v0 = v1 - 1 / rows, w = .26, y0 = Y + .95, y1 = y0 + .34, n = pos.length / 3;
          pos.push(t.a - w, y0, t.b, t.a + w, y0, t.b, t.a + w, y1, t.b, t.a - w, y1, t.b);uv.push(u1, v0, u0, v0, u0, v1, u1, v1);idx.push(n, n + 2, n + 1, n, n + 3, n + 2);}
        const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));geo.setIndex(idx);geo.computeVertexNormals();
        const mat = new T.MeshStandardMaterial({map: tagTex, roughness: .6, emissive: 0xffffff, emissiveMap: tagTex, emissiveIntensity: .45, side: T.DoubleSide});mat.userData.noSnow = true;own.push(mat);
        const mesh = new T.Mesh(geo, mat);mesh.name = 'IKEA price tags';mesh.userData.keep = true;g.add(mesh);
        for (const t of L.tags) box(g, C.dark, .025, .95, .025, t.a, Y, t.b + .02);}
      // the tills: a counter with a black belt, a screen on the staff side, the number over each
      L.tills.forEach((t, i) => {const len = t.b1 - t.b0, mb = (t.b0 + t.b1) / 2;box(g, C.tillBody, .9, .88, len, t.a, Y, mb);box(g, C.belt, .7, .04, len - .2, t.a, Y + .88, mb);
        box(g, C.dark, .06, .35, .06, t.a + .3, Y + .92, t.b1 - .5);box(g, C.screen, .32, .24, .04, t.a + .3, Y + 1.27, t.b1 - .5, Math.PI / 2);
        box(g, C.bagYellow, .5, .3, .3, t.a, Y + 2.7, t.b0 + .2);box(g, C.dark, .02, ROOM.h - 3, .02, t.a, Y + 3, t.b0 + .2);
        const n = textTex([String(i + 1)], '#ffda1a', '#0058a3', 64, 64);own.push(n);plane(g, n, .28, .28, t.a, Y + 2.85, t.b0 + .04, Math.PI, .6, own);});
      // the self-serve racks: posts, orange beams, boards, flat-pack cartons (seeded, the same every time)
      let seed = 313;const rnd = () => {seed = (seed * 16807) % 2147483647;return seed / 2147483647;};
      for (const r of L.racks) {
        for (let a = r.a0; a <= r.a1 + 1e-6; a += (r.a1 - r.a0) / 2) for (const b of [r.b0, r.b1]) box(g, C.rack, .09, r.h, .09, Math.min(r.a1 - .05, Math.max(r.a0 + .05, a)), Y, Math.min(r.b1 - .05, Math.max(r.b0 + .05, b)));
        for (const y of [.12, 1.3, 2.5]) {for (const b of [r.b0 + .05, r.b1 - .05]) box(g, C.beam, r.a1 - r.a0, .1, .06, (r.a0 + r.a1) / 2, Y + y - .1, b);box(g, C.board, r.a1 - r.a0 - .1, .03, r.b1 - r.b0 - .2, (r.a0 + r.a1) / 2, Y + y, (r.b0 + r.b1) / 2);
          for (let a = r.a0 + .15; a < r.a1 - .5;) {const w = .5 + rnd() * .9, h = .15 + rnd() * .6, d = .6 + rnd() * .6;if (a + w > r.a1 - .1) break;box(g, C.carton, w - .04, h, Math.min(d, r.b1 - r.b0 - .25), a + w / 2, Y + y + .03, (r.b0 + r.b1) / 2);a += w + .04;}}
      }
      // yellow and blue bags by the door
      box(g, C.bagBlue, .9, .7, .6, -3.2, Y, 2.2);for (let k = 0; k < 6; k++) box(g, C.bagYellow, .25, .45, .12, -3.55 + k * .14, Y + .7, 2.2 + (k % 2 ? .1 : -.1));
      solids.push(solidRect(-3.65, -2.75, 1.9, 2.5, Y - .3, Y + .7));
      for (const q of I.solids(L)) solids.push(solidRect(q[0], q[1], q[2], q[3], Y + q[4], Y + q[5] + .02));
      // three lamps (the light pool takes the ones that matter), two people at the tills
      const lamps = [[-12, 22], [12, 22], [6, 6]].map(([a, b]) => {const l = new T.PointLight(0xfff3e0, 30, 26, 1.4);l.position.set(a, Y + ROOM.h - .6, b);g.add(l);return l;});
      done(g, false);
      o.onSolids(KEY2, solids, true);
      return {g, solids, own, lamps, staff: [0, 2].map(i => {const t = L.tills[i], [x, s] = I.fpt(F, t.staff[0], t.staff[1]), [x2, s2] = I.fpt(F, t.staff[0] - 1, t.staff[1]);return {x, s, y: Y, h: Math.atan2(x2 - x, -(s2 - s))};}), avs: null};
    }
    function freeInside() {
      const B = inside;if (!B) return;inside = null;o.onSolids(KEY2, B.solids, false);
      if (B.avs) for (const a of B.avs) {a.av.group.parent && a.av.group.parent.remove(a.av.group);a.av.dispose && a.av.dispose();}
      B.g.parent && B.g.parent.remove(B.g);dispose(B.g);for (const t of B.own) t.dispose && t.dispose();
    }
    function freeShell() {
      freeInside();const B = shell;if (!B) return;shell = null;o.onFloors(KEY, B.floors, false);o.onSolids(KEY, B.solids, false);
      B.root.parent && B.root.parent.remove(B.root);dispose(B.root);for (const t of B.own) t.dispose && t.dispose();
    }
    // the people at the tills (GameAvatars), within 40 m
    const AV = G.GameAvatars ? G.GameAvatars.create({T, lib}) : null;
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    function staffTick(B, l, camera, dt) {
      const d = Math.min(...B.staff.map(q => Math.hypot(q.x - l.x, q.s - l.s)));
      if (!B.avs && d < 40 && AV) B.avs = B.staff.map((p, k) => {const av = AV.avatar(k + 5, '', YELLOW), w = toW(p.x, p.s);av.group.position.set(w.x, p.y, w.z);av.group.rotation.y = worldYaw(p.x, p.s, p.h);o.scene.add(av.group);return {av};});
      else if (B.avs && d > 60) {for (const a of B.avs) {a.av.group.parent && a.av.group.parent.remove(a.av.group);a.av.dispose && a.av.dispose();}B.avs = null;}
      if (B.avs) for (const a of B.avs) {a.av.pose({stance: 'stand', speed: 0, dt});a.av.update(dt, camera, false);}
    }
    let checkT = 0, broken = false;
    function update(camera, dt) {
      const l = toL(camera.position.x, camera.position.z), d = Math.hypot(l.x - centre[0], l.s - centre[1]), dd = Math.hypot(l.x - D.door[0], l.s - D.door[1]);
      if ((checkT -= dt) <= 0) {
        checkT = .5;
        if (!shell && !broken && d < SHELL.build && tileReady()) {try {shell = buildShell();} catch (e) {console.error('ikea: building', e);broken = true;shell = null;}}
        else if (shell && (d > SHELL.free || !tileReady())) freeShell();
        if (shell && !inside && dd < INSIDE.build) {try {inside = buildInside(shell);} catch (e) {console.error('ikea: inside', e);broken = true;}}
        else if (inside && dd > INSIDE.free) freeInside();
      }
      if (inside) staffTick(inside, l, camera, dt);
    }

    // ---------------- Prompts and buying ----------------
    // Where you stand in the store's frame, and whether you are on its floor.
    function here(player) {const l = toL(player.x, player.z), [a, b] = I.fab(F, l.x, l.s);return {a, b, on: !!shell && I.inShop(a, b) && Math.abs(player.feet - shell.Y) < 1.2};}
    function prompt(player) {
      if (!player || player.mode !== 'foot' || !inside) return null;
      const h = here(player);if (!h.on) return null;
      const fu = o.furnish ? o.furnish() : null;if (!fu || !fu.openIkea) return null;
      const t = I.tillAt(h.a, h.b);
      if (t >= 0) return {text: `□ Tills: buy furniture for your flat · you carry it home (no delivery fee)`, act: () => fu.openIkea()};
      const k = I.tagAt(L, h.a, h.b);
      if (k >= 0) {const p = L.tags[k].p, P = FN.PIECES[p];return {text: `□ ${P.name} · ${KR(FN.cost(p, 0, 'carry'))}: buy it and carry it home`, act: () => fu.openIkea(p)};}
      return null;
    }
    // ---------------- The big map ----------------
    function legend() {
      const box2 = doc && doc.querySelector('.map-legend');if (!box2 || box2.querySelector('.ikea-legend')) return;
      const s = doc.createElement('span');s.className = 'ikea-legend';s.innerHTML = '<i class="lg" style="background:#0058a3"></i>🛋 IKEA Furuset: walk in, buy furniture for your flat (carry it home)';box2.insertBefore(s, box2.querySelector('small'));
    }
    const poi = () => {legend();return [{x: D.door[0], s: D.door[1], color: '#0058a3', label: 'IKEA Furuset · furniture for your flat', glyph: '🛋', zoomLabel: 2}];};
    // The way there (the phone's My flat app): the main entrance, 4 m out, in world metres.
    const where = () => {const w = wp(0, -4);return {name: D.name, address: D.address, x: w.x, z: w.z};};
    return {update, prompt, poi, where, frame: F, layout: L,
      get shell() {return shell;}, get inside() {return inside;},
      test: {here, door: (d = 4) => I.fpt(F, 0, -d), at: (a, b) => I.fpt(F, a, b), till: i => I.fpt(F, ...L.tills[i].cust), tag: p => {const t = L.tags.find(q => q.p === p);return t ? I.fpt(F, t.a, t.b) : null;},
        Y: () => shell && shell.Y, build: () => {if (!shell) shell = buildShell();if (!inside) inside = buildInside(shell);return {shell, inside};}, freeShell, freeInside, tileK}};
  }
  return {create, SHELL, INSIDE};
});

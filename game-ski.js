/* Downhill skiing and slalom in Grefsenkleiva (Oslo Skisenter, issue #194): the game round ski-slope.js (physics, courses, records)
 * and ski-kit.js (the skier). game-grefsen.js draws the hill (the cleared pistes, the lifts' pylons and cables, the base hut, the
 * floodlights); this module only reads its data (GREFSEN.pistes, GREFSEN.lifts) and adds, in its own meshes:
 * - Snow on the pistes all year (machine-made: the ski centre keeps them white even when the rest of the map is green): a snow
 *   surface 0.2 m over the ground on a 2 m grid over the five named pistes, the T-bar tracks and the pads at the lifts' ends (and a
 *   coarse copy in the far pass). Floodlit at night (it glows a little; the masts and their lights are game-grefsen's).
 * - Three rollers on Grefsenkleiva's left side to jump off (and walk over).
 * - A slalom course on Grefsenkleiva (red and blue poles, a start hut with a start wand, a finish banner) and a giant-slalom course
 *   on Familieløypa (poles with panels).
 * - The T-bars (Grefsenheisen, Tilbringeren, Trollvann 1 and 2): the hangers go round; □ at a bottom station hooks you on and pulls
 *   you up the track (✕ held: faster); at the top you let go.
 * On foot, □ on the snow puts on skis (free); □ by a start hut takes you to the start; □ at a lift's bottom takes the T-bar up.
 * Skiing: left stick ←→ turn (carving), R2 / Shift tuck (faster, wider turns), L2 (or left stick ↓) brake: a snow-plough when slow,
 * a hockey stop with a spray of snow when fast; left stick ↑ skate / pole on the flat; ✕ a small jump; R3 / V chase ↔ first person;
 * ○ skis off (when slow) or give up a run. Trees, pylons, masts, huts: a crash when fast. Slalom poles bend (no fall).
 * A run: the clock starts at the start wand and stops at the finish line; two split times; each missed gate +5 s (a time penalty,
 * not a disqualification). The board: the time, the penalties, your best and your top 10, the best today in your lobby, prize money;
 * ✕ again (straight back to the start: the quick way up), ○ ski on.
 * Online: st.ski = SkiKit.netState (kind 2), st.p / st.y your feet, st.slb / st.gsb today's best slalom / giant-slalom time.
 * GameSki.create({T, lib, world, nightLights, audio, store, notice, earn, markBadge, lobby() -> [{name, st}], myName(), onStart(),
 *   hits(x, z, y0, y1) -> true at a solid (game-main: the walk world)})
 *   -> null (no Grefsenkollen patch) | {group, far, obstacles, floors, poi, update(camera, dt, light), prompt(player),
 *   ride(dt, input, camera) -> {x, y, z, yaw} | {done, at}, poseOwn(av), netState(), poseRemote, drop, end, active, save, stats(), test}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameSki = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const RAD = Math.PI / 180, DEPTH = .2, CELL = 2, LIFT_V = 3.2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clamp01 = v => clamp(v, 0, 1);

  function create(o) {
    const {T, world, nightLights} = o, W = typeof window === 'undefined' ? globalThis : window;
    const G = W.GREFSEN, SS = W.SkiSlope, Kit = W.SkiKit;
    if (!G || !SS || !Kit || !world.districts || !world.districts.some(d => d.name === 'grefsen')) return null;
    const audio = o.audio || {sfx() {}}, store = o.store || null, kit = Kit.create({T});
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const near = new T.Group(), farG = new T.Group();near.name = 'Grefsenkleiva skiing';farG.name = 'Grefsenkleiva skiing (far)';(world.near || world.geoNear.parent).add(near);(world.far || world.geoFar.parent).add(farG);// world coordinates (geoNear itself is the local frame)
    const obstacles = [], floors = [], poi = [];
    let save = SS.readSave(store), snowWorld = 0, night = 0;

    // ---------------- The pistes, the lifts, the rollers ----------------
    const pistes = G.pistes.map(p => ({...p, ln: SS.line(p.p)})), byName = n => pistes.find(p => p.name === n);
    const lifts = G.lifts.map(l => {
      let [x0, s0, x1, s1] = l.p;if (world.yNatural(x0, s0) > world.yNatural(x1, s1)) [x0, s0, x1, s1] = [x1, s1, x0, s0];
      const L = {name: l.name, x0, s0, x1, s1};L.path = SS.lift(L);L.len = L.path.L;
      // the pylon heads (as game-grefsen.js builds them): the cable's height at d along the lift
      const n = Math.max(2, Math.round(L.len / 42)), heads = [];
      for (let i = 0; i <= n; i++) {const a = L.len * i / n, x = x0 + L.path.ux * a, s = s0 + L.path.us * a;heads.push({a, y: world.yNatural(x, s) + (i === 0 || i === n ? 4.2 : 7.5) - .15});}
      L.cable = d => {const f = clamp(d / L.len * n, 0, n - 1e-6), i = Math.floor(f), t = f - i;return heads[i].y + (heads[i + 1].y - heads[i].y) * t - .6 * 4 * t * (1 - t);};
      return L;
    });
    const BUMPS = [];
    {const k = byName('Grefsenkleiva');if (k) for (const a of [150, 172, 194]) {const p = k.ln.at(a), off = -(k.w / 2 - 8);BUMPS.push({x: p.x - p.us * off, s: p.s + p.ux * off, r: 5, h: 1.1});}}

    // Where the snow is: a 2 m mask over the pistes (their cleared width), the T-bar tracks and the pads at the lifts' ends.
    let X0 = Infinity, S0 = Infinity, X1 = -Infinity, S1 = -Infinity;
    for (const p of pistes) for (const [x, s] of p.ln.P) {X0 = Math.min(X0, x);X1 = Math.max(X1, x);S0 = Math.min(S0, s);S1 = Math.max(S1, s);}
    for (const l of lifts) for (const [x, s] of [[l.x0, l.s0], [l.x1, l.s1]]) {X0 = Math.min(X0, x);X1 = Math.max(X1, x);S0 = Math.min(S0, s);S1 = Math.max(S1, s);}
    X0 = Math.floor((X0 - 50) / CELL) * CELL;S0 = Math.floor((S0 - 50) / CELL) * CELL;
    const MX = Math.ceil((X1 + 50 - X0) / CELL), MS = Math.ceil((S1 + 50 - S0) / CELL), mask = new Uint8Array(MX * MS);
    const mark = (x, s) => {const i = Math.floor((x - X0) / CELL), j = Math.floor((s - S0) / CELL);if (i >= 0 && j >= 0 && i < MX && j < MS) mask[j * MX + i] = 1;};
    for (const p of pistes) {
      const half = p.w / 2 + .5;
      for (let a = -4; a <= p.ln.L + 4; a += .7) {const q = p.ln.at(a), ex = a < 0 ? a : a > p.ln.L ? a - p.ln.L : 0;for (let oo = -half; oo <= half; oo += .7) mark(q.x + q.ux * ex - q.us * oo, q.s + q.us * ex + q.ux * oo);}
    }
    for (const l of lifts) {
      for (let d = -6; d <= l.len + 6; d += .7) for (let oo = -3.2; oo <= 3.2; oo += .7) mark(l.x0 + l.path.ux * d - l.path.us * oo, l.s0 + l.path.us * d + l.path.ux * oo);
      for (const [x, s] of [[l.x0, l.s0], [l.x1, l.s1]]) for (let dx = -12; dx <= 12; dx += .7) for (let ds = -12; ds <= 12; ds += .7) if (dx * dx + ds * ds < 144) mark(x + dx, s + ds);
    }
    const onSnow = (x, s) => {const i = Math.floor((x - X0) / CELL), j = Math.floor((s - S0) / CELL);return i >= 0 && j >= 0 && i < MX && j < MS && mask[j * MX + i] === 1;};
    const snowH = (x, s) => ground(x, s) + DEPTH + SS.bumpAt(BUMPS, x, s);
    // What the skier stands on: the piste's snow; off it, the ground (powder over it when the map has snow, else grass: slow).
    const env = {
      h: (x, s) => onSnow(x, s) ? snowH(x, s) : ground(x, s) + (snowWorld > .3 ? DEPTH * snowWorld : 0),
      mu: (x, s) => onSnow(x, s) ? .05 : snowWorld > .3 ? .11 : .55,
      hit: (x, s, y) => {if (!o.hits) return false;const w = toW(x, s);return o.hits(w.x, w.z, y + .35, y + 1.6);}
    };

    // ---------------- The snow surface ----------------
    const snowTex = (() => {
      if (typeof document === 'undefined') return null;const c = document.createElement('canvas');c.width = c.height = 128;const x = c.getContext('2d');
      x.fillStyle = '#eef3f7';x.fillRect(0, 0, 128, 128);for (let k = 0; k < 1400; k++) {const v = 225 + Math.random() * 30 | 0;x.fillStyle = `rgba(${v - 8},${v - 3},${v},.55)`;x.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1);}
      // groomer's corduroy (faint lines)
      for (let i = 0; i < 128; i += 4) {x.fillStyle = 'rgba(160,175,190,.10)';x.fillRect(0, i, 128, 1);}
      const t = new T.CanvasTexture(c);t.wrapS = t.wrapT = T.RepeatWrapping;t.colorSpace = T.SRGBColorSpace;return t;
    })();
    const snowMat = new T.MeshStandardMaterial({color: 0xffffff, map: snowTex, roughness: .82, metalness: 0, emissive: 0xdfe8f0, emissiveIntensity: 0});snowMat.userData.noSnow = true;
    let snowTris = 0;
    {
      const vid = new Int32Array((MX + 1) * (MS + 1)).fill(-1), pos = [], uv = [], idx = [];
      const V = (i, j) => {const k = j * (MX + 1) + i;if (vid[k] < 0) {const x = X0 + i * CELL, s = S0 + j * CELL, w = toW(x, s);pos.push(w.x, snowH(x, s), w.z);uv.push(x / 6, s / 6);vid[k] = pos.length / 3 - 1;}return vid[k];};
      for (let j = 0; j < MS; j++) for (let i = 0; i < MX; i++) if (mask[j * MX + i]) {const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1);idx.push(a, c, b, a, d, c);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeVertexNormals();
      // (the faces must look up: flip them if the map's frame turns them over)
      const nrm = g.attributes.normal;let up = 0;for (let k = 0; k < nrm.count; k += 7) up += nrm.getY(k);
      if (up < 0) {for (let k = 0; k < idx.length; k += 3) {const t = idx[k + 1];idx[k + 1] = idx[k + 2];idx[k + 2] = t;}g.setIndex(idx);g.computeVertexNormals();}
      const m = new T.Mesh(g, snowMat);m.name = 'Grefsenkleiva snow';m.receiveShadow = true;near.add(m);snowTris = idx.length / 3;
      // the far copy: 8 m cells that are mostly snow
      const F = 4, fp = [], fu = [], fi = [];
      for (let j = 0; j + F <= MS; j += F) for (let i = 0; i + F <= MX; i += F) {
        let n = 0;for (let b = 0; b < F; b++) for (let a = 0; a < F; a++) n += mask[(j + b) * MX + i + a];if (n < F * F / 2) continue;
        const base = fp.length / 3;for (const [a, b] of [[0, 0], [F, 0], [F, F], [0, F]]) {const x = X0 + (i + a) * CELL, s = S0 + (j + b) * CELL, w = toW(x, s);fp.push(w.x, ground(x, s) + .7, w.z);fu.push(x / 6, s / 6);}
        fi.push(...(up < 0 ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
      }
      const gf = new T.BufferGeometry();gf.setAttribute('position', new T.Float32BufferAttribute(fp, 3));gf.setAttribute('uv', new T.Float32BufferAttribute(fu, 2));gf.setIndex(fi);gf.computeVertexNormals();
      farG.add(Object.assign(new T.Mesh(gf, snowMat), {name: 'Grefsenkleiva snow (far)'}));
    }
    // the rollers: walk floors (the ground plus the hump; their edges meet the ground)
    for (const b of BUMPS) {
      const pts = [];for (let k = 0; k < 10; k++) {const a = k / 10 * Math.PI * 2;pts.push(toW(b.x + Math.cos(a) * b.r, b.s + Math.sin(a) * b.r));}
      floors.push({name: 'Grefsenkleiva roller', points: pts, height: p => {const l = toL(p.x, p.z);return world.yLocal(l.x, l.s) + SS.bumpAt(BUMPS, l.x, l.s);}, ceilingHeight: 30});
    }

    // ---------------- The courses: gates, start huts, finish banners ----------------
    const courses = {};
    // the first building standing on a piste's lower half (the base area): the finish line keeps clear of it
    const rings = (world.districts || []).filter(d => d.name === 'grefsen').flatMap(d => (d.buildings || []).map(b => b.ring)), clearOf = P => SS.clearUntil(P.ln, P.w, rings);
    {const a = byName('Grefsenkleiva'), b = byName('Familieløypa');if (a) courses.sl = SS.course(a, 'sl', {clear: clearOf(a)});if (b) courses.gs = SS.course(b, 'gs', {clear: clearOf(b)});}
    const COURSE_NAME = {sl: 'Slalom', gs: 'Giant slalom'};
    const startSpot = C => {const p = C.line.at(C.a0 - 4);return {x: p.x, s: p.s, yaw: Math.atan2(p.ux, -p.us)};};
    const RED = new T.Color(0xd32f2f), BLUE = new T.Color(0x1e5bd8);
    const poles = [];// {x, s, y, course, tilt, ax, az}
    const panels = [];
    for (const kind of ['sl', 'gs']) {
      const C = courses[kind];if (!C) continue;
      for (const g of C.gates) {
        const p = C.line.at(g.a);
        for (const q of g.poles) {
          if (kind === 'sl') poles.push({x: q.x, s: q.s, y: snowH(q.x, q.s) - .08, col: g.colour, kind, tilt: 0, ax: 0, az: 0});
          else {
            // a GS gate side: two poles 0.75 m apart across the course with a panel between them
            for (const k of [-.375, .375]) {const x = q.x + p.ux * k, s = q.s + p.us * k;poles.push({x, s, y: snowH(x, s) - .08, col: g.colour, kind, tilt: 0, ax: 0, az: 0});}
            panels.push({x: q.x, s: q.s, y: snowH(q.x, q.s), yaw: Math.atan2(p.ux, -p.us), col: g.colour});
          }
        }
      }
    }
    const poleGeo = new T.CylinderGeometry(.017, .017, 1.82, 6);poleGeo.translate(0, .91, 0);
    const poleMesh = new T.InstancedMesh(poleGeo, new T.MeshStandardMaterial({color: 0xffffff, roughness: .45}), Math.max(1, poles.length));poleMesh.name = 'Slalom poles';poleMesh.userData.noMerge = true;
    const M4 = new T.Matrix4(), Q = new T.Quaternion(), V3 = new T.Vector3(), ONE = new T.Vector3(1, 1, 1), AX = new T.Vector3();
    const placePole = (i) => {const p = poles[i], w = toW(p.x, p.s);if (p.tilt > 1e-3) {AX.set(p.az, 0, -p.ax).normalize();Q.setFromAxisAngle(AX, p.tilt);} else Q.identity();M4.compose(V3.set(w.x, p.y, w.z), Q, ONE);poleMesh.setMatrixAt(i, M4);};
    poles.forEach((p, i) => {placePole(i);poleMesh.setColorAt(i, p.col === 'red' ? RED : BLUE);});
    poleMesh.count = poles.length;near.add(poleMesh);
    if (panels.length) {
      const pg = new T.PlaneGeometry(.75, .5);pg.translate(0, 1.18, 0);
      const pm = new T.InstancedMesh(pg, new T.MeshStandardMaterial({color: 0xffffff, roughness: .8, side: T.DoubleSide}), panels.length);pm.name = 'Giant slalom panels';pm.userData.noMerge = true;
      panels.forEach((p, i) => {const w = toW(p.x, p.s), w2 = toW(p.x + Math.cos(p.yaw), p.s + Math.sin(p.yaw));Q.setFromAxisAngle(V3.set(0, 1, 0), Math.atan2(-(w2.z - w.z), w2.x - w.x));M4.compose(V3.set(w.x, p.y, w.z), Q, ONE);pm.setMatrixAt(i, M4);pm.setColorAt(i, p.col === 'red' ? RED : BLUE);});
      near.add(pm);
    }
    // The start huts and wands, the finish banners (one merged mesh per material; the wands move).
    const canvasTex = (w, h, draw) => {if (typeof document === 'undefined') return null;const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;};
    const wands = {};
    {
      const boxes = [], darks = [], add = (list, cx, cy, cz, sx, sy, sz, ry) => {const g = new T.BoxGeometry(sx, sy, sz);g.rotateY(ry);g.translate(cx, cy, cz);list.push(g);};
      const merge = (list, mat, name) => {if (!list.length) return;let n = 0;for (const g of list) n += g.attributes.position.count;const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = [];let off = 0;
        for (const g of list) {pos.set(g.attributes.position.array, off * 3);nor.set(g.attributes.normal.array, off * 3);for (const k of g.index.array) idx.push(k + off);off += g.attributes.position.count;g.dispose();}
        const m = new T.BufferGeometry();m.setAttribute('position', new T.BufferAttribute(pos, 3));m.setAttribute('normal', new T.BufferAttribute(nor, 3));m.setIndex(idx);const mesh = new T.Mesh(m, mat);mesh.name = name;mesh.castShadow = true;near.add(mesh);};
      const rect = (cx, cs, ux, us, hl, hw, y0, y1) => {const nx = -us, ns = ux;obstacles.push({points: [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([a, b]) => toW(cx + ux * a + nx * b, cs + us * a + ns * b)), minY: y0, maxY: y1, kind: 'building'});};
      const bannerTex = canvasTex(512, 96, (x, w, h) => {x.fillStyle = '#c62828';x.fillRect(0, 0, w, h);x.fillStyle = '#fff';x.font = 'bold 60px Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText('MÅL · FINISH', w / 2, h / 2 + 3);});
      const startTex = canvasTex(256, 64, (x, w, h) => {x.fillStyle = '#1b1f24';x.fillRect(0, 0, w, h);x.fillStyle = '#ffd54f';x.font = 'bold 40px Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText('START', w / 2, h / 2 + 2);});
      for (const kind of ['sl', 'gs']) {
        const C = courses[kind];if (!C) continue;
        // the hut: beside the start, on the left
        const p = C.line.at(C.a0 - 6), ry = Math.atan2(p.ux, p.us), hx = p.x + p.us * 5.5, hs = p.s - p.ux * 5.5, hw = toW(hx, hs), gy = snowH(hx, hs);
        const wy = Math.atan2(toW(hx + p.ux, hs + p.us).x - hw.x, toW(hx + p.ux, hs + p.us).z - hw.z);
        add(boxes, hw.x, gy + 1.1, hw.z, 2.4, 2.4, 2.2, wy);add(darks, hw.x, gy + 2.45, hw.z, 2.9, .3, 2.7, wy);rect(hx, hs, p.ux, p.us, 1.2, 1.1, gy - .3, gy + 2.6);
        const sign = new T.Mesh(new T.PlaneGeometry(1.6, .4), new T.MeshStandardMaterial({map: startTex, roughness: .6}));
        const sw = toW(hx + p.us * -1.13, hs - p.ux * -1.13);sign.position.set(sw.x, gy + 1.9, sw.z);sign.rotation.y = wy + Math.PI / 2;near.add(sign);
        // the wand: two posts across the start line and a bar at knee height that swings open when you pass
        const q = C.line.at(C.a0);
        for (const k of [-.85, .85]) {const x = q.x - q.us * k, s = q.s + q.ux * k, w = toW(x, s);add(darks, w.x, snowH(x, s) + .45, w.z, .1, .9, .1, wy);}
        const wand = new T.Mesh(new T.BoxGeometry(.04, .04, 1.6), new T.MeshStandardMaterial({color: 0xffeb3b, roughness: .5}));
        const pivot = new T.Group();const pw = toW(q.x - q.us * -.85, q.s + q.ux * -.85);pivot.position.set(pw.x, snowH(q.x, q.s) + .55, pw.z);pivot.rotation.y = wy + Math.PI / 2;
        wand.position.set(0, 0, -.8);pivot.add(wand);near.add(pivot);wands[kind] = {pivot, open: 0, wy: pivot.rotation.y};
        // the finish: two posts at the piste's edges and a banner across
        const f = C.line.at(C.a1), hf = C.half - 1.2;
        const posts = [-hf, hf].map(k => {const x = f.x - f.us * k, s = f.s + f.ux * k, w = toW(x, s), y = snowH(x, s);add(darks, w.x, y + 2.2, w.z, .22, 4.4, .22, wy);rect(x, s, f.ux, f.us, .2, .2, y - .3, y + 4.4);return {w, y};});
        const len = Math.hypot(posts[1].w.x - posts[0].w.x, posts[1].w.z - posts[0].w.z), by = Math.max(posts[0].y, posts[1].y) + 3.6;
        // two faces back to back, 4 cm apart (no coplanar flicker), so it reads from above and from below
        const banGeo = new T.PlaneGeometry(len, 1.05), banMat = new T.MeshStandardMaterial({map: bannerTex, roughness: .7}), bry = Math.atan2(-(posts[1].w.z - posts[0].w.z), posts[1].w.x - posts[0].w.x);
        for (const k of [0, 1]) {const ban = new T.Mesh(banGeo, banMat), nx = Math.sin(bry + k * Math.PI) * .02, nz = Math.cos(bry + k * Math.PI) * .02;ban.position.set((posts[0].w.x + posts[1].w.x) / 2 + nx, by, (posts[0].w.z + posts[1].w.z) / 2 + nz);ban.rotation.y = bry + k * Math.PI;ban.name = 'Finish banner';near.add(ban);}
        const sp = startSpot(C);poi.push({x: sp.x, s: sp.s, label: `${COURSE_NAME[kind]} start (${C.name})`, glyph: '🚩', color: kind === 'sl' ? '#c62828' : '#1e5bd8'});
      }
      merge(boxes, new T.MeshStandardMaterial({color: 0xb71c1c, roughness: .8}), 'Start huts');merge(darks, new T.MeshStandardMaterial({color: 0x2b2f33, roughness: .6, metalness: .3}), 'Start and finish posts');
    }

    // ---------------- The T-bars' hangers (going round) ----------------
    const HANG = 12, hangers = [];
    for (const [li, l] of lifts.entries()) {const n = Math.max(2, Math.floor(l.len * 2 / HANG));for (let k = 0; k < n; k++) hangers.push({li, u: k / n});}
    const rodGeo = new T.CylinderGeometry(.012, .012, 1, 4);rodGeo.translate(0, -.5, 0);const barGeo = new T.BoxGeometry(.62, .045, .045);
    const steelMat = new T.MeshStandardMaterial({color: 0x7d858c, roughness: .45, metalness: .6});
    const rods = new T.InstancedMesh(rodGeo, steelMat, Math.max(1, hangers.length)), bars = new T.InstancedMesh(barGeo, steelMat, Math.max(1, hangers.length));
    rods.name = 'T-bar hangers';bars.name = 'T-bars';rods.userData.noMerge = bars.userData.noMerge = true;rods.frustumCulled = bars.frustumCulled = false;near.add(rods, bars);
    const myRod = new T.Mesh(rodGeo, steelMat), myBar = new T.Mesh(barGeo, steelMat);myRod.visible = myBar.visible = false;near.add(myRod, myBar);
    let liftClock = 0;
    function placeHangers(dt) {
      liftClock += dt;
      hangers.forEach((h, k) => {
        const l = lifts[h.li], loop = l.len * 2, u = ((h.u * loop + liftClock * LIFT_V) % loop), up = u < l.len, d = up ? u : loop - u, side = up ? 1.5 : -1.5;
        const x = l.x0 + l.path.ux * d - l.path.us * side, s = l.s0 + l.path.us * d + l.path.ux * side, w = toW(x, s), cy = l.cable(d), len = up ? 1.5 : .8;
        M4.makeScale(1, len, 1).setPosition(w.x, cy, w.z);rods.setMatrixAt(k, M4);
        const yaw = Math.atan2(-(toW(x - l.path.us, s + l.path.ux).z - w.z), toW(x - l.path.us, s + l.path.ux).x - w.x);
        Q.setFromAxisAngle(V3.set(0, 1, 0), yaw);M4.compose(V3.set(w.x, cy - len, w.z), Q, ONE);bars.setMatrixAt(k, M4);
      });
      rods.instanceMatrix.needsUpdate = bars.instanceMatrix.needsUpdate = true;
    }
    placeHangers(0);

    // ---------------- Snow spray ----------------
    const NP = 90, sprayPos = new Float32Array(NP * 3), sprayVel = new Float32Array(NP * 3), sprayLife = new Float32Array(NP);let sprayNext = 0;
    const sprayGeo = new T.BufferGeometry();sprayGeo.setAttribute('position', new T.BufferAttribute(sprayPos, 3));
    const spray = new T.Points(sprayGeo, new T.PointsMaterial({color: 0xffffff, size: .14, transparent: true, opacity: .85, depthWrite: false}));spray.frustumCulled = false;spray.name = 'Snow spray';near.add(spray);
    for (let i = 0; i < NP; i++) sprayPos[i * 3 + 1] = -1e4;
    function emit(w, y, vx, vz, n) {for (let k = 0; k < n; k++) {const i = sprayNext++ % NP;sprayPos.set([w.x + (Math.random() - .5) * .6, y + .1, w.z + (Math.random() - .5) * .6], i * 3);sprayVel.set([vx * (.4 + Math.random() * .6) + (Math.random() - .5) * 2, 1.5 + Math.random() * 2.5, vz * (.4 + Math.random() * .6) + (Math.random() - .5) * 2], i * 3);sprayLife[i] = .5 + Math.random() * .6;}}
    function sprayTick(dt) {let any = false;for (let i = 0; i < NP; i++) {if (sprayLife[i] <= 0) continue;any = true;sprayLife[i] -= dt;if (sprayLife[i] <= 0) {sprayPos[i * 3 + 1] = -1e4;continue;}sprayVel[i * 3 + 1] -= 9.81 * dt;for (let a = 0; a < 3; a++) sprayPos[i * 3 + a] += sprayVel[i * 3 + a] * dt;}if (any) sprayGeo.attributes.position.needsUpdate = true;}

    // ---------------- HUD and the result board ----------------
    const doc = typeof document !== 'undefined' ? document : null;
    const css = 'position:fixed;left:50%;transform:translateX(-50%);z-index:30;font:600 15px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;';
    const hud = doc ? Object.assign(doc.createElement('div'), {id: 'skHud'}) : null, board = doc ? Object.assign(doc.createElement('div'), {id: 'skBoard'}) : null;
    if (hud) {hud.style.cssText = css + 'top:14px;text-align:center;background:rgba(10,20,35,.62);border-radius:10px;padding:8px 16px;min-width:320px;';hud.hidden = true;doc.body.appendChild(hud);}
    if (board) {board.style.cssText = css + 'top:8%;width:min(600px,92vw);background:rgba(8,16,30,.9);border:2px solid #c62828;border-radius:12px;padding:14px 20px;';board.hidden = true;doc.body.appendChild(board);}
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]), ft = SS.fmtTime;

    // ---------------- State ----------------
    let ride = null;// {kind: 'ski', S, run, ...} | {kind: 'lift', l, d, S} | {kind: 'view', v}
    let cam = 0, camInit = false, lookYaw = 0, lookPitch = 0;const CAMS = ['chase', 'first person'];
    const camPos = new T.Vector3(), tmp = new T.Vector3();
    let ownSkier = null, ownAvRef = null, ownVisible = true;
    // the world yaw (game-main's: facing (-sin, -cos) in x, z) of a local heading
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const localHeading = (x, s, yaw) => {const w0 = toW(x, s), a = toL(w0.x - Math.sin(yaw), w0.z - Math.cos(yaw));return Math.atan2(a.x - x, -(a.s - s));};

    function beginSki(x, s, yaw) {
      const S = SS.skier({x, s, yaw});S.y = env.h(x, s);
      ride = {kind: 'ski', S, run: null, board: false, msg: '', msgT: 0, help: 6, hopT: 0};camInit = false;lookYaw = lookPitch = 0;
      if (hud) hud.hidden = false;if (board) board.hidden = true;return ride;
    }
    function toStart(kind) {
      const C = courses[kind];if (!C) return false;const sp = startSpot(C);
      if (!ride || ride.kind !== 'ski') beginSki(sp.x, sp.s, sp.yaw);
      const S = ride.S;Object.assign(S, SS.skier({x: sp.x, s: sp.s, yaw: sp.yaw}));S.y = env.h(sp.x, sp.s);
      ride.run = {kind, C, R: SS.run(C), a: C.a0 - 4, gateMsg: '', result: null};ride.board = false;if (board) board.hidden = true;camInit = false;
      ride.msg = `${COURSE_NAME[kind]} on ${C.name}: ${C.gates.length} gates · push off through the start wand (left stick ↑) – the clock starts there`;ride.msgT = 6;
      return true;
    }
    function startLift(i) {
      const l = lifts[i];if (!l) return false;
      if (!ride || ride.kind !== 'ski') beginSki(l.path.at(3).x, l.path.at(3).s, l.path.at(3).yaw);
      ride = {kind: 'lift', l, d: 3, S: ride.S, prev: ride};ride.S.vx = ride.S.vs = ride.S.vy = 0;ride.S.fall = 0;ride.S.air = false;camInit = false;audio.sfx('click');
      return true;
    }
    function liftEnd() {
      const R = ride, l = R.l, top = l.path.at(l.len), x = top.x + l.path.ux * 3 - l.path.us * 3.5, s = top.s + l.path.us * 3 + l.path.ux * 3.5;
      // face the nearest piste's way down
      let best = null;for (const p of pistes) {const q = p.ln.at(0), d = Math.hypot(q.x - x, q.s - s);if (d < 70 && (!best || d < best.d)) best = {d, p};}
      const aim = best ? best.p.ln.at(18) : {x: x - l.path.ux * 10, s: s - l.path.us * 10}, yaw = Math.atan2(aim.x - x, -(aim.s - s));
      const S = R.S;Object.assign(S, SS.skier({x, s, yaw}));S.y = env.h(x, s);
      ride = R.prev && R.prev.kind === 'ski' ? R.prev : beginSki(x, s, yaw);ride.S = S;ride.run = null;ride.board = false;myRod.visible = myBar.visible = false;camInit = false;
      ride.msg = `The top of ${l.name}${best ? ` · ${best.p.name} (${best.p.level}) below you` : ''}`;ride.msgT = 4;audio.sfx('click');
    }

    // ---------------- Prompts (on foot) ----------------
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const l = toL(player.x, player.z);
      for (const kind of ['sl', 'gs']) {const C = courses[kind];if (!C) continue;const sp = startSpot(C);if (Math.hypot(l.x - sp.x, l.s - sp.s) < 8) return {text: `□ ${COURSE_NAME[kind]} on ${C.name}: skis on, to the start`, act: () => {toStart(kind);o.onStart && o.onStart();}};}
      for (const [i, L] of lifts.entries()) if (Math.hypot(l.x - L.x0, l.s - L.s0) < 8) return {text: `□ Skis on, and up with the T-bar (${L.name})`, act: () => {beginSki(l.x, l.s, L.path.at(0).yaw);startLift(i);o.onStart && o.onStart();}};
      if (onSnow(l.x, l.s)) return {text: '□ Put on skis (free at Grefsenkleiva)', act: () => {beginSki(l.x, l.s, localHeading(l.x, l.s, player.yaw));o.onStart && o.onStart();}};
      return null;
    }
    // What □ does while skiing (slow, near a lift's bottom or a start)
    function context(S) {
      if (S.v > 4 || S.fall || S.air) return null;
      for (const kind of ['sl', 'gs']) {const C = courses[kind];if (!C) continue;const sp = startSpot(C);if (Math.hypot(S.x - sp.x, S.s - sp.s) < 9 && !(ride.run && ride.run.kind === kind && ride.run.R.state === 'ready')) return {kind: 'start', course: kind, text: `□ ${COURSE_NAME[kind]}: to the start`};}
      for (const [i, L] of lifts.entries()) if (Math.hypot(S.x - L.x0, S.s - L.s0) < 9) return {kind: 'lift', i, text: `□ T-bar up (${L.name})`};
      return null;
    }

    // ---------------- The skier's pose ----------------
    function slopeAlong(S) {const fx = Math.sin(S.yaw), fs = -Math.cos(S.yaw);return Math.atan((env.h(S.x - fx, S.s - fs) - env.h(S.x + fx, S.s + fs)) / 2) / RAD;}
    function skierPose(S, R) {
      if (R && R.kind === 'lift') {const sa = slopeAlong(S);return {phase: 'turn', crouch: .1, lean: sa * .3 - 6, skiPitch: -sa, roll: 0, vee: 0};}
      if (S.fall > 0) return {phase: 'fall', spin: S.spin, crouch: 0, lean: 0};
      if (S.air) return {phase: 'tuck', crouch: .45 + .3 * S.tuck, lean: 12, skiPitch: 0, roll: S.edge * .3};
      const sa = slopeAlong(S);
      return {phase: 'turn', crouch: clamp(.18 + .62 * S.tuck + (S.hockey ? .3 : 0) + Math.abs(S.edge) / 200, 0, 1), lean: sa * .75 + 8 * S.tuck - (S.hockey ? 8 : 0), skiPitch: -sa, roll: S.edge * .65, vee: S.plough ? -26 * S.plough : 0};
    }
    function feet(S) {const w = toW(S.x, S.s);return {x: w.x, y: S.y, z: w.z};}
    function poseSkier(S, pose) {
      if (!ownAvRef) return;if (!ownSkier) ownSkier = kit.skier(ownAvRef, {suit: 0xffb300, helmet: 0x1565c0, ski: 0, alpine: true});
      const g = ownAvRef.group, f = feet(S);g.visible = true;g.position.set(f.x, f.y, f.z);g.rotation.set(0, worldYaw(S.x, S.s, S.yaw), 0);
      ownSkier.pose(pose);ownSkier.body(ownVisible);
    }
    function poseOwn(av) {
      if (!ride || (ride.kind !== 'ski' && ride.kind !== 'lift')) {if (ownSkier) {ownSkier.dispose();ownSkier = null;}return false;}
      if (ownAvRef !== av) {if (ownSkier) ownSkier.dispose();ownSkier = null;ownAvRef = av;}
      poseSkier(ride.S, skierPose(ride.S, ride));return true;
    }

    // ---------------- Cameras ----------------
    function placeCamera(dt, camera, S, pose) {
      const f = feet(S), wy = worldYaw(S.x, S.s, S.yaw);
      if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
      let mode = cam;if (S.fall > 0) mode = 0;
      if (mode === 1) {
        ownVisible = false;const eye = 1.62 - .5 * (pose.crouch || 0), sa = slopeAlong(S);
        camera.position.set(f.x, f.y + eye, f.z);camera.rotation.order = 'YXZ';camera.rotation.set(clamp(-sa * RAD * .7 - .1 + lookPitch, -1.3, 1), wy + lookYaw, -(pose.roll || 0) * RAD * .3);camInit = false;return;
      }
      ownVisible = true;
      // behind you, along the way you are going (the skis' way when slow)
      const v = Math.hypot(S.vx, S.vs);let hx = Math.sin(S.yaw), hs = -Math.cos(S.yaw);if (v > 3) {const k = clamp((v - 3) / 6, 0, 1) * .7;hx = hx * (1 - k) + S.vx / v * k;hs = hs * (1 - k) + S.vs / v * k;const m = Math.hypot(hx, hs);hx /= m;hs /= m;}
      const yawC = Math.atan2(hx, -hs) + lookYaw, bx = S.x - Math.sin(yawC) * 5.4, bs = S.s + Math.cos(yawC) * 5.4, bw = toW(bx, bs);
      const want = tmp.set(bw.x, Math.max(S.y + 2.3 + lookPitch * 3, env.h(bx, bs) + 1.3), bw.z);
      if (!camInit) {camPos.copy(want);camInit = true;} else camPos.lerp(want, 1 - Math.exp(-dt * 6));
      const ah = toW(S.x + Math.sin(yawC) * 4, S.s - Math.cos(yawC) * 4);
      camera.position.copy(camPos);camera.lookAt(ah.x, S.y + .9, ah.z);
    }

    // ---------------- Ticks ----------------
    function readInput(input) {
      const mv = input.move || {x: 0, y: 0}, held = input.held || {};
      return {steer: clamp(mv.x, -1, 1), tuck: Math.max(input.r2 || 0, held.l3 ? 1 : 0), brake: Math.max(input.l2 || 0, mv.y > .35 ? (mv.y - .35) / .65 : 0), push: mv.y < -.35 ? (-mv.y - .35) / .65 : 0};
    }
    function skiTick(dt, input, camera) {
      const R = ride, S = R.S, p = input.pressed;
      if (p.has('r3') || p.has('view')) {cam = (cam + 1) % 2;camInit = false;o.notice && o.notice(`Camera: ${CAMS[cam]}`, 1.5);}
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.6, 2.6);lookPitch = clamp(lookPitch - (input.look ? input.look.y : 0) * 1.2 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -.8, .6);
      if (!(input.look && (input.look.x || input.look.y)) && !(input.mouse && (input.mouse.dx || input.mouse.dy))) {lookYaw *= Math.max(0, 1 - dt * 1.5);lookPitch *= Math.max(0, 1 - dt * 1.5);}
      const ctx = context(S), run = R.run;
      if (R.board) {
        if (p.has('cross') && run) {toStart(run.kind);return frameOut(dt, camera, S);}
        if (p.has('circle') || p.has('triangle')) {R.board = false;R.run = null;if (board) board.hidden = true;}
      } else {
        if (p.has('square') && ctx) {if (ctx.kind === 'lift') {startLift(ctx.i);return liftTick(0, input, camera);}if (ctx.kind === 'start') toStart(ctx.course);}
        if (p.has('circle')) {
          if (run && run.R.state === 'running') {run.R.state = 'dnf';run.result = {dnf: 'you stopped'};showBoard();}
          else if (run && run.R.state === 'ready') {R.run = null;R.msg = 'Run cancelled';R.msgT = 2;}
          else if (S.v < 3 && !S.fall) {const at = feet(S), yaw = worldYaw(S.x, S.s, S.yaw);end();return {done: true, at: {x: at.x, y: ground(S.x, S.s) + .05, z: at.z, yaw}};}
          else {R.msg = 'Slow down to take your skis off';R.msgT = 2;}
        }
      }
      const inp = readInput(input);if (R.board) {inp.brake = 1;inp.push = 0;inp.steer = 0;}
      inp.hop = p.has('cross') && !R.board && !S.air && !S.fall && S.v > .5;
      const n = Math.max(1, Math.ceil(dt / (1 / 120))), evs = [];
      for (let i = 0; i < n; i++) evs.push(...SS.step(S, dt / n, i === 0 ? inp : {...inp, hop: false}, env));
      const fw = feet(S);
      for (const e of evs) {
        if (e.type === 'spray') {audio.sfx('skiSpray');}
        else if (e.type === 'land') {if (e.vn > 1.5) audio.sfx('skiLand', {gain: clamp(.3 + e.vn / 10, .3, 1.2)});if (e.vn > 2) emit(fw, S.y, 0, 0, 8);}
        else if (e.type === 'fall') {R.msg = e.why === 'crash' ? 'Crash!' : `Fall: ${e.why}`;R.msgT = 2.2;audio.sfx('skiLand', {gain: 1.2});emit(fw, S.y, 0, 0, 16);}
        else if (e.type === 'bump') {if (e.v > 1.5) audio.sfx('click');}
      }
      if (S.hockey && S.v > 2.5) {const w1 = toW(S.x + S.vx, S.s + S.vs);emit(fw, S.y, (w1.x - fw.x) * .5, (w1.z - fw.z) * .5, 2);}
      // the course: the clock, the gates, the poles
      if (run && !R.board) {
        const pr = run.C.line.project(S.x, S.s, run.a);run.a = pr.a;
        for (const e of run.R.tick(dt, pr.a, pr.o)) {
          if (e.type === 'start') {audio.sfx('beep');R.msg = 'Go!';R.msgT = 1;if (wands[run.kind]) wands[run.kind].open = 1;}
          else if (e.type === 'gate') {if (!e.ok) {R.msg = `Missed gate ${e.n}: +${SS.PENALTY} s`;R.msgT = 1.6;audio.sfx('beep');}}
          else if (e.type === 'split') {const best = save[run.kind].best, bs = best && best.splits ? best.splits[e.k - 1] : null;R.msg = `Split ${e.k}: ${ft(e.t)}${bs ? ` (${e.t <= bs ? '−' : '+'}${Math.abs(e.t - bs).toFixed(2)})` : ''}`;R.msgT = 2.5;}
          else if (e.type === 'finish') {run.result = e;finish();}
          else if (e.type === 'dnf') {run.result = {dnf: e.why};showBoard();}
        }
      }
      knockPoles(S);
      if (audio.skiHiss) audio.skiHiss(S.air || S.fall ? 0 : clamp(S.v / 22, 0, 1) * (onSnow(S.x, S.s) ? 1 : .4));
      if (audio.rush) audio.rush(clamp((S.v - 9) / 22, 0, 1) * .7);
      R.msgT = Math.max(0, R.msgT - dt);R.help = Math.max(0, R.help - dt);
      renderHud(R, ctx);
      return frameOut(dt, camera, S);
    }
    function frameOut(dt, camera, S) {const pose = skierPose(S, ride);placeCamera(dt, camera, S, pose);const f = feet(S);return {x: f.x, y: f.y, z: f.z, yaw: worldYaw(S.x, S.s, S.yaw)};}
    function knockPoles(S) {
      const v = Math.hypot(S.vx, S.vs);if (v < 1) return;
      for (let i = 0; i < poles.length; i++) {const q = poles[i];if (Math.abs(q.x - S.x) > 1 || Math.abs(q.s - S.s) > 1) continue;if (Math.hypot(q.x - S.x, q.s - S.s) < .45 && q.tilt < .3) {q.tilt = .95;q.ax = S.vx / v;q.az = S.vs / v;audio.sfx('pole');}}
    }
    function liftTick(dt, input, camera) {
      const R = ride, l = R.l, S = R.S, fast = input.held && input.held.cross;
      R.d = Math.min(l.len - 3, R.d + LIFT_V * (fast ? 6 : 1) * dt);
      const q = l.path.at(R.d);S.x = q.x;S.s = q.s;S.yaw = q.yaw;S.y = env.h(q.x, q.s);S.v = LIFT_V;
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.6, 2.6);
      // your T-bar: from the cable to your hips
      const w = toW(q.x, q.s), cy = l.cable(R.d), hip = S.y + .85;myRod.visible = myBar.visible = true;myRod.scale.set(1, Math.max(.3, cy - hip), 1);myRod.position.set(w.x, cy, w.z);
      myBar.position.set(w.x, hip, w.z);myBar.rotation.set(0, worldYaw(q.x, q.s, q.yaw), 0);
      if (input.pressed.has('circle')) {myRod.visible = myBar.visible = false;ride = R.prev && R.prev.kind === 'ski' ? R.prev : beginSki(q.x, q.s, q.yaw);ride.S = S;ride.msg = 'You let go of the T-bar';ride.msgT = 2;return frameOut(dt, camera, S);}
      if (R.d >= l.len - 3) {liftEnd();return frameOut(dt, camera, ride.S);}
      if (hud) {hud.hidden = false;hud.innerHTML = `T-bar · ${l.name} · ${Math.round(l.len - R.d)} m to the top<div style="font-size:13px;opacity:.85;margin-top:3px">hold ✕ faster · ○ let go · right stick look round</div>`;}
      if (audio.skiHiss) audio.skiHiss(.18);if (audio.rush) audio.rush(0);
      return frameOut(dt, camera, S);
    }
    function renderHud(R, ctx) {
      if (!hud) return;if (R.board) {hud.hidden = true;return;}hud.hidden = false;const S = R.S, run = R.run;
      const msg = R.msgT > 0 ? `<div style="font-size:20px;color:${/Missed|Crash|Fall/.test(R.msg) ? '#ef5350' : /Go!|Split/.test(R.msg) ? '#69f0ae' : '#ffd54f'}">${R.msg}</div>` : '';
      let line = `${(S.v * 3.6).toFixed(0)} km/h`, help = '';
      if (run && run.R.state === 'running') {const left = run.C.gates.length - run.R.next;line = `<span style="font-size:26px;font-variant-numeric:tabular-nums">${ft(run.R.t)}</span> · ${line} · gate ${Math.min(run.C.gates.length, run.R.next + 1)} of ${run.C.gates.length}${run.R.missed.length ? ` · <span style="color:#ef5350">missed ${run.R.missed.length} (+${run.R.missed.length * SS.PENALTY} s)</span>` : ''}`;help = left ? 'between each pair of poles · R2 tuck · ○ give up' : 'to the finish!';}
      else if (run && run.R.state === 'ready') {line = `${COURSE_NAME[run.kind]} · ${run.C.name} · ${run.C.gates.length} gates${save[run.kind].best ? ` · your best ${ft(save[run.kind].best.total)}` : ''}`;help = 'left stick ↑ skate through the start wand · ○ cancel';}
      else {help = ctx ? ctx.text : R.help > 0 ? 'left stick turn · R2 tuck · L2 brake (fast: hockey stop) · ↑ skate · ✕ jump · ○ skis off · R3 camera' : S.v < 3 ? '○ skis off · □ at a lift or a start hut' : '';}
      hud.innerHTML = `${msg}<div>${line}</div>${help ? `<div style="font-size:13px;opacity:.85;margin-top:3px">${help}</div>` : ''}`;
    }
    function lobbyLeader(kind) {
      const key = kind === 'sl' ? 'slb' : 'gsb', mine = save.today && save.today.date === new Date().toISOString().slice(0, 10) ? save.today[kind] : 0;
      let best = mine > 0 ? {name: o.myName ? o.myName() : 'You', t: mine} : null;
      for (const r of o.lobby ? o.lobby() : []) {const t = r.st && +r.st[key];if (t > 0 && (!best || t < best.t)) best = {name: r.name, t};}
      return best;
    }
    function finish() {
      const R = ride, run = R.run, r = run.result, date = new Date().toISOString();
      const rec = SS.record(save, run.kind, {...r}, date);save = rec.save;if (save[run.kind].best && rec.isBest) save[run.kind].best.splits = r.splits;
      run.isBest = rec.isBest;run.rank = rec.rank;try {if (store) store.setItem(SS.STORE, JSON.stringify(save));} catch (e) {/* private mode */}
      for (const b of SS.badgesFor(run.kind, r)) o.markBadge && o.markBadge(b);
      run.prize = SS.prize(run.kind, r);if (run.prize && o.earn) o.earn(run.prize, `${COURSE_NAME[run.kind]} in ${run.C.name}: ${ft(r.total)}`);
      audio.sfx('ding');if (!r.missed) audio.sfx('crowd', {gain: .5});
      showBoard();
    }
    function showBoard() {
      const R = ride, run = R.run;R.board = true;if (!board) return;
      const r = run.result || {dnf: 'stopped'}, kind = run.kind, top = save[kind].top, lead = lobbyLeader(kind);
      const rows = top.map((e, i) => `<tr style="${i + 1 === run.rank ? 'color:#ffd54f' : ''}"><td>${i + 1}.</td><td>${ft(e.total)}</td><td>${e.missed ? `${e.missed} missed` : 'clean'}</td></tr>`).join('');
      const head = r.dnf ? `<div style="font-size:30px;font-weight:800;color:#ef5350">Did not finish</div><div>${esc(r.dnf)}</div>`
        : `<div style="font-size:36px;font-weight:800;margin:2px 0">${ft(r.total)} ${run.isBest ? '<span style="color:#ffd54f;font-size:18px">personal best!</span>' : ''}</div>
          <div>Time ${ft(r.time)}${r.missed ? ` · ${r.missed} missed ${r.missed === 1 ? 'gate' : 'gates'} +${r.missed * SS.PENALTY} s` : ' · every gate'}${r.splits && r.splits.length ? ` · splits ${r.splits.map(ft).join(', ')}` : ''}</div>`;
      board.innerHTML = `<div style="font-size:13px;opacity:.8">${COURSE_NAME[kind].toUpperCase()} · ${esc(run.C.name)} · ${run.C.gates.length} gates · par ${SS.PAR[kind]} s</div>${head}
        <div style="display:flex;gap:18px;margin-top:10px"><div style="flex:1"><b>Your top 10</b><table style="width:100%;font-size:13px">${rows || '<tr><td>–</td></tr>'}</table></div>
        <div style="flex:1;font-size:14px"><b>Best</b>: ${save[kind].best ? ft(save[kind].best.total) : '–'}<br>${lead ? `<b>Best today in this lobby</b>: <span data-raw>${esc(lead.name)}</span>, ${ft(lead.t)}<br>` : ''}${run.prize ? `Prize money: ${run.prize} kr<br>` : ''}Runs: ${save.runs}</div></div>
        <div style="margin-top:10px;text-align:center">✕ Again (straight back to the start) · ○ Ski on</div>`;
      board.hidden = false;if (hud) hud.hidden = true;
    }
    function rideTick(dt, input, camera) {
      if (!ride) return {done: true, at: null};
      if (ride.kind === 'view') {
        const v = ride.v, e = toW(v.x, v.s), a = toW(v.lx, v.ls);camera.position.set(e.x, env.h(v.x, v.s) + v.y, e.z);camera.lookAt(a.x, env.h(v.lx, v.ls) + (v.ly || 0), a.z);
        if (camera.fov !== (v.fov || 70)) {camera.fov = v.fov || 70;camera.updateProjectionMatrix();}
        if (input.pressed.has('circle')) {ride = null;return {done: true, at: {x: e.x, z: e.z, y: undefined, yaw: 0}};}
        return {x: e.x, y: camera.position.y - 1.6, z: e.z, yaw: 0};
      }
      return ride.kind === 'lift' ? liftTick(dt, input, camera) : skiTick(dt, input, camera);
    }
    function end() {
      if (ownSkier) {ownSkier.dispose();ownSkier = null;}if (ownAvRef) ownAvRef.group.visible = false;
      ride = null;myRod.visible = myBar.visible = false;if (hud) hud.hidden = true;if (board) board.hidden = true;if (audio.rush) audio.rush(0);if (audio.skiHiss) audio.skiHiss(0);
    }
    function netState() {
      const out = {}, today = save.today && save.today.date === new Date().toISOString().slice(0, 10) ? save.today : null;
      if (today && today.sl > 0) out.slb = today.sl;if (today && today.gs > 0) out.gsb = today.gs;
      if (ride && (ride.kind === 'ski' || ride.kind === 'lift')) {
        const S = ride.S, pz = skierPose(S, ride), f = feet(S), r = v => Math.round(v * 100) / 100;
        out.ski = Kit.netState({kind: 2, phase: pz.phase, lean: pz.lean, roll: pz.roll || 0, crouch: pz.crouch || 0, skiPitch: pz.skiPitch || 0, vee: pz.vee || 0});
        out.p = [r(f.x), r(f.y), r(f.z)];out.y = r(worldYaw(S.x, S.s, S.yaw));out.st = 'stand';
      }
      return out;
    }
    let wasNear = true;
    function update(camera, dt = 0, light) {
      night = light && light.state ? light.state.lights || 0 : 0;snowWorld = light ? light.snow || 0 : 0;
      snowMat.emissiveIntensity = .32 * night;// floodlit
      const l = toL(camera.position.x, camera.position.z), isNear = l.x > X0 - 600 && l.x < X0 + MX * CELL + 600 && l.s > S0 - 600 && l.s < S0 + MS * CELL + 600;
      if (!isNear) {if (wasNear) {wasNear = false;}return;}wasNear = true;
      placeHangers(dt);sprayTick(dt);
      let moved = false;for (let i = 0; i < poles.length; i++) {const q = poles[i];if (q.tilt > 0) {q.tilt = Math.max(0, q.tilt - dt * 1.6);placePole(i);moved = true;}}
      if (moved) poleMesh.instanceMatrix.needsUpdate = true;
      for (const k in wands) {const w = wands[k];if (w.open > 0) {w.open = Math.max(0, w.open - dt * .5);w.pivot.rotation.y = w.wy + Math.sin(Math.min(1, w.open * 2) * Math.PI / 2) * 1.4;}}
    }
    near.updateMatrixWorld(true);
    const stats = () => ({snowTris, cells: mask.reduce((a, b) => a + b, 0), poles: poles.length, panels: panels.length, hangers: hangers.length, lifts: lifts.length, gates: {sl: courses.sl ? courses.sl.gates.length : 0, gs: courses.gs ? courses.gs.gates.length : 0}});
    return {group: near, far: farG, obstacles, floors, poi, update, prompt, ride: rideTick, poseOwn, netState,
      poseRemote: (av, st, g, dt, key) => kit.poseRemote(av, st, g, dt, key), drop: key => kit.drop(key), end,
      get active() {return !!ride;}, get riding() {return ride ? ride.kind : null;}, get save() {return save;}, stats, courses, pistes, lifts,
      test: {get ride() {return ride;}, beginSki: (x, s, yaw) => {beginSki(x, s, yaw);o.onStart && o.onStart();}, toStart: k => {const r = toStart(k);o.onStart && o.onStart();return r;}, startLift: i => {beginSki(lifts[i].x0, lifts[i].s0, 0);startLift(i);o.onStart && o.onStart();},
        view(v) {ride = {kind: 'view', v};o.onStart && o.onStart();}, setCam(c) {cam = c;camInit = false;}, onSnow, snowH, env, BUMPS, startSpot, worldYaw}};
  }
  return {create};
});

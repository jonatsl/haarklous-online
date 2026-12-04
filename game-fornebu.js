/* Fornebu, the old airport (issue #250, ideas 10 and 24): the drag strip on the old runway's line in Nansenparken, the drift
 * school on Telenor Arena's gravel car park and the stunt ground (long jump, table top, kicker, gymkhana) on the building
 * site between them. The rules and the places are in fornebu-sport.js (pure, Node-tested).
 *
 * GameFornebu.create({T, lib, scene, toWorld, toLocal, terrain (world.heightWorld), audio, store, notice, earn, markBadge,
 *   player: () => player, lobby: () => [remote players], now: () => lobby clock ms, onSolids(key, list, on),
 *   onFloors(key, list, on)}) ->
 *   {groundAt(x, z, y) (the strip and the ramps for vehicles; null elsewhere), poi(), vehiclePrompt(v), vehicleInput(v, input,
 *    dt), tick(dt, camera), localState() -> {fz, fd, fr} | null, saved, test}
 * Each place is built when the camera comes within 420 m (the strip: of its middle line) and dropped beyond 600 m.
 * Drag strip: △ in the staging lanes (stopped) enters a lane; roll forward to the line: pre-stage, then stage (the two top
 *   bulbs); 1 s later the three ambers come 0.5 s apart, then green. Two players in a lobby: one in each lane, the tree waits
 *   for both (others see your lane's bulbs and your times on the board). Alone: a see-through copy of your best run drives in
 *   the other lane. Hold △ to leave the lanes.
 * Drift school: stop by a lesson's sign (or the exam's) and △: 3-2-1, then the lesson's time; the zones show on the ground.
 * Stunt ground: the long jump is measured whenever you fly off the kicker's lip; △ at the gymkhana's start sign arms the
 *   gymkhana (the clock starts at the gate).
 */
(function (root, factory) {
  root.GameFornebu = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function create(ctx) {
    const F = window.FornebuSport, {T, scene, toWorld, toLocal, terrain, audio} = ctx, S = F.STRIP;
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let saved = F.load(store.getItem(F.KEY));
    const persist = () => {try {store.setItem(F.KEY, F.save(saved));} catch {}};
    const clock = () => (ctx.now ? ctx.now() : Date.now()) / 1000;
    const Wp = (x, s) => toWorld(x, s);
    const ground = (x, s) => {const p = toWorld(x, s);return terrain(p.x, p.z);};
    // rotation.y for a group whose +x runs along the local direction d (its +z is then to the right of d).
    const rotY = d => {const a = toWorld(0, 0), b = toWorld(d[0], d[1]);return Math.atan2(-(b.z - a.z), b.x - a.x);};
    const yawAlong = d => {const a = toWorld(0, 0), b = toWorld(d[0], d[1]);return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const M = (o, kind = 'std') => kind === 'basic' ? new T.MeshBasicMaterial(o) : new T.MeshStandardMaterial(o);
    const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const disposeGroup = g => {if (!g) return;scene.remove(g);g.traverse(o => {if (o.geometry) o.geometry.dispose();if (o.material) for (const m of [].concat(o.material)) if (!m.userData.keep) {if (m.map && !m.map.userData.keep) m.map.dispose();m.dispose();}});};

    // ---------- One picture for every sign (rows of 512 × 64) ----------
    let atlas = null;
    const ROWS = {drag: 0, finish: 1, school: 2, l1: 3, l2: 4, l3: 5, l4: 6, exam: 7, stunt: 8, gym: 9};
    function atlasTex() {
      if (atlas) return atlas;
      const c = document.createElement('canvas');c.width = 512;c.height = 1024;const x = c.getContext('2d');
      const row = (i, title, sub, bg = '#0d3b66') => {
        const y = i * 64;x.fillStyle = bg;x.fillRect(0, y, 512, 64);x.fillStyle = '#ffd400';x.fillRect(0, y, 512, 4);x.fillRect(0, y + 60, 512, 4);
        x.fillStyle = '#fff';x.textAlign = 'center';x.textBaseline = 'middle';x.font = `bold ${sub ? 26 : 34}px system-ui, Arial, sans-serif`;x.fillText(title, 256, sub ? y + 23 : y + 33, 490);
        if (sub) {x.font = '17px system-ui, Arial, sans-serif';x.fillStyle = '#d6e6ff';x.fillText(sub, 256, y + 47, 490);}
      };
      row(0, 'FORNEBU DRAG STRIP', 'the old runway 06/24 · ¼ mile · two lanes · △ in a lane');
      {const y = 64;for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4';x.fillRect(i * 16, y + j * 16, 16, 16);}x.fillStyle = '#d50000';x.fillRect(150, y + 8, 212, 48);x.fillStyle = '#fff';x.font = 'bold 32px system-ui, Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText('FINISH', 256, y + 33);}
      row(2, 'FORNEBU DRIFT SCHOOL', 'four lessons and the final exam · stop at a sign, △', '#5b1d7a');
      F.LESSONS.forEach((L, i) => row(3 + i, L.exam ? 'FINAL EXAM · DIPLOMA' : `LESSON ${i + 1} · ${L.name.toUpperCase()}`, L.exam ? 'every lesson in 75 s · stop here, △' : `${L.time} s · stop here, △`, '#5b1d7a'));
      row(8, 'FORNEBU STUNT GROUND', 'long jump off the lip · table top · kicker', '#7a3b00');
      row(9, 'GYMKHANA', 'slalom · round the cone · stop in the box · △ here', '#7a3b00');
      for (let i = 0; i < 8; i++) {const cx = (i % 4) * 128, cy = 768 + Math.floor(i / 4) * 64;x.fillStyle = '#fff';x.fillRect(cx + 2, cy + 2, 124, 60);x.fillStyle = '#c00';x.font = 'bold 38px system-ui, Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(`${(i + 1) * 10} m`, cx + 64, cy + 34);}
      atlas = new T.CanvasTexture(c);atlas.colorSpace = T.SRGBColorSpace;atlas.anisotropy = 4;atlas.userData.keep = true;
      atlas.userData.mat = new T.MeshBasicMaterial({map: atlas, side: T.DoubleSide});atlas.userData.mat.userData.keep = true;
      return atlas;
    }
    function board(w, h, u0, v0, u1, v1) {
      const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v0 : v1);
      return new T.Mesh(g, atlasTex().userData.mat);
    }
    const rowBoard = (k, w = 4, h = .5) => {const r = ROWS[k];return board(w, h, 0, 1 - r * 64 / 1024, 1, 1 - (r + 1) * 64 / 1024);};
    const numBoard = i => {const cx = (i % 4) * 128, cy = 768 + Math.floor(i / 4) * 64;return board(1.2, .6, cx / 512, 1 - cy / 1024, (cx + 128) / 512, 1 - (cy + 64) / 1024);};
    const postM = () => M({color: 0x2b2d31, roughness: .6, metalness: .4});
    // A sign on two posts at a local point, its face toward the local direction `face`.
    function sign(parent, k, x, s, face, w = 4, h = .5, high = 2.2) {
      const g = new T.Group(), p = Wp(x, s), y = ground(x, s);g.position.set(p.x, y, p.z);g.rotation.y = rotY([-face[0], -face[1]]);
      const pm = postM();for (const z of [-w / 2 + .1, w / 2 - .1]) {const q = new T.Mesh(new T.BoxGeometry(.08, high + h / 2, .08), pm);q.position.set(0, (high + h / 2) / 2, z);q.castShadow = true;g.add(q);}
      const b = rowBoard(k, w, h);b.rotation.y = -Math.PI / 2;b.position.set(-.05, high, 0);g.add(b);
      const back = new T.Mesh(new T.BoxGeometry(.04, h + .06, w + .06), pm);back.position.set(.0, high, 0);g.add(back);
      parent.add(g);return g;
    }

    // ---------- Cones and poles (instanced) ----------
    function coneGeo() {
      const pts = [[.001, 0], [.3, 0], [.3, .035], [.2, .05], [.13, .3], [.128, .31], [.088, .44], [.085, .45], [.03, .72], [.001, .72]].map(([r, y]) => new T.Vector2(r, y));
      const g = new T.LatheGeometry(pts, 14), P = g.attributes.position, col = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) {const y = P.getY(i), w = y > .305 && y < .445;col[i * 3] = w ? 1 : 1;col[i * 3 + 1] = w ? 1 : .36;col[i * 3 + 2] = w ? 1 : .05;}
      g.setAttribute('color', new T.BufferAttribute(col, 3));return g;
    }
    function poleGeo(h = 2.2) {
      const g = new T.CylinderGeometry(.05, .05, h, 8, Math.round(h / .1));g.translate(0, h / 2, 0);const P = g.attributes.position, col = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) {const r = Math.floor(P.getY(i) / .3 + .001) % 2 === 0;col[i * 3] = 1;col[i * 3 + 1] = r ? .1 : 1;col[i * 3 + 2] = r ? .1 : 1;}
      g.setAttribute('color', new T.BufferAttribute(col, 3));return g;
    }
    const tmpM = new T.Matrix4(), tmpQ = new T.Quaternion(), tmpE = new T.Euler(), tmpV = new T.Vector3(), one = new T.Vector3(1, 1, 1);
    // A set of cones at local points: {mesh, place(i, down, dir)}; down = knocked over, pushed along the world dir.
    function coneSet(list, parent) {
      const mesh = new T.InstancedMesh(coneGeo(), M({vertexColors: true, roughness: .7}), list.length);mesh.castShadow = true;mesh.receiveShadow = false;
      const base = list.map(([x, s]) => {const p = Wp(x, s);return {x: p.x, z: p.z, y: ground(x, s)};});
      const place = (i, down = null) => {
        const b = base[i];
        if (!down) {tmpM.compose(tmpV.set(b.x, b.y, b.z), tmpQ.identity(), one);}
        else {const a = Math.atan2(down.x, down.z);tmpE.set(Math.PI / 2, a, 0, 'YXZ');tmpQ.setFromEuler(tmpE);tmpM.compose(tmpV.set(b.x + down.x * 1.2, b.y + .15, b.z + down.z * 1.2), tmpQ, one);}
        mesh.setMatrixAt(i, tmpM);mesh.instanceMatrix.needsUpdate = true;
      };
      list.forEach((_, i) => place(i));mesh.computeBoundingSphere();parent.add(mesh);return {mesh, place, base, down: new Set()};
    }
    function poleSet(list, parent, h = 2.2) {
      const mesh = new T.InstancedMesh(poleGeo(h), M({vertexColors: true, roughness: .6}), list.length);mesh.castShadow = true;
      list.forEach(([x, s], i) => {const p = Wp(x, s);tmpM.compose(tmpV.set(p.x, ground(x, s), p.z), tmpQ.identity(), one);mesh.setMatrixAt(i, tmpM);});
      mesh.computeBoundingSphere();parent.add(mesh);return mesh;
    }

    // ---------- HUD ----------
    const hud = document.createElement('div');hud.id = 'fornebuHud';hud.hidden = true;
    hud.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:30;font:600 16px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;text-align:center;pointer-events:none;text-shadow:0 1px 3px #000;background:rgba(10,14,22,.6);padding:6px 14px;border-radius:10px;min-width:280px;max-width:92vw';
    const big = document.createElement('div');big.style.cssText = 'position:fixed;left:50%;top:30%;transform:translate(-50%,-50%);z-index:31;font:800 80px/1 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;text-shadow:0 3px 12px #000;text-align:center';big.hidden = true;
    if (typeof document !== 'undefined' && document.body) document.body.append(hud, big);
    let bigT = 0;const showBig = (text, s = 1.6, color = '#fff') => {big.textContent = text;big.style.color = color;big.hidden = false;bigT = s;};

    // ================= The drag strip =================
    const strip = {g: null, prof: null, tree: null, board: null, boardTex: null, boardCtx: null, solids: null, floors: null};
    const STEP = 2;
    const profAt = f => {const P = strip.prof;if (!P) return -1e9;const k = Math.max(0, Math.min(P.length - 1.001, f / STEP)), i = Math.floor(k);return P[i] + (P[i + 1] - P[i]) * (k - i);};
    const stripSurface = (f, x, z) => Math.max(terrain(x, z), profAt(f));
    function stripTexture() {
      const W = 128, H = 4096, c = document.createElement('canvas');c.width = W;c.height = H;const x = c.getContext('2d');
      const v = f => (1 - f / S.len) * H, u = w => (w + S.half) / (2 * S.half) * W;
      x.fillStyle = '#2a2c2f';x.fillRect(0, 0, W, H);
      for (let i = 0; i < 9000; i++) {const g = 34 + Math.random() * 18 | 0;x.fillStyle = `rgb(${g},${g},${g + 2})`;x.fillRect(Math.random() * W, Math.random() * H, 1, 2);}
      // rubber laid in the launch area of each lane
      for (const lw of S.lanes) for (const o of [-.8, .8]) {const gr = x.createLinearGradient(0, v(S.start + 160), 0, v(S.start));gr.addColorStop(0, 'rgba(8,8,8,0)');gr.addColorStop(1, 'rgba(8,8,8,.75)');x.fillStyle = gr;x.fillRect(u(lw + o) - 4, v(S.start + 160), 8, v(S.start) - v(S.start + 160));}
      x.fillStyle = '#f2f2f2';
      for (const w of [-5.5, 5.5]) x.fillRect(u(w) - 1, 0, 2.4, H);// edge lines
      x.fillRect(u(0) - 1.5, v(S.finish + 30), 3, v(S.start - 2) - v(S.finish + 30));// the lane divider
      x.fillStyle = '#1b1c1e';x.fillRect(0, 0, 5, H);x.fillRect(W - 5, 0, 5, H);// dark edges (and the skirts)
      x.fillStyle = '#ffffff';
      const across = (f, th = .35) => x.fillRect(u(-5.5), v(f) - th / S.len * H / 2, u(5.5) - u(-5.5), Math.max(2, th / S.len * H));
      across(S.start, .4);across(S.start - 1.2, .15);// the start line and the pre-stage mark
      for (const d of [F.D60, F.D8]) {x.fillStyle = '#ffd400';for (const lw of S.lanes) x.fillRect(u(lw - 2.1), v(S.start + d) - 2, u(lw - 1.2) - u(lw - 2.1), 4);}
      // the finish: a checkered band 1.5 m deep
      {const f0 = S.finish, rows = 4, cols = 16;for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4';const y0 = v(f0 + 1.5 * (j + 1) / rows), y1 = v(f0 + 1.5 * j / rows);x.fillRect(u(-5.5) + i * (u(5.5) - u(-5.5)) / cols, y0, (u(5.5) - u(-5.5)) / cols + .5, y1 - y0);}}
      // painted words, stretched along the strip (read from a car)
      const word = (text, f, w, color = '#fff') => {x.save();x.translate(u(w), v(f));x.scale(1, 3);x.fillStyle = color;x.font = 'bold 14px Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'bottom';x.fillText(text, 0, 0);x.restore();};
      for (const lw of S.lanes) {word('START', S.start - 9, lw);word('60 FT', S.start + F.D60 - 1, lw, '#ffd400');word('1/8', S.start + F.D8 - 1, lw, '#ffd400');word('1/4', S.finish - 3, lw);}
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 8;t.wrapS = t.wrapT = T.ClampToEdgeWrapping;return t;
    }
    function buildStrip() {
      const g = new T.Group();g.name = 'Fornebu drag strip';
      // The ground profile along the strip.
      const n = Math.floor(S.len / STEP) + 1, m = new Float32Array(n);
      for (let i = 0; i < n; i++) {let h = -1e9;for (const w of [-S.half, -S.half / 2, 0, S.half / 2, S.half]) {const [x, s] = F.at(S.F, i * STEP, w);h = Math.max(h, ground(x, s));}m[i] = h;}
      strip.prof = F.profile(m, 6);
      // The surface (7 across) and the skirts down the sides.
      const cols = [-6, -4, -2, 0, 2, 4, 6], pos = [], uv = [], idx = [];
      const vtx = (f, w, y, uu) => {const [x, s] = F.at(S.F, f, w), p = Wp(x, s);pos.push(p.x, y, p.z);uv.push(uu, f / S.len);return pos.length / 3 - 1;};
      for (let i = 0; i < n; i++) for (const w of cols) {const f = i * STEP, [x, s] = F.at(S.F, f, w), p = Wp(x, s);vtx(f, w, stripSurface(f, p.x, p.z) + .045, (w + S.half) / (2 * S.half));}
      const C = cols.length;for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < C; j++) {const a = i * C + j, b = a + 1, c = a + C, d = c + 1;idx.push(a, b, c, b, d, c);}// (w is to the right of f: this winding faces up)
      for (const side of [0, C - 1]) {
        const base = pos.length / 3;for (let i = 0; i < n; i++) {const f = i * STEP, w = cols[side], [x, s] = F.at(S.F, f, w), p = Wp(x, s);vtx(f, w, stripSurface(f, p.x, p.z) + .045, .01);vtx(f, w, terrain(p.x, p.z) - .4, .01);}
        for (let i = 0; i + 1 < n; i++) {const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;if (side) idx.push(a, b, c, c, b, d);else idx.push(a, c, b, c, d, b);}
      }
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));geo.setIndex(idx);geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, M({map: stripTexture(), roughness: .92}));mesh.receiveShadow = true;mesh.name = 'drag strip surface';g.add(mesh);
      // The light tree, between the lanes 1.6 m past the start line, its bulbs toward the cars.
      {
        const [x, s] = F.at(S.F, S.start + 1.6, 0), p = Wp(x, s), y = stripSurface(S.start + 1.6, p.x, p.z), t = new T.Group();t.position.set(p.x, y, p.z);t.rotation.y = rotY(S.F.d);
        const pm = postM(), post = new T.Mesh(new T.CylinderGeometry(.07, .09, 1.2, 10), pm);post.position.y = .6;post.castShadow = true;t.add(post);
        const box = new T.Mesh(new T.BoxGeometry(.22, 1.55, .58), M({color: 0x15171a, roughness: .5}));box.position.y = 1.95;box.castShadow = true;t.add(box);
        const visor = new T.Mesh(new T.BoxGeometry(.3, .05, .64), pm);visor.position.set(-.04, 2.75, 0);t.add(visor);
        const H = [2.62, 2.46, 2.24, 2.02, 1.8, 1.56, 1.32], R = [.045, .045, .07, .07, .07, .075, .075];
        const bulbs = new T.InstancedMesh(new T.SphereGeometry(1, 12, 8), M({color: 0xffffff}, 'basic'), 14);
        for (let lane = 0; lane < 2; lane++) for (let k = 0; k < 7; k++) {tmpM.compose(tmpV.set(-.12, H[k], lane ? .15 : -.15), tmpQ.identity(), new T.Vector3(R[k], R[k], R[k]));bulbs.setMatrixAt(lane * 7 + k, tmpM);bulbs.setColorAt(lane * 7 + k, new T.Color(0x222222));}
        bulbs.computeBoundingSphere();t.add(bulbs);g.add(t);strip.tree = {g: t, bulbs, masks: [-1, -1]};
        strip.treeSolid = {points: [[-.15, -.15], [.15, -.15], [.15, .15], [-.15, .15]].map(([a, b]) => {const [qx, qs] = F.at(S.F, S.start + 1.6 + a, b), w = Wp(qx, qs);return {x: w.x, z: w.z};}), minY: y - .5, maxY: y + 2.8, kind: 'tree-post'};
      }
      // The finish gantry and the time board.
      {
        const [x, s] = F.at(S.F, S.finish, 0), p = Wp(x, s), y = stripSurface(S.finish, p.x, p.z), gg = new T.Group();gg.position.set(p.x, y, p.z);gg.rotation.y = rotY(S.F.d);
        const pm = postM();for (const z of [-7, 7]) {const q = new T.Mesh(new T.BoxGeometry(.25, 5.6, .25), pm);q.position.set(0, 2.8, z);q.castShadow = true;gg.add(q);}
        const ban = rowBoard('finish', 14, 1.75);ban.rotation.y = -Math.PI / 2;ban.position.set(-.08, 4.8, 0);gg.add(ban);const ban2 = rowBoard('finish', 14, 1.75);ban2.rotation.y = Math.PI / 2;ban2.position.set(.08, 4.8, 0);gg.add(ban2);
        g.add(gg);
      }
      {
        const f = S.finish + 22, [x, s] = F.at(S.F, f, 10), p = Wp(x, s), y = ground(x, s), bg = new T.Group();bg.position.set(p.x, y, p.z);bg.rotation.y = rotY(S.F.d) + .35;
        const pm = postM();for (const z of [-2.7, 2.7]) {const q = new T.Mesh(new T.BoxGeometry(.15, 4.6, .15), pm);q.position.set(.1, 2.3, z);q.castShadow = true;bg.add(q);}
        const c = document.createElement('canvas');c.width = 512;c.height = 256;strip.boardCtx = c.getContext('2d');
        const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 4;strip.boardTex = tex;
        const face = new T.Mesh(new T.PlaneGeometry(5.6, 2.8), M({map: tex}, 'basic'));face.rotation.y = -Math.PI / 2;face.position.set(-.06, 3.2, 0);face.userData.noMerge = true;bg.add(face);
        const back = new T.Mesh(new T.BoxGeometry(.1, 3, 5.8), pm);back.position.set(.02, 3.2, 0);bg.add(back);g.add(bg);
        drawBoard();
      }
      sign(g, 'drag', ...F.at(S.F, 8, -9.5), S.F.d.map(v => -v), 4.2, .55, 2.3);
      // walk floors (the strip lies up to some decimetres over the ground in hollows)
      strip.floors = [];for (let f = 0; f < S.len; f += 8) {const f1 = Math.min(S.len, f + 8), pts = [[f, -S.half], [f1, -S.half], [f1, S.half], [f, S.half]].map(([a, b]) => {const [qx, qs] = F.at(S.F, a, b), w = Wp(qx, qs);return {x: w.x, z: w.z};});
        strip.floors.push({name: 'drag strip', points: pts, ceilingHeight: 30, height: q => {const l = toLocal(q.x, q.z), r = F.fw(S.F, l.x, l.s);return stripSurface(r.f, q.x, q.z) + .045;}, surfaceKind: 'asphalt'});}
      strip.solids = [strip.treeSolid];
      if (ctx.lib && ctx.lib.mergeStatic) ctx.lib.mergeStatic(g, o => o === mesh || o.isInstancedMesh);
      scene.add(g);strip.g = g;
      if (ctx.onSolids) ctx.onSolids('fornebu-strip', strip.solids, true);if (ctx.onFloors) ctx.onFloors('fornebu-strip', strip.floors, true);
    }
    function dropStrip() {
      if (!strip.g) return;if (ctx.onSolids) ctx.onSolids('fornebu-strip', strip.solids, false);if (ctx.onFloors) ctx.onFloors('fornebu-strip', strip.floors, false);
      disposeGroup(strip.g);if (strip.boardTex) strip.boardTex.dispose();Object.assign(strip, {g: null, prof: null, tree: null, boardTex: null, boardCtx: null, solids: null, floors: null});
      hideGhost();
    }
    // The time board: the last run of each lane.
    const boardRows = [null, null];
    function drawBoard() {
      const x = strip.boardCtx;if (!x) return;
      x.fillStyle = '#05070a';x.fillRect(0, 0, 512, 256);x.fillStyle = '#ffd400';x.fillRect(0, 0, 512, 40);
      x.fillStyle = '#05070a';x.font = 'bold 26px system-ui, Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText('FORNEBU ¼ MILE', 256, 21);
      x.font = 'bold 15px Consolas, monospace';x.fillStyle = '#8fa3b8';x.textAlign = 'left';
      const cols = [10, 108, 178, 250, 345, 445];['LANE', 'RT', "60'", '1/8', '1/4', 'km/h'].forEach((h, i) => x.fillText(h, cols[i], 58));
      const win = F.winner(boardRows[0] && boardRows[0].res, boardRows[1] && boardRows[1].res);
      boardRows.forEach((r, lane) => {
        const y = 100 + lane * 70;x.fillStyle = win === lane ? '#2ecc40' : '#fff';x.font = 'bold 20px system-ui, Arial, sans-serif';x.fillText(`${lane ? 'RIGHT' : 'LEFT'}${win === lane ? ' WIN' : ''}`, cols[0], y);
        x.font = '14px system-ui, Arial, sans-serif';x.fillStyle = '#9fb3c8';x.fillText(r ? r.name.slice(0, 16) : '—', cols[0], y + 24);
        if (!r || !r.res) return;const q = r.res;x.font = 'bold 20px Consolas, monospace';
        x.fillStyle = q.foul ? '#ff3b30' : '#ffd400';x.fillText(q.rt === null ? '–' : (q.rt < 0 ? '-' : '') + Math.abs(q.rt).toFixed(3).replace(/^0/, ''), cols[1] - 4, y);
        x.fillStyle = '#fff';[q.et60, q.et8, q.et4].forEach((v, i) => x.fillText(Number.isFinite(v) ? v.toFixed(i === 0 ? 2 : 3) : '–', cols[2 + i], y));
        x.fillText(Number.isFinite(q.kmh) ? Math.round(q.kmh) : '–', cols[5], y);if (q.foul) {x.fillStyle = '#ff3b30';x.font = 'bold 14px system-ui, Arial';x.fillText('RED LIGHT', cols[1] - 4, y + 24);}
      });
      if (strip.boardTex) strip.boardTex.needsUpdate = true;
    }
    // Bulb colours: on and off (dim).
    const BULB = [0xfff0b0, 0xfff0b0, 0xffa000, 0xffa000, 0xffa000, 0x10ff50, 0xff1a10], col = new T.Color();
    const BIT = [F.B.PRE, F.B.STAGE, F.B.A1, F.B.A2, F.B.A3, F.B.GREEN, F.B.RED];
    function setTree(lane, mask) {
      const tr = strip.tree;if (!tr || tr.masks[lane] === mask) return;tr.masks[lane] = mask;
      for (let k = 0; k < 7; k++) {col.setHex(BULB[k]);if (!(mask & BIT[k])) col.multiplyScalar(.1);tr.bulbs.setColorAt(lane * 7 + k, col);}
      tr.bulbs.instanceColor.needsUpdate = true;
    }

    // ---------- Your run ----------
    let drag = null;// {lane, staged, since, green, run, rec, ghost, ghostObj, finished, v}
    let ghostObj = null;
    const ghostM = new T.MeshStandardMaterial({color: 0x8fe3ff, emissive: 0x1d6f9a, emissiveIntensity: .7, transparent: true, opacity: .38, depthWrite: false, roughness: .4});
    ghostM.userData.keep = true;
    function ghostMesh(rootObj) {
      rootObj.updateMatrixWorld(true);const inv = new T.Matrix4().copy(rootObj.matrixWorld).invert(), m = new T.Matrix4(), nm = new T.Matrix3(), v = new T.Vector3(), nn = new T.Vector3();
      let count = 0;const parts = [];
      rootObj.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position || !o.geometry.attributes.position.array.length) return;
        for (let p = o; p && p !== rootObj; p = p.parent) if (!p.visible) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];if (ms.every(x => x && x.transparent)) return;
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;parts.push([o, g]);count += g.attributes.position.count;
      });
      const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);let k = 0;
      for (const [o, g] of parts) {
        m.multiplyMatrices(inv, o.matrixWorld);nm.getNormalMatrix(m);const P = g.attributes.position, N = g.attributes.normal;
        for (let i = 0; i < P.count; i++, k++) {v.fromBufferAttribute(P, i).applyMatrix4(m);pos[k * 3] = v.x;pos[k * 3 + 1] = v.y;pos[k * 3 + 2] = v.z;if (N) {nn.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();nor[k * 3] = nn.x;nor[k * 3 + 1] = nn.y;nor[k * 3 + 2] = nn.z;}}
        if (g !== o.geometry) g.dispose();
      }
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(pos, 3));geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      const mesh = new T.Mesh(geo, ghostM);mesh.name = 'Drag ghost';mesh.renderOrder = 3;return mesh;
    }
    function hideGhost() {if (ghostObj) {scene.remove(ghostObj);ghostObj.geometry.dispose();ghostObj = null;}}
    let ghosts = null;
    const ghostStore = () => {if (!ghosts) {try {ghosts = JSON.parse(store.getItem(F.GHOST_KEY) || '{}') || {};} catch {ghosts = {};}}return ghosts;};
    // Where a vehicle is on the strip: f of its front, w of its middle.
    function onStrip(v) {
      const L = toLocal(v.x, v.z), fwd = toLocal(v.x - Math.sin(v.yaw), v.z - Math.cos(v.yaw)), hx = fwd.x - L.x, hs = fwd.s - L.s, q = F.fw(S.F, L.x, L.s);
      const along = hx * S.F.d[0] + hs * S.F.d[1];
      return {f: q.f + along * (v.length || 4.2) / 2, w: q.w, along, L, hx, hs};
    }
    const canDrive = v => v && !v.aircraft && !v.site && v.kind !== 'excavator' && v.kind !== 'kayak' && !v.job;
    const inStaging = q => q.f > S.start - 45 && q.f < S.start + 2 && Math.abs(q.w) < S.half + .5;
    function oppState() {
      if (!drag) return null;
      for (const r of ctx.lobby()) {
        const fd = r.st && r.st.fd;if (!Array.isArray(fd) || !(fd[1] & 1) || fd[0] !== 1 - drag.lane) continue;
        return {r, armed: true, pre: !!(fd[1] & 2), staged: !!(fd[1] & 4), moved: fd[1] & 8 ? 1 : null, since: +fd[2] || 0, green: +fd[3] || null,
          res: fd[5] ? {rt: fd[4] / 1000, et60: fd[8] / 1000, et8: fd[9] / 1000, et4: fd[5] / 1000, kmh: fd[6] / 10, foul: !!fd[7]} : (fd[7] ? {rt: fd[4] / 1000, foul: true, et4: null} : null)};
      }
      return null;
    }
    function arm(v, q) {
      drag = {lane: F.laneOf(q.w), staged: false, pre: false, since: 0, green: null, locked: false, run: null, rec: [], recT: 0, v, finished: 0, giveUp: 0, oppSeen: false};
      boardRows[drag.lane] = null;audio.sfx('beep', {gain: .5});
      ctx.notice(`🚦 ${drag.lane ? 'Right' : 'Left'} lane. Roll forward slowly to the line: the top bulbs light (pre-stage, stage). Then watch the tree: go on green. Hold △ to leave.`, 6);
    }
    function disarm(why) {if (!drag) return;if (why) ctx.notice(why, 3);drag = null;hideGhost();hud.hidden = true;}
    function finishDrag(res) {
      const v = drag.v, opp = oppState(), oppRes = opp && opp.res;
      boardRows[drag.lane] = {res, name: ctx.myName ? ctx.myName() : 'You'};if (opp) boardRows[1 - drag.lane] = {res: oppRes, name: String(opp.r.name || 'Player')};
      const won = opp && F.winner(drag.lane ? oppRes : res, drag.lane ? res : oppRes) === (drag.lane ? 1 : 0);
      saved.drag.runs++;let line = `🚦 ¼ mile ${F.fmt(res.et4)} s · ${Math.round(res.kmh)} km/h · reaction ${res.rt === null ? '–' : res.rt.toFixed(3)}`;
      if (res.foul) line += ' · RED LIGHT (no time)';
      else {
        const ms = Math.round(res.et4 * 1000), old = saved.drag.et;
        if (!old || ms < old) {saved.drag = {...saved.drag, et: ms, rt: Math.round((res.rt || 0) * 1000), kmh: Math.round(res.kmh), veh: String(v.name || v.kind).slice(0, 40)};line += old ? ` · new best (−${((old - ms) / 1000).toFixed(3)})` : ' · your first time';
          const G = ghostStore();G.drag = F.packGhost(drag.rec);try {store.setItem(F.GHOST_KEY, JSON.stringify(G));} catch {}}
        else line += ` · best ${(old / 1000).toFixed(3)}`;
        ctx.earn(F.payDrag(res, old, won), won ? 'drag race won' : 'quarter mile');if (ctx.markBadge) ctx.markBadge('drag-strip');
      }
      if (opp && won) line += ` · you beat ${opp.r.name}`;
      persist();result(1, Math.round(res.et4 * 1000));drawBoard();ctx.notice(line, 9);showBig(res.foul ? 'RED LIGHT' : `${res.et4.toFixed(3)} s`, 3, res.foul ? '#ff3b30' : '#fff');
      drag.finished = clock();
    }
    function dragTick(dt, p) {
      const v = drag.v;
      if (p.mode !== 'vehicle' || p.vehicle !== v) {disarm('Drag strip: you left the vehicle.');return;}
      const q = onStrip(v), t = clock(), opp = oppState(), st = F.stage(q.f - S.start);
      if (!drag.run || drag.run.moved === null) {if (!drag.staged) drag.lane = F.laneOf(q.w);}
      if (!drag.locked) {
        if (!inStaging(q) && q.f < S.start) {disarm('Drag strip: you drove out of the lanes.');return;}
        drag.pre = st.pre;const staged = st.stage && Math.abs(v.speed) < .3;
        if (staged && !drag.staged) {drag.since = Math.round(t * 100) / 100;audio.sfx('beep', {gain: .35});}
        drag.staged = staged;if (!staged) drag.green = null;
        if (staged) {
          const g = F.schedule({armed: true, staged: true, since: drag.since}, opp);drag.green = g;
          if (g !== null && t >= g - 3 * F.AMBER - .05) {drag.locked = true;drag.run = new F.DragRun(g);drag.oppSeen = !!opp;
            if (!opp) {const G = ghostStore().drag;drag.ghost = G ? F.unpackGhost(G) : null;if (drag.ghost && v.group) {hideGhost();ghostObj = ghostMesh(v.group);ghostObj.visible = false;scene.add(ghostObj);}}}
        }
      }
      // The run's clock: the lobby clock up to green, then the game's own time (a PC under 20 fps runs the game slower than the
      // wall clock, and its times would be slower than the car really is).
      let tr = t;if (drag.locked && drag.green !== null && t >= drag.green) {drag.gt = drag.gt === undefined ? t - drag.green : drag.gt + dt;tr = drag.green + drag.gt;}
      if (drag.locked && !drag.finished) {
        const ev = drag.run.update(tr, q.f - S.start);
        for (const e of ev) {if (e === 'go' && drag.run.foul) {audio.sfx('hit', {gain: .3});showBig('RED LIGHT', 1.5, '#ff3b30');} if (e === '60' || e === '8') audio.sfx('beep', {gain: .4});if (e === 'done') finishDrag(drag.run.result());}
        if (t >= drag.green) {while (drag.recT <= tr - drag.green + 1e-6) {drag.rec.push(Math.max(0, q.f - S.start));drag.recT += F.GSTEP;}}
        if (!drag.finished && t - drag.green > 60) disarm('Drag strip: the run took too long.');
        if (drag && !drag.finished && q.f > S.start + 2 && Math.abs(q.w) > S.half + 6) {const r = drag.run.result();disarm(r.foul ? 'Red light, and off the strip.' : 'Drag strip: you left the strip.');return;}
      }
      // The ghost of your best in the other lane.
      if (drag && ghostObj && drag.ghost && drag.green !== null) {
        const d = F.ghostD(drag.ghost, tr - drag.green), lw = S.lanes[1 - drag.lane], f = S.start + d - (v.length || 4.2) / 2, [x, s] = F.at(S.F, f, lw), w = Wp(x, s);
        ghostObj.position.set(w.x, stripSurface(f, w.x, w.z), w.z);ghostObj.rotation.set(0, yawAlong(S.F.d), 0);ghostObj.visible = t >= drag.green - 3 && f < S.len - 3;
      }
      if (drag && drag.finished && (t - drag.finished > 25 || q.f < S.start - 5)) {disarm();}
      if (!drag) return;
      // HUD
      const L = drag.lane ? 'right lane' : 'left lane', dot = on => on ? '<span style="color:#ffe680">●</span>' : '<span style="opacity:.35">○</span>';
      const rolling = drag.locked && drag.run.moved !== null;let h = `🚦 Drag strip · ${L}` + (rolling ? '' : ` · pre-stage ${dot(drag.pre)} stage ${dot(drag.staged || (drag.locked && drag.run.moved === null))}`);
      if (opp) h += ` · ${esc(opp.r.name)}: ${opp.staged ? 'staged' : opp.pre ? 'pre-staged' : 'rolling in'}`;else if (drag.ghost && drag.locked) h += ' · 👻 your best';
      if (!drag.locked && !drag.staged) h += st.out ? ' · <b>too far: back up a little</b>' : ' · roll forward to the line';
      else if (drag.locked && drag.run.moved !== null && !drag.finished) h += ` · <b>${drag.run.elapsed(tr).toFixed(2)} s</b> · ${Math.round(Math.abs(v.speed) * 3.6)} km/h`;
      else if (drag.finished) {const r = drag.run.result();h += ` · ${r.foul ? '<b style="color:#ff6b60">red light</b>' : `<b>${F.fmt(r.et4)} s</b>`} · RT ${r.rt === null ? '–' : r.rt.toFixed(3)} · 60' ${F.fmt(r.et60, 2)} · ⅛ ${F.fmt(r.et8)} · ${Math.round(r.kmh)} km/h`;}
      else if (opp && !opp.staged) h += ' · waiting for the other lane';
      hud.innerHTML = h;hud.hidden = false;
    }
    // The tree's two lanes: you and the player in the other lane (also for anyone watching).
    function treeTick() {
      if (!strip.tree) return;const t = clock(), lanes = [null, null];
      for (const r of ctx.lobby()) {const fd = r.st && r.st.fd;if (Array.isArray(fd) && fd[1] & 1 && (fd[0] === 0 || fd[0] === 1)) lanes[fd[0]] = {pre: !!(fd[1] & 2), stage: !!(fd[1] & 4), moved: fd[1] & 8 ? (+fd[10] || t) : null, foul: !!fd[7], green: +fd[3] || null};}
      if (drag) {const run = drag.run;lanes[drag.lane] = {pre: drag.pre, stage: drag.staged || (drag.locked && run && run.moved === null), moved: run ? run.moved : null, foul: !!(run && run.foul), green: drag.green};}
      const green = (drag && drag.green) || (lanes[0] && lanes[0].green) || (lanes[1] && lanes[1].green) || null;
      for (let k = 0; k < 2; k++) setTree(k, lanes[k] ? F.bulbs(t, lanes[k].green || green, lanes[k]) : 0);
    }

    // ================= The drift school =================
    const school = {g: null, cones: null, zones: null};
    let lesson = null;// {L, i, judge, count, v, flash, flashT}
    function buildSchool() {
      const g = new T.Group();g.name = 'Fornebu drift school';
      const list = F.LESSONS.filter(L => !L.exam).flatMap(L => L.cones);school.cones = coneSet(list, g);
      const poles = F.LESSONS.flatMap(L => L.poles || []);if (poles.length) poleSet(poles, g, 2.2);
      const C = F.SCHOOL.centre;
      F.LESSONS.forEach((L, i) => {
        let at;if (L.exam) at = F.SCHOOL.exam;else {const z = L.zones[0], dx = C[0] - z.c[0], ds = C[1] - z.c[1], d = Math.hypot(dx, ds) || 1;at = [z.c[0] + dx / d * (z.r1 + 2.5), z.c[1] + ds / d * (z.r1 + 2.5)];}
        L.signAt = at;const face = [C[0] - at[0], C[1] - at[1]], fl = Math.hypot(face[0], face[1]) || 1;sign(g, L.id, at[0], at[1], L.exam ? [0, -1] : [face[0] / fl, face[1] / fl], 3.6, .45, 1.6);
      });
      sign(g, 'school', F.SCHOOL.sign[0] - 8, F.SCHOOL.sign[1] + 6, [0, -1], 4.4, .55, 2.6);
      if (ctx.lib && ctx.lib.mergeStatic) ctx.lib.mergeStatic(g, o => o.isInstancedMesh);
      scene.add(g);school.g = g;
    }
    function dropSchool() {if (!school.g) return;endLesson();disposeGroup(school.g);school.g = null;school.cones = null;}
    function zoneOverlay(L) {
      const g = new T.Group();g.name = 'lesson zones';const m = M({color: 0x34d1ff, transparent: true, opacity: .28, depthWrite: false, side: T.DoubleSide}, 'basic'), mc = M({color: 0xffd400, transparent: true, opacity: .5, depthWrite: false, side: T.DoubleSide}, 'basic');
      m.polygonOffset = mc.polygonOffset = true;m.polygonOffsetFactor = mc.polygonOffsetFactor = -4;
      const disc = (c, r0, r1, mat) => {
        const n = 56, pos = [], idx = [];
        for (let i = 0; i <= n; i++) {const a = i / n * Math.PI * 2;for (const r of [r0, r1]) {const x = c[0] + Math.cos(a) * r, s = c[1] + Math.sin(a) * r, p = Wp(x, s);pos.push(p.x, ground(x, s) + .14, p.z);}}
        for (let i = 0; i < n; i++) {const a = i * 2;idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);}
        const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));geo.setIndex(idx);const me = new T.Mesh(geo, mat);me.renderOrder = 2;g.add(me);
      };
      for (const z of L.zones) {disc(z.c, z.r1 - .5, z.r1, m);disc(z.c, Math.max(.4, z.r0 - .4), z.r0, m);}
      for (const c of L.clips) disc(c.p, c.r - .35, c.r, mc);
      scene.add(g);return g;
    }
    function startLesson(L, i, v) {
      endLesson();lesson = {L, i, judge: new F.DriftJudge(L), count: 3, v, last: '', lastT: 0, overlay: zoneOverlay(L)};
      if (school.cones) for (let k = 0; k < school.cones.base.length; k++) school.cones.place(k);
      audio.sfx('beep', {gain: .6});ctx.notice(`🌀 ${L.name}: ${L.how}`, 7);
    }
    function endLesson(why) {if (!lesson) return;if (lesson.overlay) disposeGroup(lesson.overlay);lesson = null;hud.hidden = true;if (why) ctx.notice(why, 3);}
    const coneIndexOf = (L, i) => {// the cone's index in the school's cone set
      if (!L.exam) {let k = 0;for (const X of F.LESSONS) {if (X === L) return k + i;k += X.cones.length;}}
      return i;
    };
    function lessonTick(dt, p) {
      const Ls = lesson, v = Ls.v;
      if (p.mode !== 'vehicle' || p.vehicle !== v) {endLesson('Drift school: you left the car.');return;}
      if (Ls.count > 0) {const n = Math.ceil(Ls.count);Ls.count -= dt;const m = Math.ceil(Ls.count);if (m !== n && m > 0) audio.sfx('beep', {gain: .5});if (Ls.count <= 0) {audio.sfx('beep', {gain: 1});showBig('GO!', .8);} else showBig(String(m), .3);}
      else {
        const L = toLocal(v.x, v.z), fwd = toLocal(v.x - Math.sin(v.yaw), v.z - Math.cos(v.yaw));
        const ev = Ls.judge.update(dt, {x: L.x, s: L.s, slip: v.slip || 0, speed: v.speed, airborne: v.airborne, hx: fwd.x - L.x, hs: fwd.s - L.s, hl: (v.length || 4.2) / 2, hw: (v.width || 1.8) / 2});
        for (const e of ev) {
          if (e.k === 'clip') {Ls.last = `+${e.pts} clip!`;Ls.lastT = 1.5;audio.sfx('beep', {gain: .45});}
          else if (e.k === 'trans') {Ls.last = `+${e.pts} transition`;Ls.lastT = 1.5;}
          else if (e.k === 'cone') {Ls.last = '−100 cone';Ls.lastT = 1.5;audio.sfx('hit', {gain: .3});if (school.cones) {const k = coneIndexOf(Ls.L, e.i), b = school.cones.base[k], dx = b.x - v.x, dz = b.z - v.z, d = Math.hypot(dx, dz) || 1;school.cones.place(k, {x: dx / d, z: dz / d});}}
          else if (e.k === 'done') {finishLesson();return;}
        }
      }
      Ls.lastT -= dt;const J = Ls.judge, L = Ls.L, best = saved.drift[L.id] || 0, m = F.medal(L, J.score);
      hud.innerHTML = `🌀 ${L.name} · <b>${Math.round(J.score)}</b> points · ${Math.ceil(J.left)} s left` + (m ? ` · ${m === 'gold' ? '🥇' : m === 'silver' ? '🥈' : '🥉'}` : ` · bronze ${L.medal[0]}`) +
        (best ? ` · best ${best}` : '') + (Ls.lastT > 0 ? ` · <span style="color:${Ls.last[0] === '−' ? '#ff7070' : '#7CFC8A'}">${Ls.last}</span>` : '') +
        (L.exam ? `<div style="font-size:13px;opacity:.85">areas: ${J.areas.map((a, i) => `${i + 1}: ${a >= 250 ? '✔' : Math.round(a)}`).join(' · ')}</div>` : '');
      hud.hidden = false;
    }
    function finishLesson() {
      const {L, judge: J} = lesson, pts = Math.round(J.score), old = saved.drift[L.id] || 0, m = F.medal(L, pts);
      let line = `🌀 ${L.name}: ${pts} points`;line += m ? ` · ${m === 'gold' ? '🥇 gold' : m === 'silver' ? '🥈 silver' : '🥉 bronze'}` : ` · bronze is ${L.medal[0]}`;
      if (pts > old) {saved.drift[L.id] = pts;line += old ? ' · new best' : '';}
      if (L.exam) {if (F.passed(L, J)) {line += ' · PASSED: 🎓 your drift diploma!';if (!saved.dip) {saved.dip = 1;if (ctx.markBadge) ctx.markBadge('drift-diploma');}} else line += ' · not passed (silver and 250 points in every area)';}
      const pay = F.payLesson(L, pts, old);if (pay) ctx.earn(pay, L.exam ? 'drift exam' : 'drift lesson');
      persist();result(4, pts, F.LESSONS.indexOf(L));ctx.notice(line, 9);showBig(`${pts}`, 2.5);audio.sfx('register');endLesson();
    }

    // ================= The stunt ground =================
    const stunt = {g: null, cones: null, solids: null, floors: null};
    let gym = null;// {run, v, armed}
    const jump = new F.JumpMeter();let jumpShow = 0;
    function buildStunt() {
      const g = new T.Group();g.name = 'Fornebu stunt ground', stunt.solids = [];stunt.floors = [];
      const rampM = M({color: 0x8d9299, roughness: .85}), edgeM = M({color: 0xffc400, roughness: .6});
      for (const r of F.RAMPS) {
        const P = r.prof, [x0, s0] = F.at(r.F, P[0][0], 0);r.base = ground(x0, s0);
        const pts = [...P.map(([f, h]) => new T.Vector2(f, h)), new T.Vector2(P[P.length - 1][0], -1.6), new T.Vector2(P[0][0], -1.6)];
        // (no repeated point: drop the bottom corner when the profile already ends at 0 there)
        const shape = new T.Shape(pts.filter((q, i, a) => i === 0 || q.distanceTo(a[i - 1]) > 1e-6));
        const geo = new T.ExtrudeGeometry(shape, {depth: r.W, bevelEnabled: false});geo.translate(0, 0, -r.W / 2);
        const o = new T.Group(), [ox, os] = F.at(r.F, 0, 0), wp = Wp(ox, os);o.position.set(wp.x, r.base, wp.z);o.rotation.y = rotY(r.F.d);
        const m = new T.Mesh(geo, rampM);m.castShadow = m.receiveShadow = true;o.add(m);
        const top = Math.max(...P.map(q => q[1]));
        for (const [f, h] of P) if (h === top) {const c = new T.Mesh(new T.CylinderGeometry(.06, .06, r.W, 8), edgeM);c.rotation.x = Math.PI / 2;c.position.set(f, h + .02, 0);o.add(c);}
        g.add(o);
        // walls along the high part and behind a kicker's lip; walk floors on every piece of the profile
        const wall = (f0, f1, w0, w1, top2) => stunt.solids.push({points: [[f0, w0], [f1, w0], [f1, w1], [f0, w1]].map(([a, b]) => {const [qx, qs] = F.at(r.F, a, b), q = Wp(qx, qs);return {x: q.x, z: q.z};}), minY: r.base - .5, maxY: r.base + top2, kind: 'ramp'});
        const hi = P.filter(q => q[1] >= .5);
        if (hi.length > 1) {const f0 = hi[0][0], f1 = hi[hi.length - 1][0];for (const w of [-r.W / 2 - .05, r.W / 2 - .05]) wall(f0, f1, w, w + .1, top - .2);}
        // (no wall behind a kicker's lip: the game's vehicles test the ground at the front circle, which is already past the lip
        // while the car is still on the ramp, so any wall there stopped a car at the lip)
        for (let i = 1; i < P.length; i++) {
          const a = P[i - 1], b = P[i], k = (b[1] - a[1]) / (b[0] - a[0]), pts2 = [[a[0], -r.W / 2], [b[0], -r.W / 2], [b[0], r.W / 2], [a[0], r.W / 2]].map(([ff, ww]) => {const [qx, qs] = F.at(r.F, ff, ww), q = Wp(qx, qs);return {x: q.x, z: q.z};});
          stunt.floors.push({name: r.id, points: pts2, ceilingHeight: 30, height: q => {const l = toLocal(q.x, q.z), rr = F.fw(r.F, l.x, l.s);return Math.max(terrain(q.x, q.z), r.base + a[1] + k * (rr.f - a[0]));}, surfaceKind: 'tile'});
        }
      }
      // the long jump's distance boards (every 10 m from the lip, on the right)
      for (let i = 0; i < 7; i++) {
        const f = (i + 1) * 10, [x, s] = F.at(F.JUMP.F, f, 8), p = Wp(x, s), y = ground(x, s), b = new T.Group();b.position.set(p.x, y, p.z);b.rotation.y = rotY(F.JUMP.F.d) - Math.PI / 2;
        const post = new T.Mesh(new T.BoxGeometry(.08, 1.3, .08), rampM);post.position.y = .65;b.add(post);const nb = numBoard(i);nb.position.set(0, 1.35, .05);b.add(nb);g.add(b);
      }
      // the gymkhana: cones, the stop box's frame, signs
      stunt.cones = coneSet(F.GYM.cones.map(([f, w]) => F.at(F.GYM.F, f, w)), g);
      {const B = F.GYM.box, bar = (f0, w0, f1, w1) => {const a = F.at(F.GYM.F, f0, w0), b = F.at(F.GYM.F, f1, w1), pa = Wp(...a), pb = Wp(...b), L = Math.hypot(pb.x - pa.x, pb.z - pa.z);
        const m = new T.Mesh(new T.BoxGeometry(L, .1, .15), edgeM);m.position.set((pa.x + pb.x) / 2, Math.max(ground(...a), ground(...b)) + .05, (pa.z + pb.z) / 2);m.rotation.y = Math.atan2(-(pb.z - pa.z), pb.x - pa.x);g.add(m);};
        bar(B.f0, B.w0, B.f0, B.w1);bar(B.f1, B.w0, B.f1, B.w1);bar(B.f0, B.w0, B.f1, B.w0);bar(B.f0, B.w1, B.f1, B.w1);}
      sign(g, 'gym', ...F.at(F.GYM.F, F.GYM.start.f - 4, 8), F.GYM.F.d.map(v => -v), 3.8, .48, 1.8);
      sign(g, 'stunt', ...F.at(F.JUMP.F, -F.JUMP.approach + 12, -8), F.JUMP.F.d.map(v => -v), 4.2, .55, 2.4);
      if (ctx.lib && ctx.lib.mergeStatic) ctx.lib.mergeStatic(g, o => o.isInstancedMesh);
      scene.add(g);stunt.g = g;
      if (ctx.onSolids) ctx.onSolids('fornebu-stunt', stunt.solids, true);if (ctx.onFloors) ctx.onFloors('fornebu-stunt', stunt.floors, true);
    }
    function dropStunt() {
      if (!stunt.g) return;gym = null;if (ctx.onSolids) ctx.onSolids('fornebu-stunt', stunt.solids, false);if (ctx.onFloors) ctx.onFloors('fornebu-stunt', stunt.floors, false);
      disposeGroup(stunt.g);Object.assign(stunt, {g: null, cones: null, solids: null, floors: null});
    }
    function gymTick(dt, p) {
      const v = gym.v;if (p.mode !== 'vehicle' || p.vehicle !== v) {gym = null;hud.hidden = true;ctx.notice('Gymkhana: you left the vehicle.', 3);return;}
      const L = toLocal(v.x, v.z), fwd = toLocal(v.x - Math.sin(v.yaw), v.z - Math.cos(v.yaw));
      const ev = gym.run.update(dt, {x: L.x, s: L.s, speed: v.speed, hx: fwd.x - L.x, hs: fwd.s - L.s, hl: (v.length || 4.2) / 2, hw: (v.width || 1.8) / 2});
      for (const e of ev) {
        if (e === 'go') {audio.sfx('beep', {gain: .8});showBig('GO!', .7);}
        if (e === 'cone') {audio.sfx('hit', {gain: .3});gym.last = '+2 s cone';gym.lastT = 1.5;
          if (stunt.cones) for (const k of gym.run.hits) if (!stunt.cones.down.has(k)) {stunt.cones.down.add(k);const b = stunt.cones.base[k], dx = b.x - v.x, dz = b.z - v.z, d = Math.hypot(dx, dz) || 1;stunt.cones.place(k, {x: dx / d, z: dz / d});}}
        if (e === 'miss') {gym.last = '+5 s wrong side';gym.lastT = 1.5;audio.sfx('hit', {gain: .2});}
        if (e === 'turn') audio.sfx('beep', {gain: .4});
        if (e === 'done') {
          const sec = gym.run.time, cs = Math.round(sec * 100), old = saved.gym.best, m = F.gymMedal(sec);saved.gym.runs++;
          let line = `🔺 Gymkhana: ${sec.toFixed(2)} s${gym.run.pen ? ` (${gym.run.pen} s penalties)` : ''}`;line += m ? ` · ${m === 'gold' ? '🥇 gold' : m === 'silver' ? '🥈 silver' : '🥉 bronze'}` : ` · bronze is ${F.GYM.par.bronze} s`;
          if (!old || cs < old) {saved.gym.best = cs;line += old ? ' · new best' : ' · your first time';}
          ctx.earn(F.payGym(sec, old), 'gymkhana');persist();result(3, cs);ctx.notice(line, 8);showBig(`${sec.toFixed(2)} s`, 2.5);audio.sfx('register');gym = null;hud.hidden = true;return;
        }
      }
      if (gym.run.started && gym.run.t > 150) {gym = null;hud.hidden = true;ctx.notice('Gymkhana: too long, try again.', 3);return;}
      gym.lastT = (gym.lastT || 0) - dt;const best = saved.gym.best;
      hud.innerHTML = `🔺 Gymkhana · ${gym.run.started ? `<b>${gym.run.time.toFixed(2)} s</b>` : 'through the gate'} · ${gym.run.back ? 'stop in the yellow box' : `slalom ${Math.min(gym.run.next + 1, F.GYM.slalom.length)} / ${F.GYM.slalom.length}, then the far cone`}` +
        (best ? ` · best ${(best / 100).toFixed(2)}` : '') + (gym.lastT > 0 ? ` · <span style="color:#ff7070">${gym.last}</span>` : '');
      hud.hidden = false;
    }
    function jumpTick(p) {
      if (p.mode !== 'vehicle' || !canDrive(p.vehicle)) return;
      const v = p.vehicle, L = toLocal(v.x, v.z), r = jump.update(clock(), {x: L.x, s: L.s}, !!v.airborne, Math.abs(v.speed));
      if (!r || r.dist < 3) return;
      const cm = Math.round(r.dist * 100), old = saved.jump.best;saved.jump.n++;let line = `🦘 Long jump: ${r.dist.toFixed(1)} m`;
      if (cm > old) {saved.jump.best = cm;line += old ? ` · new best (+${((cm - old) / 100).toFixed(1)} m)` : ' · your first';} else line += ` · best ${(old / 100).toFixed(1)} m`;
      const pay = F.payJump(r.dist, old);if (pay) ctx.earn(pay, 'long jump');if (r.dist >= 30 && ctx.markBadge) ctx.markBadge('long-jump');
      persist();result(2, cm);ctx.notice(line, 6);showBig(`${r.dist.toFixed(1)} m`, 2.5);jumpShow = 2.5;
    }

    // ================= Shared: results for others, prompts, input =================
    let resSeq = 0, lastRes = null;
    function result(kind, value, idx = 0) {resSeq++;lastRes = [resSeq, kind, value, idx];}
    const seen = new Map();
    function othersResults(camPos) {
      const c = Wp(...F.SCHOOL.centre);if (Math.hypot(camPos.x - c.x, camPos.z - c.z) > 900) return;
      for (const r of ctx.lobby()) {
        const fr = r.st && r.st.fr;if (!Array.isArray(fr)) continue;const k = seen.get(r.id);seen.set(r.id, fr[0]);if (k === undefined || k === fr[0]) continue;
        const name = String(r.name || 'Player').slice(0, 24), v = +fr[2] || 0;
        const text = fr[1] === 1 ? `${name}: ¼ mile in ${(v / 1000).toFixed(3)} s` : fr[1] === 2 ? `${name}: long jump ${(v / 100).toFixed(1)} m` : fr[1] === 3 ? `${name}: gymkhana ${(v / 100).toFixed(2)} s` : fr[1] === 4 ? `${name}: ${(F.LESSONS[fr[3]] || {name: 'drift lesson'}).name} ${v} points` : '';
        if (text) ctx.notice(`🏁 ${text}`, 4);
      }
    }
    const lobbyLine = i => {const L = F.lobbyBest(ctx.lobby())[i];if (!L) return '';const v = L.v;return ` · lobby best ${i === 0 ? (v / 1000).toFixed(3) + ' s' : i === 1 ? (v / 100).toFixed(1) + ' m' : i === 2 ? (v / 100).toFixed(2) + ' s' : v} (${L.name})`;};
    function near(v, x, s, r) {const L = toLocal(v.x, v.z);return Math.hypot(L.x - x, L.s - s) < r;}
    function startable(v) {
      if (drag || lesson || gym || !canDrive(v) || Math.abs(v.speed) > 3) return null;
      if (strip.g) {const q = onStrip(v);if (inStaging(q)) return {k: 'drag'};}
      if (school.g) for (const [i, L] of F.LESSONS.entries()) if (L.signAt && near(v, L.signAt[0], L.signAt[1], 11)) return {k: 'lesson', L, i};
      if (stunt.g) {const [x, s] = F.at(F.GYM.F, F.GYM.start.f, F.GYM.start.w);if (near(v, x, s, 9)) return {k: 'gym'};}
      return null;
    }
    function vehiclePrompt(v) {
      const a = startable(v);if (!a) return null;
      if (a.k === 'drag') return `△ Drag strip: take a lane (¼ mile${saved.drag.et ? `, your best ${(saved.drag.et / 1000).toFixed(3)} s` : ''}${lobbyLine(0)})`;
      if (a.k === 'lesson') {const car = typeof v.slip === 'number';const b = saved.drift[a.L.id];return car ? `△ ${a.L.exam ? 'Drift school: the final exam' : `Drift lesson ${a.i + 1}: ${a.L.name}`} (${a.L.time} s${b ? `, your best ${b}` : ''}${lobbyLine(a.L.exam ? 3 : 4 + a.i)})` : 'Drift school: lessons need a car (two wheels do not slide here)';}
      if (a.k === 'gym') return `△ Gymkhana: slalom, round the far cone, stop in the box${saved.gym.best ? ` (your best ${(saved.gym.best / 100).toFixed(2)} s)` : ''}${lobbyLine(2)}`;
      return null;
    }
    let giveUp = 0;
    function vehicleInput(v, input, dt) {
      const busy = drag || lesson || gym;
      if (!busy) {
        if (input.pressed.has('triangle')) {
          const a = startable(v);if (!a) return;
          if (a.k === 'drag') {input.pressed.delete('triangle');arm(v, onStrip(v));}
          else if (a.k === 'lesson' && typeof v.slip === 'number') {input.pressed.delete('triangle');startLesson(a.L, a.i, v);}
          else if (a.k === 'gym') {input.pressed.delete('triangle');gym = {run: new F.GymRun(), v};if (stunt.cones) {stunt.cones.down.clear();for (let k = 0; k < stunt.cones.base.length; k++) stunt.cones.place(k);}ctx.notice('🔺 Gymkhana: through the gate, the first cone on its right, then the others on alternate sides, round the far cone, back on the left and stop in the yellow box. 2 s a cone, 5 s a wrong side.', 7);audio.sfx('beep', {gain: .6});}
        }
        return;
      }
      if (input.held.triangle) {giveUp += dt;if (giveUp > 1) {giveUp = 0;if (drag) disarm('🚦 You left the lanes.');if (lesson) endLesson('🌀 You stopped the lesson.');if (gym) {gym = null;hud.hidden = true;ctx.notice('🔺 You stopped the gymkhana.', 3);}}} else giveUp = 0;
      input.pressed.delete('triangle');
    }

    // ================= Building near, the frame tick =================
    const segDist = (px, pz) => {const a = Wp(...F.at(S.F, 0, 0)), b = Wp(...F.at(S.F, S.len, 0)), dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz)));return Math.hypot(px - a.x - k * dx, pz - a.z - k * dz);};
    const schoolW = Wp(...F.SCHOOL.centre), stuntW = Wp(-8960, 4090);
    let check = 0;
    function tick(dt, camera) {
      const cp = camera.position;
      if ((check -= dt) <= 0) {
        check = .7;
        const ds = segDist(cp.x, cp.z), dc = Math.hypot(cp.x - schoolW.x, cp.z - schoolW.z), dt2 = Math.hypot(cp.x - stuntW.x, cp.z - stuntW.z);
        if (!strip.g && ds < 420) buildStrip();else if (strip.g && ds > 600 && !drag) dropStrip();
        if (!school.g && dc < 420) buildSchool();else if (school.g && dc > 600 && !lesson) dropSchool();
        if (!stunt.g && dt2 < 420) buildStunt();else if (stunt.g && dt2 > 600 && !gym) dropStunt();
        if (atlas && !strip.g && !school.g && !stunt.g) {atlas.userData.mat.dispose();atlas.dispose();atlas = null;}
        othersResults(cp);
      }
      const p = ctx.player();
      if (drag) dragTick(dt, p);if (lesson) lessonTick(dt, p);if (gym) gymTick(dt, p);if (stunt.g) jumpTick(p);
      if (strip.g) treeTick();
      if (bigT > 0) {bigT -= dt;if (bigT <= 0) big.hidden = true;}
      if (!drag && !lesson && !gym && !hud.hidden) hud.hidden = true;
    }
    // ---------- The ground for vehicles ----------
    function groundAt(x, z) {
      if (!strip.g && !stunt.g) return null;
      const L = toLocal(x, z);
      if (strip.g) {const q = F.fw(S.F, L.x, L.s);if (q.f >= 0 && q.f <= S.len && Math.abs(q.w) <= S.half) return stripSurface(q.f, x, z) + .045;}
      if (stunt.g) {const r = F.rampAt(L.x, L.s);if (r && r.ramp.base !== undefined) return Math.max(terrain(x, z), r.ramp.base + r.h);}
      return null;
    }
    // ---------- Map and lobby ----------
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.fornebu-legend')) return;
      const s = document.createElement('span');s.className = 'fornebu-legend';s.innerHTML = '<i class="lg" style="background:#e8590c"></i>Fornebu: 🚦 drag strip, 🌀 drift school, 🦘 stunt ground (drive there, stop, △)';box.insertBefore(s, box.querySelector('small'));
    }
    function poi() {
      legend();const [sx, ss] = F.at(S.F, S.start, 0), [jx, js] = F.at(F.JUMP.F, 0, 0);
      return [{x: sx, s: ss, color: '#e8590c', label: `Fornebu drag strip (¼ mile on the old runway${saved.drag.et ? `, best ${(saved.drag.et / 1000).toFixed(3)} s` : ''})`, glyph: '🚦'},
        {x: F.SCHOOL.centre[0], s: F.SCHOOL.centre[1], color: '#e8590c', label: `Fornebu drift school (4 lessons + exam${saved.dip ? ', 🎓 diploma' : ''})`, glyph: '🌀'},
        {x: jx, s: js, color: '#e8590c', label: `Fornebu stunt ground (long jump${saved.jump.best ? ` best ${(saved.jump.best / 100).toFixed(1)} m` : ''}, gymkhana)`, glyph: '🦘'}];
    }
    function localState() {
      const out = {}, fz = F.netBest(saved);if (fz.some(Boolean)) out.fz = fz;
      if (drag) {
        const run = drag.run, r = run ? run.result() : null, moved = run && run.moved !== null;
        out.fd = [drag.lane, 1 | (drag.pre ? 2 : 0) | (drag.staged || (drag.locked && !moved) ? 4 : 0) | (moved ? 8 : 0), drag.since, drag.green || 0,
          r && r.rt !== null ? Math.round(r.rt * 1000) : 0, r && r.et4 ? Math.round(r.et4 * 1000) : 0, r && r.kmh ? Math.round(r.kmh * 10) : 0, r && r.foul ? 1 : 0,
          r && r.et60 ? Math.round(r.et60 * 1000) : 0, r && r.et8 ? Math.round(r.et8 * 1000) : 0, moved ? Math.round(run.moved * 100) / 100 : 0];
      }
      if (lastRes) out.fr = lastRes;
      return Object.keys(out).length ? out : null;
    }
    // The other lane's result on the board as it comes in.
    function lateBoard() {
      if (!strip.g || !drag || !drag.finished) return;const o = oppState();if (!o || !o.res) return;const row = boardRows[1 - drag.lane];
      if (!row || !row.res || row.res.et4 !== o.res.et4 || row.res.foul !== o.res.foul) {boardRows[1 - drag.lane] = {res: o.res, name: String(o.r.name || 'Player')};drawBoard();}
    }
    const tick2 = (dt, camera) => {tick(dt, camera);lateBoard();};
    return {groundAt, poi, vehiclePrompt, vehicleInput, tick: tick2, localState, keepClear: F.keepClear, get saved() {return saved;},
      get drag() {return drag;}, get lesson() {return lesson;}, get gym() {return gym;},
      test: {strip, school, stunt, build: () => {buildStrip();buildSchool();buildStunt();}, profAt, onStrip, setTree, boardRows, drawBoard, arm: v => arm(v, onStrip(v)),
        startLesson: (i, v) => startLesson(F.LESSONS[i], i, v), startGym: v => {gym = {run: new F.GymRun(), v};}, jump, clock, showBig}};
  }
  return {create};
});

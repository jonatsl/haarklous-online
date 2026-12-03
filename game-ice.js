/* Ice skating and ice hockey (issue #227) at the real places in sports-data.js (tools/make-sports.py, OpenStreetMap): made-ice
 * rinks and bandy pitches (Spikersuppa, Frogner stadion, Voldsløkka, Tøyen, Storo, Jar, Gressbanen, Bergbanen, Stabekkbanen) and
 * frozen ponds and dams (Frognerdammen, Smestaddammen, Holmendammen, Trollvann, Nydalsdammen …: a cleared oval with snow banks).
 * The rules (when there is ice, the skater, the puck, the goalie, the scores) are pure in ice-rules.js; this is the game round them.
 * - A site is built when you come within 550 m (its ice, boards, goals, the hut that lends skates, the sign) and freed beyond 850 m.
 *   The sign says open / closed and why (IceRules.status with the real weather: o.weather() -> {temp}, the snow lying, ?ice=1).
 * - Mode 'skate' (game-main sets player.mode in onStart; ride(dt, input, camera) -> {x, y, z, yaw} | {done, at}).
 * - Hockey on the three rinks with goals (Frogner stadion, Voldsløkka, Jar): □ takes a stick and puts you on the rink. Free play is
 *   shared with the lobby: everybody with a stick on the same rink plays one puck (st.hk = {r rink, m match, g goals scored [team 0,
 *   team 1], p the newest touch [t0 s, a, b, y, va, vb, vy]}; the newest touch wins; teams by lobby slot (even / odd), first to 3
 *   with two or more players); the AI goalies are simulated the same on every computer. □ on the rink starts a shoot-out
 *   (5 pucks against the goalie, your own, not shared).
 * - Others see you skate: st.ice (IceRules.netPose), poseRemote(av, st, g, dt, key) / drop(key) for game-multiplayer's afterPose.
 * Browser only: GameIce.create(o) -> {update(camera, dt, light), prompt(player), ride, poseOwn(av), netState(), poseRemote, drop,
 *   end, poi, sites, test}.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameIce = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const BUILD = 550, FREE = 850;

  function create(o) {
    const {T, lib, world, nightLights} = o, W = typeof window === 'undefined' ? globalThis : window, I = W.IceRules, SP = W.SPORTS;
    if (!I || !SP) return null;
    const audio = o.audio || {sfx() {}}, store = o.store || null;
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const root = world.geoNear;// the local frame (x, y, s)
    let force = typeof location !== 'undefined' && /[?&]ice=1\b/.test(location.search);
    let save = I.readSave(store);
    const persist = () => {try {if (store) store.setItem(I.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};

    // ---------------- Materials and shared shapes ----------------
    const canvasTex = (w, h, draw) => {if (typeof document === 'undefined') return null;const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;};
    const scratch = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#e9f2f7';g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {g.strokeStyle = `rgba(255,255,255,${.25 + Math.random() * .45})`;g.lineWidth = .6 + Math.random() * 1.2;g.beginPath();const x = Math.random() * w, y = Math.random() * h, r = 40 + Math.random() * 260, a = Math.random() * 6.3;g.arc(x, y, r, a, a + .2 + Math.random() * .6);g.stroke();}
      for (let i = 0; i < 90; i++) {g.strokeStyle = 'rgba(150,175,190,.18)';g.lineWidth = .5;g.beginPath();const x = Math.random() * w, y = Math.random() * h;g.moveTo(x, y);g.lineTo(x + (Math.random() - .5) * 120, y + (Math.random() - .5) * 120);g.stroke();}
    });
    if (scratch) {scratch.wrapS = scratch.wrapT = T.RepeatWrapping;scratch.repeat.set(1 / 9, 1 / 9);scratch.anisotropy = 8;}
    const mk = (p, noSnow = true) => {const m = new T.MeshStandardMaterial(p);if (noSnow) m.userData.noSnow = true;return m;};
    const iceMat = mk({color: 0xf2f8fb, map: scratch, roughness: .1, metalness: .08, emissive: 0x9fb8c8, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
    const pondIceMat = mk({color: 0xc9dde6, map: scratch, roughness: .08, metalness: .1, transparent: true, opacity: .8, emissive: 0x8aa4b4, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false});
    const snowIceMat = mk({color: 0xf0f4f6, roughness: .92, metalness: 0, emissive: 0xc8d4dc, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1});
    const snowMat = mk({color: 0xffffff, roughness: .9, metalness: 0, emissive: 0xd8e2ea, emissiveIntensity: 0});
    const boardMat = mk({color: 0xdfe4e8, roughness: .45, metalness: .05, side: T.DoubleSide}), kickMat = mk({color: 0xf2c21b, roughness: .55, side: T.DoubleSide}), railMat = mk({color: 0x1d4f9a, roughness: .4});
    const lowBoardMat = mk({color: 0x2f5d3a, roughness: .7, side: T.DoubleSide});
    const redMat = mk({color: 0xd32f2f, roughness: .4, metalness: .3}), netMat = mk({color: 0xffffff, roughness: .9, transparent: true, opacity: .45, side: T.DoubleSide, depthWrite: false});
    const hutWood = lib && lib.wood ? lib.wood(0x8a4b2a) : mk({color: 0x8a4b2a}, false), roofMat = mk({color: 0x2b2b2e, roughness: .8}, false), darkMat = mk({color: 0x26201c, roughness: .8}, false);
    const poleMat = lib && lib.metal ? lib.metal(0x8b9298, .5) : mk({color: 0x8b9298}, false), lampMat = mk({color: 0xfff6e0, emissive: 0xfff2d0, emissiveIntensity: 0, roughness: .3});
    const flagMat = mk({color: 0xe53935, roughness: .6, side: T.DoubleSide, emissive: 0x400000, emissiveIntensity: .3});
    const shared = new Set([iceMat, pondIceMat, snowIceMat, snowMat, boardMat, kickMat, railMat, lowBoardMat, redMat, netMat, hutWood, roofMat, darkMat, poleMat, lampMat, flagMat]);

    // ---------------- The places ----------------
    const sites = SP.rinks.map((r, i) => {
      const ring = r.ring, n = ring.length / 2;let cx = 0, cs = 0, R = 0;
      for (let k = 0; k < n; k++) {cx += ring[2 * k];cs += ring[2 * k + 1];}cx /= n;cs /= n;
      for (let k = 0; k < n; k++) R = Math.max(R, Math.hypot(ring[2 * k] - cx, ring[2 * k + 1] - cs));
      const S = {i, id: r.id, name: r.name, kind: r.kind, made: !!r.made, ring, cx, cs, R, oval: r.oval || null, hockey: r.hockey || null, built: null, status: null, why: ''};
      if (S.hockey) S.F = I.rinkFrame(S.hockey);
      // the hut that lends skates: on the shore by the oval's end (ponds), beside the longest side (rinks)
      if (S.oval) {
        const ex = S.oval.c[0] + S.oval.u[0] * S.oval.a, es = S.oval.c[1] + S.oval.u[1] * S.oval.a;let best = 0, bd = Infinity;
        for (let k = 0; k < n; k++) {const d = Math.hypot(ring[2 * k] - ex, ring[2 * k + 1] - es);if (d < bd) {bd = d;best = k;}}
        const px = ring[2 * best], ps = ring[2 * best + 1], dx = px - S.oval.c[0], ds = ps - S.oval.c[1], L = Math.hypot(dx, ds) || 1;
        S.hut = {x: px + dx / L * 5, s: ps + ds / L * 5, nx: dx / L, ns: ds / L};
      } else {
        let best = 0, bl = 0;for (let k = 0; k < n; k++) {const j = (k + 1) % n, L = Math.hypot(ring[2 * j] - ring[2 * k], ring[2 * j + 1] - ring[2 * k + 1]);if (L > bl) {bl = L;best = k;}}
        const j = (best + 1) % n, ax = ring[2 * best], as = ring[2 * best + 1], dx = (ring[2 * j] - ax) / bl, ds = (ring[2 * j + 1] - as) / bl;
        S.hut = {x: ax + dx * bl * .3 + ds * 4.5, s: as + ds * bl * .3 - dx * 4.5, nx: ds, ns: -dx};// outward (the ring is counter-clockwise)
      }
      // the thin spot on a pond: part way out along the oval
      if (S.oval) S.thin = {x: S.oval.c[0] - S.oval.u[0] * S.oval.a * .45, s: S.oval.c[1] - S.oval.u[1] * S.oval.a * .45};
      return S;
    });
    // where you can skate: the outline (rinks), the oval (ponds), inside the hockey boards when you hold a stick
    const edgeOf = (S, inHockey) => inHockey && S.F ? I.rinkEdge(S.F) : S.oval ? (x, s) => I.ovalEdge(S.oval, x, s) : S.F ? (x, s) => {
      const r = S.F.toR(x, s), b = S.F.boards(r.a, r.b), hn = {nx: S.F.ux * b.na + S.F.vx * b.nb, ns: S.F.us * b.na + S.F.vs * b.nb};
      if (b.d > 0) return {d: b.d, ...hn};// inside the hockey rink: its boards
      const a = I.edge(S.ring, x, s), d = -b.d - .12;// outside it: the outline, and the boards from outside
      return d < a.d ? {d, nx: -hn.nx, ns: -hn.ns} : a;
    } : (x, s) => I.edge(S.ring, x, s);
    const inArea = (S, x, s) => S.oval ? I.ovalEdge(S.oval, x, s).d > 0 : I.inside(S.ring, x, s);
    function weatherNow() {const w = o.weather ? o.weather() : null;return {temp: w && Number.isFinite(+w.temp) ? +w.temp : null, snow: lightSnow, force};}
    function refreshStatus() {const w = weatherNow();for (const S of sites) {const st = I.status(S, w);const changed = !S.status || st.why !== S.why || st.open !== S.status.open;S.status = st;S.why = st.why;if (changed && S.built) {drawSign(S);showIce(S);}}}

    // Floodlights at night on the made-ice rinks (points from night-lights.js: no three.js lights).
    const lampSpots = [];
    for (const S of sites) {
      if (!S.made) continue;const n = S.ring.length / 2, poles = [];
      for (let k = 0; k < 4; k++) {const q = Math.floor(k * n / 4), x = S.ring[2 * q], s = S.ring[2 * q + 1], dx = x - S.cx, ds = s - S.cs, L = Math.hypot(dx, ds) || 1;poles.push({x: x + dx / L * 2, s: s + ds / L * 2});}
      S.poles = poles;for (const p of poles) lampSpots.push({x: p.x, s: p.s, S});
    }
    if (nightLights && lampSpots.length) {
      const pos = [], col = [], info = [];
      for (const p of lampSpots) {const y = ground(p.x, p.s) + 12.4;for (const d of [-.5, .5]) {pos.push(p.x + d, y, p.s);col.push(2.6, 2.45, 2.1);info.push(1.1, 0, 0);}}
      nightLights.addField({pos, col, info, far: false, name: 'Night lights (ice rinks)'});nightLights.addField({pos, col, info, far: true, name: 'Night lights (ice rinks, far)'});
    }

    // ---------------- Building a site ----------------
    function shapeGeo(pts, y, hole) {// pts [[x, s], …] in the local frame -> a flat mesh at height y (with a hole)
      const shape = new T.Shape(pts.map(([x, s]) => new T.Vector2(x, -s)));if (hole) shape.holes.push(new T.Path(hole.map(([x, s]) => new T.Vector2(x, -s))));const g = new T.ShapeGeometry(shape);g.rotateX(-Math.PI / 2);g.translate(0, y, 0);return g;
    }
    const ringPts = ring => {const out = [];for (let k = 0; k < ring.length; k += 2) out.push([ring[k], ring[k + 1]]);return out;};
    const ovalPts = (ov, k = 1, n = 64) => {const out = [];for (let j = 0; j < n; j++) {const t = j / n * Math.PI * 2, p = Math.cos(t) * ov.a * k, q = Math.sin(t) * ov.b * k;out.push([ov.c[0] + ov.u[0] * p - ov.u[1] * q, ov.c[1] + ov.u[1] * p + ov.u[0] * q]);}return out;};
    // a wall along a closed path (local x, s) from y0 to y1 (height above the ice), as one strip
    function wallGeo(path, y0, y1, closed = true) {
      const pos = [], idx = [];const n = path.length, m = closed ? n : n - 1;
      for (let k = 0; k < n; k++) {const [x, s, y] = path[k];pos.push(x, y + y0, s, x, y + y1, s);}
      for (let k = 0; k < m; k++) {const a = 2 * k, b = 2 * ((k + 1) % n);idx.push(a, b, a + 1, a + 1, b, b + 1);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setIndex(idx);g.computeVertexNormals();
      const uv = new Float32Array(pos.length / 3 * 2);g.setAttribute('uv', new T.BufferAttribute(uv, 2));return g;
    }
    function iceHeight(S) {
      const hs = [], step = Math.max(2, Math.sqrt(Math.PI * S.R * S.R) / 16);
      for (let x = S.cx - S.R; x <= S.cx + S.R; x += step) for (let s = S.cs - S.R; s <= S.cs + S.R; s += step) if (inArea(S, x, s)) hs.push(ground(x, s));
      if (!hs.length) hs.push(ground(S.cx, S.cs));hs.sort((a, b) => a - b);
      const med = hs[Math.floor(hs.length / 2)], top = hs[hs.length - 1];
      return {y: Math.min(top, med + 1.2) + (S.made ? .07 : .05), low: hs[0]};
    }
    function hockeyMarks(S) {
      const F = S.F, px = 20, w = Math.round(F.L * px / 2) * 2, h = Math.round(F.W * px / 2) * 2;
      return canvasTex(Math.min(2048, w), Math.min(1024, h), (g, cw, ch) => {
        const k = cw / F.L, X = a => (a + F.L / 2) * k, Y = b => (F.W / 2 - b) * k;g.clearRect(0, 0, cw, ch);
        const line = (a, col, wd) => {g.fillStyle = col;g.fillRect(X(a) - wd * k / 2, 0, wd * k, ch);};
        line(0, '#c62828', .3);line(F.L * .119, '#1e4fa8', .3);line(-F.L * .119, '#1e4fa8', .3);line(F.goalA, '#c62828', .05);line(-F.goalA, '#c62828', .05);
        g.strokeStyle = '#1e4fa8';g.lineWidth = .05 * k;g.beginPath();g.arc(X(0), Y(0), 4.5 * k, 0, Math.PI * 2);g.stroke();
        g.fillStyle = 'rgba(90,150,220,.55)';for (const e of [1, -1]) {g.beginPath();g.arc(X(e * F.goalA), Y(0), 1.8 * k, e > 0 ? Math.PI / 2 : -Math.PI / 2, e > 0 ? Math.PI * 1.5 : Math.PI / 2);g.fill();}
        g.strokeStyle = '#c62828';g.fillStyle = '#c62828';
        for (const e of [1, -1]) for (const b of [-1, 1]) {const a = e * (F.goalA - 6), bb = b * Math.min(7, F.W * .23);g.beginPath();g.arc(X(a), Y(bb), Math.min(4.5, F.W * .15) * k, 0, Math.PI * 2);g.stroke();g.beginPath();g.arc(X(a), Y(bb), .3 * k, 0, Math.PI * 2);g.fill();}
      });
    }
    function buildGoal(parent, S, end) {
      const g = new T.Group(), Gd = I.GOAL;g.position.set(end * S.F.goalA, 0, 0);g.rotation.y = end > 0 ? 0 : Math.PI;
      const post = new T.BoxGeometry(.07, Gd.h, .07), bar = new T.BoxGeometry(.07, .07, Gd.w + .07);
      for (const b of [-1, 1]) {const m = new T.Mesh(post, redMat);m.position.set(0, Gd.h / 2, b * Gd.w / 2);g.add(m);}
      const cb = new T.Mesh(bar, redMat);cb.position.set(0, Gd.h, 0);g.add(cb);
      const net = new T.Mesh(new T.BoxGeometry(Gd.d, Gd.h, Gd.w), netMat);net.position.set(Gd.d / 2 + .04, Gd.h / 2, 0);net.userData.noMerge = true;g.add(net);
      parent.add(g);return g;
    }
    function buildSite(S) {
      const g = new T.Group();g.name = `Ice: ${S.name}`;root.add(g);
      const {y, low} = iceHeight(S);S.y = y;
      const B = {g, ice: new T.Group(), y};B.ice.name = 'ice';g.add(B.ice);
      // the ice
      if (S.oval) {
        const snowIce = new T.Mesh(shapeGeo(ringPts(S.ring), y - .04, ovalPts(S.oval, 1.0)), snowIceMat);snowIce.receiveShadow = true;snowIce.userData.noMerge = true;B.ice.add(snowIce);
        const clear = new T.Mesh(shapeGeo(ovalPts(S.oval), y), pondIceMat);clear.receiveShadow = true;clear.userData.noMerge = true;clear.renderOrder = 2;B.ice.add(clear);
        // the snow bank round the cleared oval
        const pos = [], idx = [], N = 72, prof = [[0, 0], [.25, .22], [.6, .38], [1.0, .3], [1.4, 0]];
        for (let j = 0; j <= N; j++) {
          const t = j / N * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t), ov = S.oval, p0 = c * ov.a, q0 = sn * ov.b, nl = Math.hypot(c / ov.a, sn / ov.b), np = c / ov.a / nl, nq = sn / ov.b / nl;
          for (const [o2, h] of prof) {const p = p0 + np * o2, q = q0 + nq * o2, x = ov.c[0] + ov.u[0] * p - ov.u[1] * q, s = ov.c[1] + ov.u[1] * p + ov.u[0] * q;pos.push(x, y - .03 + h * (1 + .3 * Math.sin(t * 7 + S.i)), s);}
        }
        const P = prof.length;for (let j = 0; j < N; j++) for (let k = 0; k < P - 1; k++) {const a = j * P + k, b = (j + 1) * P + k;idx.push(a, a + 1, b, a + 1, b + 1, b);}
        const bg = new T.BufferGeometry();bg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));bg.setIndex(idx);bg.computeVertexNormals();
        const bank = new T.Mesh(bg, snowMat);bank.castShadow = bank.receiveShadow = true;bank.userData.noMerge = true;B.ice.add(bank);
        // the thin spot: a ring of red flags (shown only on thin ice)
        B.thin = new T.Group();for (let k = 0; k < 6; k++) {const t = k / 6 * Math.PI * 2, px = S.thin.x + Math.cos(t) * 3.2, ps = S.thin.s + Math.sin(t) * 3.2;const pole = new T.Mesh(new T.CylinderGeometry(.02, .02, 1.3, 5), poleMat);pole.position.set(px, y + .65, ps);B.thin.add(pole);const f = new T.Mesh(new T.PlaneGeometry(.4, .26), flagMat);f.position.set(px + .2, y + 1.15, ps);B.thin.add(f);}
        const hole = new T.Mesh(new T.CircleGeometry(1.4, 24), mk({color: 0x0c1a22, roughness: .05, metalness: .3}));hole.rotation.x = -Math.PI / 2;hole.position.set(S.thin.x, y + .012, S.thin.s);hole.visible = false;B.thin.add(hole);B.hole = hole;
        g.add(B.thin);B.thin.visible = false;
      } else {
        const ice = new T.Mesh(shapeGeo(ringPts(S.ring), y), iceMat);ice.receiveShadow = true;ice.userData.noMerge = true;B.ice.add(ice);
        // low boards round the made ice, down to the ground
        const path = ringPts(S.ring).map(([x, s]) => [x, s, y]);
        const skirt = new T.Mesh(wallGeo(path.map(([x, s]) => [x, s, 0]), low - .3, y + .45), lowBoardMat);skirt.castShadow = true;B.ice.add(skirt);
      }
      // hockey: the boards, the goals, the lines
      if (S.F) {
        const F = S.F, rk = new T.Group();rk.position.set(F.c[0], y, F.c[1]);rk.rotation.y = Math.atan2(-F.us, F.ux);B.ice.add(rk);B.rk = rk;
        const path = [], N = 18, ha = F.L / 2 - F.R, hb = F.W / 2 - F.R;
        // the rounded rectangle in rk's frame (x = a, z = b; wallGeo takes [x, z, y])
        for (const [qa, qb, t0] of [[ha, -hb, -Math.PI / 2], [ha, hb, 0], [-ha, hb, Math.PI / 2], [-ha, -hb, Math.PI]]) for (let k = 0; k <= N; k++) {const t = t0 + k / N * Math.PI / 2;path.push([qa + Math.cos(t) * F.R, qb + Math.sin(t) * F.R, 0]);}
        const kick = new T.Mesh(wallGeo(path, -.1, .2), kickMat), brd = new T.Mesh(wallGeo(path, .2, 1.07), boardMat);
        kick.castShadow = brd.castShadow = true;rk.add(kick, brd);
        const rail = new T.Mesh(wallGeo(path.map(([a, b]) => [a * 1.002, b * 1.004, 0]), 1.07, 1.13), railMat);rk.add(rail);
        const tex = hockeyMarks(S);if (tex) {const m = new T.Mesh(new T.PlaneGeometry(F.L, F.W), mk({map: tex, transparent: true, roughness: .2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false}));m.rotation.x = -Math.PI / 2;m.position.y = .004;m.renderOrder = 3;m.userData.noMerge = true;rk.add(m);}
        for (const e of [1, -1]) buildGoal(rk, S, e);
        // the puck and the goalies (posed while you are near)
        const puck = new T.Mesh(new T.CylinderGeometry(.038, .038, .025, 16), mk({color: 0x0a0a0a, roughness: .5}));puck.userData.noMerge = true;puck.castShadow = true;rk.add(puck);B.puck = puck;
        B.goalies = [1, -1].map(end => {
          const av = W.GameAvatars ? W.GameAvatars.create({T, lib}).avatar(end > 0 ? 3 : 8, '', end > 0 ? 0x1d4f9a : 0xb71c1c) : null;
          if (!av) return {end, av: null, G: I.goalie(end, 1)};
          av.group.position.set(end * (F.goalA - .45), 0, 0);av.group.rotation.y = end > 0 ? Math.PI / 2 : -Math.PI / 2;rk.add(av.group);
          const pad = new T.BoxGeometry(.28, .75, .16), padMat = mk({color: 0xf5f5f5, roughness: .7}, false);for (const leg of [av.joints.legs.L, av.joints.legs.R]) {const m = new T.Mesh(pad, padMat);m.position.set(0, -.55, -.07);leg.kn.add(m);}
          const mask = new T.Mesh(new T.SphereGeometry(.15, 12, 8), mk({color: 0xffffff, roughness: .3, metalness: .3}, false));mask.position.set(0, .04, 0);av.joints.head.add(mask);
          return {end, av, G: I.goalie(end, 1)};
        });
      }
      // the hut that lends skates, and the sign
      const h = S.hut, hy = ground(h.x, h.s), hut = new T.Group(), face = Math.atan2(h.nx, h.ns);// the door faces the ice
      hut.position.set(h.x, hy, h.s);hut.rotation.y = face + Math.PI;g.add(hut);
      const box = new T.Mesh(new T.BoxGeometry(3.2, 2.4, 2.6), hutWood);box.position.y = 1.2;box.castShadow = box.receiveShadow = true;hut.add(box);
      const rs = new T.Shape([new T.Vector2(-1.85, 0), new T.Vector2(1.85, 0), new T.Vector2(0, 1.0)]), roof = new T.Mesh(new T.ExtrudeGeometry(rs, {depth: 3.0, bevelEnabled: false}), roofMat);roof.position.set(0, 2.4, -1.5);roof.castShadow = true;hut.add(roof);
      const door = new T.Mesh(new T.BoxGeometry(1.0, 1.9, .06), darkMat);door.position.set(-.6, .95, 1.32);hut.add(door);
      const hatch = new T.Mesh(new T.BoxGeometry(1.0, .7, .06), mk({color: 0xffe9b0, emissive: 0xffd27a, emissiveIntensity: .35, roughness: .5}, false));hatch.position.set(.8, 1.5, 1.32);hatch.userData.noMerge = true;hut.add(hatch);B.hatch = hatch;
      const post = new T.Mesh(new T.CylinderGeometry(.05, .05, 2.4, 6), poleMat);post.position.set(2.3, 1.2, 1.2);hut.add(post);
      const signTex = canvasTex(320, 200, () => {});B.signTex = signTex;
      const sign = new T.Mesh(new T.PlaneGeometry(1.6, 1.0), mk({map: signTex, roughness: .6}, false));sign.position.set(2.3, 2.0, 1.27);sign.userData.noMerge = true;hut.add(sign);
      const back = new T.Mesh(new T.PlaneGeometry(1.6, 1.0), darkMat);back.position.set(2.3, 2.0, 1.25);back.rotation.y = Math.PI;hut.add(back);
      // floodlight poles (made ice)
      if (S.poles) for (const p of S.poles) {const gy = ground(p.x, p.s), pl = new T.Mesh(new T.CylinderGeometry(.1, .14, 12, 6), poleMat);pl.position.set(p.x, gy + 6, p.s);pl.castShadow = true;g.add(pl);const head = new T.Mesh(new T.BoxGeometry(1.4, .3, .5), lampMat);head.position.set(p.x, gy + 12.2, p.s);head.userData.noMerge = true;g.add(head);}
      if (lib && lib.mergeStatic) lib.mergeStatic(hut);
      // solids for walking: the hut, the hockey boards
      const solids = [];const hp = [[-1.6, -1.3], [1.6, -1.3], [1.6, 1.3], [-1.6, 1.3]].map(([a, b]) => {const c = Math.cos(hut.rotation.y), s = Math.sin(hut.rotation.y), x = h.x + a * c + b * s, ss = h.s - a * s + b * c, w = toW(x, ss);return {x: w.x, z: w.z};});
      solids.push({points: hp, minY: hy - .5, maxY: hy + 3.3, kind: 'hut'});
      if (S.F) {const F = S.F, N = 40;for (let k = 0; k < N; k++) {const t0 = k / N * Math.PI * 2, t1 = (k + 1) / N * Math.PI * 2, p = t => {const ca = Math.cos(t), sb = Math.sin(t), ha = F.L / 2 - F.R, hb = F.W / 2 - F.R;return [Math.sign(ca) * ha + ca * F.R, Math.sign(sb) * hb + sb * F.R];};const [a0, b0] = p(t0), [a1, b1] = p(t1), q = [F.toL(a0, b0), F.toL(a1, b1)], dx = q[1][0] - q[0][0], ds = q[1][1] - q[0][1], L = Math.hypot(dx, ds) || 1, nx = -ds / L * .06, ns = dx / L * .06;solids.push({points: [[q[0][0] - nx, q[0][1] - ns], [q[1][0] - nx, q[1][1] - ns], [q[1][0] + nx, q[1][1] + ns], [q[0][0] + nx, q[0][1] + ns]].map(([x, s]) => {const w = toW(x, s);return {x: w.x, z: w.z};}), minY: y - .3, maxY: y + 1.13, kind: 'boards'});}}
      // a floor on the ice for walking on it (as a polygon in the world frame)
      const fp = (S.oval ? ringPts(S.ring) : ringPts(S.ring)).map(([x, s]) => {const w = toW(x, s);return {x: w.x, z: w.z};});
      B.floors = [{name: `Ice: ${S.name}`, points: fp, height: () => y + (S.oval ? -.04 : 0), ceilingHeight: 30}];B.solids = solids;
      S.built = B;drawSign(S);showIce(S);
      if (o.onSolids) o.onSolids(S.id, solids, true);
      return B;
    }
    function freeSite(S) {
      const B = S.built;if (!B) return;if (o.onSolids) o.onSolids(S.id, B.solids, false);if (o.onFloors && B.floorsOn) o.onFloors(S.id, B.floors, false);
      root.remove(B.g);B.g.traverse(m => {if (m.geometry) m.geometry.dispose();if (m.material && !shared.has(m.material)) {if (m.material.map) m.material.map.dispose();m.material.dispose();}});
      if (B.goalies) for (const k of B.goalies) if (k.av) k.av.dispose();
      S.built = null;
    }
    function showIce(S) {
      const B = S.built;if (!B) return;const open = S.status && S.status.open;B.ice.visible = open;
      if (B.thin) B.thin.visible = open && S.status.ice === 'thin';
      if (o.onFloors) {if (open && !B.floorsOn) {o.onFloors(S.id, B.floors, true);B.floorsOn = true;} else if (!open && B.floorsOn) {o.onFloors(S.id, B.floors, false);B.floorsOn = false;}}
    }
    function drawSign(S) {
      const B = S.built;if (!B || !B.signTex) return;const c = B.signTex.image, g = c.getContext('2d'), st = S.status || {open: false, why: ''};
      g.fillStyle = '#123a5c';g.fillRect(0, 0, c.width, c.height);g.fillStyle = '#fff';g.font = 'bold 26px Arial';g.textAlign = 'center';
      g.fillText(S.name.length > 22 ? S.name.slice(0, 21) + '…' : S.name, c.width / 2, 34);g.font = '15px Arial';g.fillText(S.made ? 'Skøytebane · skates lent here' : 'Pond · skates lent here', c.width / 2, 56);
      g.fillStyle = st.open ? (st.ice === 'thin' ? '#ffb300' : '#43a047') : '#e53935';g.fillRect(20, 68, c.width - 40, 44);g.fillStyle = '#fff';g.font = 'bold 30px Arial';
      g.fillText(st.open ? (st.ice === 'thin' ? 'OPEN – THIN ICE' : 'OPEN') : 'CLOSED', c.width / 2, 101);
      g.font = '16px Arial';const words = String(st.why).split(' ');let line = '', yy = 136;for (const w of words) {if (g.measureText(line + w).width > c.width - 30) {g.fillText(line, c.width / 2, yy);line = '';yy += 20;}line += w + ' ';}g.fillText(line, c.width / 2, yy);
      B.signTex.needsUpdate = true;
    }

    // ---------------- Riding state ----------------
    let ride = null;// {S site, K skater, stick, hockeyIn, so shoot-out, msg, msgT, wind}
    let cam = 0, camInit = false, lookYaw = 0, lookPitch = 0, night = 0, lightSnow = 0, statusT = 0;
    const camPos = new T.Vector3(), tmp = new T.Vector3();
    let ownAvRef = null, ownGear = null, ownVisible = true;
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const localHeading = (x, s, yaw) => {const w0 = toW(x, s), a = toL(w0.x - Math.sin(yaw), w0.z - Math.cos(yaw));return Math.atan2(a.x - x, -(a.s - s));};
    const nowS = () => (o.now ? o.now() : Date.now()) / 1000;

    // HUD
    const doc = typeof document !== 'undefined' ? document : null;
    const css = 'position:fixed;left:50%;transform:translateX(-50%);z-index:30;font:600 15px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;';
    const hud = doc ? Object.assign(doc.createElement('div'), {id: 'iceHud'}) : null, board = doc ? Object.assign(doc.createElement('div'), {id: 'iceBoard'}) : null;
    if (hud) {hud.style.cssText = css + 'top:14px;text-align:center;background:rgba(10,20,35,.62);border-radius:10px;padding:8px 16px;min-width:320px;';hud.hidden = true;doc.body.appendChild(hud);}
    if (board) {board.style.cssText = css + 'top:10%;width:min(520px,92vw);background:rgba(8,16,30,.9);border:2px solid #1d4f9a;border-radius:12px;padding:14px 20px;text-align:center;';board.hidden = true;doc.body.appendChild(board);}
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);

    // ice spray (a hockey stop), the same small point cloud as the ski spray
    const NP = 80, sprayPos = new Float32Array(NP * 3).fill(-1e4), sprayVel = new Float32Array(NP * 3), sprayLife = new Float32Array(NP);let sprayNext = 0;
    const sprayGeo = new T.BufferGeometry();sprayGeo.setAttribute('position', new T.BufferAttribute(sprayPos, 3));
    const spray = new T.Points(sprayGeo, new T.PointsMaterial({color: 0xffffff, size: .09, transparent: true, opacity: .9, depthWrite: false}));spray.frustumCulled = false;spray.name = 'Ice spray';root.add(spray);
    function emit(x, y, s, vx, vs, n) {for (let k = 0; k < n; k++) {const i = sprayNext++ % NP;sprayPos.set([x + (Math.random() - .5) * .5, y + .05, s + (Math.random() - .5) * .5], i * 3);sprayVel.set([vx * (.3 + Math.random() * .5) + (Math.random() - .5) * 1.5, .8 + Math.random() * 1.4, vs * (.3 + Math.random() * .5) + (Math.random() - .5) * 1.5], i * 3);sprayLife[i] = .4 + Math.random() * .4;}}
    function sprayTick(dt) {let any = false;for (let i = 0; i < NP; i++) {if (sprayLife[i] <= 0) continue;any = true;sprayLife[i] -= dt;if (sprayLife[i] <= 0) {sprayPos[i * 3 + 1] = -1e4;continue;}sprayVel[i * 3 + 1] -= 9.81 * dt;for (let a = 0; a < 3; a++) sprayPos[i * 3 + a] += sprayVel[i * 3 + a] * dt;}if (any) sprayGeo.attributes.position.needsUpdate = true;}

    // ---------------- The skater's figure ----------------
    const bladeGeo = new T.BoxGeometry(.012, .05, .32), bootGeo = new T.BoxGeometry(.11, .16, .27), bladeMat = mk({color: 0xd8dde2, roughness: .2, metalness: .9}, false);
    const bootMats = [0x111111, 0xf5f5f5].map(c => mk({color: c, roughness: .5}, false));
    const stickGeo = (() => {const g = new T.BoxGeometry(.03, 1.5, .022);g.translate(0, -.75, 0);return g;})(), stickBladeGeo = new T.BoxGeometry(.03, .07, .3), stickMat = mk({color: 0xc8a46a, roughness: .6}, false), tapeMat = mk({color: 0x111111, roughness: .8}, false);
    function gear(av, {boot = 0, stick = false} = {}) {
      const J = av.joints, parts = [];
      for (const leg of [J.legs.L, J.legs.R]) {const b = new T.Group();b.position.set(0, -.43, -.04);const bo = new T.Mesh(bootGeo, bootMats[boot]);bo.position.y = -.02;const bl = new T.Mesh(bladeGeo, bladeMat);bl.position.y = -.12;b.add(bo, bl);leg.kn.add(b);parts.push([leg.kn, b]);}
      const st = new T.Group(), shaft = new T.Mesh(stickGeo, stickMat), sb = new T.Mesh(stickBladeGeo, tapeMat);sb.position.set(0, -1.48, -.12);st.add(shaft, sb);st.visible = stick;av.group.add(st);parts.push([av.group, st]);
      const set = (ob, x = 0, y = 0, z = 0) => ob.rotation.set(x, y, z);
      function pose(p) {
        av.pose({stance: 'stand', speed: 0, dt: 0});
        const c = clamp(p.crouch ?? .4, 0, 1), sw = Math.sin((p.stroke || 0) * Math.PI * 2), push = clamp(p.push || 0, 0, 1);
        let hipsY = .98 - .16 * c, torso = -(.25 + .45 * c), neck = .2 + .4 * c, groupX = 0, extraYaw = 0, roll = -(p.lean || 0) * .8;
        const legs = [[J.legs.L, -1, Math.max(0, sw)], [J.legs.R, 1, Math.max(0, -sw)]];
        for (const [leg, side, k] of legs) {const bend = .35 + .5 * c;set(leg.hip, bend + (p.back ? -.2 : .15) * k * push, 0, side * (.04 + .42 * k * push));set(leg.kn, -bend * 1.6 + .5 * k * push);}
        let armL = [.2 - .5 * sw * push, .3], armR = [.2 + .5 * sw * push, -.3];
        if (p.stick) {armL = [.9, .15];armR = [.55, -.25];}
        if (p.spin) {hipsY = .99;torso = -.05;neck = .05;for (const [leg] of legs) {set(leg.hip, .02);set(leg.kn, -.02);}armL = [1.4, 1.2];armR = [1.4, -1.2];roll = 0;}
        if (p.air) {for (const [leg, side] of legs) {set(leg.hip, .9, 0, side * .1);set(leg.kn, -1.5);}armL = [1.2, .6];armR = [1.2, -.6];}
        if (p.stop) {extraYaw = 1.25;roll = .3;hipsY -= .08;}
        if (p.fall) {groupX = -1.4;hipsY = .2;armL = [2.6, .5];armR = [2.4, -.6];torso = .1;neck = 0;}
        J.hips.position.y = hipsY + .07;set(J.torso, torso);set(J.neck, neck);
        set(J.L.sh, armL[0], 0, armL[1]);set(J.L.el, .35);set(J.R.sh, armR[0], 0, armR[1]);set(J.R.el, .35);
        const yaw = av.group.rotation.y;av.group.rotation.set(groupX, yaw + extraYaw, roll, 'YXZ');
        // the stick: from the hands down to the ice in front, to the right; wound up for a shot
        st.visible = !!p.stick && !p.fall;st.position.set(.18, 1.05 - .1 * c, -.25);st.rotation.set(-.62 + (p.wind || 0) * 1.6, -.25 - (p.wind || 0) * .5, -.05, 'YXZ');
      }
      function dispose() {for (const [par, ob] of parts) par.remove(ob);J.hips.visible = true;}
      return {pose, dispose, body: v => {J.hips.visible = v;}};
    }
    function poseFor(K, R) {
      return {skate: true, stick: !!(R && R.stick), back: K.back, air: K.air, fall: K.fall > 0, spin: K.spin > 0, stop: K.hockey, stroke: K.stroke, push: R && R.pushing ? R.pushing : 0, crouch: .5 + Math.min(.2, K.v * .03) + (R && R.sprint ? .25 : 0) + (K.hockey ? .15 : 0), lean: K.lean, wind: R ? R.wind || 0 : 0};
    }
    function poseOwn(av) {
      if (!ride) {if (ownGear) {ownGear.dispose();ownGear = null;}return false;}
      if (ownAvRef !== av) {if (ownGear) ownGear.dispose();ownGear = null;ownAvRef = av;}
      if (!ownGear) ownGear = gear(av, {boot: 0});
      const K = ride.K, w = toW(K.x, K.s);av.group.visible = true;av.group.position.set(w.x, ride.S.y + K.y, w.z);av.group.rotation.set(0, worldYaw(K.x, K.s, K.yaw + (K.back ? Math.PI : 0)), 0);
      ownGear.pose(poseFor(K, ride));ownGear.body(ownVisible);return true;
    }
    const remote = new Map();
    function poseRemote(av, st, g, dt, key) {
      let r = remote.get(key);const p = st && I.readPose(st.ice);
      if (!p) {if (r) {r.dispose();remote.delete(key);}return false;}
      if (!r) {r = gear(av, {boot: 1});remote.set(key, r);}
      r.pose(p);return true;
    }
    function dropRemote(key) {const r = remote.get(key);if (r) {r.dispose();remote.delete(key);}}

    // ---------------- Prompts on foot ----------------
    function nearestSite(x, s, reach) {let best = null, bd = reach;for (const S of sites) {const d = Math.hypot(x - S.cx, s - S.cs) - S.R;if (d < bd) {bd = d;best = S;}}return best;}
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const l = toL(player.x, player.z), S = nearestSite(l.x, l.s, 12);if (!S || !S.built || !S.status) return null;
      const atHut = Math.hypot(l.x - S.hut.x, l.s - S.hut.s) < 7, e = edgeOf(S, false)(l.x, l.s), atEdge = e.d > -4;
      if (!atHut && !atEdge) return null;
      if (!S.status.open) return atHut ? {text: `${S.name}: closed · ${S.status.why}`, act: () => o.notice && o.notice(`${S.name}: ${S.status.why}`, 4)} : null;
      if (S.F && (atHut || Math.abs(S.F.toR(l.x, l.s).b) < S.F.W / 2 + 4)) {
        const r = S.F.toR(l.x, l.s);if (Math.abs(r.a) < S.F.L / 2 + 4 && Math.abs(r.b) < S.F.W / 2 + 4) return {text: `□ Ice hockey at ${S.name}: skates and a stick`, act: () => begin(S, l, true)};
      }
      return {text: `□ Put on skates (lent free at ${S.name})`, act: () => begin(S, l, false)};
    }
    function begin(S, l, stick) {
      let x = l.x, s = l.s, yaw = 0;
      if (stick && S.F) {[x, s] = S.F.toL(-4, 0);yaw = Math.atan2(S.F.ux, -S.F.us);}
      else {const E = edgeOf(S, false);for (let k = 0; k < 60; k++) {const e = E(x, s);if (e.d > 1.2) break;x += e.nx * Math.max(.4, 1.3 - e.d);s += e.ns * Math.max(.4, 1.3 - e.d);}const c = S.oval ? S.oval.c : [S.cx, S.cs];yaw = Math.atan2(c[0] - x, -(c[1] - s));}
      const K = I.skater({x, s, yaw});
      ride = {S, K, stick: !!stick && !!S.F, so: null, msg: S.status.ice === 'thin' ? 'Thin ice! Keep away from the red flags' : `${S.name} · ${S.status.why}`, msgT: 4, wind: 0, help: 7, dist: 0, cracked: false, pushing: 0};
      if (ride.stick) joinHockey();
      camInit = false;lookYaw = lookPitch = 0;if (hud) hud.hidden = false;if (board) board.hidden = true;
      if (!S.made && o.markBadge) o.markBadge('pond-skate');
      o.onStart && o.onStart();audio.sfx('click');
    }

    // ---------------- Hockey: the shared puck ----------------
    let hk = null;// {r, m, g [0, 0], p touch, carry, lastPub, P puck, key}
    const team = () => I.teamOf(o.mySlot ? o.mySlot() : 0);
    const peers = () => (o.lobby ? o.lobby() : []).map(r => r.st || null).filter(Boolean);
    function joinHockey() {
      const S = ride.S, others = peers().filter(st => st.hk && st.hk.r === S.id);
      const m = others.reduce((a, st) => Math.max(a, st.hk.m | 0), 1);
      hk = {r: S.id, m, g: [0, 0], p: null, carry: false, lastPub: 0, P: I.puck(), key: '', won: null, wonT: 0};
      const t = I.latestTouch([...others.map(st => ({hk: st.hk}))], S.id, m);if (!t) hk.p = [nowS(), 0, 0, 0, 0, 0, 0];
    }
    function myTouch(P, t = nowS()) {const r = v => Math.round(v * 1000) / 1000;hk.p = [r(t), r(P.a), r(P.b), r(P.y), r(P.va), r(P.vb), r(P.vy)];hk.lastPub = t;}
    function hockeyPlayers() {const me = hk ? {hk: {r: hk.r, m: hk.m, g: hk.g, p: hk.p}} : null;return [me, ...peers()].filter(Boolean);}
    function hockeyTick(dt, inp, input) {
      const R = ride, S = R.S, F = S.F, B = S.built, K = R.K;if (!F || !B) return;
      const so = R.so, players = so ? null : hockeyPlayers();
      let P;
      if (so) P = so.P;
      else {
        const t = I.latestTouch(players, hk.r, hk.m), key = t ? t.join(',') : '';
        if (key !== hk.key) {hk.key = key;if (t) hk.P = I.puckAt(t, nowS(), F);hk.mine = !!(hk.p && t && hk.p[0] === t[0]);}
        P = hk.P;
      }
      // my stick's blade, in the rink frame
      const dir = K.yaw + (K.back ? Math.PI : 0), bx = K.x + Math.sin(K.yaw) * .7 + Math.cos(K.yaw) * .35, bs = K.s - Math.cos(K.yaw) * .7 + Math.sin(K.yaw) * .35, bl = F.toR(bx, bs);void dir;
      const d = Math.hypot(P.a - bl.a, P.b - bl.b), kv = F.toR(K.x + K.vx, K.s + K.vs), k0 = F.toR(K.x, K.s), mva = kv.a - k0.a, mvb = kv.b - k0.b;
      const canCarry = !K.fall && !K.air && !K.spin && P.y < .1 && d < .55 && Math.hypot(P.va - mva, P.vb - mvb) < 7;
      // the shot: hold R2, let go
      const held = input.r2 > .5;
      if (held) R.wind = Math.min(1, R.wind + dt / .9);
      const release = !held && R.wind > 0, power = R.wind;if (release) R.wind = 0;
      if (canCarry || (release && d < .9)) {
        if (release) {
          const end = so ? 1 : team() === 0 ? 1 : -1, hx = Math.sin(K.yaw), hs = -Math.cos(K.yaw), ha = hx * F.ux + hs * F.us, hb = hx * F.vx + hs * F.vs;
          if (ha * end > .25) {
            const gl = end * F.goalA, bAt = P.b + (gl - P.a) / ha * hb, aimB = bAt / (I.GOAL.w / 2 - .12);
            I.shoot(P, F, end, aimB, power > .6 ? .3 + (power - .6) * 1.6 : .02, Math.max(.15, power), (Math.random() - .5) * (.03 + .07 * power));
          } else {const sp = 6 + 18 * power;P.va = ha * sp;P.vb = hb * sp;P.vy = 0;P.y = 0;}
          P.inNet = 0;audio.sfx('puck', {gain: .5 + power * .6});R.carryT = .35;if (so) so.shot = true;
        } else if (!(R.carryT > 0)) {
          // carrying: the puck follows the blade
          const k = 1 - Math.exp(-dt * 18);P.a += (bl.a - P.a) * k;P.b += (bl.b - P.b) * k;P.va = mva;P.vb = mvb;P.vy = 0;P.y = 0;P.inNet = 0;
          if (!R.carry) audio.sfx('puck', {gain: .25});
        }
        R.carry = !release;
        if (!so && (release || nowS() - hk.lastPub > .25)) myTouch(P);
      } else R.carry = false;
      R.carryT = Math.max(0, (R.carryT || 0) - dt);
      // the goalies and the puck
      const gks = B.goalies.filter(g => !so || g.end === 1).map(g => g.G);
      for (const G of gks) I.stepGoalie(G, dt, P, F);
      if (!R.carry) {
        const mine = so || hk.mine || hk.p && hk.p[0] >= (I.latestTouch(players, hk.r, hk.m) || [0])[0];
        const pn = Math.max(1, Math.ceil(dt * 120)), pev = [];for (let i = 0; i < pn; i++) pev.push(...I.stepPuck(P, dt / pn, F, gks));// small steps: no puck through the boards on a slow frame
        for (const e of pev) {
          if (e.type === 'board') audio.sfx('boards', {gain: clamp((e.v || 2) / 8, .2, 1)});
          if (e.type === 'post') audio.sfx('pole');
          if (e.type === 'save') {audio.sfx('thud');if (so) shotOver('save');else if (mine) myTouch(P);}
          if (e.type === 'goal') {
            audio.sfx('crowd', {gain: .5});audio.sfx('beep');
            if (so) shotOver('goal');
            else if (mine) {const tm = e.end === 1 ? 0 : 1;hk.g[tm]++;R.msg = `Goal for ${tm === team() ? 'your team' : 'the other team'}!`;R.msgT = 3;if (tm === team() && o.markBadge) o.markBadge('hockey-goal');const f = I.puck();myTouch(f, nowS() + 2.5);}
            else {R.msg = 'Goal!';R.msgT = 2.5;}
          }
        }
      }
      if (so) shootoutTick(dt, P, F);
      // the match: first to 3 when two or more play
      if (!so) {
        const ms = I.matchScore(players, hk.r, hk.m), n = players.filter(p => p.hk && p.hk.r === hk.r && p.hk.m === hk.m).length;
        R.score = ms.score;R.nPlayers = n;
        if (n >= 2 && ms.winner !== null && hk.won === null) {hk.won = ms.winner;hk.wonT = 5;R.msg = ms.winner === team() ? 'Your team wins!' : 'The other team wins';R.msgT = 5;audio.sfx('crowd');if (ms.winner === team()) {save.wins++;persist();if (o.markBadge) o.markBadge('hockey-win');}}
        if (hk.won !== null) {hk.wonT -= dt;if (hk.wonT <= 0) {hk.m++;hk.g = [0, 0];hk.won = null;const f = I.puck();myTouch(f, nowS() + 1);}}
        if (n < 2 && ms.score[0] + ms.score[1] >= 3 && hk.won === null) {/* practice: keep counting */}
      }
      // the meshes
      B.puck.position.set(P.a, P.y + .013, P.b);B.puck.visible = !(P.inNet && P.still > 3);
      for (const g of B.goalies) if (g.av) {g.av.group.position.z = g.G.b;g.av.group.visible = !so || g.end === 1;poseGoalie(g.av, g.G);}
    }
    function poseGoalie(av, G) {
      av.pose({stance: 'stand', speed: 0, dt: 0});const J = av.joints, set = (ob, x = 0, y = 0, z = 0) => ob.rotation.set(x, y, z);
      J.hips.position.y = .72;set(J.torso, -.35);set(J.neck, .35);
      for (const [leg, side] of [[J.legs.L, -1], [J.legs.R, 1]]) {set(leg.hip, .9, 0, side * .35);set(leg.kn, -1.3);}
      set(J.L.sh, .6, 0, .7);set(J.R.sh, .6, 0, -.7);set(J.L.el, .4);set(J.R.el, .4);
      if (Math.abs(G.vb) > .5) av.group.rotation.z = clamp(G.vb * .05, -.2, .2);else av.group.rotation.z = 0;
    }
    // the shoot-out (□ on the rink): five pucks from the centre against the goalie at the far end
    function startShootout() {
      const R = ride, S = R.S, F = S.F;const lvl = save.best >= 4 ? 2 : 1;
      R.so = {...I.shootout(), P: I.puck({a: 0, b: 0}), t: 0, pause: 0, shot: false, level: lvl};
      for (const g of S.built.goalies) g.G = I.goalie(g.end, lvl);
      const [x, s] = F.toL(-3, 0);Object.assign(R.K, I.skater({x, s, yaw: Math.atan2(F.ux, -F.us)}));camInit = false;R.carry = false;R.wind = 0;
      R.msg = `Shoot-out: 5 pucks against the goalie (level ${lvl + 1}) · skate in with the puck, hold R2 and let go to shoot`;R.msgT = 5;if (board) board.hidden = true;
    }
    function shotOver(result) {
      const so = ride.so;if (!so || so.pause > 0) return;I.shotResult(so, result);so.pause = 1.8;
      ride.msg = result === 'goal' ? `GOAL! ${so.goals} of ${so.n}` : result === 'save' ? `Saved! ${so.goals} of ${so.n}` : `Missed · ${so.goals} of ${so.n}`;ride.msgT = 1.8;
    }
    function shootoutTick(dt, P, F) {
      const R = ride, so = R.so;
      if (so.pause > 0) {so.pause -= dt;if (so.pause <= 0) {if (so.done) return finishShootout();Object.assign(P, I.puck({a: 0, b: 0}));const [x, s] = F.toL(-3, 0);Object.assign(R.K, I.skater({x, s, yaw: Math.atan2(F.ux, -F.us)}));camInit = false;so.t = 0;so.shot = false;for (const g of R.S.built.goalies) g.G.b = 0;}return;}
      so.t += dt;
      if (so.shot && !R.carry && (P.still > .8 || P.a > F.goalA + .3 || so.t > 14)) shotOver('miss');
      else if (so.t > 14) shotOver('miss');
    }
    function finishShootout() {
      const R = ride, so = R.so, rec = I.record(save, so.goals);save = rec.save;persist();
      for (const b of I.badgesFor({goals: so.goals})) o.markBadge && o.markBadge(b);
      const prize = so.goals * 25;if (prize && o.earn) o.earn(prize, `Ice hockey shoot-out at ${R.S.name}: ${so.goals} of 5`);
      if (board) {board.innerHTML = `<div style="font-size:13px;opacity:.8">SHOOT-OUT · ${esc(R.S.name)}</div><div style="font-size:40px;font-weight:800">${so.goals} of 5 ${rec.isBest ? '<span style="color:#ffd54f;font-size:18px">best!</span>' : ''}</div><div>${so.results.map(r => r === 'goal' ? '🥅' : '·').join(' ')}</div><div style="margin-top:6px">Your best: ${save.best} of 5 · shoot-outs: ${save.rounds}${prize ? ` · ${prize} kr` : ''}</div><div style="margin-top:10px">□ again · ○ skate on</div>`;board.hidden = false;}
      R.so = null;R.boardUp = true;audio.sfx('ding');
    }

    // ---------------- The ride ----------------
    function readInput(input) {
      const mv = input.move || {x: 0, y: 0}, held = input.held || {};
      return {steer: clamp(mv.x, -1, 1), push: mv.y < -.25 ? (-mv.y - .25) / .75 : 0, brake: Math.max(input.l2 || 0, mv.y > .4 ? (mv.y - .4) / .6 * .45 : 0), sprint: !!(held.l3), back: undefined};
    }
    function rideTick(dt, input, camera) {
      if (!ride) return {done: true, at: null};
      const R = ride, S = R.S, K = R.K, p = input.pressed;
      if (!S.built) {end();return {done: true, at: null};}
      if (p.has('r3') || p.has('view')) {cam = (cam + 1) % 2;camInit = false;o.notice && o.notice(`Camera: ${cam ? 'first person' : 'chase'}`, 1.5);}
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.6, 2.6);lookPitch = clamp(lookPitch - (input.look ? input.look.y : 0) * 1.2 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -.8, .6);
      if (!(input.look && (input.look.x || input.look.y)) && !(input.mouse && (input.mouse.dx || input.mouse.dy))) {lookYaw *= Math.max(0, 1 - dt * 1.5);lookPitch *= Math.max(0, 1 - dt * 1.5);}
      if (R.boardUp) {if (p.has('square')) {R.boardUp = false;startShootout();} else if (p.has('circle') || p.has('cross')) {R.boardUp = false;if (board) board.hidden = true;}p.delete('square');p.delete('circle');}
      if (p.has('circle')) {
        if (R.so) {R.so = null;R.msg = 'Shoot-out stopped';R.msgT = 2;}
        else if (K.v < 2.5 && !K.fall) return off();
        else {R.msg = 'Slow down to take your skates off';R.msgT = 2;}
      }
      if (p.has('square') && R.stick && !R.so && K.v < 3) startShootout();
      else if (p.has('square') && !R.stick && S.F && K.v < 3) {const r = S.F.toR(K.x, K.s);if (Math.abs(r.a) < S.F.L / 2 + 5 && Math.abs(r.b) < S.F.W / 2 + 5) {R.stick = true;const [x, s] = S.F.toL(-4, 0);Object.assign(K, I.skater({x, s, yaw: Math.atan2(S.F.ux, -S.F.us)}));joinHockey();R.msg = 'A stick, and onto the rink';R.msgT = 2;R.help = 7;}}
      if (p.has('l1')) {K.back = !K.back;R.msg = K.back ? 'Skating backwards' : 'Skating forwards';R.msgT = 1.2;}
      const inp = readInput(input);inp.back = K.back;inp.jump = p.has('cross');inp.spin = p.has('triangle');
      if (R.so && R.so.pause > 0) {inp.push = 0;inp.brake = 1;}
      R.sprint = inp.sprint;R.pushing = inp.push;
      const env = {edge: edgeOf(S, R.stick), soft: !!S.oval};
      const n = Math.max(1, Math.ceil(dt / (1 / 120))), evs = [];
      const x0 = K.x, s0 = K.s;
      for (let i = 0; i < n; i++) evs.push(...I.skate(K, dt / n, i === 0 ? inp : {...inp, jump: false, spin: false}, env));
      R.dist += Math.hypot(K.x - x0, K.s - s0);
      if (R.dist > 50) {save.km = Math.round((save.km + R.dist / 1000) * 1000) / 1000;R.dist = 0;persist();if (save.km >= 1 && o.markBadge) o.markBadge('skater');}
      const y = S.y + K.y;
      for (const e of evs) {
        if (e.type === 'stroke') audio.sfx('skate', {gain: .5 + K.v / 14});
        else if (e.type === 'spray') {audio.sfx('skiSpray', {gain: .7});}
        else if (e.type === 'fall') {R.msg = `Fall: ${e.why}`;R.msgT = 2;audio.sfx(S.oval ? 'thud' : 'boards', {gain: 1});audio.sfx('boardFall');}
        else if (e.type === 'bump') {if (e.v > 1.2) audio.sfx(S.oval ? 'thud' : 'boards', {gain: clamp(e.v / 5, .2, .8)});}
        else if (e.type === 'land') audio.sfx('boardLand', {gain: .6});
        else if (e.type === 'spin') {R.msg = 'Spin!';R.msgT = 1.2;}
      }
      if (K.hockey && K.v > 2.5) emit(K.x, y, K.s, K.vx * .4, K.vs * .4, 3);
      // thin ice
      if (S.status.ice === 'thin' && S.thin) {
        const d = Math.hypot(K.x - S.thin.x, K.s - S.thin.s);
        if (d < 6 && !R.cracked) {R.cracked = true;audio.sfx('crack');R.msg = 'Crack! The ice is thin here – turn back!';R.msgT = 2.5;}
        if (d > 9) R.cracked = false;
        if (d < 1.6) return throughIce();
      }
      if (R.stick) hockeyTick(dt, inp, input);
      sprayTick(dt);
      R.msgT = Math.max(0, R.msgT - dt);R.help = Math.max(0, R.help - dt);
      renderHud();
      return frameOut(dt, camera);
    }
    function throughIce() {
      const R = ride, S = R.S;audio.sfx('crack');audio.sfx('splash');if (S.built && S.built.hole) S.built.hole.visible = true;
      if (o.markBadge) o.markBadge('thin-ice');
      const h = S.hut, w = toW(h.x, h.s);end();
      o.notice && o.notice('You fell through the thin ice! You climb out on the ice ladder, soaking wet and shivering. Brrr – wait for colder days.', 7);
      return {done: true, at: {x: w.x, z: w.z, y: ground(h.x, h.s) + .05, yaw: worldYaw(h.x, h.s, Math.atan2(-h.nx, h.ns))}};
    }
    function off() {
      const R = ride, K = R.K, y = R.S.y;let x = K.x, s = K.s;
      if (R.stick) {const r = R.S.F.toR(K.x, K.s);[x, s] = R.S.F.toL(clamp(r.a, -R.S.F.L / 2 + 6, R.S.F.L / 2 - 6), (r.b < 0 ? -1 : 1) * (R.S.F.W / 2 + 1.6));}
      const w = toW(x, s), yaw = worldYaw(x, s, K.yaw);end();
      return {done: true, at: {x: w.x, z: w.z, y: y + .02, yaw}};
    }
    function frameOut(dt, camera) {
      const R = ride, K = R.K, S = R.S, w = toW(K.x, K.s), y = S.y + K.y;
      if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
      const wy = worldYaw(K.x, K.s, K.yaw + (K.back ? Math.PI : 0));
      if (cam === 1 && !K.fall) {
        ownVisible = false;camera.position.set(w.x, y + 1.62, w.z);camera.rotation.order = 'YXZ';camera.rotation.set(-.12 + lookPitch, worldYaw(K.x, K.s, K.yaw) + lookYaw, -K.lean * .3);camInit = false;
      } else {
        ownVisible = true;
        const v = Math.hypot(K.vx, K.vs);let hx = Math.sin(K.yaw), hs = -Math.cos(K.yaw);if (v > 2 && !K.spin) {const k = clamp((v - 2) / 5, 0, 1) * .5;hx = hx * (1 - k) + K.vx / v * k;hs = hs * (1 - k) + K.vs / v * k;const m = Math.hypot(hx, hs);hx /= m;hs /= m;}
        if (K.back) {hx = -hx;hs = -hs;}
        const yc = Math.atan2(hx, -hs) + lookYaw + (K.back ? Math.PI : 0), back = R.stick ? 4.6 : 4.2, bx = K.x - Math.sin(yc) * back, bs = K.s + Math.cos(yc) * back, bw = toW(bx, bs);
        const want = tmp.set(bw.x, y + 2.0 + lookPitch * 3, bw.z);
        if (!camInit) {camPos.copy(want);camInit = true;} else camPos.lerp(want, 1 - Math.exp(-dt * 6));
        const ah = toW(K.x + Math.sin(yc) * 4, K.s - Math.cos(yc) * 4);camera.position.copy(camPos);camera.lookAt(ah.x, y + .8, ah.z);
      }
      return {x: w.x, y, z: w.z, yaw: wy};
    }
    function renderHud() {
      if (!hud) return;const R = ride, K = R.K;hud.hidden = false;
      const msg = R.msgT > 0 ? `<div style="font-size:19px;color:${/Fall|Crack|Thin|other team/.test(R.msg) ? '#ef5350' : /GOAL|Goal|wins|Spin/.test(R.msg) ? '#69f0ae' : '#ffd54f'}">${esc(R.msg)}</div>` : '';
      let line = `${esc(R.S.name)} · ${(K.v * 3.6).toFixed(0)} km/h${K.back ? ' · backwards' : ''}`, help = '';
      if (R.so) {line = `Shoot-out · puck ${Math.min(5, R.so.n + 1)} of 5 · goals ${R.so.goals}${R.wind > 0 ? ` · power ${'▮'.repeat(Math.round(R.wind * 8))}` : ''}`;help = 'skate in with the puck · hold R2, let go to shoot (full power lifts it) · aim where you skate · ○ stop';}
      else if (R.stick) {
        const sc = R.score || [0, 0], t = team(), col = ['Even', 'Odd'];
        line = R.nPlayers >= 2 ? `Ice hockey · your team (${col[t]} slots) ${sc[t]} – ${sc[1 - t]} · first to 3` : `Ice hockey practice · goals ${sc[0] + sc[1]}${R.wind > 0 ? ` · power ${'▮'.repeat(Math.round(R.wind * 8))}` : ''}`;
        help = R.help > 0 ? 'skate onto the puck to carry it · hold R2, let go to shoot · □ shoot-out (5 pucks) · others with a stick here play with you' : '□ shoot-out · R2 shoot · ○ skates off';
      } else if (R.S.F && Math.abs(R.S.F.toR(K.x, K.s).a) < R.S.F.L / 2 + 5 && Math.abs(R.S.F.toR(K.x, K.s).b) < R.S.F.W / 2 + 5 && K.v < 3) help = '□ a hockey stick, onto the rink · ○ skates off';
      else help = R.help > 0 ? 'left stick ↑ skate · ←→ turn · L2 stop (fast: hockey stop) · L3 sprint · L1 backwards · ✕ jump · △ spin · ○ skates off · R3 camera' : K.v < 2.5 ? '○ skates off' : '';
      hud.innerHTML = `${msg}<div>${line}</div>${help ? `<div style="font-size:13px;opacity:.85;margin-top:3px">${help}</div>` : ''}`;
    }
    function end() {
      if (ownGear) {ownGear.dispose();ownGear = null;}if (ownAvRef) ownAvRef.group.visible = false;
      ride = null;hk = null;if (hud) hud.hidden = true;if (board) board.hidden = true;
    }
    function netState() {
      if (!ride) return {};
      const K = ride.K, w = toW(K.x, K.s), r = v => Math.round(v * 100) / 100, out = {ice: I.netPose(poseFor(K, ride))};
      out.p = [r(w.x), r(ride.S.y + K.y), r(w.z)];out.y = r(worldYaw(K.x, K.s, K.yaw + (K.back ? Math.PI : 0)));out.st = 'stand';
      if (hk && ride.stick && !ride.so) out.hk = {r: hk.r, m: hk.m, g: hk.g.slice(), p: hk.p};
      return out;
    }

    // ---------------- Every frame ----------------
    function update(camera, dt = 0, light) {
      night = light && light.state ? light.state.lights || 0 : 0;lightSnow = light ? light.snow || 0 : 0;
      iceMat.emissiveIntensity = .38 * night;lampMat.emissiveIntensity = 2 * night;pondIceMat.emissiveIntensity = .07 * night;snowIceMat.emissiveIntensity = .1 * night;snowMat.emissiveIntensity = .1 * night;
      statusT -= dt;if (statusT <= 0) {statusT = 5;refreshStatus();}
      const l = toL(camera.position.x, camera.position.z);
      for (const S of sites) {
        const d = Math.hypot(l.x - S.cx, l.s - S.cs) - S.R;
        if (!S.built && d < BUILD) buildSite(S);else if (S.built && d > FREE && !(ride && ride.S === S)) freeSite(S);
      }
      // the goalies stand ready on rinks near you (and the puck lies at the centre spot) when you are not playing there
      for (const S of sites) if (S.built && S.F && !(ride && ride.S === S && ride.stick)) {
        const B = S.built, d = Math.hypot(l.x - S.cx, l.s - S.cs);B.goalies.forEach(g => {if (g.av) {g.av.group.visible = d < 150 && S.status.open;if (g.av.group.visible) {poseGoalie(g.av, g.G);g.av.update(dt, camera, false);}}});
        // other players' shared puck (seen from the side)
        if (d < 250) {
          const ps = peers(), t = I.latestTouch(ps, S.id, Math.max(1, ...ps.filter(st => st.hk && st.hk.r === S.id).map(st => st.hk.m | 0))), key = t ? t.join(',') : '';
          if (key !== B.remoteKey) {B.remoteKey = key;B.remoteP = t ? I.puckAt(t, nowS(), S.F) : I.puck();} else if (t) I.stepPuck(B.remoteP, dt, S.F);
          B.puck.position.set(B.remoteP.a, B.remoteP.y + .013, B.remoteP.b);
        }
      } else if (S.built && S.F) S.built.goalies.forEach(g => g.av && g.av.update(dt, camera, false));
      if (!ride) sprayTick(dt);
    }
    // the map
    const ICON = {rink: '⛸', bandy: '⛸', pond: '❄'};
    const poi = sites.map(S => ({x: S.cx, s: S.cs, label: S.F ? `${S.name} (ice hockey)` : S.name, glyph: S.F ? '🏒' : ICON[S.kind], color: S.made ? '#1d4f9a' : '#4fa3d1', kind: S.made ? 'rink' : 'pond'}));
    refreshStatus();
    return {update, prompt, ride: rideTick, poseOwn, netState, poseRemote, drop: dropRemote, end, poi, sites,
      get active() {return !!ride;}, get save() {return save;},
      test: {get ride() {return ride;}, get hk() {return hk;}, site: name => sites.find(S => S.name === name), build: S => S.built || buildSite(S), refreshStatus,
        begin: (name, stick) => {const S = sites.find(q => q.name === name);if (!S) return null;if (!S.built) buildSite(S);refreshStatus();const c = S.oval ? S.oval.c : [S.cx, S.cs];begin(S, {x: c[0], s: c[1]}, stick);return ride;},
        shootout: () => startShootout(), setForce(v) {force = !!v;refreshStatus();}, setCam(c) {cam = c;camInit = false;}, worldYaw, edgeOf}};
  }
  return {create};
});

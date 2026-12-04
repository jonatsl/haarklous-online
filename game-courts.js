/* Football pitches and basketball courts with a real ball (issue #256, idea 33). Browser part; the rules and the ball are
 * ball-games.js (BallGames), the places courts-data.js (tools/make-courts.py, OpenStreetMap).
 *
 * GameCourts.create({T, lib, world, audio, store, now() (ms, the lobby clock), peers() (the lobby's remotes), slot(),
 *   notice(text, s), earn(kr, why), onFloors(key, list, on), onSolids(key, list, on)}) -> a minigame for game-main:
 *   {near(p), start(p), update(dt, inp, camera), afterFoot(camera, player, dt), poseOwn(player), stop(), net(), tickRemote(dt, p),
 *    poi(), walk: true, music, name, courts, test}
 * A court is built (in world.geoNear, the map's own frame) when you come within 170 m and freed beyond 250 m: a turf or asphalt
 * slab with the lines painted on (one texture), goals or hoops, the ball. You walk and run as on foot (the camera is behind you);
 * the ball is yours when you run onto it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameCourts = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const NEAR = 170, FAR = 250, MARGIN = 2;
  function create(o) {
    const {T, lib, world} = o, W = typeof window === 'undefined' ? globalThis : window, BG = W.BallGames, DATA = W.COURTS;
    if (!BG || !DATA || !world || !world.geoNear) return null;
    const audio = o.audio || {sfx() {}}, store = o.store || null, root = world.geoNear;
    const nowS = () => (o.now ? o.now() : Date.now()) / 1000, sfx = (n, x) => audio && audio.sfx && audio.sfx(n, x);
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    let save = BG.readSave(store);const persist = () => {try {if (store) store.setItem(BG.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};

    // ---------------- The courts and their frames ----------------
    const courts = DATA.list.map((row, i) => ({i, row, id: row[0], kind: row[1], name: row[2], c: [row[3], row[4]], u: [row[5], row[6]], F: BG.field(row), built: null, Y0: null}));
    const toC = (C, x, s) => {const dx = x - C.c[0], ds = s - C.c[1];return {u: dx * C.u[0] + ds * C.u[1], v: -dx * C.u[1] + ds * C.u[0]};};
    const fromC = (C, u, v) => [C.c[0] + C.u[0] * u - C.u[1] * v, C.c[1] + C.u[1] * u + C.u[0] * v];
    const wToC = (C, x, z) => {const l = toL(x, z);return toC(C, l.x, l.s);};
    const cToW = (C, u, v) => {const [x, s] = fromC(C, u, v);return toW(x, s);};
    // a world direction (yaw: forward = (-sin, -cos)) in the court's frame
    const yawToC = (C, x, z, yaw) => {const a = wToC(C, x, z), b = wToC(C, x - Math.sin(yaw), z - Math.cos(yaw));const du = b.u - a.u, dv = b.v - a.v, n = Math.hypot(du, dv) || 1;return {du: du / n, dv: dv / n};};
    const cToYaw = (C, x, z, du, dv) => {const p = wToC(C, x, z), w = cToW(C, p.u + du, p.v + dv);return Math.atan2(-(w.x - x), -(w.z - z));};

    // ---------------- Materials and textures ----------------
    const mk = p => {const m = new T.MeshStandardMaterial(p);m.userData.noSnow = true;return m;};
    const white = mk({color: 0xf4f4f2, roughness: .45, metalness: .2}), grey = mk({color: 0x7d848b, roughness: .5, metalness: .5}), orange = mk({color: 0xe8661c, roughness: .4, metalness: .4});
    const kerb = mk({color: 0x6b6f66, roughness: .9}), asphaltSide = mk({color: 0x4a4d52, roughness: .9});
    const canvasTex = (w, h, draw, repeat) => {
      if (typeof document === 'undefined') return null;const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;if (repeat) {t.wrapS = t.wrapT = T.RepeatWrapping;}return t;
    };
    const netTex = canvasTex(64, 64, (g, w, h) => {g.clearRect(0, 0, w, h);g.strokeStyle = 'rgba(255,255,255,.95)';g.lineWidth = 3;for (let k = 0; k <= 64; k += 16) {g.beginPath();g.moveTo(k, 0);g.lineTo(k, h);g.stroke();g.beginPath();g.moveTo(0, k);g.lineTo(w, k);g.stroke();}}, true);
    const netMat = mk({color: 0xffffff, map: netTex, transparent: true, alphaTest: .3, side: T.DoubleSide, roughness: .9});
    const footTex = canvasTex(256, 128, (g, w, h) => {g.fillStyle = '#f6f6f4';g.fillRect(0, 0, w, h);g.fillStyle = '#1b1b1d';for (let k = 0; k < 12; k++) {const x = (k % 6) * w / 6 + (k > 5 ? w / 12 : 0), y = k > 5 ? h * .72 : h * .28;g.beginPath();for (let j = 0; j < 5; j++) {const a = j / 5 * Math.PI * 2;g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13 * 1.6);}g.fill();}});
    const bballTex = canvasTex(256, 128, (g, w, h) => {g.fillStyle = '#d4621f';g.fillRect(0, 0, w, h);g.strokeStyle = '#1c120c';g.lineWidth = 3;g.beginPath();g.moveTo(0, h / 2);g.lineTo(w, h / 2);g.stroke();for (const x of [w / 4, w * 3 / 4]) {g.beginPath();g.moveTo(x, 0);g.lineTo(x, h);g.stroke();}g.beginPath();g.ellipse(w / 2, h / 2, w / 6, h / 2, 0, 0, Math.PI * 2);g.stroke();});
    const ballMat = {f: mk({map: footTex, roughness: .5}), b: mk({map: bballTex, roughness: .7})};
    const ballGeo = {f: new T.SphereGeometry(BG.BALLS.f.r, 18, 12), b: new T.SphereGeometry(BG.BALLS.b.r, 18, 12)};
    const shared = new Set([white, grey, orange, kerb, asphaltSide, netMat, ballMat.f, ballMat.b]);
    // the field's markings painted once on its own texture (the slab's top): turf stripes and lines, or asphalt and the key
    function markings(C, L, Wd) {
      const F = C.F, k = Math.min(18, 1024 / L), w = Math.round(L * k), h = Math.round(Wd * k);
      return canvasTex(w, h, (g) => {
        const X = u => (u + L / 2) * k, Y = v => (v + Wd / 2) * k, line = Math.max(2, .1 * k);
        if (C.kind === 'f') {
          for (let i = 0; i < 14; i++) {g.fillStyle = i % 2 ? '#3f8a3a' : '#468f40';g.fillRect(i * w / 14, 0, w / 14 + 1, h);}
          g.strokeStyle = '#f2f2ee';g.lineWidth = line;const fl = F.L / 2, fw = F.W / 2;
          g.strokeRect(X(-fl), Y(-fw), F.L * k, F.W * k);g.beginPath();g.moveTo(X(0), Y(-fw));g.lineTo(X(0), Y(fw));g.stroke();
          g.beginPath();g.arc(X(0), Y(0), Math.min(6, F.W / 5) * k, 0, Math.PI * 2);g.stroke();
          const bw = Math.min(F.W * .6, F.goals.w + 8), bd = Math.min(F.L * .16, 9);
          for (const e of [-1, 1]) {g.strokeRect(e > 0 ? X(fl - bd) : X(-fl), Y(-bw / 2), bd * k, bw * k);g.beginPath();g.arc(X(e * (fl - bd * .75)), Y(0), line, 0, Math.PI * 2);g.fillStyle = '#f2f2ee';g.fill();}
        } else {
          g.fillStyle = '#3c5f86';g.fillRect(0, 0, w, h);const fl = F.L / 2, fw = F.W / 2;g.fillStyle = '#b4553a';g.fillRect(X(-fl), Y(-fw), F.L * k, F.W * k);
          for (let i = 0; i < 900; i++) {g.fillStyle = `rgba(0,0,0,${Math.random() * .08})`;g.fillRect(Math.random() * w, Math.random() * h, 2, 2);}
          g.strokeStyle = '#f4f1e8';g.lineWidth = line;g.strokeRect(X(-fl), Y(-fw), F.L * k, F.W * k);g.beginPath();g.moveTo(X(0), Y(-fw));g.lineTo(X(0), Y(fw));g.stroke();
          g.beginPath();g.arc(X(0), Y(0), 1.8 * k, 0, Math.PI * 2);g.stroke();
          for (const e of [-1, 1]) {
            const rim = e * F.hoops.rimU, base = e * fl;g.fillStyle = '#2f4f75';g.fillRect(Math.min(X(base), X(base - e * 5.8)), Y(-2.45), 5.8 * k, 4.9 * k);g.strokeRect(Math.min(X(base), X(base - e * 5.8)), Y(-2.45), 5.8 * k, 4.9 * k);
            g.beginPath();g.arc(X(base - e * 5.8), Y(0), 1.8 * k, e > 0 ? Math.PI / 2 : -Math.PI / 2, e > 0 ? Math.PI * 1.5 : Math.PI / 2);g.stroke();
            const R3 = Math.min(F.hoops.three, fw - .3), side = Math.min(fw - .9, R3), a = Math.asin(clamp(side / F.hoops.three, -1, 1));
            g.beginPath();if (F.hoops.three <= fw - .3) g.arc(X(rim), Y(0), F.hoops.three * k, e > 0 ? Math.PI - a : -a, e > 0 ? Math.PI + a : a);
            else g.arc(X(rim), Y(0), F.hoops.three * k, e > 0 ? Math.PI - a : -a, e > 0 ? Math.PI + a : a);g.stroke();
            const cu = rim - e * Math.cos(a) * F.hoops.three;for (const s of [-1, 1]) {g.beginPath();g.moveTo(X(base), Y(s * side));g.lineTo(X(cu), Y(s * side));g.stroke();}
          }
        }
      });
    }

    // ---------------- Building a court near you ----------------
    function build(C) {
      const F = C.F, L = F.L + 2 * MARGIN, Wd = F.W + 2 * MARGIN;
      let hi = -1e9, lo = 1e9;for (let i = 0; i <= 10; i++) for (let j = 0; j <= 6; j++) {const [x, s] = fromC(C, (i / 10 - .5) * L, (j / 6 - .5) * Wd), h = ground(x, s);hi = Math.max(hi, h);lo = Math.min(lo, h);}
      const Y0 = hi + .03;C.Y0 = Y0;
      const g = new T.Group();g.name = `Court: ${C.name}`;g.position.set(C.c[0], Y0, C.c[1]);g.rotation.y = Math.atan2(-C.u[1], C.u[0]);root.add(g);
      // the slab: its top is the field (the markings), its sides go into the ground
      const tex = markings(C, L, Wd), deep = Y0 - lo + .35, side = C.kind === 'f' ? kerb : asphaltSide;
      const top = mk({map: tex, roughness: C.kind === 'f' ? .95 : .85}), slab = new T.Mesh(new T.BoxGeometry(L, deep, Wd), [side, side, top, side, side, side]);
      slab.position.y = -deep / 2;slab.receiveShadow = true;slab.userData.noMerge = true;g.add(slab);
      const parts = new T.Group();g.add(parts);const solids = [];
      const post = (u, v, h, r, mat = white) => {const m = new T.Mesh(new T.CylinderGeometry(r, r, h, 10), mat);m.position.set(u, h / 2, v);m.castShadow = true;parts.add(m);return m;};
      const solidAt = (u, v, r, h) => {const pts = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => {const w = cToW(C, u + a, v + b);return {x: w.x, z: w.z};});solids.push({points: pts, minY: Y0 - .5, maxY: Y0 + h, kind: 'post'});};
      if (F.goals) {
        const G = F.goals;
        for (const e of [-1, 1]) {
          const gu = e * F.L / 2;
          for (const s of [-1, 1]) {post(gu, s * G.w / 2, G.h, .06);solidAt(gu, s * G.w / 2, .07, G.h);post(gu + e * G.d, s * G.w / 2, G.h * .8, .025, grey);}
          const bar = new T.Mesh(new T.CylinderGeometry(.06, .06, G.w + .12, 10), white);bar.rotation.x = Math.PI / 2;bar.position.set(gu, G.h, 0);parts.add(bar);
          // the net: back, top, two sides (one texture, see-through)
          const net = new T.Group();parts.add(net);
          const back = new T.Mesh(new T.PlaneGeometry(G.w, G.h * .8), netMat);back.rotation.y = Math.PI / 2;back.position.set(gu + e * G.d, G.h * .4, 0);
          const roof = new T.Mesh(new T.PlaneGeometry(G.d, G.w), netMat);roof.rotation.x = -Math.PI / 2;roof.rotation.z = 0;roof.position.set(gu + e * G.d / 2, G.h * .9, 0);
          for (const m of [back, roof]) {m.material.map.repeat.set(1, 1);net.add(m);}
          for (const s of [-1, 1]) {const sd = new T.Mesh(new T.PlaneGeometry(G.d, G.h * .9), netMat);sd.position.set(gu + e * G.d / 2, G.h * .45, s * G.w / 2);net.add(sd);}
        }
        netTex.repeat.set(6, 3);
      } else {
        const H = F.hoops;
        for (const e of [-1, 1]) {
          const pu = e * (F.L / 2 + .9);post(pu, 0, 3.4, .08, grey);solidAt(pu, 0, .12, 3.4);
          const arm = new T.Mesh(new T.BoxGeometry(Math.abs(pu - e * H.boardU), .1, .1), grey);arm.position.set((pu + e * H.boardU) / 2, 3.3, 0);parts.add(arm);
          const board = new T.Mesh(new T.BoxGeometry(.04, H.bh, H.bw), white);board.position.set(e * (H.boardU + .02), H.by + H.bh / 2, 0);board.castShadow = true;parts.add(board);
          const sq = new T.Mesh(new T.BoxGeometry(.01, .45, .59), mk({color: 0xc62828, roughness: .5}));sq.position.set(e * (H.boardU - .005), H.y + .22, 0);parts.add(sq);
          const rim = new T.Mesh(new T.TorusGeometry(H.R, .012, 6, 24), orange);rim.rotation.x = Math.PI / 2;rim.position.set(e * H.rimU, H.y, 0);parts.add(rim);
          const brk = new T.Mesh(new T.BoxGeometry(.15, .03, .1), orange);brk.position.set(e * (H.boardU - .075), H.y, 0);parts.add(brk);
          const net = new T.Mesh(new T.CylinderGeometry(H.R, H.R * .6, .42, 12, 1, true), netMat);net.position.set(e * H.rimU, H.y - .21, 0);parts.add(net);
        }
      }
      if (lib && lib.mergeStatic) lib.mergeStatic(parts);
      const ball = new T.Mesh(ballGeo[C.kind], ballMat[C.kind]);ball.castShadow = true;ball.position.set(0, F.ball.r, 0);ball.userData.noMerge = true;g.add(ball);
      const fp = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {const w = cToW(C, a * L / 2, b * Wd / 2);return {x: w.x, z: w.z};});
      const floors = [{name: C.name, points: fp, y: Y0, ceilingHeight: 40, surfaceKind: C.kind === 'f' ? 'grass' : 'asphalt'}];
      if (o.onFloors) o.onFloors(C.id, floors, true);if (o.onSolids) o.onSolids(C.id, solids, true);
      C.built = {g, ball, tex, top, floors, solids, B: BG.ball(C.kind), key: null, roll: 0};
    }
    function free(C) {
      const b = C.built;if (!b) return;if (o.onFloors) o.onFloors(C.id, b.floors, false);if (o.onSolids) o.onSolids(C.id, b.solids, false);
      root.remove(b.g);b.g.traverse(m => {if (m.geometry && !Object.values(ballGeo).includes(m.geometry)) m.geometry.dispose();});
      if (b.tex) b.tex.dispose();b.top.dispose();C.built = null;
    }
    function keepBuilt(p) {
      if (!p) return;const l = toL(p.x, p.z);
      for (const C of courts) {const d = Math.hypot(l.x - C.c[0], l.s - C.c[1]);if (!C.built && d < NEAR) build(C);else if (C.built && d > FAR && !(S && S.C === C)) free(C);}
    }

    // ---------------- Playing ----------------
    const doc = typeof document !== 'undefined' ? document : null, hud = doc ? Object.assign(doc.createElement('div'), {className: 'game-card', id: 'courtHud'}) : null;
    if (hud) {hud.hidden = true;doc.body.appendChild(hud);}
    const game = {name: 'Ball court', music: 'main', walk: true, active: false, courts};
    let S = null;// {C, team, m, start, goals, touch, held, solo, charge, msg, cool, outT, goalT, lastTouchMine}
    const myId = '__me';
    const statesOn = C => {const out = [];for (const r of (o.peers ? o.peers() : [])) {const g = r.st && BG.readNet(r.st.golf);if (g && g.court === C.i) out.push({id: r.id, name: r.name, r, bc: g});}return out;};
    const fieldAt = p => {const l = toL(p.x, p.z);for (const C of courts) {if (!C.built) continue;const q = toC(C, l.x, l.s);if (BG.inField(C.F, q.u, q.v, 3) && Math.abs(p.y - C.Y0) < 2.5) return C;}return null;};
    game.near = p => {
      const C = fieldAt(p);if (!C) return null;const ps = statesOn(C).filter(x => !x.bc.solo), what = C.kind === 'f' ? 'Football' : 'Basketball';
      return ps.length ? `□ Join the ${what.toLowerCase()} match at ${C.name} (${ps.length} playing, first to ${BG.TARGET})` : `□ ${what} at ${C.name}: score ${BG.TARGET} before 3 minutes are up`;
    };
    game.start = p => {
      const C = fieldAt(p) || courts[0], others = statesOn(C).filter(x => !x.bc.solo), t = nowS();
      const m = others.length ? Math.max(...others.map(x => x.bc.m)) : 1, team = others.length ? BG.pickTeam(others.filter(x => x.bc.m === m).map(x => x.bc)) : 0;
      const start = others.length ? (BG.matchScore(others, C.i, m).start || t) : t;
      S = {C, team, m, start, goals: [0, 0], touch: null, held: false, solo: others.length ? null : new BG.Solo(), charge: 0, meterT: 0, msg: '', cool: 0, outT: 0, goalT: 0, mine: false, wonT: 0, speed: 0, px: p.x, pz: p.z};
      const b = C.built;if (b) {const lt = BG.latestTouch(others, C.i, m);if (lt && !lt.held) {b.B = BG.ballAt(lt.touch, t, C.F);b.key = lt.touch[0];} else if (!lt) {b.B = BG.ball(C.kind);S.touch = [t, 0, C.F.ball.r, 0, 0, 0, 0];b.key = t;}}
      game.active = true;S.msg = S.solo ? `Score ${BG.TARGET} as fast as you can` : `You play for ${S.team ? 'the blue' : 'the red'} team: attack the ${BG.attackEnd(S.team) > 0 ? 'far' : 'near'} ${C.kind === 'f' ? 'goal' : 'hoop'}`;
      const end = BG.attackEnd(S.team), stand = cToW(C, -end * 3, 0), y = C.Y0;
      return {x: stand.x, z: stand.z, y, yaw: cToYaw(C, stand.x, stand.z, end, 0)};
    };
    game.stop = () => {
      if (S && S.solo && !S.solo.done && S.solo.goals) {/* not finished: no record */}
      game.active = false;S = null;if (hud) hud.hidden = true;
    };
    const ballWorld = (C, B) => cToW(C, B.u, B.v);
    // where a held ball is: at the holder's feet (football) or bouncing at their side (basketball)
    function heldBall(C, x, z, yaw, t) {
      const q = wToC(C, x, z), f = yawToC(C, x, z, yaw), r = C.F.ball.r;
      if (C.kind === 'f') return {u: q.u + f.du * .55, v: q.v + f.dv * .55, y: r};
      const side = {du: -f.dv, dv: f.du};return {u: q.u + f.du * .35 + side.du * .3, v: q.v + f.dv * .35 + side.dv * .3, y: r + Math.abs(Math.sin(t * Math.PI * 2.1)) * .85};
    }
    function newTouch(B, held = false) {S.touch = [nowS(), B.u, B.y, B.v, B.vu, B.vy, B.vv];S.held = held;S.mine = true;}
    game.update = (dt, inp, camera) => {
      if (!S) return {done: 'Ball game over.'};
      const C = S.C, F = C.F, raw = inp.raw || {pressed: new Set(), held: {}, released: new Set()}, t = nowS(), p = inp.at;
      if (!C.built) build(C);const b = C.built;
      {const q = wToC(C, p.x, p.z);if (!BG.inField(F, q.u, q.v, 20) || Math.abs(p.y - C.Y0) > 6) {game.stop();return {done: 'You left the court.'};}}
      if (inp.cancel) {const m = S.solo ? (S.solo.goals ? `Stopped at ${S.solo.goals} of ${BG.TARGET}.` : 'Ball game over.') : 'You left the match.';game.stop();return {done: m};}
      // my speed (for the kick and the avatar's legs)
      const vx = (p.x - S.px) / Math.max(dt, 1e-3), vz = (p.z - S.pz) / Math.max(dt, 1e-3);S.speed = S.speed * .8 + Math.hypot(vx, vz) * .2;S.px = p.x;S.pz = p.z;
      const others = statesOn(C), team = others.filter(x => !x.bc.solo);
      // someone came: from alone to a match; everyone left: back to alone
      if (S.solo && team.length) {S.solo = null;S.m = Math.max(S.m, ...team.map(x => x.bc.m));S.team = BG.pickTeam(team.filter(x => x.bc.m === S.m).map(x => x.bc));S.goals = [0, 0];S.start = BG.matchScore(team, C.i, S.m).start || t;S.msg = `${team[0].name} is here: a match, first to ${BG.TARGET}`;}
      // the ball: the newest touch (mine or theirs)
      const theirs = BG.latestTouch(team.length ? team : [], C.i, S.m), mineT = S.touch ? S.touch[0] : 0;
      let holder = null;
      if (theirs && theirs.touch[0] > mineT) {
        S.mine = false;S.held = false;
        if (theirs.held) {const r = others.find(x => x.id === theirs.id).r, sp = r.st.p || [0, 0, 0];holder = r;const h = heldBall(C, sp[0], sp[2], r.st.y || 0, t);Object.assign(b.B, h, {vu: 0, vv: 0, vy: 0});b.key = 'held';}
        else if (b.key !== theirs.touch[0]) {b.B = BG.ballAt(theirs.touch, t, F);b.key = theirs.touch[0];}
        else stepAll(b.B, dt, F, false);
      } else if (S.held) {const h = heldBall(C, p.x, p.z, inp.yaw, t);Object.assign(b.B, h, {vu: 0, vv: 0, vy: 0});}
      else stepAll(b.B, dt, F, S.mine);
      S.cool = Math.max(0, S.cool - dt);
      // run onto a loose ball (or close to the holder's) and it is yours
      const me = wToC(C, p.x, p.z), B = b.B, dh = Math.hypot(B.u - me.u, B.v - me.v);
      if (!S.held && S.cool <= 0 && !S.goalT && !S.outT) {
        const reach = C.kind === 'f' ? .75 : .85, low = C.kind === 'f' ? .5 : 1.6;
        const ok = holder ? dh < .7 && t - theirs.touch[0] > .8 : dh < reach && B.y < low;
        if (ok) {const h = heldBall(C, p.x, p.z, inp.yaw, t);Object.assign(B, h, {vu: 0, vv: 0, vy: 0, inNet: 0, out: false});newTouch(B, true);sfx(C.kind === 'f' ? 'hit' : 'thud', {gain: .3});if (holder) S.msg = `You took the ball from ${holder.name}`;}
      }
      // kick, shoot, pass
      const end = S.solo ? (yawToC(C, p.x, p.z, inp.yaw).du >= 0 ? 1 : -1) : BG.attackEnd(S.team);
      if (raw.pressed && raw.pressed.has('square')) {S.charging = true;S.meterT = 0;}
      if (S.charging && raw.held && raw.held.square) {S.meterT += dt;S.charge = Math.min(1, S.meterT / 1.0);}
      const letGo = S.charging && !(raw.held && raw.held.square);
      if (letGo) {S.charging = false;if (S.held || (C.kind === 'f' && dh < 1.1 && B.y < .6)) shoot(C, p, inp, end, t);else S.msg = C.kind === 'f' ? 'Get to the ball first' : 'Get the ball first: walk onto it';S.charge = 0;}
      if (raw.pressed && raw.pressed.has('cross') && (S.held || (C.kind === 'f' && dh < 1.1 && B.y < .6))) {raw.pressed.delete('cross');pass(C, p, inp);}
      if (raw.pressed && raw.pressed.has('triangle')) {raw.pressed.delete('triangle');if (S.solo) {S.solo = new BG.Solo();S.goals = [0, 0];resetBall(C, 0, t);S.msg = 'New game';}}
      // goals and baskets (counted by the last toucher's computer), the ball out
      if (S.goalT) {S.goalT -= dt;if (S.goalT <= 0) {S.goalT = 0;if (C.kind === 'f') resetBall(C, 0, t);else if (!BG.inField(F, B.u, B.v)) resetBall(C, 0, t, clamp(B.u, -F.L / 2 + 1, F.L / 2 - 1), clamp(B.v, -F.W / 2 + .6, F.W / 2 - .6));}}
      if (S.outT) {S.outT -= dt;if (S.outT <= 0) {S.outT = 0;const u = clamp(B.u, -F.L / 2 + 1, F.L / 2 - 1), v = clamp(B.v, -F.W / 2 + .6, F.W / 2 - .6);resetBall(C, 0, t, u, v);S.msg = 'Out: the ball is back on the line';}}
      // the match
      if (S.solo) {
        S.solo.tick(dt);
        if (S.solo.done && !S.wonT) {
          S.wonT = 6;const s = S.solo, kind = C.kind, best = BG.record(save, kind, s);persist();
          if (s.won) {S.msg = `${BG.TARGET} in ${fmt(s.t)}!${best ? ' A new record.' : ''}`;if (o.earn) o.earn(30, `${kind === 'f' ? 'Football' : 'Basketball'}: ${BG.TARGET} in ${fmt(s.t)}`);sfx('cheer');}
          else S.msg = `Time is up: ${s.goals} of ${BG.TARGET}.${best ? ' Your best so far.' : ''}`;
        }
        if (S.wonT) {S.wonT -= dt;if (S.wonT <= 0) {S.wonT = 0;S.solo = new BG.Solo();resetBall(C, 0, t);S.msg = 'Again!';}}
      } else {
        const all = [...team, {id: myId, bc: BG.readNet(game.net())}], ms = BG.matchScore(all, C.i, S.m, t);S.score = ms.score;S.mstart = ms.start;
        if (ms.winner !== null && !S.wonT) {
          S.wonT = 6;const mine = ms.winner === S.team;S.msg = ms.winner < 0 ? `A draw, ${ms.score[0]}–${ms.score[1]}` : mine ? `Your team wins ${ms.score[S.team]}–${ms.score[1 - S.team]}!` : `The other team wins ${ms.score[1 - S.team]}–${ms.score[S.team]}`;
          if (mine) {save[C.kind].wins++;persist();if (o.earn) o.earn(60, `${C.kind === 'f' ? 'Football' : 'Basketball'} match won`);sfx('cheer');}
        }
        if (S.wonT) {S.wonT -= dt;if (S.wonT <= 0) {S.wonT = 0;S.m++;S.goals = [0, 0];S.start = t;resetBall(C, 0, t);S.msg = 'A new match';}}
      }
      renderHud(C, t);
      return {walk: true};
    };
    // the ball moves on, and what happens to it (only the last toucher counts goals and puts the ball back)
    function stepAll(B, dt, F, mine) {
      let n = Math.max(1, Math.ceil(dt * 120));const h = dt / n;
      for (; n > 0; n--) for (const e of BG.stepBall(B, h, F)) {
        if (e.type === 'bounce' && e.v > 1.5) sfx('thud', {gain: Math.min(.5, e.v / 10)});
        if (e.type === 'post') sfx('pole', {gain: .5});if (e.type === 'rim') sfx('pole', {gain: .35});if (e.type === 'board') sfx('thud', {gain: .4});
        if (!mine || !S) continue;
        if (e.type === 'goal' || e.type === 'basket') scored(e);
        if (e.type === 'out' && !S.goalT && !S.outT) S.outT = 1.2;
      }
    }
    function scored(e) {
      const C = S.C, pts = e.pts || 1, word = C.kind === 'f' ? 'GOAL' : pts === 3 ? 'Basket from far out' : 'Basket';sfx(C.kind === 'f' ? 'cheer' : 'swish');
      if (S.solo) {S.solo.score(1);S.msg = `${word}! ${S.solo.goals} of ${BG.TARGET}`;}
      else {const by = e.end === BG.attackEnd(0) ? 0 : 1;S.goals[by]++;S.msg = by === S.team ? `${word} for your team!` : 'An own goal…';}
      S.goalT = C.kind === 'f' ? 2.2 : 1.6;
      void pts;
    }
    function resetBall(C, _end, t, u = 0, v = 0) {const b = C.built;if (!b) return;b.B = BG.ball(C.kind, {u, v});b.key = t;newTouch(b.B, false);S.held = false;S.cool = .4;}
    function shoot(C, p, inp, end, t) {
      const b = C.built, B = b.B, f = yawToC(C, p.x, p.z, inp.yaw), power = clamp(S.charge, .05, 1);
      if (C.kind === 'f') {
        // a little help toward the goal you face
        const me = wToC(C, p.x, p.z), gu = end * C.F.L / 2, du = gu - me.u, dv = -me.v, dn = Math.hypot(du, dv) || 1;
        let a = Math.atan2(f.dv, f.du);const want = Math.atan2(dv / dn, du / dn);if (Math.abs(((want - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < .35 && dn < 40) a = a * .55 + want * .45;
        if (!S.held) {B.u = me.u + f.du * .5;B.v = me.v + f.dv * .5;}B.y = C.F.ball.r + .01;
        BG.kick(B, Math.cos(a), Math.sin(a), power * (1 - (inp.drunk || 0) * .2), inp.alt ? .75 : power * .22);
        sfx('hit', {gain: .4 + power * .5});S.msg = inp.alt ? 'Chip!' : power > .8 ? 'A hard shot!' : 'Shot';
      } else {
        const me = wToC(C, p.x, p.z), hoopEnd = S.solo ? (Math.abs(me.u - C.F.hoops.rimU) < Math.abs(me.u + C.F.hoops.rimU) ? 1 : -1) : end;
        const m = BG.shotMeter(S.meterT), err = BG.meterError(m, Math.random, inp.drunk || 0);
        const v = BG.shotFor(C.F, {u: B.u, v: B.v, y: 2.15}, hoopEnd, err);B.y = 2.15;B.vu = v.vu;B.vv = v.vv;B.vy = v.vy;B.from = {u: me.u, v: me.v};B.inNet = 0;B.out = false;
        S.msg = Math.abs(m - .78) < .07 ? 'Perfect release' : m < .71 ? 'Early: short' : 'Late: long';sfx('swish', {gain: .2});
      }
      newTouch(B, false);S.cool = .55;
    }
    function pass(C, p, inp) {
      const b = C.built, B = b.B, f = yawToC(C, p.x, p.z, inp.yaw), me = wToC(C, p.x, p.z);
      if (C.kind === 'f') {if (!S.held) {B.u = me.u + f.du * .5;B.v = me.v + f.dv * .5;}BG.kick(B, f.du, f.dv, .2, .03);sfx('hit', {gain: .35});}
      else {B.u = me.u + f.du * .5;B.v = me.v + f.dv * .5;B.y = 1.3;B.vu = f.du * 8;B.vv = f.dv * 8;B.vy = 1.6;B.inNet = 0;B.out = false;B.from = null;sfx('thud', {gain: .3});}
      newTouch(B, false);S.cool = .5;S.msg = 'Pass';
    }
    const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    function renderHud(C, t) {
      if (!hud) return;hud.hidden = false;const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]), what = C.kind === 'f' ? 'Football' : 'Basketball';
      let head;
      if (S.solo) head = `<b>${what} · ${S.solo.goals} of ${BG.TARGET} · ${fmt(S.solo.left)} left</b>`;
      else {const sc = S.score || [0, 0], left = Math.max(0, BG.LIMIT - (t - (S.mstart || S.start)));head = `<b>${what} · <span style="color:#ff8a80">Red ${sc[0]}</span> – <span style="color:#82b1ff">${sc[1]} Blue</span> · ${fmt(left)}</b>`;}
      const rec = save[C.kind], best = rec.best ? `best ${fmt(rec.best)}` : rec.most ? `best ${rec.most} goals` : 'no record yet';
      const m = C.kind === 'b' && S.charging ? BG.shotMeter(S.meterT) : S.charge;
      const bar = S.charging ? `<span class="meter"><u style="width:${Math.round(m * 100)}%;${C.kind === 'b' ? (Math.abs(m - .78) < .07 ? 'background:#7ee787' : 'background:#ffd27a') : ''}"></u></span>` : '';
      const help = C.kind === 'f' ? 'Run onto the ball to dribble · hold □, let go: shoot (hold L2 too: a chip) · ✕ pass · R2 run · △ new game · ○ quit'
        : 'Walk onto the ball to dribble · hold □, let go in the green: shoot · ✕ pass · R2 run · △ new game · ○ quit';
      hud.innerHTML = `${head}<span>${esc(C.name)}${S.solo ? ' · alone against the clock · ' + best : ` · you are ${S.team ? 'blue' : 'red'}`}</span>${bar}<small>${esc(S.msg)}</small><small>${help}</small>`;
    }
    // third person: the camera behind you, a little above
    game.afterFoot = (camera, player) => {
      if (!S) return;const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = -fz, rz = fx, pt = clamp(player.pitch, -.6, .6), up = 2.4 - pt * 1.6;
      camera.position.set(player.x - fx * 4.2 + rx * .75, player.feet + up, player.z - fz * 4.2 + rz * .75);camera.lookAt(player.x + fx * 4 + rx * .25, player.feet + .5 + pt * 3, player.z + fz * 4 + rz * .25);
    };
    game.poseOwn = player => S ? {x: player.x, y: player.feet, z: player.z, yaw: player.yaw, stance: 'stand', speed: S.speed} : null;
    // what others see: st.golf
    game.net = () => S ? BG.netState({court: S.C.i, m: S.m, team: S.team, goals: S.goals, start: S.start, touch: S.touch, held: S.held && S.mine, solo: !!S.solo}) : null;
    // every built court's ball (other players' too), and building courts near you
    game.tickRemote = (dt, p) => {
      keepBuilt(p);const t = nowS();
      for (const C of courts) {
        const b = C.built;if (!b) continue;
        if (!(S && S.C === C)) {
          const ps = statesOn(C), lt = BG.latestTouch(ps.filter(x => !x.bc.solo).length ? ps.filter(x => !x.bc.solo) : ps, C.i, Math.max(0, ...ps.map(x => x.bc.m)));
          if (lt && lt.held) {const r = ps.find(x => x.id === lt.id).r, sp = r.st.p || [0, 0, 0];Object.assign(b.B, heldBall(C, sp[0], sp[2], r.st.y || 0, t));}
          else if (lt) {if (b.key !== lt.touch[0]) {b.B = BG.ballAt(lt.touch, t, C.F);b.key = lt.touch[0];} else stepAll(b.B, dt, C.F, false);}
        }
        const B = b.B, d = Math.hypot(B.vu, B.vv);b.ball.position.set(B.u, B.y, B.v);
        if (d > .01) {b.roll += d * dt / C.F.ball.r;b.ball.rotation.set(0, Math.atan2(-B.vv, B.vu), 0);b.ball.rotateZ(-b.roll);}
      }
    };
    game.poi = () => {
      legend();
      return courts.map(C => ({x: C.c[0], s: C.c[1], label: `${C.name}: ${C.kind === 'f' ? 'football' : 'basketball'}`, glyph: C.kind === 'f' ? '⚽' : '🏀', color: C.kind === 'f' ? '#2e7d32' : '#e65100', kind: 'court', zoomLabel: 2}));
    };
    const legend = () => {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.courts-legend')) return;
      const s = document.createElement('span');s.className = 'courts-legend';s.innerHTML = '<i class="lg" style="background:#2e7d32"></i>Football pitch (⚽) and basketball court (🏀): □ on the field to play';
      box.insertBefore(s, box.querySelector('small'));
    };
    game.test = {get S() {return S;}, courts, save: () => save, build, free, toC, fromC, wToC, cToW, court: name => courts.find(C => C.name.includes(name)),
      // put the ball where you like (for tests): u, v in the court frame, and a kick
      shoot: (u, v, end = 1, err = {}) => {if (!S) return null;const b = S.C.built, B = BG.ball(S.C.kind, {u, v}), w = BG.shotFor(S.C.F, {u, v, y: 2.15}, end, err);Object.assign(B, {y: 2.15, vu: w.vu, vv: w.vv, vy: w.vy, from: {u, v}});b.B = B;newTouch(B, false);return w;},
      ball: (u, v, vu = 0, vv = 0, vy = 0) => {if (!S) return;const b = S.C.built;b.B = BG.ball(S.C.kind, {u, v});Object.assign(b.B, {vu, vv, vy});if (vy) b.B.y = .5;newTouch(b.B, false);}};
    return game;
  }
  return {create};
});

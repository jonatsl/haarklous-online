/* Ullevaal stadion and the penalty shoot-out (issue #254, idea 12).
 * The map had the stadium as one plain 6 m block over the pitch (game-city-places.js takes it out of its tile); this builds a simple
 * stadium at the real place (OSM ways 43222619 and 181769523): the pitch with its lines, four stands with a roof and corner stands,
 * the open north-east corner as the way in. Built when you come near, freed when you go.
 * On the pitch, at the penalty spot in front of the east goal: □ starts a shoot-out. Five penalties against the keeper (aim with the
 * left stick or the mouse, hold R2 / the left button for power and let go in the green), then you in goal for five (stick and ✕ to
 * dive, at the right moment). The keeper learns your favourite corner (CityPlaces.keeperDive). Level after five: sudden death.
 * Match day (Saturdays and Sundays 12–22, Oslo time): the stands are full, flags on the roof, the crowd's noise.
 * Stadium frame: x along the pitch (east goal at +x), z across (+z = right when you face the east goal), y up from the pitch.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameUllevaal = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const NEAR = 650, FAR = 760;// (the plain block is gone from the tile: the stadium is built well before the tile's buildings show)
  const A0 = 59, B0 = 41, A1 = 88, B1 = 70, LOW = 1.3, HIGH = 19, ROOF = 24;// the stands: inner edge, outer edge, heights
  const GATE = {a: 74, b: 56};// the walk in: along the diagonal of the open corner

  function create(K) {
    const {T, lib, CP, ctx, mk, canvasTex, toW, yAt, sfx, hud, esc, freeGroup} = K, S = CP.STADIUM, G = CP.GOAL;
    const nowMs = () => (ctx.now ? ctx.now() : Date.now());
    const u = S.u, v = [-u[1], u[0]], c = S.c;
    const at = (a, b) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];// stadium frame -> local map
    const frame = (x, s) => {const dx = x - c[0], ds = s - c[1];return {a: dx * u[0] + ds * u[1], b: dx * v[0] + ds * v[1]};};
    const SPOT = {a: S.L / 2 - G.spot, b: 0}, GX = S.L / 2;
    let st = null;// the built stadium

    // ---------------- Textures ----------------
    function pitchTex() {
      return canvasTex(1024, 720, (g, w, h) => {
        const sx = w / (2 * (A0 + 1)), sz = h / (2 * (B0 + 1)), X = a => (a + A0 + 1) * sx, Z = b => (b + B0 + 1) * sz;
        g.fillStyle = '#3f7a35';g.fillRect(0, 0, w, h);
        for (let k = 0; k < 18; k++) {g.fillStyle = k % 2 ? '#46853b' : '#3c7432';g.fillRect(X(-S.L / 2 + k * S.L / 18), Z(-S.W / 2), S.L / 18 * sx + 1, S.W * sz);}
        g.strokeStyle = '#f4f4ee';g.lineWidth = Math.max(2, .12 * sx);
        g.strokeRect(X(-S.L / 2), Z(-S.W / 2), S.L * sx, S.W * sz);g.beginPath();g.moveTo(X(0), Z(-S.W / 2));g.lineTo(X(0), Z(S.W / 2));g.stroke();
        g.beginPath();g.ellipse(X(0), Z(0), 9.15 * sx, 9.15 * sz, 0, 0, 7);g.stroke();
        for (const e of [-1, 1]) {
          const x0 = e * S.L / 2;
          g.strokeRect(Math.min(X(x0), X(x0 - e * 16.5)), Z(-20.16), 16.5 * sx, 40.32 * sz);g.strokeRect(Math.min(X(x0), X(x0 - e * 5.5)), Z(-9.16), 5.5 * sx, 18.32 * sz);
          g.fillStyle = '#f4f4ee';g.beginPath();g.ellipse(X(x0 - e * 11), Z(0), .25 * sx, .25 * sz, 0, 0, 7);g.fill();
          g.beginPath();g.ellipse(X(x0 - e * 11), Z(0), 9.15 * sx, 9.15 * sz, 0, e > 0 ? Math.PI * .7 : -Math.PI * .3, e > 0 ? Math.PI * 1.3 : Math.PI * .3);g.stroke();
        }
        g.fillStyle = '#7d6b55';g.fillRect(0, 0, w, Z(-S.W / 2 - 2.5));g.fillRect(0, Z(S.W / 2 + 2.5), w, h);
      });
    }
    const seatTex = full => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#1b2c55';g.fillRect(0, 0, w, h);
      for (let r = 0; r < 8; r++) {g.fillStyle = '#2f3b55';g.fillRect(0, r * 32 + 26, w, 6);/* (low contrast: no shimmering stripes far off) */for (let k = 0; k < 16; k++) {
        if (full && Math.random() < .86) {const col = ['#c62828', '#f2f2f2', '#1d3b6e', '#ffd23f', '#2b2b2b', '#e86f9a', '#3a6f3a'][Math.floor(Math.random() * 7)];g.fillStyle = col;g.fillRect(k * 16 + 3, r * 32 + 8, 10, 16);g.fillStyle = '#e0b48f';g.beginPath();g.arc(k * 16 + 8, r * 32 + 6, 4, 0, 7);g.fill();}
        else {g.fillStyle = '#24418a';g.fillRect(k * 16 + 2, r * 32 + 12, 12, 12);}
      }}
    }, true);
    const facadeTex = () => canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#b9bcbf';g.fillRect(0, 0, w, h);for (let i = 0; i < 400; i++) {g.fillStyle = `rgba(60,60,60,${Math.random() * .08})`;g.fillRect(Math.random() * w, Math.random() * h, 4, 4);}
      g.fillStyle = '#5d7685';g.fillRect(0, 96, w, 40);g.fillStyle = '#8fa5b2';for (let x = 0; x < w; x += 32) g.fillRect(x, 96, 2, 40);g.fillStyle = '#9b9ea2';g.fillRect(0, 0, w, 10);
    }, true);
    const netTex = () => {const t = canvasTex(64, 64, (g, w, h) => {g.clearRect(0, 0, w, h);g.strokeStyle = 'rgba(255,255,255,.9)';g.lineWidth = 3;for (let k = 0; k <= w; k += 16) {g.beginPath();g.moveTo(k, 0);g.lineTo(k, h);g.stroke();g.beginPath();g.moveTo(0, k);g.lineTo(w, k);g.stroke();}}, true);return t;};

    // ---------------- Geometry helpers (one buffer per material) ----------------
    function sheet() {
      const pos = [], uv = [], idx = [];
      return {pos, uv, idx,
        quad(p, t) {const n = pos.length / 3;for (const q of p) pos.push(...q);for (const q of t) uv.push(...q);idx.push(n, n + 1, n + 2, n, n + 2, n + 3);},
        tri(p, t) {const n = pos.length / 3;for (const q of p) pos.push(...q);for (const q of t) uv.push(...q);idx.push(n, n + 1, n + 2);},
        geo() {const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeVertexNormals();return g;}};
    }
    // a quad with both windings (seen from either side) is not needed: each face below is wound to face the viewer

    function build() {
      const g = new T.Group();g.name = 'Ullevaal stadion';
      // the pitch level: the highest ground under the pitch and its surrounds
      let hi = -Infinity, lo = Infinity;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {const p = at(i * A0 / 3, j * B0 / 3), y = yAt(p[0], p[1]);hi = Math.max(hi, y);lo = Math.min(lo, y);}
      for (const [a, b] of [[A1, B1], [-A1, B1], [A1, -B1], [-A1, -B1], [GATE.a + 6, GATE.b + 6]]) {const p = at(a, b);lo = Math.min(lo, yAt(p[0], p[1]));}
      const y0 = hi + .08, gp = at(GATE.a + 6, GATE.b + 6), gateY = yAt(gp[0], gp[1]);
      g.position.set(c[0], y0, c[1]);g.rotation.y = Math.atan2(-u[1], u[0]);K.root.add(g);
      const stat = new T.Group();g.add(stat);
      const M = {pitch: mk({map: pitchTex(), roughness: .95}), side: mk({color: 0x5f6064, roughness: .9}), seatE: seatTex(false), seatF: seatTex(true),
        facade: mk({map: facadeTex(), roughness: .8}), roof: mk({color: 0x6c7176, roughness: .55, metalness: .4, side: T.DoubleSide}), white: mk({color: 0xf6f6f2, roughness: .4}),
        net: mk({map: netTex(), transparent: true, alphaTest: .3, side: T.DoubleSide, roughness: .9, depthWrite: false}), conc: mk({color: 0x9c9a95, roughness: .9})};
      M.seat = mk({map: M.seatE, roughness: .85});
      M.facade.map.repeat.set(1 / 8, 1 / 8);M.seatE.repeat.set(1, 1);M.seatF.repeat.set(1, 1);
      // the pitch: one slab (its top is the pitch, down into the ground at the sides)
      const slab = new T.Mesh(new T.BoxGeometry(2 * (A0 + 1), y0 - lo + 1.5, 2 * (B0 + 1)), [M.side, M.side, M.pitch, M.side, M.side, M.side]);
      slab.position.y = -(y0 - lo + 1.5) / 2;slab.receiveShadow = true;stat.add(slab);
      // the stands: sloped seats (rows along the slope), the low wall in front, the back wall up to the roof; corner stands; one corner open
      const seats = sheet(), fac = sheet(), roof = sheet(), conc = sheet(), yb = lo - y0 - 1, rows = 12, rh = (HIGH - LOW) / rows;
      // stand sides: [inner edge from, to], outward normal
      seats.quad([[-A0, LOW, B0], [A0, LOW, B0], [A0, HIGH, B1], [-A0, HIGH, B1]], [[-A0 / 4, 0], [A0 / 4, 0], [A0 / 4, rows], [-A0 / 4, rows]]);
      seats.quad([[A0, LOW, -B0], [-A0, LOW, -B0], [-A0, HIGH, -B1], [A0, HIGH, -B1]], [[A0 / 4, 0], [-A0 / 4, 0], [-A0 / 4, rows], [A0 / 4, rows]]);
      seats.quad([[A0, LOW, B0], [A0, LOW, -B0], [A1, HIGH, -B0], [A1, HIGH, B0]], [[B0 / 4, 0], [-B0 / 4, 0], [-B0 / 4, rows], [B0 / 4, rows]]);
      seats.quad([[-A0, LOW, -B0], [-A0, LOW, B0], [-A1, HIGH, B0], [-A1, HIGH, -B0]], [[-B0 / 4, 0], [B0 / 4, 0], [B0 / 4, rows], [-B0 / 4, rows]]);
      // corner stands (not the open one at +x +z)
      for (const [sa, sb] of [[-1, 1], [1, -1], [-1, -1]]) {
        const P = (a, b, y) => [sa * a, y, sb * b], q0 = P(A0, B0, LOW), qa = P(A1, B0, HIGH), qc = P(A1, B1, HIGH), qb = P(A0, B1, HIGH), flip = sa * sb < 0;
        const t1 = [q0, qa, qc], t2 = [q0, qc, qb];
        for (const t of [t1, t2]) seats.tri(flip ? t : [t[0], t[2], t[1]], [[0, 0], [2, rows], [4, rows]]);
        fac.quad(flip ? [P(A1, B0, yb), P(A1, B1, yb), P(A1, B1, ROOF), P(A1, B0, ROOF)] : [P(A1, B1, yb), P(A1, B0, yb), P(A1, B0, ROOF), P(A1, B1, ROOF)], [[0, 0], [(B1 - B0) / 8 * 8, 0], [(B1 - B0), ROOF - yb], [0, ROOF - yb]].map(p => [p[0] / 8, p[1] / 8]));
        fac.quad(flip ? [P(A1, B1, yb), P(A0, B1, yb), P(A0, B1, ROOF), P(A1, B1, ROOF)] : [P(A0, B1, yb), P(A1, B1, yb), P(A1, B1, ROOF), P(A0, B1, ROOF)], [[0, 0], [(A1 - A0) / 8, 0], [(A1 - A0) / 8, (ROOF - yb) / 8], [0, (ROOF - yb) / 8]]);
      }
      // the back walls (outside: the facade), the front walls (in front of the first row)
      const wall = (sh, a0, b0, a1, b1, ylo, yhi, uvs = 8) => {const L = Math.hypot(a1 - a0, b1 - b0);sh.quad([[a0, ylo, b0], [a1, ylo, b1], [a1, yhi, b1], [a0, yhi, b0]], [[0, 0], [L / uvs, 0], [L / uvs, (yhi - ylo) / uvs], [0, (yhi - ylo) / uvs]]);};
      wall(fac, A0, B1, -A0, B1, yb, ROOF);wall(fac, -A0, -B1, A0, -B1, yb, ROOF);wall(fac, A1, -B0, A1, B0, yb, ROOF);wall(fac, -A1, B0, -A1, -B0, yb, ROOF);
      wall(conc, -A0, B0, A0, B0, -.2, LOW, 4);wall(conc, A0, -B0, -A0, -B0, -.2, LOW, 4);wall(conc, A0, B0, A0, -B0, -.2, LOW, 4);wall(conc, -A0, -B0, -A0, B0, -.2, LOW, 4);
      // the open corner: the ends of the two stands next to it (triangles), the back walls' ends
      const endTri = (sh, p0, p1, p2) => sh.tri([p0, p1, p2], [[0, 0], [1, 0], [1, 1]]);
      endTri(conc, [A0, LOW, B0], [A0, HIGH, B1], [A0, -.2, B0]);endTri(conc, [A0, -.2, B0], [A0, HIGH, B1], [A0, yb, B1]);
      endTri(conc, [A0, LOW, B0], [A0, -.2, B0], [A1, HIGH, B0]);endTri(conc, [A0, -.2, B0], [A1, yb, B0], [A1, HIGH, B0]);
      fac.quad([[A0, HIGH, B1], [A0, ROOF, B1], [A0, ROOF, B0 + 26], [A0, HIGH, B0 + 26]], [[0, 0], [0, 1], [1, 1], [1, 0]]);
      // the roof: a ring at ROOF over the back of the stands
      const RI = 22, rq = (a, b, c2, d) => roof.quad([[a[0], ROOF + 1, a[1]], [b[0], ROOF + 1, b[1]], [c2[0], ROOF, c2[1]], [d[0], ROOF, d[1]]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      rq([-A1 + RI, B1 - RI], [A1 - RI, B1 - RI], [A1, B1], [-A1, B1]);rq([A1 - RI, -B1 + RI], [-A1 + RI, -B1 + RI], [-A1, -B1], [A1, -B1]);
      rq([A1 - RI, B1 - RI], [A1 - RI, -B1 + RI], [A1, -B1], [A1, B1]);rq([-A1 + RI, -B1 + RI], [-A1 + RI, B1 - RI], [-A1, B1], [-A1, -B1]);
      for (const [mat, sh] of [[M.seat, seats], [M.facade, fac], [M.roof, roof], [M.conc, conc]]) {const m = new T.Mesh(sh.geo(), mat);m.castShadow = m.receiveShadow = true;mat.side = T.DoubleSide;m.userData.noMerge = mat === M.seat;(mat === M.seat ? g : stat).add(m);}
      // the goals
      for (const e of [-1, 1]) {
        const x = e * GX, gg = new T.Group();gg.position.x = x;stat.add(gg);
        for (const z of [-G.w / 2 - G.post, G.w / 2 + G.post]) {const p = new T.Mesh(new T.CylinderGeometry(.06, .06, G.h + .06, 10), M.white);p.position.set(0, (G.h + .06) / 2, z);gg.add(p);}
        const bar = new T.Mesh(new T.CylinderGeometry(.06, .06, G.w + .24, 10), M.white);bar.rotation.x = Math.PI / 2;bar.position.y = G.h + .03;gg.add(bar);
        const net = new T.Mesh(new T.BoxGeometry(2, G.h, G.w + .1), M.net);net.position.set(e * 1.05, G.h / 2, 0);net.userData.noMerge = true;g.add(net);net.position.x += x;
      }
      if (lib && lib.mergeStatic) lib.mergeStatic(stat);
      // match day: flags on the roof's edge (a separate group, shown on match day)
      const flags = new T.Group();g.add(flags);
      const flagTex = canvasTex(64, 48, (f, w, h) => {f.fillStyle = '#ba0c2f';f.fillRect(0, 0, w, h);f.fillStyle = '#fff';f.fillRect(18, 0, 12, h);f.fillRect(0, 18, w, 12);f.fillStyle = '#00205b';f.fillRect(21, 0, 6, h);f.fillRect(0, 21, w, 6);});
      const flagM = mk({map: flagTex, side: T.DoubleSide, roughness: .8}), pole = new T.CylinderGeometry(.05, .05, 4, 6), cloth = new T.PlaneGeometry(1.8, 1.2);
      const flagSpots = [];for (let a = -A1 + 10; a <= A1 - 10; a += 22) flagSpots.push([a, B1 - 1], [a, -B1 + 1]);for (let b = -B1 + 14; b <= B1 - 14; b += 24) flagSpots.push([-A1 + 1, b]);
      const fl = new T.Group();for (const [a, b] of flagSpots) {const p = new T.Mesh(pole, M.white);p.position.set(a, ROOF + 2, b);fl.add(p);const f = new T.Mesh(cloth, flagM);f.position.set(a + .9, ROOF + 3.3, b);fl.add(f);}
      if (lib && lib.mergeStatic) lib.mergeStatic(fl);flags.add(fl);
      // the sign over the way in
      const signM = mk({map: canvasTex(512, 96, (f, w, h) => {f.fillStyle = '#0d2a4f';f.fillRect(0, 0, w, h);f.fillStyle = '#fff';f.font = 'bold 54px Segoe UI, Arial, sans-serif';f.textAlign = 'center';f.textBaseline = 'middle';f.fillText('ULLEVAAL STADION', w / 2, h / 2 + 3);}), emissive: 0xffffff, emissiveIntensity: .35});
      signM.emissiveMap = signM.map;
      const sign = new T.Mesh(new T.BoxGeometry(12, 2.2, .3), [M.conc, M.conc, M.conc, M.conc, signM, signM]);sign.position.set(GATE.a, (gateY - y0) + 6.5, GATE.b);sign.rotation.y = Math.PI / 4;g.add(sign);
      for (const s of [-1, 1]) {const p = new T.Mesh(new T.BoxGeometry(.4, 7.6, .4), M.conc);p.position.set(GATE.a + s * 4.2 * Math.SQRT1_2, (gateY - y0) + 3.8 - .5, GATE.b - s * 4.2 * Math.SQRT1_2);g.add(p);}
      // the way in: a ramp from the street to the pitch level
      const E = [GATE.a + 6, GATE.b + 6], rl = Math.hypot(E[0] - A0, E[1] - B0), rise = gateY - y0;
      const kOf = (a, b) => Math.max(0, Math.min(1, ((a - E[0]) * (A0 - E[0]) + (b - E[1]) * (B0 - E[1])) / (rl * rl))), hOf = (a, b) => rise * (1 - kOf(a, b));
      const WAY = [[A0, B0], [A0 + 6.4, B0], [E[0] + 3.2, E[1] - 3.2], [E[0] - 3.2, E[1] + 3.2], [A0, B0 + 6.4]];
      {const sh = sheet();for (let i = 1; i < WAY.length - 1; i++) sh.tri([WAY[0], WAY[i + 1], WAY[i]].map(([a, b]) => [a, hOf(a, b) + .03, b]), [WAY[0], WAY[i + 1], WAY[i]].map(([a, b]) => [a / 4, b / 4]));
        const m = new T.Mesh(sh.geo(), M.conc);m.receiveShadow = true;stat.add(m);}
      // walking: the pitch floor, the ramp, the stands as solids
      const W = (a, b) => {const p = at(a, b), w = toW(p[0], p[1]);return {x: w.x, z: w.z};};
      const floors = [{name: 'Ullevaal pitch', points: [W(-A0, -B0), W(A0, -B0), W(A0, B0), W(-A0, B0)], y: y0, surfaceKind: 'grass'},
        {name: 'Ullevaal way in', points: WAY.map(p => W(...p)), height: p => {const l = K.toL(p.x, p.z), f = frame(l.x, l.s);return y0 + hOf(f.a, f.b) + .03;}, surfaceKind: 'stone'}];
      const wq = (pts, y1 = y0 + ROOF) => ({points: pts.map(p => W(...p)), minY: y0 + yb, maxY: y1, kind: 'stadium'});
      const solids = [wq([[-A0, B0], [A0, B0], [A0, B1], [-A0, B1]]), wq([[-A0, -B1], [A0, -B1], [A0, -B0], [-A0, -B0]]),
        wq([[A0, -B0], [A1, -B0], [A1, B0], [A0, B0]]), wq([[-A1, -B0], [-A0, -B0], [-A0, B0], [-A1, B0]]),
        wq([[-A1, B0], [-A0, B0], [-A0, B1], [-A1, B1]]), wq([[A0, -B1], [A1, -B1], [A1, -B0], [A0, -B0]]), wq([[-A1, -B1], [-A0, -B1], [-A0, -B0], [-A1, -B0]])];
      if (ctx.floors) ctx.floors('ullevaal', floors, true);if (ctx.solids) ctx.solids.add(solids);
      st = {g, M, y0, flags, floors, solids, full: null, crowdT: 0};
      setMatch(CP.matchDay(nowMs()));
    }
    function setMatch(on) {if (!st || st.full === on) return;st.full = on;st.M.seat.map = on ? st.M.seatF : st.M.seatE;st.M.seat.needsUpdate = true;st.flags.visible = on;}
    function free() {
      if (!st) return;if (ctx.floors) ctx.floors('ullevaal', st.floors, false);if (ctx.solids) ctx.solids.remove(st.solids);
      const other = st.M.seat.map === st.M.seatF ? st.M.seatE : st.M.seatF;other.dispose();freeGroup(st.g);st = null;
    }

    // ---------------- The shoot-out ----------------
    let P = null;
    const game = {name: 'Penalties', walk: null, music: null};
    function beginShootout() {if (!st || P) return;ctx.play(game);}
    game.start = () => {
      const AV = ctx.avatars;P = {sh: new CP.Shootout(), stage: 'aim', t: 0, aim: {u: 0, h: .9}, yaw: null, pitch: null, msg: '', parts: new T.Group(), level: 1};
      st.g.add(P.parts);
      P.ball = new T.Mesh(new T.SphereGeometry(.11, 14, 10), mk({map: canvasTex(64, 32, (g, w, h) => {g.fillStyle = '#f4f4f4';g.fillRect(0, 0, w, h);g.fillStyle = '#1a1a1a';for (let k = 0; k < 6; k++) {g.beginPath();g.arc(k * 11 + 5, (k % 2) * 16 + 8, 5, 0, 7);g.fill();}}), roughness: .5}));P.parts.add(P.ball);
      P.mark = new T.Mesh(new T.TorusGeometry(.28, .04, 6, 20), mk({color: 0xffd23f, emissive: 0xffd23f, emissiveIntensity: .8}));P.mark.rotation.y = Math.PI / 2;P.parts.add(P.mark);
      P.keeper = AV ? AV.avatar(4, '', 0xf2c400) : null;P.kp = new T.Group();P.parts.add(P.kp);if (P.keeper) {P.keeper.group.rotation.y = Math.PI / 2;P.kp.add(P.keeper.group);P.keeper.pose({stance: 'stand'});}
      P.taker = AV ? AV.avatar(2, '', 0xc62828) : null;if (P.taker) {P.parts.add(P.taker.group);P.taker.group.visible = false;}
      setupShot();sfx('whistle');
      const w = toW(...at(SPOT.a - 1.5, 0));return {x: w.x, z: w.z, y: st.y0, yaw: Math.atan2(-u[0], -u[1])};
    };
    function setupShot() {
      P.stage = 'aim';P.t = 0;P.aim = {u: 0, h: .9};P.ball.position.set(SPOT.a, .11, 0);P.ball.visible = true;
      P.kp.position.set(GX - .35, 0, 0);P.kp.rotation.set(0, 0, 0);if (P.keeper) P.keeper.group.visible = true;if (P.taker) P.taker.group.visible = false;P.mark.visible = true;P.dive = null;
    }
    function setupSave() {
      P.stage = 'wait';P.t = 0;P.ball.position.set(SPOT.a, .11, 0);P.ball.visible = true;P.mark.visible = false;if (P.keeper) P.keeper.group.visible = false;P.kp.position.set(GX - .35, 0, 0);P.kp.rotation.set(0, 0, 0);
      P.shot = CP.aiShot(Math.random, P.level);P.dive = null;P.gk = {z: 0, y: 0, roll: 0};
      if (P.taker) {P.taker.group.visible = true;const lean = (P.shot.tell - 1) * 1.1;P.taker.group.position.set(SPOT.a - 3, 0, -lean);P.taker.group.rotation.y = -Math.PI / 2 + Math.atan2(-lean, 3) * .5;P.taker.pose({stance: 'stand'});}
    }
    const meterHtml = ch => `<span class="meter"><i style="left:62%;width:20%"></i><u style="width:${Math.round(ch * 100)}%"></u></span>`;
    function score() {const [a, b] = P.sh.score;return `<b>⚽ You ${a} – ${b} Them</b><small>${P.sh.suddenDeath ? 'Sudden death' : `${P.sh.phase === 'save' ? 'In goal' : 'Penalty'} ${Math.min(5, P.sh.round + 1)} of 5`}</small>`;}
    function result(r, mine) {
      const text = {goal: mine ? 'GOAL!' : 'Goal…', save: mine ? 'Saved by the keeper' : 'SAVED!', post: 'Off the post!', wide: 'Wide!', over: 'Over the bar!'}[r];
      P.msg = text;P.stage = mine ? 'result' : 'saved';P.t = 0;
      if ((r === 'goal') === mine) {sfx('cheer');if (st.full) sfx('crowd');} else sfx(r === 'post' ? 'pole' : r === 'save' ? 'thud' : 'shush');
    }
    game.update = (dt, inp) => {
      if (!P || !st) return {done: ' '};
      P.t += dt;const raw = inp.raw || {pressed: new Set()}, mv = inp.move || {x: 0, y: 0};
      if (inp.cancel && P.stage !== 'end') {endGame(false, true);return {done: 'You left the shoot-out.'};}
      let cam = null;
      if (P.stage === 'aim' || P.stage === 'flight' || P.stage === 'result') {
        if (P.stage === 'aim') {
          if (P.yaw === null) {P.yaw = inp.aimYaw;P.pitch = inp.aimPitch;}
          P.aim.u = Math.max(-4.6, Math.min(4.6, P.aim.u + mv.x * 3.2 * dt - (inp.aimYaw - P.yaw) * 9));P.aim.h = Math.max(0, Math.min(3.3, P.aim.h - mv.y * 2.4 * dt + (inp.aimPitch - P.pitch) * 7));
          P.yaw = inp.aimYaw;P.pitch = inp.aimPitch;P.mark.position.set(GX, P.aim.h + .15, P.aim.u);
          hud(`${score()}<small>Aim: the left stick or the mouse · hold R2 / the left button and let go in the green · ○ leave</small>${meterHtml(inp.charge || 0)}`);
          if (inp.release) {
            const pw = inp.power, sweet = pw < .62 ? (.62 - pw) * 2.2 : pw > .82 ? (pw - .82) * 4 : 0;
            P.flight = CP.shotFlight({u: P.aim.u, h: P.aim.h, power: pw, sweet}, Math.random);P.side = CP.sideOf(P.aim.u);P.dive = CP.keeperDive(P.sh.history, Math.random);
            P.res = CP.shotOutcome(P.flight, P.dive, Math.random);P.stage = 'flight';P.t = 0;P.dur = Math.max(.5, P.flight.time * 1.5);P.mark.visible = false;sfx('hit');
          }
        } else if (P.stage === 'flight') {
          const k = Math.min(1, P.t / P.dur), f = P.flight, d = P.dive, kk = Math.max(0, Math.min(1, (P.t - .08) / .35));
          const dir = d.side === 0 ? -1 : d.side === 2 ? 1 : 0;P.kp.position.set(GX - .35 - kk * .3, kk * (d.high ? .8 : .25) * (dir ? 1 : 0), dir * kk * 2.1);P.kp.rotation.x = dir * kk * 1.25;
          if (P.keeper) {const a = kk * 2.6;P.keeper.joints.L.sh.rotation.set(a, 0, 0);P.keeper.joints.R.sh.rotation.set(a, 0, 0);}
          const endU = P.res === 'save' ? f.u * .85 : f.u, endH = P.res === 'over' ? f.h + .6 : f.h;
          P.ball.position.set(SPOT.a + (GX - SPOT.a + (P.res === 'goal' ? .9 : 0)) * k, .11 + (endH - .11) * k + Math.sin(k * Math.PI) * .4, endU * k);P.ball.rotation.z -= dt * 20;
          if (k >= 1) {const r = P.res;P.sh.shot(r === 'goal' ? 'goal' : r, P.side);result(r, true);}
        } else if (P.t > 1.8) {next();}
        if (P.stage === 'result') hud(`${score()}<span class="big">${esc(P.msg)}</span>`);
        cam = {x: SPOT.a - 4.2, y: 1.85, z: 0, lx: GX, ly: 1.1, lz: P.stage === 'aim' ? P.aim.u * .2 : 0};
      } else {
        // you in goal: the taker runs up, kicks; dive with the stick and ✕ (✕ alone: stay in the middle)
        const press = raw.pressed && (raw.pressed.has('cross') || raw.pressed.has('square')), runT = 1.2, kickT = 2.1;
        if (P.stage === 'wait' || P.stage === 'run' || P.stage === 'kick') {
          if (P.stage === 'wait' && P.t > runT) {P.stage = 'run';}
          if (P.taker && P.stage === 'run') {const k = Math.min(1, (P.t - runT) / (kickT - runT));const lean = (P.shot.tell - 1) * 1.1;P.taker.group.position.set(SPOT.a - 3 + k * 2.75, 0, -lean * (1 - k));P.taker.pose({stance: 'stand', speed: 4, dt});}
          if (P.stage === 'run' && P.t >= kickT) {P.stage = 'kick';P.kickAt = P.t;sfx('hit');}
          if (!P.dive && press) {const side = mv.x > .35 ? 0 : mv.x < -.35 ? 2 : 1;P.dive = {side, t: P.t - kickT, at: P.t};raw.pressed.delete('cross');raw.pressed.delete('square');}
          const fly = P.shot.speed ? CP.GOAL.spot / P.shot.speed * 1.5 : .6;
          if (P.stage === 'kick') {
            const k = Math.min(1, (P.t - P.kickAt) / fly);P.ball.position.set(SPOT.a + (GX - SPOT.a) * k, .11 + (P.shot.h - .11) * k + Math.sin(k * Math.PI) * .3, P.shot.u * k);
            if (k >= 1) {const r = CP.saveOutcome(P.dive, P.shot, Math.random);P.sh.faced(r);result(r === 'save' ? 'save' : 'goal', false);if (r !== 'save') P.ball.position.x += .8;}
          }
          if (P.taker && P.stage === 'wait') P.taker.pose({stance: 'stand', dt});
        } else if (P.t > 1.8) next();
        // the camera: your eyes on the goal line; a dive moves it to the side and down
        const d = P.dive, kk = d ? Math.max(0, Math.min(1, (P.t - d.at) / .35)) : 0, dir = d ? (d.side === 0 ? -1 : d.side === 2 ? 1 : 0) : 0;
        P.gk = {z: dir * kk * 2.2, y: 1.75 - (dir ? kk * 1.1 : kk * .2)};
        cam = {x: GX - .4, y: P.gk.y, z: P.gk.z, lx: SPOT.a, ly: 1.0, lz: P.gk.z * .3};
        hud(P.stage === 'saved' ? `${score()}<span class="big">${esc(P.msg)}</span>` : `${score()}<small>You are in goal: the left stick and ✕ to dive (✕ alone stays in the middle) · watch the run-up · ○ leave</small>`);
      }
      if (P.stage === 'end') {
        hud(`${score()}<span class="big">${P.sh.won ? 'You win! 🏆' : 'They win.'}</span>`);
        if (P.t > 2.6) return {done: endGame(P.sh.won)};
        cam = {x: SPOT.a - 4.2, y: 1.85, z: 0, lx: GX, ly: 1.1, lz: 0};
      }
      if (P.keeper) P.keeper.pose({stance: 'stand', dt});
      st.g.updateWorldMatrix(true, false);
      const eye = st.g.localToWorld(new T.Vector3(cam.x, cam.y, cam.z)), look = st.g.localToWorld(new T.Vector3(cam.lx, cam.ly, cam.lz));
      return {camera: {x: eye.x, y: eye.y, z: eye.z, lookAt: look}};
    };
    function next() {
      if (P.sh.done) {P.stage = 'end';P.t = 0;sfx('whistle');return;}
      if (P.sh.phase === 'shoot') setupShot();else setupSave();
    }
    function endGame(won, quit) {
      if (!P) return '';const [a, b] = P.sh.score, saves = P.sh.saves, sv = K.save;
      if (!quit) {sv.pens.played++;sv.pens.bestGoals = Math.max(sv.pens.bestGoals, a);sv.pens.bestSaves = Math.max(sv.pens.bestSaves, saves);if (won) sv.pens.wins++;K.persist();}
      if (won && ctx.earn) ctx.earn(150, 'won the penalty shoot-out at Ullevaal');if (won && ctx.markBadge) ctx.markBadge('penalties');
      P.parts.parent && P.parts.parent.remove(P.parts);
      if (P.keeper) P.keeper.dispose();if (P.taker) P.taker.dispose();
      P.ball.geometry.dispose();P.ball.material.map && P.ball.material.map.dispose();P.ball.material.dispose();P.mark.geometry.dispose();P.mark.material.dispose();
      P = null;hud('');
      return quit ? '' : won ? `You won the shoot-out ${a}–${b}! +150 kr` : `They won the shoot-out ${b}–${a}. Try again: the keeper can't read you if you mix your corners.`;
    }
    game.stop = () => {if (P) endGame(false, true);};

    // ---------------- Prompts, the frame, the map ----------------
    function prompt() {
      if (!st || P) return null;const L = K.me(), f = frame(L.x, L.s);
      if (Math.hypot(f.a - SPOT.a, f.b - SPOT.b) < 8) return {text: '□ Penalty shoot-out: five shots, then you in goal', act: beginShootout};
      return null;
    }
    let keepT = 0, crowdT = 0;
    function update(dt, camera, L) {
      keepT -= dt;
      if (keepT <= 0) {keepT = .6;const d = Math.hypot(L.x - c[0], L.s - c[1]);if (!st && d < NEAR) build();else if (st && d > FAR && !P) free();if (st) setMatch(CP.matchDay(nowMs()));}
      if (st && st.full) {crowdT -= dt;const d = Math.hypot(L.x - c[0], L.s - c[1]);if (crowdT <= 0 && d < 120) {crowdT = 7 + Math.random() * 4;sfx('crowd', {gain: d < 70 ? .7 : .35});}}
    }
    function poi() {return [{x: c[0], s: c[1], label: 'Ullevaal stadion: penalty shoot-out', glyph: '⚽', color: '#c62828', kind: 'penalties'}];}
    return {poi, prompt, update, game, get busy() {return !!P;}, test: {get st() {return st;}, get P() {return P;}, build, free, at, frame, SPOT, begin: beginShootout, setMatch}};
  }
  return {create};
});

/* Oslo S as a fast-travel hub (issue #254, idea 3): walk into Østbanehallen, read the departure board, buy a ticket at a machine
 * and go through the gates; the train (a local Vy train or Flytoget, the fast one with few stops) takes you to another station
 * inside the map. Flytoget also goes to the airport: a short ride, a picture of the departure hall, and back.
 * Every other station has a station sign and a ticket machine on the street, so you can ride back or on.
 * Riding uses the metro's ticket (Ruter's zone 1 ticket is valid on the local trains; game-transit.js keeps it) and is a small
 * minigame for game-main (a carriage with seats and windows, built while you ride, the view going by), not a second transit system.
 *
 * GameTrains.prepare(districts) -> the hall's plan (the room cut into Oslo Østbanestasjon's projecting middle bay, OSM way 352083938,
 *   behind the doors game-oslo-s.js draws; GameOsloS.HALL tells that module to leave its painted doors out).
 * GameTrains.create(K) (K from game-city-places.js) -> {poi, prompt, update, ride, test}
 * Hall frame: a along the front (0 … W), b into the building (0 … D), y up from the floor.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameTrains = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const W_ = () => (typeof window === 'undefined' ? globalThis : window);
  const HALL = {osm: 'w352083938', edge: [[-1448.5, 2833.2], [-1454.2, 2845.4]], t: [[.03, .97], [.1, .9], [.16, .84]], depth: 13, inner: 10.5};
  const NEAR = 170, FAR = 260, SIGN_NEAR = 150, SIGN_FAR = 230;
  const near = (p, q, tol = 1.5) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol;

  function prepare(districts) {
    const W = W_(), S = W.GameShops;if (!S || !S.notchFor) return null;
    const d = (districts || []).find(x => x && x.name === 'gamle-oslo');if (!d) return null;
    const b = d.buildings.find(x => x.id === HALL.osm);if (!b) return null;
    let edge = -1, flip = false;
    for (let i = 0; i < b.ring.length; i++) {const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length];if (near(p, HALL.edge[0]) && near(q, HALL.edge[1])) {edge = i;break;}if (near(p, HALL.edge[1]) && near(q, HALL.edge[0])) {edge = i;flip = true;break;}}
    if (edge < 0) return null;
    // The bay projects only about 5 m: a narrower hall can reach deeper into the building (the deepest room of at least 9 m wins).
    let nt = null;
    for (const tt of HALL.t) {const [t0, t1] = flip ? [1 - tt[1], 1 - tt[0]] : tt, c = S.notchFor(b.ring, edge, t0, t1, HALL.depth);if (!nt || (c.W >= 8.5 && c.depth > nt.depth + .5)) nt = c;}
    b.ring = nt.ring;b.hip = null;
    const left = [-nt.u[1], nt.u[0]], fl = left[0] * nt.n[0] + left[1] * nt.n[1] < 0, u = fl ? [-nt.u[0], -nt.u[1]] : nt.u, o = fl ? nt.P1 : nt.P0;
    const at = (a, bb) => [o[0] + u[0] * a - u[1] * bb, o[1] + u[1] * a + u[0] * bb];
    const District = W.District;let floorRel = null;
    if (District) {const door = at(nt.W / 2, -1);floorRel = District.height(d, door[0], door[1]) + .05;District.flatten(d, [at(-.5, -.5), at(nt.W + .5, -.5), at(nt.W + .5, nt.depth + .3), at(-.5, nt.depth + .3)], floorRel - .25, 6);}
    if (W.GameOsloS) W.GameOsloS.HALL = true;
    return {d, b, o, u, W: nt.W, D: nt.depth, at, floorRel};
  }

  function create(K) {
    const {T, lib, CP, ctx, mk, canvasTex, toW, yAt, sfx, menu, hud, fade, esc, freeGroup} = K, P = K.PREP.trains;
    const root = K.root, nowMs = () => (ctx.now ? ctx.now() : Date.now());
    const shared = new Set();
    const kr = v => `${v} kr`;
    let ticket = null;// a ticket bought in the hall: {trip}

    // ---------------- Materials ----------------
    const tiles = canvasTex(256, 256, (g, w, h) => {g.fillStyle = '#c9c1b2';g.fillRect(0, 0, w, h);for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {g.fillStyle = (i + j) % 2 ? '#bdb4a3' : '#d3cbbb';g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);}g.strokeStyle = 'rgba(80,70,60,.25)';g.strokeRect(0, 0, w, h);}, true);
    if (tiles) tiles.repeat.set(1 / 1.6, 1 / 1.6);
    const M = {
      floor: mk({map: tiles, roughness: .45, metalness: .05, emissive: 0x2a2620, emissiveIntensity: .35}),
      wall: mk({color: 0xe8dfcc, roughness: .85, emissive: 0x3a352c, emissiveIntensity: .35}),
      base: mk({color: 0x6e5a45, roughness: .6, emissive: 0x1c140c, emissiveIntensity: .3}),
      plaster: mk({color: 0xe2d6bf, roughness: .9}, false),
      ceil: mk({color: 0xf3eee2, roughness: .9, emissive: 0x6d675a, emissiveIntensity: .45}),
      steel: mk({color: 0x9aa2aa, roughness: .35, metalness: .7}),
      dark: mk({color: 0x23282e, roughness: .5, metalness: .3}),
      wood: mk({color: 0x8a5a33, roughness: .6, emissive: 0x1c0f05, emissiveIntensity: .3}),
      red: mk({color: 0xc8202a, roughness: .45, metalness: .2}),
      grey: mk({color: 0x5b6168, roughness: .45, metalness: .3}),
      glass: mk({color: 0x9fb8c4, roughness: .1, metalness: .2, transparent: true, opacity: .35, depthWrite: false}),
      blue: mk({color: 0x1d3b6e, roughness: .5})
    };
    for (const m of Object.values(M)) shared.add(m);
    const box = (parent, w, h, d, mat, x, y, z) => {const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);m.position.set(x, y, z);m.castShadow = m.receiveShadow = true;parent.add(m);return m;};
    const plane = (parent, w, h, mat, x, y, z, ry = 0) => {const m = new T.Mesh(new T.PlaneGeometry(w, h), mat);m.position.set(x, y, z);m.rotation.y = ry;m.userData.noMerge = true;parent.add(m);return m;};
    const label = (w, h, draw, glow = .6) => {const t = canvasTex(w, h, draw);return mk({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow, roughness: .6});};

    // ---------------- The departure board ----------------
    function drawBoard(g, w, h) {
      g.fillStyle = '#0f1d33';g.fillRect(0, 0, w, h);
      g.fillStyle = '#16294a';g.fillRect(0, 0, w, 64);
      g.fillStyle = '#ffffff';g.font = 'bold 40px Segoe UI, Arial, sans-serif';g.textBaseline = 'middle';g.fillText('Avganger  ·  Departures', 22, 34);
      g.textAlign = 'right';g.fillText(CP.hhmm(nowMs()), w - 22, 34);g.textAlign = 'left';
      g.font = '600 22px Segoe UI, Arial, sans-serif';g.fillStyle = '#9fb3d1';
      g.fillText('Tid', 22, 86);g.fillText('Tog', 120, 86);g.fillText('Til', 230, 86);g.fillText('Via', 560, 86);g.textAlign = 'right';g.fillText('Spor', w - 22, 86);g.textAlign = 'left';
      CP.departures(nowMs(), 8).forEach((r, i) => {
        const y = 128 + i * 40;g.fillStyle = i % 2 ? '#13233f' : '#0f1d33';g.fillRect(0, y - 20, w, 40);
        g.fillStyle = '#ffd23f';g.font = 'bold 28px Consolas, ui-monospace, monospace';g.fillText(r.time, 22, y);
        g.fillStyle = r.colour;g.fillRect(118, y - 15, 82, 30);g.fillStyle = '#fff';g.font = 'bold 22px Segoe UI, Arial, sans-serif';g.textAlign = 'center';g.fillText(r.name, 159, y + 1);g.textAlign = 'left';
        g.font = '600 28px Segoe UI, Arial, sans-serif';g.fillStyle = '#ffffff';g.fillText(r.to, 230, y);
        g.font = '22px Segoe UI, Arial, sans-serif';g.fillStyle = '#c5d2e8';g.fillText(r.via.join(', '), 560, y);
        g.textAlign = 'right';g.font = 'bold 28px Segoe UI, Arial, sans-serif';g.fillStyle = '#fff';g.fillText(String(r.track), w - 22, y);g.textAlign = 'left';
      });
    }

    // ---------------- The hall (built near) ----------------
    let hall = null;
    function buildHall() {
      if (!P) return;const g = new T.Group();g.name = 'Oslo S hall';
      const fy = P.floorRel !== null ? K.world.ground + P.floorRel : yAt(...P.at(P.W / 2, -1)) + .05, Wd = P.W, D = P.D, e = .15, Hin = HALL.inner;
      const top = Number.isFinite(P.b.top) ? P.b.top : fy + 14;
      g.position.set(P.o[0], fy, P.o[1]);g.rotation.y = Math.atan2(-P.u[1], P.u[0]);root.add(g);
      const st = new T.Group();g.add(st);
      // floor, ceiling, the walls inside (a little in from the building's own cut, so nothing lies in the same plane)
      box(st, Wd - 2 * e, .12, D - e + .4, M.floor, Wd / 2, -.06, (D - e - .4) / 2);
      box(st, Wd - 2 * e, .2, D - 2 * e, M.ceil, Wd / 2, Hin + .1, D / 2);
      for (const a of [e, Wd - e]) {box(st, .12, Hin, D - 2 * e, M.wall, a + (a < 1 ? .06 : -.06), Hin / 2, D / 2);box(st, .16, 1.1, D - 2 * e, M.base, a + (a < 1 ? .08 : -.08), .55, D / 2);}
      box(st, Wd - 2 * e, Hin, .12, M.wall, Wd / 2, Hin / 2, D - e - .06);box(st, Wd - 2 * e, 1.1, .16, M.base, Wd / 2, .55, D - e - .08);
      // the front: the building's face over the room, with the door and a tall arched window (outside: plaster as the building)
      const fh = top - fy, dw = 4.4, dh = 3.4, side = (Wd - dw) / 2, GB = D - (D >= 8 ? 2.2 : 1.5), MB = Math.max(1.5, Math.min(D * .38, GB - 2.2)), BENCH = D >= 9 ? [D * .45] : [];
      const front = canvasTex(512, 1024, (c, w, h) => {
        c.fillStyle = '#e2d6bf';c.fillRect(0, 0, w, h);for (let i = 0; i < 900; i++) {c.fillStyle = `rgba(120,100,80,${Math.random() * .05})`;c.fillRect(Math.random() * w, Math.random() * h, 3, 3);}
        const px = v => v / Wd * w, py = v => h - v / fh * h;
        c.fillStyle = '#c9baa0';c.fillRect(0, py(1.2), w, py(0) - py(1.2));for (const y of [5.2, fh - .8]) c.fillRect(0, py(y + .3), w, py(y) - py(y + .3));
        // the arched window between the two signs game-oslo-s.js puts on this front
        const x0 = px(Wd / 2 - 2), x1 = px(Wd / 2 + 2), y0 = py(5.5), y1 = py(7.5), r = (x1 - x0) / 2;
        c.fillStyle = '#2b3a44';c.beginPath();c.moveTo(x0, y0);c.lineTo(x0, y1);c.arc((x0 + x1) / 2, y1, r, Math.PI, 0);c.lineTo(x1, y0);c.closePath();c.fill();
        c.strokeStyle = '#d8ccb4';c.lineWidth = 6;for (let k = 1; k < 4; k++) {const x = x0 + (x1 - x0) * k / 4;c.beginPath();c.moveTo(x, y0);c.lineTo(x, y1 - r * .2);c.stroke();}c.beginPath();c.moveTo(x0, py(6.8));c.lineTo(x1, py(6.8));c.stroke();
        c.fillStyle = 'rgba(255,226,170,.16)';c.fillRect(x0, py(6.8), x1 - x0, y0 - py(6.8));
      });
      const fm = mk({map: front, roughness: .9}, false);
      const fgeo = (w, h, u0, v0) => {const gg = new T.BoxGeometry(w, h, .3), uv = gg.attributes.uv;for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * w / Wd, v0 + uv.getY(k) * h / fh);return gg;};
      const piece = (w, h, a, y) => {const m = new T.Mesh(fgeo(w, h, (a - w / 2) / Wd, (y - h / 2) / fh), fm);m.position.set(a, y, .15);m.castShadow = m.receiveShadow = true;st.add(m);};
      piece(side, fh, side / 2, fh / 2);piece(side, fh, Wd - side / 2, fh / 2);piece(dw, fh - dh, Wd / 2, dh + (fh - dh) / 2);
      // the roof over the room (at the building's own roof height: next to it, not over it)
      box(st, Wd, .3, D, M.dark, Wd / 2, fh - .17, D / 2);
      // the door frame and two glass leaves slid open
      for (const s of [-1, 1]) {box(st, .14, dh, .36, M.steel, Wd / 2 + s * (dw / 2 - .07), dh / 2, .15);const leaf = new T.Mesh(new T.BoxGeometry(1.0, dh - .2, .04), M.glass);leaf.position.set(Wd / 2 + s * (dw / 2 - .6), dh / 2, .45);st.add(leaf);}
      box(st, dw, .16, .36, M.steel, Wd / 2, dh - .08, .15);
      // the board, the way to the trains and the gates
      const boardTex = canvasTex(1024, 448, drawBoard), boardMat = mk({map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: .85, roughness: .5});
      const bw = Math.min(8, Wd - 2.4), board = plane(g, bw, bw * 448 / 1024, boardMat, Wd / 2, 5.6, D - e - .14, Math.PI);
      box(st, bw + .3, bw * 448 / 1024 + .3, .12, M.dark, Wd / 2, 5.6, D - e - .05);
      const tunnel = label(512, 256, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h);gr.addColorStop(0, '#2a2f36');gr.addColorStop(1, '#111418');c.fillStyle = gr;c.fillRect(0, 0, w, h);
        c.fillStyle = '#e6e2d6';c.beginPath();c.moveTo(w * .3, h * .3);c.lineTo(w * .7, h * .3);c.lineTo(w, h);c.lineTo(0, h);c.closePath();c.globalAlpha = .18;c.fill();c.globalAlpha = 1;
        for (let k = 0; k < 6; k++) {const t = k / 6, y = h * (.3 - .25 * t), x0 = w * (.3 - .3 * t), x1 = w * (.7 + .3 * t);c.fillStyle = `rgba(255,250,230,${.35 + t * .5})`;c.fillRect(x0 + (x1 - x0) * .4, y + 6, (x1 - x0) * .2, 4);}
        c.fillStyle = '#1d3b6e';c.fillRect(w * .32, h * .06, w * .36, h * .14);c.fillStyle = '#fff';c.font = 'bold 26px Segoe UI, Arial, sans-serif';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText('Spor 1–19  →', w / 2, h * .13);
      }, .7);
      plane(g, 6, 3, tunnel, Wd / 2, 1.5, D - e - .14, Math.PI);box(st, 6.3, .25, .2, M.dark, Wd / 2, 3.1, D - e - .12);
      const gates = [];
      for (let k = 0; k < 5; k++) {const a = Wd / 2 - 2.6 + k * 1.3;box(st, .22, 1.05, 1.1, M.steel, a, .53, GB);const flap = new T.Mesh(new T.BoxGeometry(.5, .5, .03), M.glass);flap.position.set(a + .4, .8, GB);st.add(flap);gates.push(a);}
      box(st, 5.6, .06, .06, M.steel, Wd / 2, 1.05, GB);
      // the ticket machines: two red ones (Vy and Ruter) on the left, a grey Flytoget machine on the right
      const screen = (title, sub, bg) => label(256, 384, (c, w, h) => {c.fillStyle = bg;c.fillRect(0, 0, w, h);c.fillStyle = '#e9eef3';c.fillRect(24, 60, w - 48, 170);c.fillStyle = '#1b1f24';c.font = 'bold 30px Segoe UI, Arial, sans-serif';c.textAlign = 'center';c.fillText('Billetter', w / 2, 120);c.font = '22px Segoe UI, Arial, sans-serif';c.fillText('Tickets', w / 2, 155);c.fillText(sub, w / 2, 200);c.fillStyle = '#fff';c.font = 'bold 34px Segoe UI, Arial, sans-serif';c.fillText(title, w / 2, 40);c.fillStyle = '#333';c.fillRect(w / 2 - 40, 280, 80, 10);}, .45);
      const machines = [];
      const machine = (a, bb, face, title, sub, bg, kind) => {
        const m = new T.Group();m.position.set(a, 0, bb);m.rotation.y = face;st.add(m);// (merged with the hall: the glass, red and grey parts each draw in one go)
        box(m, .8, 1.85, .5, kind === 'fly' ? M.grey : M.red, 0, .925, 0);const s = new T.Mesh(new T.PlaneGeometry(.66, .99), screen(title, sub, kind === 'fly' ? '#4a5058' : '#c8202a'));s.position.set(0, 1.2, .26);m.add(s);
        machines.push({a, b: bb, kind, title});
      };
      machine(e + .45, MB, Math.PI / 2, 'Vy', 'Lokaltog · Local trains', '#c8202a', 'vy');machine(e + .45, MB + 1.1, Math.PI / 2, 'Ruter', 'Sone 1', '#c8202a', 'vy');
      machine(Wd - e - .45, MB + .5, -Math.PI / 2, 'FLYTOGET', 'Lufthavn · Airport', '#4a5058', 'fly');
      // benches and a hanging clock
      for (const bb of BENCH) {box(st, 3.2, .1, .55, M.wood, Wd / 2, .46, bb);box(st, 3.2, .45, .08, M.wood, Wd / 2, .72, bb + .27);for (const s of [-1, 1]) box(st, .08, .42, .45, M.steel, Wd / 2 + s * 1.4, .21, bb);}
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      // walk floor and solids (world)
      const pw = (a, bb) => {const p = P.at(a, bb), w = toW(p[0], p[1]);return {x: w.x, z: w.z};};
      const rect = (a0, b0, a1, b1, y0, y1, kind = 'oslo-s-hall') => ({points: [pw(a0, b0), pw(a1, b0), pw(a1, b1), pw(a0, b1)], minY: fy + y0, maxY: fy + y1, kind});
      const floors = [{name: 'Oslo S hall', points: [pw(e, -.6), pw(Wd - e, -.6), pw(Wd - e, D - e), pw(e, D - e)], y: fy, ceilingHeight: Hin - .1, surfaceKind: 'stone'}];
      const solids = [rect(-.2, 0, side, .3, -1, fh + 1), rect(Wd - side, 0, Wd + .2, .3, -1, fh + 1), rect(e - .1, 0, e + .12, D, -1, Hin + 1), rect(Wd - e - .12, 0, Wd - e + .1, D, -1, Hin + 1),
        rect(0, D - e - .12, Wd, D + .2, -1, Hin + 1), rect(Wd / 2 - 3.2, GB - .15, Wd / 2 + 3.2, GB + .15, -1, 1.1),
        rect(e, MB - .45, e + .75, MB + .45, -1, 2), rect(e, MB + .65, e + .75, MB + 1.55, -1, 2), rect(Wd - e - .75, MB + .05, Wd - e, MB + .95, -1, 2),
        ...BENCH.map(bb => rect(Wd / 2 - 1.6, bb - .3, Wd / 2 + 1.6, bb + .32, -1, .5))];
      if (ctx.floors) ctx.floors('oslo-s-hall', floors, true);if (ctx.solids) ctx.solids.add(solids);
      hall = {g, fy, floors, solids, boardTex, boardMat, board, machines, gates, D, Wd, GB, drawn: 0, fm, front};
    }
    function freeHall() {
      if (!hall) return;if (ctx.floors) ctx.floors('oslo-s-hall', hall.floors, false);if (ctx.solids) ctx.solids.remove(hall.solids);
      freeGroup(hall.g, shared);hall = null;
    }
    const hallLocal = (a, b) => P.at(a, b);

    // ---------------- Station signs at the other stations (built near) ----------------
    const signs = CP.STATIONS.filter(s => s.id !== 'oslos').map(s => ({s, built: null}));
    const signMat = new Map();
    function buildSign(S) {
      const s = S.s, [x, sl] = s.out, f = s.face, yaw = Math.atan2(-(f[0] - x), -(f[1] - sl)), y = yAt(x, sl);
      const g = new T.Group();g.position.set(x, y, sl);g.rotation.y = yaw + Math.PI;root.add(g);
      const st = new T.Group();g.add(st);
      box(st, .12, 3.2, .12, M.steel, -.9, 1.6, 0);box(st, .12, 3.2, .12, M.steel, .9, 1.6, 0);
      if (!signMat.has(s.id)) signMat.set(s.id, label(512, 128, (c, w, h) => {c.fillStyle = '#1d3b6e';c.fillRect(0, 0, w, h);c.fillStyle = '#fff';c.font = 'bold 64px Segoe UI, Arial, sans-serif';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText(s.name, w / 2, h / 2 + 4);}, .5));
      const plate = new T.Mesh(new T.BoxGeometry(2.4, .6, .08), [M.blue, M.blue, M.blue, M.blue, signMat.get(s.id), signMat.get(s.id)]);plate.position.set(0, 3.05, 0);plate.castShadow = true;st.add(plate);
      box(st, .7, 1.7, .45, M.red, 1.7, .85, .1);
      const scr = new T.Mesh(new T.PlaneGeometry(.55, .5), M.ceil);scr.position.set(1.7, 1.25, .33);st.add(scr);
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      const w0 = toW(x, sl), m0 = toW(x + Math.cos(yaw) * 1.7, sl - Math.sin(yaw) * 1.7);
      const solids = [{points: [-.45, .45].flatMap(a => [-.3, .3].map(b => ({x: m0.x + a, z: m0.z + b}))).sort((p, q) => Math.atan2(p.z - m0.z, p.x - m0.x) - Math.atan2(q.z - m0.z, q.x - m0.x)), minY: y - 1, maxY: y + 1.8, kind: 'ticket-machine'}];
      if (ctx.solids) ctx.solids.add(solids);
      S.built = {g, solids, at: [x, sl], mach: toW(x, sl), w0};
    }
    function freeSign(S) {if (!S.built) return;if (ctx.solids) ctx.solids.remove(S.built.solids);freeGroup(S.built.g, new Set([...shared, ...signMat.values()]));S.built = null;}

    // ---------------- Tickets ----------------
    const fromName = id => CP.ST[id] ? CP.ST[id].name : id;
    function tripItems(from, after) {
      const now = nowMs(), valid = ctx.ticket && ctx.ticket.until > now;
      return CP.trips(from).map(t => {
        const price = CP.fare(t), free = !t.fly && valid, dep = CP.hhmm(CP.nextFrom(now, t.line, from));
        return {tag: t.name, colour: t.colour, text: `${t.toName}`, sub: `${t.fly ? 'Flytoget' : 'Vy'} · ${dep} · track ${t.track} · ${t.min} min${t.via.length ? ` · via ${t.via.map(fromName).join(', ')}` : ''} · ${free ? 'your Ruter ticket is valid' : kr(price)}`,
          card: `<h3><span data-raw>${esc(t.name)}</span> to ${esc(t.toName)}</h3><p>${t.fly ? 'Flytoget, the airport express: fast, it stops only at a few stations.' : 'A Vy local train. Ruter\'s zone 1 ticket (Oslo and Bærum) is valid on it, and on the metro, trams and buses for an hour.'}</p><p class="dim">${t.airport ? 'Oslo lufthavn is far outside the map: a short trip there and back.' : `About ${t.min} minutes. You come out on the street by ${esc(t.toName)} station.`}</p><p><b>${free ? 'Free with your ticket' : kr(price)}</b></p>`,
          act: () => buy(t, after)};
      });
    }
    function buy(t, after) {
      const now = nowMs(), valid = !t.fly && ctx.ticket && ctx.ticket.until > now, price = CP.fare(t);
      if (!valid) {
        if (!ctx.pay || !ctx.pay(price)) {ctx.notice(`The ticket costs ${kr(price)} – you have ${kr(ctx.money ? ctx.money() : 0)}.`, 4);sfx('locked');return;}
        if (!t.fly && ctx.ticket) ctx.ticket.until = now + 60 * 60e3;sfx('register');
      }
      if (after === 'gates') {ticket = {trip: t, at: now};ctx.notice(`Your ticket: ${t.fly ? 'Flytoget' : 'the local train'} to ${t.toName}, track ${t.track}. Go through the gates under the board (□).`, 6);}
      else startRide(t);
    }
    function openMachine(from, after) {
      menu.show({title: from === 'oslos' ? 'OSLO S · BILLETTER / TICKETS' : `${fromName(from).toUpperCase()} · BILLETTER / TICKETS`, items: tripItems(from, after)});
    }

    // ---------------- The ride: a carriage built while you ride, the view going by in its windows ----------------
    const viewCanvas = {tunnel: null, land: null};
    function windowTextures() {
      if (viewCanvas.tunnel) return viewCanvas;
      viewCanvas.tunnel = canvasTex(512, 128, (c, w, h) => {c.fillStyle = '#121416';c.fillRect(0, 0, w, h);for (let i = 0; i < 40; i++) {c.fillStyle = `rgba(60,62,66,${Math.random() * .6})`;c.fillRect(Math.random() * w, Math.random() * h, 30 + Math.random() * 80, 2);}c.fillStyle = '#fff4d6';for (const x of [40, 296]) {c.fillRect(x, h * .32, 60, 7);c.fillStyle = 'rgba(255,240,200,.25)';c.fillRect(x - 20, h * .26, 100, 20);c.fillStyle = '#fff4d6';}c.fillStyle = '#2a2d31';c.fillRect(0, h * .8, w, 6);}, true);
      viewCanvas.land = canvasTex(1024, 256, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h);gr.addColorStop(0, '#8fb3d9');gr.addColorStop(.55, '#d8e4ee');gr.addColorStop(.56, '#6f8a5a');gr.addColorStop(1, '#4b5d3c');c.fillStyle = gr;c.fillRect(0, 0, w, h);
        c.fillStyle = '#6f7f8f';c.beginPath();c.moveTo(0, h * .5);for (let x = 0; x <= w; x += 32) c.lineTo(x, h * (.42 + .06 * Math.sin(x / 90) + .03 * Math.sin(x / 23)));c.lineTo(w, h * .56);c.lineTo(0, h * .56);c.fill();
        for (let i = 0; i < 70; i++) {const x = Math.random() * w, bw = 14 + Math.random() * 40, bh = 12 + Math.random() * 40, y = h * .56 - bh;c.fillStyle = ['#b8a58a', '#c9c2b4', '#8a4b3a', '#e1d7c3', '#6b7a86'][i % 5];c.fillRect(x, y, bw, bh);c.fillStyle = 'rgba(40,50,60,.5)';for (let k = 0; k < 3; k++) c.fillRect(x + 3 + k * bw / 3, y + 5, bw / 6, bh / 4);}
        for (let i = 0; i < 90; i++) {const x = Math.random() * w, r = 8 + Math.random() * 18;c.fillStyle = ['#3e5a2e', '#4f6b36', '#2f4a28'][i % 3];c.beginPath();c.arc(x, h * .6 - r * .3, r, 0, 7);c.fill();}
        c.fillStyle = '#5a5248';c.fillRect(0, h * .86, w, h * .05);c.fillStyle = '#3a342e';for (let x = 0; x < w; x += 18) c.fillRect(x, h * .88, 8, h * .12);
      }, true);
      return viewCanvas;
    }
    const CAR = {L: 22, Wd: 2.9, H: 2.45};
    function buildCarriage(fly) {
      const g = new T.Group();g.name = 'Train carriage';
      const st = new T.Group();g.add(st);const L = CAR.L, w = CAR.Wd, H = CAR.H;
      const wall = mk({color: fly ? 0xe9ecef : 0xe8eaec, roughness: .7, emissive: 0x5e6266, emissiveIntensity: .55});
      const seatM = mk({color: fly ? 0x5b6470 : 0x2c4a7a, roughness: .85, emissive: fly ? 0x15181c : 0x0b1424, emissiveIntensity: .5});
      const floorM = mk({color: 0x56595e, roughness: .9, emissive: 0x15161a, emissiveIntensity: .5}), lightM = mk({color: 0xffffff, emissive: 0xfff6e2, emissiveIntensity: 1.2});
      const bar = mk({color: fly ? 0xb7bcc2 : 0xf2c400, roughness: .3, metalness: .5, emissive: fly ? 0x202224 : 0x3a2f00, emissiveIntensity: .5});
      box(st, w, .1, L, floorM, 0, -.05, 0);box(st, w, .1, L, wall, 0, H + .05, 0);
      for (const s of [-1, 1]) {box(st, .08, .95, L, wall, s * w / 2, .475, 0);box(st, .08, .45, L, wall, s * w / 2, H - .225, 0);box(st, .4, .05, L, wall, s * (w / 2 - .25), 2.0, 0);}
      for (let z = -L / 2; z <= L / 2 + .01; z += 2) for (const s of [-1, 1]) box(st, .1, 1.05, .28, wall, s * w / 2, 1.475, z);
      box(st, .5, .03, L - 1, lightM, 0, H - .01, 0);
      for (const zz of [-L / 2, L / 2]) box(st, w, H, .1, wall, 0, H / 2, zz);
      for (let z = -L / 2 + 1.6; z < L / 2 - 1.2; z += 1.75) for (const x of [-.95, -.5, .5, .95]) {box(st, .44, .12, .48, seatM, x, .48, z);box(st, .44, .62, .1, seatM, x, .82, z + .26);}
      for (let z = -L / 2 + 1; z < L / 2; z += 4) box(st, .04, H, .04, bar, (z % 8 ? -1 : 1) * .2, H / 2, z);
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      const V = windowTextures(), view = mk({map: V.tunnel, emissive: 0xffffff, emissiveMap: V.tunnel, emissiveIntensity: .9, roughness: .2});
      const wins = [];for (const s of [-1, 1]) {const m = new T.Mesh(new T.PlaneGeometry(L, 1.05), view);m.position.set(s * (w / 2 + .02), 1.475, 0);m.rotation.y = -s * Math.PI / 2;m.userData.noMerge = true;g.add(m);wins.push(m);}
      const ledTex = canvasTex(512, 64, () => {}), led = mk({map: ledTex, emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 1});
      const scr = new T.Mesh(new T.PlaneGeometry(1.6, .2), led);scr.position.set(0, 2.15, -L / 2 + .06);scr.userData.noMerge = true;g.add(scr);
      return {g, view, ledTex, led, own: [wall, seatM, floorM, lightM, bar, view, led, ledTex]};
    }
    let R = null;// the ride: {trip, car, t, dur, phase, seg}
    const ride = {name: 'Train', walk: null, music: null, active: false};
    const RIDE_AT = [-1300, 3060], RIDE_DEPTH = 70;// the carriage is built far under the ground (nobody sees it there)
    function startRide(trip) {
      if (R) return;sfx('doorOpen');fade(true);
      R = {trip, t: -0.5, dur: CP.rideSeconds(trip), phase: 'board', car: null, led: '', look: 0};
      ctx.play(ride);
    }
    ride.start = () => {
      ride.active = true;const car = buildCarriage(R.trip.fly);const y = yAt(...RIDE_AT) - RIDE_DEPTH;car.g.position.set(RIDE_AT[0], y, RIDE_AT[1]);root.add(car.g);R.car = car;R.y = y;
      R.engine = K.audio && K.audio.engine ? K.audio.engine(window.SoundRecipes ? 'train' : 'emotor') : null;
      setTimeout(() => fade(false), 350);return null;
    };
    function ledText(text) {
      if (!R || !R.car || R.led === text) return;R.led = text;const t = R.car.ledTex, c = t.image, g = c.getContext('2d');
      g.fillStyle = '#060606';g.fillRect(0, 0, c.width, c.height);g.fillStyle = '#ffb02e';g.font = 'bold 34px Consolas, ui-monospace, monospace';g.textBaseline = 'middle';g.fillText(text, 14, c.height / 2 + 2);t.needsUpdate = true;
    }
    ride.update = (dt, inp) => {
      if (!R) return {done: ' '};
      R.t += dt;const T0 = R.trip, d = R.dur, tt = Math.max(0, R.t);
      if (R.phase === 'postcard') {
        if (inp.raw && inp.raw.pressed && (inp.raw.pressed.has('cross') || inp.raw.pressed.has('circle'))) {inp.raw.pressed.delete('cross');inp.raw.pressed.delete('circle');postcard(false);return arrive(CP.ST.oslos, 'Back at Oslo S. Welcome home!', true);}
        return {camera: camFor(0, 0)};
      }
      if (inp.cancel && R.t > .3) R.t = Math.max(R.t, d - .4);// ○ skips the ride
      // the view: in the tunnel first (the Oslo tunnel, and out of the city), then the land going by
      const V = windowTextures(), outside = T0.to !== 'nth' && !(T0.from === 'nth' && T0.to === 'oslos') && tt > d * .42 && tt < d - .6;
      const want = outside ? V.land : V.tunnel;if (R.car.view.map !== want) {R.car.view.map = want;R.car.view.emissiveMap = want;R.car.view.needsUpdate = true;}
      const sp = Math.min(1, tt / 1.6, Math.max(0, (d - tt) / 1.2));want.offset.x = (want.offset.x + dt * sp * (outside ? .55 : 1.9) * (T0.fly ? 1.4 : 1)) % 1;
      const dayL = ctx.day ? ctx.day() : 1;R.car.view.emissiveIntensity = outside ? .25 + .75 * dayL : .9;
      if (R.engine) R.engine.set(sp * (T0.fly ? 1.1 : .8), sp > .05 ? .5 : 0);
      const stops = [...T0.via.map(fromName), T0.toName], k = Math.min(stops.length - 1, Math.floor(tt / d * stops.length));
      ledText(tt < .8 ? `${T0.name} ${T0.toName}` : `Neste: ${stops[k]}`);
      if (R.t > d - .45 && !R.fading) {R.fading = true;fade(true);}
      if (R.t >= d) return T0.airport ? toAirport() : arrive(CP.ST[T0.to], `${T0.toName}. Welcome!`);
      return {camera: camFor(sp, tt)};
    };
    const tmpV = () => new T.Vector3();
    function camFor(sp, tt) {
      const p = ctx.player, car = R.car.g, wob = Math.sin(tt * 9) * .006 * sp;
      const yaw = p.yaw - (R.yaw0 ?? (R.yaw0 = p.yaw)), pitch = p.pitch;
      const local = new T.Vector3(.72, 1.22 + wob, 1.6), w = local.clone().applyMatrix4(car.matrixWorld);
      const dir = new T.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(car.getWorldQuaternion(new T.Quaternion()));
      return {x: w.x, y: w.y, z: w.z, lookAt: tmpV().copy(w).add(dir)};
    }
    function endRide() {
      if (R && R.engine) {R.engine.stop();R.engine = null;}
      if (R && R.car) {const own = new Set(R.car.own);freeGroup(R.car.g, new Set([...[...shared].filter(x => !own.has(x)), viewCanvas.tunnel, viewCanvas.land]));R.car.ledTex.dispose();}
      R = null;ride.active = false;
    }
    function arrive(S, line, back) {
      const trip = R.trip;endRide();
      const x = back ? hallLocal(P.W / 2, P.D * .5)[0] : S.out[0], s = back ? hallLocal(P.W / 2, P.D * .5)[1] : S.out[1];
      const f = back ? hallLocal(P.W / 2, 0) : S.face, w0 = toW(x, s), w1 = toW(f[0], f[1]);
      if (ctx.travel) ctx.travel(x, s, Math.atan2(-(w1.x - w0.x), -(w1.z - w0.z)), back && hall ? hall.fy : undefined);
      const sv = K.save;sv.trains.trips++;if (!back && S && !sv.trains.seen.includes(S.id)) sv.trains.seen.push(S.id);K.persist();
      if (sv.trains.seen.length >= 5 && ctx.markBadge) ctx.markBadge('trains-5');
      setTimeout(() => fade(false), 250);sfx('ding');void trip;
      return {done: line};
    }
    // ---------------- The airport: a picture of the departure hall, and back ----------------
    const pcEl = K.doc ? Object.assign(K.doc.createElement('div'), {id: 'cpPostcard', hidden: true}) : null;
    if (pcEl) {const css = K.doc.createElement('style');css.textContent = '#cpPostcard{position:absolute;inset:0;display:grid;place-items:center;background:rgba(5,8,12,.7);z-index:6;font-family:system-ui,Segoe UI,Arial,sans-serif;color:#fff}#cpPostcard[hidden]{display:none}#cpPostcard canvas{width:min(760px,92vw);height:auto;border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.6)}#cpPostcard p{margin:10px 0 0;text-align:center;opacity:.9}';K.doc.head.appendChild(css);}
    function drawAirport(c, w, h) {
      const g = c.getContext('2d');const sky = g.createLinearGradient(0, 0, 0, h * .55);sky.addColorStop(0, '#9cc4e8');sky.addColorStop(1, '#dce9f2');g.fillStyle = sky;g.fillRect(0, 0, w, h);
      // the long wooden roof of the departure hall, its glass wall and the planes outside
      g.fillStyle = '#b8814a';g.beginPath();g.moveTo(0, 0);g.lineTo(w, 0);g.lineTo(w, h * .2);g.quadraticCurveTo(w / 2, h * .34, 0, h * .2);g.fill();
      g.strokeStyle = 'rgba(90,55,25,.6)';g.lineWidth = 3;for (let x = -w; x < w * 2; x += 26) {g.beginPath();g.moveTo(x, 0);g.lineTo(w / 2 + (x - w / 2) * 1.25, h * .27);g.stroke();}
      g.fillStyle = '#cdd6dc';g.fillRect(0, h * .55, w, h * .45);g.fillStyle = '#e6ebee';for (let x = 0; x < w; x += 90) g.fillRect(x, h * .55, 3, h * .45);
      g.strokeStyle = '#7d8a94';g.lineWidth = 4;for (let x = 40; x < w; x += 110) {g.beginPath();g.moveTo(x, h * .26);g.lineTo(x, h * .55);g.stroke();}g.beginPath();g.moveTo(0, h * .4);g.lineTo(w, h * .4);g.stroke();
      const plane = (x, y, s) => {g.fillStyle = '#f4f6f8';g.beginPath();g.ellipse(x, y, 70 * s, 11 * s, 0, 0, 7);g.fill();g.fillStyle = '#d0242d';g.beginPath();g.moveTo(x + 52 * s, y - 6 * s);g.lineTo(x + 72 * s, y - 34 * s);g.lineTo(x + 78 * s, y - 34 * s);g.lineTo(x + 70 * s, y);g.fill();g.fillStyle = '#c7ccd1';g.beginPath();g.moveTo(x - 10 * s, y);g.lineTo(x + 18 * s, y + 26 * s);g.lineTo(x + 28 * s, y + 26 * s);g.lineTo(x + 14 * s, y);g.fill();};
      plane(w * .3, h * .47, 1.1);plane(w * .75, h * .5, .8);
      g.fillStyle = '#10213d';g.fillRect(w * .06, h * .6, w * .4, h * .3);g.fillStyle = '#ffd23f';g.font = `bold ${h * .04}px Segoe UI, Arial, sans-serif`;g.fillText('Avganger · Departures', w * .08, h * .65);
      const rows = [['14:05', 'Tromsø', 'B12'], ['14:20', 'London', 'F5'], ['14:35', 'Bergen', 'C3'], ['14:50', 'Malaga', 'F9'], ['15:10', 'Trondheim', 'B7']];
      g.font = `${h * .035}px Consolas, ui-monospace, monospace`;rows.forEach((r, i) => {g.fillStyle = '#fff';g.fillText(`${r[0]}  ${r[1].padEnd(10)} ${r[2]}`, w * .08, h * (.71 + i * .038));});
      g.fillStyle = 'rgba(0,0,0,.35)';g.fillRect(w * .55, h * .66, w * .4, h * .2);g.fillStyle = '#fff';g.font = `bold ${h * .06}px Segoe UI, Arial, sans-serif`;g.fillText('Oslo lufthavn', w * .57, h * .74);g.font = `${h * .035}px Segoe UI, Arial, sans-serif`;g.fillText('Gardermoen · greetings from the airport!', w * .57, h * .8);
    }
    function postcard(on) {
      if (!pcEl) return;pcEl.hidden = !on;if (!on) {pcEl.innerHTML = '';return;}
      if (!pcEl.parentNode) (K.doc.querySelector('#game') || K.doc.body).append(pcEl);
      const c = K.doc.createElement('canvas');c.width = 1200;c.height = 720;drawAirport(c, c.width, c.height);pcEl.innerHTML = '';pcEl.append(c);
      const p = K.doc.createElement('p');p.textContent = 'You took Flytoget to Oslo Airport, Gardermoen. No flight today! ✕ take Flytoget back to Oslo S';pcEl.append(p);
    }
    function toAirport() {
      R.phase = 'postcard';if (R.engine) {R.engine.stop();R.engine = null;}fade(false);postcard(true);sfx('ding');
      const sv = K.save;sv.trains.airport++;sv.trains.trips++;K.persist();if (ctx.markBadge) ctx.markBadge('flytoget');
      return {camera: camFor(0, 0)};
    }
    ride.stop = () => {postcard(false);endRide();fade(false);};

    // ---------------- Prompts, map, the frame ----------------
    function prompt(pl) {
      const L = K.me();
      if (hall) {
        for (const m of hall.machines) {const p = hallLocal(m.a + (m.a < hall.Wd / 2 ? .8 : -.8), m.b);if (Math.hypot(L.x - p[0], L.s - p[1]) < 1.3) return {text: `□ Buy a ticket (${m.title})`, act: () => openMachine('oslos', 'gates')};}
        const gp = hallLocal(hall.Wd / 2, hall.GB - .9);
        if (Math.hypot(L.x - gp[0], L.s - gp[1]) < 3 && Math.abs(pl.feet - hall.fy) < 1.5) {
          if (ticket) return {text: `□ Go to track ${ticket.trip.track}: ${ticket.trip.fly ? 'Flytoget' : 'the train'} to ${ticket.trip.toName}`, act: () => {const t = ticket.trip;ticket = null;startRide(t);}};
          return {text: '□ The gates: buy a ticket at a machine first (□ there)', act: () => openMachine('oslos', 'gates')};
        }
        const bp = hallLocal(hall.Wd / 2, Math.max(1, hall.GB - 2.6));if (Math.hypot(L.x - bp[0], L.s - bp[1]) < 3.5 && Math.abs(pl.feet - hall.fy) < 1.5) return {text: '□ Read the departure board', act: () => openMachine('oslos', 'gates')};
      }
      for (const S of signs) if (S.built && Math.hypot(L.x - S.s.out[0], L.s - S.s.out[1]) < 2.6) return {text: `□ ${S.s.name} station: buy a ticket and take the train`, act: () => openMachine(S.s.id, 'ride')};
      return null;
    }
    let boardT = 0, keepT = 0;
    function update(dt, camera, L) {
      keepT -= dt;
      if (keepT <= 0) {
        keepT = .5;
        if (P) {const c = P.at(P.W / 2, P.D / 2), d = Math.hypot(L.x - c[0], L.s - c[1]);if (!hall && d < NEAR) buildHall();else if (hall && d > FAR) freeHall();}
        for (const S of signs) {const d = Math.hypot(L.x - S.s.out[0], L.s - S.s.out[1]);if (!S.built && d < SIGN_NEAR) buildSign(S);else if (S.built && d > SIGN_FAR) freeSign(S);}
      }
      if (hall) {boardT -= dt;if (boardT <= 0) {boardT = 15;drawBoard(hall.boardTex.image.getContext('2d'), hall.boardTex.image.width, hall.boardTex.image.height);hall.boardTex.needsUpdate = true;}}
      if (ticket && nowMs() - ticket.at > 30 * 60e3) ticket = null;
      if (ticket && hall) {const gp = hallLocal(hall.Wd / 2, hall.GB - .9);hud(Math.hypot(L.x - gp[0], L.s - gp[1]) < 40 ? `<b>🎫 <span data-raw>${esc(ticket.trip.name)}</span> to ${esc(ticket.trip.toName)}</b><small>Track ${ticket.trip.track} · go through the gates under the board (□)</small>` : '');}
      else if (ticket === null && K.hudOwner === 'trains') hud('');
      K.hudOwner = ticket ? 'trains' : K.hudOwner === 'trains' ? null : K.hudOwner;
    }
    function poi() {
      const out = [];
      if (P) {const c = P.at(P.W / 2, P.D / 2);out.push({x: c[0], s: c[1], label: 'Oslo S: trains and Flytoget (fast travel)', glyph: '🚆', color: '#c62828', kind: 'trains'});}
      const named = new Set(((W_().WEST && W_().WEST.stations) || []).map(s => s.name));
      for (const s of CP.STATIONS) if (s.id !== 'oslos') out.push({x: s.out[0], s: s.out[1], label: named.has(s.name) ? '' : `${s.name} (train)`, glyph: '🚆', color: '#c62828', kind: 'trains', zoomLabel: 3});
      return out;
    }
    return {poi, prompt, update, ride, get busy() {return !!R;}, test: {get hall() {return hall;}, P, get ride() {return R;}, startRide, buy, openMachine, get ticket() {return ticket;}, signs, buildHall, freeHall, arrive: () => R && (R.t = R.dur)}};
  }
  return {prepare, create, HALL};
});

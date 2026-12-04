/* Badminton halls (issue #227): Grefsenhallen (Grefsen patch) and Hovseterhallen (Holmenkollen patch), two real multi-sport
 * halls (OpenStreetMap has no badminton court inside the map, see tools/make-sports.py). Each hall replaces its plain block: the
 * real outline is its walls (a door in the longest side), a flat roof, a sports floor with as many courts as fit, nets, rackets on
 * a rack by the door. Play against the AI (Easy, Club player, Elite) or against another player in the lobby on the same court.
 * The rules and the shuttle are pure in badminton.js.
 * - prepare(districts, halls, District) (before Surroundings.create): finds the building, lowers the patch's ground inside it,
 *   takes the block out of the patch and plans the courts -> plans.
 * - createHall({T, lib, world, plan, audio, avatars, net: {peers(), now(), you(), slot()}}) -> a minigame for game-main
 *   {group, obstacles, floors, near(p), start(p), update(dt, input, camera), stop(), active, music, poi(), net()}.
 * Controls: left stick move (↑ toward the net); R2 / left mouse swing (timing!) and serve; the stick's direction when you hit
 *   chooses the shot: ↑ clear (high and deep), ↓ drop (just over the net), nothing: a drive (or a lift from low down); L2 held
 *   on a high shuttle: smash; ←→ also aims; △ before the first point: the AI's level; ○ quit.
 * Online: st.golf carries [hall, court, side, m, lost, lastLost, hit…] (the minigame's net(), the field minigolf uses; older
 *   clients ignore what they do not know). Each player counts only the points they lose; the newest hit flies.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameBadminton = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const COURT_U = 13.4 + 4.4, COURT_V = 6.1 + 2.4;// a court with its run-off
  const insidePoly = (p, ring) => {let r = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};
  const area = r => r.reduce((s, p, i) => {const q = r[(i + 1) % r.length];return s + p[0] * q[1] - q[0] * p[1];}, 0) / 2;

  // The courts: side by side along the longest wall, each across the hall (its length away from the door wall).
  function planCourts(ring, o, u, n, maxN = 3) {
    const at = (a, b) => [o[0] + u[0] * a + n[0] * b, o[1] + u[1] * a + n[1] * b];
    const fr = ring.map(p => [(p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1], (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1]]);
    const a0 = Math.min(...fr.map(p => p[0])), a1 = Math.max(...fr.map(p => p[0])), b1 = Math.max(...fr.map(p => p[1]));
    const fits = (aa, bb, k) => {for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {const pa = aa + k * COURT_V * i / 8, pb = bb + COURT_U * j / 8;if (!insidePoly(at(pa, pb), ring)) return false;}return true;};
    for (let k = maxN; k >= 1; k--) for (let bb = 1.5; bb + COURT_U <= b1 + 1e-6; bb += 1) for (let aa = a0 + .5; aa + k * COURT_V <= a1 + 1e-6; aa += 1) if (fits(aa, bb, k)) {
      return Array.from({length: k}, (_, i) => ({c: at(aa + COURT_V * (i + .5), bb + COURT_U / 2), u: n.slice(), a: aa + COURT_V * (i + .5), b: bb + COURT_U / 2}));
    }
    return [];
  }
  function prepare(districts, halls, District) {
    const out = [];if (!District || !halls) return out;
    for (const h of halls) {
      const d = (districts || []).find(x => x && x.name === h.patch), bi = d ? d.buildings.findIndex(b => b.id === h.id) : -1;if (bi < 0) continue;
      const b = d.buildings[bi];let ring = b.ring.map(p => [p[0], p[1]]);if (area(ring) < 0) ring = ring.reverse();
      let e = 0, L = 0;for (let i = 0; i < ring.length; i++) {const p = ring[i], q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);if (l > L) {L = l;e = i;}}
      ring = ring.slice(e).concat(ring.slice(0, e));e = 0;// the longest wall first: the hall's frame starts there (the door is in it)
      const p = ring[e], q = ring[(e + 1) % ring.length], u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [-u[1], u[0]];// n: inward (counter-clockwise ring)
      const courts = planCourts(ring, p, u, n);if (!courts.length) continue;
      // the door: in the longest wall, in front of the gap between the first two courts (or beside the only one)
      const doorA = clamp(courts.length > 1 ? (courts[0].a + courts[1].a) / 2 : courts[0].a - COURT_V / 2 - .2, 1.6, L - 1.6);
      const outside = [p[0] + u[0] * doorA - n[0] * 2, p[1] + u[1] * doorA - n[1] * 2], rel = District.height(d, outside[0], outside[1]) + .05;
      District.flatten(d, ring, rel - .2, (d.step || 8) + 1);// a whole grid cell round the walls, so no slope pokes up through the floor
      d.buildings.splice(bi, 1);
      out.push({id: h.id, name: h.name, d, ring, o: p, u, n, L, doorA, rel, H: Math.max(7.5, Math.min(12, b.h || 9)), courts, style: b.style, District});
    }
    return out;
  }

  // ---------------- The hall ----------------
  function createHall({T, lib, world, plan, audio, avatars, net}) {
    const B = (typeof window !== 'undefined' ? window : globalThis).Badminton, C = B.COURT;
    const P = plan, toW = world.toWorld, doorL = [P.o[0] + P.u[0] * P.doorA - P.n[0] * 1.5, P.o[1] + P.u[1] * P.doorA - P.n[1] * 1.5], dw = toW(doorL[0], doorL[1]);
    const Y00 = world.heightWorld(dw.x, dw.z) - P.District.height(P.d, doorL[0], doorL[1]) + P.rel, H = P.H;
    // the hall frame: a along the longest wall, b inward, y up from the floor
    const O = toW(P.o[0], P.o[1]), UA = toW(P.o[0] + P.u[0], P.o[1] + P.u[1]), ux = UA.x - O.x, uz = UA.z - O.z, vx = -uz, vz = ux;
    const Wp = (a, b) => ({x: O.x + ux * a + vx * b, z: O.z + uz * a + vz * b});
    const toFrame = (x, z) => {const dx = x - O.x, dz = z - O.z;return {a: dx * ux + dz * uz, b: dx * vx + dz * vz};};
    // the floor lies just above the highest ground under the courts (paths and the ground model can sit a little above the
    // flattened grid); the walls reach down to the lowest ground inside, so no gap shows under them
    let Y0 = Y00, gLo = Infinity;{const fr0 = P.ring.map(p => [(p[0] - P.o[0]) * P.u[0] + (p[1] - P.o[1]) * P.u[1], (p[0] - P.o[0]) * P.n[0] + (p[1] - P.o[1]) * P.n[1]]), A = fr0.map(p => p[0]), Bs = fr0.map(p => p[1]);
      const gy = (a, b) => {const w = toW(P.o[0] + P.u[0] * a + P.n[0] * b, P.o[1] + P.u[1] * a + P.n[1] * b);return world.heightWorld(w.x, w.z);};
      for (let a = Math.min(...A); a <= Math.max(...A); a += 1) for (let b = Math.min(...Bs); b <= Math.max(...Bs); b += 1) if (insidePoly([a, b], fr0)) gLo = Math.min(gLo, gy(a, b));
      for (const ct of P.courts) for (let du = -COURT_V / 2; du <= COURT_V / 2 + 1e-6; du += 1) for (let dv = -COURT_U / 2; dv <= COURT_U / 2 + 1e-6; dv += 1) Y0 = Math.max(Y0, gy(ct.a + du, ct.b + dv) + .04);
      gLo = Math.min(gLo, Y0) - Y0 - .4;}
    const fr = P.ring.map(p => [(p[0] - P.o[0]) * P.u[0] + (p[1] - P.o[1]) * P.u[1], (p[0] - P.o[0]) * P.n[0] + (p[1] - P.o[1]) * P.n[1]]);
    // the camera stays inside the walls (it slides toward the court's middle until it is at least 0.8 m from every wall)
    const wallGap = (a, b) => {let m = Infinity;for (let i = 0; i < fr.length; i++) {const p = fr[i], q = fr[(i + 1) % fr.length], da = q[0] - p[0], db = q[1] - p[1], t = clamp(((a - p[0]) * da + (b - p[1]) * db) / (da * da + db * db || 1), 0, 1);m = Math.min(m, Math.hypot(a - p[0] - t * da, b - p[1] - t * db));}return insidePoly([a, b], fr) ? m : -m;};
    const inHall = v => {const f = toFrame(v.x, v.z), c = toFrame(...(m => [m.x, m.z])(CW(S.ct, 0, 0, 0)));let a = f.a, b = f.b;for (let k = 0; k < 12 && wallGap(a, b) < .8; k++) {a += (c.a - a) * .25;b += (c.b - b) * .25;}const w = Wp(a, b);v.x = w.x;v.z = w.z;return v;};
    const group = new T.Group();group.name = P.name;const hall = new T.Group();hall.position.set(O.x, Y0, O.z);hall.rotation.y = Math.atan2(-uz, ux);group.add(hall);
    const mk = (p, noSnow = false) => {const m = new T.MeshStandardMaterial(p);if (noSnow) m.userData.noSnow = true;return m;};
    const outMat = P.style === 'industrial' ? (lib.metal ? lib.metal(0x7f8c96, .35) : mk({color: 0x7f8c96})) : (lib.plaster ? lib.plaster(0xd9cfbf) : mk({color: 0xd9cfbf}));
    const inMat = mk({color: 0xe9e6df, roughness: .85, emissive: 0x403c36, emissiveIntensity: .5}, true), floorMat = mk({color: 0xc79a5e, roughness: .55, emissive: 0x3a2a14, emissiveIntensity: .45}, true);
    const roofMat = mk({color: 0x3a3d42, roughness: .8}), ceilMat = mk({color: 0xd5d8dc, roughness: .9, emissive: 0x505458, emissiveIntensity: .6, side: T.DoubleSide}, true), lampMat = mk({color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.4}, true);
    const add = (geo, mat, x, y, z, ry = 0, parent = hall) => {const m = new T.Mesh(geo, mat);m.position.set(x, y, z);m.rotation.y = ry;m.castShadow = m.receiveShadow = true;parent.add(m);return m;};
    const obstacles = [], floors = [];
    const solid = (a0, b0, a1, b1, t, y0, y1) => {const L = Math.hypot(a1 - a0, b1 - b0) || 1, na = -(b1 - b0) / L * t, nb = (a1 - a0) / L * t;obstacles.push({points: [Wp(a0, b0), Wp(a1, b1), Wp(a1 + na, b1 + nb), Wp(a0 + na, b0 + nb)], minY: Y0 + y0, maxY: Y0 + y1, kind: 'hall'});};
    // walls along the real outline (the outer face on the outline), the door in the longest one
    const T_ = .25, DW = 1.1, DH = 2.6;
    const wall = (a0, b0, a1, b1, y0, y1) => {const L = Math.hypot(a1 - a0, b1 - b0);if (L < .05) return;const g = new T.BoxGeometry(L, y1 - y0, T_), da = (a1 - a0) / L, db = (b1 - b0) / L, m = new T.Mesh(g, [outMat, outMat, outMat, outMat, inMat, outMat]);
      m.position.set((a0 + a1) / 2 - db * T_ / 2, (y0 + y1) / 2, (b0 + b1) / 2 + da * T_ / 2);m.rotation.y = -Math.atan2(db, da);m.castShadow = m.receiveShadow = true;hall.add(m);};
    for (let i = 0; i < fr.length; i++) {
      const [a0, b0] = fr[i], [a1, b1] = fr[(i + 1) % fr.length];
      if (i === 0) {// the longest wall starts at the frame origin and runs along +a
        wall(a0, 0, P.doorA - DW, 0, gLo, H);wall(P.doorA + DW, 0, a1, 0, gLo, H);wall(P.doorA - DW, 0, P.doorA + DW, 0, DH, H);if (gLo < -.05) wall(P.doorA - DW, 0, P.doorA + DW, 0, gLo, -.02);
        solid(a0, 0, P.doorA - DW, 0, T_, -1, H);solid(P.doorA + DW, 0, a1, 0, T_, -1, H);
      } else {wall(a0, b0, a1, b1, gLo, H);solid(a0, b0, a1, b1, T_, -1, H);}
    }
    // roof and ceiling, the floor
    const shp = (pts, flip) => {const s = new T.Shape(pts.map(([a, b]) => new T.Vector2(a, flip ? b : -b)));const g = new T.ShapeGeometry(s);g.rotateX(flip ? Math.PI / 2 : -Math.PI / 2);return g;};
    add(shp(fr, false), roofMat, 0, H + .02, 0);add(shp(fr, true), ceilMat, 0, H - .02, 0).castShadow = false;
    // the floor: flat under the courts; where a path or the ground model rises above it in a corner, the floor rises over it
    const lift = (a, b) => {const w = Wp(a, b);return Math.max(0, world.heightWorld(w.x, w.z) + .04 - Y0);};
    const liftFloor = g0 => {
      const src = g0.index ? g0.toNonIndexed() : g0, P0 = src.attributes.position, tris = [];
      const split = (A, B, C, k) => {const e = Math.max(Math.hypot(A[0] - B[0], A[2] - B[2]), Math.hypot(B[0] - C[0], B[2] - C[2]), Math.hypot(C[0] - A[0], C[2] - A[2]));
        if (e <= .8 || k > 8) {tris.push(A, B, C);return;}const m = (p, q) => [(p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2], ab = m(A, B), bc = m(B, C), ca = m(C, A);
        split(A, ab, ca, k + 1);split(ab, B, bc, k + 1);split(ca, bc, C, k + 1);split(ab, bc, ca, k + 1);};
      for (let i = 0; i < P0.count; i += 3) split([P0.getX(i), 0, P0.getZ(i)], [P0.getX(i + 1), 0, P0.getZ(i + 1)], [P0.getX(i + 2), 0, P0.getZ(i + 2)], 0);
      const pos = new Float32Array(tris.length * 3);tris.forEach((v, i) => {pos[i * 3] = v[0];pos[i * 3 + 1] = lift(v[0], v[2]);pos[i * 3 + 2] = v[2];});
      const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(pos, 3));g.computeVertexNormals();return g;
    };
    add(liftFloor(shp(fr, false)), floorMat, 0, 0, 0).castShadow = false;
    floors.push({name: P.name, points: fr.map(([a, b]) => Wp(a, b)), height: q => {const f = toFrame(q.x, q.z);return Y0 + lift(f.a, f.b);}, ceilingHeight: H - .1, surfaceKind: 'wood'});
    // the doorstep: a short ramp from the ground outside up to the floor
    {const wo = Wp(P.doorA, -3), yOut = Math.min(Y0, world.heightWorld(wo.x, wo.z));
      floors.push({name: `${P.name} door`, points: [Wp(P.doorA - DW, -3), Wp(P.doorA + DW, -3), Wp(P.doorA + DW, .3), Wp(P.doorA - DW, .3)], height: q => yOut + (Y0 - yOut) * clamp((toFrame(q.x, q.z).b + 3) / 3, 0, 1), ceilingHeight: Infinity, surfaceKind: 'stone'});
      if (Y0 - yOut > .08) {const g = new T.BoxGeometry(2 * DW, 1, 3);const pa = g.attributes.position;for (let i = 0; i < pa.count; i++) {const z = pa.getZ(i), y = pa.getY(i);pa.setY(i, y > 0 ? (yOut - Y0) * (.5 - z / 3) + .0 : yOut - Y0 - .3);}g.computeVertexNormals();add(g, mk({color: 0x9a968e, roughness: .9}), P.doorA, 0, -1.5);}}
    const door = new T.Mesh(new T.PlaneGeometry(2 * DW, DH), mk({color: 0x9fb4c4, roughness: .1, metalness: .4, transparent: true, opacity: .35, side: T.DoubleSide}));door.position.set(P.doorA - DW, DH / 2, -DW);door.rotation.y = Math.PI / 2;door.userData.noMerge = true;hall.add(door);
    // the sign over the door
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');c.width = 512;c.height = 96;const g = c.getContext('2d');g.fillStyle = '#123a5c';g.fillRect(0, 0, 512, 96);g.fillStyle = '#fff';g.font = 'bold 44px Arial';g.textAlign = 'center';g.fillText(P.name.toUpperCase(), 256, 52);g.font = '22px Arial';g.fillText('Badminton · rackets lent inside', 256, 84);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;const s = new T.Mesh(new T.PlaneGeometry(4.2, .8), mk({map: t, roughness: .6}));s.position.set(P.doorA, DH + .7, -.06);s.rotation.y = Math.PI;s.userData.noMerge = true;hall.add(s);
    }
    // ceiling lamps over the courts (emissive panels: no new lights)
    // the courts: green, white lines, posts and nets
    const lines = (() => {if (typeof document === 'undefined') return null;const c = document.createElement('canvas'), k = 40;c.width = Math.round(13.4 * k);c.height = Math.round(6.1 * k);const g = c.getContext('2d');g.fillStyle = '#2f7d5c';g.fillRect(0, 0, c.width, c.height);g.strokeStyle = '#fff';g.lineWidth = .04 * k;
      const X = u => (u + 6.7) * k, Y = v => (3.05 - v) * k, ln = (u0, v0, u1, v1) => {g.beginPath();g.moveTo(X(u0), Y(v0));g.lineTo(X(u1), Y(v1));g.stroke();};
      g.strokeRect(X(-6.7) + 1, Y(3.05) + 1, 13.4 * k - 2, 6.1 * k - 2);for (const v of [-2.59, 2.59]) ln(-6.7, v, 6.7, v);for (const u of [-1.98, 1.98, -5.94, 5.94]) ln(u, -3.05, u, 3.05);ln(-6.7, 0, -1.98, 0);ln(1.98, 0, 6.7, 0);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 8;return t;})();
    const courtMat = mk({color: 0xffffff, map: lines, roughness: .6, emissive: 0x0d2a1e, emissiveIntensity: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}, true);
    const postMat = lib.metal ? lib.metal(0x2b2f33, .4) : mk({color: 0x2b2f33}), netMat = mk({color: 0x111111, roughness: .9, transparent: true, opacity: .55, side: T.DoubleSide, depthWrite: false}), tapeMat = mk({color: 0xffffff, roughness: .6});
    const courts = P.courts.map((ct, i) => {
      const g = new T.Group();g.position.set(ct.a, 0, ct.b);g.rotation.y = -Math.PI / 2;hall.add(g);// court u = hall b (into the hall), v = hall -a… (a group: x = u, z = v)
      const pl = new T.Mesh(new T.PlaneGeometry(13.4, 6.1), courtMat);pl.rotation.x = -Math.PI / 2;pl.position.y = .006;pl.receiveShadow = true;g.add(pl);
      for (const v of [-3.15, 3.15]) {const m = new T.Mesh(new T.CylinderGeometry(.03, .03, C.netPost, 8), postMat);m.position.set(0, C.netPost / 2, v);m.castShadow = true;g.add(m);}
      const nt = new T.Mesh(new T.PlaneGeometry(6.3, .76), netMat);nt.position.set(0, C.net - .38, 0);nt.rotation.y = Math.PI / 2;nt.userData.noMerge = true;g.add(nt);
      const tp = new T.Mesh(new T.BoxGeometry(.02, .04, 6.3), tapeMat);tp.position.set(0, C.net, 0);g.add(tp);
      for (const du of [-4, 4]) {const lp = new T.Mesh(new T.BoxGeometry(.4, .06, 3.2), lampMat);lp.position.set(du, H - .1, 0);g.add(lp);}
      obstacles.push(...[-1, 1].map(s => {const pa = ct.a + s * 3.15, pb = ct.b;return {points: [Wp(pa - .05, pb - .05), Wp(pa + .05, pb - .05), Wp(pa + .05, pb + .05), Wp(pa - .05, pb + .05)], minY: Y0, maxY: Y0 + 1.6, kind: 'net post'};}));
      return {i, g, a: ct.a, b: ct.b};
    });
    // court frame -> world: u along the court (hall b), v across (hall -a); the hall's frame maps (a, b) to the world
    const CW = (ct, u, y, v) => {const p = Wp(ct.a - v, ct.b + u);return new T.Vector3(p.x, Y0 + y, p.z);};
    const toCourt = (ct, x, z) => {const f = toFrame(x, z);return {u: f.b - ct.b, v: ct.a - f.a};};
    // rackets: a rack on the wall by the door
    const racketGeo = (() => {const g = new T.Group(), head = new T.Mesh(new T.TorusGeometry(.11, .007, 6, 24), mk({color: 0xd32f2f, roughness: .4, metalness: .3}));head.scale.set(.8, 1.05, 1);head.position.y = .5;g.add(head);
      const str = new T.Mesh(new T.CircleGeometry(.105, 18), mk({color: 0xffffff, transparent: true, opacity: .35, side: T.DoubleSide, depthWrite: false}));str.scale.set(.8, 1.05, 1);str.position.y = .5;str.userData.noMerge = true;g.add(str);
      const sh = new T.Mesh(new T.CylinderGeometry(.005, .005, .3, 5), mk({color: 0x222222, metalness: .6, roughness: .4}));sh.position.y = .25;g.add(sh);const hd = new T.Mesh(new T.CylinderGeometry(.014, .014, .2, 6), mk({color: 0x1565c0, roughness: .8}));hd.position.y = .02;g.add(hd);return g;})();
    const rackA = P.doorA + DW + 1.6;{const brd = new T.Mesh(new T.BoxGeometry(2.0, .9, .04), lib.wood ? lib.wood(0xb08550) : mk({color: 0xb08550}));brd.position.set(rackA, 1.45, T_ + .03);hall.add(brd);for (let k = 0; k < 6; k++) {const r = racketGeo.clone();r.position.set(rackA - .8 + k * .32, 1.05, T_ + .07);r.rotation.z = .1;hall.add(r);}}
    // the shuttle, your racket, the players
    const shuttleGeo = (() => {const g = new T.ConeGeometry(.033, .07, 12, 1, true);g.translate(0, .035, 0);return g;})();
    const mkShuttle = () => {const s = new T.Group(), sk = new T.Mesh(shuttleGeo, mk({color: 0xffffff, roughness: .7, side: T.DoubleSide})), cork = new T.Mesh(new T.SphereGeometry(.013, 8, 6), mk({color: 0xf0ead8}));s.add(sk, cork);s.visible = false;s.userData.noMerge = true;group.add(s);return s;};
    const shuttle = mkShuttle(), remoteShuttles = new Map();
    const AV = avatars || (typeof window !== 'undefined' && window.GameAvatars ? window.GameAvatars.create({T, lib}) : null);
    const npc = AV ? AV.avatar(5, 'Ingrid', 0x6a1b9a) : null, me = AV ? AV.avatar(0, '', 0xd32f2f) : null;
    const handRacket = av => {if (!av) return null;const r = racketGeo.clone();r.position.set(0, -.33, -.05);r.rotation.set(-1.4, 0, 0);av.joints.R.el.add(r);return r;};
    for (const av of [npc, me]) if (av) {av.group.visible = false;av.group.userData.noMerge = true;group.add(av.group);handRacket(av);}
    if (lib.mergeStatic) lib.mergeStatic(hall, o => !!o.userData.noMerge);
    if (lib.freeAfterUpload) hall.traverse(o => {if (o.userData.merged) lib.freeAfterUpload(o);});// (still: the page's copy goes, issue #242)
    group.updateMatrixWorld(true);

    // ---------------- Play ----------------
    const doc = typeof document !== 'undefined' ? document : null, hud = doc ? Object.assign(doc.createElement('div'), {className: 'game-card'}) : null;if (hud) {hud.id = 'badHud_' + P.id;hud.hidden = true;doc.body.appendChild(hud);}
    const store = typeof localStorage !== 'undefined' ? localStorage : null;let save = B.readSave(store);const persist = () => {try {if (store) store.setItem(B.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};
    const game = {group, obstacles, floors, active: false, music: 'discgolf', name: 'Badminton', hallId: P.id};
    const nowS = () => (net && net.now ? net.now() : Date.now()) / 1000;
    let S = null;// {ct, side, vs (a remote id or null), match, rally, me {u, v, swing, held, flip}, ai {u, v, plan, decided}, msg, pause, level, m, lost, lt, hit, flip}
    const nearCourt = p => {const f = toFrame(p.x, p.z);if (f.a < -1 || Math.abs(p.y - Y0) > 2.5) return null;let best = null, bd = 9.5;for (const ct of courts) {const d = Math.hypot(f.a - ct.a, f.b - ct.b);if (d < bd) {bd = d;best = ct;}}return best;};
    const peersOn = ct => (net && net.peers ? net.peers() : []).filter(r => r.st && Array.isArray(r.st.golf) && r.st.golf[0] === 'bd' && r.st.golf[1] === P.id && r.st.golf[2] === ct.i);
    game.near = p => {
      const ct = nearCourt(p);if (!ct) return null;const ps = peersOn(ct);
      if (ps.length >= 2) return `Court ${ct.i + 1}: two players are playing`;
      if (ps.length === 1) return `□ Play badminton against ${ps[0].name} (court ${ct.i + 1}, first to 11)`;
      return `□ Badminton on court ${ct.i + 1}: against Ingrid (${B.LEVELS[save.level].name}), first to 11`;
    };
    // st.golf = ['bd', hall, court, side, match, lost, lastLost, the newest own hit t0, u, y, v, vu, vy, vv (court frame, t0 0 = none), flags (1 AI, 2 serve)]
    const decodeGolf = a => ({side: a[3] | 0, m: a[4] | 0, l: a[5] | 0, lt: +a[6] || 0, hit: +a[7] > 0 ? a.slice(7, 14).map(Number) : null, ai: !!(a[14] & 1), serve: !!(a[14] & 2)});
    game.start = p => {
      const ct = nearCourt(p) || courts[0], ps = peersOn(ct), them = ps[0] ? decodeGolf(ps[0].st.golf) : null;
      const side = them ? 1 - them.side : 0;
      S = {ct, side, flip: side === 1 ? -1 : 1, vs: ps[0] ? ps[0].id : null, vsName: ps[0] ? ps[0].name : null, m: them ? them.m : 1, lost: 0, lt: 0, hit: null, level: save.level, msg: '', pause: 0, me: {u: -6, v: 0, swing: -1, held: false}, ai: {u: 6, v: 0, plan: null, decided: false, swing: -1}, rally: null, match: null, seen: null, sh: null};
      newMatch();game.active = true;if (me) me.group.visible = true;if (npc) npc.group.visible = !S.vs;
      const w = CW(ct, -6 * S.flip, 0, 0);return {x: w.x, z: w.z, y: Y0, yaw: Math.atan2(-(CW(ct, 0, 0, 0).x - w.x), -(CW(ct, 0, 0, 0).z - w.z))};
    };
    function newMatch() {
      S.match = new B.Match(Math.random() < .5 ? 'you' : 'npc');S.lost = 0;S.lt = 0;S.hit = null;S.won = null;
      if (S.vs) {S.msg = `Against ${S.vsName} · first to 11`;newRally();return;}
      S.msg = `First to 11 against Ingrid (${B.LEVELS[S.level].name}) · △ changes the level before the first point`;newRally();
    }
    function newRally() {
      const sc = S.vs ? null : S.match.serveCourt();
      if (!S.vs) {S.rally = new B.Rally(sc.who, sc.v);S.rally.ball = null;S.serveWait = sc.who === 'npc' ? 1.3 : 0;S.ai.plan = null;S.ai.decided = false;}
      shuttle.visible = false;
    }
    game.stop = () => {game.active = false;S = null;if (hud) hud.hidden = true;shuttle.visible = false;if (npc) npc.group.visible = false;if (me) me.group.visible = false;};
    // (in my own frame I am always at u < 0: side 1 sees the court turned round)
    const CWm = (u, y, v) => CW(S.ct, u * S.flip, y, v * S.flip);
    const sfx = (n, o2) => audio && audio.sfx && audio.sfx(n, o2);
    function predictTo(b, uPlane) {const s = {...b};for (let t = 0; t < 4; t += 1 / 60) {B.stepShuttle(s, 1 / 60);if ((s.u - uPlane) * Math.sign(b.vu || 1) >= 0 || s.y < .25) return {u: s.u, v: s.v, y: s.y, t};}return null;}
    function myShot(p, input, timing) {
      const mv = input.move || {x: input.hyzer || 0, y: 0}, high = p.y > 2.0;
      let type = mv.y < -.4 ? 'clear' : mv.y > .4 ? 'drop' : p.y < 1.1 ? 'lift' : 'drive';if (input.alt && high) type = 'smash';
      const err = .12 + Math.abs(timing) * .7 + (input.drunk || 0) * .8 + (type === 'smash' ? .2 : 0);
      const aim = clamp(mv.x * 1.2 + timing * .5, -1, 1);
      return {type, vel: B.shotVel(type, {u: p.u, y: p.y, v: p.v}, 1, aim, Math.random, err)};
    }
    function serveVel(who, long, aimV = 0) {
      const sc = S.match.serveCourt(), dir = who === 'you' ? 1 : -1, from = {u: -dir * 2.6, y: 1.05, v: sc.v * 1.1 * (who === 'you' ? 1 : 1)};
      const depth = long ? 5.9 + Math.random() * .5 : 2.15 + Math.random() * .4, tv = -sc.v * (1.0 + Math.random() * .5) + aimV * .3;
      return {from, vel: B.solveShot(from, {u: dir * depth, v: tv}, long ? 1.85 : 1.0)};
    }
    function endPoint(over) {
      const winner = B.other(over.loser);S.match.point(winner);sfx(winner === 'you' ? 'coin' : 'thud', {gain: .3});
      S.msg = `${winner === 'you' ? 'Your point' : 'Ingrid’s point'} (${over.why}) · ${S.match.score.you}–${S.match.score.npc}`;S.pause = S.match.winner ? 3.5 : 1.6;
    }
    function finish(won, score, vs) {
      save = B.record(save, {won, level: S.level, score, versus: vs});persist();for (const b of B.badgesFor({won, level: S.level, score, versus: vs})) game.onBadge && game.onBadge(b);
      if (won && game.onWin) game.onWin(vs ? `You beat ${S.vsName} at badminton` : `You beat Ingrid (${B.LEVELS[S.level].name}) at badminton`, vs ? 80 : [40, 80, 150][S.level]);
    }
    game.update = (dt, input, camera) => {
      if (!game.active || !S) return {};
      if (input.cancel) {const m = S.vs ? 'Badminton stopped.' : `Badminton stopped at ${S.match.score.you}–${S.match.score.npc}.`;game.stop();return {done: m};}
      const held = input.charge > 0, pressed = held && !S.me.held;S.me.held = held;
      if (pressed) S.me.swing = 0;if (S.me.swing >= 0) {S.me.swing += dt;if (S.me.swing > .32) S.me.swing = -1;}
      // another player came to the other side of this court: a game against them instead of Ingrid
      if (!S.vs) {const r = peersOn(S.ct).find(q => {const g = decodeGolf(q.st.golf);return g.side === 1 && !g.ai;});if (r) {S.vs = r.id;S.vsName = r.name;S.m = Math.max(S.m, decodeGolf(r.st.golf).m);if (npc) npc.group.visible = false;newMatch();}}
      const mv = input.move || {x: input.hyzer || 0, y: 0}, out = S.vs ? versusTick(dt, input, pressed) : aiTick(dt, input, pressed);
      if (out && out.done) return out;
      // moving: the stick (↑ toward the net), plus a pull toward where the shuttle will come down to you
      const b = S.sh;let au = 0, av = 0;
      if (b && b.vu < 0 && b.u < 2) {const p = predictTo(b, S.me.u + .5);if (p) {au = clamp((p.u - .5 - S.me.u) * 1.2, -1, 1);av = clamp((p.v - .35 - S.me.v) * 1.6, -1, 1);}}
      S.me.u = clamp(S.me.u + (-mv.y * 4.2 * .55 + au * 3.2) * dt, -6.9, -.7);S.me.v = clamp(S.me.v + (mv.x * 4.2 * .55 + av * 3.4) * dt, -3.0, 3.0);
      // the meshes and the camera
      const st = CWm(S.me.u, 0, S.me.v), look = CWm(4, 0, S.me.v * .3);
      if (me) {me.group.position.set(st.x, Y0, st.z);me.group.rotation.y = Math.atan2(-(look.x - st.x), -(look.z - st.z));poseSwing(me, S.me.swing, .32);me.update(dt, camera || {position: new T.Vector3()}, false);}
      if (npc && !S.vs) {const q = CWm(S.ai.u, 0, S.ai.v), l2 = CWm(-4, 0, 0);npc.group.position.set(q.x, Y0, q.z);npc.group.rotation.y = Math.atan2(-(l2.x - q.x), -(l2.z - q.z));S.ai.swing = S.ai.swing >= 0 ? (S.ai.swing + dt > .35 ? -1 : S.ai.swing + dt) : -1;poseSwing(npc, S.ai.swing, .35);npc.update(dt, camera || {position: new T.Vector3()}, true);}
      if (S.sh) {shuttle.visible = true;shuttle.position.copy(CWm(S.sh.u, Math.max(.02, S.sh.y), S.sh.v));const vel = CWm(S.sh.u - S.sh.vu * .05, Math.max(.02, S.sh.y - S.sh.vy * .05), S.sh.v - S.sh.vv * .05);shuttle.lookAt(vel);shuttle.rotateX(Math.PI / 2);} else shuttle.visible = false;
      const cy = Math.max(3.0, S.sh ? Math.min(6, S.sh.y * .5 + 2) : 3), cp = inHall(CWm(S.me.u - 4.2, cy, S.me.v * .6)), la = CWm(Math.min(6.5, S.me.u + 7), S.sh ? clamp(S.sh.y * .45, .8, 3) : 1, S.me.v * .3);
      renderHud();
      return {stand: {x: st.x, z: st.z, y: Y0}, camera: {x: cp.x, y: cp.y, z: cp.z, lookAt: la}};
    };
    function poseSwing(av, swing, len) {
      av.pose({stance: 'stand', speed: 0, dt: 0});const R = av.joints.R, k = swing >= 0 ? Math.sin(Math.min(1, swing / len) * Math.PI) : 0;
      R.sh.rotation.set(1.2 + k * 1.6, 0, -.3 - k * .3);R.el.rotation.set(.6 - k * .5, 0, 0);av.joints.L.sh.rotation.set(.6, 0, .4);
    }
    // ---------- against the AI ----------
    function aiTick(dt, input, pressed) {
      const R = S.rally, L = B.ai(S.level);
      if (S.pause > 0) {
        S.pause -= dt;
        if (S.pause <= 0) {
          if (S.match.winner) {const won = S.match.winner === 'you', sc = [S.match.score.you, S.match.score.npc], m = `${won ? 'You win' : 'Ingrid wins'} ${sc[0]}–${sc[1]}!`;finish(won, sc, false);game.stop();return {done: m};}
          newRally();S.msg = S.match.server === 'you' ? 'Your serve: R2 (stick ↑ a long serve)' : 'Ingrid serves';
        }
        return null;
      }
      if (input.triangle && S.match.score.you + S.match.score.npc === 0) {S.level = (S.level + 1) % 3;save.level = S.level;persist();S.msg = `Ingrid plays at level: ${B.LEVELS[S.level].name}`;}
      const sc = S.match.serveCourt();
      if (!R.ball && sc.who === 'you') {S.me.u = Math.min(S.me.u, -2.4);S.me.v = sc.v * 1.1;if (pressed) {const s = serveVel('you', (input.move || {y: 0}).y < -.4, (input.move || {x: 0}).x);R.ball = {...s.from};R.hit('you', s.vel);sfx('shuttle');S.me.swing = 0;}}
      else if (!R.ball && sc.who === 'npc') {S.ai.u = 2.6;S.ai.v = sc.v * 1.1;S.serveWait -= dt;if (S.serveWait <= 0) {const s = serveVel('npc', Math.random() < .35);R.ball = {...s.from};R.hit('npc', s.vel);S.ai.swing = 0;sfx('shuttle');}}
      else if (R.ball && !R.over) {
        const b = R.ball;
        // your hit: in the swing, the shuttle within reach of your racket
        if (R.last === 'npc' && S.me.swing >= 0 && S.me.swing <= .26 && b.u < 0) {
          const dv = b.v - (S.me.v + .3), du = b.u - S.me.u;
          if (Math.abs(dv) < 1.1 && du > -1.0 && du < 1.3 && b.y > .25 && b.y < 3.1) {const timing = clamp((S.me.swing - .12) / .12, -1, 1), sh = myShot(b, input, timing);if (R.hit('you', sh.vel)) {sfx(sh.type === 'smash' ? 'smash' : 'shuttle');S.me.swing = -1;S.msg = sh.type === 'smash' ? 'Smash!' : timing < -.6 ? 'Early!' : timing > .6 ? 'Late!' : `Good ${sh.type}`;}}
        }
        // the AI moves to where the shuttle comes down and plays it back (or misses now and then)
        if (R.last === 'you' && b.vu > 0 && b.u > -1) {
          if (!S.ai.plan) {const p = predictTo(b, 4.6);S.ai.plan = {u: p ? clamp(p.u + .4, .8, 6.6) : 4, v: p ? p.v : 0, react: L.react};S.ai.landing = B.landing(b);}
          S.ai.plan.react -= dt;if (S.ai.plan.react <= 0) {const tu = clamp(S.ai.landing.u + .5, .8, 6.8), tv = S.ai.landing.v - .3;S.ai.u += clamp(tu - S.ai.u, -L.speed * dt, L.speed * dt);S.ai.v += clamp(tv - S.ai.v, -L.speed * dt, L.speed * dt);}
          const du = b.u - S.ai.u, dv = b.v - (S.ai.v + .3);
          if (b.u > .2 && Math.abs(du) < 1.1 && Math.abs(dv) < 1.1 && b.y > .3 && b.y < 3.0 && !S.ai.decided && (b.vy < 0 || b.y < 2.6)) {
            S.ai.decided = true;
            if (Math.random() < L.miss + (Math.abs(dv) > .8 ? .2 : 0)) S.msg = 'Ingrid misses!';
            else {const ch = B.aiChoose(S.level, b, S.me.v), vel = B.shotVel(ch.type, {u: b.u, y: b.y, v: b.v}, -1, -ch.aim, Math.random, ch.err);R.hit('npc', vel);S.ai.swing = 0;sfx(ch.type === 'smash' ? 'smash' : 'shuttle');}
          }
        } else {S.ai.plan = null;S.ai.decided = false;if (R.last === 'npc') {S.ai.u += clamp(4.2 - S.ai.u, -2 * dt, 2 * dt);S.ai.v += clamp(0 - S.ai.v, -2 * dt, 2 * dt);}}
        for (const e of R.step(dt)) {if (e.type === 'net') sfx('thud', {gain: .2});if (e.type === 'land') sfx('pingBounce', {gain: .3});if (e.type === 'over') endPoint(e);}
      }
      S.sh = R.ball || null;
      // the newest hit, for others watching (court frame)
      if (R.ball && R.last && R.hits !== S.aiHits) {S.aiHits = R.hits;S.aiHit = [nowS(), R.ball.u, R.ball.y, R.ball.v, R.ball.vu, R.ball.vy, R.ball.vv];}
      return null;
    }
    // ---------- against another player ----------
    // My hit [t0, u, y, v, vu, vy, vv] is sent in the court's own frame (side 0's); I play in mine (I am always at u < 0).
    const toNet = h => [h[0], h[1] * S.flip, h[2], h[3] * S.flip, h[4] * S.flip, h[5], h[6] * S.flip];
    function versusTick(dt, input, pressed) {
      const ps = peersOn(S.ct).filter(r => r.id === S.vs), them = ps[0] ? decodeGolf(ps[0].st.golf) : null;
      if (!them) {S.msg = `${S.vsName} left the court`;S.vsGone = (S.vsGone || 0) + dt;if (S.vsGone > 3) {game.stop();return {done: `${S.vsName} left: the game is over.`};}return null;}
      S.vsGone = 0;if (them.m > S.m) {S.m = them.m;S.lost = 0;S.lt = 0;S.hit = null;S.won = null;}
      const mine = {s: S.side, l: S.lost, lt: S.lt}, vs = B.versus(mine, them);
      const theirs = them.hit ? {h: toNet(them.hit), serve: them.serve} : null, mineH = S.hit, last = !theirs ? mineH : !mineH ? theirs : theirs.h[0] > mineH.h[0] ? theirs : mineH, h = last ? last.h : null;
      // the shuttle: the newest hit, flown on to now (both computers see the same flight)
      const key = h ? h.join(',') : '';if (key !== S.seen) {S.seen = key;S.judged = false;S.netted = false;S.sh = h ? B.shuttleAt(h, nowS()) : null;S.by = last ? (last === theirs ? 'them' : 'me') : null;S.serveHit = !!(last && last.serve);}
      else if (S.sh && S.sh.y > 0) {const u0 = S.sh.u, y0 = S.sh.y;B.stepShuttle(S.sh, dt);if (!S.judged && (u0 < 0) !== (S.sh.u < 0) && Math.abs(S.sh.v) < 3.2) {const y = y0 + (S.sh.y - y0) * Math.abs(u0) / Math.abs(S.sh.u - u0 || 1);if (y < C.net) {S.sh.u = u0 < 0 ? -.03 : .03;S.sh.vu = 0;S.netted = true;}}if (S.sh.y <= 0) S.sh.y = 0;}
      const b = S.sh, rallyOver = !b || b.y <= 0 || S.netted;
      // judge only my own lost points
      if (b && !S.judged && (b.y <= 0 || S.netted)) {
        S.judged = true;const serve = S.serveHit, myCourt = b.u < 0, inside = Math.abs(b.u) <= C.L / 2 && Math.abs(b.v) <= C.Ws / 2 && (!serve || Math.abs(b.u) >= C.short);
        let lost = false, why = '';
        if (S.by === 'them' && !S.netted && myCourt && inside) {lost = true;why = 'it landed in';}
        if (S.by === 'me' && (S.netted || myCourt || !inside)) {lost = true;why = S.netted ? 'into the net' : myCourt ? 'it did not cross the net' : 'out';}
        if (lost) {S.lost++;S.lt = nowS();S.msg = `Their point (${why})`;sfx('thud', {gain: .3});} else S.msg = 'Your point!';
        S.netted = false;
      }
      const v2 = B.versus({s: S.side, l: S.lost, lt: S.lt}, them);
      if (v2.winner && !S.won) {S.won = v2.winner;finish(v2.winner === 'me', [v2.me, v2.them], true);S.msg = v2.winner === 'me' ? `You win ${v2.me}–${v2.them}!` : `${S.vsName} wins ${v2.them}–${v2.me}`;S.wonT = 5;}
      if (S.won) {S.wonT -= dt;if (S.wonT <= 0) {S.m++;S.lost = 0;S.lt = 0;S.hit = null;S.won = null;S.sh = null;}return null;}
      // serving: the rally's winner, when the shuttle is down
      const serving = v2.server === 'me' && rallyOver;
      if (serving) {const sc = B.serveSide(v2.me, 'you');S.me.u = Math.min(S.me.u, -2.4);S.me.v = sc * 1.1;if (pressed) {const long = (input.move || {y: 0}).y < -.4, from = {u: -2.6, y: 1.05, v: sc * 1.1}, vel = B.solveShot(from, {u: long ? 6.0 : 2.3, v: -sc * 1.2}, long ? 1.85 : 1.0);S.hit = {h: [nowS(), from.u, from.y, from.v, vel.vu, vel.vy, vel.vv], serve: true};sfx('shuttle');}}
      else if (b && S.by === 'them' && b.u < 0 && b.y > .25 && S.me.swing >= 0 && S.me.swing <= .26) {
        const dv = b.v - (S.me.v + .3), du = b.u - S.me.u;
        if (Math.abs(dv) < 1.1 && du > -1.0 && du < 1.3 && b.y < 3.1) {const timing = clamp((S.me.swing - .12) / .12, -1, 1), sh = myShot(b, input, timing);S.hit = {h: [nowS(), b.u, b.y, b.v, sh.vel.vu, sh.vel.vy, sh.vel.vv], serve: false};S.me.swing = -1;sfx(sh.type === 'smash' ? 'smash' : 'shuttle');S.msg = `Good ${sh.type}`;}
      }
      S.vsScore = v2;if (serving) S.msg = 'Your serve: R2 (stick ↑ long)';
      return null;
    }
    function renderHud() {
      if (!hud) return;hud.hidden = false;const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);
      let head;
      if (S.vs) {const v = S.vsScore || {me: 0, them: 0};head = `<b>Badminton · You ${v.me} – ${v.them} <span data-raw>${esc(S.vsName)}</span></b><span>${P.name}, court ${S.ct.i + 1} · first to 11</span>`;}
      else head = `<b>Badminton · You ${S.match.score.you} – ${S.match.score.npc} Ingrid</b><span>${P.name}, court ${S.ct.i + 1} · ${B.LEVELS[S.level].name} · first to 11 · ${S.match.server === 'you' ? 'your serve' : 'Ingrid serves'}</span>`;
      hud.innerHTML = `${head}<small>${esc(S.msg)}</small><small>R2 swing (timing!) · stick ↑ clear · ↓ drop · L2 smash (high shuttle) · ←→ aim · left stick move · △ level (0–0) · ○ quit</small>`;
    }
    // what others see: [kind 'bd', hall, court, side, match, lost, lastLost, hit…, ai]
    game.net = () => {
      if (!S) return null;const r3 = v => Math.round(v * 1000) / 1000;
      // against the AI the shuttle in flight is sent too, so others watching see it
      const h = S.vs ? (S.hit ? toNet(S.hit.h) : null) : S.rally && S.rally.ball && S.rally.last && !S.rally.over ? (S.aiHit || null) : null;
      return ['bd', P.id, S.ct.i, S.side, S.m, S.lost, r3(S.lt), ...(h ? h.map(r3) : [0, 0, 0, 0, 0, 0, 0]), (S.vs ? 0 : 1) | (S.vs && S.hit && S.hit.serve ? 2 : 0)];
    };
    // other players' shuttles on these courts (seen from the side)
    game.tickRemote = (dt, p) => {
      const ps = net && net.peers ? net.peers() : [], seen = new Set();
      if (!p || toFrame(p.x, p.z).a < -60) {for (const s of remoteShuttles.values()) s.visible = false;return;}
      for (const r of ps) {
        const g = r.st && r.st.golf;if (!Array.isArray(g) || g[0] !== 'bd' || g[1] !== P.id || g.length < 14) continue;const ct = courts[g[2]];if (!ct || (S && S.vs === r.id)) continue;
        seen.add(r.id);let s = remoteShuttles.get(r.id);if (!s) {s = mkShuttle();remoteShuttles.set(r.id, s);}
        const b = B.shuttleAt(g.slice(7, 14), nowS());s.visible = b.y > 0;s.position.copy(CW(ct, b.u, Math.max(.02, b.y), b.v));
      }
      for (const [id, s] of remoteShuttles) if (!seen.has(id)) s.visible = false;
    };
    game.poi = () => [{x: (P.courts[0].c[0]), s: P.courts[0].c[1], label: `${P.name}: badminton`, glyph: '🏸', color: '#6a1b9a', kind: 'badminton'}];
    game.debug = () => ({S, Y0, Y00, gLo, courts, CW, toCourt, plan: P});
    return game;
  }
  return {prepare, planCourts, createHall};
});

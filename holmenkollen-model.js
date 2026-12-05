/* Holmenkollen (issue #193): the place round the ski jump. The ground, roads and houses come from the district patch
 * 'holmenkollen' (tools/make-district.py); this module adds what the patch does not have (data: holmenkollen-extra-data.js,
 * tools/make-holmenkollen.py):
 * - Holmenkollbakken (2010): the steel in-run on its tower, cantilevered out over the hill, its sides clad in steel mesh, the ice
 *   tracks, the start bars (20 gates), the stairs beside the track, the start house and the viewing platform on top, the lift (a
 *   glass cabin on the tower's side, from the ski museum's lobby at its foot); the take-off table; the landing hill (green mats in
 *   summer, white with snow) with the K line (red), the HS line (blue), the fall line (green), distance boards every 5 m; the wind
 *   nets on both sides; the stands round the out-run and along the hill; the judges' tower; the floodlights; flags.
 * - The spruce forest of the patch (the forest mask, planted like Grefsenkollen's: GameGrefsen.forest / cellTrees).
 * - Holmenkollen kapell and Holmenkollen Park hotel (dark timber, dragon style) at their real footprints.
 * The jump's own frame (ski-jump.js): d along the axis from the take-off edge (+ down the hill), y up from the edge, o to the right.
 * HolmenkollenModel.prepare(DISTRICTS, data, District) (before Surroundings.create): drops the patch buildings the model replaces,
 *   the patch trees on the jump, and shapes the patch ground under the landing hill to the hill's profile (0.35 m under it).
 * HolmenkollenModel.create({T, lib, world, nightLights, hill (SkiJump.hill), data}) -> {group, far, jg (the jump frame group),
 *   frame {W(d, o) -> world {x, z}, J(x, z) -> {d, o}, Y0, yaw (downhill), yRel(x, z) (ground, jump frame)}, obstacles, floors, poi,
 *   spots {lobby, door, liftLobby, liftHouse, liftTop, platform, startHouse, outrunSign, judges, tvCams}, gateBar(g), cabin,
 *   update(camera, dt, {snow, night}),
 *   solids(pos), stats()}.
 * The way to the start bar (issue #329, skijump-way.js): the lift stops at the lobby, the start house and the platform; blue signs
 *   (one picture, one mesh: the banner over the museum door, a pylon at its steps, way signs at the roads, signs at the lift's doors,
 *   on the platform and over the in-run), a yellow line on the start house floor, the stair hole cut out of the platform.
 * Pure (tests/skijump.test.cjs): halfWidth(d), STAIR, TOWER, PLATFORM, insideRect.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HolmenkollenModel = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const RAD = Math.PI / 180;
  // The landing hill's half width (m) along the axis: 11 m at the knoll, 20 m at the bottom, the out-run opening to 26 m.
  const halfWidth = d => d < 0 ? 9 : d < 160 ? 11 + 9 * Math.min(1, d / 150) : Math.min(26, 20 + (d - 160) * .2);
  // The tower (core d, o), the start house, the viewing platform (y over the edge), the stair between them and the museum lobby.
  const TOWER = {d0: -98, d1: -90, o0: -4, o1: 4, top: 57};
  const PLATFORM = {d0: -102, d1: -74, o0: -8, o1: 7, y: 47};
  const HOUSE = {d0: -90, d1: -78.85, o0: -3.6, o1: 3.6};
  const STAIR = {o0: 2.2, o1: 3.4, dTop: -80, dLow: -88};// from the platform down to the start house (o0..o1 wide)
  const MUSEUM = {d0: -106, d1: -84, o0: -17, o1: -4.5, door: [-96, -93.5], height: 6};
  const CABIN = {d: -93.5, o: -5.5, w: 2, l: 2.4};// the lift's glass cabin on the tower's left side
  const DECK = {o0: -2.8, o1: 2.8, track: -.9};
  const clamp01 = v => Math.max(0, Math.min(1, v)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const insideRect = (r, d, o) => d >= r.d0 && d <= r.d1 && o >= r.o0 && o <= r.o1;
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};

  function frameOf(data) {
    const J = data.jump, b = J.bearing * RAD, U = [Math.sin(b), -Math.cos(b)], N = [-U[1], U[0]], E = J.edge;
    const L = (d, o) => [E[0] + U[0] * d + N[0] * o, E[1] + U[1] * d + N[1] * o];
    const toJ = (x, s) => ({d: (x - E[0]) * U[0] + (s - E[1]) * U[1], o: (x - E[0]) * N[0] + (s - E[1]) * N[1]});
    return {E, U, N, L, toJ};
  }
  // The hill's footprint in the jump frame (a ring), for the ground shaping and the walk floor.
  const hillRing = (d0 = 0, d1 = 200, step = 4) => {const a = [], b = [];for (let d = d0; d <= d1; d += step) {a.push([d, -halfWidth(d)]);b.push([d, halfWidth(d)]);}return [...a, ...b.reverse()];};

  function prepare(DISTRICTS, data, District, hillY) {
    const W = typeof window === 'undefined' ? globalThis : window;data = data || W.HOLMENKOLLEN;
    const d = DISTRICTS.find(p => p.name === 'holmenkollen');if (!d || !data) return null;
    const drop = new Set(data.drop || []);drop.add('w159200193');drop.add('w82213404');// the chapel and the hotel are modelled here
    d.buildings = d.buildings.filter(b => !drop.has(b.id));
    const F = frameOf(data), J = data.jump;
    // Trees: none on the hill, the in-run or round the tower.
    d.trees = d.trees.filter(t => {const q = F.toJ(t.x, t.s);return !(q.d > -130 && q.d < 260 && Math.abs(q.o) < halfWidth(q.d) + 28);});
    // Roads and paths across the hill are cut there (the streets' surface would level the ground over the hill along them).
    const onHill = (x, s_) => {const q = F.toJ(x, s_);return q.d > -12 && q.d < 245 && Math.abs(q.o) < halfWidth(Math.max(0, q.d)) + 30;};
    let cut = 0;
    d.roads = d.roads.flatMap(r => {
      const out = [];let run = [];
      for (let i = 0; i < r.p.length; i += 2) {if (onHill(r.p[i], r.p[i + 1])) {if (run.length >= 4) out.push({...r, p: run});run = [];cut++;} else run.push(r.p[i], r.p[i + 1]);}
      if (run.length >= 4) out.push({...r, p: run});return out;
    });
    // The ground under the landing hill and the out-run: the hill's profile less 0.35 m (3 m beyond its sides too, then eased into the real ground over 34 m: the 8 m grid makes a steeper bank look like a cliff;
    // past the end of the out-run (d 200) eased into the real ground over 30 m).
    if (hillY) {
      const rel0 = J.groundAsl + 3 + d.seaRel;// the take-off edge (the table's top) relative to the stair door
      let n = 0;
      for (let j = 0; j < d.ns; j++) for (let i = 0; i < d.nx; i++) {
        const x = d.x0 + i * d.step, s = d.s0 + j * d.step, q = F.toJ(x, s);if (q.d < -10 || q.d > 232) continue;
        const w = halfWidth(q.d), out = Math.abs(q.o) - w;if (out > 37) continue;
        const want = rel0 + hillY(clamp(q.d, 0, 232)) - .35, k = j * d.nx + i, t = clamp01((out - 3) / 34), tl = clamp01((q.d - 200) / 30), e = 1 - (1 - t * t * (3 - 2 * t)) * (1 - tl * tl * (3 - 2 * tl));
        d.h[k] = want + (d.h[k] - want) * e;n++;
      }
      return {shaped: n, cut};
    }
    return {shaped: 0, cut};
  }

  function create({T, lib, world, nightLights, hill, data}) {
    const W = typeof window === 'undefined' ? globalThis : window;data = data || W.HOLMENKOLLEN;
    if (!data || !world.districts.some(d => d.name === 'holmenkollen')) return null;
    const F = frameOf(data), Jd = data.jump, H = hill, I = H.inrun;
    const dist = world.districts.find(p => p.name === 'holmenkollen'), Y0 = world.ground + Jd.groundAsl + H.table + dist.seaRel;// world y of the take-off edge
    const toW = (x, s) => world.toWorld(x, s);
    const Wp = (d, o) => {const l = F.L(d, o);return toW(l[0], l[1]);};
    const J = (x, z) => {const l = world.toLocal(x, z);return F.toJ(l.x, l.s);};
    const yRelNat = (d, o) => {const l = F.L(d, o);return world.yNatural(l[0], l[1]) - Y0;};
    const yRel = (d, o) => {const l = F.L(d, o);return world.yLocal(l[0], l[1]) - Y0;};
    const e0 = Wp(0, 0), e1 = Wp(1, 0), yaw = Math.atan2(-(e1.x - e0.x), -(e1.z - e0.z));
    const near = new T.Group(), farG = new T.Group();near.name = 'Holmenkollen';farG.name = 'Holmenkollen (far)';world.geoNear.add(near);world.geoFar.add(farG);
    const jg = new T.Group(), jf = new T.Group();jg.name = 'Holmenkollbakken';jf.name = 'Holmenkollbakken (far)';
    for (const g of [jg, jf]) {g.position.set(F.E[0], Y0, F.E[1]);g.rotation.y = Math.atan2(-F.U[1], F.U[0]);}
    near.add(jg);farG.add(jf);
    const obstacles = [], floors = [], poi = [], lampMats = [], judges = {};let signMat = null;
    const std = o => new T.MeshStandardMaterial({roughness: .8, metalness: 0, ...o});
    const canvasTex = (w, h, draw, rep) => {const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 8;if (rep) {t.wrapS = t.wrapT = T.RepeatWrapping;}return t;};
    // A mesh builder in the jump frame (x = d, y, z = o): triangles with uv in metres.
    function builder() {
      const pos = [], uv = [];
      const api = {
        tri(a, b, c, ua = [0, 0], ub = [1, 0], uc = [1, 1]) {pos.push(...a, ...b, ...c);uv.push(...ua, ...ub, ...uc);return api;},
        quad(a, b, c, d) {const lu = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), lv = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);api.tri(a, b, c, [0, 0], [lu, 0], [lu, lv]);api.tri(a, c, d, [0, 0], [lu, lv], [0, lv]);return api;},
        // a box from its 8 corners (b: bottom 4, t: top 4, each in order round)
        prism(b, t) {for (let i = 0; i < 4; i++) {const j = (i + 1) % 4;api.quad(b[i], b[j], t[j], t[i]);}api.quad(t[0], t[1], t[2], t[3]);api.quad(b[3], b[2], b[1], b[0]);return api;},
        box(d, y, o, sd, sy, so, ry = 0) {
          const c = Math.cos(ry), s = Math.sin(ry), P = (a, b, e) => [d + a * c + e * s, y + b, o - a * s + e * c], X = sd / 2, Y = sy / 2, Z = so / 2;
          return api.prism([P(-X, -Y, -Z), P(X, -Y, -Z), P(X, -Y, Z), P(-X, -Y, Z)], [P(-X, Y, -Z), P(X, Y, -Z), P(X, Y, Z), P(-X, Y, Z)]);
        },
        // a cylinder between two points
        rod(a, b, r, seg = 6) {
          const ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...ax), u = ax.map(v => v / L), t = Math.abs(u[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
          const p = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], pl = Math.hypot(...p);p.forEach((v, i) => p[i] = v / pl);
          const q = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
          for (let k = 0; k < seg; k++) {
            const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, o0 = [0, 1, 2].map(i => (p[i] * Math.cos(a0) + q[i] * Math.sin(a0)) * r), o1 = [0, 1, 2].map(i => (p[i] * Math.cos(a1) + q[i] * Math.sin(a1)) * r);
            api.quad([a[0] + o0[0], a[1] + o0[1], a[2] + o0[2]], [a[0] + o1[0], a[1] + o1[1], a[2] + o1[2]], [b[0] + o1[0], b[1] + o1[1], b[2] + o1[2]], [b[0] + o0[0], b[1] + o0[1], b[2] + o0[2]]);
          }
          return api;
        },
        geo() {if (!pos.length) return null;const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.computeVertexNormals();g.computeBoundingSphere();return g;}
      };
      return api;
    }
    const add = (parent, geo, mat, name, shadow = true) => {if (!geo) return null;const m = new T.Mesh(geo, mat);m.name = name;m.castShadow = shadow;m.receiveShadow = true;parent.add(m);return m;};
    // Collision helpers (world points from jump-frame corners).
    const rectObs = (d0, d1, o0, o1, minY, maxY, kind = 'building') => obstacles.push({points: [Wp(d0, o0), Wp(d1, o0), Wp(d1, o1), Wp(d0, o1)], minY: Y0 + minY, maxY: Y0 + maxY, kind});

    // ---------------- Materials ----------------
    const steel = std({color: 0x8a9096, roughness: .45, metalness: .65}), darkSteel = std({color: 0x4a5056, roughness: .5, metalness: .55});
    const concrete = lib.concrete ? lib.concrete(0xb9b6ae) : std({color: 0xb9b6ae});
    const meshTex = canvasTex(64, 64, (x, w, h) => {x.clearRect(0, 0, w, h);x.strokeStyle = 'rgba(170,176,182,.95)';x.lineWidth = 3;for (let i = 0; i <= 4; i++) {x.beginPath();x.moveTo(0, i * 16);x.lineTo(w, i * 16);x.stroke();x.beginPath();x.moveTo(i * 16, 0);x.lineTo(i * 16, h);x.stroke();}}, true);
    meshTex.repeat.set(1, 1);
    const meshMat = std({map: meshTex, transparent: true, alphaTest: .25, side: T.DoubleSide, metalness: .5, roughness: .5, depthWrite: true});
    const netTex = canvasTex(64, 64, (x, w, h) => {x.clearRect(0, 0, w, h);x.strokeStyle = 'rgba(30,34,36,.9)';x.lineWidth = 2;for (let i = 0; i <= 8; i++) {x.beginPath();x.moveTo(0, i * 8);x.lineTo(w, i * 8);x.stroke();x.beginPath();x.moveTo(i * 8, 0);x.lineTo(i * 8, h);x.stroke();}}, true);
    const netMat = std({map: netTex, transparent: true, alphaTest: .2, side: T.DoubleSide, roughness: .9});
    const glass = std({color: 0x9fc4d8, roughness: .08, metalness: .2, transparent: true, opacity: .35, side: T.DoubleSide, depthWrite: false});
    const iceMat = std({color: 0xf4f8fb, roughness: .18, metalness: 0});
    // The landing hill: grey stripes (the mats' rows, or groomed snow) tinted green in summer and white with snow (update()).
    const matTex = canvasTex(128, 128, (x, w, h) => {x.fillStyle = '#d8d8d8';x.fillRect(0, 0, w, h);for (let i = 0; i < 16; i++) {x.fillStyle = i % 2 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.12)';x.fillRect(i * 8, 0, 8, h);}for (let k = 0; k < 900; k++) {x.fillStyle = `rgba(0,0,0,${Math.random() * .08})`;x.fillRect(Math.random() * w, Math.random() * h, 1, 3);}}, true);
    const SUMMER = new T.Color(0x3e6b38), WINTER = new T.Color(0xf6f9fb);
    const hillMat = std({map: matTex, color: SUMMER.clone(), roughness: .85, emissive: 0xffffff, emissiveIntensity: 0});hillMat.userData.noSnow = true;
    const lineMat = c => {const m = std({color: c, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4});m.userData.noSnow = true;return m;};
    const wood = lib.wood ? lib.wood(0x3b2a1c, .85) : std({color: 0x3b2a1c});

    // ---------------- The landing hill ----------------
    {
      const B = builder(), cols = 12, ds = [];for (let d = 0; d < 30; d += 1) ds.push(d);for (let d = 30; d <= 200; d += 2) ds.push(d);
      const P = (d, k) => {const w = halfWidth(d), o = -w + 2 * w * k / cols, lip = Math.max(0, Math.abs(o) - w + 1) * .25;return [d, H.groundY(d) + .03 + lip, o];};
      for (let a = 0; a < ds.length - 1; a++) for (let k = 0; k < cols; k++) {
        const p00 = P(ds[a], k), p01 = P(ds[a], k + 1), p10 = P(ds[a + 1], k), p11 = P(ds[a + 1], k + 1);
        B.tri(p00, p01, p11, [p00[2] / 4, p00[0] / 4], [p01[2] / 4, p01[0] / 4], [p11[2] / 4, p11[0] / 4]);B.tri(p00, p11, p10, [p00[2] / 4, p00[0] / 4], [p11[2] / 4, p11[0] / 4], [p10[2] / 4, p10[0] / 4]);
      }
      // the sides: down into the ground
      for (const side of [-1, 1]) for (let a = 0; a < ds.length - 1; a++) {
        const d0 = ds[a], d1 = ds[a + 1], o0 = side * (halfWidth(d0) + .25), o1 = side * (halfWidth(d1) + .25), y0 = H.groundY(d0) + .28, y1 = H.groundY(d1) + .28;
        const q = side > 0 ? [[d0, y0, o0], [d1, y1, o1], [d1, y1 - 3, o1], [d0, y0 - 3, o0]] : [[d1, y1, o1], [d0, y0, o0], [d0, y0 - 3, o0], [d1, y1 - 3, o1]];B.quad(...q);
      }
      add(jg, B.geo(), hillMat, 'Holmenkollbakken landing hill').userData.noMerge = true;
      // the far copy: a plain strip
      const Bf = builder();for (let d = 0; d < 200; d += 10) Bf.quad([d, H.groundY(d) + .1, -halfWidth(d)], [d, H.groundY(d) + .1, halfWidth(d)], [d + 10, H.groundY(d + 10) + .1, halfWidth(d + 10)], [d + 10, H.groundY(d + 10) + .1, -halfWidth(d + 10)]);
      add(jf, Bf.geo(), hillMat, 'Holmenkollbakken landing hill (far)', false);
      // The walk floor: the hill's surface, eased into the real ground over 2.5 m beyond its sides and 15 m beyond the out-run's end, so its
      // edge meets the ground (walk-collision makes a floor edge that does not meet a neighbour a wall: you could not walk off the hill).
      const SIDE = 2.5, END = 15, ring = [];
      for (let d = 0; d <= 200 + END; d += 4) ring.push([d, -halfWidth(Math.min(d, 200)) - SIDE]);
      for (let d = 200 + END; d >= 0; d -= 4) ring.push([d, halfWidth(Math.min(d, 200)) + SIDE]);
      floors.push({name: 'Holmenkollbakken landing hill', points: ring.map(([d, o]) => Wp(d, o)), height: p => {
        const q = J(p.x, p.z), dd = Math.min(Math.max(0, q.d), 200), hy = H.groundY(dd) + .03;
        const e = Math.max(clamp01((Math.abs(q.o) - halfWidth(dd)) / SIDE), clamp01((q.d - 200) / END));if (e <= 0) return Y0 + hy;
        const s = e * e * (3 - 2 * e);return Y0 + hy + (yRel(q.d, q.o) - hy) * s;}, ceilingHeight: 50});
      // The lines across the hill: K (red), HS (blue), the fall line (green), and short marks every 5 m along the sides.
      const across = (d, wid, mat, name, part = 1) => {const Bl = builder(), w = halfWidth(d) * part;for (let k = 0; k < 8; k++) {const o0 = -w + 2 * w * k / 8, o1 = -w + 2 * w * (k + 1) / 8;Bl.quad([d - wid / 2, H.groundY(d - wid / 2) + .045, o0], [d - wid / 2, H.groundY(d - wid / 2) + .045, o1], [d + wid / 2, H.groundY(d + wid / 2) + .045, o1], [d + wid / 2, H.groundY(d + wid / 2) + .045, o0]);}add(jg, Bl.geo(), mat, name, false).userData.noMerge = true;};
      across(H.Kd, .6, lineMat(0xd32f2f), 'K line');across(H.HSd, .5, lineMat(0x1e4fa0), 'HS line');across(H.dAtArc(H.HS + 16), .5, lineMat(0x2e7d32), 'Fall line');
      const marks = builder();
      for (let m = 50; m <= 145; m += 5) {const d = H.dAtArc(m), w = halfWidth(d);for (const s of [-1, 1]) {const o0 = s * (w - .2), o1 = s * (w - (m % 10 ? 1.2 : 2.4));marks.quad([d - .12, H.groundY(d) + .045, Math.min(o0, o1)], [d - .12, H.groundY(d) + .045, Math.max(o0, o1)], [d + .12, H.groundY(d) + .045, Math.max(o0, o1)], [d + .12, H.groundY(d) + .045, Math.min(o0, o1)]);}}
      add(jg, marks.geo(), lineMat(0x263238), 'Distance marks', false).userData.noMerge = true;
      // Distance boards every 5 m on posts outside both sides (one atlas texture: 20 numbers).
      const nums = [];for (let m = 50; m <= 145; m += 5) nums.push(m);
      const atlas = canvasTex(1024, 256, (x, w, h) => {
        const cw = w / 10, ch = h / 2;
        nums.forEach((m, i) => {const cx = (i % 10) * cw, cy = Math.floor(i / 10) * ch, K = m === 120, HSb = m === 135;x.fillStyle = K ? '#c62828' : HSb ? '#1e4fa0' : '#ffffff';x.fillRect(cx + 2, cy + 2, cw - 4, ch - 4);x.fillStyle = K || HSb ? '#fff' : '#111';x.font = 'bold 74px Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(String(m), cx + cw / 2, cy + ch / 2 + 4);});
      });
      const boardMat = std({map: atlas, roughness: .6});boardMat.userData.noSnow = true;
      const Bb = builder(), posts = builder(), uvq = [];
      nums.forEach((m, i) => {
        const d = H.dAtArc(m), w = halfWidth(d) + 1.2, y = H.groundY(d), u0 = (i % 10) / 10, v0 = 1 - (Math.floor(i / 10) + 1) / 2;
        for (const s of [-1, 1]) {
          const o = s * w, y0 = y + .9, y1 = y + 1.9, a = [d - 1.1, y0, o], b = [d + 1.1, y0, o], c = [d + 1.1, y1, o], e = [d - 1.1, y1, o];
          // facing the hill (both faces drawn)
          Bb.tri(a, b, c, [u0, v0], [u0 + .1, v0], [u0 + .1, v0 + .5]);Bb.tri(a, c, e, [u0, v0], [u0 + .1, v0 + .5], [u0, v0 + .5]);
          Bb.tri(b, a, e, [u0 + .1, v0], [u0, v0], [u0, v0 + .5]);Bb.tri(b, e, c, [u0 + .1, v0], [u0, v0 + .5], [u0 + .1, v0 + .5]);
          posts.rod([d - .9, y - .5, o + s * .05], [d - .9, y0, o + s * .05], .04, 5).rod([d + .9, y - .5, o + s * .05], [d + .9, y0, o + s * .05], .04, 5);
        }
      });
      add(jg, Bb.geo(), boardMat, 'Distance boards');add(jg, posts.geo(), darkSteel, 'Distance board posts');
    }

    // ---------------- Wind nets along the landing hill (and floodlight masts) ----------------
    const masts = [];
    {
      const N = builder(), poles = builder(), heads = builder();
      for (const s of [-1, 1]) {
        let prev = null;
        for (let d = -4; d <= 152; d += 8) {
          const o = s * (halfWidth(d) + 3), y = H.groundY(Math.max(0, d)), h = d < 60 ? 13 : 13 - (d - 60) * .06;
          poles.rod([d, y - 1, o], [d, y + h, o], .14, 6);
          if (prev) N.quad([prev.d, prev.y + .4, prev.o], [d, y + .4, o], [d, y + h, o], [prev.d, prev.y + prev.h, prev.o]);
          prev = {d, y, o, h};
        }
        // floodlight masts outside the nets every 24 m, 22 m tall, lamp heads leaning over the hill
        for (let d = 0; d <= 168; d += 24) {
          const o = s * (halfWidth(d) + 7), y = yRelNat(d, o), top = y + 22;poles.rod([d, y - .5, o], [d, top, o], .22, 8);
          for (const k of [-1, 0, 1]) heads.box(d + k * .8, top + .3, o - s * .5, .7, .5, .35);
          masts.push({d, o: o - s * .5, y: top + .3});
        }
      }
      // in-run lamps along both walls
      const nm = add(jg, N.geo(), netMat, 'Wind nets', false);if (nm) nm.userData.noMerge = true;
      add(jg, poles.geo(), steel, 'Net poles and floodlight masts');
      const headMat = std({color: 0xeeeeee, emissive: 0xfff3d6, emissiveIntensity: 0, roughness: .4});headMat.userData.lamp = true;
      add(jg, heads.geo(), headMat, 'Floodlight heads');lampMats.push(headMat);
    }

    // ---------------- The in-run ----------------
    const deckPts = [];for (let sb = -.3; sb <= I.length + .01; sb += .5) {const p = I.at(Math.min(I.length, sb));deckPts.push({sb, d: p.d, y: p.y, a: p.a});}
    const top = I.at(I.length);
    // the flat part from the top gate back into the start house
    for (let d = top.d - .5; d >= HOUSE.d0 - .5; d -= .5) deckPts.push({sb: I.length + (top.d - d), d, y: top.y, a: 0});
    const deckY = d => {// the deck's surface at d (the in-run's y), d in [HOUSE.d0, 0]
      if (d >= deckPts[0].d) return deckPts[0].y;
      for (let i = 1; i < deckPts.length; i++) if (deckPts[i].d <= d) {const a = deckPts[i - 1], b = deckPts[i], t = (d - a.d) / (b.d - a.d || 1);return a.y + (b.y - a.y) * t;}
      return top.y;
    };
    {
      const deck = builder(), track = builder(), sides = builder(), girder = builder(), walls = builder(), steps = builder(), rails = builder();
      for (let i = 0; i < deckPts.length - 1; i++) {
        const a = deckPts[i], b = deckPts[i + 1];
        deck.quad([a.d, a.y - .06, DECK.o0], [a.d, a.y - .06, DECK.o1], [b.d, b.y - .06, DECK.o1], [b.d, b.y - .06, DECK.o0]);
        for (const o of [DECK.track - .3, DECK.track + .3]) track.quad([a.d, a.y - .01, o - .09], [a.d, a.y - .01, o + .09], [b.d, b.y - .01, o + .09], [b.d, b.y - .01, o - .09]);
        // the box girder under the deck (deeper toward the tower)
        const da = 1.6 + Math.max(0, -a.d) * .045, db = 1.6 + Math.max(0, -b.d) * .045;
        for (const o of [DECK.o0 + .3, DECK.o1 - .3]) girder.quad([a.d, a.y - .06, o], [b.d, b.y - .06, o], [b.d, b.y - db, o], [a.d, a.y - da, o]);
        girder.quad([a.d, a.y - da, DECK.o1 - .3], [b.d, b.y - db, DECK.o1 - .3], [b.d, b.y - db, DECK.o0 + .3], [a.d, a.y - da, DECK.o0 + .3]);
        // the mesh screens (the wind screen) on both sides, 2.8 m high, a top rail
        if (b.sb <= I.length + .01) for (const o of [DECK.o0, DECK.o1]) {walls.quad([a.d, a.y - da, o], [b.d, b.y - db, o], [b.d, b.y + 2.8, o], [a.d, a.y + 2.8, o]);}
      }
      const nIn = deckPts.findIndex(p => p.sb > I.length + .01);// the in-run's points (the flat part in the start house has no screens)
      for (let i = 0; i < nIn; i += 4) {const a = deckPts[i];for (const o of [DECK.o0, DECK.o1]) rails.rod([a.d, a.y - 1.4, o], [a.d, a.y + 2.85, o], .05, 4);}
      for (const o of [DECK.o0, DECK.o1]) for (const h of [1.05, 2.85]) {let p = deckPts[0];for (let i = 4; i < nIn; i += 4) {const q = deckPts[i];rails.rod([p.d, p.y + h, o], [q.d, q.y + h, o], .04, 4);p = q;}}
      // stair treads on the right side of the deck (o 1.1 .. 2.7), a step per 0.2 m of height
      for (let y = .2; y < top.y; y += .2) {let d = 0;for (let i = 1; i < deckPts.length; i++) if (deckPts[i].y >= y) {const a = deckPts[i - 1], b = deckPts[i];d = a.d + (b.d - a.d) * (y - a.y) / (b.y - a.y || 1);break;}steps.box(d - .14, y - .1, 1.9, .3, .2, 1.6);}
      add(jg, deck.geo(), darkSteel, 'In-run deck');add(jg, track.geo(), iceMat, 'In-run tracks');add(jg, girder.geo(), steel, 'In-run girder');add(jg, steps.geo(), darkSteel, 'In-run stairs');add(jg, rails.geo(), steel, 'In-run rails');
      const wm = add(jg, walls.geo(), meshMat, 'In-run wind screen', false);wm.userData.noMerge = true;
      // the far copy: deck and screens as a solid ribbon
      const rib = builder();for (let i = 0; i < deckPts.length - 4; i += 4) {const a = deckPts[i], b = deckPts[i + 4];for (const o of [DECK.o0, DECK.o1]) rib.quad([a.d, a.y - 2, o], [b.d, b.y - 2, o], [b.d, b.y + 2.8, o], [a.d, a.y + 2.8, o]);rib.quad([a.d, a.y + 2.8, DECK.o0], [b.d, b.y + 2.8, DECK.o0], [b.d, b.y + 2.8, DECK.o1], [a.d, a.y + 2.8, DECK.o1]);}
      add(jf, rib.geo(), steel, 'In-run (far)', false);
      // The supports: the take-off table's concrete block, an A-frame under the transition, and the tower.
      const sup = builder();
      {const g = yRelNat(-4, 0);sup.prism([[-7, g - 1, -3], [0, g - 1, -3], [0, g - 1, 3], [-7, g - 1, 3]], [[-7, deckY(-7) - .1, -3], [0, -.1, -3], [0, -.1, 3], [-7, deckY(-7) - .1, 3]]);}
      for (const dA of [-30, -55]) {const y = deckY(dA) - (1.6 + -dA * .045);for (const o of [-1, 1]) {const g = yRelNat(dA, o * 7);sup.rod([dA, g - .5, o * 7], [dA, y, o * 2.4], .45, 8);sup.rod([dA - 3, g - .5, o * 7], [dA + 1, y, o * 2.4], .3, 6);}}
      add(jg, sup.geo(), concrete, 'Take-off table and supports');
      const supF = builder();for (const dA of [-30, -55]) {const y = deckY(dA) - 2;for (const o of [-1, 1]) supF.rod([dA, yRelNat(dA, o * 7), o * 7], [dA, y, o * 2.4], .6, 4);}add(jf, supF.geo(), steel, 'Supports (far)', false);
      // The walk floor of the deck (the stair side and the track), the walls as solids, the steps down at the take-off.
      const deckRing = [];for (const p of deckPts) deckRing.push([p.d, DECK.o0 + .15]);for (const p of deckPts.slice().reverse()) deckRing.push([p.d, DECK.o1 - .15]);
      floors.push({name: 'Holmenkollbakken in-run', points: deckRing.map(([d, o]) => Wp(d, o)), height: p => {const q = J(p.x, p.z);return Y0 + deckY(q.d);}, ceilingHeight: 3});
      for (let i = 0; i < nIn - 1; i += 6) {const a = deckPts[i], b = deckPts[Math.min(nIn - 1, i + 6)], lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);for (const [o0, o1] of [[DECK.o0 - .15, DECK.o0 + .1], [DECK.o1 - .1, DECK.o1 + .15]]) rectObs(Math.min(a.d, b.d), Math.max(a.d, b.d), o0, o1, lo - 2, hi + 2.8, 'wall');}
      // At the take-off: steps down the right side onto the hill.
      floors.push({name: 'Holmenkollbakken take-off steps', points: [Wp(-.2, 1), Wp(6, 1), Wp(6, 2.7), Wp(-.2, 2.7)], height: p => {
        // level with the in-run's deck where they overlap (its end edge then meets the steps, not a wall), then down to the hill at d 6
        const q = J(p.x, p.z), a = deckPts[0];if (q.d <= a.d) return Y0 + deckY(q.d);
        const t = clamp01((q.d - a.d) / (6 - a.d));return Y0 + a.y + (H.groundY(6) + .03 - a.y) * t;}, ceilingHeight: 3});
    }

    // ---------------- The tower, the start house, the viewing platform, the lift, the museum ----------------
    const gTower = Math.min(yRelNat(TOWER.d0, 0), yRelNat(TOWER.d1, 0), yRelNat(TOWER.d0, TOWER.o0), yRelNat(TOWER.d1, TOWER.o1));
    // The museum's floor: 0.15 m over the highest ground (walked or drawn) under it, so no ground pokes through it.
    let lobbyY = -Infinity;
    for (let d = MUSEUM.d0; d <= MUSEUM.d1 + 1e-6; d += 2) for (let o = MUSEUM.o0; o <= MUSEUM.o1 + 1e-6; o += 2.5) lobbyY = Math.max(lobbyY, yRel(d, o), yRelNat(d, o));
    lobbyY += .15;
    // The ground rises ~4 m across it (towards the tower), so the door side stands on a plinth with a flight of steps (0.17 m x 0.3 m) up to it.
    const doorMid = (MUSEUM.door[0] + MUSEUM.door[1]) / 2;let stepsRun = .9;
    for (let k = 0; k < 4; k++) stepsRun = Math.max(.9, Math.ceil(Math.max(0, lobbyY - yRel(doorMid, MUSEUM.o0 - stepsRun)) / .17) * .3);
    {
      const B = builder(), C = builder(), Gl = builder(), Rl = builder(), cap = builder();
      // concrete core with the lift machine room on top; a steel frame round it
      B.box((TOWER.d0 + TOWER.d1) / 2, (gTower - 2 + TOWER.top) / 2, 0, TOWER.d1 - TOWER.d0, TOWER.top - gTower + 2, TOWER.o1 - TOWER.o0);
      for (const [d, o] of [[PLATFORM.d0, PLATFORM.o0], [PLATFORM.d0, PLATFORM.o1], [TOWER.d1, PLATFORM.o0], [TOWER.d1, PLATFORM.o1]]) C.rod([d, yRelNat(d, o) - .5, o], [d, PLATFORM.y - .3, o], .35, 6);
      // the start house: roof = the platform; a glass front to the in-run; side walls of mesh
      // (the slab in four pieces round the stair hole: until issue #329 it was one piece, and the stair was hidden under it)
      for (const [d0, d1, o0, o1] of [[PLATFORM.d0, PLATFORM.d1, PLATFORM.o0, STAIR.o0], [PLATFORM.d0, PLATFORM.d1, STAIR.o1, PLATFORM.o1], [PLATFORM.d0, STAIR.dLow - .5, STAIR.o0, STAIR.o1], [STAIR.dTop + .5, PLATFORM.d1, STAIR.o0, STAIR.o1]]) cap.box((d0 + d1) / 2, PLATFORM.y - .15, (o0 + o1) / 2, d1 - d0, .3, o1 - o0);
      // a rail round the hole (open at the stair's top end, the end nearest the in-run)
      {const y = PLATFORM.y, a = STAIR.dLow - .5, b = STAIR.dTop + .5;for (const o of [STAIR.o0 - .06, STAIR.o1 + .06]) {Rl.rod([a, y + 1, o], [b, y + 1, o], .04, 6);for (let d = a; d <= b + .01; d += 1.5) Rl.rod([d, y, o], [d, y + 1, o], .03, 4);}Rl.rod([a, y + 1, STAIR.o0 - .06], [a, y + 1, STAIR.o1 + .06], .04, 6);}
      cap.box((HOUSE.d0 + top.d) / 2, top.y - .25, 0, top.d - HOUSE.d0 + 1, .4, HOUSE.o1 - HOUSE.o0 + 1.2);
      for (const o of [HOUSE.o0 - .3, HOUSE.o1 + .3]) Gl.quad([HOUSE.d0, top.y, o], [top.d, top.y, o], [top.d, PLATFORM.y - .3, o], [HOUSE.d0, PLATFORM.y - .3, o]);
      // the platform's glass railing and the stair down to the start house
      const rl = [[PLATFORM.d0, PLATFORM.o0], [PLATFORM.d1, PLATFORM.o0], [PLATFORM.d1, PLATFORM.o1], [PLATFORM.d0, PLATFORM.o1]];
      for (let i = 0; i < 4; i++) {const a = rl[i], b = rl[(i + 1) % 4];Gl.quad([a[0], PLATFORM.y, a[1]], [b[0], PLATFORM.y, b[1]], [b[0], PLATFORM.y + 1.2, b[1]], [a[0], PLATFORM.y + 1.2, a[1]]);Rl.rod([a[0], PLATFORM.y + 1.2, a[1]], [b[0], PLATFORM.y + 1.2, b[1]], .05, 6);}
      for (let k = 0; k < 26; k++) {const t = (k + .5) / 26, d = STAIR.dTop + (STAIR.dLow - STAIR.dTop) * t, y = PLATFORM.y + (top.y - PLATFORM.y) * t;B.box(d, y - .1, (STAIR.o0 + STAIR.o1) / 2, .34, .2, STAIR.o1 - STAIR.o0);}
      // flag on the top
      Rl.rod([(TOWER.d0 + TOWER.d1) / 2, TOWER.top, 0], [(TOWER.d0 + TOWER.d1) / 2, TOWER.top + 9, 0], .08, 6);
      // the lift shaft (glass) on the left side of the core, from the lobby to the platform
      const cy0 = lobbyY - .3, cy1 = PLATFORM.y + 3;
      for (const [a, b] of [[[CABIN.d - CABIN.l / 2 - .1, CABIN.o - CABIN.w / 2 - .1], [CABIN.d + CABIN.l / 2 + .1, CABIN.o - CABIN.w / 2 - .1]], [[CABIN.d - CABIN.l / 2 - .1, CABIN.o - CABIN.w / 2 - .1], [CABIN.d - CABIN.l / 2 - .1, CABIN.o + CABIN.w / 2]], [[CABIN.d + CABIN.l / 2 + .1, CABIN.o - CABIN.w / 2 - .1], [CABIN.d + CABIN.l / 2 + .1, CABIN.o + CABIN.w / 2]]]) {
        Gl.quad([a[0], cy0, a[1]], [b[0], cy0, b[1]], [b[0], cy1, b[1]], [a[0], cy1, a[1]]);Rl.rod([a[0], cy0, a[1]], [a[0], cy1, a[1]], .07, 4);
      }
      add(jg, B.geo(), concrete, 'Tower');add(jg, C.geo(), steel, 'Tower frame');add(jg, cap.geo(), darkSteel, 'Platform and start house');add(jg, Rl.geo(), steel, 'Railings');
      const gm = add(jg, Gl.geo(), glass, 'Glass', false);gm.userData.noMerge = true;
      const Tf = builder();Tf.box((TOWER.d0 + TOWER.d1) / 2, (gTower + TOWER.top) / 2, 0, 8, TOWER.top - gTower, 8);Tf.box((PLATFORM.d0 + PLATFORM.d1) / 2, PLATFORM.y - .15, 0, 28, .6, 15);add(jf, Tf.geo(), concrete, 'Tower (far)', false);
      // floors: the platform (less the stair hole), the stair, the start house floor
      const P = PLATFORM, holeA = STAIR.dLow - .5, holeB = STAIR.dTop + .5;
      for (const [d0, d1, o0, o1] of [[P.d0, P.d1, P.o0, STAIR.o0], [P.d0, P.d1, STAIR.o1, P.o1], [P.d0, holeA, STAIR.o0, STAIR.o1], [holeB, P.d1, STAIR.o0, STAIR.o1]])
        floors.push({name: 'Holmenkollen viewing platform', points: [Wp(d0, o0), Wp(d1, o0), Wp(d1, o1), Wp(d0, o1)], y: Y0 + P.y, ceilingHeight: 30});
      // the stair: from the start house's floor at its foot to the platform's level at the hole's far end (both ends meet a floor at the
      // same height; a floor edge that does not is a wall in walk-collision)
      floors.push({name: 'Holmenkollen platform stair', points: [Wp(STAIR.dLow, STAIR.o0), Wp(holeB, STAIR.o0), Wp(holeB, STAIR.o1), Wp(STAIR.dLow, STAIR.o1)], height: p => {
        const q = J(p.x, p.z);return Y0 + top.y + (P.y - top.y) * clamp01((q.d - STAIR.dLow) / (STAIR.dTop - STAIR.dLow));}, ceilingHeight: 6});
      floors.push({name: 'Holmenkollen start house', points: [Wp(HOUSE.d0, HOUSE.o0), Wp(top.d, HOUSE.o0), Wp(top.d, HOUSE.o1), Wp(HOUSE.d0, HOUSE.o1)], y: Y0 + top.y, ceilingHeight: P.y - .3 - top.y});
      // solids: the core (from the ground to the top), the platform's edges, the start house's sides, the stair's side
      rectObs(TOWER.d0, TOWER.d1, TOWER.o0, TOWER.o1, gTower - 2, TOWER.top);
      for (const [d0, d1, o0, o1] of [[P.d0 - .2, P.d1 + .2, P.o0 - .2, P.o0], [P.d0 - .2, P.d1 + .2, P.o1, P.o1 + .2], [P.d0 - .2, P.d0, P.o0, P.o1], [P.d1, P.d1 + .2, P.o0, P.o1]]) rectObs(d0, d1, o0, o1, P.y - .2, P.y + 1.2, 'railing');
      for (const o of [HOUSE.o0 - .4, HOUSE.o1 + .1]) rectObs(HOUSE.d0, top.d, o, o + .3, top.y - .5, P.y, 'wall');
      rectObs(STAIR.dLow - .5, STAIR.dTop + .5, STAIR.o0 - .2, STAIR.o0, top.y + 1.2, P.y + .1, 'railing');
      // The museum (Skimuseet) at the tower's foot: a low block with a glass front, a door and a lobby to the lift.
      const M = MUSEUM, mg = Math.min(yRelNat(M.d0, M.o0), yRelNat(M.d1, M.o0), yRelNat(M.d0, M.o1), yRelNat(M.d1, M.o1)) - 1.5, roof = lobbyY + M.height;
      const Mb = builder(), Mg = builder();
      const wallSeg = (a, b, y0, y1, gl) => (gl ? Mg : Mb).quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
      wallSeg([M.d0, M.o1], [M.d0, M.o0], mg, roof);wallSeg([M.d1, M.o0], [M.d1, M.o1], mg, roof);wallSeg([M.d1, M.o1], [M.d0, M.o1], mg, roof);
      wallSeg([M.d0, M.o0], [M.door[0], M.o0], mg, lobbyY, false);wallSeg([M.door[1], M.o0], [M.d1, M.o0], mg, lobbyY, false);
      wallSeg([M.d0, M.o0], [M.door[0], M.o0], lobbyY, roof, true);wallSeg([M.door[1], M.o0], [M.d1, M.o0], lobbyY, roof, true);wallSeg([M.door[0], M.o0], [M.door[1], M.o0], lobbyY + 2.4, roof, true);
      Mb.box((M.d0 + M.d1) / 2, roof + .15, (M.o0 + M.o1) / 2, M.d1 - M.d0 + .6, .3, M.o1 - M.o0 + .6);
      Mb.box((M.d0 + M.d1) / 2, lobbyY - .1, (M.o0 + M.o1) / 2, M.d1 - M.d0, .2, M.o1 - M.o0);
      // steps from the ground up to the door
      // (n steps of at most 0.17 m, 0.3 m deep, ending at the door; the walk floor is a ramp over them that starts on the ground itself)
      const dMid = doorMid, run = stepsRun, gDoor = yRel(dMid, M.o0 - run), nSteps = Math.ceil(Math.max(0, lobbyY - gDoor) / .17);
      for (let k = 0; k < nSteps; k++) {const top = gDoor + (k + 1) * (lobbyY - gDoor) / nSteps;Mb.box(dMid, (top + gDoor - .3) / 2, M.o0 - run + (k + .5) * .3, M.door[1] - M.door[0], top - gDoor + .3, .3);}
      add(jg, Mb.geo(), std({color: 0x5b5f63, roughness: .7}), 'Ski museum');const mgm = add(jg, Mg.geo(), glass, 'Ski museum glass', false);mgm.userData.noMerge = true;
      floors.push({name: 'Holmenkollen ski museum lobby', points: [Wp(M.d0, M.o0), Wp(M.d1, M.o0), Wp(M.d1, M.o1), Wp(M.d0, M.o1)], y: Y0 + lobbyY, ceilingHeight: M.height - .1});
      // the steps' walk floor: from the ground itself at its outer edge to the lobby floor at the door, so both its ends meet a neighbour
      floors.push({name: 'Ski museum steps', points: [Wp(M.door[0], M.o0 - run), Wp(M.door[1], M.o0 - run), Wp(M.door[1], M.o0 + .05), Wp(M.door[0], M.o0 + .05)], height: p => {
        const q = J(p.x, p.z), t = clamp01((q.o - (M.o0 - run)) / run), g = yRel(q.d, q.o);return Y0 + g + (lobbyY - g) * t;}, ceilingHeight: 4});
      for (const [d0, d1, o0, o1] of [[M.d0 - .2, M.d0, M.o0, M.o1], [M.d1, M.d1 + .2, M.o0, M.o1], [M.d0, M.d1, M.o1, M.o1 + .2], [M.d0, M.door[0], M.o0 - .2, M.o0], [M.door[1], M.d1, M.o0 - .2, M.o0]]) rectObs(d0, d1, o0, o1, mg, roof, 'wall');
      // ---- The way to the ski jump (issue #329): every sign is a piece of ONE picture and ONE mesh (skijump-way.js has the list) ----
      const Way = W.SkiJumpWay;
      const signTex = canvasTex(Way.SIZE, Way.SIZE, (x, S) => {
        const BLUE = '#1257a6', C = Way.CELLS;
        x.fillStyle = BLUE;x.fillRect(0, 0, S, S);x.textBaseline = 'middle';x.lineJoin = 'round';
        const frame = c => {x.strokeStyle = '#fff';x.lineWidth = 8;x.strokeRect(c[0] + 12, c[1] + 12, c[2] - 24, c[3] - 24);};
        const text = (t, px, tx, ty, max, align = 'left') => {x.fillStyle = '#fff';x.font = `bold ${px}px Arial, Helvetica, sans-serif`;x.textAlign = align;x.fillText(t, tx, ty, max);};
        // the ski jumper in the air: skis, body over them, an arm back, the head
        const jumper = (cx, cy, s, col) => {
          x.strokeStyle = col;x.fillStyle = col;x.lineCap = 'round';
          x.lineWidth = s * .08;x.beginPath();x.moveTo(cx - s * .44, cy + s * .2);x.lineTo(cx + s * .44, cy - s * .04);x.stroke();
          x.lineWidth = s * .11;x.beginPath();x.moveTo(cx - s * .16, cy + s * .1);x.lineTo(cx + s * .2, cy - s * .2);x.stroke();
          x.lineWidth = s * .07;x.beginPath();x.moveTo(cx + s * .1, cy - s * .1);x.lineTo(cx - s * .2, cy - s * .13);x.stroke();
          x.beginPath();x.arc(cx + s * .3, cy - s * .3, s * .08, 0, 7);x.fill();
        };
        const disc = (cx, cy, r) => {x.fillStyle = '#fff';x.beginPath();x.arc(cx, cy, r, 0, 7);x.fill();jumper(cx, cy + r * .08, r * 1.6, BLUE);};
        const arrow = (cx, cy, s, dir) => {
          x.save();x.translate(cx, cy);x.rotate({R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2}[dir]);x.fillStyle = '#fff';
          x.beginPath();x.moveTo(-s * .5, -s * .15);x.lineTo(s * .06, -s * .15);x.lineTo(s * .06, -s * .38);x.lineTo(s * .5, 0);x.lineTo(s * .06, s * .38);x.lineTo(s * .06, s * .15);x.lineTo(-s * .5, s * .15);x.closePath();x.fill();x.restore();
        };
        {const c = C.banner;x.strokeStyle = '#fff';x.lineWidth = 8;x.strokeRect(c[0] + 20, c[1] + 20, c[2] - 40, c[3] - 40);disc(140, 128, 88);text('SKI JUMP', 124, 262, 100, 720);text('LIFT TO THE START BAR  ·  SKIMUSEET', 44, 266, 194, 720);}
        for (const dir of ['L', 'R']) {
          const c = C['way' + dir], x0 = c[0], y0 = c[1];frame(c);
          if (dir === 'L') {arrow(x0 + 98, y0 + 128, 132, 'L');disc(x0 + 216, y0 + 92, 44);text('SKI JUMP', 58, x0 + 272, y0 + 94, 212);text('lift in the ski museum', 34, x0 + 176, y0 + 180, 306);}
          else {disc(x0 + 72, y0 + 92, 44);text('SKI JUMP', 58, x0 + 128, y0 + 94, 212);text('lift in the ski museum', 34, x0 + 32, y0 + 180, 306);arrow(x0 + 414, y0 + 128, 132, 'R');}
        }
        {const c = C.outrun, x0 = c[0], y0 = c[1];frame(c);disc(x0 + 76, y0 + 84, 46);text('SKI JUMP START', 50, x0 + 136, y0 + 86, 346);arrow(x0 + 76, y0 + 184, 84, 'U');text('the way up to the bar: here', 32, x0 + 136, y0 + 184, 346);}
        {const c = C.platform, x0 = c[0], y0 = c[1];frame(c);disc(x0 + 76, y0 + 84, 46);text('SKI JUMP START', 50, x0 + 136, y0 + 72, 346);text('one floor down', 38, x0 + 136, y0 + 124, 346);arrow(x0 + 76, y0 + 190, 76, 'D');text('the lift’s first choice · or the stair', 26, x0 + 136, y0 + 190, 346);}
        {const c = C.disc;frame(c);disc(c[0] + 128, c[1] + 128, 92);}
        {const c = C.start, x0 = c[0], y0 = c[1];frame(c);disc(x0 + 84, y0 + 128, 56);text('START BAR', 70, x0 + 160, y0 + 96, 326);text('sit on the bar and go', 34, x0 + 162, y0 + 178, 326);}
        {const c = C.lift, x0 = c[0], y0 = c[1];frame(c);text('LIFT', 64, x0 + 128, y0 + 62, 200, 'center');jumper(x0 + 52, y0 + 124, 50, '#fff');text('ski jump', 30, x0 + 88, y0 + 124, 140);text('viewing platform', 24, x0 + 128, y0 + 172, 208, 'center');text('ski museum', 24, x0 + 128, y0 + 212, 208, 'center');}
      });
      signMat = std({map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: .12, roughness: .6});
      const sPos = [], sUv = [], Sp = builder(), Gd = builder();
      // One face of a sign: its middle (d, y, o), the way it looks n [nd, no], its size, its piece of the picture.
      const face = (d, y, o, n, w, h, cell) => {
        const [u0, v0, u1, v1] = Way.cellUv(cell), rd = n[1] * w / 2, ro = -n[0] * w / 2;
        const bl = [d - rd, y - h / 2, o - ro], br = [d + rd, y - h / 2, o + ro], tr = [d + rd, y + h / 2, o + ro], tl = [d - rd, y + h / 2, o - ro];
        sPos.push(...bl, ...br, ...tr, ...bl, ...tr, ...tl);sUv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      };
      // A board on two posts: two faces 4 cm apart (each seen from its own side only), `low` m over the ground g.
      const board = (d, o, n, w, h, g, low, cells) => {
        const y = g + low + h / 2, back = [-n[0], -n[1]];
        face(d + n[0] * .02, y, o + n[1] * .02, n, w, h, cells[0]);face(d - n[0] * .02, y, o - n[1] * .02, back, w, h, cells[1]);
        for (const s of [-1, 1]) {const pd = d + s * n[1] * (w / 2 + .07), po = o - s * n[0] * (w / 2 + .07);Sp.rod([pd, g - .4, po], [pd, g + low + h + .06, po], .055, 6);}
      };
      const doorAt = Way.markerAt(M, run);
      // the banner over the museum door (it took the place of the small 'SKIMUSEET · LIFT')
      face(dMid, lobbyY + 4.3, M.o0 - .12, [0, -1], 8.4, 2.1, 'banner');
      // the pylon at the foot of the steps: four sides, the ski jumper over the lift's list
      {const td = dMid - 4.75, to = M.o0 - 3.5, g = yRel(td, to), hw = .8, y0 = g + 2.5, y1 = g + 5.7, c = Way.CELLS.banner, u = (c[0] + 3) / Way.SIZE, v = 1 - (c[1] + 3) / Way.SIZE;
        Sp.box(td, g + 1, to, .4, 3, .4);
        for (const n of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {face(td + n[0] * hw, y0 + .8, to + n[1] * hw, n, 1.6, 1.6, 'lift');face(td + n[0] * hw, y0 + 2.4, to + n[1] * hw, n, 1.6, 1.6, 'disc');}
        const A = [td - hw, to - hw], B2 = [td - hw, to + hw], C2 = [td + hw, to + hw], D2 = [td + hw, to - hw];
        for (const [y, q] of [[y1, [A, B2, C2, A, C2, D2]], [y0, [A, C2, B2, A, D2, C2]]]) for (const p of q) {sPos.push(p[0], y, p[1]);sUv.push(u, v);}
      }
      // the way signs at the roads and in the out-run
      for (const s of Way.WAY_SIGNS) {const cell = n => s.up ? 'outrun' : 'way' + Way.arrow(s, n, doorAt);const z = s.up ? Way.OUTRUN : Way.SIGN;board(s.d, s.o, s.n, z.w, z.h, yRel(s.d, s.o), z.low, [cell(s.n), cell([-s.n[0], -s.n[1]])]);}
      // the lift's doors: on the glass shaft in the lobby, on the tower's wall in the start house
      face(CABIN.d, lobbyY + 2.9, CABIN.o - CABIN.w / 2 - .17, [0, -1], 1.3, 1.3, 'lift');
      face(HOUSE.d0 + .06, top.y + 2.3, -2.4, [1, 0], 1.2, 1.2, 'lift');
      // the platform: a board straight ahead of the lift's door, a second one at the stair hole
      board(-85, -6.2, [-1, 0], 2.6, 1.3, P.y, .95, ['platform', 'platform']);rectObs(-85.1, -84.9, -7.6, -4.8, P.y, P.y + 2.3, 'railing');
      board(STAIR.dLow - .62, (STAIR.o0 + STAIR.o1) / 2, [1, 0], 2, 1, P.y, 1.1, ['platform', 'platform']);
      // the start house: the sign over the opening to the in-run, a yellow line on the floor from the lift's door to the track
      face(top.d - .15, top.y + 3.1, 0, [-1, 0], 2.8, 1.4, 'start');
      Gd.box((HOUSE.d0 + .6 + top.d) / 2, top.y, DECK.track, top.d - HOUSE.d0 - .6, .02, .2);
      {const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(sPos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(sUv, 2));g.computeVertexNormals();g.computeBoundingSphere();add(jg, g, signMat, 'Ski jump way signs', false);}
      add(jg, Sp.geo(), steel, 'Sign posts');
      {const m = std({color: 0xffd400, emissive: 0x665500, emissiveIntensity: .5, roughness: .6});m.userData.noSnow = true;add(jg, Gd.geo(), m, 'Start house guide line', false);}
    }
    // the lift cabin (moves during a ride)
    const cabin = new T.Group();{const Bc = builder();Bc.box(0, 0, 0, CABIN.l, .12, CABIN.w);Bc.box(0, 2.5, 0, CABIN.l, .12, CABIN.w);const m = add(cabin, Bc.geo(), steel, 'Lift cabin');m.userData.noMerge = true;const gq = new T.Mesh(new T.BoxGeometry(CABIN.l, 2.4, CABIN.w), glass);gq.position.y = 1.25;cabin.add(gq);}
    cabin.position.set(CABIN.d, lobbyY, CABIN.o);cabin.userData.noMerge = true;jg.add(cabin);
    // the start bars: one bar per gate across the track; the chosen one lit yellow
    {
      const bars = builder();for (let g = 1; g <= I.gates; g++) {const p = I.at(I.gateSb(g));bars.box(p.d, p.y + .42, DECK.track, .06, .06, 1.6);bars.box(p.d, p.y + .2, DECK.track - .85, .06, .5, .06);bars.box(p.d, p.y + .2, DECK.track + .85, .06, .5, .06);}
      add(jg, bars.geo(), steel, 'Start bars');
    }
    const gateBarMesh = new T.Mesh(new T.BoxGeometry(.09, .09, 1.66), std({color: 0xffd400, emissive: 0x665500, emissiveIntensity: .5}));gateBarMesh.userData.noMerge = true;gateBarMesh.visible = false;jg.add(gateBarMesh);
    function gateBar(g) {if (!g) {gateBarMesh.visible = false;return;}const p = I.at(I.gateSb(g));gateBarMesh.position.set(p.d, p.y + .42, DECK.track);gateBarMesh.visible = true;}

    // ---------------- Stands, judges' tower, flags ----------------
    {
      const S = builder();
      // A terrace of steps on the ground: rows along `along` (jump-frame lines), each row a step 0.42 m higher than the ground there.
      const terrace = (d0, d1, oIn, oOut, rows, rise = .42) => {
        const dir = Math.sign(oOut - oIn), depth = Math.abs(oOut - oIn) / rows;
        for (let r = 0; r < rows; r++) {const o = oIn + dir * (r + .5) * depth;for (let d = d0; d < d1; d += 4) {const g = Math.max(yRelNat(d + 2, o), H.groundY(Math.max(0, d)) - 2 + r * rise * .4);S.box(d + 2, g - .6 + r * .12, o, 4.02, 1.2 + rise, depth + .02);}}
        rectObs(d0, d1, Math.min(oIn, oOut), Math.max(oIn, oOut), -200, 60, 'stand');
      };
      for (const s of [-1, 1]) {terrace(72, 110, s * (halfWidth(90) + 10), s * (halfWidth(90) + 26), 12);terrace(172, 212, s * (halfWidth(190) + 6), s * (halfWidth(190) + 30), 16);}
      add(jg, S.geo(), concrete, 'Stands');
      // the judges' tower on the right, beside K
      const jd = H.Kd - 6, jo = halfWidth(jd) + 13, jgY = yRelNat(jd, jo), Jt = builder(), Jg = builder();
      Jt.box(jd, jgY + 7, jo + 1.5, 7, 14, 5);Jt.box(jd, jgY + 14.3, jo + 1, 8, .5, 7);
      for (let f = 0; f < 4; f++) Jg.quad([jd - 3.4, jgY + 2 + f * 3, jo - 1.05], [jd + 3.4, jgY + 2 + f * 3, jo - 1.05], [jd + 3.4, jgY + 4 + f * 3, jo - 1.05], [jd - 3.4, jgY + 4 + f * 3, jo - 1.05]);
      add(jg, Jt.geo(), std({color: 0x3d4247, roughness: .6, metalness: .3}), "Judges' tower");const jgm = add(jg, Jg.geo(), std({color: 0x1b2a33, roughness: .1, metalness: .4, emissive: 0x2a2a1a, emissiveIntensity: 0}), "Judges' tower windows", false);jgm.userData.noMerge = true;lampMats.push(jgm.material);
      rectObs(jd - 3.5, jd + 3.5, jo - 1, jo + 4, jgY - 1, jgY + 15);
      judges.d = jd;judges.o = jo - 1.5;judges.y = jgY + 12;
      // flags at the end of the out-run
      const fl = builder(), flagNames = ['no', 'se', 'fi', 'de', 'at', 'si', 'pl', 'jp', 'no', 'ch'];
      const flagTex = canvasTex(512, 64, (x, w, h) => {
        const cw = w / 8, draw = (i, f) => {const X = i * cw, Y = 0, a = cw, b = h, cross = (bg, c1, c2) => {x.fillStyle = bg;x.fillRect(X, Y, a, b);x.fillStyle = c1;x.fillRect(X + a * .28, Y, a * .2, b);x.fillRect(X, Y + b * .4, a, b * .2);if (c2) {x.fillStyle = c2;x.fillRect(X + a * .32, Y, a * .12, b);x.fillRect(X, Y + b * .45, a, b * .1);}};
          if (f === 'no') cross('#ba0c2f', '#fff', '#00205b');else if (f === 'se') cross('#006aa7', '#fecc00');else if (f === 'fi') cross('#fff', '#002f6c');
          else if (f === 'de') {['#000', '#dd0000', '#ffce00'].forEach((c, k) => {x.fillStyle = c;x.fillRect(X, Y + k * b / 3, a, b / 3);});}
          else if (f === 'at') {['#c8102e', '#fff', '#c8102e'].forEach((c, k) => {x.fillStyle = c;x.fillRect(X, Y + k * b / 3, a, b / 3);});}
          else if (f === 'si') {['#fff', '#0000c8', '#e00'].forEach((c, k) => {x.fillStyle = c;x.fillRect(X, Y + k * b / 3, a, b / 3);});}
          else if (f === 'pl') {x.fillStyle = '#fff';x.fillRect(X, Y, a, b / 2);x.fillStyle = '#dc143c';x.fillRect(X, Y + b / 2, a, b / 2);}
          else if (f === 'jp') {x.fillStyle = '#fff';x.fillRect(X, Y, a, b);x.fillStyle = '#bc002d';x.beginPath();x.arc(X + a / 2, Y + b / 2, b * .3, 0, 7);x.fill();}
          else {x.fillStyle = '#d52b1e';x.fillRect(X, Y, a, b);x.fillStyle = '#fff';x.fillRect(X + a * .42, Y + b * .2, a * .16, b * .6);x.fillRect(X + a * .3, Y + b * .42, a * .4, b * .16);}};
        ['no', 'se', 'fi', 'de', 'at', 'si', 'pl', 'jp'].forEach((f, i) => draw(i, f));
      });
      const FB = builder();
      flagNames.forEach((f, i) => {
        const d = 226, o = -27 + i * 6, g = yRelNat(d, o), idx = Math.max(0, ['no', 'se', 'fi', 'de', 'at', 'si', 'pl', 'jp'].indexOf(f)), u0 = idx / 8;fl.rod([d, g - .3, o], [d, g + 10, o], .06, 6);
        const p = (a, b) => [d + Math.sin(a * 3 + i) * .15, g + 10 - b * 1.3, o + .05 + a * 2];
        for (let k = 0; k < 4; k++) {const a0 = k / 4, a1 = (k + 1) / 4;FB.tri(p(a0, 0), p(a1, 0), p(a1, 1), [u0 + a0 / 8, 1], [u0 + a1 / 8, 1], [u0 + a1 / 8, 0]);FB.tri(p(a0, 0), p(a1, 1), p(a0, 1), [u0 + a0 / 8, 1], [u0 + a1 / 8, 0], [u0 + a0 / 8, 0]);}
      });
      add(jg, fl.geo(), steel, 'Flag poles');add(jg, FB.geo(), std({map: flagTex, side: T.DoubleSide, roughness: .8}), 'Flags', false);
    }

    // ---------------- The chapel and the hotel (dark timber, dragon style) ----------------
    const timberTex = canvasTex(256, 224, (x, w, h) => {
      for (let i = 0; i < 16; i++) {const y0 = i * h / 16;x.fillStyle = i % 2 ? '#3a2416' : '#33200f';x.fillRect(0, y0, w, h / 16);x.fillStyle = 'rgba(0,0,0,.45)';x.fillRect(0, y0 + h / 16 - 2, w, 2);}
      const fw = w * .32, fh = h * .45, fx = (w - fw) / 2, fy = h * .28;x.fillStyle = '#ebe6dc';x.fillRect(fx - 5, fy - 5, fw + 10, fh + 10);x.fillStyle = '#1d2730';x.fillRect(fx + 3, fy + 3, fw - 6, fh - 6);x.fillStyle = '#ebe6dc';x.fillRect(fx + fw / 2 - 2, fy, 4, fh);
    }, true);timberTex.repeat.set(1 / 4, 1 / 3.5);
    const timber = std({map: timberTex, roughness: .9, side: T.DoubleSide}), slate = std({color: 0x2f2b29, roughness: .85, side: T.DoubleSide});
    const pairs = flat => {const out = [];for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);return out;};
    const area = r => r.reduce((a, p, i) => {const q = r[(i + 1) % r.length];return a + p[0] * q[1] - q[0] * p[1];}, 0) / 2;
    function timberHouse(ring, eaveH, name, wings, ridge = 1.1, tower = null) {
      const Bw = builder(), Br = builder(), Bd = builder(), lg = new T.Group();let gMin = Infinity, gMax = -Infinity;
      for (const [x, s] of ring) {const y = world.yNatural(x, s);gMin = Math.min(gMin, y);gMax = Math.max(gMax, y);}
      const eave = gMax + eaveH;let u = 0;
      for (let i = 0; i < ring.length; i++) {const a = ring[i], c = ring[(i + 1) % ring.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);Bw.tri([a[0], gMin - 1.2, a[1]], [c[0], gMin - 1.2, c[1]], [c[0], eave, c[1]], [u, gMin - 1.2], [u + len, gMin - 1.2], [u + len, eave]);Bw.tri([a[0], gMin - 1.2, a[1]], [c[0], eave, c[1]], [a[0], eave, a[1]], [u, gMin - 1.2], [u + len, eave], [u, eave]);u += len;}
      // a low flat cap over the whole footprint, then steep gable roofs on the wings, with dragon heads on the gable tops
      const shape = new T.Shape(ring.map(([x, s]) => new T.Vector2(x, -s)));const capG = new T.ShapeGeometry(shape);capG.rotateX(-Math.PI / 2);capG.translate(0, eave + .05, 0);
      for (const w of wings) {
        const o = .6, rise = w.W / 2 * ridge, P = (a, b, y) => [w.c[0] + w.u[0] * a - w.u[1] * b, y, w.c[1] + w.u[1] * a + w.u[0] * b], A = w.L / 2 + o, Bh = w.W / 2 + o;
        Br.quad(P(-A, -Bh, eave - o * ridge), P(A, -Bh, eave - o * ridge), P(A, 0, eave + rise), P(-A, 0, eave + rise));Br.quad(P(A, Bh, eave - o * ridge), P(-A, Bh, eave - o * ridge), P(-A, 0, eave + rise), P(A, 0, eave + rise));
        for (const sg of [-1, 1]) {Bw.tri(P(sg * w.L / 2, -w.W / 2, eave), P(sg * w.L / 2, w.W / 2, eave), P(sg * w.L / 2, 0, eave + rise));for (const side of [-1, 1]) {const p = P(sg * (w.L / 2 + .7), side * .3, eave + rise + .6);Bd.box(p[0], p[1], p[2], .18, 1.9, .2);}}
      }
      if (tower) {const [x, s] = tower.at, y = world.yNatural(x, s);Bw.tri([x - 2, eave, s - 2], [x + 2, eave, s - 2], [x + 2, eave + tower.h, s - 2]);Bw.tri([x - 2, eave, s - 2], [x + 2, eave + tower.h, s - 2], [x - 2, eave + tower.h, s - 2]);
        for (const [a, b] of [[[-2, -2], [2, -2]], [[2, -2], [2, 2]], [[2, 2], [-2, 2]], [[-2, 2], [-2, -2]]]) {Bw.quad([x + a[0], eave, s + a[1]], [x + b[0], eave, s + b[1]], [x + b[0], eave + tower.h, s + b[1]], [x + a[0], eave + tower.h, s + a[1]]);Br.tri([x + a[0] * 1.2, eave + tower.h, s + a[1] * 1.2], [x + b[0] * 1.2, eave + tower.h, s + b[1] * 1.2], [x, eave + tower.h + tower.spire, s]);}
        void y;}
      add(near, Bw.geo(), timber, name + ' (walls)');add(near, Br.geo(), slate, name + ' (roofs)');add(near, Bd.geo(), timber, name + ' (dragon heads)');const cm = new T.Mesh(capG, slate);cm.name = name + ' (cap)';cm.receiveShadow = true;near.add(cm);
      obstacles.push({points: ring.map(([x, s]) => toW(x, s)), minY: gMin - 1.5, maxY: eave + 12, kind: 'building'});
      return {gMin, eave};
    }
    const fitWings = (ring, n) => {
      // the footprint's long axis (the minimum-area rectangle over the ring's edge directions), one wing; n > 1 cuts it along the axis
      let best = null;for (let i = 0; i < ring.length; i++) {const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < 1) continue;const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]];let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;for (const p of ring) {const pu = p[0] * u[0] + p[1] * u[1], pv = p[0] * v[0] + p[1] * v[1];a0 = Math.min(a0, pu);a1 = Math.max(a1, pu);b0 = Math.min(b0, pv);b1 = Math.max(b1, pv);}const A = (a1 - a0) * (b1 - b0);if (!best || A < best.A) best = {A, u, v, a0, a1, b0, b1};}
      const {u, v, a0, a1, b0, b1} = best, L = a1 - a0, Wd = b1 - b0;let U = u, V = v, LL = L, WW = Wd;if (Wd > L) {U = v;V = [-v[1], v[0]];LL = Wd;WW = L;}
      const cu = (a0 + a1) / 2, cv = (b0 + b1) / 2, c = [u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv];
      if (n <= 1) return [{c, u: U, L: LL, W: WW}];
      return Array.from({length: n}, (_, k) => ({c: [c[0] + U[0] * (-LL / 2 + LL * (k + .5) / n), c[1] + U[1] * (-LL / 2 + LL * (k + .5) / n)], u: [V[0], V[1]], L: WW * .55, W: LL / n * .8}));
    };
    let chapelInfo = null, hotelInfo = null;
    if (data.chapel) {const ring = pairs(data.chapel), r = area(ring) > 0 ? ring : ring.slice().reverse(), w = fitWings(r, 1)[0];chapelInfo = timberHouse(r, 5.5, 'Holmenkollen kapell', [w], 1.6, {at: [w.c[0] + w.u[0] * (w.L / 2 - 2.5), w.c[1] + w.u[1] * (w.L / 2 - 2.5)], h: 9, spire: 11});poi.push({x: w.c[0], s: w.c[1], label: 'Holmenkollen kapell', glyph: '⛪', color: '#5d4037'});}
    if (data.hotel) {const ring = pairs(data.hotel), r = area(ring) > 0 ? ring : ring.slice().reverse(), main = fitWings(r, 1)[0];hotelInfo = timberHouse(r, 10, 'Holmenkollen Park hotel', [{...main, W: Math.min(main.W, 15) * .9}, ...fitWings(r, 3).map(w => ({...w, L: Math.min(w.L, 11), W: Math.min(w.W, 10)}))], .95);poi.push({x: main.c[0], s: main.c[1], label: 'Holmenkollen Park hotel', glyph: '🏨', color: '#5d4037'});}

    // ---------------- The spruce forest (the mask planted like Grefsenkollen's) ----------------
    const GG = W.GameGrefsen, Fm = data.forest && GG ? GG.forest(data.forest) : null, DETAIL_R = 200;
    // The trees come from the shared tree library (tree-models.js, issue #229), planted as Grefsenkollen's (maskForest).
    let forestT = null, keep = () => true;
    const yNat = (x, s) => world.yNatural(x, s);
    if (Fm) {
      keep = t => {const q = F.toJ(t.x, t.s);return !(q.d > -135 && q.d < 262 && Math.abs(q.o) < halfWidth(q.d) + 30);};
      const edgeCell = (i, j) => !GG.cellSet(Fm, i - 1, j) || !GG.cellSet(Fm, i + 1, j) || !GG.cellSet(Fm, i, j - 1) || !GG.cellSet(Fm, i, j + 1);
      forestT = world.treeKit.maskForest({F: Fm, cellTrees: GG.cellTrees, cellSet: (i, j) => GG.cellSet(Fm, i, j), keep, yAt: (x, s) => yNat(x, s) - .1, near, far: farG,
        detailR: DETAIL_R, cap: 7000, mixAt: (t, i, j) => edgeCell(i, j) ? 'edge' : 'forest', name: 'Holmenkollen forest', field: world.treeField});
    }
    let solidKey = '', solidList = [];
    function solids(pos) {
      if (!pos || !Fm) return [];const l = world.toLocal(pos.x, pos.z), key = `${Math.round(l.x / 6)},${Math.round(l.s / 6)}`;if (key === solidKey) return solidList;solidKey = key;solidList = [];
      if (!(l.x > Fm.x0 - 20 && l.x < Fm.x0 + Fm.nx * Fm.step + 20 && l.s > Fm.s0 - 20 && l.s < Fm.s0 + Fm.ns * Fm.step + 20)) return solidList;
      const R = 16, buf = [];
      for (let j = Math.floor((l.s - R - Fm.s0) / Fm.step); j <= Math.floor((l.s + R - Fm.s0) / Fm.step); j++) for (let i = Math.floor((l.x - R - Fm.x0) / Fm.step); i <= Math.floor((l.x + R - Fm.x0) / Fm.step); i++) {
        buf.length = 0;for (const t of GG.cellTrees(Fm, i, j, buf)) {if (Math.hypot(t.x - l.x, t.s - l.s) > R || !keep(t)) continue;const y = yNat(t.x, t.s), r = Math.max(.18, t.h * .42 * t.w * .03 * 1.2);solidList.push({points: [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => toW(t.x + a, t.s + b)), minY: y - .3, maxY: y + t.h, kind: 'tree'});}
      }
      return solidList;
    }

    // ---------------- Night lights ----------------
    // The floodlit hill is the landmark of the night skyline: lamps on the masts and along the in-run, and soft glow points over
    // the lit snow / mats (in the far pass: seen from the city as a bright stripe with the in-run above it).
    {
      const fields = {pos: [], col: [], info: []}, glowF = {pos: [], col: [], info: []};
      const putL = (F_, d, y, o, c, size, rank = 0, kind = 0) => {const l = F.L(d, o);F_.pos.push(l[0], Y0 + y, l[1]);F_.col.push(...c);F_.info.push(size, rank, kind);};
      for (const m of masts) putL(fields, m.d, m.y, m.o, [3, 2.95, 2.75], 2.2, 0, 0);
      for (let i = 0; i < deckPts.length; i += 10) {const p = deckPts[i];for (const o of [DECK.o0, DECK.o1]) putL(fields, p.d, p.y + 2.9, o, [2.6, 2.5, 2.3], 1.2, 0, 0);}
      putL(fields, (TOWER.d0 + TOWER.d1) / 2, TOWER.top + 9.5, 0, [3, .15, .1], 1.6, 0, 1);// red top light
      for (let d = 0; d <= 196; d += 4) for (const o of [-.6, 0, .6]) putL(glowF, d, H.groundY(d) + .8, o * halfWidth(d), [.16, .17, .18], 6.5, 0, 0);
      for (let i = 0; i < deckPts.length; i += 6) {const p = deckPts[i];putL(glowF, p.d, p.y + 1, 0, [.2, .2, .2], 4, 0, 0);}
      if (nightLights) {nightLights.addField({...fields, far: false, name: 'Night lights (Holmenkollbakken)'});nightLights.addField({...fields, far: true, name: 'Night lights (Holmenkollbakken, far)'});nightLights.addField({...glowF, far: true, name: 'Night lights (Holmenkollbakken, lit hill)'});}
    }

    // ---------------- Map, spots ----------------
    // (issue #329: the marker stands at the museum door, where a player must walk in; until then it stood on the K point of the landing hill)
    const doorAt = W.SkiJumpWay.markerAt(MUSEUM, stepsRun), OUTRUN_SIGN = W.SkiJumpWay.WAY_SIGNS.find(s => s.up);
    {const l = F.L(doorAt.d, doorAt.o);poi.push({x: l[0], s: l[1], label: W.SkiJumpWay.MARKER_LABEL, glyph: '⛷', color: '#1565c0'});}
    const spot = (d, o, y) => ({...Wp(d, o), y: Y0 + y, d, o, yRel: y});
    const spots = {
      lobby: spot(doorMid, MUSEUM.o0 - stepsRun - 2, yRel(doorMid, MUSEUM.o0 - stepsRun - 2)), liftLobby: spot(CABIN.d, CABIN.o - CABIN.w / 2 - .8, lobbyY), liftTop: spot(CABIN.d, CABIN.o - CABIN.w / 2 - .9, PLATFORM.y),
      door: spot(doorAt.d, doorAt.o, yRel(doorAt.d, doorAt.o)), liftHouse: spot(HOUSE.d0 + 1.1, -2.4, top.y), outrunSign: spot(OUTRUN_SIGN.d, OUTRUN_SIGN.o, yRel(OUTRUN_SIGN.d, OUTRUN_SIGN.o)),
      platform: spot(-77, 0, PLATFORM.y), startHouse: spot(-86, -1, top.y), top: {d: top.d, y: top.y}, judges, outrun: spot(178, 0, H.groundY(178)),
      tvCams: [{d: -45, o: 14, y: 22}, {d: 20, o: 26, y: -4}, {d: 75, o: 32, y: -36}, {d: 130, o: 40, y: -60}, {d: 190, o: 46, y: -70}]
    };
    near.updateMatrixWorld(true);lib.mergeStatic(near, o => o.isInstancedMesh || !!o.userData.noMerge || o === cabin || cabin.children.includes(o) || o.parent === cabin);
    let fillT = 0;
    function update(camera, dt = 0, {snow = 0, night = 0} = {}) {
      const p = world.toLocal(camera.position.x, camera.position.z), q = F.toJ(p.x, p.s), dist = Math.hypot(q.d, q.o);
      // the near model only where the near camera reaches; the far copy only beyond the near model (it would show through the screens)
      jg.visible = dist < camera.far + 450;jf.visible = dist > camera.far * .7;
      hillMat.color.copy(SUMMER).lerp(WINTER, Math.min(1, snow * 1.6));hillMat.emissiveIntensity = night * (.12 + .25 * Math.min(1, snow * 1.6));
      for (const m of lampMats) m.emissiveIntensity = night * 2.2;if (signMat) signMat.emissiveIntensity = .12 + night * .75;
      if (forestT) {fillT -= dt;forestT.update(p);}
    }
    const stats = () => ({floors: floors.length, obstacles: obstacles.length, trees: forestT ? forestT.firsts.length : 0, detail: forestT ? forestT.midCount : 0, lobbyY, gTower, chapel: chapelInfo, hotel: hotelInfo});
    return {group: near, far: farG, jg, frame: {W: Wp, J, Y0, yaw, yRel, yRelNat, L: F.L, toJ: F.toJ}, deckY, obstacles, floors, poi, spots, gateBar, cabin, CABIN, PLATFORM, HOUSE, MUSEUM, TOWER, DECK, STAIR, lobbyY, topY: top.y,
      update, solids, stats};
  }
  return {halfWidth, hillRing, TOWER, PLATFORM, HOUSE, STAIR, MUSEUM, CABIN, DECK, insideRect, frameOf, prepare, create};
});

/* By and in the water (issue #253): Sognsvann (the lap, swimming from the shore and the jetties, the grill places), Tøyenbadet
 * (the indoor pool hall: a 50 m pool, diving boards 1, 3 and 5 m, a water slide; pay at the reception) and Frognerbadet (the
 * outdoor pools and the 10 m tower; summer only), and fishing in Akerselva, the fjord and Sognsvann. The places are in
 * water-data.js (tools/make-water.cjs, OpenStreetMap); the rules are pure in water-fun.js (WaterFun); this is the game round them.
 * - A place is built when you come near (Sognsvann 900 m, Frognerbadet 450 m, the Tøyenbadet hall 160 m) and freed further off.
 * - Mode 'water' (game-main sets player.mode in onStart): ride(dt, input, camera) -> {x, y, z, yaw} | {done, at}. What you do in
 *   it: 'swim', 'board' (on a diving tower), 'dive', 'slide', 'fish', 'grill'.
 * - You swim when you walk into a lake or a pool; ○ by the edge climbs out. Cold water (Sognsvann outside summer) sends you out.
 * - Others see you: st.wf (WaterFun.netPose) and your lit grill st.gr (WaterFun.grillNet); poseRemote / drop for afterPose.
 * Browser only: GameWater.create(o) -> {update(camera, dt, light), prompt(player), ride, poseOwn(av), netState(), poseRemote,
 *   drop, end, poi, products, voids(bid), special(hook, place), logItems(), logTitle(), useItem(p), test}.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameWater = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;
  const pairs = f => {const out = [];for (let i = 0; i + 1 < f.length; i += 2) out.push([f[i], f[i + 1]]);return out;};
  function inRing(P, x, s) {let c = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const [xi, si] = P[i], [xj, sj] = P[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;}
  function nearestOn(P, x, s) {
    let best = {d: Infinity, x: 0, s: 0};
    for (let i = 0; i < P.length; i++) {
      const [ax, as] = P[i], [bx, bs] = P[(i + 1) % P.length], dx = bx - ax, ds = bs - as, L2 = dx * dx + ds * ds || 1e-9, t = clamp(((x - ax) * dx + (s - as) * ds) / L2, 0, 1), px = ax + dx * t, ps = as + ds * t, d = Math.hypot(x - px, s - ps);
      if (d < best.d) best = {d, x: px, s: ps};
    }
    return best;
  }
  // The edge of a water body: d (metres inside the water, negative outside), n (into the water). holes: islands.
  function edgeFn(P, holes = []) {
    return (x, s) => {
      let b = nearestOn(P, x, s);for (const h of holes) {const q = nearestOn(h, x, s);if (q.d < b.d) b = q;}
      const inside = inRing(P, x, s) && !holes.some(h => inRing(h, x, s)), dx = x - b.x, ds = s - b.s, L = Math.hypot(dx, ds) || 1e-6;
      return inside ? {d: L, nx: dx / L, ns: ds / L, px: b.x, ps: b.s} : {d: -L, nx: -dx / L, ns: -ds / L, px: b.x, ps: b.s};
    };
  }
  const centreOf = P => {let x = 0, s = 0;for (const p of P) {x += p[0];s += p[1];}return [x / P.length, s / P.length];};
  // OSM maps Frognerbadet's diving tower as a building: the west city must not draw it as a house (this module draws the tower).
  {const G = typeof window === 'undefined' ? null : window;if (G && G.WEST && G.WATER && G.WATER.frogner) {const r = pairs(G.WATER.frogner.tower);(G.WEST.removed = G.WEST.removed || []).push({ring: r, why: 'Frognerbadet diving tower (game-water.js)'});}}
  const BUILD = {lake: 900, frogner: 450, toyen: 160, spot: 260}, FREE = {lake: 1300, frogner: 700, toyen: 260, spot: 400};

  function create(o) {
    const {T, lib, world} = o, W = typeof window === 'undefined' ? globalThis : window, F = W.WaterFun, D = W.WATER;
    if (!F || !D || !T || !world) return null;
    const audio = o.audio || {sfx() {}}, store = o.store || null, notice = (t, s) => o.notice && o.notice(t, s);
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const root = world.geoNear;
    let save = F.load(store ? store.getItem(F.KEY) : null);
    const persist = () => {try {if (store) store.setItem(F.KEY, JSON.stringify(save));} catch (e) {/* private mode */}};
    const markAll = () => {if (o.markBadge) for (const id of F.badges(save)) o.markBadge(id);};
    const nowS = () => (o.now ? o.now() : Date.now()) / 1000;
    const month = () => {const c = o.cond ? o.cond() : null;if (c && c.mode === 'mine') return {winter: 1, spring: 4, summer: 6, autumn: 9}[F.seasonOf(c)] ?? new Date().getMonth();return new Date().getMonth();};
    const season = () => F.seasonOf(o.cond ? o.cond() : null);
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const localHeading = (x, s, yaw) => {const w0 = toW(x, s), a = toL(w0.x - Math.sin(yaw), w0.z - Math.cos(yaw));return Math.atan2(a.x - x, -(a.s - s));};
    const tp = (x, s, h, y) => {const w = toW(x, s);if (o.place) o.place(w.x, w.z, h == null ? undefined : worldYaw(x, s, h), y ?? ground(x, s) + .02);};
    const KRt = v => (o.kr ? o.kr(v) : `${Math.round(v)} kr`);

    // ---------------- Materials and textures (drawn once) ----------------
    const doc = typeof document !== 'undefined' ? document : null;
    const canvasTex = (w, h, draw, rep) => {if (!doc) return null;const c = doc.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;if (rep) {t.wrapS = t.wrapT = T.RepeatWrapping;t.repeat.set(rep[0], rep[1]);}t.anisotropy = 4;return t;};
    const ripples = (g, w, h, base, hi, n) => {g.fillStyle = base;g.fillRect(0, 0, w, h);for (let i = 0; i < n; i++) {g.strokeStyle = hi.replace('A', (.08 + Math.random() * .22).toFixed(2));g.lineWidth = 1 + Math.random() * 2;g.beginPath();const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 30;g.ellipse(x, y, r * 2.2, r * .35, 0, 0, TAU);g.stroke();}};
    const lakeTex = canvasTex(256, 256, (g, w, h) => ripples(g, w, h, '#244a4c', 'rgba(190,225,225,A)', 140), [1 / 14, 1 / 14]);
    // pool water: turquoise with the dark lane lines on the bottom seen through it (one lane = 2.5 m = the texture's width)
    const poolTex = canvasTex(128, 256, (g, w, h) => {const gr = g.createLinearGradient(0, 0, w, 0);gr.addColorStop(0, '#1d93b3');gr.addColorStop(.5, '#27a6c4');gr.addColorStop(1, '#1d93b3');g.fillStyle = gr;g.fillRect(0, 0, w, h);g.fillStyle = 'rgba(16,40,90,.45)';g.fillRect(w / 2 - 5, 0, 10, h);for (let i = 0; i < 70; i++) {g.strokeStyle = `rgba(230,255,255,${(.1 + Math.random() * .25).toFixed(2)})`;g.lineWidth = 1;g.beginPath();const x = Math.random() * w, y = Math.random() * h;g.moveTo(x, y);g.bezierCurveTo(x + 10, y - 8, x + 18, y + 8, x + 26, y);g.stroke();}}, [1 / 2.5, 1 / 5]);
    const tileTex = canvasTex(128, 128, (g, w, h) => {g.fillStyle = '#e4ecee';g.fillRect(0, 0, w, h);g.strokeStyle = '#b9c6ca';g.lineWidth = 2;for (let i = 0; i <= 4; i++) {g.beginPath();g.moveTo(i * w / 4, 0);g.lineTo(i * w / 4, h);g.stroke();g.beginPath();g.moveTo(0, i * h / 4);g.lineTo(w, i * h / 4);g.stroke();}}, [1, 1]);
    const fenceTex = canvasTex(64, 64, (g, w, h) => {g.clearRect(0, 0, w, h);g.strokeStyle = 'rgba(70,80,75,.95)';g.lineWidth = 2.2;for (let i = -4; i < 8; i++) {g.beginPath();g.moveTo(i * 16, 0);g.lineTo(i * 16 + 64, 64);g.stroke();g.beginPath();g.moveTo(i * 16 + 64, 0);g.lineTo(i * 16, 64);g.stroke();}}, [1, 1]);
    const ropeTex = canvasTex(8, 64, (g, w, h) => {for (let i = 0; i < 8; i++) {g.fillStyle = ['#d32f2f', '#f5f5f5', '#1565c0', '#f5f5f5'][i % 4];g.fillRect(0, i * 8, w, 8);}}, [1, 1]);
    const mk = (p, glow = 0) => {const m = new T.MeshStandardMaterial(p);m.userData.noSnow = true;if (glow) {m.emissive = new T.Color(p.color);m.emissiveIntensity = glow;}return m;};
    const lakeMat = mk({color: 0x6b9a9a, map: lakeTex, roughness: .12, metalness: .25});
    const poolMat = mk({color: 0xffffff, map: poolTex, roughness: .08, metalness: .1});
    const hallPoolMat = mk({color: 0xffffff, map: poolTex, roughness: .08, metalness: .1, emissive: 0x1a7f9a, emissiveIntensity: .18});
    const coverMat = mk({color: 0x34495e, roughness: .8});
    const copeMat = mk({color: 0xe8e8e2, roughness: .7}), concMat = mk({color: 0xbdbdb5, roughness: .85}), steelMat = mk({color: 0x9aa3a8, roughness: .4, metalness: .6});
    const woodMat = lib && lib.wood ? lib.wood(0x8a6a48) : mk({color: 0x8a6a48, roughness: .8});
    const fenceMat = mk({map: fenceTex, transparent: true, alphaTest: .4, side: T.DoubleSide, color: 0xffffff, roughness: .6});
    const ropeMat = mk({map: ropeTex, roughness: .6});
    const blueMat = mk({color: 0x1d5fa8, roughness: .5}), redMat = mk({color: 0xc62828, roughness: .5}), darkMat = mk({color: 0x2a2c2e, roughness: .8});
    // the hall: lit from inside (emissive), not by the sun through the roof
    const H = {
      floor: mk({color: 0xb8c6cb, map: tileTex, roughness: .35}, .26), wallTile: mk({color: 0x9fc3cf, map: tileTex, roughness: .4, side: T.DoubleSide}, .24), wall: mk({color: 0xd8d2c4, roughness: .8, side: T.DoubleSide}, .22),
      ceil: mk({color: 0x8c949c, roughness: .9, side: T.DoubleSide}, .2), sky: mk({color: 0xeaf6ff, roughness: .9}, 1.0), window: mk({color: 0x7fb6dc, roughness: .2}, .7),
      blue: mk({color: 0x1d5fa8, roughness: .5}, .3), slide: mk({color: 0xf08a12, roughness: .35, side: T.DoubleSide}, .3), pole: mk({color: 0x9aa1a6, roughness: .4, metalness: .5}, .2),
      board: mk({color: 0xe8e4da, roughness: .5}, .25), red: mk({color: 0xd32f2f, roughness: .5}, .3), conc: mk({color: 0xa9adb1, roughness: .85}, .22)};
    const shared = new Set([lakeMat, poolMat, hallPoolMat, coverMat, copeMat, concMat, steelMat, woodMat, fenceMat, ropeMat, blueMat, redMat, darkMat, ...Object.values(H)]);

    // ---------------- Geometry helpers (local frame: x east, y up (world), s south) ----------------
    function flatGeo(P, y, holes = []) {
      const shape = new T.Shape(P.map(([x, s]) => new T.Vector2(x, -s)));for (const h of holes) shape.holes.push(new T.Path(h.map(([x, s]) => new T.Vector2(x, -s))));
      const g = new T.ShapeGeometry(shape);g.rotateX(-Math.PI / 2);g.translate(0, y, 0);return g;
    }
    // a vertical strip along a path [[x, s], …] from y0(x, s) to y1(x, s) (closed: back to the first point)
    function stripGeo(P, y0, y1, closed = true) {
      const pos = [], idx = [], uv = [], n = P.length, m = closed ? n : n - 1;let u = 0;
      for (let k = 0; k < n; k++) {const [x, s] = P[k];if (k) u += Math.hypot(x - P[k - 1][0], s - P[k - 1][1]);const a = typeof y0 === 'function' ? y0(x, s) : y0, b = typeof y1 === 'function' ? y1(x, s) : y1;pos.push(x, a, s, x, b, s);uv.push(u / 2.2, 0, u / 2.2, (b - a) / 2.2);}
      if (closed) {const [x, s] = P[0];u += Math.hypot(x - P[n - 1][0], s - P[n - 1][1]);const a = typeof y0 === 'function' ? y0(x, s) : y0, b = typeof y1 === 'function' ? y1(x, s) : y1;pos.push(x, a, s, x, b, s);uv.push(u / 2.2, 0, u / 2.2, (b - a) / 2.2);}
      for (let k = 0; k < m; k++) {const a = 2 * k, b = 2 * (k + 1);idx.push(a, b, a + 1, a + 1, b, b + 1);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeVertexNormals();return g;
    }
    const area = P => {let a = 0;for (let i = 0; i < P.length; i++) {const [x0, s0] = P[i], [x1, s1] = P[(i + 1) % P.length];a += x0 * s1 - x1 * s0;}return a / 2;};
    function offsetRing(P, d) {// grows the ring by d (outwards)
      const sg = area(P) > 0 ? 1 : -1, n = P.length, out = [];
      for (let i = 0; i < n; i++) {
        const [px, ps] = P[(i + n - 1) % n], [x, s] = P[i], [nx2, ns2] = P[(i + 1) % n];
        const n1 = norm(x - px, s - ps), n2 = norm(nx2 - x, ns2 - s), a = [n1[1] * sg, -n1[0] * sg], b = [n2[1] * sg, -n2[0] * sg];
        let mx = a[0] + b[0], ms = a[1] + b[1];const ml = Math.hypot(mx, ms) || 1;mx /= ml;ms /= ml;const k = 1 / Math.max(.35, mx * a[0] + ms * a[1]);
        out.push([x + mx * d * k, s + ms * d * k]);
      }
      return out;
    }
    const norm = (x, s) => {const L = Math.hypot(x, s) || 1;return [x / L, s / L];};
    function box(parent, mat, w, h, d, x, y, s, rotY = 0) {const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);m.position.set(x, y + h / 2, s);m.rotation.y = rotY;parent.add(m);return m;}
    function rod3(parent, mat, a, b, r) {const v = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = v.length(), m = new T.Mesh(new T.CylinderGeometry(r, r, L, 6), mat);m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());parent.add(m);return m;}
    function signTex(lines, bg = '#0d4f8b', w = 512, h = 128) {return canvasTex(w, h, (g) => {g.fillStyle = bg;g.fillRect(0, 0, w, h);g.fillStyle = '#fff';g.textAlign = 'center';const n = lines.length;lines.forEach((t, i) => {g.font = `${i ? '' : 'bold '}${Math.round(h / (n + .6) * (i ? .62 : .8))}px Arial`;g.fillText(t, w / 2, h * (i + .78) / (n + .15));});});}
    function signMesh(parent, tex, w, h, x, y, s, heading) {const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map: tex, roughness: .6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .25}));m.position.set(x, y, s);m.rotation.y = -heading + Math.PI;m.userData.noMerge = true;parent.add(m);const back = new T.Mesh(new T.PlaneGeometry(w, h), darkMat);back.position.set(x - Math.sin(heading) * .02, y, s + Math.cos(heading) * .02);back.rotation.y = -heading;parent.add(back);return m;}
    function dispose(g) {g.traverse(m => {if (m.geometry) m.geometry.dispose();if (m.material && !shared.has(m.material)) {if (m.material.map) m.material.map.dispose();m.material.dispose();}});}
    const worldPts = P => P.map(([x, s]) => {const w = toW(x, s);return {x: w.x, z: w.z};});
    function poolGeoFrame(P) {// the long side of a pool: u along it, v across
      let best = 0, bl = 0;for (let i = 0; i < P.length; i++) {const [ax, as] = P[i], [bx, bs] = P[(i + 1) % P.length], L = Math.hypot(bx - ax, bs - as);if (L > bl) {bl = L;best = i;}}
      const [ax, as] = P[best], [bx, bs] = P[(best + 1) % P.length], u = norm(bx - ax, bs - as);return {u, v: [-u[1], u[0]], L: bl};
    }
    // a pool's water with its lane texture turned along the pool
    function poolWater(P, y, mat) {
      const g = flatGeo(P, y), {u} = poolGeoFrame(P), uv = g.attributes.uv, pos = g.attributes.position;
      for (let i = 0; i < uv.count; i++) {const x = pos.getX(i), s = pos.getZ(i);uv.setXY(i, x * u[1] - s * u[0], x * u[0] + s * u[1]);}
      return new T.Mesh(g, mat);
    }
    function laneRopes(parent, P, y, lane = 2.5, mat = ropeMat) {
      const {u, v} = poolGeoFrame(P);let v0 = Infinity, v1 = -Infinity, u0 = Infinity, u1 = -Infinity;
      for (const [x, s] of P) {const a = x * u[0] + s * u[1], b = x * v[0] + s * v[1];u0 = Math.min(u0, a);u1 = Math.max(u1, a);v0 = Math.min(v0, b);v1 = Math.max(v1, b);}
      const n = Math.floor((v1 - v0) / lane);if (n < 2) return;const pad = (v1 - v0 - n * lane) / 2;
      for (let k = 1; k < n; k++) {const b = v0 + pad + k * lane, A = [u[0] * (u0 + .3) + v[0] * b, u[1] * (u0 + .3) + v[1] * b], B = [u[0] * (u1 - .3) + v[0] * b, u[1] * (u1 - .3) + v[1] * b];const m = rod3(parent, mat, [A[0], y + .03, A[1]], [B[0], y + .03, B[1]], .055);m.geometry.attributes.uv.array.forEach((_, i, a) => {if (i % 2 === 1) a[i] *= (u1 - u0) / .5;});}
    }

    // ---------------- The water bodies ----------------
    const LK = D.lake, lakeRing = pairs(LK.ring), lakeHoles = (LK.holes || []).map(pairs), jetties = (LK.jetties || []).map(pairs);
    const bodies = [];// {id, name, ring, holes, y, kind 'lake' | 'pool' | 'outdoor', edge, site, deckY(x, s)}
    const lake = {id: 'lake', name: LK.name, ring: lakeRing, holes: lakeHoles, y: null, kind: 'lake', edge: edgeFn(lakeRing, lakeHoles), site: 'lake'};
    bodies.push(lake);
    const FR = D.frogner, frPools = FR.pools.map(pairs), frArea = pairs(FR.area), frTower = pairs(FR.tower);
    const frBodies = frPools.map((P, i) => ({id: `fp${i}`, name: 'Frognerbadet', ring: P, holes: [], y: null, kind: 'outdoor', edge: edgeFn(P), site: 'frogner', round: P.length > 6}));
    bodies.push(...frBodies);
    const TY = D.toyen, [hx0, hs0, hx1, hs1] = TY.hall;
    const rect = (x0, s0, x1, s1) => [[x0, s0], [x1, s0], [x1, s1], [x0, s1]];
    let FY = null;// the hall's floor (world y)
    const hallFloorY = () => {if (FY === null) {let m = -Infinity;for (let x = hx0; x <= hx1; x += 4) for (let s = hs0; s <= hs1; s += 4) m = Math.max(m, ground(x, s));FY = m + .35;}return FY;};
    const TP = {big: rect(116, 1860, 131, 1910), dive: rect(116, 1914, 131, 1930), splash: rect(136, 1879, 143, 1889)};
    const tyBodies = [['tb', TP.big], ['td', TP.dive], ['ts', TP.splash]].map(([id, P]) => ({id, name: 'Tøyenbadet', ring: P, holes: [], y: null, kind: 'pool', edge: edgeFn(P), site: 'toyen'}));
    bodies.push(...tyBodies);
    const bodyAt = (x, s, list = bodies) => list.find(B => B.y !== null && inRing(B.ring, x, s) && !B.holes.some(h => inRing(h, x, s))) || null;

    // ---------------- Sites (built near you) ----------------
    const sites = {lake: {id: 'lake', c: LK.centre, built: null}, frogner: {id: 'frogner', c: centreOf(frArea), built: null}, toyen: {id: 'toyen', c: [(hx0 + hx1) / 2, (hs0 + hs1) / 2], built: null}};
    let frStatus = F.frognerOpen(null), frForce = null;

    function buildLake() {
      const g = new T.Group();g.name = 'Water: Sognsvann';root.add(g);
      const hs = [];for (let i = 0; i < lakeRing.length; i += 3) {const [x, s] = lakeRing[i], c = LK.centre;hs.push(ground(x + (c[0] - x) * .25, s + (c[1] - s) * .25));}
      for (let k = 0; k < 40; k++) {const [x, s] = lakeRing[(k * 37) % lakeRing.length];hs.push(ground((x * 2 + LK.centre[0]) / 3, (s * 2 + LK.centre[1]) / 3));}
      hs.sort((a, b) => a - b);const y = hs[Math.floor(hs.length / 2)] + .4;lake.y = y;
      const water = new T.Mesh(flatGeo(lakeRing, y, lakeHoles), lakeMat);water.name = 'Sognsvann water (swimming)';water.receiveShadow = true;water.userData.noMerge = true;g.add(water);
      // the jetties (wood, 0.7 m over the water) and their posts
      const deckY = y + .7, floors = [];
      jetties.forEach((P, i) => {
        const top = new T.Mesh(flatGeo(P, deckY), woodMat);top.receiveShadow = true;top.castShadow = true;g.add(top);
        g.add(new T.Mesh(stripGeo(P, deckY - .25, deckY), woodMat));
        for (const [x, s] of P) rod3(g, woodMat, [x, Math.min(ground(x, s), y) - .3, s], [x, deckY - .2, s], .09);
        floors.push({name: `Sognsvann jetty ${i + 1}`, points: worldPts(P), height: () => deckY, ceilingHeight: 30});
      });
      // the grill places: a concrete stand with a steel plate for a disposable grill
      (LK.grills || []).forEach(([x, s, h]) => {
        const gy = ground(x, s), gr = new T.Group();gr.position.set(x, gy, s);gr.rotation.y = -h;g.add(gr);
        box(gr, concMat, 1.1, .78, .7, 0, -.1, 0);box(gr, steelMat, .9, .04, .55, 0, .68, 0);
        for (const sx of [-1, 1]) box(gr, woodMat, 1.6, .06, .32, sx * 1.6, .42, 0, Math.PI / 2), box(gr, concMat, .25, .42, .25, sx * 1.6, 0, .5), box(gr, concMat, .25, .42, .25, sx * 1.6, 0, -.5);
      });
      // the lap's start and finish: an arch over the path
      const L0 = LK.lap, sx = L0[0], ss = L0[1], dh = Math.atan2(L0[2] - sx, -(L0[3] - ss)), px = Math.cos(dh), ps = Math.sin(dh), ay = ground(sx, ss);
      for (const k of [-1, 1]) rod3(g, blueMat, [sx + px * 3.2 * k, ground(sx + px * 3.2 * k, ss + ps * 3.2 * k) - .2, ss + ps * 3.2 * k], [sx + px * 3.2 * k, ay + 3.4, ss + ps * 3.2 * k], .09);
      const ban = signTex(['SOGNSVANN RUNDT', `${(LK.lapL / 1000).toFixed(1).replace('.', ',')} km · start / mål`], '#0d4f8b', 512, 112);
      signMesh(g, ban, 6, 1.3, sx, ay + 3.0, ss, dh);signMesh(g, ban, 6, 1.3, sx - Math.sin(dh) * .05, ay + 3.0, ss + Math.cos(dh) * .05, dh + Math.PI);
      if (lib && lib.mergeStatic) lib.mergeStatic(g);
      if (o.onFloors) o.onFloors('water-jetties', floors, true);
      return {g, floors, deckY};
    }
    function freeLake(B) {if (o.onFloors) o.onFloors('water-jetties', B.floors, false);root.remove(B.g);dispose(B.g);lake.y = null;}

    // Frognerbadet: the pools on the slope (each at its own level), a coping round each, the 10 m tower, the fence and the gate.
    let frTowerInfo = null;
    function towerFor(P, poolB, heights) {// heights: [[h, len, side, springboard]]; dir: from the tower to the pool's middle
      const [tx, ts] = centreOf(P), [cx, cs] = centreOf(poolB.ring), d = norm(cx - tx, cs - ts), heading = Math.atan2(d[0], -d[1]), side = [-d[1], d[0]];
      let edge = 0;while (edge < 40 && !inRing(poolB.ring, tx + d[0] * edge, ts + d[1] * edge)) edge += .1;
      const boards = heights.map(([h, len, off, spring]) => {const reach = Math.max(1.25 + len, edge + (h < 4 ? 1.7 : 2.4)), base = 1.25;
        const tip = [tx + d[0] * reach + side[0] * off, ts + d[1] * reach + side[1] * off], back = [tx + d[0] * base + side[0] * off, ts + d[1] * base + side[1] * off];
        return {h, tip, back, len: reach - base, spring: !!spring, off};});
      return {x: tx, s: ts, d, heading, side, boards, body: poolB, foot: [tx - d[0] * 3.2, ts - d[1] * 3.2]};
    }
    function buildTower(g, TW, y0, mats) {// the concrete core behind the boards, the boards and their rails
      const {x, s, d, side, boards} = TW, top = Math.max(...boards.map(b => b.h)), M = mats || {conc: concMat, board: copeMat, rail: blueMat};
      const core = new T.Mesh(new T.BoxGeometry(2.5, top + 1.2 - (y0 - TW.body.y) + .4, 2.5), M.conc);core.position.set(x, (TW.body.y + top + 1.2 + y0 - .4) / 2, s);core.rotation.y = -TW.heading;g.add(core);
      for (const b of boards) {
        const by = TW.body.y + b.h, cx = (b.tip[0] + b.back[0]) / 2, cs = (b.tip[1] + b.back[1]) / 2, w = b.spring ? .55 : b.h >= 7 ? 2.6 : 1.8;
        const slab = new T.Mesh(new T.BoxGeometry(w, b.spring ? .08 : .3, b.len), b.spring ? M.board : M.conc);slab.position.set(cx, by - (b.spring ? .04 : .15), cs);slab.rotation.y = -TW.heading;g.add(slab);
        if (!b.spring) for (const k of [-1, 1]) {const a = [b.back[0] + side[0] * w / 2 * k, by + 1.0, b.back[1] + side[1] * w / 2 * k], e = [b.tip[0] - d[0] * .6 + side[0] * w / 2 * k, by + 1.0, b.tip[1] - d[1] * .6 + side[1] * w / 2 * k];rod3(g, M.rail, a, e, .03);rod3(g, M.rail, [e[0], by, e[2]], e, .03);}
        else {const st = [b.back[0] + d[0] * .6, b.back[1] + d[1] * .6];rod3(g, M.rail, [st[0], y0, st[1]], [st[0], by - .05, st[1]], .1);}
        if (b.h < 1.5 || b.spring) {const fx = b.back[0], fs = b.back[1];box(g, M.conc, 1.2, by - y0 - .05, 1.0, fx, y0, fs, -TW.heading);}
        else if (b.off) rod3(g, M.conc, [b.back[0] + d[0] * .4, y0, b.back[1] + d[1] * .4], [b.back[0] + d[0] * .4, by - .2, b.back[1] + d[1] * .4], .3);
      }
    }
    function buildFrogner() {
      const g = new T.Group();g.name = 'Water: Frognerbadet';root.add(g);const waters = new T.Group();waters.name = 'Frognerbadet water';g.add(waters);
      for (const B of frBodies) {
        let top = -Infinity, low = Infinity;for (const [x, s] of B.ring) {top = Math.max(top, ground(x, s));low = Math.min(low, ground(x, s));}
        const [cx, cs] = centreOf(B.ring);top = Math.max(top, ground(cx, cs));B.y = top + .08;
        waters.add(poolWater(B.ring, B.y, frStatus.open ? poolMat : coverMat));
        const out = offsetRing(B.ring, .55);
        g.add(new T.Mesh(flatGeo(out, B.y + .12, [B.ring.slice().reverse()]), copeMat));
        g.add(new T.Mesh(stripGeo(out, (x, s) => ground(x, s) - .3, B.y + .12), copeMat));
        g.add(new T.Mesh(stripGeo(B.ring, B.y - .02, B.y + .12), copeMat));
        if (!B.round && poolGeoFrame(B.ring).L > 30) laneRopes(g, B.ring, B.y);
      }
      const diveB = frBodies.find(B => B.round) || frBodies[0];
      frTowerInfo = towerFor(frTower, diveB, [[10, 0, 0], [7.5, 0, 2.2], [5, 0, -2.2], [3, 0, 3.4], [1, 0, -3.4, true]]);
      buildTower(g, frTowerInfo, ground(frTowerInfo.x, frTowerInfo.s));
      // the fence round the bath, with the gate
      const fy = (x, s) => ground(x, s), solids = [];
      g.add(new T.Mesh(stripGeo(frArea, (x, s) => fy(x, s) + .05, (x, s) => fy(x, s) + 2.2), fenceMat));
      for (let i = 0; i < frArea.length; i++) {
        const [ax, as] = frArea[i], [bx, bs] = frArea[(i + 1) % frArea.length], L = Math.hypot(bx - ax, bs - as), n = Math.max(1, Math.round(L / 3));
        for (let k = 0; k < n; k++) {const x = ax + (bx - ax) * k / n, s = as + (bs - as) * k / n;rod3(g, steelMat, [x, fy(x, s) - .2, s], [x, fy(x, s) + 2.25, s], .035);}
        const nx = -(bs - as) / (L || 1) * .1, ns = (bx - ax) / (L || 1) * .1;
        solids.push({points: worldPts([[ax - nx, as - ns], [bx - nx, bs - ns], [bx + nx, bs + ns], [ax + nx, as + ns]]), minY: Math.min(fy(ax, as), fy(bx, bs)) - 1, maxY: Math.max(fy(ax, as), fy(bx, bs)) + 2.2, kind: 'fence'});
      }
      const [gx, gs] = FR.gate;
      const gn = gateNormal(), gy = ground(gx, gs), kiosk = new T.Group();kiosk.position.set(gx - gn[0] * 2.2, gy, gs - gn[1] * 2.2);kiosk.rotation.y = -Math.atan2(gn[0], -gn[1]);g.add(kiosk);
      box(kiosk, mk({color: 0x2e6e8e, roughness: .7}), 2.4, 2.6, 1.8, 2.2, 0, 0);box(kiosk, darkMat, 2.6, .15, 2.0, 2.2, 2.6, 0);box(kiosk, steelMat, .1, 1.0, 1.2, -.3, 0, 0);
      const st = signTex(['FROGNERBADET', frStatus.open ? 'Åpent · open' : 'Stengt · closed'], frStatus.open ? '#0d4f8b' : '#8e1c1c', 512, 128);
      const sign = signMesh(g, st, 3.2, .8, gx - gn[0] * 1.2, gy + 3.1, gs - gn[1] * 1.2, Math.atan2(-gn[0], gn[1]));
      if (lib && lib.mergeStatic) {lib.mergeStatic(g, m => waters.children.includes(m));lib.mergeStatic(waters);}
      if (o.onSolids) o.onSolids('water-frogner', solids, true);
      return {g, waters, solids, sign, open: frStatus.open};
    }
    function gateNormal() {// into the bath at the gate
      const [gx, gs] = FR.gate, q = nearestOn(frArea, gx, gs);let best = null;
      for (let i = 0; i < frArea.length; i++) {const [ax, as] = frArea[i], [bx, bs] = frArea[(i + 1) % frArea.length], L = Math.hypot(bx - ax, bs - as) || 1, dx = bx - ax, ds = bs - as, t = clamp(((q.x - ax) * dx + (q.s - as) * ds) / (L * L), 0, 1), d = Math.hypot(q.x - ax - dx * t, q.s - as - ds * t);if (!best || d < best.d) best = {d, n: [-ds / L, dx / L]};}
      let n = best.n;if (!inRing(frArea, q.x + n[0] * 2, q.s + n[1] * 2)) n = [-n[0], -n[1]];return [n[0], n[1], q.x, q.s];
    }
    function freeFrogner(B) {if (o.onSolids) o.onSolids('water-frogner', B.solids, false);root.remove(B.g);dispose(B.g);for (const b of frBodies) b.y = null;}
    function frognerStatus() {
      const st = frForce || F.frognerOpen(o.cond ? o.cond() : null, new Date()), B = sites.frogner.built, changed = st.open !== frStatus.open;frStatus = st;
      if (B && changed) {B.waters.traverse(m => {if (m.isMesh) m.material = st.open ? poolMat : coverMat;});const c = B.sign.material.map.image, g = c.getContext('2d');g.fillStyle = st.open ? '#0d4f8b' : '#8e1c1c';g.fillRect(0, 64, c.width, 64);g.fillStyle = '#fff';g.font = '38px Arial';g.textAlign = 'center';g.fillText(st.open ? 'Åpent · open' : 'Stengt · closed', c.width / 2, 108);B.sign.material.map.needsUpdate = true;}
    }

    // Tøyenbadet's pool hall, inside the real building (its own frame: lit from inside, not by the sun).
    let tyTower = null, tySlide = null;
    function slidePath() {const y = hallFloorY();return F.helix({cx: 138.5, cs: 1874, r: 3.0, y0: y + 6.5, y1: y + .9, turns: 2.25, a0: -Math.PI / 2, dir: 1, out: 4.5, step: .4});}
    function buildToyen() {
      const Y = hallFloorY(), hall = new T.Group();hall.name = 'Water: Tøyenbadet pool hall';root.updateWorldMatrix(true, false);root.matrixWorld.decompose(hall.position, hall.quaternion, hall.scale);o.scene.add(hall);
      const WY = Y - .3;for (const B of tyBodies) B.y = WY;
      const R = rect(hx0, hs0, hx1, hs1), holes = [TP.big, TP.dive, TP.splash].map(P => P.slice().reverse());
      const floor = new T.Mesh(flatGeo(R, Y, holes), H.floor);hall.add(floor);
      for (const P of [TP.big, TP.dive, TP.splash]) {hall.add(new T.Mesh(stripGeo(P, WY - .05, Y), H.wallTile));hall.add(poolWater(P, WY, hallPoolMat));}
      laneRopes(hall, TP.big, WY, 2.5, H.red);
      // walls (tiles below, paint above, windows high on the long sides), the ceiling with skylights and lamps
      const wall = (x0, s0, x1, s1) => {const P = [[x0, s0], [x1, s1]];hall.add(new T.Mesh(stripGeo(P, Y, Y + 2.4, false), H.wallTile));hall.add(new T.Mesh(stripGeo(P, Y + 2.4, Y + 9, false), H.wall));};
      wall(hx0, hs1, hx0, hs0);wall(hx0, hs0, hx1, hs0);wall(hx1, hs0, hx1, hs1);wall(hx1, hs1, hx0, hs1);
      for (let s = hs0 + 6; s < hs1 - 4; s += 9) for (const x of [hx0 + .04, hx1 - .04]) {const m = new T.Mesh(new T.PlaneGeometry(6.5, 3.2), H.window);m.position.set(x, Y + 5.6, s);m.rotation.y = x < 120 ? Math.PI / 2 : -Math.PI / 2;hall.add(m);}
      hall.add(new T.Mesh(flatGeo(R, Y + 9), H.ceil));
      for (let s = hs0 + 5; s < hs1 - 3; s += 8) {const m = new T.Mesh(new T.PlaneGeometry(hx1 - hx0 - 6, 2.2), H.sky);m.rotation.x = Math.PI / 2;m.position.set((hx0 + hx1) / 2, Y + 8.97, s);hall.add(m);}
      const banner = signTex(['TØYENBADET', '50 m · stupetårn 1, 3, 5 m · sklie'], '#0d4f8b', 512, 112);
      const bm = new T.Mesh(new T.PlaneGeometry(9, 1.9), new T.MeshBasicMaterial({map: banner}));bm.position.set((hx0 + hx1) / 2, Y + 6.2, hs0 + .06);hall.add(bm);
      // the diving tower on the east side of the diving pool: 1 m and 3 m springboards, the 5 m platform
      const dB = tyBodies[1];tyTower = towerFor(rect(133, 1919, 135.5, 1925), dB, [[5, 0, 0], [3, 0, -3.2, true], [1, 0, 3.2, true]]);
      buildTower(hall, tyTower, Y, {conc: H.conc, board: H.board, rail: H.blue});
      // the slide: an open flume round a pole from a platform 6.5 m up, down into the splash pool
      const P = slidePath();tySlide = {P, top: P[0], foot: [138.2, 1859.4]};
      hall.add(flumeMesh(P));
      rod3(hall, H.pole, [138.5, Y, 1874], [138.5, Y + 7.2, 1874], .3);
      for (let k = 4; k < P.length - 12; k += 9) {const [x, s, y] = P[k];rod3(hall, H.pole, [x, Y, s], [x, y - .1, s], .07);}
      const [tx, ts, ty] = P[0];box(hall, H.conc, 2.2, .25, 2.2, tx, ty - .25, ts - .9);
      for (let k = 0; k < 26; k++) {const s = 1860 + k * .35, h = (k + 1) * (ty - Y) / 26;box(hall, H.conc, 1.1, .2, .35, 138.2, Y + h - .2, s);}
      rod3(hall, H.pole, [137.6, Y, 1860], [137.6, ty + 1, 1869.5], .04);rod3(hall, H.pole, [138.8, Y, 1860], [138.8, ty + 1, 1869.5], .04);
      // benches by the wall
      for (let s = hs0 + 4; s < 1910; s += 12) box(hall, H.blue, .5, .45, 3.2, hx0 + .5, Y, s);
      if (lib && lib.mergeStatic) lib.mergeStatic(hall, m => m === bm);
      hall.traverse(m => {if (m.isMesh) {m.receiveShadow = false;m.castShadow = false;}});
      const floors = [{name: 'Tøyenbadet pool hall', points: worldPts(R), height: () => Y, ceilingHeight: 9}];
      const solids = [{points: worldPts(rect(132.9, 1918.9, 135.6, 1925.1)), minY: Y - .5, maxY: Y + 7, kind: 'tower'}, {points: worldPts(rect(137.4, 1859.8, 139, 1869.4)), minY: Y - .5, maxY: Y + .4, kind: 'stairs'}];
      if (o.onFloors) o.onFloors('water-toyen', floors, true);if (o.onSolids) o.onSolids('water-toyen', solids, true);
      return {g: hall, floors, solids};
    }
    function freeToyen(B) {if (o.onFloors) o.onFloors('water-toyen', B.floors, false);if (o.onSolids) o.onSolids('water-toyen', B.solids, false);B.g.parent && B.g.parent.remove(B.g);dispose(B.g);for (const b of tyBodies) b.y = null;}
    function flumeMesh(P) {// an open half-pipe (radius 0.55) along the path; the rider sits on its bottom
      const r = .55, segs = 10, pos = [], idx = [];
      for (let k = 0; k < P.length; k++) {
        const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], tx = b[0] - a[0], ts = b[1] - a[1], L = Math.hypot(tx, ts) || 1, sx = -ts / L, ss = tx / L, [x, s, y] = P[k];
        for (let j = 0; j <= segs; j++) {const f = j / segs * Math.PI;pos.push(x + sx * Math.cos(f) * r, y + r - .05 - Math.sin(f) * r, s + ss * Math.cos(f) * r);}
      }
      for (let k = 0; k + 1 < P.length; k++) for (let j = 0; j < segs; j++) {const a = k * (segs + 1) + j, b = a + segs + 1;idx.push(a, b, a + 1, a + 1, b, b + 1);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));g.setIndex(idx);g.computeVertexNormals();
      return new T.Mesh(g, H.slide);
    }
    // The hall is hollowed out of the building's solid (game-main's worldSolids asks voids(bid)).
    function voids(bid) {if (bid !== TY.bid) return null;const Y = hallFloorY();return [{points: worldPts(rect(hx0, hs0, hx1, hs1)), minY: Y - 2.5, maxY: Y + 9}];}

    // Fishing spots: a small sign at each, and the fishing shop's sign.
    const SPOTS = D.spots.map(([id, name, kind, x, s, h, rd]) => ({id, name, kind, x, s, h, rd, built: null}));
    const shop = D.shop, shopWeek = W.GamePlaces && shop.hours ? W.GamePlaces.hours(shop.hours) : null;
    const spotTex = signTex(['🎣 FISKE', 'fishing spot'], '#1b5e20', 256, 96), shopTex = signTex([shop.name, '🎣 fiskestenger · rods'], '#1b3a5e', 512, 128);
    function buildSign(x, s, h, tex, w, ht) {const g = new T.Group(), y = ground(x, s);root.add(g);rod3(g, steelMat, [x, y - .2, s], [x, y + 1.6 + ht, s], .04);const m = signMesh(g, tex, w, ht, x, y + 1.6 + ht / 2, s, h);m.material.map = tex;return g;}
    const shopSign = {built: null};

    // ---------------- HUD ----------------
    const css = 'position:fixed;left:50%;transform:translateX(-50%);z-index:30;font:600 15px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;';
    const hud = doc ? Object.assign(doc.createElement('div'), {id: 'waterHud'}) : null, board = doc ? Object.assign(doc.createElement('div'), {id: 'waterBoard'}) : null;
    if (hud) {hud.style.cssText = css + 'top:14px;text-align:center;background:rgba(6,30,45,.66);border-radius:10px;padding:8px 16px;min-width:320px;max-width:min(720px,94vw);';hud.hidden = true;doc.body.appendChild(hud);}
    if (board) {board.style.cssText = css + 'top:12%;width:min(520px,92vw);background:rgba(5,22,36,.92);border:2px solid #2fb4cf;border-radius:12px;padding:14px 20px;text-align:center;';board.hidden = true;doc.body.appendChild(board);}
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);
    let boardT = 0;const showBoard = (html, t = 6) => {if (!board) return;board.innerHTML = html;board.hidden = false;boardT = t;};

    // splashes: one small point cloud
    const NP = 90, spPos = new Float32Array(NP * 3).fill(-1e4), spVel = new Float32Array(NP * 3), spLife = new Float32Array(NP);let spNext = 0;
    const spGeo = new T.BufferGeometry();spGeo.setAttribute('position', new T.BufferAttribute(spPos, 3));
    const spray = new T.Points(spGeo, new T.PointsMaterial({color: 0xeaf8ff, size: .12, transparent: true, opacity: .85, depthWrite: false}));spray.frustumCulled = false;spray.name = 'Water splash';spray.userData.noSnow = true;root.add(spray);
    function splash(x, y, s, n = 30, up = 3) {for (let k = 0; k < n; k++) {const i = spNext++ % NP, a = Math.random() * TAU, v = .5 + Math.random() * 1.6;spPos.set([x, y + .05, s], i * 3);spVel.set([Math.cos(a) * v, up * (.5 + Math.random() * .7), Math.sin(a) * v], i * 3);spLife[i] = .5 + Math.random() * .6;}}
    function sprayTick(dt) {let any = false;for (let i = 0; i < NP; i++) {if (spLife[i] <= 0) continue;any = true;spLife[i] -= dt;if (spLife[i] <= 0) {spPos[i * 3 + 1] = -1e4;continue;}spVel[i * 3 + 1] -= 9.81 * dt;for (let a = 0; a < 3; a++) spPos[i * 3 + a] += spVel[i * 3 + a] * dt;}if (any) spGeo.attributes.position.needsUpdate = true;}

    // ---------------- The figure: swimming, diving, the slide, fishing (your own and the others') ----------------
    const fishTex = {};
    function fishMat(id) {
      if (fishTex[id]) return fishTex[id];
      const col = {orret: ['#5d5a3a', '#c9b37a', '#f3ead2', '#7a1f1f'], laks: ['#4c5c6c', '#b9c4cc', '#f4f6f8', '#222'], sjoorret: ['#55626a', '#c3cbd0', '#f2f2ee', '#222'], torsk: ['#6b5a3a', '#b8a57a', '#efe8d8', '#4a3a22'], makrell: ['#1d5a6e', '#8fc4c8', '#f4f8f6', '#0b2530'], abbor: ['#4c6a2a', '#a9b45a', '#e9e2c0', '#1f2a10'], gjedde: ['#3f5a2c', '#8a9a4a', '#ece6c6', '#d8d090']}[id] || ['#556', '#99a', '#eee', '#222'];
      const t = canvasTex(128, 64, (g, w, h) => {const gr = g.createLinearGradient(0, 0, 0, h);gr.addColorStop(0, col[0]);gr.addColorStop(.5, col[1]);gr.addColorStop(1, col[2]);g.fillStyle = gr;g.fillRect(0, 0, w, h);
        g.fillStyle = col[3];for (let i = 0; i < (id === 'makrell' ? 0 : 26); i++) {g.beginPath();g.arc(Math.random() * w, Math.random() * h * .55, 1.5 + Math.random() * 2.2, 0, TAU);g.fill();}
        if (id === 'makrell') {g.strokeStyle = col[3];g.lineWidth = 3;for (let x = 0; x < w; x += 12) {g.beginPath();g.moveTo(x, 0);g.quadraticCurveTo(x + 6, h * .2, x, h * .4);g.stroke();}}
        if (id === 'abbor') {g.fillStyle = 'rgba(20,30,10,.55)';for (let x = 10; x < w; x += 22) g.fillRect(x, 0, 8, h * .6);}});
      return (fishTex[id] = new T.MeshStandardMaterial({map: t, roughness: .35, metalness: .2}));
    }
    function fishMesh(f) {
      const g = new T.Group(), L = .22 + .24 * Math.cbrt(f.kg), body = new T.Mesh(new T.SphereGeometry(.5, 14, 8), fishMat(f.id));body.scale.set(.2 * L, .34 * L, L);g.add(body);
      const tail = new T.Mesh(new T.ConeGeometry(.17 * L, .3 * L, 4), fishMat(f.id));tail.rotation.x = -Math.PI / 2;tail.scale.set(.25, 1, 1);tail.position.z = .6 * L;g.add(tail);
      const eye = new T.Mesh(new T.SphereGeometry(.018 * Math.max(1, L * 2), 6, 4), darkMat);eye.position.set(.06 * L, .05 * L, -.36 * L);g.add(eye);const eye2 = eye.clone();eye2.position.x *= -1;g.add(eye2);
      return g;
    }
    const rodMat = mk({color: 0x1b1b1b, roughness: .4}), reelMat = mk({color: 0xc0c4c8, roughness: .3, metalness: .7});shared.add(rodMat);shared.add(reelMat);
    function gear(av) {
      const J = av.joints, parts = [];
      // the rod in the right hand: three pieces that bend, a reel; the line and the float are drawn apart (world)
      const rod = new T.Group();rod.position.set(0, -.27, -.02);rod.rotation.x = -1.2;J.R.el.add(rod);parts.push([J.R.el, rod]);
      const segs = [];let parent = rod;for (let i = 0; i < 3; i++) {const sg = new T.Group();sg.position.y = i ? .8 : -.25;const m = new T.Mesh(new T.CylinderGeometry(.006 + (2 - i) * .004, .01 + (2 - i) * .004, .8, 5), rodMat);m.position.y = .4;sg.add(m);parent.add(sg);segs.push(sg);parent = sg;}
      const tip = new T.Object3D();tip.position.y = .8;parent.add(tip);const reel = new T.Mesh(new T.CylinderGeometry(.035, .035, .04, 10), reelMat);reel.rotation.z = Math.PI / 2;reel.position.set(.04, .05, 0);rod.add(reel);rod.visible = false;
      const held = new T.Group();held.position.set(0, -.3, -.05);J.L.el.add(held);parts.push([J.L.el, held]);let heldId = '';
      const set = (ob, x = 0, y = 0, z = 0) => ob.rotation.set(x, y, z);
      function pose(p, dt = 0) {
        rod.visible = p.kind === 'fish';
        if (p.fish && heldId !== p.fish.id + p.fish.kg) {while (held.children.length) {const c = held.children.pop();dispose(c);}const fm = fishMesh(p.fish);fm.rotation.set(Math.PI / 2, 0, Math.PI / 2);held.add(fm);heldId = p.fish.id + p.fish.kg;}
        held.visible = !!p.fish;
        if (p.kind === 'swim') {
          av.pose({stance: 'stand', speed: 0, dt: 0});const ph = p.phase * TAU, c = p.crawl;
          J.hips.position.y = 1.05;set(J.torso, -.05);set(J.neck, -.75);
          for (const [leg, k] of [[J.legs.L, 0], [J.legs.R, Math.PI]]) {if (c) {set(leg.hip, .15 * Math.sin(ph * 3 + k));set(leg.kn, -.2);} else {const b = Math.max(0, Math.sin(ph));set(leg.hip, .6 * b, 0, (k ? 1 : -1) * .35 * b);set(leg.kn, -1.6 * b);}}
          if (c) {set(J.L.sh, ph % TAU, 0, .15);set(J.R.sh, (ph + Math.PI) % TAU, 0, -.15);set(J.L.el, .2);set(J.R.el, .2);}
          else {const a = Math.sin(ph);set(J.L.sh, 2.7 - .9 * Math.max(0, a), 0, .3 + .9 * Math.max(0, a));set(J.R.sh, 2.7 - .9 * Math.max(0, a), 0, -.3 - .9 * Math.max(0, a));set(J.L.el, .3 + .6 * Math.max(0, -a));set(J.R.el, .3 + .6 * Math.max(0, -a));}
          const yaw = av.group.rotation.y;av.group.rotation.set(-1.25, yaw, 0, 'YXZ');return;
        }
        if (p.kind === 'dive') {
          av.pose({stance: 'stand', speed: 0, dt: 0});
          if (p.tuck) {J.hips.position.y = .75;set(J.torso, -.5);set(J.neck, .3);for (const leg of [J.legs.L, J.legs.R]) {set(leg.hip, 2.3);set(leg.kn, -2.4);}set(J.L.sh, 1.4, 0, .2);set(J.R.sh, 1.4, 0, -.2);set(J.L.el, 1.2);set(J.R.el, 1.2);}
          else {J.hips.position.y = 1.05;set(J.torso, 0);set(J.neck, 0);for (const leg of [J.legs.L, J.legs.R]) {set(leg.hip, .05);set(leg.kn, -.05);}set(J.L.sh, 3.05, 0, .12);set(J.R.sh, 3.05, 0, -.12);set(J.L.el, 0);set(J.R.el, 0);}
          const yaw = av.group.rotation.y;av.group.rotation.set(-p.th, yaw, 0, 'YXZ');return;
        }
        if (p.kind === 'slide') {
          av.pose({stance: 'stand', speed: 0, dt: 0});J.hips.position.y = 1.0;set(J.torso, .2);set(J.neck, -.9);for (const leg of [J.legs.L, J.legs.R]) {set(leg.hip, .1);set(leg.kn, -.05);}
          set(J.L.sh, .6, 0, .9);set(J.R.sh, .6, 0, -.9);set(J.L.el, .8);set(J.R.el, .8);const yaw = av.group.rotation.y;av.group.rotation.set(1.3, yaw, 0, 'YXZ');return;
        }
        if (p.kind === 'board') {av.pose({stance: 'stand', speed: p.run ? 3.5 : 0, dt});const yaw = av.group.rotation.y;av.group.rotation.set(0, yaw, 0, 'YXZ');if (!p.run) {set(J.L.sh, .1, 0, .15);set(J.R.sh, .1, 0, -.15);}return;}
        if (p.kind === 'grill') {av.pose({stance: 'crouch', speed: 0, dt: 0});set(J.R.sh, 1.1, 0, -.1);set(J.R.el, .9);return;}
        if (p.kind === 'fish') {
          av.pose({stance: 'stand', speed: 0, dt: 0});const yaw = av.group.rotation.y;av.group.rotation.set(0, yaw, 0, 'YXZ');
          const st = p.state | 0, wind = p.wind || 0, bend = clamp(p.bend || 0, 0, 1);
          set(J.R.sh, st === 0 ? .7 + wind * 2.2 : .85 + bend * .25, 0, -.25);set(J.R.el, .5);set(J.L.sh, st === 2 ? 1.0 : .6, 0, .35);set(J.L.el, 1.2);
          rod.rotation.x = st === 0 ? -1.15 - wind * .6 : -.95;segs[1].rotation.x = .25 * bend;segs[2].rotation.x = .55 * bend;
          if (p.fish) {set(J.L.sh, 1.2, 0, .15);set(J.L.el, .4);}
        }
      }
      function dispose2() {for (const [par, ob] of parts) {par.remove(ob);dispose(ob);}}
      return {pose, dispose: dispose2, tip};
    }

    // ---------------- What you are doing ----------------
    let ride = null;// {kind, B body, K swimmer, …}
    let lookYaw = 0, lookPitch = 0, camInit = false, cam1 = false;
    const camPos = new T.Vector3(), tmp = new T.Vector3();
    let ownAvRef = null, ownGear = null;
    const line = new T.Line(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(16 * 3), 3)), new T.LineBasicMaterial({color: 0xeeeeee, transparent: true, opacity: .8}));
    line.frustumCulled = false;line.visible = false;line.name = 'Fishing line';
    const bobber = new T.Mesh(new T.SphereGeometry(.05, 10, 6), new T.MeshStandardMaterial({color: 0xff3d00, roughness: .4}));bobber.visible = false;bobber.name = 'Fishing float';
    (o.scene || root.parent || root).add(line);(o.scene || root.parent || root).add(bobber);

    function start(r) {if (board) board.hidden = true;ride = r;camInit = false;lookYaw = lookPitch = 0;if (hud) hud.hidden = false;if (o.onStart) o.onStart();}
    function startSwim(B, x, s, yaw, msg) {
      const e = B.edge(x, s);if (e.d < .8) {x += e.nx * (.8 - e.d);s += e.ns * (.8 - e.d);}
      const temp = F.waterTemp(B.kind, season(), month()), limit = F.cold(temp, o.stamina ? o.stamina() : 0);
      const r = {kind: 'swim', B, K: new F.Swimmer({x, s, yaw}), temp, limit, inT: 0, msg: msg || '', msgT: msg ? 3 : 0, help: 6, dist: 0, iceDone: false};
      if (ride && ride.kind !== 'swim') {ride = r;camInit = false;} else start(r);
      audio.sfx('splash', {gain: .6});const w = B.y;splash(x, w, s, 18, 2);
      if (limit < Infinity) {r.msg = temp <= 6 ? `Ice cold! ${temp} °C – an ice bath: you can stay ${limit} s` : `Cold water: ${temp} °C`;r.msgT = 4;}
    }
    function swimTick(dt, input) {
      const R = ride, K = R.K, B = R.B, p = input.pressed, mv = input.move || {x: 0, y: 0};
      const inp = {fwd: -mv.y, turn: mv.x, sprint: !!(input.held && input.held.l3) || input.r2 > .5, stamina: o.stamina ? o.stamina() : 0};
      const x0 = K.x, s0 = K.s, evs = K.step(dt, inp, B.edge);R.dist += Math.hypot(K.x - x0, K.s - s0);
      if (R.dist > 25) {save.swim.m = Math.round(save.swim.m + R.dist);R.dist = 0;persist();}
      for (const e of evs) if (e.type === 'stroke') audio.sfx('paddle', {gain: e.crawl ? .35 : .22});
      R.inT += dt;
      if (R.limit < Infinity) {
        if (R.temp <= 6 && R.inT >= 10 && !R.iceDone) {R.iceDone = true;save.swim.ice++;persist();markAll();R.msg = 'Ice bath done! 10 seconds in ice-cold water';R.msgT = 3;audio.sfx('ding');}
        if (R.inT >= R.limit) {notice(`Too cold (${R.temp} °C): you climb out, shivering. Brrr!`, 4);return climbOut(true);}
      }
      const e = B.edge(K.x, K.s), nearJ = B.id === 'lake' ? jettyNear(K.x, K.s) : null, canOut = e.d < 1.4 || nearJ;
      if (p.has('circle')) {if (canOut) return climbOut(false);R.msg = 'Swim to the edge to climb out';R.msgT = 2;}
      if (p.has('square') && tyTower && B.id === 'td' && Math.hypot(K.x - tyTower.foot[0], K.s - tyTower.foot[1]) < 9) return climbOut(false);
      R.msgT = Math.max(0, R.msgT - dt);R.help = Math.max(0, R.help - dt);
      const left = R.limit < Infinity ? Math.max(0, R.limit - R.inT) : null;
      hudText(`${esc(B.name)} · ${R.temp} °C${left !== null ? ` · <span style="color:${left < 8 ? '#ef5350' : '#ffd54f'}">${Math.ceil(left)} s left in the cold</span>` : ''}${K.crawl ? ' · crawl' : ''}${K.tired ? ' · out of breath' : ''}`,
        R.help > 0 ? 'left stick swim (↑ forward, ←→ turn) · hold L3 or R2: crawl (fast, tiring) · ○ by the edge: climb out · R3 camera' : canOut ? '○ climb out' : '', R);
      const y = B.y;return {x: K.x, s: K.s, y, yaw: K.yaw, cam: {back: 3.4, up: 1.4, look: .2}};
    }
    function jettyNear(x, s) {if (!sites.lake.built) return null;for (const P of jetties) {const q = nearestOn(P, x, s);if (q.d < 1.3 || inRing(P, x, s)) return {P, q};}return null;}
    function climbOut(cold) {
      const R = ride, K = R.K, B = R.B, e = B.edge(K.x, K.s), j = B.id === 'lake' ? jettyNear(K.x, K.s) : null;
      if (B.out) {const at = B.out(K.x, K.s, K.yaw, e);if (at) {audio.sfx('splash', {gain: .35});return finish({x: at.x, s: at.s, y: at.y, yaw: worldYaw(at.x, at.s, at.h)});}}// a body from another module (the fjord: game-harbour.js) says where you climb out
      let x, s, y;
      if (j) {const [cx, cs] = centreOf(j.P), d = norm(cx - j.q.x, cs - j.q.s);x = j.q.x + d[0] * .7;s = j.q.s + d[1] * .7;y = sites.lake.built.deckY;}
      else {x = e.px - e.nx * 1.0;s = e.ps - e.ns * 1.0;y = B.site === 'toyen' ? hallFloorY() : Math.max(ground(x, s), B.site === 'frogner' ? B.y + .12 : -Infinity);}
      if (cold) audio.sfx('splash', {gain: .3});else audio.sfx('splash', {gain: .4});
      const yaw = worldYaw(x, s, K.yaw + Math.PI);return finish({x, s, y: y + .03, yaw});
    }
    function finish(at) {end();if (!at) return {done: true, at: null};const w = toW(at.x, at.s);return {done: true, at: {x: w.x, z: w.z, y: at.y, yaw: at.yaw}};}

    // Diving: up the tower, a height, the run-up, the turns, the entry, the judges.
    const towers = () => [frTowerInfo && sites.frogner.built && frStatus.open ? {T: frTowerInfo, name: 'Frognerbadet'} : null, tyTower && sites.toyen.built ? {T: tyTower, name: 'Tøyenbadet'} : null].filter(Boolean);
    function startBoard(TW, name, hi = null) {
      const n = TW.boards.length, i = hi ?? TW.boards.reduce((b, x, k) => x.h === 3 ? k : b, 0);
      const r = {kind: 'board', TW, name, i: clamp(i, 0, n - 1), stage: 'pick', dive: null, msg: '', msgT: 0};
      if (ride) {ride = r;camInit = false;} else start(r);
    }
    function boardTick(dt, input) {
      const R = ride, TW = R.TW, b = TW.boards[R.i], p = input.pressed, B = TW.body;
      if (R.stage === 'pick') {
        if (p.has('left') || p.has('l1') || (input.move.x < -.6 && !R.stick)) R.i = (R.i + TW.boards.length - 1) % TW.boards.length;
        if (p.has('right') || p.has('r1') || (input.move.x > .6 && !R.stick)) R.i = (R.i + 1) % TW.boards.length;R.stick = Math.abs(input.move.x) > .6;
        if (p.has('circle')) {const [fx, fs] = TW.foot;return finish({x: fx, s: fs, y: B.site === 'toyen' ? hallFloorY() : ground(fx, fs), yaw: worldYaw(fx, fs, TW.heading)});}
        if (p.has('cross')) {R.stage = 'stand';R.dive = new F.Dive(b.h, {springboard: b.spring});camInit = false;audio.sfx('click');}
        const bb = TW.boards[R.i];hudText(`${esc(R.name)} · dive tower`, `←→ choose: ${TW.boards.map((x, k) => k === R.i ? `<b style="color:#ffd54f">[${x.h} m${x.spring ? ' springboard' : ''}]</b>` : `${x.h} m`).join(' · ')} · ✕ climb up · ○ step away${save.dive.best[bb.h] ? ` · your best from ${bb.h} m: ${save.dive.best[bb.h]} points` : ''}`, R);
        const [fx, fs] = TW.foot, y = B.site === 'toyen' ? hallFloorY() : ground(fx, fs);return {x: fx, s: fs, y, yaw: TW.heading, pose: {kind: 'board'}, cam: {side: 9, at: [TW.x, TW.s, B.y + bb.h * .6], fov: 60}};
      }
      const d = R.dive, hold = input.r2 > .5 || !!(input.held && input.held.cross), go = p.has('cross');
      if (d.phase === 'stand' && p.has('circle')) {R.stage = 'pick';camInit = false;return boardTick(0, {pressed: new Set(), move: {x: 0, y: 0}});}
      const evs = d.step(dt, {go, hold});
      for (const e of evs) {if (e.type === 'jump') audio.sfx(b.spring ? 'boardPop' : 'jump', {gain: .6});if (e.type === 'enter') return entered(e.result);}
      const dx = TW.d[0], ds = TW.d[1];let x, s, y = B.y + b.h, th = 0;
      if (d.phase === 'stand' || d.phase === 'run') {const f = Math.min(1, d.run) * (b.len - .4);x = b.back[0] + dx * (f + .2);s = b.back[1] + ds * (f + .2);}
      else {x = b.tip[0] + dx * d.f;s = b.tip[1] + ds * d.f;y = B.y + d.y;th = d.th;}
      const bar = d.phase === 'run' ? runBar(d.run) : '';
      hudText(`${b.h} m${b.spring ? ' springboard' : ' platform'} · ${esc(R.name)}`, d.phase === 'stand' ? '✕ start the run-up · ○ back' : d.phase === 'run' ? `${bar} ✕ jump in the green` : `hold R2 (or ✕) to tuck and turn fast · let go to open up: enter straight! · ${d.somersaults} turns`, R);
      return {x, s, y, yaw: TW.heading, pose: d.phase === 'air' ? {kind: 'dive', th, tuck: d.tuck} : {kind: 'board', run: d.phase === 'run'}, cam: {side: Math.max(7, b.h * 1.25), at: [b.tip[0], b.tip[1], B.y + b.h * .55], fov: 60}, th};
    }
    const runBar = r => {const n = 20, k = Math.round(clamp(r, 0, 1) * n), [g0, g1] = F.DIVE.green;let t = '';for (let i = 0; i < n; i++) {const u = i / n;t += `<span style="color:${i === k ? '#fff' : u >= g0 && u <= g1 ? '#43a047' : '#555'}">${i === k ? '▲' : '▮'}</span>`;}return t;};
    function entered(res) {
      const R = ride, TW = R.TW, b = TW.boards[R.i], d = R.dive, B = TW.body, x = b.tip[0] + TW.d[0] * d.f, s = b.tip[1] + TW.d[1] * d.f;
      splash(x, B.y, s, res.flop ? 60 : res.err < 8 ? 10 : 35, res.flop ? 4 : 2.5);audio.sfx('splash', {gain: res.flop ? 1 : res.err < 8 ? .35 : .7});if (res.flop) audio.sfx('thud', {gain: .5});
      const key = String(b.h), was = save.dive.best[key] || 0, isBest = res.points > was;save.dive.n++;if (isBest) save.dive.best[key] = res.points;persist();markAll();
      if (isBest && res.points >= 10 && o.earn) o.earn(Math.round(res.points / 2), `A new best dive from ${b.h} m: ${res.points} points`);
      audio.sfx(res.points >= 50 ? 'cheer' : 'crowd', {gain: .5});
      const sc = res.scores.map(v => res.kept.includes(v) ? `<b>${v.toFixed(1)}</b>` : `<s style="opacity:.5">${v.toFixed(1)}</s>`);
      // the dropped scores: the lowest and the highest (strike the first of each)
      const sorted = res.scores.map((v, i) => [v, i]).sort((a, c) => a[0] - c[0]), drop = new Set([sorted[0][1], sorted[4][1]]);
      showBoard(`<div style="font-size:13px;opacity:.8">${esc(R.name).toUpperCase()} · ${b.h} M${b.spring ? ' SPRINGBOARD' : ''}</div><div style="font-size:24px;font-weight:800;color:${res.flop ? '#ef5350' : '#69f0ae'}">${res.label}</div>
        <div style="margin:6px 0">Judges: ${res.scores.map((v, i) => drop.has(i) ? `<s style="opacity:.5">${v.toFixed(1)}</s>` : `<b>${v.toFixed(1)}</b>`).join(' · ')}</div>
        <div>${res.turns} turn${res.turns === 1 ? '' : 's'} · ${res.headFirst ? 'head first' : 'feet first'} · ${res.err}° off straight · difficulty ${res.dd}</div>
        <div style="font-size:34px;font-weight:800">${res.points} points ${isBest ? '<span style="color:#ffd54f;font-size:16px">your best!</span>' : ''}</div><div style="font-size:13px;opacity:.85">swim to the tower and □ to dive again · ○ by the edge climbs out</div>`, 7);
      void sc;startSwim(B, x, s, TW.heading + Math.PI, '');ride.fromDive = true;return null;
    }

    // The slide (Tøyenbadet): from the top, down the flume, splash.
    function startSlide() {const S = new F.Slide(tySlide.P);start({kind: 'slide', S, msg: '', msgT: 0});cam1 = false;audio.sfx('click');}
    function slideTick(dt, input) {
      const R = ride, S = R.S;if (input.pressed.has('r3') || input.pressed.has('view')) {cam1 = !cam1;camInit = false;}
      const evs = S.step(dt), q = S.at(S.d), h = Math.atan2(q.dx, -q.ds);
      if (evs.length) {save.slides++;persist();markAll();const B = tyBodies[2];splash(q.x, B.y, q.s, 40, 3);audio.sfx('splash', {gain: .9});notice(`Splash! ${S.L.toFixed(0)} m of slide, top speed ${(S.top * 3.6).toFixed(0)} km/h`, 3);startSwim(B, q.x, q.s + 1.2, h, '');return null;}
      if (Math.random() < dt * 4) audio.sfx('swish', {gain: .15 + S.v * .03});
      hudText(`The water slide · ${(S.v * 3.6).toFixed(0)} km/h`, 'R3 camera', R);
      return {x: q.x, s: q.s, y: q.y, yaw: h, pose: {kind: 'slide'}, cam: cam1 ? {first: true} : {back: 2.6, up: 1.1, look: 0}};
    }

    // Fishing: cast (hold R2, let go), wait, strike (✕) on the bite, not on a nibble, reel (hold R2, let go when it pulls).
    const RV = W.GameKayak && W.AKERSELVA ? W.GameKayak.river(W.AKERSELVA) : null, G0 = W.SURROUNDINGS ? W.SURROUNDINGS.ground : world.ground || 0;
    const seaY = () => (world.ground ?? G0) + (W.WEST ? W.WEST.seaRel : -84.85) + .25;
    function waterAt(kind, x, s) {
      if (kind === 'r' && RV) {const q = RV.locate(x, s), c = q.c, n = clamp(q.n, -Math.max(1, (c.wl || 6) - 1.2), Math.max(1, (c.wr || 6) - 1.2));return {x: c.x + -c.ds * n, s: c.s + c.dx * n, y: G0 + RV.level(q.t) + .02};}
      if (kind === 'l') return {x, s, y: lake.y ?? ground(x, s)};
      return {x, s, y: seaY()};
    }
    const hasRod = () => !!(o.hasBag && o.hasBag('stang'));
    function startFish(S) {
      const hour = new Date().getHours(), Fi = new F.Fishing({kind: S.kind, month: month(), hour, maxCast: S.kind === 'r' ? clamp(S.rd + 6, 10, 24) : F.ROD.maxCast});
      start({kind: 'fish', S, Fi, aim: 0, bob: null, msg: '', msgT: 0, help: 8, caughtShown: null, wobble: 0});
      if (o.markBadge) void 0;audio.sfx('click');
    }
    function fishTick(dt, input) {
      const R = ride, S = R.S, Fi = R.Fi, p = input.pressed, hold = input.r2 > .5, strike = p.has('cross');
      if (p.has('circle') && (Fi.state === 'ready' || Fi.state === 'wait' || Fi.state === 'caught' || Fi.state === 'lost')) return finish({x: S.x, s: S.s, y: ground(S.x, S.s) + .02, yaw: worldYaw(S.x, S.s, S.h)});
      if (Fi.state === 'ready' || Fi.state === 'charge') R.aim = clamp(R.aim + input.move.x * dt * .8, -.55, .55);
      const was = Fi.state, evs = Fi.step(dt, {hold, strike});
      const h = S.h + R.aim, rx = S.x + Math.sin(h) * .4, rs = S.s - Math.cos(h) * .4;
      for (const e of evs) {
        if (e.type === 'cast') {audio.sfx('swish', {gain: .6});const tx = S.x + Math.sin(h) * e.dist, ts = S.s - Math.cos(h) * e.dist, w = waterAt(S.kind, tx, ts);R.bob = {x0: rx, s0: rs, y0: ground(S.x, S.s) + 2.6, x: w.x, s: w.s, y: w.y, t: 0, T: .45 + e.dist / 40};}
        else if (e.type === 'land') {audio.sfx('splash', {gain: .12});if (R.bob) splash(R.bob.x, R.bob.y, R.bob.s, 6, 1);}
        else if (e.type === 'nibble') audio.sfx('pluck', {gain: .25});
        else if (e.type === 'bite') {audio.sfx('pluck', {gain: .7});R.msg = 'A bite! ✕ strike now!';R.msgT = 1;}
        else if (e.type === 'hooked') {audio.sfx('scrape', {gain: .5});R.msg = 'Hooked! Hold R2 to reel · let go when the fish pulls';R.msgT = 3;}
        else if (e.type === 'early' || e.type === 'missed') {R.msg = Fi.why;R.msgT = 2.5;R.bob = null;}
        else if (e.type === 'snap' || e.type === 'away') {R.msg = Fi.why;R.msgT = 3;R.bob = null;audio.sfx('smash', {gain: .3});}
        else if (e.type === 'caught') caught(e.fish);
        else if (e.type === 'in') {R.bob = null;R.msg = 'Line in';R.msgT = 1;}
      }
      if (was === 'reel' && Fi.state === 'reel' && hold && Math.random() < dt * 8) audio.sfx('click', {gain: .12});
      if ((Fi.state === 'ready' || Fi.state === 'charge') && R.bob && !R.caughtShown) R.bob = null;
      if (Fi.state === 'ready' && R.caughtShown) R.caughtShown = null;
      // the float: flying, bobbing, dipping, pulled under, coming in with the fish
      if (R.bob) {
        const b = R.bob;b.t += dt;
        if (Fi.state === 'reel') {const L = Math.max(.6, Fi.line), d0 = Math.hypot(b.x - rx, b.s - rs) || 1, k = Math.min(1, L / d0);R.wobble += dt * (Fi.surging ? 9 : 3);const side = Math.sin(R.wobble) * (Fi.surging ? .9 : .3);b.x = rx + (b.x - rx) * k + Math.cos(h) * side * dt;b.s = rs + (b.s - rs) * k + Math.sin(h) * side * dt;}
      }
      R.msgT = Math.max(0, R.msgT - dt);R.help = Math.max(0, R.help - dt);
      const ten = Fi.tension || 0, bar = Fi.state === 'reel' ? `<div style="margin-top:4px;height:10px;width:240px;margin-left:auto;margin-right:auto;background:#333;border-radius:5px;overflow:hidden"><div style="height:100%;width:${Math.round(clamp(ten, 0, 1) * 100)}%;background:${ten > .8 ? '#ef5350' : ten > .55 ? '#ffb300' : '#43a047'}"></div></div><div style="font-size:12px">line tension · ${Fi.line.toFixed(1)} m out${Fi.surging ? ' · <b style="color:#ef5350">it pulls – let go!</b>' : ''}</div>` : '';
      const what = {ready: 'hold R2 to wind up, let go to cast · ←→ aim · ○ stop fishing', charge: `power ${'▮'.repeat(Math.round(Fi.power * 10))}${'▯'.repeat(10 - Math.round(Fi.power * 10))} · let go of R2 to cast`, fly: '', wait: 'wait for a bite: watch the float · a little dip is only a nibble · ✕ strike when it goes under · hold R2 to reel in', nibble: 'a nibble… wait…', bite: '✕ STRIKE!', reel: 'hold R2 to reel in · let go when the fish pulls (red) or the line snaps', caught: '', lost: ''}[Fi.state];
      hudText(`🎣 ${esc(S.name)} · ${{r: 'river', f: 'the fjord', l: 'lake'}[S.kind]}`, `${what || ''}${bar}`, R);
      const y = ground(S.x, S.s);return {x: S.x, s: S.s, y, yaw: h, pose: {kind: 'fish', state: Fi.state === 'ready' || Fi.state === 'charge' ? 0 : Fi.state === 'reel' ? 2 : 1, wind: Fi.state === 'charge' ? Fi.power : 0, bend: Fi.state === 'reel' ? ten : Fi.state === 'bite' ? .4 : .05, fish: R.caughtShown}, cam: {back: 3.2, up: 1.9, look: .4, yawOff: -.35}};
    }
    function caught(f) {
      const R = ride, FI = F.FISH_BY[f.id], r = F.logFish(save, f);persist();markAll();R.caughtShown = f;R.bob = null;audio.sfx('ding');splash(R.S.x + Math.sin(R.S.h) * 1.5, waterAt(R.S.kind, R.S.x, R.S.s).y, R.S.s - Math.cos(R.S.h) * 1.5, 10, 1.5);
      if (r.isNew && o.earn) o.earn(30, `A new kind in your fish log: ${FI.en}`);
      const n = F.FISH.filter(x => save.fish.log[x.id]?.n).length;
      showBoard(`<div style="font-size:13px;opacity:.8">CAUGHT · ${esc(R.S.name).toUpperCase()}</div><div style="font-size:28px;font-weight:800">${FI.en} <span style="opacity:.75;font-size:18px">(${FI.no})</span></div><div style="font-size:24px">${f.kg.toFixed(2)} kg ${r.isNew ? '<span style="color:#69f0ae;font-size:15px">new kind!</span>' : r.biggest ? '<span style="color:#ffd54f;font-size:15px">your biggest!</span>' : ''}</div><div style="font-size:13px;opacity:.85">Fish log: ${n} of ${F.FISH.length} kinds · ${save.fish.n} fish · you let it go again</div>`, 5);
    }

    // The grill places: a disposable grill (lit, white coals, burns out), sausages you turn; friends can stand round it.
    const GR = (LK.grills || []).map(([x, s, h], i) => ({i, x, s, h, mesh: null}));
    let mine = null;// your grill: {spot, litAt, sz [Sausage], guest}
    function grillsAt(i) {// every lit grill at a place: yours and the others' (st.gr)
      const out = [];if (mine && mine.spot === i) out.push({litAt: mine.litAt, sz: mine.sz.map(z => Math.max(...z.side)), me: true});
      for (const r of (o.lobby ? o.lobby() : [])) {const g = r.st && F.readGrill(r.st.gr);if (g && g.spot === i) out.push({litAt: g.litAt, sz: g.sausages, me: false});}
      return out;
    }
    const heatOf = litAt => F.grillHeat(nowS() - litAt);
    const lit = i => {const l = grillsAt(i).filter(g => nowS() - g.litAt < F.GRILL.LIFE);return l.length ? l.reduce((a, b) => (a.litAt < b.litAt ? a : b)) : null;};
    const trayMat = mk({color: 0xc9ccd0, roughness: .3, metalness: .8}), coalMat = mk({color: 0x2a2a2a, roughness: .9, emissive: 0xff5a14, emissiveIntensity: 0});shared.add(trayMat);
    const szGeo = new T.CapsuleGeometry(.017, .11, 3, 8);szGeo.rotateZ(Math.PI / 2);
    function grillMesh(G) {
      const g = new T.Group(), y = ground(G.x, G.s) + .6 + .1;g.position.set(G.x, y, G.s);g.rotation.y = -G.h;root.add(g);
      box(g, trayMat, .32, .05, .25, 0, 0, 0);const coals = new T.Mesh(new T.BoxGeometry(.29, .012, .22), coalMat.clone());coals.position.y = .045;g.add(coals);
      for (let k = -5; k <= 5; k++) {const w = new T.Mesh(new T.BoxGeometry(.005, .005, .25), steelMat);w.position.set(k * .028, .065, 0);g.add(w);}
      const sz = [];for (let k = 0; k < 12; k++) {const m = new T.Mesh(szGeo, new T.MeshStandardMaterial({color: 0xd88a7a, roughness: .5}));m.position.set(-.12 + (k % 4) * .08, .085, -.08 + Math.floor(k / 4) * .08);m.visible = false;g.add(m);sz.push(m);}
      const sp = new Float32Array(24 * 3), sv = new Float32Array(24);for (let k = 0; k < 24; k++) {sp[k * 3 + 1] = Math.random() * 1.6;sv[k] = .25 + Math.random() * .3;}
      const sg = new T.BufferGeometry();sg.setAttribute('position', new T.BufferAttribute(sp, 3));const smoke = new T.Points(sg, new T.PointsMaterial({color: 0xd9d9d9, size: .22, transparent: true, opacity: .35, depthWrite: false}));smoke.frustumCulled = false;g.add(smoke);
      return {g, coals, sz, smoke, sp, sv};
    }
    const szColour = (c, d) => {const raw = [.85, .54, .48], done = [.55, .29, .15], burnt = [.13, .09, .07];const k = clamp(d, 0, 2), a = k < 1 ? raw : done, b = k < 1 ? done : burnt, u = k < 1 ? k : k - 1;c.setRGB(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);};
    function grillsTick(dt, l) {
      if (mine) {const heat = heatOf(mine.litAt);for (const z of mine.sz) z.step(dt, heat);if (nowS() - mine.litAt > F.GRILL.LIFE || Math.hypot(l.x - GR[mine.spot].x, l.s - GR[mine.spot].s) > 400) {if (ride && ride.kind === 'grill') {/* it went out under you */}mine = null;}}
      for (const G of GR) {
        const near = Math.hypot(l.x - G.x, l.s - G.s) < 120, L = near ? lit(G.i) : null;
        if (L && !G.mesh) G.mesh = grillMesh(G);else if (!L && G.mesh) {root.remove(G.mesh.g);dispose(G.mesh.g);G.mesh = null;}
        if (!G.mesh) continue;
        const M = G.mesh, heat = heatOf(L.litAt), age = nowS() - L.litAt;M.coals.material.emissiveIntensity = age < F.GRILL.READY ? .3 + .9 * age / F.GRILL.READY : 1.3 * heat + .1;M.coals.material.color.setHex(age < F.GRILL.READY ? 0x2a2a2a : 0x8a8580);
        let k = 0;for (const g of grillsAt(G.i)) for (let j = 0; j < g.sz.length && k < 12; j++, k++) {const m = M.sz[k];m.visible = true;szColour(m.material.color, g.sz[j]);m.material.emissive.setHex(g.me && ride && ride.kind === 'grill' && ride.sel === j ? 0x553311 : 0x000000);m.rotation.x = g.me && mine.sz[j].down ? Math.PI : 0;}
        for (; k < 12; k++) M.sz[k].visible = false;
        for (let q = 0; q < 24; q++) {M.sp[q * 3 + 1] += M.sv[q] * dt;M.sp[q * 3] += Math.sin(q + M.sp[q * 3 + 1] * 2) * .05 * dt;if (M.sp[q * 3 + 1] > 1.8) {M.sp[q * 3 + 1] = .1;M.sp[q * 3] = (Math.random() - .5) * .15;M.sp[q * 3 + 2] = (Math.random() - .5) * .12;}}
        M.smoke.geometry.attributes.position.needsUpdate = true;M.smoke.material.opacity = .12 + .3 * (heat || (age < F.GRILL.READY ? .6 : 0));
      }
    }
    function grillTick(dt, input) {
      const R = ride, G = GR[R.G], p = input.pressed;
      if (!mine || mine.spot !== R.G) {notice('The grill has gone out.', 3);return finish({x: R.x, s: R.s, y: ground(R.x, R.s) + .02, yaw: worldYaw(R.x, R.s, G.h)});}
      const n = mine.sz.length, age = nowS() - mine.litAt;
      if (p.has('circle')) return finish({x: R.x, s: R.s, y: ground(R.x, R.s) + .02, yaw: worldYaw(R.x, R.s, R.yaw)});
      if (n && (p.has('left') || (input.move.x < -.6 && !R.stick))) R.sel = (R.sel + n - 1) % n;
      if (n && (p.has('right') || (input.move.x > .6 && !R.stick))) R.sel = (R.sel + 1) % n;R.stick = Math.abs(input.move.x) > .6;R.sel = clamp(R.sel, 0, Math.max(0, n - 1));
      if (p.has('r2') || (input.r2 > .5 && !R.r2)) {
        if (n >= 4) {R.msg = 'The grill is full (4 sausages)';R.msgT = 2;}
        else if (!(o.hasBag && o.hasBag('polser'))) {R.msg = 'No sausages: Grillpølser are in any grocery shop';R.msgT = 3;}
        else {o.takeBag('polser');for (let k = n; k < 4; k++) mine.sz.push(new F.Sausage());audio.sfx('scrape', {gain: .4});R.msg = 'A pack of sausages on the grill';R.msgT = 2;}
      }
      R.r2 = input.r2 > .5;
      const z = mine.sz[R.sel];
      if (z && p.has('cross')) {z.turn();audio.sfx('scrape', {gain: .25});}
      if (z && p.has('square')) {
        const qy = F.quality(z);mine.sz.splice(R.sel, 1);save.grill.n++;if (qy === 'perfect') save.grill.perfect++;persist();markAll();
        if (o.eat) o.eat(qy === 'burnt' ? 5 : 25);
        R.msg = {perfect: 'Perfect! Brown on both sides. Mmm.', good: 'A good sausage.', raw: 'Hmm, a bit raw inside…', burnt: 'Burnt! Charcoal with mustard.'}[qy];R.msgT = 3;audio.sfx('gulp');
      }
      R.msgT = Math.max(0, R.msgT - dt);
      const state = age < F.GRILL.READY ? `lighting: white coals in ${Math.ceil(F.GRILL.READY - age)} s` : age > F.GRILL.LIFE - 60 ? `burning out (${Math.ceil(F.GRILL.LIFE - age)} s)` : `hot · ${Math.ceil((F.GRILL.LIFE - age) / 60)} min left`;
      const list = mine.sz.map((q, i) => `<span style="${i === R.sel ? 'color:#ffd54f;font-weight:800' : ''}">${i + 1}: ${q.look}${q.down ? ' ↻' : ''}</span>`).join(' · ') || 'no sausages on it';
      hudText(`🔥 Grill place · ${state}`, `${list}<br>R2 put on sausages (a pack: 4) · ←→ choose · ✕ turn · □ take off and eat · ○ step back`, R);
      const y = ground(R.x, R.s);return {x: R.x, s: R.s, y, yaw: R.yaw, pose: {kind: 'grill'}, cam: {back: 1.9, up: 1.6, look: -.6, toward: [G.x, G.s, ground(G.x, G.s) + .7]}};
    }
    function startGrill(G, player) {
      const l = toL(player.x, player.z);let x = l.x, s = l.s;const d = Math.hypot(x - G.x, s - G.s);if (d < .8 || d > 2.5) {const a = Math.atan2(x - G.x, s - G.s);x = G.x + Math.sin(a) * 1.1;s = G.s + Math.cos(a) * 1.1;}
      start({kind: 'grill', G: G.i, x, s, yaw: Math.atan2(G.x - x, -(G.s - s)), sel: 0, msg: '', msgT: 0});
    }

    // ---------------- Prompts on foot ----------------
    function inHall(l, feet) {return sites.toyen.built && l.x > hx0 && l.x < hx1 && l.s > hs0 && l.s < hs1 && Math.abs(feet - hallFloorY()) < 2.5;}
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const l = toL(player.x, player.z);
      // Tøyenbadet's hall: the tower, the slide, the way out
      if (inHall(l, player.feet)) {
        if (tyTower && Math.hypot(l.x - tyTower.foot[0], l.s - tyTower.foot[1]) < 2.6) return {text: '□ Diving boards: 1 m, 3 m (springboards), 5 m', act: () => startBoard(tyTower, 'Tøyenbadet')};
        if (tySlide && Math.hypot(l.x - tySlide.foot[0], l.s - tySlide.foot[1]) < 2.2) return {text: '□ Up the stairs: the water slide', act: () => startSlide()};
        if (Math.hypot(l.x - (hx0 + 1), l.s - 1882) < 2.4) return {text: '□ Out to the reception', act: () => leaveHall()};
        return null;
      }
      // Frognerbadet: the gate, the tower
      if (sites.frogner.built) {
        const [nx, ns, qx, qs] = gateNormal(), dg = Math.hypot(l.x - qx, l.s - qs);
        if (dg < 4) {
          const inside = inRing(frArea, l.x, l.s);
          if (inside) return {text: '□ Out through the gate', act: () => tp(qx - nx * 2.5, qs - ns * 2.5, Math.atan2(-nx, ns))};
          if (!frStatus.open) return {text: `Frognerbadet: closed · ${frStatus.why}`, act: () => notice(`Frognerbadet is an outdoor pool: ${frStatus.why}. Tøyenbadet (indoor) is open all year.`, 5)};
          return {text: '□ Frognerbadet: a ticket, 120 kr', act: () => {if (!(o.pay && o.pay(120))) {notice('Not enough money: a ticket is 120 kr.', 3);audio.sfx('locked');return;}audio.sfx('register');notice('Welcome to Frognerbadet! The 10 m tower is by the round diving pool.', 4);tp(qx + nx * 2.5, qs + ns * 2.5, Math.atan2(nx, -ns));}};
        }
        if (frTowerInfo && frStatus.open && Math.hypot(l.x - frTowerInfo.foot[0], l.s - frTowerInfo.foot[1]) < 3) return {text: '□ The diving tower: 1, 3, 5, 7.5 and 10 m', act: () => startBoard(frTowerInfo, 'Frognerbadet')};
      }
      // Sognsvann's grill places
      for (const G of GR) {
        if (Math.hypot(l.x - G.x, l.s - G.s) > 2.6) continue;
        const L = lit(G.i);
        if (L && nowS() - L.litAt < F.GRILL.LIFE) {
          if (!mine || mine.spot !== G.i) return {text: '□ Grill on this disposable grill', act: () => {mine = {spot: G.i, litAt: L.litAt, sz: [], guest: !L.me};startGrill(G, player);}};
          return {text: '□ Grill sausages', act: () => startGrill(G, player)};
        }
        if (o.hasBag && o.hasBag('grill')) return {text: '□ Light your disposable grill here', act: () => {o.takeBag('grill');mine = {spot: G.i, litAt: nowS(), sz: [], guest: false};audio.sfx('puff');notice('You light the disposable grill: white coals in about 25 s. Got Grillpølser?', 4);startGrill(G, player);}};
        return {text: 'Grill place · bring an Engangsgrill (disposable grill) and Grillpølser from a grocery shop', act: () => notice('Grill place: a disposable grill (Engangsgrill) and sausages (Grillpølser) are in grocery shops.', 4)};
      }
      // fishing spots
      for (const S of SPOTS) {
        if (Math.hypot(l.x - S.x, l.s - S.s) > 6) continue;
        if (!hasRod()) return {text: `🎣 ${S.name}: fishing needs a fishing rod`, act: () => notice(`You need a fishing rod (Fiskestang): ${shop.name} or a sports shop.`, 4)};
        if (S.kind === 'l' && lake.y === null) return null;
        return {text: `□ Fish here: ${S.name}`, act: () => startFish(S)};
      }
      // the fishing shop
      if (Math.hypot(l.x - shop.door[0], l.s - shop.door[1]) < 3.5) {
        const open = !shopWeek || W.GamePlaces.openAt(shopWeek, new Date());
        if (!open) return {text: `${shop.name}: closed now (${shop.hours})`, act: () => notice(`${shop.name} is closed now (${shop.hours}).`, 4)};
        return {text: `□ ${shop.name}: a fishing rod, ${KRt(ROD_PRICE)}${hasRod() ? ' (you have one)' : ''}`, act: () => buyRod()};
      }
      return null;
    }
    const ROD_PRICE = 399;
    function buyRod() {if (!(o.pay && o.pay(ROD_PRICE))) {notice(`Not enough money: a fishing rod costs ${KRt(ROD_PRICE)}.`, 3);audio.sfx('locked');return;}audio.sfx('register');o.addBag && o.addBag('stang');notice('A fishing rod (Fiskestang) is in your bag. Fishing spots: 🎣 on the map – Akerselva, the fjord, Sognsvann.', 5);}
    // Into the hall from the reception (game-places: 'Bading voksen' at Tøyenbadet), and back out.
    function special(hook, place) {
      if (hook !== 'swim' || !place || place.id !== TY.place) return false;
      if (!sites.toyen.built) sites.toyen.built = buildToyen();
      const Y = hallFloorY();tp(hx0 + 2.2, 1882, Math.PI / 2, Y + .02);
      notice('Tøyenbadet: the 50 m pool, the diving boards (1, 3, 5 m) and the water slide. Walk into the water to swim.', 5);return true;
    }
    function leaveHall() {
      const P = o.places ? o.places() : null, R = P && P.rooms ? P.rooms.find(r => r.id === TY.place || (r.p && r.p.id === TY.place)) : null;
      if (R && R.F) {const [x, y, z] = R.F.W3(R.plan.aDoor, 2.2, 0), l = toL(x, z);tp(l.x, l.s, null, y + .02);return;}
      if (R && R.prep) {const [x, s] = R.prep.at(R.plan.aDoor, 1.5);tp(x, s, null);return;}
      tp(98, 1882, -Math.PI / 2);
    }

    // ---------------- The ride ----------------
    const fake = {press: new Set(), r2: false};// the test handle presses buttons (browser tests)
    function rideTick(dt, input, camera) {
      if (!ride) return {done: true, at: null};
      if (fake.press.size) {for (const b of fake.press) input.pressed.add(b);fake.press.clear();}if (fake.r2) input.r2 = 1;
      const p = input.pressed;if ((p.has('r3') || p.has('view')) && ride.kind !== 'slide') {cam1 = !cam1;camInit = false;notice(`Camera: ${cam1 ? 'first person' : 'chase'}`, 1.5);}
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.6, 2.6);lookPitch = clamp(lookPitch - (input.look ? input.look.y : 0) * 1.2 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -.8, .6);
      if (!(input.look && (input.look.x || input.look.y)) && !(input.mouse && (input.mouse.dx || input.mouse.dy))) {lookYaw *= Math.max(0, 1 - dt * 1.5);lookPitch *= Math.max(0, 1 - dt * 1.5);}
      if (board && !board.hidden && (boardT -= dt) <= 0) board.hidden = true;
      if (ride.kind === 'board' && p.has('square') === false) void 0;
      let r = null;
      if (ride.kind === 'swim') {
        if (ride.B.id === 'td' && tyTower && p.has('square') && Math.hypot(ride.K.x - tyTower.foot[0], ride.K.s - tyTower.foot[1]) < 12) {startBoard(tyTower, 'Tøyenbadet');r = boardTick(0, {pressed: new Set(), move: {x: 0, y: 0}, r2: 0});}
        else if (frTowerInfo && ride.B === frTowerInfo.body && p.has('square')) {startBoard(frTowerInfo, 'Frognerbadet');r = boardTick(0, {pressed: new Set(), move: {x: 0, y: 0}, r2: 0});}
        else r = swimTick(dt, input);
      } else if (ride.kind === 'board') r = boardTick(dt, input);
      else if (ride.kind === 'slide') r = slideTick(dt, input);
      else if (ride.kind === 'fish') r = fishTick(dt, input);
      else if (ride.kind === 'grill') r = grillTick(dt, input);
      if (!r) r = ride ? (ride.kind === 'swim' ? swimTick(0, {pressed: new Set(), move: {x: 0, y: 0}, r2: 0}) : null) : null;// (just went into the water)
      if (!r || r.done) return r || {done: true, at: null};
      sprayTick(dt);
      ride.pose = r.pose || {kind: ride.kind, phase: ride.K ? ride.K.phase : 0, crawl: ride.K ? ride.K.crawl : false};
      ride.at = r;return frameOut(dt, camera, r);
    }
    // where the figure's feet are (the group's origin) for a pose at (x, s, y) with heading h
    function figure(r) {
      const P = ride.pose, h = r.yaw, fx = Math.sin(h), fs = -Math.cos(h);
      if (P.kind === 'swim') return {x: r.x - fx * 1.15, s: r.s - fs * 1.15, y: r.y - .36};
      if (P.kind === 'dive') {const a = P.th, c = 1.0;return {x: r.x - fx * Math.sin(a) * c, s: r.s - fs * Math.sin(a) * c, y: r.y + c - Math.cos(a) * c};}
      if (P.kind === 'slide') return {x: r.x + fx * .75, s: r.s + fs * .75, y: r.y + .12};
      return {x: r.x, s: r.s, y: r.y};
    }
    function frameOut(dt, camera, r) {
      const f = figure(r), w = toW(f.x, f.s), c = r.cam || {}, wy = worldYaw(r.x, r.s, r.yaw);ride.fig = {x: f.x, s: f.s, y: f.y, yaw: wy};
      const fov = c.fov || 70;if (camera.fov !== fov) {camera.fov = fov;camera.updateProjectionMatrix();}
      if ((cam1 && ride.kind !== 'board') || c.first) {
        const hw = toW(r.x, r.s);camera.position.set(hw.x, r.y + (ride.kind === 'swim' ? .25 : ride.kind === 'slide' ? .8 : 1.62), hw.z);camera.rotation.order = 'YXZ';camera.rotation.set(-.1 + lookPitch, wy + lookYaw, 0);camInit = false;ride.own = false;
      } else {
        ride.own = true;let want, look;
        if (c.side) {const [ax, as, ay] = c.at, sx = ride.TW.side[0], ss = ride.TW.side[1], k = c.side;const p = toW(ax + sx * k - ride.TW.d[0] * 2, as + ss * k - ride.TW.d[1] * 2);want = tmp.set(p.x, ay + 1.2, p.z);const lk = toW(ax + ride.TW.d[0] * 1.5, as + ride.TW.d[1] * 1.5);look = [lk.x, ay, lk.z];}
        else if (c.toward) {const [gx, gs, gy] = c.toward, d = norm(r.x - gx, r.s - gs), p = toW(r.x + d[0] * c.back, r.s + d[1] * c.back), g = toW(gx, gs);want = tmp.set(p.x, r.y + c.up, p.z);look = [g.x, gy, g.z];}
        else {const yc = r.yaw + (c.yawOff || 0) + lookYaw, bx = r.x - Math.sin(yc) * c.back, bs = r.s + Math.cos(yc) * c.back, bw = toW(bx, bs);want = tmp.set(bw.x, r.y + c.up + lookPitch * 3, bw.z);const ah = toW(r.x + Math.sin(yc) * 4, r.s - Math.cos(yc) * 4);look = [ah.x, r.y + (c.look || 0) + .8, ah.z];}
        if (!camInit) {camPos.copy(want);camInit = true;} else camPos.lerp(want, 1 - Math.exp(-dt * 6));
        camera.position.copy(camPos);camera.lookAt(look[0], look[1], look[2]);
      }
      return {x: w.x, y: f.y, z: w.z, yaw: wy};
    }
    function hudText(line1, help, R) {
      if (!hud) return;hud.hidden = false;
      const msg = R && R.msgT > 0 && R.msg ? `<div style="font-size:19px;color:${/Snap|Too|cold|Burnt|raw|ran off/.test(R.msg) ? '#ef5350' : /Perfect|Hooked|done|bite/.test(R.msg) ? '#69f0ae' : '#ffd54f'}">${esc(R.msg)}</div>` : '';
      hud.innerHTML = `${msg}<div>${line1}</div>${help ? `<div style="font-size:13px;opacity:.88;margin-top:3px">${help}</div>` : ''}`;
    }
    function end() {
      if (ownGear) {ownGear.dispose();ownGear = null;}if (ownAvRef) {ownAvRef.group.visible = false;ownAvRef.group.rotation.x = 0;ownAvRef.group.rotation.z = 0;}
      ride = null;cam1 = false;if (hud) hud.hidden = true;line.visible = false;bobber.visible = false;
    }
    function poseOwn(av) {
      if (!ride || !ride.fig) {if (ownGear) {ownGear.dispose();ownGear = null;}return false;}
      if (ownAvRef !== av) {if (ownGear) ownGear.dispose();ownGear = null;ownAvRef = av;}
      if (!ownGear) ownGear = gear(av);
      const f = ride.fig, w = toW(f.x, f.s);av.group.visible = ride.own !== false;av.group.position.set(w.x, f.y, w.z);av.group.rotation.set(0, f.yaw, 0);
      ownGear.pose(poseOf(), 1 / 60);rodLine(ownGear, ride.kind === 'fish' ? ride.R2bob || ride.bob : null, ride.kind === 'fish' ? ride.Fi : null);return true;
    }
    function poseOf() {const P = ride.pose || {};if (P.kind === 'swim' || ride.kind === 'swim') return {kind: 'swim', phase: ride.K ? ride.K.phase : 0, crawl: ride.K ? ride.K.crawl : false};return P;}
    // the line from the rod tip to the float
    function rodLine(G, bob, Fi) {
      if (!bob) {line.visible = false;bobber.visible = false;return;}
      G.tip.updateWorldMatrix(true, false);const a = G.tip.getWorldPosition(tmp), w = toW(bob.x, bob.s), u = clamp(bob.t / bob.T, 0, 1);
      let bx = w.x, bz = w.z, by = bob.y;
      if (u < 1) {const w0 = toW(bob.x0, bob.s0);bx = w0.x + (w.x - w0.x) * u;bz = w0.z + (w.z - w0.z) * u;by = bob.y0 + (bob.y - bob.y0) * u + Math.sin(u * Math.PI) * (2 + bob.T * 2);}
      else if (Fi) {const t = performance.now() / 1000;by += Math.sin(t * 2.2) * .015;if (Fi.state === 'nibble') by -= Math.max(0, Math.sin(Fi.t * 18)) * .04;if (Fi.state === 'bite') by -= .12;if (Fi.state === 'reel') by -= .08;}
      bobber.position.set(bx, by + .03, bz);bobber.visible = true;
      const P = line.geometry.attributes.position, sag = u < 1 ? 0 : Fi && Fi.state === 'reel' ? .05 : .5;
      for (let i = 0; i < 16; i++) {const k = i / 15;P.setXYZ(i, a.x + (bx - a.x) * k, a.y + (by - a.y) * k - Math.sin(k * Math.PI) * sag, a.z + (bz - a.z) * k);}
      P.needsUpdate = true;line.visible = true;
    }

    // ---------------- Online ----------------
    function netState() {
      const out = {};
      if (mine && nowS() - mine.litAt < F.GRILL.LIFE) out.gr = F.grillNet(mine.spot, mine.litAt, mine.sz);
      if (!ride || !ride.fig) return out;
      const f = ride.fig, w = toW(f.x, f.s), r = v => Math.round(v * 100) / 100, P = poseOf();
      out.p = [r(w.x), r(f.y), r(w.z)];out.y = r(f.yaw);out.st = 'stand';
      if (P.kind === 'swim') out.wf = F.netPose('s', [P.phase, P.crawl ? 1 : 0]);
      else if (P.kind === 'dive') out.wf = F.netPose('d', [P.th, P.tuck ? 1 : 0]);
      else if (P.kind === 'slide') out.wf = F.netPose('l');
      else if (P.kind === 'board') out.wf = F.netPose('b');
      else if (P.kind === 'grill') out.st = 'crouch';
      else if (P.kind === 'fish') {const b = ride.bob, bw = b ? toW(b.x, b.s) : null;out.wf = F.netPose('f', bw ? [P.state, bw.x, b.y, bw.z, P.bend || 0] : [P.state]);}
      return out;
    }
    const remote = new Map();
    function poseRemote(av, st, g, dt, key) {
      let r = remote.get(key);const p = st && F.readPose(st.wf);
      if (!p) {if (r) {r.G.dispose();if (r.line) {r.line.parent && r.line.parent.remove(r.line);r.line.geometry.dispose();}remote.delete(key);}return false;}
      if (!r) {r = {G: gear(av), line: null};remote.set(key, r);}
      r.G.pose(p, dt);
      if (p.kind === 'fish' && p.bob) {
        if (!r.line) {r.line = new T.Line(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3)), line.material);r.line.frustumCulled = false;line.parent.add(r.line);}
        r.G.tip.updateWorldMatrix(true, false);const a = r.G.tip.getWorldPosition(tmp), P = r.line.geometry.attributes.position;P.setXYZ(0, a.x, a.y, a.z);P.setXYZ(1, p.bob[0], p.bob[1], p.bob[2]);P.needsUpdate = true;r.line.visible = true;
      } else if (r.line) r.line.visible = false;
      return true;
    }
    function dropRemote(key) {const r = remote.get(key);if (r) {r.G.dispose();if (r.line) {r.line.parent && r.line.parent.remove(r.line);r.line.geometry.dispose();}remote.delete(key);}}

    // ---------------- Every frame ----------------
    const lap = new F.Lap(LK.lap);let lapMsgT = 0, statusT = 0;
    function lapTick(player, l) {
      if (ride || Math.hypot(l.x - LK.centre[0], l.s - LK.centre[1]) > 1400) {if (lap.state !== 'idle' && !ride) lap.state = 'idle';return;}
      const how = player.mode === 'foot' ? 'foot' : player.mode === 'vehicle' && player.vehicle && player.vehicle.kind === 'bicycle' ? 'bike' : 'other';
      for (const e of lap.tick(l.x, l.s, how, performance.now() / 1000)) {
        if (e.type === 'ready') notice(`Sognsvann rundt: ${(LK.lapL / 1000).toFixed(1)} km round the lake. On foot or by bike – the clock starts when you go.`, 5);
        else if (e.type === 'start') audio.sfx('beep');
        else if (e.type === 'split') {notice(`${e.part} / 4 of the lap · ${F.clock(e.t)}`, 2.5);audio.sfx('beep', {gain: .4});}
        else if (e.type === 'off') notice(e.why, 4);
        else if (e.type === 'finish') {
          audio.sfx('cheer', {gain: .6});const t = Math.round(e.t * 10) / 10, m = e.mode;save.lap.n++;let best = false;
          if (m === 'foot' || m === 'bike') {best = !save.lap[m] || t < save.lap[m];if (best) save.lap[m] = t;}
          persist();markAll();if (best && o.earn) o.earn(save.lap.n === 1 ? 40 : 60, `Sognsvann rundt ${m === 'bike' ? 'by bike' : 'on foot'}: ${F.clock(t)} – your best`);
          showBoard(`<div style="font-size:13px;opacity:.8">SOGNSVANN RUNDT · ${(LK.lapL / 1000).toFixed(1)} KM</div><div style="font-size:38px;font-weight:800">${F.clock(t)}</div><div>${m === 'bike' ? 'by bike' : m === 'foot' ? 'on foot' : 'mixed (not counted as a best)'}${best ? ' · <b style="color:#ffd54f">your best!</b>' : ''}</div><div style="font-size:13px;opacity:.85">Best on foot: ${save.lap.foot ? F.clock(save.lap.foot) : '–'} · by bike: ${save.lap.bike ? F.clock(save.lap.bike) : '–'} · laps: ${save.lap.n}</div>`, 7);
        }
      }
      if (hud && !ride) {
        if (lap.state === 'run') {hud.hidden = false;hud.innerHTML = `<div>Sognsvann rundt · ${F.clock(lap.time(performance.now() / 1000))} · ${Math.round(lap.covered * 100)} %</div>`;lapMsgT = .5;}
        else if (lap.state === 'ready') {hud.hidden = false;hud.innerHTML = `<div>Sognsvann rundt · ${(LK.lapL / 1000).toFixed(1)} km · go!</div><div style="font-size:13px;opacity:.85">on foot or by bike · best: ${save.lap.foot ? F.clock(save.lap.foot) : '–'} on foot, ${save.lap.bike ? F.clock(save.lap.bike) : '–'} by bike</div>`;lapMsgT = .5;}
        else if (lapMsgT > 0) {lapMsgT = 0;hud.hidden = true;}
      }
    }
    let lightK = 0;
    function update(camera, dt = 0, light) {
      lightK = light && light.state ? light.state.lights || 0 : 0;
      statusT -= dt;if (statusT <= 0) {statusT = 5;frognerStatus();}
      if (lakeTex) {lakeTex.offset.x += dt * .004;lakeTex.offset.y += dt * .002;}if (poolTex) poolTex.offset.y += dt * .01;
      const l = toL(camera.position.x, camera.position.z), dist = S => Math.hypot(l.x - S.c[0], l.s - S.c[1]);
      const SL = sites.lake, SF = sites.frogner, ST = sites.toyen, busy = id => ride && ((ride.B && ride.B.site === id) || (ride.TW && ride.TW.body.site === id) || (id === 'toyen' && ride.kind === 'slide'));
      if (!SL.built && dist(SL) < BUILD.lake) SL.built = buildLake();else if (SL.built && dist(SL) > FREE.lake && !busy('lake')) {freeLake(SL.built);SL.built = null;}
      if (!SF.built && dist(SF) < BUILD.frogner) SF.built = buildFrogner();else if (SF.built && dist(SF) > FREE.frogner && !busy('frogner')) {freeFrogner(SF.built);SF.built = null;}
      if (!ST.built && dist(ST) < BUILD.toyen) ST.built = buildToyen();else if (ST.built && dist(ST) > FREE.toyen && !busy('toyen')) {freeToyen(ST.built);ST.built = null;}
      for (const S of SPOTS) {const d = Math.hypot(l.x - S.x, l.s - S.s);if (!S.built && d < BUILD.spot) S.built = buildSign(S.x - Math.sin(S.h) * .6 + Math.cos(S.h) * 1.4, S.s + Math.cos(S.h) * .6 + Math.sin(S.h) * 1.4, S.h + Math.PI, spotTex, 1.1, .42);else if (S.built && d > FREE.spot) {root.remove(S.built);dispose(S.built);S.built = null;}}
      {const d = Math.hypot(l.x - shop.door[0], l.s - shop.door[1]);if (!shopSign.built && d < BUILD.spot) shopSign.built = buildSign(shop.door[0] + Math.cos(shop.door[2]) * 1.6, shop.door[1] + Math.sin(shop.door[2]) * 1.6, shop.door[2], shopTex, 1.8, .45);else if (shopSign.built && d > FREE.spot) {root.remove(shopSign.built);dispose(shopSign.built);shopSign.built = null;}}
      const player = o.player ? o.player() : null;
      if (player) {
        const pl = toL(player.x, player.z);
        lapTick(player, pl);
        // walking into the water: you swim
        if (!ride && player.mode === 'foot' && !player.air) {const B = bodyAt(pl.x, pl.s);if (B && player.feet < B.y + .5 && (B.site !== 'frogner' || frStatus.open)) startSwim(B, pl.x, pl.s, localHeading(pl.x, pl.s, player.yaw), B.site === 'toyen' ? '' : '');}
        grillsTick(dt, pl);
      }
      if (!ride) sprayTick(dt);
      if (board && !board.hidden && !ride && (boardT -= dt) <= 0) board.hidden = true;
    }

    // ---------------- The map, the bag, the fish log ----------------
    const poi = [
      {x: LK.lap[0], s: LK.lap[1], label: `Sognsvann rundt: the lap (${(LK.lapL / 1000).toFixed(1)} km, on foot or by bike) · swim from the shore and the jetties`, glyph: '🏃', color: '#0d4f8b', kind: 'water', zoomLabel: 2},
      ...GR.map((G, i) => ({x: G.x, s: G.s, label: `Grill place ${i + 1} (Sognsvann): a disposable grill and sausages`, glyph: '🔥', color: '#e65100', kind: 'water', zoomLabel: 3})),
      {x: sites.frogner.c[0], s: sites.frogner.c[1], label: 'Frognerbadet: outdoor pools and the 10 m diving tower (summer only, 120 kr)', glyph: '🏊', color: '#0277bd', kind: 'water', zoomLabel: 2},
      {x: (hx0 + hx1) / 2, s: (hs0 + hs1) / 2, label: 'Tøyenbadet: 50 m pool, diving boards and a water slide (pay at the reception)', glyph: '🏊', color: '#0277bd', kind: 'water', zoomLabel: 2},
      ...SPOTS.map(S => ({x: S.x, s: S.s, label: `Fishing: ${S.name} (${S.kind === 'r' ? 'trout, salmon, sea trout' : S.kind === 'f' ? 'cod, mackerel, sea trout' : 'perch, pike, trout'})`, glyph: '🎣', color: '#2e7d32', kind: 'water', zoomLabel: 3})),
      {x: shop.door[0], s: shop.door[1], label: `${shop.name}: fishing rods`, glyph: '🎣', color: '#1b3a5e', kind: 'water', zoomLabel: 3}];
    const legend = () => {
      const box2 = doc && doc.querySelector('.map-legend');if (!box2 || box2.querySelector('.water-legend')) return;
      const s = doc.createElement('span');s.className = 'water-legend';s.innerHTML = '<i class="lg" style="background:#0277bd"></i>Swimming (🏊 pools, 🏃 Sognsvann rundt), 🔥 grill places and 🎣 fishing spots';box2.insertBefore(s, box2.querySelector('small'));
    };
    const products = [
      {id: 'stang', name: 'Fiskestang', price: ROD_PRICE, color: 0x1b5e20, use: 'rod'},
      {id: 'grill', name: 'Engangsgrill', price: 49.9, color: 0x9e9e9e, use: 'grill', where: 'shelf'}];
    function useItem(p) {
      if (p.use === 'rod') {notice('Take the rod to a fishing spot (🎣 on the map): Akerselva, the fjord or Sognsvann. □ there to fish.', 4);return true;}
      if (p.use === 'grill') {notice('Light it at a grill place at Sognsvann (🔥 on the map). Bring Grillpølser!', 4);return true;}
      return false;
    }
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function logItems() {
      const items = F.FISH.map(f => {const e = save.fish.log[f.id], where = [...f.where].map(c => ({r: 'Akerselva', f: 'the fjord', l: 'Sognsvann'})[c]).join(', ');
        return {text: `${e && e.n ? '🐟' : '·'} ${f.en} (${f.no})${e && e.n ? ` · ${e.n} caught · biggest ${e.kg.toFixed(2)} kg` : ' · not caught yet'}`, sub: `${where} · bites best: ${f.months.length > 10 ? 'all year' : f.months.slice().sort((a, b) => a - b).map(m => MONTHS[m]).join(' ')}`, act: () => {const S = SPOTS.find(q => f.where.includes(q.kind));if (S && o.waypoint) o.waypoint(S.x, S.s);}};});
      items.push({text: `Laps of Sognsvann: ${save.lap.n} · best on foot ${save.lap.foot ? F.clock(save.lap.foot) : '–'} · by bike ${save.lap.bike ? F.clock(save.lap.bike) : '–'}`, sub: `Dives: ${save.dive.n} · best: ${Object.entries(save.dive.best).map(([h, p]) => `${h} m ${p}`).join(', ') || '–'} · slides: ${save.slides} · sausages: ${save.grill.n} (${save.grill.perfect} perfect)`, act: () => {}});
      items.push({text: 'Close', act: () => {}});return items;
    }
    const logTitle = () => `🎣 Fish log · ${F.FISH.filter(f => save.fish.log[f.id]?.n).length} of ${F.FISH.length} kinds · ${save.fish.n} fish`;
    markAll();
    // Swimming in a body of water another module owns (the fjord, issue #252): B {id, name, y, kind, site, edge(x, s), out(x, s, h, e) -> {x, s, y, h}}.
    const swimIn = (B, x, s, h, msg) => {startSwim(B, x, s, h, msg);return !!ride;};
    const swimming = () => ride && ride.kind === 'swim' ? {id: ride.B.id, x: ride.K.x, s: ride.K.s, t: ride.inT} : null;
    return {update, prompt, ride: rideTick, poseOwn, netState, poseRemote, drop: dropRemote, end, poi, products, voids, special, logItems, logTitle, useItem, legend, swimIn, swimming,
      get active() {return !!ride;}, get save() {return save;},
      test: {get ride() {return ride;}, get mine() {return mine;}, sites, bodies, lake, SPOTS, GR, lap, F, hallFloorY, tyTower: () => tyTower, frTower: () => frTowerInfo, tySlide: () => tySlide, frStatus: () => frStatus,
        build: id => {const S = sites[id];if (!S.built) S.built = id === 'lake' ? buildLake() : id === 'frogner' ? buildFrogner() : buildToyen();return S.built;},
        swim: (id, x, s, yaw = 0) => {const B = bodies.find(b => b.id === id);if (!B || B.y === null) return null;startSwim(B, x, s, yaw);return ride;},
        board: (where, i) => {const TW = where === 'frogner' ? frTowerInfo : tyTower;if (!TW) return null;startBoard(TW, where === 'frogner' ? 'Frognerbadet' : 'Tøyenbadet', i);return ride;},
        slide: () => {if (!tySlide) return null;startSlide();return ride;},
        fish: id => {const S = SPOTS.find(q => q.id === id);if (!S) return null;startFish(S);return ride;},
        grill: (i, player) => {const G = GR[i];mine = {spot: i, litAt: nowS() - 60, sz: [new F.Sausage(), new F.Sausage(), new F.Sausage()], guest: false};mine.sz[0].side = [1, .9];mine.sz[1].side = [.5, 0];startGrill(G, player);return ride;},
        enter: () => special('swim', {id: TY.place}), toW, yaw: worldYaw, ground, press: b => fake.press.add(b), hold: on => {fake.r2 = !!on;},
        catchFish: f => {if (ride && ride.kind === 'fish') {ride.Fi.state = 'caught';ride.Fi.t = 0;caught(f);}},
        reel: () => {if (!ride || ride.kind !== 'fish') return;const S = ride.S, Fi = ride.Fi, d = 14, w = waterAt(S.kind, S.x + Math.sin(S.h) * d, S.s - Math.cos(S.h) * d);ride.bob = {x0: S.x, s0: S.s, y0: w.y + 2, x: w.x, s: w.s, y: w.y, t: 9, T: 1};Fi.fish = {id: 'abbor', kg: .6};Fi.state = 'reel';Fi.line = d;Fi.tension = .62;Fi.energy = 20;Fi.surge = 9;}, setStatus(open) {frForce = open === null ? null : {open, why: open ? 'open (test)' : 'closed (test)'};frognerStatus();}, prompt}};
  }
  return {create};
});

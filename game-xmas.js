/* Christmas in Oslo (issue #262): lights across the shopping streets, lit Christmas trees on real squares, and the Christmas market
 * "Jul i Vinterland" at Spikersuppa (stalls round the skating rink, a Ferris wheel; gløgg, waffles, burnt almonds and gingerbread
 * for the game's money). Only in the season (game-seasons.js: Real conditions from 20 November, or My choice "Christmas") and only
 * near you: everything is built within BUILD m and freed beyond FREE m. Lights are points (night-lights.js fields): no three.js lights.
 *
 * Pure (Node-tested, tests/seasons.test.cjs):
 *   garlands(ways, {step}) -> [[x, s, ax, as, hw], ...]: a string of lights across the street every `step` m (ax, as: across, unit)
 *   marketLayout(ring) -> {cx, cs, ux, us, nx, ns, stalls: [{x, s, yaw, kind}], wheel: {x, s, yaw}}  (ring: Spikersuppa's outline)
 *   STALLS (the kinds: name, sign, price, what you get)
 * Browser: GameXmas.create({T, lib, world, nightLights, kit (the tree library), data (SEASONS_DATA), sports (SPORTS), ctx})
 *   -> {update(camera, dt, {lights, market}), prompt(player), poi(), stats()}
 *   ctx: {pay(kr) -> bool, kr(v), notice(text, s), eat(name, s), markBadge(id), onSolids(key, list, on)}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameXmas = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const BUILD = 420, FREE = 650;
  const STALLS = {
    glogg: {name: 'Gløgg', sign: 'GLØGG', price: 45, what: 'Hot gløgg (alcohol-free) with raisins and almonds. It warms your hands.', sober: 5},
    vaffel: {name: 'Waffle', sign: 'VAFLER', price: 50, what: 'A heart waffle with brown cheese and jam.', sober: 20},
    mandler: {name: 'Burnt almonds', sign: 'BRENTE MANDLER', price: 60, what: 'Warm sugar-roasted almonds in a paper cone.', sober: 10},
    pepper: {name: 'Gingerbread', sign: 'PEPPERKAKER', price: 35, what: 'Gingerbread hearts with white icing.', sober: 8},
    pynt: {name: '', sign: 'JULEPYNT', price: 0},
    ull: {name: '', sign: 'ULL OG VOTTER', price: 0},
    lys: {name: '', sign: 'LYS OG LYKTER', price: 0},
    honning: {name: '', sign: 'HONNING', price: 0}
  };
  const KINDS = Object.keys(STALLS);
  // Strings of lights across a street: every `step` m along each way, at right angles to it, as wide as the street.
  function garlands(ways, {step = 17} = {}) {
    const out = [];
    for (const w of ways) {
      const hw = w[0];let carry = step * .5;
      for (let i = 1; i + 3 < w.length; i += 2) {
        const x0 = w[i], s0 = w[i + 1], x1 = w[i + 2], s1 = w[i + 3], L = Math.hypot(x1 - x0, s1 - s0);if (L < 1e-6) continue;
        const ux = (x1 - x0) / L, us = (s1 - s0) / L;
        for (let d = carry; d < L; d += step) out.push([x0 + ux * d, s0 + us * d, -us, ux, hw]);
        carry = carry >= L ? carry - L : step - ((L - carry) % step);
      }
    }
    return out;
  }
  // The market: a lane along the rink's side facing Karl Johans gate (north: -s), stalls on both sides of it facing the lane,
  // the Ferris wheel at the west end. ring: [x, s, ...] (counter-clockwise or not: the side is found by the normal).
  function marketLayout(ring) {
    const n = ring.length / 2;let cx = 0, cs = 0;for (let k = 0; k < n; k++) {cx += ring[2 * k];cs += ring[2 * k + 1];}cx /= n;cs /= n;
    // the long axis: the farthest pair of points
    let a = 0, b = 1, best = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {const d = Math.hypot(ring[2 * i] - ring[2 * j], ring[2 * i + 1] - ring[2 * j + 1]);if (d > best) {best = d;a = i;b = j;}}
    let ux = (ring[2 * b] - ring[2 * a]) / best, us = (ring[2 * b + 1] - ring[2 * a + 1]) / best;if (ux < 0) {ux = -ux;us = -us;}// (west to east)
    let nx = us, ns = -ux;if (ns > 0) {nx = -nx;ns = -ns;}// the side toward north (-s)
    let edge = 0, a0 = Infinity, a1 = -Infinity;
    for (let k = 0; k < n; k++) {const dx = ring[2 * k] - cx, ds = ring[2 * k + 1] - cs;edge = Math.max(edge, dx * nx + ds * ns);const t = dx * ux + ds * us;a0 = Math.min(a0, t);a1 = Math.max(a1, t);}
    const lane = edge + 9, stalls = [], per = 5, gap = 4.6;
    for (let r = 0; r < 2; r++) for (let i = 0; i < per; i++) {
      const t = (i - (per - 1) / 2) * gap + (r ? gap / 2 : 0), o = lane + (r ? 3.9 : -3.9);
      // row 0 (rink side) faces north (toward the lane), row 1 faces south; yaw: the stall's front (+z) toward the lane
      const fx = r ? -nx : nx, fs = r ? -ns : ns;
      stalls.push({x: cx + ux * t + nx * o, s: cs + us * t + ns * o, yaw: Math.atan2(fx, fs), kind: KINDS[(r * per + i) % KINDS.length], fx, fs});
    }
    const wt = a0 - 12;
    return {cx, cs, ux, us, nx, ns, lane, stalls, wheel: {x: cx + ux * wt + nx * (edge + 6), s: cs + us * wt + ns * (edge + 6), yaw: Math.atan2(nx, ns)}};// (its face toward Karl Johans gate)
  }
  const pure = {STALLS, KINDS, BUILD, FREE, garlands, marketLayout};
  if (typeof document === 'undefined') return Object.assign(pure, {create: () => null});

  // ======================================================================================================================
  // Browser
  // ======================================================================================================================
  function create({T, lib, world, nightLights, kit, data, sports, ctx = {}}) {
    if (!data || !nightLights) return null;
    const root = world.geoNear, ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const toW = (x, s) => world.toWorld(x, s);
    const mk = (p, emissive) => {const m = new T.MeshStandardMaterial(p);if (emissive) m.userData.noSnow = true;return m;};
    // ---------- Streets ----------
    const streets = data.streets.map(([name, ways]) => {
      const at = garlands(ways);let x0 = Infinity, x1 = -Infinity, s0 = Infinity, s1 = -Infinity;
      for (const g of at) {x0 = Math.min(x0, g[0]);x1 = Math.max(x1, g[0]);s0 = Math.min(s0, g[1]);s1 = Math.max(s1, g[1]);}
      return {name, at, box: [x0, s0, x1, s1], field: null, main: name === 'Karl Johans gate'};
    });
    const boxDist = (b, x, s) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - s, 0, s - b[3]));
    function buildStreet(S) {
      const pos = [], col = [], info = [], N = 18;let k = 0;
      for (const [x, s, ax, as, hw] of S.at) {
        const w = hw * .92, y0 = ground(x, s) + 6.6;k++;
        for (let i = 0; i < N; i++) {
          const u = i / (N - 1) * 2 - 1, px = x + ax * u * w, ps = s + as * u * w;
          pos.push(px, y0 - .85 * (1 - u * u), ps);
          // warm white bulbs; every few a gold one; Karl Johan all warm white, some twinkle
          const gold = !S.main && (i + k) % 4 === 0;col.push(gold ? 2.6 : 2.3, gold ? 1.7 : 2.0, gold ? .6 : 1.35);info.push(.16, 0, (i + k) % 3 === 0 ? 2 : 0);
        }
      }
      S.field = nightLights.addField({pos, col, info, far: false, name: `Christmas lights (${S.name})`});
    }
    function dropStreet(S) {if (S.field) {nightLights.removeField(S.field);S.field = null;}}

    // ---------- Lit Christmas trees ----------
    const SPRUCE = kit ? kit.MODELS.findIndex(m => m.id === 'spruce-open') : -1;
    const trees = data.trees.map(([name, x, s]) => ({name, x, s, built: null}));
    function buildTree(Tr) {
      const g = new T.Group();g.name = `Christmas tree (${Tr.name})`;const y = ground(Tr.x, Tr.s), H = 13;g.position.set(Tr.x, y, Tr.s);root.add(g);
      let R = 3.4;
      if (kit && SPRUCE >= 0) {
        const m = new T.Mesh(kit.geos[SPRUCE], kit.material('spruce'));const w = H * 1.0;m.scale.set(w, H, w);m.castShadow = true;m.receiveShadow = true;m.customDepthMaterial = kit.depthMaterial;m.userData.noMerge = true;g.add(m);
        R = kit.info[SPRUCE].R * w * .92;
      } else {const m = new T.Mesh(new T.ConeGeometry(R, H, 12), mk({color: 0x1f3d27, roughness: .9}));m.position.y = H / 2;g.add(m);}
      // bulbs on a spiral round the cone, a big star on the top
      const pos = [], col = [], info = [], N = 260;
      for (let i = 0; i < N; i++) {
        const t = i / N, yy = 1.2 + t * (H - 2.0), r = R * (1 - (yy - .3) / H) * .95 + .15, a = t * 6.283 * 11 + (i % 2) * .4;
        pos.push(Tr.x + Math.cos(a) * r, y + yy, Tr.s + Math.sin(a) * r);col.push(2.5, 2.0, 1.2);info.push(.14, 0, i % 4 === 0 ? 2 : 0);
      }
      pos.push(Tr.x, y + H + .25, Tr.s);col.push(3.2, 2.7, 1.2);info.push(.9, 0, 0);
      const field = nightLights.addField({pos, col, info, far: false, name: `Christmas lights (tree, ${Tr.name})`});
      const solids = [{points: [[-.6, -.6], [.6, -.6], [.6, .6], [-.6, .6]].map(([a, b]) => {const w = toW(Tr.x + a, Tr.s + b);return {x: w.x, z: w.z};}), minY: y - .5, maxY: y + H, kind: 'xmas-tree'}];
      if (ctx.onSolids) ctx.onSolids('xmas-tree-' + Tr.name, solids, true);
      Tr.built = {g, field, solids};
    }
    function dropTree(Tr) {
      const B = Tr.built;if (!B) return;nightLights.removeField(B.field);if (ctx.onSolids) ctx.onSolids('xmas-tree-' + Tr.name, B.solids, false);
      B.g.removeFromParent();B.g.traverse(o => {if (o.geometry && (!kit || !kit.geos.includes(o.geometry))) o.geometry.dispose();});Tr.built = null;
    }

    // ---------- The market ----------
    const rink = sports && sports.rinks ? sports.rinks.find(r => r.name === 'Spikersuppa') : null;
    const M = rink ? marketLayout(rink.ring) : null;
    let market = null;
    function signTexture() {
      const c = document.createElement('canvas');c.width = 512;c.height = 512;const x = c.getContext('2d');
      KINDS.forEach((k, i) => {const y = i * 64;x.fillStyle = i % 2 ? '#7a1616' : '#1d4a2a';x.fillRect(0, y, 512, 64);x.strokeStyle = '#e8c66a';x.lineWidth = 4;x.strokeRect(4, y + 4, 504, 56);
        x.fillStyle = '#fff3d6';x.font = 'bold 34px Georgia, serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(STALLS[k].sign, 256, y + 34);});
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;return t;
    }
    function buildMarket() {
      const g = new T.Group();g.name = 'Jul i Vinterland (Christmas market)';root.add(g);
      const wood = lib && lib.wood ? lib.wood(0x8a5a36, .7) : mk({color: 0x8a5a36, roughness: .8}), dark = mk({color: 0x2b1d14, roughness: .9}), roofM = mk({color: 0x6e1414, roughness: .8});
      const counter = lib && lib.wood ? lib.wood(0xb98552, .6) : mk({color: 0xb98552}), glow = mk({color: 0xffd9a0, emissive: 0xffb860, emissiveIntensity: .9, roughness: .6}, true);
      const fir = mk({color: 0x1f4a2c, roughness: .95}), signTex = signTexture(), signM = mk({map: signTex, roughness: .7, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: .25}, true);
      const box = (w, h, d, x, y, z, m, parent) => {const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);o.position.set(x, y, z);o.castShadow = o.receiveShadow = true;parent.add(o);return o;};
      const roofShape = new T.Shape([new T.Vector2(-1.85, 0), new T.Vector2(1.85, 0), new T.Vector2(0, .95)]);
      const pos = [], col = [], info = [], solids = [];
      for (const st of M.stalls) {
        const y = ground(st.x, st.s), h = new T.Group();h.position.set(st.x, y, st.s);h.rotation.y = st.yaw;g.add(h);
        box(3.0, 2.3, .1, 0, 1.15, -1.05, wood, h);box(.1, 2.3, 2.2, -1.45, 1.15, 0, wood, h);box(.1, 2.3, 2.2, 1.45, 1.15, 0, wood, h);
        box(2.8, .95, .1, 0, .475, 1.05, wood, h);box(3.2, .07, .55, 0, 1.0, 1.18, counter, h);box(3.0, .45, .1, 0, 2.08, 1.05, wood, h);
        box(2.6, 1.0, .05, 0, 1.55, -.98, glow, h);// (the warm light inside, on the back wall)
        box(3.3, .14, .16, 0, 2.36, 1.12, fir, h);
        const roof = new T.Mesh(new T.ExtrudeGeometry(roofShape, {depth: 2.7, bevelEnabled: false}), roofM);roof.position.set(0, 2.3, -1.35);roof.castShadow = true;h.add(roof);
        const sg = new T.PlaneGeometry(2.4, .38), ki = KINDS.indexOf(st.kind), uv = sg.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (ki + 1 - uv.getY(i)) / 8);
        const sign = new T.Mesh(sg, signM);sign.position.set(0, 2.08, 1.13);h.add(sign);
        // a string of bulbs along the eaves (front edge of the roof), and the solid of the stall
        const c = Math.cos(st.yaw), s = Math.sin(st.yaw), P = (a, b) => [st.x + a * c + b * s, st.s - a * s + b * c];
        for (let i = 0; i < 12; i++) {const a = -1.75 + i * 3.5 / 11, [px, ps] = P(a, 1.33);pos.push(px, y + 2.28 - .08 * Math.sin(i / 11 * Math.PI), ps);col.push(2.4, 1.9, 1.1);info.push(.12, 0, i % 3 === 0 ? 2 : 0);}
        solids.push({points: [[-1.55, -1.15], [1.55, -1.15], [1.55, 1.45], [-1.55, 1.45]].map(([a, b]) => {const [px, ps] = P(a, b), w = toW(px, ps);return {x: w.x, z: w.z};}), minY: y - .5, maxY: y + 3.3, kind: 'stall'});
        st.front = P(0, 2.3);st.y = y;
      }
      // strings of lights across the lane, between the rows
      for (let i = 0; i < 6; i++) {
        const t = (i - 2.5) * 4.6, cx = M.cx + M.ux * t + M.nx * M.lane, cs = M.cs + M.us * t + M.ns * M.lane, y = ground(cx, cs) + 3.6;
        for (let j = 0; j < 14; j++) {const u = j / 13 * 2 - 1;pos.push(cx + M.nx * u * 3.4, y - .5 * (1 - u * u), cs + M.ns * u * 3.4);const red = j % 3 === 1;col.push(red ? 2.6 : 2.4, red ? .5 : 1.9, red ? .35 : 1.1);info.push(.13, 0, 2);}
      }
      if (lib && lib.mergeStatic) lib.mergeStatic(g, () => false, {share: true});
      const field = nightLights.addField({pos, col, info, far: false, name: 'Christmas lights (market)'});
      // The Ferris wheel (pariserhjulet): legs and hub still, the wheel turns slowly; bulbs on the rim turn with it.
      const W = M.wheel, wy = ground(W.x, W.s), wg = new T.Group();wg.name = 'Ferris wheel';wg.position.set(W.x, wy, W.s);wg.rotation.y = W.yaw;g.add(wg);
      const steel = lib && lib.metal ? lib.metal(0xdedede, .4) : mk({color: 0xdedede, roughness: .4, metalness: .6}), HUB = 10.2, RR = 8.2;
      for (const z of [-1.1, 1.1]) for (const sx of [-1, 1]) {const leg = new T.Mesh(new T.BoxGeometry(.28, 11, .28), steel);leg.position.set(sx * 2.6, 5.2, z);leg.rotation.z = sx * .25;leg.castShadow = true;wg.add(leg);}
      const axle = new T.Mesh(new T.CylinderGeometry(.22, .22, 2.6, 10), steel);axle.rotation.x = Math.PI / 2;axle.position.y = HUB;wg.add(axle);
      const base = new T.Mesh(new T.BoxGeometry(7, .4, 3.2), dark);base.position.y = .2;base.receiveShadow = true;wg.add(base);
      const spin = new T.Group();spin.position.y = HUB;spin.userData.noMerge = true;wg.add(spin);
      const frame = new T.Group();spin.add(frame);
      for (const z of [-.7, .7]) {const rim = new T.Mesh(new T.TorusGeometry(RR, .09, 6, 64), steel);rim.position.z = z;frame.add(rim);}
      for (let i = 0; i < 12; i++) {const a = i / 12 * Math.PI * 2, sp = new T.Mesh(new T.BoxGeometry(.08, RR, .08), steel);sp.position.set(Math.cos(a) * RR / 2, Math.sin(a) * RR / 2, 0);sp.rotation.z = a - Math.PI / 2;frame.add(sp);}
      if (lib && lib.mergeStatic) {lib.mergeStatic(wg, () => false, {share: true});lib.mergeStatic(frame, () => false, {share: true});}
      // the cabins: one instanced mesh (red, white, green), kept upright while the wheel turns
      const cabMat = mk({color: 0xffffff, roughness: .5}), cabs = new T.InstancedMesh(new T.BoxGeometry(1.2, 1.3, 1.0), cabMat, 12);cabs.castShadow = false;cabs.frustumCulled = false;// (no shadow: a turning caster would make the shadow cache redraw every frame)cabs.name = 'Ferris wheel cabins';
      {const C = [new T.Color(0xc62828), new T.Color(0xf2f2f2), new T.Color(0x1d5e33)];for (let i = 0; i < 12; i++) cabs.setColorAt(i, C[i % 3]);}
      wg.add(cabs);
      const wpos = [], wcol = [], winfo = [];
      for (let i = 0; i < 72; i++) {const a = i / 72 * Math.PI * 2;for (const z of [-.75, .75]) {wpos.push(Math.cos(a) * RR, Math.sin(a) * RR, z);const c = i % 6 === 0 ? [2.6, .5, .4] : [2.4, 2.1, 1.4];wcol.push(...c);winfo.push(.18, 0, 0);}}
      for (let i = 0; i < 12; i++) {const a = i / 12 * Math.PI * 2;for (let j = 1; j < 6; j++) {wpos.push(Math.cos(a) * RR * j / 6, Math.sin(a) * RR * j / 6, 0);wcol.push(2.5, 2.2, 1.5);winfo.push(.15, 0, 0);}}
      const wField = nightLights.addField({pos: wpos, col: wcol, info: winfo, far: false, name: 'Christmas lights (Ferris wheel)'});wField.removeFromParent();spin.add(wField);
      // (the wheel's footprint for walking: its base)
      {const c = Math.cos(W.yaw), s = Math.sin(W.yaw), P = (a, b) => {const w = toW(W.x + a * c + b * s, W.s - a * s + b * c);return {x: w.x, z: w.z};};solids.push({points: [P(-3.5, -1.6), P(3.5, -1.6), P(3.5, 1.6), P(-3.5, 1.6)], minY: wy - .5, maxY: wy + 19, kind: 'wheel'});}
      if (ctx.onSolids) ctx.onSolids('xmas-market', solids, true);
      market = {g, field, wField, solids, spin, cabs, HUB, RR, signTex, mats: [wood, dark, roofM, counter, glow, fir, signM, steel, cabMat]};
    }
    function dropMarket() {
      if (!market) return;const B = market;nightLights.removeField(B.field);nightLights.removeField(B.wField);if (ctx.onSolids) ctx.onSolids('xmas-market', B.solids, false);
      B.g.removeFromParent();B.g.traverse(o => {if (o.geometry) o.geometry.dispose();});for (const m of B.mats) m.dispose();B.signTex.dispose();B.cabs.dispose();market = null;
    }

    // ---------- Each frame ----------
    let checkT = 0, on = {lights: false, market: false}, near = {x: 0, s: 0};const m4 = new T.Matrix4();
    function update(camera, dt, flags) {
      on = flags || on;
      if (market) {
        const B = market, a0 = (B.spin.rotation.z += dt * .06);
        for (let i = 0; i < 12; i++) {const a = a0 + i / 12 * Math.PI * 2;m4.makeTranslation(Math.cos(a) * B.RR, B.HUB + Math.sin(a) * B.RR - .9, 0);B.cabs.setMatrixAt(i, m4);}
        B.cabs.instanceMatrix.needsUpdate = true;
      }
      if ((checkT -= dt) > 0) return;checkT = .5;
      const l = world.toLocal(camera.position.x, camera.position.z);near = l;
      for (const S of streets) {const d = boxDist(S.box, l.x, l.s);if (on.lights && d < BUILD && !S.field) buildStreet(S);else if (S.field && (!on.lights || d > FREE)) dropStreet(S);}
      for (const Tr of trees) {const d = Math.hypot(Tr.x - l.x, Tr.s - l.s);if (on.lights && d < BUILD && !Tr.built) buildTree(Tr);else if (Tr.built && (!on.lights || d > FREE)) dropTree(Tr);}
      if (M) {const d = Math.hypot(M.cx - l.x, M.cs - l.s);if (on.market && d < BUILD && !market) buildMarket();else if (market && (!on.market || d > FREE)) dropMarket();}
    }
    // □ at a stall's counter: buy something to eat or drink
    function prompt(player) {
      if (!market || player.mode !== 'foot') return null;
      const l = world.toLocal(player.x, player.z);let best = null, bd = 2.4;
      for (const st of M.stalls) {if (!st.front) continue;const d = Math.hypot(l.x - st.front[0], l.s - st.front[1]);if (d < bd && Math.abs(player.feet - st.y) < 2) {bd = d;best = st;}}
      if (!best) return null;const K = STALLS[best.kind];
      if (!K.price) return {text: `${K.sign.charAt(0) + K.sign.slice(1).toLowerCase()} – just for looking`, act: () => ctx.notice && ctx.notice('Lovely things, but your hands are full of Christmas already.', 3)};
      return {text: `□ ${K.name}, ${ctx.kr ? ctx.kr(K.price) : K.price + ' kr'}`, act: () => buy(best.kind)};
    }
    function buy(kind) {
      const K = STALLS[kind];
      if (!ctx.pay || !ctx.pay(K.price)) {if (ctx.notice) ctx.notice(`Not enough money for ${K.name.toLowerCase()} (${K.price} kr).`, 3);return;}
      if (ctx.eat) ctx.eat(K.name, K.sober);if (ctx.notice) ctx.notice(`${K.what} −${K.price} kr`, 4);if (ctx.markBadge) ctx.markBadge('julemarked');
    }
    function poi() {
      if (!M || !on.market) return [];
      legend();
      return [{x: M.cx + M.nx * M.lane, s: M.cs + M.ns * M.lane, color: '#c62828', label: 'Jul i Vinterland (Christmas market)', glyph: '🎄', info: ['Jul i Vinterland at Spikersuppa', 'Stalls with gløgg, waffles, burnt almonds and gingerbread (□ at a counter) · the Ferris wheel · skating on the rink']}];
    }
    function legend() {
      const box = document.querySelector('.map-legend');if (!box || box.querySelector('.xmas-legend')) return;
      const s = document.createElement('span');s.className = 'xmas-legend';s.innerHTML = '<i class="lg" style="background:#c62828"></i>Christmas market (🎄, late November and December): gløgg and waffles at Spikersuppa';box.insertBefore(s, box.querySelector('small'));
    }
    const stats = () => ({streets: streets.filter(S => S.field).length, trees: trees.filter(t => t.built).length, market: !!market, layout: M});
    return {update, prompt, poi, stats, buy, streets, trees, layout: M, get market() {return market;}};
  }
  return Object.assign(pure, {create});
});

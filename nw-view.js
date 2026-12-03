/* The north-west of the view from Grefsenkollen (issue #237): Vinderen, Slemdal, Holmen and Gaustad, between the old square, the
 * Holmenkollen patch and the west's tiles, where the map had no streets or buildings (only the far land's town tint). View only:
 * nobody walks there. Its data is nw-view-data.js (tools/fetch-nw-view.py, tools/make-nw-view.py).
 *
 * Pure parts (Node-tested, tests/grefsen-view-2.test.cjs):
 *   NwView.decode(raw) -> {x0, s0, x1, s1, roads [{k, w, p [x, s, …]}], buildings [{ring [[x, s], …], h, hip}], areas [{k, o [x, s, …]}],
 *     sea [], landmarks []} (the shape the map paintings read, surroundings.js paintPatchSteps)
 *   NwView.boxOf(ring) -> {x, s, L, W, a}: the building's box along its longest wall (a: the angle of L from the x axis)
 * Browser part: NwView.create({T, d, paintSteps, groundY, landU, parent}) -> {update(high), attachLights(lights, NL), stats()}
 *   The first time you are high up (the west's high view: the Grefsenkollen viewpoint, Holmenkollen's platform, a helicopter) the
 *   area is painted (a few ms a frame) into one map texture that the far land's material (landU: uNW, uNWBox, uNWOn) shows over
 *   its own tint, and its buildings stand as boxes (houses with hip roofs) in two instanced meshes, drawn only while high. Its street
 *   lamps and lit windows are night light fields like the rest of the city's.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NwView = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const ROAD_WIDTH = {motorway: 12, motorway_link: 7, trunk: 12, trunk_link: 7, primary: 11, primary_link: 7, secondary: 9, secondary_link: 6, tertiary: 8, tertiary_link: 6,
    residential: 6.5, unclassified: 6, living_street: 5, service: 3.6, pedestrian: 5, footway: 2.4, path: 2, cycleway: 2.5, steps: 2, track: 3, rail: 3.6, tram: 2.6};
  const undelta = (a, from, k = 1) => {const out = [];let x = 0, s = 0;for (let i = from; i + 1 < a.length; i += 2) {if (i === from) {x = a[i];s = a[i + 1];} else {x += a[i];s += a[i + 1];}out.push(x * k, s * k);}return out;};
  function decode(raw) {
    const [x0, s0, x1, s1] = raw.box;
    const roads = raw.roads.map(r => {const k = raw.roadKinds[r[0]];return {k, w: ROAD_WIDTH[k] || 4, p: undelta(r, 1)};});
    const buildings = raw.buildings.map(b => {const f = undelta(b, 2, .5), ring = [];for (let i = 0; i < f.length; i += 2) ring.push([f[i], f[i + 1]]);return {ring, h: b[0] / 10, hip: !!b[1]};});
    const areas = raw.areas.map(a => ({k: raw.areaKinds[a[0]], o: undelta(a, 1)}));
    return {x0, s0, x1, s1, roads, buildings, areas, sea: [], landmarks: []};
  }
  function boxOf(ring) {
    let best = 0, a = 0;
    for (let i = 0; i < ring.length; i++) {const p = ring[i], q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);if (L > best) {best = L;a = Math.atan2(q[1] - p[1], q[0] - p[0]);}}
    const c = Math.cos(a), sn = Math.sin(a);let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, s] of ring) {const u = x * c + s * sn, v = -x * sn + s * c;u0 = Math.min(u0, u);u1 = Math.max(u1, u);v0 = Math.min(v0, v);v1 = Math.max(v1, v);}
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    return {x: um * c - vm * sn, s: um * sn + vm * c, L: u1 - u0, W: v1 - v0, a};
  }

  function create({T, d, paintSteps, groundY, landU, parent}) {
    const PAINT = 1024;
    // Unit shapes on a 1 × 1 plan, walls 0 … 1 high: a block (flat top) and a house (walls to 0.72, a hip roof on them up to 1);
    // vertex colours: walls 1, the roof darker (the instance colour is the wall's).
    const shape = house => {
      const pos = [], col = [], quad = (a, b, c, e, k) => {for (const v of [a, b, c, a, c, e]) {pos.push(...v);col.push(k, k, k);}};
      const top = house ? .72 : 1, P = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
      for (let i = 0; i < 4; i++) {const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % 4];quad([x0, 0, z0], [x0, top, z0], [x1, top, z1], [x1, 0, z1], 1);}
      if (house) {const r = .22, R0 = [-r, 1, 0], R1 = [r, 1, 0], A = [-.5, top, .5], B = [.5, top, .5], C = [.5, top, -.5], D = [-.5, top, -.5];
        for (const v of [A, B, R1, A, R1, R0, C, D, R0, C, R0, R1, B, C, R1, D, A, R0]) {pos.push(...v);col.push(.55, .5, .48);}
      } else quad([-.5, 1, -.5], [-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], .55);
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('color', new T.Float32BufferAttribute(col, 3));g.computeVertexNormals();return g;
    };
    const mat = new T.MeshStandardMaterial({vertexColors: true, roughness: .9, metalness: 0});mat.userData.farWalls = true;// (rows of windows, GameLight WL_FAR)
    const list = d.buildings.map(b => ({b, box: boxOf(b.ring)})), houses = list.filter(e => e.b.hip && e.box.L * e.box.W < 400), blocks = list.filter(e => !(e.b.hip && e.box.L * e.box.W < 400));
    const WALLS = ['#e8e2d2', '#f0ead8', '#d9d2c0', '#c9b9a0', '#b85c48', '#9a4a3c', '#e6d9b8', '#cfd6d8', '#a8a49a', '#efe4c8'];
    const meshes = [];let built = false;
    function build() {
      const m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), p = new T.Vector3(), sc = new T.Vector3(), c = new T.Color();
      for (const [set, house, name] of [[houses, true, 'Buildings (north-west view, houses)'], [blocks, false, 'Buildings (north-west view)']]) {
        if (!set.length) continue;
        const im = new T.InstancedMesh(shape(house), mat, set.length);im.name = name;im.frustumCulled = false;im.userData.noMerge = true;
        set.forEach((e, i) => {
          const {x, s, L, W, a} = e.box, g = groundY(x, s), h = e.b.h * (house ? 1.35 : 1) + 4;// (4 m into the ground: the far land's ground is coarse)
          q.setFromAxisAngle(up, -a);m4.compose(p.set(x, g - 4, s), q, sc.set(Math.max(2, L), h, Math.max(2, W)));im.setMatrixAt(i, m4);
          c.set(WALLS[(Math.abs(Math.round(x * 7 + s * 13)) % WALLS.length)]);im.setColorAt(i, c);
        });
        im.visible = false;parent.add(im);meshes.push(im);
      }
      built = true;
    }
    let job = null, painted = false, steps = 0;
    function* paint() {
      const g = paintSteps(d, PAINT, false, {grain: false, wood: true});let canvas;
      for (;;) {const r = g.next();if (r.done) {canvas = r.value;break;}steps++;yield;}
      const tex = new T.CanvasTexture(canvas);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 8;
      landU.uNW.value = tex;landU.uNWBox.value.set(d.x0, d.s0, d.x1, d.s1);landU.uNWOn.value = 1;painted = true;
    }
    function update(high) {
      if (high && !built) build();
      if (high && !job && !painted) job = paint();
      if (job) {const t0 = performance.now();while (performance.now() - t0 < 4) if (job.next().done) {job = null;break;}}
      for (const m of meshes) m.visible = high;
    }
    // Night: the street lamps (whole streets drop out far away, as everywhere) and the lit windows, from the same data.
    function attachLights(lights, NL) {
      const blds = d.buildings.map(b => {let cx = 0, cs = 0;for (const q of b.ring) {cx += q[0];cs += q[1];}cx /= b.ring.length;cs /= b.ring.length;const g = groundY(cx, cs);return {ring: b.ring, base: g, top: g + b.h, look: b.hip ? 'house' : ''};});
      const w = NL.windowLights(blds, {seed: 237}), lp = NL.lampPoints(NL.roadLamps(d.roads), groundY);
      if (w.pos.length) lights.addField({pos: w.pos, col: w.col, info: w.info, far: true, name: 'Night lights (north-west view, windows)'});
      if (lp.pos.length) lights.addField({pos: lp.pos, col: lp.col, info: lp.farInfo, far: true, name: 'Night lights (north-west view, street lamps)'});
      return {windows: w.pos.length / 3, lamps: lp.pos.length / 3};
    }
    const stats = () => ({buildings: d.buildings.length, houses: houses.length, blocks: blocks.length, roads: d.roads.length, areas: d.areas.length, painted, steps, built});
    return {update, attachLights, stats, meshes};
  }
  return {decode, boxOf, create, ROAD_WIDTH};
});

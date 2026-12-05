/* Moving traffic and people on the main streets (issue #261): the game side of traffic.js.
 *
 * GameTraffic.create({T, scene, world, fleet, transit, collision, vehicleWorld, walkWorld, ground, clock, audio, roads, selects,
 *   storage, hooks}) -> {update(dt, camera), solids(), amount, set(amount), sim, stats(), test}
 *   roads     the map's road lists that are always there ([D.roads, ...the district patches' roads]); the west / north / east tiles'
 *             roads come and go with the tiles (world.west.onTile)
 *   vehicleWorld()  a vehicle collision world that exists already (game-main's worldFor(1.25)): lanes are checked against it
 *   walkWorld()     the walking world: pavements are checked against its still solids
 *   ground(x, z, hx, hz)  the run-time ground (with a heading: a road bridge's deck when along it)
 *   clock()   ms, the lobby clock (the traffic lights are a function of it: everyone in a lobby sees the same lights)
 *   selects   the "Traffic and people" boxes (start screen, pause menu): off / some / a lot, kept on this PC (Traffic.KEY)
 *   hooks     player(), others() (other players where they are: [{x, z, y, r}]), blockers() (the other vehicles'
 *             footprints), light() (light.state: day, lights), weather() (kind, intensity), quiet() (a race of yours is on),
 *             keepOut() (local boxes with no traffic: a drag strip)
 *             closed() (streets closed for a while: [{p: flat local x, s, …, hw: half width or a list}], the 17 May parade)
 * Drawing (few draw calls): the cars share the parked fleet's body shapes and its one material (game-fleet.js: paint by instance
 * colour) in three instanced meshes of their own (car and van near you, one far shape), the walkers are one instanced mesh
 * (their legs and arms swing in the vertex shader), the traffic light posts one, and every lamp (head and tail lights, brake
 * lights, the lit lamp of each light) one more: emissive quads, no real lights. Nothing is built while the setting is off.
 * Collision: the cars within 70 m are moving solids for you and your car (game-main's transitDynamic); they stop for you,
 * your car, other players, trams and buses; a car you drive into is bumped aside a little and honks.
 */
(function (root, factory) {
  root.GameTraffic = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const TR = () => window.Traffic;
  const REBUILD = 150, BOX = 420, NEAR_DRAW = 70, SOLID_R = 70, CAP = {car: 48, van: 24, far: 64, walk: 72, post: 64, glow: 320};
  const LIGHT_Y = {car: {head: .66, tail: .86, hw: .62, tw: .66}, van: {head: .78, tail: .95, hw: .68, tw: .78}};

  // A plain walker: legs, shoes, body, arms, hands, neck, head and hair; parts coloured in the shader (aPart 0 skin, 1 hair,
  // 2 jacket, 3 trousers, 4 shoes); aSwing ±1 the legs, ∓.8 the arms, about aPivot (hip / shoulder height). Faces -z.
  function walkerGeometry(T) {
    const pos = [], nor = [], part = [], swing = [], pivot = [];
    const add = (geo, x, y, z, p, sw = 0, pv = 0) => {
      const g = geo.index ? geo.toNonIndexed() : geo;g.translate(x, y, z);const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) {pos.push(P.getX(i), P.getY(i), P.getZ(i));nor.push(N.getX(i), N.getY(i), N.getZ(i));part.push(p);swing.push(sw);pivot.push(pv);}
      if (g !== geo) g.dispose();geo.dispose();
    };
    for (const s of [-1, 1]) {
      add(new T.BoxGeometry(.15, .86, .17), s * .1, .43, 0, 3, s, .88);
      add(new T.BoxGeometry(.13, .09, .27), s * .1, .045, -.045, 4, s, .88);
      add(new T.BoxGeometry(.1, .6, .12), s * .265, 1.15, 0, 2, -s * .8, 1.43);
      add(new T.BoxGeometry(.08, .1, .09), s * .265, .8, 0, 0, -s * .8, 1.43);
    }
    add(new T.BoxGeometry(.42, .62, .25), 0, 1.17, 0, 2);
    add(new T.CylinderGeometry(.05, .055, .1, 8), 0, 1.52, 0, 0);
    add(new T.SphereGeometry(.115, 10, 8), 0, 1.66, 0, 0);
    add(new T.SphereGeometry(.122, 10, 6, 0, Math.PI * 2, 0, Math.PI * .5), 0, 1.68, .015, 1);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    g.setAttribute('aPart', new T.Float32BufferAttribute(part, 1));g.setAttribute('aSwing', new T.Float32BufferAttribute(swing, 1));g.setAttribute('aPivot', new T.Float32BufferAttribute(pivot, 1));
    return g;
  }
  function walkerMaterial(T) {
    const m = new T.MeshStandardMaterial({vertexColors: true, roughness: .85, metalness: 0});
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart;attribute float aSwing;attribute float aPivot;attribute vec2 iWalk;attribute vec3 iJacket;attribute vec3 iLook;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (aSwing != 0.0) {float sw = aSwing * iWalk.y * sin(iWalk.x), c = cos(sw), sn = sin(sw), dy = transformed.y - aPivot, dz = transformed.z;
            transformed.y = aPivot + dy * c - dz * sn;transformed.z = dy * sn + dz * c;}`)
        .replace('#include <color_vertex>', `#include <color_vertex>
          {vec3 skinC = mix(vec3(.93, .76, .64), vec3(.30, .19, .13), iLook.x), hairC = mix(vec3(.80, .64, .40), vec3(.05, .04, .035), iLook.y);
          vec3 trouC = iLook.z < .45 ? mix(vec3(.09, .10, .12), vec3(.22, .23, .26), iLook.z / .45) : iLook.z < .8 ? vec3(.18, .25, .40) : vec3(.45, .40, .31);
          vec3 pc = aPart < .5 ? skinC : aPart < 1.5 ? hairC : aPart < 2.5 ? vec3(-1.0) : aPart < 3.5 ? trouC : vec3(.07);
          vColor.rgb = pc.r < 0.0 ? iJacket : pow(pc, vec3(2.2));}`);
    };
    m.customProgramCacheKey = () => 'traffic-walker-v1';
    return m;
  }
  // A traffic light: a grey pole and a dark head with three dark lamps facing -z (the lit lamp is a glow quad in front of it).
  function postGeometry(T) {
    const pos = [], nor = [], col = [], c = new T.Color();
    const add = (geo, x, y, z, hex) => {const g = geo.index ? geo.toNonIndexed() : geo;g.translate(x, y, z);const P = g.attributes.position, N = g.attributes.normal;c.setHex(hex);for (let i = 0; i < P.count; i++) {pos.push(P.getX(i), P.getY(i), P.getZ(i));nor.push(N.getX(i), N.getY(i), N.getZ(i));col.push(c.r, c.g, c.b);}if (g !== geo) g.dispose();geo.dispose();};
    add(new T.CylinderGeometry(.055, .065, 3.3, 8), 0, 1.65, 0, 0x5d6166);
    add(new T.BoxGeometry(.32, .98, .24), 0, 2.78, -.03, 0x1c1e21);
    add(new T.BoxGeometry(.5, .5, .03), 0, 2.78, .1, 0x2a2c2f);// the back plate
    for (const y of LAMPS) {const d = new T.CylinderGeometry(.1, .1, .02, 14);d.rotateX(Math.PI / 2);add(d, 0, y, -.155, 0x0d0e0f);const v = new T.CylinderGeometry(.12, .12, .12, 12, 1, true, -Math.PI / 2, Math.PI);v.rotateX(Math.PI / 2);add(v, 0, y + .02, -.21, 0x141517);}
    const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    return g;
  }
  const LAMPS = [3.08, 2.78, 2.48];// red, amber, green (top to bottom)

  function create({T, scene, world, fleet, transit, collision, vehicleWorld, walkWorld, ground, clock, audio, roads = [], selects = [], storage = null, hooks = {}}) {
    const lib = TR();if (!lib || !fleet || !fleet.model) return null;
    const toWorld = world.toWorld, toLocal = world.toLocal, OWNER = {traffic: true};
    // ---------- the setting ----------
    let amount = 'some';try {amount = lib.readAmount(storage && storage.getItem(lib.KEY));} catch {}
    const setAll = () => {for (const s of selects) if (s) s.value = amount;};
    function set(v) {
      const was = amount;amount = lib.readAmount(v);try {storage && storage.setItem(lib.KEY, amount);} catch {}setAll();
      if (amount === 'off') clear();else if (was === 'off' || amount !== was) sim.refill(2);
      return amount;
    }
    for (const s of selects) if (s) s.addEventListener('change', e => set(e.target.value));
    setAll();
    // ---------- roads: the static lists in a 200 m grid (main streets only), the tiles' as they come ----------
    const C = 200, ck = (i, j) => i * 73856093 ^ j * 19349663, index = new Map();
    roads.forEach((list, src) => {
      for (const w of list || []) {
        if (!lib.CLASS[w.k] || !w.p || w.p.length < 4) continue;
        let x0 = Infinity, s0 = Infinity, x1 = -Infinity, s1 = -Infinity;for (let i = 0; i < w.p.length; i += 2) {x0 = Math.min(x0, w.p[i]);x1 = Math.max(x1, w.p[i]);s0 = Math.min(s0, w.p[i + 1]);s1 = Math.max(s1, w.p[i + 1]);}
        const ref = {w, src, x0, s0, x1, s1};
        for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(s0 / C); j <= Math.floor(s1 / C); j++) {const k = ck(i, j);if (!index.has(k)) index.set(k, []);index.get(k).push(ref);}
      }
    });
    const tileWays = new Map();let dirty = false;
    function tile(f) {
      if (f.on && f.d && f.d.roads) {
        const list = [];
        for (const w of f.d.roads) if (lib.CLASS[w.k] && w.p && w.p.length >= 4) {let x0 = Infinity, s0 = Infinity, x1 = -Infinity, s1 = -Infinity;for (let i = 0; i < w.p.length; i += 2) {x0 = Math.min(x0, w.p[i]);x1 = Math.max(x1, w.p[i]);s0 = Math.min(s0, w.p[i + 1]);s1 = Math.max(s1, w.p[i + 1]);}list.push({w, src: 1000 + (typeof f.k === 'number' ? f.k : 0), x0, s0, x1, s1});}
        tileWays.set(f.k, list);
      } else tileWays.delete(f.k);
      dirty = true;
    }
    if (world.west) {world.west.onTile(tile);for (const A of world.west.tiles || []) if (A.level === 2 && A.d) tile({k: A.k, on: true, d: A.d});}
    // ---------- the simulation ----------
    const sim = new lib.Sim({seed: (Math.floor(clock() / 60000) ^ 261) >>> 0});
    let centre = null, buildT = 0, builds = 0, buildMs = 0;
    function rebuild(px, ps) {
      const t0 = performance.now(), box = {x0: px - BOX, s0: ps - BOX, x1: px + BOX, s1: ps + BOX}, seen = new Set(), ways = [];
      const take = r => {if (seen.has(r) || r.x1 < box.x0 || r.x0 > box.x1 || r.s1 < box.s0 || r.s0 > box.s1) return;seen.add(r);ways.push(r);};
      for (let i = Math.floor(box.x0 / C); i <= Math.floor(box.x1 / C); i++) for (let j = Math.floor(box.s0 / C); j <= Math.floor(box.s1 / C); j++) for (const r of index.get(ck(i, j)) || []) take(r);
      for (const list of tileWays.values()) for (const r of list) take(r);
      ways.sort((a, b) => a.src - b.src);
      const G = lib.build(ways.map(r => ({k: r.w.k, w: r.w.w, p: r.w.p, src: r.src})), {box, keepOut: hooks.keepOut ? hooks.keepOut() : []});
      sim.setGraph(G);centre = {x: px, s: ps};dirty = false;builds++;buildMs = performance.now() - t0;postsT = 0;
    }
    function clear() {
      sim.cars.length = 0;sim.walkers.length = 0;for (const m of Object.values(meshes)) if (m) {m.count = 0;m.visible = false;}solidList.length = 0;postSig = '';
    }
    // ---------- probes: is a lane / a pavement free of solids? ----------
    const P = {x: 0, z: 0};
    function probeLane(x, s, hx, hs) {
      // (a point 0.35 m towards the road's middle with the 1.25 m world: 0.9 m to the lane's outer side)
      const a = toWorld(x, s), b = toWorld(x + hx, s + hs), p = toWorld(x + hs * .35, s - hx * .35), y = ground(p.x, p.z, b.x - a.x, b.z - a.z);
      P.x = p.x;P.z = p.z;const W = vehicleWorld();
      if (!collision.hitsSolid(W, P, y + .35, y + 1.6, OWNER, false)) return true;
      if (collision.hitsSolid(W, P, y + .35, y + 1.6, OWNER, true)) return false;// a building, tree, wall, lamp post
      // only a moving thing: a tram or bus passing is no reason to leave the lane out
      return !!(transit && transit.pushOut && transit.pushOut(p.x, p.z, y, 1.3)) || false;
    }
    function probeWalk(x, s) {
      const p = toWorld(x, s), y = ground(p.x, p.z);P.x = p.x;P.z = p.z;
      return !collision.hitsSolid(walkWorld(), P, y + .25, y + 1.7, null, true);
    }
    // ---------- drawing ----------
    const group = new T.Group();group.name = 'Traffic and people (issue #261)';scene.add(group);
    const mat = fleet.material, hatch = fleet.model('hatch'), van = fleet.model('van'), types = window.GameParking ? window.GameParking.TYPES : {hatch: {L: 4.26, W: 1.8, H: 1.5}, van: {L: 5.05, W: 1.95, H: 1.98}};
    const DIM = {car: types.hatch, van: types.van};
    const meshes = {};
    const inst = (geo, material, cap, name, shadow = false) => {const m = new T.InstancedMesh(geo, material, cap);m.count = 0;m.visible = false;m.frustumCulled = false;m.castShadow = shadow;m.receiveShadow = true;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.name = name;group.add(m);return m;};
    meshes.car = inst(hatch.near, mat, CAP.car, 'Traffic: cars (near)', true);meshes.car.setColorAt(0, new T.Color(1, 1, 1));meshes.car.instanceColor.setUsage(T.DynamicDrawUsage);
    meshes.van = inst(van.near, mat, CAP.van, 'Traffic: vans (near)', true);meshes.van.setColorAt(0, new T.Color(1, 1, 1));meshes.van.instanceColor.setUsage(T.DynamicDrawUsage);
    meshes.far = inst(hatch.far, mat, CAP.far, 'Traffic: cars (far)');meshes.far.setColorAt(0, new T.Color(1, 1, 1));meshes.far.instanceColor.setUsage(T.DynamicDrawUsage);
    const wGeo = walkerGeometry(T), wMat = walkerMaterial(T);
    const iWalk = new T.InstancedBufferAttribute(new Float32Array(CAP.walk * 2), 2), iJacket = new T.InstancedBufferAttribute(new Float32Array(CAP.walk * 3), 3), iLook = new T.InstancedBufferAttribute(new Float32Array(CAP.walk * 3), 3);
    for (const a of [iWalk, iJacket, iLook]) a.setUsage(T.DynamicDrawUsage);
    wGeo.setAttribute('iWalk', iWalk);wGeo.setAttribute('iJacket', iJacket);wGeo.setAttribute('iLook', iLook);
    meshes.walk = inst(wGeo, wMat, CAP.walk, 'Traffic: walkers');// (no shadows: one draw call less each frame)
    meshes.post = inst(postGeometry(T), new T.MeshStandardMaterial({vertexColors: true, roughness: .55, metalness: .3}), CAP.post, 'Traffic: traffic lights', true);
    const glowMat = new T.MeshBasicMaterial({color: 0xffffff, toneMapped: false});glowMat.userData.noWorldLight = true;
    meshes.glow = inst(new T.PlaneGeometry(1, 1), glowMat, CAP.glow, 'Traffic: lamps');meshes.glow.setColorAt(0, new T.Color(1, 1, 1));meshes.glow.instanceColor.setUsage(T.DynamicDrawUsage);
    const M = new T.Matrix4(), M2 = new T.Matrix4(), Mb = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(0, 0, 0, 'YXZ'), V = new T.Vector3(), S = new T.Vector3(1, 1, 1), col = new T.Color();
    const COL = {head: new T.Color(1, .93, .78), tail: new T.Color(.8, .04, .03), brake: new T.Color(1, .06, .04), red: new T.Color(1, .08, .05), amber: new T.Color(1, .62, .05), green: new T.Color(.15, 1, .5)};
    const pose = (x, y, z, yaw, pitch, sx = 1, sy = 1, sz = 1) => {E.set(pitch, yaw, 0);Q.setFromEuler(E);V.set(x, y, z);S.set(sx, sy, sz);return M.compose(V, Q, S);};
    let glowN = 0;
    function glow(base, lx, ly, lz, back, w, h, c) {
      if (glowN >= CAP.glow) return;
      E.set(0, back ? 0 : Math.PI, 0);Q.setFromEuler(E);V.set(lx, ly, lz);S.set(w, h, 1);M2.compose(V, Q, S).premultiply(base);
      meshes.glow.setMatrixAt(glowN, M2);meshes.glow.setColorAt(glowN, c);glowN++;
    }
    // ---------- traffic light posts near you ----------
    let posts = [], postsT = 0, postSig = '';
    function placePosts(px, ps) {
      const G = sim.G;posts = [];if (!G) return;
      for (const n of G.nodes) {
        if (!n.signal || Math.hypot(n.x - px, n.s - ps) > 230) continue;
        for (const id of n.lanesIn) {
          const l = G.lanes[id];if (l.wrong) continue;
          const q = lib.pointAt(l.pts, l.c, l.L - l.r1, {}), kerb = l.w / 2 - l.off + .55, x = q.x - q.hs * kerb, s = q.s + q.hx * kerb;
          const p = toWorld(x, s), a = toWorld(x - q.hx, s - q.hs);// (it faces the cars coming: back along the lane)
          posts.push({node: n, lane: id, x: p.x, z: p.z, y: ground(p.x, p.z), yaw: Math.atan2(-(a.x - p.x), -(a.z - p.z)), d: Math.hypot(n.x - px, n.s - ps)});
        }
      }
      posts.sort((a, b) => a.d - b.d);if (posts.length > CAP.post) posts.length = CAP.post;
      // (only when they changed: the shadow cache draws the still shadows again when a still thing changes)
      const sig = posts.map(q => q.lane).sort((a, b) => a - b).join() + '/' + builds;if (sig === postSig) return;postSig = sig;
      posts.forEach((q, i) => meshes.post.setMatrixAt(i, pose(q.x, q.y, q.z, q.yaw, 0)));
      meshes.post.count = posts.length;meshes.post.visible = posts.length > 0;meshes.post.instanceMatrix.needsUpdate = true;
    }
    // ---------- obstacles (local frame) ----------
    let blockT = 0, blockList = [], closedT = 0, closedList = [];
    const circlesOf = (pts, y, kind, out, vx = 0, vs = 0) => {
      // a rectangle (4 world points) as circles along its long side
      const a = pts[0], b = pts[1], c = pts[2], d = pts[3], ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z);
      const [p0, p1, w] = ab > bc ? [{x: (a.x + d.x) / 2, z: (a.z + d.z) / 2}, {x: (b.x + c.x) / 2, z: (b.z + c.z) / 2}, bc] : [{x: (a.x + b.x) / 2, z: (a.z + b.z) / 2}, {x: (c.x + d.x) / 2, z: (c.z + d.z) / 2}, ab];
      const L = Math.hypot(p1.x - p0.x, p1.z - p0.z), r = w / 2, n = Math.max(1, Math.ceil((L - w) / (r * 1.4)) + 1);
      for (let i = 0; i < n; i++) {const t = n === 1 ? .5 : (r + (L - w) * i / (n - 1)) / (L || 1), x = p0.x + (p1.x - p0.x) * t, z = p0.z + (p1.z - p0.z) * t, l = toLocal(x, z);out.push({x: l.x, s: l.s, y, r: r + .1, vx, vs, kind});}
    };
    function obstacles(player, dt) {
      const out = [], pl = player;
      if (pl.mode === 'foot' || pl.mode === 'sit') {const l = toLocal(pl.x, pl.z);out.push({x: l.x, s: l.s, y: pl.feet, r: .45, vx: 0, vs: 0, kind: 'player'});}
      else if (pl.mode === 'vehicle' && pl.vehicle && !(pl.vehicle.aircraft && !pl.vehicle.grounded)) {
        const v = pl.vehicle, f = v.footprint && v.footprint();if (f && f.points) {const fw = {x: -Math.sin(v.yaw) * v.speed, z: -Math.cos(v.yaw) * v.speed}, a = toLocal(0, 0), b = toLocal(fw.x, fw.z);circlesOf(f.points, v.y, 'playerCar', out, b.x - a.x, b.s - a.s);}
      }
      if (hooks.others) for (const o of hooks.others()) {const l = toLocal(o.x, o.z);out.push({x: l.x, s: l.s, y: o.y, r: o.r || .5, vx: 0, vs: 0, kind: 'other'});}
      if (transit && transit.footprints) for (const sol of transit.footprints()) if (sol.points) circlesOf(sol.points, sol.minY + .3, 'transit', out);
      if ((blockT -= dt) <= 0 && hooks.blockers) {
        blockT = .5;blockList = [];const me = toWorld(sim.env ? sim.env.px : 0, sim.env ? sim.env.ps : 0);
        for (const f of hooks.blockers() || []) {if (!f || !f.points || f.owner === pl.vehicle) continue;const p = f.points[0];if (Math.hypot(p.x - me.x, p.z - me.z) > 200) continue;circlesOf(f.points, f.minY + .2, 'vehicle', blockList);}
      }
      for (const o of blockList) out.push(o);
      // a street closed for a while (the 17 May parade's route): circles along it near you, so the cars stop before it
      if ((closedT -= dt) <= 0 && hooks.closed) {
        closedT = 1;closedList = [];const me = sim.env || {px: 0, ps: 0};
        for (const c of hooks.closed() || []) for (let i = 0; i + 1 < c.p.length; i += 2) {
          const x = c.p[i], s = c.p[i + 1];if (Math.hypot(x - me.px, s - me.ps) > 220) continue;
          const r = Math.max(4, Array.isArray(c.hw) ? c.hw[i >> 1] || 6 : c.hw || 6);closedList.push({x, s, r, vx: 0, vs: 0, kind: 'closed'});
        }
      }
      for (const o of closedList) out.push(o);
      return out;
    }
    // ---------- one frame ----------
    const frustum = new T.Frustum(), PM = new T.Matrix4(), sphere = new T.Sphere(new T.Vector3(), 4);
    let camY = 0, hornT = 0, bumpT = 0;const solidList = [];
    const env = {t: 0, px: 0, ps: 0, obstacles: [], cars: 0, walkers: 0, pyOk: true, car: false, carSpeed: 0, quiet: false,
      visible: (x, s) => {const p = toWorld(x, s);sphere.center.set(p.x, camY - 1.5, p.z);return frustum.intersectsSphere(sphere);},
      probeLane, probeWalk,
      horn: c => {
        if (!audio || hornT > 0) return;hornT = 2.5;
        const p = toWorld(c.x, c.s), cam = env.cam, d = Math.hypot(p.x - cam.position.x, p.z - cam.position.z);if (d > 60) return;
        const r = {x: Math.cos(cam.rotation.y), z: -Math.sin(cam.rotation.y)}, pan = Math.max(-1, Math.min(1, ((p.x - cam.position.x) * r.x + (p.z - cam.position.z) * r.z) / Math.max(4, d)));
        audio.sfx('horn', {gain: Math.max(.15, .7 - d / 90), pan});
      }};
    function update(dt, camera) {
      if (amount === 'off') {if (audio && audio.passBy) audio.passBy('car', null);return;}
      const pl = hooks.player ? hooks.player() : null;if (!pl) return;
      env.cam = camera;camY = camera.position.y;hornT -= dt;bumpT -= dt;
      PM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);frustum.setFromProjectionMatrix(PM);
      const here = pl.mode === 'vehicle' && pl.vehicle ? pl.vehicle : pl, me = toLocal(here.x, here.z);
      // (flying high or deep under the ground: the traffic round the spot below you)
      if (!centre || Math.hypot(me.x - centre.x, me.s - centre.s) > REBUILD || (dirty && (buildT -= dt) <= 0)) {rebuild(me.x, me.s);buildT = 1.5;if (!sim.cars.length && !sim.walkers.length) sim.refill(3);}
      const L = hooks.light ? hooks.light() : null, W = hooks.weather ? hooks.weather() : null;
      const wet = W && (W.kind === 'rain' || W.kind === 'sleet') ? Math.min(1, .4 + (W.intensity || 0)) : 0, snow = W && W.kind === 'snow' ? Math.min(1, .4 + (W.intensity || 0)) : 0;
      const want = lib.targets(amount, {day: L ? L.day : 1, rain: wet, snow});
      env.t = clock() / 1000;env.px = me.x;env.ps = me.s;env.cars = want.cars;env.walkers = want.walkers;env.quiet = !!(hooks.quiet && hooks.quiet());
      env.pyOk = pl.mode === 'foot';env.car = pl.mode === 'vehicle';env.carSpeed = pl.mode === 'vehicle' && pl.vehicle ? Math.abs(pl.vehicle.speed || 0) : 0;
      env.obstacles = obstacles(pl, dt);
      sim.validate(env, sim.fresh > 0 ? 800 : 300);
      sim.step(dt, env);
      bump(pl);
      draw(camera, L && L.lights > 0, dt);
    }
    // You drove into a car: it is pushed aside a little (and eases back into its lane) and honks.
    function bump(pl) {
      if (pl.mode !== 'vehicle' || !pl.vehicle || pl.vehicle.aircraft) return;
      const v = pl.vehicle, sp = Math.abs(v.speed || 0);if (sp < 1.2) return;
      const l = toLocal(v.x, v.z), r = (v.width || 1.8) / 2 + 1.05, fl = toLocal(v.x - Math.sin(v.yaw) * (v.length || 4) / 2, v.z - Math.cos(v.yaw) * (v.length || 4) / 2);
      for (const c of sim.cars) {
        const d = Math.min(Math.hypot(c.x - l.x, c.s - l.s), Math.hypot(c.x - fl.x, c.s - fl.s));if (d > r + .25) continue;
        const nx = (c.x - fl.x) / (Math.hypot(c.x - fl.x, c.s - fl.s) || 1), ns = (c.s - fl.s) / (Math.hypot(c.x - fl.x, c.s - fl.s) || 1), k = Math.min(.9, .12 * sp);
        c.bx += nx * k;c.bs += ns * k;c.v = 0;c.wait = 4;c.stuck = 0;
        if (bumpT <= 0 && audio) {bumpT = .8;audio.sfx(sp > 7 ? 'crash' : 'thud', {gain: Math.min(1, .3 + sp / 12)});}
        if (env.horn && c.horn <= 0) {c.horn = 6;env.horn(c);}
      }
    }
    const tmpW = {x: 0, z: 0};
    function worldHeading(x, s, hx, hs) {const a = toWorld(x, s), b = toWorld(x + hx, s + hs);tmpW.x = b.x - a.x;tmpW.z = b.z - a.z;return a;}
    function draw(camera, night, dt) {
      const cx = camera.position.x, cz = camera.position.z;let nCar = 0, nVan = 0, nFar = 0;glowN = 0;solidList.length = 0;
      let nd = 45, near = null;// the moving car nearest to you, for its sound (issue #324)
      for (const c of sim.cars) {
        const p = worldHeading(c.x, c.s, c.hx, c.hs), fx = tmpW.x, fz = tmpW.z, yaw = Math.atan2(-fx, -fz), d = Math.hypot(p.x - cx, p.z - cz), dim = DIM[c.type];
        if (d < nd && c.v > .5) {const k = c.v / (Math.hypot(fx, fz) || 1);nd = d;near = {x: p.x, z: p.z, vx: fx * k, vz: fz * k, kind: c.type === 'van' ? 'van' : 'car'};}
        c.y = ground(p.x, p.z, fx, fz);
        let pitch = 0;if (d < NEAR_DRAW + 20) {const yf = ground(p.x + fx * 1.6, p.z + fz * 1.6, fx, fz), yb = ground(p.x - fx * 1.6, p.z - fz * 1.6, fx, fz);if (Math.abs(yf - yb) < 1.2) pitch = Math.atan2(yf - yb, 3.2);}
        const base = Mb.copy(pose(p.x, c.y, p.z, yaw, pitch));col.setHex(c.col);
        if (d < NEAR_DRAW) {const m = c.type === 'van' ? meshes.van : meshes.car, i = c.type === 'van' ? nVan++ : nCar++;if (i < (c.type === 'van' ? CAP.van : CAP.car)) {m.setMatrixAt(i, base);m.setColorAt(i, col);}}
        else if (nFar < CAP.far) {meshes.far.setMatrixAt(nFar, c.type === 'van' ? pose(p.x, c.y, p.z, yaw, pitch, 1.05, 1.3, 1.18) : base);meshes.far.setColorAt(nFar, col);nFar++;}
        // lamps: head and tail lights at night, brake lights when braking
        if (d < 160 && (night || c.brake)) {
          const LY = LIGHT_Y[c.type], hl = dim.L / 2 + .015;
          // (at night a lamp keeps a least size on the screen, as a glare would: bigger quads further off)
          const k = night ? Math.min(3, Math.max(1.35, d / 14)) : 1;
          if (night) for (const sx of [-1, 1]) glow(base, sx * LY.hw, LY.head, -hl, false, .26 * k, .12 * k, COL.head);
          const tc = c.brake ? COL.brake : COL.tail;for (const sx of [-1, 1]) glow(base, sx * LY.tw, LY.tail, hl, true, .2 * k, .13 * k, tc);
        }
        // a solid for you and your car
        if (d < SOLID_R) {
          const hw = dim.W / 2, hlen = dim.L / 2, r = {x: -fz, z: fx}, f = {x: fx, z: fz};
          solidList.push({points: [[hlen, hw], [hlen, -hw], [-hlen, -hw], [-hlen, hw]].map(([a, b]) => ({x: p.x + f.x * a + r.x * b, z: p.z + f.z * a + r.z * b})), minY: c.y - .2, maxY: c.y + dim.H, kind: 'traffic', owner: OWNER, traffic: c.id});
        }
      }
      if (audio && audio.passBy) audio.passBy('car', near, camera);
      for (const [m, n] of [[meshes.car, nCar], [meshes.van, nVan], [meshes.far, nFar]]) {m.count = n;m.visible = n > 0;if (n) {m.instanceMatrix.needsUpdate = true;m.instanceColor.needsUpdate = true;}}
      // walkers
      let nW = 0;const a = iWalk.array, jk = iJacket.array, lk = iLook.array;
      for (const w of sim.walkers) {
        if (nW >= CAP.walk) break;
        const p = worldHeading(w.x, w.s, w.hx, w.hs), d = Math.hypot(p.x - cx, p.z - cz);if (d > 110) continue;
        w.y = ground(p.x, p.z);meshes.walk.setMatrixAt(nW, pose(p.x, w.y, p.z, Math.atan2(-tmpW.x, -tmpW.z), 0, w.size, w.size, w.size));
        a[nW * 2] = w.phase;a[nW * 2 + 1] = Math.min(1, w.v / 1.3) * .42;
        col.setHex(w.jacket);jk[nW * 3] = col.r;jk[nW * 3 + 1] = col.g;jk[nW * 3 + 2] = col.b;lk[nW * 3] = w.skin;lk[nW * 3 + 1] = w.hair;lk[nW * 3 + 2] = w.legs;
        nW++;
      }
      meshes.walk.count = nW;meshes.walk.visible = nW > 0;if (nW) {meshes.walk.instanceMatrix.needsUpdate = true;iWalk.needsUpdate = true;iJacket.needsUpdate = true;iLook.needsUpdate = true;}
      // traffic lights: the posts every few seconds, the lit lamps every frame
      if ((postsT -= dt) <= 0) {postsT = 2;placePosts(env.px, env.ps);}
      for (let i = 0; i < posts.length; i++) {
        const q = posts[i], st = lib.signalState(sim.G, q.node, q.lane, env.t), base = Mb.copy(pose(q.x, q.y, q.z, q.yaw, 0));
        const toGreen = st === 2 && lib.signalState(sim.G, q.node, q.lane, env.t + 2) === 0;
        if (st === 2 || toGreen) glow(base, 0, LAMPS[0], -.172, false, .19, .19, COL.red);
        if (st === 1 || toGreen) glow(base, 0, LAMPS[1], -.172, false, .19, .19, COL.amber);
        if (st === 0) glow(base, 0, LAMPS[2], -.172, false, .19, .19, COL.green);
      }
      meshes.glow.count = glowN;meshes.glow.visible = glowN > 0;if (glowN) {meshes.glow.instanceMatrix.needsUpdate = true;meshes.glow.instanceColor.needsUpdate = true;}
    }
    const api = {
      update, set, group,
      get amount() {return amount;},
      // the cars near you as moving solids (game-main's transitDynamic)
      solids: () => amount === 'off' ? [] : solidList,
      sim, meshes,
      stats: () => ({amount, cars: sim.cars.length, walkers: sim.walkers.length, builds, buildMs: Math.round(buildMs * 10) / 10, edges: sim.G ? sim.G.edges.length : 0,
        signals: sim.G ? sim.G.nodes.filter(n => n.signal).length : 0, posts: posts.length, queue: sim.queue ? sim.queue.length : 0, ...sim.stats,
        drawn: {car: meshes.car.count, van: meshes.van.count, far: meshes.far.count, walk: meshes.walk.count, post: meshes.post.count, glow: meshes.glow.count}}),
      // test handle: what each car is doing near a world point
      near: (x, z, r = 40) => {const l = toLocal(x, z);return sim.cars.filter(c => Math.hypot(c.x - l.x, c.s - l.s) < r).map(c => ({id: c.id, v: +c.v.toFixed(2), why: c.why, type: c.type, d: +Math.hypot(c.x - l.x, c.s - l.s).toFixed(1), ...toWorld(c.x, c.s)}));},
      rebuild: () => {centre = null;}
    };
    return api;
  }
  return {create, walkerGeometry, postGeometry};
});

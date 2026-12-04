/* Your dog (issue #260, idea 43): the model, how it moves, the walk, fetch, the lead, the pet shops and other players' dogs.
 * The pure part (breeds, gaits, the trail, the save, the online numbers) is pets.js (window.Pets).
 *
 * GamePets.model(T, breed, coat) -> Dog model {group, root, pose({gait, phase, speed, sit, look, wag, carry, dt}), setCarry(kind),
 *   mouth (Object3D), collar, dispose()}. Per bone one merged mesh with vertex colours (body, neck and head, 4 upper legs,
 *   4 lower legs with paws, 2 tail pieces: 12 meshes, one shared material); geometries cached per breed and coat.
 * GamePets.create({T, lib, scene, world, collision, walkWorld, audio, avatars, store, hooks}) -> {tick(dt, ctx), input(input, ctx),
 *   prompt(player), placePrompt, netState(), remotes(list, dt, camera), poi(), dog (or null), own, give(breed, coat, name), test}
 *   (wiring and controls: see docs/HANDOFF.md "A dog, tattoos and nails, the gym").
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GamePets = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const P = () => (typeof window !== 'undefined' ? window : globalThis).Pets;
  const PI = Math.PI;

  // ---------- The model ----------
  const CACHE = new WeakMap();// T -> {material, geos: Map}
  function kitFor(T) {
    if (!CACHE.has(T)) CACHE.set(T, {material: new T.MeshStandardMaterial({vertexColors: true, roughness: .88, metalness: 0}), geos: new Map(),
      ball: new T.MeshStandardMaterial({color: 0xd7e84a, roughness: .7}), stick: new T.MeshStandardMaterial({color: 0x6b4a2e, roughness: .95}),
      ballGeo: new T.SphereGeometry(.033, 12, 9), stickGeo: new T.CylinderGeometry(.013, .016, .42, 6).rotateZ(PI / 2)});
    return CACHE.get(T);
  }
  // Merge parts [{g (BufferGeometry), c (hex colour), m (Matrix4 | null)}] into one geometry with vertex colours. A little noise
  // in the colour (fur), lighter on what faces up and darker below.
  function mergeParts(T, parts, seed) {
    let n = 0, ni = 0;const geos = parts.map(p => {const g = p.g.index ? p.g : p.g;if (p.m) g.applyMatrix4(p.m);n += g.attributes.position.count;ni += g.index ? g.index.count : g.attributes.position.count;return g;});
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = new (n > 65535 ? Uint32Array : Uint16Array)(ni);
    let o = 0, oi = 0, s = seed >>> 0;const rnd = () => {s = (s * 1664525 + 1013904223) >>> 0;return s / 4294967296;};
    const c = new T.Color();
    geos.forEach((g, k) => {
      const P0 = g.attributes.position, N0 = g.attributes.normal, base = o;c.setHex(parts[k].c);c.convertSRGBToLinear && false;
      for (let i = 0; i < P0.count; i++) {
        pos.set([P0.getX(i), P0.getY(i), P0.getZ(i)], (o + i) * 3);const ny = N0.getY(i);nor.set([N0.getX(i), ny, N0.getZ(i)], (o + i) * 3);
        const f = (parts[k].flat ? 1 : .9 + .16 * ny) * (1 + (rnd() - .5) * (parts[k].flat ? 0 : .08));
        col.set([c.r * f, c.g * f, c.b * f], (o + i) * 3);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.getX(i) + base;else for (let i = 0; i < P0.count; i++) idx[oi++] = base + i;
      o += P0.count;g.dispose();
    });
    const out = new T.BufferGeometry();out.setAttribute('position', new T.BufferAttribute(pos, 3));out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('color', new T.BufferAttribute(col, 3));out.setIndex(new T.BufferAttribute(idx, 1));out.computeBoundingSphere();out.userData.shared = true;return out;
  }
  // The shapes of one breed and coat, in the frames of its bones (made once, shared by every dog of that look).
  function dogGeos(T, bi, ci) {
    const K = kitFor(T), key = bi + ':' + ci;if (K.geos.has(key)) return K.geos.get(key);
    const B = P().BREEDS[bi], [, main, under, dark, pat] = B.coats[ci], s = B.H / .56, R = B.R, L = B.L, hd = B.head, lr = B.leg;
    const M4 = () => new T.Matrix4(), comp = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
    const sph = (r, w = 14, h = 10) => new T.SphereGeometry(r, w, h), cap = (r, len, rs = 12) => new T.CapsuleGeometry(r, len, 4, rs);
    const U = pat === 'belly' || pat === 'collie' || pat === 'saddle' || pat === 'tan' ? under : main;// chest / belly colour
    const legLow = pat === 'collie' || pat === 'tan' || pat === 'saddle' ? under : main, muzz = pat === 'collie' || pat === 'tan' ? under : pat === 'saddle' ? 0x55524c : main;
    const ty = B.H - R, legTop = ty - .02 * s;// the spine's axis; the shoulder and hip joints
    // Body: the barrel along z, a deeper chest in front, the haunches behind, a belly tuck.
    const body = [
      {g: cap(R, L * .78, 16).rotateX(PI / 2), c: main, m: comp(0, ty, .02, 0, 0, 0, 1, .96, 1)},
      {g: sph(R * 1.02, 16, 12), c: main, m: comp(0, ty - R * .15, -L * .36, 0, 0, 0, .98, 1.14, 1.15)},
      {g: sph(R * .9, 14, 10), c: U, m: comp(0, ty - R * .5, -L * .38, 0, 0, 0, .8, 1.0, 1.05)},// the chest (front, lower)
      {g: sph(R * .7, 12, 8), c: main, m: comp(0, ty + R * .02, L * .4, 0, 0, 0, 1.25, 1.12, 1.1)},// the rump
      {g: cap(R * .62, L * .45, 12).rotateX(PI / 2), c: U, m: comp(0, ty - R * .5, L * .02, 0, 0, 0, 1, .8, 1)}// the belly
    ];
    if (pat === 'saddle') body.push({g: cap(R * .7, L * .6, 12).rotateX(PI / 2), c: 0x56554f, m: comp(0, ty + R * .45, .0, 0, 0, 0, 1.15, .6, 1)});
    // Neck and head, in the head pivot's frame (at the top of the chest): the neck goes up and forward to the skull.
    const nk = .17 * s, hy = nk * .95, hz = -nk * .75, mz = hz - hd * .7 - B.snout * .3;// mz: the muzzle's middle
    const head = [
      {g: cap(R * .62, nk * .9, 12), c: main, m: comp(0, nk * .45, -nk * .35, -.75, 0, 0, 1, 1, .95)},
      {g: sph(R * .58, 12, 8), c: pat === 'collie' ? under : main, m: comp(0, nk * .1, -nk * .5, 0, 0, 0, 1, .9, 1)},// throat / ruff
      {g: sph(hd, 16, 12), c: main, m: comp(0, hy, hz, 0, 0, 0, .95, .9, 1.05)},
      {g: sph(hd * .55, 12, 9), c: main, m: comp(0, hy - hd * .2, hz - hd * .6, 0, 0, 0, .9, .8, 1)},// the stop: skull into muzzle
      {g: cap(hd * .58, B.snout * .5, 12).rotateX(PI / 2), c: muzz, m: comp(0, hy - hd * .3, mz, .1, 0, 0, 1, .8, 1)},
      {g: sph(hd * .21, 10, 8), c: dark, m: comp(0, hy - hd * .2, mz - B.snout * .25 - hd * .5, 0, 0, 0, 1.2, .85, .8), flat: true},// nose
      {g: new T.SphereGeometry(hd * .52, 10, 6, 0, PI * 2, PI * .5, PI * .5), c: muzz, m: comp(0, hy - hd * .46, mz + hd * .1, 0, 0, 0, .92, .5, 1.25)},// lower jaw
      {g: new T.TorusGeometry(R * .66, .012 * s + .006, 6, 18), c: 0xb3261e, m: comp(0, nk * .2, -nk * .2, PI / 2 - .7, 0, 0), flat: true}// the collar
    ];
    for (const e of [-1, 1]) {
      head.push({g: sph(hd * .14, 8, 6), c: 0x120c08, m: comp(e * hd * .42, hy + hd * .22, hz - hd * .8, 0, 0, 0), flat: true});// eyes
      if (pat === 'tan') head.push({g: sph(hd * .1, 6, 5), c: under, m: comp(e * hd * .4, hy + hd * .45, hz - hd * .72)});
      if (B.ears === 'drop') head.push({g: sph(hd * .62, 10, 8), c: pat === 'belly' ? main : main, m: comp(e * hd * .86, hy - hd * .2, hz + hd * .12, 0, 0, e * .25, .24, 1.05, .72)});
      else if (B.ears === 'prick') head.push({g: new T.ConeGeometry(hd * .38, hd * .95, 8), c: pat === 'saddle' ? 0x3a3936 : main, m: comp(e * hd * .5, hy + hd * 1.05, hz + hd * .05, -.1, 0, -e * .22, 1, 1, .5)});
      else head.push({g: sph(hd * .5, 10, 8), c: main, m: comp(e * hd * .78, hy + hd * .62, hz + hd * .12, -.2, 0, -e * .75, .3, .95, .7)});// semi-prick: up and out, the tip folds
    }
    // Legs: upper and lower lengths so the paws stand on the ground; the paw in the lower piece.
    const up = legTop * .5, lo = legTop * .5 - lr * .6;
    const fUp = [{g: cap(lr * 1.4, up * .8, 10), c: main, m: comp(0, -up * .5, 0)}, {g: sph(lr * 1.6, 10, 8), c: main, m: comp(0, -.01 * s, .005, 0, 0, 0, 1, 1.4, 1.3)}];
    const fLo = [{g: cap(lr * 1.08, lo * .85, 10), c: legLow, m: comp(0, -lo * .5, 0)}, {g: sph(lr * 1.15, 10, 8), c: legLow, m: comp(0, -lo - lr * .25, -lr * .45, 0, 0, 0, 1.05, .62, 1.5)}];
    const hUp = [{g: cap(lr * 1.7, up * .7, 10), c: main, m: comp(0, -up * .45, 0, 0, 0, 0, 1, 1, 1.15)}];
    const hLo = [{g: cap(lr * .95, lo * .85, 10), c: legLow, m: comp(0, -lo * .5, 0)}, {g: sph(lr * 1.15, 10, 8), c: legLow, m: comp(0, -lo - lr * .25, -lr * .5, 0, 0, 0, 1.05, .62, 1.5)}];
    // Tail: two pieces from the base (in the tail pivot's frame: it points back, +z).
    const tl = (B.tail === 'thin' ? .2 : B.tail === 'curl' ? .2 : .26) * s, tr = B.tail === 'brush' ? .045 * s : B.tail === 'otter' ? .036 * s : B.tail === 'curl' ? .04 * s : .018 * s + .004;
    const tip = pat === 'collie' ? under : main;
    const t1 = [{g: cap(tr, tl * .5, 8), c: main, m: comp(0, 0, tl * .3, PI / 2, 0, 0)}], t2 = [{g: cap(tr * (B.tail === 'brush' ? 1.05 : .75), tl * .45, 8), c: tip, m: comp(0, 0, tl * .26, PI / 2, 0, 0)}];
    const seed = bi * 97 + ci * 13 + 5;
    const out = {body: mergeParts(T, body, seed), head: mergeParts(T, head, seed + 1), fUp: mergeParts(T, fUp, seed + 2), fLo: mergeParts(T, fLo, seed + 3), hUp: mergeParts(T, hUp, seed + 4),
      hLo: mergeParts(T, hLo, seed + 5), t1: mergeParts(T, t1, seed + 6), t2: mergeParts(T, t2, seed + 7), dims: {ty, legTop, up, lo, nk, hy, hz, tl, s, R, L, hd}};
    K.geos.set(key, out);return out;
  }
  // A dog: root (on the ground, faces -z) > body (pitches about the hips when sitting) > head pivot, legs, tail.
  function model(T, bi, ci, {shadow = true} = {}) {
    const K = kitFor(T), G = dogGeos(T, bi, ci), D = G.dims, B = P().BREEDS[bi];
    const mesh = (geo, parent, x = 0, y = 0, z = 0) => {const m = new T.Mesh(geo, K.material);m.position.set(x, y, z);m.castShadow = shadow;parent.add(m);return m;};
    const group = new T.Group(), hip = new T.Group(), body = new T.Group();group.add(hip);hip.position.set(0, D.ty, D.L * .36);hip.add(body);body.position.set(0, -D.ty, -D.L * .36);
    mesh(G.body, body);
    const headPivot = new T.Group();headPivot.position.set(0, D.ty + D.R * .35, -D.L * .5);body.add(headPivot);mesh(G.head, headPivot);
    const legs = [];
    for (const [k, front, sx] of [[0, true, -1], [1, true, 1], [2, false, -1], [3, false, 1]]) {
      const top = new T.Group();top.position.set(sx * D.R * .55, D.legTop, front ? -D.L * .31 : D.L * .36);body.add(top);mesh(front ? G.fUp : G.hUp, top);
      const knee = new T.Group();knee.position.set(0, -D.up, 0);top.add(knee);mesh(front ? G.fLo : G.hLo, knee);
      legs.push({top, knee, front});
    }
    const tail = new T.Group();tail.position.set(0, D.ty + D.R * .55, D.L * .5 + D.R * .35);body.add(tail);mesh(G.t1, tail);
    const tail2 = new T.Group();tail2.position.set(0, 0, D.tl * .55);tail.add(tail2);mesh(G.t2, tail2);
    // The mouth (a ball or a stick goes here): in the head pivot's frame, just behind the nose.
    const mouth = new T.Group();mouth.position.set(0, D.hy - D.hd * .48, D.hz - D.hd * .7 - B.snout * .5);headPivot.add(mouth);
    let carried = null;
    function setCarry(kind) {
      if (carried) {mouth.remove(carried);carried = null;}
      if (kind === 'ball') carried = new T.Mesh(K.ballGeo, K.ball);else if (kind === 'stick') carried = new T.Mesh(K.stickGeo, K.stick);
      if (carried) {carried.castShadow = shadow;mouth.add(carried);}
    }
    // Poses. The hind legs rest bent (thigh forward, hock back); a sitting dog pitches up about its hips onto its rump.
    const REST_H = [.32, -.78], st = {sit: 0, wagT: 0, phase: 0};
    function pose({gait = 'stand', phase = 0, sit = false, look = 0, lookUp = 0, wag = .5, dt = 0, sniff = 0, pull = 0}) {
      const PS = P(), G2 = PS.GAITS[gait];st.sit += ((sit ? 1 : 0) - st.sit) * Math.min(1, dt * 5);const S = st.sit;
      const pitch = .62 * S, drop = (D.legTop - .02) * .78 * S;// sitting: the front comes up, the rump goes down
      hip.rotation.x = pitch + (gait === 'gallop' ? Math.sin(phase * 2 * PI) * .07 : 0) - pull * .05;
      group.children[0].position.y = D.ty - drop + (G2 && !S ? Math.abs(Math.sin(phase * 2 * PI * 2)) * G2.bob * D.s : 0);
      legs.forEach((l, k) => {
        const a = G2 && S < .5 ? PS.legAngles(gait, phase, k) : {upper: 0, lower: 0};
        if (l.front) {l.top.rotation.x = -pitch * (1 - .1 * S) + a.upper;l.knee.rotation.x = -a.lower + .05;}
        else {
          // sitting: the thigh folds forward along the ground, the hock lies flat behind it
          l.top.rotation.x = REST_H[0] * (1 - S) + 1.25 * S + a.upper;l.knee.rotation.x = REST_H[1] * (1 - S) - 2.35 * S - a.lower;
        }
      });
      // Head: looks (yaw) and up / down; sniffs low; a sitting dog holds its head up.
      headPivot.rotation.set(-.12 * S + lookUp - sniff * .9 - pitch * .55, look, 0);
      // Tail: up and wagging when happy, low when sniffing; a curl tail stands over the back.
      st.wagT += dt * (4 + wag * 9);const w = Math.sin(st.wagT * 2 * PI / 2.2) * (.25 + .55 * wag);
      if (B.tail === 'curl') {tail.rotation.set(-2.2, w * .3, 0);tail2.rotation.set(-1.4, 0, 0);}
      else {const up = B.tail === 'otter' ? .35 : B.tail === 'thin' ? .15 : .1;tail.rotation.set(-(up + wag * .45) + sniff * .3 + S * .9 + (gait === 'gallop' ? .2 : 0), w, 0);tail2.rotation.set(B.tail === 'brush' ? .35 : -.1, w * .6, 0);}
    }
    pose({});
    return {group, hip, body, headPivot, legs, tail, mouth, setCarry, pose, breed: B, dims: D,
      dispose() {setCarry(null);}};// the geometries and the material are shared (cached per breed and coat)
  }
  // ---------- Your dog in the game ----------
  // hooks: player, groundAt(x, z, y), surfaceAt(x, z), indoors(), home() -> {x, y, z} (the street door of 17A), notice(t, s), pay(v),
  //   money(), kr(v), menu (lic.menu), places(), l1Busy() (L1 is the torch underground), parks (PETS.parks), toWorld(x, s),
  //   room(x0, z0, x1, z1, y) (a dog can walk from you to the spot: a floor within a step, no solid on the way; the walking collision), traffic(x, z) (world.trafficDistance: under 1 is on the road).
  const AWAY = new Set(['vehicle', 'passenger', 'transit', 'jumpseat', 'skydive', 'kayak']);// the dog waits at home meanwhile
  function create({T, scene, audio, store = localStorage, hooks = {}}) {
    const PS = P(), H = hooks;
    const sfx = (n, g = 1, at) => {if (!audio || !audio.sfx) return;let gain = g;if (at && H.player) {const d = Math.hypot(at.x - H.player.x, at.z - H.player.z);gain *= Math.max(0, 1 - d / 40);if (gain < .03) return;}audio.sfx(n, {gain});};
    const say = (t, s = 4) => {if (H.notice) H.notice(t, s);};
    const KR = v => H.kr ? H.kr(v) : `${Math.round(v)} kr`;
    let saved = PS.newState();
    const read = () => {let t = null;try {t = store.getItem(PS.KEY);} catch {}saved = PS.load(t);};
    const write = () => {try {store.setItem(PS.KEY, PS.save(saved));} catch {}};
    read();
    const nameOf = d => d ? PS.NAMES[d.name] : '';
    // The dog parks (pets-data.js): their rings in world x, z.
    const parks = (H.parks || []).map(([name, cx, cs, ring]) => {const w = [];for (let i = 0; i + 1 < ring.length; i += 2) {const p = H.toWorld(ring[i] / 10, ring[i + 1] / 10);w.push([p.x, p.z]);}const c = H.toWorld(cx, cs);return {name: name || 'Dog park', cx, cs, c, ring: w};});
    const inRing = (x, z, r) => {let a = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const [xi, zi] = r[i], [xj, zj] = r[j];if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) a = !a;}return a;};
    const parkAt = (x, z) => parks.find(p => Math.hypot(p.c.x - x, p.c.z - z) < 300 && inRing(x, z, p.ring)) || null;

    // ---------- The dog: its model and where it is ----------
    const trail = new PS.Trail(.35, 160);
    const D = {m: null, x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, ti: 0, mode: 'follow', free: false, freeT: 0, idle: 0, roam: null, sniff: 0, wag: .6, look: 0, home: false, sit: false, zoom: 0, zoomA: 0, bark: 8, carry: null, held: 0, pvx: 0, pvz: 0, lpx: null, lpz: 0, side: 1, sideT: 0, heelT: 0, roomT: 0, blocked: false, glance: 3, sitGo: null};
    const ballMesh = {ball: null, stick: null};
    const toy = {kind: 'ball', on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rest: false, t: 0, mesh: null, fetches: 0};
    function makeDog() {
      dropDog();const d = saved.dog;if (!d) return;
      D.m = model(T, d.breed, d.coat);scene.add(D.m.group);D.m.group.visible = false;D.breed = PS.BREEDS[d.breed];
    }
    function dropDog() {if (D.m) {scene.remove(D.m.group);D.m.dispose();D.m = null;}}
    // The lead: a line from your hand to the collar, sagging when slack.
    const leadGeo = new T.BufferGeometry(), LN = 12;leadGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(LN * 3), 3));
    const lead = new T.Line(leadGeo, new T.LineBasicMaterial({color: 0xb3261e}));lead.frustumCulled = false;lead.visible = false;scene.add(lead);
    const V = new T.Vector3(), V2 = new T.Vector3();
    function placeAt(x, y, z, yaw) {D.x = x;D.y = y;D.z = z;if (yaw !== undefined) D.yaw = yaw;D.speed = 0;trail.clear();D.ti = 0;}
    function behind(pl, k = 1.4) {const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw);return {x: pl.x - fx * k + fz * .5, z: pl.z - fz * k - fx * .5};}
    // Toward a point: turn, then run; returns the distance left.
    function steer(tx, tz, want, dt, run) {
      const dx = tx - D.x, dz = tz - D.z, d = Math.hypot(dx, dz);
      const sp = Math.min(run, Math.max(0, (d - want) * 2.4));D.speed += (sp - D.speed) * Math.min(1, dt * (sp > D.speed ? 3 : 6));
      if (d > .05 && D.speed > .05) {
        const yaw = Math.atan2(-dx, -dz), turn = PS.angleTo(D.yaw, yaw);D.yaw += turn * Math.min(1, dt * (5 + D.speed));
        const step = Math.min(d, D.speed * dt) * Math.max(.2, Math.cos(Math.min(1.5, Math.abs(turn))));D.x += -Math.sin(D.yaw) * step;D.z += -Math.cos(D.yaw) * step;
      }
      return d;
    }
    const ground = (x, z, y) => H.groundAt ? H.groundAt(x, z, y + .6) : y;
    // Walking with you beside-and-ahead: your speed plus a pull toward the spot, so it keeps its place without lagging; it turns at a
    // dog's rate, so when you turn fast it swings round in a short arc. Returns the distance to the spot.
    function heelTo(tx, tz, pvx, pvz, dt, cap, still) {
      const ex = tx - D.x, ez = tz - D.z, e = Math.hypot(ex, ez);
      let vx = pvx + ex * 2.2, vz = pvz + ez * 2.2, vm = Math.hypot(vx, vz);
      if (vm > cap) {vx *= cap / vm;vz *= cap / vm;vm = cap;}
      if (still && e < .3) vm = 0;
      D.speed += (vm - D.speed) * Math.min(1, dt * (vm > D.speed ? 4 : 7));
      if (vm > .1 && D.speed > .02) {
        const turn = PS.angleTo(D.yaw, Math.atan2(-vx, -vz));D.yaw += turn * Math.min(1, dt * (4 + D.speed));
        const step = D.speed * dt * Math.max(.25, Math.cos(Math.min(1.5, Math.abs(turn))));D.x += -Math.sin(D.yaw) * step;D.z += -Math.cos(D.yaw) * step;
      }
      return e;
    }
    // Sit (on the lead) / sit and stay (off it): close by, a little ahead of you and to the side (1.2–1.5 m), then it sits.
    function sitDown(pl) {
      D.mode = D.free ? 'stay' : 'sit';D.sitAt = {x: pl.x, z: pl.z};
      const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), lx = -Math.cos(pl.yaw) * D.side, lz = Math.sin(pl.yaw) * D.side, s = {x: pl.x + fx * 1.1 + lx * .65, z: pl.z + fz * 1.1 + lz * .65};
      D.sitGo = Math.hypot(s.x - D.x, s.z - D.z) > .35 && Math.hypot(pl.x - D.x, pl.z - D.z) < 25 ? s : null;
    }

    // ---------- Every frame ----------
    let wasAway = false, homeT = 0;
    const toFollow = () => {D.mode = 'follow';D.ti = Math.max(0, trail.nearest(D.x, D.z).i);};// back on your path from where it is
    function tick(dt, {camera, input} = {}) {
      const pl = H.player;if (!pl || !saved.dog) {lead.visible = false;if (D.m) D.m.group.visible = false;return;}
      if (!D.m) {makeDog();const b = behind(pl);placeAt(b.x, pl.feet, b.z, pl.yaw);}
      const B = D.breed, run = B.run, m = pl.mode;
      // Away (driving, riding, on a tram, in the air, kayaking): the dog runs home and waits there.
      if (AWAY.has(m)) {
        if (!D.home) {D.home = true;D.m.group.visible = false;lead.visible = false;toy.on = false;if (toy.mesh) toy.mesh.visible = false;if (!wasAway) say(`${nameOf(saved.dog)} runs home to Haarklous plass 17A and waits for you there.`, 4);}
        wasAway = true;return;
      }
      wasAway = false;
      if (D.home) {
        // Back on foot: near home it comes out of the door to you; elsewhere it stays home until you come.
        const h = H.home ? H.home() : null;homeT -= dt;
        if (h && Math.hypot(pl.x - h.x, pl.z - h.z) < 45 && m === 'foot') {D.home = false;placeAt(h.x, h.y, h.z);D.mode = 'come';sfx('bark', .8, h);say(`${nameOf(saved.dog)} comes running out of 17A!`, 3);}
        else {if (homeT <= 0 && input && input.pressed && input.pressed.has('l1') && !(H.l1Busy && H.l1Busy())) {homeT = 1;say(`${nameOf(saved.dog)} is at home (Haarklous plass 17A) – go there to get it.`, 4);}return;}
      }
      D.m.group.visible = true;
      // Lost (a teleport, a lift, a seat far away): it is by you again.
      const far = Math.hypot(pl.x - D.x, pl.z - D.z);
      if (far > 45 || Math.abs(pl.feet - D.y) > 8) {const b = behind(pl);placeAt(b.x, pl.feet, b.z, pl.yaw);D.mode = 'follow';toy.on = false;if (toy.mesh) toy.mesh.visible = false;D.m.setCarry(null);D.carry = null;}
      // Your path (only on foot).
      if (m === 'foot') {const n0 = trail.length, added = trail.push(pl.x, pl.feet, pl.z);if (added && trail.length === n0) D.ti = Math.max(0, D.ti - 1);else if (added && trail.length === 1 && n0 > 1) D.ti = 0;}
      // Off the lead on grass and in the dog parks (after a second there), on the lead in the streets and indoors.
      const park = parkAt(pl.x, pl.z), grass = !(H.indoors && H.indoors()) && (park || (H.surfaceAt && H.surfaceAt(pl.x, pl.z) === 'grass'));
      D.freeT = Math.max(-1, Math.min(1, D.freeT + (grass ? dt : -dt * 2)));const wasFree = D.free;D.free = D.freeT > .5 ? true : D.freeT < -.3 ? false : D.free;
      if (wasFree && !D.free) {D.ti = Math.max(0, trail.nearest(D.x, D.z).i);if (D.mode === 'stay') D.mode = 'come';}
      if (!wasFree && D.free && D.mode === 'follow') say(`${nameOf(saved.dog)} is off the lead · hold L1 and let go: throw the ${toy.kind}`, 3);
      const moving = Math.hypot(pl.vx || 0, pl.vz || 0) > .3 || (pl.lastX !== undefined && Math.hypot(pl.x - pl.lastX, pl.z - pl.lastZ) > dt * .3);pl.lastX = pl.x;pl.lastZ = pl.z;
      D.idle = moving ? 0 : D.idle + dt;
      // Your speed (smoothed; a jump of more than 3 m is a teleport, not speed).
      {const jx = pl.x - (D.lpx ?? pl.x), jz = pl.z - (D.lpx === null ? pl.z : D.lpz), jump = Math.hypot(jx, jz) > 3 || dt <= 0, k = Math.min(1, dt * 6);
        D.pvx = jump ? 0 : D.pvx + (jx / dt - D.pvx) * k;D.pvz = jump ? 0 : D.pvz + (jz / dt - D.pvz) * k;D.lpx = pl.x;D.lpz = pl.z;}
      const pSpeed = Math.hypot(D.pvx, D.pvz);
      // Commands: tap L1 sit / come; hold L1 and let go: throw (off the lead).
      if (input && m === 'foot' && !(H.l1Busy && H.l1Busy())) {
        const h = !!(input.held && input.held.l1);
        if (h) D.held += dt;
        else if (D.held > 0) {
          if (D.held < .35) {
            if (D.mode === 'stay' || (D.mode === 'sit')) {D.mode = 'come';sfx('whistle', .5);}
            else {sitDown(pl);say(D.free ? `${nameOf(saved.dog)} sits and stays · tap L1 to call it` : `${nameOf(saved.dog)} sits`, 2);}
          } else throwToy(Math.min(1, (D.held - .35) / .9), camera, pl);
          D.held = 0;
        }
      }
      // ---- The toy in the air and on the ground ----
      if (toy.on) toyTick(dt);
      // ---- What the dog does ----
      let tx = D.x, tz = D.z, want = 0, speedCap = run, sit = false, sniff = 0, look = 0, heelGo = false;
      const towardMe = () => {tx = pl.x;tz = pl.z;};
      if (D.mode === 'fetch' && !toy.on) toFollow();
      if (m !== 'foot') {// you sit, climb, are in a shop's chair, in the gym, at a game: it sits and waits where it is
        sit = Math.hypot(pl.x - D.x, pl.z - D.z) < 30;if (!sit) {towardMe();want = 2;}
      } else if (D.mode === 'fetch' && toy.on) {
        tx = toy.x;tz = toy.z;want = .25;speedCap = run;
        if (Math.hypot(toy.x - D.x, toy.z - D.z) < .45 && toy.y - ground(toy.x, toy.z, toy.y) < .35) {toy.on = false;toy.mesh.visible = false;D.m.setCarry(toy.kind);D.carry = toy.kind;D.mode = 'return';sfx('pant', .3, D);}
      } else if (D.mode === 'return') {
        towardMe();want = .9;speedCap = run * .8;
        if (Math.hypot(pl.x - D.x, pl.z - D.z) < 1.15) {D.m.setCarry(null);D.carry = null;toFollow();toy.fetches++;D.wag = 1;sfx('bark', .6, D);
          if (toy.fetches === 1 || toy.fetches % 10 === 0) say(`${nameOf(saved.dog)} brings the ${toy.kind} back! (${toy.fetches} today) · good dog – □ pats it`, 3);}
      } else if (D.mode === 'stay' || D.mode === 'sit') {
        if (D.sitGo) {tx = D.sitGo.x;tz = D.sitGo.z;want = .05;speedCap = Math.min(run, 3);if (Math.hypot(tx - D.x, tz - D.z) < .12) D.sitGo = null;}
        sit = !D.sitGo;if (D.mode === 'sit' && !D.sitGo && Math.hypot(pl.x - D.x, pl.z - D.z) > 2.2) toFollow();
        if (D.mode === 'stay' && Math.hypot(pl.x - D.x, pl.z - D.z) > 40) D.mode = 'come';
      } else if (D.mode === 'come') {towardMe();want = 1.2;if (Math.hypot(pl.x - D.x, pl.z - D.z) < 1.6) toFollow();}
      else if (D.free) {
        // Free: close behind you while you walk; when you stand still it sniffs around near you; in a dog park, zoomies now and then.
        D.zoom -= dt;
        if (D.zoom > 0) {D.zoomA += dt * 1.25;tx = pl.x + Math.cos(D.zoomA) * 5.5;tz = pl.z + Math.sin(D.zoomA) * 5.5;want = 0;}
        else if (D.idle > 2.5) {
          if (park && D.idle > 6 && Math.random() < dt / 14) {D.zoom = 5 + Math.random() * 3;D.zoomA = Math.atan2(D.z - pl.z, D.x - pl.x);sfx('bark', .7, D);}
          if (!D.roam || Math.hypot(D.roam.x - pl.x, D.roam.z - pl.z) > 7 || D.roam.t <= 0) {const a = Math.random() * 6.283, r = 2 + Math.random() * 4;D.roam = {x: pl.x + Math.cos(a) * r, z: pl.z + Math.sin(a) * r, t: 3 + Math.random() * 4};}
          D.roam.t -= dt;tx = D.roam.x;tz = D.roam.z;want = .2;speedCap = 1.3;if (Math.hypot(tx - D.x, tz - D.z) < .5) sniff = 1;
        } else heelGo = true;// walking: ranging ahead of you, in view
      }
      // On the lead: beside-and-ahead of you, where you see it (issue #260 follow-up), on the side away from the traffic. Behind you on
      // your path only where there is no room: the spot or the way to it is in a wall (a doorway, a narrow gap), or stairs.
      D.sideT -= dt;
      if (D.sideT <= 0 && H.traffic && m === 'foot') {D.sideT = .5;const lx = -Math.cos(pl.yaw) * 2, lz = Math.sin(pl.yaw) * 2;D.tl = H.traffic(pl.x + lx, pl.z + lz);D.tr = H.traffic(pl.x - lx, pl.z - lz);D.side = PS.kerbSide(D.tl, D.tr, D.side);}
      let hp = PS.heel({x: pl.x, z: pl.z, yaw: pl.yaw, speed: pSpeed}, {side: D.side, H: B.H, eye: (pl.eye || 1.65) + PS.clamp(pl.feet - D.y, 0, .5), free: D.free});// lower than you (a kerb): a little further out
      const onLead = m === 'foot' && !D.free && D.mode === 'follow', wasHeel = D.heelT > .6;
      if (onLead) {
        // The first spot with room (its side, the other side, then closer in); none: no room (it falls in behind you).
        D.roomT -= dt;if (D.roomT <= 0) {D.roomT = .12;const gy = ground(pl.x, pl.z, pl.feet), ok = s => !(H.room && !H.room(pl.x, pl.z, s.x, s.z, gy)) && Math.abs(ground(s.x, s.z, gy) - gy) <= .3;
          const S = PS.heelSpots({x: pl.x, z: pl.z, yaw: pl.yaw, speed: pSpeed}, {side: D.side, H: B.H, eye: (pl.eye || 1.65) + PS.clamp(pl.feet - D.y, 0, .5)});
          const keepIt = D.spot && S.find(q => q.side === D.spot.side && !!q.near === !!D.spot.near);
          D.keepFail = keepIt && ok(keepIt) ? 0 : (D.keepFail || 0) + 1;D.bestOk = ok(S[0]) ? (D.bestOk || 0) + 1 : 0;
          let pick = keepIt && D.keepFail < 3 ? keepIt : null;// it keeps its spot (a look or two without room is not enough to move)
          if (pick && pick !== S[0] && D.bestOk >= 4) pick = S[0];// its own side has had room for half a second: back there
          if (!pick) pick = S.find(ok) || null;
          if (pick && pick !== keepIt) D.keepFail = 0;
          D.blockN = pick ? 0 : (D.blockN || 0) + 1;if (pick) D.spot = pick;D.blocked = D.blockN >= 2;if (D.blocked) D.spot = null;}
        if (D.spot) {const s = PS.heelSpots({x: pl.x, z: pl.z, yaw: pl.yaw, speed: pSpeed}, {side: D.side, H: B.H, eye: (pl.eye || 1.65) + PS.clamp(pl.feet - D.y, 0, .5)}).find(q => q.side === D.spot.side && !!q.near === !!D.spot.near);hp.x = s.x;hp.z = s.z;}
        const back = trail.length > 6 ? trail.p[trail.length - 7] : null, stairs = !!back && Math.abs(back.y - pl.feet) > .25;
        D.heelT = PS.leadPlace({blocked: D.blocked, stairs}) === 'heel' ? Math.min(2, D.heelT + dt) : 0;
      } else D.heelT = 1;
      const leadHeel = onLead && D.heelT > .6;if (leadHeel) heelGo = true;
      if (onLead && wasHeel && !leadHeel) D.ti = Math.max(0, trail.nearest(D.x, D.z).i);// no room: it falls in behind you on your path
      const onPath = onLead && !leadHeel && trail.length > 1;
      if (heelGo) {
        // Coming up from behind: past your side, never through you.
        let gx = hp.x, gz = hp.z;{const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), lx = -Math.cos(pl.yaw) * D.side, lz = Math.sin(pl.yaw) * D.side, dx = D.x - pl.x, dz = D.z - pl.z;
          if (dx * fx + dz * fz < .3 && dx * lx + dz * lz < .8) {gx = pl.x + lx * 1 + fx * .4;gz = pl.z + lz * 1 + fz * .4;}}
        const still = pSpeed < .25, e0 = heelTo(gx, gz, D.pvx, D.pvz, dt, run, still && gx === hp.x), e = gx === hp.x ? e0 : 9;
        D.y += (ground(D.x, D.z, D.y) - D.y) * Math.min(1, dt * 10);
        if (still && D.speed < .3) {D.yaw += PS.angleTo(D.yaw, pl.yaw) * Math.min(1, dt * 1.5);if (!D.free && D.idle > 1.2 && e < .7) sit = true;}// you stop: it sits beside-and-ahead
        D.glance -= dt;if (D.glance < 0) look = PS.angleTo(D.yaw, Math.atan2(-(pl.x - D.x), -(pl.z - D.z)));if (D.glance < -.9) D.glance = 3 + Math.random() * 3;// it looks back at you now and then
      } else if (onPath && Math.hypot(pl.x - D.x, pl.z - D.z) < 1) {// falling in behind you: first out of your way (behind you, to the side)
        const b = behind(pl, 1.3);steer(b.x, b.z, .1, dt, Math.min(run, 2.5));D.y += (ground(D.x, D.z, D.y) - D.y) * Math.min(1, dt * 10);
      } else if (onPath) {
        D.ti = Math.min(D.ti, trail.length - 1);
        let q = trail.p[D.ti];while (D.ti < trail.length - 1 && Math.hypot(q.x - D.x, q.z - D.z) < .3) q = trail.p[++D.ti];
        const left = Math.hypot(q.x - D.x, q.z - D.z) + trail.from(D.ti) + Math.hypot(pl.x - trail.p[trail.length - 1].x, pl.z - trail.p[trail.length - 1].z), keep = 1.3;
        const sp = Math.min(run, Math.max(0, (left - keep) * 2.6));D.speed += (sp - D.speed) * Math.min(1, dt * (sp > D.speed ? 3 : 6));
        if (D.speed > .05 && left > keep) {// the whole step along your path, over as many points as it takes (a slow frame too)
          let step = Math.min(D.speed * dt, left - keep), yaw = D.yaw;
          for (let n = 0; step > 1e-4 && n < 40; n++) {
            q = trail.p[D.ti];const dx = q.x - D.x, dz = q.z - D.z, dd = Math.hypot(dx, dz);
            if (dd > 1e-4) yaw = Math.atan2(-dx, -dz);
            const k = Math.min(dd, step);if (dd > 1e-4) {D.x += dx / dd * k;D.z += dz / dd * k;}step -= k;
            if (step > 1e-4) {if (D.ti < trail.length - 1) D.ti++;else break;}
          }
          D.yaw += PS.angleTo(D.yaw, yaw) * Math.min(1, dt * 8);D.y += (q.y - D.y) * Math.min(1, dt * 8);}
        else look = PS.angleTo(D.yaw, Math.atan2(-(pl.x - D.x), -(pl.z - D.z)));
      } else if (!sit) {
        const d = steer(tx, tz, want, dt, speedCap);if (d <= want + .05) look = PS.angleTo(D.yaw, Math.atan2(-(pl.x - D.x), -(pl.z - D.z)));
        D.y += (ground(D.x, D.z, D.y) - D.y) * Math.min(1, dt * 10);
      } else {D.speed += (0 - D.speed) * Math.min(1, dt * 6);look = PS.angleTo(D.yaw, Math.atan2(-(pl.x - D.x), -(pl.z - D.z)));if (Math.abs(look) > 1.2) {D.yaw += look * Math.min(1, dt * 2);look *= .6;}}
      // Indoors and on stairs the path's own height; outside the ground (a dog never sinks below it).
      if (!onPath) {const g = ground(D.x, D.z, D.y);if (D.y < g) D.y = g;}
      // A bark now and then (more in a dog park), panting after running.
      D.bark -= dt;if (D.bark <= 0) {D.bark = (park ? 9 : 25) + Math.random() * 30;if (!sit || Math.random() < .3) sfx('bark', .45, D);}
      D.wag = Math.max(.35, D.wag - dt * .1);
      // ---- The pose ----
      const gait = sit ? 'stand' : PS.gaitOf(D.speed, B), G = PS.GAITS[gait];
      if (G) D.phase = (D.phase + D.speed * dt / (G.stride * B.H / .56)) % 1;
      D.m.group.position.set(D.x, D.y, D.z);D.m.group.rotation.set(0, D.yaw, 0);
      D.m.pose({gait, phase: D.phase, sit, look: Math.max(-.9, Math.min(.9, look)), lookUp: sit ? .15 : 0, wag: D.mode === 'fetch' || D.mode === 'return' ? 1 : D.wag, dt, sniff: sniff ? Math.min(1, (D.sniffK = (D.sniffK || 0) + dt * 2)) : (D.sniffK = 0), pull: 0});
      if (sniff && Math.random() < dt / 2.5) sfx('sniff', .25, D);
      // ---- The lead ----
      const leadOn = m === 'foot' && !D.free && D.mode !== 'stay' && Math.hypot(pl.x - D.x, pl.z - D.z) < 4;
      lead.visible = leadOn;
      if (leadOn) {
        const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), hs = (D.x - pl.x) * fz - (D.z - pl.z) * fx >= 0 ? 1 : -1, hx = pl.x + fx * .25 + fz * .22 * hs, hz = pl.z + fz * .25 - fx * .22 * hs, hy = pl.feet + .92;// the hand on the dog's side
        D.m.headPivot.localToWorld(V.set(0, D.m.dims.nk * .2, -D.m.dims.nk * .2));
        const len = Math.hypot(V.x - hx, V.y - hy, V.z - hz), sag = Math.max(0, 1.9 - len) * .35, a = leadGeo.attributes.position;
        for (let i = 0; i < LN; i++) {const t = i / (LN - 1);a.setXYZ(i, hx + (V.x - hx) * t, hy + (V.y - hy) * t - Math.sin(t * PI) * sag, hz + (V.z - hz) * t);}
        a.needsUpdate = true;
      }
    }
    function throwToy(power, camera, pl) {
      if (!D.free) {say(`Throw where ${nameOf(saved.dog)} can run free: on grass, in a park or a dog park.`, 3);return;}
      if (D.carry || D.mode === 'fetch') return;
      if (!toy.mesh) {const K = kitFor(T);ballMesh.ball = new T.Mesh(K.ballGeo, K.ball);ballMesh.stick = new T.Mesh(K.stickGeo, K.stick);for (const k in ballMesh) {ballMesh[k].castShadow = true;ballMesh[k].visible = false;scene.add(ballMesh[k]);}}
      toy.kind = H.greenery && H.greenery(pl.x, pl.z) > .35 && Math.random() < .5 ? 'stick' : 'ball';for (const k in ballMesh) ballMesh[k].visible = false;toy.mesh = ballMesh[toy.kind];
      const dir = camera ? camera.getWorldDirection(V2) : V2.set(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
      const sp = 7 + 10 * power;toy.x = pl.x + dir.x * .4;toy.z = pl.z + dir.z * .4;toy.y = pl.feet + 1.5;toy.vx = dir.x * sp;toy.vz = dir.z * sp;toy.vy = Math.max(dir.y, -.1) * sp + 3.5;toy.on = true;toy.rest = false;toy.t = 0;
      toy.mesh.visible = true;D.mode = 'fetch';D.sit = false;sfx('whistle', .25);
    }
    function toyTick(dt) {
      toy.t += dt;const r = toy.kind === 'ball' ? .033 : .02;
      if (!toy.rest) {
        toy.vy -= 9.8 * dt;toy.x += toy.vx * dt;toy.y += toy.vy * dt;toy.z += toy.vz * dt;
        const g = ground(toy.x, toy.z, toy.y);
        if (toy.y < g + r) {toy.y = g + r;const bounce = toy.kind === 'ball' ? .45 : .15;if (Math.abs(toy.vy) > 1) sfx('click', .15, toy);toy.vy = -toy.vy * bounce;const f = toy.kind === 'ball' ? Math.exp(-dt * 1.2) * .9 : .6;toy.vx *= f;toy.vz *= f;}
        if (toy.y <= g + r + .01 && Math.hypot(toy.vx, toy.vz) < .25 && Math.abs(toy.vy) < .6) toy.rest = true;
        if (toy.t > 8) toy.rest = true;
      }
      toy.mesh.position.set(toy.x, toy.y, toy.z);if (toy.kind === 'stick' && !toy.rest) toy.mesh.rotation.y += dt * 9;
    }

    // ---------- Patting it, the pet shops ----------
    function prompt(player) {
      if (!saved.dog || D.home || !D.m || player.mode !== 'foot') return null;
      const d = Math.hypot(player.x - D.x, player.z - D.z);if (d > 1.6) return null;
      if (Math.abs(PS.angleTo(player.yaw, Math.atan2(-(D.x - player.x), -(D.z - player.z)))) > .6 || (player.lookPitch || 0) > .2) return null;// you look at it (down a little)
      return {text: `□ Pat ${nameOf(saved.dog)}`, act: () => {D.wag = 1;D.mode = D.mode === 'stay' ? 'stay' : 'sit';D.sitAt = {x: player.x, z: player.z};sfx('pant', .4, D);
        say([`${nameOf(saved.dog)} wags its tail.`, `${nameOf(saved.dog)} leans against your leg.`, `${nameOf(saved.dog)} licks your hand.`][Math.floor(Math.random() * 3)], 2);}};
    }
    // In a pet shop: buy a dog at the counter (breed, coat, name); puppies of each breed play in the pen.
    const shop = {pick: null};
    function placePrompt(player, place, {a, b}) {
      if (player.mode !== 'foot' || place.kind !== 'pets') return null;
      const cu = place.lay.counter.customer;if (Math.hypot(a - cu.a, b - cu.b) > 1.3) {const pen = place.lay.extras.pen;if (pen && a > pen.a0 - .8 && a < pen.a1 + .8 && b > pen.b0 - .8 && b < pen.b1 + .8) return {text: '□ Look at the puppies', act: () => place.say('Er de ikke søte?', 'The puppies: a Labrador, a Border collie, a Dachshund and a Norwegian elkhound – ask at the counter.')};return null;}
      if (saved.dog) return {text: `□ Talk to the shop · ${nameOf(saved.dog)} is your dog`, act: () => place.say(`Hei! Og hei, ${nameOf(saved.dog)}!`, `"Take ${nameOf(saved.dog)} to the dog parks (🐾 on the map) – it can run free there."`)};
      return {text: '□ Get a dog · four breeds', act: () => openShop(place)};
    }
    function openShop(place) {
      if (!H.menu) return;
      if (!place.open()) {sfx('locked', 1);place.say('Beklager, vi har stengt nå.', `${place.name} is closed now (${place.hoursText || ''}).`);return;}
      shop.pick = {step: 'breed', breed: 0, coat: 0, name: 0};const s = shop.pick;
      const title = () => `🐕 ${place.name} · ${KR(H.money ? H.money() : 0)}`;
      H.menu.show({title, note: () => s.step === 'breed' ? 'A dog of your own: it walks with you, sits, fetches and waits at home while you drive' : s.step === 'coat' ? `${PS.BREEDS[s.breed].name}: which colour?` : s.step === 'name' ? 'And its name?' : 'Ready?',
        items: () => {
          if (s.step === 'breed') return PS.BREEDS.map((B, i) => ({label: `${B.name} · ${KR(PS.PRICE[B.id])}`, sub: B.id === 'dachs' ? 'small and brave, short legs' : B.id === 'collie' ? 'fast and clever' : B.id === 'lab' ? 'friendly, loves to fetch' : 'Norway\'s own hunting dog', keep: true, act: () => {s.breed = i;s.step = B.coats.length > 1 ? 'coat' : 'name';H.menu.sel = 0;}})).concat([{label: 'Close', act: () => {}}]);
          if (s.step === 'coat') return PS.BREEDS[s.breed].coats.map((c, i) => ({label: c[0].charAt(0).toUpperCase() + c[0].slice(1), keep: true, act: () => {s.coat = i;s.step = 'name';H.menu.sel = 0;}})).concat([{label: 'Back', keep: true, act: () => {s.step = 'breed';H.menu.sel = 0;}}]);
          if (s.step === 'name') return PS.NAMES.map((n, i) => ({label: n, keep: true, act: () => {s.name = i;s.step = 'buy';H.menu.sel = 0;}}));
          const B = PS.BREEDS[s.breed], price = PS.PRICE[B.id];
          return [{label: `Take ${PS.NAMES[s.name]} home · ${KR(price)}`, sub: `${B.name}, ${B.coats[s.coat][0]}`, act: () => buy(place, s, price)}, {label: 'Back', keep: true, act: () => {s.step = 'breed';H.menu.sel = 0;}}, {label: 'Close', act: () => {}}];
        }});
    }
    function buy(place, s, price) {
      if (saved.dog) return;
      if (!H.pay || !H.pay(price)) {sfx('locked', 1);say(`Not enough money: a ${PS.BREEDS[s.breed].name.toLowerCase()} costs ${KR(price)}.`, 4);return;}
      give(s.breed, s.coat, s.name);sfx('register');place.say('Lykke til – han er så glad allerede!', `${PS.NAMES[s.name]} is your dog! It follows you · tap L1: sit / come · on grass and in dog parks (🐾) it runs free: hold L1 and let go to throw · □ pats it · it waits at home (17A) while you drive.`);
    }
    function give(breed, coat, name) {
      saved.dog = PS.validDog({breed, coat, name, since: Date.now()});write();makeDog();const pl = H.player;if (pl) {const b = behind(pl, 1);placeAt(b.x, pl.feet, b.z, pl.yaw);}D.home = false;D.mode = 'come';
    }
    // The puppies in the pen of the pet shop you are in (made when you are inside, gone when you leave).
    const pups = {place: null, list: []};
    function pupTick(dt) {
      const list = H.places ? H.places() : [];let p = pups.place && pups.place.inside ? pups.place : null;
      if (!p) for (const q of list) if (q.kind === 'pets' && q.inside) {p = q;break;}
      if (p !== pups.place) {
        for (const u of pups.list) {scene.remove(u.wrap);u.m.dispose();}pups.list = [];pups.place = p;
        const pen = p && p.lay.extras.pen;
        if (pen) PS.BREEDS.forEach((B, i) => {const m = model(T, i, 0, {shadow: false}), wrap = new T.Group();wrap.add(m.group);wrap.scale.setScalar(.72);scene.add(wrap);
          const a = pen.a0 + (pen.a1 - pen.a0) * (.2 + .6 * ((i % 2) + .5) / 2), b = pen.b0 + (pen.b1 - pen.b0) * (i < 2 ? .3 : .7), [x, y, z] = p.F.W3(a, b, 0);wrap.position.set(x, y, z);wrap.rotation.y = i * 1.7;
          pups.list.push({m, wrap, t: i * 1.3, a, b});});
      }
      for (const u of pups.list) {u.t += dt;const play = Math.sin(u.t * .7) > .3;u.m.pose({gait: play ? 'trot' : 'stand', phase: (u.t * 2.2) % 1, sit: !play && Math.sin(u.t * .3) > 0, wag: .9, dt, look: Math.sin(u.t) * .5});if (play) u.wrap.rotation.y += dt * 1.6;}
    }

    // ---------- Online: your dog in st.pet, other players' dogs ----------
    function netState() {
      if (!saved.dog || !D.m) return null;
      return PS.netPack({...saved.dog, x: D.x, z: D.z, yaw: D.yaw, act: D.home ? 'home' : D.carry ? 'carry' : (D.mode === 'stay' || D.mode === 'sit') ? 'sit' : 'move'});
    }
    const remote = new Map();// player id -> {m, key, x, y, z, yaw, speed, phase}
    function remoteTick(r, st, dt) {
      const d = PS.netRead(st && st.pet);let R = remote.get(r.id);
      if (!d || d.act === 'home') {if (R) R.m.group.visible = false;return;}
      const key = d.breed + ':' + d.coat;
      if (!R || R.key !== key) {if (R) {scene.remove(R.m.group);R.m.dispose();}R = {m: model(T, d.breed, d.coat), key, x: d.x, z: d.z, y: r.pos.y, yaw: d.yaw, speed: 0, phase: 0};scene.add(R.m.group);remote.set(r.id, R);}
      if (Math.hypot(d.x - R.x, d.z - R.z) > 20) {R.x = d.x;R.z = d.z;}
      const k = 1 - Math.exp(-dt * 6), ox = R.x, oz = R.z;R.x += (d.x - R.x) * k;R.z += (d.z - R.z) * k;R.yaw += PS.angleTo(R.yaw, d.yaw) * k;
      R.speed += ((dt > 0 ? Math.hypot(R.x - ox, R.z - oz) / dt : 0) - R.speed) * Math.min(1, dt * 5);
      const near = Math.hypot(R.x - r.pos.x, R.z - r.pos.z) < 4, gy = near ? r.pos.y : ground(R.x, R.z, r.pos.y);R.y += (gy - R.y) * Math.min(1, dt * 8);
      const B = PS.BREEDS[d.breed], gait = d.act === 'sit' ? 'stand' : PS.gaitOf(R.speed, B), G = PS.GAITS[gait];if (G) R.phase = (R.phase + R.speed * dt / (G.stride * B.H / .56)) % 1;
      R.m.group.visible = r.av.group.visible !== false;R.m.group.position.set(R.x, R.y, R.z);R.m.group.rotation.set(0, R.yaw, 0);
      if ((d.act === 'carry') !== !!R.carry) {R.carry = d.act === 'carry';R.m.setCarry(R.carry ? 'ball' : null);}
      R.m.pose({gait, phase: R.phase, sit: d.act === 'sit', wag: .6, dt});
    }
    function drop(id) {const R = remote.get(id);if (R) {scene.remove(R.m.group);R.m.dispose();remote.delete(id);}}

    // ---------- The map: the dog parks ----------
    const legend = () => {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.pets-legend')) return;
      const s = document.createElement('span');s.className = 'pets-legend';s.innerHTML = '<i class="lg" style="background:#6d8b2f"></i>Dog park (🐾): your dog runs free and fetches · pet shops 🐕, tattoo 🖋, nails 💅, gyms 🏋';
      box.insertBefore(s, box.querySelector('small'));
    };
    const poi = () => {legend();return parks.map(p => ({x: p.cx, s: p.cs, color: '#6d8b2f', label: `${p.name} · dog park`, glyph: '🐾', zoomLabel: 2.5}));};
    function reload() {const had = saved.dog && JSON.stringify(saved.dog);read();if ((saved.dog && JSON.stringify(saved.dog)) !== had) {dropDog();if (saved.dog) {makeDog();const pl = H.player;if (pl) {const b = behind(pl);placeAt(b.x, pl.feet, b.z, pl.yaw);}}}}
    if (typeof window !== 'undefined') window.addEventListener('haarklous-progress', reload);
    return {tick(dt, ctx) {tick(dt, ctx);pupTick(dt);}, prompt, placePrompt, netState, remoteTick, drop, poi, reload, give, parks, parkAt,
      get dog() {return saved.dog;}, get D() {return D;}, get toy() {return toy;}, trail,
      test: {give, throw: p => throwToy(p, null, H.player), sit: () => sitDown(H.player), come: () => {D.mode = 'come';}, clear() {saved.dog = null;write();dropDog();lead.visible = false;}, remote, pups}};
  }
  const api = {model, dogGeos, create};
  return api;
});

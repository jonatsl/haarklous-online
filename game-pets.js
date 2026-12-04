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
      else {head.push({g: new T.ConeGeometry(hd * .36, hd * .7, 8), c: main, m: comp(e * hd * .56, hy + hd * .92, hz + hd * .05, -.15, 0, -e * .35, 1, 1, .5)});head.push({g: new T.ConeGeometry(hd * .28, hd * .5, 8), c: main, m: comp(e * hd * .72, hy + hd * 1.18, hz - hd * .14, -1.9, 0, -e * .3, 1, 1, .5)});}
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
      const top = new T.Group();top.position.set(sx * D.R * .55, D.legTop, front ? -D.L * .36 : D.L * .36);body.add(top);mesh(front ? G.fUp : G.hUp, top);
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
  const api = {model, dogGeos};
  return api;
});

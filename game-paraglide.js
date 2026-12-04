/* Paragliding from Grefsenkollen down to Storo (issue #263, idea 30). The flight model is paraglide.js (pure, Node-tested).
 *   - The take-off: the Grefsenkollen viewpoint (the rock with the view, game-grefsen.js), a windsock and a green launch mat beside
 *     it; □ there lays out the wing, ✕ (or the stick forward) runs, the wing comes up over your head and you lift off down the
 *     slope. The tuning tent and the street-race finish at the car park are 200 m away and not in the way.
 *   - Flying: the left stick left / right shifts your weight (a gentle turn), L2 / R2 pull the left / right brake (a sharper turn),
 *     the stick back pulls both (slower), the stick forward or R1 is the speed bar (faster, more sink), hold ✕ near the ground to
 *     flare. Thermals rise over sun-warmed places (birds circle in them and the air shimmers), the wind pushed up the hill gives
 *     ridge lift; both come from the real wind (the game's weather and Conditions) and the season and the time of day.
 *   - The landing field is Disenjordet, the big open park just east of Storo: a target with rings (points for landing near the
 *     cross) and a windsock. Landing anywhere else is allowed and safe. Flying into a roof or the treetops is a soft crash: you
 *     are put down on the ground beside it and walk away (the walk of shame); you never get stuck.
 *   - Others see your wing above your figure (st.sl.pg); the wing is one mesh.
 *   - Built near: the launch within 450 m, the landing field within 1.2 km (and all the flight), the thermals' birds and shimmer
 *     (one InstancedMesh, one Points) within 3 km of the hill or while you fly. No lights: the wing glows a little at night.
 * GameParaglide.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, game, test}
 *   ctx: {T, world, scene, audio, notice, earn, markBadge, player, store, startMinigame, clip(near, far), wind() (world m/s),
 *     cond() (seasons.cond), light() (light.state), groundAt(x, z), hits(x, z, y0, y1) -> false | 'trees' | 'building',
 *     safe(x, z) -> {x, z, y} | null,
 *     greenery(x, z), slot(), sens() -> {pad, mouse}, root}
 */
(function (root, factory) {
  root.GameParaglide = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const LAUNCH_BUILD = 450, LAUNCH_FREE = 600, FIELD_BUILD = 1200, FIELD_FREE = 1500, SKY_BUILD = 3000, SKY_FREE = 3800;
  const COLORS = [0xe53935, 0x1e88e5, 0x43a047, 0xfb8c00, 0x8e24aa, 0x00897b, 0xd81b60, 0x546e7a, 0xfdd835, 0x263238, 0x6d4c41, 0xffffff];
  // The wing (one mesh): 16 cells on an arc 11 m wide, the lines and the risers down to the harness (origin: the pilot's feet).
  const wingGeos = new Map();
  function wingGeo(T, slot) {
    const key = ((slot % 12) + 12) % 12;if (wingGeos.has(key)) return wingGeos.get(key);
    const bake = root.GameCaches.bake, parts = [], R = 5.8, H = 7.6, N = 16, half = .95, colour = COLORS[key], white = 0xf5f5f0;
    const q = new T.Quaternion(), M = (p, rz, s) => new T.Matrix4().compose(p, q.setFromEuler(new T.Euler(0, 0, rz)), s || new T.Vector3(1, 1, 1));
    for (let i = 0; i < N; i++) {
      const th = -half + (i + .5) / N * 2 * half, w = 2 * half * R / N + .02, c = 2.6 * (1 - .32 * th * th), t = .3 * (1 - .4 * Math.abs(th));
      const p = new T.Vector3(R * Math.sin(th), H - R * (1 - Math.cos(th)), .1);
      parts.push({geo: new T.BoxGeometry(w, t, c), color: i % 2 ? colour : (i % 4 === 0 ? white : colour), m: M(p, -th)});
      parts.push({geo: new T.BoxGeometry(w * 1.01, t * .9, .12), color: 0x202428, m: M(p.clone().add(new T.Vector3(0, 0, -c / 2)), -th)});// the open leading edge
      if (i % 2 === 0) for (const dz of [-c * .3, c * .3]) {
        const a = new T.Vector3(p.x - Math.sin(th) * t / 2, p.y - Math.cos(th) * t / 2, p.z + dz), b = new T.Vector3(Math.sign(p.x) * .22, 1.25, dz > 0 ? .08 : -.04);
        const len = a.distanceTo(b), mid = a.clone().add(b).multiplyScalar(.5), dir = a.clone().sub(b).normalize();
        parts.push({geo: new T.BoxGeometry(.014, len, .014), color: 0xdddddd, m: new T.Matrix4().compose(mid, new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir), new T.Vector3(1, 1, 1))});
      }
    }
    for (const sx of [-.22, .22]) parts.push({geo: new T.BoxGeometry(.03, .5, .03), color: 0x333333, m: M(new T.Vector3(sx, 1.25, 0), 0)});
    const g = bake(T, parts);wingGeos.set(key, g);return g;
  }
  let wingMat = null;
  const wingMaterial = T => wingMat || (wingMat = new T.MeshStandardMaterial({vertexColors: true, roughness: .6, side: T.DoubleSide, emissive: 0x222222, emissiveIntensity: 1}));
  function makeWing(T, slot) {const m = new T.Mesh(wingGeo(T, slot), wingMaterial(T));m.castShadow = false;m.name = 'Paraglider wing';m.rotation.order = 'YXZ';return m;}
  function poseWing(m, x, y, z, yaw, bank, inflate, pitch = 0) {
    m.position.set(x, y, z);const k = Math.max(0, Math.min(1, inflate));
    m.rotation.set(pitch + (1 - k) * 1.45, yaw, -bank);m.scale.set(1, .35 + .65 * k, 1);
  }

  function create(ctx) {
    const PG = root.Paraglide;if (!PG || !root.GameCaches) return null;
    const {T, world, scene} = ctx, geo = world.geoNear;
    const toW = (x, s) => world.toWorld(x, s), L = PG.LAUNCH, TG = PG.TARGET;
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const store = ctx.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    let save = PG.load(store && store.getItem(PG.KEY));
    const persist = () => {try {if (store) store.setItem(PG.KEY, JSON.stringify(save));} catch (e) {/* private mode */}};
    // The launch's frame: yaw from the compass heading (local: x east, s south; world through toWorld).
    const LW = toW(L.x, L.s), headTo = toW(L.x + Math.sin(L.heading * Math.PI / 180) * 10, L.s - Math.cos(L.heading * Math.PI / 180) * 10);
    const launchYaw = Math.atan2(-(headTo.x - LW.x), -(headTo.z - LW.z)), TW = toW(TG.x, TG.s);
    const here = () => {const p = ctx.player;return world.toLocal(p.x, p.z);};
    // ---------- Windsocks (shared) ----------
    const sockMat = new T.MeshStandardMaterial({color: 0xff6d00, roughness: .7, emissive: 0x331100});
    const sockGeo = (() => {const g = new T.ConeGeometry(.28, 1.6, 10, 1, true);g.rotateX(Math.PI / 2);g.translate(0, 0, .8);return g;})();
    function windsock(x, s) {const s0 = new T.Mesh(sockGeo, sockMat);s0.position.set(x, ground(x, s) + 4.6, s);s0.name = 'Windsock';return s0;}
    function aimSock(s0, k) {
      const w = ctx.wind ? ctx.wind() : {x: 0, z: 0}, sp = Math.hypot(w.x, w.z), wl = world.toLocal(LW.x + w.x, LW.z + w.z), ll = world.toLocal(LW.x, LW.z);
      s0.rotation.set(-Math.max(0, .9 - sp * .15), Math.atan2(wl.x - ll.x, wl.s - ll.s), 0);s0.scale.setScalar(.8 + .2 * k);
    }
    const pole = (x, s, parts) => parts.push({geo: new T.CylinderGeometry(.04, .05, 4.8, 6), color: 0x9e9e9e, m: new T.Matrix4().makeTranslation(x, ground(x, s) + 2.4, s)});
    // ---------- The launch: a green mat, a sign, a windsock ----------
    let launch = null;
    function buildLaunch() {
      const parts = [], fx = Math.sin(L.heading * Math.PI / 180), fs = -Math.cos(L.heading * Math.PI / 180), side = {x: -fs, s: fx};
      // the mat: 3 x 7 m strips draped on the ground behind the run (6 cm up, no coplanar faces)
      for (let i = 0; i < 7; i++) {const x = L.x - fx * (i - 1), s = L.s - fs * (i - 1);const g = new T.BoxGeometry(3.2, .04, 1.02);g.rotateY(Math.atan2(fx, fs));parts.push({geo: g, color: i % 2 ? 0x2e7d32 : 0x388e3c, m: new T.Matrix4().makeTranslation(x, ground(x, s) + .06, s)});}
      const sx = L.x + side.x * 3.4, ss = L.s + side.s * 3.4;pole(sx, ss, parts);
      const bx = L.x - side.x * 3, bs = L.s - side.s * 3, by = ground(bx, bs);
      for (const d of [-.6, .6]) parts.push({geo: new T.BoxGeometry(.07, 1.6, .07), color: 0x5d4037, m: new T.Matrix4().makeTranslation(bx + fx * d, by + .8, bs + fs * d)});
      const mesh = new T.Mesh(root.GameCaches.bake(T, parts), new T.MeshStandardMaterial({vertexColors: true, roughness: .9}));mesh.name = 'Paragliding launch';mesh.receiveShadow = true;
      // the sign: a canvas once, freed after upload
      const c = document.createElement('canvas');c.width = 512;c.height = 256;const g = c.getContext('2d');
      g.fillStyle = '#0d47a1';g.fillRect(0, 0, 512, 256);g.fillStyle = '#fff';g.font = 'bold 54px Arial';g.textAlign = 'center';g.fillText('PARAGLIDING', 256, 76);
      g.font = '32px Arial';g.fillText('Grefsenkollen → Storo', 256, 130);g.font = '26px Arial';g.fillStyle = '#ffd166';g.fillText('□ lay out the wing · ✕ run!', 256, 186);g.fillStyle = '#bbdefb';g.font = '22px Arial';g.fillText('Land on Disenjordet for points', 256, 228);
      const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;
      const sign = new T.Mesh(new T.PlaneGeometry(1.5, .75), new T.MeshStandardMaterial({map: tex, roughness: .8, side: T.DoubleSide, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .25}));
      sign.position.set(bx, by + 1.65, bs);sign.rotation.y = Math.atan2(side.x, side.s);
      const sock = windsock(sx, ss), grp = new T.Group();grp.name = 'Paragliding launch';grp.add(mesh, sign, sock);geo.add(grp);launch = {grp, sock, tex};
    }
    function dropLaunch() {if (!launch) return;launch.grp.removeFromParent();launch.grp.traverse(o => {if (o.geometry && o.geometry !== sockGeo) o.geometry.dispose();if (o.material && o.material !== sockMat) o.material.dispose();});launch.tex.dispose();launch = null;}
    // ---------- The landing field on Disenjordet: a draped target with rings ----------
    let field = null;
    function buildField() {
      const c = document.createElement('canvas');c.width = c.height = 256;const g = c.getContext('2d');g.clearRect(0, 0, 256, 256);
      const ring = (r, col, w) => {g.strokeStyle = col;g.lineWidth = w;g.beginPath();g.arc(128, 128, r, 0, 2 * Math.PI);g.stroke();};
      ring(124, '#ffffff', 5);ring(84, '#ffffff', 5);ring(42, '#ffd166', 6);g.fillStyle = '#e53935';g.fillRect(118, 78, 20, 100);g.fillRect(78, 118, 100, 20);
      const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;
      const size = 60, n = 16, pos = [], uv = [], idx = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {const x = TG.x + (i / n - .5) * size, s = TG.s + (j / n - .5) * size;pos.push(x, ground(x, s) + .07, s);uv.push(i / n, 1 - j / n);}
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {const a = j * (n + 1) + i, b = a + 1, c2 = a + n + 1, d = c2 + 1;idx.push(a, c2, b, b, c2, d);}
      const gg = new T.BufferGeometry();gg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));gg.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));gg.setIndex(idx);gg.computeVertexNormals();
      const mesh = new T.Mesh(gg, new T.MeshStandardMaterial({map: tex, transparent: true, roughness: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .35}));mesh.name = 'Paragliding target (Disenjordet)';mesh.renderOrder = 1;
      const parts = [];pole(TG.x + 34, TG.s, parts);const poles = new T.Mesh(root.GameCaches.bake(T, parts), new T.MeshStandardMaterial({vertexColors: true}));
      const sock = windsock(TG.x + 34, TG.s), grp = new T.Group();grp.name = 'Paragliding landing field';grp.add(mesh, poles, sock);geo.add(grp);field = {grp, sock, tex};
    }
    function dropField() {if (!field) return;field.grp.removeFromParent();field.grp.traverse(o => {if (o.geometry && o.geometry !== sockGeo) o.geometry.dispose();if (o.material && o.material !== sockMat) o.material.dispose();});field.tex.dispose();field = null;}
    // ---------- Thermals: birds circling (one InstancedMesh) and a soft shimmer (one Points), only with some sun ----------
    const TH = PG.THERMALS.map(t => {const w = toW(t.x, t.s);return {...t, wx: w.x, wz: w.z};});
    let sky = null;const PER = 36;
    function buildSky() {
      const bird = new T.BufferGeometry();bird.setAttribute('position', new T.Float32BufferAttribute([0, 0, -.25, -.9, .18, .2, 0, .05, .1, 0, 0, -.25, 0, .05, .1, .9, .18, .2], 3));bird.computeVertexNormals();
      const birds = new T.InstancedMesh(bird, new T.MeshBasicMaterial({color: 0x1b1b1b, side: T.DoubleSide}), TH.length * 3);birds.frustumCulled = false;birds.name = 'Thermal birds';
      const pts = new Float32Array(TH.length * PER * 3), pg = new T.BufferGeometry();pg.setAttribute('position', new T.BufferAttribute(pts, 3));
      const shimmer = new T.Points(pg, new T.PointsMaterial({color: 0xfff8e1, size: 2.4, sizeAttenuation: true, transparent: true, opacity: .12, depthWrite: false}));shimmer.frustumCulled = false;shimmer.name = 'Thermal shimmer';
      const seeds = Array.from({length: TH.length * PER}, (_, i) => [((i * 7919) % 997) / 997, ((i * 104729) % 991) / 991, ((i * 1299709) % 983) / 983]);
      scene.add(birds, shimmer);sky = {birds, shimmer, seeds, base: TH.map(t => ctx.groundAt(t.wx, t.wz)), m: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(), t: 0};
    }
    function dropSky() {if (!sky) return;for (const o of [sky.birds, sky.shimmer]) {o.removeFromParent();o.geometry.dispose();o.material.dispose();}sky = null;}
    function power() {
      const c = ctx.cond ? ctx.cond() : null, li = ctx.light ? ctx.light() : null;let season = 'summer';
      if (c) {if (c.mode === 'mine') season = c.season;else {const m = new Date().getMonth() + 1;season = m >= 6 && m <= 8 ? 'summer' : m >= 3 && m <= 5 ? 'spring' : m >= 9 && m <= 11 ? 'autumn' : 'winter';}}
      return PG.sunPower({season, day: li && Number.isFinite(li.day) ? li.day : 1, overcast: li && Number.isFinite(li.overcast) ? li.overcast : 0});
    }
    let pw = 1, pwT = 0;
    const windL = () => {const w = ctx.wind ? ctx.wind() : {x: 0, z: 0};return {x: w.x, s: w.z};};
    function tickSky(dt) {
      if (!sky) return;sky.t += dt;const w = windL(), on = pw > .15;sky.birds.visible = on;sky.shimmer.material.opacity = .05 + .12 * pw;
      TH.forEach((t, k) => {
        for (let b = 0; b < 3; b++) {
          const up = 70 + b * 55, lean = up / 2.5 / Math.max(1, t.w * pw + .5), a = sky.t * (.32 + b * .05) + b * 2.1, r = t.r * (.45 + b * .12);
          const x = t.wx + w.x * lean + Math.cos(a) * r, z = t.wz + w.s * lean + Math.sin(a) * r, y = sky.base[k] + up + Math.sin(sky.t * .7 + b) * 3;
          sky.q.setFromEuler(sky.e.set(0, -a, -.35));sky.m.compose(new T.Vector3(x, y, z), sky.q, new T.Vector3(1.4, 1.4 + .3 * Math.sin(sky.t * 6 + b), 1.4));sky.birds.setMatrixAt(k * 3 + b, sky.m);
        }
      });
      sky.birds.instanceMatrix.needsUpdate = true;
      const P = sky.shimmer.geometry.attributes.position;
      for (let i = 0; i < TH.length * PER; i++) {
        const k = Math.floor(i / PER), t = TH[k], sd = sky.seeds[i], h = ((sd[0] + sky.t * (.012 + .02 * t.w * pw / 3)) % 1) * 170 + 4, lean = h / 2.5 / Math.max(1, t.w * pw + .5);
        const a = sd[1] * 2 * Math.PI + sky.t * .2, r = t.r * .55 * Math.sqrt(sd[2]);
        P.setXYZ(i, t.wx + w.x * lean + Math.cos(a) * r, sky.base[k] + h, t.wz + w.s * lean + Math.sin(a) * r);
      }
      P.needsUpdate = true;
    }
    // ---------- The flight ----------
    const S = {g: null, wing: null, third: true, lookYaw: 0, lookPitch: 0, cam: null, last: null, lastT: 0, beepT: 0, canT: 0, canopy: 0, hud: null, launchY: 0, said: {}};
    function liftAt(x, y, z) {
      const g = ctx.groundAt(x, z), agl = y - g, w = windL();let v = 0;
      for (const t of TH) v += PG.thermalLift({x: t.wx, s: t.wz, r: t.r, w: t.w}, x, z, agl, w, pw);
      const e = 6, grad = {x: (ctx.groundAt(x + e, z) - ctx.groundAt(x - e, z)) / (2 * e), s: (ctx.groundAt(x, z + e) - ctx.groundAt(x, z - e)) / (2 * e)};
      return v + PG.ridgeLift(w, grad, agl);
    }
    const env = {
      ground: (x, z) => ctx.groundAt(x, z), get wind() {return ctx.wind ? ctx.wind() : {x: 0, z: 0};}, lift: liftAt,
      blocked: (x, y, z) => (ctx.hits && ctx.hits(x, z, y + .2, y + 1.6)) || false,
      canopy: () => S.canopy
    };
    const game = {
      name: 'paraglide', walk: null, music: 'main',
      start() {
        const y = ctx.groundAt(LW.x, LW.z);S.g = new PG.Glider({x: LW.x, y, z: LW.z, yaw: launchYaw});S.launchY = y;S.lookYaw = S.lookPitch = 0;S.cam = null;S.said = {};S.last = {x: LW.x, z: LW.z, y};
        if (!S.wing) {S.wing = makeWing(T, ctx.slot ? ctx.slot() : 0);scene.add(S.wing);}S.wing.visible = true;
        if (ctx.clip) ctx.clip(.12, 2200);
        ctx.notice('🪂 The wing lies behind you. ✕ / Space (or the stick forward): run down the slope and the wing comes up · ○ / C pack up', 7);
        return {x: LW.x, z: LW.z, yaw: launchYaw, y};
      },
      update(dt, inp) {
        const g = S.g, raw = inp.raw || inp, held = raw.held || {}, pressed = raw.pressed || new Set();
        if (!g) return {done: 'The wing is packed up.'};
        pwT -= dt;if (pwT <= 0) {pwT = 2;pw = power();}
        // the camera: R3 / V first or third person; the right stick / mouse looks round
        if (pressed.has('r3') || pressed.has('view')) {S.third = !S.third;S.cam = null;}
        const sens = ctx.sens ? ctx.sens() : {pad: 1, mouse: 1}, m = raw.mouse || {dx: 0, dy: 0}, lk = raw.look || {x: 0, y: 0};
        S.lookYaw = Math.max(-2.6, Math.min(2.6, S.lookYaw - m.dx * .0024 * sens.mouse - lk.x * 2 * sens.pad * dt));
        S.lookPitch = Math.max(-1.2, Math.min(.9, S.lookPitch - m.dy * .0024 * sens.mouse - lk.y * 1.4 * sens.pad * dt));
        if (Math.abs(lk.x) < .1 && !m.dx) S.lookYaw *= Math.max(0, 1 - dt * .6);
        const mv = raw.move || {x: 0, y: 0};
        if (g.state === 'stand') {
          if (pressed.has('circle')) return packUp('You pack up the wing.');
          if (pressed.has('cross') || mv.y < -.6) {g.start();if (ctx.audio) ctx.audio.sfx('swish');ctx.notice('Run! The wing is coming up…', 2);}
        }
        if (g.state === 'run' || g.state === 'fly') {
          // the canopy height under you, a few times a second (the treetops: dense green, low over it, away from the launch)
          S.canT -= dt;if (S.canT <= 0) {S.canT = .4;const fromL = Math.hypot(g.pos.x - LW.x, g.pos.z - LW.z);S.canopy = g.state === 'fly' && fromL > 140 && g.agl < 14 && ctx.greenery && ctx.greenery(g.pos.x, g.pos.z) > .62 ? 7 : 0;}
          const inpG = {shift: mv.x, bl: Math.max(raw.l2 || 0, Math.max(0, mv.y)), br: Math.max(raw.r2 || 0, Math.max(0, mv.y)), bar: Math.max(held.r1 ? 1 : 0, Math.max(0, -mv.y - .15) / .85), flare: !!held.cross && g.state === 'fly', abort: mv.y > .6 || pressed.has('circle')};
          const ev = g.update(dt, inpG, env);
          if (ev === 'abort') {ctx.notice('You stop and the wing falls back down. ✕ to run again · ○ pack up', 3);}
          if (ev === 'inflate') {if (ctx.audio) ctx.audio.sfx('swish', {gain: .6});}
          if (ev === 'takeoff') {if (ctx.audio) ctx.audio.sfx('swish');ctx.notice('You fly! Straight out over the cleared slope first, then turn for Storo · ←→ / A D lean · [[L2 / R2|the right / left mouse button]] brakes · [[stick back|S]] both brakes · [[stick forward or R1|W or X]] speed bar · hold ✕ / Space to flare before you land · R3 / V the view', 9);}
          if (ev === 'land') return landed();
          if (ev === 'crash') return crashed();
          if (g.state === 'fly') {
            S.lastT -= dt;if (S.lastT <= 0 && !(env.blocked(g.pos.x, g.pos.y, g.pos.z))) {S.lastT = 1;S.last = {x: g.pos.x, z: g.pos.z, y: ctx.groundAt(g.pos.x, g.pos.z)};}
            // the vario: beeps faster the faster you climb
            S.beepT -= dt;if (g.vel.y > .3 && S.beepT <= 0 && ctx.audio) {S.beepT = Math.max(.18, .7 - g.vel.y * .15);ctx.audio.sfx('beep', {gain: .12});}
            if (ctx.audio && ctx.audio.rush) ctx.audio.rush(Math.min(.5, g.V / 30));
            const above = g.pos.y - S.launchY;if (above > 30 && !S.said.up) {S.said.up = true;ctx.notice('🌡️ Lift! You are above the launch. Thermals are where the birds circle; the wind up the hill holds you too.', 5);}
            if (ctx.clip) ctx.clip(g.agl > 600 ? .4 : .12, Math.min(9000, Math.max(2200, g.agl * 2.5 + 1600)));
          }
        }
        renderHud();
        return {camera: camera(), stand: {x: g.pos.x, z: g.pos.z, y: g.pos.y}};
      },
      poseOwn() {const g = S.g;if (!g || !S.third) return null;return {x: g.pos.x, y: g.pos.y, z: g.pos.z, yaw: g.yaw, stance: g.state === 'fly' ? 'sit' : 'stand', speed: g.state === 'run' ? g.run : 0};},
      poseJoints(av) {
        const g = S.g;if (!g || !av.joints) return;
        if (g.state === 'fly') {for (const side of [av.joints.L, av.joints.R]) {side.sh.rotation.set(-2.5, 0, 0);side.el.rotation.set(.3, 0, 0);}av.group.rotation.z = -g.bank * .7;}
        else if (g.state === 'run' || g.state === 'stand') {for (const side of [av.joints.L, av.joints.R]) {side.sh.rotation.set(-.6 - g.inflate * 1.6, 0, 0);side.el.rotation.set(.2, 0, 0);}}
      },
      stop() {end();}
    };
    function camera() {
      const g = S.g, head = {x: g.pos.x, y: g.pos.y + (g.state === 'fly' ? 1.25 : 1.65), z: g.pos.z}, yaw = g.yaw + S.lookYaw;
      poseWing(S.wing, g.pos.x, g.pos.y, g.pos.z, g.yaw, g.bank, g.state === 'stand' ? 0 : g.inflate, g.state === 'fly' ? -Math.min(.25, (g.flareT > 0 ? .2 : 0)) : 0);
      if (!S.third) {
        const p = -.18 + S.lookPitch, f = {x: -Math.sin(yaw) * Math.cos(p), y: Math.sin(p), z: -Math.cos(yaw) * Math.cos(p)};
        return {x: head.x, y: head.y, z: head.z, lookAt: new T.Vector3(head.x + f.x * 10, head.y + f.y * 10, head.z + f.z * 10)};
      }
      const back = 13, up = 5 + S.lookPitch * -6, want = new T.Vector3(g.pos.x + Math.sin(yaw) * back, g.pos.y + up, g.pos.z + Math.cos(yaw) * back);
      const gy = ctx.groundAt(want.x, want.z) + 1.5;if (want.y < gy) want.y = gy;
      S.cam = S.cam ? S.cam.lerp(want, .12) : want;
      return {x: S.cam.x, y: S.cam.y, z: S.cam.z, lookAt: new T.Vector3(g.pos.x, g.pos.y + 3.2, g.pos.z)};
    }
    function renderHud() {
      if (!S.hud && typeof document !== 'undefined' && ctx.root) {
        S.hud = document.createElement('div');S.hud.id = 'glideHud';ctx.root.append(S.hud);
        const css = document.createElement('style');css.textContent = '#glideHud{position:absolute;left:18px;bottom:120px;padding:8px 12px;border-radius:10px;background:var(--card,rgba(18,22,28,.84));color:#fff;font:13px system-ui,Segoe UI,Arial,sans-serif;pointer-events:none;display:grid;gap:2px;z-index:3;min-width:210px}#glideHud[hidden]{display:none}#glideHud b{font-size:15px}#glideHud .up{color:#7ee787}#glideHud .dn{color:#ff9e80}';document.head.append(css);
      }
      const g = S.g;if (!S.hud) return;S.hud.hidden = !g;if (!g) return;
      const d = Math.hypot(g.pos.x - TW.x, g.pos.z - TW.z), vy = g.vel.y, w = env.wind, ws = Math.hypot(w.x, w.z);
      const tl = world.toLocal(TW.x, TW.z), pl = world.toLocal(g.pos.x, g.pos.z), brg = (Math.atan2(tl.x - pl.x, -(tl.s - pl.s)) * 180 / Math.PI + 360) % 360;
      const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'], rel = ((brg - ((-g.yaw * 180 / Math.PI) % 360)) + 720) % 360;
      S.hud.innerHTML = g.state === 'fly' ? `<b>🪂 ${Math.round(g.agl)} m up · <span class="${vy >= 0 ? 'up' : 'dn'}">${vy >= 0 ? '↑' : '↓'} ${Math.abs(vy).toFixed(1)} m/s</span></b><span>${Math.round(g.V * 3.6)} km/h through the air · wind ${ws.toFixed(0)} m/s</span><span>Disenjordet ${arrows[Math.round(rel / 45) % 8]} ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} · ${pw > .6 ? 'thermals strong' : pw > .3 ? 'thermals fair' : pw > .1 ? 'thermals weak' : 'no thermals'}</span>`
        : g.state === 'run' ? `<b>🪂 Running… the wing ${Math.round(g.inflate * 100)} % up</b><span>[[Stick back|S]]: stop</span>` : `<b>🪂 Ready at Grefsenkollen</b><span>✕ / Space run · ○ / C pack up · wind ${ws.toFixed(0)} m/s</span>`;
    }
    function end() {
      if (S.wing) S.wing.visible = false;if (S.hud) S.hud.hidden = true;S.g = null;if (ctx.audio && ctx.audio.rush) ctx.audio.rush(0);if (ctx.clip) ctx.clip(.05, 450);
    }
    function packUp(text) {const p = S.last;end();return {done: text, teleport: p ? {x: p.x, z: p.z, yaw: launchYaw, y: p.y} : undefined};}
    function landed() {
      const g = S.g, d = Math.hypot(g.pos.x - TW.x, g.pos.z - TW.z), pts = PG.score(d), air = g.t;
      save.flights++;if (pts > 0) save.landings++;save.best = Math.max(save.best, pts);save.longest = Math.max(save.longest, Math.round(air));persist();
      const kr = 40 + Math.round(pts / 2);if (ctx.earn) ctx.earn(kr, pts ? `A paraglider landing on Disenjordet: ${pts} points` : 'A paraglider flight from Grefsenkollen');
      if (ctx.markBadge) {ctx.markBadge('glide-first');if (pts >= 70) ctx.markBadge('glide-target');if (air >= 300) ctx.markBadge('glide-long');}
      if (ctx.audio) ctx.audio.sfx(g.landing === 'soft' ? 'thud' : 'hit', {gain: g.landing === 'soft' ? .3 : .6});
      const how = g.landing === 'soft' ? 'A soft landing' : 'A hard landing (flare with ✕ just before the ground)';
      const text = `${how}! ${Math.floor(Math.round(air) / 60)} min ${Math.round(air) % 60} s in the air · ${d < 400 ? `${d.toFixed(1)} m from the cross: ${pts} points` : 'not on the field, but safe'} · +${kr} kr`;
      const p = ctx.safe ? ctx.safe(g.pos.x, g.pos.z) : null;end();
      return {done: text, teleport: {x: p ? p.x : g.pos.x, z: p ? p.z : g.pos.z, yaw: g.yaw, y: p ? p.y : g.pos.y}};
    }
    function crashed() {
      const g = S.g, why = g.why === 'trees' ? 'the trees' : 'a roof';save.flights++;persist();
      if (ctx.audio) ctx.audio.sfx('crash', {gain: .4});
      const back = S.last || {x: g.pos.x, z: g.pos.z};const p = (ctx.safe && ctx.safe(back.x, back.z)) || back;end();
      return {done: `Oops – you flew into ${why}. Nobody is hurt: you climb down, pack the wing and walk on (the walk of shame). Try again from Grefsenkollen!`, teleport: {x: p.x, z: p.z, yaw: g.yaw, y: p.y ?? ctx.groundAt(p.x, p.z)}};
    }
    // ---------- In the open world ----------
    function prompt() {
      const p = ctx.player;if (p.mode !== 'foot') return null;
      if (Math.hypot(p.x - LW.x, p.z - LW.z) > 4.5) return null;
      return {text: '🪂 Paragliding to Storo · □ Lay out the wing (free from the club)', act: () => ctx.startMinigame(game)};
    }
    let checkT = 0;
    function update(dt) {
      if (launch) aimSock(launch.sock, 1);if (field) aimSock(field.sock, 1);
      tickSky(dt);
      if ((checkT -= dt) > 0) return;checkT = .6;
      const l = here(), flying = !!S.g, dL = Math.hypot(l.x - L.x, l.s - L.s), dT = Math.hypot(l.x - TG.x, l.s - TG.s);
      if (dL < LAUNCH_BUILD && !launch) buildLaunch();else if (dL > LAUNCH_FREE && launch) dropLaunch();
      if ((dT < FIELD_BUILD || flying) && !field) buildField();else if (dT > FIELD_FREE && !flying && field) dropField();
      const nearSky = flying || dL < SKY_BUILD;pwT -= .6;if (pwT <= 0) {pwT = 2;pw = power();}
      if (nearSky && !sky) buildSky();else if (!nearSky && dL > SKY_FREE && sky) dropSky();
    }
    // ---------- Others: the wing above their figure ----------
    const others = new Map();
    function localState() {const g = S.g;return g ? {pg: PG.netPack(g)} : null;}
    function afterPose(r, st, gr, dt) {
      const w = PG.netRead(st && st.sl && st.sl.pg);let o = others.get(r.id);
      if (!w) {if (o) o.visible = false;return;}
      if (!o) {o = makeWing(T, r.slot || 0);scene.add(o);others.set(r.id, o);}
      o.visible = true;poseWing(o, gr.position.x, gr.position.y, gr.position.z, w.yaw, w.bank, w.state === 'stand' ? 0 : w.inflate);
      if (w.state === 'fly') {r.av.pose({stance: 'sit', speed: 0, dt});gr.rotation.z = -w.bank * .7;}
    }
    function onDrop(id) {const o = others.get(id);if (o) {o.removeFromParent();others.delete(id);}}
    function poi() {
      legend();const t = TG;
      return [{x: L.x, s: L.s, color: '#1e88e5', label: 'Paragliding (Grefsenkollen)', glyph: '🪂', info: ['Paragliding: take off from the Grefsenkollen viewpoint', '□ at the windsock lays out the wing; fly down to Storo.']},
        {x: t.x, s: t.s, color: '#1e88e5', label: 'Landing field (Disenjordet)', glyph: '◎', zoomLabel: 3, info: ['Paragliding landing field: Disenjordet by Storo', 'Land near the red cross for points (100 at the cross).']}];
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.glide-legend')) return;
      const s = document.createElement('span');s.className = 'glide-legend';s.innerHTML = '<i class="lg" style="background:#1e88e5"></i>Paragliding (🪂 take-off at Grefsenkollen, ◎ the landing field on Disenjordet by Storo)';box.insertBefore(s, box.querySelector('small'));
    }
    return {prompt, update, localState, afterPose, onDrop, poi, game, get save() {return save;}, get flying() {return !!S.g;},
      test: {S, launch: () => ({...LW, yaw: launchYaw}), target: () => TW, start: () => ctx.startMinigame(game), liftAt, power: () => pw, setPower: v => {pw = v;pwT = 99;}, built: () => ({launch: !!launch, field: !!field, sky: !!sky}), third: v => {S.third = v;}}};
  }
  return {create, wingGeo};
});

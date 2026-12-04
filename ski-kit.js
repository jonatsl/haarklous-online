/* The skiing kit (issue #193, made to be shared: the ski jump now, the slalom in the ski hills next, issue #194).
 * - The gear on a GameAvatars figure: skis (one under each foot, opened in a V when asked), a race suit over the jacket and the
 *   trousers, a helmet with goggles.
 * - Poses of a skier, set through the figure's joints (game-avatars.js joints): 'stand' (on skis), 'bar' (sitting on the start
 *   bar), 'tuck' (the in-run crouch / a downhill tuck: crouch 0..1), 'fly' (V style: lean, ski pitch, V), 'telemark', 'two' (two-foot
 *   landing), 'fall' (tumbling), 'turn' (carving: edge angle from roll, for the slalom).
 * - Snow contact: accel({v, slope, mu, cdA, mass, curv, brake}) -> dv/dt along a slope (gravity, ski friction on snow / ice with the
 *   extra load of a curve, air drag, braking). SkiJump uses it for the in-run and the out-run; a slalom course can use it per turn.
 * - The player state other players see, st.ski = [kind, phase, lean°, vee°, roll°, crouch × 10, ski pitch°, landing]:
 *   SkiKit.netState(p) / SkiKit.readNet(a). kind: 1 ski jump, 2 slalom, 3 cross-country, 4 toboggan, 5 biathlon (issue #251);
 *   phase: PHASES index. Older clients ignore it (they see a walking figure where the skier is). For 'stride' and 'pole' the
 *   landing slot carries the stroke's cycle (0..1).
 * - Issue #251 (game-winter.js): skier(av, {nordic}) thin cross-country skis and long poles, a knitted hat; {roller} short roller
 *   skis (summer); {sled} a wooden toboggan and no skis; {rifle} a biathlon rifle on the back (in the hands when shooting).
 *   Phases 'stride' (diagonal stride, cycle in tele), 'pole' (double poling), 'sled' (sitting on the toboggan, lean back),
 *   'prone' and 'aim' (shooting lying and standing).
 * Pure (Node-tested): accel, legIK, netState, readNet, PHASES, SURFACE. Browser: SkiKit.create({T}) -> {skier(av, opts), poseRemote(av,
 *   ski, g, dt, key), drop(key)}; skier(av, {suit, helmet, ski, alpine}) -> {pose(p), body(visible), skis, dispose()} (alpine: short
 *   skis and poles). poseRemote poses every kind (a ski jumper or an alpine skier), so one SkiKit instance serves all other players.
 * p for pose: {phase, crouch 0..1, lean (deg, the whole body forward from upright, about the feet, in every phase: on a slope the
 *   body stands at right angles to it), skiPitch (deg, tips up from
 *   level), vee (deg), roll (deg), tele (0..1 into the landing), spin (rad, tumbling), t (s)}.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkiKit = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, RHO = 1.15, RAD = Math.PI / 180;
  const PHASES = ['stand', 'bar', 'tuck', 'fly', 'telemark', 'two', 'fall', 'turn', 'stride', 'pole', 'sled', 'prone', 'aim'];
  // Ski friction on the surface (coefficient), for the slalom's pistes and the jump's tracks.
  const SURFACE = {ice: .016, track: .016, hard: .035, snow: .05, soft: .09, slush: .12};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Along a slope (radians, + = downhill): gravity, friction (with the load of a curve of curvature curv 1/m), drag, braking (m/s²).
  function accel({v = 0, slope = 0, mu = SURFACE.snow, cdA = .45, mass = 72, curv = 0, brake = 0}) {
    const load = G * Math.cos(slope) + v * v * Math.abs(curv);
    return G * Math.sin(slope) - mu * load - .5 * RHO * cdA * v * v / mass - (v > 0 ? brake : 0);
  }
  // Two-link leg (thigh, shin) in the plane of the leg: the hip joint `hy` m over the foot, the foot `z` m in front of it (+ = forward).
  // -> {hip, knee} rotations about x for game-avatars' legs (hip + = thigh forward, knee - = shin back).
  function legIK(hy, z, thigh = .43, shin = .43) {
    const D = clamp(Math.hypot(hy, z), .05, thigh + shin - 1e-4);
    const inner = Math.acos(clamp((thigh * thigh + shin * shin - D * D) / (2 * thigh * shin), -1, 1));
    const b = Math.acos(clamp((thigh * thigh + D * D - shin * shin) / (2 * thigh * D), -1, 1)), phi = Math.atan2(z, hy);
    return {hip: phi + b, knee: -(Math.PI - inner)};
  }
  const r1 = v => Math.round(v * 10) / 10;
  function netState({kind = 1, phase = 'stand', lean = 0, vee = 0, roll = 0, crouch = 0, skiPitch = 0, tele = 0, roller = 0}) {
    const a = [kind, Math.max(0, PHASES.indexOf(phase)), Math.round(lean), Math.round(vee), Math.round(roll), Math.round(clamp(crouch, 0, 1) * 10), Math.round(skiPitch), r1(tele)];
    if (roller) a.push(1);return a;
  }
  function readNet(a) {
    if (!Array.isArray(a) || a.length < 6) return null;
    return {kind: +a[0] || 1, phase: PHASES[a[1]] || 'stand', lean: +a[2] || 0, vee: +a[3] || 0, roll: +a[4] || 0, crouch: (+a[5] || 0) / 10, skiPitch: +a[6] || 0, tele: +a[7] || 0};
  }

  function create({T}) {
    // Shared shapes and materials.
    const skiGeo = (() => {
      // A jumping ski: 2.6 m long, 11.5 cm wide, the boot 1.1 m from the tail; the tip turns up. Origin at the boot, along -z.
      const shape = new T.Shape();const w = .0575;shape.moveTo(-w, 1.1);shape.lineTo(w, 1.1);shape.lineTo(w, -1.38);shape.quadraticCurveTo(w, -1.5, 0, -1.52);shape.quadraticCurveTo(-w, -1.5, -w, -1.38);shape.closePath();
      const g = new T.ExtrudeGeometry(shape, {depth: .022, bevelEnabled: false});g.rotateX(Math.PI / 2);g.translate(0, .005, 0);
      // the tip: bend the front 0.3 m up
      const p = g.attributes.position;for (let i = 0; i < p.count; i++) {const z = p.getZ(i);if (z < -1.2) p.setY(i, p.getY(i) + (z + 1.2) * (z + 1.2) * 1.6);}
      g.computeVertexNormals();return g;
    })();
    // An alpine ski (issue #194): 1.65 m, 7 cm wide, the boot in the middle, the tip and the tail turned up a little.
    const alpineGeo = (() => {
      const shape = new T.Shape();const w = .035;shape.moveTo(-w, .78);shape.quadraticCurveTo(-w, .83, 0, .84);shape.quadraticCurveTo(w, .83, w, .78);shape.lineTo(w * 1.15, -.7);shape.quadraticCurveTo(w, -.8, 0, -.82);shape.quadraticCurveTo(-w, -.8, -w * 1.15, -.7);shape.closePath();
      const g = new T.ExtrudeGeometry(shape, {depth: .02, bevelEnabled: false});g.rotateX(Math.PI / 2);g.translate(0, .005, 0);
      const p = g.attributes.position;for (let i = 0; i < p.count; i++) {const z = p.getZ(i);if (z < -.62) p.setY(i, p.getY(i) + (z + .62) * (z + .62) * 1.4);if (z > .7) p.setY(i, p.getY(i) + (z - .7) * (z - .7) * 1.2);}
      g.computeVertexNormals();return g;
    })();
    // A ski pole (1.2 m, grip at the top, a basket near the tip), along -y from the hand.
    const poleGeo = new T.CylinderGeometry(.009, .007, 1.2, 5);poleGeo.translate(0, -.6, 0);const basketGeo = new T.CylinderGeometry(.045, .045, .01, 8);basketGeo.translate(0, -1.08, 0);
    const poleMat = new T.MeshStandardMaterial({color: 0x9aa3ad, roughness: .35, metalness: .6});
    // Cross-country (issue #251): a 2 m ski, 4.5 cm wide, the tip turned up; a roller ski (summer): 70 cm with a wheel at each end.
    const nordicGeo = (() => {
      const shape = new T.Shape();const w = .0225;shape.moveTo(-w, .85);shape.lineTo(w, .85);shape.lineTo(w, -1.02);shape.quadraticCurveTo(w, -1.12, 0, -1.14);shape.quadraticCurveTo(-w, -1.12, -w, -1.02);shape.closePath();
      const g = new T.ExtrudeGeometry(shape, {depth: .018, bevelEnabled: false});g.rotateX(Math.PI / 2);g.translate(0, .005, 0);
      const p = g.attributes.position;for (let i = 0; i < p.count; i++) {const z = p.getZ(i);if (z < -.9) p.setY(i, p.getY(i) + (z + .9) * (z + .9) * 1.5);}
      g.computeVertexNormals();return g;
    })();
    const rollerGeo = new T.BoxGeometry(.05, .03, .7);rollerGeo.translate(0, .06, -.05);
    const wheelGeo = new T.CylinderGeometry(.04, .04, .045, 10);wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new T.MeshStandardMaterial({color: 0x202020, roughness: .8});
    // The toboggan (a Norwegian kjelke): two steel-shod runners curling up at the front, a slatted wooden seat, four legs.
    const woodMat = new T.MeshStandardMaterial({color: 0xa0612e, roughness: .7}), runnerMat = new T.MeshStandardMaterial({color: 0x30343a, roughness: .4, metalness: .6});
    const sledParts = [];
    {const box = (sx, sy, sz, x, y, z, mat, rx = 0) => {const g = new T.BoxGeometry(sx, sy, sz);if (rx) g.rotateX(rx);g.translate(x, y, z);sledParts.push([g, mat]);};
      for (const x of [-.19, .19]) {box(.035, .03, 1.0, x, .015, .05, runnerMat);box(.035, .03, .26, x, .1, -.52, runnerMat, -.75);box(.03, .16, .03, x, .1, -.3, woodMat);box(.03, .16, .03, x, .1, .4, woodMat);}
      for (let k = 0; k < 5; k++) box(.46, .025, .13, 0, .2, -.32 + k * .17, woodMat);
      box(.42, .03, .04, 0, .2, -.46, woodMat);}
    // A biathlon rifle (.22, about 1 m): stock, action, barrel, the rear sight.
    const rifleParts = [];
    {const box = (sx, sy, sz, x, y, z, mat) => {const g = new T.BoxGeometry(sx, sy, sz);g.translate(x, y, z);rifleParts.push([g, mat]);};
      const stock = new T.MeshStandardMaterial({color: 0x3a2a1c, roughness: .6}), steel = new T.MeshStandardMaterial({color: 0x1d1f22, roughness: .35, metalness: .7});
      box(.045, .12, .42, 0, -.03, .2, stock);box(.04, .05, .3, 0, .0, -.12, steel);box(.02, .02, .42, 0, .01, -.47, steel);box(.03, .035, .05, 0, .05, .05, steel);}
    const bindGeo = new T.BoxGeometry(.11, .06, .3), helmetGeo = new T.SphereGeometry(.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * .58), goggleGeo = new T.CylinderGeometry(.122, .122, .05, 18, 1, true, -1.1, 2.2);
    const skiMats = [0xd32f2f, 0x1565c0, 0xf9a825, 0x111418, 0xffffff].map(c => new T.MeshStandardMaterial({color: c, roughness: .35, metalness: .1}));
    const bindMat = new T.MeshStandardMaterial({color: 0x202326, roughness: .5}), goggleMat = new T.MeshStandardMaterial({color: 0x1b1b1f, roughness: .1, metalness: .6, emissive: 0x332200, emissiveIntensity: .2});
    const suits = new Map(), helmets = new Map();
    const suitMat = c => {if (!suits.has(c)) suits.set(c, new T.MeshStandardMaterial({color: c, roughness: .55, metalness: .05}));return suits.get(c);};
    const helmetMat = c => {if (!helmets.has(c)) helmets.set(c, new T.MeshStandardMaterial({color: c, roughness: .3, metalness: .2}));return helmets.get(c);};
    function skier(av, {suit = 0x1565c0, helmet = 0xf5f5f5, ski = 0, alpine = false, nordic = false, roller = false, sled = false, rifle = false} = {}) {
      const J = av.joints, g = av.group, skis = [], poles = [], extra = [];
      if (!sled) for (const side of [-1, 1]) {
        const s = new T.Group(), m = new T.Mesh(roller ? rollerGeo : nordic ? nordicGeo : alpine ? alpineGeo : skiGeo, roller ? wheelMat : skiMats[ski % skiMats.length]);m.castShadow = true;s.add(m);
        if (roller) for (const z of [-.37, .27]) {const w = new T.Mesh(wheelGeo, wheelMat);w.position.set(0, .04, z);s.add(w);}
        const b = new T.Mesh(bindGeo, bindMat);b.position.set(0, roller ? .085 : .035, -.02);if (nordic || roller) b.scale.set(.7, .7, .8);s.add(b);s.rotation.order = 'XYZ';s.userData.side = side;g.add(s);skis.push(s);
      }
      // alpine: a pole in each hand (at the end of the forearm, pointing down and back); cross-country poles are longer (1.5 m)
      if (alpine || nordic) for (const arm of [J.L, J.R]) {const q = new T.Group();q.position.set(0, -.27, 0);q.add(new T.Mesh(poleGeo, poleMat), new T.Mesh(basketGeo, poleMat));if (nordic) q.scale.set(1, 1.3, 1);arm.el.add(q);poles.push({q, arm});}
      let sledG = null, rifleG = null;
      if (sled) {sledG = new T.Group();for (const [geo, mat] of sledParts) {const m = new T.Mesh(geo, mat);m.castShadow = true;sledG.add(m);}g.add(sledG);}
      if (rifle) {rifleG = new T.Group();for (const [geo, mat] of rifleParts) rifleG.add(new T.Mesh(geo, mat));J.torso.add(rifleG);}
      // the head: a helmet and goggles downhill, a knitted hat for cross-country and the toboggan
      const hel = new T.Mesh(helmetGeo, helmetMat(helmet));hel.position.set(0, .035, .01);hel.castShadow = true;J.head.add(hel);
      if (nordic || sled) hel.scale.set(.93, .8, .93);
      const gog = new T.Mesh(goggleGeo, goggleMat);gog.position.set(0, .03, -.005);gog.rotation.y = Math.PI;if (!nordic && !sled) J.head.add(gog);
      av.wear(suitMat(suit), {clothes: true});
      const set = (o, x = 0, y = 0, z = 0) => o.rotation.set(x, y, z);
      function legs(hy, zl, zr, splay = .1) {
        // hy: the hip joints' height over the feet; zl / zr: each foot forward of the hips (m). Returns the feet (group frame).
        const feet = [];
        for (const [side, leg, z] of [[-1, J.legs.L, zl], [1, J.legs.R, zr]]) {const k = legIK(hy, z);set(leg.hip, k.hip, 0, 0);set(leg.kn, k.knee);feet.push({x: side * splay, z: -z});}
        return feet;
      }
      function pose(p) {
        const ph = p.phase || 'stand', c = clamp(p.crouch ?? 0, 0, 1), lean = (p.lean || 0) * RAD, vee = (p.vee || 0) * RAD, tele = clamp(p.tele || 0, 0, 1);
        // the poles: tips back and out (tucked: along the body)
        for (const {q} of poles) {q.rotation.set(-.9 - .5 * (ph === 'tuck' ? c : ph === 'turn' ? c * .6 : 0), 0, 0);q.visible = ph !== 'prone' && ph !== 'aim' && ph !== 'sled';}
        av.pose({stance: 'stand', speed: 0, dt: 0});// resets every joint
        let hipsY = .95, feet, skiPitch = (p.skiPitch || 0) * RAD, torso = 0, neck = 0, armX = 0, armZ = .12, elb = .2, groupLean = lean, spin = 0, footY = .045, armXs = null, elbs = null, hideSkis = false;
        const cyc = tele;
        if (ph === 'bar') {
          hipsY = .66;feet = legs(.61, .42, .42);torso = -.35;neck = .3;armX = -.55;armZ = .35;elb = .5;
        } else if (ph === 'tuck' || ph === 'turn') {
          const h = .9 - .42 * c;hipsY = h + .05;feet = legs(h, .1 * c, .1 * c, ph === 'turn' ? .12 : .1);torso = -(.45 + 1.0 * c);neck = .35 + .75 * c;armX = -.25 * c + .1;armZ = .1 + .1 * (1 - c);elb = .15;
        } else if (ph === 'fly') {
          // Body straight and forward over the skis, arms close along the body, the hands a little out.
          hipsY = .95;feet = legs(.9, .02, .02, .11);torso = -.06;neck = .9;armX = -.18;armZ = .3;elb = .05;groupLean = lean;
        } else if (ph === 'telemark' || ph === 'two') {
          const k = tele;
          if (ph === 'telemark') {hipsY = .95 - .2 * k;feet = legs(.9 - .2 * k, .38 * k, -.42 * k, .1);} else {hipsY = .95 - .22 * k;feet = legs(.9 - .22 * k, .08, .08, .12);}
          torso = -.25 - .1 * k;neck = .3;armX = .3;armZ = .25 + 1.0 * k;elb = .2;
        } else if (ph === 'stride') {
          // the diagonal stride: one leg kicks back as the other glides forward, the opposite arm plants its pole forward
          const w = Math.sin(cyc * Math.PI * 2);hipsY = .9;feet = legs(.86, .34 * w, -.34 * w, .1);torso = -.38 - .08 * c;neck = .3;
          armXs = [-.7 * w + .25, .7 * w + .25];elbs = [.35 + .15 * Math.max(0, w), .35 + .15 * Math.max(0, -w)];armZ = .1;
          for (const [i, {q}] of poles.entries()) q.rotation.set(-.35 - .5 * (i ? Math.max(0, w) : Math.max(0, -w)), 0, 0);
        } else if (ph === 'pole') {
          // double poling: the arms high and forward, then the whole body folds over the poles and pushes them back
          const k = cyc < .45 ? Math.sin(cyc / .45 * Math.PI / 2) : Math.cos((cyc - .45) / .55 * Math.PI / 2);
          hipsY = .92 - .1 * k;feet = legs(.88 - .1 * k, .02, .02, .1);torso = -.2 - .8 * k;neck = .3 + .5 * k;armX = 1.25 - 1.9 * k;elb = .4 - .25 * k;armZ = .14;
          for (const {q} of poles) q.rotation.set(-.4 - .9 * k, 0, 0);
        } else if (ph === 'sled') {
          // sitting on the toboggan, legs forward on the runners' curl, hands on the sides; lean back = lie down for speed
          hipsY = .3;feet = legs(.12, .66, .66, .14);torso = .12 + .5 * c;neck = -.15 - .35 * c;armX = .45 - .3 * c;armZ = .45;elb = .2;hideSkis = true;footY = .2;
        } else if (ph === 'prone') {
          // lying on the mat: the whole body forward about the feet, the head up, the rifle in both hands
          hipsY = .95;feet = legs(.9, 0, 0, .16);groupLean = 86 * RAD;torso = .05;neck = -1.25;armX = 2.55;armZ = .22;elb = .9;hideSkis = true;
        } else if (ph === 'aim') {
          // standing: feet apart, the rifle at the shoulder
          hipsY = .95;feet = legs(.92, .05, -.05, .2);torso = .02;neck = .15;armXs = [1.35, 1.1];elbs = [.75, 1.55];armZ = .1;hideSkis = false;
        } else if (ph === 'fall') {
          hipsY = .95;feet = legs(.85, .15, -.1, .2);torso = -.2;armX = 2.2;armZ = .6;spin = p.spin || 0;
        } else {
          feet = legs(.9, 0, 0, .12);
        }
        J.hips.position.y = hipsY;set(J.torso, torso);set(J.neck, neck);
        for (const [i, [s, arm]] of [[1, J.L], [-1, J.R]].entries()) {set(arm.sh, armXs ? armXs[i] : armX, 0, s * armZ);set(arm.el, elbs ? elbs[i] : elb);}
        if (rifleG) {if (ph === 'prone' || ph === 'aim') {rifleG.position.set(.06, .42, -.32);rifleG.rotation.set(ph === 'prone' ? 0 : 0, 0, 0);} else {rifleG.position.set(0, .3, .16);rifleG.rotation.set(0, 0, .7);rifleG.rotateX(Math.PI / 2);}}
        if (sledG) sledG.position.set(0, 0, -.1);
        // The whole body forward about the feet (flight), the roll, the tumbling; the skis under the feet, the V, the tips' pitch.
        const yaw = g.rotation.y;g.rotation.set(-groupLean + spin, yaw, -(p.roll || 0) * RAD, 'YXZ');
        skis.forEach((s, i) => {
          const f = feet[i], legLift = 0;s.visible = !hideSkis;
          s.position.set(f.x, footY - .05 + legLift, f.z);
          s.rotation.set(skiPitch + groupLean, -s.userData.side * vee / 2, ph === 'turn' ? (p.edge || 0) * RAD * -1 : 0);
          if (ph === 'fall') {s.position.x = f.x * 3;s.rotation.y += s.userData.side * .6;}
        });
      }
      function body(visible) {J.hips.visible = visible;}
      function dispose() {skis.forEach(s => g.remove(s));poles.forEach(({q, arm}) => arm.el.remove(q));J.head.remove(hel);J.head.remove(gog);if (sledG) g.remove(sledG);if (rifleG) J.torso.remove(rifleG);av.wear(null);J.hips.visible = true;}
      pose({phase: 'stand'});
      return {pose, body, skis, dispose};
    }
    // Other players on skis (game-multiplayer calls this after posing their avatar): the gear while st.ski is there.
    const remote = new Map();
    function poseRemote(av, st, g, dt, key) {
      let r = remote.get(key);const s = st && readNet(st.ski);
      if (!s) {if (r) {r.dispose();remote.delete(key);}return false;}
      if (r && r.kind !== s.kind) {r.dispose();remote.delete(key);r = null;}
      // kind 1: a ski jumper (long skis, red suit); kind 2: an alpine skier (short skis and poles, issue #194); 3 cross-country,
      // 4 toboggan, 5 biathlon (issue #251; st.ski[8] = 1: roller skis)
      if (!r) {
        const roller = Array.isArray(st.ski) && st.ski[8] === 1;
        r = s.kind === 2 ? skier(av, {suit: 0x2e7d32, helmet: 0x212121, ski: 2, alpine: true}) : s.kind === 3 ? skier(av, {suit: 0x283593, helmet: 0xc62828, ski: 4, nordic: !roller, roller})
          : s.kind === 4 ? skier(av, {helmet: 0x6d4c41, sled: true, suit: 0x455a64}) : s.kind === 5 ? skier(av, {suit: 0x00695c, helmet: 0xfdd835, ski: 3, nordic: !roller, roller, rifle: true}) : skier(av, {suit: 0xc62828, helmet: 0xffffff, ski: 1});
        r.kind = s.kind;remote.set(key, r);
      }
      // (strokes: the cycle runs on between updates at the rate it was sent)
      let tele = s.tele;if (s.phase === 'stride' || s.phase === 'pole') {r.cyc = ((r.cyc || 0) + dt / (s.phase === 'pole' ? 1.9 : 1.1)) % 1;if (Math.abs(r.cyc - s.tele) > .35 && Math.abs(r.cyc - s.tele) < .65) r.cyc = s.tele;tele = r.cyc;}
      r.pose({phase: s.phase, crouch: s.crouch, lean: s.lean, vee: s.vee, roll: s.roll, skiPitch: s.skiPitch, tele, spin: s.phase === 'fall' ? (performance.now() / 1000 * 4) % (Math.PI * 2) : 0});
      return true;
    }
    function drop(key) {const r = remote.get(key);if (r) {r.dispose();remote.delete(key);}}
    return {skier, poseRemote, drop};
  }
  return {PHASES, SURFACE, accel, legIK, netState, readNet, create};
});

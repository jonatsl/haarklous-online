/* The pink pennyboard (issue #195): an 18-inch plastic cruiser you find, keep in your bag and ride anywhere.
 *
 * Pure (Node-tested):
 *   step(b, inp, dt, env) -> events   one step of riding. b = newBoard(x, z, y, yaw); inp = {push, brake 0..1, steer -1..1, jump};
 *     env = {ground(x, z, y) -> height | null, surface(x, z, y) -> 'asphalt' | 'gravel' | 'grass' | ..., move?(p, d, y) -> {x, z}
 *     (walls), airMove?(p, d, y) -> {x, z}}. Events: 'push', 'pop', 'land', 'stop' (wheels against a kerb), 'fall'
 *     (b.fell = 'kerb' | 'wall' | 'stairs' | 'landing').
 *   Pushing: each push is a 0.3 s kick in a 0.7 s stroke (holding the button keeps the rhythm); up to about 18 km/h on the flat.
 *   Rolling resistance and push grip by surface (SURF), gravity along the slope, air drag; foot brake; carving with the lean
 *   (radius about 1.6 m at full lean, less when the wheels would slide); speed wobble over 35 km/h; an ollie (about 34 cm).
 *   A kerb or a wall hit fast, stairs, or a hard landing throw you off.
 *   load(text) / save(state): the saved state {owned, placed: {x, y, z, yaw} | null, dist}.
 * Browser: GamePennyboard.create(ctx) -> manager (see create).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GamePennyboard = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const KEY = 'haarklous-pennyboard-v1';
  // Board: 18" (0.457 m) x 0.13 m, deck top 10.5 cm up, 59 mm wheels.
  const BOARD = {L: .457, W: .13, deck: .105, wheelR: .03};
  const P = {cycle: .7, contact: .3, pushA: 2.6, pushTop: 5.5, pushRamp: 2.5, drag: .0036, brake: 3.2, maxLean: .35, carve: .55, grip: .8 * G,
    kickTurn: 2.4, wobble: 35 / 3.6, ollie: 2.6, kerb: .04, fallKerb: 1.2, fallHit: 2.8, fallLand: 4.6, steep: .45};
  // crr: rolling resistance (× g); push: how much of a push grips (soft ground eats it).
  const SURF = {asphalt: {crr: .012, push: 1, rough: .1}, tile: {crr: .01, push: 1, rough: 0}, wood: {crr: .011, push: 1, rough: .05}, metal: {crr: .011, push: 1, rough: .05},
    stone: {crr: .03, push: .9, rough: .5}, gravel: {crr: .09, push: .6, rough: .9}, sand: {crr: .25, push: .3, rough: 1}, grass: {crr: .2, push: .35, rough: .8}};
  SURF.none = SURF.grass;
  const newBoard = (x, z, y, yaw) => ({x, z, y, yaw, v: 0, vy: 0, air: false, lean: 0, pitch: 0, pt: 0, pushes: 0, t: 0, wob: 0, wobLean: 0, dist: 0, fell: null, kappa: 0, surface: 'asphalt'});

  // Is the ground ahead a stair (two or more steps within a metre) or steeper than P.steep?
  function stairsAhead(b, env, dir) {
    const f = {x: -Math.sin(b.yaw) * dir, z: -Math.cos(b.yaw) * dir};let prev = b.y, steps = 0;
    for (let i = 1; i <= 4; i++) {
      const d = i * .25, h = env.ground(b.x + f.x * d, b.z + f.z * d, prev);if (h === null || h === undefined) return true;
      if (Math.abs(h - prev) > .08) steps++;prev = h;
      if (i === 2 && Math.abs(h - b.y) / .5 > P.steep && steps === 0) return true;
    }
    return steps >= 2;
  }
  function step(b, inp, dt, env) {
    const ev = [];if (b.fell || dt <= 0) return ev;
    b.t += dt;const fall = why => {b.fell = why;ev.push('fall');return ev;};
    const sName = env.surface(b.x, b.z, b.y) || 'asphalt', S = SURF[sName] || SURF.asphalt;b.surface = sName;
    let f = {x: -Math.sin(b.yaw), z: -Math.cos(b.yaw)};
    // The slope under the board: 0.8 m ahead and behind; where one half has a step in it (a kerb) the other half counts, so a
    // kerb is not a hill. Smoothed.
    if (!b.air) {
      const hf = env.ground(b.x + f.x * .8, b.z + f.z * .8, b.y), hb = env.ground(b.x - f.x * .8, b.z - f.z * .8, b.y);
      const s1 = hf != null ? (hf - b.y) / .8 : null, s2 = hb != null ? (b.y - hb) / .8 : null;
      const sl = s1 === null ? s2 || 0 : s2 === null ? s1 : Math.abs(s1 - s2) > .05 ? (Math.abs(s1) < Math.abs(s2) ? s1 : s2) : (s1 + s2) / 2;
      b.pitch += (clamp(Math.atan(sl), -.35, .35) - b.pitch) * Math.min(1, dt * 8);
    }
    // Pushing: a stroke starts when the last one is over and the button is down (held = the rhythm goes on by itself).
    b.pt = Math.max(0, b.pt - dt);
    if (inp.push && b.pt <= 0 && !b.air && b.v < P.pushTop + .5 && b.v > -.3) {b.pt = P.cycle;b.pushes++;ev.push('push');}
    const contact = b.pt > P.cycle - P.contact;b.kick = b.pt > 0 ? 1 - b.pt / P.cycle : 0;
    const v0 = b.v, sgn = Math.sign(v0);let a = 0;
    if (!b.air) {
      if (contact) a += P.pushA * S.push * clamp((P.pushTop - b.v) / P.pushRamp, 0, 1);
      a -= sgn * (S.crr * G + P.drag * v0 * v0) + G * Math.sin(b.pitch);
      if (inp.brake > .05) a -= sgn * P.brake * clamp(inp.brake, 0, 1);
    } else a -= sgn * P.drag * v0 * v0;
    b.v = v0 + a * dt;
    // Friction and the brake stop the board, they do not push it back; standing on a gentle slope it stays.
    if (!b.air && !contact) {
      const pull = -G * Math.sin(b.pitch), hold = S.crr * G * 1.5 + (inp.brake > .05 ? P.brake : 0);
      if ((sgn && Math.sign(b.v) !== sgn) || (Math.abs(b.v) < .03 && Math.abs(pull) < hold)) b.v = Math.abs(pull) < hold ? 0 : b.v;
    }
    // Leaning (left stick) carves; standing still it is a kick turn.
    const steer = clamp(inp.steer || 0, -1, 1), sp = Math.abs(b.v);
    b.lean += (steer * P.maxLean - b.lean) * Math.min(1, dt * 6);
    if (!b.air) {
      let k = Math.sin(b.lean) / P.carve;const kmax = P.grip / Math.max(.01, b.v * b.v);if (Math.abs(k) > kmax) k = Math.sign(k) * kmax;
      b.kappa = k;b.yaw -= b.v * k * dt;
      if (sp < .4) b.yaw -= steer * P.kickTurn * dt * (1 - sp / .4);
    }
    // Speed wobble over 35 km/h: the board shakes and wanders a little (the foot brake calms it).
    b.wob = sp > P.wobble ? Math.min(1, (sp - P.wobble) / 3.5) * (inp.brake > .3 ? .4 : 1) : Math.max(0, b.wob - dt * 2);
    b.wobLean = b.wob * .16 * Math.sin(b.t * Math.PI * 2 * 6.5);if (!b.air) b.yaw += b.wobLean * dt * 1.2;
    // Jump: an ollie.
    // (on a ramp going up, the ramp's own lift adds to the pop: issue #249, kickers at the skate parks)
    if (inp.jump && !b.air) {b.air = true;b.vy = P.ollie + Math.max(0, b.v * Math.sin(b.pitch));b.y += .005;ev.push('pop');}
    f = {x: -Math.sin(b.yaw), z: -Math.cos(b.yaw)};
    const d = b.v * dt, want = {x: f.x * d, z: f.z * d};
    if (b.air) {
      const r = Math.abs(d) < 1e-7 ? {x: b.x, z: b.z} : env.airMove ? env.airMove(b, want, b.y) : {x: b.x + want.x, z: b.z + want.z}, got = Math.hypot(r.x - b.x, r.z - b.z);
      if (Math.abs(d) > 1e-5 && got < Math.abs(d) * .5) {if (sp > P.fallHit) return fall('wall');b.v = 0;}
      b.dist += got;b.x = r.x;b.z = r.z;b.vy -= G * dt;b.y += b.vy * dt;
      const g = env.ground(b.x, b.z, b.y + Math.max(.05, -b.vy * dt + .02));
      if (g !== null && g !== undefined && b.y <= g) {
        const impact = -b.vy;b.y = g;b.vy = 0;b.air = false;ev.push('land');
        if (impact > P.fallLand) return fall('landing');
        if (sp > .8 && stairsAhead(b, env, Math.sign(b.v))) return fall('stairs');
      }
      return ev;
    }
    if (Math.abs(d) < 1e-7) {const g = env.ground(b.x, b.z, b.y);if (g != null) b.y = g;return ev;}
    // Walls: the game's walker collision slides along them; hit fast, you fall off.
    const r = env.move ? env.move(b, want, b.y) : {x: b.x + want.x, z: b.z + want.z}, got = Math.hypot(r.x - b.x, r.z - b.z);
    if (got < Math.abs(d) * .6) {if (sp > P.fallHit) return fall('wall');b.v *= got / Math.abs(d);}
    // Kerbs and steps: up – a stop (slow) or a fall (fast); down – you roll off it and drop.
    const h1 = env.ground(r.x, r.z, b.y), dist = Math.max(got, 1e-4);
    if (h1 === null || h1 === undefined || h1 < b.y - P.kerb && (b.y - h1) > dist * .6) {
      if (sp > .8 && stairsAhead(b, env, Math.sign(b.v))) return fall('stairs');
      b.x = r.x;b.z = r.z;b.dist += got;b.air = true;b.vy = Math.max(0, b.v * Math.sin(b.pitch));return ev;// (off a ramp's lip you fly up: issue #249)
    }
    if (h1 - b.y > P.kerb && (h1 - b.y) > dist * .6) {
      if (sp > P.fallKerb) return fall('kerb');
      b.v = 0;ev.push('stop');return ev;
    }
    if ((h1 - b.y) / dist > P.steep && sp > .8) return fall('stairs');
    b.x = r.x;b.z = r.z;b.y = h1;b.dist += got;
    return ev;
  }
  function load(text) {
    let o = null;try {o = JSON.parse(text);} catch {}
    o = o && typeof o === 'object' ? o : {};const p = o.placed;
    const placed = p && [p.x, p.y, p.z, p.yaw].every(Number.isFinite) ? {x: p.x, y: p.y, z: p.z, yaw: p.yaw} : null;
    return {owned: !!o.owned, placed: o.owned ? placed : null, dist: Number.isFinite(+o.dist) ? +o.dist : 0};
  }
  const save = s => JSON.stringify({v: 1, owned: !!s.owned, placed: s.placed ? {x: +s.placed.x.toFixed(2), y: +s.placed.y.toFixed(2), z: +s.placed.z.toFixed(2), yaw: +s.placed.yaw.toFixed(3)} : null, dist: Math.round(s.dist || 0)});

  /* ---------- In the game ----------
   * create({T, lib, scene, audio, collision, world: () => walkWorld, surfaceAt(x, z, y), safeSpot(x, z, y) -> {x, z, y} | null,
   *   spots: [{x, z}] (where the boards lie until you have one), store (localStorage), notice(text, s), onBadge(), onRide(), onOff(p)})
   * -> {item, inBag(), use(player), prompt(player), tick(dt, input, player, camera, mode), ride(dt, input, look) -> view,
   *     netState(), hud(), poseRider(av, s, g, dt, key), drop(key), state, riding}
   */
  function create(ctx) {
    const {T, lib, scene, audio, collision} = ctx;
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let raw = null, S = load(null);
    const state = () => {const t = store.getItem(KEY);if (t !== raw) {raw = t;S = load(t);}return S;};
    const persist = () => {raw = save(S);store.setItem(KEY, raw);};
    // ---------- The model ----------
    function waffle() {
      const c = document.createElement('canvas');c.width = c.height = 64;const x = c.getContext('2d');
      x.fillStyle = '#ff7fb5';x.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {x.fillStyle = '#e45b98';x.fillRect(i * 16, j * 16, 16, 3);x.fillRect(i * 16, j * 16, 3, 16);x.fillStyle = '#ffa3cb';x.fillRect(i * 16 + 4, j * 16 + 4, 9, 2);}
      const t = new T.CanvasTexture(c);t.wrapS = t.wrapT = T.RepeatWrapping;t.repeat.set(25, 25);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;return t;
    }
    let parts = null;
    function partsOnce() {
      if (parts) return parts;
      const wt = waffle(), deckM = new T.MeshStandardMaterial({color: 0xffffff, map: wt, bumpMap: wt, bumpScale: 1.2, roughness: .55});
      // The deck: a rounded Penny outline (a little narrower at the nose), 12 mm thick, the tail and nose turned up.
      const s = new T.Shape(), n = 40, a = BOARD.W / 2, bl = BOARD.L / 2;
      for (let i = 0; i <= n; i++) {const t = i / n * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t), y = bl * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / 2.8), x = a * Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.8) * (y > 0 ? 1 - .1 * y / bl : 1);i ? s.lineTo(x, y) : s.moveTo(x, y);}
      const deck = new T.ExtrudeGeometry(s, {depth: .012, bevelEnabled: true, bevelThickness: .002, bevelSize: .002, bevelSegments: 1, curveSegments: 4});
      deck.rotateX(-Math.PI / 2);deck.translate(0, BOARD.deck - .014, 0);
      const p = deck.attributes.position;for (let i = 0; i < p.count; i++) {const z = p.getZ(i), e = Math.abs(z) - .16;if (e > 0) p.setY(i, p.getY(i) + Math.pow(e, 1.25) * (z > 0 ? .75 : .38));}
      deck.computeVertexNormals();
      const metal = lib.metal(0xc9cdd2, .3), wheelM = new T.MeshStandardMaterial({color: 0x37d3c4, roughness: .45}), bushM = new T.MeshStandardMaterial({color: 0xf2e14a, roughness: .6});
      const shoeM = new T.MeshStandardMaterial({color: 0x2b2f36, roughness: .8}), soleM = new T.MeshStandardMaterial({color: 0xf1f1ee, roughness: .7}), pantsM = lib.fabric ? lib.fabric(0x30394a) : new T.MeshStandardMaterial({color: 0x30394a, roughness: .9});
      parts = {deck, deckM, metal, wheelM, bushM, shoeM, soleM, pantsM, wheel: new T.CylinderGeometry(BOARD.wheelR, BOARD.wheelR, .044, 16), plate: new T.BoxGeometry(.05, .012, .075), hanger: new T.BoxGeometry(.11, .022, .03), axle: new T.CylinderGeometry(.005, .005, .17, 6),
        bush: new T.CylinderGeometry(.012, .012, .02, 10), shoe: new T.CapsuleGeometry(.045, .17, 4, 12).rotateX(Math.PI / 2).scale(1.05, .75, 1), sole: new T.CapsuleGeometry(.047, .18, 4, 12).rotateX(Math.PI / 2).scale(1.05, .3, 1),
        shin: new T.CapsuleGeometry(.045, .3, 4, 10)};
      return parts;
    }
    // One board: deck, trucks, wheels (named for spinning) and, for your own, your shoes on it (seen in first person).
    function boardMesh(withFeet) {
      const q = partsOnce(), g = new T.Group(), mk = (geo, m, x, y, z, parent = g) => {const o = new T.Mesh(geo, m);o.position.set(x, y, z);o.castShadow = true;o.receiveShadow = true;parent.add(o);return o;};
      mk(q.deck, q.deckM, 0, 0, 0);g.userData.wheels = [];
      for (const z of [-.15, .15]) {
        mk(q.plate, q.metal, 0, BOARD.deck - .02, z);mk(q.bush, q.bushM, 0, .068, z);mk(q.hanger, q.metal, 0, .048, z);mk(q.axle, q.metal, 0, BOARD.wheelR, z).rotation.z = Math.PI / 2;
        for (const x of [-.075, .075]) {const w = mk(q.wheel, q.wheelM, x, BOARD.wheelR, z);w.rotation.z = Math.PI / 2;g.userData.wheels.push(w);}
      }
      if (withFeet) {
        // Regular stance: left foot by the nose, right foot on the tail; both across the board, toes to the right.
        const feet = new T.Group();g.add(feet);g.userData.feet = feet;
        const foot = (z, turn) => {const f = new T.Group();f.position.set(0, BOARD.deck + .002, z);f.rotation.y = turn;feet.add(f);mk(q.sole, q.soleM, 0, .012, -.01, f);mk(q.shoe, q.shoeM, 0, .04, 0, f);const sh = mk(q.shin, q.pantsM, 0, .28, .07, f);sh.rotation.x = -.12;return f;};
        g.userData.front = foot(-.13, Math.PI / 2 - .25);g.userData.back = foot(.15, Math.PI / 2 + .1);
      }
      return g;
    }
    // Where a board stands: on the ground at (x, y, z), turned yaw, tipped by pitch and lean.
    const poseBoard = (g, x, y, z, yaw, pitch = 0, lean = 0) => {g.position.set(x, y, z);g.rotation.set(pitch, yaw, -lean, 'YXZ');};
    const spin = (g, v, dt) => {for (const w of g.userData.wheels) w.rotation.x -= v * dt / BOARD.wheelR;};

    // ---------- The boards lying in the world (until you have one) and yours ----------
    const found = (ctx.spots || []).map(sp => {const m = boardMesh(false);poseBoard(m, sp.x, sp.y, sp.z, sp.yaw || 0);m.visible = false;scene.add(m);return {...sp, m};});
    const mine = boardMesh(true);mine.visible = false;scene.add(mine);
    let b = null, hold = null, roll = null, tumble = null, sinceBadge = 0;
    const item = {id: 'pennyboard', name: '🛹 Pink pennyboard', use: 'board'};
    const world = () => ctx.world();
    const q = {x: 0, z: 0};
    const env = {
      ground(x, z, y) {q.x = x;q.z = z;const w = world(), s = collision.supportAt(w, q, y);if (s) return s.y;const g = collision.groundBelow(w, q, y + .05);return g ? g.y : null;},
      surface: (x, z, y) => ctx.surfaceAt(x, z, y),
      move(p, d, y) {const r = collision.move(world(), {x: p.x, z: p.z}, d, 1.5, y);return {x: r.x, z: r.z};},
      airMove(p, d, y) {return collision.airMove(world(), {x: p.x, z: p.z}, d, 1.5, y + .02, 3);}
    };
    function showMine() {
      const s = state();
      if (b) return;
      if (s.owned && s.placed) {mine.visible = true;mine.userData.feet.visible = false;poseBoard(mine, s.placed.x, s.placed.y, s.placed.z, s.placed.yaw);}
      else mine.visible = false;
    }
    // Riding starts on the board at (x, y, z) facing yaw.
    function begin(x, y, z, yaw) {
      const s = state();s.placed = null;persist();b = newBoard(x, z, y, yaw);hold = null;tumble = null;
      mine.visible = true;mine.userData.feet.visible = !ctx.third();roll = audio.engine('board');ctx.onRide();
      ctx.notice('🛹 Pennyboard · R2 / W push (hold for a steady rhythm) · left stick lean to carve · L2 / S foot brake · ✕ / Space ollie · R3 / V first / third person · □ step off · hold □ step off and pick it up', 8);
    }
    function end(pick, why) {
      if (!b) return;const s = state(), f = {x: -Math.sin(b.yaw), z: -Math.cos(b.yaw)};
      if (roll) {roll.stop();roll = null;}
      // You step off to the heel side (left of the way you ride); the board stays, or goes into your bag.
      const side = {x: -f.z, z: f.x}, off = ctx.safeSpot(b.x - side.x * .45, b.z - side.z * .45, b.y) || {x: b.x, z: b.z, y: b.y};
      if (pick) {s.placed = null;mine.visible = false;ctx.notice('🛹 The pennyboard is in your bag (D-pad ↓ / ↓)', 2.5);}
      else {s.placed = {x: b.x, y: b.y, z: b.z, yaw: b.yaw};mine.userData.feet.visible = false;poseBoard(mine, b.x, b.y, b.z, b.yaw);}
      persist();b = null;hold = null;tumble = null;ctx.onOff(off, why);
    }
    function use(player) {
      const s = state();if (!s.owned || s.placed || b) return false;
      begin(player.x, player.feet, player.z, player.yaw);audio.sfx('boardLand');return true;
    }
    function prompt(player) {
      const s = state(), near = (x, z, y) => Math.hypot(player.x - x, player.z - z) < 1.3 && Math.abs(player.feet - y) < 1.2;
      if (!s.owned) for (const sp of found) if (near(sp.x, sp.z, sp.y)) return {text: '🛹 □ Pick up the pink pennyboard (18-inch, plastic)', act: () => {
        s.owned = true;s.placed = null;persist();for (const o of found) o.m.visible = false;audio.sfx('boardPop');
        ctx.notice('🛹 The pink pennyboard is yours. Open your bag (D-pad ↓ / ↓) and use it to put it down and ride.', 6);
      }};
      if (s.owned && s.placed && near(s.placed.x, s.placed.z, s.placed.y)) return {text: '🛹 □ Step on the pennyboard · hold □ pick it up', act: () => {hold = {t: 0, foot: true};}};
      return null;
    }
    // Every frame (any mode): the found boards' visibility, a □ press being held on foot, your board when it is not ridden.
    function tick(dt, input, player) {
      const s = state();for (const o of found) o.m.visible = !s.owned && Math.hypot(o.x - player.x, o.z - player.z) < 120;
      if (hold && hold.foot) {
        if (!s.placed) hold = null;
        else if (input.held.square) {hold.t += dt;if (hold.t > .45) {hold = null;s.placed = null;persist();mine.visible = false;audio.sfx('boardPop');ctx.notice('🛹 The pennyboard is in your bag (D-pad ↓ / ↓)', 2.5);}}
        else {const p = s.placed;hold = null;begin(p.x, p.y, p.z, p.yaw);}
      }
      if (!b) showMine();
    }
    // Riding, every frame in the board mode. input: the game's input; look: {third}. Returns where you are and how the
    // camera should look: {x, y (deck top), z, yaw, pitch, roll, eye drop, speed}.
    function ride(dt, input, look) {
      if (!b) return null;
      if (tumble) {
        tumble.t += dt;const k = Math.min(1, tumble.t / tumble.T);b.v *= Math.exp(-dt * 3);
        if (k >= 1) {const p = tumble.to, yaw = tumble.yaw;b.v = 0;end(false, 'fall');return {x: p.x, y: p.y, z: p.z, yaw, pitch: 0, roll: 0, drop: 0, speed: 0, done: true};}// (end() clears tumble)
        const p = {x: tumble.from.x + (tumble.to.x - tumble.from.x) * k, z: tumble.from.z + (tumble.to.z - tumble.from.z) * k};
        return {x: p.x, y: tumble.from.y + (tumble.to.y - tumble.from.y) * k, z: p.z, yaw: tumble.yaw, pitch: -.4 * Math.sin(Math.PI * k), roll: tumble.side * .9 * Math.sin(Math.PI * Math.min(1, k * 1.4)), drop: 1.05 * Math.sin(Math.PI * Math.min(1, k * 1.2)), speed: 0, tumbling: true};
      }
      // □: tap steps off, hold picks it up.
      if (input.pressed.has('square')) hold = {t: 0};
      if (hold && !hold.foot) {if (input.held.square) {hold.t += dt;if (hold.t > .45) {audio.sfx('boardPop');end(true, 'pick');return {done: true};}} else {end(false, 'off');return {done: true};}}
      const steer = Math.abs(input.move.x) > .08 ? input.move.x : 0;
      const inp = {push: input.r2 > .4, brake: input.l2, steer: steer + (look.drunk ? Math.sin(performance.now() / 700) * .4 * look.drunk : 0), jump: input.pressed.has('cross')};
      // Tricks (issue #249, game-skatepark.js): a grind moves the board itself; the rest watches the ride.
      const tr = ctx.tricks, own = tr ? tr.before(b, inp, dt, input, env) : null, ev = own || step(b, inp, dt, env), s = state();
      if (tr) tr.after(b, inp, ev, dt, input);
      for (const e of ev) {
        if (e === 'push') audio.sfx('boardPush', {gain: .7});
        else if (e === 'pop') audio.sfx('boardPop');
        else if (e === 'land') audio.sfx('boardLand');
        else if (e === 'stop') audio.sfx('thud', {gain: .25});
      }
      s.dist += Math.abs(b.v) * dt;sinceBadge += Math.abs(b.v) * dt;
      if (sinceBadge > 20) {sinceBadge = 0;persist();if (s.dist >= 500 && ctx.onBadge) ctx.onBadge();}
      if (b.fell) {
        // A short tumble forward and to the side, then you stand up; the board rolls on a little and stops.
        audio.sfx('boardFall');if (roll) {roll.stop();roll = null;}
        const f = {x: -Math.sin(b.yaw), z: -Math.cos(b.yaw)}, v = Math.min(4, Math.abs(b.v)), to = ctx.safeSpot(b.x + f.x * (.8 + v * .35), b.z + f.z * (.8 + v * .35), b.y) || {x: b.x, z: b.z, y: b.y};
        tumble = {t: 0, T: .95, from: {x: b.x, y: b.y, z: b.z}, to, yaw: b.yaw, side: b.lean >= 0 ? 1 : -1, why: b.fell};
        const back = b.fell === 'wall' || b.fell === 'kerb' ? -.25 : .6;b.x += f.x * back;b.z += f.z * back;b.v = 0;b.lean = 0;b.wobLean = 0;
        poseBoard(mine, b.x, b.y, b.z, b.yaw);mine.userData.feet.visible = false;
        ctx.notice(b.fell === 'bail' ? '💥 Bail! Land with the board straight (and the flip done)' : b.fell === 'balance' ? '💥 You lost your balance' : b.fell === 'stairs' ? '💥 Stairs – you fell off' : b.fell === 'kerb' ? '💥 The kerb stopped the wheels – you fell off (✕ / Space ollies over it)' : b.fell === 'landing' ? '💥 Too hard a landing' : '💥 You hit it and fell off', 2.5);
        return {x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: 0, roll: 0, drop: 0, speed: 0, tumbling: true};
      }
      if (roll) roll.set(b.air ? 0 : Math.abs(b.v), (SURF[b.surface] || SURF.asphalt).rough, inp.brake && Math.abs(b.v) > .2 ? inp.brake : 0);
      const lean = b.lean * .55 + b.wobLean, tv = ctx.tricks ? ctx.tricks.visual(b) : null;b.tv = tv;
      poseBoard(mine, b.x, b.y, b.z, b.yaw + (tv ? tv.spin + (tv.slide ? Math.PI / 2 : 0) : 0), (b.air ? Math.min(.35, b.vy * .12) : b.pitch) + (tv ? tv.pitch : 0), lean + (tv ? tv.roll : 0));spin(mine, b.v, dt);
      mine.userData.feet.visible = !look.third;
      // The back foot pushes: off the tail, down beside the board (toe side) and back, then onto the tail again.
      const bk = mine.userData.back, k = b.kick;
      if (k > 0 && k < 1) {const down = Math.sin(Math.PI * Math.min(1, k / .85)), along = k < .43 ? -.1 + k / .43 * .45 : .35 - (k - .43) / .57 * .5;bk.position.set(.17 * down, BOARD.deck + .002 - (BOARD.deck + .002) * down, .15 + (along - .15) * down);bk.rotation.y = Math.PI / 2 + .1 - 1.2 * down;}
      else {bk.position.set(0, BOARD.deck + .002, .15);bk.rotation.y = Math.PI / 2 + .1;}
      return {x: b.x, y: b.y + BOARD.deck, z: b.z, yaw: b.yaw, pitch: b.pitch, roll: lean * .6, drop: 0, speed: Math.abs(b.v), air: b.air};
    }
    const hud = () => b ? `🛹 ${Math.round(Math.abs(b.v) * 3.6)} km/h${b.wob > .2 ? ' · wobble!' : ''}` : '';
    // For the lobby: [lean, kick 0..1, 1 = tumbling]; the position goes in st.p (the deck top) and st.y.
    // (issue #249: and the trick's [spin, flip roll, manual pitch], so others see your tricks; older clients read the first three)
    const r2 = v => Math.round(v * 100) / 100;
    const netState = () => b ? [r2(b.lean * .55 + b.wobLean), r2(b.kick || 0), tumble ? 1 : 0, ...(b.tv && (b.tv.spin || b.tv.roll || b.tv.pitch || b.tv.slide) ? [r2(b.tv.spin + (b.tv.slide ? Math.PI / 2 : 0)), r2(b.tv.roll), r2(b.tv.pitch)] : [])] : null;
    // Other players on their boards (game-multiplayer.js calls this after posing the avatar): the board under their feet,
    // the avatar sideways on it, the push leg; key = their id.
    const remote = new Map();
    function poseRider(av, st, g, dt, key) {
      // (the remote's position is set by the lobby code; a spin turns the rider with the board, issue #249)
      let m = remote.get(key);
      if (st.st !== 'board' || !Array.isArray(st.pn)) {if (m) m.visible = false;return false;}
      if (!m) {m = boardMesh(false);scene.add(m);remote.set(key, m);}
      const lean = +st.pn[0] || 0, kick = +st.pn[1] || 0, yaw = g.rotation.y, sp = +st.pn[3] || 0, rl = +st.pn[4] || 0, pt = +st.pn[5] || 0;m.visible = true;
      poseBoard(m, g.position.x, g.position.y - BOARD.deck, g.position.z, yaw + sp, pt, lean + rl);
      const last = m.userData.last;if (last) spin(m, Math.hypot(g.position.x - last.x, g.position.z - last.z), 1);m.userData.last = {x: g.position.x, z: g.position.z};
      if (st.pn[2]) {av.pose({stance: 'crouch', speed: 0, dt});return true;}
      g.rotation.set(0, yaw + sp, -lean, 'YXZ');av.pose({stance: 'board', speed: 0, dt, kick});
      return true;
    }
    function drop(key) {const m = remote.get(key);if (m) {scene.remove(m);remote.delete(key);}}
    // Your own avatar in third person: places it on the board and says how to pose it ({stance, kick}).
    function poseOwn(g) {
      if (!b) return null;
      if (tumble) {const k = Math.min(1, tumble.t / tumble.T);g.position.set(tumble.from.x + (tumble.to.x - tumble.from.x) * k, tumble.from.y + (tumble.to.y - tumble.from.y) * k, tumble.from.z + (tumble.to.z - tumble.from.z) * k);g.rotation.set(0, b.yaw, 0);return {stance: 'crouch', kick: 0};}
      const tv = b.tv;g.position.set(b.x, b.y + BOARD.deck, b.z);g.rotation.set(0, b.yaw + (tv ? tv.spin + (tv.slide ? Math.PI / 2 : 0) : 0), -(b.lean * .55 + b.wobLean), 'YXZ');return {stance: 'board', kick: b.kick || 0};
    }
    return {item, KEY, get state() {return state();}, get riding() {return !!b;}, get board() {return b;}, tumble: () => tumble, inBag: () => {const s = state();return s.owned && !s.placed && !b;},
      use, prompt, tick, ride, hud, netState, poseRider, poseOwn, drop, end, found, mine, env};
  }
  return {step, newBoard, stairsAhead, load, save, KEY, BOARD, P, SURF, create};
});

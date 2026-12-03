/* Car drifting (issue #196): an arcade slide model on top of the cars' old kinematic steering, and its smoke, skid marks,
 * score and controller rumble.
 *
 * The car keeps today's model while it grips: the old speed and steering formulas, and yaw -= speed * tan(steer) / 2.63 * dt.
 * A slide starts only on purpose (the handbrake while steering, full throttle in a hard turn in a strong car, lifting off
 * the throttle in a fast hard turn) or on a slippery road (rain, sleet, snow). In a slide the car has a slip angle
 * `slip` (rad, body yaw minus the direction it travels; + = nose to the left of the way it goes): the body is drawn at its
 * yaw and the car moves along yaw - slip. The angle eases toward a target set by the inputs: throttle + steering into the
 * turn hold it, letting off or counter-steering ends it smoothly. The path curves with the steering (less than when
 * gripping) and with the rear's grip and the throttle pulling it round, never more than the road's grip allows. The angle
 * is capped below 66°, so the car never spins.
 *
 * Pure (Node-tested in tests/drift.test.cjs):
 *   step(car, input, dt, mu)  car = {speed, yaw, steerAngle, slip, airborne, drift: {power 0..1, slide 0..1}}, its slide
 *                             state is kept in car.ds; input = {throttle, brake, steer (-1..1, + right), handbrake}
 *                             -> car.ds.level (0..1: how hard the tyres slide: smoke, squeal, marks, rumble)
 *   oldStep(car, input, dt)   the model before issue #196 (for the tests)
 *   surfaceGrip(weather, snowGround) -> mu (1 dry, about .7 wet, .45 snow, .3 ice)
 *   PROFILES                  per parked-car type (game-fleet.js): power (strong cars slide under power) and slide (a lorry hardly)
 *   Scorer                    update(dt, car) -> {points, seconds} when a drift ends ({lost: true, points} after a crash);
 *                             .points while drifting
 *   pay(points) -> kroner
 * Browser only:
 *   createFx({T, scene, heightAt, viewHeight}) -> {tyres(car, dt, level), update(dt, camera), smoke, marks}
 *   rumble(gamepad, level)    the DualShock's motors while the tyres slide (Gamepad API, where the browser has it)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameDrift = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, WB = 2.63, MAX_SLIP = 1.15;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const DEFAULT = {power: .55, slide: 1};
  // Parked cars (game-parking.js types): electric saloons and pickups are strong, small cars and vans weak, lorries hardly slide.
  const PROFILES = {small: {power: .35, slide: 1}, hatch: {power: .6, slide: 1}, sedan: {power: .9, slide: 1}, estate: {power: .55, slide: 1},
    suv: {power: .65, slide: .9}, van: {power: .4, slide: .7}, pickup: {power: .75, slide: .9}, taxi: {power: .55, slide: 1}, v70: {power: .6, slide: 1},
    lorry: {power: .1, slide: .15}, police: {power: .95, slide: 1}};

  // The road's grip from the weather (game-weather.js state) and an amount of snow lying on the ground (0..1).
  function surfaceGrip(w, snowGround = 0) {
    let mu = 1;
    if (w) {
      const k = w.kind, i = clamp(+w.intensity || 0, 0, 1), t = Number.isFinite(+w.temp) ? +w.temp : 5;
      if (k === 'rain') mu = .78 - .1 * i;
      else if (k === 'sleet') mu = .6 - .1 * i;
      else if (k === 'snow') mu = t > 1.5 ? .62 : .48 - .1 * i;
      if (t <= 0 && (k === 'rain' || k === 'sleet')) mu = Math.min(mu, .32);// freezing rain: ice
    }
    const s = clamp(+snowGround || 0, 0, 1);if (s > 0) mu = Math.min(mu, 1 - .62 * s);
    return clamp(mu, .25, 1);
  }

  // The car model before issue #196 (kinematic bicycle model, no slip).
  function oldStep(c, inp, dt) {
    const v = c.speed, steer = clamp(inp.steer, -1, 1), grip = c.airborne ? 0 : 1;
    const forwardAcc = grip * inp.throttle * Math.max(1, 4.2 - Math.abs(v) * .08), braking = grip * inp.brake * (v > .3 ? 8 : 0), reverse = grip * inp.brake * (v <= .3 ? 2.2 : 0);
    c.speed = Math.max(-5, Math.min(36, v + (forwardAcc - braking - reverse - v * .03 - grip * Math.sign(v) * .2) * dt));
    if (grip && Math.abs(c.speed) < .05 && inp.throttle < .05 && inp.brake < .05) c.speed = 0;
    c.steerAngle += (steer * .6 * Math.max(.35, 1 - Math.abs(v) / 30) - c.steerAngle) * Math.min(1, dt * 5);
    c.yaw -= grip * c.speed * Math.tan(c.steerAngle) / WB * dt;
  }

  function step(c, inp, dt, mu = 1) {
    const P = c.drift || DEFAULT, st = c.ds || (c.ds = {n: 0, kick: 0, hiAgo: 9, level: 0});
    const v = c.speed, grip = c.airborne ? 0 : 1, steer = clamp(inp.steer, -1, 1), thr = clamp(inp.throttle || 0, 0, 1), hb = grip && inp.handbrake ? 1 : 0;
    const b0 = c.slip || 0;
    // Along the car: today's model, plus the locked rear wheels of the handbrake and the scrub of a sliding car.
    const forwardAcc = grip * thr * Math.max(1, 4.2 - Math.abs(v) * .08), braking = grip * inp.brake * (v > .3 ? 8 : 0), reverse = grip * inp.brake * (v <= .3 ? 2.2 : 0);
    const scrub = grip * Math.abs(Math.sin(b0)) * 2.2 * Math.sign(v), hbAcc = hb * (v > .3 ? 2.6 : 0);
    c.speed = Math.max(-5, Math.min(36, v + (forwardAcc - braking - reverse - v * .03 - grip * Math.sign(v) * .2 - scrub - hbAcc) * dt));
    if (grip && Math.abs(c.speed) < .05 && thr < .05 && inp.brake < .05) c.speed = 0;
    c.steerAngle += (steer * .6 * Math.max(.35, 1 - Math.abs(v) / 30) - c.steerAngle) * Math.min(1, dt * 5);
    const V = c.speed, wg = grip * V * Math.tan(c.steerAngle) / WB;// today's turn rate (the car turns left at -wg rad/s)
    st.hiAgo = thr > .7 ? 0 : st.hiAgo + dt;st.kick = Math.max(0, st.kick - dt);
    if (!grip) {st.level = 0;return st.level;}// in the air: nothing changes until it lands
    // Would the car break loose now, and which way (n = +1 left, -1 right)?
    const demand = Math.abs(V * wg), dir = -Math.sign(wg), lowMu = mu < .9;
    const lift = V > 11 && thr < .2 && st.hiAgo < .3 && Math.abs(steer) > .45 && demand > mu * G * 1.2 && P.slide > .3;
    const starts = dir !== 0 && V > 4.5 && ((hb && V > 5 && Math.abs(steer) > .12) || (V > 8 && thr * P.power > .5 && Math.abs(steer) > .55 && demand > mu * G * (2.4 - 1.4 * P.power)) || lift || (lowMu && V > 6 && demand > mu * G * 2.3));
    if (!st.n && starts) {st.n = dir;if (lift) st.kick = .6;}
    else if (st.n && starts && dir !== st.n && Math.abs(b0) < .06) {st.n = dir;if (lift) st.kick = .6;}// a flick the other way
    if (!st.n) {c.slip = 0;c.yaw -= wg * dt;st.level = 0;return 0;}// gripping: exactly as before
    // Sliding. The slip angle eases toward a target the inputs set.
    const n = st.n, into = -steer * n;// + = steering into the turn, - = counter-steering
    const hold = clamp((into - .05) / .55, 0, 1);
    let A = hb ? .55 + .35 * Math.abs(steer) : thr * (.25 + .45 * P.power) * hold + .25 * Math.max(0, into) * (thr > .2 ? 1 : .3);
    if (lowMu) A += clamp((demand / (mu * G) - 2.3) * .15, 0, .35) + (hb || thr > .3 ? (1 - mu) * .25 : 0);
    if (st.kick > 0) A = Math.max(A, .3);
    if (into < -.2 && !hb) A = Math.max(0, A - .6 * -into);
    if (Math.abs(V) < 3) A = 0;
    A = clamp(A * P.slide, 0, MAX_SLIP);
    const target = n * A, growing = Math.abs(target) > Math.abs(b0);
    const k = Math.abs(V) < 3 ? 4 : growing ? 2.4 * (hb ? 1.5 : 1) : (2 + 1.5 * Math.max(0, -into)) * (mu < .6 ? .7 : 1);
    let b1 = clamp(b0 + (target - b0) * (1 - Math.exp(-k * dt)), -MAX_SLIP, MAX_SLIP);
    // The path: the front wheels steer it (less than when gripping); the rear's grip and the throttle pull it round toward the
    // nose; never sharper than the road's grip allows.
    const cK = (mu * G * .55 + thr * 3.2 * P.power) / Math.max(4, Math.abs(V)), lim = mu * G * 1.3 / Math.max(3, Math.abs(V));
    const courseRate = clamp(-wg * .6 + cK * b0 * Math.sign(V || 1), -lim, lim);
    if (Math.abs(b1) < .02 && A === 0 || Math.abs(V) < 1.2 || V < 0) {b1 = 0;st.n = 0;}
    c.yaw += courseRate * dt + (b1 - b0);c.slip = b1;
    st.level = clamp(Math.abs(b1) / .5, 0, 1) * clamp((Math.abs(V) - 2) / 6, 0, 1);
    if (hb && Math.abs(V) > 2) st.level = Math.max(st.level, .5);
    return st.level;
  }

  // ---------- The drift score: angle (degrees) × speed (km/h) × time; a drift ends after 0.9 s without one ----------
  class Scorer {
    constructor() {this.points = 0;this.seconds = 0;this.calm = 0;this.lastV = 0;this.lost = false;}
    update(dt, c) {
      const a = Math.abs(c.slip || 0), V = Math.abs(c.speed || 0), crashed = this.lastV - V > 3 && dt < .2;this.lastV = V;
      if (crashed && this.points > 0) {const r = {lost: true, points: Math.round(this.points)};this.points = 0;this.seconds = 0;this.lost = true;return r;}
      if (a > .2 && V > 5 && !c.airborne) {this.points += a * 57.3 * V * 3.6 * dt * .15;this.seconds += dt;this.calm = 0;this.lost = false;return null;}
      if (this.points > 0 && (this.calm += dt) > .9) {const r = {points: Math.round(this.points), seconds: Math.round(this.seconds * 10) / 10};this.points = 0;this.seconds = 0;return r;}
      return null;
    }
  }
  const pay = points => points >= 500 ? Math.min(60, Math.floor(points / 100)) : 0;

  // ---------- Controller rumble while the tyres slide (Gamepad API: Chrome and Edge have it for the DualShock 4) ----------
  let rumbleAt = 0;
  function rumble(pad, level) {
    const a = pad && pad.vibrationActuator;if (!a || !a.playEffect || !(level > .05)) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();if (now - rumbleAt < 110) return false;rumbleAt = now;
    try {const p = a.playEffect('dual-rumble', {duration: 140, startDelay: 0, strongMagnitude: clamp(level * .45, 0, 1), weakMagnitude: clamp(level * .8, 0, 1)});if (p && p.catch) p.catch(() => {});} catch {return false;}
    return true;
  }

  // ---------- Smoke (one Points object, pooled puffs) and skid marks (one mesh, a ring of quads that fade) ----------
  function createFx({T, scene, heightAt, viewHeight = () => 720}) {
    // Smoke: each puff grows, rises a little, drifts back and fades; size and alpha per puff in a small shader.
    const SN = 160, sPos = new Float32Array(SN * 3), sSize = new Float32Array(SN), sAlpha = new Float32Array(SN), puffs = [];
    for (let i = 0; i < SN; i++) puffs.push({age: 1, life: 1, vx: 0, vy: 0, vz: 0, s0: 1});
    const sGeo = new T.BufferGeometry();sGeo.setAttribute('position', new T.BufferAttribute(sPos, 3));sGeo.setAttribute('size', new T.BufferAttribute(sSize, 1));sGeo.setAttribute('alpha', new T.BufferAttribute(sAlpha, 1));
    const sMat = new T.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {scale: {value: 400}, tint: {value: new T.Color(.82, .82, .8)}},
      vertexShader: 'attribute float size; attribute float alpha; varying float vA; uniform float scale; void main(){vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/max(.5,-mv.z); gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying float vA; uniform vec3 tint; void main(){vec2 d=gl_PointCoord-.5; float r=dot(d,d)*4.0; if(r>1.0) discard; float a=vA*(1.0-r)*(1.0-r); gl_FragColor=vec4(tint,a);}'});
    const smoke = new T.Points(sGeo, sMat);smoke.frustumCulled = false;smoke.name = 'Tyre smoke (issue #196)';smoke.renderOrder = 2;scene.add(smoke);
    let next = 0, alive = 0;
    function puff(x, y, z, vx, vz, s0) {const i = next, p = puffs[i];next = (next + 1) % SN;p.age = 0;p.life = 1.4 + Math.random() * 1.2;p.vx = vx + (Math.random() - .5) * .8;p.vy = .35 + Math.random() * .4;p.vz = vz + (Math.random() - .5) * .8;p.s0 = s0;sPos[i * 3] = x;sPos[i * 3 + 1] = y;sPos[i * 3 + 2] = z;alive = SN;}
    // Skid marks: dark quads 2.5 cm over the road (polygon offset as well, depthWrite off: no flicker), 22 cm wide.
    const MN = 1400, mPos = new Float32Array(MN * 12), mCol = new Float32Array(MN * 16), mBorn = new Float32Array(MN).fill(-1e9), mA = new Float32Array(MN), idx = [];
    for (let i = 0; i < MN; i++) {const b = i * 4;idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);}
    for (let i = 0; i < MN * 4; i++) {mCol[i * 4] = mCol[i * 4 + 1] = mCol[i * 4 + 2] = .06;}
    const mGeo = new T.BufferGeometry();mGeo.setAttribute('position', new T.BufferAttribute(mPos, 3));mGeo.setAttribute('color', new T.BufferAttribute(mCol, 4));mGeo.setIndex(idx);
    const mMat = new T.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: T.DoubleSide});
    const marks = new T.Mesh(mGeo, mMat);marks.frustumCulled = false;marks.name = 'Skid marks (issue #196)';marks.renderOrder = 1;scene.add(marks);
    let mNext = 0, clock = 0, fadeT = 0, dirty = false;const FADE = 45;
    function quad(a, b, alpha) {
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, px = -dz / L * .11, pz = dx / L * .11, i = mNext, o = i * 12;mNext = (mNext + 1) % MN;
      mPos.set([a.x + px, a.y, a.z + pz, a.x - px, a.y, a.z - pz, b.x + px, b.y, b.z + pz, b.x - px, b.y, b.z - pz], o);
      mBorn[i] = clock;mA[i] = alpha;for (let k = 0; k < 4; k++) mCol[(i * 4 + k) * 4 + 3] = alpha;dirty = true;
    }
    // Each car's two rear wheels keep the last point of their marks.
    const W = {x: 0, z: 0};
    function tyres(c, dt, level) {
      const f = {x: -Math.sin(c.yaw), z: -Math.cos(c.yaw)}, r = {x: -f.z, z: f.x}, back = (c.length || 4.2) * .31, half = (c.width || 1.8) * .42;
      const tr = c.tyreFx || (c.tyreFx = {w: [null, null], acc: 0});
      if (!(level > .08) || c.airborne) {tr.w[0] = tr.w[1] = null;return;}
      const course = c.yaw - (c.slip || 0), vx = -Math.sin(course) * c.speed, vz = -Math.cos(course) * c.speed;
      tr.acc += dt * level * 26;
      for (let s = 0; s < 2; s++) {
        const side = s ? 1 : -1;W.x = c.x - f.x * back + r.x * half * side;W.z = c.z - f.z * back + r.z * half * side;
        const y = heightAt(W.x, W.z, c.y) + .025, p = {x: W.x, y, z: W.z}, last = tr.w[s];
        if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 3) tr.w[s] = p;
        else if (Math.hypot(p.x - last.x, p.z - last.z) > .35) {quad(last, p, .25 + .45 * level);tr.w[s] = p;}
        if (tr.acc >= 1) puff(W.x, y + .25, W.z, vx * .25, vz * .25, .9 + level * .9);
      }
      if (tr.acc >= 1) tr.acc -= Math.floor(tr.acc);
    }
    function update(dt, camera) {
      clock += dt;
      sMat.uniforms.scale.value = viewHeight() / (2 * Math.tan((camera.fov || 70) * Math.PI / 360));
      if (alive > 0) {
        let any = false;
        for (let i = 0; i < SN; i++) {
          const p = puffs[i];if (p.age >= p.life) {sAlpha[i] = 0;continue;}any = true;p.age += dt;const k = p.age / p.life, e = Math.exp(-dt * 1.6);
          p.vx *= e;p.vz *= e;p.vy *= Math.exp(-dt * .8);sPos[i * 3] += p.vx * dt;sPos[i * 3 + 1] += p.vy * dt;sPos[i * 3 + 2] += p.vz * dt;
          sSize[i] = p.s0 * (1 + 2.6 * k);sAlpha[i] = k >= 1 ? 0 : .42 * (1 - k) * Math.min(1, p.age * 8);
        }
        sGeo.attributes.position.needsUpdate = sGeo.attributes.size.needsUpdate = sGeo.attributes.alpha.needsUpdate = true;if (!any) alive = 0;
      }
      if ((fadeT -= dt) <= 0) {fadeT = .5;for (let i = 0; i < MN; i++) {if (mBorn[i] < -1e8) continue;const a = mA[i] * clamp(1 - (clock - mBorn[i]) / FADE, 0, 1);if (a <= 0) mBorn[i] = -1e9;for (let k = 0; k < 4; k++) mCol[(i * 4 + k) * 4 + 3] = a;}dirty = true;}
      if (dirty) {mGeo.attributes.position.needsUpdate = mGeo.attributes.color.needsUpdate = true;dirty = false;}
    }
    return {tyres, update, smoke, marks, count: () => ({puffs: puffs.filter(p => p.age < p.life).length, marks: Array.from(mBorn).filter(b => b > -1e8).length})};
  }
  return {step, oldStep, surfaceGrip, PROFILES, DEFAULT, Scorer, pay, rumble, createFx, MAX_SLIP};
});

/* Ride the bicycles and mopeds that stand in the streets (issue #195).
 *
 * Pure (Node-tested): bikeAccel(v, input, pitch, air) and mopedAccel(v, input, pitch, air) give the acceleration (m/s²);
 *   BIKE and MOPED hold their numbers.
 * Browser: GameBikes.create({T, lib, audio, VH}) -> {Bicycle, Moped}
 *   Both extend VH.Vehicle like the city bike: kinematic steering with the rider leaning into the turn. They are made with
 *   {lazy: true} by game-fleet.js (no model until somebody rides one or it is moved), so the ~1100 parked ones stay instances.
 *   Bicycle: pedalled (about 230 W), up to about 25 km/h on the flat, no licence. Moped: 45 km/h at most (governed), class B.
 *   kind 'bicycle' / 'moped', small = true, hips stance 'cycle' / 'drive'; netExtra [bar, lean].
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameBikes = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Bicycle: rider + bike 95 kg, about 230 W at most 130 N, gears run out near 29 km/h; rolling + air resistance like the city bike.
  const BIKE = {mass: 95, watts: 230, force: 130, top: 8.0, brake: 4.5, wb: 1.03, r: .34, maxLean: .45};
  // Moped (EU class L1e): 45 km/h at most, about 3 kW, 160 kg with the rider.
  const MOPED = {mass: 160, watts: 3000, max: 2.2, top: 12.5, brake: 6, wb: 1.42, r: .2, maxLean: .5};
  const resist = (v, a, b) => Math.abs(v) > .05 ? Math.sign(v) * (a + b * v * v) : 0;
  function bikeAccel(v, inp, pitch = 0, air = false) {
    const pedal = air ? 0 : clamp(inp.throttle || 0, 0, 1), human = pedal * Math.min(BIKE.force, BIKE.watts / Math.max(.6, v)) * clamp((BIKE.top - v) / 1.1, 0, 1);
    const brake = air ? 0 : (inp.brake || 0) * (v > .2 ? BIKE.brake : 0);
    return human / BIKE.mass - brake - resist(v, .118, .0041) - (air ? 0 : G * Math.sin(pitch));
  }
  function mopedAccel(v, inp, pitch = 0, air = false) {
    const thr = air ? 0 : clamp(inp.throttle || 0, 0, 1), drive = thr * Math.min(MOPED.max, MOPED.watts / MOPED.mass / Math.max(.5, v)) * clamp((MOPED.top + .1 - v) / .5, 0, 1);
    const brake = air ? 0 : (inp.brake || 0) * (v > .2 ? MOPED.brake : 0);
    return drive - brake - resist(v, .14, .0055) - (air ? 0 : G * Math.sin(pitch));
  }

  function create({T, lib, audio, VH}) {
    const P = VH.parts, V3 = (x, y, z) => new T.Vector3(x, y, z);
    const black = lib.polymer(0x17181a), rubber = new T.MeshStandardMaterial({color: 0x161616, roughness: .9}), alu = lib.metal(0xb8bdc2, .35), grey = lib.metal(0x55595e, .5);
    const lightM = new T.MeshStandardMaterial({color: 0xe4ebef, emissive: 0x2a2f33, roughness: .2}), redM = new T.MeshStandardMaterial({color: 0xa3191c, emissive: 0x300000, roughness: .3});
    const PAINT = lib.paint(0xffffff, .38);// the prototype's paint; each bike gets its own colour in its place
    const paints = new Map(), paintOf = hex => {if (!paints.has(hex)) paints.set(hex, lib.paint(hex, .38));return paints.get(hex);};
    const named = (o, name) => {o.name = name;return o;};
    const noShadow = g => g.traverse(o => {if (o.isMesh) o.castShadow = false;});

    // ---------- Models: built once, then cloned (the clones share geometry; the paint is swapped) ----------
    // Bicycle: 26" wheels 1.03 m apart (like the parked ones), a diamond frame, a saddle at 0.95 m, flat bars.
    function bicycleProto() {
      const root = new T.Group(), body = named(new T.Group(), 'body');root.add(body);
      const tube = (a, b, r = .022, m = PAINT) => P.rod(body, a, b, r, m);
      tube([0, .33, .06], [0, .64, -.43], .026);tube([0, .33, .06], [0, .86, .17]);tube([0, .82, .14], [0, .8, -.37]);
      for (const s of [-1, 1]) {tube([0, .33, .06], [s * .055, .34, .5], .013);tube([0, .82, .14], [s * .055, .34, .5], .012);}
      tube([0, .625, -.432], [0, .815, -.368], .03);// head tube (on the steering axis)
      P.rod(body, [0, .86, .17], [0, .92, .2], .014, alu);P.mesh(body, P.rounded(.15, .05, .27, .025), black, 0, .95, .21);
      P.rod(body, [-.04, .3, .14], [-.15, .03, .26], .008, black);// kickstand
      P.mesh(body, new T.CylinderGeometry(.38, .38, .05, 16, 1, true, -Math.PI * .1, Math.PI * .7), black, 0, .34, .5).rotation.z = Math.PI / 2;// rear mudguard
      P.box(body, .06, .03, .02, 0, .66, .78, redM);
      const rw = named(P.wheel(root, .34, .045, alu, rubber, 6), 'rw');rw.position.set(0, .34, .5);
      const crank = named(new T.Group(), 'crank');crank.position.set(0, .33, .06);root.add(crank);
      for (const s of [-1, 1]) {P.box(crank, .02, .17, .03, s * .09, s * -.085, 0, alu);P.box(crank, .1, .025, .06, s * .14, s * -.17, 0, black);}
      P.cyl(crank, .09, .09, .012, .05, 0, 0, alu, 18).rotation.z = Math.PI / 2;
      // Steering: the axis is raked 19° (top toward the rider); `turn` turns about it.
      const steer = named(new T.Group(), 'steer');steer.position.set(0, .72, -.4);steer.rotation.x = .33;root.add(steer);
      const turn = named(new T.Group(), 'turn');steer.add(turn);
      for (const s of [-1, 1]) P.rod(turn, [s * .05, -.1, 0], [s * .05, -.4, 0], .012, PAINT);
      P.rod(turn, [0, .1, 0], [0, .28, 0], .016, alu);P.rod(turn, [0, .28, 0], [0, .3, .05], .016, alu);
      const bar = P.cyl(turn, .012, .012, .56, 0, .3, .05, black, 8);bar.rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) {const g = P.cyl(turn, .017, .017, .1, s * .25, .3, .05, black, 10);g.rotation.z = Math.PI / 2;}
      P.box(turn, .07, .05, .04, 0, .2, -.04, lightM);
      P.mesh(turn, new T.CylinderGeometry(.38, .38, .05, 16, 1, true, -Math.PI * .65, Math.PI * .5), black, 0, -.4, 0).rotation.z = Math.PI / 2;
      const fork = named(new T.Group(), 'fork');fork.position.y = -.4;turn.add(fork);
      named(P.wheel(fork, .34, .045, alu, rubber, 6), 'fw');
      const hands = named(new T.Group(), 'hands');turn.add(hands);hands.visible = false;
      for (const s of [-1, 1]) {P.hand(hands, s * .25, .305, .05, new T.Euler(0, 0, 0), s < 0);P.forearm(hands, [s * .24, .34, .09], [s * .19, .62, .5]);}
      for (const g of [rw, crank, steer]) g.userData.noMerge = true;lib.mergeStatic(body);
      for (const g of [fork, hands]) g.userData.noMerge = true;lib.mergeStatic(turn);
      noShadow(rw);noShadow(fork);noShadow(crank);noShadow(hands);
      return root;
    }
    // Moped: a small-wheeled step-through (12" wheels), leg shield, floorboard, the engine under the seat.
    function mopedProto() {
      const root = new T.Group(), body = named(new T.Group(), 'body');root.add(body);
      P.box(body, .34, .06, .62, 0, .3, -.06, black);// floorboard
      P.mesh(body, P.rounded(.44, .62, .08, .03), PAINT, 0, .62, -.5).rotation.x = -.18;// leg shield
      P.mesh(body, P.rounded(.4, .36, .78, .1), PAINT, 0, .5, .42);// body over the engine
      P.mesh(body, P.rounded(.3, .1, .56, .04), black, 0, .73, .36);// seat
      P.box(body, .16, .05, .03, 0, .62, .82, redM);
      const ex = P.cyl(body, .045, .045, .42, .16, .22, .58, grey, 10);ex.rotation.x = Math.PI / 2 - .15;
      P.rod(body, [-.05, .26, .3], [-.18, .03, .4], .01, black);// side stand
      const rw = named(P.wheel(root, .2, .09, grey, rubber, 5), 'rw');rw.position.set(0, .2, .68);
      const steer = named(new T.Group(), 'steer');steer.position.set(0, .86, -.5);steer.rotation.x = .35;root.add(steer);
      const turn = named(new T.Group(), 'turn');steer.add(turn);
      P.rod(turn, [0, .05, 0], [0, -.68, 0], .025, grey);
      P.mesh(turn, P.rounded(.32, .12, .16, .04), PAINT, 0, .22, 0);P.box(turn, .14, .09, .03, 0, .22, -.09, lightM);
      const bar = P.cyl(turn, .012, .012, .6, 0, .27, .03, black, 8);bar.rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) {const g = P.cyl(turn, .018, .018, .11, s * .26, .27, .03, black, 10);g.rotation.z = Math.PI / 2;P.rod(turn, [s * .14, .32, .02], [s * .2, .42, .02], .006, black);P.box(turn, .07, .045, .02, s * .21, .45, .02, black);}
      P.mesh(turn, new T.CylinderGeometry(.24, .24, .1, 14, 1, true, -Math.PI * .65, Math.PI * .55), PAINT, 0, -.7, 0).rotation.z = Math.PI / 2;// front mudguard
      const fork = named(new T.Group(), 'fork');fork.position.y = -.7;turn.add(fork);
      named(P.wheel(fork, .2, .09, grey, rubber, 5), 'fw');
      const hands = named(new T.Group(), 'hands');turn.add(hands);hands.visible = false;
      for (const s of [-1, 1]) {P.hand(hands, s * .26, .275, .03, new T.Euler(0, 0, 0), s < 0);P.forearm(hands, [s * .25, .31, .07], [s * .19, .5, .5]);}
      for (const g of [rw, steer]) g.userData.noMerge = true;lib.mergeStatic(body);
      for (const g of [fork, hands]) g.userData.noMerge = true;lib.mergeStatic(turn);
      noShadow(rw);noShadow(fork);noShadow(hands);
      return root;
    }
    const protos = {};
    function modelOf(kind, hex) {
      const proto = protos[kind] || (protos[kind] = kind === 'moped' ? mopedProto() : bicycleProto()), m = proto.clone(true), paint = paintOf(hex);
      m.traverse(o => {if (o.isMesh) {if (o.material === PAINT) o.material = paint;else if (Array.isArray(o.material)) o.material = o.material.map(x => x === PAINT ? paint : x);}});
      return m;
    }
    const partsOf = m => ({rw: m.getObjectByName('rw'), fw: m.getObjectByName('fw'), turn: m.getObjectByName('turn'), hands: m.getObjectByName('hands'), crank: m.getObjectByName('crank')});

    // ---------- Riding (shared) ----------
    class Two extends VH.Vehicle {
      constructor(x, z, yaw, spec, length, opt) {
        super(x, z, yaw, .3, length);this.spec = spec;this.flies = true;this.bumpFeel = 1.3;this.lean = 0;this.bar = 0;this.wheelSpin = 0;this.restLean = -.08;this.rested = true;this.small = true;this.motor = null;this.parts = null;
      }
      // Without opt.lazy the model is made at once (the fleet makes its bikes lazily).
      ready(opt) {if (!opt.lazy) {this.buildBody(opt.colour || 0x1f3f6e);this.settle(1);this.place();}}
      buildBody(hex) {const m = modelOf(this.kind, hex);this.group.add(m);this.parts = partsOf(m);this.hands = this.parts.hands;this.hands.visible = !!this.active;}
      steerRide(dt, input) {
        const wob = input.drunk ? Math.sin(performance.now() / 360) * .35 * input.drunk : 0, steer = clamp(input.steer + wob, -1, 1), wb = this.spec.wb;
        if (!this.airborne) {this.bar += (steer * .6 / (1 + Math.abs(this.speed) * .3) - this.bar) * Math.min(1, dt * 7);this.yaw -= this.speed * Math.tan(this.bar) / wb * dt;}
        const lat = this.speed * this.speed * Math.tan(this.bar) / wb;this.lean += (clamp(Math.atan(lat / G), -this.spec.maxLean, this.spec.maxLean) - this.lean) * Math.min(1, dt * 5);
      }
      // The speed from the acceleration; L2 when stopped walks it backwards.
      ride(dt, input) {
        const v = this.speed, air = this.airborne, back = !air && input.brake > .5 && v < .2 && input.throttle < .1;
        const a = this.accel(v, input, this.powerOff ? 0 : 1);
        this.speed = back ? Math.max(-1, Math.min(0, v) - 1.5 * dt) : clamp(v + a * dt, v > .2 ? 0 : -1, 22);
        if (!back && Math.abs(this.speed) < .04 && input.throttle < .05 && Math.abs(G * Math.sin(this.pitch)) < .4) this.speed = 0;
        this.steerRide(dt, input);
      }
      park(dt) {this.speed *= Math.max(0, 1 - dt * 3);this.bar *= Math.max(0, 1 - dt * 3);this.lean += (this.restLean - this.lean) * Math.min(1, dt * 3);}
      update(dt, input) {
        if (!this.active && this.rested) return;
        if (this.active) this.ride(dt, input);else this.park(dt);
        this.roll = -this.lean;this.move(dt);this.settle(dt);if (this.parts) this.animate(dt, input);this.place();
        if (!this.active && Math.abs(this.speed) < .01 && Math.abs(this.lean - this.restLean) < .005) this.rested = true;
      }
      seat() {const f = this.forward(), up = this.eye;return {x: this.x + f.x * this.eyeZ, y: this.y + up * Math.cos(this.lean) - this.squash, z: this.z + f.z * this.eyeZ, lateral: Math.sin(this.lean) * up, yaw: this.yaw, pitch: this.pitch, roll: this.lean};}
      enter() {this.active = true;this.rested = false;if (this.hands) this.hands.visible = true;}
      exit() {this.active = false;if (this.hands) this.hands.visible = false;if (this.motor) this.motor.stop();this.motor = null;this.speed = 0;this.rested = false;return this.exitPoint(-1);}
      hud() {return `${Math.round(Math.abs(this.speed) * 3.6)} km/h`;}
      netExtra() {return [this.bar, this.lean];}
      netApply(a) {this.bar = a[0] || 0;this.lean = a[1] || 0;this.rested = false;}
      netAnimate(dt) {if (this.parts) this.animate(dt, null);}
    }
    class Bicycle extends Two {
      constructor(x, z, yaw, opt = {}) {
        super(x, z, yaw, BIKE, 1.75, opt);this.width = .6;this.height = 1.0;this.kind = 'bicycle';this.name = 'bicycle';this.verb = 'Ride the';this.crankA = 0;
        this.eye = 1.7;this.eyeZ = -.06;this.camPitch = -.1;this.hips = {d: {pos: V3(0, .96, .2), stance: 'cycle'}};
        this.help = 'Bicycle · R2 / W pedal (about 25 km/h on the flat) · L2 / S brake · left stick steer · R3 / V first / third person · □ get off: it stays where you leave it';
        this.ready(opt);
      }
      accel(v, input) {return bikeAccel(v, input, this.pitch, this.airborne);}
      ride(dt, input) {super.ride(dt, input);this.pedalling = !this.airborne && input.throttle > .05;}
      enter() {super.enter();audio.sfx('unlock');}
      // Wheels turn with the speed; the cranks only while pedalling (a freewheel), about 2.2 wheel turns a crank turn.
      animate(dt, input) {
        const p = this.parts;this.wheelSpin += this.speed * dt / BIKE.r;p.fw.rotation.x = p.rw.rotation.x = -this.wheelSpin;p.turn.rotation.y = -this.bar;
        const pedalling = input ? this.pedalling : this.speed > .5;if (pedalling && this.speed > 0) this.crankA += this.speed * dt / BIKE.r / 2.2;p.crank.rotation.x = -this.crankA;
      }
    }
    class Moped extends Two {
      constructor(x, z, yaw, opt = {}) {
        super(x, z, yaw, MOPED, 1.85, opt);this.width = .7;this.height = 1.15;this.kind = 'moped';this.name = 'moped';this.verb = 'Ride the';this.rpm = 1800;
        this.eye = 1.56;this.eyeZ = -.24;this.camPitch = -.1;this.hips = {d: {pos: V3(0, .8, .34), stance: 'drive'}};
        this.help = 'Moped · R2 / W throttle (45 km/h at most) · L2 / S brake · left stick steer · R3 / V first / third person · □ get off';
        this.ready(opt);
      }
      accel(v, input, power) {return mopedAccel(v, power ? input : {...input, throttle: 0}, this.pitch, this.airborne);}
      enter() {super.enter();audio.sfx('starter');this.motor = audio.engine('moped');this.rpm = 1800;}
      ride(dt, input) {
        super.ride(dt, input);
        // A CVT: the engine note rises quickly with the throttle, then with the speed.
        const target = 1800 + Math.abs(this.speed) / MOPED.top * 5200 + input.throttle * 1500;this.rpm += (Math.min(8500, target) - this.rpm) * Math.min(1, dt * 5);
        if (this.motor) this.motor.set(this.rpm, input.throttle, this.speed, input.brake);
      }
      animate(dt) {const p = this.parts;this.wheelSpin += this.speed * dt / MOPED.r;p.fw.rotation.x = p.rw.rotation.x = -this.wheelSpin;p.turn.rotation.y = -this.bar;}
    }
    return {Bicycle, Moped};
  }
  return {create, bikeAccel, mopedAccel, BIKE, MOPED};
});

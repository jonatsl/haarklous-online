/* Driver jobs in the game (issue #248, ideas 17 and 18): the bus driver and the tram driver on Ruter's real lines, the taxi rank
 * at Jernbanetorget, and the start places and map markers of the driver jobs (the bike courier's own parts are in game-jobs.js).
 * The rules are in driving-jobs.js (pure). The lines and stops come from the transit data (issue #111) through game-transit.js.
 *
 * Bus: a 12 m Ruter bus (the transit model) driven like a car but heavier (DrivingJobs.busStep); ✕ opens / closes the doors
 *   (the door brake holds it while they are open), △ the horn. Stop with the front door by the pole, open, people get on and off,
 *   close and go. Each stop pays for keeping the timetable (DrivingJobs.stopPay); a stop driven past pays nothing.
 * Tram: the five-section SL18 on its rails (transit's sectionsAt): R2 power, L2 brake, ✕ doors, △ the bell. It stops behind a
 *   tram ahead. Leaving a stop too early costs as much as too late.
 * Start: at a terminus (DrivingJobs.termini: a glowing ring by the pole, □ there; several lines: the phone lists them), from the
 *   job boards and the phone (a waypoint to the nearest terminus). The vehicle is one of the pool below (NB buses, NT trams),
 *   placed at the first stop; others see it through the normal vehicle state (netGet adds the line and the doors; the tram also
 *   its place on the line) and hear the bell (st.dj).
 * The vehicles come after every older vehicle (their numbers: game-main appends `vehicles`). They are lazy: no model until used,
 *   and back in the depot (hidden) when nobody has used them for a while.
 * Passengers: simple figures, two InstancedMeshes for all of them (coat; head, hands and legs), only while a job runs.
 * GameDrivingJobs.create({T, lib, VH, scene, transit, audio, heightAt, toWorld, toLocal}) -> {vehicles, ctx (filled in by
 *   game-main), prompt(player), tick(dt, env), hud(), poi(), localState(), remoteTick(remotes), startFromBoard(id), stop(why),
 *   termini, job, skip(x, z, kind), debug}
 */
(function (root) {
  'use strict';
  const DJ = root.DrivingJobs;
  const NB = 4, NT = 4, HIDE = 1e6, IDLE_S = 40, COUNT = 6;
  const clock = s => `${s < 0 ? '−' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s) % 60)).padStart(2, '0')}`;
  const hms = ms => {const d = new Date(ms);return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;};
  const esc = s => String(s).replace(/[<>&"]/g, c => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;'})[c]);
  const MODE = {bus: {icon: '🚌', word: 'Bus', jobName: 'Bus driver'}, tram: {icon: '🚋', word: 'Tram', jobName: 'Tram driver'}};
  // The taxi rank by Oslo S (Jernbanetorget), where the parked taxis of the rank stand (game-parking: 'rank').
  const RANK = {x: -1547, s: 2689, name: 'Taxi rank at Jernbanetorget (Oslo S)'};

  function create({T, lib, VH, scene, transit, audio, heightAt, toWorld, toLocal}) {
    const TM = root.TransitModels, TT = root.TransitTimetable, N = transit.timetable, models = transit.models;
    const ctx = {};
    const V3 = (x, y, z) => new T.Vector3(x, y, z);
    const sfx = (n, o) => {try {audio && audio.sfx(n, o);} catch {}};
    const dirIdx = new Map(N.dirs.map((d, i) => [d, i]));
    const outOfService = () => models.sign('', 'Ikke i rute', '#444', 'bus');
    const signOf = dir => dir ? models.sign(dir.line.ref, dir.to, dir.line.colour, dir.line.mode) : outOfService();
    const W = (x, s) => toWorld(x, s);

    // =================================================================================================================
    // The bus: the transit model's 12 m bus on the car's base (collision, ground, the network), heavier handling.
    // =================================================================================================================
    class JobBus extends VH.Car {
      constructor(slot) {
        super(HIDE + slot * 60, HIDE, 0, 0, {lazy: true, length: 12});
        Object.assign(this, {radius: 1.25, width: 2.55, height: 3.05, kind: 'bus', name: 'Ruter bus', flies: false, lazy: true, built: false, job: 'bus', slot, cullDistance: 320,
          dir: null, doors: 0, doorF: 0, steer: 0, idle: 0, horn: 0, help: 'Bus: R2 throttle · L2 brake (stopped: reverse) · left stick steer · ✕ open / close the doors (they hold the bus) · △ horn · R3 / V first / third person · □ get out (ends the job)'});
        this.y = -500;this.hips = {d: {pos: V3(-.8, .78, -4.45), stance: 'drive'}};this.passengerEye = V3(-.8, 2.0, -4.6);
      }
      build() {
        if (this.built) return;const m = this.model = models.make('bus'), s0 = m.sections[0].group;
        s0.position.set(0, 0, 0);s0.rotation.set(0, 0, 0);m.group.rotation.y = Math.PI;this.group.add(m.group);m.setInterior(true);m.setSign(signOf(this.dir));
        this.built = true;scene.add(this.group);this.place();
      }
      hide() {
        if (this.engine) this.engine.stop();this.engine = null;
        if (this.model) {this.group.remove(this.model.group);this.model = null;}scene.remove(this.group);
        this.built = false;this.active = false;this.x = HIDE + this.slot * 60;this.z = HIDE;this.y = -500;this.speed = 0;this.dir = null;this.doors = this.doorF = 0;this.idle = 0;
        if (ctx.changed) ctx.changed();
      }
      setLine(dir) {this.dir = dir;if (this.model) this.model.setSign(signOf(dir));}
      // The front door (right side, 4.5 m ahead of the middle): where the bus must stand by the pole.
      doorPoint() {const f = this.forward(), r = {x: -f.z, z: f.x};return {x: this.x + f.x * 4.5 + r.x * 1.4, z: this.z + f.z * 4.5 + r.z * 1.4};}
      seat() {const f = this.forward(), r = {x: -f.z, z: f.x};return {x: this.x + r.x * -.8 + f.x * 4.6, y: this.y + 2.05, z: this.z + r.z * -.8 + f.z * 4.6, yaw: this.yaw, pitch: this.pitch, roll: 0};}
      exitPoint() {const f = this.forward(), r = {x: -f.z, z: f.x};return {x: this.x + f.x * 4.5 + r.x * 2.0, z: this.z + f.z * 4.5 + r.z * 2.0};}
      enter() {this.active = true;this.idle = 0;sfx('carDoor');this.engine = audio && audio.engine ? audio.engine(window.SoundRecipes ? (this.kind === 'tram' ? 'tram' : 'ebus') : 'emotor') : null;}
      exit() {this.active = false;if (this.engine) this.engine.stop();this.engine = null;this.speed = 0;sfx('carDoor');return this.exitPoint();}
      solveArms() {}
      hud() {return `${Math.round(Math.abs(this.speed) * 3.6)} km/h${this.dir ? ` · ${this.dir.line.ref} ${this.dir.to}` : ''}${this.doors ? ' · doors open' : ''}`;}
      update(dt, input = {}) {
        if (!this.built) return;
        if (this.active) {
          if (input.cross && this.onDoors) this.onDoors();
          if (input.triangle) {sfx('horn');this.horn++;}
          DJ.busStep(this, {throttle: input.throttle || 0, brake: input.brake || 0, steer: input.steer || 0, doorBrake: this.doors > 0}, dt);
          if (this.engine) this.engine.set(Math.min(1.2, Math.abs(this.speed) / 14), (input.throttle || 0) * .6);
        } else this.speed *= Math.max(0, 1 - dt * 3);
        this.slip = 0;this.move(dt);this.settle(dt);this.roll = 0;this.place();this.animate(dt);
      }
      animate(dt) {this.doorF += ((this.doors ? 1 : 0) - this.doorF) * Math.min(1, dt * 5);if (this.model) this.model.setDoors(this.doorF, 0);}
      netExtra() {return [this.dir ? dirIdx.get(this.dir) : -1, this.doors];}
      netSet(a) {
        if (a[0] > HIDE / 2) {if (this.built) this.hide();return;}
        if (!this.built) this.build();
        const di = Math.round(a[7] ?? -1), dir = di >= 0 ? N.dirs[di] : null;if (dir !== this.dir) this.setLine(dir);this.doors = a[8] > .5 ? 1 : 0;
        this.x = a[0];this.y = a[1];this.z = a[2];this.yaw = a[3];this.pitch = a[4];this.roll = 0;this.speed = a[6];this.groundPrev = undefined;this.place();this.idle = 0;
      }
      netAnimate(dt) {this.animate(dt);}
    }

    // =================================================================================================================
    // The tram: the transit model's SL18 posed along the line (sectionsAt); it moves only along the track.
    // =================================================================================================================
    const KT = TM.KINDS.tram;
    class JobTram extends VH.Car {
      constructor(slot) {
        super(HIDE + slot * 60, HIDE + 500, 0, 0, {lazy: true, length: KT.length});
        Object.assign(this, {radius: 1.3, width: KT.width, height: KT.height, kind: 'tram', name: 'SL18 tram', flies: false, lazy: true, built: false, job: 'tram', slot, cullDistance: 420, noPush: true,
          dir: null, d: 0, doors: 0, doorF: 0, side: 0, idle: 0, bell: 0, secs: null, blocked: false, chaseRig: {dist: 24, up: 9, aim: 2.2, ahead: 4},// (x, z is the front car: the camera goes high over the 33 m tram)
          help: 'Tram: R2 power · L2 brake (hard: emergency brake) · ✕ open / close the doors at a stop · △ ring the bell · R3 / V first / third person · □ get out (ends the job)'});
        this.y = -500;this.hips = {};
      }
      build() {
        if (this.built) return;const m = this.model = models.make('tram');this.group.add(m.group);m.setInterior(true);m.setSign(signOf(this.dir));
        this.built = true;scene.add(this.group);this.pose();
      }
      hide() {
        if (this.engine) this.engine.stop();this.engine = null;
        if (this.model) {this.group.remove(this.model.group);this.model = null;}scene.remove(this.group);
        this.built = false;this.active = false;this.x = HIDE + this.slot * 60;this.z = HIDE + 500;this.y = -500;this.speed = 0;this.dir = null;this.doors = this.doorF = 0;this.secs = null;this.idle = 0;
        if (ctx.changed) ctx.changed();
      }
      setLine(dir, d) {this.dir = dir;if (d !== undefined) this.d = d;if (this.model) this.model.setSign(signOf(dir));this.pose();}
      pose() {
        if (!this.dir) return;
        const secs = this.secs = transit.sectionsAt(this.dir, this.d), s = secs[0];
        if (this.model) {secs.forEach((q, i) => {const g = this.model.sections[i].group;g.position.set(q.x, q.y, q.z);g.rotation.order = 'YXZ';g.rotation.set(q.pitch, q.yaw, 0);});this.model.setJoints(secs);}
        // The vehicle's own place: the front section (its heading the game's way: forward = (-sin yaw, -cos yaw)).
        this.x = s.x;this.y = s.y;this.z = s.z;this.yaw = s.yaw + Math.PI;this.pitch = -s.pitch;
        if (this.model) this.model.sections[0].group.updateMatrixWorld(true);
      }
      place() {this.pose();}
      settle() {}
      forward() {return {x: -Math.sin(this.yaw), z: -Math.cos(this.yaw)};}
      // The driver's eye in the cab, at the front of section 0.
      seat() {const s = this.secs && this.secs[0];if (!s) return {x: this.x, y: this.y + 2, z: this.z, yaw: this.yaw, pitch: 0, roll: 0};const p = TM.secPoint(s, s.len / 2 - 1.25, 0, KT.floor + 1.62, {});return {x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: -s.pitch, roll: 0};}
      hipAnchor(seat) {if (seat !== 'd' || !this.model) return null;return {obj: this.model.sections[0].group, pos: V3(0, KT.floor + .45, this.secs[0].len / 2 - 1.35), stance: 'drive', yaw: Math.PI};}
      exitPoint() {const s = this.secs && this.secs[0];if (!s) return {x: this.x, z: this.z};const p = TM.secPoint(s, -1.2, (this.side || -1) * (KT.width / 2 + .8), 0, {});return {x: p.x, z: p.z};}
      footprint() {
        if (!this.secs) return [];const hw = KT.width / 2;
        return this.secs.map(s => {const hl = s.len / 2, rx = s.fz, rz = -s.fx;return {points: [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]].map(([l, w]) => ({x: s.x + s.fx * l + rx * w, z: s.z + s.fz * l + rz * w})), minY: s.y - .3, maxY: s.y + KT.height, kind: 'vehicle', owner: this};});
      }
      enter() {this.active = true;this.idle = 0;sfx('carDoor');this.engine = audio && audio.engine ? audio.engine(window.SoundRecipes ? (this.kind === 'tram' ? 'tram' : 'ebus') : 'emotor') : null;}
      exit() {this.active = false;if (this.engine) this.engine.stop();this.engine = null;this.speed = 0;return this.exitPoint();}
      solveArms() {}
      hud() {return `${Math.round(Math.abs(this.speed) * 3.6)} km/h${this.dir ? ` · ${this.dir.line.ref} ${this.dir.to}` : ''}${this.doors ? ' · doors open' : this.blocked ? ' · tram ahead' : ''}`;}
      update(dt, input = {}) {
        if (!this.built || !this.dir) return;
        if (this.active) {
          if (input.cross && this.onDoors) this.onDoors();
          if (input.triangle) {sfx('tramBell');this.bell++;}
          DJ.tramStep(this, {throttle: this.doors ? 0 : input.throttle || 0, brake: this.doors ? 1 : input.brake || 0}, dt);
          // A tram ahead on the rails (the timetable's trams): it stops behind it; coming up on it fast is a crash.
          if (this.speed > 0 && tramAhead(this, 1.5 + this.speed * .25)) {if (this.speed > 2.2 && this.onCrash) this.onCrash(this.speed);if (this.speed > 1) sfx('hit', {gain: Math.min(1, this.speed / 8)});this.speed = 0;this.blocked = true;} else this.blocked = false;
          if (this.engine) this.engine.set(Math.min(1.3, Math.abs(this.speed) / 14), (input.throttle || 0) > .1 && !this.doors ? .5 : 0);
        } else this.speed *= Math.max(0, 1 - dt * 2);
        const lo = Math.min(this.dir.start * TT.STEP + KT.length / 2, this.dir.stops[0] ? this.dir.stops[0].d : 1e9), hi = this.dir.end * TT.STEP - 1;
        this.d += this.speed * dt;if (this.d < lo) {this.d = lo;this.speed = Math.max(0, this.speed);}if (this.d > hi) {this.d = hi;this.speed = Math.min(0, this.speed);}
        this.pose();this.animate(dt);
      }
      animate(dt) {this.doorF += ((this.doors ? 1 : 0) - this.doorF) * Math.min(1, dt * 5);if (this.model) this.model.setDoors(this.doorF, this.side);}
      netGet() {return [this.x, this.y, this.z, this.yaw, this.pitch, 0, this.speed, this.dir ? dirIdx.get(this.dir) : -1, this.d, this.doors, this.side].map(v => Math.round(v * 1000) / 1000);}
      netSet(a) {
        const di = Math.round(a[7] ?? -1);if (a[0] > HIDE / 2 || di < 0) {if (this.built) this.hide();return;}
        if (!this.built) this.build();
        const dir = N.dirs[di];if (dir !== this.dir) this.setLine(dir);this.d = a[8];this.speed = a[6];this.doors = a[9] > .5 ? 1 : 0;this.side = Math.round(a[10] || 0);this.pose();this.idle = 0;
      }
      netAnimate(dt) {this.animate(dt);}
    }
    // Is one of the timetable's trams (or buses) on the rails within `gap` m ahead of this tram's front?
    function tramAhead(v, gap) {
      const s = v.secs && v.secs[0];if (!s) return false;
      const fx = s.x + s.fx * (s.len / 2 + gap), fz = s.z + s.fz * (s.len / 2 + gap), mx = s.x + s.fx * (s.len / 2 + .3), mz = s.z + s.fz * (s.len / 2 + .3);
      for (const o of transit.footprints()) {
        const q = o.sec;if (!q) continue;
        for (const [x, z] of [[fx, fz], [mx, mz]]) {const dx = x - q.x, dz = z - q.z, along = dx * q.fx + dz * q.fz, side = dx * q.fz - dz * q.fx;if (Math.abs(along) < q.len / 2 && Math.abs(side) < o.hw) return true;}
      }
      return false;
    }
    const buses = Array.from({length: NB}, (_, i) => new JobBus(i)), trams = Array.from({length: NT}, (_, i) => new JobTram(i));
    const vehicles = [...buses, ...trams];
    for (const v of vehicles) v.spawn = v.netGet();

    // The timetable's own trams and buses are not drawn where they would stand inside a job vehicle (one placed at a terminus,
    // or a late tram that its follower would run into from behind).
    function skip(x, z, kind) {
      for (const v of vehicles) {
        if (!v.built || (kind === 'tram') !== (v.kind === 'tram') || kind === 'metro') continue;
        const f = v.forward(), dx = x - v.x, dz = z - v.z, along = -(dx * f.x + dz * f.z), side = dx * f.z - dz * f.x;
        if (v.kind === 'tram') {const s = v.secs && v.secs[0];if (!s) continue;const c = s.len / 2 - KT.length / 2, a = (x - s.x) * s.fx + (z - s.z) * s.fz - c, sd = (x - s.x) * s.fz - (z - s.z) * s.fx;if (Math.abs(a) < KT.length && Math.abs(sd) < 1.7) return true;}
        else if (Math.abs(along) < 12 && Math.abs(side) < 1.8) return true;
      }
      return false;
    }

    // =================================================================================================================
    // Passengers: simple figures (a coat in its own colour; head, hands, trousers), two InstancedMeshes for all of them.
    // =================================================================================================================
    const CAP = 18;
    const crowd = (() => {
      function part(geo, hex, x, y, z) {const g = geo.toNonIndexed();g.translate(x, y, z);const c = new T.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);g.setAttribute('color', new T.BufferAttribute(col, 3));return g;}
      function join(parts) {
        const n = parts.reduce((a, g) => a + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);let o = 0;
        for (const g of parts) {pos.set(g.attributes.position.array, o * 3);nor.set(g.attributes.normal.array, o * 3);col.set(g.attributes.color.array, o * 3);o += g.attributes.position.count;g.dispose();}
        const out = new T.BufferGeometry();out.setAttribute('position', new T.BufferAttribute(pos, 3));out.setAttribute('normal', new T.BufferAttribute(nor, 3));out.setAttribute('color', new T.BufferAttribute(col, 3));return out;
      }
      let coat = null, rest = null;const list = [];
      function make() {
        const white = [part(new T.CylinderGeometry(.2, .17, .62, 10), 0xffffff, 0, 1.12, 0)];
        const other = [part(new T.BoxGeometry(.14, .82, .16), 0x2a2d33, -.1, .41, 0), part(new T.BoxGeometry(.14, .82, .16), 0x2a2d33, .1, .41, 0), part(new T.SphereGeometry(.12, 10, 8), 0xe0b090, 0, 1.58, 0),
          part(new T.SphereGeometry(.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x3a2a1e, 0, 1.6, 0), part(new T.BoxGeometry(.1, .1, .14), 0x1c1c1c, -.1, .04, -.04), part(new T.BoxGeometry(.1, .1, .14), 0x1c1c1c, .1, .04, -.04)];
        const mat = new T.MeshStandardMaterial({vertexColors: true, roughness: .8});
        coat = new T.InstancedMesh(join(white), mat, CAP);rest = new T.InstancedMesh(join(other), mat, CAP);
        for (const m of [coat, rest]) {m.count = 0;m.castShadow = true;m.frustumCulled = false;m.name = 'Driver job passengers';scene.add(m);}
        coat.instanceColor = new T.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
      }
      const COATS = [0x2f3e5c, 0x7a2e2e, 0x3e5a3a, 0x5a4a3a, 0x222222, 0x8a6d3b, 0x4a3a6a, 0x9a9a9a, 0x1f5f7a, 0xa04a1a];
      const M4 = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(1, 1, 1), E = new T.Euler(), C = new T.Color();
      // A person: at (x, z), walking to (tx, tz) at 1.3 m/s; gone when there if `vanish`.
      function add(x, z, seed) {if (!coat) make();if (list.length >= CAP) return null;const p = {x, z, y: heightAt(x, z), yaw: 0, tx: x, tz: z, walk: 0, vanish: false, gone: false, seed, color: COATS[seed % COATS.length]};list.push(p);return p;}
      function tick(dt) {
        if (!coat) return;let n = 0;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i], dx = p.tx - p.x, dz = p.tz - p.z, L = Math.hypot(dx, dz);
          if (L > .05) {const st = Math.min(L, 1.3 * dt);p.x += dx / L * st;p.z += dz / L * st;p.yaw = Math.atan2(dx, dz);p.walk += dt * 9;p.y = heightAt(p.x, p.z);}
          else if (p.vanish) {list.splice(i, 1);continue;}
        }
        for (const p of list) {
          const bob = Math.abs(Math.sin(p.walk)) * .04;P.set(p.x, p.y + bob, p.z);Q.setFromEuler(E.set(0, p.yaw, Math.sin(p.walk) * .04));M4.compose(P, Q, S);
          coat.setMatrixAt(n, M4);rest.setMatrixAt(n, M4);C.setHex(p.color);coat.setColorAt(n, C);n++;
        }
        coat.count = rest.count = n;coat.instanceMatrix.needsUpdate = rest.instanceMatrix.needsUpdate = true;if (coat.instanceColor) coat.instanceColor.needsUpdate = true;
      }
      // After the job: the meshes, their geometry and material are let go (made again for the next job).
      function clear() {list.length = 0;if (coat) {const mat = coat.material;for (const m of [coat, rest]) {scene.remove(m);m.geometry.dispose();m.dispose();}mat.dispose();coat = rest = null;}}
      return {add, tick, clear, list, get meshes() {return coat ? [coat, rest] : [];}};
    })();

    // =================================================================================================================
    // Markers: one ring and beam (the next stop, or a terminus you are near), shared.
    // =================================================================================================================
    const ringMat = new T.MeshBasicMaterial({color: 0x3fd0ff, transparent: true, opacity: .7, depthWrite: false});
    const ring = new T.Mesh(new T.RingGeometry(1.6, 1.95, 40), ringMat);ring.rotation.x = -Math.PI / 2;ring.visible = false;ring.renderOrder = 2;scene.add(ring);
    const beam = new T.Mesh(new T.CylinderGeometry(.07, .07, 7, 8, 1, true), new T.MeshBasicMaterial({color: 0x3fd0ff, transparent: true, opacity: .32, depthWrite: false}));beam.visible = false;scene.add(beam);
    function mark(w, color = 0x3fd0ff) {if (!w) {ring.visible = beam.visible = false;return;}const y = heightAt(w.x, w.z) + .06;ring.position.set(w.x, y, w.z);beam.position.set(w.x, y + 3.5, w.z);ringMat.color.setHex(color);beam.material.color.setHex(color);ring.visible = beam.visible = true;}

    // =================================================================================================================
    // Start places
    // =================================================================================================================
    const inWorld = (x, s) => !transit.inWorld || transit.inWorld(x, s, 0);
    const termini = DJ.termini(N, inWorld).map(t => {const w = W(t.x, t.s), p = t.dirs[0].dir.stops[0].pole;return {...t, w, pw: p ? W(p.x, p.s) : w};});
    const here = () => {const p = ctx.player;return {x: p.x, z: p.z};};
    const nearestTerminus = (mode, from) => termini.filter(t => t.mode === mode).sort((a, b) => Math.hypot(a.w.x - from.x, a.w.z - from.z) - Math.hypot(b.w.x - from.x, b.w.z - from.z))[0] || null;
    let pending = null;// {id, to: {x, z} world, name}: the job taken from a board or the phone, until you start it
    const rankW = W(RANK.x, RANK.s);
    function waypointTo(w) {const l = toLocal(w.x, w.z);ctx.map.waypoint = {x: l.x, s: l.s};return ctx.map.waypoint;}
    let wp = null;
    function setWp(w) {wp = w ? waypointTo(w) : (wp && ctx.map.waypoint === wp ? (ctx.map.waypoint = null) : null);}
    function keepWp(w) {const p = here();if (!ctx.map.waypoint && Math.hypot(w.x - p.x, w.z - p.z) > 30) setWp(w);}
    // From a job board or the phone: the courier starts at once; the taxi, bus and tram jobs show the way to where they start.
    function startFromBoard(id) {
      if (id === 'courier') {if (ctx.jobs) ctx.jobs.startDelivery(ctx.player, {courier: true});return;}
      if (id === 'taxi') {pending = {id, to: rankW, name: RANK.name};setWp(rankW);ctx.notice(`🚕 Taxi: the waypoint shows the way to the ${RANK.name}. Sit in a taxi there and the shift starts (or turn on taxi in any car with the phone).`, 7);return;}
      const t = nearestTerminus(id, here());if (!t) return;
      pending = {id, to: t.pw, name: t.name};setWp(t.pw);sfx('beep');
      ctx.notice(`${MODE[id].icon} ${MODE[id].jobName}: the waypoint shows the way to the nearest terminus, ${t.name} (${t.dirs.map(d => d.dir.line.ref).join(', ')}). □ at the blue ring starts the job.`, 7);
    }
    // □ at a terminus: one line starts the job, several open the phone with the list.
    function prompt(pl) {
      if (pl.mode !== 'foot' || job) return null;
      for (const t of termini) {
        if (Math.abs(t.pw.x - pl.x) > 6 || Math.abs(t.pw.z - pl.z) > 6 || Math.hypot(t.pw.x - pl.x, t.pw.z - pl.z) > 4.5) continue;
        const M = MODE[t.mode];
        if (t.dirs.length === 1) {const d = t.dirs[0].dir;return {text: `□ ${M.jobName}: ${M.word.toLowerCase()} ${d.line.ref} to ${d.to}`, act: () => begin(t, t.dirs[0])};}
        return {text: `□ ${M.jobName}: choose a line (${t.dirs.map(d => d.dir.line.ref).join(', ')})`, act: () => ctx.jobs.phone.show(() => t.dirs.map(e => ({text: `${M.icon} ${M.word} ${e.dir.line.ref} to ${e.dir.to}`, sub: `${Math.min(COUNT, DJ.route(e.dir, e.si, COUNT).stops.length - 1)} stops this shift · from ${t.name}`, act: () => begin(t, e)})), () => `${M.icon} ${t.name}`)};
      }
      return null;
    }

    // =================================================================================================================
    // A shift
    // =================================================================================================================
    let job = null, starting = null;// starting: {v, route, t} until you sit in it
    // A vehicle of the pool nobody sits in; one still in the depot first.
    function freeVehicle(mode) {return (mode === 'tram' ? trams : buses).filter(v => !(ctx.occupied && ctx.occupied(ctx.vehicles.indexOf(v))) && !v.active).sort((a, b) => (a.built ? 1 : 0) - (b.built ? 1 : 0) || b.idle - a.idle)[0] || null;}
    function begin(t, entry) {
      if (job) stop('switch');if (ctx.jobs && ctx.jobs.shift) ctx.jobs.stop('switch');if (ctx.stopOdd) ctx.stopOdd();
      const mode = t.mode, v = freeVehicle(mode);if (!v) {ctx.notice(`Every job ${mode} is out on the lines – try again in a minute.`, 4);return;}
      const R = DJ.route(entry.dir, entry.si, COUNT);if (R.stops.length < 2) return;
      const s0 = R.stops[0], dir = entry.dir;
      if (!v.built) v.build();
      if (mode === 'tram') {v.side = 0;v.setLine(dir, s0.d);v.speed = 0;}
      else {
        // the bus on the line's lane, its front door by the pole (4.5 m ahead of its middle)
        const p = TT.pointAt(dir, Math.max(0, s0.d - 4.5)), w = W(p.x, p.s), h = W(p.x + p.hx, p.s + p.hs);
        v.setLine(dir);v.x = w.x;v.z = w.z;v.yaw = Math.atan2(-(h.x - w.x), -(h.z - w.z));v.speed = 0;v.steer = 0;v.groundPrev = undefined;v.settle(1);v.place();
      }
      v.doors = 0;v.idle = 0;if (ctx.changed) ctx.changed();
      starting = {v, R, t: 0, from: t.name};pending = null;setWp(null);
      ctx.tryDrive(v);
    }
    function startJob(v, R) {
      const mode = R.mode, seed = Math.floor(Math.random() * 1e6);
      job = {mode, v, R, i: 0, t: 0, n: 0, kr: 0, onTime: 0, missed: 0, crashes: 0, seed, start: Date.now(), stopT: 0, served: false, boarding: [], riders: null, last: null, bellAt: -99, bellN: v.bell || 0};
      v.onDoors = () => doors();v.onCrash = sp => crash(sp);
      if (mode === 'bus') v.onHit = sp => {if (sp > 2) crash(sp);};
      waiting(0);
      const d = R.dir, s = R.stops;
      ctx.notice(`${MODE[mode].icon} ${MODE[mode].word} ${d.line.ref} to ${d.to}: ${s.length - 1} stops to ${s[s.length - 1].name}. Open the doors (✕): people are waiting. Leave at ${hms(job.start + s[0].plan * 1000)}.`, 8);
      sfx('quest');
    }
    // People waiting at stop i (by the pole, a little apart).
    function waiting(i) {
      const st = job.R.stops[i];if (!st || !st.pole) {job.riders = {on: 0, off: 0, wait: []};return;}
      const r = DJ.riders(job.seed, i, job.R.stops.length), pw = W(st.pole.x, st.pole.s), wait = [];
      for (let k = 0; k < r.on; k++) {const a = job.seed + i * 7 + k, ang = a * 2.4, rr = .8 + (k % 3) * .55, p = crowd.add(pw.x + Math.cos(ang) * rr, pw.z + Math.sin(ang) * rr, a);if (p) {p.yaw = Math.atan2(job.v.x - p.x, job.v.z - p.z);wait.push(p);}}
      job.riders = {on: r.on, off: r.off, wait};
    }
    // The doors of the vehicle in the world (the side that faces the stop).
    function doorSpots(v) {
      if (v.kind === 'tram') {const side = v.side || -1;return TM.doors('tram').filter(d => d.side === side).map(d => TM.secPoint(v.secs[d.section], d.z, d.side * (KT.width / 2 + .35), 0, {}));}
      const f = v.forward(), r = {x: -f.z, z: f.x};return [4.5, -.4, -4.6].map(a => ({x: v.x + f.x * a + r.x * 1.6, z: v.z + f.z * a + r.z * 1.6}));
    }
    // At the stop: the bus's front door within 5 m of the pole; the tram's middle within 7 m of the stop's place on the line.
    function atStop(v, st) {
      if (Math.abs(v.speed) > .35 || !st) return false;
      if (v.kind === 'tram') return Math.abs(v.d - st.d) < 7;
      if (!st.pole) return false;const p = W(st.pole.x, st.pole.s), d = v.doorPoint();return Math.hypot(p.x - d.x, p.z - d.z) < 5.5;
    }
    function doors() {
      if (!job) {const v = ctx.player.vehicle;if (v && v.job && Math.abs(v.speed) < .35) {v.doors = v.doors ? 0 : 1;sfx('busDoor', {gain: .5});}return;}
      const v = job.v, st = job.R.stops[job.i];
      if (Math.abs(v.speed) > .35) {ctx.notice('Stop first – the doors open only when it stands still.', 2.5);return;}
      if (!v.doors) {
        if (!atStop(v, st)) {ctx.notice(st ? `Not at the stop: ${st.name} is ${Math.round(distTo(v, st))} m ${v.kind === 'tram' ? (st.d > v.d ? 'ahead' : 'behind') : 'away'}.` : 'No stop here.', 2.5);return;}
        if (v.kind === 'tram') v.side = transit.stopSide ? transit.stopSide(job.R.dir, st.si) || -1 : -1;
        v.doors = 1;sfx('busDoor', {gain: .6});
        if (!job.served) {job.served = true;job.stopT = 0;people(v);}
      } else {
        if (job.boarding.length) {ctx.notice(`Wait – ${job.boarding.length} still getting on.`, 2);return;}
        v.doors = 0;sfx('busDoor', {gain: .6});
        if (st && st.last && job.served) finish('done');
      }
    }
    // The doors open at a served stop: people get off (out of the doors, a few metres away) and on (to the nearest door).
    function people(v) {
      const spots = doorSpots(v), r = job.riders || {on: 0, off: 0, wait: []};
      for (let k = 0; k < r.off; k++) {const d = spots[k % spots.length], p = crowd.add(d.x, d.z, job.seed + 99 + job.i * 5 + k);if (!p) break;const out = {x: d.x - v.x, z: d.z - v.z}, L = Math.hypot(out.x, out.z) || 1;p.tx = d.x + out.x / L * 5 + (k - 1) * .8;p.tz = d.z + out.z / L * 5;p.vanish = true;}
      for (const p of r.wait) {const d = spots.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];p.tx = d.x;p.tz = d.z;p.vanish = true;job.boarding.push(p);}
      r.wait = [];
      const st = job.R.stops[job.i];
      if (st && st.last) ctx.notice(`${st.name}: the last stop – everyone gets off. Close the doors (✕) to finish.`, 5);
    }
    function distTo(v, st) {if (v.kind === 'tram') return Math.abs(st.d - v.d);if (!st.pole) return 0;const p = W(st.pole.x, st.pole.s), d = v.doorPoint();return Math.hypot(p.x - d.x, p.z - d.z);}
    function crash(sp) {if (!job) return;job.crashes++;const fine = Math.min(40, Math.round(10 + sp * 3));job.kr = Math.max(0, job.kr - fine);ctx.notice(`💥 Crash! The passengers are not happy (−${fine} kr).`, 3);}
    // Leaving a served stop: the timetable's verdict and the pay.
    function depart() {
      const st = job.R.stops[job.i], diff = job.t - st.plan, r = DJ.stopPay(job.mode, diff);
      job.kr += r.kr;job.n++;if (r.verdict === 'on time') job.onTime++;
      const bell = job.mode === 'tram' && job.t - job.bellAt < 8 ? 5 : 0;job.kr += bell;
      ctx.earn(r.kr + bell, `${MODE[job.mode].icon} ${st.name}: ${r.verdict === 'on time' ? 'on time' : `${clock(Math.abs(diff))} ${r.verdict}`}${bell ? ' · rang the bell' : ''}`);
      job.last = r;next();
    }
    function next() {job.i++;job.served = false;job.boarding.length = 0;if (job.i < job.R.stops.length) waiting(job.i);}
    function finish(why) {
      if (!job) return;const j = job, all = j.n + (why === 'done' ? 1 : 0);
      if (why === 'done') {
        const last = j.R.stops[j.R.stops.length - 1], r = DJ.stopPay(j.mode, j.t - last.plan), bonus = j.missed === 0 && j.crashes === 0 ? 50 : 0;
        j.kr += r.kr + bonus;ctx.earn(r.kr + bonus, `${MODE[j.mode].icon} ${last.name}: the end of the line${bonus ? ' · +50 kr: every stop, no crash' : ''}`);
      }
      job = null;crowd.clear();mark(null);setWp(null);
      const v = j.v;v.onDoors = null;v.onCrash = null;v.onHit = null;
      const rec = ctx.record ? ctx.record({id: j.mode, n: all, kr: Math.round(j.kr)}) : null;
      ctx.notice(`${MODE[j.mode].icon} ${why === 'done' ? 'Shift done' : 'Job over'}: ${all} stops, ${j.onTime + (why === 'done' ? 1 : 0)} on time${j.missed ? `, ${j.missed} missed` : ''}${j.crashes ? `, ${j.crashes} crash${j.crashes === 1 ? '' : 'es'}` : ''} – ${Math.round(j.kr)} kr${rec && rec.best ? ' · your best' : ''}.${why === 'done' ? ' □ gets you out.' : ''}`, 7);
    }
    function stop(why = 'stop') {if (job) finish(why);}

    // =================================================================================================================
    // Every frame
    // =================================================================================================================
    let near = null, nearT = 0, autoTaxi = null;
    function tick(dt, env = {}) {
      const pl = ctx.player;
      // Starting: the vehicle waits for the lobby's answer (claim) and the player in its seat.
      if (starting) {
        starting.t += dt;
        if (pl.mode === 'vehicle' && pl.vehicle === starting.v) {startJob(starting.v, starting.R);starting = null;}
        else if (starting.t > 6) {if (!starting.v.active) starting.v.hide();starting = null;}
      }
      // The pool: a job vehicle nobody drives goes back to the depot after a while (on every computer by itself).
      for (const v of vehicles) {
        if (!v.built || v.active || (starting && starting.v === v)) continue;
        const i = ctx.vehicles ? ctx.vehicles.indexOf(v) : -1;if (i >= 0 && ctx.occupied && ctx.occupied(i)) {v.idle = 0;continue;}
        if (Math.abs(v.speed) < .05) v.idle += dt;else v.idle = 0;
        const far = Math.hypot(v.x - pl.x, v.z - pl.z) > 60;if (v.idle > IDLE_S || (v.idle > 8 && far)) v.hide();
      }
      // Taxi: sitting in a taxi of a rank as the driver turns the taxi on (once per taxi; the phone turns it off).
      if (ctx.jobs) {
        const v = pl.mode === 'vehicle' ? pl.vehicle : null;
        if (v && v.kind === 'car' && (v.type === 'taxi' || (pending && pending.id === 'taxi')) && !ctx.jobs.shift && autoTaxi !== v && !job) {
          autoTaxi = v;if (pending && pending.id === 'taxi') {pending = null;setWp(null);}
          ctx.jobs.startTaxi(v, ctx.vehicles.indexOf(v));
        }
        if (!v) autoTaxi = null;
      }
      if (pending) {keepWp(pending.to);}
      if (job) jobTick(dt, pl);
      else {
        // The ring at the terminus you are near (and the one a board sent you to).
        if ((nearT -= dt) <= 0) {nearT = .5;near = null;let bd = 90;for (const t of termini) {const d = Math.hypot(t.pw.x - pl.x, t.pw.z - pl.z);if (d < bd) {bd = d;near = t;}}}
        mark(near && pl.mode === 'foot' ? near.pw : null, near && near.mode === 'tram' ? 0x5fb0ff : 0x3fd0ff);
      }
      crowd.tick(dt);
    }
    function jobTick(dt, pl) {
      const v = job.v;
      if (pl.mode !== 'vehicle' || pl.vehicle !== v) {finish('left');return;}
      job.t += dt;job.stopT += dt;if (v.bell !== job.bellN) {job.bellN = v.bell;job.bellAt = job.t;}
      const st = job.R.stops[job.i];if (!st) return;
      // The next stop: the ring on it, the waypoint for the bus.
      const sw = v.kind === 'tram' ? (p => W(p.x, p.s))(TT.pointAt(job.R.dir, st.d)) : st.pole ? W(st.pole.x, st.pole.s) : null;
      mark(sw, job.served ? 0x7cff7c : 0x3fd0ff);if (v.kind === 'bus' && sw) keepWp(sw);
      // Boarding: done when they reach the door.
      for (let k = job.boarding.length - 1; k >= 0; k--) if (!crowd.list.includes(job.boarding[k])) job.boarding.splice(k, 1);
      // Leaving a served stop (doors closed, moving): paid. Driving past without stopping: missed.
      if (job.served && !v.doors && Math.abs(v.speed) > .8 && !st.last) {depart();return;}
      if (!job.served && passed(v, st)) {
        job.missed++;ctx.notice(`⚠ You drove past ${st.name} – ${job.riders && job.riders.on ? `${job.riders.on} people were waiting. ` : ''}No pay for this stop.`, 4);
        for (const p of (job.riders && job.riders.wait) || []) {p.vanish = true;p.tx = p.x + 3;p.tz = p.z;}
        if (st.last) {finish('done');return;}next();
      }
    }
    // Past the stop: the tram's middle 12 m beyond it; the bus on the line's own street (within 15 m of it) 25 m or more on
    // from the stop (a bus that took another way round is not past it until it is back on the line).
    function passed(v, st) {
      if (v.kind === 'tram') return v.d > st.d + 12;
      const dir = job.R.dir, l = toLocal(v.x, v.z);let bk = -1, bd = 15;
      for (let k = Math.max(0, st.k - 150); k <= Math.min(dir.n - 1, st.k + 100); k++) {const d = Math.hypot(dir.X[k] - l.x, dir.S[k] - l.s);if (d < bd) {bd = d;bk = k;}}
      return bk >= 0 && (bk - st.k) * TT.STEP > 25;
    }
    // The job card (top left): game-main shows it where the delivery and taxi cards go.
    function hud() {
      if (starting && !job) return {title: `${MODE[starting.R.mode].icon} ${MODE[starting.R.mode].jobName}`, line: 'Getting in…', late: false, mood: null};
      if (!job) return pending ? {title: pending.id === 'taxi' ? '🚕 Taxi' : `${MODE[pending.id].icon} ${MODE[pending.id].jobName}`, line: `Go to ${pending.name} (the waypoint)`, late: false, mood: null, help: pending.id === 'taxi' ? 'Sit in a taxi there' : '□ at the blue ring starts the job'} : null;
      const v = job.v, d = job.R.dir, st = job.R.stops[job.i], M = MODE[job.mode];
      const title = `${M.icon} ${M.word} ${d.line.ref} → ${d.to} · ${job.n}/${job.R.stops.length} · ${Math.round(job.kr)} kr`;
      if (!st) return {title, line: 'Line done', late: false, mood: null};
      const left = st.plan - job.t, dist = Math.round(distTo(v, st));
      let line;
      if (job.served && v.doors) line = `${st.name}: ${job.boarding.length ? `${job.boarding.length} getting on` : st.last ? 'everyone off – ✕ close to finish' : `doors open · leave ${hms(job.start + st.plan * 1000)} (${left >= 0 ? `in ${clock(left)}` : `${clock(-left)} late`})`}`;
      else if (job.served) line = `${st.name}: leave now${left > 15 ? ` – but it is ${clock(left)} early` : ''}`;
      else line = `Next: ${st.name} · ${dist} m · leave ${hms(job.start + st.plan * 1000)} (${left >= 0 ? `in ${clock(left)}` : `${clock(-left)} late`})`;
      const late = left < -DJ.PAY[job.mode].win;
      const help = job.mode === 'tram' ? 'R2 power · L2 brake · ✕ doors · △ bell · □ stop the job' : 'R2 gas · L2 brake · ✕ doors · △ horn · □ stop the job';
      return {title, line, late, mood: null, help, last: job.last ? `Last stop: ${job.last.verdict}${job.last.verdict === 'on time' ? '' : ` ${clock(Math.abs(job.last.diff))}`} · +${job.last.kr} kr` : ''};
    }
    // The big map: the termini, the taxi rank and the courier's start (the JOBB signs are the shops' own).
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.drive-legend')) return;
      const s = document.createElement('span');s.className = 'drive-legend';s.innerHTML = '<i class="lg" style="background:#1f7fbf"></i>Driver jobs: 🚌 bus and 🚋 tram start places (□ there), 🚕 taxi rank';box.insertBefore(s, box.querySelector('small'));
    }
    function poi() {
      legend();
      return [...termini.map(t => ({x: t.x, s: t.s, color: '#1f7fbf', label: `${MODE[t.mode].jobName}: ${t.name} (${t.dirs.map(d => d.dir.line.ref).join(', ')})`, glyph: MODE[t.mode].icon, zoomLabel: 2})),
        {x: RANK.x, s: RANK.s, color: '#1f7fbf', label: RANK.name, glyph: '🚕', zoomLabel: 2}];
    }
    // Others: the line and the doors ride in the vehicle's state; the bell / horn here (a count; a new one is heard nearby).
    function localState() {if (!job) return null;return {dj: [job.mode === 'tram' ? 2 : 1, job.v.bell || job.v.horn || 0]};}
    const heard = new Map();
    function remoteTick(remotes) {
      for (const r of remotes) {
        const q = r.st && r.st.dj;if (!q) {heard.delete(r.id);continue;}
        const n = q[1] | 0, was = heard.get(r.id);heard.set(r.id, n);if (was === undefined || n <= was) continue;
        const c = ctx.camera.position, d = Math.hypot(r.pos.x - c.x, r.pos.z - c.z);if (d < 90) sfx(q[0] === 2 ? 'tramBell' : 'horn', {gain: Math.max(.1, 1 - d / 90)});
      }
    }
    return {vehicles, ctx, prompt, tick, hud, poi, localState, remoteTick, startFromBoard, stop, termini, skip, rankW,
      get job() {return job;}, get pending() {return pending;}, set pending(p) {pending = p;},
      debug: {begin, buses, trams, crowd, doors, depart, finish, atStop, passed, ring, mark, RANK, get starting() {return starting;}}};
  }
  root.GameDrivingJobs = {create, NB, NT, RANK};
})(typeof window === 'undefined' ? globalThis : window);

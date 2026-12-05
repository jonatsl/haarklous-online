/* Call a taxi on the phone (issue #301, idea 46): the game side of taxi-call.js.
 * The phone's 🚕 Taxi app gets "Call a taxi": pick your waypoint or a well-known place; a taxi appears on a street a few hundred
 * metres away, drives to the street point nearest you along the streets and waits with its TAXI sign lit. □ at the car: you
 * sit in the back seat (behind the front passenger) and it drives you along real streets to the street point nearest the place,
 * with a running fare on screen. □ (or ○) stops and lets you out early (you pay for the distance driven); △ skips the ride (the
 * screen fades, you arrive and pay the whole fare); R3 the view from behind. At the end you step out on the pavement side and
 * the taxi drives off. Cancel in the app before it picks you up. One taxi at a time; the taxi driver job in the same app is unchanged.
 * The street graph and the routes are made in a Web Worker (taxi-call.js's own code; the page does it itself if no worker
 * starts) only when you call, and the worker is closed two minutes after the trip. With no taxi called nothing runs.
 * It runs as one of game-main's street-life modules (prompt, update, localState in st.sl, afterPose, onDrop, poi) and the ride
 * is a minigame (game-main's updateMinigame: the camera and where you are).
 * Online: st.sl.tc = [x, z, yaw, y, speed, flags (1: you sit in it)] while your taxi is out; others draw the same car (no
 * interior) and your figure sitting in its back seat.
 * GameTaxiCall.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, game, phoneItems, blockers, call(dest), cancel(),
 *   get state, test}
 *   ctx: {T, scene, world, fleet, VH, avatars, audio, notice, root, player (getter), pay(kr), money(), kr(v), dist(m), startMinigame(g),
 *     waypoint() / setWaypoint(x, s | null), ground(x, z, hx, hz), buildGround(x, s), trafficCars() (local {x, s}), others() (local
 *     {x, s}), roads() ({lists, W}), sources() (for TaxiCall.resolve), list (game-jobs.js's phone list), openApp(), sens()}
 */
(function (root, factory) {
  root.GameTaxiCall = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const PAINT = 0x24272b;// Oslo's taxis: mostly black or dark grey
  const SEAT = {x: .42, y: .66, z: 1.04};// the back seat behind the front passenger (game-fleet.js's 'p3'), in the car's frame without its cab offset
  const EYE = {x: .02, y: 1.29, z: .98};// your eye there, leaning in to see out between the front seats
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  function create(ctx) {
    const TC = window.TaxiCall, T = ctx.T;
    if (!TC || !ctx.fleet || !ctx.fleet.model || !window.GameParking) return null;
    const world = ctx.world, toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    const TY = window.GameParking.TYPES.estate, SH = ctx.fleet.SHAPES.estate, CAB = {dy: SH.belt - .92, dz: SH.zA + .78};
    // the world yaw of a local heading (the vehicles face -z at yaw 0)
    const yawOf = (x, s, fx, fs) => {const a = toW(x, s), b = toW(x + fx, s + fs);return Math.atan2(-(b.x - a.x), -(b.z - a.z));};

    // ---------------- The street graph: in a worker, made when you first call ----------------
    let send = null, worker = null, seq = 0, idle = 0;const pend = new Map();
    function buildMsg() {
      const R = ctx.roads(), W = R.W;
      return {op: 'build', lists: R.lists.map(l => TC.packWays(l)), tiles: W ? W.tiles.map(t => ({r: t.r, x0: t.x0, s0: t.s0})) : [], W: W ? {q: W.q, pad: W.pad, roadKinds: W.roadKinds} : {q: .2, pad: 100, roadKinds: []}};
    }
    // the same work on the page (a short stand-still) when no worker can run
    function onPage() {const h = TC.service();let built = false;return m => {if (!built) {h(buildMsg());built = true;}return Promise.resolve(h(m));};}
    function service() {
      idle = 0;if (send) return send;
      let w = null;
      try {
        const src = `const TaxiCall = (${TC.factory.toString()})();const handle = TaxiCall.service();onmessage = e => postMessage(handle(e.data));`;
        const url = URL.createObjectURL(new Blob([src], {type: 'text/javascript'}));w = new Worker(url);setTimeout(() => URL.revokeObjectURL(url), 20000);
      } catch {w = null;}
      if (!w) return (send = onPage());
      worker = w;
      w.onmessage = e => {const m = e.data, k = m.op === 'built' ? 'built' : m.id, r = pend.get(k);if (r) {pend.delete(k);r(m);}};
      w.onerror = e => {
        if (e && e.preventDefault) e.preventDefault();try {w.terminate();} catch {}
        if (worker === w) {worker = null;send = onPage();}
        for (const [k, r] of pend) r(k === 'built' ? {op: 'built'} : {op: 'plan', id: k, ok: false, why: 'retry'});pend.clear();
      };
      const ask = m => new Promise(res => {pend.set(m.op === 'build' ? 'built' : m.id, res);w.postMessage(m);});
      const ready = ask(buildMsg());
      send = m => ready.then(() => worker === w ? ask(m) : send(m));
      return send;
    }
    function closeService() {if (worker) {try {worker.terminate();} catch {}}worker = null;send = null;pend.clear();}

    // ---------------- The car ----------------
    let car = null;
    const signTex = () => {
      const c = document.createElement('canvas');c.width = 128;c.height = 40;const g = c.getContext('2d');
      g.fillStyle = '#ffd21f';g.fillRect(0, 0, 128, 40);g.fillStyle = '#111';g.font = 'bold 28px system-ui, Arial';g.textAlign = 'center';g.textBaseline = 'middle';g.fillText('TAXI', 64, 22);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;
    };
    function makeCar() {
      const m = ctx.fleet.model('estate'), g = new T.Group();g.name = 'Called taxi';
      const shell = new T.InstancedMesh(m.shell, ctx.fleet.material, 1);shell.setMatrixAt(0, new T.Matrix4());shell.setColorAt(0, new T.Color(PAINT));shell.castShadow = true;shell.receiveShadow = true;g.add(shell);
      const x = TY.W / 2 - .1, zf = -TY.L / 2 + SH.oF, zr = TY.L / 2 - SH.oR, wheels = [];
      for (const [wx, wz, front] of [[-x, zf, true], [x, zf, true], [-x, zr, false], [x, zr, false]]) {const holder = new T.Group(), wheel = new T.Mesh(m.wheel, ctx.fleet.material);holder.position.set(wx, SH.r, wz);wheel.castShadow = true;holder.add(wheel);g.add(holder);wheels.push({holder, wheel, front});}
      // the lit roof sign on a dark foot (the foot goes 1 cm into the roof and 1 cm into the sign: no face lies on another)
      const tex = signTex(), lit = new T.MeshBasicMaterial({map: tex, toneMapped: false}), dark = new T.MeshStandardMaterial({color: 0x1d1f22, roughness: .5});
      if (!m.shell.boundingBox) m.shell.computeBoundingBox();
      const roof = m.shell.boundingBox.max.y, zs = (SH.zA2 + SH.zC2) / 2;// (the roof's top: the body's height and its bevel)
      const sign = new T.Mesh(new T.BoxGeometry(.56, .15, .2), lit);sign.position.set(0, roof + .02 + .075, zs);sign.castShadow = true;g.add(sign);// (one material: one draw call)
      const foot = new T.Mesh(new T.BoxGeometry(.4, .04, .14), dark);foot.position.set(0, roof + .01, zs);g.add(foot);
      ctx.scene.add(g);
      return {g, wheels, tex, mats: [lit, dark], geos: [sign.geometry, foot.geometry], x: 0, s: 0, yaw: 0, y: NaN, v: 0, pitch: 0, spin: 0, steer: 0, cabin: null, driver: null};
    }
    function dropCar(c) {
      if (!c) return;inside(c, false);c.g.removeFromParent();
      for (const o of c.g.children) if (o.isInstancedMesh) o.dispose();// (the shell's geometry and material are the fleet's: kept)
      c.tex.dispose();for (const m of c.mats) m.dispose();for (const g of c.geos) g.dispose();
    }
    // The cab and a driver, only while you sit in it (from outside the windows are dark glass).
    function inside(c, on) {
      if (on && !c.cabin) {
        const cb = ctx.VH.cabin();cb.body.position.set(0, CAB.dy, CAB.dz);c.g.add(cb.body);c.cabin = cb;
        if (ctx.avatars) {c.driver = ctx.avatars.avatar(7, '', 0x2b2b2b);ctx.scene.add(c.driver.group);}
      } else if (!on && c.cabin) {
        c.cabin.body.removeFromParent();c.cabin = null;// (the cab's geometry and materials are shared: game-vehicles.js)
        if (c.driver) {c.driver.group.removeFromParent();c.driver.dispose();c.driver = null;}
      }
    }
    const V = new T.Vector3(), Q = new T.Quaternion();
    // Puts the car on the ground at the pose's local (x, s) facing (fx, fs), turns and steers its wheels.
    function placeCar(c, p, v, dt, snap = false) {
      const w = toW(p.x, p.s), yaw = yawOf(p.x, p.s, p.fx, p.fs), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const half = 1.4, yF = ctx.ground(w.x + fx * half, w.z + fz * half, fx, fz), yR = ctx.ground(w.x - fx * half, w.z - fz * half, fx, fz), y = (yF + yR) / 2;
      if (snap || !Number.isFinite(c.y)) {c.yaw = yaw;c.y = y;}
      const k = snap ? 1 : 1 - Math.exp(-dt * 12), dh = Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw));
      const steer = dt > 0 && v > .5 ? Math.max(-.55, Math.min(.55, Math.atan(dh / dt * 2.8 / Math.max(v, 1)))) : 0;
      c.steer += (steer - c.steer) * Math.min(1, dt * 6);
      c.y += (y - c.y) * k;c.pitch += (Math.atan2(yF - yR, 2 * half) - c.pitch) * k;c.yaw = yaw;c.x = p.x;c.s = p.s;c.v = v;
      c.g.position.set(w.x, c.y, w.z);c.g.rotation.set(c.pitch, yaw, 0, 'YXZ');
      c.spin += v * dt / SH.r;for (const wh of c.wheels) {wh.wheel.rotation.x = -c.spin;if (wh.front) wh.holder.rotation.y = c.steer;}
      if (c.cabin && c.cabin.steeringWheel) c.cabin.steeringWheel.rotation.y = -c.steer * 1.6;
      if (c.driver) {
        c.g.updateMatrixWorld(true);const g = c.driver.group;g.position.copy(c.g.localToWorld(V.set(-.37, .62 + CAB.dy, .28 + CAB.dz)));g.quaternion.copy(c.g.getWorldQuaternion(Q));
        c.driver.pose({stance: 'drive', speed: 0, dt});
      }
    }
    // the back seat (hips) or the eye there, in the world
    function seatWorld(c, eye) {const p = eye ? EYE : SEAT;c.g.updateMatrixWorld(true);return c.g.localToWorld(new T.Vector3(p.x, p.y + CAB.dy, p.z + CAB.dz));}

    // ---------------- The call ----------------
    let C = null, P = null, drive = null, wpMine = false, msgT = 0;
    const kr = v => ctx.kr ? ctx.kr(v) : TC.kr(v), dist = m => ctx.dist ? ctx.dist(m) : `${Math.round(m)} m`;
    const playerL = () => {const p = ctx.player;return toL(p.x, p.z);};
    const say = (t, s = 5) => ctx.notice(t, s);
    const dropWaypoint = () => {if (wpMine) {ctx.setWaypoint(null);wpMine = false;}};
    function call(dest) {
      if (C && C.active) {say('You have a taxi already – cancel it in the phone\'s Taxi app first.', 4);return false;}
      const pl = ctx.player;if (pl.mode !== 'foot' && pl.mode !== 'vehicle') {say('Call a taxi when you are on foot.', 3);return false;}
      if (car) gone();// (the last taxi, still driving off)
      C = new TC.Call(dest, {money: ctx.money()});P = null;drive = null;msgT = 0;
      const from = playerL(), id = ++seq, seed = (Date.now() / 1000 | 0) % 9973 + 1, mine = C;
      say(`🚕 Calling a taxi to ${dest.name}…`, 3);if (ctx.audio) ctx.audio.sfx('click');
      service()({op: 'plan', id, from: {x: from.x, s: from.s}, to: {x: dest.x, s: dest.s}, seed}).then(r => planned(mine, r));
      return true;
    }
    function planned(c, r) {
      if (c !== C || C.phase !== 'finding') return;
      if (!r || !r.ok) {
        C.go('fail', r ? r.why : 'route');
        say({street: 'No taxi can come here: walk to a street first.', here: 'You are already there!', retry: 'The taxi company did not answer: try again.'}[r && r.why] || `No taxi goes to ${C.dest.name} from here.`, 5);return;
      }
      if (!C.found(r.ride.L, ctx.money())) {say(`🚕 The ride to ${C.dest.name} costs about ${kr(C.quote)} – you have ${kr(ctx.money())}. No taxi was sent.`, 6);return;}
      P = r;drive = new TC.Drive(r.come);car = makeCar();placeCar(car, drive.pose(), 0, 0, true);
      // the waypoint shows where it stops (when that is more than a few steps away)
      const pl = playerL();if (Math.hypot(pl.x - r.pickup.x, pl.s - r.pickup.s) > 18) {ctx.setWaypoint(r.pickup.x, r.pickup.s);wpMine = true;}
      say(`🚕 A taxi is on its way – ${TC.mins(drive.eta())}. To ${C.dest.name}: ${(r.ride.L / 1000).toFixed(1)} km, about ${kr(C.quote)}.`, 6);
      if (ctx.audio) ctx.audio.sfx('ding');
    }
    function cancel(why = 'phone') {
      if (!C || !C.can('cancel')) return false;
      const was = C.phase;C.go('cancel', why);dropWaypoint();
      if (why === 'phone') say('🚕 You cancelled the taxi. It cost nothing.', 3);
      // near you it drives on (a coming taxi goes on to the pick-up point first); far off it is just gone
      if (!car || !P || carDist() > 130) gone();else if (was === 'waiting') leave();
      return true;
    }
    function gone() {if (car) dropCar(car);car = null;drive = null;if (C && C.can('gone')) C.go('gone');}
    // drives off from where it stands: the way away from the pick-up (a cancelled call) or from the drop-off
    function leave() {
      const R = P && (C.phase === 'cancelled' ? P.away0 : P.away1);
      if (!R || !car || !C.go('leave')) {gone();return;}
      drive = new TC.Drive(R);
    }
    const carDist = () => {if (!car) return Infinity;const w = car.g.position, cp = ctx.player;return Math.hypot(w.x - cp.x, w.z - cp.z);};
    // what the taxi must not drive into: you on foot, the traffic cars, the other players (local {x, s, r})
    function obstacles(cars = false) {
      const out = [], pl = ctx.player;
      if (!cars && pl.mode === 'foot') {const l = playerL();out.push({x: l.x, s: l.s, r: 1.2});}
      for (const o of ctx.trafficCars ? ctx.trafficCars() : []) out.push({x: o.x, s: o.s, r: 1.9});
      if (!cars) for (const o of ctx.others ? ctx.others() : []) out.push({x: o.x, s: o.s, r: 1.2});
      return out;
    }
    // The gap to what is ahead; a taxi that has stood still behind something for 6 s (a traffic car waiting for it at a crossing)
    // drives on through for 3 s.
    let stuck = 0, ghost = 0;
    function gapNow(dt, obs) {
      if (ghost > 0) {ghost -= dt;return Infinity;}
      const g = TC.gapAhead(drive, obs);
      if (g < Infinity && drive.v < .2) {if ((stuck += dt) > 6) {stuck = 0;ghost = 3;}} else stuck = 0;
      return g;
    }

    // ---------------- The card on screen ----------------
    let hudEl = null, fadeEl = null, hudKey = '';
    function hud(html) {
      if (!hudEl && typeof document !== 'undefined' && ctx.root) {
        const css = document.createElement('style');
        css.textContent = '#taxiCallHud{position:absolute;left:50%;top:178px;transform:translateX(-50%);padding:8px 14px;border-radius:10px;background:rgba(18,22,28,.84);color:#fff;font:13px system-ui,Segoe UI,Arial,sans-serif;pointer-events:none;display:grid;gap:2px;justify-items:center;text-align:center;z-index:3;max-width:420px}#taxiCallHud[hidden]{display:none}#taxiCallHud b{font-size:15px}#taxiCallHud .fare{font-size:22px;font-weight:700;color:#ffd21f}#taxiCallHud small{opacity:.85}#taxiFade{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .5s;z-index:4}#taxiFade.on{opacity:1}';
        document.head.append(css);
        hudEl = document.createElement('div');hudEl.id = 'taxiCallHud';hudEl.hidden = true;ctx.root.append(hudEl);
        fadeEl = document.createElement('div');fadeEl.id = 'taxiFade';ctx.root.append(fadeEl);
      }
      if (!hudEl || html === hudKey) return;hudKey = html;hudEl.innerHTML = html;hudEl.hidden = !html;
    }

    // ---------------- Every frame (the street-life loop) ----------------
    // The taxi's engine while you ride in it (issue #324): the car engine with its gears, from the taxi's own speed.
    let rideEngine = null, rideGear = null, rideV = 0;
    function rideSound(v, dt) {
      if (!ctx.audio || !ctx.audio.engine) return;
      if (!rideEngine) {rideEngine = ctx.audio.engine('car');rideGear = {};rideV = v;}
      const SR = (typeof window === 'undefined' ? globalThis : window).SoundRecipes, acc = (v - rideV) / Math.max(.01, dt), th = Math.max(0, Math.min(1, .15 + acc * .35)), g = SR && SR.carGear ? SR.carGear(rideGear, v, th, dt) : null;rideV = v;
      rideEngine.set(g ? g.rpm : 800 + v * 130, g && g.cut ? 0 : th, v, acc < -1 ? .5 : 0);
    }
    function rideQuiet() {if (rideEngine) {rideEngine.stop();rideEngine = null;}}
    function update(dt) {
      if (rideEngine && (!C || C.phase !== 'riding')) rideQuiet();
      if (!C) return;
      if (msgT > 0 && (msgT -= dt) <= 0) hud('');
      if (!C.busy) {if (!(msgT > 0)) hud('');if (send && (idle += dt) > 120) closeService();return;}
      idle = 0;
      if (C.phase === 'finding') {hud(`<b>🚕 Calling a taxi…</b><span>To ${esc(C.dest.name)}</span>`);return;}
      if (C.phase === 'riding' || !car || !drive) return;// (the ride moves it: game.update)
      const pl = playerL(), ph = C.phase;
      if (ph === 'coming' || ph === 'cancelled' || ph === 'leaving') {
        drive.step(dt, gapNow(dt, obstacles(ph === 'leaving')));placeCar(car, drive.pose(), drive.v, dt);
        // you stand in the street where it stops: it stops just before you
        // (and one held up just short of it, by you or a car, stops there)
        if (ph === 'coming' && !drive.done && drive.v < .3 && drive.R.L - drive.d < 30 && (carDist() < 14 || stuck > 2)) drive.done = true;
        if (drive.done) {
          if (ph === 'coming') {C.go('arrive');if (ctx.audio) ctx.audio.sfx('horn', {gain: .5});say(`🚕 Your taxi is here – the dark car with the lit TAXI sign${carDist() > 25 ? ' (follow the waypoint)' : ''}. □ at the car to get in.`, 6);}
          else if (ph === 'cancelled') leave();
          else {gone();return;}
        }
        if (C.phase === 'leaving' && carDist() > 160) {gone();return;}// out of the way: gone
      } else if (ph === 'waiting') {
        placeCar(car, drive.pose(), 0, dt);
        if (C.tickWait(dt)) {say('🚕 The taxi waited 3 minutes and drove on.', 5);dropWaypoint();leave();}
      }
      // you went far away from the pick-up: the call is off
      if ((C.phase === 'coming' || C.phase === 'waiting') && Math.hypot(pl.x - P.pickup.x, pl.s - P.pickup.s) > 700) {cancel('away');say('🚕 You went too far from where the taxi was to pick you up, so it was cancelled.', 5);}
      if (car) car.g.visible = carDist() < 900;
      if (msgT > 0) return;// (the arrival card stays a few seconds)
      if (C.phase === 'coming') {const e = drive.eta();hud(`<b>🚕 Your taxi is ${e < 20 ? 'almost here' : TC.mins(e) + ' away'}</b><span>To ${esc(C.dest.name)} · about ${kr(C.quote)}</span><small>${dist(Math.max(0, drive.R.L - drive.d))} along the streets · cancel in the phone's Taxi app</small>`);}
      else if (C.phase === 'waiting') hud(`<b>🚕 Your taxi is waiting</b><span>${dist(carDist())} from you · □ at the car to get in</span><small>It waits ${Math.max(1, Math.ceil((TC.WAIT_S - C.waitT) / 60))} min more</small>`);
      else hud('');
    }
    function prompt(player) {
      if (!C || C.phase !== 'waiting' || !car || player.mode !== 'foot') return null;
      if (carDist() > 3.6 || Math.abs(player.feet - car.y) > 2) return null;
      return {text: `□ Get in the taxi – to ${C.dest.name}, about ${kr(C.quote)}`, act: board};
    }
    function board() {
      if (!C || !car || !C.go('board')) return;
      dropWaypoint();
      // (stopped short of the pick-up point because you stood there: the ride starts where it stands)
      let R = P.ride;const D = drive;
      if (D && D.R.L - D.d > 1) {const a = D.at(D.d), pts = [a.x, a.s], kind = [];for (let i = D.i + 1; i < D.R.pts.length / 2; i++) {pts.push(D.R.pts[i * 2], D.R.pts[i * 2 + 1]);kind.push(D.R.kind[i - 1]);}for (let j = 1; j < R.pts.length / 2; j++) {pts.push(R.pts[j * 2], R.pts[j * 2 + 1]);kind.push(R.kind[j - 1]);}R = TC.finishRoute(pts, kind);}
      drive = new TC.Drive(R);inside(car, true);Object.assign(ride, {stop: false, skip: 0, third: false, lookYaw: 0, lookPitch: 0, cam: null});
      if (ctx.audio) ctx.audio.sfx('carDoor');
      ctx.startMinigame(game);
      say(`🚕 To ${C.dest.name}. Right stick: look round · □ stop and get out · △ skip the ride · R3 view from behind`, 6);
    }

    // ---------------- The ride (a minigame: game-main's updateMinigame) ----------------
    const ride = {stop: false, skip: 0, third: false, lookYaw: 0, lookPitch: 0, cam: null};
    function payUp(ev) {
      const due = C.end(ev, drive.d);let paid = due;
      if (!ctx.pay(due)) {paid = Math.max(0, Math.floor(ctx.money()));if (paid > 0) ctx.pay(paid);}
      if (ctx.audio) ctx.audio.sfx('register');
      return paid === due ? `You paid ${kr(due)}.` : `The fare was ${kr(due)}, but you had only ${kr(paid)}. The driver let it go.`;
    }
    function finishRide(ev) {
      // you step out on the pavement side (right), beside the back door; game-main's place() finds a free spot there
      car.g.updateMatrixWorld(true);const out = car.g.localToWorld(new T.Vector3(TY.W / 2 + .75, 0, .6)), at = {x: out.x, z: out.z, y: ctx.ground(out.x, out.z), yaw: car.yaw};
      const km = (drive.d / 1000).toFixed(1), payLine = payUp(ev), where = ev === 'out' ? `You got out after ${km} km` : `🚕 ${C.dest.name}`;
      inside(car, false);rideQuiet();if (ctx.audio) ctx.audio.sfx('carDoor');
      msgT = 7;hud(`<b>${esc(where)}</b><span class="fare">${kr(C.paid)}</span><small>${esc(payLine)} The taxi drives on.</small>`);
      leave();
      return {done: `${where}. ${payLine}`, teleport: at};
    }
    const game = {
      name: 'taxi', walk: null, music: 'main',
      start() {const e = seatWorld(car, false);return {x: e.x, z: e.z, yaw: car.yaw, y: e.y};},
      update(dt, inp) {
        if (!C || C.phase !== 'riding' || !car || !drive) return {done: 'You are out of the taxi.'};
        const raw = inp.raw || {}, pressed = raw.pressed || new Set(), sens = ctx.sens ? ctx.sens() : {pad: 1, mouse: 1}, m = raw.mouse || {dx: 0, dy: 0}, lk = raw.look || {x: 0, y: 0};
        ride.lookYaw = Math.max(-2.7, Math.min(2.7, ride.lookYaw - m.dx * .0024 * sens.mouse - lk.x * 2.2 * sens.pad * dt));
        ride.lookPitch = Math.max(-1.1, Math.min(.9, ride.lookPitch - m.dy * .0024 * sens.mouse - lk.y * 1.5 * sens.pad * dt));
        if (pressed.has('r3') || pressed.has('view')) {ride.third = !ride.third;ride.cam = null;}
        if ((pressed.has('square') || inp.cancel) && !ride.skip) ride.stop = true;
        if (inp.triangle && !ride.skip && !ride.stop) {ride.skip = .001;if (fadeEl) fadeEl.classList.add('on');}
        if (ride.skip) {
          // skipping: the screen goes dark, then the taxi is at the end; the picture comes back once you are out
          ride.skip += dt;
          if (ride.skip > .6) {
            const e = drive.at(drive.R.L);if (ctx.buildGround) ctx.buildGround(e.x, e.s);
            drive.d = drive.R.L;drive.i = drive.seg(drive.d);drive.v = 0;drive.done = true;C.driven = drive.R.L;placeCar(car, drive.pose(), 0, dt, true);
            setTimeout(() => {if (fadeEl) fadeEl.classList.remove('on');}, 400);
            return finishRide('skip');
          }
        } else {
          drive.step(dt, ride.stop ? 4 : gapNow(dt, obstacles(true)));C.driven = drive.d;
          if (drive.done) return finishRide('stop');
          if (ride.stop && drive.v < .3) return finishRide('out');
        }
        placeCar(car, drive.pose(), drive.v, dt);rideSound(drive.v, dt);
        const left = Math.max(0, drive.R.L - drive.d);
        hud(`<b>🚕 To ${esc(C.dest.name)}</b><span class="fare">${kr(C.meter)}</span><span>${dist(left)} left · ${TC.mins(drive.eta())} · ${Math.round(drive.v * 3.6)} km/h</span><small>${ride.stop ? 'Stopping…' : `□ stop and get out (${kr(C.meter)}) · △ skip the ride (${kr(C.quote)})`} · R3 view</small>`);
        const s = seatWorld(car, false);
        return {camera: camera(dt), stand: {x: s.x, z: s.z, y: s.y - .45}};
      }
    };
    function camera(dt) {
      const yaw = car.yaw + ride.lookYaw;
      if (!ride.third) {
        const e = seatWorld(car, true), p = ride.lookPitch - .04;
        return {x: e.x, y: e.y, z: e.z, lookAt: new T.Vector3(e.x - Math.sin(yaw) * Math.cos(p) * 10, e.y + Math.sin(p) * 10, e.z - Math.cos(yaw) * Math.cos(p) * 10)};
      }
      const c = car.g.position, want = new T.Vector3(c.x + Math.sin(yaw) * 8.5, c.y + 3.2 - ride.lookPitch * 3, c.z + Math.cos(yaw) * 8.5);
      want.y = Math.max(want.y, ctx.ground(want.x, want.z) + 1.2);
      ride.cam = ride.cam ? ride.cam.lerp(want, 1 - Math.exp(-dt * 6)) : want;
      return {x: ride.cam.x, y: ride.cam.y, z: ride.cam.z, lookAt: new T.Vector3(c.x, c.y + 1.2, c.z)};
    }

    // ---------------- The phone ----------------
    let placesCache = null;
    function places() {if (!placesCache) {try {placesCache = TC.resolve(ctx.sources());} catch {placesCache = [];}}return placesCache;}
    function destItems() {
      const pl = playerL(), money = ctx.money(), out = [];
      const row = (icon, d) => {
        const m = Math.hypot(d.x - pl.x, d.s - pl.s), g = TC.guess(m), here = m < 150, poor = money < g;
        return {text: `${icon} ${esc(d.name)}`, sub: here ? 'You are here' : `${dist(m)} away · about ${kr(g)}${poor ? ` – you have ${kr(money)}` : ''}`, off: here || poor, act: () => call(d)};
      };
      const wp = ctx.waypoint();if (wp) out.push(row('📍', {name: 'Your waypoint', x: wp.x, s: wp.s}));
      for (const d of places()) out.push(row(d.id === 'home' ? '🏠' : '🚖', d));
      return out;
    }
    function phoneItems() {
      const out = [];
      if (C && C.active) {
        const ph = C.phase, there = car && (ph === 'coming' || ph === 'waiting');
        const line = ph === 'finding' ? 'calling…' : ph === 'coming' ? `${TC.mins(drive.eta())} away` : ph === 'waiting' ? 'waiting for you' : `on the way · ${kr(C.meter)}`;
        out.push({text: `🚕 Your taxi to ${esc(C.dest.name)}: ${line}`, sub: there ? 'Set the waypoint to it' : '', off: !there, act: () => {if (car) {ctx.setWaypoint(car.x, car.s);wpMine = true;say('Waypoint set to your taxi.', 2);}}});
        if (C.can('cancel')) out.push({text: '✖ Cancel the taxi', sub: 'Free before it picks you up', act: () => cancel('phone')});
      } else {
        out.push({text: '🚖 Call a taxi', sub: `It comes to the street near you and drives you there · ${TC.FARE.start} kr + ${TC.FARE.perKm} kr a km, paid at the end`, keep: true,
          act: () => ctx.list.show(destItems, () => `🚖 Where to? · ${kr(ctx.money())}`, () => ctx.openApp())});
      }
      return out;
    }

    // ---------------- Others in the lobby ----------------
    function localState() {
      if (!car || !C || !(C.phase === 'coming' || C.phase === 'waiting' || C.phase === 'riding' || C.phase === 'leaving' || C.phase === 'cancelled')) return null;
      const r = v => Math.round(v * 100) / 100, p = car.g.position;
      return {tc: [r(p.x), r(p.z), r(car.yaw), r(car.y), r(car.v), C.phase === 'riding' ? 1 : 0]};
    }
    const remote = new Map();// id -> {c, x, z, yaw, y}
    function afterPose(r, st, g, dt) {
      const tc = st && st.sl && st.sl.tc;let o = remote.get(r.id);
      if (!Array.isArray(tc) || tc.length < 6 || !tc.slice(0, 5).every(Number.isFinite)) {if (o) {dropCar(o.c);remote.delete(r.id);}return;}
      if (!o) {o = {c: makeCar(), x: tc[0], z: tc[1], yaw: tc[2], y: tc[3]};remote.set(r.id, o);}
      // move on along its heading, then ease to what it sent
      o.x -= Math.sin(o.yaw) * tc[4] * dt;o.z -= Math.cos(o.yaw) * tc[4] * dt;
      const far = Math.hypot(tc[0] - o.x, tc[1] - o.z) > 15, k = far ? 1 : 1 - Math.exp(-dt * 6);
      o.x += (tc[0] - o.x) * k;o.z += (tc[1] - o.z) * k;o.y += (tc[3] - o.y) * k;o.yaw += Math.atan2(Math.sin(tc[2] - o.yaw), Math.cos(tc[2] - o.yaw)) * k;
      const c = o.c;c.g.position.set(o.x, o.y, o.z);c.g.rotation.set(0, o.yaw, 0);c.spin += tc[4] * dt / SH.r;for (const wh of c.wheels) wh.wheel.rotation.x = -c.spin;
      if (tc[5] & 1) {c.g.updateMatrixWorld(true);g.position.copy(c.g.localToWorld(V.set(SEAT.x, SEAT.y + CAB.dy, SEAT.z + CAB.dz)));g.quaternion.copy(c.g.getWorldQuaternion(Q));r.av.pose({stance: 'sit', speed: 0, dt});}
    }
    function onDrop(id) {const o = remote.get(id);if (o) {dropCar(o.c);remote.delete(id);}}
    function poi() {
      if (!C || !car || !(C.phase === 'coming' || C.phase === 'waiting')) return [];
      return [{x: car.x, s: car.s, color: '#f2c400', label: C.phase === 'waiting' ? 'Your taxi (waiting)' : 'Your taxi', glyph: '🚕', zoomLabel: 2}];
    }
    // For the moving traffic: your taxi as three circles along it (world), so traffic cars stop behind it.
    function blockers() {
      if (!car || !car.g.visible) return [];const c = car.g.position, fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
      return [-1.5, 0, 1.5].map(k => ({x: c.x + fx * k, z: c.z + fz * k, y: c.y, r: 1.05}));
    }
    return {prompt, update, localState, afterPose, onDrop, poi, game, phoneItems, blockers, call, cancel,
      get state() {return C ? {phase: C.phase, dest: C.dest.name, quote: C.quote, meter: C.meter, paid: C.paid, why: C.why} : null;},
      test: {get C() {return C;}, get car() {return car;}, get drive() {return drive;}, get plan() {return P;}, places, destItems, board, ride, get worker() {return !!worker;}, get service() {return !!send;}, close: closeService, remote}};
  }
  return {create};
});

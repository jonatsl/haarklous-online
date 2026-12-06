/* Ski jumping in Holmenkollbakken (issue #193): the game round the physics of ski-jump.js and the model of holmenkollen-model.js.
 * - The lift (issue #329): □ in the ski museum's lobby (at the tower's foot) opens its list: "⛷ Ski jump: to the start bar" (first),
 *   "Viewing platform", "Down: the ski museum"; the glass cabin rides to the stop you choose. The ski jump stop lets you out in
 *   the start house, facing the bar. The start house and the platform have the lift's door too.
 * - The way (skijump-way.js): a first notice when you come near; one line when you stand at a wrong place (the landing hill, the
 *   stands, the foot of the tower, the platform); □ on the platform, and at the blue sign at the end of the out-run, takes you
 *   to the start bar.
 * - The jump: □ in the start house (the lift, the stair from the platform, or the stairs beside the in-run) sits you on the start bar
 *   in a race suit, a helmet and skis. L1 / R1 (D-pad ←→) choose the gate; ✕ pushes off; in the in-run the left stick ↓ crouches
 *   (faster), ←→ keeps the balance; ✕ at the edge jumps (the timing shows: early, perfect, late). In the air: left stick ↑↓ lean
 *   (too far forward dives, too far back stalls), ←→ roll; R2 (or the right stick ↑) holds the V open; gusts push you. Before the
 *   snow: ✕ Telemark or □ two feet (too late, or leaning, and you fall). L2 / ○ brakes in the out-run.
 * - The result board: the distance, five judges (the highest and the lowest struck out), wind and gate points, the total; your best
 *   and your top 10 (localStorage haarklous-skijump-v1, kept with your account), the longest jump today in the lobby; ✕ jump again
 *   (back on the bar), △ the replay from the judges' tower, ○ done.
 * - Cameras: R3 / V first person (default) → chase → TV cameras along the hill.
 * - Online: others see you (st.ski = SkiKit.netState, st.sjb = your longest jump today); their skiers are posed by SkiKit.
 * GameSkiJump.create({T, lib, world, nightLights, audio, store, notice, earn, markBadge, lobby() -> [{name, st}], myName()})
 *   -> null (no Holmenkollen patch) | {group, far, obstacles, floors, poi, update(camera, dt, light), solids(pos), prompt(player),
 *   ride(dt, input, camera) -> {x, y, z, yaw} | {done, at {x, y, z, yaw}}, poseOwn(av, dt, camera), netState(), poseRemote, drop,
 *   active, hill, model, save, stats(), test {...}}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameSkiJump = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const RAD = Math.PI / 180, STORE = 'haarklous-skijump-v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // The saved records: best (longest standing jump), top 10 by points, the number of jumps, today's longest (for the lobby).
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1, best: null, top: [], jumps: 0, today: null};
    s.top = Array.isArray(s.top) ? s.top.slice(0, 10) : [];s.jumps = s.jumps | 0;return s;
  }
  // Adds a finished jump to the records -> {save, isBest, rank (1..10 or 0)}.
  function record(save, jump, date) {
    const s = {...save, top: save.top.slice()};s.jumps = (s.jumps | 0) + 1;
    let isBest = false;if (!jump.fall && (!s.best || jump.dist > s.best.dist)) {s.best = {dist: jump.dist, total: jump.total, gate: jump.gate, at: date};isBest = true;}
    const entry = {dist: jump.dist, total: jump.total, gate: jump.gate, tele: jump.kind === 'telemark' ? 1 : 0, fall: jump.fall ? 1 : 0, at: date};
    s.top.push(entry);s.top.sort((a, b) => b.total - a.total || b.dist - a.dist);s.top = s.top.slice(0, 10);
    const rank = s.top.indexOf(entry) + 1;
    const day = date.slice(0, 10);if (!s.today || s.today.date !== day) s.today = {date: day, best: 0};if (!jump.fall && jump.dist > s.today.best) s.today.best = jump.dist;
    return {save: s, isBest, rank};
  }
  // The badges a jump earns (game-badges.js: skijump, skijump-k, skijump-hs, skijump-telemark).
  function badgesFor(r) {
    const out = ['skijump'];if (r.fall) return out;
    if (r.dist >= 120) out.push('skijump-k');if (r.dist >= 134) out.push('skijump-hs');
    if (r.kind === 'telemark' && r.take && r.marks && r.marks.slice().sort((a, b) => a - b).slice(1, 4).every(m => m >= 19)) out.push('skijump-telemark');
    return out;
  }
  const prize = r => r.fall ? 0 : Math.max(5, Math.round(r.total / 6));

  function create(o) {
    const {T, lib, world, nightLights} = o, W = typeof window === 'undefined' ? globalThis : window;
    const DATA = W.HOLMENKOLLEN;if (!DATA || !W.SkiJump || !W.HolmenkollenModel || !W.SkiKit) return null;
    const SJ = W.SkiJump, H = SJ.hill(DATA.jump), I = H.inrun;
    const M = W.HolmenkollenModel.create({T, lib, world, nightLights, hill: H, data: DATA});if (!M) return null;
    const kit = W.SkiKit.create({T}), F = M.frame, audio = o.audio || {sfx() {}}, store = o.store || null, Way = W.SkiJumpWay;
    let save = readSave(store);
    const P0 = F.W(0, 0), P1 = F.W(1, 0), P2 = F.W(0, 1), fw = {x: P1.x - P0.x, z: P1.z - P0.z}, rt = {x: P2.x - P0.x, z: P2.z - P0.z};
    // A point of the jump's frame in the world (d along, y up from the edge, o right).
    const toW = (d, y, o2) => ({x: P0.x + fw.x * d + rt.x * o2, y: F.Y0 + y, z: P0.z + fw.z * d + rt.z * o2});
    const v3 = (p, out = new T.Vector3()) => out.set(p.x, p.y, p.z);

    // ---------------- The HUD and the result board ----------------
    const doc = typeof document !== 'undefined' ? document : null;
    const css = 'position:fixed;left:50%;transform:translateX(-50%);z-index:30;font:600 15px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;';
    const hud = doc ? Object.assign(doc.createElement('div'), {id: 'sjHud'}) : null, board = doc ? Object.assign(doc.createElement('div'), {id: 'sjBoard'}) : null;
    if (hud) {hud.style.cssText = css + 'top:14px;text-align:center;background:rgba(10,20,35,.62);border-radius:10px;padding:8px 16px;min-width:340px;';hud.hidden = true;doc.body.appendChild(hud);}
    if (board) {board.style.cssText = css + 'top:8%;width:min(620px,92vw);background:rgba(8,16,30,.9);border:2px solid #1e5aa8;border-radius:12px;padding:14px 20px;';board.hidden = true;doc.body.appendChild(board);}
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);
    // the lift's list (issue #329): it looks like the game's other lists (#liftMenu in style.css)
    const menuEl = doc ? Object.assign(doc.createElement('div'), {id: 'sjLift', hidden: true}) : null;
    if (menuEl) {const old = doc.getElementById('liftMenu');(old && old.parentNode || doc.body).appendChild(menuEl);}
    const fmt = (v, n = 1) => (v >= 0 ? '' : '−') + Math.abs(v).toFixed(n);
    const windText = w => `${Math.abs(w).toFixed(1)} m/s ${w >= 0 ? '↑ head wind' : '↓ tail wind'}`;

    // ---------------- State ----------------
    let ride = null;// {kind: 'lift', ...} | {kind: 'jump', J, ...}
    let gate = I.refGate, cam = 0;const CAMS = ['first person', 'chase', 'TV'];
    const camPos = new T.Vector3(), camLook = new T.Vector3(), tmp = new T.Vector3();let camInit = false;
    let ownSkier = null, ownAvRef = null, lookYaw = 0, lookPitch = 0;
    const yawDown = F.yaw;

    // The lift's stops (issue #329): the museum lobby, the start house, the viewing platform.
    const STOP_Y = {down: M.lobbyY, jump: M.topY, view: M.PLATFORM.y};
    const G = {PLATFORM: M.PLATFORM, HOUSE: M.HOUSE, MUSEUM: M.MUSEUM, lobbyY: M.lobbyY, topY: M.topY, deckY: M.deckY, groundY: H.groundY, halfWidth: W.HolmenkollenModel.halfWidth, dEnd: H.dEnd};
    function startLift(from, to) {
      if (typeof from === 'number') {to = from > 0 ? 'view' : 'down';from = from > 0 ? 'down' : 'view';}// (the old test handle: +1 up, -1 down)
      const y0 = STOP_Y[from], y1 = STOP_Y[to];
      ride = {kind: 'lift', from, to, y0, y1, dir: Math.sign(y1 - y0), t: 0, dur: Math.abs(y1 - y0) / 3.6 + 2};
      lookYaw = Math.PI * .5;lookPitch = 0;if (menuEl) menuEl.hidden = true;
      audio.sfx('ding');return true;
    }
    // The list at a lift door: ↑↓ choose, ✕ / □ go, ○ close. `here` = where you stand (you stay there while it is open).
    function openLift(at, here) {ride = {kind: 'menu', at, sel: 0, stick: true, fresh: true, here};renderMenu();o.onStart && o.onStart();}
    function renderMenu() {
      if (!menuEl) return;const R = ride && ride.kind === 'menu' ? ride : null;menuEl.hidden = !R;if (!R) return;
      menuEl.innerHTML = '<b>Holmenkollbakken · lift</b>' + Way.liftChoices(R.at).map((c, i) => `<div class="${i === R.sel ? 'sel' : ''}">${esc(c.text)}<small>${esc(c.note)}</small></div>`).join('') + '<small>↑↓ choose · ✕ / □ go · ○ close</small>';
    }
    function menuTick(input) {
      const R = ride, list = Way.liftChoices(R.at), p = input.pressed, y = input.move.y, h = R.here;
      if (p.has('down') || (y > .5 && !R.stick)) R.sel = Math.min(list.length - 1, R.sel + 1);
      if (p.has('up') || (y < -.5 && !R.stick)) R.sel = Math.max(0, R.sel - 1);R.stick = Math.abs(y) > .5;
      if (R.fresh) {R.fresh = false;return {x: h.x, y: h.y, z: h.z, yaw: h.yaw};}// (the □ that opened the list is not a choice)
      if (p.has('cross') || p.has('square')) {startLift(R.at, list[R.sel].id);return {x: h.x, y: h.y, z: h.z, yaw: h.yaw};}
      if (p.has('circle')) {ride = null;renderMenu();return {done: true, at: h};}
      renderMenu();return {x: h.x, y: h.y, z: h.z, yaw: h.yaw};
    }
    // Straight to the start house (□ on the platform, □ at the sign at the end of the out-run).
    function goToBar(words) {ride = {kind: 'go', words};o.onStart && o.onStart();}
    const atBar = () => {const s = M.spots.startHouse;return {x: s.x, y: s.y, z: s.z, yaw: yawDown};};
    // One line when you stand at a place that is not the start (skijump-way.js); each place at most once a minute.
    let lastPlace = null;const hinted = {};
    function hintFor(place) {
      if (place === lastPlace) return;lastPlace = place;const h = Way.hint(place), now = Date.now();
      if (h && !(now - (hinted[place] || 0) < 60000)) {hinted[place] = now;o.notice && o.notice(h, 7);}
    }
    function startJump() {
      const J = SJ.Jump(H, {seed: (Math.random() * 1e6) | 0});J.start(gate, (Math.random() * 1e6) | 0);
      ride = {kind: 'jump', J, rec: [], t: 0, tele: 0, spin: 0, result: null, score: null, marks: null, board: false, replay: null, takeMsg: '', takeT: 0, landT: 0, crowd: false};
      camInit = false;lookYaw = lookPitch = 0;M.gateBar(gate);if (hud) hud.hidden = false;if (board) board.hidden = true;
      return true;
    }

    // ---------------- Prompts ----------------
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const q = F.J(player.x, player.z);if (Math.abs(q.d) > 600 || Math.abs(q.o) > 600) {lastPlace = null;return null;}
      const near = (s, r = 1.6) => Math.hypot(player.x - s.x, player.z - s.z) < r && Math.abs(player.feet - s.y) < 1.4;
      const place = Way.placeOf(q, player.feet - F.Y0, G), here = {x: player.x, y: player.feet, z: player.z, yaw: player.yaw};
      hintFor(place);
      // the lift's doors: the whole lobby (the lift is in sight of the entrance, 10 m in), the start house, the platform
      const door = place === 'lobby' ? 'down' : near(M.spots.liftHouse, 1.5) ? 'jump' : near(M.spots.liftTop, 2.2) ? 'view' : null;
      if (door) return {text: Way.liftPrompt(door), act: () => openLift(door, here)};
      const g1 = I.at(I.gateSb(1));
      const inHouse = q.d >= M.HOUSE.d0 && q.d <= g1.d + 1.5 && Math.abs(q.o) < 3.4 && Math.abs(player.feet - (F.Y0 + M.deckY(q.d))) < 1.6;
      if (inHouse) return {text: `□ Sit on the start bar: start a ski jump (gate ${gate}) · HS ${H.HS}, K ${H.K}`, act: () => {startJump();o.onStart && o.onStart();}};
      if (place === 'platform') return {text: '□ Ski jump: go down to the start bar (one floor down)', act: () => goToBar('The start house, one floor under the platform. □ sits you on the start bar.')};
      const sg = M.spots.outrunSign;// the sign stands on the bank beside the out-run: its foot is higher than the mats
      if (Math.hypot(player.x - sg.x, player.z - sg.z) < Way.OUTRUN.reach && Math.abs(player.feet - sg.y) < 8) return {text: '□ Ski jump: go up to the start bar (the jumpers’ lift)', act: () => goToBar('Up in the start house. □ sits you on the start bar.')};
      return null;
    }

    // ---------------- The jumper's pose and where it is ----------------
    function jumperPose(J, r) {
      const ph = J.phase;let phase = 'stand', lean = 0, skiPitch = 0, crouch = 0, tele = 0, spin = 0;
      if (ph === 'bar' || ph === 'inrun') {
        const a = I.at(Math.max(0, J.sb)).a / RAD;phase = ph === 'bar' ? 'bar' : 'tuck';skiPitch = -a;lean = ph === 'bar' ? a * .55 : a * .8;crouch = J.crouch;
      } else if (ph === 'air') {
        const gam = Math.atan2(-J.vy, J.vd) / RAD;phase = 'fly';skiPitch = J.alpha - gam - 6;lean = clamp(90 - (J.alpha - gam - 2), 20, 100);
      } else {
        const s = H.slope(J.d) / RAD, since = J.t - r.landT;
        if (ph === 'fall') {phase = 'fall';spin = r.spin;lean = 0;}
        else if (ph === 'done') {phase = 'stand';}
        else if (since < 2.2) {phase = r.result && r.result.kind === 'two' ? 'two' : 'telemark';tele = clamp(since / .25, 0, 1) * (since < 1 ? 1 : 1 - (since - 1) / 1.2 * .6);skiPitch = -s;lean = s * .9;}
        else {phase = 'tuck';crouch = .25;skiPitch = -s;lean = s * .85;}
      }
      if (ph === 'air' && J.prep) {phase = J.prep.kind === 'two' ? 'two' : 'telemark';tele = clamp((J.t - J.prep.t) / .3, 0, 1) * .6;}
      return {phase, lean, skiPitch, crouch, vee: ph === 'air' ? J.vee : 0, roll: ph === 'air' ? J.rollDeg : 0, tele, spin};
    }
    const feetOf = J => toW(J.d, J.y, M.DECK.track + J.o);
    // The body's up and forward (unit vectors) for a lean (deg forward from upright).
    function bodyUp(lean) {const c = Math.cos(lean * RAD), s = Math.sin(lean * RAD), L = Math.hypot(fw.x, fw.z);return {x: fw.x / L * s, y: c, z: fw.z / L * s};}

    // ---------------- The ride ----------------
    function liftTick(dt, input, camera) {
      const R = ride;R.t += dt;const k = clamp(R.t / R.dur, 0, 1), e = k * k * (3 - 2 * k), y0 = R.y0, y1 = R.y1, y = y0 + (y1 - y0) * e;
      M.cabin.position.y = y;
      lookYaw = clamp(lookYaw - input.look.x * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -Math.PI, Math.PI);lookPitch = clamp(lookPitch - input.look.y * 1.5 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -1.2, 1);
      const p = toW(M.CABIN.d, y, M.CABIN.o);camera.position.set(p.x, p.y + 1.62, p.z);camera.rotation.order = 'YXZ';camera.rotation.set(lookPitch, yawDown + lookYaw, 0);
      const goal = R.to === 'jump' ? 'to the start bar' : R.to === 'view' ? 'to the viewing platform' : 'down to the ski museum';
      if (hud) {hud.hidden = false;hud.innerHTML = `Lift ${goal} · ${Math.round(y - M.lobbyY)} m up · ${Math.round(Math.max(0, R.dur - R.t))} s · right stick look round`;}
      if (k >= 1) {
        ride = null;if (hud) hud.hidden = true;audio.sfx('ding');lastPlace = R.to === 'jump' ? 'house' : R.to === 'view' ? 'platform' : 'lobby';hinted[lastPlace] = Date.now();
        // the ski jump stop lets you out in the start house itself, facing the bar; the platform: facing the sign and the hill
        if (R.to === 'jump') {o.notice && o.notice('The start house. The start bar is straight ahead, at the end of the yellow line: □ sits you on it.', 7);return {done: true, at: atBar()};}
        const s = R.to === 'view' ? M.spots.liftTop : M.spots.liftLobby;
        o.notice && o.notice(R.to === 'view' ? 'The viewing platform: Oslo and the fjord below. Ski jumping is one floor down: □ takes you to the start bar.' : 'The ski museum.', R.to === 'view' ? 7 : 4);
        return {done: true, at: {x: s.x, y: s.y, z: s.z, yaw: R.to === 'view' ? yawDown : yawDown + Math.PI * .5}};
      }
      return {x: p.x, y: p.y, z: p.z, yaw: yawDown + lookYaw};
    }
    function jumpInput(J, input, R) {
      const p = input.pressed, mv = input.move;
      const take = p.has('cross') && (J.phase === 'inrun' || (J.phase === 'air' && !J.take && J.airT <= .3));
      let land = null;if (J.phase === 'air' && !take && (J.take ? J.airT > .35 : J.airT > .45)) {if (p.has('cross')) land = 'telemark';else if (p.has('square')) land = 'two';}
      const vee = Math.max(input.r2 || 0, clamp(-(input.look.y || 0) * 1.4, 0, 1));
      return {crouch: clamp(.5 + .5 * mv.y, 0, 1), balance: clamp(mv.x, -1, 1), lean: clamp(-mv.y, -1, 1), vee, roll: clamp(mv.x + (input.look.x || 0) * .5, -1, 1), takeoff: take, land, brake: Math.max(input.l2 || 0, input.held && input.held.circle ? 1 : 0)};
    }
    function jumpTick(dt, input, camera) {
      const R = ride, J = R.J, p = input.pressed;
      if (p.has('r3') || p.has('view')) {cam = (cam + 1) % 3;camInit = false;o.notice && o.notice(`Camera: ${CAMS[cam]}`, 1.5);}
      if (R.replay) return replayTick(dt, input, camera);
      if (R.board) return boardTick(dt, input, camera);
      if (J.phase === 'bar') {
        let g = gate;if (p.has('l1') || p.has('left')) g--;if (p.has('r1') || p.has('right')) g++;g = clamp(g, 1, I.gates);
        if (g !== gate) {gate = g;J.start(gate);M.gateBar(gate);}
        if (p.has('circle')) {const s = M.spots.startHouse;end();return {done: true, at: {x: s.x, y: s.y, z: s.z, yaw: yawDown}};}
        if (p.has('cross')) {J.push();M.gateBar(0);audio.sfx('throw');}
        lookYaw = clamp(lookYaw - input.look.x * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -1.6, 1.6);lookPitch = clamp(lookPitch - input.look.y * 1.5 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -1, .8);
      } else {lookYaw *= Math.max(0, 1 - dt * 3);lookPitch *= Math.max(0, 1 - dt * 3);}
      const inp = jumpInput(J, input, R);let evs = [];
      // Small steps: the flight is quick and the landing exact.
      const n = Math.max(1, Math.ceil(dt / .01));for (let i = 0; i < n; i++) evs = evs.concat(J.step(dt / n, i === 0 ? inp : {...inp, takeoff: false, land: null}));
      R.t += dt;
      for (const e of evs) {
        if (e.type === 'takeoff') {const t = e.take;R.takeMsg = t.perfect ? 'Perfect take-off!' : t.label === 'early' ? `Early take-off (${Math.abs(t.dt).toFixed(2)} s)` : `Late take-off (${t.dt.toFixed(2)} s)`;R.takeT = 2;audio.sfx('throw');}
        else if (e.type === 'edge') {R.takeMsg = 'No jump: you slid off the table';R.takeT = 2;}
        else if (e.type === 'land') {
          R.landT = J.t;R.result = e.result;audio.sfx('skiLand', {gain: clamp(.6 + e.result.vn / 10, .6, 1.4)});
          const r = e.result;audio.sfx('crowd', {gain: r.fall ? .35 : clamp((r.dist - 70) / 60, .2, 1.2)});
          R.takeMsg = r.fall ? `Fall (${r.why}) at ${r.dist.toFixed(1)} m` : `${r.dist.toFixed(1)} m · ${r.kind === 'telemark' ? 'Telemark' : 'two feet'}`;R.takeT = 3;
        } else if (e.type === 'stop') finish();
      }
      if (J.phase === 'fall') R.spin += dt * Math.min(9, J.v * .45);
      R.takeT = Math.max(0, R.takeT - dt);
      const pose = jumperPose(J, R);
      R.rec.push({t: R.t, d: J.d, y: J.y, o: J.o, pose});
      // Sound: the air past your helmet, the skis on the ice and the snow.
      const air = J.phase === 'air' ? Math.hypot(J.vd, J.vy) : 0, ground = J.phase === 'inrun' || J.phase === 'landed' || J.phase === 'fall' ? J.v : 0;
      if (audio.rush) audio.rush(clamp((Math.max(air, ground) - 6) / 24, 0, 1) * (J.phase === 'air' ? 1 : .55));if (audio.skiHiss) audio.skiHiss(clamp(ground / 26, 0, 1));
      placeCamera(dt, camera, J, pose);renderHud(J, R);
      const f = feetOf(J);return {x: f.x, y: f.y, z: f.z, yaw: yawDown};
    }
    function finish() {
      const R = ride, r = R.result || {dist: 0, fall: true, why: 'no landing', kind: null, wind: 0, gate: R.J.gate};
      R.marks = SJ.judges(r);R.score = SJ.score({dist: r.dist, marks: R.marks, wind: r.wind, gate: r.gate});
      const date = new Date().toISOString(), jump = {dist: r.dist, total: R.score.total, gate: r.gate, kind: r.kind, fall: r.fall, marks: R.marks};
      const rec = record(save, jump, date);save = rec.save;R.isBest = rec.isBest;R.rank = rec.rank;
      try {if (store) store.setItem(STORE, JSON.stringify(save));} catch (e) {/* private mode */}
      for (const b of badgesFor(jump)) o.markBadge && o.markBadge(b);
      R.prize = prize({...jump});if (R.prize && o.earn) o.earn(R.prize, `Ski jump ${r.dist.toFixed(1)} m in Holmenkollbakken`);
      R.board = true;if (audio.rush) audio.rush(0);if (audio.skiHiss) audio.skiHiss(0);renderBoard();
    }
    function lobbyLeader() {
      let best = save.today && save.today.date === new Date().toISOString().slice(0, 10) ? {name: o.myName ? o.myName() : 'You', dist: save.today.best} : null;
      for (const r of o.lobby ? o.lobby() : []) {const d = r.st && +r.st.sjb;if (d > 0 && (!best || d > best.dist)) best = {name: r.name, dist: d};}
      return best && best.dist > 0 ? best : null;
    }
    function renderBoard() {
      if (!board) return;const R = ride, r = R.result || {dist: 0, fall: true}, S = R.score, m = R.marks.slice(), sorted = m.slice().sort((a, b) => a - b);
      const lo = m.indexOf(sorted[0]), hi = m.lastIndexOf(sorted[4]);
      const marks = m.map((v, i) => `<span style="display:inline-block;width:46px;${i === lo || i === hi ? 'text-decoration:line-through;opacity:.55' : ''}">${v.toFixed(1)}</span>`).join('');
      const top = save.top.map((e, i) => `<tr style="${i + 1 === R.rank ? 'color:#ffd54f' : ''}"><td>${i + 1}.</td><td>${e.dist.toFixed(1)} m${e.fall ? ' (fall)' : e.tele ? '' : ' (two feet)'}</td><td>${e.total.toFixed(1)} p</td><td>gate ${e.gate}</td></tr>`).join('');
      const lead = lobbyLeader();
      board.innerHTML = `<div style="font-size:13px;opacity:.8">HOLMENKOLLBAKKEN · HS ${H.HS} · K ${H.K}</div>
        <div style="font-size:34px;font-weight:800;margin:2px 0">${r.dist.toFixed(1)} m ${r.fall ? '<span style="color:#ef5350;font-size:20px">fall</span>' : ''} ${R.isBest ? '<span style="color:#ffd54f;font-size:18px">personal best!</span>' : ''}</div>
        <div>${r.take ? (r.take.perfect ? 'Perfect take-off' : `Take-off ${r.take.label} (${fmt(r.take.dt, 2)} s)`) + ` · ${(r.speed * 3.6).toFixed(1)} km/h` : 'No take-off'} · gate ${r.gate} · wind ${windText(r.wind || 0)}${r.kind ? ` · ${r.kind === 'telemark' ? 'Telemark' : 'two-foot'} landing` : ''}</div>
        <table style="width:100%;margin:8px 0;border-collapse:collapse"><tr><td>Distance points</td><td style="text-align:right">${S.distance.toFixed(1)}</td></tr>
        <tr><td>Judges ${marks}</td><td style="text-align:right">${S.style.toFixed(1)}</td></tr>
        <tr><td>Wind</td><td style="text-align:right">${fmt(S.wind)}</td></tr><tr><td>Gate (${r.gate} against ${I.refGate})</td><td style="text-align:right">${fmt(S.gate)}</td></tr>
        <tr style="font-size:20px;font-weight:800;border-top:1px solid #456"><td>Total</td><td style="text-align:right">${S.total.toFixed(1)}</td></tr></table>
        <div style="display:flex;gap:18px"><div style="flex:1"><b>Your top 10</b><table style="width:100%;font-size:13px">${top}</table></div>
        <div style="flex:1;font-size:14px"><b>Best</b>: ${save.best ? save.best.dist.toFixed(1) + ' m' : '–'} · ${save.jumps} ${save.jumps === 1 ? 'jump' : 'jumps'}<br>${lead ? `<b>Longest today in this lobby</b>: <span data-raw>${esc(lead.name)}</span>, ${lead.dist.toFixed(1)} m<br>` : ''}${R.prize ? `Prize money: ${R.prize} kr<br>` : ''}Hill record: 144.0 m (Robert Johansson, 2019)</div></div>
        <div style="margin-top:10px;text-align:center">✕ Jump again · △ Replay from the judges' tower · ○ Done · R3 camera</div>`;
      board.hidden = false;if (hud) hud.hidden = true;
    }
    function boardTick(dt, input, camera) {
      const R = ride, J = R.J, p = input.pressed;
      placeCamera(dt, camera, J, jumperPose(J, R), true);
      const f = feetOf(J);
      if (p.has('cross')) {startJump();return {x: f.x, y: f.y, z: f.z, yaw: yawDown, jumped: true};}
      if (p.has('triangle')) {R.replay = {t: 0, i: 0};board.hidden = true;camInit = false;return {x: f.x, y: f.y, z: f.z, yaw: yawDown};}
      if (p.has('circle')) {end();o.notice && o.notice(Way.again(J.d), 8);const y = F.Y0 + H.groundY(Math.min(J.d, H.dEnd - 6)) + .05;return {done: true, at: {x: f.x, y, z: f.z, yaw: yawDown}};}
      return {x: f.x, y: f.y, z: f.z, yaw: yawDown};
    }
    // The replay: the whole jump again, seen from the judges' tower (zooming with the distance), slowing down for the landing.
    function replayTick(dt, input, camera) {
      const R = ride, rp = R.replay, rec = R.rec, J = R.J;
      const landing = R.landT ? Math.abs(rec[Math.min(rec.length - 1, rp.i)].t - (R.landT - (J.t - R.t))) < .6 : false;
      rp.t += dt * (landing ? .35 : 1);while (rp.i < rec.length - 1 && rec[rp.i + 1].t <= rp.t) rp.i++;
      const fr = rec[rp.i], done = rp.i >= rec.length - 1 || input.pressed.has('triangle') || input.pressed.has('circle') || input.pressed.has('cross');
      const fake = {d: fr.d, y: fr.y, o: fr.o};poseSkier(fake, fr.pose, true);
      const j = M.spots.judges, eye = toW(j.d, j.y, j.o), at = feetOf(fake);
      camera.position.set(eye.x, eye.y, eye.z);camera.lookAt(at.x, at.y + 1, at.z);
      const dist = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z), fov = clamp(2 * Math.atan(9 / dist) / RAD, 6, 60);if (Math.abs(camera.fov - fov) > .1) {camera.fov = fov;camera.updateProjectionMatrix();}
      if (hud) {hud.hidden = false;hud.innerHTML = `Replay · judges' tower${landing ? ' · slow motion' : ''} · △ stop`;}
      if (done) {R.replay = null;if (hud) hud.hidden = true;if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}renderBoard();}
      const f = feetOf(J);return {x: f.x, y: f.y, z: f.z, yaw: yawDown};
    }
    function renderHud(J, R) {
      if (!hud) return;hud.hidden = false;
      const w = J.wind || {head: 0}, ph = J.phase, msg = R.takeT > 0 ? `<div style="font-size:22px;color:${/Perfect/.test(R.takeMsg) ? '#69f0ae' : /Fall|No jump/.test(R.takeMsg) ? '#ef5350' : '#ffd54f'}">${R.takeMsg}</div>` : '';
      let line = '', help = '';
      if (ph === 'bar') {line = `Gate ${J.gate} of ${I.gates} · wind ${windText(w.head)} · HS ${H.HS} · K ${H.K}`;help = '✕ push off · L1 / R1 gate · ○ leave the bar · R3 camera';}
      else if (ph === 'inrun') {
        const left = J.sb, tt = left / Math.max(1, J.v), bar = clamp(1 - tt / 2, 0, 1);
        line = `${(J.v * 3.6).toFixed(1)} km/h · ${tt < 3 ? `edge in ${tt.toFixed(1)} s` : `${Math.round(left)} m to the edge`}`;
        help = 'left stick ↓ crouch (faster) · ←→ balance · ✕ at the edge: jump!';
        line += `<div style="margin:5px auto 0;width:260px;height:9px;border-radius:5px;background:#2a3b52;position:relative"><div style="position:absolute;left:0;top:0;bottom:0;width:${(bar * 100).toFixed(0)}%;background:${tt < .18 ? '#69f0ae' : '#4f8fe0'};border-radius:5px"></div></div>`;
        // the balance: the marker drifts; keep it in the middle with the left stick
        const bal = clamp(J.balance, -1, 1), off = Math.abs(bal) > .5;
        line += `<div style="margin:5px auto 0;width:160px;height:7px;border-radius:4px;background:#2a3b52;position:relative"><div style="position:absolute;left:47%;width:6%;top:0;bottom:0;background:#56677d"></div><div style="position:absolute;left:calc(${(50 + bal * 50).toFixed(0)}% - 5px);width:10px;top:-2px;bottom:-2px;border-radius:3px;background:${off ? '#ffd54f' : '#fff'}"></div></div>`;
      } else if (ph === 'air') {
        const dist = H.arcAt(J.d), h = J.y - H.groundY(J.d);
        line = `${dist.toFixed(0)} m · ${h.toFixed(1)} m over the snow · V ${Math.round(J.vee)}° · ${(Math.hypot(J.vd, J.vy) * 3.6).toFixed(0)} km/h${Math.abs(J.alpha - 34) > 14 ? (J.alpha > 34 ? ' · <span style="color:#ffd54f">sitting back: lean forward</span>' : ' · <span style="color:#ffd54f">diving: lean back</span>') : ''}`;
        help = J.prep ? `${J.prep.kind === 'two' ? 'Two feet' : 'Telemark'}: ready to land` : 'left stick ↑↓ lean · ←→ roll · hold R2 (or right stick ↑) the V · ✕ Telemark / □ two feet just before the snow';
      } else {
        line = R.result ? `${R.result.dist.toFixed(1)} m · ${(J.v * 3.6).toFixed(0)} km/h` : `${(J.v * 3.6).toFixed(0)} km/h`;help = 'L2 / ○ brake';
      }
      hud.innerHTML = `${msg}<div>${line}</div><div style="font-size:13px;opacity:.85;margin-top:3px">${help}</div>`;
    }

    // ---------------- Cameras ----------------
    function placeCamera(dt, camera, J, pose, idle) {
      let mode = cam;if (mode === 0 && (J.phase === 'fall' || idle)) mode = 1;// tumbling or standing at the board: from outside
      const f = feetOf(J), up = bodyUp(pose.lean), L = Math.hypot(fw.x, fw.z), fx = fw.x / L, fz = fw.z / L;
      // the way the jumper moves (3D, in the jump's plane)
      let dirD = 1, dirY = 0;
      if (J.phase === 'bar' || J.phase === 'inrun') {const a = I.at(Math.max(0, J.sb)).a;dirD = Math.cos(a);dirY = -Math.sin(a);}
      else if (J.phase === 'air') {const v = Math.hypot(J.vd, J.vy) || 1;dirD = J.vd / v;dirY = J.vy / v;}
      else {const s = H.slope(J.d);dirD = Math.cos(s);dirY = -Math.sin(s);}
      if (camera.fov !== 70 && mode !== 2) {camera.fov = 70;camera.updateProjectionMatrix();}
      if (mode === 0) {
        poseOwnBody(false);
        const hEye = pose.phase === 'bar' ? 1.12 : pose.phase === 'tuck' ? 1.62 - .62 * pose.crouch : pose.phase === 'fly' ? 1.62 : 1.45;
        camera.position.set(f.x + up.x * hEye, f.y + up.y * hEye, f.z + up.z * hEye);
        const pitch = J.phase === 'air' ? Math.atan2(dirY, dirD) * .75 - .12 : Math.atan2(dirY, dirD) - .12;
        camera.rotation.order = 'YXZ';camera.rotation.set(clamp(pitch + lookPitch, -1.45, 1.2), yawDown + lookYaw, -(pose.roll || 0) * RAD * .5);
        camInit = false;return;
      }
      poseOwnBody(true);
      if (mode === 1) {
        const back = J.phase === 'air' ? 9 : 6.5, upH = J.phase === 'air' ? 3.2 : 2.4;
        const want = tmp.set(f.x - fx * dirD * back, f.y - dirY * back + upH, f.z - fz * dirD * back);
        // over the deck and the snow
        const q = F.J(want.x, want.z), floor = F.Y0 + (q.d < 0 ? Math.max(M.deckY(Math.max(M.HOUSE.d0, q.d)), H.groundY(0)) : H.groundY(q.d)) + 1.2;want.y = Math.max(want.y, floor);
        if (!camInit) {camPos.copy(want);camInit = true;} else camPos.lerp(want, 1 - Math.exp(-dt * 7));
        camera.position.copy(camPos);camera.lookAt(f.x + fx * dirD * 4, f.y + 1 + dirY * 4, f.z + fz * dirD * 4);return;
      }
      // TV: the camera along the hill nearest ahead of the jumper, zooming
      const tv = M.spots.tvCams.reduce((b, c) => {const s = Math.abs(c.d - J.d - 12);return !b || s < b.s ? {c, s} : b;}, null).c, e = toW(tv.d, tv.y, tv.o);
      const g = F.Y0 + (tv.d < 0 ? M.deckY(tv.d) : H.groundY(tv.d));e.y = Math.max(e.y, g + 2);
      camera.position.set(e.x, e.y, e.z);camLook.set(f.x, f.y + 1, f.z);camera.lookAt(camLook);
      const dist = camera.position.distanceTo(camLook), fov = clamp(2 * Math.atan(7 / dist) / RAD, 8, 60);if (Math.abs(camera.fov - fov) > .1) {camera.fov = fov;camera.updateProjectionMatrix();}
    }

    // ---------------- Your own figure (seen from outside, and your skis in first person) ----------------
    let ownVisible = false, lastPose = null;
    function poseSkier(J, pose, show) {
      if (!ownAvRef) return;if (!ownSkier) ownSkier = kit.skier(ownAvRef, {suit: 0x1565c0, helmet: 0xf5f5f5, ski: 0});
      const g = ownAvRef.group, f = feetOf(J);g.visible = true;g.position.set(f.x, f.y, f.z);g.rotation.set(0, yawDown, 0);
      ownSkier.pose(pose);ownSkier.body(show !== false);lastPose = pose;
    }
    function poseOwnBody(show) {ownVisible = show;}
    // game-main calls this after the frame's move (thirdPersonTick): av = your avatar (made there).
    function poseOwn(av) {
      if (!ride || ride.kind !== 'jump') {if (ownSkier) {ownSkier.dispose();ownSkier = null;}if (av) av.group.visible = false;return false;}
      if (ownAvRef !== av) {if (ownSkier) ownSkier.dispose();ownSkier = null;ownAvRef = av;}
      if (ride.replay) {if (ownSkier) ownSkier.body(true);return true;}// posed by the replay
      poseSkier(ride.J, jumperPose(ride.J, ride), ownVisible);
      return true;
    }
    function end() {
      if (ride && ride.kind === 'jump') hinted.hill = hinted.stands = hinted.foot = hinted.inrun = Date.now() + 600000;// (you have found the way: no hint for a while)
      if (ownSkier) {ownSkier.dispose();ownSkier = null;}if (ownAvRef) ownAvRef.group.visible = false;
      ride = null;M.gateBar(gate);if (hud) hud.hidden = true;if (board) board.hidden = true;if (audio.rush) audio.rush(0);if (audio.skiHiss) audio.skiHiss(0);
    }
    // ---------------- game-main's hooks ----------------
    function rideTick(dt, input, camera) {
      if (!ride) return {done: true, at: null};
      if (ride.kind === 'view') {// a fixed camera for the tests' pictures (test.view)
        const v = ride.v, e = toW(v.d, v.y, v.o), a = toW(v.ld, v.ly, v.lo);camera.position.set(e.x, e.y, e.z);camera.lookAt(a.x, a.y, a.z);
        if (camera.fov !== (v.fov || 70)) {camera.fov = v.fov || 70;camera.updateProjectionMatrix();}
        if (input.pressed.has('circle')) {ride = null;return {done: true, at: {x: e.x, z: e.z, y: undefined, yaw: yawDown}};}
        return {x: e.x, y: e.y - 1.6, z: e.z, yaw: yawDown};
      }
      if (ride.kind === 'menu') return menuTick(input);
      if (ride.kind === 'go') {const words = ride.words;ride = null;audio.sfx('ding');lastPlace = 'house';hinted.house = Date.now();o.notice && o.notice(words, 6);return {done: true, at: atBar()};}
      return ride.kind === 'lift' ? liftTick(dt, input, camera) : jumpTick(dt, input, camera);
    }
    function netState() {
      const out = {};const today = save.today && save.today.date === new Date().toISOString().slice(0, 10) ? save.today.best : 0;if (today > 0) out.sjb = today;
      if (ride && ride.kind === 'jump' && !ride.replay) {const J = ride.J, pz = jumperPose(J, ride), f = feetOf(J), r = v => Math.round(v * 100) / 100;
        out.ski = W.SkiKit.netState({kind: 1, phase: pz.phase, lean: pz.lean, vee: pz.vee, roll: pz.roll, crouch: pz.crouch, skiPitch: pz.skiPitch, tele: pz.tele});out.p = [r(f.x), r(f.y), r(f.z)];out.y = r(yawDown);out.st = 'stand';}
      if (ride && ride.kind === 'lift') {const p = toW(M.CABIN.d, M.cabin.position.y, M.CABIN.o), r = v => Math.round(v * 100) / 100;out.p = [r(p.x), r(p.y), r(p.z)];out.st = 'stand';}
      return out;
    }
    function update(camera, dt, light) {
      const night = light && light.state ? light.state.lights || 0 : 0, snow = light ? light.snow || 0 : 0;
      M.update(camera, dt, {snow, night});
      // the first notice of a visit (issue #329): once, when you come within Way.NEAR m of the tower on foot or in a vehicle
      if (!told && !ride) {const q = F.J(camera.position.x, camera.position.z);if (Math.hypot(q.d - M.spots.door.d, q.o - M.spots.door.o) < Way.NEAR) {told = true;o.notice && o.notice(Way.FIRST, 9);}}
    }
    let told = false, legend = false;
    M.gateBar(gate);// the chosen start bar glows yellow all the time: it marks where the jump starts
    // The map: the marker stands at the museum door (the model's poi); the legend gets a line the first time the map asks.
    function poi() {
      if (!legend && doc) {const box = doc.querySelector('.map-legend');if (box && !box.querySelector('.skijump-legend')) {const sp = doc.createElement('span');sp.className = 'skijump-legend';sp.innerHTML = '<i class="lg" style="background:#1565c0"></i>Ski jumping (⛷ Holmenkollen): walk into the ski museum at the foot of the tower and take the lift to the start bar';box.insertBefore(sp, box.querySelector('small'));}legend = true;}
      return M.poi;
    }
    return {group: M.group, far: M.far, obstacles: M.obstacles, floors: M.floors, get poi() {return poi();}, update, solids: M.solids, prompt, ride: rideTick, poseOwn, netState,
      poseRemote: (av, st, g, dt, key) => kit.poseRemote(av, st, g, dt, key), drop: key => kit.drop(key), end,
      get active() {return !!ride;}, get riding() {return ride ? ride.kind : null;}, get phase() {return ride && ride.J ? ride.J.phase : null;}, hill: H, model: M, get save() {return save;},
      atTop: (x, z) => {const q = F.J(x, z);return q.d > M.PLATFORM.d0 && q.d < M.PLATFORM.d1 && q.o > M.PLATFORM.o0 && q.o < M.PLATFORM.o1;},
      stats: () => ({...M.stats(), gate, cam}), test: {get ride() {return ride;}, startJump, startLift, openLift, placeOf: (x, z, feet) => Way.placeOf(F.J(x, z), feet - F.Y0, G), view(v) {ride = {kind: 'view', v};o.onStart && o.onStart();}, toW, setGate(g) {gate = clamp(g, 1, I.gates);}, setCam(c) {cam = c;}}};
  }
  return {create, readSave, record, badgesFor, prize, STORE};
});

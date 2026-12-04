/* The gyms (issue #260, idea 45: "a gym with strength and stamina that change how you run and climb").
 * Real gyms from the map data (places-data.js, kind 'gym'; game-places.js lays out the treadmills, rowing machines and squat
 * racks in extras.machines). A day pass at the reception (□, 129 kr, every gym the whole day), then □ at a machine starts a
 * short skill game; a good session grows strength or stamina a little (fitness.js: slow growth, a daily limit, falls back a
 * little without training). The effects (fitness.js effects()) are used by game-main: the run, the climbing walls, a box.
 *
 * Pure (Node-tested in tests/fitness.test.cjs): TreadGame, SquatGame, RowGame: tick(dt, input) -> done; score 0..1.
 *   Treadmill (stamina, 30 s): L2 and R2 in turn, one press a step: keep your pace in the green band (it rises).
 *   Squats (strength, 8 reps): hold R2 to go down, let go in the green (deep enough, not too deep).
 *   Rowing (both, 15 strokes): press R2 when the marker is in the green (the catch); the green gets smaller.
 * Browser: create({T, scene, root, audio, hooks}) -> {placePrompt(player, place, {a, b}), update(dt, input, camera) (player.mode
 *   'gym'), poseOwn(av), poseRemote(av, st, g, dt), tick(dt), netState(), fx (the effects now), state, close(), reload(), test}.
 *   hooks: pay(v), money(), kr(v), notice(t, s), player, places(), onFit(fx).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameGym = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[ch]);
  const FIT = () => (typeof window !== 'undefined' ? window : globalThis).GameFitness;

  // ---------- The skill games (pure) ----------
  // Treadmill: each press of the other trigger is a step; the pace is steps a second (averaged over about a second).
  class TreadGame {
    constructor(dur = 30) {this.kind = 'tread';this.dur = dur;this.t = 0;this.rate = 0;this.last = null;this.good = 0;this.done = false;}
    band() {const lo = 2.4 + 1.5 * clamp(this.t / this.dur, 0, 1);return [lo, lo + 1.4];}
    get speed() {return clamp(this.rate * 1.2, 0, 6.5);}// the belt (m/s) for the figure
    get score() {return clamp(this.good / this.dur, 0, 1);}
    tick(dt, inp = {}) {
      if (this.done) return true;
      let steps = 0;for (const s of [inp.l ? 'l' : null, inp.r ? 'r' : null]) if (s && s !== this.last) {this.last = s;steps++;}
      this.rate = this.rate * Math.exp(-dt / .9) + steps / .9;
      const [lo, hi] = this.band();if (this.rate >= lo && this.rate <= hi) this.good += dt;
      this.t += dt;if (this.t >= this.dur) this.done = true;
      return this.done;
    }
    get meter() {const [lo, hi] = this.band(), M = 7;return {mark: clamp(this.rate / M, 0, 1), zone: [lo / M, hi / M], text: `${this.rate.toFixed(1)} steps a second`, left: `${Math.max(0, Math.ceil(this.dur - this.t))} s left`};}
  }
  // Squats: hold to go down (the depth grows), let go in the green: up again, the next rep.
  class SquatGame {
    constructor(reps = 8) {this.kind = 'squat';this.reps = reps;this.rep = 0;this.depth = 0;this.down = false;this.scores = [];this.done = false;this.flash = '';this.wait = 0;}
    zone() {return [.74, .74 + .2 - .07 * this.rep / this.reps];}
    get score() {return this.scores.length ? this.scores.reduce((a, b) => a + b, 0) / this.reps : 0;}
    tick(dt, inp = {}) {
      if (this.done) return true;
      if (this.wait > 0) {this.wait -= dt;this.depth = Math.max(0, this.depth - dt * 1.6);if (this.wait <= 0 && this.rep >= this.reps) this.done = true;return this.done;}
      const hold = !!inp.hold;
      if (hold) {this.down = true;this.depth += dt * (.55 + .35 * this.depth);}
      const [g0, g1] = this.zone();
      const end = s => {this.scores.push(s);this.rep++;this.down = false;this.wait = .9;this.flash = s > .8 ? 'Good rep!' : s > .4 ? 'OK' : 'Not counted';};
      if (this.down && this.depth > 1.12) end(.15);// too deep: you lose the balance
      else if (this.down && !hold) {const d = this.depth;end(d >= g0 && d <= g1 ? 1 - Math.abs(d - (g0 + g1) / 2) / (g1 - g0) * .4 : d < g0 ? .35 * d / g0 : .3);}
      return this.done;
    }
    get meter() {const [g0, g1] = this.zone();return {mark: clamp(this.depth / 1.15, 0, 1), zone: [g0 / 1.15, g1 / 1.15], text: this.flash || 'Hold R2 to go down, let go in the green', left: `Rep ${Math.min(this.rep + 1, this.reps)} of ${this.reps}`};}
    get k() {return clamp(this.depth, 0, 1.1);}
  }
  // Rowing: after each stroke the marker sweeps on to the catch; press in the green.
  class RowGame {
    constructor(strokes = 15) {this.kind = 'row';this.strokes = strokes;this.n = 0;this.m = 0;this.drive = 0;this.scores = [];this.done = false;this.flash = '';}
    zone() {const w = .2 - .1 * this.n / this.strokes;return [.92 - w, .92];}
    get score() {return this.scores.length ? this.scores.reduce((a, b) => a + b, 0) / this.strokes : 0;}
    // c: the stroke for the figure (0 the catch, 1 the finish)
    get c() {return this.drive > 0 ? 1 - this.drive / .7 : clamp(1 - this.m, 0, 1);}
    tick(dt, inp = {}) {
      if (this.done) return true;
      if (this.drive > 0) {this.drive = Math.max(0, this.drive - dt);if (!this.drive && this.n >= this.strokes) this.done = true;return this.done;}
      this.m += dt / 1.35;
      const [g0, g1] = this.zone(), stroke = s => {this.scores.push(s);this.n++;this.m = 0;this.drive = .7;this.flash = s > .8 ? 'Strong stroke!' : s > .3 ? 'OK' : 'Missed the catch';};
      if (inp.press) stroke(this.m >= g0 && this.m <= g1 ? 1 : this.m > g1 ? .45 : .35 * this.m / g0);
      else if (this.m >= 1.08) stroke(0);
      return this.done;
    }
    get meter() {const [g0, g1] = this.zone();return {mark: clamp(this.m / 1.08, 0, 1), zone: [g0 / 1.08, g1 / 1.08], text: this.flash || 'Press R2 in the green', left: `Stroke ${Math.min(this.n + 1, this.strokes)} of ${this.strokes}`};}
  }
  const GAMES = {tread: () => new TreadGame(), squat: () => new SquatGame(), row: () => new RowGame()};
  const KINDS = ['tread', 'squat', 'row'];

  // ---------- Poses (your figure and other players' figures on the machines) ----------
  // k: tread = the belt speed (m/s), squat = the depth 0..1, row = the stroke 0 (catch) .. 1 (finish).
  function applyPose(av, kind, k, dt) {
    const J = av.joints;
    if (kind === 'tread') {av.pose({stance: 'stand', speed: k, dt});return;}
    if (kind === 'squat') {
      av.pose({stance: 'stand', speed: 0, dt});const a = 1.4 * k, b = 2.15 * k;
      for (const leg of [J.legs.L, J.legs.R]) {leg.hip.rotation.x = a;leg.kn.rotation.x = -b;}
      J.hips.position.y = .95 - .43 * (2 - Math.cos(a) - Math.cos(a - b));J.torso.rotation.x = -.6 * k;J.neck.rotation.x = .5 * k;
      for (const [s, arm] of [[1, J.L], [-1, J.R]]) {arm.sh.rotation.set(1.5 + .35 * k, 0, -s * .12);arm.el.rotation.x = 2.2;}// a front squat: the bar on the front of the shoulders
      return;
    }
    if (kind === 'row') {
      av.pose({stance: 'sit', dt});const legK = clamp(k / .6, 0, 1), armK = clamp((k - .55) / .45, 0, 1);
      for (const leg of [J.legs.L, J.legs.R]) {leg.hip.rotation.x = 2.25 - .75 * legK;leg.kn.rotation.x = -2.3 + 2.2 * legK;}
      J.hips.position.z = .55 * (1 - legK) * -1;// the seat slides to the flywheel at the catch (the figure faces -z)
      J.torso.rotation.x = -.42 + .75 * clamp(k / .85, 0, 1);
      for (const [s, arm] of [[1, J.L], [-1, J.R]]) {arm.sh.rotation.set(1.45 - 1.65 * armK, 0, -s * .1 * (1 - armK) + s * .25 * armK);arm.el.rotation.x = .1 + 1.95 * armK;}
    }
  }

  // ---------- In the game ----------
  function create({T, scene, root, audio, store = localStorage, hooks = {}}) {
    const F = FIT();
    const sfx = (n, g) => {if (audio && audio.sfx) audio.sfx(n, g ? {gain: g} : undefined);};
    const KR = v => hooks.kr ? hooks.kr(v) : `${Math.round(v)} kr`;
    const say = (t, s = 4) => {if (hooks.notice) hooks.notice(t, s);};
    let state = F.newState(), fx = F.effects(state);
    const read = () => {let t = null;try {t = store.getItem(F.KEY);} catch {}state = F.load(t);fx = F.effects(state);if (hooks.onFit) hooks.onFit(fx);};
    const write = () => {try {store.setItem(F.KEY, F.save(state));} catch {}};
    read();

    // The panel: the machine, a meter with its green zone, the count, what to press.
    const panel = document.createElement('div');panel.id = 'gymPanel';panel.hidden = true;root.append(panel);
    panel.innerHTML = '<b></b><p class="what"></p><div class="meter"><i class="zone"></i><i class="mark"></i></div><p class="info"><span></span><span></span></p><small class="help"></small>';
    const $ = q => panel.querySelector(q), el = {title: $('b'), what: $('.what'), zone: $('.zone'), mark: $('.mark'), info: $('.info span:first-child'), left: $('.info span:last-child'), help: $('.help'), meter: $('.meter')};
    const ui = {on: false, place: null, m: null, game: null, phase: 'intro', pos: null, yaw: 0, camYaw: 0, result: null, last: {}, k: 0};
    const HELP = {tread: 'L2 and R2 in turn: one press a step · keep the pace in the green · 30 seconds', squat: 'Hold R2 to go down · let go in the green: deep enough, not too deep · 8 reps',
      row: 'Press R2 when the marker is in the green (the catch) · 15 strokes, the green gets smaller'};
    const NAME = {tread: 'Treadmill', squat: 'Squat rack', row: 'Rowing machine'};
    const show = (html, k) => {if (ui.last[k] !== html) {ui.last[k] = html;el[k].innerHTML = html;}};

    // The bars on the racks and the seats of the rowing machines: made while you are in a gym, gone when you leave.
    const props = {place: null, group: null, bars: [], seats: [], geo: null};
    function buildProps(p) {
      dropProps();const g = new T.Group(), mats = {steel: new T.MeshStandardMaterial({color: 0xb8bcc2, metalness: .7, roughness: .35}), black: new T.MeshStandardMaterial({color: 0x1b1b1d, roughness: .7})};
      const bar = new T.CylinderGeometry(.014, .014, 1.9, 8).rotateZ(PI / 2), plate = new T.CylinderGeometry(.2, .2, .05, 18).rotateZ(PI / 2), seat = new T.BoxGeometry(.3, .07, .34);
      props.geo = [bar, plate, seat];props.mats = mats;
      const ua = p.F.dir(1, 0), yaw = Math.atan2(-ua[2], ua[0]);
      for (const m of p.lay.extras.machines || []) {
        if (m.k === 'squat') {
          const o = new T.Group();o.add(new T.Mesh(bar, mats.steel));for (const e of [-1, 1]) {const pl = new T.Mesh(plate, mats.black);pl.position.x = e * .74;o.add(pl);}
          const [x, y, z] = p.F.W3(m.a, m.b + .29, m.bar || 1.42);o.position.set(x, y, z);o.rotation.y = yaw;o.userData.home = o.position.clone();g.add(o);props.bars.push({m, o});
        } else if (m.k === 'row') {
          const o = new T.Mesh(seat, mats.black), [x, y, z] = p.F.W3(m.a, m.b, .25);o.position.set(x, y, z);o.rotation.y = yaw;o.userData.home = o.position.clone();g.add(o);props.seats.push({m, o});
        }
      }
      scene.add(g);props.group = g;props.place = p;
    }
    function dropProps() {
      if (!props.group) return;scene.remove(props.group);for (const g of props.geo) g.dispose();for (const k in props.mats) props.mats[k].dispose();
      props.group = null;props.place = null;props.bars = [];props.seats = [];props.geo = null;props.mats = null;
    }
    function tick() {
      const list = hooks.places ? hooks.places() : [];let inGym = null;
      if (!props.place || !props.place.inside) {for (const p of list) if (p.kind === 'gym' && p.inside) {inGym = p;break;}} else inGym = props.place;
      if (inGym && props.place !== inGym) buildProps(inGym);
      else if (!inGym && props.place && !ui.on) dropProps();
    }

    // ---------- Starting, the game, the end ----------
    function machinePos(p, m) {
      const fd = [Math.sin(m.face), Math.cos(m.face)], d = p.F.dir(fd[0], fd[1]);
      const [a, b, y] = m.k === 'tread' ? [m.a, m.b + .15, .2] : m.k === 'squat' ? [m.a, m.b + .29, .03] : [m.a, m.b, .34];
      const [x, wy, z] = p.F.W3(a, b, y);return {x, y: wy, z, yaw: Math.atan2(-d[0], -d[2]), d};
    }
    function open(p, m) {
      const player = hooks.player;if (!player) return;
      if (ui.on) close();
      Object.assign(ui, {on: true, place: p, m, game: null, phase: 'intro', pos: machinePos(p, m), camYaw: 0, result: null, k: m.k === 'squat' ? 0 : m.k === 'row' ? .3 : 0});
      ui.back = {x: player.x, z: player.z, feet: player.feet, yaw: player.yaw};player.mode = 'gym';panel.hidden = false;ui.last = {};
      if (!props.place) buildProps(p);
      render();
    }
    function close() {
      if (!ui.on) return;
      const player = hooks.player;ui.on = false;panel.hidden = true;
      for (const b of props.bars) b.o.position.copy(b.o.userData.home);for (const s of props.seats) s.o.position.copy(s.o.userData.home);
      if (player && player.mode === 'gym') {player.mode = 'foot';if (ui.back) {player.yaw = ui.back.yaw;player.lookPitch = 0;}}
      ui.place = null;ui.m = null;ui.game = null;
    }
    function begin() {ui.game = GAMES[ui.m.k]();ui.phase = 'play';sfx('click', .5);render();}
    function finish() {
      const g = ui.game, sc = g.score, gain = F.train(state, ui.m.k, sc, Date.now());write();fx = F.effects(state);if (hooks.onFit) hooks.onFit(fx);
      ui.phase = 'done';ui.result = {sc, gain};sfx(sc > .6 ? 'ding' : 'click', .6);
      if (ui.place) ui.place.say(sc > .8 ? 'Sterkt!' : sc > .5 ? 'Bra jobba!' : 'Det kommer seg!');
      render();
    }
    const pct = v => `${Math.round(v * 100)} %`, plus = v => v > 0 ? `+${(v * 100).toFixed(1)}` : '+0';
    function render() {
      if (!ui.on) return;const m = ui.m, g = ui.game;
      show(`🏋 ${NAME[m.k]} <em>${esc(ui.place ? ui.place.name : '')}</em>`, 'title');
      if (ui.phase === 'intro') {
        const cap = state.day === F.dayOf(Date.now()) && (F.MACHINES[m.k].str ? state.today.str >= F.CAP - 1e-6 : true) && (F.MACHINES[m.k].sta ? state.today.sta >= F.CAP - 1e-6 : true);
        show(`Trains your <b>${F.MACHINES[m.k].what}</b> · now: strength ${F.show(state.str)}, stamina ${F.show(state.sta)}${cap ? '<br><small>You have trained enough today: it grows again tomorrow.</small>' : ''}`, 'what');
        show(HELP[m.k], 'info');show('', 'left');show('✕ start · ○ leave the machine', 'help');el.meter.style.visibility = 'hidden';
      } else if (ui.phase === 'play') {
        const mt = g.meter;el.meter.style.visibility = 'visible';
        el.zone.style.left = pct(mt.zone[0]);el.zone.style.width = pct(mt.zone[1] - mt.zone[0]);el.mark.style.left = pct(mt.mark);
        show(HELP[m.k], 'what');show(mt.text, 'info');show(mt.left, 'left');show('○ stop', 'help');
      } else {
        const r = ui.result;el.meter.style.visibility = 'hidden';
        show(`Score <b>${Math.round(r.sc * 100)}</b> of 100 · strength ${F.show(state.str)} (${plus(r.gain.str)}) · stamina ${F.show(state.sta)} (${plus(r.gain.sta)})`, 'what');
        show(r.gain.str + r.gain.sta > 0 ? 'It grows slowly, a little every time; without training it falls back a little after a few days.' : 'No more growth today – come back tomorrow.', 'info');show('', 'left');
        show('✕ again · ○ leave the machine', 'help');
      }
    }
    function update(dt, input, camera) {
      if (!ui.on) return;
      const p = input.pressed;
      if (ui.phase === 'play') {
        const g = ui.game, r2 = input.r2 > .55 || input.mouse.left, l2 = input.l2 > .55 || input.mouse.right;
        const inp = {l: l2 && !ui.l2, r: r2 && !ui.r2, hold: r2, press: r2 && !ui.r2};ui.l2 = l2;ui.r2 = r2;
        const before = g.kind === 'squat' ? g.rep : g.kind === 'row' ? g.n : 0;
        if (g.tick(dt, inp)) finish();else render();
        if (g.kind === 'tread' && (inp.l || inp.r)) sfx('click', .12);
        if ((g.kind === 'squat' && g.rep !== before) || (g.kind === 'row' && g.n !== before)) sfx(g.scores[g.scores.length - 1] > .8 ? 'ding' : 'click', .35);
        if (p.has('circle')) {ui.phase = 'done';ui.result = {sc: 0, gain: {str: 0, sta: 0}};if (g.t > 8 || g.rep > 2 || g.n > 4) finish();else render();}
      } else {
        ui.l2 = input.l2 > .55;ui.r2 = input.r2 > .55;
        if (p.has('cross')) begin();
        else if (p.has('circle') || p.has('square')) {close();return;}
      }
      // The figure's numbers this frame.
      const g = ui.game, kd = ui.m.k;
      ui.k = ui.phase !== 'play' ? (kd === 'tread' ? Math.max(0, ui.k - dt * 3) : kd === 'squat' ? Math.max(0, ui.k - dt * 2) : ui.k + (.3 - ui.k) * Math.min(1, dt * 3))
        : kd === 'tread' ? g.speed : kd === 'squat' ? g.k : g.c;
      // The camera: inside the room, a few metres from the machine toward the room's middle, the right stick turns it a little.
      const pos = ui.pos, P = ui.place, C = P.F.W3((P.W || 10) / 2, (P.D || 10) / 2, 0);
      ui.camYaw = clamp(ui.camYaw - (input.look.x || 0) * dt * 1.4 - (input.mouse ? input.mouse.dx : 0) * .003, -.9, .9);
      let dx = C[0] - pos.x, dz = C[2] - pos.z;const dl = Math.hypot(dx, dz) || 1;dx /= dl;dz /= dl;
      const c = Math.cos(ui.camYaw), s = Math.sin(ui.camYaw), rx = dx * c - dz * s, rz = dx * s + dz * c, dist = clamp(dl, 2.3, 3.3);
      camera.position.set(pos.x + rx * dist, pos.y + 1.45, pos.z + rz * dist);camera.up.set(0, 1, 0);camera.lookAt(pos.x, pos.y + (kd === 'row' ? .35 : .9), pos.z);
      const player = hooks.player;player.x = pos.x;player.z = pos.z;
    }
    // Your figure on the machine (game-main's thirdPersonTick hands it over while player.mode is 'gym').
    const V = new T.Vector3(), V2 = new T.Vector3();
    function poseOwn(av, dt = 1 / 60, camera) {
      if (!ui.on || !av) return;const pos = ui.pos, kd = ui.m.k;
      av.group.visible = true;av.group.position.set(pos.x, pos.y, pos.z);av.group.rotation.set(0, pos.yaw, 0);
      applyPose(av, kd, ui.k, dt);av.group.updateMatrixWorld(true);if (av.update && camera) av.update(dt, camera, false);
      // The bar comes off the rack into your hands; the seat slides under you.
      if (kd === 'squat') {
        const b = props.bars.find(q => q.m === ui.m);
        if (b) {av.joints.L.el.localToWorld(V.set(0, -.27, 0));av.joints.R.el.localToWorld(V2.set(0, -.27, 0));b.o.position.copy(V).add(V2).multiplyScalar(.5);b.o.position.y += .03;}
      } else if (kd === 'row') {
        const s = props.seats.find(q => q.m === ui.m);if (s) {av.joints.hips.getWorldPosition(V);s.o.position.set(V.x, pos.y - .09, V.z);}
      }
    }
    // Other players on a machine: st.gm = [machine (0 treadmill, 1 squats, 2 rowing), its number ×100].
    function poseRemote(av, st, g, dt) {
      const a = st && st.gm;if (!Array.isArray(a) || !KINDS[a[0]] || !Number.isFinite(a[1])) return;
      applyPose(av, KINDS[a[0]], clamp(a[1] / 100, 0, 7), dt);
    }
    function netState() {
      if (!ui.on) return null;const r = v => Math.round(v * 100) / 100, pos = ui.pos;
      return {p: [r(pos.x), r(pos.y), r(pos.z)], y: r(pos.yaw), st: ui.m.k === 'row' ? 'sit' : 'stand', gm: [KINDS.indexOf(ui.m.k), Math.round(ui.k * 100)]};
    }

    // ---------- Prompts ----------
    function placePrompt(player, place, {a, b}) {
      if (player.mode !== 'foot' || place.kind !== 'gym') return null;
      const lay = place.lay, cu = lay.counter.customer, pass = F.hasPass(state);
      if (Math.hypot(a - cu.a, b - cu.b) < 1.3) {
        if (pass) return {text: `□ Talk to the reception · strength ${F.show(state.str)}, stamina ${F.show(state.sta)}`, act: () => place.say('Hei! Kortet ditt gjelder hele dagen.', `Your day pass is good in every gym today · strength ${F.show(state.str)} · stamina ${F.show(state.sta)} (out of 100) · they help you run longer, climb and carry a little better`)};
        return {text: `□ Buy a day pass · ${KR(F.PASS)} (every gym, the whole day)`, act: () => {
          if (!place.open()) {sfx('locked');place.say('Beklager, vi har stengt nå.', `${place.name} is closed now (${place.hoursText || ''}).`);return;}
          if (!hooks.pay || !hooks.pay(F.PASS)) {sfx('locked');say(`Not enough money: a day pass costs ${KR(F.PASS)}.`, 4);return;}
          state.pass = F.dayOf(Date.now());write();sfx('register');place.say('Velkommen! God trening.', 'Day pass bought: the treadmills, the squat racks and the rowing machines are yours today (□ at a machine).');
        }};
      }
      let best = null, bd = 1.0;
      for (const m of lay.extras.machines || []) {const ma = m.a, mb = m.k === 'tread' ? m.b + .6 : m.k === 'squat' ? m.b : m.b, d = Math.hypot(a - ma, b - mb);if (d < bd) {bd = d;best = m;}}
      if (!best) return null;
      if (!pass) return {text: `${NAME[best.k]} · buy a day pass at the reception first`, act: () => {sfx('locked');place.say('Dagskort i resepsjonen!', `Buy a day pass at the reception first (${KR(F.PASS)}).`);}};
      return {text: `□ ${NAME[best.k]} · trains your ${F.MACHINES[best.k].what}`, act: () => open(place, best)};
    }
    function reload() {read();}
    if (typeof window !== 'undefined') window.addEventListener('haarklous-progress', reload);
    return {placePrompt, update, poseOwn, poseRemote, tick, netState, close, reload, open,
      get fx() {return fx;}, get state() {return state;}, get on() {return ui.on;}, ui,
      test: {give(str, sta) {state.str = str;state.sta = sta;state.peak = {str: Math.max(state.peak.str, str), sta: Math.max(state.peak.sta, sta)};write();fx = F.effects(state);if (hooks.onFit) hooks.onFit(fx);}, pass() {state.pass = F.dayOf(Date.now());write();}, props}};
  }
  return {TreadGame, SquatGame, RowGame, applyPose, KINDS, create};
});

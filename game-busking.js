/* Busking on Karl Johan (issue #258, idea 22), built on the street musician odd job (Olaf Ryes plass, game-oddjobs-more.js):
 * the same rhythm rules (OddJobs.judge: perfect / good / miss) and the same falling-notes panel, but here you choose an
 * instrument (guitar, accordion, steel pan) and a real tune, every note sounds (street-synth.js: the game's own synth), and the
 * people walking along Karl Johans gate stop, listen and throw coins in your case when you play well.
 *   - The spot: Egertorget, where Øvre Slottsgate crosses Karl Johans gate (street-life-data.js `busk`); a chalk sign marks it.
 *     □ there: choose the instrument and the tune (the menu), then ✕ ○ □ △ in time; ○ (held 1 s) stops.
 *   - Others see you play (your figure holds the instrument, the open case in front of you with its coins) and hear each note
 *     you hit: `st.sl.b = [instrument, tune, notes hit, last note, kr in the case]`.
 *   - It is on the job boards too (OddJobs.OLD.busk: ✕ sets a waypoint to Egertorget).
 * Built near: the sign within 160 m; the passers-by only while you play (at most 5, GameAvatars), dropped when you stop.
 * GameBusking.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, test}
 *   ctx: {T, world, audio, notice, earn, markBadge, menu, avatars, player, camera, startMinigame, peers(), store, root, ownAvatar(), waypoint}
 * GameBusking.props(T) -> {guitar(), accordion(), steelpan(), case()}: the instrument meshes (shared geometries).
 */
(function (root, factory) {
  root.GameBusking = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const KEY = 'haarklous-busking-v1', BUILD = 160, FREE = 230, HEAR = 45;
  const LANE = {cross: ['✕', '#6fa8dc'], circle: ['○', '#e06666'], square: ['□', '#c27ba0'], triangle: ['△', '#6aa84f']};
  // ---------- The instruments (simple meshes, geometries shared and never disposed by a figure) ----------
  const PROPS = new WeakMap();
  function props(T) {
    if (PROPS.has(T)) return PROPS.get(T);
    const sh = g => {g.userData.shared = true;return g;}, mat = (c, r = .6, m = 0) => new T.MeshStandardMaterial({color: c, roughness: r, metalness: m});
    const M = {wood: mat(0xb06a2c, .45), dark: mat(0x2a1a10, .5), neck: mat(0x4a2c18, .6), metal: mat(0xc9ccd0, .3, .8), red: mat(0x9e1b20, .5), key: mat(0xf2efe6, .4), bellow: mat(0x1c1c22, .7), case: mat(0x1d1612, .7), plush: mat(0x7a1020, .95), gold: mat(0xd9b04a, .3, .8)};
    const G = {
      body1: sh(new T.CylinderGeometry(.17, .17, .09, 18)), body2: sh(new T.CylinderGeometry(.13, .13, .09, 18)), hole: sh(new T.CylinderGeometry(.045, .045, .092, 14)), neck: sh(new T.BoxGeometry(.05, .42, .025)), head: sh(new T.BoxGeometry(.07, .12, .02)),
      acc: sh(new T.BoxGeometry(.36, .32, .1)), bel: sh(new T.BoxGeometry(.34, .3, .12)), keys: sh(new T.BoxGeometry(.05, .26, .03)),
      pan: sh(new T.CylinderGeometry(.3, .26, .12, 24, 1, true)), panTop: sh(new T.CircleGeometry(.3, 24)), leg: sh(new T.CylinderGeometry(.012, .012, .8, 6)),
      caseB: sh(new T.BoxGeometry(.38, .07, .95)), caseIn: sh(new T.BoxGeometry(.32, .02, .88)), lid: sh(new T.BoxGeometry(.03, .36, .95)), coin: sh(new T.CylinderGeometry(.013, .013, .004, 10))
    };
    const mk = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {const o = new T.Mesh(g, m);o.position.set(x, y, z);o.rotation.set(rx, ry, rz);o.castShadow = false;return o;};
    const P = {
      // on the chest (torso frame: front = -z), the neck toward the figure's +x shoulder
      guitar() {const g = new T.Group();g.add(mk(G.body1, M.wood, 0, -.06, 0, Math.PI / 2), mk(G.body2, M.wood, .02, .16, 0, Math.PI / 2), mk(G.hole, M.dark, .01, .05, 0, Math.PI / 2), mk(G.neck, M.neck, .02, .48, 0), mk(G.head, M.dark, .02, .73, 0));g.rotation.set(0, 0, -1.05);g.position.set(-.03, -.12, -.2);return g;},
      accordion() {const g = new T.Group();g.add(mk(G.acc, M.red, 0, 0, 0), mk(G.bel, M.bellow, 0, 0, -.1), mk(G.keys, M.key, -.19, 0, 0));g.position.set(0, -.1, -.24);return g;},
      // on the figure's group (feet frame): a pan on three legs in front
      steelpan() {const g = new T.Group();g.add(mk(G.pan, M.metal, 0, .86, 0), mk(G.panTop, M.metal, 0, .9, 0, -Math.PI / 2));for (let i = 0; i < 3; i++) {const a = i * 2.09;g.add(mk(G.leg, M.dark, Math.cos(a) * .2, .4, Math.sin(a) * .2, Math.sin(a) * .2, 0, -Math.cos(a) * .2));}g.position.set(0, 0, -.5);return g;},
      // the open case on the ground with up to 24 coins
      case() {
        const g = new T.Group();g.add(mk(G.caseB, M.case, 0, .035, 0), mk(G.caseIn, M.plush, 0, .072, 0), mk(G.lid, M.case, .25, .17, 0, 0, 0, -.35));
        const coins = new T.InstancedMesh(G.coin, M.gold, 24);coins.count = 0;const m4 = new T.Matrix4();
        for (let i = 0; i < 24; i++) {const a = i * 2.4, r = .05 + (i % 6) * .02;m4.makeTranslation(Math.cos(a) * r * .8, .085 + (i % 3) * .003, Math.sin(a) * r * 3);coins.setMatrixAt(i, m4);}
        g.add(coins);g.userData.coins = coins;return g;
      }
    };
    PROPS.set(T, P);return P;
  }
  const setCoins = (c, kr) => {const m = c && c.userData.coins;if (m) m.count = Math.min(24, Math.ceil(kr / 6));};
  // The arms for an instrument (after the figure's own pose).
  function arms(av, P) {
    const J = av.joints;if (!J || !P) return;
    const set = (arm, a) => {if (!a) return;arm.sh.rotation.set(a[0], a[1], a[2]);arm.el.rotation.set(a[3], 0, 0);};set(J.L, P.L);set(J.R, P.R);if (P.torso) J.torso.rotation.set(P.torso[0], P.torso[1], P.torso[2]);
  }
  // Put an instrument on a figure (or take it off: kind null).
  function hold(T, av, kind) {
    const J = av && av.joints;if (!J) return;const u = av.group.userData;
    if (u.buskKind === kind) return;
    if (u.buskProp) {u.buskProp.removeFromParent();u.buskProp = null;}
    u.buskKind = kind;if (!kind) return;
    const P = props(T), p = P[kind]();(kind === 'steelpan' ? av.group : J.torso).add(p);u.buskProp = p;
  }

  function create(ctx) {
    const SL = root.StreetLife, OJ = root.OddJobs, data = ctx.data;if (!SL || !data || !data.busk) return null;
    const {T, world} = ctx, geo = world.geoNear, [BX, BS, BYAW] = data.busk;
    const route = SL.Route(data.route, data.hw);
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    const store = ctx.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    let save = {v: 1, best: 0, kr: 0, n: 0};try {const o = JSON.parse(store.getItem(KEY) || 'null');if (o && o.v === 1) save = {...save, ...o};} catch {}
    const persist = () => {try {store.setItem(KEY, JSON.stringify(save));} catch {}};
    // the walking way's direction at the spot
    let dBusk = 0;{let bd = 1e9;for (let d = 0; d < route.length; d += 2) {const P = route.at(d), q = Math.hypot(P.x - BX, P.s - BS);if (q < bd) {bd = q;dBusk = d;}}}
    // ---------- On the job boards ----------
    {if (OJ && OJ.OLD && OJ.BOARDS && !OJ.OLD.busk) {
      OJ.OLD.busk = {id: 'busk', icon: '🪗', name: 'Busking on Karl Johan', where: 'Egertorget, Karl Johans gate', pay: 'what people throw in the case', hint: '✕ sets a waypoint to Egertorget; □ there starts playing.',
        text: 'The street musician job, on the busiest street in Norway: choose a guitar, an accordion or a steel pan and a tune everyone knows. Play well and the people walking by stop and throw coins in your case.',
        go: () => {if (ctx.waypoint) ctx.waypoint(BX, BS);ctx.notice('🪗 Busking: the waypoint shows Egertorget on Karl Johans gate. □ at the chalk sign starts playing.', 5);}};
      for (const b of ['olafryes', 'youngstorget', 'jernbanetorget', 'majorstuen', 'schous']) {const B = OJ.BOARDS[b];if (B && Array.isArray(B.jobs) && !B.jobs.includes('busk')) B.jobs.push('busk');}
    }}
    // ---------- The spot: a chalk board sign ----------
    let spot = null;
    function buildSpot() {
      const c = document.createElement('canvas');c.width = 256;c.height = 320;const g = c.getContext('2d');
      g.fillStyle = '#23272b';g.fillRect(0, 0, 256, 320);g.strokeStyle = '#8a6a3a';g.lineWidth = 14;g.strokeRect(7, 7, 242, 306);
      g.fillStyle = '#fff';g.textAlign = 'center';g.font = 'bold 40px Comic Sans MS, Arial';g.fillText('GATE-', 128, 70);g.fillText('MUSIKK', 128, 116);
      g.font = '26px Comic Sans MS, Arial';g.fillStyle = '#ffd166';g.fillText('spill her!', 128, 160);g.fillStyle = '#9fd3ff';g.font = '60px Arial';g.fillText('♪ ♫', 128, 240);g.fillStyle = '#fff';g.font = '20px Arial';g.fillText('busk here', 128, 290);
      const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;
      const grp = new T.Group();grp.name = 'Busking spot (Egertorget)';const y = ground(BX, BS);
      const side = -1.3, sx = BX + Math.cos(BYAW) * side, ss = BS - Math.sin(BYAW) * side;grp.position.set(sx, ground(sx, ss), ss);grp.rotation.y = BYAW;geo.add(grp);
      const board = new T.MeshStandardMaterial({map: tex, roughness: .8}), wood = new T.MeshStandardMaterial({color: 0x6b4a2a, roughness: .8});
      for (const [z, r] of [[.12, -.18], [-.12, .18]]) {const p = new T.Mesh(new T.PlaneGeometry(.5, .66), z > 0 ? board : wood);p.position.set(0, .4, z);p.rotation.x = r;p.material.side = T.DoubleSide;grp.add(p);}
      spot = {grp, tex, y};
    }
    function dropSpot() {if (!spot) return;spot.grp.removeFromParent();spot.grp.traverse(o => {if (o.geometry) o.geometry.dispose();if (o.material) o.material.dispose();});spot.tex.dispose();spot = null;}

    // ---------- Sound ----------
    let synth = null;const synthOn = () => {if (!synth && ctx.audio && ctx.audio.context && root.StreetSynth) synth = root.StreetSynth.create(ctx.audio.context, ctx.audio.output || ctx.audio.context.destination);return synth;};

    // ---------- Playing ----------
    const S = {on: false, inst: 0, tune: 'bae', song: null, t: -1, combo: 0, best: 0, hits: 0, kr: 0, grade: '', gradeT: 0, last: -1, holdO: 0, walkers: [], spawnT: 0, case: null, src: null, cv: null, panel: null, pose: null, k: 0};
    const instId = () => SL.INSTRUMENTS[S.inst].id;
    function choose() {
      const items = () => SL.INSTRUMENTS.map((I, i) => ({label: `${I.icon} ${I.name}`, sub: i === 0 ? 'Bright plucked strings' : i === 1 ? 'Bellows and reeds – a Karl Johan classic' : 'Bright metal notes from the Caribbean', act: () => {S.inst = i;chooseTune();}}));
      ctx.menu.show({title: () => '🎵 Busking at Egertorget – your instrument', note: () => save.n ? `Best case so far: ${save.best} kr · ${save.kr} kr in all` : 'People walking by stop and listen. Play well and they throw coins in your case.', items});
    }
    function chooseTune() {
      const items = () => SL.TUNE_IDS.map(id => ({label: SL.TUNES[id].name, sub: `${SL.TUNES[id].notes.length} notes · ${SL.TUNES[id].bpm} bpm`, act: () => {S.tune = id;ctx.startMinigame(game);}}));
      ctx.menu.show({title: () => `${SL.INSTRUMENTS[S.inst].icon} Which tune?`, items});
    }
    const P0 = () => {const w = world.toWorld(BX, BS);return {x: w.x, z: w.z, y: ground(BX, BS)};};
    function yawToward(x, s) {const a = world.toWorld(BX, BS), b = world.toWorld(x, s);return Math.atan2(-(b.x - a.x), -(b.z - a.z));}
    const game = {
      name: 'busking', walk: null, music: null,
      start() {
        Object.assign(S, {on: true, song: SL.buskSong(S.tune, {times: 2}), t: -1, combo: 0, best: 0, hits: 0, kr: 0, grade: '', gradeT: 0, last: -1, holdO: 0, spawnT: 0, k: 0});
        synthOn();if (synth) S.src = synth.source();if (S.src) S.src.set(1);
        // the case in front of you, toward the street
        const fx = Math.sin(BYAW), fs = Math.cos(BYAW);S.case = props(T).case();S.case.position.set(BX + fx * .9, ground(BX + fx * .9, BS + fs * .9) + .005, BS + fs * .9);S.case.rotation.y = BYAW + Math.PI / 2;geo.add(S.case);
        panelOn();const p = P0();return {x: p.x, z: p.z, yaw: yawToward(BX + fx, BS + fs), y: p.y};
      },
      update(dt, a) {
        const raw = a.raw || {}, P = raw.pressed || new Set(), held = raw.held || {};
        S.t += dt;S.gradeT -= dt;S.k += dt * (SL.TUNES[S.tune].bpm / 60);
        if (held.circle) S.holdO += dt;else S.holdO = 0;
        if (S.holdO > 1) return finish('stopped');
        for (const b of SL.BTN) if (P.has(b)) {
          P.delete(b);let best = null, bo = .3;for (const n of S.song) if (!n.done && n.b === b && Math.abs(n.t - S.t) < bo) {bo = Math.abs(n.t - S.t);best = n;}
          if (!best) {S.combo = 0;S.grade = 'miss';S.gradeT = .5;sound(S.song[Math.max(0, S.last)].f * .94, .2);listen('miss');continue;}
          const g = SL.judge(S.t - best.t);best.done = true;
          if (g === 'miss') {S.combo = 0;sound(best.f * 1.06, .25);} else {S.combo++;S.best = Math.max(S.best, S.combo);S.hits++;S.last = best.i;sound(best.f, best.d);}
          S.grade = g;S.gradeT = .5;listen(g);
        }
        for (const k of ['l3', 'square', 'cross', 'triangle']) P.delete(k);
        for (const n of S.song) if (!n.done && S.t - n.t > .2) {n.done = true;S.combo = 0;listen('miss');}
        walkersTick(dt);draw();
        if (S.t > S.song[S.song.length - 1].t + 2.5) return finish('done');
        // the camera: in front of you, a little to the side, so you see yourself, the case and the street behind
        const fx = Math.sin(BYAW), fs = Math.cos(BYAW), cx = BX + fx * 3.4 - fs * 1.3, cs = BS + fs * 3.4 + fx * 1.3, cw = world.toWorld(cx, cs), lw = world.toWorld(BX + fx * .4, BS + fs * .4), y = ground(BX, BS);
        const me = P0();S.pose = {x: me.x, y: me.y, z: me.z, yaw: yawToward(BX + fx, BS + fs)};
        return {stand: {x: me.x, z: me.z, y: me.y}, camera: {x: cw.x, y: y + 1.9, z: cw.z, lookAt: new T.Vector3(lw.x, y + 1.1, lw.z)}};
      },
      poseOwn() {return S.pose ? {...S.pose, stance: 'stand', speed: 0} : null;},
      poseJoints(av) {hold(T, av, instId());arms(av, SL.playPose(instId(), S.k));}
    };
    function sound(f, d) {if (synth && S.src) synth.note(S.src, instId(), synth.ctx.currentTime + .01, f, Math.min(1.2, d || .4), 1);}
    function finish(why) {
      const kr = Math.round(S.kr);S.on = false;panelOff();
      if (ctx.ownAvatar) hold(T, ctx.ownAvatar(), null);
      for (const w of S.walkers) dropWalker(w);S.walkers = [];
      if (S.case) {const c = S.case;S.case = null;setTimeout(() => {c.removeFromParent();c.traverse(o => {if (o.isInstancedMesh) o.dispose();});}, 1500);}
      if (S.src) {const s = S.src;S.src = null;s.set(0);setTimeout(() => s.close(), 1500);}
      save.n++;save.kr += kr;const best = kr > save.best;if (best) save.best = kr;persist();
      if (kr > 0 && ctx.earn) ctx.earn(kr, 'Busking on Karl Johan');
      if (kr >= 100 && ctx.markBadge) ctx.markBadge('busker');
      return {done: `${why === 'done' ? '👏 The song is over' : 'You stopped playing'}: ${kr} kr in the case · ${S.hits} good notes, best run ${S.best}${best && kr > 0 ? ' · a new best!' : ''}`};
    }
    // ---------- The people walking by ----------
    const NAMES = ['Kari', 'Ole', 'Ingrid', 'Ahmed', 'Sofie', 'Lars', 'Maja', 'Jonas', 'Nora', 'Emil', 'Aisha', 'Henrik', 'Leah', 'Tobias', 'Fatima', 'Sindre'];
    const SHIRTS = [0x6d4c41, 0x37474f, 0x8e2430, 0x2e5d4b, 0x4a5a8c, 0xa0703a, 0x5b3e7a, 0x2b2b2b, 0xc2185b, 0x00796b];
    function spawnWalker() {
      const dir = Math.random() < .5 ? 1 : -1, off = (Math.random() < .5 ? -1 : 1) * (2.2 + Math.random() * 3.5), d0 = dBusk - dir * (12 + Math.random() * 12);
      const seed = Math.floor(Math.random() * 1e6), av = ctx.avatars.avatar(seed % 12, NAMES[seed % NAMES.length], SHIRTS[seed % SHIRTS.length]);
      const w = {av, d: d0, dir, off, speed: 1.15 + Math.random() * .4, p: new SL.Passer(), state: 'walk', t: 0, stopT: 0};geo.add(av.group);S.walkers.push(w);
    }
    function dropWalker(w) {w.av.group.removeFromParent();w.av.dispose();}
    function listen(g) {
      for (const w of S.walkers) {
        if (w.state === 'gone') continue;const P = route.at(w.d), x = P.x + P.nx * w.off, s = P.s + P.ns * w.off;if (Math.hypot(x - BX, s - BS) > 11) continue;
        const kr = w.p.listen(g, S.combo);if (w.p.interest > .3 && w.state === 'walk') {w.state = 'listen';w.stopT = 5 + Math.random() * 4;}
        if (kr > 0) {w.state = 'tip';w.t = 0;w.kr = kr;w.av.say(['Bra!', 'Nydelig!', '👏', 'Takk for musikken!'][Math.floor(Math.random() * 4)]);}
      }
    }
    function walkersTick(dt) {
      if ((S.spawnT -= dt) <= 0 && S.walkers.length < 7) {spawnWalker();S.spawnT = 1.2 + Math.random() * 1.6;}
      for (const w of S.walkers.slice()) {
        let P = route.at(w.d), x = P.x + P.nx * w.off, s = P.s + P.ns * w.off, yaw = Math.atan2(-P.ux * w.dir, -P.us * w.dir), speed = 0;
        if (w.state === 'walk' || w.state === 'gone') {w.d += w.dir * w.speed * dt;speed = w.speed;}
        else if (w.state === 'listen') {yaw = Math.atan2(-(BX - x), -(BS - s));if ((w.stopT -= dt) <= 0) w.state = 'gone';}
        else if (w.state === 'tip') {
          // step to the case, throw, step back and walk on
          w.t += dt;const cx = BX + Math.sin(BYAW) * 1.5, cs = BS + Math.cos(BYAW) * 1.5, k = Math.min(1, w.t / 1.4), k2 = Math.max(0, (w.t - 2) / 1.4);
          const f = k - k2;x += (cx - x) * f;s += (cs - s) * f;yaw = Math.atan2(-(BX - x), -(BS - s));speed = w.t < 1.4 || (w.t > 2 && w.t < 3.4) ? 1.2 : 0;
          if (w.t > 1.5 && !w.thrown) {w.thrown = true;S.kr += w.kr;setCoins(S.case, S.kr);if (synth && S.src) synth.coin(S.src);}
          if (w.t > 3.4) w.state = 'gone';
        }
        const W = {x, s};w.av.group.position.set(W.x, ground(W.x, W.s), W.s);w.av.group.rotation.y = yaw;w.av.pose({stance: 'stand', speed, dt});w.av.update(dt, ctx.camera, false);
        if (w.state === 'gone' && Math.abs(w.d - dBusk) > 32) {dropWalker(w);S.walkers.splice(S.walkers.indexOf(w), 1);}
      }
    }
    // ---------- The panel (the odd job's falling notes) ----------
    function panelOn() {
      if (!S.panel) {S.panel = document.createElement('div');S.panel.id = 'buskPanel';S.panel.style.cssText = 'position:absolute;right:18px;bottom:18px;z-index:30;border-radius:10px;overflow:hidden;pointer-events:none';S.cv = document.createElement('canvas');S.cv.width = 420;S.cv.height = 250;S.panel.append(S.cv);(ctx.root || document.body).append(S.panel);}
      S.panel.hidden = false;
    }
    function panelOff() {if (S.panel) S.panel.hidden = true;}
    function draw() {
      const g = S.cv.getContext('2d'), W = S.cv.width, H = S.cv.height, hitY = H - 40, ahead = 2, KN = root.GameKeyNames;
      const label = b => KN && KN.device ? KN.translate(LANE[b][0], KN.device) : LANE[b][0];
      g.clearRect(0, 0, W, H);g.fillStyle = 'rgba(10,14,22,.84)';g.fillRect(0, 0, W, H);
      SL.BTN.forEach((b, i) => {const x = 60 + i * 90;g.fillStyle = 'rgba(255,255,255,.07)';g.fillRect(x - 30, 30, 60, H);g.fillStyle = LANE[b][1];g.font = '700 22px Segoe UI Symbol, Arial';g.textAlign = 'center';g.fillText(label(b), x, H - 8);});
      g.fillStyle = '#fff';g.fillRect(20, hitY, W - 40, 3);
      for (const n of S.song) {if (n.done) continue;const dtn = n.t - S.t;if (dtn > ahead || dtn < -.25) continue;const i = SL.BTN.indexOf(n.b), x = 60 + i * 90, y = hitY - dtn / ahead * (hitY - 40), r = 14 + Math.min(8, n.d * 4);
        g.fillStyle = LANE[n.b][1];g.beginPath();g.arc(x, y, r, 0, 7);g.fill();g.fillStyle = '#fff';g.font = `700 ${label(n.b).length > 2 ? 11 : 18}px Segoe UI Symbol, Arial`;g.textAlign = 'center';g.fillText(label(n.b), x, y + 6);}
      g.textAlign = 'left';g.fillStyle = '#ffd166';g.font = '700 16px Arial';g.fillText(`${SL.INSTRUMENTS[S.inst].icon} ${SL.TUNES[S.tune].name} · ${Math.round(S.kr)} kr in the case · combo ${S.combo}`, 12, 22);
      if (S.gradeT > 0) {g.textAlign = 'right';g.fillStyle = S.grade === 'perfect' ? '#7CFC9A' : S.grade === 'good' ? '#ffd166' : '#ff6b6b';g.fillText(S.grade.toUpperCase(), W - 12, 46);}
      g.textAlign = 'left';g.fillStyle = '#aab';g.font = '12px Arial';g.fillText(KN && KN.device ? KN.translate('Hold ○ to stop', KN.device) : 'Hold ○ to stop', 12, 44);
      if (S.t < 0) {g.textAlign = 'center';g.fillStyle = '#fff';g.font = '800 30px Arial';g.fillText('Ready…', W / 2, H / 2);}
    }

    // ---------- Others: their instrument, their case, their notes ----------
    const others = new Map();// id -> {last, case, n}
    function afterPose(r, st) {
      const b = st && st.sl && st.sl.b;
      if (!Array.isArray(b)) {if (r.av.group.userData.buskKind) hold(T, r.av, null);const O = others.get(r.id);if (O) {dropOther(O);others.delete(r.id);}return;}
      const kind = (SL.INSTRUMENTS[b[0] | 0] || SL.INSTRUMENTS[0]).id;hold(T, r.av, kind);
      let O = others.get(r.id);if (!O) {O = {last: b[3], kr: -1, case: props(T).case(), k: 0};r.av.group.add(O.case);O.case.position.set(0, 0, -.9);O.case.rotation.y = Math.PI / 2;others.set(r.id, O);}
      if (O.kr !== b[4]) {setCoins(O.case, b[4] | 0);O.kr = b[4];}
      O.k += 1 / 60;arms(r.av, SL.playPose(kind, O.k * 1.7));
      if (b[3] !== O.last && b[3] >= 0) {
        O.last = b[3];const tune = SL.TUNES[SL.TUNE_IDS[b[1] | 0]] || SL.TUNES.bae, n = tune.notes[b[3]];
        const L = ctx.player, d = Math.hypot(r.pos.x - L.x, r.pos.z - L.z);
        if (n && d < HEAR && synthOn()) {if (!O.src) O.src = synth.source();O.src.set(Math.max(0, 1 - d / HEAR) ** 1.5);synth.note(O.src, kind, synth.ctx.currentTime + .01, SL.hz(n[0]), n[1] * .55, 1);}
      }
    }
    function dropOther(O) {O.case.removeFromParent();O.case.traverse(o => {if (o.isInstancedMesh) o.dispose();});if (O.src) O.src.close();}
    function onDrop(id) {const O = others.get(id);if (O) {dropOther(O);others.delete(id);}}
    function localState() {return S.on ? {b: [S.inst, SL.TUNE_IDS.indexOf(S.tune), S.hits, S.last, Math.round(S.kr)]} : null;}
    let checkT = 0;
    function update(dt, camera) {
      if ((checkT -= dt) > 0) return;checkT = .6;
      const l = world.toLocal(camera.position.x, camera.position.z), d = Math.hypot(l.x - BX, l.s - BS);
      if (d < BUILD && !spot) buildSpot();else if (spot && d > FREE) dropSpot();
    }
    function prompt(p) {
      if (p.mode !== 'foot' || !spot) return null;const l = world.toLocal(p.x, p.z);
      if (Math.hypot(l.x - BX, l.s - BS) > 3.2) return null;
      return {text: '□ Busk here: play for coins on Karl Johan', act: choose};
    }
    function poi() {
      legend();return [{x: BX, s: BS, color: '#f0a830', label: 'Busking spot (Egertorget)', glyph: '🪗', info: ['Busking on Karl Johan, at Egertorget', '□ at the chalk sign: choose an instrument and a tune, play ✕ ○ □ △ in time; people throw coins in your case.']}];
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.busk-legend')) return;
      const s = document.createElement('span');s.className = 'busk-legend';s.innerHTML = '<i class="lg" style="background:#f0a830"></i>Busking (🪗): play for coins at Egertorget, Karl Johan';box.insertBefore(s, box.querySelector('small'));
    }
    const test = {S, game, save, choose, play: (inst = 0, tune = 'bae') => {S.inst = inst;S.tune = tune;ctx.startMinigame(game);}, hit: () => {const n = S.song.find(n => !n.done && n.t >= S.t - .05);if (n) {S.t = n.t;const P = new Set([n.b]);game.update(0, {raw: {pressed: P, held: {}}});}}, spot: () => spot};
    return {prompt, update, localState, afterPose, onDrop, poi, test, game};
  }
  return {create, props, hold, arms};
});

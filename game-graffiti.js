/* Graffiti walls (issue #258, idea 21): the legal-wall style walls in Brenneriveien by Blå, where you paint with a spray can
 * and everybody sees it. Strokes only (no pictures, no text tool): a colour, a nozzle size, a line of points (street-life.js).
 *   - Painting is a small minigame: □ at a wall; the left stick (or the mouse) moves the nozzle, R2 sprays, L1 / R1 the colour,
 *     △ the nozzle size, ○ stops. The camera stands behind you; your figure holds the can up to the nozzle.
 *   - Others in the lobby see each stroke while it is sprayed: `st.sl.g = [wall, stroke number, the stroke so far]`.
 *   - A finished stroke of a logged-in player is kept on the server (cloud/src/graffiti-rules.js, POST /api/graffiti), so the
 *     painting stays on the wall for everybody; the wall keeps its newest 900 strokes (new paint goes over old, as on a real wall).
 *     Walls are read with GET /api/graffiti?wall=&after= when you come near (no login needed).
 * Built near: each wall (one plane with a 1024 × 512 canvas, a sign) within BUILD m, freed beyond FREE m (the canvas too).
 * GameGraffiti.create(ctx) -> {prompt(player), update(dt, camera), localState(), afterPose(r, st, g, dt), onDrop(id), poi(), test}
 *   ctx: {T, world, audio, notice, markBadge, player (getter), camera, startMinigame, loggedIn(), online(), peers(), data (STREET_LIFE)}
 */
(function (root, factory) {
  root.GameGraffiti = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const BUILD = 120, FREE = 180, CW = 1024, CH = 512;
  function create(ctx) {
    const SL = root.StreetLife, data = ctx.data;if (!SL || !data || !data.graffiti || !data.graffiti.length) return null;
    const {T, world} = ctx, geo = world.geoNear;
    const ground = (x, s) => world.yLocal(x, s);// the ground you stand on (issue #303: the bare height model is 5 m higher by the corner wall)
    const walls = data.graffiti.map(([name, x, s, yaw, w, h], i) => ({i, name, x, s, yaw, w, h, ux: Math.cos(yaw), us: -Math.sin(yaw), nx: Math.sin(yaw), ns: Math.cos(yaw), built: null,
      cache: [], seen: new Set(), last: 0, fetchT: 0, busy: false}));
    // ---------- Drawing a stroke on a wall's canvas ----------
    const px = (W, u) => u / (SL.U - 1) * CW, py = (W, v) => (1 - v / (SL.V - 1)) * CH;
    function drawStroke(W, st, from = 0) {
      const B = W.built;if (!B || !st || st.p.length < 2) return;
      const g = B.g2, col = SL.PALETTE[st.c], lw = SL.WIDTHS[st.w] / W.w * CW, p = st.p;
      g.lineCap = 'round';g.lineJoin = 'round';g.strokeStyle = col;
      const path = () => {g.beginPath();const k0 = Math.max(0, from - 1) * 2;g.moveTo(px(W, p[k0]), py(W, p[k0 + 1]));if (p.length === 2) g.lineTo(px(W, p[0]) + .1, py(W, p[1]));for (let k = k0 + 2; k < p.length; k += 2) g.lineTo(px(W, p[k]), py(W, p[k + 1]));g.stroke();};
      if (st.w === SL.ROLLER) {g.globalAlpha = 1;g.lineWidth = lw;path();}// the roller: solid, no overspray (covers a piece)
      else {g.globalAlpha = .16;g.lineWidth = lw * 2.1;path();g.globalAlpha = .95;g.lineWidth = lw;path();}// the soft overspray, then the core
      g.globalAlpha = 1;
      B.tex.needsUpdate = true;
    }
    // The wall as it was before anybody in the game painted it: concrete, old pieces faded under a grey roller coat.
    function baseCanvas(W) {
      const c = document.createElement('canvas');c.width = CW;c.height = CH;const g = c.getContext('2d');
      g.fillStyle = '#8f8b84';g.fillRect(0, 0, CW, CH);
      let a = (W.i + 1) * 9301;const R = () => {a = (a * 1664525 + 1013904223) >>> 0;return a / 4294967296;};
      for (let k = 0; k < 900; k++) {g.fillStyle = `rgba(${R() < .5 ? '255,255,255' : '0,0,0'},${.03 + R() * .05})`;g.fillRect(R() * CW, R() * CH, 2 + R() * 14, 2 + R() * 14);}
      // old pieces: thick wavy colour lines, then a thin grey coat over them (the city buffs the wall now and then)
      for (let k = 0; k < 26; k++) {
        g.strokeStyle = SL.PALETTE[Math.floor(R() * SL.PALETTE.length)];g.lineWidth = 6 + R() * 26;g.lineCap = 'round';g.globalAlpha = .9;g.beginPath();
        let x = R() * CW, y = CH * (.2 + R() * .6);g.moveTo(x, y);for (let j = 0; j < 5; j++) {x += (R() - .5) * 160;y += (R() - .5) * 120;g.quadraticCurveTo(x + (R() - .5) * 80, y + (R() - .5) * 80, x, y);}g.stroke();
      }
      g.globalAlpha = .55;g.fillStyle = '#8f8b84';g.fillRect(0, 0, CW, CH);g.globalAlpha = 1;
      // the foot of the wall: a dark band of dirt and splashes
      const gr = g.createLinearGradient(0, CH, 0, CH - 50);gr.addColorStop(0, 'rgba(40,36,30,.55)');gr.addColorStop(1, 'rgba(40,36,30,0)');g.fillStyle = gr;g.fillRect(0, CH - 50, CW, 50);
      return c;
    }
    function signTexture() {
      const c = document.createElement('canvas');c.width = 256;c.height = 128;const g = c.getContext('2d');
      g.fillStyle = '#1f2a33';g.fillRect(0, 0, 256, 128);g.strokeStyle = '#f2c230';g.lineWidth = 6;g.strokeRect(6, 6, 244, 116);
      g.fillStyle = '#f2c230';g.font = '900 34px Arial Black, Arial';g.textAlign = 'center';g.fillText('LOVLIG VEGG', 128, 54);
      g.fillStyle = '#fff';g.font = '20px Arial';g.fillText('legal wall · paint here', 128, 86);g.font = '16px Arial';g.fillText('Brenneriveien', 128, 110);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;
    }
    let signTex = null, signN = 0;
    function build(W) {
      const c = baseCanvas(W), g2 = c.getContext('2d'), tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 4;
      const y0 = Math.min(ground(W.x - W.ux * W.w / 2, W.s - W.us * W.w / 2), ground(W.x + W.ux * W.w / 2, W.s + W.us * W.w / 2), ground(W.x, W.s));
      const grp = new T.Group();grp.name = `Graffiti wall (${W.name})`;grp.position.set(W.x, y0, W.s);grp.rotation.y = W.yaw;geo.add(grp);
      const mat = new T.MeshStandardMaterial({map: tex, roughness: .92});mat.userData.noSnow = true;
      const m = new T.Mesh(new T.PlaneGeometry(W.w, W.h), mat);m.position.y = W.h / 2 + .02;m.receiveShadow = true;grp.add(m);
      if (!signTex) signTex = signTexture();signN++;
      const sm = new T.Mesh(new T.PlaneGeometry(.6, .3), new T.MeshStandardMaterial({map: signTex, roughness: .6}));sm.position.set(-W.w / 2 - .45, 1.55, .02);grp.add(sm);
      // the nozzle's ring while somebody paints here (yours only)
      W.built = {grp, tex, g2, mat, y0, sign: sm};
      for (const s of W.cache) drawStroke(W, SL.unpackStroke(s));
      W.fetchT = 0;
    }
    function drop(W) {
      const B = W.built;if (!B) return;B.grp.removeFromParent();B.grp.traverse(o => {if (o.geometry) o.geometry.dispose();if (o.material && o.material !== B.sign.material) o.material.dispose();});
      B.sign.material.dispose();B.tex.dispose();W.built = null;if (--signN <= 0 && signTex) {signTex.dispose();signTex = null;signN = 0;}
    }
    // ---------- The server ----------
    const canNet = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && typeof fetch === 'function';
    function remember(W, s) {if (W.seen.has(s)) return false;W.seen.add(s);W.cache.push(s);if (W.cache.length > 1000) {const old = W.cache.shift();W.seen.delete(old);}return true;}
    async function pull(W) {
      if (W.busy || !canNet()) return;W.busy = true;
      try {
        for (let k = 0; k < 4; k++) {
          const r = await fetch(`/api/graffiti?wall=${W.i}&after=${W.last}`, {credentials: 'same-origin'});if (!r.ok) break;const b = await r.json();if (!b || !b.ok) break;
          for (const [id, s] of b.strokes) {W.last = Math.max(W.last, id);if (remember(W, s)) drawStroke(W, SL.unpackStroke(s));}
          if (b.strokes.length < 400) break;
        }
      } catch {} finally {W.busy = false;}
    }
    let toldLogin = false;
    async function push(W, s) {
      if (!canNet() || !ctx.online()) return;
      if (!ctx.loggedIn()) {if (!toldLogin) {toldLogin = true;ctx.notice('The lobby sees your painting now. Log in to keep it on the wall for good.', 5);}return;}
      try {const r = await fetch('/api/graffiti', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({wall: W.i, s})});const b = await r.json().catch(() => null);
        if (b && b.ok) W.last = Math.max(W.last, b.id - 1);else if (b && b.why && !push.told) {push.told = true;ctx.notice(b.why, 3);}} catch {}
    }

    // ---------- Painting (a minigame) ----------
    const S = {wall: null, u: .5, v: .5, c: 2, w: 1, seq: 0, cur: null, spraying: false, last: null, camU: .5, strokes: 0, hiss: null, ring: null};
    let spraySound = null;
    function hiss(on) {
      const A = ctx.audio && ctx.audio.context;if (!A) return;
      if (on && !spraySound) {
        const n = A.createBufferSource(), len = A.sampleRate;const buf = A.createBuffer(1, len, A.sampleRate), d = buf.getChannelData(0);for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        n.buffer = buf;n.loop = true;const f = A.createBiquadFilter();f.type = 'bandpass';f.frequency.value = 5200;f.Q.value = .7;const gn = A.createGain();gn.gain.value = 0;gn.gain.setTargetAtTime(.16, A.currentTime, .02);
        n.connect(f).connect(gn).connect(ctx.audio.output || A.destination);n.start();spraySound = {n, gn};
      } else if (!on && spraySound) {const s = spraySound;spraySound = null;s.gn.gain.setTargetAtTime(0, A.currentTime, .03);setTimeout(() => {try {s.n.stop();s.n.disconnect();s.gn.disconnect();} catch {}}, 300);}
    }
    const wallPoint = (W, u, h, out = 0) => ({x: W.x + W.ux * (u - .5) * W.w + W.nx * out, s: W.s + W.us * (u - .5) * W.w + W.ns * out, y: W.built.y0 + h});
    function endStroke() {
      const W = S.wall, st = S.cur;S.cur = null;if (!W || !st || st.p.length < 2) return;
      const s = SL.packStroke(st);remember(W, s);S.last = s;S.strokes++;push(W, s);
      if (S.strokes === 30 && ctx.markBadge) ctx.markBadge('graffiti');
    }
    const game = {
      name: 'graffiti', walk: null, music: null,
      start() {
        const W = S.wall;S.u = clamp01(S.u);S.v = .45;S.camU = S.u;S.spraying = false;S.cur = null;
        const ring = new T.Mesh(new T.RingGeometry(.03, .05, 24), new T.MeshBasicMaterial({color: 0xffffff, depthTest: false, transparent: true}));ring.renderOrder = 10;W.built.grp.add(ring);S.ring = ring;
        panel(true);
        const p = wallPoint(W, S.u - .05, 0, .8), w = world.toWorld(p.x, p.s);return {x: w.x, z: w.z, yaw: faceYaw(W, p), y: W.built.y0};
      },
      update(dt, a, camera) {
        const W = S.wall;if (!W || !W.built) {stop();return {done: 'You left the wall.'};}
        const raw = a.raw || {}, P = raw.pressed || new Set(), mv = raw.move || {x: 0, y: 0}, lk = raw.look || {x: 0, y: 0}, ms = raw.mouse || {dx: 0, dy: 0};
        if (P.has('circle')) {stop();return {done: S.strokes ? 'Nice piece! Others see it on the wall.' : 'You put the can away.'};}
        if (P.has('r1')) {S.c = (S.c + 1) % SL.PALETTE.length;panel(true);}if (P.has('l1')) {S.c = (S.c + SL.PALETTE.length - 1) % SL.PALETTE.length;panel(true);}
        if (P.has('triangle')) {S.w = (S.w + 1) % SL.WIDTHS.length;if (S.w === SL.ROLLER) {S.cBefore = S.c;S.c = SL.GREY;} else if (S.c === SL.GREY && S.cBefore !== undefined) S.c = S.cBefore;panel(true);}// the roller takes the wall's grey
        for (const b of ['circle', 'r1', 'l1', 'triangle', 'cross', 'square']) P.delete(b);
        // the nozzle: 1.4 m/s with the stick, the mouse 1 px = 3 mm
        const sx = mv.x + lk.x * .8, sy = -mv.y - lk.y * .8, sp = 1.4 * dt;
        S.u = clamp01(S.u + (sx * sp + (ms.dx || 0) * .003) / W.w);S.v = Math.max(.02, Math.min(.98, S.v + (sy * sp - (ms.dy || 0) * .003) / W.h));
        const spray = (raw.r2 || 0) > .4 || !!(raw.mouse && raw.mouse.left);
        if (spray && !S.spraying) {S.seq++;S.cur = {c: S.c, w: S.w, p: []};}
        if (!spray && S.spraying) endStroke();
        S.spraying = spray;hiss(spray);
        if (spray && S.cur) {
          const u = S.u * (SL.U - 1), v = S.v * (SL.V - 1);
          if (SL.addPoint(S.cur.p, u, v, 5)) drawStroke(W, S.cur, S.cur.p.length / 2 - 1);
          if (S.cur.p.length >= SL.MAX_PTS * 2) {const lastU = S.cur.p[S.cur.p.length - 2], lastV = S.cur.p[S.cur.p.length - 1];endStroke();S.seq++;S.cur = {c: S.c, w: S.w, p: [lastU, lastV]};}
        }
        // the ring: on the wall at the nozzle
        S.ring.position.set((S.u - .5) * W.w, S.v * W.h + .02, .02);S.ring.material.color.set(SL.PALETTE[S.c]);const r = SL.WIDTHS[S.w] / .08;S.ring.scale.set(r, r, 1);
        // you stand a little left of the nozzle; the camera follows it along the wall, behind you
        S.camU += (S.u - S.camU) * Math.min(1, dt * 2.5);
        const me = wallPoint(W, S.u - .32 / W.w, 0, .75), cam = wallPoint(W, S.camU, 1.75, 3.6), look = wallPoint(W, S.camU, Math.max(.9, S.v * W.h), 0);
        const mw = world.toWorld(me.x, me.s), cw = world.toWorld(cam.x, cam.s), lw = world.toWorld(look.x, look.s);
        S.pose = {x: mw.x, y: W.built.y0, z: mw.z, yaw: faceYaw(W, me)};
        return {stand: {x: mw.x, z: mw.z, y: W.built.y0}, camera: {x: cw.x, y: cam.y, z: cw.z, lookAt: new T.Vector3(lw.x, look.y, lw.z)}};
      },
      poseOwn() {return S.pose ? {...S.pose, stance: 'stand', speed: 0} : null;},
      poseJoints(av) {applyArms(av, SL.sprayPose(S.u, S.v));can(av, true);}
    };
    const clamp01 = v => Math.max(0, Math.min(1, v));
    // The yaw (camera and figure: 0 looks along -z) that faces the wall from a local point.
    function faceYaw(W, p) {const a = world.toWorld(p.x, p.s), b = world.toWorld(p.x - W.nx, p.s - W.ns);return Math.atan2(-(b.x - a.x), -(b.z - a.z));}
    function stop() {
      if (S.cur) endStroke();hiss(false);S.spraying = false;panel(false);
      if (S.ring) {S.ring.removeFromParent();S.ring.geometry.dispose();S.ring.material.dispose();S.ring = null;}
      if (ctx.ownAvatar) can(ctx.ownAvatar(), false);S.pose = null;
    }
    // ---------- The panel ----------
    let panelEl = null;
    function panel(on) {
      if (!on) {if (panelEl) panelEl.hidden = true;return;}
      if (!panelEl) {panelEl = document.createElement('div');panelEl.id = 'gfPanel';panelEl.style.cssText = 'position:absolute;left:50%;bottom:18px;transform:translateX(-50%);background:rgba(12,16,22,.86);color:#fff;padding:8px 12px;border-radius:10px;font:14px system-ui,Arial;z-index:30;text-align:center;pointer-events:none';(ctx.root || document.body).append(panelEl);}
      panelEl.hidden = false;
      const sw = SL.PALETTE.map((c, i) => `<span style="display:inline-block;width:${i === S.c ? 24 : 16}px;height:${i === S.c ? 24 : 16}px;margin:0 2px;vertical-align:middle;border-radius:50%;background:${c};border:${i === S.c ? '3px solid #fff' : '1px solid #0006'}"></span>`).join('');
      const KN = root.GameKeyNames, tr = t => KN && KN.device ? KN.translate(t, KN.device) : t;
      panelEl.innerHTML = `<div style="margin-bottom:5px">${sw}</div><b>${SL.COLOUR_NAMES[S.c]}</b> · ${SL.WIDTH_NAMES[S.w]} nozzle<br><small>${tr('Left stick move the can · hold R2 spray · L1 / R1 colour · △ nozzle (the last: a roller to paint over) · ○ stop')}</small>`;
    }
    // ---------- Arms and the can ----------
    function applyArms(av, P) {
      const J = av.joints;if (!J) return;
      const set = (arm, a) => {if (!a) return;arm.sh.rotation.set(a[0], a[1], a[2]);arm.el.rotation.set(a[3], 0, 0);};
      set(J.R, P.R);set(J.L, P.L);if (P.torso) J.torso.rotation.set(P.torso[0], P.torso[1], P.torso[2]);
    }
    let canGeo = null;
    function can(av, on) {
      const J = av && av.joints;if (!J) return;let m = J.R.el.userData.sprayCan;
      if (on && !m) {
        if (!canGeo) {canGeo = new T.CylinderGeometry(.033, .033, .19, 12);canGeo.userData.shared = true;}
        m = new T.Mesh(canGeo, new T.MeshStandardMaterial({color: 0xd0d0d0, metalness: .6, roughness: .35}));m.position.set(0, -.3, -.02);m.rotation.x = Math.PI / 2;J.R.el.add(m);J.R.el.userData.sprayCan = m;
      }
      if (m) {m.visible = !!on;if (on) m.material.color.set(SL.PALETTE[on === true ? S.c : on]);}
    }

    // ---------- Each frame ----------
    let checkT = 0;const remote = new Map();// id -> {seq, n (points drawn), s}
    function update(dt, camera) {
      if ((checkT -= dt) <= 0) {
        checkT = .5;const l = world.toLocal(camera.position.x, camera.position.z);
        for (const W of walls) {const d = Math.hypot(W.x - l.x, W.s - l.s);if (d < BUILD && !W.built) build(W);else if (W.built && d > FREE && S.wall !== W) drop(W);
          if (W.built && d < 70 && (W.fetchT -= .5) <= 0) {W.fetchT = 15;pull(W);}}
      }
      // the others' strokes as they spray them
      for (const r of ctx.peers()) {
        const g = r.st && r.st.sl && r.st.sl.g;if (!Array.isArray(g)) continue;
        const W = walls[g[0] | 0];if (!W || typeof g[2] !== 'string') continue;
        let R = remote.get(r.id);if (!R || R.seq !== g[1]) {if (R && R.s && W.built) remember(W, R.s);R = {seq: g[1], n: 0, s: ''};remote.set(r.id, R);}
        if (g[2] === R.s) continue;
        if (W.seen.has(g[2])) {R.s = g[2];continue;}
        const st = SL.unpackStroke(g[2]);if (!st) continue;
        if (W.built) drawStroke(W, st, Math.max(0, R.n - 1));R.n = st.p.length / 2;R.s = g[2];
      }
    }
    function localState() {
      if (!S.wall || player().mode !== 'minigame' || player().minigame !== game) return null;
      const s = S.cur && S.cur.p.length >= 2 ? SL.packStroke(S.cur) : S.last;return s ? {g: [S.wall.i, S.seq, s], gc: S.c} : {gc: S.c};
    }
    const player = () => ctx.player;
    // Others: the arm up with the can while they paint.
    function afterPose(r, st, g) {
      const sl = st && st.sl, on = !!(sl && sl.gc !== undefined);
      if (on) {applyArms(r.av, SL.sprayPose(.5, .55));can(r.av, sl.gc);} else if (r.av.joints && r.av.joints.R.el.userData.sprayCan) can(r.av, false);
    }
    function onDrop(id) {remote.delete(id);}
    function prompt(p) {
      if (p.mode !== 'foot') return null;
      const l = world.toLocal(p.x, p.z);
      for (const W of walls) {
        if (!W.built) continue;const dx = l.x - W.x, ds = l.s - W.s, out = dx * W.nx + ds * W.ns, along = dx * W.ux + ds * W.us;
        if (out > .2 && out < 3.2 && Math.abs(along) < W.w / 2 + .3 && Math.abs(p.feet - W.built.y0) < 1.5) return {text: `□ Paint the wall (${W.name}) – a legal wall`, act: () => {S.wall = W;S.u = .5 + along / W.w;ctx.startMinigame(game);}};
      }
      return null;
    }
    function poi() {
      legend();const W = walls[0];
      return [{x: W.x, s: W.s, color: '#e53935', label: 'Graffiti wall (Brenneriveien)', glyph: '🎨', info: ['Legal walls in Brenneriveien by Blå', '□ at a wall to paint: L1 / R1 colour, R2 spray. Others see it; log in to keep it on the wall.']}];
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.gf-legend')) return;
      const s = document.createElement('span');s.className = 'gf-legend';s.innerHTML = '<i class="lg" style="background:#e53935"></i>Graffiti walls (🎨): paint in Brenneriveien by Blå';box.insertBefore(s, box.querySelector('small'));
    }
    const test = {walls, S, game, start: i => {const W = walls[i || 0];if (!W.built) build(W);S.wall = W;S.u = .5;ctx.startMinigame(game);}, draw: (i, s) => {const W = walls[i];if (remember(W, s) && W.built) drawStroke(W, SL.unpackStroke(s));}, stats: () => ({built: walls.filter(W => W.built).length, strokes: walls.map(W => W.cache.length)})};
    return {prompt, update, localState, afterPose, onDrop, poi, test, game, stop};
  }
  return {create};
});

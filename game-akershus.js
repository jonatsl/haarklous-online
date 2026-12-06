/* Akershus festning: the castle, and the ghost walk at night / the history walk by day (issue #254, idea 8).
 * The map had Akershus slott as one plain 6 m block (game-city-places.js takes it out of its west tile); this builds the castle
 * on the same outline (pale walls, a yard, a dark roof, three towers with copper-green spires), and a stone gate with a lantern
 * stand on the way in from Kongens gate. Not walk-in.
 * At the lantern stand □ starts a walk of seven stops (CityPlaces.GHOST). A waypoint and a post with a lamp show each stop;
 * at a stop you hear its short story. On the ghost walk you carry a lantern and at most stops something small happens (a pale
 * figure that fades, steps, a laugh); the history walk is the same route by daylight. The last stop: 75 kr and a badge.
 * The ghost walk starts at any time (issue #332): by day it borrows a night (ctx.borrowNight: the sky turns to 01:00 for the
 * walk and goes back when the walk ends); at night it starts at once, as before.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameAkershus = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const NEAR = 650, FAR = 780, YARD = [[-2264, 3281], [-2252, 3281], [-2252, 3329], [-2264, 3329]], WALL_H = 15;
  const area = r => r.reduce((a, p, i) => {const q = r[(i + 1) % r.length];return a + p[0] * q[1] - q[0] * p[1];}, 0) / 2;

  function create(K) {
    const {T, lib, CP, ctx, mk, canvasTex, toW, yAt, sfx, hud, esc, freeGroup} = K, GH = CP.GHOST;
    const cut = K.PREP.castle, ring = cut && cut.ring && cut.ring.length > 2 ? cut.ring.map(p => [p[0], p[1]]) : null;
    let castle = null, walk = null, gate = null;

    // ---------------- The castle ----------------
    function wallGeo(r, y0, y1, inward) {
      const rr = (area(r) > 0) !== !!inward ? r.slice().reverse() : r, pos = [], uv = [], idx = [];let u = 0;
      for (let i = 0; i < rr.length; i++) {const a = rr[i], b = rr[(i + 1) % rr.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < .05) continue;const n = pos.length / 3;
        pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);uv.push(u / 4, 0, (u + L) / 4, 0, (u + L) / 4, (y1 - y0) / 4, u / 4, (y1 - y0) / 4);idx.push(n, n + 1, n + 2, n, n + 2, n + 3);u += L;}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeVertexNormals();return g;
    }
    function capGeo(r, hole, y) {
      const V = p => new T.Vector2(p[0], p[1]), outer = r.map(V), holes = hole ? [hole.map(V)] : [], tris = T.ShapeUtils.triangulateShape(outer, holes), all = [...outer, ...holes.flat()], pos = [], uv = [], idx = [];
      for (const p of all) {pos.push(p.x, y, p.y);uv.push(p.x / 6, p.y / 6);}for (const t of tris) idx.push(t[0], t[2], t[1]);
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) {const ix = g.index.array;for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];g.computeVertexNormals();}
      return g;
    }
    const inRing = K.inRing;
    function buildCastle() {
      if (!ring) return;const g = new T.Group();g.name = 'Akershus slott';K.root.add(g);const st = new T.Group();g.add(st);
      let lo = Infinity, hi = -Infinity;for (const p of ring) {const y = yAt(p[0], p[1]);lo = Math.min(lo, y);hi = Math.max(hi, y);}
      const yard = YARD.every(p => inRing(p[0], p[1], ring)) ? YARD : null, top = hi + WALL_H, y0 = lo - 1.5;
      const plaster = canvasTex(256, 256, (c, w, h) => {c.fillStyle = '#ece5d4';c.fillRect(0, 0, w, h);for (let i = 0; i < 500; i++) {c.fillStyle = `rgba(120,100,70,${Math.random() * .06})`;c.fillRect(Math.random() * w, Math.random() * h, 3, 3);}
        c.fillStyle = '#3a3f46';c.fillRect(w * .38, h * .18, w * .24, h * .4);c.fillStyle = '#d9d0bb';c.fillRect(w * .36, h * .16, w * .28, h * .03);c.fillRect(w * .36, h * .58, w * .28, h * .03);c.fillRect(w * .49, h * .18, w * .02, h * .4);}, true);
      const M = {wall: mk({map: plaster, roughness: .9}, false), roof: mk({color: 0x50565c, roughness: .7, metalness: .2}), copper: mk({color: 0x5f9e8a, roughness: .5, metalness: .3}), stone: mk({color: 0x9a9286, roughness: .95})};
      const m1 = new T.Mesh(wallGeo(ring, y0, top), M.wall);m1.castShadow = m1.receiveShadow = true;st.add(m1);
      const sock = new T.Mesh(wallGeo(ring.map(p => p), y0, hi + .9), M.stone);void sock;
      if (yard) {const m2 = new T.Mesh(wallGeo(yard, y0, top, true), M.wall);st.add(m2);const yg = yAt(-2258, 3305);const f = new T.Mesh(capGeo(yard, null, yg + .05), M.stone);st.add(f);}
      const roof = new T.Mesh(capGeo(ring, yard, top), M.roof);roof.castShadow = true;st.add(roof);
      // three towers: on the west, the north and the south corners of the outline
      const pick = f => ring.reduce((b, p) => f(p) > f(b) ? p : b, ring[0]), cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cs = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      for (const p of [pick(p => -p[0]), pick(p => -p[1]), pick(p => p[1])]) {
        const d = Math.hypot(p[0] - cx, p[1] - cs) || 1, q = [p[0] - (p[0] - cx) / d * 3, p[1] - (p[1] - cs) / d * 3], th = WALL_H + 7;
        const t = new T.Mesh(new T.BoxGeometry(8, th + 1.5, 8), M.wall);t.position.set(q[0], y0 + (th + 1.5) / 2 + (hi - lo + 1.5) - 1.5 + .0, q[1]);t.position.y = (y0 + top + 7) / 2;t.scale.y = (top + 7 - y0) / (th + 1.5);st.add(t);
        const sp = new T.Mesh(new T.ConeGeometry(6.2, 9, 4), M.copper);sp.rotation.y = Math.PI / 4;sp.position.set(q[0], top + 7 + 4.5, q[1]);st.add(sp);
      }
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      const solids = [{points: ring.map(([x, s]) => toW(x, s)), minY: y0 - 1, maxY: top + 16, kind: 'building'}];if (ctx.solids) ctx.solids.add(solids);
      castle = {g, solids, plaster};
    }
    function freeCastle() {if (!castle) return;if (ctx.solids) ctx.solids.remove(castle.solids);freeGroup(castle.g);castle = null;}

    // ---------------- The gate and the lantern stand ----------------
    const S0 = GH.stops[0].at, S1 = GH.stops[1].at, dir = (() => {const d = Math.hypot(S1[0] - S0[0], S1[1] - S0[1]);return [(S1[0] - S0[0]) / d, (S1[1] - S0[1]) / d];})(), perp = [-dir[1], dir[0]];
    const STAND = [S0[0] + perp[0] * 4.6 - dir[0] * 1.5, S0[1] + perp[1] * 4.6 - dir[1] * 1.5];
    const lampMat = () => mk({color: 0xffe2a0, emissive: 0xffc861, emissiveIntensity: 1.4, roughness: .4});
    function buildGate() {
      const g = new T.Group();g.name = 'Akershus gate';K.root.add(g);const st = new T.Group();g.add(st);
      const M = {stone: mk({color: 0x8f877b, roughness: .95}), iron: mk({color: 0x26282b, roughness: .5, metalness: .5}), lamp: lampMat(), wood: mk({color: 0x5b3f26, roughness: .8})};
      const yaw = Math.atan2(-perp[1], perp[0]), y = yAt(S0[0], S0[1]);
      const arch = new T.Group();arch.position.set(S0[0], y, S0[1]);arch.rotation.y = yaw;st.add(arch);
      for (const s of [-1, 1]) {const p = new T.Mesh(new T.BoxGeometry(1.6, 5.4, 1.8), M.stone);p.position.set(s * 3.6, 2.4, 0);arch.add(p);}
      const beam = new T.Mesh(new T.BoxGeometry(8.8, 1.4, 1.8), M.stone);beam.position.set(0, 5.6, 0);arch.add(beam);
      const sign = canvasTex(512, 96, (c, w, h) => {c.fillStyle = '#2b2a28';c.fillRect(0, 0, w, h);c.fillStyle = '#e9dfc6';c.font = 'bold 52px Georgia, serif';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText('AKERSHUS FESTNING', w / 2, h / 2 + 3);});
      const sm = new T.Mesh(new T.PlaneGeometry(6, 1.1), mk({map: sign, roughness: .7}));sm.position.set(0, 5.6, -.92);sm.rotation.y = Math.PI;sm.userData.noMerge = true;arch.add(sm);
      const sm2 = sm.clone();sm2.position.z = .92;sm2.rotation.y = 0;arch.add(sm2);
      // the lantern stand: a post with lanterns hanging on it
      const ys = yAt(STAND[0], STAND[1]), stand = new T.Group();stand.position.set(STAND[0], ys, STAND[1]);st.add(stand);
      const post = new T.Mesh(new T.BoxGeometry(.14, 2.2, .14), M.wood);post.position.y = 1.1;stand.add(post);const arm = new T.Mesh(new T.BoxGeometry(1.2, .1, .1), M.wood);arm.position.y = 2.1;stand.add(arm);
      for (const s of [-1, 1]) {const l = new T.Mesh(new T.BoxGeometry(.22, .3, .22), M.lamp);l.position.set(s * .45, 1.82, 0);stand.add(l);}
      if (lib && lib.mergeStatic) lib.mergeStatic(st);
      const pw = (a, b) => {const p = [S0[0] + perp[0] * a + dir[0] * b, S0[1] + perp[1] * a + dir[1] * b], w = toW(p[0], p[1]);return {x: w.x, z: w.z};};
      const solids = [-1, 1].map(s => ({points: [pw(s * 3.6 - .8, -.9), pw(s * 3.6 + .8, -.9), pw(s * 3.6 + .8, .9), pw(s * 3.6 - .8, .9)], minY: y - 1, maxY: y + 6.5, kind: 'gate'}));
      if (ctx.solids) ctx.solids.add(solids);
      gate = {g, solids};
    }
    function freeGate() {if (!gate) return;if (ctx.solids) ctx.solids.remove(gate.solids);freeGroup(gate.g);gate = null;}

    // ---------------- The walk ----------------
    let posts = null, lantern = null, ghost = null, storyT = 0, story = '';
    const night = () => CP.isNight(ctx.day ? ctx.day() : 1);
    function buildPosts() {
      const g = new T.Group();g.name = 'Ghost walk posts';K.root.add(g);const M = {wood: mk({color: 0x3b2c1e, roughness: .8}), lamp: lampMat()};
      for (const s of GH.stops) {const y = yAt(s.at[0], s.at[1]), p = new T.Group();p.position.set(s.at[0] + 1.6, y, s.at[1]);
        const a = new T.Mesh(new T.BoxGeometry(.12, 2.4, .12), M.wood);a.position.y = 1.2;p.add(a);const l = new T.Mesh(new T.BoxGeometry(.26, .34, .26), M.lamp);l.position.y = 2.55;p.add(l);g.add(p);}
      if (lib && lib.mergeStatic) lib.mergeStatic(g);posts = g;
    }
    function buildLantern() {
      const g = new T.Group();g.name = 'Lantern';const M = {frame: mk({color: 0x1d1f22, metalness: .6, roughness: .4}), glow: mk({color: 0xfff1c2, emissive: 0xffc861, emissiveIntensity: 2.2})};
      const body = new T.Mesh(new T.CylinderGeometry(.07, .08, .16, 8), M.glow);g.add(body);const capm = new T.Mesh(new T.ConeGeometry(.1, .08, 8), M.frame);capm.position.y = .12;g.add(capm);const base = new T.Mesh(new T.CylinderGeometry(.09, .09, .03, 8), M.frame);base.position.y = -.09;g.add(base);
      const halo = new T.Sprite(new T.SpriteMaterial({map: canvasTex(64, 64, (c, w, h) => {const r = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);r.addColorStop(0, 'rgba(255,220,150,.75)');r.addColorStop(1, 'rgba(255,200,120,0)');c.fillStyle = r;c.fillRect(0, 0, w, h);}), transparent: true, depthWrite: false, blending: T.AdditiveBlending}));
      halo.scale.set(.9, .9, 1);g.add(halo);K.root.add(g);lantern = g;
    }
    function freeLantern() {if (lantern) {freeGroup(lantern);lantern = null;}}
    let giveNight = null;// gives a borrowed night back (the ghost walk started by day)
    function startWalk(ghost = night()) {
      if (walk) return;const n = !!ghost;if (n && !night() && ctx.borrowNight) giveNight = ctx.borrowNight();
      walk = {i: 0, night: n, started: Date.now(), done: false};buildPosts();if (n) buildLantern();
      sfx(n ? 'mystic' : 'click');ctx.notice(n ? (giveNight ? '🏮 You take a lantern, and night falls over the fortress for your walk. The ghost walk: seven stops – follow the waypoint.' : '🏮 You take a lantern. The ghost walk: seven stops round the fortress – follow the waypoint.') : '🏮 The history walk: seven stops round the fortress – follow the waypoint.', 6);
      arriveAt(0);
    }
    function endWalk(finished) {
      if (!walk) return;const n = walk.night;walk = null;if (giveNight) {giveNight();giveNight = null;}if (posts) {freeGroup(posts);posts = null;}freeLantern();freeGhost();hud('');if (ctx.waypoint) ctx.waypoint(null, null);
      if (finished) {const sv = K.save;sv.ghost.walks++;if (n) sv.ghost.nights++;else sv.ghost.days++;K.persist();if (ctx.earn) ctx.earn(75, n ? 'finished the Akershus ghost walk' : 'finished the Akershus history walk');if (ctx.markBadge) ctx.markBadge('ghostwalk');}
    }
    function arriveAt(i) {
      const s = GH.stops[i];story = `<b>🏮 ${esc(s.name)}</b><small>${esc(walk.night ? s.night : s.day)}</small>`;storyT = 14;
      if (walk.night && s.scare) scare(s);else if (s.quiet) sfx('shush', {gain: .3});else sfx('ding', {gain: .5});
      walk.i = i + 1;
      if (walk.i >= GH.stops.length) {walk.done = true;walk.endT = 10;return;}
      const nx = GH.stops[walk.i].at;if (ctx.waypoint) ctx.waypoint(nx[0], nx[1]);
    }
    // ---------------- A small, friendly scare ----------------
    function freeGhost() {if (ghost) {freeGroup(ghost.g);ghost = null;}}
    function scare(s) {
      freeGhost();const L = K.me(), at = s.at, k = s.scare;
      if (k === 'steps') {[0, .55, 1.1, 1.65].forEach(t => setTimeout(() => sfx('thud', {gain: .35}), t * 1000));return;}
      if (k === 'cannon') {sfx('thud', {gain: 1});}
      sfx('mystic', {gain: .8});if (k === 'laugh') setTimeout(() => sfx('shush', {gain: .6}), 600);
      const mat = new T.MeshBasicMaterial({color: 0xdfe9ff, transparent: true, opacity: 0, depthWrite: false}), g = new T.Group();
      if (k === 'dog') {
        const b = new T.Mesh(new T.BoxGeometry(1.3, .55, .5), mat);b.position.y = .85;g.add(b);const h = new T.Mesh(new T.BoxGeometry(.45, .4, .38), mat);h.position.set(.8, 1.15, 0);g.add(h);
        for (const [x, z] of [[-.5, -.18], [-.5, .18], [.5, -.18], [.5, .18]]) {const l = new T.Mesh(new T.BoxGeometry(.13, .6, .13), mat);l.position.set(x, .3, z);g.add(l);}
      } else if (k === 'cannon') {const p = new T.Mesh(new T.SphereGeometry(1.4, 12, 8), mat);p.position.y = 1.6;g.add(p);}
      else {const robe = new T.Mesh(new T.LatheGeometry([[0, 0], [.55, 0], [.42, .8], [.3, 1.4], [.24, 1.6], [0, 1.65]].map(([x, y]) => new T.Vector2(x, y)), 12), mat);g.add(robe);const hd = new T.Mesh(new T.SphereGeometry(.22, 10, 8), mat);hd.position.y = 1.78;g.add(hd);}
      // where it stands: a little ahead of you, toward the stop's post
      const dx = at[0] - L.x, ds = at[1] - L.s, d = Math.hypot(dx, ds) || 1, gx = L.x + dx / d * Math.min(9, d + 5), gs = L.s + ds / d * Math.min(9, d + 5);
      g.position.set(gx, yAt(gx, gs), gs);g.rotation.y = Math.atan2(L.x - gx, L.s - gs) - (k === 'dog' ? Math.PI / 2 : 0);K.root.add(g);
      ghost = {g, mat, t: 0, k, run: k === 'laugh' ? [dx / d, ds / d] : null};
    }
    function tickGhost(dt) {
      if (!ghost) return;ghost.t += dt;const t = ghost.t, a = t < .6 ? t / .6 : t < 1.6 ? 1 : Math.max(0, 1 - (t - 1.6) / 1.4);ghost.mat.opacity = .55 * a;
      ghost.g.position.y += Math.sin(t * 3) * .002;if (ghost.k === 'cannon') ghost.g.scale.setScalar(1 + t * .6);
      if (ghost.run) {ghost.g.position.x += ghost.run[0] * dt * 3;ghost.g.position.z += ghost.run[1] * dt * 3;}
      if (t > 3.1) freeGhost();
    }
    const tmp = {v: null, q: null};
    function holdLantern(camera) {
      if (!lantern || !camera) return;if (!tmp.v) {tmp.v = new T.Vector3();tmp.q = new T.Quaternion();}
      camera.getWorldQuaternion(tmp.q);tmp.v.set(.32, -.36, -.7).applyQuaternion(tmp.q);camera.getWorldPosition(lantern.position).add(tmp.v);
      if (K.root.parent || K.root.matrixWorld) {K.root.updateWorldMatrix(true, false);K.root.worldToLocal(lantern.position);}
      lantern.position.y += Math.sin(Date.now() / 260) * .01;
    }

    // ---------------- Prompts, the frame, the map ----------------
    function prompt() {
      const L = K.me();
      if (gate && Math.hypot(L.x - STAND[0], L.s - STAND[1]) < 2.6) {
        if (walk) return {text: '□ Stop the walk and hang the lantern back', act: () => {endWalk(false);ctx.notice('You hang the lantern back. Come again!', 3);}};
        if (night()) return {text: '□ Take a lantern: the ghost walk (7 stops)', act: () => startWalk(true)};
        // by day: the ghost walk too (it brings its own night), or the history walk
        return {text: '□ The walks round the fortress: the ghost walk or the history walk', act: () => K.menu.show({title: '🏮 Akershus festning · two walks, seven stops',
          items: [{text: 'The ghost walk', sub: 'Night falls over the fortress for your walk. The day comes back after it.', act: () => startWalk(true)},
            {text: 'The history walk', sub: 'The same seven stops by daylight.', act: () => startWalk(false)}, {text: 'Close'}]})};
      }
      return null;
    }
    let keepT = 0;
    function update(dt, camera, L) {
      keepT -= dt;
      if (keepT <= 0) {
        keepT = .6;const c = ring ? ring[0] : S0, d = Math.hypot(L.x - c[0], L.s - c[1]), dg = Math.hypot(L.x - S0[0], L.s - S0[1]);
        if (!castle && d < NEAR) buildCastle();else if (castle && d > FAR) freeCastle();
        if (!gate && dg < 220) buildGate();else if (gate && dg > 300 && !walk) freeGate();
      }
      if (!walk) return;
      if (Math.hypot(L.x - S0[0], L.s - S0[1]) > 420) {endWalk(false);ctx.notice('You left the fortress: the walk is over.', 4);return;}
      tickGhost(dt);holdLantern(camera);
      if (!walk.done) {const s = GH.stops[walk.i];if (Math.hypot(L.x - s.at[0], L.s - s.at[1]) < 5) arriveAt(walk.i);}
      storyT -= dt;
      const nx = !walk.done ? GH.stops[walk.i] : null, line = nx ? `<small>Next: stop ${walk.i + 1} of ${GH.stops.length}, ${esc(nx.name)} (${Math.round(Math.hypot(L.x - nx.at[0], L.s - nx.at[1]))} m)</small>` : '';
      hud(storyT > 0 ? story + line : `<b>🏮 ${walk.night ? 'Ghost walk' : 'History walk'}</b>${line}`);
      if (walk.done) {walk.endT -= dt;if (walk.endT <= 0) endWalk(true);}
    }
    function poi() {return [{x: STAND[0], s: STAND[1], label: 'Akershus festning: the ghost walk (at any time) and the history walk', glyph: '🏮', color: '#c62828', kind: 'ghostwalk'}];}
    return {poi, prompt, update, get busy() {return false;}, test: {get castle() {return castle;}, get walk() {return walk;}, get ghost() {return ghost;}, get gate() {return gate;}, STAND, ring, startWalk, endWalk, get borrowed() {return !!giveNight;}, arriveAt: i => walk && arriveAt(i), scare, buildCastle}};
  }
  return {create};
});

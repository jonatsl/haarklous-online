/* Lobby games (issue #257, ideas 36, 39, 40): tag and capture the flag in two real areas (Torshovdalen, Grünerløkka between
 * Birkelunden and Olaf Ryes plass), a scavenger hunt to six real places, and the Golden Cat heist with roles (safe-cracker,
 * lookout, driver) round Lilleborgbanen at Torshov. The rules are lobby-games.js (LobbyGames), the places lobby-games-data.js.
 *
 * GameLobbyGames.create({T, lib, scene, data, audio, store}) -> {ctx (filled in by game-main), poi(), prompt(player),
 *   input(dt, input) (the sign's menu), update(dt, camera), localState() -> {lg} | null, menu, busy, test}
 * ctx: player, camera, you(), now() (ms, the lobby clock), peers() (remotes), notice, earn, toWorld(x, s) -> {x, z},
 *   toLocal(x, z) -> {x, s}, groundAt(x, z), clear(x, z), move(p {x, z, y}, dx, dz) -> {x, z, y}, solids {add, remove},
 *   avatars (GameAvatars), vehicles(), occupied(i), waypoint(x, s), play(minigame), inWorld(x, s)
 * Starting: the lobby games signs (🏁 on the map) open a menu: start tag, capture the flag or a scavenger hunt, or join one that
 *   someone in the lobby started (from any sign). The heist starts at its red ring. Alone, each game has a version against the
 *   clock (the game's runners, a guard, or you do the heist's roles one after another).
 * Across the district (#319): each sign also starts tag (T) and capture the flag (C) across the whole district it stands in
 *   (lobby-games-data.js districts: the real OSM outline cut to the built map, two bases at opposite ends, the zone's middle); the
 *   outline (and tag's zone) is drawn on the big map and the minimap while such a game runs (overlay()). On foot only: you may get
 *   anywhere any way, but you take, carry and tag only on foot (get on anything with the flag and it goes home; in tag it counts as
 *   time as it).
 * Online: st.lg (see lobby-games.js); no server change.
 * Built only near: the signs and the heist's site office within 170 m (freed beyond 260 m); a game's flags, border posts, the
 *   game's runners, the patrol car and the police checks only while that game is on.
 */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
  const r2 = v => Math.round(v * 100) / 100;
  const TEAM = [{name: 'Red', css: '#ff6b5e', hex: 0xd83a2e}, {name: 'Blue', css: '#62a8ff', hex: 0x2a6fd6}];
  const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

  function create({T, lib, scene, data, audio, store}) {
    const LG = root.LobbyGames, D = data || root.LOBBY_GAMES;
    if (!LG || !D) return null;
    const ctx = {}, G = LG.GAMES, H = D.heist, HE = LG.HEIST;
    const sfx = (n, o) => audio && audio.sfx && audio.sfx(n, o);
    const nowS = () => (ctx.now ? ctx.now() : Date.now()) / 1000;
    const me = () => (ctx.you ? ctx.you() : 0) || 0;
    const W = (x, s) => ctx.toWorld(x, s), Lc = (x, z) => ctx.toLocal(x, z);
    const yAt = (x, z) => ctx.groundAt(x, z);
    let save = LG.readSave(store);const persist = () => {try {if (store) store.setItem(LG.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};
    const group = new T.Group();group.name = 'Lobby games';scene.add(group);
    // two entries on the job boards (oddjobs.js): the heist and the lobby games (✕ there sets a waypoint)
    {const OJ = root.OddJobs;if (OJ && OJ.OLD && OJ.BOARDS && !OJ.OLD.heist) {
      OJ.OLD.heist = {id: 'heist', icon: '🐈', name: 'The Golden Cat heist', where: 'Lilleborgbanen, Torshov (the red ring)', pay: '180 – 420 kr', hint: '✕ sets a waypoint to the red ring; □ there starts the heist.',
        text: 'Herr Grådig keeps the Golden Cat of the Torshov cat club in the safe of his site office. Crack the safe, keep a lookout for the police, drive the cat to Birkelunden. 1 – 4 players; alone you do the roles one after another.', go: () => {ctx.waypoint(...SIGNS[SIGNS.length - 1].at);ctx.notice('🐈 The Golden Cat: the waypoint shows the red ring at Lilleborgbanen. □ there starts the heist.', 5);}};
      OJ.OLD.lobbygames = {id: 'lobbygames', icon: '🏁', name: 'Lobby games: tag, flags, hunt', where: 'Torshovdalen and Grünerløkka (the purple signs)', pay: '15 – 80 kr', hint: '✕ sets a waypoint to the nearest lobby games sign; □ there starts a game.',
        text: 'Tag, capture the flag and a scavenger hunt to six real places – with everyone in your lobby, or alone against the clock.', go: () => {const L = myL(), s = SIGNS.filter(x => x.kind === 'games').sort((a, b) => Math.hypot(a.at[0] - L[0], a.at[1] - L[1]) - Math.hypot(b.at[0] - L[0], b.at[1] - L[1]))[0];ctx.waypoint(...s.at);ctx.notice(`🏁 Lobby games: the waypoint shows the sign at ${s.name}. □ there opens the games.`, 5);}};
      for (const [b, ids] of Object.entries({home: ['heist', 'lobbygames'], torshov: ['heist'], torshovparken: ['heist', 'lobbygames'], olafryes: ['lobbygames'], birkelunden: ['lobbygames'], sofienberg: ['lobbygames']})) {const B = OJ.BOARDS[b];if (B && Array.isArray(B.jobs)) for (const id of ids) if (!B.jobs.includes(id)) B.jobs.push(id);}
    }}
    // the local frame's axes in the world (a rotation): a step [dx, ds] -> world [dx, dz]
    let AX = null;const axes = () => {if (!AX) {const o = W(0, 0), a = W(1, 0), b = W(0, 1);AX = {xx: a.x - o.x, xz: a.z - o.z, sx: b.x - o.x, sz: b.z - o.z};}return AX;};
    const stepW = (dx, ds) => {const A = axes();return {x: dx * A.xx + ds * A.sx, z: dx * A.xz + ds * A.sz};};
    const yawOfLocal = (hx, hs) => {const d = stepW(hx, hs);return Math.atan2(-d.x, -d.z);};// a figure / camera facing that local way (faces -z)
    const placeAt = (o, x, s, lift = 0) => {const w = W(x, s);o.position.set(w.x, yAt(w.x, w.z) + lift, w.z);return o;};
    const myL = () => {const p = ctx.player;const l = Lc(p.x, p.z);return [l.x, l.s];};
    const onFoot = () => ctx.player && ctx.player.mode === 'foot';
    const mat = (p) => {const m = new T.MeshStandardMaterial(p);m.userData.noSnow = true;return m;};
    let candCache = null;
    const places = () => {if (!candCache) {const all = LG.decodePlaces(D.places);candCache = all.filter(p => !ctx.inWorld || ctx.inWorld(p.x, p.s));}return candCache;};

    // ---------------- Shared looks ----------------
    const M = {post: mat({color: 0x30343a, roughness: .5, metalness: .5}), ring: [mat({color: 0x8e24aa, emissive: 0x4a1060, roughness: .6}), mat({color: 0xc62828, emissive: 0x5a0d0d, roughness: .6}), mat({color: 0xf2c23a, emissive: 0x6a4a00, roughness: .5}), mat({color: 0x1e88e5, emissive: 0x0a3a66, roughness: .6})],
      team: TEAM.map(t => mat({color: t.hex, roughness: .7, side: T.DoubleSide})), tape: mat({color: 0xff7a1a, emissive: 0x3a1500, roughness: .6}), white: mat({color: 0xf2f2f0, roughness: .45}),
      dark: mat({color: 0x1c2026, roughness: .5}), yellow: mat({color: 0xe8e21a, roughness: .5}), blue: mat({color: 0x1b4fd6, roughness: .5}), tyre: mat({color: 0x151515, roughness: .9}),
      lamp: [new T.MeshBasicMaterial({color: 0x2f6bff}), new T.MeshBasicMaterial({color: 0x0b1530})], gold: mat({color: 0xe8b830, metalness: .9, roughness: .25, emissive: 0x2a1c00}),
      box: mat({color: 0x5e6b5a, roughness: .8, metalness: .2}), boxDark: mat({color: 0x3e4740, roughness: .8}), safe: mat({color: 0x2c3a46, metalness: .6, roughness: .35}), chrome: mat({color: 0xd8dde2, metalness: .95, roughness: .2}),
      wood: mat({color: 0x8a6440, roughness: .8}), cone: mat({color: 0xff5a14, roughness: .6})};
    const ringGeo = new T.TorusGeometry(1.5, .07, 8, 40);ringGeo.rotateX(Math.PI / 2);
    function canvasTex(w, h, draw) {const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;return t;}
    function signTex(lines, bg, fg) {
      return canvasTex(512, 320, (g, w, h) => {
        g.fillStyle = bg;g.fillRect(0, 0, w, h);g.strokeStyle = fg;g.lineWidth = 10;g.strokeRect(8, 8, w - 16, h - 16);g.fillStyle = fg;g.textAlign = 'center';g.textBaseline = 'middle';
        lines.forEach(([t, size], i) => {g.font = `bold ${size}px Arial, sans-serif`;g.fillText(t, w / 2, 60 + i * (h - 100) / Math.max(1, lines.length - 1));});
      });
    }
    // a sign on a post with a ring on the ground: the lobby games' (purple) and the heist's (red)
    function buildSign(x, s, kind) {
      const g = new T.Group();placeAt(g, x, s);
      const tex = kind === 'heist' ? signTex([['THE GOLDEN CAT', 52], ['a heist for 1 – 4', 34], ['safe-cracker · lookout · driver', 28], ['□ start or join', 30]], '#2a1b05', '#f2c23a')
        : signTex([['LOBBY GAMES', 56], ['tag · capture the flag', 34], ['scavenger hunt', 34], ['□ start or join', 30]], '#2b0f3a', '#f0d8ff');
      const pole = new T.Mesh(new T.CylinderGeometry(.05, .05, 2.4, 8), M.post);pole.position.set(-1.6, 1.2, 0);g.add(pole);
      const face = new T.Mesh(new T.BoxGeometry(1.4, .875, .05), [M.post, M.post, M.post, M.post, mat({map: tex, roughness: .7}), M.post]);face.position.set(-1.6, 2.0, .06);g.add(face);
      const ring = new T.Mesh(ringGeo, M.ring[kind === 'heist' ? 1 : 0]);ring.position.y = .06;g.add(ring);
      // turn the sign to face the street side a little (toward the arena's middle is fine; any fixed turn reads well)
      g.rotation.y = .5;group.add(g);g.traverse(o => {if (o.isMesh) o.castShadow = true;});
      return {g, own: [pole.geometry, face.geometry, face.material[4], tex]};
    }
    function freeBuilt(b) {if (!b) return;group.remove(b.g);for (const x of b.own) x.dispose();}

    // ---------------- The signs and the heist's site office (built near) ----------------
    const SIGNS = [...D.arenas.map((A, i) => ({kind: 'games', a: i, at: A.post, name: A.name})), {kind: 'heist', a: 0, at: H.ring, name: 'The Golden Cat'}];
    // (#319) the district a sign stands in, as an arena: its outline, bases, names and the sizes from its distances
    const DZ = (D.districts || []).map((d, i) => d && {...d, name: `the ${d.name} district`, short: d.name, post: (D.arenas[i] || D.arenas[0]).post, district: true,
      ctf: LG.ctfPlan(d.street), tag: LG.tagPlan(d.rmax)});
    const arenaOf = s => (G[s[1]] && G[s[1]].district ? DZ[s[2]] : null) || D.arenas[s[2]] || D.arenas[0];
    const km = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
    let spotsFixed = false;
    function fixSpots() {// a sign that would stand in something: the nearest free spot (the same on every computer: the same map)
      if (spotsFixed || !ctx.clear) return;spotsFixed = true;
      for (const S of SIGNS) {
        let best = S.at;
        outer: for (let r = 0; r <= 12; r += 1.5) for (let k = 0; k < (r ? 12 : 1); k++) {const x = S.at[0] + Math.cos(k * Math.PI / 6) * r, s = S.at[1] + Math.sin(k * Math.PI / 6) * r, w = W(x, s);if (ctx.clear(w.x, w.z)) {best = [x, s];break outer;}}
        S.at = best;
      }
    }
    function buildOffice() {
      // Herr Grådig's site office: a container in the site-hut yard, the door toward Per Kvibergs gate, the safe at the back wall
      const g = new T.Group(), o = H.office, toSt = [H.pickup[0] - o[0], H.pickup[1] - o[1]], n = Math.hypot(...toSt);
      const fx = toSt[0] / n, fs = toSt[1] / n;// local "front" (the door side)
      placeAt(g, o[0], o[1]);const fwd = stepW(fx, fs);g.rotation.y = Math.atan2(fwd.x, fwd.z);// the group's +z = the front
      const L = 6.0, Wd = 2.5, Hh = 2.6, t = .1, part = (w, h, d, x, y, z, m) => {const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);b.position.set(x, y, z);b.castShadow = b.receiveShadow = true;g.add(b);return b;};
      const base = yAt(g.position.x, g.position.z);void base;
      part(L, .25, Wd, 0, .05, 0, M.boxDark);// the floor on blocks (into the ground a little)
      part(L, t, Wd, 0, Hh, 0, M.box);// roof
      part(L, Hh - .2, t, 0, Hh / 2 + .05, -Wd / 2 + t / 2, M.box);// back wall
      part(t, Hh - .2, Wd - 2 * t, -L / 2 + t / 2, Hh / 2 + .05, 0, M.box);part(t, Hh - .2, Wd - 2 * t, L / 2 - t / 2, Hh / 2 + .05, 0, M.box);
      const door = 1.0, side = (L - door) / 2;// the front wall with a door gap in the middle
      part(side, Hh - .2, t, -(door / 2 + side / 2), Hh / 2 + .05, Wd / 2 - t / 2, M.box);part(side, Hh - .2, t, door / 2 + side / 2, Hh / 2 + .05, Wd / 2 - t / 2, M.box);
      part(door, .45, t, 0, Hh - .17, Wd / 2 - t / 2, M.box);
      part(.08, 2.05, .14, -door / 2 - .04, 1.12, Wd / 2 - .02, M.boxDark);part(.08, 2.05, .14, door / 2 + .04, 1.12, Wd / 2 - .02, M.boxDark);// door frame
      part(1.4, .06, .7, 1.7, .8, -.55, M.wood);part(.06, .7, .06, 1.1, .45, -.3, M.wood);part(.06, .7, .06, 2.3, .45, -.3, M.wood);part(.06, .7, .06, 1.1, .45, -.82, M.wood);part(.06, .7, .06, 2.3, .45, -.82, M.wood);// a desk
      const sign = canvasTex(256, 64, (c, w, h) => {c.fillStyle = '#e9e4d6';c.fillRect(0, 0, w, h);c.fillStyle = '#2a2a2a';c.font = 'bold 26px Arial, sans-serif';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText('H. GRÅDIG AS – KONTOR', w / 2, h / 2);});
      const plate = new T.Mesh(new T.BoxGeometry(1.6, .4, .03), [M.boxDark, M.boxDark, M.boxDark, M.boxDark, mat({map: sign, roughness: .6}), M.boxDark]);plate.position.set(0, Hh - .62, Wd / 2 + .02);g.add(plate);
      // the safe at the back wall, its door toward the room
      const safe = new T.Group();safe.position.set(-1.6, .18, -Wd / 2 + .48);g.add(safe);
      const body = new T.Mesh(new T.BoxGeometry(.75, .95, .7), M.safe);body.position.y = .475;body.castShadow = true;safe.add(body);
      const hinge = new T.Group();hinge.position.set(-.36, .5, .36);safe.add(hinge);
      const sdoor = new T.Mesh(new T.BoxGeometry(.68, .86, .05), M.safe);sdoor.position.set(.34, 0, .02);hinge.add(sdoor);
      const dial = new T.Group();dial.position.set(.34, .1, .06);hinge.add(dial);
      const disc = new T.Mesh(new T.CylinderGeometry(.11, .11, .03, 40), M.chrome);disc.rotation.x = Math.PI / 2;dial.add(disc);
      const dialTex = canvasTex(256, 256, (c, w) => {c.fillStyle = '#1a1d21';c.beginPath();c.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);c.fill();c.strokeStyle = '#e8e8e8';c.fillStyle = '#e8e8e8';c.textAlign = 'center';c.textBaseline = 'middle';c.font = 'bold 18px Arial, sans-serif';
        for (let i = 0; i < 40; i++) {const a = i / 40 * Math.PI * 2 - Math.PI / 2;c.lineWidth = i % 5 ? 2 : 4;c.beginPath();c.moveTo(w / 2 + Math.cos(a) * 118, w / 2 + Math.sin(a) * 118);c.lineTo(w / 2 + Math.cos(a) * (i % 5 ? 108 : 100), w / 2 + Math.sin(a) * (i % 5 ? 108 : 100));c.stroke();if (i % 5 === 0) c.fillText(String(i), w / 2 + Math.cos(a) * 84, w / 2 + Math.sin(a) * 84);}});
      const face = new T.Mesh(new T.CircleGeometry(.1, 40), new T.MeshStandardMaterial({map: dialTex, roughness: .4, metalness: .3}));face.position.z = .017;dial.add(face);
      const mark = new T.Mesh(new T.BoxGeometry(.012, .03, .01), M.cone);mark.position.set(.34, .225, .06);hinge.add(mark);
      const handle = new T.Mesh(new T.BoxGeometry(.04, .2, .04), M.chrome);handle.position.set(.56, -.15, .07);hinge.add(handle);
      // the Golden Cat inside (seen when the door opens)
      const cat = goldenCat();cat.position.set(0, .2, .05);cat.scale.setScalar(.85);safe.add(cat);
      group.add(g);
      const statics = new T.Group();for (const c of [...g.children]) if (c !== safe && c !== plate) statics.add(c);g.add(statics);
      if (lib && lib.mergeStatic) lib.mergeStatic(statics);
      // its walls for walking (the door gap stays open)
      const solid = (x0, z0, x1, z1) => ({points: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new T.Vector3(x, 0, z).applyMatrix4(g.matrixWorld)).map(v => ({x: v.x, z: v.z})), minY: g.position.y - .3, maxY: g.position.y + Hh + .1, kind: 'site office'});
      g.updateMatrixWorld(true);
      const solids = [solid(-L / 2, -Wd / 2, L / 2, -Wd / 2 + .12), solid(-L / 2, -Wd / 2, -L / 2 + .12, Wd / 2), solid(L / 2 - .12, -Wd / 2, L / 2, Wd / 2), solid(-L / 2, Wd / 2 - .12, -door / 2 - .05, Wd / 2), solid(door / 2 + .05, Wd / 2 - .12, L / 2, Wd / 2), solid(-1.98, -Wd / 2, -1.22, -Wd / 2 + .86)];
      if (ctx.solids) ctx.solids.add(solids);
      const own = [];g.traverse(o2 => {if (o2.isMesh) {own.push(o2.geometry);const ms = Array.isArray(o2.material) ? o2.material : [o2.material];for (const m2 of ms) if (!Object.values(M).flat().includes(m2)) own.push(m2);}});
      own.push(sign, dialTex);
      return {g, own: [...new Set(own)], solids, hinge, dial, cat, safeAt: () => {const v = new T.Vector3();dial.getWorldPosition(v);return v;}, front: () => {const v = new T.Vector3(0, 0, 1).applyQuaternion(g.quaternion);return v;}};
    }
    function goldenCat() {
      const c = new T.Group(), add = (geo, x, y, z) => {const m = new T.Mesh(geo, M.gold);m.position.set(x, y, z);c.add(m);return m;};
      add(new T.SphereGeometry(.09, 14, 10), 0, .09, 0).scale.set(1, 1.15, .9);add(new T.SphereGeometry(.065, 14, 10), 0, .23, .01);
      const ear = new T.ConeGeometry(.025, .05, 6);add(ear, -.035, .29, .01);add(ear, .035, .29, .01);
      const paw = add(new T.SphereGeometry(.025, 8, 6), .06, .27, .04);void paw;// one paw up: a waving cat
      const tail = add(new T.CylinderGeometry(.012, .016, .14, 6), -.08, .1, -.05);tail.rotation.z = .9;
      return c;
    }
    const built = {signs: SIGNS.map(() => null), office: null};
    let nearT = 0;
    function keepBuilt(cam) {
      fixSpots();
      SIGNS.forEach((S, i) => {const w = W(S.at[0], S.at[1]), d = Math.hypot(w.x - cam.x, w.z - cam.z);if (d < 170 && !built.signs[i]) built.signs[i] = buildSign(S.at[0], S.at[1], S.kind);else if (d > 260 && built.signs[i]) {freeBuilt(built.signs[i]);built.signs[i] = null;}});
      const w = W(H.office[0], H.office[1]), d = Math.hypot(w.x - cam.x, w.z - cam.z);
      if (d < 170 && !built.office) built.office = buildOffice();
      else if (d > 260 && built.office) {if (ctx.solids) ctx.solids.remove(built.office.solids);freeBuilt(built.office);built.office = null;}
    }

    // ---------------- The players in a game ----------------
    let mine = null, S = null;// mine: what you send (st.lg); S: the game on this computer
    function roster() {
      const list = [];
      if (mine) list.push({id: me(), name: 'You', p: myL(), ok: onFoot(), lg: LG.readLg(mine), self: true});
      for (const r of (ctx.peers ? ctx.peers() : [])) {
        const lg = LG.readLg(r.st && r.st.lg);if (!lg) continue;const l = Lc(r.pos.x, r.pos.z);
        list.push({id: r.id, name: r.name || 'A player', p: [l.x, l.s], ok: !!r.st && r.st.v === undefined && r.st.st !== 'drone', lg, r});
      }
      if (S && S.bots) for (const b of S.bots) list.push(b.m);
      return list;
    }
    const inSession = list => mine ? LG.members(list, mine.s[0]) : [];

    function start(g, a) {
      const others = ctx.peers ? ctx.peers().length : 0, now = nowS(), t0 = Math.ceil(now + (others ? 20 : 4));
      const s = [LG.newKey(), g, a, t0, (Math.random() * 4294967296) >>> 0];
      if (G[g].district) {const Z = DZ[a];s.push(g === 'T' ? Z.tag.dur : Z.ctf.dur);}// (#319) the round's length, in the session
      join(s);
      // (#317) this notice replaces the join notice, so a district game's says where the outline is here too
      if (others) ctx.notice(`${G[g].icon} ${G[g].name} starts in 20 s – the others in the lobby are asked to join.${S && S.dz ? ' ' + LG.outlineTip(S.dz.name, !!(ctx.minimap && ctx.minimap())) : ''}`, S && S.dz ? 8 : 5);
    }
    function join(s) {
      if (mine) leave('switch');
      const list = roster().filter(m => m.lg && m.lg.s[0] === s[0]);
      mine = {s: s.slice(), j: Math.round(nowS() * 10) / 10, n: (Math.random() * 1e6) | 0};ownKeys.add(s[0]);
      const wire = s[1], g = LG.baseOf(wire), A = arenaOf(s);// (#319) T / C play as t / c across a district (S.dz)
      S = {s, g, wire, dz: A.district ? A : null, a: s[2], A, solo: null, built: null, res: null, t: 0, said: new Set()};
      if (g === 't') mine.ti = 0;
      if (g === 'c') {mine.tm = LG.pickTeam(list);mine.cp = 0;}
      if (g === 'h') {mine.v = 0;S.list = LG.huntList(s[4], places(), (D.arenas[s[2]] || D.arenas[0]).post);}
      if (g === 'x') {mine.r = LG.roleFor(list, me());S.passes = LG.patrolPasses(s[4], s[3], G.x.dur, H.patrol);S.L = LG.routeLen(H.patrol);S.good = 0;S.bad = 0;S.tally = {};S.strikes = 0;S.warned = new Set();
        S.spans = LG.dangerSpans(H.patrol, S.passes, H.office);S.goodK = new Set();S.seenW = new Map();S.lost = 0;// (#315: good warnings by pass, the time lost to slow frames)
        S.route = [];for (let i = 0; i + 1 < (H.getaway || []).length; i += 2) S.route.push([H.getaway[i], H.getaway[i + 1]]);if (S.route.length < 2) S.route = [H.pickup, H.drop];S.routeCum = LG.routeLen(S.route);}
      sfx('ding', {gain: .5});
      // (#317) no waypoint to where you already stand (its "Waypoint reached." would cover the join notice at once)
      if (g === 't' || g === 'c') {const to = g === 'c' ? A.bases[mine.tm] : A.post, L = myL();if (Math.hypot(to[0] - L[0], to[1] - L[1]) > 10) ctx.waypoint(...to);}
      else if (g === 'x') ctx.waypoint(...H.ring);
      const role = g === 'x' ? ` You are the ${LG.ROLE[mine.r]}.` : g === 'c' ? ` You are on the ${TEAM[mine.tm].name.toLowerCase()} team.` : '';
      ctx.notice(`${G[wire].icon} ${S.dz ? `${G[g].name} across ${A.name}` : G[g].name}${g === 'h' || S.dz ? '' : ` · ${g === 'x' ? 'Lilleborgbanen, Torshov' : A.name}`}.${role}${S.dz ? ' ' + LG.outlineTip(A.name, !!(ctx.minimap && ctx.minimap())) : ''}`, S.dz ? 8 : 5);// (#317) once, where the outline is
    }
    const ownKeys = new Set();// (#317) the sessions you were in: no "started" notice for them
    function leave(why) {
      if (!S) {mine = null;return;}
      if (S.bots) for (const b of S.bots) {group.remove(b.av.group);b.av.dispose();}
      freeGame();
      if (ctx.player && ctx.player.mode === 'minigame' && (ctx.player.minigame === lookout || ctx.player.minigame === safeGame)) closeMg = why;
      mine = null;S = null;hudShow('');
    }
    let closeMg = null;

    // ---------------- Things that are there only while a game is on ----------------
    function buildGame() {
      if (S.built) return;const b = S.built = {g: new T.Group(), own: []};group.add(b.g);
      if (S.g === 't' || S.g === 'c') {
        S.posts = LG.borderPosts(S.A.poly, S.dz ? 6 : 4);
        const geo = new T.CylinderGeometry(.06, .06, 1.15, 6);geo.translate(0, .575, 0);b.own.push(geo);
        b.posts = new T.InstancedMesh(geo, M.tape, 140);b.posts.count = 0;b.posts.frustumCulled = false;b.g.add(b.posts);
        const cone = new T.ConeGeometry(.22, .45, 10);cone.rotateX(Math.PI);b.own.push(cone);b.it = new T.Mesh(cone, M.ring[1]);b.it.visible = false;b.g.add(b.it);
      }
      if (S.g === 'c') {
        const poleG = new T.CylinderGeometry(.035, .035, 2.6, 8);poleG.translate(0, 1.3, 0);const cloth = new T.PlaneGeometry(.9, .6, 6, 1);cloth.translate(.47, 2.25, 0);b.own.push(poleG, cloth);
        b.flags = [0, 1].map(k => {const f = new T.Group();f.add(new T.Mesh(poleG, M.post));const c = new T.Mesh(cloth, M.team[k]);f.add(c);f.userData.cloth = c;b.g.add(f);return f;});
        b.bases = [0, 1].map(k => {const r = new T.Mesh(ringGeo, M.team[k]);r.scale.setScalar(2.2);placeAt(r, S.A.bases[k][0], S.A.bases[k][1], .07);b.g.add(r);return r;});
      }
      if (S.g === 'x') {
        b.patrol = policeCar();b.patrol.visible = false;b.g.add(b.patrol);
        b.spot = new T.Mesh(ringGeo, M.ring[2]);placeAt(b.spot, H.lookout[0], H.lookout[1], .07);b.g.add(b.spot);
        b.pick = new T.Mesh(ringGeo, M.ring[3]);b.pick.scale.setScalar(3);placeAt(b.pick, H.pickup[0], H.pickup[1], .07);b.g.add(b.pick);
      }
      b.g.traverse(o => {if (o.isMesh && !o.isInstancedMesh) o.castShadow = true;});
    }
    function freeGame() {
      const b = S && S.built;if (!b) return;group.remove(b.g);if (b.posts) b.posts.dispose();for (const x of b.own) x.dispose();if (b.carGeo) for (const x of b.carGeo) x.dispose();S.built = null;
    }
    // a police car: white with the yellow and blue fields and a blue light bar (the bar blinks), for the patrol and the checks
    let carParts = null;
    function policeCar() {
      if (!carParts) {
        const box = (w, h, d, x, y, z) => {const g = new T.BoxGeometry(w, h, d);g.translate(x, y, z);return g;};
        const wheel = new T.CylinderGeometry(.33, .33, .22, 12);wheel.rotateZ(Math.PI / 2);
        carParts = [[box(1.75, .7, 4.3, 0, .62, 0), M.white], [box(1.6, .55, 2.2, 0, 1.24, -.2), M.dark], [box(1.77, .22, 1.6, 0, .78, .2), M.yellow], [box(1.77, .22, 1.2, 0, .78, -1.4), M.blue],
          [box(.5, .12, .3, -.3, 1.58, -.2), M.lamp[0]], [box(.5, .12, .3, .3, 1.58, -.2), M.lamp[1]],
          ...[[-.8, 1.35], [.8, 1.35], [-.8, -1.35], [.8, -1.35]].map(([x, z]) => {const g = wheel.clone();g.translate(x, .33, z);return [g, M.tyre];})];
      }
      const c = new T.Group();for (const [g, m] of carParts) c.add(new T.Mesh(g, m));c.userData.lamps = [c.children[4], c.children[5]];return c;
    }
    const blink = c => {const on = Math.floor(performance.now() / 180) % 2;c.userData.lamps[0].material = M.lamp[on];c.userData.lamps[1].material = M.lamp[1 - on];};

    // ---------------- The sign's menu ----------------
    const doc = typeof document !== 'undefined' ? document : null;
    const menuEl = doc ? Object.assign(doc.createElement('div'), {id: 'lgMenu', hidden: true}) : null;
    const hudEl = doc ? Object.assign(doc.createElement('div'), {id: 'lgHud', hidden: true}) : null;
    if (doc) {
      const css = doc.createElement('style');
      css.textContent = '#lgMenu{position:absolute;inset:0;display:grid;place-items:center;background:rgba(8,10,13,.55);color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif;z-index:6}#lgMenu[hidden],#lgHud[hidden]{display:none}#lgMenu small.join{color:#7be08a}#lgMenu small.leave{color:#ffd36a}'
        + '#lgHud{position:absolute;right:18px;top:120px;width:min(340px,calc(100% - 36px));display:grid;gap:3px;padding:10px 14px;border-radius:10px;background:var(--card,rgba(18,22,28,.82));color:#fff;pointer-events:none;font-size:14px;font-family:system-ui,Segoe UI,Arial,sans-serif;z-index:3}'
        + '#lgHud b{font-size:15px}#lgHud small{opacity:.78}#lgHud .big{font-size:22px;font-weight:800;letter-spacing:.04em}#lgHud .warn{color:#ff8a65;font-weight:800}#lgHud .ok{color:#7ee787}#lgHud .dial{font:800 34px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em}';
      doc.head.appendChild(css);
    }
    function mountUi(view) {if (menuEl && !menuEl.parentNode) (view || doc.body).append(menuEl);if (hudEl && !hudEl.parentNode) (view || doc.body).append(hudEl);}
    let hudHtml = '';
    function hudShow(h) {if (!hudEl) return;if (h === hudHtml) return;hudHtml = h;hudEl.innerHTML = h;hudEl.hidden = !h;}
    const menu = {open: false, sel: 0, stick: false, sign: null, items: [],
      show(sign) {
        this.sign = sign;const list = roster(), now = nowS(), items = [];
        if (mine) items.push({leave: true, text: `Leave ${LG.nounOf(mine.s[1], true)}${G[mine.s[1]].district ? ` across ${arenaOf(mine.s).name}` : ''}`});
        for (const e of LG.sessions(list, now, mine && mine.s[0])) {const g = e.s[1], P = LG.phase(e.s, now), Ar = arenaOf(e.s);items.push({join: e.s, text: LG.joinLine(e.host.name, g, Ar.name), sub: `${G[g].icon} ${e.count} playing · ${P.ph === 'count' ? `starts in ${Math.ceil(P.left)} s` : `${LG.clock(P.left)} left`}${g === 'h' || g === 'x' ? '' : ` · ${Ar.short || Ar.name}`}`});}
        if (sign.kind === 'heist') items.push({start: 'x', text: `${G.x.icon} Start the Golden Cat heist`});
        else {
          for (const g of ['t', 'c', 'h']) items.push({start: g, text: `${G[g].icon} Start ${LG.nounOf(g)} here`});
          const Z = DZ[sign.a];if (Z) for (const g of ['T', 'C']) items.push({start: g, text: `${G[g].icon} Start ${LG.nounOf(g)} across ${Z.name}`});// (#319)
        }
        this.items = items;this.sel = items.findIndex(i => !i.leave);if (this.sel < 0) this.sel = 0;this.open = true;if (menuEl) menuEl.hidden = false;this.render();sfx('click', {gain: .4});
      },
      close() {this.open = false;if (menuEl) menuEl.hidden = true;},
      render() {
        if (!menuEl) return;const it = this.items[this.sel] || {}, g = it.start || (it.join && it.join[1]), lonely = !(ctx.peers && ctx.peers().length);
        const list = this.items.map((x, i) => `<li class="${i === this.sel ? 'sel' : ''}">${x.leave ? '<small class="leave">LEAVE</small> ' : x.join ? '<small class="join">JOIN</small> ' : ''}${esc(x.text)}${x.sub ? `<br><small>${esc(x.sub)}</small>` : ''}</li>`).join('');
        let card = '';
        if (it.leave) card = `<h3>Leave the game</h3><p>You stop playing; the others play on.</p>`;
        else if (g) {
          const best = {t: save.best.tag, c: save.best.ctf, h: save.best.hunt, x: save.best.heistStars}[g], rec = save.games && save.games[g], recTxt = rec ? ` You: played ${rec[0]}, won ${rec[1]}.` : '';
          const Z = G[g].district ? DZ[it.join ? it.join[2] : this.sign.a] : null;
          if (Z) card = `<h3>${G[g].icon} ${esc(G[LG.baseOf(g)].name)} across ${esc(Z.name)}</h3><p>${esc(G[g].text)}</p><p>`
            + (g === 'C' ? `Bases: <b>${esc(Z.baseNames[0])}</b> (red) and <b>${esc(Z.baseNames[1])}</b> (blue), ${km(Z.straight)} apart (${km(Z.street)} by the streets). First to ${Z.ctf.target} · ${LG.clock(Z.ctf.dur)} on the clock.`
              : `The whole district, ${LG.clock(Z.tag.dur)}. The zone shrinks to ${LG.DIST.zoneMin} m round ${esc(Z.centreName)}; the one who is it gets the nearest player's direction every ${LG.DIST.ping} s.`)
            + `</p><p class="dim">On foot: get there any way you like, but you ${g === 'C' ? 'take, carry and tag' : 'tag and are tagged'} only on foot${g === 'C' ? ' – get on a bike, a scooter, a board or into a car with the flag and it goes home' : ' – riding anything counts as time as it'}. The outline is on the map while you play.${lonely ? ` Alone: ${esc(G[g].solo)}` : ''}${recTxt}</p>`;
          else
          card = `<h3>${G[g].icon} ${esc(G[g].name)}</h3>` + (g === 'x' ? `<p>Herr Grådig "found" the Golden Cat from the Torshov cat club and keeps it in the safe of his site office at Lilleborgbanen. Take it back to Birkelunden.</p><p><b>Safe-cracker</b>: turn the dial and feel for the clicks. <b>Lookout</b>: watch the street from the yellow ring and warn when the police car comes. <b>Driver</b>: bring a car to the blue ring and drive the crew to Birkelunden before the time runs out – round the police checks. The cat counts only in the driver's car.</p><p class="dim">With friends: each takes a role (in the order you join). Alone: you do the roles one after another.${best ? ` Your best: ${'★'.repeat(best)}` : ''}${recTxt}</p>`
            : `<p>${esc(G[g].text)}</p><p class="dim">${lonely ? `Alone: ${esc(G[g].solo)}` : 'Everyone in the lobby can join from any lobby games sign.'}${g === 'h' ? ' The six places are round this sign (within 1 km).' : ` Area: ${esc(this.sign.kind === 'heist' ? '' : D.arenas[it.join ? it.join[2] : this.sign.a].name)}.`}${best ? ` Your best alone: ${LG.clock(best)}.` : ''}${recTxt}</p>`);
        }
        menuEl.innerHTML = `<div class="ar-m"><header>${this.sign.kind === 'heist' ? 'THE GOLDEN CAT' : 'LOBBY GAMES · ' + esc(this.sign.name.toUpperCase())}</header><div class="ar-mb"><ul>${list}</ul><section>${card}</section></div><footer>↑↓ choose · ✕ / Space ${it.leave ? 'leave' : it.join ? 'join' : 'start'} · ○ / C close</footer></div>`;
      },
      pick() {
        const it = this.items[this.sel];this.close();if (!it) return;
        if (it.leave) {leave('left');ctx.notice('You left the game.', 3);return;}
        if (it.join) {join(it.join);return;}
        if (it.start) start(it.start, this.sign.kind === 'heist' ? 0 : this.sign.a);
      },
      input(input) {
        const p = input.pressed, y = input.move.y, n = this.items.length;let step = 0;
        if (p.has('up') || (y < -.5 && !this.stick)) step = -1;if (p.has('down') || (y > .5 && !this.stick)) step = 1;this.stick = Math.abs(y) > .5;if (input.mouse && input.mouse.wheel) step = Math.sign(input.mouse.wheel);
        if (step && n) {this.sel = (this.sel + step + n) % n;this.render();sfx('click', {gain: .2});}
        if (p.has('cross') || p.has('enter')) this.pick();else if (p.has('circle') || p.has('options') || p.has('square')) this.close();
        input.move.x = input.move.y = 0;input.look.x = input.look.y = 0;if (input.mouse) input.mouse.dx = input.mouse.dy = 0;input.r2 = input.l2 = 0;
        for (const k of ['cross', 'square', 'circle', 'triangle', 'up', 'down', 'left', 'right', 'reload', 'options', 'l3', 'touchpad', 'phone']) p.delete(k);
      }};

    // ---------------- Prompts ----------------
    function prompt(pl) {
      if (!pl || pl.mode !== 'foot') return null;
      const L = myL();
      for (const sg of SIGNS) if (Math.hypot(L[0] - sg.at[0], L[1] - sg.at[1]) < 2.4) {
        const others = LG.sessions(roster(), nowS(), mine && mine.s[0]), n = others.length;
        return {text: sg.kind === 'heist' ? `□ The Golden Cat heist${n ? ` (${n} game${n > 1 ? 's' : ''} to join)` : ''}` : `□ Lobby games: tag, capture the flag, scavenger hunt${n ? ` · ${n} to join` : ''}`, act: () => menu.show(sg)};
      }
      if (S && S.g === 'x' && !S.res) {
        const role = mine.r, x = heistX(), opened = x && x[0] >= 2;
        if (!opened && (role === 'l' || (S.solo && S.step === 'look')) && Math.hypot(L[0] - H.lookout[0], L[1] - H.lookout[1]) < 2.2) return {text: '□ Take the lookout spot', act: () => ctx.play(lookout)};
        if (!opened && role === 'c' && (!S.solo || S.step === 'crack') && built.office) {const v = built.office.safeAt(), d = Math.hypot(v.x - pl.x, v.z - pl.z);if (d < 1.6) return {text: '□ Crack the safe', act: () => ctx.play(safeGame)};}
      }
      return null;
    }
    function input(dt, inp) {if (menu.open) {menu.input(inp);return true;}return false;}

    // ---------------- The lookout and the safe (two small minigames) ----------------
    const lookout = {name: 'Lookout', walk: null, music: null};
    lookout.start = () => {const w = W(H.lookout[0], H.lookout[1]);S.lk = {yaw0: null};sfx('click');return {x: w.x, z: w.z, y: yAt(w.x, w.z), yaw: yawOfLocal(H.office[0] - H.lookout[0], H.office[1] - H.lookout[1])};};
    lookout.update = (dt, inp) => {
      if (closeMg || !S || S.g !== 'x') {const why = closeMg;closeMg = null;return {done: why === 'switch' ? 'Off to another game.' : 'The heist is over.'};}
      if (inp.cancel) return {done: 'You left the lookout spot.'};
      if (heistX() && heistX()[0] >= 2) return {done: 'The safe is open – get to the car!'};
      const now = nowS(), raw = inp.raw || {pressed: new Set()}, w = W(H.lookout[0], H.lookout[1]), y = yAt(w.x, w.z) + 2.9;// on the wall by the footpath
      if ((raw.pressed && raw.pressed.has('cross')) || inp.release) {
        if (raw.pressed) raw.pressed.delete('cross');
        if (now - (S.lastWarn || 0) > 2) {
          // (#315: the warning is about the pass whose danger comes next, by its number, so an early one never blocks the next pass)
          S.lastWarn = now;const w = LG.warnFor(S.spans, now), kind = LG.warnKind(S.spans, S.passes, now);
          if (w.good && !S.warned.has(w.k)) {S.warned.add(w.k);S.good++;S.flash = ['ok', 'Good warning! The crew hides until it has gone.'];sfx('ding', {gain: .5});}
          else if (w.good) S.flash = ['ok', 'They heard you the first time.'];
          // (#317) too early, or the car drives away: the crew does not hide (it keeps working); a false alarm: they hide 9 s
          else {S.bad++;S.tally[kind] = (S.tally[kind] || 0) + 1;S.flash = ['warn', {late: 'Too late – it is already here! The crew hides.', early: 'Too early – the crew keeps working. Warn when it is nearly at the corner.', gone: 'It is driving away – the crew keeps working.', none: `Nothing there – a false alarm: the crew hides for ${HE.hide} s.`}[kind]];sfx('beep', {gain: .4});}
          S.flashT = 2.5;mine.w = [S.good + S.bad, r2(now)];
        }
      }
      const dir = new T.Vector3(-Math.sin(inp.aimYaw) * Math.cos(inp.aimPitch), Math.sin(inp.aimPitch), -Math.cos(inp.aimYaw) * Math.cos(inp.aimPitch));
      const pos = new T.Vector3(w.x, y, w.z);return {camera: {x: pos.x, y: pos.y, z: pos.z, lookAt: pos.clone().add(dir)}};
    };
    const safeGame = {name: 'The safe', walk: null, music: null};
    safeGame.start = () => {
      if (!S.safe) S.safe = new LG.Safe(S.s[4]);S.sk = {yaw0: null, last: Math.round(S.safe.pos), felt: 0};if (!S.crack0) {S.crack0 = nowS();S.crackLost0 = S.lost || 0;}
      const o = built.office, v = o.safeAt(), f = o.front(), st = {x: v.x + f.x * .9, z: v.z + f.z * .9};
      return {x: st.x, z: st.z, y: yAt(st.x, st.z) + .05, yaw: Math.atan2(f.x, f.z)};
    };
    safeGame.update = (dt, inp) => {
      if (closeMg || !S || S.g !== 'x' || !built.office) {closeMg = null;return {done: 'The heist is over.'};}
      if (inp.cancel) return {done: 'You stepped back from the safe.'};
      const Sf = S.safe, raw = inp.raw || {pressed: new Set()}, now = nowS();
      if (S.sk.yaw0 === null) S.sk.yaw0 = inp.aimYaw;
      let d = -(inp.aimYaw - S.sk.yaw0) * 7;S.sk.yaw0 = inp.aimYaw;d += (inp.move ? (Math.abs(inp.move.x) > .2 ? inp.move.x : 0) : 0) * dt * 3;
      if (Math.abs(d) > 1e-4 && !Sf.open) {
        Sf.turn(d);const n = Math.round(Sf.pos);if (n !== S.sk.last) {S.sk.last = n;sfx('click', {gain: .06});}
        const f = Sf.feel();if (f === 1 && S.sk.felt !== 1) {sfx('thud', {gain: .5});S.sk.shake = .25;}S.sk.felt = f;
        // turning while the patrol is close: they hear it
        const P = LG.patrolAt(H.patrol, S.passes, now, S.L);
        if (LG.danger(P, H.office) && Math.abs(d) > .02 && now - (S.struck || 0) > 5) {S.struck = now;S.strikes++;S.flash = ['warn', `The patrol heard the dial! (${S.strikes} of ${HE.strikes})`];S.flashT = 3;sfx('beep', {gain: .6});}
      }
      if (((raw.pressed && raw.pressed.has('cross')) || inp.release) && !Sf.open) {
        if (raw.pressed) raw.pressed.delete('cross');const r = Sf.set();
        if (r.ok) {sfx('ding', {gain: .5});S.flash = ['ok', r.open ? 'Click-click-CLUNK. It opens!' : `Number ${r.step} of 3 – now turn the ${Sf.want > 0 ? 'right way (clockwise)' : 'other way (anticlockwise)'}`];}
        else {sfx('scrape', {gain: .4});S.flash = ['warn', 'Not it. Feel for the click, then ✕ / R2.'];}
        S.flashT = 2.5;
      }
      if (S.sk.shake > 0) S.sk.shake -= dt;
      const o = built.office, b = built.office.dial;b.rotation.z = -Sf.pos / 40 * Math.PI * 2 + (S.sk.shake > 0 ? Math.sin(now * 90) * .01 : 0);
      if (Sf.open) {o.hinge.rotation.y = Math.min(1.9, o.hinge.rotation.y + dt * 1.5);if (o.hinge.rotation.y >= 1.9) {opened(now);return {done: 'You have the Golden Cat! Out to the car!'};}}
      const v = o.safeAt(), f = o.front(), cam = new T.Vector3(v.x + f.x * .55, v.y + .12, v.z + f.z * .55);
      return {camera: {x: cam.x, y: cam.y, z: cam.z, lookAt: new T.Vector3(v.x, v.y - .05, v.z)}};
    };
    // the safe is open: the getaway starts (the safe-cracker carries the cat and keeps the heist's state)
    function opened(now) {
      if (mine.x && mine.x[0] >= 2) return;
      // (#315) the time from the street route; the crack time without the time lost to slow frames; the good warnings so far (no
      // warning can come after this); all in x, so every computer works out the same stars and pay
      const board = Math.max(Math.hypot(H.lookout[0] - H.pickup[0], H.lookout[1] - H.pickup[1]), Math.hypot(H.office[0] - H.pickup[0], H.office[1] - H.pickup[1])), time = LG.getawayTime(S.routeCum[S.routeCum.length - 1], board);
      S.crack = Math.max(0, now - (S.crack0 || now) - ((S.lost || 0) - (S.crackLost0 || 0)));
      mine.x = [2, S.strikes, r2(now), r2(now + time), 0, 0, Math.round(S.crack), S.goodK.size, 2];S.step = 'drive';S.spot = new Set();
      const drv = !S.solo && LG.members(roster(), mine.s[0]).find(m => m.lg.r === 'd' && !m.self);
      ctx.notice(`🐈 The Golden Cat is yours! Get it to ${H.dropName} in ${LG.clock(time)} – round the police checks. ${drv ? `Ride in ${drv.name}'s car (the driver).` : 'Any car will do.'}`, 7);
      ctx.waypoint(...H.drop);sfx('cheer', {gain: .5});
    }
    // the heist's state, from the safe-cracker (you, or the one in your game)
    function heistX(list) {if (!S || S.g !== 'x') return null;if (mine && mine.r === 'c') return mine.x || null;const c = LG.members(list || roster(), mine.s[0]).find(m => m.lg.r === 'c');return c ? c.lg.x || null : null;}

    // ---------------- Every frame ----------------
    let lastSessions = new Set(), invT = 0, hudT = 0, lastPn = 0;
    function update(dt, camera) {
      // (#315) the time this computer's game lost to slow frames (game-main caps a frame at 0.05 s): the heist's getaway clock and
      // crack time make up for it; at most 0.2 s a frame, so a pause or a hidden tab does not count
      {const pn = performance.now(), real = lastPn ? Math.min(.25, (pn - lastPn) / 1000) : dt;lastPn = pn;if (S && (S.g === 'x' || S.dz)) S.lost = (S.lost || 0) + Math.max(0, real - dt);}
      if ((nearT -= dt) <= 0) {nearT = .5;keepBuilt(camera.position);}
      // invitations: a game someone else started
      if ((invT -= dt) <= 0) {
        invT = 1;const ses = LG.sessions(roster(), nowS(), mine && mine.s[0]), keys = new Set(ses.map(e => e.key));
        // (#317) never for a game you were in yourself (you just left it; it is listed until its players' "over" mark arrives)
        for (const e of LG.invites(ses, lastSessions, ownKeys)) {const g = e.s[1], Ar = arenaOf(e.s);ctx.notice(`${G[g].icon} ${LG.startedLine(e.host.name, g, Ar.name)}${g === 'x' ? ' (the heist ring at Lilleborgbanen)' : g === 'h' || G[g].district ? '' : ` at ${Ar.name}`} – join at any lobby games sign (🏁 on the map).`, 7);sfx('beep', {gain: .3});}
        lastSessions = keys;
      }
      if (!S) return;
      const now = nowS(), list = roster(), mem = inSession(list);
      // (#319) across a district: the clock adds the slowest player's time lost to slow frames (st.lg.sl, counted from the start)
      S.extra = S.dz ? LG.slowOf(mem) : 0;
      const P = LG.phase(S.s, now, S.extra);
      if (S.dz && P.ph === 'play' && !S.res) {if (S.lost0 === undefined) S.lost0 = S.lost || 0;mine.sl = r2((S.lost || 0) - S.lost0);}
      if (S.flashT > 0) S.flashT -= dt;
      if (P.ph === 'count' && S.g === 'x' && mine.r && mem.length > 1) {// (#315) two who joined at once: settle the roles the same way everywhere
        const r = LG.settleRoles(mem).get(me());if (r && r !== mine.r) {mine.r = r;ctx.notice(`🐈 Two of you joined at the same moment – you are now the ${LG.ROLE[r]}.`, 5);}
      }
      if (P.ph === 'play' && S.solo === null) {S.solo = mem.filter(m => !m.bot).length <= 1;startPlay(mem, now);}
      if (S.res) {S.res.t -= dt;if (S.res.t <= 0) leave('done');else hudShow(S.res.html);return;}
      // a game with others: when all of them have left (5 s, so a short drop-out does not end it), it ends cleanly for you
      if (P.ph === 'play' && S.solo === false) {
        S.aloneT = mem.some(m => !m.self && !m.bot) ? 0 : (S.aloneT || 0) + dt;
        if (S.aloneT > 5) {if (ctx.player && ctx.player.mode === 'minigame' && (ctx.player.minigame === lookout || ctx.player.minigame === safeGame)) closeMg = 'left';return finish(`<b>${G[S.g].icon} ${esc(G[S.g].name)}</b><span>Everyone else left – the game is over.</span>`, 0);}
      }
      buildGame();
      if (S.g === 't') tagTick(dt, now, P, mem, list);
      else if (S.g === 'c') ctfTick(dt, now, P, mem, list);
      else if (S.g === 'h') huntTick(dt, now, P, mem);
      else heistTick(dt, now, P, mem, list);
      if (S && S.built && S.built.posts && (hudT -= dt) <= 0) {hudT = .4;postsNear();}
    }
    function startPlay(mem, now) {
      if (S.g === 't') {
        if (!mem.some(m => m.lg.it)) mine.it = [1, S.solo ? me() : LG.firstIt(S.s[4], mem.filter(m => m.lg.j <= S.s[3] + .5).map(m => m.id)), S.s[3], null];
        if (S.solo) makeBots(3, 'runner');
        sfx('cheer', {gain: .4});
      }
      if (S.g === 'c' && S.solo) makeBots(1, 'guard');
      if (S.g === 'x') {S.step = S.solo ? 'look' : mine.r === 'c' ? 'crack' : mine.r === 'l' ? 'look' : 'car';S.crack0 = null;
        if (S.solo) {ctx.waypoint(...H.lookout);ctx.notice('First the lookout: go to the yellow ring and watch for the police car (two passes).', 6);}
        else if (mine.r === 'l') {ctx.waypoint(...H.lookout);ctx.notice('You are the lookout: the yellow ring, □ – watch for the police car and warn with ✕ / R2.', 6);}
        else if (mine.r === 'c') {ctx.waypoint(...H.office);ctx.notice('You are the safe-cracker: into the site office, □ at the safe. Stop turning when the lookout warns!', 6);}
        else {const c = nearestCar(H.pickup);if (c) ctx.waypoint(c.s[0], c.s[1]);ctx.notice('You are the driver: take a car (the waypoint) and wait in it at the blue ring behind the site office.', 6);}
      }
      if (S.g === 'h') ctx.notice('Go! Six real places – the list is on the right; they are on the big map too.', 5);
    }
    function nearestCar(at) {
      const vs = ctx.vehicles ? ctx.vehicles() : [];let best = null, bd = 600;
      vs.forEach((v, i) => {if (!v || v.kind !== 'car' || v.aircraft || (ctx.occupied && ctx.occupied(i))) return;const l = Lc(v.x, v.z), d = Math.hypot(l.x - at[0], l.s - at[1]);if (d < bd) {bd = d;best = {v, s: [l.x, l.s], d};}});
      return best;
    }
    // ---- the game's runners and guard ----
    function makeBots(n, kind) {
      const rand = LG.rng(S.s[4] ^ 77), A = S.A, names = kind === 'guard' ? ['Vakt-Viggo'] : ['Mia', 'Sander', 'Tora'];S.bots = [];
      for (let i = 0; i < n; i++) {
        let p = kind === 'guard' ? A.bases[1].slice() : null;
        for (let k = 0; !p && k < 200; k++) {const q = [A.bases[0][0] + (rand() - .5) * 160, A.bases[0][1] + (rand() - .5) * 160], w = W(q[0], q[1]);if (LG.inPoly(q, A.poly) && Math.hypot(q[0] - myL()[0], q[1] - myL()[1]) > 25 && (!ctx.clear || ctx.clear(w.x, w.z))) p = q;}
        if (!p) p = A.bases[i % 2].slice();
        const av = ctx.avatars.avatar(3 + i, names[i]);group.add(av.group);const w = W(p[0], p[1]);
        const b = {i, kind, x: p[0], s: p[1], y: yAt(w.x, w.z), av, out: false, m: {id: -1 - i, name: names[i], p, ok: true, bot: true, lg: null}};S.bots.push(b);
        if (kind === 'guard') {const a = A.bases[1], c = A.bases[0], d = Math.hypot(c[0] - a[0], c[1] - a[1]);b.home = [a[0] + (c[0] - a[0]) / d * 14, a[1] + (c[1] - a[1]) / d * 14];b.x = b.home[0];b.s = b.home[1];}
      }
    }
    function botsTick(dt, chaseTo, zone = null) {
      const L = myL();
      for (const b of S.bots) {
        let st = [0, 0], speed = 0;
        if (!b.out) {
          if (b.kind === 'runner') st = LG.fleeStep(b, L, S.A.poly, dt, 5.0, zone);
          else if (chaseTo) st = LG.chaseStep(b, chaseTo, dt, 5.4);
          else st = LG.chaseStep(b, b.home, dt, 2.2);
          const d = stepW(st[0], st[1]), w = W(b.x, b.s), r = ctx.move ? ctx.move({x: w.x, z: w.z, y: b.y}, d.x, d.z) : {x: w.x + d.x, z: w.z + d.z, y: b.y};
          const l = Lc(r.x, r.z);speed = Math.hypot(l.x - b.x, l.s - b.s) / Math.max(dt, 1e-3);b.x = l.x;b.s = l.s;b.y = r.y !== undefined ? r.y : yAt(r.x, r.z);
          if (Math.hypot(st[0], st[1]) > 1e-3) b.yaw = yawOfLocal(st[0], st[1]);
        }
        const w = W(b.x, b.s);b.av.group.position.set(w.x, b.y, w.z);b.av.group.rotation.set(0, b.yaw || 0, 0);
        b.av.pose({stance: b.out ? 'crouch' : 'stand', speed: b.out ? 0 : speed, dt});b.av.update(dt, ctx.camera, true);
        b.m.p = [b.x, b.s];
      }
    }
    // ---- the border posts within 60 m of you ----
    const _m4 = new T.Matrix4();
    function postsNear() {
      const b = S.built, L = myL();let n = 0;
      for (const p of S.posts) {if (n >= 140) break;if (Math.abs(p[0] - L[0]) > 60 || Math.abs(p[1] - L[1]) > 60) continue;const w = W(p[0], p[1]);_m4.makeTranslation(w.x, yAt(w.x, w.z) - .05, w.z);b.posts.setMatrixAt(n++, _m4);}
      b.posts.count = n;b.posts.instanceMatrix.needsUpdate = true;
    }
    const whereText = (from, to) => {const dx = to[0] - from[0], ds = to[1] - from[1], d = Math.hypot(dx, ds), a = Math.atan2(dx, -ds), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;return d < 8 ? 'right here' : `${d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'} ${COMPASS[k]}`;};
    const posOf = m => m.self ? myL() : m.p;
    const worldOf = m => {if (m.self) {const p = ctx.player;return new T.Vector3(p.x, p.feet !== undefined ? p.feet : yAt(p.x, p.z), p.z);}if (m.bot) {const b = S.bots[-m.id - 1];return b.av.group.position.clone();}return m.r ? m.r.pos.clone() : null;};
    const flash = () => S.flashT > 0 && S.flash ? `<span class="${S.flash[0]}">${esc(S.flash[1])}</span>` : '';
    // (#319) tag across a district: the zone shrinks round the district's middle
    const zoneNow = now => S.dz && S.g === 't' ? {c: S.dz.centre, r: LG.zoneR(S.dz.rmax, Math.max(0, now - S.s[3]), LG.durOf(S.s) + (S.extra || 0))} : null;
    // (#319) the time added to a district game's clock for slow frames, when it is worth saying
    const slowNote = () => S.dz && S.extra >= 5 ? `<small>+${Math.round(S.extra)} s on the clock: a game here ran below 20 fps</small>` : '';
    const outOfArea = now => !LG.inArea(myL(), S.A.poly, zoneNow(now));

    // ---- Tag ----
    function tagTick(dt, now, P, mem) {
      const b = S.built;let html = `<b>${G.t.icon} Tag · ${esc(S.A.name)}</b>`;
      if (P.ph === 'count') {hudShow(html + `<span class="big">${Math.ceil(P.left)}</span><small>${mem.length} playing · get into the area (${S.dz ? 'the outline on the map' : 'orange posts'}) · ${esc(G[S.wire].text)}</small>`);return;}
      if (S.solo) return soloTag(dt, now, P, html);
      const claim = LG.itNow(mem);if (claim && (!mine.it || claim[0] !== mine.it[0] || claim[1] !== mine.it[1])) {if (mine.it && claim[1] === me() && mine.it[1] !== me()) {ctx.notice('You are IT! Touch someone.', 3);sfx('beep', {gain: .6});}mine.it = claim.slice();}
      const out = outOfArea(now) || !onFoot(), zone = zoneNow(now);
      if (P.ph === 'play') {
        mine.ti = r2((mine.ti || 0) + LG.tagTime(!!claim && claim[1] === me(), out, dt));// (#317) once, not twice when it and out
        if (claim && claim[1] === me() && onFoot()) {const v = LG.tagTry(me(), claim, myL(), mem.filter(m => !m.self), now);if (v !== null) {mine.it = LG.passIt(claim, v, now);sfx('thud', {gain: .6});const who = mem.find(m => m.id === v);ctx.notice(`Tagged ${who ? who.name : 'them'}! Run!`, 2);}}
      }
      const itM = claim && mem.find(m => m.id === claim[1]);
      if (b && b.it) {b.it.visible = !!itM && !itM.self;if (itM && !itM.self) {const w = worldOf(itM);if (w) {b.it.position.set(w.x, w.y + 2.35 + Math.sin(now * 4) * .08, w.z);b.it.rotation.y = now * 2;}}}
      const board = LG.tagBoard(mem);
      if (P.ph === 'end') {
        const win = board[0], mineWon = win && win.id === me();
        const pay = S.dz ? S.dz.tag.pay : [50, 15];
        return finish(`<b>${G.t.icon} Tag – over${S.dz ? ` · ${esc(S.dz.short)}` : ''}</b><span class="big">${mineWon ? 'You win!' : `${esc(win ? win.name : '')} wins`}</span>${board.map((e, i) => `<small>${i + 1}. ${esc(e.name)}: ${e.v.toFixed(1)} s as it</small>`).join('')}`, mineWon ? pay[0] : pay[1], mineWon ? 'Tag: you won' : 'Tag', {won: mineWon});
      }
      const iAm = claim && claim[1] === me(), frozen = iAm && now - claim[2] < LG.TAG.freeze;
      // (#319) across a district: the one who is it gets the nearest player's direction every few seconds (a ping)
      let ping = '';
      if (S.dz && iAm) {
        if (!S.ping || now - S.ping.t >= LG.DIST.ping) {const near = mem.filter(m => !m.self).map(m => ({m, d: Math.hypot(posOf(m)[0] - myL()[0], posOf(m)[1] - myL()[1])})).sort((a, c) => a.d - c.d)[0];S.ping = {t: now, txt: near ? `${esc(near.m.name)}: ${whereText(myL(), posOf(near.m))}` : ''};if (near) sfx('click', {gain: .3});}
        if (S.ping.txt) ping = `<span>📡 Nearest: ${S.ping.txt} <small>(ping every ${LG.DIST.ping} s)</small></span>`;
      }
      html += `<span class="big">${LG.clock(P.left)}</span>` + (iAm ? `<span class="warn">YOU ARE IT${frozen ? ` – wait ${Math.ceil(LG.TAG.freeze - (now - claim[2]))}` : ' – touch someone!'}</span>` : itM ? `<span>${esc(itM.name)} is it · ${whereText(myL(), posOf(itM))}</span>` : '<span>…</span>') + ping
        + zoneLine(zone)
        + (out ? `<span class="warn">${S.dz ? 'Out of the zone or not on foot' : 'Out of the area or not on foot'}: it counts as time as it!</span>` : '') + slowNote()
        + board.map(e => `<small>${esc(e.name)} ${e.v.toFixed(0)} s</small>`).join(' · ') + '<small>Least time as it wins · leave at any lobby games sign</small>';
      hudShow(html);
    }
    // (#319) the zone line of tag across a district (who is where: you)
    const zoneLine = zone => zone ? `<span>The zone: ${km(zone.r)} round ${esc(S.dz.centreName)}${zone.r > LG.DIST.zoneMin + 1 ? ` · shrinking to ${LG.DIST.zoneMin} m` : ''} · you: ${LG.inArea(myL(), S.A.poly, zone) ? 'inside' : `outside, ${km(Math.max(0, Math.hypot(myL()[0] - zone.c[0], myL()[1] - zone.c[1]) - zone.r))} out`}</span>` : '';
    function soloTag(dt, now, P, html) {
      const zone = zoneNow(now);botsTick(dt, null, zone);// (#317) across a district the runners keep inside the shrinking zone
      const L = myL();
      for (const b of S.bots) if (!b.out && onFoot() && Math.hypot(b.x - L[0], b.s - L[1]) < LG.TAG.range) {b.out = true;sfx('thud', {gain: .6});ctx.notice(`Tagged ${b.m.name}!`, 2);}
      const left = S.bots.filter(b => !b.out), near = left.map(b => ({b, d: Math.hypot(b.x - L[0], b.s - L[1])})).sort((a, c) => a.d - c.d)[0];
      if (!left.length) {const t = now - S.s[3], best = LG.better(save, 'tag', Math.round(t));return finish(`<b>${G.t.icon} Tag alone – done!</b><span class="big">${LG.clock(t)}</span><small>All three runners tagged${best ? ' – your best' : ''}</small>`, 25, `Tag: three runners in ${LG.clock(t)}`, {won: true});}
      if (P.ph === 'end') return finish(`<b>${G.t.icon} Tag alone – time is up</b><span>${3 - left.length} of 3 tagged</span>`, 0, '', {won: false});
      hudShow(html + `<span class="big">${LG.clock(P.left)}</span><span class="warn">YOU ARE IT – tag the runners</span><span>${3 - left.length} of 3 · nearest: ${esc(near.b.m.name)}, ${whereText(L, [near.b.x, near.b.s])}</span>${zoneLine(zone)}${slowNote()}<small>Run with R2 / L3 · they stay inside ${S.dz ? 'the zone (the circle on the map)' : 'the orange posts'}</small>`);
    }

    // ---- Capture the flag ----
    function ctfTick(dt, now, P, mem) {
      const b = S.built, A = S.A, team = mine.tm;let html = `<b>${G.c.icon} Capture the flag · ${esc(A.name)}</b>`;
      if (P.ph === 'count') {hudShow(html + `<span class="big">${Math.ceil(P.left)}</span><span style="color:${TEAM[team].css}">You are ${TEAM[team].name} – your base: ${esc(A.baseNames[team])}${S.dz ? `, ${whereText(myL(), A.bases[team])}` : ''}</span><small>${mem.length} playing · ${esc(S.solo === null ? G[S.wire].text : '')}</small>`);flagsAt(mem);return;}
      if (S.solo) return soloCtf(dt, now, P, html);
      // (#319) across a district the flag is carried on foot only: get on anything with it and it goes home
      if (S.dz && P.ph === 'play' && mine.fc && !onFoot()) {delete mine.fc;ctx.notice('You got on something with the flag – it went back home. Carry it on foot!', 4);sfx('beep', {gain: .5});}
      if (P.ph === 'play' && onFoot()) {
        const st = LG.ctfStep(me(), mem, myL(), A.bases, now);
        if (st.dropped) {delete mine.fc;ctx.notice(`Tagged! The flag went back home – ${LG.CTF.safe} s before you can take a flag again.`, 3);sfx('beep', {gain: .5});}
        S.safeT = st.safe || 0;// (#315) the safe time after a tag
        if (st.pick !== undefined) {mine.fc = [st.pick, r2(now)];ctx.notice(`You have the ${TEAM[st.pick].name.toLowerCase()} flag! Run home to ${A.baseNames[team]}!`, 4);sfx('ding', {gain: .6});ctx.waypoint(...A.bases[team]);}
        if (st.capture) {delete mine.fc;mine.cp = (mine.cp || 0) + 1;ctx.notice('CAPTURE! +1 for your team', 3);sfx('cheer', {gain: .6});}
        if (st.tag !== undefined) {mine.tg = [st.tag, r2(now)];sfx('thud', {gain: .6});ctx.notice('Tagged the flag carrier! Your flag goes home.', 3);}
      }
      flagsAt(mem);
      const target = S.dz ? S.dz.ctf.target : G.c.target, sc = LG.ctfScore(mem), win = LG.ctfWinner(sc, P.ph === 'end', target);
      if (win !== null) {
        const mineWon = win === team, pay = S.dz ? S.dz.ctf.pay : [60, 20];
        return finish(`<b>${G.c.icon} Capture the flag – over${S.dz ? ` · ${esc(S.dz.short)}` : ''}</b><span class="big">${win < 0 ? 'A draw' : `${TEAM[win].name} wins!`}</span><span>Red ${sc[0]} – ${sc[1]} Blue</span>${mem.map(m => `<small style="color:${TEAM[m.lg.tm].css}">${esc(m.name)}: ${m.lg.cp || 0} capture${m.lg.cp === 1 ? '' : 's'}</small>`).join('')}`, mineWon ? pay[0] : pay[1], mineWon ? 'Capture the flag: your team won' : 'Capture the flag', {won: mineWon});
      }
      const F = LG.flagsNow(mem), mineF = F[team], theirs = F[1 - team], nm = id => {const m = mem.find(q => q.id === id);return m ? (m.self ? 'you' : m.name) : '?';};
      html += `<span class="big"><span style="color:${TEAM[0].css}">${sc[0]}</span> – <span style="color:${TEAM[1].css}">${sc[1]}</span> · ${LG.clock(P.left)}</span><span style="color:${TEAM[team].css}">You are ${TEAM[team].name}</span>`
        + `<span>Their flag: ${theirs.carrier !== null ? `carried by ${esc(nm(theirs.carrier))}` : `at ${esc(A.baseNames[1 - team])}, ${whereText(myL(), A.bases[1 - team])}`}</span>`
        + `<span class="${mineF.carrier !== null ? 'warn' : ''}">Your flag: ${mineF.carrier !== null ? `taken by ${esc(nm(mineF.carrier))} – touch them!` : 'at home'}</span>`
        + (S.safeT > 0 ? `<span class="warn">Tagged – you can take a flag again in ${Math.ceil(S.safeT)} s</span>` : '')
        + (S.dz && theirs.carrier === me() ? `<span class="warn">Home to ${esc(A.baseNames[team])}: ${whereText(myL(), A.bases[team])} · on foot!</span>` : '')
        + (S.dz ? `<small>The bases: ${km(S.dz.straight)} apart, ${km(S.dz.street)} by the streets · on foot only with the flag</small>` : '')
        + slowNote() + `<small>Touch the other flag to take it · bring it to your ring while your flag is home · first to ${target}</small>`;
      hudShow(html);
    }
    function flagsAt(mem) {
      const b = S.built;if (!b || !b.flags) return;
      const F = S.solo ? S.soloF : LG.flagsNow(mem), t = performance.now() / 1000;
      for (const k of [0, 1]) {
        const f = b.flags[k], c = F[k].carrier;let w = null;
        if (c !== null && c !== undefined) {const m = c === me() && !S.solo ? mem.find(q => q.self) : S.solo && c === 'me' ? {self: true} : mem.find(q => q.id === c);if (m) w = worldOf(m);if (w) {w.y += .35;}}
        if (!w) {const q = S.A.bases[k], ww = W(q[0], q[1]);w = new T.Vector3(ww.x, yAt(ww.x, ww.z), ww.z);}
        f.position.copy(w);f.userData.cloth.rotation.y = Math.sin(t * 2.3 + k) * .25;f.scale.setScalar(c !== null && c !== undefined ? .7 : 1);
      }
    }
    function soloCtf(dt, now, P, html) {
      const A = S.A, L = myL();if (!S.soloF) S.soloF = [{carrier: null}, {carrier: null}];
      if (S.dz && S.soloF[1].carrier === 'me' && !onFoot()) {S.soloF[1].carrier = null;ctx.notice('You got on something with the flag – it went back home. Carry it on foot!', 4);}// (#319)
      const carrying = S.soloF[1].carrier === 'me';
      botsTick(dt, carrying ? L : null);
      const g = S.bots[0];
      if (onFoot() && !carrying && Math.hypot(L[0] - A.bases[1][0], L[1] - A.bases[1][1]) < LG.CTF.pick) {S.soloF[1].carrier = 'me';sfx('ding', {gain: .6});ctx.notice(`You have the blue flag! Run home to ${A.baseNames[0]} – Vakt-Viggo is after you!`, 4);ctx.waypoint(...A.bases[0]);}
      if (carrying && Math.hypot(g.x - L[0], g.s - L[1]) < LG.CTF.tag) {S.soloF[1].carrier = null;S.caught = (S.caught || 0) + 1;sfx('beep', {gain: .6});ctx.notice('Vakt-Viggo touched you – the flag is back at its base!', 3);ctx.waypoint(...A.bases[1]);}
      flagsAt(null);
      if (carrying && onFoot() && Math.hypot(L[0] - A.bases[0][0], L[1] - A.bases[0][1]) < LG.CTF.home) {
        const t = now - S.s[3], best = LG.better(save, 'ctf', Math.round(t));
        return finish(`<b>${G.c.icon} Capture the flag alone – captured!</b><span class="big">${LG.clock(t)}</span><small>${S.caught ? `Caught ${S.caught} time${S.caught > 1 ? 's' : ''}` : 'Not caught once'}${best ? ' – your best' : ''}</small>`, 30, `Capture the flag in ${LG.clock(t)}`, {won: true});
      }
      if (P.ph === 'end') return finish(`<b>${G.c.icon} Capture the flag alone – time is up</b>`, 0, '', {won: false});
      hudShow(html + `<span class="big">${LG.clock(P.left)}</span><span>${carrying ? `<span class="warn">You have the flag – home to ${esc(A.baseNames[0])}, ${whereText(L, A.bases[0])}</span>` : `The blue flag: ${esc(A.baseNames[1])}, ${whereText(L, A.bases[1])}`}</span><small>Vakt-Viggo guards it and chases you when you have it · run with R2 / L3</small>`);
    }

    // ---- The scavenger hunt ----
    function huntTick(dt, now, P, mem) {
      const C = places(), list = S.list, n = list.length;let html = `<b>${G.h.icon} Scavenger hunt</b>`;
      if (P.ph === 'count') {hudShow(html + `<span class="big">${Math.ceil(P.left)}</span><small>${mem.length} playing · ${esc(G.h.text)}</small>`);return;}
      if (P.ph === 'play' && !mine.f) {
        const before = mine.v || 0;mine.v = LG.visit(list, C, myL(), before);
        if (mine.v !== before) {const k = LG.bits(mine.v);const got = list.find((ci, b) => (mine.v & (1 << b)) && !(before & (1 << b)));sfx(k >= n ? 'cheer' : 'ding', {gain: .6});ctx.notice(`✓ ${C[got].name} (${k} of ${n})`, 3);if (k >= n) mine.f = r2(now);}
      }
      const board = LG.huntBoard(mem, n), first = board.find(e => e.done);
      if (first || P.ph === 'end') {
        if (S.solo) {const t = mine.f ? mine.f - S.s[3] : null, best = t !== null && LG.better(save, 'hunt', Math.round(t));
          return finish(`<b>${G.h.icon} Scavenger hunt alone</b><span class="big">${t !== null ? LG.clock(t) : 'Time is up'}</span><small>${LG.bits(mine.v)} of ${n} places${best ? ' – your best' : ''}</small>`, t !== null ? 40 : 0, `Scavenger hunt in ${t !== null ? LG.clock(t) : ''}`, {won: t !== null});}
        const mineWon = first && first.id === me();
        return finish(`<b>${G.h.icon} Scavenger hunt – over</b><span class="big">${first ? (mineWon ? 'You win!' : `${esc(first.name)} wins!`) : 'Nobody found all six'}</span>${board.map((e, i) => `<small>${i + 1}. ${esc(e.name)}: ${e.n} of ${n}${e.f ? ` in ${LG.clock(e.f - S.s[3])}` : ''}</small>`).join('')}`, mineWon ? 80 : LG.bits(mine.v) >= n ? 40 : 15, mineWon ? 'Scavenger hunt: you won' : 'Scavenger hunt', {won: !!mineWon});
      }
      const L = myL();
      html += `<span class="big">${LG.clock(P.left)}</span>` + list.map((ci, b) => {const c = C[ci], done = (mine.v & (1 << b)) !== 0;return `<span class="${done ? 'ok' : ''}">${done ? '✓' : '·'} ${esc(c.name)} <small>(${esc(c.kind)}${done ? '' : `, ${whereText(L, [c.x, c.s])}`})</small></span>`;}).join('')
        + (mem.length > 1 ? `<small>${board.map(e => `${esc(e.name)} ${e.n}/${n}`).join(' · ')}</small>` : '') + '<small>On the big map too (🔎) · any way of getting there counts</small>';
      hudShow(html);
    }

    // ---- The heist ----
    function heistTick(dt, now, P, mem, list) {
      const b = S.built, x = heistX(list), Lp = myL();
      // the patrol (everyone sees the same one, from the seed)
      const pat = LG.patrolAt(H.patrol, S.passes, now, S.L);
      if (b && b.patrol) {b.patrol.visible = !!pat && (!x || x[0] < 2);if (pat) {placeAt(b.patrol, pat.x, pat.s, 0);b.patrol.rotation.y = yawOfLocal(pat.hx, pat.hs) + Math.PI;blink(b.patrol);}}
      let html = `<b>${G.x.icon} The Golden Cat</b>`;
      if (P.ph === 'count') {hudShow(html + `<span class="big">${Math.ceil(P.left)}</span><span>You are the ${LG.ROLE[mine.r]}</span><small>${mem.map(m => `${esc(m.name)}: ${LG.ROLE[m.lg.r]}`).join(' · ')}</small>`);return;}
      if (!S.solo && !mem.some(m => m.lg.r === 'c')) return finish(`<b>${G.x.icon} The Golden Cat</b><span>The safe-cracker left – the heist is off.</span>`, 0);
      // the result (from the safe-cracker)
      // (#315: stars and pay from the safe-cracker's x alone, the reason by its code: the same on every screen)
      if (x && x[4]) {
        const won = x[4] === 1, res = LG.heistPay(x, {crack: S.crack, good: S.good});
        if (won) {const best = LG.better(save, 'heistStars', res.stars, true);return finish(`<b>${G.x.icon} The Golden Cat is home!</b><span class="big">${'★'.repeat(res.stars)}${'☆'.repeat(3 - res.stars)}</span><span>Everyone in the crew gets ${res.pay} kr</span><small>${x[1]} strike${x[1] === 1 ? '' : 's'} · ${res.good} good warning${res.good === 1 ? '' : 's'} · ${Math.round(x[2])} s to spare · the cat club cheers at ${esc(H.dropName)}${best ? ' – your best heist' : ''}</small>`, res.pay, 'The Golden Cat heist', {won: true});}
        return finish(`<b>${G.x.icon} The heist failed</b><span>${esc(LG.FAIL[x[5]] || S.failWhy || 'The police got there first. Everybody runs home – try again!')}</span>`, 0, '', {won: false});
      }
      const cracker = mine.r === 'c', x0 = x ? x[0] : 1;
      // the safe-cracker keeps the heist's state: strikes, the getaway, the checks, the drop
      const drvM = !S.solo ? mem.find(m => m.lg.r === 'd' && !m.self) : null, myV = ctx.player && ctx.player.mode === 'passenger' && ctx.vehicles ? ctx.vehicles().indexOf(ctx.player.vehicle) : -1;
      if (cracker) {
        if (!mine.x) mine.x = [1, 0, 0, 0, 0, 0, 0, 0, 2];mine.x[1] = S.strikes;
        // the good warnings, from the lookouts' shared warning times (one per pass), so the count is the same for everyone (#315)
        if (x0 < 2) for (const m of mem) {const w = m.lg.w;if (!w || S.seenW.get(m.id) === w[1]) continue;S.seenW.set(m.id, w[1]);const f = LG.warnFor(S.spans, w[1]);if (f.good) S.goodK.add(f.k);}
        if (S.strikes >= HE.strikes && !mine.x[4]) {mine.x[4] = 2;mine.x[5] = 1;mine.x[3] = r2(now);S.failWhy = LG.FAIL[1];closeMg = 'fail';}
        if (mine.x[0] >= 2 && !mine.x[4]) {
          H.checks.forEach((c, i) => {if (!S.spot.has(i) && LG.spotted([c], Lp)) {S.spot.add(i);mine.x[3] = r2(mine.x[3] - HE.checkCost);ctx.notice(`🚓 Spotted at ${c.name}! −${HE.checkCost} s`, 3);sfx('beep', {gain: .6});}});
          // with a driver in the crew the cat counts only in the driver's car (#315); without one (alone, or the driver left), any way
          const lft = LG.getawayLeft(mine.x, mem, now), atDrop = Math.hypot(Lp[0] - H.drop[0], Lp[1] - H.drop[1]) < HE.dropR, ride = !drvM || LG.inDriversCar({mode: ctx.player.mode, v: myV}, drvM.r && drvM.r.st);
          if (atDrop && ride) {mine.x[4] = 1;mine.x[2] = r2(Math.max(0, lft));}
          else if (lft < 0) {mine.x[4] = 2;mine.x[5] = 2;S.failWhy = LG.FAIL[2];}
          if (atDrop && !ride && (S.nagT = (S.nagT || 0) - dt) <= 0) {S.nagT = 4;ctx.notice(`🐈 Only ${drvM.name}'s car counts – the driver brings the cat home!`, 3);}
        }
        if (P.ph === 'end' && !mine.x[4]) {mine.x[4] = 2;mine.x[5] = 3;S.failWhy = LG.FAIL[3];}
      }
      // the time lost to slow frames since the getaway started (st.lg.sl): the clock makes up for the crew's slowest game (#315)
      if (x0 >= 2) {if (S.lost0 === undefined) S.lost0 = S.lost;mine.sl = r2(S.lost - S.lost0);}
      // solo: the steps one after another
      if (S.solo && S.step === 'look') {const P2 = S.passes[1];if (P2 && now > P2.t + P2.len + 1) {S.step = 'crack';ctx.waypoint(...H.office);ctx.notice(`Lookout done: ${S.good} good warning${S.good === 1 ? '' : 's'}. Now the safe: into the site office, □ at the safe.`, 6);}}
      // the hide signal for the safe-cracker: a lookout's warning (alone: the game's lookout warns 4 s before)
      let hide = false;
      if (cracker && x0 < 2) {
        // (#315) a good warning: hide until that pass is past the office (was 9 s, shorter than the 10.6 s the patrol is near)
        if (S.solo) hide = S.spans.some(D => D && now > D.a - 4 && now < D.b + HE.hideAfter);
        else hide = LG.hiding(S.spans, mem.filter(m => m.lg.r === 'l' && m.lg.w).map(m => m.lg.w[1]), now, S.passes);// (#317) not for a too-early warning
        if (hide && !S.hid) sfx('beep', {gain: .5});S.hid = hide;
      }
      const left = x && x[0] >= 2 ? LG.getawayLeft(x, mem, now) : null;
      // the getaway's things: the police checks and the drop ring
      if (b && x0 >= 2 && !b.checks) {b.checks = H.checks.map(c => {const car = policeCar();placeAt(car, c.p[0], c.p[1]);car.rotation.y = .7;b.g.add(car);return car;});b.drop = new T.Mesh(ringGeo, M.ring[2]);b.drop.scale.setScalar(4);placeAt(b.drop, H.drop[0], H.drop[1], .07);b.g.add(b.drop);if (b.patrol) b.patrol.visible = false;}
      if (b && b.checks) for (const c of b.checks) blink(c);
      if (x0 >= 2 && S.step !== 'drive') {S.step = 'drive';ctx.waypoint(...H.drop);if (!cracker) ctx.notice(`The safe is open! Get the safe-cracker and the cat to ${H.dropName} – round the police checks.`, 6);}
      // the HUD
      const role = S.solo ? {look: 'lookout', crack: 'safe-cracker', drive: 'driver'}[S.step] : LG.ROLE[mine.r];
      html += `<span>You: the ${role}${S.solo ? ' (alone: one role after another)' : ''}</span>`;
      if (x0 < 2) {
        const sf = S.safe;html += `<span>Strikes: ${S.strikes || (x ? x[1] : 0)} of ${HE.strikes}</span>`;
        if (mine.r === 'l' || (S.solo && S.step === 'look')) html += `<span>${pat ? '<span class="warn">The police car is out there!</span>' : 'The street is quiet.'}</span><small>The yellow ring: □ takes the spot · ✕ / R2 warns "Police!" · warn when the car is nearly at the corner, not too early and not when it is already there · ${LG.warnTally({...S.tally, good: S.good})}</small>`;
        if (cracker && (!S.solo || S.step === 'crack')) html += (hide ? '<span class="warn big">HIDE! Stop turning – the police!</span>' : '') + (sf ? `<span class="dial">${String(Math.round(sf.pos) % 40).padStart(2, '0')}</span><span>${sf.combo.map((c, i) => i < sf.step ? `<b class="ok">${String(c).padStart(2, '0')}</b>` : i === sf.step ? '▢' : '·').join(' ')}</span>` : '')
          + '<small>□ at the safe · right stick / mouse turns the dial (left stick: slowly) · a click = the number · ✕ / R2 sets it · right, then left, then right · ○ step back</small>';
        if (mine.r === 'd' && !S.solo) {const c = nearestCar(H.pickup), inCar = ctx.player.mode === 'vehicle', ready = inCar && Math.hypot(Lp[0] - H.pickup[0], Lp[1] - H.pickup[1]) < HE.pickupR;html += `<span class="${ready ? 'ok' : ''}">${ready ? 'The car is ready at the blue ring. Wait for the cat!' : inCar ? `Drive to the blue ring behind the site office (${whereText(Lp, H.pickup)})` : `Take a car${c ? ` – the nearest free one is ${whereText(Lp, c.s)}` : ''}`}</span>`;}
      } else {
        // (#315) the distance by the streets (the game's own route), and who must drive
        const crackerM = mem.find(m => m.lg.r === 'c'), newRules = x.length >= 9 && x[8] >= 2, way = LG.streetLeft(S.route, S.routeCum, Lp);
        let ride = cracker ? 'any car will do' : `the cat is with ${esc(crackerM ? crackerM.name : 'the safe-cracker')}`;
        if (newRules && drvM && cracker) ride = LG.inDriversCar({mode: ctx.player.mode, v: myV}, drvM.r && drvM.r.st) ? `<span class="ok">in ${esc(drvM.name)}'s car ✓</span>` : `<span class="warn">get in ${esc(drvM.name)}'s car – only the driver's car counts</span>`;
        else if (newRules && mine.r === 'd' && !S.solo && crackerM && !crackerM.self) {const mv = ctx.player && ctx.player.mode === 'vehicle' && ctx.vehicles ? ctx.vehicles().indexOf(ctx.player.vehicle) : -1, cs = crackerM.r && crackerM.r.st;ride = mv >= 0 && cs && cs.v === mv && cs.s !== 'd' ? `<span class="ok">${esc(crackerM.name)} and the cat are in your car ✓</span>` : `<span class="warn">${esc(crackerM.name)} and the cat must ride in your car</span>`;}
        html += `<span class="big ${left < 30 ? 'warn' : ''}">${LG.clock(left)}</span><span>The cat to ${esc(H.dropName)} – ${way < 1000 ? Math.round(way / 10) * 10 + ' m' : (way / 1000).toFixed(1) + ' km'} by the streets</span><small>${ride} · police checks at ${H.checks.map(c => esc(c.name)).join(' and ')} (−${HE.checkCost} s if they see you)</small>`;
      }
      html += flash();
      hudShow(html);
    }

    // a game's end: the result card for 10 s, the pay, then you leave the game
    // rec {won}: the game counts in your record (#315: alone and with others; not when it was called off)
    function finish(html, kr, why, rec) {
      if (S.res) return;S.res = {html, t: 10};hudShow(html);if (kr > 0 && ctx.earn) ctx.earn(kr, why);
      if (mine) mine.e = 1;// (#315) the game is over: others are no longer offered to join it
      if (rec) {LG.record(save, S.wire || S.g, !!rec.won);persist();}// (#319) across a district: its own count (T, C)
      if (S.bots) for (const b of S.bots) b.out = true;
    }

    // ---------------- Online, the map ----------------
    function localState() {return mine ? {lg: mine} : null;}
    function poi() {
      legend();
      const out = D.arenas.map((A, i) => ({x: SIGNS[i].at[0], s: SIGNS[i].at[1], label: `Lobby games: tag, capture the flag, scavenger hunt (${A.name})`, glyph: '🏁', color: '#8e24aa', kind: 'lobbygames', zoomLabel: 3}));
      out.push({x: H.ring[0], s: H.ring[1], label: 'The Golden Cat heist (1–4 players)', glyph: '🐈', color: '#b8860b', kind: 'lobbygames', zoomLabel: 3});
      if (S && S.g === 'h' && S.list) {const C = places();S.list.forEach((ci, b) => {const c = C[ci], done = mine && (mine.v & (1 << b));out.push({x: c.x, s: c.s, label: `${done ? '✓ ' : ''}${c.name}`, glyph: done ? '✓' : '🔎', color: done ? '#2e7d32' : '#6a1b9a', kind: 'lobbygames', zoomLabel: 1});});}
      if (S && S.g === 'c') S.A.bases.forEach((q, k) => out.push({x: q[0], s: q[1], label: `${TEAM[k].name} base: ${S.A.baseNames[k]}`, glyph: '🚩', color: TEAM[k].css, kind: 'lobbygames', ...(S.dz ? {} : {zoomLabel: 1})}));// across a district: named however far out the map is
      if (S && S.dz && S.g === 't') out.push({x: S.dz.centre[0], s: S.dz.centre[1], label: `The tag zone's middle: ${S.dz.centreName}`, glyph: '◎', color: '#8e24aa', kind: 'lobbygames'});
      if (S && S.g === 'x') {out.push({x: H.drop[0], s: H.drop[1], label: `The drop: ${H.dropName}`, glyph: '🐈', color: '#b8860b', kind: 'lobbygames', zoomLabel: 1});for (const c of H.checks) out.push({x: c.p[0], s: c.p[1], label: `Police check: ${c.name}`, glyph: '🚓', color: '#1e3a8a', kind: 'lobbygames', zoomLabel: 1});}
      return out;
    }
    // (#319) the play area on the big map and the minimap while tag or capture the flag runs: the outline, and tag's zone across a
    // district. g: the map's canvas context, P(x, s) -> [u, v], k px per metre, d the pixel ratio
    function overlay(g, {P, k, d = 1}) {
      if (!S || (S.g !== 't' && S.g !== 'c') || !S.A || !S.A.poly) return;
      g.save();g.lineWidth = Math.max(2, 3 * d);g.strokeStyle = 'rgba(142,36,170,.95)';g.setLineDash([8 * d, 5 * d]);g.beginPath();
      S.A.poly.forEach(([x, s2], i) => {const [u, v] = P(x, s2);i ? g.lineTo(u, v) : g.moveTo(u, v);});g.closePath();g.stroke();
      g.fillStyle = 'rgba(142,36,170,.07)';g.fill();g.setLineDash([]);
      const z = zoneNow(nowS());if (z) {const [u, v] = P(z.c[0], z.c[1]);g.strokeStyle = 'rgba(255,138,101,.95)';g.lineWidth = Math.max(2, 2.5 * d);g.beginPath();g.arc(u, v, Math.max(2, z.r * k), 0, Math.PI * 2);g.stroke();}
      g.restore();
    }
    const legend = () => {
      if (!doc) return;const box = doc.querySelector('.map-legend');if (!box || box.querySelector('.lobbygames-legend')) return;
      const s = doc.createElement('span');s.className = 'lobbygames-legend';s.innerHTML = '<i class="lg" style="background:#8e24aa"></i>Lobby games: 🏁 tag, capture the flag, scavenger hunt · 🐈 the Golden Cat heist';
      box.insertBefore(s, box.querySelector('small'));
    };

    return {group, ctx, mountUi, poi, overlay, prompt, input, update, localState, menu, minigames: {lookout, safeGame},
      get busy() {return menu.open;}, get active() {return !!S;},
      test: {get S() {return S;}, get mine() {return mine;}, start, join, leave, roster, places, signs: SIGNS, built, districts: DZ, ownKeys, finish: () => S && S.res, heistX, W, L: Lc, data: D,
        save: () => save, safe: () => S && S.safe, open: () => {if (S && S.safe) {S.safe.step = 3;S.safe.open = true;}}, warn: () => lookout.update(0, {release: true, aimYaw: 0, aimPitch: 0, raw: {pressed: new Set()}})}};
  }
  root.GameLobbyGames = {create};
})(typeof window === 'undefined' ? globalThis : window);

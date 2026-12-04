/* House parties (issue #258, idea 32): throw a party in your home – the flat at Haarklous plass 17A, or the flat you bought
 * (game-homes.js) – with a guest list, music, a dance floor and dancing.
 *   HARD RULE: the home itself never changes. Everything of a party (the light-up dance floor, the disco ball, the light beams,
 *   the speakers, balloons) is a temporary prop on top, made while a party runs near you and thrown away after: nothing is
 *   saved about the room, nothing is merged into it, no wall or piece of furniture moves. The dance floor goes on the biggest
 *   free floor of the living room (StreetLife.freeRect round the furniture), 3 cm above the floor.
 *   - □ in your living room: throw a party (the menu: music, the guest list – everyone in the lobby or the ones you pick –, invite
 *     online friends to your lobby, end it). Your guests get a notice and a 🎉 on the map; a bought flat's locked door opens for them.
 *   - Music: the party's record (GameMusic: disco, bossa, jazz, folk or the game's own) plays for everyone in the room.
 *   - □ on the dance floor: dance (✕ the next dance, ○ stops); others see your dance (`st.sl.d`). Alone, two neighbours come and dance.
 *   - Online: the host's `st.sl.h = [place, started, track, open, ...guest ids]` (StreetLife.partyNet); a guest sees the party
 *     only while it is in the host's state.
 * GameParty.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, track(), letIn(flatId), test}
 *   ctx: {T, scene, apt (GameApartment.build's result), homes, GH (GameHomes), myFlat() -> id | null, player, camera, notice, menu,
 *         markBadge, avatars, now(), you(), peers(), nameOf(id), friends, startMinigame, ownAvatar(), music (GameMusic)}
 */
(function (root, factory) {
  root.GameParty = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const KEY = 'haarklous-party-v1', NEAR = 70;
  function create(ctx) {
    const SL = root.StreetLife;if (!SL) return null;
    const {T} = ctx;
    const store = ctx.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    let save = {v: 1, hosted: 0, danced: 0};try {const o = JSON.parse(store.getItem(KEY) || 'null');if (o && o.v === 1) save = {...save, ...o};} catch {}
    const persist = () => {try {store.setItem(KEY, JSON.stringify(save));} catch {}};
    // ---------- The rooms ----------
    const rooms = new Map();
    // 17A's living room: its floor outline (world), the furniture standing in it (the walk world's obstacles), its ceiling.
    function room17a() {
      const A = ctx.apt;if (!A) return null;const f = A.floors.find(f => /living/i.test(f.name || ''));if (!f) return null;
      const xs = f.points.map(p => p.x), zs = f.points.map(p => p.z), R = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
      const blocks = A.obstacles.filter(o => o.minY < 1.2).map(o => [Math.min(...o.points.map(p => p.x)), Math.min(...o.points.map(p => p.z)), Math.max(...o.points.map(p => p.x)), Math.max(...o.points.map(p => p.z))])
        .filter(b => b[2] > R[0] && b[0] < R[2] && b[3] > R[1] && b[1] < R[3]);
      const r = SL.freeRect(R, blocks, {min: 1}) || [R[0] + .8, R[3] - 1.3, R[2] - .5, R[3] - .2];
      const floorY = A.floors.includes(f) ? 0 : 0, ceil = (A.heights && A.heights.living) || 2.48;
      return {name: 'Haarklous plass 17A', cx: (r[0] + r[2]) / 2, cz: (r[1] + r[3]) / 2, ang: 0, w: r[2] - r[0], d: r[3] - r[1], y: floorY, ceil, area: R, mid: {x: (R[0] + R[2]) / 2, z: (R[1] + R[3]) / 2}, inArea: (x, z, feet) => x > R[0] && x < R[2] && z > R[1] && z < R[3] && feet > -.5 && feet < 2.2};
    }
    function roomFlat(id) {
      const H = ctx.homes, GH = ctx.GH;if (!H || !GH) return null;const h = H.byId.get(id), F = h && H.frames && H.frames.get(id);if (!F) return null;
      const P = H.plans ? H.plans.get(id) : GH.plan(h);const lr = P && P.rooms.find(r => r.id === 'living');if (!lr) return null;
      const R = [lr.u0, lr.v0, lr.u1, lr.v1], blocks = P.furniture.filter(f => f.y0 < 1.2 && f.u1 > R[0] && f.u0 < R[2] && f.v1 > R[1] && f.v0 < R[3]).map(f => [f.u0, f.v0, f.u1, f.v1]);
      const r = SL.freeRect(R, blocks, {min: 1.2});if (!r) return null;
      const W = (u, v) => {const p = GH.toTower(h, u, v);const q = new T.Vector3(p.x, 0, p.z).applyMatrix4(F.matrix);return {x: q.x, z: q.z};};
      const c = W((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), e = W((r[0] + r[2]) / 2 + 1, (r[1] + r[3]) / 2), mid = W((R[0] + R[2]) / 2, (R[1] + R[3]) / 2);
      return {name: GH.address(h), cx: c.x, cz: c.z, ang: Math.atan2(-(e.z - c.z), e.x - c.x), w: r[2] - r[0], d: r[3] - r[1], y: F.y, ceil: P.ceil || 2.6, mid,
        inArea: (x, z, feet) => {const a = H.inside(x, z, feet);return !!a && a.home === h && a.room && a.room.id === 'living';}};
    }
    function roomOf(place) {if (!rooms.has(place)) rooms.set(place, place === '17a' ? room17a() : roomFlat(place));return rooms.get(place);}
    // Where the player can throw a party now: 17A's living room, or the living room of the flat they own.
    function hereRoom(p) {
      const r17 = roomOf('17a');if (r17 && r17.inArea(p.x, p.z, p.feet)) return '17a';
      const mine = ctx.myFlat && ctx.myFlat();if (mine && ctx.homes) {const a = ctx.homes.inside(p.x, p.z, p.feet);if (a && a.home && a.home.id === mine && a.room && a.room.id === 'living' && roomOf(mine)) return mine;}
      return null;
    }

    // ---------- The props (made while a party runs near you, thrown away after) ----------
    function buildProps(place) {
      const R = roomOf(place);if (!R) return null;
      const g = new T.Group();g.name = `House party (${R.name})`;g.position.set(R.cx, R.y, R.cz);g.rotation.y = R.ang;ctx.scene.add(g);
      const c = document.createElement('canvas');c.width = 64;c.height = 64;const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;tex.magFilter = T.NearestFilter;tex.minFilter = T.NearestFilter;tex.generateMipmaps = false;
      const nx = Math.max(2, Math.round(R.w / .45)), nz = Math.max(2, Math.round(R.d / .45));
      const floorMat = new T.MeshStandardMaterial({map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: .85, roughness: .35});floorMat.userData.noSnow = true;
      const floor = new T.Mesh(new T.BoxGeometry(R.w - .04, .03, R.d - .04), floorMat);floor.position.y = .015;floor.receiveShadow = true;g.add(floor);
      const edge = new T.Mesh(new T.BoxGeometry(R.w, .028, R.d), new T.MeshStandardMaterial({color: 0x202024, metalness: .6, roughness: .4}));edge.position.y = .013;g.add(edge);
      // the disco ball on a string from the ceiling
      const ballMat = new T.MeshStandardMaterial({color: 0xdfe6ee, metalness: 1, roughness: .15, flatShading: true, emissive: 0x334455, emissiveIntensity: .4});
      const ball = new T.Mesh(new T.SphereGeometry(.14, 14, 9), ballMat);ball.position.y = R.ceil - .45;g.add(ball);
      const string = new T.Mesh(new T.CylinderGeometry(.004, .004, .3, 4), new T.MeshBasicMaterial({color: 0x222222}));string.position.y = R.ceil - .16;g.add(string);
      // light beams from the ceiling corners (see-through cones, no real lights)
      const beams = [0xff2d7a, 0x2de1ff, 0xffe02d].map((col, i) => {
        const m = new T.Mesh(new T.ConeGeometry(.42, R.ceil - .1, 16, 1, true), new T.MeshBasicMaterial({color: col, transparent: true, opacity: .14, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide}));
        m.geometry.translate(0, -(R.ceil - .1) / 2, 0);const pivot = new T.Group();pivot.position.set((i - 1) * R.w * .4, R.ceil - .06, (i % 2 ? -1 : 1) * R.d * .35);pivot.add(m);g.add(pivot);return pivot;
      });
      // two speakers at the floor's ends
      const box = new T.MeshStandardMaterial({color: 0x15151a, roughness: .6}), cone = new T.MeshStandardMaterial({color: 0x3a3a44, roughness: .4, metalness: .3});
      const speakers = [-1, 1].map(sd => {const s = new T.Group();s.position.set(sd * (R.w / 2 - .2), .03, -R.d / 2 + .2);const b = new T.Mesh(new T.BoxGeometry(.3, .8, .3), box);b.position.y = .4;s.add(b);
        for (const [y, r] of [[.58, .09], [.28, .055]]) {const k = new T.Mesh(new T.CylinderGeometry(r, r, .02, 16), cone);k.rotation.x = Math.PI / 2;k.position.set(0, y, .16);s.add(k);}g.add(s);return s;});
      // balloons under the ceiling
      const balloonGeo = new T.SphereGeometry(.13, 12, 9);balloonGeo.scale(1, 1.2, 1);const balloons = new T.InstancedMesh(balloonGeo, new T.MeshStandardMaterial({roughness: .3}), 7);
      const m4 = new T.Matrix4(), col = new T.Color(), BAL = [0xe53935, 0x1e88e5, 0xfdd835, 0x8e24aa, 0x43a047, 0xff8f00, 0xec407a];
      for (let i = 0; i < 7; i++) {const a = i / 7 * Math.PI * 2;m4.makeTranslation(Math.cos(a) * R.w * .42, R.ceil - .2 - (i % 2) * .08, Math.sin(a) * R.d * .42);balloons.setMatrixAt(i, m4);balloons.setColorAt(i, col.setHex(BAL[i]));}
      g.add(balloons);
      return {g, tex, c, nx, nz, ball, beams, speakers, R, beat: -1, npcs: []};
    }
    function dropProps(P) {
      if (!P) return;for (const n of P.npcs) {n.av.group.removeFromParent();n.av.dispose();}
      P.g.removeFromParent();P.g.traverse(o => {if (o.geometry) o.geometry.dispose();if (o.material) o.material.dispose();});P.tex.dispose();
    }
    function paintFloor(P, beat) {
      const g = P.c.getContext('2d'), w = 64 / P.nx, h = 64 / P.nz, COLS = ['#ff2d7a', '#2de1ff', '#ffe02d', '#7cff4d', '#b04dff', '#ff8a2d'];
      let a = (beat * 2654435761) >>> 0;const R = () => {a = (a * 1664525 + 1013904223) >>> 0;return a / 4294967296;};
      for (let i = 0; i < P.nx; i++) for (let j = 0; j < P.nz; j++) {g.fillStyle = R() < .35 ? '#15151c' : COLS[Math.floor(R() * COLS.length)];g.fillRect(i * w, j * h, w, h);g.strokeStyle = '#000';g.lineWidth = 1;g.strokeRect(i * w + .5, j * h + .5, w - 1, h - 1);}
      P.tex.needsUpdate = true;
    }

    // ---------- Hosting ----------
    let mine = null;// your party: {place, t0, track, open, guests}
    function start(place) {
      mine = {place, t0: ctx.now(), track: 0, open: true, guests: []};save.hosted++;persist();
      ctx.notice(`🎉 Party on at ${roomOf(place).name}! Everyone in your lobby is on the guest list (□ for the menu: music, guests). □ on the dance floor to dance.`, 6);
      if (ctx.markBadge) ctx.markBadge('party');
    }
    function end() {if (!mine) return;mine = null;ctx.notice('The party is over. The flat is just as it was.', 4);}
    function menu() {
      const peers = ctx.peers().filter(r => r.seen !== false), fr = ctx.friends && ctx.friends.state ? (ctx.friends.state.friends || []).filter(f => f.online && !f.here) : [];
      const items = () => {
        const out = [{label: `🎵 Music: ${SL.PARTY_TRACKS[mine.track].name}`, sub: '✕ the next record', keep: true, act: () => {mine.track = (mine.track + 1) % SL.PARTY_TRACKS.length;}},
          {label: mine.open ? '📋 Guest list: everyone in the lobby' : '📋 Guest list: only the ones I pick', sub: '✕ to change', keep: true, act: () => {mine.open = !mine.open;}}];
        if (!mine.open) for (const r of peers) {const on = mine.guests.includes(r.id);out.push({label: `${on ? '✓' : '·'} ${esc(ctx.nameOf(r.id) || r.name || 'Player')}`, sub: on ? 'on the list (✕ takes them off)' : '✕ puts them on the list', keep: true, act: () => {mine.guests = on ? mine.guests.filter(i => i !== r.id) : [...mine.guests, r.id].slice(0, 11);}});}
        for (const f of fr.slice(0, 6)) out.push({label: `✉ Invite ${esc(f.name)} to your lobby`, sub: 'a friend who is online (friends list)', act: () => {ctx.friends.send({t: 'invite', id: f.id});ctx.notice(`Invite sent to ${f.name}.`, 3);}});
        out.push({label: '🛑 End the party', act: end});
        return out;
      };
      ctx.menu.show({title: () => `🎉 Your party at ${roomOf(mine.place).name}`, note: () => `${peers.length ? peers.length + ' in the lobby' : 'Nobody else in the lobby yet – your neighbours came anyway'} · friends you invite join your lobby`, items});
    }
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

    // ---------- The parties you can see: yours, and the ones you are on the guest list of ----------
    const shown = new Map();// key (host id or 'me') -> {party, props}
    const told = new Set();
    function parties() {
      const out = [];if (mine) out.push({key: 'me', host: 0, name: 'your', p: mine});
      const you = ctx.you();
      for (const r of ctx.peers()) {const p = SL.partyRead(r.st && r.st.sl && r.st.sl.h);if (p && SL.guestOk(p, you)) out.push({key: 'h' + r.id, host: r.id, name: ctx.nameOf(r.id) || 'A player', p});}
      return out;
    }
    let current = null;// the party whose room you are in (music)
    function update(dt, camera) {
      const P = ctx.player, list = parties(), keep = new Set();current = null;
      for (const L of list) {
        const R = roomOf(L.p.place);if (!R) continue;
        if (L.host && !told.has(L.key + L.p.t0)) {told.add(L.key + L.p.t0);ctx.notice(`🎉 ${L.name} is throwing a party at ${R.name} – you are on the guest list! (🎉 on the map)`, 6);}
        const d = Math.hypot(P.x - R.cx, P.z - R.cz);if (d > NEAR && !(shown.get(L.key) && d < NEAR + 20)) continue;
        // two parties in one room (17A): the first one started wins
        if ([...keep].some(k => shown.get(k) && shown.get(k).party.place === L.p.place)) continue;
        let S = shown.get(L.key);if (!S || S.party.place !== L.p.place) {if (S) dropProps(S.props);S = {party: L.p, props: buildProps(L.p.place)};shown.set(L.key, S);}
        S.party = L.p;keep.add(L.key);if (!S.props) continue;
        animate(S, dt);if (R.inArea(P.x, P.z, P.feet)) current = S;
      }
      for (const [k, S] of shown) if (!keep.has(k)) {dropProps(S.props);shown.delete(k);}
      // the host far away for long: the party ends by itself
      if (mine) {const R = roomOf(mine.place), d = R ? Math.hypot(P.x - R.cx, P.z - R.cz) : 0;mine.away = d > 300 ? (mine.away || 0) + dt : 0;if (mine.away > 120) end();}
    }
    const bpmOf = id => {const M = root.GameMusic;return M && M.tracks && M.tracks[id] ? M.tracks[id].bpm : 110;};
    function animate(S, dt) {
      const P = S.props, id = SL.PARTY_TRACKS[S.party.track].id, beats = (ctx.now() - S.party.t0) / 1000 * bpmOf(id) / 60, beat = Math.floor(beats);
      if (beat !== P.beat) {P.beat = beat;paintFloor(P, beat);}
      P.ball.rotation.y += dt * .8;
      P.beams.forEach((b, i) => {b.rotation.set(.45 * Math.sin(beats * .5 + i * 2.1), 0, .45 * Math.cos(beats * .37 + i * 1.3));});
      P.speakers.forEach(s => {const k = 1 + .04 * Math.max(0, Math.cos((beats % 1) * Math.PI * 2));s.scale.set(k, 1, k);});
      // alone at your own party: two neighbours dance (they leave when guests come)
      const guestsIn = ctx.peers().filter(r => {const R = P.R;return Math.hypot(r.pos.x - R.cx, r.pos.z - R.cz) < 4;}).length;
      const want = S.party === mine ? Math.max(0, 2 - guestsIn) : 0;
      while (P.npcs.length > want) {const n = P.npcs.pop();n.av.group.removeFromParent();n.av.dispose();}
      while (P.npcs.length < want && ctx.avatars) {const k = P.npcs.length, av = ctx.avatars.avatar(5 + k * 3, ['Kari', 'Ole'][k], [0xc2185b, 0x00796b][k]);P.g.add(av.group);av.group.position.set((k ? 1 : -1) * Math.min(.55, P.R.w / 2 - .3), .03, (k ? -1 : 1) * Math.min(.3, P.R.d / 2 - .3));av.group.rotation.y = k ? .8 : -2.3;P.npcs.push({av, kind: SL.DANCES[k * 2].id});}
      for (const n of P.npcs) {n.av.pose({stance: 'stand', speed: 0, dt});applyDance(n.av, SL.dancePose(n.kind, beats / 2));n.av.update(dt, ctx.camera, false);}
    }
    function applyDance(av, D) {
      const J = av.joints;if (!J) return;
      const arm = (A, a) => {A.sh.rotation.set(a[0], a[1], a[2]);A.el.rotation.set(a[3], 0, 0);};arm(J.L, D.L);arm(J.R, D.R);
      J.legs.L.hip.rotation.x = D.legL[0];J.legs.L.kn.rotation.x = D.legL[1];J.legs.R.hip.rotation.x = D.legR[0];J.legs.R.kn.rotation.x = D.legR[1];
      J.torso.rotation.set(D.torso[0], D.torso[1], D.torso[2]);J.hips.position.y = .95 - (D.drop || 0);if (D.hips) J.hips.rotation.y = D.hips;if (D.head) {J.head.rotation.x = D.head[0];J.head.rotation.y = D.head[1];}
    }
    // The music of the party you are in (game-main's musicTrack asks first).
    const track = () => current ? SL.PARTY_TRACKS[current.party.track].id : null;
    // A bought flat's locked door opens for the guests of a party in it.
    const letIn = flatId => parties().some(L => L.host && L.p.place === flatId);

    // ---------- Dancing (a minigame) ----------
    const D = {k: 0, S: null, pose: null, t: 0};
    const dance = {
      name: 'dance', walk: null, music: null,
      start() {D.k = 0;D.t = 0;D.turn = 0;save.danced++;persist();return null;},
      update(dt, a) {
        const P = ctx.player, raw = a.raw || {}, Pr = raw.pressed || new Set(), S = D.S;
        if (!S || !shown.has(S.key) || Pr.has('circle')) {Pr.delete('circle');return {done: 'You stop dancing.'};}
        if (Pr.has('cross')) D.k = (D.k + 1) % SL.DANCES.length;for (const b of ['cross', 'square', 'triangle']) Pr.delete(b);
        D.t += dt;D.turn = (D.turn || 0) - (raw.move ? raw.move.x : 0) * dt * 2.2;
        // the camera stands toward the middle of the room (never out in the hall), looking at you; the left stick turns you
        const R = S.props.R;let vx = R.mid.x - P.x, vz = R.mid.z - P.z, L = Math.hypot(vx, vz);
        if (L < .6) {vx = -Math.sin(P.yaw);vz = -Math.cos(P.yaw);L = 1;}
        const k = Math.min(2.1, Math.max(1.3, L + .4)) / L, cam = {x: P.x + vx * k, z: P.z + vz * k};
        D.pose = {x: P.x, y: P.feet, z: P.z, yaw: Math.atan2(-(cam.x - P.x), -(cam.z - P.z)) + D.turn};
        if (ctx.notice && D.t < .1) ctx.notice(`💃 ${SL.DANCES[D.k].name} · ✕ the next dance · left stick turn · ○ stop`, 4);
        return {camera: {x: cam.x, y: P.feet + Math.min(1.85, R.ceil - .3), z: cam.z, lookAt: new T.Vector3(P.x, P.feet + 1.1, P.z)}};
      },
      poseOwn() {return D.pose ? {...D.pose, stance: 'stand', speed: 0} : null;},
      poseJoints(av) {const S = D.S;if (!S) return;const id = SL.PARTY_TRACKS[S.party.track].id, beats = (ctx.now() - S.party.t0) / 1000 * bpmOf(id) / 60;applyDance(av, SL.dancePose(SL.DANCES[D.k].id, beats / 2));}
    };
    function onFloor(p) {
      for (const [key, S] of shown) {const P = S.props;if (!P) continue;const v = P.g.worldToLocal(new T.Vector3(p.x, p.feet, p.z));if (Math.abs(v.x) < P.R.w / 2 && Math.abs(v.z) < P.R.d / 2 && Math.abs(v.y) < .6) return {key, ...S};}
      return null;
    }
    function prompt(p) {
      if (p.mode !== 'foot') return null;
      const f = onFloor(p);if (f) return {text: f.party === mine ? '□ Dance (the party menu: □ off the dance floor)' : '□ Dance', act: () => {D.S = f;ctx.startMinigame(dance);}};
      const place = hereRoom(p);
      if (mine && place === mine.place) return {text: '□ Your party: music, guests, end it', act: menu};
      if (place && !mine && ![...shown.values()].some(S => S.party.place === place)) return {text: '□ Throw a house party here', act: () => {start(place);}};
      return null;
    }
    function localState() {
      const o = {};if (mine) o.h = SL.partyNet(mine);
      if (ctx.player.mode === 'minigame' && ctx.player.minigame === dance) o.d = D.k;
      return o.h || o.d !== undefined ? o : null;
    }
    // Others dancing: the same dance on the beat of the party they are at (or 120 bpm).
    function afterPose(r, st) {
      const d = st && st.sl && st.sl.d;if (d === undefined || d === null || !r.av.joints) return;
      const S = [...shown.values()][0], id = S ? SL.PARTY_TRACKS[S.party.track].id : 'lp3', t0 = S ? S.party.t0 : 0;
      applyDance(r.av, SL.dancePose((SL.DANCES[d | 0] || SL.DANCES[0]).id, (ctx.now() - t0) / 1000 * bpmOf(id) / 120));
    }
    function onDrop() {}
    function poi() {
      const out = [];for (const L of parties()) {const R = roomOf(L.p.place);if (!R || !ctx.toLocal) continue;const l = ctx.toLocal(R.cx, R.cz);out.push({x: l.x, s: l.s, color: '#ec407a', label: L.host ? `${L.name}'s party` : 'Your party', glyph: '🎉', info: [`House party at ${R.name}`, L.host ? 'You are on the guest list.' : 'You are the host (□ in the living room for the menu).']});}
      if (out.length) legend();return out;
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.party-legend')) return;
      const s = document.createElement('span');s.className = 'party-legend';s.innerHTML = '<i class="lg" style="background:#ec407a"></i>House parties (🎉): yours, and the ones you are on the guest list of';box.insertBefore(s, box.querySelector('small'));
    }
    const test = {start, end, menu, get mine() {return mine;}, shown, roomOf, hereRoom, dance, D, onFloor, save, parties};
    return {prompt, update, localState, afterPose, onDrop, poi, track, letIn, test, game: dance};
  }
  return {create};
});

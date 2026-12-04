/* Street races in the game (issue #249, idea 23): start arches at the courses' starts, checkpoint gates, the clock, the ghost
 * of your best run, best times (yours and the lobby's). The rules are in street-races.js.
 *
 * GameRaces.create({T, scene, toWorld, toLocal, heightAt, audio, store, notice, earn, markBadge, map, player: () => player,
 *   lobby: () => [remote players], third: () => bool}) ->
 *   {poi(), vehiclePrompt(v) -> text | null, vehicleInput(v, input, dt), tick(dt, camera), localState() -> {rb} | null,
 *    race (the running one or null), courses, debug}
 * Start: drive (any motor vehicle or bicycle) to a start arch, stop, △ starts a 3-2-1 count (the brakes are held), then GO.
 * Drive through every gate in order (the next one is the bright gate and the map's waypoint; any streets you like between).
 * Hold △ for a second to give up; getting out of the vehicle ends the run. Your best run is saved with a ghost: next time a
 * see-through copy of your vehicle drives it beside you.
 */
(function (root, factory) {
  root.GameRaces = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function create(ctx) {
    const R = window.StreetRaces, {T, scene, toWorld, toLocal, heightAt, audio} = ctx;
    const courses = R.decode(window.RACES);
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let saved = R.load(store.getItem(R.KEY)), ghosts = null;
    const persist = () => store.setItem(R.KEY, R.save(saved));
    const ghostStore = () => {if (!ghosts) {try {ghosts = JSON.parse(store.getItem(R.GHOST_KEY) || '{}') || {};} catch {ghosts = {};}}return ghosts;};
    const W = (x, s) => {const p = toWorld(x, s);return {x: p.x, z: p.z, y: heightAt(p.x, p.z)};};
    for (const c of courses) {c.gates = c.cps.map(g => ({...g, w3: W(g.x, g.s)}));c.start = c.gates[0];}

    // ---------- Banners (one small picture each, drawn once) ----------
    const texCache = new Map();
    function banner(text, kind) {
      const key = kind + text;if (texCache.has(key)) return texCache.get(key);
      const c = document.createElement('canvas');c.width = 512;c.height = 64;const x = c.getContext('2d');
      for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4';x.fillRect(i * 16, j * 16, 16, 16);}
      x.fillStyle = kind === 'cp' ? '#ff8a00' : kind === 'finish' ? '#d50000' : '#0b5ed7';x.fillRect(88, 6, 336, 52);
      x.fillStyle = '#fff';x.font = 'bold 30px system-ui, Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(text, 256, 33, 320);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;texCache.set(key, t);return t;
    }
    const postM = new T.MeshStandardMaterial({color: 0x2b2d31, roughness: .6, metalness: .4});
    const postG = new T.CylinderGeometry(.12, .14, 4.6, 10);postG.translate(0, 2.3, 0);
    const boxG = new T.BoxGeometry(1, .8, .08);
    // An arch: two posts and a banner over the street; w = the street's width.
    function arch(text, kind) {
      const g = new T.Group(), m = new T.MeshBasicMaterial({map: banner(text, kind), transparent: kind !== 'start', side: T.DoubleSide});
      const L = new T.Mesh(postG, postM), Rr = new T.Mesh(postG, postM), B = new T.Mesh(boxG, m);[L, Rr].forEach(p => {p.castShadow = true;g.add(p);});g.add(B);B.position.y = 4.15;
      g.userData = {L, R: Rr, B, m};return g;
    }
    function placeArch(g, gate, yaw, opacity = 1) {
      const half = gate.w / 2 + 1.6, p = gate.w3, rx = Math.cos(yaw), rz = -Math.sin(yaw), wy = yawWorld(gate.x, gate.s, yaw);
      g.position.set(p.x, p.y, p.z);g.rotation.set(0, wy, 0);
      g.userData.L.position.set(-half, heightAt(p.x - rx * half, p.z - rz * half) - p.y, 0);g.userData.R.position.set(half, heightAt(p.x + rx * half, p.z + rz * half) - p.y, 0);
      g.userData.B.scale.set(half * 2, 1, 1);g.userData.m.opacity = opacity;g.visible = true;
    }
    // A local yaw (0 = south, +s) as the world's rotation.y of a thing whose front looks along it (the arch faces the driver).
    function yawWorld(x, s, yaw) {const a = toWorld(x, s), b = toWorld(x + Math.sin(yaw), s + Math.cos(yaw));return Math.atan2(-(b.x - a.x), -(b.z - a.z)) + Math.PI;}
    // Start arches: built within 300 m, dropped beyond 400 m.
    const starts = courses.map(c => ({c, g: null}));
    function startArches(cam) {
      for (const S of starts) {
        const d = Math.hypot(cam.x - S.c.start.w3.x, cam.z - S.c.start.w3.z);
        if (!S.g && d < 300) {S.g = arch(`START · ${S.c.name}`, 'start');scene.add(S.g);placeArch(S.g, S.c.start, S.c.start.yaw);}
        else if (S.g && d > 400) {scene.remove(S.g);S.g.userData.m.dispose();S.g = null;}
        if (S.g) S.g.visible = !race || race.course !== S.c;
      }
    }
    // The race's two gates: the next (bright) and the one after (faint).
    const gateNow = arch('CHECKPOINT', 'cp'), gateNext = arch('CHECKPOINT', 'cp'), finishArch = arch('FINISH', 'finish');
    for (const g of [gateNow, gateNext, finishArch]) {g.visible = false;scene.add(g);}

    // ---------- The ghost: a see-through copy of your vehicle (one mesh) ----------
    const ghostM = new T.MeshStandardMaterial({color: 0x8fe3ff, emissive: 0x1d6f9a, emissiveIntensity: .7, transparent: true, opacity: .38, depthWrite: false, roughness: .4});
    function ghostMesh(rootObj) {
      rootObj.updateMatrixWorld(true);const inv = new T.Matrix4().copy(rootObj.matrixWorld).invert(), m = new T.Matrix4(), nm = new T.Matrix3(), v = new T.Vector3(), n = new T.Vector3();
      let count = 0;const parts = [];
      rootObj.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || !o.geometry.attributes.position.array.length) return;
        for (let p = o; p && p !== rootObj; p = p.parent) if (!p.visible) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];if (mats.every(x => x && x.transparent)) return;
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;parts.push([o, g]);count += g.attributes.position.count;
      });
      const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);let k = 0;
      for (const [o, g] of parts) {
        m.multiplyMatrices(inv, o.matrixWorld);nm.getNormalMatrix(m);const P = g.attributes.position, N = g.attributes.normal;
        for (let i = 0; i < P.count; i++, k++) {v.fromBufferAttribute(P, i).applyMatrix4(m);pos[k * 3] = v.x;pos[k * 3 + 1] = v.y;pos[k * 3 + 2] = v.z;if (N) {n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();nor[k * 3] = n.x;nor[k * 3 + 1] = n.y;nor[k * 3 + 2] = n.z;}}
        if (g !== o.geometry) g.dispose();
      }
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(pos, 3));geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      const mesh = new T.Mesh(geo, ghostM);mesh.name = 'Race ghost';mesh.renderOrder = 3;return mesh;
    }

    // ---------- The HUD ----------
    const hud = document.createElement('div');hud.id = 'raceHud';hud.hidden = true;
    hud.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:30;font:600 16px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;text-align:center;pointer-events:none;text-shadow:0 1px 3px #000;background:rgba(10,14,22,.55);padding:6px 14px;border-radius:10px;min-width:260px';
    const big = document.createElement('div');big.style.cssText = 'position:fixed;left:50%;top:30%;transform:translate(-50%,-50%);z-index:31;font:800 96px/1 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;text-shadow:0 3px 12px #000';big.hidden = true;
    if (typeof document !== 'undefined' && document.body) {document.body.append(hud, big);}

    // ---------- The race ----------
    let race = null, state = null, clock = 0, rec = null, ghost = null, ghostObj = null, giveUp = 0, delta = null, deltaT = 0;
    const here = () => {const p = ctx.player();return toLocal(p.x, p.z);};
    const bestOf = c => saved.best[c.id] ? saved.best[c.id] / 100 : null;
    const canRace = v => v && !v.aircraft && !v.site && v.kind !== 'excavator' && v.kind !== 'kayak' && !v.job;
    function atStart(v) {
      if (race || !canRace(v) || Math.abs(v.speed) > 3) return null;
      for (const c of courses) if (Math.hypot(v.x - c.start.w3.x, v.z - c.start.w3.z) < 16) return c;
      return null;
    }
    function lobbyLine(c) {const L = R.lobbyBest(ctx.lobby(), courses)[c.id];return L ? ` · lobby best ${R.fmt(L.cs / 100)} (${L.name})` : '';}
    function vehiclePrompt(v) {
      if (state === 'count' || race) return null;
      const c = atStart(v);if (!c) return null;const b = bestOf(c);
      return `△ Race: ${c.name} (${c.gates.length - 1} gates${b ? `, your best ${R.fmt(b)}` : ''}${lobbyLine(c)})`;
    }
    function begin(c, v) {
      race = new R.Race(c, {now: 0});state = 'count';clock = -3;rec = new R.Rec();giveUp = 0;delta = null;
      const G = ghostStore()[c.id];ghost = G ? R.unpack(G.g) : null;race.bestSplits = G && Array.isArray(G.s) ? G.s : null;
      if (ghost && v.group) {ghostObj = ghostMesh(v.group);ghostObj.visible = false;scene.add(ghostObj);}
      race.vehicle = v;race.vname = v.name || v.kind;audio.sfx('beep', {gain: .6});
      ctx.notice(`🏁 ${c.name}: ${c.gates.length - 1} gates through ${c.where}. Any streets between them. Hold △ to give up.`, 5);
    }
    function stop(why) {
      if (!race) return;
      if (ghostObj) {scene.remove(ghostObj);ghostObj.geometry.dispose();ghostObj = null;}
      for (const g of [gateNow, gateNext, finishArch]) g.visible = false;
      if (why) ctx.notice(why, 3);
      if (ctx.map && ctx.map.waypoint === race.wp) ctx.map.waypoint = null;
      race = null;state = null;rec = null;ghost = null;hud.hidden = true;big.hidden = true;
    }
    function vehicleInput(v, input, dt) {
      if (!race) {if (input.pressed.has('triangle')) {const c = atStart(v);if (c) {input.pressed.delete('triangle');begin(c, v);}}return;}
      if (v !== race.vehicle) {stop('Race over: you left the vehicle.');return;}
      if (state === 'count') {input.r2 = 0;input.l2 = 1;input.held.cross = false;}
      if (input.held.triangle) {giveUp += dt;if (giveUp > 1) {stop('🏁 You gave up the race.');return;}} else giveUp = 0;
      input.pressed.delete('triangle');
    }
    function finish() {
      const c = race.course, t = race.time(clock), cs = Math.round(t * 100), old = saved.best[c.id], m = R.medal(c, t);
      const pay = R.pay(c, t, old);
      saved.runs[c.id] = (saved.runs[c.id] || 0) + 1;
      let line = `🏁 ${c.name}: ${R.fmt(t)}`;
      if (!old || cs < old) {
        saved.best[c.id] = cs;saved.veh[c.id] = race.vname;line += old ? ` · new best (−${R.fmt((old - cs) / 100)})` : ' · your first time';
        const G = ghostStore();G[c.id] = {g: R.pack(rec), s: race.splits.map(x => Math.round(x * 100))};try {store.setItem(R.GHOST_KEY, JSON.stringify(G));} catch {}
      } else line += ` · best ${R.fmt(old / 100)}`;
      persist();
      line += m ? ` · ${m === 'gold' ? '🥇 gold' : m === 'silver' ? '🥈 silver' : '🥉 bronze'} (par ${R.fmt(c.par[m])})` : ` · bronze is ${R.fmt(c.par.bronze)}`;
      ctx.earn(pay, `${c.name} finished`);ctx.notice(line, 8);audio.sfx('register');
      if (ctx.markBadge) {ctx.markBadge('race-first');if (m === 'gold') ctx.markBadge('race-gold');if (courses.every(k => saved.best[k.id])) ctx.markBadge('race-all');}
      race.done = true;state = 'done';big.textContent = R.fmt(t);big.hidden = false;setTimeout(() => {if (state === 'done') stop();}, 3500);
    }
    function showGates() {
      const c = race.course, i = race.next, g = c.gates[i], n = c.gates[i + 1];
      const yaw = k => {const a = c.gates[k], b = c.gates[Math.min(k + 1, c.gates.length - 1)], p = c.gates[Math.max(0, k - 1)];return k < c.gates.length - 1 ? Math.atan2(b.x - p.x, b.s - p.s) : Math.atan2(a.x - p.x, a.s - p.s);};
      const last = i === c.gates.length - 1;
      gateNow.visible = !last;finishArch.visible = last;
      placeArch(last ? finishArch : gateNow, g, yaw(i), 1);
      if (n) placeArch(n === c.gates[c.gates.length - 1] ? finishArch : gateNext, n, yaw(i + 1), .35);else gateNext.visible = false;
      if (n === c.gates[c.gates.length - 1] && !last) gateNext.visible = false;
      race.wp = ctx.map ? (ctx.map.waypoint = {x: g.x, s: g.s}) : null;
    }
    const gp = {};
    function tick(dt, camera) {
      startArches(camera.position);
      if (!race) return;
      const p = ctx.player();
      if (p.mode !== 'vehicle' || p.vehicle !== race.vehicle) {if (state !== 'done') stop('Race over: you left the vehicle.');return;}
      clock += dt;const v = race.vehicle;
      if (state === 'count') {
        const n = Math.ceil(-clock);if (n !== race.shown) {race.shown = n;if (n > 0) audio.sfx('beep', {gain: .6});}
        big.hidden = false;big.textContent = n > 0 ? String(n) : 'GO!';
        if (clock >= 0) {state = 'race';audio.sfx('beep', {gain: 1});setTimeout(() => {if (state === 'race') big.hidden = true;}, 700);showGates();}
        hud.hidden = false;hud.textContent = `🏁 ${race.course.name} · get ready`;return;
      }
      if (state !== 'race') return;
      rec.add(clock, v.x, v.y, v.z, v.yaw);
      const L = toLocal(v.x, v.z);
      for (const e of race.tick(clock, {x: L.x, s: L.s})) {
        if (e === 'finish') {finish();return;}
        audio.sfx('beep', {gain: .8});const i = race.next - 1, b = race.bestSplits && race.bestSplits[i];
        if (b) {delta = race.splits[i] - b / 100;deltaT = 3;}
        showGates();
      }
      if (ghost && ghostObj) {
        const q = R.ghostAt(ghost, clock, gp);ghostObj.visible = !!q && Math.hypot(q.x - v.x, q.z - v.z) > 1.5;
        if (q) {ghostObj.position.set(q.x, q.y, q.z);ghostObj.rotation.set(0, q.yaw, 0);}
      }
      deltaT -= dt;const c = race.course, b = bestOf(c);
      hud.hidden = false;
      hud.innerHTML = `🏁 ${c.name} · gate ${Math.min(race.next, c.gates.length - 1)} / ${c.gates.length - 1} · <b>${R.fmt(race.time(clock))}</b>${b ? ` · best ${R.fmt(b)}` : ''}` +
        (delta !== null && deltaT > 0 ? ` · <span style="color:${delta <= 0 ? '#7CFC8A' : '#ff7070'}">${delta <= 0 ? '−' : '+'}${Math.abs(delta).toFixed(2)} s</span>` : '') + (ghost ? ' · 👻 your best' : '');
    }
    // Map markers and a legend line.
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.race-legend')) return;
      const s = document.createElement('span');s.className = 'race-legend';s.innerHTML = '<i class="lg" style="background:#0b5ed7"></i>Street races: 🏁 start arches (drive there, stop, △)';box.insertBefore(s, box.querySelector('small'));
    }
    function poi() {legend();return courses.map(c => ({x: c.start.x, s: c.start.s, color: '#0b5ed7', label: `${c.name} (street race${saved.best[c.id] ? `, best ${R.fmt(saved.best[c.id] / 100)}` : ''})`, glyph: '🏁'}));}
    // Others see your best times (to beat them).
    function localState() {const rb = courses.map(c => saved.best[c.id] || 0);return rb.some(Boolean) ? {rb} : null;}
    return {poi, vehiclePrompt, vehicleInput, tick, localState, courses, get race() {return race;}, get state() {return state;}, get saved() {return saved;}, stop,
      debug: {begin: (i, v) => begin(courses[i], v), gate: () => race && race.gate, clock: () => clock, ghost: () => ghost, ghostObj: () => ghostObj}};
  }
  return {create};
});

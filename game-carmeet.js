/* The car meet at Grefsenkollen utfartsparkering (issue #249, idea 37): a tuning tent where you tune the car you drive
 * (paint, rims, underglow, spoiler, height: car-tuning.js), show bays where you park it to show it (a rating, a little money once
 * a day), a few tuned cars of the game's own, and everybody's tuned cars as they are (the tune rides in the player state).
 *
 * Pure (Node-tested): GameCarMeet.plan(meet) -> {row: b, bays: [{a, b}], tent: {a, b}} in the car park's frame (a along its
 *   long side, b across, metres from its centre): a row of show bays (3.2 m apart) inside the car park, the tent at its end.
 * Browser: GameCarMeet.create({T, lib, scene, toWorld, toLocal, heightAt, audio, store, notice, earn, pay(kr) -> bool, markBadge,
 *   menu (the game's list menu), tuning (CarTuning.create(...)), fleet, vehicles, lobby: () => remotes, player: () => player}) ->
 *   {vehiclePrompt(v), vehicleInput(v, input), tick(dt, camera), localState() -> {tn} | null, poi(), saved, debug,
 *   open(v) the tuning menu anywhere (the garage, issue #259), setOwn(i, tune) that vehicle becomes your tuned car, busy};
 *   onTune (set it: a function (i, tune)) is told each part you buy.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameCarMeet = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const NEAR = 250, FAR = 330, BAY = 3.2;
  const inside = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
  const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
  function frameOf(m) {const u = [Math.sin(m.yaw), Math.cos(m.yaw)], n = [u[1], -u[0]];return {u, n, L: (a, b) => [m.c[0] + u[0] * a + n[0] * b, m.c[1] + u[1] * a + n[1] * b]};}
  // A bay (2.6 × 5.4 m, the car's nose along -b) fits when its corners and a 1 m margin are inside the car park.
  function plan(m) {
    const ring = pairs(m.ring), F = frameOf(m), fits = (a, b, ha, hb) => [[-ha, -hb], [ha, -hb], [ha, hb], [-ha, hb], [0, 0]].every(([x, y]) => inside(F.L(a + x, b + y), ring));
    let best = null;
    for (let b = -m.W / 2 + 4; b <= m.W / 2 - 4; b += 1) {
      let run = [];
      for (let a = -m.L / 2 + 2; a <= m.L / 2 - 2; a += BAY) {
        if (fits(a, b, 2.3, 3.7)) run.push(a);else {if (!best || run.length > best.run.length) best = {b, run};run = [];}
      }
      if (!best || run.length > best.run.length) best = {b, run};
    }
    if (!best || best.run.length < 4) return null;
    const run = best.run, take = Math.min(run.length - 2, 8), start = Math.floor((run.length - 2 - take) / 2);
    const bays = run.slice(start, start + take).map(a => ({a, b: best.b}));
    const tentA = run[start + take] + BAY / 2;
    return {row: best.b, bays, tent: {a: tentA, b: best.b}};
  }
  function create(ctx) {
    const CT = window.CarTuning, M = window.RACES && window.RACES.meet, {T, lib, scene, toWorld, heightAt, audio, tuning} = ctx;
    if (!CT || !M || !tuning) return null;
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let saved = CT.load(store.getItem(CT.KEY));
    const persist = () => store.setItem(CT.KEY, CT.save(saved));
    const F = frameOf(M), P = plan(M), W = (a, b) => {const l = F.L(a, b), w = toWorld(l[0], l[1]);return {x: w.x, z: w.z, y: heightAt(w.x, w.z)};};
    const centre = W(0, 0);
    // The nose of a car in a bay points across the car park (-b): its world yaw.
    const across = (() => {const a = W(0, 0), b = W(0, -1);return Math.atan2(-(b.x - a.x), -(b.z - a.z));})();
    const bays = P ? P.bays.map(q => ({...q, w: W(q.a, q.b)})) : [], tent = P ? W(P.tent.a, P.tent.b) : centre;
    const npcAt = new Set([1, 2, 4, 6].filter(i => i < bays.length));// bays with the game's own tuned cars (the others are free)

    // ---------- The place (built near) ----------
    let built = null;
    const sign = (w, h, draw) => {const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;};
    function build() {
      const g = new T.Group();g.name = 'Car meet (Grefsenkollen)';const solids = [];const disp = [];
      const mk = (geo, m, x, y, z, parent = g) => {const o = new T.Mesh(geo, m);o.position.set(x, y, z);o.castShadow = o.receiveShadow = true;parent.add(o);disp.push(geo);return o;};
      const steel = lib.metal(0xd0d3d6, .35), dark = new T.MeshStandardMaterial({color: 0x23262b, roughness: .7}), red = new T.MeshStandardMaterial({color: 0xb3171d, roughness: .45, metalness: .3});
      const canvasM = new T.MeshStandardMaterial({color: 0xf2f2f0, roughness: .9, side: T.DoubleSide});
      // The tuning tent: a 4 × 4 m gazebo with a TUNING banner, a tool chest and a tyre stack.
      const tg = new T.Group();tg.position.set(tent.x, tent.y, tent.z);tg.rotation.y = across;g.add(tg);
      for (const [x, z] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) mk(new T.CylinderGeometry(.04, .04, 2.6, 8), steel, x, 1.3, z, tg);
      const roof = mk(new T.ConeGeometry(2.95, 1.1, 4, 1, true), canvasM, 0, 3.15, 0, tg);roof.rotation.y = Math.PI / 4;
      const bt = sign(512, 96, (x, w, h) => {x.fillStyle = '#111';x.fillRect(0, 0, w, h);x.fillStyle = '#ff2a6d';x.fillRect(0, h - 10, w, 10);x.fillStyle = '#fff';x.font = 'bold 60px system-ui, Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText('TUNING', w / 2, h / 2 - 4);});
      const banner = new T.Mesh(new T.PlaneGeometry(4, .55), new T.MeshBasicMaterial({map: bt}));banner.position.set(0, 2.38, -2.02);banner.rotation.y = Math.PI;banner.userData.noMerge = true;tg.add(banner);disp.push(banner.geometry, banner.material, bt);
      const back = new T.Mesh(new T.PlaneGeometry(4, .55), dark);back.position.set(0, 2.38, -2.04);tg.add(back);disp.push(back.geometry);
      // (the chest and the tyres stand outside the posts: the car drives in between them)
      mk(new T.BoxGeometry(.5, 1, .9), red, 2.6, .5, 1.2, tg);mk(new T.BoxGeometry(.52, .04, .92), steel, 2.6, 1.02, 1.2, tg);
      for (let i = 0; i < 3; i++) mk(new T.TorusGeometry(.3, .11, 8, 16), dark, -2.6, .11 + i * .22, 1.2, tg).rotation.x = Math.PI / 2;
      // The meet's sign by the tent.
      const st = sign(512, 192, (x, w, h) => {x.fillStyle = '#0d1020';x.fillRect(0, 0, w, h);const gr = x.createLinearGradient(0, 0, w, 0);gr.addColorStop(0, '#2f7bff');gr.addColorStop(1, '#ff4fd0');x.fillStyle = gr;x.fillRect(0, 0, w, 16);x.fillRect(0, h - 16, w, 16);
        x.fillStyle = '#fff';x.font = 'bold 64px system-ui, Arial, sans-serif';x.textAlign = 'center';x.fillText('BILTREFF', w / 2, 92);x.font = '28px system-ui, Arial, sans-serif';x.fillStyle = '#cfd8ff';x.fillText('Car meet · Grefsenkollen', w / 2, 148);});
      const sg = new T.Group(), sp = W(P ? P.tent.a + 4 : 0, P ? P.tent.b - 3 : 0);sg.position.set(sp.x, sp.y, sp.z);sg.rotation.y = across;g.add(sg);
      for (const x of [-1.2, 1.2]) mk(new T.BoxGeometry(.1, 2.6, .1), dark, x, 1.3, 0, sg);
      const sb = new T.Mesh(new T.PlaneGeometry(2.6, .98), new T.MeshStandardMaterial({map: st, roughness: .6}));sb.position.set(0, 2.05, -.04);sb.rotation.y = Math.PI;sb.userData.noMerge = true;sg.add(sb);disp.push(sb.geometry, sb.material, st);
      mk(new T.BoxGeometry(2.6, .98, .04), dark, 0, 2.05, 0, sg);
      // Cones at the show bays' front corners.
      const coneG = new T.ConeGeometry(.16, .45, 10);coneG.translate(0, .225, 0);disp.push(coneG);
      const cones = new T.InstancedMesh(coneG, new T.MeshStandardMaterial({color: 0xff6a00, roughness: .6}), bays.length * 2);const m4 = new T.Matrix4();
      bays.forEach((q, i) => {for (const s of [-1, 1]) {const c = W(q.a + s * 1.35, q.b - 2.9);m4.makeTranslation(c.x, c.y, c.z);cones.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), m4);}});
      cones.castShadow = true;g.add(cones);disp.push(cones.material);
      // The game's own show cars (one InstancedMesh per body type), each with a glow under it.
      const looks = [['sedan', 0x1a5cff, 0x9a3dff], ['hatch', 0xff6416, 0x2f7bff], ['estate', 0x7ccf2a, 0x2bff6a], ['sedan', 0xc8102e, 0xff2a2a]];
      if (ctx.fleet && ctx.fleet.model) {
        const byType = new Map();[...npcAt].forEach((bi, k) => {const L = looks[k % looks.length];if (!byType.has(L[0])) byType.set(L[0], []);byType.get(L[0]).push([bays[bi], L]);});
        const col = new T.Color(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), v = new T.Vector3();
        for (const [type, list] of byType) {
          const geo = ctx.fleet.model(type).near, im = new T.InstancedMesh(geo, ctx.fleet.material, list.length);
          list.forEach(([bay, L], i) => {im.setMatrixAt(i, m4.compose(v.set(bay.w.x, bay.w.y - .04, bay.w.z), q.setFromEuler(e.set(0, across, 0)), one));im.setColorAt(i, col.setHex(L[1]));});
          im.castShadow = im.receiveShadow = true;g.add(im);
          for (const [bay, L] of list) {const pool = new T.Mesh(new T.PlaneGeometry(3.2, 5.6), glowMat(L[2]));pool.rotation.set(-Math.PI / 2, 0, across);pool.position.set(bay.w.x, bay.w.y + .05, bay.w.z);pool.renderOrder = 2;g.add(pool);disp.push(pool.geometry);}
        }
      }
      for (const q of [...npcAt].map(i => bays[i])) {
        const c = Math.cos(across), s = Math.sin(across), pts = [[-1.05, -2.3], [1.05, -2.3], [1.05, 2.3], [-1.05, 2.3]].map(([x, z]) => ({x: q.w.x + x * c + z * s, z: q.w.z - x * s + z * c}));
        solids.push({points: pts, minY: q.w.y - .3, maxY: q.w.y + 1.45, kind: 'car'});
      }
      {const c = Math.cos(across), s = Math.sin(across), at = (x, z) => ({x: tent.x + x * c + z * s, z: tent.z - x * s + z * c});for (const [x, z] of [[2.6, 1.2]]) solids.push({points: [at(x - .25, z - .45), at(x + .25, z - .45), at(x + .25, z + .45), at(x - .25, z + .45)], minY: tent.y - .3, maxY: tent.y + 1.04, kind: 'chest'});}
      if (lib.mergeStatic) lib.mergeStatic(g, o => o.isInstancedMesh);
      scene.add(g);ctx.onSolids(solids, true);
      built = {g, solids, disp, mats: [steel, dark, red, canvasM]};
    }
    const glowMats = new Map();
    function glowMat(hex) {
      if (glowMats.has(hex)) return glowMats.get(hex);
      const c = document.createElement('canvas');c.width = c.height = 64;const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 4, 32, 32, 32);gr.addColorStop(0, 'rgba(255,255,255,1)');gr.addColorStop(.55, 'rgba(255,255,255,.4)');gr.addColorStop(1, 'rgba(255,255,255,0)');x.fillStyle = gr;x.fillRect(0, 0, 64, 64);
      const m = new T.MeshBasicMaterial({color: hex, map: new T.CanvasTexture(c), transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4});glowMats.set(hex, m);return m;
    }
    function drop() {
      if (!built) return;ctx.onSolids(built.solids, false);scene.remove(built.g);
      built.g.traverse(o => {if (o.geometry && !(ctx.fleet && o.isInstancedMesh && o.material === ctx.fleet.material)) o.geometry.dispose();});
      for (const d of built.disp) if (d.dispose) d.dispose();for (const m of built.mats) m.dispose();
      for (const m of glowMats.values()) {m.map.dispose();m.dispose();}glowMats.clear();built = null;
    }

    // ---------- Your tuned car, and everybody's ----------
    const vehicles = ctx.vehicles, mine = () => saved.car >= 0 ? vehicles[saved.car] : null;
    const remote = new Map();// vehicle number -> tune (from the others' st.tn)
    let started = false;
    function own() {const v = mine();if (v && !remote.has(saved.car)) tuning.apply(v, saved.tune);}
    function lobbyTunes() {
      const now = new Map();
      for (const r of ctx.lobby()) {const t = r && r.st && CT.fromNet(r.st.tn);if (t && vehicles[t.i] && CT.canTune(vehicles[t.i])) now.set(t.i, t.tune);}
      for (const [i, t] of now) {const o = remote.get(i);if (!o || o.join() !== t.join()) {tuning.apply(vehicles[i], t);remote.set(i, t);}}
      for (const i of [...remote.keys()]) if (!now.has(i)) {remote.delete(i);if (i === saved.car) own();else tuning.strip(vehicles[i]);}
    }
    // ---------- The tuning menu ----------
    let session = null;// {v, tune (what is on now), base (paid for), part}
    const atTent = v => v && Math.hypot(v.x - tent.x, v.z - tent.z) < 6 && Math.abs(v.speed) < 1;
    function vehiclePrompt(v) {
      if (!P || session || !atTent(v)) return null;
      if (!CT.canTune(v)) return '🔧 The tuning tent tunes cars, vans and motorcycles only';
      return `🔧 △ Tune this ${v.kind === 'motorcycle' ? 'motorcycle' : v.kind === 'van' ? 'van' : 'car'}`;
    }
    const KR = n => `${n.toLocaleString('nb-NO')} kr`;
    function openMenu(v) {
      const i = vehicles.indexOf(v), mineNow = i === saved.car, base = mineNow ? saved.tune.slice() : (remote.get(i) || CT.stock()).slice();
      session = {v, i, tune: base.slice(), base, part: null, sel: -1};
      const top = () => ({
        title: () => `🔧 Tuning · ${v.name || 'your car'}`,
        note: () => mineNow || saved.car < 0 ? 'Choose a part to change. You see it on the car before you pay.' : 'This becomes your tuned car (your old one goes back to stock).',
        items: () => [...CT.ORDER.map((k, n) => ({label: `${CT.NAMES[k]}: ${CT.PARTS[k][session.tune[n]].name}`, sub: k === 'glow' ? 'best at night' : '', keep: true, act: () => partMenu(n)})),
          {label: 'Done', act: () => close()}],
        onClose: () => close()
      });
      session.top = top;ctx.menu.show(top());
    }
    function partMenu(n) {
      const k = CT.ORDER[n];session.part = n;session.sel = -1;
      ctx.menu.show({title: () => `🔧 ${CT.NAMES[k]}`, note: () => 'Move up and down to try one on the car first.',
        items: () => CT.PARTS[k].map((p, j) => ({label: `${p.name}${j === session.base[n] ? ' (on the car)' : ''}`, sub: j === session.base[n] ? '' : p.kr ? KR(p.kr) : 'free', keep: true, preview: j, act: () => buy(n, j)})),
        onClose: () => {if (session && session.part === n) {session.part = null;session.tune = session.base.slice();tuning.apply(session.v, session.tune);setTimeout(() => {if (session && !ctx.menu.open) ctx.menu.show(session.top());}, 0);}}});
      ctx.menu.sel = session.base[n];ctx.menu.render();
    }
    function buy(n, j) {
      const t = session.base.slice();t[n] = j;const kr = CT.price(session.base, t);
      if (kr > 0 && !ctx.pay(kr)) {ctx.notice(`Not enough money for ${CT.PARTS[CT.ORDER[n]][j].name} (${KR(kr)}).`, 3);return;}
      const v = session.v, old = mine();
      if (session.i !== saved.car && old && old !== v && !remote.has(saved.car)) tuning.strip(old);
      saved.car = session.i;saved.tune = t;saved.name = v.name || '';persist();session.base = t.slice();session.tune = t.slice();tuning.apply(v, t);
      if (api.onTune) api.onTune(session.i, t.slice());// the garage keeps the stored car's tune (issue #259)
      audio.sfx(kr ? 'register' : 'click');ctx.notice(`🔧 ${CT.PARTS[CT.ORDER[n]][j].name}${kr ? ` · ${KR(kr)}` : ''}. Others in your lobby see your car like this.`, 3.5);
      session.part = null;ctx.menu.show(session.top());
    }
    function close() {if (!session) return;tuning.apply(session.v, session.base);session = null;if (ctx.menu.open) ctx.menu.close();}
    function vehicleInput(v, input) {
      if (session) {input.r2 = 0;input.l2 = 1;return;}// the car stays put while you choose
      if (input.pressed.has('triangle') && P && atTent(v) && CT.canTune(v)) {input.pressed.delete('triangle');openMenu(v);}
    }
    // ---------- Showing your car in a bay ----------
    let showT = 0;
    const today = () => {const d = new Date();return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;};
    function showTick(dt) {
      const p = ctx.player(), v = p.mode === 'vehicle' ? p.vehicle : null;
      if (!v || v !== mine() || Math.abs(v.speed) > .2 || !bays.some((q, i) => !npcAt.has(i) && Math.hypot(v.x - q.w.x, v.z - q.w.z) < 2.2)) {showT = 0;return;}
      showT += dt;if (showT < 2 || showT - dt >= 2) return;
      const r = CT.rating(saved.tune), first = saved.shown !== today();
      ctx.notice(`📸 Your ${v.name || 'car'} at the car meet: ${r} / 10 (${CT.describe(saved.tune)}). ${r >= 8 ? 'People gather round and take pictures.' : r >= 4 ? 'A few people stop to look.' : 'Add more parts at the tuning tent for a better score.'}`, 6);
      if (first && r > 0) {saved.shown = today();persist();ctx.earn(r * 25, 'Shown at the car meet');}
      if (ctx.markBadge && r >= 5) ctx.markBadge('car-meet');
    }
    function tick(dt, camera) {
      if (!started) {started = true;own();}
      const d = Math.hypot(camera.position.x - centre.x, camera.position.z - centre.z);
      if (!built && d < NEAR && P) build();else if (built && d > FAR) drop();
      lobbyTunes();tuning.tick();showTick(dt);
      // The menu: the part the cursor is on goes on the car at once.
      if (session && session.part !== null && ctx.menu.open) {const s = ctx.menu.sel;if (s !== session.sel) {session.sel = s;const t = session.base.slice();t[session.part] = s;session.tune = t;tuning.apply(session.v, t);}}
      if (session && (ctx.player().vehicle !== session.v || ctx.player().mode !== 'vehicle')) close();
    }
    // The garage (issue #259, game-garage.js): a car taken out of your garage becomes your tuned car with its own parts.
    function setOwn(i, tune) {
      const v = vehicles[i];if (!v || !CT.canTune(v)) return;
      const old = mine();if (old && old !== v && !remote.has(saved.car)) tuning.strip(old);
      saved.car = i;saved.tune = CT.clean(tune);saved.name = v.name || '';persist();if (!remote.has(i)) tuning.apply(v, saved.tune);
    }
    const localState = () => saved.car >= 0 && !CT.isStock(saved.tune) ? {tn: [saved.car, ...saved.tune]} : null;
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.meet-legend')) return;
      const s = document.createElement('span');s.className = 'meet-legend';s.innerHTML = '<i class="lg" style="background:#9a3dff"></i>Car meet: 🔧 tune your car (drive into the tent, △), show it in a bay';box.insertBefore(s, box.querySelector('small'));
    }
    const poi = () => {legend();return [{x: M.c[0], s: M.c[1], color: '#9a3dff', label: `Car meet · ${M.name} (tuning tent)`, glyph: '🔧'}];};
    const api = {vehiclePrompt, vehicleInput, tick, localState, poi, get saved() {return saved;}, bays, tent, plan: P, remote, open: v => openMenu(v), setOwn, get busy() {return !!session;}, onTune: null,
      debug: {build, drop, built: () => built, open: v => openMenu(v), session: () => session}};
    return api;
  }
  return {plan, create};
});

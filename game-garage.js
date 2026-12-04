/* The garage (issue #259, idea 42), in the browser: a real row of eight lock-up garages off Trondheimsveien (garage.js: OSM way
 * 110464737, 300 m east of Haarklous plass). Buy a box (1 200 kr, once), drive a car in and keep it there, take it out again,
 * paint and tune it in the garage with the car meet's tuning menu (game-carmeet.js, car-tuning.js: no second paint system).
 *
 * Owning a vehicle: there are no bought cars in the game. A vehicle you keep in your box is yours: the box remembers its number,
 *   its type, its colour and its tune ('haarklous-garage-v1', on your account). The car stays in the box while the game runs (the
 *   lobby sees it there); after a restart a stand-in of the same type and colour waits in the box, and taking it out brings that
 *   vehicle number back into the box (or, if somebody uses it, a free vehicle of the same type). No vehicle is added and no
 *   vehicle number changes.
 * Controls: in a car in front of (or in) the row, △ opens the garage: keep it in a box, buy a box, paint and tune it. On foot at
 *   the doors, □ opens it: take a car out (you sit in it, in the box, nose to the lane), buy a box. Your doors roll up when you
 *   come near; closed doors are solid.
 * Light: the row (merged), the doors and the stand-ins are built within 220 m of the camera and dropped beyond 280 m.
 *
 * GameGarage.prepare(D) (before Surroundings.create): the plain block the map has for the row goes. GameGarage.create({T, lib,
 *   scene, toWorld(x, s), toLocal(x, z), heightAt(x, z), store, notice, menu, pay(kr), money(), kr(v), sfx(name), vehicles,
 *   fleet(), meet(), player(), drive(v), exit(), place(x, z, yaw, y), busy(i), far(v), solids(key, list)})
 *   -> {tick(dt, camera), prompt(player), vehiclePrompt(v), vehicleInput(v, input), onTune(i, tune), poi(), debug}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameGarage = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function prepare(D) {
    const G = typeof window !== 'undefined' && window.Garage;if (!G || !D || !D.buildings) return -1;const r = G.ROW.ring[0];
    const i = D.buildings.findIndex(b => b.r && b.r.o && Math.abs(b.r.o[0] - r[0]) < .05 && Math.abs(b.r.o[1] - r[1]) < .05);
    if (i >= 0) D.buildings[i].gone = true;return i;
  }
  const NEAR = 220, FAR = 280, MAX_OWN = 4;
  function create(ctx) {
    const G = window.Garage, CT = window.CarTuning, {T, lib, scene, toWorld, heightAt, vehicles} = ctx;
    if (!G) return null;
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let s = G.load(store.getItem(G.KEY));
    const persist = () => store.setItem(G.KEY, G.save(s));
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('haarklous-progress', () => {s = G.load(store.getItem(G.KEY));standKey = '';});
    const KR = v => ctx.kr ? ctx.kr(v) : `${v} kr`, sfx = n => {if (ctx.sfx) ctx.sfx(n);};
    // ---------- The row's frame in the world: a along the doors, b out to the lane ----------
    const Fr = G.frame(), L = Fr.L, D = Fr.D, BW = G.boxW(), H = G.ROW.H;
    const W = (a, b) => {const l = Fr.at(a, b);return toWorld(l[0], l[1]);};
    const o = W(0, 0), ua = (p => [p.x - o.x, p.z - o.z])(W(1, 0)), nb = (p => [p.x - o.x, p.z - o.z])(W(0, 1));
    const theta = Math.atan2(-ua[1], ua[0]), sb = nb[0] * Math.sin(theta) + nb[1] * Math.cos(theta) > 0 ? 1 : -1;// the group: x = a, z = sb · b
    const ab = (x, z) => {const dx = x - o.x, dz = z - o.z;return {a: dx * ua[0] + dz * ua[1], b: dx * nb[0] + dz * nb[1]};};
    let gy = -Infinity;for (let a = 0; a <= L; a += L / 6) for (const b of [-D, -D / 2, 0]) {const p = W(a, b);gy = Math.max(gy, heightAt(p.x, p.z));}
    const floorY = gy + .02;
    const yawOut = Math.atan2(-nb[0], -nb[1]);// a vehicle's nose to the lane (forward is (−sin yaw, −cos yaw))
    const centre = W(L / 2, -D / 2), lanePt = k => {const l = G.lane(k);return W(l.a, l.b);};
    const owns = k => s.own.includes(k);

    // ---------- The doors (owned ones roll up when you are near) ----------
    const doorOpen = new Array(G.ROW.n).fill(0), doorWant = new Array(G.ROW.n).fill(false);
    let solidKey = '';
    function setSolids() {
      const key = doorWant.map(Boolean).join() + '|' + stand.key;if (key === solidKey) return;solidKey = key;
      const list = G.solids(k => doorWant[k]).map(([a0, a1, b0, b1, y0, y1]) => ({points: [W(a0, b0), W(a1, b0), W(a1, b1), W(a0, b1)].map(p => ({x: p.x, z: p.z})), minY: floorY + y0 - (y0 === 0 ? .4 : 0), maxY: floorY + y1, kind: 'garage'}));
      ctx.solids('garage', [...list, ...stand.solids]);
    }

    // ---------- The model (built near) ----------
    let built = null;
    function numbers() {
      const c = document.createElement('canvas');c.width = 1024;c.height = 64;const x = c.getContext('2d');
      for (let k = 0; k < G.ROW.n; k++) {
        const cx = (k + .5) * 1024 / G.ROW.n;x.fillStyle = owns(k) ? '#1f7a3a' : '#2b2f33';x.fillRect(cx - 34, 8, 68, 48);
        x.fillStyle = '#fff';x.font = 'bold 34px system-ui, Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(owns(k) ? `${k + 1}✓` : `${k + 1}`, cx, 33);
      }
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;
    }
    function build() {
      const g = new T.Group();g.name = 'Garages (Trondheimsveien)';g.position.set(o.x, floorY, o.z);g.rotation.y = theta;
      const wallM = lib.plaster ? lib.plaster(0xb9b2a5) : new T.MeshStandardMaterial({color: 0xb9b2a5}), roofM = lib.paint(0x3b3d40, .7), floorM = lib.concrete(0x7d7b77), doorM = lib.metal(0xaeb4ba, .45), trimM = lib.paint(0x2b2f33, .5);
      const box = (a0, a1, b0, b1, y0, y1, m, parent = g) => {const w = a1 - a0, h = y1 - y0, d = Math.abs(b1 - b0);if (w <= 0 || h <= 0 || d <= 0) return null;const q = new T.Mesh(new T.BoxGeometry(w, h, d), m);q.position.set((a0 + a1) / 2, (y0 + y1) / 2, sb * (b0 + b1) / 2);q.castShadow = q.receiveShadow = true;parent.add(q);return q;};
      box(0, L, -D, 0, -.25, 0, floorM);// the concrete floor (2 cm over the ground at its highest)
      for (const [a0, a1, b0, b1, y0, y1] of G.solids(() => true)) box(a0, a1, b0, b1, y0, y1, y0 >= H ? roofM : wallM);
      box(0, L, .3, .36, H - .05, H + .22, trimM);// the roof's edge over the doors
      if (lib.mergeStatic) lib.mergeStatic(g);
      // The doors: one panel each (one InstancedMesh), its top at the lintel, rolled up by scaling it from the top.
      const doorG = new T.BoxGeometry(BW - 2 * G.DOOR.side, G.DOOR.h, .06);doorG.translate(0, -G.DOOR.h / 2, 0);
      const doors = new T.InstancedMesh(doorG, doorM, G.ROW.n);doors.userData.noMerge = true;doors.castShadow = true;doors.name = 'Garage doors';g.add(doors);
      // The box numbers over the doors (green: yours).
      const tex = numbers(), plate = new T.Mesh(new T.PlaneGeometry(L, .32), new T.MeshBasicMaterial({map: tex, transparent: true, alphaTest: .5}));
      plate.position.set(L / 2, (G.DOOR.h + H) / 2, sb * .012);plate.rotation.y = sb > 0 ? 0 : Math.PI;plate.userData.noMerge = true;g.add(plate);
      scene.add(g);
      built = {g, doors, doorG, doorKey: '', plate, tex, mats: [wallM, roofM, floorM, doorM, trimM], ownKey: s.own.join()};
    }
    function drop() {
      if (!built) return;scene.remove(built.g);
      built.g.traverse(q => {if (q.geometry && q.geometry !== built.doorG && !q.isInstancedMesh) q.geometry.dispose();});built.doors.dispose();built.doorG.dispose();
      built.tex.dispose();built.plate.material.dispose();for (const m of built.mats) if (m.dispose && !m.shared) m.dispose();
      built = null;standDrop();
    }

    // ---------- The stand-ins: the cars you keep, when their vehicle is not standing in the box ----------
    const stand = {key: '', meshes: [], solids: []};
    let standKey = '';
    const shapeOf = type => {const f = ctx.fleet && ctx.fleet();if (!f) return null;return f.SHAPES[type] || ['motorcycle', 'moped', 'bicycle'].includes(type) ? type : 'hatch';};
    function standDrop() {for (const m of stand.meshes) {if (m.parent) m.parent.remove(m);m.dispose && m.dispose();}stand.meshes = [];standKey = '';}
    function spotPose(k) {const sp = G.spot(k), w = W(sp.a, sp.b);return {x: w.x, z: w.z, y: floorY, yaw: yawOut};}
    const inBox = (v, k) => v && Math.hypot(v.x - spotPose(k).x, v.z - spotPose(k).z) < 1.5;
    function standTick() {
      const list = s.cars.filter(c => !inBox(vehicles[c.i], c.box));
      const key = list.map(c => `${c.box}:${c.type}:${c.col}`).join();
      if (key !== stand.key) {
        // (the solids: a box round each stand-in, so nobody walks through it)
        stand.key = key;stand.solids = list.map(c => {const sp = G.spot(c.box), hw = c.type === 'bicycle' || c.type === 'moped' || c.type === 'motorcycle' ? .4 : .95, hl = c.type === 'van' ? 2.6 : 2.3;
          return {points: [W(sp.a - hw, sp.b - hl), W(sp.a + hw, sp.b - hl), W(sp.a + hw, sp.b + hl), W(sp.a - hw, sp.b + hl)].map(p => ({x: p.x, z: p.z})), minY: floorY - .3, maxY: floorY + 1.5, kind: 'car'};});
      }
      if (!built) return;
      if (key === standKey) return;
      standDrop();standKey = key;const f = ctx.fleet && ctx.fleet();if (!f || !list.length) return;
      const byType = new Map();for (const c of list) {const t = shapeOf(c.type);if (!byType.has(t)) byType.set(t, []);byType.get(t).push(c);}
      const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), p = new T.Vector3(), col = new T.Color();
      for (const [type, cars] of byType) {
        const im = new T.InstancedMesh(f.model(type).near, f.material, cars.length);im.name = `Garage: your ${type}`;
        cars.forEach((c, i) => {const ps = spotPose(c.box);im.setMatrixAt(i, m4.compose(p.set(ps.x, ps.y - .03, ps.z), q.setFromEuler(e.set(0, ps.yaw, 0)), one));im.setColorAt(i, col.setHex(c.col));});
        im.castShadow = im.receiveShadow = true;scene.add(im);stand.meshes.push(im);
      }
    }

    // ---------- Keeping a vehicle, taking it out, buying a box ----------
    const PAINT = CT ? CT.ORDER.indexOf('paint') : 0;
    function colourOf(v, tune) {
      if (CT && tune && tune[PAINT] > 0) return CT.PARTS.paint[tune[PAINT]].hex;
      if (v.paint && v.paint.getHex) return v.paint.getHex();if (Number.isFinite(v.colourHex)) return v.colourHex;
      let c = null;if (v.group) v.group.traverse(q => {if (!c && q.isMesh && q.material && q.material.color && q.name !== 'glass') c = q.material.color.getHex();});
      return c ?? 0x8a8f96;
    }
    function buyBox(k = G.nextToBuy(s)) {
      if (k === null || owns(k)) return false;
      if (s.own.length >= MAX_OWN) {ctx.notice(`You have ${MAX_OWN} boxes – that is the most one person can have.`, 4);return false;}
      if (!ctx.pay(G.BOX_KR)) {sfx('locked');ctx.notice(`A box costs ${KR(G.BOX_KR)} – not enough money.`, 3);return false;}
      s.own = [...s.own, k].sort((x, y) => x - y);persist();sfx('register');ctx.notice(`🔑 Box ${k + 1} is yours (${KR(G.BOX_KR)}, for good). Drive a car in and press △ to keep it there.`, 6);
      if (built) {built.tex.dispose();built.tex = numbers();built.plate.material.map = built.tex;built.plate.material.needsUpdate = true;}
      return true;
    }
    function keep(v, k) {
      const why = G.canKeep(v);if (why) {ctx.notice(why, 3);return false;}
      if (!owns(k) || G.carIn(s, k)) return false;
      const i = vehicles.indexOf(v), mt = ctx.meet && ctx.meet(), tune = mt && mt.saved.car === i ? CT.clean(mt.saved.tune) : (CT ? CT.stock() : []);
      const ps = spotPose(k), a = v.netGet();a[0] = ps.x;a[1] = heightAt(ps.x, ps.z);a[2] = ps.z;a[3] = ps.yaw;a[4] = 0;a[5] = 0;a[6] = 0;v.netSet(a);v.speed = 0;
      s.cars.push({box: k, i, type: G.typeOf(v), col: colourOf(v, tune), name: v.name || 'car', tune});persist();
      doorWant[k] = true;if (ctx.player().vehicle === v) ctx.exit();
      const l = lanePt(k);ctx.place(l.x, l.z, yawOut + Math.PI, floorY);
      sfx('click');ctx.notice(`🅿 The ${v.name || 'vehicle'} is in box ${k + 1}. □ at the door takes it out again.`, 5);
      return true;
    }
    function takeOut(k) {
      const rec = G.carIn(s, k);if (!rec) return false;const pl = ctx.player();
      const i = G.pickVehicle(vehicles, rec, j => ctx.busy(j), v => ctx.far(v));
      if (i < 0) {ctx.notice(`Every ${rec.type} in town is in use just now – try again in a moment.`, 4);return false;}
      const v = vehicles[i], ps = spotPose(k), a = v.netGet();a[0] = ps.x;a[1] = heightAt(ps.x, ps.z);a[2] = ps.z;a[3] = ps.yaw;a[4] = 0;a[5] = 0;a[6] = 0;v.netSet(a);v.speed = 0;
      s.cars = s.cars.filter(c => c !== rec);persist();doorWant[k] = true;doorOpen[k] = 1;
      const mt = ctx.meet && ctx.meet();if (mt && CT && rec.tune && !CT.isStock(rec.tune)) mt.setOwn(i, rec.tune);
      void pl;ctx.drive(v);sfx('click');return true;
    }
    // A part bought in the tuning menu: the car you keep (when it is back in a box) keeps it.
    function onTune(i, tune) {for (const c of s.cars) if (c.i === i) {c.tune = tune.slice();c.col = colourOf(vehicles[i], tune);persist();}}

    // ---------- Prompts and menus ----------
    const inLane = (x, z, m = 1) => {const q = ab(x, z);return q.a > -m && q.a < L + m && q.b > -D && q.b < 7.5;};
    let menuOpen = false;
    function vehiclePrompt(v) {
      if (!v || v.aircraft || menuOpen || !inLane(v.x, v.z) || Math.abs(v.speed) > 3) return null;
      const mt = ctx.meet && ctx.meet();if (mt && mt.busy) return null;
      const why = G.canKeep(v);if (why) return `🅿 ${why}`;
      return s.own.length ? `🅿 △ Your garage: keep the ${v.name || 'vehicle'} here · paint and tune it` : `🅿 △ Garages: buy a box (${KR(G.BOX_KR)}) and keep this ${v.kind === 'motorcycle' ? 'motorcycle' : 'car'} here`;
    }
    function vehicleInput(v, input) {
      if (menuOpen) {input.r2 = 0;input.l2 = 0;v.speed *= .9;return;}// the car stays put while you choose
      if (input.pressed.has('triangle') && vehiclePrompt(v) && !G.canKeep(v)) {input.pressed.delete('triangle');carMenu(v);}
    }
    function carMenu(v) {
      menuOpen = true;const mt = ctx.meet && ctx.meet();
      ctx.menu.show({title: () => `🅿 Garages · Trondheimsveien · ${KR(ctx.money())}`, note: () => `${v.name || 'This vehicle'}: keep it in one of your boxes (it drives in by itself), or paint and tune it here.`,
        items: () => [
          ...s.own.map(k => {const c = G.carIn(s, k);return c ? {label: `Box ${k + 1}: your ${c.name}`, sub: 'taken', done: true, act: () => {}} : {label: `Keep it in box ${k + 1}`, act: () => keep(v, k)};}),
          ...(G.nextToBuy(s) !== null && s.own.length < MAX_OWN ? [{label: `Buy box ${G.nextToBuy(s) + 1} · ${KR(G.BOX_KR)}`, sub: 'yours for good', keep: true, act: () => buyBox()}] : []),
          ...(mt && CT && CT.canTune(v) ? [{label: 'Paint and tune it', sub: 'paint, rims, underglow, spoiler, height', act: () => setTimeout(() => mt.open(v), 0)}] : []),
          {label: 'Close', act: () => {}}],
        onClose: () => {menuOpen = false;}});
    }
    function prompt(pl) {
      if (pl.mode !== 'foot') return null;
      const q = ab(pl.x, pl.z);if (q.a < 0 || q.a > L || q.b < -.6 || q.b > 3.6 || Math.abs(pl.feet - floorY) > 2) return null;
      const k = Math.max(0, Math.min(G.ROW.n - 1, Math.floor(q.a / BW))), c = G.carIn(s, k);
      if (owns(k) && c) return {text: `□ Box ${k + 1}: take out your ${c.name}`, act: () => takeOut(k)};
      return {text: owns(k) ? `□ Box ${k + 1} is yours (empty) · your garage` : `□ Garages: ${s.own.length ? 'your boxes, ' : ''}buy a box (${KR(G.BOX_KR)})`, act: () => footMenu()};
    }
    function footMenu() {
      ctx.menu.show({title: () => `🅿 Garages · Trondheimsveien · ${KR(ctx.money())}`, note: () => 'Drive a car, van, motorcycle or bicycle up to the row and press △ to keep it in your box.',
        items: () => [
          ...s.own.map(k => {const c = G.carIn(s, k);return c ? {label: `Take out your ${c.name}`, sub: `box ${k + 1}`, act: () => takeOut(k)} : {label: `Box ${k + 1}: empty`, sub: 'drive in and press △', done: true, act: () => {}};}),
          ...(G.nextToBuy(s) !== null && s.own.length < MAX_OWN ? [{label: `Buy box ${G.nextToBuy(s) + 1} · ${KR(G.BOX_KR)}`, sub: 'yours for good', keep: true, act: () => buyBox()}] : []),
          {label: 'Close', act: () => {}}]});
    }

    // ---------- Every frame ----------
    function tick(dt, camera) {
      const d = Math.hypot(camera.position.x - centre.x, camera.position.z - centre.z);
      if (!built && d < NEAR) build();else if (built && d > FAR) drop();
      const pl = ctx.player(), v = pl.mode === 'vehicle' ? pl.vehicle : null;
      for (let k = 0; k < G.ROW.n; k++) {
        const l = lanePt(k), near = owns(k) && (Math.hypot(pl.x - l.x, pl.z - l.z) < 14 || (v && Math.hypot(v.x - l.x, v.z - l.z) < 16)) && Math.abs(pl.feet - floorY) < 4;
        doorWant[k] = near;doorOpen[k] = Math.max(0, Math.min(1, doorOpen[k] + (near ? 1 : -1) * dt / 1.6));
      }
      if (built) {
        const key = doorOpen.map(x => x.toFixed(3)).join();
        if (key !== built.doorKey) {built.doorKey = key;const m4 = new T.Matrix4();for (let k = 0; k < G.ROW.n; k++) {const [a0, a1] = G.boxRect(k);built.doors.setMatrixAt(k, m4.makeScale(1, 1 - .93 * doorOpen[k], 1).setPosition((a0 + a1) / 2, G.DOOR.h, sb * -.08));}built.doors.instanceMatrix.needsUpdate = true;built.doors.computeBoundingSphere();}
      }
      if (built && built.ownKey !== s.own.join()) {built.ownKey = s.own.join();built.tex.dispose();built.tex = numbers();built.plate.material.map = built.tex;built.plate.material.needsUpdate = true;}
      standTick();setSolids();
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.garage-legend')) return;
      const el = document.createElement('span');el.className = 'garage-legend';el.innerHTML = `<i class="lg" style="background:#546e7a"></i>🚘 Garages (Trondheimsveien): buy a box (${KR(G.BOX_KR)}), keep your cars, paint and tune them`;box.insertBefore(el, box.querySelector('small'));
    }
    const poi = () => {legend();const l = ctx.toLocal(centre.x, centre.z);return [{x: l.x, s: l.s, color: '#546e7a', label: `Garages · Trondheimsveien${s.own.length ? ` (your box${s.own.length > 1 ? 'es' : ''}: ${s.own.map(k => k + 1).join(', ')})` : ''}`, glyph: '🚘'}];};
    return {tick, prompt, vehiclePrompt, vehicleInput, onTune, poi, get menuOpen() {return menuOpen;},
      debug: {state: () => s, set: v => {s = v;persist();}, frame: Fr, W, ab, floorY, centre, spotPose, lanePt, keep, takeOut, buyBox, built: () => built, stand, doorOpen, doorWant, carMenu, footMenu}};
  }
  return {prepare, create};
});

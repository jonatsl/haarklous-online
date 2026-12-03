/* The other thirteen odd jobs (issue #225), each its own small rule. They plug into game-oddjobs.js (GameOddJobs.RT):
 *   site(K) -> {x, s, yaw} the start (the job's sign), dress(K, group) things by the sign, begin(K, c) (false: cannot start),
 *   tick(K, c, dt, input, live), prompt(K, c, player) -> {text, act}, input(K, c, dt, input) (buttons a job's panel owns),
 *   hud(K, c), timeUp(K, c), end(K, c, why), payEnd(K, c, result) -> kr, summary(K, c, result).
 * K is the kit (game-oddjobs.js), c the job you are on ({id, job, shift, st, objs, gear, sack}). Positions are local metres (x east,
 * s south) unless they end in W (world). Everything a job makes goes in c.objs (removed when the job ends).
 */
(function (root) {
  'use strict';
  const G = root.GameOddJobs;if (!G) return;
  const RT = G.RT, startOf = G.startOf;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // An object (built facing +z) at a local place, turned to local yaw.
  const put = (K, o, x, s, yaw = 0, dy = 0) => {const w = K.toW(x, s);o.position.set(w.x, K.yAt(w.x, w.z) + dy, w.z);o.rotation.y = K.rotY(yaw);return o;};
  // f metres forward and r metres to the side (the sign's +x) of a site.
  const off = (st, f, r = 0) => {const a = st.yaw || 0;return {x: st.x + Math.sin(a) * f + Math.cos(a) * r, s: st.s + Math.cos(a) * f - Math.sin(a) * r};};
  const NAMES = ['Kari', 'Ole', 'Ingrid', 'Ahmed', 'Sofie', 'Lars', 'Maja', 'Jonas', 'Nora', 'Emil', 'Aisha', 'Henrik', 'Leah', 'Tobias', 'Fatima', 'Sindre'];
  const SHIRTS = [0x6d4c41, 0x37474f, 0x8e2430, 0x2e5d4b, 0x4a5a8c, 0xa0703a, 0x5b3e7a, 0x2b2b2b, 0xc2185b, 0x00796b];
  const rint = n => Math.floor(Math.random() * n);
  // A person (GameAvatars) at a local place; walk(K, p, to, speed, dt) walks it there (true when there).
  function person(K, c, x, s, seed = rint(1e6)) {
    const name = NAMES[seed % NAMES.length], av = K.npc(seed, name, SHIRTS[seed % SHIRTS.length]);put(K, av.group, x, s);
    const p = {av, name, x, s, seed};(c.st.people || (c.st.people = [])).push(p);return p;
  }
  function walk(K, p, to, speed, dt) {
    const dx = to.x - p.x, ds = to.s - p.s, d = Math.hypot(dx, ds);
    if (d < .15) {p.av.pose({stance: 'stand', speed: 0, dt});return true;}
    const k = Math.min(d, speed * dt);p.x += dx / d * k;p.s += ds / d * k;
    const w = K.toW(p.x, p.s);p.av.group.position.set(w.x, K.yAt(w.x, w.z), w.z);p.av.group.rotation.y = K.rotY(Math.atan2(dx, ds)) + Math.PI;
    p.av.pose({stance: 'stand', speed, dt});return false;
  }
  const faceTo = (K, p, q) => {p.av.group.rotation.y = K.rotY(Math.atan2(q.x - p.x, q.s - p.s)) + Math.PI;};
  const dropPerson = (K, c, p) => {K.dropNpc(p.av);c.st.people = (c.st.people || []).filter(q => q !== p);};
  const peopleTick = (K, c, dt) => {for (const p of c.st.people || []) p.av.update(dt, K.ctx.camera, true);};
  const dropPeople = (K, c) => {for (const p of (c.st.people || []).slice()) dropPerson(K, c, p);};
  // A floating yellow marker (where to go).
  const marker = (K, c, x, s, h = 2.2) => {const m = new K.T.Mesh(new K.T.OctahedronGeometry(.2), new K.T.MeshBasicMaterial({color: 0xffc21a}));m.scale.y = 1.6;put(K, m, x, s, 0, h);c.objs.add(m);return m;};
  const spin = (m, dt) => {if (m) m.rotation.y += dt * 2.5;};
  const doorAt = i => {const d = root.JOBS && root.JOBS.doors[i];return d ? {x: d.x, s: d.s, yaw: d.f, a: d.a} : null;};
  const here = K => K.here();
  const near = (a, b, r) => Math.hypot(a.x - b.x, a.s - b.s) < r;
  // Where you look, flat (local x, s), one metre long.
  function lookDir(K) {const f = K.ctx.camera.getWorldDirection(new K.T.Vector3()), P = K.ctx.player, a = K.toL(P.x, P.z), b = K.toL(P.x + f.x, P.z + f.z), n = Math.hypot(b.x - a.x, b.s - a.s) || 1;return {x: (b.x - a.x) / n, s: (b.s - a.s) / n};}
  const late = (K, c, extra = 180) => {if (c.shift.t > c.shift.limit + extra) c.endWhy = 'time';};

  // ================================================== Bottle collector (Sofienbergparken) ==================================================
  RT.pant = {
    site: K => startOf(K, 'pant'),
    // The bottle machine by the park: a green cabinet with a round hole and a sign.
    dress(K, g) {
      const {T, M, lib, mesh} = K, m = new T.Group();m.position.set(1.6, 0, 0);g.add(m);
      mesh(new T.BoxGeometry(.9, 1.8, .7), lib.paint(0x2c6e49, .5), 0, .9, 0, m);
      const t = K.tex(256, 128, x => {x.fillStyle = '#2c6e49';x.fillRect(0, 0, 256, 128);x.fillStyle = '#fff';x.font = '900 64px Arial Black, Arial';x.textAlign = 'center';x.fillText('PANT', 128, 80);x.font = '18px Arial';x.fillText('bokser og flasker', 128, 112);});
      mesh(new T.PlaneGeometry(.8, .4), new T.MeshStandardMaterial({map: t, roughness: .6}), 0, 1.5, .352, m).castShadow = false;
      const hole = mesh(new T.CylinderGeometry(.1, .1, .04, 16), M.dark, 0, 1.05, .35, m);hole.rotation.x = Math.PI / 2;
      return {};
    },
    begin(K, c) {
      const d = K.data.pant, {T} = K, n = 18, st = c.st;st.home = startOf(K, 'pant');st.machine = off(st.home, 0, 1.6);
      st.items = [];for (let i = 0; i < n; i++) {const q = d.spots[i % d.spots.length];st.items.push({x: q[0] + (Math.random() - .5) * 2.4, s: q[1] + (Math.random() - .5) * 2.4, big: Math.random() < .35, left: true});}
      st.cans = new T.InstancedMesh(new T.CylinderGeometry(.033, .033, .12, 10), K.lib.metal(0xb7c0c7, .3), n);st.bottles = new T.InstancedMesh(new T.CylinderGeometry(.045, .045, .3, 10), new T.MeshStandardMaterial({color: 0x2f6b3a, roughness: .2, transparent: true, opacity: .85}), n);
      for (const o of [st.cans, st.bottles]) {o.frustumCulled = false;o.castShadow = true;c.objs.add(o);}
      st.bag = {cans: 0, bottles: 0};st.keeper = null;st.keeperGot = 0;st.at = 0;this.draw(K, c);
      K.gearSet('p');st.hello = 'Walk over the empty cans and bottles to pick them up (15 fit in the bag), then □ at the bottle machine by the park. The park keeper starts in 20 s.';
    },
    draw(K, c) {
      const st = c.st, m = new K.T.Matrix4(), q = new K.T.Quaternion(), e = new K.T.Euler(), v = new K.T.Vector3(), one = new K.T.Vector3(1, 1, 1);let a = 0, b = 0;
      st.items.forEach((it, i) => {if (!it.left) return;const w = K.toW(it.x, it.s);m.compose(v.set(w.x, K.yAt(w.x, w.z) + (it.big ? .045 : .033), w.z), q.setFromEuler(e.set(Math.PI / 2, i * 1.7, 0)), one);(it.big ? st.bottles : st.cans).setMatrixAt(it.big ? b++ : a++, m);});
      st.cans.count = a;st.bottles.count = b;st.cans.instanceMatrix.needsUpdate = st.bottles.instanceMatrix.needsUpdate = true;
    },
    tick(K, c, dt, inp, live) {
      const st = c.st, L = here(K), full = st.bag.cans + st.bag.bottles >= 15;let changed = false;
      if (live && !full) for (const it of st.items) if (it.left && near(it, L, 1.3)) {it.left = false;st.bag[it.big ? 'bottles' : 'cans']++;changed = true;K.sfx('bottleOpen', {gain: .3});if (st.bag.cans + st.bag.bottles >= 15) {K.ctx.notice('The bag is full (15): take it to the bottle machine.', 3);break;}}
      // The park keeper (after 20 s) walks to the nearest empty and takes it.
      st.at += dt;
      if (!st.keeper && st.at > 20) {const p = person(K, c, st.home.x - 30, st.home.s + 20, 7);p.av.setName && p.av.setName('Park keeper');st.keeper = p;p.av.say('Hei! De flaskene er mine!');}
      if (st.keeper) {
        const p = st.keeper;let best = null, bd = 1e9;for (const it of st.items) if (it.left) {const d = Math.hypot(it.x - p.x, it.s - p.s);if (d < bd) {bd = d;best = it;}}
        if (best && walk(K, p, best, 1.15, dt)) {best.left = false;st.keeperGot++;changed = true;}
        if (!best) walk(K, p, {x: p.x, s: p.s}, 0, dt);
      }
      peopleTick(K, c, dt);if (changed) this.draw(K, c);
      if (st.bag.cans + st.bag.bottles > 0 || !st.items.some(i => i.left)) K.keepWaypoint(st.machine.x, st.machine.s);
      if (!st.items.some(i => i.left) && !st.bag.cans && !st.bag.bottles) c.endWhy = 'done';
      if (K.distL(L, st.home) > 220) {K.ctx.notice('You left the park: the bottle collecting is over.', 4);c.endWhy = 'left';}
    },
    prompt(K, c, pl) {
      const st = c.st, n = st.bag.cans + st.bag.bottles;if (!n || !near(K.toL(pl.x, pl.z), st.machine, 2.4)) return null;
      const kr = K.OJ.PAY.pant(st.bag.cans, st.bag.bottles);
      return {text: `□ Feed the bottle machine (${st.bag.cans} cans, ${st.bag.bottles} bottles: ${kr} kr)`, act: () => {K.add(n, kr);st.bag = {cans: 0, bottles: 0};K.sfx('pant');K.sfx('register', {gain: .5});}};
    },
    timeUp(K, c) {const n = c.st.bag.cans + c.st.bag.bottles;if (n && K.ctx.addPant) {K.ctx.addPant(n);K.ctx.notice(`Time is up. The ${n} empties in your bag go with you (pant them at a shop).`, 4);}c.st.bag = {cans: 0, bottles: 0};c.endWhy = 'time';},
    end: (K, c) => dropPeople(K, c),
    summary: (K, c, r) => `${r.n} empties in the machine${c.st.keeperGot ? ` (the park keeper got ${c.st.keeperGot})` : ''}`,
    hud: (K, c) => {const st = c.st, n = st.bag.cans + st.bag.bottles, left = st.items.filter(i => i.left).length;return `${n} / 15 in the bag · ${left} empties in the park${st.keeper ? ` · the park keeper has ${st.keeperGot}` : ''}`;}
  };

  // ================================================== Dog walker (Bamse, Torshovparken) ==================================================
  function dogModel(K) {
    const {T, mesh, lib} = K, g = new T.Group(), fur = lib.paint(0xb07a3a, .95), dark = lib.paint(0x3a2614, .9), legs = [];
    mesh(new T.CapsuleGeometry(.15, .45, 6, 12), fur, 0, .45, 0, g).rotation.x = Math.PI / 2;
    const head = new T.Group();head.position.set(0, .62, .36);g.add(head);mesh(new T.SphereGeometry(.13, 12, 10), fur, 0, 0, 0, head);mesh(new T.BoxGeometry(.1, .09, .14), fur, 0, -.03, .13, head);mesh(new T.SphereGeometry(.025, 8, 6), dark, 0, 0, .2, head);
    for (const x of [-.09, .09]) {const e = mesh(new T.BoxGeometry(.05, .12, .08), dark, x, .02, -.03, head);e.position.y = -.02;e.rotation.z = x > 0 ? -.3 : .3;e.position.x = x * 1.25;}
    mesh(new T.TorusGeometry(.1, .018, 6, 14), lib.paint(0xc0392b, .5), 0, .53, .27, g).rotation.x = Math.PI / 2.4;
    for (const [x, z] of [[-.09, .22], [.09, .22], [-.09, -.22], [.09, -.22]]) {const p = new T.Group();p.position.set(x, .4, z);g.add(p);const l = mesh(new T.CylinderGeometry(.035, .03, .38, 7), fur, 0, -.19, 0, p);l.castShadow = true;legs.push(p);}
    const tail = new T.Group();tail.position.set(0, .52, -.34);g.add(tail);mesh(new T.CylinderGeometry(.025, .015, .3, 6), fur, 0, .13, 0, tail);tail.rotation.x = -.7;
    return {g, legs, tail, head};
  }
  RT.dog = {
    site: K => {const d = doorAt(K.data.dog.door);return d ? {x: d.x, s: d.s, yaw: d.yaw, sx: 1.2 * Math.cos(d.yaw), ss: -1.2 * Math.sin(d.yaw), r: 3} : null;},
    begin(K, c) {
      const st = c.st, home = RT.dog.site(K);st.home = home;st.spots = K.data.dog.spots.map(q => ({x: q[0], s: q[1], done: false}));st.k = 0;st.mood = 60;st.mode = 'walk';st.t = 0;st.poo = null;st.pooed = false;st.squirrel = null;st.squirrelAt = 25 + Math.random() * 40;
      const L = here(K);st.dog = {x: L.x + .8, s: L.s + .8, yaw: 0, speed: 0};st.m = dogModel(K);c.objs.add(st.m.g);
      st.markers = st.spots.map(q => marker(K, c, q.x, q.s, 1.4));
      const geo = new K.T.BufferGeometry();geo.setAttribute('position', new K.T.Float32BufferAttribute(new Float32Array(6), 3));st.lead = new K.T.Line(geo, new K.T.LineBasicMaterial({color: 0xc0392b}));st.lead.frustumCulled = false;c.objs.add(st.lead);
      K.sfx('bark');st.hello = 'This is Bamse. Walk him to the four smelly spots in Torshovparken (the yellow marks) and back to this door. He pulls. □ picks up what he leaves behind.';
    },
    tick(K, c, dt, inp, live) {
      const st = c.st, P = K.ctx.player, L = here(K), dog = st.dog;st.t += dt;
      if (P.mode !== 'foot') {K.ctx.notice('Bamse does not ride along: the walk is over.', 4);c.endWhy = 'left';return;}
      const spot = st.spots[st.k], goal = spot || st.home;
      // What Bamse wants: the next spot, a squirrel, or to stand and sniff / do his business.
      if (!st.squirrel && st.t > st.squirrelAt && st.mode === 'walk') {
        const a = Math.random() * 6.28, sq = {x: dog.x + Math.sin(a) * 9, s: dog.s + Math.cos(a) * 9, t: 3.2};st.squirrel = sq;st.mode = 'squirrel';
        sq.m = new K.T.Group();K.mesh(new K.T.SphereGeometry(.08, 8, 6), K.lib.paint(0x8a4b22, .9), 0, .1, 0, sq.m).scale.set(1, 1, 1.4);K.mesh(new K.T.SphereGeometry(.07, 8, 6), K.lib.paint(0xa0582a, .9), 0, .2, -.12, sq.m).scale.set(.8, 1.6, .8);put(K, sq.m, sq.x, sq.s);c.objs.add(sq.m);
        K.sfx('bark');K.sfx('bark', {gain: .8});K.ctx.notice('🐿️ A squirrel! Bamse wants it. Hold on!', 3);st.mood += 5;
      }
      let to = goal, speed = 1.5;
      if (st.mode === 'squirrel') {const sq = st.squirrel;to = sq;speed = 4.2;sq.t -= dt;sq.x += (sq.x - dog.x) * dt * .3;sq.s += (sq.s - dog.s) * dt * .3;put(K, sq.m, sq.x, sq.s);if (sq.t <= 0) {c.objs.remove(sq.m);st.mode = 'walk';st.squirrelAt = st.t + 9999;K.ctx.notice('The squirrel is up a tree. Bamse sulks for a second.', 3);}}
      else if (st.mode === 'sniff' || st.mode === 'poo') {to = dog;speed = 0;if ((st.wait -= dt) <= 0) {
        if (st.mode === 'sniff') {spot.done = true;if (st.markers[st.k]) {c.objs.remove(st.markers[st.k]);st.markers[st.k] = null;}st.k++;st.mood += 8;K.add(1, 0);K.ctx.notice(`Bamse sniffed spot ${st.k} of 4.${st.k === 4 ? ' Now back to the door.' : ''}`, 3);
          if (st.k === 2 && !st.pooed) {st.mode = 'poo';st.wait = 2.5;st.pooed = true;return;}}
        else {st.poo = {x: dog.x - Math.sin(dog.yaw) * .4, s: dog.s - Math.cos(dog.yaw) * .4};st.poo.m = new K.T.Mesh(new K.T.SphereGeometry(.07, 8, 6), K.lib.paint(0x4a3218, .6));st.poo.m.scale.y = .6;put(K, st.poo.m, st.poo.x, st.poo.s, 0, .03);c.objs.add(st.poo.m);K.ctx.notice('Bamse did his business. □ picks it up (a bag is in your pocket).', 4);}
        st.mode = 'walk';}}
      else if (spot && near(dog, spot, 1.2)) {st.mode = 'sniff';st.wait = 3.5;K.sfx('sniff');}
      else if (!spot && near(dog, st.home, 2) && near(L, st.home, 4)) {c.st.homeOk = true;K.add(1, 0);c.endWhy = 'done';return;}
      // Move Bamse; the lead (3 m) pulls you toward him when tight, and him toward you when you walk away.
      if (speed > 0) {const dx = to.x - dog.x, ds = to.s - dog.s, d = Math.hypot(dx, ds);if (d > .3) {const k = Math.min(d, speed * dt);dog.x += dx / d * k;dog.s += ds / d * k;dog.yaw = Math.atan2(dx, ds);}dog.speed = speed;} else dog.speed = 0;
      const pull = K.OJ.lead(L, dog, 3, st.mode === 'squirrel' ? 3.5 : 1.4);
      if (pull.tight > 0) {
        const a = K.toW(L.x, L.s), b = K.toW(L.x + pull.px * dt, L.s + pull.ps * dt);if (K.ctx.moveActor) K.ctx.moveActor(P, b.x - a.x, b.z - a.z);
        // You hold him back: he cannot get further than 3.6 m.
        const d = Math.hypot(dog.x - L.x, dog.s - L.s);if (d > 3.6) {dog.x = L.x + (dog.x - L.x) / d * 3.6;dog.s = L.s + (dog.s - L.s) / d * 3.6;}
        st.mood -= dt * (st.mode === 'squirrel' ? 0 : 1.5);
      }
      st.mood = clamp(st.mood, 0, 100);
      const w = K.toW(dog.x, dog.s), y = K.yAt(w.x, w.z), m = st.m, ph = st.t * 9 * Math.min(1.6, dog.speed / 1.5);
      m.g.position.set(w.x, y, w.z);m.g.rotation.y = K.rotY(dog.yaw);m.legs.forEach((l, i) => {l.rotation.x = dog.speed ? Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * .5 : 0;});
      m.tail.rotation.z = Math.sin(st.t * (st.mood > 50 ? 14 : 4)) * .5;m.head.rotation.x = st.mode === 'sniff' ? .5 : 0;
      // The lead: from your hand to his collar.
      const pa = st.lead.geometry.attributes.position, cam = K.ctx.camera.position, f = K.ctx.camera.getWorldDirection(new K.T.Vector3());
      pa.setXYZ(0, cam.x + f.x * .35 + f.z * .2, cam.y - .65, cam.z + f.z * .35 - f.x * .2);const cw = K.toW(dog.x + Math.sin(dog.yaw) * .28, dog.s + Math.cos(dog.yaw) * .28);pa.setXYZ(1, cw.x, y + .52, cw.z);pa.needsUpdate = true;
      st.markers.forEach(mk => spin(mk, dt));
      const next = st.spots[st.k];if (next) K.keepWaypoint(next.x, next.s);else K.keepWaypoint(st.home.x, st.home.s);
      if (Math.random() < dt * .05) K.sfxAt('bark', w, 40, .6);
      late(K, c);
    },
    prompt(K, c, pl) {
      const st = c.st;if (!st.poo || !near(K.toL(pl.x, pl.z), st.poo, 1.6)) return null;
      return {text: '□ Pick up after Bamse', act: () => {c.objs.remove(st.poo.m);st.poo = null;st.mood += 6;K.sfx('scrape', {gain: .3});K.ctx.notice('Good citizen. Bamse does not care, but the neighbours do.', 3);}};
    },
    timeUp(K, c) {K.ctx.notice('Time is up – Bamse\'s owner is waiting. Get him home (half pay now).', 4);},
    payEnd: (K, c) => c.st.homeOk ? K.OJ.PAY.dog(c.st.mood, c.st.poo ? 1 : 0, c.shift.timeUp) : 0,
    summary: (K, c) => c.st.homeOk ? `Bamse is home (mood ${Math.round(c.st.mood)} / 100${c.st.poo ? ', and you left the poo' : ''})` : 'Bamse did not get home with you',
    hud: (K, c) => {const st = c.st;return `${st.k} / 4 spots · Bamse's mood ${Math.round(st.mood)} ${st.mood > 70 ? '😀' : st.mood > 40 ? '🙂' : '😒'}${st.poo ? ' · □ pick up the poo' : ''}`;}
  };

  // ================================================== Paper round (Torshov) ==================================================
  RT.paper = {
    site: K => startOf(K, 'paper'), anyMode: true,
    begin(K, c) {
      const st = c.st, home = startOf(K, 'paper'), all = (root.JOBS ? root.JOBS.doors : []).filter(d => {const r = Math.hypot(d.x - home.x, d.s - home.s);return r > 30 && r < 260;});
      const pick = [];for (const d of all.sort(() => Math.random() - .5)) {if (pick.length >= 10) break;if (pick.every(q => Math.hypot(q.x - d.x, q.s - d.s) > 22)) pick.push(d);}
      if (pick.length < 6) {K.ctx.notice('No doors here for a paper round.', 3);return false;}
      st.home = home;st.doors = pick.map(d => ({x: d.x, s: d.s, a: d.a, done: false, m: null}));st.doors.forEach(d => {d.m = marker(K, c, d.x, d.s, 2.6);});st.flying = [];st.steps = 0;
      K.gearSet('f');st.hello = `${st.doors.length} papers for the yellow marks. Ride a bike or a scooter past the door and the paper flies, or □ on foot. Closer is better.`;
    },
    throwTo(K, c, d) {
      const st = c.st, L = here(K), dist = Math.hypot(d.x - L.x, d.s - L.s), err = (.25 + K.speed * .12 + dist * .07) * Math.random(), a = Math.random() * 6.28;
      const land = {x: d.x + Math.sin(a) * err, s: d.s + Math.cos(a) * err}, step = err <= 1.2;
      d.done = true;c.objs.remove(d.m);
      const p = new K.T.Mesh(new K.T.CylinderGeometry(.04, .04, .3, 8), K.M.paper);p.rotation.z = Math.PI / 2;c.objs.add(p);
      const from = K.ctx.camera.position.clone();from.y -= .4;st.flying.push({p, from, land, t: 0});
      K.add(1, K.OJ.PAY.paper(1, step ? 1 : 0));if (step) st.steps++;K.sfx('throw', {gain: .5});
      K.ctx.notice(step ? `On the doorstep of ${d.a}! +25 kr` : `Near ${d.a}'s door (${err.toFixed(1)} m off). +15 kr`, 2.5);
    },
    tick(K, c, dt) {
      const st = c.st, P = K.ctx.player, L = here(K);
      if (P.mode !== 'foot' && K.speed > 1.5) for (const d of st.doors) if (!d.done && near(d, L, 7)) this.throwTo(K, c, d);
      for (const f of st.flying) if (f.t < 1) {f.t = Math.min(1, f.t + dt / .7);const w = K.toW(f.land.x, f.land.s), y = K.yAt(w.x, w.z) + .05, k = f.t;f.p.position.set(f.from.x + (w.x - f.from.x) * k, f.from.y + (y - f.from.y) * k + Math.sin(k * Math.PI) * 1.4, f.from.z + (w.z - f.from.z) * k);f.p.rotation.y += dt * 12;if (f.t >= 1) K.sfxAt('thud', w, 25, .4);}
      for (const d of st.doors) spin(d.m, dt);
      const left = st.doors.filter(d => !d.done);
      if (!left.length) {c.endWhy = 'done';return;}
      let best = left[0], bd = 1e9;for (const d of left) {const r = Math.hypot(d.x - L.x, d.s - L.s);if (r < bd) {bd = r;best = d;}}K.keepWaypoint(best.x, best.s);
      if (K.distL(L, st.home) > 500) {K.ctx.notice('You left Torshov: the paper round is over.', 4);c.endWhy = 'left';}
    },
    prompt(K, c, pl) {
      if (pl.mode !== 'foot') return null;const L = K.toL(pl.x, pl.z);
      for (const d of c.st.doors) if (!d.done && near(d, L, 6)) return {text: `□ Throw the paper to ${d.a}`, act: () => RT.paper.throwTo(K, c, d)};
      return null;
    },
    summary: (K, c, r) => `${r.n} papers, ${c.st.steps} on the doorstep`,
    hud: (K, c) => `${c.st.doors.filter(d => !d.done).length} papers left · ${c.st.steps} on the doorstep`
  };

  // ================================================== Parking warden (Thorvald Meyers gate) ==================================================
  RT.warden = {
    site: K => startOf(K, 'warden'),
    begin(K, c) {
      const st = c.st, home = startOf(K, 'warden'), w = K.toW(home.x, home.s);
      const cars = (K.ctx.cars ? K.ctx.cars() : []).filter(v => v.kind === 'car' && !v.void && !v.active && Math.abs(v.speed || 0) < .05 && !v.police).filter(v => {const d = Math.hypot(v.x - w.x, v.z - w.z);return d > 15 && d < 170;});
      if (cars.length < 4) {K.ctx.notice('No parked cars round here right now.', 3);return false;}
      cars.sort(() => Math.random() - .5);st.home = home;st.targets = cars.slice(0, 6).map(v => ({v, done: false, x: v.x, z: v.z}));st.checked = new Set();st.wrong = 0;st.beep = 0;
      K.gearSet('d');st.hello = `${st.targets.length} cars round here have parked too long. The device beeps faster when you are close to one: □ at the car writes the ticket.`;
    },
    nearest(K, c) {const P = K.ctx.player;let best = null, bd = 1e9;for (const t of c.st.targets) if (!t.done) {const d = Math.hypot(t.v.x - P.x, t.v.z - P.z);if (d < bd) {bd = d;best = t;}}return {t: best, d: bd};},
    tick(K, c, dt) {
      const st = c.st, L = here(K);
      for (const t of st.targets) if (!t.done && (t.v.active || Math.hypot(t.v.x - t.x, t.v.z - t.z) > 2)) {t.done = true;t.gone = true;K.ctx.notice('One of the cars drove off before you got there.', 3);}
      const {t, d} = this.nearest(K, c);st.d = d;
      if (!t) {c.endWhy = 'done';return;}
      if ((st.beep -= dt) <= 0) {st.beep = clamp(d / 30, .14, 2.4);K.sfx('beep', {gain: .18 + .25 * (1 - Math.min(1, d / 120))});}
      if (K.distL(L, st.home) > 420) {K.ctx.notice('You left the street: the warden shift is over.', 4);c.endWhy = 'left';}
    },
    prompt(K, c, pl) {
      if (pl.mode !== 'foot') return null;const st = c.st;let car = null, cd = 1e9;
      for (const v of K.ctx.cars ? K.ctx.cars(pl, 8) : []) {if (v.kind !== 'car' || v.void) continue;const d = Math.hypot(v.x - pl.x, v.z - pl.z);if (d < v.length / 2 + 1.4 && d < cd) {cd = d;car = v;}}
      if (!car || st.checked.has(car)) return null;
      return {text: '□ Check this car\'s parking', act: () => {
        st.checked.add(car);const t = st.targets.find(q => q.v === car && !q.done);
        if (t) {
          t.done = true;K.add(1, 60);K.sfx('paper');K.ctx.notice('Parked too long – ticket on the windscreen. +60 kr', 3);
          const f = {x: -Math.sin(car.yaw), z: -Math.cos(car.yaw)}, m = new K.T.Mesh(new K.T.BoxGeometry(.18, .01, .25), K.lib.paint(0xf2c230, .7));m.position.set(car.x + f.x * car.length * .12, (car.y || K.yAt(car.x, car.z)) + 1.0, car.z + f.z * car.length * .12);m.rotation.y = car.yaw;m.rotation.x = -.5;c.objs.add(m);
        } else {st.wrong++;K.sfx('pistolClick');K.ctx.notice(['This one has paid. The owner is watching you. Awkward.', 'A valid ticket. Oops.', 'Paid until 18:00. Move along.'][st.wrong % 3], 3);}
      }};
    },
    summary: (K, c, r) => `${r.n} tickets${c.st.wrong ? `, ${c.st.wrong} wrong cars checked` : ''}`,
    hud: (K, c) => {const d = c.st.d || 999, bars = d < 15 ? 5 : d < 35 ? 4 : d < 70 ? 3 : d < 120 ? 2 : 1;return `${c.st.targets.filter(t => !t.done).length} cars left · signal ${'▮'.repeat(bars)}${'▯'.repeat(5 - bars)}`;}
  };

  // ================================================== Graffiti cleaner (Schous plass) ==================================================
  function tags(g, w, h, clean) {
    g.fillStyle = '#8d9196';g.fillRect(0, 0, w, h);for (let i = 0; i < 300; i++) {g.fillStyle = `rgba(0,0,0,${Math.random() * .06})`;g.fillRect(Math.random() * w, Math.random() * h, 4, 4);}
    g.globalAlpha = 1 - clean;let a = 7;const R = () => {a = (a * 16807) % 2147483647;return a / 2147483647;};
    for (let i = 0; i < 5; i++) {g.save();g.translate(w * (.15 + R() * .7), h * (.2 + R() * .6));g.rotate((R() - .5) * .5);g.fillStyle = ['#d81b60', '#1e88e5', '#111', '#43a047', '#fdd835'][i];g.font = `900 ${40 + R() * 40}px Arial Black, Impact, sans-serif`;g.textAlign = 'center';g.fillText(['ZEKE', 'OSLO', 'RAT', 'KRZ', '0559'][i], 0, 0);g.restore();}
    g.strokeStyle = '#111';g.lineWidth = 6;g.beginPath();for (let i = 0; i < 8; i++) g.lineTo(R() * w, R() * h);g.stroke();g.globalAlpha = 1;
  }
  RT.graffiti = {
    site: K => startOf(K, 'graffiti'),
    begin(K, c) {
      const st = c.st, {T} = K;st.home = startOf(K, 'graffiti');st.sound = 0;
      st.boxes = K.data.graffiti.spots.map(([x, s, yaw]) => {
        const t = K.tex(256, 256, (g, w, h) => tags(g, w, h, 0)), mat = new T.MeshStandardMaterial({map: t, roughness: .8}), m = new T.Mesh(new T.BoxGeometry(.9, 1.25, .45), [mat, mat, K.M.grey, K.M.grey, mat, mat]);
        const b = {x, s, yaw, t, clean: 0, done: false, drawn: 0, m};put(K, m, x, s, yaw, .625);m.castShadow = true;c.objs.add(m);
        const w = K.toW(x, s), y = K.yAt(w.x, w.z);m.updateMatrixWorld(true);
        b.solid = [{points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, q]) => new T.Vector3(a * .45, 0, q * .225).applyMatrix4(m.matrixWorld)).map(v => ({x: v.x, z: v.z})), minY: y - .2, maxY: y + 1.25, kind: 'utility box'}];
        if (K.ctx.solids) K.ctx.solids.add(b.solid);b.mk = marker(K, c, x, s, 1.9);return b;
      });
      K.gearSet(null);st.hello = 'Six grey boxes round Schous plass are full of tags (the yellow marks). Stand by one and hold □ to scrub it clean.';
    },
    nearBox: (K, c, L) => {let best = null, bd = 1.9;for (const b of c.st.boxes) if (!b.done) {const d = Math.hypot(b.x - L.x, b.s - L.s);if (d < bd) {bd = d;best = b;}}return best;},
    tick(K, c, dt, inp, live) {
      const st = c.st, L = here(K), b = this.nearBox(K, c, L);st.scrub = null;
      if (b && live && inp.held && inp.held.square) {
        st.scrub = b;b.clean = Math.min(1, b.clean + dt / 4);if ((st.sound -= dt) <= 0) {st.sound = .42;K.sfx('scrub', {gain: .5});}
        if (b.clean - b.drawn > .08 || b.clean >= 1) {b.drawn = b.clean;const cv = b.t.userData.canvas;tags(b.t.userData.g, cv.width, cv.height, b.clean);b.t.needsUpdate = true;}
        if (b.clean >= 1) {b.done = true;c.objs.remove(b.mk);K.add(1, 45);K.sfx('ding');K.puff(K.toW(b.x, b.s), .8, 0xe8f4ff);}
      }
      for (const q of st.boxes) spin(q.mk, dt);
      const left = st.boxes.filter(q => !q.done);if (!left.length) {c.endWhy = 'done';return;}
      let n = left[0], nd = 1e9;for (const q of left) {const d = Math.hypot(q.x - L.x, q.s - L.s);if (d < nd) {nd = d;n = q;}}K.keepWaypoint(n.x, n.s);
      if (K.distL(L, st.home) > 260) {K.ctx.notice('You left Schous plass: the cleaning is over.', 4);c.endWhy = 'left';}
    },
    prompt(K, c, pl) {const b = this.nearBox(K, c, K.toL(pl.x, pl.z));return b ? {text: `Hold □ to scrub the tags (${Math.round(b.clean * 100)} %)`, act: () => {}} : null;},
    end: (K, c) => {for (const b of c.st.boxes || []) if (b.solid && K.ctx.solids) K.ctx.solids.remove(b.solid);},
    summary: (K, c, r) => `${r.n} boxes clean`,
    hud: (K, c) => `${c.st.boxes.filter(b => !b.done).length} boxes with tags left${c.st.scrub ? ` · scrubbing ${Math.round(c.st.scrub.clean * 100)} %` : ''}`
  };

  // ================================================== Flyer hand-out (Youngstorget) ==================================================
  const NO_THANKS = ['Nei takk.', 'Nei takk!', 'Har ikke tid.', 'Jeg er vegetarianer.', 'Nei.', 'Har allerede en.'];
  RT.flyers = {
    site: K => startOf(K, 'flyers'),
    begin(K, c) {
      const st = c.st, sp = K.data.flyers.spots;st.home = startOf(K, 'flyers');st.stack = 30;st.walkers = [];
      for (let i = 0; i < 8; i++) {const q = sp[i % sp.length], p = person(K, c, q[0] + Math.random() * 2, q[1] + Math.random() * 2, 100 + i * 37 + rint(1000));p.to = this.spot(K);p.wait = Math.random() * 3;st.walkers.push(p);}
      K.gearSet('f');st.hello = '30 flyers for the new kebab place. Go up to people on the square and □ gives them one. Most say "nei takk".';
    },
    spot(K) {const sp = K.data.flyers.spots, q = sp[rint(sp.length)];return {x: q[0] + (Math.random() - .5) * 4, s: q[1] + (Math.random() - .5) * 4};},
    tick(K, c, dt) {
      const st = c.st, L = here(K);
      for (const p of st.walkers.slice()) {
        if (p.leave !== undefined) {p.leave -= dt;walk(K, p, p.to, 1.4, dt);if (p.leave <= 0) {const i = st.walkers.indexOf(p);dropPerson(K, c, p);const q = this.spot(K), n = person(K, c, q.x, q.s, rint(1e6));n.to = this.spot(K);n.wait = 1;st.walkers[i] = n;}continue;}
        if (p.wait > 0) {p.wait -= dt;if (near(p, L, 3)) faceTo(K, p, L);p.av.pose({stance: 'stand', speed: 0, dt});continue;}
        if (walk(K, p, p.to, 1.2, dt)) {p.wait = 1 + Math.random() * 4;p.to = this.spot(K);}
      }
      peopleTick(K, c, dt);
      if (st.stack <= 0) c.endWhy = 'done';
      if (K.distL(L, st.home) > 120) {K.ctx.notice('You left Youngstorget: the hand-out is over.', 4);c.endWhy = 'left';}
    },
    prompt(K, c, pl) {
      const st = c.st, L = K.toL(pl.x, pl.z);let p = null, bd = 2.3;for (const q of st.walkers) if (q.leave === undefined) {const d = Math.hypot(q.x - L.x, q.s - L.s);if (d < bd) {bd = d;p = q;}}
      if (!p || st.stack <= 0) return null;
      return {text: `□ Give ${p.name} a flyer`, act: () => {
        st.stack--;faceTo(K, p, L);K.sfx('paper', {gain: .5});
        if (Math.random() < .45) {K.add(1, 12);p.av.say(['Takk!', 'Kebab? Kult.', 'Åpner den i dag?', 'Ok, takk.'][rint(4)]);}
        else p.av.say(NO_THANKS[rint(NO_THANKS.length)]);
        p.leave = 6;p.to = {x: p.x + (p.x - L.x) * 6, s: p.s + (p.s - L.s) * 6};
      }};
    },
    end: (K, c) => dropPeople(K, c),
    summary: (K, c, r) => `${r.n} flyers taken, ${30 - c.st.stack - r.n} "nei takk"`,
    hud: (K, c) => `${c.st.stack} flyers left · go up to people`
  };

  // ================================================== Christmas tree seller (Birkelunden) ==================================================
  const SIZES = ['small', 'medium', 'big'], NO_SIZE = {small: 'lite', medium: 'middels stort', big: 'stort'};
  function tree(K, h) {const g = new K.T.Group();K.mesh(new K.T.CylinderGeometry(.04, .05, .3, 6), K.M.wood, 0, .15, 0, g);for (let i = 0; i < 4; i++) K.mesh(new K.T.ConeGeometry(h * (.32 - i * .06), h * .38, 9), K.lib.paint(0x1f5a32, .9), 0, .3 + h * (.12 + i * .2), 0, g);return g;}
  RT.xmas = {
    site: K => startOf(K, 'xmas'),
    // The stand: three racks (small, medium, big trees) behind the sign, a string of lights, a sign on top.
    dress(K, g) {
      const {T, M, mesh} = K;
      SIZES.forEach((sz, i) => {
        const r = new T.Group(), h = K.OJ.TREES[sz].h;r.position.set((i - 1) * 2.4, 0, -2);g.add(r);
        mesh(new T.BoxGeometry(2, .08, .08), M.wood, 0, h * .7, -.4, r);for (const x of [-.95, .95]) mesh(new T.BoxGeometry(.08, h * .75, .08), M.wood, x, h * .37, -.4, r);
        for (let k = 0; k < 3; k++) {const t = tree(K, h);t.position.set(-.6 + k * .6, 0, -.1);t.rotation.x = -.18;r.add(t);}
        const lab = K.tex(128, 64, x => {x.fillStyle = '#f4efe2';x.fillRect(0, 0, 128, 64);x.fillStyle = '#b3261e';x.font = '800 22px Arial';x.textAlign = 'center';x.fillText(['LITEN', 'MIDDELS', 'STOR'][i], 64, 28);x.fillStyle = '#1b1e22';x.fillText(`${K.OJ.TREES[sz].price},-`, 64, 54);});
        mesh(new T.PlaneGeometry(.5, .25), new T.MeshStandardMaterial({map: lab}), 0, .5, .3, r).castShadow = false;
      });
      return {};
    },
    begin(K, c) {
      const st = c.st;st.home = startOf(K, 'xmas');st.racks = SIZES.map((sz, i) => ({sz, ...off(st.home, -1.6, (i - 1) * 2.4)}));st.counter = off(st.home, 1.8, 0);st.carry = null;st.cust = null;st.next = 1.5;st.wrong = 0;
      K.gearSet(null);st.hello = 'Customers come to the sign. Listen to the size they want, take that tree from its rack (□) and hand it over (□).';
    },
    tick(K, c, dt) {
      const st = c.st, L = here(K), cu = st.cust;
      if (!cu && (st.next -= dt) <= 0 && !c.shift.timeUp) {
        const a = Math.random() * 6.28, p = person(K, c, st.counter.x + Math.sin(a) * 14, st.counter.s + Math.cos(a) * 14);p.want = SIZES[rint(3)];p.stage = 'come';p.t = 0;st.cust = p;
      }
      if (cu) {
        cu.t += dt;
        if (cu.stage === 'come' && walk(K, cu, st.counter, 1.3, dt)) {cu.stage = 'wait';cu.t = 0;const no = `Et ${NO_SIZE[cu.want]} juletre, takk!`;cu.av.say(no);K.ctx.notice(`${cu.name}: "${no}" (A ${cu.want} Christmas tree, please.)`, 5);}
        if (cu.stage === 'wait') {faceTo(K, cu, L);cu.av.pose({stance: 'stand', speed: 0, dt});if (cu.t > 40) {cu.av.say('Glem det.');cu.stage = 'go';cu.to = {x: cu.x + 20, s: cu.s + 10};}}
        if (cu.stage === 'go' && walk(K, cu, cu.to, 1.4, dt)) {dropPerson(K, c, cu);st.cust = null;st.next = 3;}
      }
      peopleTick(K, c, dt);
      if (c.shift.timeUp && !st.cust) c.endWhy = 'time';
      if (K.distL(L, st.home) > 80) {K.ctx.notice('You left the stand: the tree selling is over.', 4);c.endWhy = 'left';}
    },
    timeUp(K, c) {K.ctx.notice('Closing time – serve the last customer.', 3);if (!c.st.cust || c.st.cust.stage !== 'wait') c.endWhy = 'time';},
    prompt(K, c, pl) {
      const st = c.st, L = K.toL(pl.x, pl.z), cu = st.cust;
      if (st.carry && cu && cu.stage === 'wait' && near(cu, L, 2.6)) return {text: `□ Give the ${st.carry} tree to ${cu.name}`, act: () => {
        if (st.carry === cu.want) {K.add(1, K.OJ.PAY.xmas(st.carry));cu.av.say('Takk! God jul!');K.sfx('register');cu.stage = 'go';cu.to = {x: cu.x - 18, s: cu.s + 12};st.carry = null;K.gearSet(null);if (c.shift.timeUp) c.endWhy = 'time';}
        else {st.wrong++;cu.av.say(`Nei, et ${NO_SIZE[cu.want]} tre!`);K.sfx('pistolClick');}
      }};
      for (const r of st.racks) if (near(r, L, 1.7)) return st.carry ? {text: `□ Put the ${st.carry} tree back`, act: () => {st.carry = null;K.gearSet(null);}} : {text: `□ Take a ${r.sz} tree (${K.OJ.TREES[r.sz].price} kr)`, act: () => {st.carry = r.sz;K.gearSet('t');K.sfx('scrape', {gain: .4});}};
      return null;
    },
    end: (K, c) => dropPeople(K, c),
    summary: (K, c, r) => `${r.n} trees sold${c.st.wrong ? ` (${c.st.wrong} wrong sizes offered)` : ''}`,
    hud: (K, c) => {const st = c.st, cu = st.cust;return `${cu && cu.stage === 'wait' ? `${cu.name} wants a ${cu.want} tree` : 'waiting for a customer'}${st.carry ? ` · you carry a ${st.carry} tree` : ''}`;}
  };

  // ================================================== Snow shoveller / leaf sweeper (by Haarklous plass) ==================================================
  RT.clear = {
    site: K => startOf(K, 'clear'),
    begin(K, c) {
      const st = c.st, {T} = K;st.home = startOf(K, 'clear');st.grid = new K.OJ.Grid(K.data.clear.strip, .5, K.data.clear.from || .8);st.snow = !!(K.ctx.snowy && K.ctx.snowy());
      const n = st.grid.left.length, geo = new T.IcosahedronGeometry(st.snow ? .34 : .2, 1);
      // Leaves: brown-orange, each heap a little lighter or darker (the instance colour multiplies the material's).
      st.mesh = new T.InstancedMesh(geo, st.snow ? new T.MeshStandardMaterial({color: 0xf4f7fb, roughness: .9}) : new T.MeshStandardMaterial({color: 0x8f4a1e, roughness: .95}), n);
      const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sc = new T.Vector3(), col = new T.Color();
      for (let i = 0; i < n; i++) {
        const p = st.grid.centre(i), j = {x: p.x + (Math.random() - .5) * .2, s: p.s + (Math.random() - .5) * .2}, w = K.toW(j.x, j.s);
        m.compose(v.set(w.x, K.yAt(w.x, w.z) + (st.snow ? .02 : .015), w.z), q.setFromEuler(e.set(0, Math.random() * 6, 0)), st.snow ? sc.set(1, .32 + Math.random() * .12, 1) : sc.set(1.2, .16, 1.2));st.mesh.setMatrixAt(i, m);
        if (!st.snow) st.mesh.setColorAt(i, col.setRGB(.75 + Math.random() * .25, .7 + Math.random() * .3, .55 + Math.random() * .3));
      }
      st.mesh.castShadow = false;st.mesh.receiveShadow = true;c.objs.add(st.mesh);st.sound = 0;
      K.gearSet(st.snow ? 'm' : 'k');st.hello = st.snow ? 'Snow on the pavement by the co-op. Hold R2 and walk over it with the snow shovel.' : 'Leaves all over the pavement by the co-op. Hold R2 and walk over them with the broom.';
    },
    tick(K, c, dt, inp, live) {
      const st = c.st, L = here(K);
      if (K.st.pushing) {
        const f = lookDir(K), p = {x: L.x + f.x * .9, s: L.s + f.s * .9}, before = st.grid.count, n = st.grid.clear(p.x, p.s, .6);
        if (n) {
          const z = new K.T.Matrix4().makeScale(0, 0, 0);st.grid.left.forEach((v, i) => {if (!v) st.mesh.setMatrixAt(i, z);});st.mesh.instanceMatrix.needsUpdate = true;K.add(before - st.grid.count, 0);
          if ((st.sound -= dt) <= 0) {st.sound = .35;K.sfx(st.snow ? 'scrape' : 'swish', {gain: .35});if (Math.random() < .5) K.puff({...K.toW(p.x, p.s), y: K.yAt(K.toW(p.x, p.s).x, K.toW(p.x, p.s).z) + .2}, .4, st.snow ? 0xffffff : 0xb98a4a);}
        }
      }
      if (st.grid.done >= .98) c.endWhy = 'done';
      if (K.distL(L, st.home) > 70) {K.ctx.notice('You left the pavement: the job is over.', 4);c.endWhy = 'left';}
    },
    payEnd: (K, c) => K.OJ.PAY.clear(c.st.grid.done),
    summary: (K, c) => `${Math.round(c.st.grid.done * 100)} % of the pavement clear`,
    hud: (K, c) => `${Math.round(c.st.grid.done * 100)} % clear · hold R2 and walk over the ${c.st.snow ? 'snow' : 'leaves'}`
  };

  // ================================================== River clean-up by kayak (Akerselva from Sagene) ==================================================
  const JUNK = ['bottle', 'bag', 'cone', 'bottle', 'bag', 'tyre', 'bottle', 'crate', 'bag', 'scooter'], JUNK_NAME = {bottle: 'a bottle', bag: 'a plastic bag', cone: 'a traffic cone', tyre: 'a bike tyre', crate: 'a beer crate', scooter: 'an e-scooter!'};
  function junk(K, kind) {
    const {T, mesh, lib} = K, g = new T.Group();
    if (kind === 'bottle') mesh(new T.CylinderGeometry(.05, .05, .3, 8), lib.paint(0x2f6b3a, .3), 0, 0, 0, g).rotation.z = Math.PI / 2;
    else if (kind === 'bag') mesh(new T.SphereGeometry(.22, 9, 7), lib.paint(0xeeeeee, .6), 0, 0, 0, g).scale.y = .4;
    else if (kind === 'cone') {const c = mesh(new T.ConeGeometry(.18, .5, 10), lib.paint(0xff6d00, .6), 0, 0, 0, g);c.rotation.z = 1.3;}
    else if (kind === 'tyre') mesh(new T.TorusGeometry(.3, .04, 6, 16), K.M.dark, 0, 0, 0, g).rotation.x = Math.PI / 2;
    else if (kind === 'crate') mesh(new T.BoxGeometry(.4, .28, .3), lib.paint(0x1565c0, .6), 0, 0, 0, g);
    else {mesh(new T.BoxGeometry(.16, .06, .9), K.M.dark, 0, 0, 0, g);const s = mesh(new T.CylinderGeometry(.02, .02, .9, 6), K.M.steel, 0, .4, -.42, g);s.rotation.x = .3;for (const z of [-.42, .42]) mesh(new T.TorusGeometry(.1, .03, 6, 12), K.M.dark, 0, -.02, z, g).rotation.y = Math.PI / 2;g.rotation.z = 1.2;}
    return g;
  }
  RT.river = {
    site: K => {const r = K.ctx.kayak && K.ctx.kayak.racks[K.data.river.rack];if (!r) return null;const L = K.toL(r.x, r.z);return {x: L.x, s: L.s, yaw: 0, sx: 2.5, r: 3.4};},
    anyMode: true,
    begin(K, c) {
      const st = c.st, R = K.ctx.kayak.riverModel, [t0, t1] = K.data.river.t, Gr = root.SURROUNDINGS ? root.SURROUNDINGS.ground : 0;st.home = RT.river.site(K);
      st.items = JUNK.map((kind, i) => {const t = t0 + (t1 - t0) * (i + .2 + Math.random() * .6) / JUNK.length, q = R.at(t), n = (Math.random() * 2 - 1) * Math.min(q.wl, q.wr) * .5, x = q.x - q.ds * n, s = q.s + q.dx * n, m = junk(K, kind), w = K.toW(x, s);m.position.set(w.x, Gr + q.level, w.z);c.objs.add(m);return {kind, x, s, t, y: Gr + q.level, m, got: false, ph: Math.random() * 6};});
      st.items.sort((a, b) => a.t - b.t);
      K.gearSet(null);st.hello = 'Take a kayak at this rack (□ at the rack) and paddle down Akerselva: paddle into the rubbish to fish it out. 10 pieces, 10 minutes.';
    },
    tick(K, c, dt) {
      const st = c.st, P = K.ctx.player, kb = K.ctx.kayak && K.ctx.kayak.active ? K.ctx.kayak.boat : null, now = performance.now() / 1000;
      for (const it of st.items) if (!it.got) {
        it.m.position.y = it.y + Math.sin(now * 1.6 + it.ph) * .04;it.m.rotation.y += dt * .2;
        if (kb && Math.hypot(kb.x - it.x, kb.s - it.s) < 1.8) {it.got = true;c.objs.remove(it.m);K.add(1, 30);K.sfx('splash', {gain: .5});K.ctx.notice(`Fished out ${JUNK_NAME[it.kind]} +30 kr`, 2.5);}
      }
      const left = st.items.filter(i => !i.got);if (!left.length) {c.endWhy = 'done';return;}
      const L = here(K);if (P.mode === 'kayak' && kb) {const n = left.find(i => i.t > kb.t - 10) || left[left.length - 1];K.keepWaypoint(n.x, n.s);}
      if (P.mode !== 'kayak' && K.distL(L, st.home) > 2500) {K.ctx.notice('You are far from the river: the clean-up is over.', 4);c.endWhy = 'left';}
    },
    payEnd: (K, c, r) => K.OJ.PAY.river(r.n, r.n >= JUNK.length),
    summary: (K, c, r) => `${r.n} of ${JUNK.length} pieces fished out${r.n >= JUNK.length ? ' (+100 kr: the river is clean)' : ''}`,
    hud: (K, c) => `${c.st.items.filter(i => !i.got).length} pieces of rubbish left${K.ctx.player.mode === 'kayak' ? ' · paddle into them' : ' · take a kayak at the Sagene rack'}`
  };

  // ================================================== Removal helper (Sandaker) ==================================================
  RT.removal = {
    site: K => startOf(K, 'removal'),
    begin(K, c) {
      const st = c.st, {T} = K, home = startOf(K, 'removal'), doors = (root.JOBS ? root.JOBS.doors : []).filter(d => {const r = Math.hypot(d.x - home.x, d.s - home.s);return r > 50 && r < 140;});
      if (!doors.length) {K.ctx.notice('No door for the boxes round here.', 3);return false;}
      const d = doors[rint(doors.length)];st.home = home;st.dest = {x: d.x, s: d.s, a: d.a};st.pile = off(home, 1.3, 1.6);st.glass = rint(8);st.next = 0;st.ok = 0;st.broken = 0;st.carry = null;
      const glassTex = K.tex(128, 128, x => {x.fillStyle = '#b8895a';x.fillRect(0, 0, 128, 128);x.fillStyle = '#c62828';x.font = '900 30px Arial Black, Arial';x.textAlign = 'center';x.fillText('GLASS', 64, 56);x.font = '800 20px Arial';x.fillText('FORSIKTIG!', 64, 90);});
      const glassMat = new T.MeshStandardMaterial({map: glassTex, roughness: .9});
      st.boxes = Array.from({length: 8}, (_, i) => {const m = new T.Mesh(new T.BoxGeometry(.5, .36, .38), i === st.glass ? [glassMat, glassMat, K.M.card, K.M.card, glassMat, glassMat] : K.M.card), a = off(st.pile, (i % 2) * .42 - .21, (Math.floor(i / 2) % 2) * .55 - .27), lvl = Math.floor(i / 4);put(K, m, a.x, a.s, 0, .18 + lvl * .37);m.castShadow = true;c.objs.add(m);return m;});
      st.boxes.reverse();st.glassAt = 7 - st.glass;// taken from the top of the pile
      st.mk = marker(K, c, st.dest.x, st.dest.s, 2.6);
      K.gearSet(null);st.hello = `Eight boxes to ${d.a} (the yellow mark). □ at the pile takes one. Do not run or jump with the one that says GLASS.`;
    },
    tick(K, c, dt) {
      const st = c.st, P = K.ctx.player, L = here(K);spin(st.mk, dt);
      if (st.carry && st.carry.glass && !st.carry.broken && (P.running || P.jumpY > .15)) {st.carry.broken = true;K.sfx('crash', {gain: .5});K.ctx.notice('Klirr. That was the GLASS box. (−50 kr)', 4);}
      if (st.carry) K.keepWaypoint(st.dest.x, st.dest.s);else if (st.next < 8) K.keepWaypoint(st.pile.x, st.pile.s);
      if (st.ok + st.broken >= 8) c.endWhy = 'done';
      if (K.distL(L, st.home) > 300) {K.ctx.notice('You walked off with the boxes: the removal job is over.', 4);c.endWhy = 'left';}
    },
    prompt(K, c, pl) {
      const st = c.st, L = K.toL(pl.x, pl.z);if (pl.mode !== 'foot') return null;
      if (!st.carry && st.next < 8 && near(L, st.pile, 2.2)) {const glass = st.next === st.glassAt;return {text: `□ Take a box${glass ? ' (GLASS!)' : ''} (${8 - st.next} left)`, act: () => {const m = st.boxes[st.next];c.objs.remove(m);st.carry = {glass};st.next++;K.gearSet('b');K.sfx('scrape', {gain: .4});if (glass) K.ctx.notice('This one says GLASS. Walk – no running, no jumping.', 4);}};}
      if (st.carry && near(L, st.dest, 2.6)) return {text: `□ Put the box inside ${st.dest.a}`, act: () => {if (st.carry.broken) {st.broken++;K.add(1, 0);} else {st.ok++;K.add(1, 35);}st.carry = null;K.gearSet(null);K.sfx('thud', {gain: .5});}};
      return null;
    },
    payEnd: (K, c) => K.OJ.PAY.removal(c.st.ok, c.st.broken),
    summary: (K, c) => `${c.st.ok} boxes carried in${c.st.broken ? `, the glass box broke (−50 kr)` : ''}`,
    hud: (K, c) => `${8 - c.st.ok - c.st.broken} boxes left${c.st.carry ? ` · carry it to ${c.st.dest.a}${c.st.carry.glass ? ' (GLASS: walk!)' : ''}` : ' · □ at the pile'}`,
  };

  // ================================================== Find the lost cat (Pusur, Torshov) ==================================================
  function catModel(K) {
    const {T, mesh, lib} = K, g = new T.Group(), f = lib.paint(0xd9822b, .95), w = lib.paint(0xf5f0e6, .9);
    mesh(new T.SphereGeometry(.14, 12, 9), f, 0, .16, 0, g).scale.set(.9, .9, 1.5);mesh(new T.SphereGeometry(.1, 10, 8), f, 0, .28, .2, g);mesh(new T.SphereGeometry(.05, 8, 6), w, 0, .25, .28, g);
    for (const x of [-.05, .05]) mesh(new T.ConeGeometry(.035, .07, 4), f, x, .38, .2, g);
    const tail = mesh(new T.CylinderGeometry(.02, .015, .3, 6), f, 0, .3, -.24, g);tail.rotation.x = -.6;
    return g;
  }
  RT.cat = {
    site: K => {const d = doorAt(K.data.cat.door);return d ? {x: d.x, s: d.s, yaw: d.yaw, sx: 1.2 * Math.cos(d.yaw), ss: -1.2 * Math.sin(d.yaw), r: 3} : null;},
    begin(K, c) {
      const st = c.st, sp = K.data.cat.spots;st.home = RT.cat.site(K);st.spots = sp.map(q => ({x: q[0], s: q[1]}));const h = st.spots[rint(st.spots.length)];
      st.cat = {x: h.x, s: h.s, mode: 'hide', fled: false, yaw: 0};st.m = catModel(K);c.objs.add(st.m);st.meow = 2;st.carry = false;
      K.gearSet(null);st.hello = 'Pusur is hiding somewhere round here, under a bush. Listen for the meows – louder means closer. He runs the first time; then □ picks him up. Bring him to this door.';
    },
    tick(K, c, dt) {
      const st = c.st, cat = st.cat, L = here(K), t = performance.now() / 1000;
      if (!st.carry) {
        const d = Math.hypot(cat.x - L.x, cat.s - L.s);
        if (cat.mode === 'hide' && !cat.fled && d < 4.5) {let best = null, bv = -1;for (const q of st.spots) {const v = Math.hypot(q.x - L.x, q.s - L.s);if (v > bv && Math.hypot(q.x - cat.x, q.s - cat.s) < 120) {bv = v;best = q;}}cat.mode = 'run';cat.to = best;K.sfx('meow');K.ctx.notice('Pusur shoots out from under the bush and runs off!', 3);}
        if (cat.mode === 'run') {const dx = cat.to.x - cat.x, ds = cat.to.s - cat.s, r = Math.hypot(dx, ds);if (r < .3) {cat.mode = 'hide';cat.fled = true;} else {const k = Math.min(r, 5.5 * dt);cat.x += dx / r * k;cat.s += ds / r * k;cat.yaw = Math.atan2(dx, ds);}}
        put(K, st.m, cat.x, cat.s, cat.yaw, cat.mode === 'run' ? Math.abs(Math.sin(t * 14)) * .08 : 0);st.m.scale.setScalar(cat.mode === 'hide' ? .9 : 1);
        if ((st.meow -= dt) <= 0) {st.meow = 3 + Math.random() * 3;K.sfxAt('meow', K.toW(cat.x, cat.s), 60, 1);}
      } else K.keepWaypoint(st.home.x, st.home.s);
      if (K.distL(L, st.home) > 320) {K.ctx.notice('You went too far: Pusur\'s owner gives up on you.', 4);c.endWhy = 'left';}
      late(K, c);
    },
    prompt(K, c, pl) {
      const st = c.st, L = K.toL(pl.x, pl.z);if (pl.mode !== 'foot') return null;
      if (!st.carry && st.cat.mode === 'hide' && st.cat.fled && near(L, st.cat, 1.8)) return {text: '□ Pick up Pusur', act: () => {st.carry = true;st.m.visible = false;K.gearSet('c');K.sfx('meow');K.ctx.notice('Got him! Pusur purrs (and scratches a little). Bring him home.', 4);}};
      if (st.carry && near(L, st.home, 3)) return {text: '□ Give Pusur back', act: () => {st.home.ok = true;K.add(1, 0);K.gearSet(null);c.endWhy = 'done';K.ctx.notice('"Pusur! Tusen takk!" (Thank you so much!)', 4);}};
      return null;
    },
    timeUp(K, c) {K.ctx.notice('Time is up, but the owner still wants Pusur back (half the reward).', 4);},
    payEnd: (K, c) => c.st.home.ok ? K.OJ.PAY.cat(c.shift.timeUp) : 0,
    summary: (K, c) => c.st.home.ok ? 'Pusur is home' : 'Pusur is still out there',
    hud: (K, c) => c.st.carry ? 'You have Pusur: bring him to his door' : c.st.cat.fled ? 'Pusur is hiding again – listen' : 'Listen for the meows'
  };

  // ================================================== Street musician (Olaf Ryes plass) ==================================================
  const K4 = ['cross', 'circle', 'square', 'triangle'];
  const LANE = {cross: ['✕', '#6fa8dc'], circle: ['○', '#e06666'], square: ['□', '#c27ba0'], triangle: ['△', '#6aa84f']}, FREQ = {cross: 196, circle: 247, square: 294, triangle: 392};
  RT.music = {
    site: K => startOf(K, 'music'),
    dress(K, g) {const {T, mesh, lib} = K, cs = new T.Group();cs.position.set(1.1, 0, .7);g.add(cs);mesh(new T.BoxGeometry(.4, .08, 1.05), lib.paint(0x3a2416, .8), 0, .04, 0, cs);mesh(new T.BoxGeometry(.34, .02, .95), lib.paint(0x8e2430, .95), 0, .085, 0, cs);return {};},
    begin(K, c) {
      const st = c.st;st.home = startOf(K, 'music');st.song = K.OJ.song(Date.now() % 997 + 1, 52, 96);st.t = -1;st.combo = 0;st.best = 0;st.grade = '';st.gradeT = 0;st.hits = 0;st.coinsN = 0;
      st.crowd = [0, 1, 2].map(i => {const a = off(st.home, 3.2, (i - 1) * 1.4), p = person(K, c, a.x, a.s);faceTo(K, p, st.home);return p;});
      const cv = document.createElement('canvas');cv.width = 420;cv.height = 230;K.panelEl.innerHTML = '';K.panelEl.append(cv);K.panelEl.hidden = false;K.panelEl.className = 'oj-music';st.cv = cv;
      K.gearSet(null);st.hello = 'Play! Press ✕ ○ □ △ when the notes reach the line. One minute.';
    },
    input(K, c, dt, inp) {
      const st = c.st;
      for (const b of K.OJ.BTN) if (inp.pressed.has(b)) {
        inp.pressed.delete(b);let best = null, bo = .3;for (const n of st.song) if (!n.done && n.b === b && Math.abs(n.t - st.t) < bo) {bo = Math.abs(n.t - st.t);best = n;}
        if (!best) {st.combo = 0;st.grade = 'miss';st.gradeT = .5;K.sfx('pluck', {freq: FREQ[b] * .94, gain: .3});continue;}
        const g = K.OJ.judge(st.t - best.t);best.done = true;
        if (g === 'miss') {st.combo = 0;} else {st.combo++;st.best = Math.max(st.best, st.combo);st.hits++;const k = K.OJ.coins(g, st.combo);st.coinsN += k;K.add(1, k);K.sfx('pluck', {freq: FREQ[b]});if (st.combo % 16 === 0) {const p = st.crowd[rint(3)];p.av.say(['Bra!', 'Bravo!', 'Én til!'][rint(3)]);K.sfx('coin', {gain: .4});}}
        st.grade = g;st.gradeT = .5;
      }
      for (const k of ['l3']) inp.pressed.delete(k);
      return false;
    },
    tick(K, c, dt) {
      const st = c.st, L = here(K);st.t += dt;st.gradeT -= dt;
      for (const n of st.song) if (!n.done && st.t - n.t > .2) {n.done = true;st.combo = 0;}
      peopleTick(K, c, dt);this.draw(st);
      if (st.t > st.song[st.song.length - 1].t + 1.2) {c.endWhy = 'done';st.crowd.forEach(p => p.av.say('👏'));K.sfx('cheer', {gain: .4});}
      if (K.distL(L, st.home) > 5) {K.ctx.notice('You walked away from your guitar case: the show is over.', 4);c.endWhy = 'left';}
    },
    draw(st) {
      const g = st.cv.getContext('2d'), W = st.cv.width, H = st.cv.height, hitY = H - 40, ahead = 2, KN = root.GameKeyNames;
      // The lane's name for the device you play with (✕ or Space …): the key-name helper, as the other texts.
      const label = b => KN && KN.device ? KN.translate(LANE[b][0], KN.device) : LANE[b][0];
      g.clearRect(0, 0, W, H);g.fillStyle = 'rgba(10,14,22,.82)';g.fillRect(0, 0, W, H);
      K4.forEach((b, i) => {const x = 60 + i * 90;g.fillStyle = 'rgba(255,255,255,.07)';g.fillRect(x - 30, 0, 60, H);g.fillStyle = LANE[b][1];g.font = '700 22px Segoe UI Symbol, Arial';g.textAlign = 'center';g.fillText(label(b), x, H - 8);});
      g.fillStyle = '#fff';g.fillRect(20, hitY, W - 40, 3);
      for (const n of st.song) {if (n.done) continue;const dtn = n.t - st.t;if (dtn > ahead || dtn < -.25) continue;const i = K4.indexOf(n.b), x = 60 + i * 90, y = hitY - dtn / ahead * (hitY - 10);g.fillStyle = LANE[n.b][1];g.beginPath();g.arc(x, y, 17, 0, 7);g.fill();g.fillStyle = '#fff';g.font = `700 ${label(n.b).length > 2 ? 11 : 18}px Segoe UI Symbol, Arial`;g.textAlign = 'center';g.fillText(label(n.b), x, y + 6);}
      g.textAlign = 'left';g.fillStyle = '#ffd166';g.font = '700 16px Arial';g.fillText(`🎸 ${st.coinsN} kr in the case · combo ${st.combo}`, 12, 22);
      if (st.gradeT > 0) {g.textAlign = 'right';g.fillStyle = st.grade === 'perfect' ? '#7CFC9A' : st.grade === 'good' ? '#ffd166' : '#ff6b6b';g.fillText(st.grade.toUpperCase(), W - 12, 22);}
      if (st.t < 0) {g.textAlign = 'center';g.fillStyle = '#fff';g.font = '800 30px Arial';g.fillText('Ready…', W / 2, H / 2);}
    },
    busy: () => true,
    end: (K, c) => {K.panelEl.hidden = true;K.panelEl.innerHTML = '';K.panelEl.className = '';dropPeople(K, c);},
    summary: (K, c) => `${c.st.hits} good notes, best run ${c.st.best}`,
    hud: (K, c) => `Press ✕ ○ □ △ in time · combo ${c.st.combo}`
  };

  // ================================================== Hot dog stand (Majorstuen) ==================================================
  RT.hotdog = {
    site: K => startOf(K, 'hotdog'),
    // The cart (red and white, an umbrella) in front of the sign; you stand behind it.
    dress(K, g) {
      const {T, mesh, lib} = K, cart = new T.Group();cart.position.set(2.2, 0, 0);g.add(cart);
      mesh(new T.BoxGeometry(1.6, .85, .8), lib.paint(0xc62828, .5), 0, .55, 0, cart);mesh(new T.BoxGeometry(1.62, .06, .82), K.M.steel, 0, 1.0, 0, cart);
      const t = K.tex(256, 96, x => {x.fillStyle = '#fff';x.fillRect(0, 0, 256, 96);x.fillStyle = '#c62828';x.font = '900 48px Arial Black, Arial';x.textAlign = 'center';x.fillText('PØLSER', 128, 62);});
      mesh(new T.PlaneGeometry(1.2, .45), new T.MeshStandardMaterial({map: t}), 0, .58, .402, cart).castShadow = false;
      for (const x of [-.6, .6]) {const w = mesh(new T.TorusGeometry(.14, .04, 6, 14), K.M.dark, x, .14, .42, cart);}
      mesh(new T.CylinderGeometry(.025, .025, 1.6, 6), K.M.steel, .7, 1.8, .3, cart);// (the front corner: you stand behind the cart)
      const um = mesh(new T.ConeGeometry(1.1, .4, 12, 1, true), lib.paint(0xf2c230, .7), .7, 2.6, .3, cart);um.material.side = T.DoubleSide;
      return {};
    },
    begin(K, c) {
      const st = c.st;st.home = startOf(K, 'hotdog');st.cart = off(st.home, 0, 2.2);st.stand = off(st.home, -1.1, 2.2);st.front = off(st.home, 1.3, 2.2);st.queue = [];st.made = {bread: null, tops: new Set()};st.next = 1;st.wrong = 0;
      K.panelEl.hidden = false;K.panelEl.className = 'oj-hotdog';
      K.gearSet(null);st.hello = 'Stand behind the cart. ← lompe, → bread, □ ketchup, ○ mustard, △ onions, ✕ serve, ↓ start over.';
    },
    input(K, c, dt, inp) {
      const st = c.st, p = inp.pressed, L = here(K);if (!near(L, st.cart, 3.2)) return false;
      const m = st.made, top = t => {if (!m.bread) {K.ctx.notice('Bread or lompe first (← / →).', 2);return;}m.tops.has(t) ? m.tops.delete(t) : m.tops.add(t);K.sfx('click', {gain: .4});};
      if (p.has('left')) {m.bread = 'lompe';K.sfx('click', {gain: .4});}
      if (p.has('right')) {m.bread = 'bread';K.sfx('click', {gain: .4});}
      if (p.has('square')) top('ketchup');if (p.has('circle')) top('mustard');if (p.has('triangle')) top('onions');
      if (p.has('down')) {st.made = {bread: null, tops: new Set()};K.sfx('dump', {gain: .3});}
      if (p.has('cross')) this.serve(K, c);
      for (const k of ['left', 'right', 'square', 'circle', 'triangle', 'down', 'cross', 'up']) p.delete(k);
      return false;
    },
    serve(K, c) {
      const st = c.st, cu = st.queue[0];if (!cu || cu.stage !== 'wait') {K.ctx.notice('Nobody is at the counter yet.', 2);return;}
      if (!st.made.bread) {K.ctx.notice('Make the hot dog first.', 2);return;}
      if (cu.order.fits(st.made)) {const kr = K.OJ.PAY.hotdog(cu.t);K.add(1, kr);cu.av.say(kr > 25 ? 'Perfekt! Behold vekslepengene.' : 'Takk!');K.sfx('register');}
      else {st.wrong++;cu.av.say(`Feil! ${cu.order.text()}!`);K.sfx('pistolClick');}
      cu.stage = 'go';cu.to = off(st.home, 10, 10 + rint(8));st.queue.shift();st.made = {bread: null, tops: new Set()};
    },
    tick(K, c, dt) {
      const st = c.st, L = here(K);
      if ((st.next -= dt) <= 0 && st.queue.length < 3 && !c.shift.timeUp) {const a = off(st.home, 12, -8 + rint(16)), p = person(K, c, a.x, a.s);p.order = new K.OJ.Order();p.stage = 'come';p.t = 0;st.queue.push(p);st.next = 9 + Math.random() * 8;}
      st.queue.forEach((p, i) => {
        const spot = off(st.home, 1.3 + i * 1.1, 2.2);p.t += dt;
        if (p.stage === 'come' && walk(K, p, spot, 1.4, dt)) {p.stage = i === 0 ? 'wait' : 'queue';if (i === 0) {p.t = 0;p.av.say(p.order.text());}}
        else if (p.stage === 'queue') {if (i === 0) {if (walk(K, p, spot, 1.2, dt)) {p.stage = 'wait';p.t = 0;p.av.say(p.order.text());}} else faceTo(K, p, st.cart);}
        else if (p.stage === 'wait') {faceTo(K, p, st.cart);p.av.pose({stance: 'stand', speed: 0, dt});if (p.t > 35) {p.av.say('For treigt!');p.stage = 'go';p.to = off(st.home, 10, -12);st.queue.splice(i, 1);}}
      });
      for (const p of (c.st.people || []).slice()) if (p.stage === 'go' && walk(K, p, p.to, 1.4, dt)) dropPerson(K, c, p);
      peopleTick(K, c, dt);this.draw(K, c);
      if (c.shift.timeUp && !st.queue.length) c.endWhy = 'time';
      if (!near(L, st.cart, 12)) {K.ctx.notice('You left the stand: the hot dog shift is over.', 4);c.endWhy = 'left';}
    },
    timeUp(K, c) {K.ctx.notice('Closing time – serve the ones in the queue.', 3);if (!c.st.queue.length) c.endWhy = 'time';},
    draw(K, c) {
      const st = c.st, cu = st.queue[0], m = st.made, key = `${cu ? cu.stage + cu.seed : ''}|${m.bread}|${[...m.tops].join()}|${st.queue.length}`;if (key === st.drawn) return;st.drawn = key;
      const want = cu && cu.stage === 'wait' ? `<b>${K.esc(cu.name)}:</b> "${K.esc(cu.order.text())}"<br><small>(${K.esc(cu.order.english())})</small>` : '<i>Waiting for a customer…</i>';
      const made = m.bread ? `🌭 ${m.bread === 'lompe' ? 'in a lompe' : 'in bread'}${m.tops.size ? ' with ' + [...m.tops].join(', ') : ''}` : '–';
      K.panelEl.innerHTML = `<div class="ar-m"><header>PØLSEBOD · ${st.queue.length} in the queue</header><div class="oj-p"><p>${want}</p><p>You made: ${made}</p><footer>←  lompe · → bread · □ ketchup · ○ mustard · △ onions · ✕ serve · ↓ start over</footer></div></div>`;
    },
    end: (K, c) => {K.panelEl.hidden = true;K.panelEl.innerHTML = '';K.panelEl.className = '';dropPeople(K, c);},
    summary: (K, c, r) => `${r.n} hot dogs served${c.st.wrong ? `, ${c.st.wrong} wrong` : ''}`,
    hud: (K, c) => `${c.st.queue.length} in the queue · make it the way they ask`
  };
})(typeof window === 'undefined' ? globalThis : window);

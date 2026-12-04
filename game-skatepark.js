/* Skate parks and pennyboard tricks in the game (issue #249, idea 25): the real skate parks of the map (Jordal skatepark,
 * Thorsovrampen, the spot by Hans Nielsen Hauges gate) with kickers, banks, a funbox, ledges, rails and a manual pad; the
 * tricks and the combo meter (rules in skate-tricks.js) on the pink pennyboard (game-pennyboard.js calls tricks.before /
 * after / visual every frame you ride).
 *
 * GameSkatepark.create({T, lib, scene, toWorld, toLocal, heightAt, audio, store, notice, markBadge, onFloors(k, list, on),
 *   onSolids(list, on), boardP (GamePennyboard.P)}) ->
 *   {tricks: {before, after, visual}, surfaceAt(x, z, y) -> 'tile' | 'wood' | null, tick(dt, camera, riding), poi(),
 *    boardSpots() -> [{x, z, yaw}] (a pennyboard lies at each park), parks, S (the trick state), debug}
 * Built within 160 m of a park (meshes: a concrete pad over the ground, the obstacles in one mesh per material; floors for the
 * ramps and tops, solids for the ledges, rails and the backs of the ramps), dropped beyond 230 m.
 */
(function (root, factory) {
  root.GameSkatepark = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const NEAR = 160, FAR = 230;
  function create(ctx) {
    const SK = window.SkateTricks, {T, lib, scene, toWorld, toLocal, heightAt, audio} = ctx;
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let saved = SK.load(store.getItem(SK.KEY));
    const persist = () => store.setItem(SK.KEY, SK.save(saved));
    const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
    const inside = (p, ring) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;};
    const parks = ((window.RACES && window.RACES.parks) || []).map(p => {
      const u = [Math.sin(p.yaw), Math.cos(p.yaw)], n = [u[1], -u[0]], ring = pairs(p.ring);
      const L = (a, b) => [p.c[0] + u[0] * a + n[0] * b, p.c[1] + u[1] * a + n[1] * b];// park frame -> local
      const w = toWorld(p.c[0], p.c[1]), wring = ring.map(([x, s]) => toWorld(x, s));
      return {...p, u, n, ring, toL: L, w, wring, items: SK.layout(p), built: null};// (p.L stays the length)
    });
    const S = SK.newState();
    const parkAt = (x, z) => {for (const p of parks) {if (Math.abs(x - p.w.x) > 60 || Math.abs(z - p.w.z) > 60) continue;const l = toLocal(x, z);if (inside([l.x, l.s], p.ring)) return p;}return null;};

    // ---------- Building a park ----------
    const mats = {};
    const mat = k => mats[k] || (mats[k] = k === 'pad' ? Object.assign(lib.concrete(0x8f8d88), {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2})
      : k === 'concrete' ? lib.concrete(0xa9a59c) : k === 'wood' ? lib.wood(0x9a7448, .7) : k === 'steel' ? lib.metal(0xb9bec4, .3) : k === 'paint' ? new T.MeshStandardMaterial({color: 0xe8b21c, roughness: .6}) : new T.MeshStandardMaterial({color: 0x2c2f33, roughness: .7}));
    // World point of a spot in an obstacle's frame (f forward = up its ramp, sd to the side) and its world yaw.
    function frame(p, o) {
      const ca = Math.cos(o.yaw), sa = Math.sin(o.yaw);
      const at = (f, sd) => {const ab = [o.a + f * ca - sd * sa, o.b + f * sa + sd * ca], l = p.toL(ab[0], ab[1]);return toWorld(l[0], l[1]);};
      const c = at(0, 0), fw = at(1, 0), wf = {x: fw.x - c.x, z: fw.z - c.z};
      return {at, c, wf, yaw: Math.atan2(-wf.x, -wf.z)};
    }
    function signTexture(p) {
      const c = document.createElement('canvas');c.width = 512;c.height = 160;const x = c.getContext('2d');
      x.fillStyle = '#1b1d22';x.fillRect(0, 0, 512, 160);x.fillStyle = '#ff4fa3';x.fillRect(0, 0, 512, 14);x.fillRect(0, 146, 512, 14);
      x.fillStyle = '#fff';x.font = 'bold 44px system-ui, Arial, sans-serif';x.textAlign = 'center';x.fillText(p.name.length > 22 ? 'Skatespot' : p.name.toUpperCase(), 256, 72, 480);
      x.font = '24px system-ui, Arial, sans-serif';x.fillStyle = '#ffd6ea';x.fillText(p.name.length > 22 ? 'by Hans Nielsen Hauges gate' : 'Skate park · tricks and combos', 256, 118, 480);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;
    }
    function build(p) {
      const g = new T.Group();g.name = `Skate park: ${p.name}`;const floors = [], solids = [], lines = [], ground = (x, z) => heightAt(x, z);
      // The pad: a grid draped over the ground (3 cm up), the cells inside the park's outline.
      {
        const step = 1.5, na = Math.ceil(p.L / step) + 2, nb = Math.ceil(p.W / step) + 2, pos = [], idx = [], id = new Map();
        const vtx = (i, j) => {const k = i * 1000 + j;if (id.has(k)) return id.get(k);const l = p.toL(-p.L / 2 - step + i * step, -p.W / 2 - step + j * step), wp = toWorld(l[0], l[1]);pos.push(wp.x, ground(wp.x, wp.z) + .03, wp.z);id.set(k, pos.length / 3 - 1);return pos.length / 3 - 1;};
        for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
          const l = p.toL(-p.L / 2 - step + (i + .5) * step, -p.W / 2 - step + (j + .5) * step);if (!inside(l, p.ring)) continue;
          const a = vtx(i, j), b = vtx(i + 1, j), c = vtx(i + 1, j + 1), d = vtx(i, j + 1);idx.push(a, b, c, a, c, d);
        }
        const geo = new T.BufferGeometry();geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));geo.setIndex(idx);
        const uv = [];for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 3, pos[i + 2] / 3);geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));geo.computeVertexNormals();
        // (the triangles must face up)
        const nrm = geo.attributes.normal;if (nrm.count && nrm.getY(0) < 0) {for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];geo.setIndex(idx);geo.computeVertexNormals();}
        const pad = new T.Mesh(geo, mat('pad'));pad.receiveShadow = true;pad.userData.noMerge = true;g.add(pad);
      }
      const box = (w, h, d, m, x, y, z, parent) => {const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);o.position.set(x, y, z);o.castShadow = o.receiveShadow = true;parent.add(o);return o;};
      for (const o of p.items) {
        const F = frame(p, o), wood = !!o.wood, M = mat(wood ? 'wood' : 'concrete'), og = new T.Group();
        const corners = [F.at(-o.L / 2, -o.W / 2), F.at(o.L / 2, -o.W / 2), F.at(o.L / 2, o.W / 2), F.at(-o.L / 2, o.W / 2)];
        const gy = Math.min(...corners.map(q => ground(q.x, q.z)));
        og.position.set(F.c.x, gy, F.c.z);og.rotation.y = F.yaw;g.add(og);
        const fwd = {x: F.wf.x, z: F.wf.z};// unit: one metre along f
        const ramp = (f0, f1, h0, h1, name) => {
          // A floor from f0 (height h0) to f1 (h1) across the full width: the height rises along fwd.
          const pts = [F.at(f0, -o.W / 2), F.at(f1, -o.W / 2), F.at(f1, o.W / 2), F.at(f0, o.W / 2)].map(q => ({x: q.x, z: q.z})), k = (h1 - h0) / (f1 - f0), O = F.at(f0, 0);
          floors.push({name, points: pts, ceilingHeight: 30, height: q => gy + h0 + k * ((q.x - O.x) * fwd.x + (q.z - O.z) * fwd.z), surfaceKind: wood ? 'wood' : 'tile'});
        };
        const wall = (f0, f1, s0, s1, top) => solids.push({points: [F.at(f0, s0), F.at(f1, s0), F.at(f1, s1), F.at(f0, s1)].map(q => ({x: q.x, z: q.z})), minY: gy - .3, maxY: gy + top, kind: 'skate'});
        if (o.k === 'kicker' || o.k === 'bank' || o.k === 'funbox') {
          // The profile (f, height) extruded across the width; f runs along -z of the group.
          const deck = o.k === 'bank' ? 1.2 : 0, Lr = o.k === 'funbox' ? 1.7 : o.L, prof = o.k === 'funbox' ? [[-o.L / 2, 0], [-o.L / 2 + Lr, o.H], [o.L / 2 - Lr, o.H], [o.L / 2, 0]] : deck ? [[-o.L / 2, 0], [o.L / 2, o.H], [o.L / 2 + deck, o.H], [o.L / 2 + deck, 0]] : [[-o.L / 2, 0], [o.L / 2, o.H], [o.L / 2, 0]];// (no repeated point: ExtrudeGeometry makes NaN of it)
          const sh = new T.Shape(prof.map(([f, h]) => new T.Vector2(f, h)));
          const geo = new T.ExtrudeGeometry(sh, {depth: o.W, bevelEnabled: false});geo.translate(0, 0, -o.W / 2);geo.rotateY(Math.PI / 2);// x = f -> -z
          const m = new T.Mesh(geo, M);m.castShadow = m.receiveShadow = true;og.add(m);
          // Steel coping on the top edges.
          const cop = (f, h) => {const c = new T.Mesh(new T.CylinderGeometry(.03, .03, o.W, 8), mat('steel'));c.rotation.z = Math.PI / 2;c.position.set(0, h + .01, -f);og.add(c);};
          if (o.k === 'funbox') {cop(-o.L / 2 + Lr, o.H);cop(o.L / 2 - Lr, o.H);ramp(-o.L / 2, -o.L / 2 + Lr, 0, o.H, 'up');ramp(-o.L / 2 + Lr, o.L / 2 - Lr, o.H, o.H, 'top');ramp(o.L / 2 - Lr, o.L / 2, o.H, 0, 'down');
            wall(-o.L / 2 + Lr, o.L / 2 - Lr, -o.W / 2 - .02, -o.W / 2 + .03, o.H - .12);wall(-o.L / 2 + Lr, o.L / 2 - Lr, o.W / 2 - .03, o.W / 2 + .02, o.H - .12);}
          else {cop(o.L / 2, o.H);ramp(-o.L / 2, o.L / 2, 0, o.H, 'ramp');if (deck) ramp(o.L / 2, o.L / 2 + deck, o.H, o.H, 'deck');wall(o.L / 2 + deck - .03, o.L / 2 + deck + .02, -o.W / 2, o.W / 2, o.H - .12);}
        } else if (o.k === 'ledge' || o.k === 'manualpad') {
          box(o.W, o.H, o.L, M, 0, o.H / 2, 0, og);
          if (o.k === 'ledge') box(.06, .05, o.L + .01, mat('paint'), o.W / 2 - .025, o.H - .018, 0, og);// (a painted steel edge)
          wall(-o.L / 2, o.L / 2, -o.W / 2, o.W / 2, o.H);
          if (o.k === 'ledge') lines.push({kind: 'ledge', a: F.at(-o.L / 2, 0), b: F.at(o.L / 2, 0), y: gy + o.H, half: o.W / 2 + .12});
        } else if (o.k === 'rail') {
          const bar = new T.Mesh(new T.CylinderGeometry(.035, .035, o.L, 10), mat('steel'));bar.rotation.x = Math.PI / 2;bar.position.y = o.H;bar.castShadow = true;og.add(bar);
          for (const f of [-o.L / 2 + .3, 0, o.L / 2 - .3]) {const post = new T.Mesh(new T.CylinderGeometry(.03, .03, o.H, 8), mat('steel'));post.position.set(0, o.H / 2, -f);og.add(post);}
          for (const f of [-o.L / 2 + .3, o.L / 2 - .3]) box(.5, .04, .3, mat('dark'), 0, .02, -f, og);
          wall(-o.L / 2, o.L / 2, -.04, .04, o.H);
          lines.push({kind: 'rail', a: F.at(-o.L / 2, 0), b: F.at(o.L / 2, 0), y: gy + o.H + .02, half: .3});
        }
      }
      // The park's sign by its edge (two posts and a board).
      {
        const F = frame(p, p.kind === 'plaza' ? {a: -p.L / 2 + 3, b: p.W / 2 - 1.2, yaw: 0} : {a: -p.L / 2 + 1.2, b: -p.W / 2 + 1.2, yaw: 0})/* (Jordal: its straight side is +b) */, sg = new T.Group(), gy = ground(F.c.x, F.c.z);sg.position.set(F.c.x, gy, F.c.z);sg.rotation.y = F.yaw - Math.PI / 4;g.add(sg);
        for (const x of [-1, 1]) box(.08, 2.4, .08, mat('dark'), x * 1.1, 1.2, 0, sg);
        const tex = signTexture(p), board = new T.Mesh(new T.PlaneGeometry(2.4, .75), new T.MeshStandardMaterial({map: tex, roughness: .7}));board.position.set(0, 2, .05);board.userData.noMerge = true;sg.add(board);
        box(2.4, .75, .04, mat('dark'), 0, 2, 0, sg);
        const cr = Math.cos(sg.rotation.y), sr = Math.sin(sg.rotation.y);
        solids.push({points: [[-1.15, -.05], [1.15, -.05], [1.15, .05], [-1.15, .05]].map(([x, z]) => ({x: F.c.x + x * cr + z * sr, z: F.c.z - x * sr + z * cr})), minY: gy - .3, maxY: gy + 2.4, kind: 'sign'});
        g.userData.signTex = tex;
      }
      if (lib.mergeStatic) lib.mergeStatic(g);
      scene.add(g);
      const key = 'skate:' + p.id;ctx.onFloors(key, floors, true);ctx.onSolids(solids, true);
      p.built = {g, floors, solids, lines, key};
    }
    function drop(p) {
      const B = p.built;if (!B) return;ctx.onFloors(B.key, B.floors, false);ctx.onSolids(B.solids, false);scene.remove(B.g);
      const keep = new Set(Object.values(mats));
      B.g.traverse(o => {if (o.geometry) o.geometry.dispose();if (o.material && !keep.has(o.material)) {if (o.material.map) o.material.map.dispose();o.material.dispose();}});
      if (B.g.userData.signTex) B.g.userData.signTex.dispose();p.built = null;
    }

    // ---------- Tricks (called by the pennyboard while you ride) ----------
    const P = ctx.boardP || {ollie: 2.6};
    let G = null, scrapeT = 0;// the grind: {line, t (m along), dir ±1, v, len}
    const near = (b, L) => {
      const dx = L.b.x - L.a.x, dz = L.b.z - L.a.z, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, t = (b.x - L.a.x) * ux + (b.z - L.a.z) * uz;
      if (t < .2 || t > len - .2) return null;const off = Math.abs((b.x - L.a.x) * -uz + (b.z - L.a.z) * ux);return off < L.half ? {t, len, ux, uz} : null;
    };
    function before(b, inp, dt, input) {
      if (!G) return null;
      const L = G.line;G.v = Math.max(0, G.v - (L.kind === 'rail' ? .7 : 1.4) * dt);G.t += G.dir * G.v * dt;
      b.x = L.a.x + G.ux * G.t;b.z = L.a.z + G.uz * G.t;b.y = L.y - .04;b.air = false;b.vy = 0;b.v = G.v;b.pitch = 0;b.lean *= .9;
      b.yaw = Math.atan2(-G.ux * G.dir, -G.uz * G.dir);
      scrapeT -= dt;if (scrapeT <= 0) {scrapeT = .35;audio.sfx('scrape', {gain: .5});}
      if (SK.grind(S, dt, input.move.x) === 'bail') {G = null;b.fell = 'balance';return ['fall'];}
      if (inp.jump) {SK.grindEnd(S);G = null;b.air = true;b.vy = P.ollie * .9;b.y += .02;SK.airStart(S);audio.sfx('boardPop');return ['pop'];}
      if (G.t < 0 || G.t > G.len || G.v < .4) {SK.grindEnd(S);G = null;b.air = true;b.vy = .3;SK.airStart(S);return ['off'];}
      return ['grind'];
    }
    function after(b, inp, ev, dt, input) {
      if (b.fell) {if (b.fell !== 'bail' && b.fell !== 'balance') SK.bail(S);G = null;return;}
      if (G) return;
      if (b.air && !S.inAir) SK.airStart(S);
      if (S.inAir) {
        SK.air(S, {spinL: !!input.held.l1, spinR: !!(input.held.r1 || input.held.cast), kick: input.pressed.has('triangle'), heel: input.pressed.has('circle')}, dt);
        // Onto a rail or a ledge from above: a grind (or a bail if the board is not straight).
        const pk = b.vy <= .5 ? parkAt(b.x, b.z) : null;
        if (pk && pk.built) for (const L of pk.built.lines) {
          if (b.y < L.y - .3 || b.y > L.y + .45) continue;const q = near(b, L);if (!q) continue;
          const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), dot = fx * q.ux + fz * q.uz, cross = Math.acos(Math.min(1, Math.abs(dot)));
          if (!SK.grindStart(S, L.kind, cross)) {b.fell = 'bail';return;}
          G = {line: L, t: q.t, len: q.len, ux: q.ux, uz: q.uz, dir: dot >= 0 ? 1 : -1, v: Math.max(1.6, Math.abs(b.v) * Math.max(.5, Math.abs(dot)) + .4)};
          b.air = false;b.vy = 0;b.y = L.y - .04;audio.sfx('boardLand', {gain: .7});scrapeT = .1;return;
        }
        if (ev.includes('land')) {const r = SK.land(S);if (!r.ok) {b.fell = 'bail';return;}if (r.tricks.length) audio.sfx('boardLand');}
        return;
      }
      const m = SK.manual(S, {hold: !!input.held.circle, stick: input.move.y}, dt, Math.abs(b.v));
      if (m === 'bail') b.fell = 'balance';
    }
    const visual = () => SK.visual(S);

    // ---------- The combo meter ----------
    const hud = document.createElement('div');hud.id = 'skateHud';hud.hidden = true;
    hud.style.cssText = 'position:fixed;left:50%;bottom:118px;transform:translateX(-50%);z-index:30;font:700 15px/1.3 system-ui,Segoe UI,Arial,sans-serif;color:#fff;text-align:center;pointer-events:none;text-shadow:0 1px 3px #000;min-width:240px';
    if (typeof document !== 'undefined' && document.body) document.body.append(hud);
    let pop = null, inPark = null, hudKey = '';
    const fmtN = n => Math.round(n).toLocaleString('en-US');
    function renderHud() {
      const c = SK.comboText(S);let html = '';
      if (c) {
        const list = [...c.list.slice(-4), ...(c.now ? [`<b>${c.now}…</b>`] : [])].join(' + ') + (c.list.length > 4 ? ` (+${c.list.length - 4})` : '');
        html += `<div style="font-size:14px;color:#ffd6ea">${list || '&nbsp;'}</div><div style="font-size:26px">${fmtN(c.pts)} <span style="color:#ff4fa3">× ${c.mult}</span></div>`;
        if (c.bal !== null) {const x = Math.max(-1, Math.min(1, c.bal));html += `<div style="position:relative;margin:4px auto;width:200px;height:8px;border-radius:4px;background:linear-gradient(90deg,#d33,#fc3 30%,#3c6 45%,#3c6 55%,#fc3 70%,#d33)"><i style="position:absolute;top:-4px;left:${(x + 1) * 50}%;width:4px;height:16px;margin-left:-2px;background:#fff;border-radius:2px"></i></div>`;}
        else if (c.link > 0) html += `<div style="margin:4px auto;width:200px;height:4px;background:rgba(255,255,255,.25)"><i style="display:block;height:4px;width:${(1 - c.link) * 100}%;background:#ff4fa3"></i></div>`;
      }
      if (pop && pop.t > 0) html += `<div style="font-size:${pop.big ? 30 : 22}px;color:${pop.bad ? '#ff7070' : '#7CFC8A'}">${pop.text}</div>`;
      if (inPark && !c) html += `<div style="font-size:12px;opacity:.85">${inPark.name} · best here ${fmtN(saved.best[inPark.id] || 0)}</div><div style="font-size:12px;opacity:.75;font-weight:400">${HINT}</div>`;
      if (html !== hudKey) {hudKey = html;hud.innerHTML = html;}
      hud.hidden = !html;
    }
    function bank(r) {
      const where = inPark ? inPark.id : 'street', old = saved.best[where] || 0;
      saved.combos++;saved.tricks += r.list.length;if (r.banked > old) saved.best[where] = r.banked;persist();
      pop = {t: 2, text: `+${fmtN(r.banked)}${r.banked > old && old ? ' · new best here!' : ''}`, big: r.banked >= 2000};audio.sfx(r.banked >= 2000 ? 'cheer' : 'ding', {gain: .6});
      if (ctx.markBadge) {if (r.banked >= 2000) ctx.markBadge('skate-combo');if (r.banked >= 10000) ctx.markBadge('skate-big');if (parks.every(p => saved.best[p.id])) ctx.markBadge('skate-parks');}
    }
    // The trick buttons (issue #302: the ride's notice named only the ollie): a line under the park's name, and a notice the
    // first time you roll into a park on a ride. Controller names; the page shows key names to a keyboard player.
    const HINT = '✕ ollie · in the air: tap or hold R1 / L1 spin, △ kickflip, ○ heelflip · rolling: hold ○ manual · land on a rail or ledge: grind';
    let lastFell = false, toldPark = null;
    function tick(dt, camera, riding) {
      const cx = camera.position.x, cz = camera.position.z;
      for (const p of parks) {const d = Math.hypot(cx - p.w.x, cz - p.w.z);if (!p.built && d < NEAR) build(p);else if (p.built && d > FAR) drop(p);}
      if (!riding) {if (S.combo || G) {SK.bail(S);G = null;}inPark = null;hud.hidden = true;hudKey = '';return;}
      const b = riding;inPark = parkAt(b.x, b.z);
      if (inPark && inPark !== toldPark && ctx.notice) ctx.notice(`🛹 ${inPark.name}: tricks! ✕ ollie · in the air: tap R1 / L1 for a 180 spin (hold: 360), △ kickflip, ○ heelflip · rolling: hold ○ for a manual (left stick ↑↓ balance) · land on a rail or a ledge to grind (left stick ←→ balance) · the next trick within 1.5 s of landing makes a combo`, 10);
      if (inPark) toldPark = inPark;
      if (b.fell && !lastFell) {pop = {t: 1.6, text: S.combo ? 'Combo lost' : 'Bail', bad: true};SK.bail(S);G = null;}lastFell = !!b.fell;
      const r = SK.tick(S, dt);if (r) bank(r);
      if (pop) pop.t -= dt;renderHud();
    }
    // The board's grip on the parks' surfaces.
    function surfaceAt(x, z, y) {const p = parkAt(x, z);if (!p) return null;return p.kind === 'ramp' && y - heightAt(x, z) > .05 ? 'wood' : 'tile';}
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.skate-legend')) return;
      const s = document.createElement('span');s.className = 'skate-legend';s.innerHTML = '<i class="lg" style="background:#ff4fa3"></i>Skate parks: 🛹 ramps, rails and ledges for pennyboard tricks';box.insertBefore(s, box.querySelector('small'));
    }
    const poi = () => {legend();return parks.map(p => ({x: p.c[0], s: p.c[1], color: '#ff4fa3', label: `${p.name} (skate park${saved.best[p.id] ? `, best combo ${fmtN(saved.best[p.id])}` : ''})`, glyph: '🛹'}));};
    // (facing along +a, the run-up: a world yaw from two world points)
    const boardSpots = () => parks.map(p => {const q = SK.boardSpot(p), l = p.toL(q.a, q.b), w = toWorld(l[0], l[1]), l2 = p.toL(q.a + 1, q.b), w2 = toWorld(l2[0], l2[1]);return {x: w.x, z: w.z, yaw: Math.atan2(-(w2.x - w.x), -(w2.z - w.z))};});
    return {tricks: {before, after, visual}, surfaceAt, tick, poi, boardSpots, parks, S, get saved() {return saved;}, parkAt,
      debug: {build, drop, grind: () => G, lines: p => p.built ? p.built.lines : []}};
  }
  return {create};
});

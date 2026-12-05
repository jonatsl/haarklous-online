/* Furnish your flat (issue #259, idea 41), in the browser: buy furniture, place it in the flat you bought (game-homes.js), see
 * your friends' furniture when you visit. The rules, the pieces and the save are in furnish.js (Node-tested).
 * The owner's own flat (17A, apartment-data.js) and Rathkes gate 501 are never touched: only the flats players buy.
 *
 * Where to get furniture: the real second-hand shop Bærekraftig Gjenbruk Ulven (game-places.js kind 'brukt', OSM way 1354174067)
 *   sells 8 pieces a day and buys pieces back; IKEA Furuset (game-ikea.js, issue #313: the real store at Strømsveien 303 in the
 *   east map) sells all 20 new at its tills, and you carry them home (no delivery fee: openIkea, buy(p, 0, 'carry')); the phone's
 *   My flat app orders new pieces from IKEA (199 kr, delivered to your door after about a minute). Bought pieces wait in moving
 *   boxes by your door.
 * Placing (controller first): □ at the boxes → choose a piece; it stands in front of you on a 5 cm grid, flush to a wall when
 *   near one (green: fits, red: why not); R1 / L1 (keyboard X / Q) turn it, ✕ put it down, △ back into the boxes, ○ cancel. □ on a placed piece: move it, sit on it, put it back in the boxes.
 * Light: one merged mesh per flat (vertex colours), made only while game-homes has that flat built (you or a visitor in it);
 *   the solid pieces are solids only then. Others: st.fu = [flat id, packed items] while you are at your flat (within 40 m).
 *
 * GameFurnish.create({T, homes, xf, store, notice, menu, pay(kr), earn(kr, why), money(), kr(v), sfx(name), mine() (your flat id,
 *   null, or undefined while not known), owned(id) (somebody owns it), player(), sit(spot), sitTaken(id), lobby(), solids(key, list),
 *   waypoint({x, z}), places(), ikea() (game-ikea's where(): the store's door, or null)}) -> {tick(dt), input(dt, input) (true while
 *   placing), prompt(player), placePrompt, openIkea(piece?) (the tills' list, or one piece), phone(phone, back), localState(), poi(), debug}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameFurnish = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function create(ctx) {
    const F = window.Furnish, GH = window.GameHomes, {T, homes, xf} = ctx;
    if (!F || !GH || !homes) return null;
    const store = ctx.store || {getItem: () => null, setItem() {}};
    let s = F.load(store.getItem(F.KEY));
    const pending = [];// IKEA orders on their way: {p, look, t (seconds left)} (saved as boxes already: paid is paid)
    const persist = () => store.setItem(F.KEY, F.save({...s, boxes: [...s.boxes, ...pending.map(o => [o.p, o.look])]}));
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('haarklous-progress', () => {s = F.load(store.getItem(F.KEY));pending.length = 0;});
    const KR = v => ctx.kr ? ctx.kr(v) : `${v} kr`, sfx = n => {if (ctx.sfx) ctx.sfx(n);};
    const nameOf = p => F.PIECES[p].name, low = t => t.charAt(0).toLowerCase() + t.slice(1);
    const isCity = h => h.k === 'city', wallOf = h => isCity(h) ? 0 : h.side < 0 ? GH.XL : GH.XA, sideOf = h => isCity(h) ? 1 : h.side;
    const mapOf = h => (u, v) => [wallOf(h) + sideOf(h) * u, v];// the flat frame -> the frame its rooms are built in
    function toUV(h, x, z) {const e = homes.frames.get(h.id).inverse.elements, lx = e[0] * x + e[8] * z + e[12], lz = e[2] * x + e[10] * z + e[14];return {u: (lx - wallOf(h)) * sideOf(h), v: lz};}
    function toW(h, u, v) {const Fm = homes.frames.get(h.id), p = xf(Fm.matrix, wallOf(h) + sideOf(h) * u, v);return {x: p.x, z: p.z, y: Fm.y};}
    let testMine;// (tests/browser: a flat that counts as yours)
    const rawMine = () => testMine !== undefined ? testMine : ctx.mine();
    const mine = () => {const m = rawMine();return m && homes.byId.has(m) ? m : null;};
    const address = id => GH.address(homes.byId.get(id));
    const ahead = (pl, d) => ({x: pl.x - Math.sin(pl.yaw) * d, z: pl.z - Math.cos(pl.yaw) * d});

    // ---------- What is drawn: one mesh per built flat that has furniture ----------
    const mat = new T.MeshStandardMaterial({vertexColors: true, roughness: .8, metalness: 0, emissive: 0x151515});
    const shown = new Map();// flat id -> {group (game-homes' built flat), mesh, key, items, spot (the boxes), own}
    const remoteL = new Map();// flat id -> {text, items, t}: the others' furniture (st.fu)
    function layouts() {
      const out = new Map(), me = mine();
      for (const [id, L] of remoteL) if (id !== me) out.set(id, {items: L.items, boxes: 0});
      if (me && s.flat === me) out.set(me, {items: place && place.from === 'item' ? s.items.filter((_, k) => k !== place.idx) : s.items, boxes: s.boxes.length, own: true});
      return out;
    }
    function unshow(id) {
      const S = shown.get(id);if (!S) return;
      if (S.mesh && S.mesh.parent) {S.mesh.parent.remove(S.mesh);S.mesh.geometry.dispose();}// (a dropped flat's group disposed it already)
      ctx.solids('furnish:' + id, []);shown.delete(id);
    }
    function render() {
      const want = layouts();
      for (const [id, S] of shown) {const b = homes.built.get(id);if (!want.has(id) || !b || b.group !== S.group) unshow(id);}
      for (const [id, L] of want) {
        const b = homes.built.get(id);if (!b) continue;
        const h = homes.byId.get(id), P = homes.plans.get(id), spot = L.boxes ? F.boxSpot(P, L.items) : null;
        const key = F.pack(L.items) + (spot ? `|${Math.min(6, L.boxes)}:${spot.u}:${spot.v}:${spot.r}` : '');
        const S0 = shown.get(id);if (S0 && S0.key === key) {S0.items = L.items;continue;}
        if (S0) unshow(id);
        const m = F.mesh(L.items, mapOf(h), spot ? [F.boxPile(L.boxes, spot.u, spot.v, spot.r)] : []);let mesh = null;
        if (m.count) {
          const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(m.pos, 3));g.setAttribute('normal', new T.BufferAttribute(m.nor, 3));g.setAttribute('color', new T.BufferAttribute(m.col, 3));g.computeBoundingSphere();
          mesh = new T.Mesh(g, mat);mesh.name = `Furniture ${id}`;mesh.receiveShadow = true;mesh.userData.noMerge = true;b.group.add(mesh);
        }
        const y = homes.frames.get(id).y, solids = [];
        for (const it of L.items) {
          const p = F.PIECES[it.p];if (!p.solid) continue;const f = F.foot(it);
          solids.push({points: [[f[0], f[2]], [f[1], f[2]], [f[1], f[3]], [f[0], f[3]]].map(([u, v]) => {const w = toW(h, u, v);return {x: w.x, z: w.z};}), minY: y - .05, maxY: y + p.h, kind: 'furniture'});
        }
        ctx.solids('furnish:' + id, solids);
        shown.set(id, {group: b.group, mesh, key, items: L.items, spot, own: !!L.own});
      }
    }

    // ---------- Placing a piece ----------
    let place = null;// {it (piece, look, turn), from: 'box' | 'item', idx, cur (where it would stand), why ('' = fits)}
    const ghostMat = [new T.MeshBasicMaterial({color: 0x3ddc84, transparent: true, opacity: .55, depthWrite: false}), new T.MeshBasicMaterial({color: 0xff4d4d, transparent: true, opacity: .55, depthWrite: false})];
    let ghost = null;// {mesh, key, group}
    function ghostOff() {if (ghost) {if (ghost.mesh.parent) ghost.mesh.parent.remove(ghost.mesh);ghost.mesh.geometry.dispose();ghost = null;}}
    function ghostAt(h, it, ok) {
      const b = homes.built.get(h.id);if (!b) {ghostOff();return;}
      const key = `${it.p}:${it.look}:${it.r}:${it.u}:${it.v}`;
      if (ghost && ghost.key === key && ghost.group === b.group) {ghost.mesh.material = ghostMat[ok ? 0 : 1];return;}
      ghostOff();
      const m = F.mesh([it], mapOf(h)), g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(m.pos, 3));g.setAttribute('normal', new T.BufferAttribute(m.nor, 3));g.computeBoundingSphere();
      const mesh = new T.Mesh(g, ghostMat[ok ? 0 : 1]);mesh.name = 'Furniture being placed';mesh.renderOrder = 3;mesh.userData.noMerge = true;b.group.add(mesh);ghost = {mesh, key, group: b.group};
    }
    function start(from, idx) {
      const src = from === 'box' ? {p: s.boxes[idx][0], look: s.boxes[idx][1], r: 0} : {...s.items[idx]};
      if (from === 'box' && s.items.length >= F.MAX) {ctx.notice(`Your flat has ${F.MAX} pieces already – put one in the boxes first.`, 4);return;}
      place = {it: {p: src.p, look: src.look, r: src.r & 3}, from, idx, cur: null, why: 'Look at the floor where it should stand'};
      ctx.notice(`${nameOf(src.p)}: walk to where it should stand · R1 / L1 turn it · ✕ put it down · △ into the boxes · ○ cancel`, 6);
    }
    function stop() {place = null;ghostOff();}
    function putDown() {
      const it = place.cur;
      if (place.from === 'item') s.items[place.idx] = it;else {s.items.push(it);s.boxes.splice(place.idx, 1);}
      persist();sfx('click');ctx.notice(`${nameOf(it.p)} placed.`, 2);stop();
    }
    function toBoxes(k) {
      if (s.boxes.length >= F.MAX_BOXES) {ctx.notice(`The boxes are full (${F.MAX_BOXES}) – sell some at the second-hand shop first.`, 4);return;}
      const it = s.items.splice(k, 1)[0];s.boxes.push([it.p, it.look]);persist();sfx('click');ctx.notice(`${nameOf(it.p)}: back in the boxes by the door.`, 3);
    }
    // Called every frame on foot before the other buttons are read: placing owns ✕ ○ △ □ R1 L1.
    function input(dt, inp) {
      if (!place) return false;
      const pl = ctx.player(), at = homes.inside(pl.x, pl.z, pl.feet), me = mine();
      if (pl.mode !== 'foot' || !at || at.hall || at.home.id !== me || s.flat !== me || (place.from === 'box' && !s.boxes[place.idx]) || (place.from === 'item' && !s.items[place.idx])) {stop();return false;}
      const h = at.home, P = homes.plans.get(h.id), p = inp.pressed;
      if (p.has('r1') || p.has('cast')) place.it.r = (place.it.r + 1) & 3;
      if (p.has('l1')) place.it.r = (place.it.r + 3) & 3;
      const [a, b] = F.dims(place.it), c = ahead(pl, .75 + Math.max(a, b) / 2), uv = toUV(h, c.x, c.z);
      const it = F.snap(P, {...place.it, u: uv.u, v: uv.v});
      let why = F.fits(P, s.items, it, place.from === 'item' ? place.idx : -1);
      if (!why && F.PIECES[it.p].solid) {const me2 = toUV(h, pl.x, pl.z), f = F.foot(it);if (me2.u > f[0] - .25 && me2.u < f[1] + .25 && me2.v > f[2] - .25 && me2.v < f[3] + .25) why = 'Step back a little';}
      place.cur = it;place.why = why;ghostAt(h, it, !why);
      if (p.has('cross')) {if (why) {sfx('locked');ctx.notice(`${why}.`, 2);} else putDown();}
      else if (p.has('triangle')) {if (place.from === 'item') toBoxes(place.idx);else ctx.notice('Back in the boxes.', 2);stop();}
      else if (p.has('circle')) {stop();ctx.notice('Cancelled.', 1.5);}
      for (const k of ['cross', 'circle', 'triangle', 'square', 'r1', 'l1', 'cast']) p.delete(k);
      return true;
    }

    // ---------- Sitting on a placed sofa, chair or bean bag ----------
    const hashId = id => {let x = 7;for (const ch of id) x = (x * 31 + ch.charCodeAt(0)) % 997;return x;};
    function sit(h, items, k, pl) {
      const it = items[k], list = F.seats(items).map((q, n) => ({...q, n})).filter(q => q.i === k);if (!list.length) return;
      const me = toUV(h, pl.x, pl.z);list.sort((x, y) => Math.hypot(x.u - me.u, x.v - me.v) - Math.hypot(y.u - me.u, y.v - me.v));
      const q = list.find(x => !(ctx.sitTaken && ctx.sitTaken(900000 + hashId(h.id) * 64 + x.n)));if (!q) {ctx.notice('Somebody is sitting there.', 2);return;}
      const o = F.toFlat(it, 0, 0), f = F.toFlat(it, 0, -1), du = f[0] - o[0], dv = f[1] - o[1];
      const w = toW(h, q.u, q.v), w2 = toW(h, q.u + du, q.v + dv), st = toW(h, q.u + du * .7, q.v + dv * .7);
      ctx.sit({id: 900000 + hashId(h.id) * 64 + q.n, x: w.x, y: w.y + q.h - .05, z: w.z, yaw: Math.atan2(-(w2.x - w.x), -(w2.z - w.z)), pitch: -.12,
        note: `Sitting on the ${low(nameOf(it.p))} · □ stand up`, stand: {x: st.x, z: st.z, y: w.y}});
    }

    // ---------- Prompts and menus ----------
    function prompt(pl) {
      if (place) return {text: place.why ? `🔴 ${place.why} · R1 / L1 turn · △ into the boxes · ○ cancel` : `🟢 ✕ Put the ${low(nameOf(place.it.p))} here · R1 / L1 turn · △ into the boxes · ○ cancel`, act: () => {}};
      if (pl.mode !== 'foot') return null;
      const at = homes.inside(pl.x, pl.z, pl.feet);if (!at || at.hall) return null;
      const S = shown.get(at.home.id);if (!S) return null;
      const h = at.home, c = ahead(pl, .8), fr = toUV(h, c.x, c.z);let k = F.itemAt(S.items, fr.u, fr.v);if (k < 0) k = F.itemAt(S.items, at.u, at.v);
      const P = k >= 0 ? F.PIECES[S.items[k].p] : null;
      if (S.own) {
        if (P) return {text: `□ The ${low(P.name)}: move it${P.sit ? ', sit down' : ''}, put it in the boxes`, act: () => itemMenu(h, k)};
        if (S.spot && s.boxes.length && Math.hypot(at.u - S.spot.u, at.v - S.spot.v) < 1.7) return {text: `□ Your boxes (${s.boxes.length}): take out a piece and place it`, act: () => boxMenu()};
        return null;
      }
      if (P && P.sit) return {text: `□ Sit on the ${low(P.name)}`, act: () => sit(h, S.items, k, ctx.player())};
      return null;
    }
    function itemMenu(h, k) {
      const it = s.items[k];if (!it) return;const P = F.PIECES[it.p];
      ctx.menu.show({title: () => `🛋 ${P.name}${it.look ? ' (second-hand)' : ' (IKEA)'}`, note: () => 'Moving: it stands in front of you, on a 5 cm grid and flush to a wall when near one.',
        items: () => [{label: 'Move it', act: () => start('item', k)}, ...(P.sit ? [{label: 'Sit down', act: () => sit(h, s.items, k, ctx.player())}] : []),
          {label: 'Put it in the boxes', sub: 'Place it again later, or sell it back at the second-hand shop at Ulven', act: () => toBoxes(k)}, {label: 'Close', act: () => {}}]});
    }
    function boxMenu() {
      ctx.menu.show({title: () => `📦 Your boxes · ${address(s.flat)}`, note: () => `${s.items.length} of ${F.MAX} pieces placed. Choose one: it stands in front of you – R1 / L1 turn, ✕ put down.`,
        items: () => [...s.boxes.map((b, k) => ({label: `${nameOf(b[0])}`, sub: b[1] ? 'second-hand' : 'new, from IKEA', act: () => start('box', k)})), {label: 'Close', act: () => {}}]});
    }
    // Buying: look 1 = second-hand (the shop's van brings it, free), 0 = IKEA: from the phone delivered to the door (199 kr, about
    // a minute), at the tills of IKEA Furuset (how 'carry', issue #313) you carry it home yourself: no fee, in the boxes at once.
    function buy(p, look, how = 'deliver') {
      const me = mine();if (!me) {ctx.notice('Buy a flat first: the furniture goes to your own flat (🏠 on the map; online and logged in).', 5);return false;}
      if (s.boxes.length + pending.length >= F.MAX_BOXES) {ctx.notice(`Your boxes are full (${F.MAX_BOXES}) – place some furniture first.`, 4);return false;}
      if (s.flat !== me) s = F.moveFlat(s, me);
      const kr = F.cost(p, look, how);
      if (!ctx.pay(kr)) {sfx('locked');ctx.notice(`Not enough money (${KR(kr)}).`, 3);return false;}
      sfx('register');
      if (look) {s = F.bought(s, p, 1, kr);ctx.notice(`🛋 ${nameOf(p)} · ${KR(kr)}. The shop's van takes it to ${address(me)}: it waits in the boxes by your door.`, 5);}
      else if (how === 'carry') {s = F.bought(s, p, 0, kr);ctx.notice(`🛍️ IKEA Furuset: ${nameOf(p)} · ${KR(kr)}. You carry it home in its flat-pack box: it waits in the boxes by your door (${address(me)}).`, 6);}
      else {s.spent += kr;pending.push({p, look: 0, t: 45});ctx.notice(`🚚 IKEA: your ${low(nameOf(p))} is on its way to ${address(me)} (about a minute) · ${KR(kr)} with delivery.`, 5);}
      persist();return true;
    }
    // IKEA Furuset's tills (game-ikea.js): every piece new at the IKEA price, carried home (no delivery fee); with a piece (its
    // price tag) that piece first.
    function openIkea(one) {
      const note = () => mine() ? `New, at the IKEA price. You carry it home: it waits in the boxes by your door (${address(mine())}). No delivery fee (the phone's order costs ${KR(F.DELIVERY)} more).` : 'The furniture goes to your own flat – buy a flat first (🏠 on the map; online and logged in).';
      const row = p => ({label: `${nameOf(p)}`, sub: `${KR(F.cost(p, 0, 'carry'))} · carry it home`, keep: true, act: () => buy(p, 0, 'carry')});
      if (Number.isInteger(one) && F.PIECES[one]) {
        ctx.menu.show({title: () => `🛋 ${nameOf(one)} · IKEA Furuset · ${KR(ctx.money())}`, note,
          items: () => [{label: `Buy it · ${KR(F.cost(one, 0, 'carry'))}`, sub: 'You carry it home in its flat-pack box', act: () => buy(one, 0, 'carry')}, {label: 'All the furniture (the tills)', act: () => openIkea()}, {label: 'Close', act: () => {}}]});
        return;
      }
      ctx.menu.show({title: () => `🛋 IKEA Furuset · ${KR(ctx.money())}`, note, items: () => [...F.PIECES.map((_, p) => row(p)), {label: 'Close', act: () => {}}]});
    }
    function placePrompt(pl, pc, {a, b}) {
      if (pl.mode !== 'foot' || pc.kind !== 'brukt') return null;
      const cu = pc.lay.counter.customer;if (Math.hypot(a - cu.a, b - cu.b) > 1.3) return null;
      return {text: '□ Buy furniture for your flat · sell pieces back', act: () => openShop(pc)};
    }
    function openShop(pc) {
      // Every piece on any day (OpenRule 'stock', issue #332): the picks of the day come first, the rest of the shop after them.
      const today = F.stock(new Date()), all = window.OpenRule.open('stock') ? [...today, ...F.PIECES.map((_, p) => p).filter(p => !today.includes(p))] : today;
      ctx.menu.show({title: () => `🛋 ${pc.name} · ${KR(ctx.money())}`,
        note: () => mine() ? `Every piece, on any day (today's picks first). The van takes it to ${address(mine())} for free.` : 'The furniture goes to your own flat – buy a flat first (🏠 on the map; online and logged in).',
        items: () => [...all.map(p => ({label: nameOf(p), sub: `${KR(F.price(p, 1))} · new at IKEA ${KR(F.price(p, 0))}${today.includes(p) ? ' · today\u2019s pick' : ''}`, keep: true, act: () => buy(p, 1)})),
          {label: `Sell back a piece from your boxes (${s.boxes.length})`, done: !s.boxes.length, act: () => openSell(pc)}, {label: 'Close', act: () => {}}]});
    }
    function openSell(pc) {
      ctx.menu.show({title: () => `🛋 Sell back · ${pc.name}`, note: () => 'The shop pays half its second-hand price. Pieces in your flat: put them in the boxes first (□ on the piece).',
        items: () => [...s.boxes.map((b, k) => ({label: `${nameOf(b[0])}${b[1] ? ' (second-hand)' : ' (IKEA)'}`, sub: `You get ${KR(F.sellBack({p: b[0], look: b[1]}))}`, keep: true,
          act: () => {const kr = F.sellBack({p: b[0], look: b[1]});s.boxes.splice(k, 1);persist();ctx.earn(kr, `Sold to ${pc.name}`);}})), {label: 'Back', act: () => openShop(pc)}]});
    }
    // The phone's My flat app: your flat, IKEA (delivered), the way to the second-hand shop.
    function phone(ph, back) {
      const shop = () => (ctx.places ? ctx.places() : []).find(p => p.kind === 'brukt');
      const ikea = () => [...F.PIECES.map((P, p) => ({text: `${P.name} · ${KR(F.price(p, 0))}`, sub: `+ ${KR(F.DELIVERY)} delivery to your door`, off: !mine(), keep: true, act: () => buy(p, 0)})), {text: 'Back', act: () => home()}];
      const items = () => {
        const me = mine(), out = [];
        if (me) out.push({text: `🏠 ${address(me)}`, sub: `${s.items.length} piece${s.items.length === 1 ? '' : 's'} placed · ${s.boxes.length} in the boxes by the door${pending.length ? ` · ${pending.length} on the way` : ''} · set the waypoint`, act: () => ctx.waypoint(homes.doorWorld(me))});
        else out.push({text: '🏠 No flat yet', sub: 'Buy a flat first (🏠 on the map; online and logged in) – then furnish it from here', off: true, act: () => {}});
        out.push({text: '🛋️ IKEA: order new furniture', sub: `Delivered to your door in about a minute · ${KR(F.DELIVERY)} delivery`, off: !me, act: () => ph.show(ikea, () => `🛋️ IKEA · ${KR(ctx.money())}`, home)});
        const ik = ctx.ikea ? ctx.ikea() : null;if (ik) out.push({text: `🏬 ${ik.name}, ${ik.address}`, sub: 'Walk in, see it in the room sets, buy at the tills and carry it home: no delivery fee · set the waypoint', act: () => ctx.waypoint({x: ik.x, z: ik.z})});
        const sh = shop();if (sh) out.push({text: `♻️ ${sh.name}`, sub: 'Second-hand: cheaper, new pieces every day, and it buys pieces back · set the waypoint', act: () => ctx.waypoint(sh.counter)});
        out.push({text: 'Close', act: () => {}});return out;
      };
      const home = () => ph.show(items, () => `🛋️ My flat · ${KR(ctx.money())}`, back);
      home();
    }

    // ---------- Every frame ----------
    let netT = 0;
    function tick(dt) {
      const m = rawMine();if (m && homes.byId.has(m) && m !== s.flat) {s = F.moveFlat(s, m);persist();}
      for (let i = pending.length - 1; i >= 0; i--) {
        const o = pending[i];o.t -= dt;if (o.t > 0) continue;pending.splice(i, 1);s.boxes.push([o.p, o.look]);persist();sfx('click');
        ctx.notice(`🚚 IKEA delivered your ${low(nameOf(o.p))}: it is in the boxes by your door (${address(s.flat)}).`, 6);
      }
      if ((netT -= dt) <= 0) {
        netT = .5;const now = performance.now();
        for (const r of ctx.lobby()) {
          const f = r && r.st && r.st.fu;if (!Array.isArray(f) || typeof f[0] !== 'string' || typeof f[1] !== 'string' || !homes.byId.has(f[0]) || !ctx.owned(f[0])) continue;
          const old = remoteL.get(f[0]);if (old && old.text === f[1]) {old.t = now;continue;}
          const P = homes.plans.get(f[0]), items = [];for (const it of F.unpack(f[1].slice(0, F.MAX * 6))) if (!F.fits(P, items, it)) items.push(it);// (only what fits)
          remoteL.set(f[0], {text: f[1], items, t: now});
        }
        for (const [id, L] of remoteL) if (now - L.t > 600000) remoteL.delete(id);
      }
      render();
      if (!place) ghostOff();
    }
    function localState() {
      const me = mine();if (!me || s.flat !== me || !s.items.length) return null;
      const pl = ctx.player(), d = homes.doorWorld(me);if (!d || Math.hypot(pl.x - d.x, pl.z - d.z) > 40) return null;
      return {fu: [me, F.pack(s.items)]};
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.furnish-legend')) return;
      const el = document.createElement('span');el.className = 'furnish-legend';el.innerHTML = '<i class="lg" style="background:#8d5524"></i>🛋 Second-hand furniture (Ulven): furniture for your flat · IKEA Furuset (blue) or IKEA delivery from the phone (My flat)';box.insertBefore(el, box.querySelector('small'));
    }
    const poi = () => {legend();return [];};// (the shop's marker is the places' own)
    return {tick, input, prompt, placePrompt, openIkea, phone, localState, poi, get placing() {return place;},
      debug: {state: () => s, shown, remoteL, pending, buy, start, stop, putDown, persist, give: (p, look = 1) => {s.boxes.push([p, look]);persist();}, set: v => {s = v;persist();}, setMine: id => {testMine = id;}, input}};
  }
  return {create};
});

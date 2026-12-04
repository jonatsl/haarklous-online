/* Clothes shops, barbers and your wardrobe (issue #197): the screens, the preview of your figure, the barber's mirror.
 * The rules and the data are in game-look.js (GameLook, Node-tested); this file is the browser part.
 *
 * GameWardrobe.create({T, lib, scene, root, avatars, audio, store, hooks}) -> api
 *   hooks: pay(kr) -> bool, money(), kr(v), notice(text, s), slot() (your lobby slot), sitTaken(id), player (the player object),
 *          onLook(look) (your look changed: game-main dresses your own figures and the first-person hands), unlock() / lock() (pointer)
 *   api: look (the array you wear), state, open(kind, opts), close(), isOpen, update(dt, input, camera) (player.mode 'look'),
 *        render(renderer) (the preview, after the main render), netState() (while in the barber's chair: where you sit),
 *        placePrompt(player, place, ab) (set as place.prompt on the clothes shops and barbers), homePrompt(player, list),
 *        dress(av, place) (the people working in the places), reload(), debug
 * Screens: 'shop' (a clothes shop: its range, try on at once on the preview, ✕ buys, ○ leaves and puts back what you tried on),
 *   'wardrobe' (at home or from the pause menu: what you own, free; skin tone; the first time also hair style and colour, free),
 *   'barber' (sitting in a barber's chair: the camera looks at you in the mirror; haircut, hair colour, beard, beard colour,
 *   moustache, just a trim; ✕ pays, the barber snips for a moment, then the new look is yours).
 *   'tattoo' and 'nails' (issue #260): the same chair and mirror in the tattoo and nail studios: a tattoo on a forearm, the back
 *   of the hand or the neck (12 designs, 7 inks; laser removal), nail polish in 14 colours. The tattoo chair rolls your sleeves up.
 * Face picture (issue #246, hooks.face = a GameFace): a "Face picture" section in the wardrobe screen (choose a picture, the
 *   camera on a phone, remove it, show other players' pictures); the preview looks at your head while it is open, and the
 *   face frame (GameFace's editor) takes the controls while you move and zoom. The rows can be clicked or tapped (a file
 *   window only opens on a click). hooks.unlock() / hooks.lock() free and catch the mouse pointer for that.
 */
(function (root, factory) {
  root.GameWardrobe = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function create({T, lib, scene, root, avatars, audio, store = localStorage, hooks = {}}) {
    const L = window.GameLook, F = L.F;
    const sfx = (n, g) => {if (audio && audio.sfx) audio.sfx(n, g ? {gain: g} : undefined);};
    const KR = v => hooks.kr ? hooks.kr(v) : `${Math.round(v)} kr`;
    const say = (t, s = 4) => {if (hooks.notice) hooks.notice(t, s);};
    // ---------- What you own and wear (saved; part of the account progress) ----------
    let state = L.newState();
    const read = () => {let t = null;try {t = store.getItem(L.KEY);} catch {}state = L.load(t);};
    const write = () => {try {store.setItem(L.KEY, L.save(state));} catch {}};
    read();
    const changed = () => {write();if (hooks.onLook) hooks.onLook(state.look);};

    // ---------- The screen ----------
    const panel = document.createElement('div');panel.id = 'lookMenu';panel.hidden = true;root.append(panel);
    const frame = document.createElement('div');frame.id = 'lookPreview';frame.hidden = true;root.append(frame);
    const SALON = {barber: 1, tattoo: 1, nails: 1};// the chair-and-mirror screens (issue #260 added the tattoo and nail studios)
    const ui = {faceCat: false, open: false, kind: null, place: null, cats: [], cat: 0, row: 0, col: 0, base: null, preview: null, yaw: 0, spin: true, stick: {x: false, y: false}, snip: 0, chair: null, cut: null};
    const swatch = hex => `<i class="sw" style="background:#${new T.Color(hex).getHexString()}"></i>`;
    const clothHex = (i, slotHex) => i === 0 ? slotHex : L.CLOTH[i][1];
    const slotHex = () => window.GameAvatars.slotColor(hooks.slot ? hooks.slot() : 0);
    const colName = i => L.CLOTH[i][0];

    // Rows: {label, sub, price (kr | 0 free | null), colours [CLOTH indices] | null, owned(c), apply(look, c) -> look, act(c)}
    function shopCats(place) {
      const range = ui.range, out = [];
      for (const slot of L.SLOT_IDS) {
        const S = L.SLOTS[slot], list = range.filter(e => e.slot === slot);if (!list.length) continue;
        const rows = list.map(e => ({label: S.list[e.item].name, price: e.price, colours: e.colours, owned: c => L.owns(state, slot, e.item, c),
          apply: (look, c) => L.withItem(look, slot, e.item, c), act: c => buy(slot, e.item, c, e.price)}));
        if (slot === 'hat' || slot === 'glasses') rows.unshift({label: S.list[0].name, price: 0, colours: null, owned: () => true, apply: look => L.withItem(look, slot, 0, 0), act: () => wearIt(look => L.withItem(look, slot, 0, 0))});
        out.push({label: S.label, rows});
      }
      return out;
    }
    function wardrobeCats() {
      const out = [];
      if (!state.start) {
        out.push({label: 'Hair (free now)', rows: L.HAIR.map((h, i) => ({label: h.name, price: 0, colours: null, owned: () => true, apply: look => set(look, F.hair, i), act: () => wearIt(look => set(look, F.hair, i))}))});
        out.push({label: 'Hair colour (free now)', rows: L.HAIR_COLOURS.map(([n, hex], i) => ({label: `${swatch(hex)} ${cap(n)}`, price: 0, colours: null, owned: () => true, apply: look => set(look, F.hairCol, i), act: () => wearIt(look => set(look, F.hairCol, i))}))});
      }
      out.push({label: 'Skin tone', rows: L.SKINS.map(([n, hex], i) => ({label: `${swatch(hex)} ${cap(n)}`, price: 0, colours: null, owned: () => true, apply: look => set(look, F.skin, i), act: () => wearIt(look => set(look, F.skin, i))}))});
      if (hooks.face) {const fr = hooks.face.rows();out.push({label: 'Face picture', face: true, note: fr.note, rows: fr.rows.map(r => ({label: r.label, dim: r.dim, price: 0, colours: null, owned: () => true, apply: look => look, act: (c, click) => hooks.face.act(r.op, click)}))});}
      for (const slot of L.SLOT_IDS) {
        const S = L.SLOTS[slot], have = new Map();
        for (const k of state.own) {const [s, it, c] = k.split(':');if (s === slot) {if (!have.has(+it)) have.set(+it, []);have.get(+it).push(+c);}}
        const rows = [...have.entries()].sort((a, b) => a[0] - b[0]).map(([it, cs]) => ({label: S.list[it].name, price: 0, colours: cs.sort((a, b) => a - b), owned: () => true,
          apply: (look, c) => L.withItem(look, slot, it, c), act: c => wearIt(look => L.withItem(look, slot, it, c))}));
        if (slot === 'hat' || slot === 'glasses') rows.unshift({label: S.list[0].name, price: 0, colours: null, owned: () => true, apply: look => L.withItem(look, slot, 0, 0), act: () => wearIt(look => L.withItem(look, slot, 0, 0))});
        if (rows.length) out.push({label: S.label, rows});
      }
      return out;
    }
    function barberCats(place) {
      const menu = ui.menu, P = (field, v) => L.barberPrice(menu, field, v, ui.base), row = (field, v, label) => ({label, price: P(field, v), colours: null, owned: () => P(field, v) === 0,
        apply: look => set(look, F[field], v), act: () => cut(field, v)});
      return [
        {label: 'Haircut', rows: L.HAIR.map((h, i) => row('hair', i, h.name))},
        {label: 'Hair colour', rows: L.HAIR_COLOURS.map(([n, hex, nat], i) => row('hairCol', i, `${swatch(hex)} ${cap(n)}${nat ? '' : ' (dyed)'}`))},
        {label: 'Beard', rows: L.BEARDS.map((b, i) => row('beard', i, b.name))},
        {label: 'Moustache', rows: L.MOUSTACHES.map((b, i) => row('tache', i, b.name))},
        {label: 'Beard colour', rows: [row('faceCol', 0, 'The same as the hair'), ...L.HAIR_COLOURS.map(([n, hex], i) => row('faceCol', i + 1, `${swatch(hex)} ${cap(n)}`))]},
        {label: 'Just a trim', rows: [{label: 'Just a trim – the same look, a bit neater', price: menu.prices.trim, colours: null, owned: () => false, apply: look => look, act: () => cut('trim', 0)}]}
      ];
    }
    // Tattoo and nail studios (issue #260). A tattoo row's price follows the ink you have chosen on it (coloured ink costs more).
    function tattooCats() {
      const menu = ui.menu, TV = L.tattooValue, P = (field, v) => L.tattooPrice(menu, field, v, ui.base);
      return L.TATTOO_SLOTS.map(slot => ({label: slot.name, rows: [
        {label: L.tattoo(ui.base[F[slot.field]]) ? 'No tattoo (laser removal)' : 'No tattoo', colours: null, get price() {return P(slot.field, 0);}, owned: () => P(slot.field, 0) === 0,
          apply: look => set(look, F[slot.field], 0), act: () => cut(slot.field, 0)},
        ...L.TATTOOS.slice(1).map((t, k) => {const d = k + 1;return {label: `${t.name} <small>· ${slot.note || slot.name.toLowerCase()}</small>`, colours: L.INKS,
          get price() {const cat = ui.cats[ui.cat], sel = cat && cat.rows[ui.row] === this;return P(slot.field, TV(d, sel ? L.INKS[ui.col] || L.INKS[0] : L.INKS[0]));},
          owned: c => P(slot.field, TV(d, c)) === 0, apply: (look, c) => set(look, F[slot.field], TV(d, c)), act: c => cut(slot.field, TV(d, c))};})]}));
    }
    function nailCats() {
      const menu = ui.menu, P = v => L.nailPrice(menu, v, ui.base);
      return [{label: 'Nail polish', rows: [
        {label: 'Nail polish', colours: L.NAILS, get price() {const cat = ui.cats[ui.cat], sel = cat && cat.rows[ui.row] === this;return P(sel ? L.NAILS[ui.col] : L.NAILS[0]) || menu.prices.polish;}, owned: c => P(c) === 0,
          apply: (look, c) => set(look, F.nails, c), act: c => cut('nails', c)},
        {label: 'No polish (take it off)', colours: null, get price() {return P(0);}, owned: () => P(0) === 0, apply: look => set(look, F.nails, 0), act: () => cut('nails', 0)}]}];
    }
    const catsNow = () => ui.kind === 'shop' ? shopCats(ui.place) : ui.kind === 'barber' ? barberCats(ui.place) : ui.kind === 'tattoo' ? tattooCats() : ui.kind === 'nails' ? nailCats() : wardrobeCats();
    // In the tattoo chair your sleeves are rolled up (a short-sleeved top while you sit), so the forearms show.
    const TEE = L.TOPS.findIndex(t => t.id === 'tee');
    const rolled = look => L.TOPS[look[F.top]] && L.TOPS[look[F.top]].short ? look : set(look, F.top, TEE);
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[ch]);
    const set = (look, i, v) => {const o = [...look];o[i] = v;return o;};

    // ---------- Actions ----------
    function wearIt(fn) {
      const next = fn(ui.base);if (!L.wearable(state, next)) return;
      ui.base = next;state.look = next;changed();sfx('click', .5);render();
    }
    function buy(slot, item, c, price) {
      if (L.owns(state, slot, item, c)) {wearIt(look => L.withItem(look, slot, item, c));say(`You put on the ${L.SLOTS[slot].list[item].name.toLowerCase()} (${colName(c)}).`, 3);return;}
      if (ui.place && !ui.place.open()) {sfx('locked');say(`${ui.place.name} is closed now (${ui.place.hoursText || ''}).`, 4);return;}
      if (!hooks.pay || !hooks.pay(price)) {sfx('locked');say(`Not enough money: the ${L.SLOTS[slot].list[item].name.toLowerCase()} costs ${KR(price)}.`, 4);return;}
      state.own.push(L.key(slot, item, c));ui.base = L.withItem(ui.base, slot, item, c);state.look = ui.base;changed();sfx('register');
      say(`Bought: ${L.SLOTS[slot].list[item].name} (${colName(c)}) for ${KR(price)} – it is yours, and you are wearing it.`, 4);
      if (ui.place) ui.place.say(['Kledde deg godt!', 'Takk for handelen!', 'Den passer perfekt.'][state.own.length % 3]);render();
    }
    // The barber: pay, then the scissors for a moment, then the new look.
    function cut(field, v) {
      if (ui.cut) return;
      const price = ui.kind === 'tattoo' ? L.tattooPrice(ui.menu, field, v, ui.base) : ui.kind === 'nails' ? L.nailPrice(ui.menu, v, ui.base) : field === 'trim' ? ui.menu.prices.trim : L.barberPrice(ui.menu, field, v, ui.base);
      if (!price) {say('That is your look already.', 2);return;}
      if (ui.place && !ui.place.open()) {sfx('locked');say(`${ui.place.name} is closed now (${ui.place.hoursText || ''}).`, 4);return;}
      if (!hooks.pay || !hooks.pay(price)) {sfx('locked');say(`Not enough money: that costs ${KR(price)}.`, 4);return;}
      sfx('register', .6);ui.cut = {field, v, t: 0, dur: ui.kind === 'tattoo' ? (v ? 5.5 : 3.5) : ui.kind === 'nails' ? 3.6 : field === 'hairCol' || field === 'faceCol' ? 3.4 : 2.6, next: field === 'trim' ? ui.base : set(ui.base, F[field], v)};
      if (ui.place) ui.place.say(ui.kind === 'tattoo' ? (v ? 'Sitt stille nå, dette stikker litt.' : 'Laser – det svir litt.') : ui.kind === 'nails' ? (v ? 'Nydelig farge!' : 'Vi tar det av.') : field === 'trim' ? 'Bare litt pynting, da.' : field === 'hairCol' || field === 'faceCol' ? 'Litt farge, ja!' : 'Skal vi se …');render();
    }

    // ---------- The preview figure ----------
    // In a shop, at home and from the pause menu: your figure turning on its own small stage (its own scene, drawn into a
    // frame on the right after the main picture). At the barber: your figure in the chair, the camera in the mirror.
    const pv = {scene: new T.Scene(), cam: new T.PerspectiveCamera(30, 1, .1, 30), av: null, slot: -1};
    pv.scene.background = new T.Color(0x1b2129);
    const hemi = new T.HemisphereLight(0xfff6ea, 0x3a4250, 1.5), key = new T.DirectionalLight(0xffffff, 2.4), rim = new T.DirectionalLight(0x9fc4ff, 1.2);
    key.position.set(2, 4, 3.5);rim.position.set(-3, 2.5, -3);pv.scene.add(hemi, key, rim);
    {const disc = new T.Mesh(new T.CircleGeometry(.75, 40), new T.MeshStandardMaterial({color: 0x39414c, roughness: .8}));disc.rotation.x = -Math.PI / 2;pv.scene.add(disc);
      const ring = new T.Mesh(new T.RingGeometry(.75, .79, 40), new T.MeshBasicMaterial({color: 0xffd166}));ring.rotation.x = -Math.PI / 2;ring.position.y = .002;pv.scene.add(ring);}
    pv.cam.position.set(0, 1.02, 4.4);pv.cam.lookAt(0, .93, 0);
    function previewAvatar() {
      const s = hooks.slot ? hooks.slot() : 0;
      if (!pv.av || pv.slot !== s) {if (pv.av) {pv.scene.remove(pv.av.group);pv.av.dispose();}pv.av = avatars.avatar(s, '');pv.slot = s;pv.scene.add(pv.av.group);}
      return pv.av;
    }
    // Your figure in the main scene (the barber's chair).
    let self = null, selfSlot = -1;
    function selfAvatar() {
      const s = hooks.slot ? hooks.slot() : 0;
      if (!self || selfSlot !== s) {if (self) {scene.remove(self.group);self.dispose();}self = avatars.avatar(s, '');selfSlot = s;self.group.visible = false;scene.add(self.group);}
      return self;
    }

    // ---------- Open / close ----------
    function open(kind, opts = {}) {
      if (ui.open) close();
      ui.open = true;ui.kind = kind;ui.place = opts.place || null;ui.cat = 0;ui.row = 0;ui.col = 0;ui.yaw = 0;ui.spin = true;ui.cut = null;ui.chair = opts.chair || null;
      ui.base = [...state.look];ui.where = opts.where || '';ui.onClose = opts.onClose || null;
      if (kind === 'shop') {ui.profile = L.profileOf(ui.place, placeList());ui.range = L.shopRange(ui.place, ui.profile);}
      if (SALON[kind]) {ui.menu = kind === 'tattoo' ? L.tattooMenu(ui.place) : kind === 'nails' ? L.nailMenu(ui.place) : L.barberMenu(ui.place);seatIn(opts.chair);}
      ui.cats = catsNow();
      panel.hidden = false;frame.hidden = !!SALON[kind];
      if (!SALON[kind]) {const av = previewAvatar();av.group.rotation.y = 0;}
      if (hooks.player) hooks.player.mode = 'look';
      refresh();
      if (kind === 'shop') ui.place.say('Hei! Bare prøv det du vil.', `${ui.place.name} · ${L.PROFILES[ui.profile].name}. What you try on shows at once – ✕ buys it, ○ leaves (what you tried on goes back).`);
      if (kind === 'wardrobe' && !state.start) say('Your look: choose your hair, its colour and your skin tone – free this first time. Later the barbers cut and colour hair.', 7);
    }
    function close() {
      if (!ui.open) return;
      if (ui.kind === 'wardrobe' && !state.start) {state.start = true;write();}
      if (SALON[ui.kind]) standUp();
      if (hooks.face && hooks.face.editing) hooks.face.cancel();
      if (ui.faceCat) {ui.faceCat = false;panel.classList.remove('clicky');if (hooks.lock) hooks.lock();}
      ui.open = false;panel.hidden = true;frame.hidden = true;
      if (hooks.player && hooks.player.mode === 'look') hooks.player.mode = 'foot';
      if (hooks.onLook) hooks.onLook(state.look);// what you tried on goes back: you wear what you own
      ui.place = null;ui.kind = null;
      if (ui.onClose) {const f = ui.onClose;ui.onClose = null;f();}// e.g. the wardrobe's panel slides shut again
    }
    // The barber's chair: you sit, the barber comes to stand behind you, the camera is the mirror.
    function seatIn(ch) {
      const av = selfAvatar(), p = ui.place, F3 = p.F, fd = [Math.sin(ch.c.face), Math.cos(ch.c.face)], d = F3.dir(fd[0], fd[1]);
      ui.chair = ch;ch.yaw = Math.atan2(-d[0], -d[2]);ch.dir = d;
      const [x, y, z] = F3.W3(ch.c.a, ch.c.b, ch.c.h + .05);ch.hip = {x, y, z};
      av.group.position.set(x, y, z);av.group.rotation.set(0, ch.yaw, 0);av.group.visible = true;av.look(state.look);av.pose({stance: 'sit'});if (hooks.face) av.face(hooks.face.ownTexture());
      // The barber behind the chair, facing the mirror.
      p.staffAt(ch.c.a - fd[0] * .62, ch.c.b - fd[1] * .62, Math.atan2(-fd[0], -F3.sb * fd[1]));
      const m = p.mirrors[ch.k] || p.mirrors[0];ch.mirror = m;
    }
    function standUp() {
      if (self) self.group.visible = false;
      if (ui.place) ui.place.staffHome();
      if (ui.near0 != null && ui.cam) {ui.cam.near = ui.near0;ui.cam.updateProjectionMatrix();}ui.near0 = null;// the game's own near plane again
    }
    const placeList = () => hooks.places ? hooks.places() : [];

    // ---------- Drawing the panel ----------
    function refresh() {
      const cat = ui.cats[ui.cat];if (!cat) {ui.preview = ui.base;return;}
      ui.row = Math.max(0, Math.min(ui.row, cat.rows.length - 1));const r = cat.rows[ui.row];
      if (r.colours) ui.col = Math.max(0, Math.min(ui.col, r.colours.length - 1));
      ui.preview = r.apply(ui.base, r.colours ? r.colours[ui.col] : 0);
      if (ui.cut) ui.preview = ui.cut.next;
      if (SALON[ui.kind]) {if (self) self.look(ui.kind === 'tattoo' ? rolled(ui.preview) : ui.preview);} else previewAvatar().look(ui.preview);
      // The face picture's section: the mouse is free to click its lines (a file window opens only on a click).
      const fc = !!cat.face;if (fc !== ui.faceCat) {ui.faceCat = fc;panel.classList.toggle('clicky', fc);if (fc && hooks.unlock) hooks.unlock();else if (!fc && hooks.lock) hooks.lock();}
      render();
    }
    function render() {
      if (!ui.open) return;
      const cat = ui.cats[ui.cat], money = hooks.money ? hooks.money() : 0, sh = slotHex();
      const title = ui.kind === 'shop' ? `👕 ${esc(ui.place.name)} <em>${L.PROFILES[ui.profile].name}</em>` : ui.kind === 'barber' ? `💈 ${esc(ui.place.name)} <em>Barber</em>` : ui.kind === 'tattoo' ? `🖋 ${esc(ui.place.name)} <em>Tattoo studio</em>` : ui.kind === 'nails' ? `💅 ${esc(ui.place.name)} <em>Nail studio</em>` : `🚪 ${esc(ui.where || 'My look')}${ui.where ? ' <em>Wardrobe</em>' : ''}`;
      const tabs = ui.cats.map((c, i) => `<span class="${i === ui.cat ? 'on' : ''}">${c.label}</span>`).join('');
      let rows = '';
      if (cat) {
        const first = Math.max(0, Math.min(ui.row - 4, cat.rows.length - 9));
        cat.rows.slice(first, first + 9).forEach((r, k) => {
          const i = first + k, sel = i === ui.row, c = r.colours ? r.colours[sel ? ui.col : 0] : 0, own = r.owned(c);
          const price = ui.kind === 'wardrobe' ? '' : r.price === 0 ? (SALON[ui.kind] ? '<em>now</em>' : '<em>free</em>') : `<em>${KR(r.price)}</em>`;
          const cols = r.colours ? `<span class="cols">${r.colours.map((ci, j) => `<i class="sw${sel && j === ui.col ? ' on' : ''}${r.owned(ci) && ui.kind === 'shop' ? ' own' : ''}" style="background:#${new T.Color(clothHex(ci, sh)).getHexString()}"></i>`).join('')}</span>` : '';
          const sub = sel && r.colours ? `<small>${cap(colName(c))}${ui.kind === 'shop' && own ? ' · yours already' : ''}</small>` : '';
          rows += `<div class="${sel ? 'sel' : ''}${r.dim ? ' dim' : ''}" data-i="${i}"><span class="row"><span>${r.label}</span>${price}</span>${cols}${sub}</div>`;
        });
        if (cat.note) rows += cat.note;
        if (cat.rows.length > 9) rows += `<small class="more">${ui.row + 1} of ${cat.rows.length}</small>`;
      }
      const r = cat && cat.rows[ui.row], c = r && r.colours ? r.colours[ui.col] : 0;
      const what = !r ? '' : cat.face ? '✕ Do it (or click / tap the line)' : ui.kind === 'shop' ? (r.owned(c) ? '✕ Wear it' : `✕ Buy ${KR(r.price)}`) : SALON[ui.kind] ? (ui.cut ? (ui.kind === 'tattoo' ? '🖋 The artist is at work …' : ui.kind === 'nails' ? '💅 Painting …' : '✂ The barber is at work …') : r.price ? `✕ Do it – ${KR(r.price)}` : 'Your look now') : '✕ Wear it';
      const help = SALON[ui.kind] ? `${what} · ↑↓ choose${r && r.colours ? ' · ←→ colour' : ''} · L1 / R1 section · right stick look · ○ stand up`
        : `${what} · ↑↓ choose${r && r.colours ? ' · ←→ colour' : ''} · L1 / R1 section · right stick turn · ○ ${ui.kind === 'shop' ? 'leave (what you tried on goes back)' : 'done'}`;
      panel.innerHTML = `<b>${title}</b><small>${KR(money)}${ui.kind === 'shop' ? ' · What you try on shows on you at once' : SALON[ui.kind] ? (ui.kind === 'tattoo' ? ' · You see it in the mirror before you pay · forearm tattoos show with short sleeves' : ' · You see the new look in the mirror before you pay') : ' · Free: everything here is yours'}</small>` +
        `<p class="tabs">${tabs}</p>${rows}<small class="help">${help}</small>`;
      frame.innerHTML = ui.kind === 'shop' ? '<span>Mirror</span>' : '<span>You</span>';
    }

    // A click or a tap on a line: choose it and do it (the face picture's lines need this: a file window opens only on a click).
    panel.addEventListener('click', e => {
      const el = e.target.closest && e.target.closest('[data-i]');if (!el || !ui.open || ui.cut) return;const cat = ui.cats[ui.cat];if (!cat) return;
      ui.row = +el.dataset.i;const r = cat.rows[ui.row];if (!r) return;refresh();r.act(r.colours ? r.colours[ui.col] : 0, true);
    });
    if (hooks.face) hooks.face.onRows = () => {if (ui.open && ui.kind === 'wardrobe') {ui.cats = wardrobeCats();refresh();}};
    // ---------- Every frame while open (player.mode 'look') ----------
    const edge = (v, k) => {const on = Math.abs(v) > .55, e = on && !ui.stick[k] ? Math.sign(v) : 0;ui.stick[k] = on;return e;};
    function update(dt, input, camera) {
      if (!ui.open) return;
      ui.cam = camera;const p = input.pressed, cat = ui.cats[ui.cat], faceEd = !!(hooks.face && hooks.face.editing);
      panel.hidden = faceEd;// the face frame (GameFace) stands where the list was, and takes the controls
      if (faceEd) hooks.face.input(input, dt);
      else if (!ui.cut) {
        let dr = edge(input.move.y, 'y'), dc = edge(input.move.x, 'x');
        if (p.has('up')) dr = -1;if (p.has('down')) dr = 1;if (p.has('left')) dc = -1;if (p.has('right')) dc = 1;
        let dcat = (p.has('r1') || p.has('cast') ? 1 : 0) - (p.has('l1') ? 1 : 0);
        if (dcat) {ui.cat = (ui.cat + dcat + ui.cats.length) % ui.cats.length;ui.row = 0;ui.col = 0;sfx('click', .3);refresh();}
        else if (dr && cat) {ui.row = (ui.row + dr + cat.rows.length) % cat.rows.length;ui.col = 0;refresh();}
        else if (dc && cat && cat.rows[ui.row].colours) {const n = cat.rows[ui.row].colours.length;ui.col = (ui.col + dc + n) % n;refresh();}
        if (p.has('cross') && cat) {const r = cat.rows[ui.row];r.act(r.colours ? r.colours[ui.col] : 0);ui.cats = catsNow();refresh();}
        if (p.has('circle')) {close();return;}
      }
      // Turning: the right stick or the mouse; it turns slowly by itself until you do.
      const turn = (input.look.x || 0) * 2.4 * dt + (input.mouse ? input.mouse.dx : 0) * .006;
      if (Math.abs(turn) > 1e-4) ui.spin = false;ui.yaw += turn + (ui.spin ? dt * .5 : 0);
      if (SALON[ui.kind]) barberTick(dt, camera);
      else if (pv.av) {
        // Your face picture's section and frame: the camera close on your head; it turns from side to side by itself to show
        // how the picture wraps round, until you turn it.
        const faceView = faceEd || !!(cat && cat.face);ui.faceT = (ui.faceT || 0) + dt;
        pv.av.group.rotation.y = faceView && ui.spin ? Math.PI + Math.sin(ui.faceT * .9) * 1.1 : faceView ? Math.PI + ui.yaw : ui.yaw;pv.av.pose({stance: 'stand', dt});
        if (hooks.face) pv.av.face(hooks.face.ownTexture());
        const k = 1 - Math.exp(-dt * 6);ui.camK = (ui.camK || 0) + ((faceView ? 1 : 0) - (ui.camK || 0)) * k;const c = ui.camK;
        pv.cam.position.set(0, 1.02 + (1.71 - 1.02) * c, 4.4 + (1.2 - 4.4) * c);pv.cam.lookAt(0, .93 + (1.69 - .93) * c, 0);
      }
    }
    function barberTick(dt, camera) {
      const ch = ui.chair, av = self;if (!ch || !av) return;
      av.pose({stance: 'sit', dt});
      const st = ui.place.staff;
      if (ui.cut) {
        const c = ui.cut;c.t += dt;if (st) st.pose({stance: 'stand', snip: c.t + .01, dt});
        const k = Math.floor(c.t / (ui.kind === 'tattoo' ? 2.2 : .55));if (k !== c.k) {c.k = k;sfx(ui.kind === 'tattoo' ? 'needle' : ui.kind === 'nails' ? 'click' : c.field === 'beard' || c.field === 'tache' ? (k % 2 ? 'snip' : 'clipper') : 'snip', ui.kind === 'nails' ? .3 : .7);}
        if (c.t >= c.dur) {
          ui.base = c.next;state.look = c.next;ui.cut = null;changed();sfx('ding', .5);if (st) st.pose({stance: 'stand'});
          ui.place.say(['Sånn, ja!', 'Kjempefint!', 'Nå ser du skarp ut.'][Math.floor(Math.random() * 3)], ui.kind === 'tattoo' ? (c.v ? 'Done – your new tattoo is yours (others see it too). Keep it out of the sun for a while!' : 'Done – the tattoo is gone.') : ui.kind === 'nails' ? 'Done – let them dry a minute (others see them too).' : 'Done – your new look is yours (others see it too).');
          if (hooks.onSalon) hooks.onSalon(ui.kind, c.field, c.v);
          ui.cats = catsNow();refresh();
        }
      } else if (st) st.pose({stance: 'stand'});
      // The camera where your mirror image's eyes are (behind the mirror, as far as you are in front of it), looking back at
      // you (a little to the side as you move the right stick); the near plane cuts away the mirror and the wall behind it.
      const m = ch.mirror, h = ch.hip, d = ch.dir, side = Math.max(-.5, Math.min(.5, Math.sin(ui.spin ? 0 : ui.yaw) * .5)), rx = -d[2], rz = d[0];
      const dist = Math.max(.3, (m.x - h.x) * d[0] + (m.z - h.z) * d[2]);
      camera.position.set(m.x + d[0] * dist + rx * side, h.y + .82, m.z + d[2] * dist + rz * side);camera.up.set(0, 1, 0);camera.lookAt(h.x, h.y + .62, h.z);
      if (ui.near0 == null) ui.near0 = camera.near;
      const near = dist + .04;if (camera.fov !== 46 || Math.abs(camera.near - near) > .01) {camera.fov = 46;camera.near = near;camera.updateProjectionMatrix();}
    }
    // The preview, drawn into its frame after the main picture.
    function render3(renderer) {
      if (!ui.open || SALON[ui.kind] || !pv.av) return;
      const cv = renderer.domElement, cr = cv.getBoundingClientRect(), fr = frame.getBoundingClientRect();
      const x = fr.left - cr.left, y = cr.bottom - fr.bottom, w = fr.width, h = fr.height;if (w < 10 || h < 10) return;
      const ex = renderer.toneMappingExposure || 1;hemi.intensity = 1.5 / ex;key.intensity = 2.4 / ex;rim.intensity = 1.2 / ex;
      pv.cam.aspect = w / h;pv.cam.updateProjectionMatrix();pv.scene.environment = scene.environment;
      const keep = renderer.autoClear;renderer.autoClear = true;renderer.setScissorTest(true);renderer.setScissor(x, y, w, h);renderer.setViewport(x, y, w, h);
      renderer.render(pv.scene, pv.cam);
      renderer.setScissorTest(false);renderer.setViewport(0, 0, cr.width, cr.height);renderer.autoClear = keep;
    }

    // ---------- Prompts ----------
    // Clothes shops: at a rail or the counter. Barbers: at a free chair.
    function placePrompt(player, place, {a, b}) {
      if (player.mode !== 'foot') return null;
      const lay = place.lay;
      if (place.kind === 'clothes') {
        const cu = lay.counter.customer, atRail = lay.extras.racks.some(r => Math.abs(a - r.a) < .85 && b > r.b0 - .3 && b < r.b1 + .3);
        if (atRail || Math.hypot(a - cu.a, b - cu.b) < 1.2) return {text: `□ Look at the clothes · ${place.name}`, act: () => open('shop', {place})};
        return null;
      }
      if (place.kind === 'barber' || place.kind === 'tattoo' || place.kind === 'nails') {
        let best = -1, bd = .95;lay.extras.chairs.forEach((c, k) => {const d = Math.hypot(a - c.a, b - c.b);if (d < bd) {bd = d;best = k;}});
        if (best >= 0) {
          const id = chairId(place, best);if (hooks.sitTaken && hooks.sitTaken(id)) return {text: 'Someone is in that chair', act: () => {}};
          const what = place.kind === 'tattoo' ? '□ Sit in the tattoo chair · a tattoo on your arm, hand or neck' : place.kind === 'nails' ? '□ Sit at the nail table · nail polish' : `□ Sit in the barber's chair · haircut, colour, beard, moustache`;
          return {text: what, act: () => open(place.kind, {place, chair: {k: best, c: lay.extras.chairs[best], id}})};
        }
        const cu = lay.counter.customer;
        if (Math.hypot(a - cu.a, b - cu.b) < 1.2) return place.kind === 'barber' ? {text: '□ Talk to the barber', act: () => place.say('Hei! Sett deg i en ledig stol.', 'The barber: "Have a seat in a free chair – then we will see what we can do."')}
          : {text: `□ Talk to the ${place.kind === 'tattoo' ? 'tattoo artist' : 'nail artist'}`, act: () => place.say('Hei! Sett deg, så finner vi noe fint.', place.kind === 'tattoo' ? 'The artist: "Have a seat – the designs are on the wall. Arm, hand or neck?"' : 'The nail artist: "Have a seat at the table – which colour today?"')};
      }
      return null;
    }
    const chairId = (place, k) => 20000 + place.i * 64 + 40 + k;
    // At home: the wardrobe or cupboard you stand at (GameBeds.near does the geometry: within reach, on its floor, in front of you).
    function homePrompt(player, list) {
      if (player.mode !== 'foot' || !list.length || !window.GameBeds) return null;
      const w = window.GameBeds.near(list, {x: player.x, z: player.z, feet: player.feet}, {x: -Math.sin(player.yaw), z: -Math.cos(player.yaw)}, .9);
      return w ? {text: `□ Wardrobe · change your clothes`, act: () => open('wardrobe', {where: w.name})} : null;
    }
    // People working in the places get a look of their own; in a clothes shop they wear its clothes.
    function dress(av, place) {
      if (!av || !av.look) return;const seed = L.hash(place.id + ':staff');
      if (place.kind === 'clothes') av.look(L.randomLook(seed, {range: L.shopRange(place, L.profileOf(place, placeList()))}));
      else av.look(L.randomLook(seed));
    }
    function netState() {
      if (!ui.open || !SALON[ui.kind] || !ui.chair || !ui.chair.hip) return null;
      const r = v => Math.round(v * 100) / 100, h = ui.chair.hip;return {sit: ui.chair.id + 1, p: [r(h.x), r(h.y), r(h.z)], y: r(ui.chair.yaw), st: 'sit'};
    }
    function reload() {read();if (hooks.onLook) hooks.onLook(state.look);if (ui.open) {ui.base = [...state.look];refresh();}}
    if (typeof window !== 'undefined') window.addEventListener('haarklous-progress', reload);
    return {open, close, update, render: render3, placePrompt, homePrompt, dress, netState, reload,
      get look() {return state.look;}, get state() {return state;}, get isOpen() {return ui.open;}, get kind() {return ui.kind;}, ui, pv,
      debug: {set(look) {state.look = L.sanitize(state, look);changed();}, give(slot, item, c) {if (!state.own.includes(L.key(slot, item, c))) state.own.push(L.key(slot, item, c));write();}, self: () => self}};
  }
  return {create};
});

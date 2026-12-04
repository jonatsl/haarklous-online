/* Your look (issue #197): hair, beard, moustache, skin tone and clothes; the clothes shops, the barbers and the wardrobe.
 * "Make it possible to go to clothing stores and buy new clothes. And go to barber and change hairstyle. And or beard. And mustache."
 *
 * A look is a short array of small whole numbers (FIELDS), the same in the save, in the player state `st.lk` (others draw it) and
 * in the figure (game-avatars.js `av.look(arr)`):
 *   [version 1, skin, hair style, hair colour, beard, moustache, beard colour (0 = the hair's, k = HAIR_COLOURS[k - 1]),
 *    top, top colour, bottom, bottom colour, shoes, shoe colour, hat, hat colour, glasses, glasses colour]
 * Clothes colours are indices into CLOTH; CLOTH[0] is "your lobby colour" (the jacket colour of your player slot), so the
 * default look is the figure as it was before: short dark hair, a plain top in the lobby colour, dark trousers, black shoes.
 * Lists only ever grow at the end (an index in a saved look or in another player's state must keep its meaning).
 *
 * Pure (Node-tested, tests/look.test.cjs):
 *   decode(arr) -> a valid look (anything broken or missing gives the default, field by field)   DEFAULT, FIELDS, F (field index)
 *   SLOTS {top, bottom, shoes, hat, glasses}: the clothes slots: field, colour field, list    key(slot, item, colour)
 *   newState(), load(text) -> state {v, look, own: [keys], start}, save(state) -> text, owns(state, slot, item, colour),
 *   wearable(state, look) -> bool, sanitize(state, look) -> look (what you do not own goes back to the default), merge(a, b) (account progress)
 *   PROFILES, profileOf(place, places) -> profile id, shopRange(place, profileId) -> [{slot, item, colours, price}], priceOf(range, slot, item)
 *   barberMenu(place) -> {factor, prices {cut, colour, beard, shave, moustache, beardColour, trim}}, barberPrice(menu, field, value, look)
 *   withItem(look, slot, item, colour) -> look, randomLook(seed, opts) (the people working in the shops), tryOn rules: canWear(state, look, trying)
 * Issue #260 (tattoos and nails): five more fields at the end (an older game reads only the first 17 and ignores them):
 *   tatArmL, tatArmR (forearms: show with short sleeves), tatHand (the back of the right hand), tatNeck (the right side of the
 *   neck): 0 = none, else design * 32 + ink (TATTOOS[design], ink = a CLOTH index from INKS); nails: 0 = bare, else a CLOTH index.
 *   tattoo(v) -> {design, ink} | null, tattooValue(design, ink), TATTOO_SLOTS, tattooMenu(place) / tattooPrice(menu, field, value, look),
 *   nailMenu(place) / nailPrice(menu, value, look)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameLook = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-look-v1', VERSION = 1;

  // ---------- Colours ----------
  // [name, colour]; 0 = your lobby colour (the slot's jacket colour), drawn as the avatar's own base colour.
  const CLOTH = [['your lobby colour', null], ['black', 0x1b1c1f], ['charcoal', 0x3a3d42], ['grey', 0x8a8d91], ['white', 0xf2f0eb], ['cream', 0xe6dcc3],
    ['navy', 0x1f2a44], ['denim blue', 0x3f5f8a], ['sky blue', 0x7fb2e0], ['red', 0xc0392b], ['burgundy', 0x6e1f2b], ['orange', 0xe67e22],
    ['mustard', 0xc9a227], ['yellow', 0xf4d03f], ['olive', 0x6b6b2e], ['forest green', 0x24553a], ['mint', 0x9fd8c0], ['teal', 0x15808a],
    ['purple', 0x6c3483], ['pink', 0xe58fb0], ['brown', 0x5b3a24], ['camel', 0xb08a5a], ['khaki', 0xa39a74], ['slate', 0x2b3140], ['lime', 0x9ccc3c], ['lilac', 0xb9a3d6]];
  const HAIR_COLOURS = [['black', 0x15110d, 1], ['dark brown', 0x3b2a1e, 1], ['brown', 0x5e3f24, 1], ['light brown', 0x8a6440, 1], ['dark blonde', 0xa58856, 1],
    ['blonde', 0xd8bd7a, 1], ['platinum', 0xe8e0c8, 1], ['ginger', 0xb5562a, 1], ['auburn', 0x7a2e1c, 1], ['grey', 0x8f8f8f, 1], ['white', 0xe6e6e2, 1],
    ['pink', 0xe86aa6, 0], ['blue', 0x2f6fd6, 0], ['green', 0x2fa864, 0], ['purple', 0x7a3fb5, 0], ['teal', 0x1aa3a3, 0]];
  const SKINS = [['very light', 0xf1d3bc], ['light', 0xd9a988], ['medium', 0xc68a62], ['tan', 0xa86b45], ['brown', 0x7d4a2c], ['dark', 0x4e2e1c]];

  // ---------- What there is ----------
  // Hair: big = hidden under a hat (only the hair below the hat line shows).
  const HAIR = [{id: 'short', name: 'Short'}, {id: 'crew', name: 'Crew cut'}, {id: 'bald', name: 'Bald'}, {id: 'side', name: 'Side part'},
    {id: 'curly', name: 'Curly'}, {id: 'afro', name: 'Afro'}, {id: 'long', name: 'Long and straight'}, {id: 'ponytail', name: 'Ponytail'},
    {id: 'bun', name: 'Bun'}, {id: 'mohawk', name: 'Mohawk'}, {id: 'bob', name: 'Bob'}, {id: 'undercut', name: 'Undercut'}, {id: 'buzz', name: 'Buzz cut'}];
  const BEARDS = [{id: 'none', name: 'No beard (shaved)'}, {id: 'stubble', name: 'Stubble'}, {id: 'goatee', name: 'Goatee'}, {id: 'short', name: 'Short full beard'},
    {id: 'long', name: 'Long full beard'}, {id: 'strap', name: 'Chin strap'}, {id: 'chops', name: 'Mutton chops'}];
  const MOUSTACHES = [{id: 'none', name: 'No moustache'}, {id: 'pencil', name: 'Pencil'}, {id: 'classic', name: 'Classic'}, {id: 'handlebar', name: 'Handlebar'}, {id: 'walrus', name: 'Walrus'}];
  // Tops: shape (how the figure draws it), short sleeves (bare forearms), print (a small canvas pattern), base price in kr.
  const TOPS = [
    {id: 'basic', name: 'Plain jacket', shape: 'plain', price: 399},
    {id: 'tee', name: 'T-shirt', shape: 'tee', short: true, price: 149},
    {id: 'stripes', name: 'Striped T-shirt', shape: 'tee', short: true, print: 'stripes', price: 199},
    {id: 'logo', name: 'T-shirt with a print', shape: 'tee', short: true, print: 'logo', price: 229},
    {id: 'sweater', name: 'Sweater', shape: 'sweater', price: 399},
    {id: 'nordic', name: 'Lusekofte (Nordic sweater)', shape: 'sweater', print: 'nordic', price: 999},
    {id: 'hoodie', name: 'Hoodie', shape: 'hoodie', price: 449},
    {id: 'shirt', name: 'Shirt', shape: 'shirt', price: 349},
    {id: 'flannel', name: 'Flannel shirt', shape: 'shirt', print: 'check', price: 399},
    {id: 'jacket', name: 'Zip jacket', shape: 'jacket', price: 599},
    {id: 'track', name: 'Track jacket', shape: 'jacket', print: 'track', price: 449},
    {id: 'puffer', name: 'Puffer jacket', shape: 'puffer', print: 'ribs', price: 1199},
    {id: 'coat', name: 'Wool coat', shape: 'coat', price: 1799},
    {id: 'bunad', name: 'Festive bunad jacket', shape: 'bunad', print: 'bunad', price: 2490}];
  const BOTTOMS = [{id: 'trousers', name: 'Trousers', price: 399}, {id: 'jeans', name: 'Jeans', print: 'denim', price: 499}, {id: 'chinos', name: 'Chinos', price: 449},
    {id: 'shorts', name: 'Shorts', shorts: true, price: 249}, {id: 'joggers', name: 'Joggers', baggy: true, price: 349}, {id: 'skirt', name: 'Skirt', skirt: true, price: 399}];
  const SHOES = [{id: 'sneakers', name: 'Sneakers', price: 599}, {id: 'boots', name: 'Boots', price: 999}, {id: 'dress', name: 'Dress shoes', price: 899}];
  const HATS = [{id: 'none', name: 'No hat', price: 0}, {id: 'beanie', name: 'Beanie', price: 149}, {id: 'bobble', name: 'Bobble hat', price: 199}, {id: 'cap', name: 'Cap', price: 199},
    {id: 'bucket', name: 'Bucket hat', price: 249}, {id: 'tophat', name: 'Top hat', price: 699}];
  const GLASSES = [{id: 'none', name: 'No glasses', price: 0}, {id: 'glasses', name: 'Glasses', price: 399}, {id: 'round', name: 'Round glasses', price: 449}, {id: 'sun', name: 'Sunglasses', price: 299}];

  // Tattoos (issue #260): simple designs the game draws itself (game-avatars.js TATTOO_ART); detail 1 small and plain .. 3 fine work.
  const TATTOOS = [{id: 'none', name: 'No tattoo'}, {id: 'heart', name: 'Heart', detail: 1}, {id: 'anchor', name: 'Anchor', detail: 2}, {id: 'swallow', name: 'Swallow', detail: 3},
    {id: 'rose', name: 'Rose', detail: 3}, {id: 'star', name: 'Star', detail: 1}, {id: 'compass', name: 'Compass', detail: 3}, {id: 'mountains', name: 'Mountains', detail: 2},
    {id: 'wave', name: 'Wave', detail: 2}, {id: 'moon', name: 'Moon and stars', detail: 2}, {id: 'mor', name: 'Heart with "MOR"', detail: 2}, {id: 'paw', name: 'Paw print', detail: 1},
    {id: 'bolt', name: 'Lightning', detail: 1}];
  const INKS = [1, 6, 9, 15, 18, 17, 11];// black, navy, red, forest green, purple, teal, orange (CLOTH indices)
  const NAILS = [9, 10, 19, 1, 18, 25, 8, 16, 13, 4, 11, 17, 24, 12];// nail polish colours (CLOTH indices)
  const FIELDS = ['v', 'skin', 'hair', 'hairCol', 'beard', 'tache', 'faceCol', 'top', 'topCol', 'bottom', 'bottomCol', 'shoes', 'shoeCol', 'hat', 'hatCol', 'glasses', 'glassCol',
    'tatArmL', 'tatArmR', 'tatHand', 'tatNeck', 'nails'];
  const F = Object.fromEntries(FIELDS.map((f, i) => [f, i]));
  const RANGE = [[VERSION, VERSION], [0, SKINS.length - 1], [0, HAIR.length - 1], [0, HAIR_COLOURS.length - 1], [0, BEARDS.length - 1], [0, MOUSTACHES.length - 1],
    [0, HAIR_COLOURS.length], [0, TOPS.length - 1], [0, CLOTH.length - 1], [0, BOTTOMS.length - 1], [1, CLOTH.length - 1], [0, SHOES.length - 1], [1, CLOTH.length - 1],
    [0, HATS.length - 1], [1, CLOTH.length - 1], [0, GLASSES.length - 1], [1, CLOTH.length - 1],
    [0, TATTOOS.length * 32 - 1], [0, TATTOOS.length * 32 - 1], [0, TATTOOS.length * 32 - 1], [0, TATTOOS.length * 32 - 1], [0, CLOTH.length - 1]];
  const BLACK = 1, SLATE = 23;
  const DEFAULT = Object.freeze([VERSION, 1, 0, 1, 0, 0, 0, 0, 0, 0, SLATE, 0, BLACK, 0, BLACK, 0, BLACK, 0, 0, 0, 0, 0]);
  // The clothes slots: the look's item and colour fields, the list. Item 0 of hat and glasses is "none" (always yours).
  const SLOTS = {top: {field: F.top, col: F.topCol, list: TOPS, label: 'Tops'}, bottom: {field: F.bottom, col: F.bottomCol, list: BOTTOMS, label: 'Trousers and skirts'},
    shoes: {field: F.shoes, col: F.shoeCol, list: SHOES, label: 'Shoes'}, hat: {field: F.hat, col: F.hatCol, list: HATS, label: 'Hats'}, glasses: {field: F.glasses, col: F.glassCol, list: GLASSES, label: 'Glasses'}};
  const SLOT_IDS = Object.keys(SLOTS);

  const int = v => Number.isInteger(v) ? v : NaN;
  function decode(arr) {
    if (!Array.isArray(arr) || arr[0] !== VERSION) return [...DEFAULT];
    return FIELDS.map((f, i) => {const v = int(arr[i]), [a, b] = RANGE[i];return v >= a && v <= b ? v : DEFAULT[i];});
  }
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const key = (slot, item, colour) => `${slot}:${item}:${colour}`;
  const DEFAULT_OWN = SLOT_IDS.filter(s => DEFAULT[SLOTS[s].field] !== 0 || s === 'top' || s === 'bottom' || s === 'shoes').map(s => key(s, DEFAULT[SLOTS[s].field], DEFAULT[SLOTS[s].col]));
  const newState = () => ({v: 1, look: [...DEFAULT], own: [...DEFAULT_OWN], start: false});
  function load(text) {
    let o = null;try {o = typeof text === 'string' ? JSON.parse(text) : text;} catch {o = null;}
    const s = newState();if (!o || typeof o !== 'object') return s;
    s.look = decode(o.look);s.start = !!o.start;
    const own = Array.isArray(o.own) ? o.own.filter(k => typeof k === 'string' && validKey(k)) : [];
    s.own = [...new Set([...DEFAULT_OWN, ...own])];s.look = sanitize(s, s.look);
    return s;
  }
  const save = s => JSON.stringify({v: 1, look: s.look, own: s.own.filter(k => !DEFAULT_OWN.includes(k)), start: !!s.start});
  function validKey(k) {
    const m = /^(top|bottom|shoes|hat|glasses):(\d+):(\d+)$/.exec(k);if (!m) return false;const S = SLOTS[m[1]], it = +m[2], c = +m[3];
    return it < S.list.length && c < CLOTH.length && !(S.field !== F.top && c === 0);
  }
  function owns(state, slot, item, colour) {
    if ((slot === 'hat' || slot === 'glasses') && item === 0) return true;
    return state.own.includes(key(slot, item, colour));
  }
  const wearable = (state, look) => SLOT_IDS.every(s => owns(state, s, look[SLOTS[s].field], look[SLOTS[s].col]));
  function sanitize(state, look) {
    const out = decode(look);
    for (const s of SLOT_IDS) {const S = SLOTS[s];if (!owns(state, s, out[S.field], out[S.col])) {out[S.field] = DEFAULT[S.field];out[S.col] = DEFAULT[S.col];}}
    return out;
  }
  // While trying on in a shop anything goes; outside, only what you own (the rest goes back on the rail).
  const canWear = (state, look, trying = false) => trying || wearable(state, look);
  function withItem(look, slot, item, colour) {const S = SLOTS[slot], out = [...look];out[S.field] = item;out[S.col] = item === 0 && (slot === 'hat' || slot === 'glasses') ? out[S.col] : colour;return out;}
  // Two copies of the save (account progress): every item either owns; the account's look (it is the one you saw last there).
  function merge(a, b) {
    const x = load(a), y = load(b), s = newState();
    s.own = [...new Set([...x.own, ...y.own])];s.look = sanitize(s, x.start || !y.start ? x.look : y.look);s.start = x.start || y.start;
    return save(s);
  }

  // ---------- Shops ----------
  function rng(seed) {let a = seed >>> 0;return () => {a = (a + 0x6D2B79F5) | 0;let t = Math.imul(a ^ (a >>> 15), 1 | a);t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};}
  const hash = s => {let h = 2166136261;for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);return h >>> 0;};
  const C = Object.fromEntries(CLOTH.map(([n], i) => [n, i]));
  const cols = (...names) => names.map(n => C[n]);
  // Each kind of shop: what it sells, which colours, how dear (× the base price).
  const PROFILES = {
    chain: {name: 'Cheap chain', factor: .6, perItem: [3, 5], tops: ['tee', 'stripes', 'logo', 'sweater', 'hoodie', 'shirt'], bottom: ['trousers', 'jeans', 'joggers', 'shorts', 'skirt'], shoes: ['sneakers'], hat: ['beanie', 'cap'], glasses: ['sun'],
      colours: cols('black', 'white', 'grey', 'navy', 'denim blue', 'red', 'forest green', 'pink', 'khaki', 'sky blue')},
    sport: {name: 'Sports and outdoor', factor: 1.05, perItem: [3, 5], tops: ['tee', 'track', 'hoodie', 'puffer', 'jacket'], bottom: ['joggers', 'shorts'], shoes: ['sneakers', 'boots'], hat: ['beanie', 'bobble', 'cap', 'bucket'], glasses: ['sun'],
      colours: cols('black', 'red', 'orange', 'yellow', 'lime', 'teal', 'sky blue', 'navy', 'purple', 'white', 'forest green')},
    second: {name: 'Second hand – odd finds', factor: .45, perItem: [1, 2], pick: [11, 14], tops: TOPS.slice(1).map(t => t.id), bottom: BOTTOMS.map(b => b.id), shoes: SHOES.map(s => s.id), hat: HATS.slice(1).map(h => h.id), glasses: GLASSES.slice(1).map(g => g.id),
      colours: cols('mustard', 'olive', 'brown', 'burgundy', 'camel', 'lilac', 'teal', 'orange', 'cream', 'mint', 'purple', 'khaki')},
    street: {name: 'Streetwear', factor: 1, perItem: [3, 4], tops: ['hoodie', 'logo', 'tee', 'jacket', 'flannel', 'track'], bottom: ['jeans', 'joggers', 'shorts', 'chinos'], shoes: ['sneakers', 'boots'], hat: ['cap', 'bucket', 'beanie'], glasses: ['sun', 'round'],
      colours: cols('black', 'white', 'grey', 'olive', 'khaki', 'purple', 'lime', 'pink', 'navy', 'orange')},
    designer: {name: 'Designer', factor: 2.4, perItem: [2, 4], tops: ['shirt', 'coat', 'sweater', 'nordic', 'jacket', 'bunad'], bottom: ['chinos', 'trousers', 'skirt', 'jeans'], shoes: ['dress', 'boots'], hat: ['tophat', 'bucket'], glasses: ['glasses', 'round', 'sun'],
      colours: cols('black', 'charcoal', 'camel', 'navy', 'cream', 'burgundy', 'white', 'forest green', 'brown')}
  };
  const PROFILE_IDS = Object.keys(PROFILES);
  // A few shops' kind follows their real range; the rest are a seeded choice so every kind is somewhere.
  const KNOWN = [[/helly hansen|sport|outdoor|xxl/i, 'sport'], [/lager 157|cubus|h&m|kappahl|lindex|dressmann/i, 'chain'], [/fretex|uff|bruktbutikk|vintage|second|retro/i, 'second']];
  // The designer shop goes on Karl Johans gate or in Grünerløkka (the first such place by its hash).
  function profiles(places) {
    const clothes = (places || []).filter(p => p.kind === 'clothes').slice().sort((a, b) => hash(a.id) - hash(b.id) || (a.id < b.id ? -1 : 1)), out = {};
    for (const p of clothes) {const k = KNOWN.find(([re]) => re.test(p.name || ''));if (k) out[p.id] = k[1];}
    const posh = clothes.find(p => !out[p.id] && (/karl johan/i.test(p.street || '') || /grünerløkka|grunerlokka/i.test(p.area || '')));if (posh) out[posh.id] = 'designer';
    const order = ['second', 'street', 'chain', 'designer', 'sport'];let k = 0;
    for (const id of order) if (!Object.values(out).includes(id)) {const p = clothes.find(q => !out[q.id]);if (p) out[p.id] = id;}
    for (const p of clothes) if (!out[p.id]) out[p.id] = order[(hash(p.id + ':kind') + k++) % order.length];
    return out;
  }
  const profileOf = (place, places) => profiles(places)[place.id] || PROFILE_IDS[hash(place.id) % PROFILE_IDS.length];
  const nice = kr => Math.max(49, Math.round(kr / 50) * 50 - 1);
  // The shop's range: [{slot, item, colours: [CLOTH indices], price}], the same on every computer (seeded by the place's id).
  function shopRange(place, profileId) {
    const P = PROFILES[profileId] || PROFILES.chain, R = rng(hash(place.id + ':range')), out = [];
    const shuffle = a => {const b = [...a];for (let i = b.length - 1; i > 0; i--) {const j = Math.floor(R() * (i + 1));[b[i], b[j]] = [b[j], b[i]];}return b;};
    let entries = [];
    for (const slot of SLOT_IDS) for (const id of P[slot === 'top' ? 'tops' : slot] || []) {const item = SLOTS[slot].list.findIndex(x => x.id === id);if (item > 0 || (item === 0 && slot !== 'hat' && slot !== 'glasses')) entries.push([slot, item]);}
    if (P.pick) {const n = P.pick[0] + Math.floor(R() * (P.pick[1] - P.pick[0] + 1));entries = shuffle(entries).slice(0, n).sort((a, b) => SLOT_IDS.indexOf(a[0]) - SLOT_IDS.indexOf(b[0]) || a[1] - b[1]);}
    for (const [slot, item] of entries) {
      const it = SLOTS[slot].list[item], n = P.perItem[0] + Math.floor(R() * (P.perItem[1] - P.perItem[0] + 1));
      let colours = it.id === 'bunad' ? [C.red, C.navy, C.black] : shuffle(P.colours).slice(0, n).sort((a, b) => a - b);
      if (slot === 'bottom' && it.id === 'jeans') colours = [...new Set([C['denim blue'], ...colours])].slice(0, n).sort((a, b) => a - b);
      out.push({slot, item, colours, price: nice(it.price * P.factor * (.9 + R() * .25))});
    }
    return out;
  }
  const priceOf = (range, slot, item) => {const r = range.find(e => e.slot === slot && e.item === item);return r ? r.price : null;};

  // ---------- The barber ----------
  // Prices: a dearer barber in Grünerløkka and the city centre; a haircut to bald or a buzz cut is cheap; dyed colours cost more.
  function barberMenu(place) {
    const R = rng(hash(place.id + ':barber')), posh = /grünerløkka|grunerlokka/i.test(place.area || '') || /karl johan/i.test(place.street || ''), f = (posh ? 1.3 : 1) * (.9 + R() * .2);
    const p = v => nice(v * f);
    return {factor: f, prices: {cut: p(399), short: p(249), colour: p(599), dye: p(799), beard: p(249), shave: p(149), moustache: p(199), faceCol: p(299), trim: p(299)}};
  }
  // What a change costs at the barber (0 = no change). field: 'hair' | 'hairCol' | 'beard' | 'tache' | 'faceCol' | 'trim'.
  function barberPrice(menu, field, value, look) {
    const P = menu.prices;
    if (field === 'trim') return P.trim;
    if (look[F[field]] === value) return 0;
    if (field === 'hair') return HAIR[value].id === 'bald' || HAIR[value].id === 'buzz' ? P.short : P.cut;
    if (field === 'hairCol') return HAIR_COLOURS[value][2] ? P.colour : P.dye;
    if (field === 'beard') return value === 0 ? P.shave : P.beard;
    if (field === 'tache') return value === 0 ? P.shave : P.moustache;
    if (field === 'faceCol') return P.faceCol;
    return 0;
  }

  // ---------- Tattoo and nail studios (issue #260) ----------
  const TATTOO_SLOTS = [{field: 'tatArmL', name: 'Left forearm', note: 'shows with short sleeves'}, {field: 'tatArmR', name: 'Right forearm', note: 'shows with short sleeves'},
    {field: 'tatHand', name: 'Back of the hand', note: 'right hand', size: 1.2}, {field: 'tatNeck', name: 'Neck', note: 'right side', size: 1.35}];
  const tattoo = v => {v = int(v);if (!(v > 0)) return null;const design = Math.floor(v / 32), ink = v % 32;return design > 0 && design < TATTOOS.length ? {design, ink: ink > 0 && ink < CLOTH.length ? ink : BLACK} : null;};
  const tattooValue = (design, ink) => design > 0 ? design * 32 + (ink || BLACK) : 0;
  function tattooMenu(place) {
    const R = rng(hash(place.id + ':tattoo')), posh = /grünerløkka|grunerlokka/i.test(place.area || ''), f = (posh ? 1.2 : 1) * (.9 + R() * .2), p = v => nice(v * f);
    return {factor: f, prices: {d1: p(899), d2: p(1299), d3: p(1799), colour: p(250), remove: p(2499)}};
  }
  // What a tattoo costs (0 = it is there already): by its detail, a bit more on the hand and the neck, coloured ink a bit more;
  // value 0 = laser removal.
  function tattooPrice(menu, field, value, look) {
    if (look[F[field]] === value) return 0;
    const P = menu.prices;if (!value) return P.remove;
    const t = tattoo(value);if (!t) return 0;const slot = TATTOO_SLOTS.find(s => s.field === field);
    return nice((P['d' + (TATTOOS[t.design].detail || 1)] + (t.ink !== BLACK ? P.colour : 0)) * ((slot && slot.size) || 1));
  }
  function nailMenu(place) {const R = rng(hash(place.id + ':nails')), f = .9 + R() * .25;return {factor: f, prices: {polish: nice(399 * f), remove: nice(149 * f)}};}
  const nailPrice = (menu, value, look) => look[F.nails] === value ? 0 : value ? menu.prices.polish : menu.prices.remove;

  // ---------- People in the shops: a look of their own (seeded) ----------
  function randomLook(seed, {range = null, topColour = 0} = {}) {
    const R = rng(seed >>> 0), pick = n => Math.floor(R() * n), L = [...DEFAULT];
    L[F.skin] = pick(SKINS.length);L[F.hair] = pick(HAIR.length);L[F.hairCol] = R() < .85 ? pick(11) : 11 + pick(5);
    if (R() < .4) L[F.beard] = 1 + pick(BEARDS.length - 1);if (R() < .3) L[F.tache] = 1 + pick(MOUSTACHES.length - 1);
    if (R() < .25) L[F.glasses] = 1 + pick(GLASSES.length - 1);
    if (range && range.length) for (const slot of ['top', 'bottom', 'shoes', 'hat']) {
      const opts = range.filter(e => e.slot === slot);if (!opts.length || (slot === 'hat' && R() < .6)) continue;const e = opts[pick(opts.length)];
      L[SLOTS[slot].field] = e.item;L[SLOTS[slot].col] = e.colours[pick(e.colours.length)];
    } else L[F.top] = [0, 1, 4, 6, 7][pick(5)];
    if (!range) L[F.topCol] = topColour;
    // (issue #260: drawn last, so every look made before stays the same) a tattoo or painted nails now and then
    if (R() < .25) L[F.tatArmR] = tattooValue(1 + pick(TATTOOS.length - 1), INKS[pick(3)]);
    if (R() < .08) L[F.tatNeck] = tattooValue(1 + pick(TATTOOS.length - 1), INKS[0]);
    if (R() < .2) L[F.nails] = NAILS[pick(NAILS.length)];
    return L;
  }
  return {KEY, VERSION, CLOTH, HAIR_COLOURS, SKINS, HAIR, BEARDS, MOUSTACHES, TOPS, BOTTOMS, SHOES, HATS, GLASSES, FIELDS, F, RANGE, DEFAULT, DEFAULT_OWN, SLOTS, SLOT_IDS,
    decode, same, key, newState, load, save, owns, wearable, sanitize, canWear, withItem, merge, validKey,
    PROFILES, PROFILE_IDS, profiles, profileOf, shopRange, priceOf, barberMenu, barberPrice, randomLook, hash, rng,
    TATTOOS, INKS, NAILS, TATTOO_SLOTS, tattoo, tattooValue, tattooMenu, tattooPrice, nailMenu, nailPrice};
});

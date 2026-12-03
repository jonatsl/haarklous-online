/* Shops, cafés, pubs and public buildings you can walk into, at their real places (issue #200, 3 Dec 2026: "Make it possible
 * to walk inside many more stores and buildings, and for stores and public stuff you implement, they should be at their actual
 * location"). The list is places-data.js (tools/make-places.cjs, from OpenStreetMap): each place is a room cut into the ground
 * floor of its real building, behind a piece of the wall that faces the street (the notch, as Joker, Kiwi and the climbing
 * gyms), and the three churches get their nave.
 *
 * Pure part (Node-tested in tests/places.test.cjs):
 *   KINDS                      what each kind of place is: sign colours, room size, what is inside, the counter's menu
 *   decode(PLACES)             -> [{id, osm, kind, sub, name, patch, bkey, edge, t, depth, doorA, hours, street, ...}]
 *   hours(text) / openAt(week, date) / hoursText(week)   OpenStreetMap opening_hours -> a week table, open or not, a plate
 *   monopolet(week, date)      Vinmonopolet's rule (alkoholloven § 3-7: weekdays to 18, Saturdays to 16, never Sundays)
 *   prepare(districts, D, P)   before Surroundings.create: cut every room into its building (the building outlines change)
 *   layout(kind, W, D, aDoor, sub, seed) -> the room's inside in its frame (a along the front, b into the room, y up)
 *   plan(prep, {toWorld, height}) -> floor height, walk floors and solids in the world, the counter, seats, people, hooks
 * Browser part: create({T, lib, world, avatars, audio, hooks, preps}) -> a module like the others in game-main's grl list.
 *
 * Local map frame: x east, s south (metres from Haarklous plass 17A). A room's frame: origin o on the street wall, u along
 * it, v = u's left normal = into the building (as the gyms' and the police's rooms).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GamePlaces = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- Kinds ----------
  // W / D: wanted room width along the street wall and depth (the tool takes what fits). glyph / colour: the map.
  // menu: what the counter sells (price in kroner; eat = seconds less drunk; drunk = seconds more (alcohol); group = the
  // alcohol act's group; bag = goes into your bag as that product; line = a notice). front: glass | wood | stone.
  const M = (id, name, price, o = {}) => ({id, name, price, ...o});
  const KINDS = {
    grocery: {label: 'Grocery', glyph: '🛒', colour: '#2e9a3f', W: 11, D: 10, front: 'glass', staff: 'Kasserer', shop: true},
    kiosk: {label: 'Kiosk', glyph: '🌭', colour: '#e8711a', W: 7, D: 7, front: 'glass', staff: 'Ekspeditør',
      menu: [M('polse', 'Pølse i brød', 39, {eat: 15, line: 'A hot dog with mustard and fried onions.'}), M('lompe', 'Pølse i lompe', 35, {eat: 15}), M('kaffe', 'Kaffe 0,4 l', 32, {eat: 10, coffee: true}),
        M('bolle', 'Skolebolle', 29, {eat: 10}), M('sjoko', 'Sjokolade', 25, {eat: 5}), M('is', 'Is i beger', 39, {eat: 5, line: 'Cold, sweet and too fast.'}), M('brus', 'Brus 0,5 l', 34, {eat: 5, pant: true})]},
    bakery: {label: 'Bakery', glyph: '🥐', colour: '#b5763a', W: 7, D: 8, front: 'glass', staff: 'Baker',
      menu: [M('kanel', 'Kanelbolle', 42, {eat: 15, line: 'Warm cinnamon bun. Very good.'}), M('skole', 'Skolebolle', 39, {eat: 15}), M('croissant', 'Croissant', 36, {eat: 12}), M('brod', 'Grovbrød', 59, {bag: 'brod'}), M('kaffe', 'Kaffe', 38, {eat: 10, coffee: true})]},
    cafe: {label: 'Café', glyph: '☕', colour: '#7b4a2e', W: 8, D: 9, front: 'glass', staff: 'Barista',
      menu: [M('latte', 'Caffè latte', 54, {eat: 10, coffee: true}), M('cappuccino', 'Cappuccino', 52, {eat: 10, coffee: true}), M('filter', 'Filterkaffe', 39, {eat: 10, coffee: true}), M('te', 'Te', 42, {eat: 5}),
        M('kanel', 'Kanelbolle', 45, {eat: 15}), M('sandwich', 'Sandwich', 89, {eat: 25, line: 'A sandwich with cheese and ham. Now you are full.'})]},
    fastfood: {label: 'Fast food', glyph: '🍔', colour: '#d32f2f', W: 8, D: 9, front: 'glass', staff: 'Kokk',
      menu: [M('burger', 'Burger og pommes', 129, {eat: 35, line: 'A burger and chips. You are full and happy.'}), M('kebab', 'Kebab i pita', 119, {eat: 35, line: 'Kebab with garlic dressing. Messy and good.'}), M('pizza', 'Pizzastykke', 59, {eat: 20}),
        M('pommes', 'Pommes frites', 49, {eat: 15}), M('brus', 'Brus 0,5 l', 39, {eat: 5, pant: true})]},
    pub: {label: 'Pub', glyph: '🍺', colour: '#8d6e3f', W: 10, D: 11, front: 'wood', staff: 'Bartender', bar: true,
      menu: [M('pils', 'Pils 0,5 l', 109, {group: 1, drunk: 30}), M('ipa', 'IPA 0,4 l', 119, {group: 1, drunk: 30}), M('cider', 'Cider 0,33 l', 99, {group: 1, drunk: 30}), M('vin', 'Glass of wine 15 cl', 135, {group: 2, drunk: 30}),
        M('akevitt', 'Akevitt 4 cl', 129, {group: 3, drunk: 30}), M('brus', 'Brus 0,33 l', 49, {eat: 10}), M('notter', 'Peanøtter', 39, {eat: 10})]},
    monopolet: {label: 'Vinmonopolet', glyph: '🍷', colour: '#7a1f3d', W: 11, D: 10, front: 'glass', staff: 'Vinmonopolet', monopolet: true,
      menu: [M('rodvin', 'Rødvin 0,75 l', 179, {bag: 'rodvin'}), M('hvitvin', 'Hvitvin 0,75 l', 169, {bag: 'hvitvin'}), M('musserende', 'Musserende 0,75 l', 199, {bag: 'musserende'}), M('akevittfl', 'Akevitt 0,7 l', 449, {bag: 'akevittfl'}), M('alkfri', 'Alkoholfri vin', 99, {bag: 'alkfri', free: true})]},
    pharmacy: {label: 'Pharmacy', glyph: '💊', colour: '#00843d', W: 8, D: 9, front: 'glass', staff: 'Farmasøyt',
      menu: [M('paracet', 'Paracet 20 stk', 39, {eat: 30, line: 'A glass of water and two pills. Your head feels clearer.'}), M('plaster', 'Plaster', 45, {line: 'Plasters. For the next time you fall off a climbing wall.'}), M('halstab', 'Halstabletter', 49, {eat: 5}), M('solkrem', 'Solkrem', 129, {line: 'Sun cream. Optimistic, in Oslo.'})]},
    books: {label: 'Book shop', glyph: '📚', colour: '#1f4f8f', W: 9, D: 10, front: 'glass', staff: 'Bokhandler',
      menu: [M('roman', 'Roman (pocket)', 179, {bag: 'roman'}), M('krim', 'Krimbok', 199, {bag: 'krim'}), M('kart', 'Oslo-kart', 129, {bag: 'kart'}), M('tegneserie', 'Tegneserie', 149, {bag: 'tegneserie'})]},
    sports: {label: 'Sports shop', glyph: '⚽', colour: '#0d47a1', W: 11, D: 11, front: 'glass', staff: 'Selger',
      menu: [M('fotball', 'Fotball', 299, {bag: 'fotball'}), M('lue', 'Lue', 199, {bag: 'lue'}), M('sokker', 'Ullsokker', 149, {bag: 'sokker'}), M('flaske', 'Drikkeflaske', 99, {bag: 'flaske'})]},
    flowers: {label: 'Flower shop', glyph: '💐', colour: '#c2185b', W: 7, D: 7, front: 'glass', staff: 'Florist',
      menu: [M('roser', 'Bukett roser', 299, {bag: 'roser'}), M('tulipaner', 'Tulipaner', 149, {bag: 'tulipaner'}), M('potteplante', 'Potteplante', 199, {bag: 'potteplante'})]},
    hardware: {label: 'Hardware shop', glyph: '🔨', colour: '#e65100', W: 11, D: 11, front: 'glass', staff: 'Selger',
      menu: [M('hammer', 'Hammer', 249, {bag: 'hammer'}), M('skruer', 'Skruer', 59, {bag: 'skruer'}), M('maling', 'Maling 3 l', 399, {bag: 'maling'}), M('lyspare', 'Lyspære', 49, {bag: 'lyspare'})]},
    records: {label: 'Record shop', glyph: '💿', colour: '#311b92', W: 8, D: 9, front: 'glass', staff: 'Platebutikk',
      menu: [M('lp', 'LP (brukt)', 199, {bag: 'lp'}), M('lpny', 'LP (ny)', 349, {bag: 'lpny'}), M('singel', 'Singel 7"', 99, {bag: 'singel'})]},
    clothes: {label: 'Clothes', glyph: '👕', colour: '#6a1b9a', W: 10, D: 10, front: 'glass', staff: 'Butikkmedarbeider', hook: true},
    barber: {label: 'Barber', glyph: '💈', colour: '#37474f', W: 7, D: 8, front: 'glass', staff: 'Frisør', hook: true},
    cinema: {label: 'Cinema', glyph: '🎬', colour: '#b71c1c', W: 12, D: 11, front: 'glass', staff: 'Kino',
      menu: [M('popcorn', 'Popcorn (stor)', 89, {eat: 15, line: 'Salty, buttery popcorn. The film starts in an hour.'}), M('brus', 'Brus 0,5 l', 49, {eat: 5}), M('billett', 'Billett', 165, {line: 'A ticket for tonight. The salon opens when the film starts.'})]},
    swim: {label: 'Swimming hall', glyph: '🏊', colour: '#0277bd', W: 13, D: 11, front: 'glass', staff: 'Resepsjonen',
      menu: [M('voksen', 'Bading voksen', 120, {line: 'Wristband on. The pool hall is closed for the evening clean today, but the showers are warm.'}), M('svomme', 'Svømmebriller', 149, {bag: 'briller'}), M('vaffel', 'Vaffel', 35, {eat: 10})]},
    library: {label: 'Library', glyph: '📖', colour: '#004d40', W: 12, D: 12, front: 'glass', staff: 'Bibliotekar',
      menu: [M('lane', 'Borrow a book', 0, {line: 'You borrow a book for three weeks. Free, as libraries are.'}), M('kaffe', 'Kaffe fra automaten', 10, {eat: 10})]},
    post: {label: 'Post office', glyph: '📦', colour: '#c62828', W: 9, D: 9, front: 'glass', staff: 'Posten', post: true,
      menu: [M('pakke', 'Pick up a parcel', 0, {parcel: true}), M('frimerke', 'Frimerker', 34, {line: 'Stamps for a postcard to someone you like.'}), M('konvolutt', 'Konvolutt', 15, {line: 'An envelope.'})]},
    bank: {label: 'Bank', glyph: '🏦', colour: '#1565c0', W: 10, D: 10, front: 'stone', staff: 'Banken', atm: true,
      menu: [M('saldo', 'Show my balance', 0, {atm: true}), M('rad', 'Talk to an adviser', 0, {line: 'The adviser says: save a little each month, and do not buy a helicopter.'})]},
    church: {label: 'Church', glyph: '⛪', colour: '#6d4c41', front: 'wood', staff: 'Kirketjener', church: true,
      menu: [M('lys', 'Light a candle', 10, {candle: true, line: 'You light a candle and stand quietly for a moment.'})]}
  };
  const KIND_IDS = Object.keys(KINDS);
  // Bag products (GameShops' PRODUCTS shape; game-main's useItem knows the uses).
  const PRODUCTS = [
    {id: 'rodvin', name: 'Rødvin 0,75 l', price: 179, color: 0x6b1424, use: 'wine'}, {id: 'hvitvin', name: 'Hvitvin 0,75 l', price: 169, color: 0xe9e2a8, use: 'wine'},
    {id: 'musserende', name: 'Musserende 0,75 l', price: 199, color: 0xd9c77a, use: 'wine'}, {id: 'akevittfl', name: 'Akevitt 0,7 l', price: 449, color: 0xc9a23a, use: 'wine'},
    {id: 'alkfri', name: 'Alkoholfri vin', price: 99, color: 0x8a2a3a, use: 'soda'},
    {id: 'roman', name: 'Roman (pocket)', price: 179, color: 0x2a6fb0, use: 'read', line: '"It was a dark and stormy night in Grünerløkka…" You read a chapter.'},
    {id: 'krim', name: 'Krimbok', price: 199, color: 0x111111, use: 'read', line: 'You read a chapter. The butler did not do it. Probably.'},
    {id: 'kart', name: 'Oslo-kart', price: 129, color: 0xf2c200, use: 'read', line: 'You unfold the map. It is the same city you are standing in.'},
    {id: 'tegneserie', name: 'Tegneserie', price: 149, color: 0xd84315, use: 'read', line: 'You read a comic. Ha!'},
    {id: 'fotball', name: 'Fotball', price: 299, color: 0xf4f4f4, use: 'keep'}, {id: 'lue', name: 'Lue', price: 199, color: 0xb71c1c, use: 'keep'},
    {id: 'sokker', name: 'Ullsokker', price: 149, color: 0x8d6e63, use: 'keep'}, {id: 'flaske', name: 'Drikkeflaske', price: 99, color: 0x1565c0, use: 'keep'},
    {id: 'roser', name: 'Bukett roser', price: 299, color: 0xc62828, use: 'keep'}, {id: 'tulipaner', name: 'Tulipaner', price: 149, color: 0xf06292, use: 'keep'},
    {id: 'potteplante', name: 'Potteplante', price: 199, color: 0x2e7d32, use: 'keep'}, {id: 'hammer', name: 'Hammer', price: 249, color: 0x5d4037, use: 'keep'},
    {id: 'skruer', name: 'Skruer', price: 59, color: 0x9e9e9e, use: 'keep'}, {id: 'maling', name: 'Maling 3 l', price: 399, color: 0x1976d2, use: 'keep'},
    {id: 'lyspare', name: 'Lyspære', price: 49, color: 0xfff59d, use: 'keep'}, {id: 'lp', name: 'LP (brukt)', price: 199, color: 0x212121, use: 'keep'},
    {id: 'lpny', name: 'LP (ny)', price: 349, color: 0x212121, use: 'keep'}, {id: 'singel', name: 'Singel 7"', price: 99, color: 0x212121, use: 'keep'},
    {id: 'briller', name: 'Svømmebriller', price: 149, color: 0x00838f, use: 'keep'}, {id: 'pakke', name: 'A parcel', price: 0, color: 0xa1887f, use: 'parcel'}
  ];
  const PARCEL = ['a rubber duck', 'a pair of woolly socks from your aunt', 'a phone case that does not fit your phone', 'a jar of brown cheese', 'a postcard from Bergen', 'a book about trams'];

  // ---------- Opening hours (OpenStreetMap opening_hours, the common forms) ----------
  const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];// Date.getDay() order
  const NO = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
  // -> week[0..6] = [[open, close], …] in hours (close > 24 runs past midnight), or null when not given.
  function hours(text) {
    if (!text || typeof text !== 'string') return null;
    const t = text.trim();
    if (/^24\/7/.test(t)) return DAYS.map(() => [[0, 24]]);
    const week = DAYS.map(() => []);let any = false;
    const day = '(?:Mo|Tu|We|Th|Fr|Sa|Su)', spec = `${day}(?:-${day})?(?:,${day}(?:-${day})?)*`;
    const re = new RegExp(`(${spec})\\s+((?:\\d{1,2}:\\d{2}-\\d{1,2}:\\d{2}\\+?)(?:,\\s*\\d{1,2}:\\d{2}-\\d{1,2}:\\d{2}\\+?)*|off|closed)`, 'g');
    let m;
    while ((m = re.exec(t))) {
      const days = new Set();
      for (const part of m[1].split(',')) {
        const [a, b] = part.split('-').map(d => DAYS.indexOf(d));
        if (b === undefined) days.add(a);else for (let k = a, n = 0; n < 7; k = (k + 1) % 7, n++) {days.add(k);if (k === b) break;}
      }
      const spans = /off|closed/.test(m[2]) ? [] : m[2].split(',').map(s => {const [o, c] = s.trim().replace('+', '').split('-').map(v => {const [h, mi] = v.split(':').map(Number);return h + mi / 60;});return [o, c <= o ? c + 24 : (c === 23 + 59 / 60 ? 24 : c)];});
      for (const d of days) week[d] = spans;// a later rule for the same day wins (as in OSM)
      any = true;
    }
    return any ? week : null;
  }
  function openAt(week, d) {
    if (!week) return true;
    const day = d.getDay(), h = d.getHours() + d.getMinutes() / 60;
    if (week[day].some(([o, c]) => h >= o && h < c)) return true;
    return week[(day + 6) % 7].some(([, c]) => c > 24 && h < c - 24);// yesterday's hours past midnight
  }
  const hh = v => {const h = Math.floor(v % 24), m = Math.round((v - Math.floor(v)) * 60);return m ? `${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')}` : String(h).padStart(2, '0');};
  // A plate: "man–fre 07–23 · lør 08–23 · søn stengt" (runs of days with the same hours).
  function hoursText(week) {
    if (!week) return '';
    if (week.every(w => w.length === 1 && w[0][0] === 0 && w[0][1] >= 24)) return 'Døgnåpent';
    const order = [1, 2, 3, 4, 5, 6, 0], key = d => week[d].map(([o, c]) => `${hh(o)}–${hh(c)}`).join(', ') || 'stengt', out = [];
    for (let i = 0; i < 7;) {let j = i;while (j + 1 < 7 && key(order[j + 1]) === key(order[i])) j++;out.push(`${NO[order[i]]}${j > i ? '–' + NO[order[j]] : ''} ${key(order[i])}`);i = j + 1;}
    return out.join(' · ');
  }
  // Vinmonopolet (alkoholloven § 3-7 and its own hours): weekdays 08.30–18, Saturdays 08.30–16 (a day before a holiday too),
  // never on Sundays; and only while the shop itself is open.
  function monopolet(week, d) {
    const day = d.getDay(), h = d.getHours() + d.getMinutes() / 60;
    if (day === 0) return {ok: false, why: 'sunday'};
    if (h < 8.5 || h >= (day === 6 ? 16 : 18)) return {ok: false, why: 'law'};
    if (!openAt(week, d)) return {ok: false, why: 'closed'};
    return {ok: true};
  }
  // Pubs (alkoholloven § 4-4 with Oslo's times, § 8-11): beer and wine from 06, spirits from 13, nothing 03–06; the pub's own hours;
  // nobody obviously drunk (60 drunk seconds, as Oslo Camping's bar).
  const DRUNK_LIMIT = 60;
  function serving(week, d, item, drunk = 0) {
    if (!openAt(week, d)) return {ok: false, why: 'closed'};
    if (!item.group) return {ok: true};
    const h = d.getHours() + d.getMinutes() / 60, from = item.group === 3 ? 13 : 6;
    if (h >= 3 && h < from) return {ok: false, why: 'hours'};
    if (drunk >= DRUNK_LIMIT) return {ok: false, why: 'drunk'};
    return {ok: true};
  }

  // ---------- The list ----------
  // PLACES.list rows: [id, osm, kind, sub, name, patch ('' = the old square), building ('w…' id or the old square's index),
  //   edge [x0, s0, x1, s1], t0, t1, depth, doorA (metres along the edge from its t0 point), hours, street, area]
  // PLACES.churches rows: [id, osm, name, patch, landmark id, frame {c, u}, room [a0, a1, b0, b1], door side, door along, street]
  function decode(P) {
    if (!P) return [];
    const out = (P.list || []).map(r => ({id: r[0], osm: r[1], kind: r[2], sub: r[3] || '', name: r[4], patch: r[5] || null, bkey: r[6],
      edge: [[r[7][0], r[7][1]], [r[7][2], r[7][3]]], t: [r[8], r[9]], depth: r[10], doorA: r[11], hoursRaw: r[12] || '', street: r[13] || '', area: r[14] || ''}));
    for (const r of P.churches || []) out.push({id: r[0], osm: r[1], kind: 'church', sub: '', name: r[2], patch: r[3], landmark: r[4], frame: r[5], room: r[6], side: r[7], doorA: r[8], street: r[9] || '', area: r[10] || '', hoursRaw: r[11] || ''});
    for (const p of out) {p.week = hours(p.hoursRaw) || hours(DEFAULT_HOURS[p.kind] || '');p.hoursText = hoursText(p.week);}
    return out;
  }
  const DEFAULT_HOURS = {grocery: 'Mo-Sa 07:00-23:00', kiosk: 'Mo-Su 07:00-23:00', bakery: 'Mo-Fr 07:00-18:00; Sa 08:00-17:00; Su 09:00-16:00', cafe: 'Mo-Fr 08:00-19:00; Sa-Su 10:00-18:00',
    fastfood: 'Mo-Su 11:00-23:00', pub: 'Mo-Th 15:00-01:00; Fr-Sa 13:00-03:00; Su 15:00-24:00', monopolet: 'Mo-Fr 10:00-18:00; Sa 10:00-16:00; Su closed', pharmacy: 'Mo-Fr 09:00-19:00; Sa 10:00-16:00',
    books: 'Mo-Fr 10:00-19:00; Sa 10:00-17:00', sports: 'Mo-Fr 10:00-19:00; Sa 10:00-17:00', flowers: 'Mo-Fr 09:00-18:00; Sa 10:00-16:00', hardware: 'Mo-Fr 09:00-19:00; Sa 10:00-16:00',
    records: 'Mo-Fr 11:00-18:00; Sa 11:00-16:00', clothes: 'Mo-Fr 10:00-19:00; Sa 10:00-18:00', barber: 'Mo-Fr 09:00-18:00; Sa 10:00-15:00', cinema: 'Mo-Su 12:00-23:00',
    swim: 'Mo-Fr 07:00-19:30; Sa-Su 10:00-16:30', library: 'Mo-Th 10:00-19:00; Fr 11:00-16:00; Sa 10:00-16:00', post: 'Mo-Sa 07:00-23:00', bank: 'Mo-Fr 09:00-15:30', church: 'Mo-Su 10:00-16:00'};

  // ---------- Cutting the rooms (before Surroundings.create) ----------
  const insidePoly = (p, ring) => {let r = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};
  function edgeOf(ring, a, b, tol = 1.5) {
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol, n = ring.length;
    for (let i = 0; i < n; i++) {const p = ring[i], q = ring[(i + 1) % n];if (near(p, a) && near(q, b)) return {edge: i, flip: false};if (near(p, b) && near(q, a)) return {edge: i, flip: true};}
    return null;
  }
  // The notch (GameShops.notchFor's rule, copied so this file runs alone in Node): a W × depth rectangle behind part of one wall.
  function notchFor(ring, edge, t0, t1, depthWanted) {
    const a = ring[edge], b = ring[(edge + 1) % ring.length], dx = b[0] - a[0], ds = b[1] - a[1], L = Math.hypot(dx, ds), u = [dx / L, ds / L];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];let n = [-u[1], u[0]];if (!insidePoly([mid[0] + n[0] * .5, mid[1] + n[1] * .5], ring)) n = [-n[0], -n[1]];
    const P0 = [a[0] + dx * t0, a[1] + ds * t0], P1 = [a[0] + dx * t1, a[1] + ds * t1], W = L * (t1 - t0);
    const at = (fu, fv, d) => [P0[0] + u[0] * W * fu + n[0] * d * fv, P0[1] + u[1] * W * fu + n[1] * d * fv];
    const fits = d => {
      for (let i = 0; i <= 12; i++) for (let j = 1; j <= 10; j++) if (!insidePoly(at(.02 + .96 * i / 12, j / 10 * (1 - .3 / d), d), ring)) return false;
      for (const v of ring) {if (v === a || v === b) continue;const pu = (v[0] - P0[0]) * u[0] + (v[1] - P0[1]) * u[1], pv = (v[0] - P0[0]) * n[0] + (v[1] - P0[1]) * n[1];if (pu > -.3 && pu < W + .3 && pv > -.01 && pv < d + .3) return false;}
      return true;
    };
    let depth = depthWanted;while (depth > 4.5 && !fits(depth)) depth -= .5;
    const Q0 = at(0, 1, depth), Q1 = at(1, 1, depth);
    return {ring: [...ring.slice(0, edge + 1), P0, Q0, Q1, P1, ...ring.slice(edge + 1)], P0, P1, u, n, W, depth, ok: fits(depth)};
  }
  // One place's room in a ring: -> {ring (with the notch), frame {o, u, W, D, aDoor, P0, P1}} or null.
  function cut(ring, p) {
    const e = edgeOf(ring, p.edge[0], p.edge[1]);if (!e) return null;
    const [t0, t1] = e.flip ? [1 - p.t[1], 1 - p.t[0]] : p.t, nt = notchFor(ring, e.edge, t0, t1, p.depth);
    if (!nt.ok) return null;
    const left = [-nt.u[1], nt.u[0]], flip = left[0] * nt.n[0] + left[1] * nt.n[1] < 0, u = flip ? [-nt.u[0], -nt.u[1]] : nt.u, o = flip ? nt.P1 : nt.P0;
    const ed = p.edge, Ld = Math.hypot(ed[1][0] - ed[0][0], ed[1][1] - ed[0][1]), ud = [(ed[1][0] - ed[0][0]) / Ld, (ed[1][1] - ed[0][1]) / Ld];
    const dp = [ed[0][0] + ud[0] * (Ld * p.t[0] + p.doorA), ed[0][1] + ud[1] * (Ld * p.t[0] + p.doorA)];
    const aDoor = clamp((dp[0] - o[0]) * u[0] + (dp[1] - o[1]) * u[1], 1.2, nt.W - 1.2);
    return {ring: nt.ring, frame: {o, u, W: nt.W, D: nt.depth, aDoor, P0: nt.P0, P1: nt.P1}};
  }
  const frameAt = f => (a, b) => [f.o[0] + f.u[0] * a - f.u[1] * b, f.o[1] + f.u[1] * a + f.u[0] * b];
  // A church's nave: the landmark keeps its walls; the room is a rectangle in its frame (c + u a + n b, n = u's left normal).
  function churchFrame(p) {
    const {c, u} = p.frame, [a0, a1, b0, b1] = p.room, n = [-u[1], u[0]];
    // The room's frame: origin at the door wall's left corner seen from the street, u along that wall, v into the nave.
    const side = p.side, P = (a, b) => [c[0] + u[0] * a + n[0] * b, c[1] + u[1] * a + n[1] * b];
    let o, uu, W, D;
    if (side === 'a0') {o = P(a0, b1);uu = [-n[0], -n[1]];W = b1 - b0;D = a1 - a0;}
    else if (side === 'a1') {o = P(a1, b0);uu = n;W = b1 - b0;D = a1 - a0;}
    else if (side === 'b0') {o = P(a0, b0);uu = u;W = a1 - a0;D = b1 - b0;}
    else {o = P(a1, b1);uu = [-u[0], -u[1]];W = a1 - a0;D = b1 - b0;}
    return {o, u: uu, W, D, aDoor: clamp(p.doorA, 1.6, W - 1.6), church: true};
  }
  // Before Surroundings.create: every room is cut into its building. Old square buildings (D.buildings[i].r.o) and patch
  // buildings (decoded rings) both. A building already cut by someone else, or a cut that does not fit, leaves the place out.
  // -> [{p, frame, at(a, b) -> [x, s], bldg, patch, old}]
  function prepare(districts, D, list) {
    const out = [], used = new Set();
    for (const p of list || []) {
      if (p.kind === 'church') {
        const d = (districts || []).find(x => x && x.name === p.patch), l = d && d.landmarks.find(x => x.id === p.landmark);if (!l) continue;
        const frame = churchFrame(p);l.door = {place: p.id, frame};
        out.push({p, frame, at: frameAt(frame), bldg: null, landmark: l, patch: d, old: false});continue;
      }
      let ring, set, bldg, patch = null;
      if (p.patch) {
        patch = (districts || []).find(x => x && x.name === p.patch);bldg = patch && patch.buildings.find(x => x.id === p.bkey);if (!bldg) continue;
        ring = bldg.ring;set = r => {bldg.ring = r;bldg.hip = null;};
      } else {
        bldg = D && D.buildings[p.bkey];if (!bldg) continue;
        ring = [];for (let i = 0; i < bldg.r.o.length; i += 2) ring.push([bldg.r.o[i], bldg.r.o[i + 1]]);
        set = r => {bldg.r.o = r.flat();bldg.k = null;};
      }
      const key = (p.patch || 'old') + ':' + p.bkey;if (used.has(key)) continue;
      const c = cut(ring, p);if (!c) continue;
      set(c.ring);used.add(key);
      out.push({p, frame: c.frame, at: frameAt(c.frame), bldg, patch, old: !p.patch});
    }
    return out;
  }

  // ---------- The inside of a room (pure: boxes, goods, seats, people in the room frame) ----------
  // Box: [a0, a1, b0, b1, y0, y1, colour, solid (0 no, 1 yes, 2 = a counter: nobody jumps it)]. Goods: [a, b, y, w, h, d, colour].
  // Colours are numbers; 'lamp' boxes are bright (drawn emissive), 'glass' boxes see-through.
  const C = {wood: 0x8a6343, dark: 0x2b2d31, light: 0xeae6dd, white: 0xf3f3f0, metal: 0xb7bcc2, steel: 0x6d737a, red: 0xb3261e, green: 0x2e7d32, counter: 0x5a4030,
    black: 0x151618, cream: 0xf1e4c8, fridge: 0xe5e9ec, oak: 0xb58b5a, pew: 0x6b4a2e, tile: 0xd9d6cf, gold: 0xc9a64a, pool: 0x3aa6d8, mirror: 0x9fb4c0, cloth: 0x7a6a8a, leather: 0x3a2a22};
  function rng(seed) {let a = seed >>> 0;return () => {a = (a + 0x6D2B79F5) | 0;let t = Math.imul(a ^ (a >>> 15), 1 | a);t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};}
  const hash = s => {let h = 2166136261;for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);return h >>> 0;};
  const IN = .1;// wall linings
  function layout(kind, W, D, aDoor, sub = '', seed = 1) {
    const R = rng(seed), boxes = [], goods = [], seats = [], people = [], spots = [], extras = {mirrors: [], chairs: [], racks: [], lamps: []};
    const box = (a0, a1, b0, b1, y0, y1, col, solid = 1) => {boxes.push([Math.min(a0, a1), Math.max(a0, a1), Math.min(b0, b1), Math.max(b0, b1), y0, y1, col, solid]);};
    const pal = list => list[Math.floor(R() * list.length)];
    // Where the door is, which side is free for the counter.
    const doorLeft = aDoor < W / 2, farA = doorLeft ? W - IN : IN, sgn = doorLeft ? -1 : 1;// sgn: from the far wall into the room
    const clearDoor = (a0, a1, b0) => !(b0 < 2.4 && a1 > aDoor - 1.3 && a0 < aDoor + 1.3);
    // A shelf along a wall with goods on four levels. side: 'L' (a = IN), 'R' (a = W - IN), 'B' (b = D - IN).
    const wallShelf = (side, f0, f1, palette, h = 1.9, levels = 4, dep = .45, size = [.12, .2, .12]) => {
      if (f1 - f0 < .6) return;
      if (side === 'B') {box(f0, f1, D - IN - dep, D - IN, 0, h, C.wood);for (let l = 0; l < levels; l++) for (let x = f0 + .1; x < f1 - .1; x += size[0] + .03) goods.push([x + size[0] / 2, D - IN - dep / 2, .35 + l * (h - .4) / levels, size[0], size[1], size[2], pal(palette)]);}
      else {const a0 = side === 'L' ? IN : W - IN - dep, a1 = a0 + dep;box(a0, a1, f0, f1, 0, h, C.wood);for (let l = 0; l < levels; l++) for (let z = f0 + .1; z < f1 - .1; z += size[0] + .03) goods.push([(a0 + a1) / 2, z + size[0] / 2, .35 + l * (h - .4) / levels, size[2], size[1], size[0], pal(palette)]);}
    };
    const table = (a, b, r = .38, n = 2, chair = C.dark, top = C.oak, rot = 0) => {
      box(a - r, a + r, b - r, b + r, .72, .76, top, 1);box(a - .04, a + .04, b - .04, b + .04, 0, .72, C.steel, 0);
      const spots4 = [[0, -1], [0, 1], [-1, 0], [1, 0]].slice(0, n);
      for (const [da, db] of spots4) {
        const ca = a + (rot ? db : da) * (r + .3), cb = b + (rot ? da : db) * (r + .3);
        box(ca - .2, ca + .2, cb - .2, cb + .2, .43, .47, chair, 0);box(ca - .03, ca + .03, cb - .03, cb + .03, 0, .43, C.steel, 0);
        const ba = rot ? db : da, bb = rot ? da : db;box(ca + ba * .18 - (ba ? .02 : .2), ca + ba * .18 + (ba ? .02 : .2), cb + bb * .18 - (bb ? .02 : .2), cb + bb * .18 + (bb ? .02 : .2), .47, .9, chair, 0);
        seats.push({a: ca, b: cb, h: .47, face: Math.atan2(a - ca, b - cb)});
      }
    };
    const counter = (a0, a1, b0, b1, col = C.counter, staffSide = 'b+') => {
      box(a0, a1, b0, b1, 0, 1.0, col, 2);box(a0 - .03, a1 + .03, b0 - .03, b1 + .03, 1.0, 1.05, C.dark, 0);
      const ac = (a0 + a1) / 2, bc = (b0 + b1) / 2;
      const st = staffSide === 'b+' ? {a: ac, b: b1 + .55, yaw: Math.PI} : staffSide === 'b-' ? {a: ac, b: b0 - .55, yaw: 0} : staffSide === 'a+' ? {a: a1 + .55, b: bc, yaw: -Math.PI / 2} : {a: a0 - .55, b: bc, yaw: Math.PI / 2};
      const cu = staffSide === 'b+' ? {a: ac, b: b0 - .7} : staffSide === 'b-' ? {a: ac, b: b1 + .7} : staffSide === 'a+' ? {a: a0 - .7, b: bc} : {a: a1 + .7, b: bc};
      return {staff: st, customer: cu, top: {a: ac, b: bc, y: 1.05}};
    };
    // The back counter (most kinds): across the back of the room with the staff behind it.
    const backCounter = (len = Math.min(3.2, W - 2.4), col) => {const a0 = clamp(W / 2 - len / 2 + (doorLeft ? .6 : -.6), IN + .9, W - IN - .9 - len), b1 = D - 1.3;return counter(a0, a0 + len, b1 - .7, b1, col, 'b+');};
    // The side counter (small rooms, kiosks): along the wall away from the door, the staff between it and the wall.
    const sideCounter = (len = Math.min(3, D - 2.8), col) => {const b0 = clamp(1.6, 1.0, D - IN - len - .3);const a0 = doorLeft ? W - IN - 1.45 : IN + .75;return counter(a0, a0 + .7, b0, b0 + len, col, doorLeft ? 'a+' : 'a-');};
    let cnt = null;
    // Ceiling lights: strips every ~2.5 m.
    for (let a = 1.4; a < W - .8; a += 2.6) for (let b = 1.6; b < D - .6; b += 2.8) extras.lamps.push([a, b]);
    const goodsPal = {grocery: [0xc8102e, 0xf7941d, 0x1f4f9c, 0xe8c31a, 0x2e7d32, 0x9b6a3a, 0xf2f2f2, 0x6a1b9a], kiosk: [0xe53935, 0xfdd835, 0x1e88e5, 0x8e24aa, 0x43a047, 0xff7043],
      books: [0x1f4f8f, 0x8b1a1a, 0x2e7d32, 0xe0c068, 0x37474f, 0xd84315, 0xf5f5f5, 0x6d4c41], pharmacy: [0xffffff, 0x00843d, 0x1e88e5, 0xe53935, 0xf9a825], hardware: [0xe65100, 0x546e7a, 0x1976d2, 0xffca28, 0x6d4c41, 0x9e9e9e],
      wine: [0x5b0f1c, 0x6b1424, 0xd9c77a, 0x2e4d2a, 0x3a1f14, 0xe9e2a8], sports: [0x0d47a1, 0xd32f2f, 0x212121, 0xfbc02d, 0x388e3c, 0xf5f5f5], records: [0x111111, 0xd32f2f, 0x1565c0, 0xf9a825, 0x6a1b9a, 0xeeeeee],
      flowers: [0xc62828, 0xf06292, 0xfdd835, 0xffffff, 0x8e24aa, 0xff7043], clothes: [0x263238, 0x6a1b9a, 0x1565c0, 0xb71c1c, 0xf5f5f5, 0x8d6e63, 0x2e7d32, 0xd7ccc8]};
    if (kind === 'grocery') {
      // Fridges along the back wall, gondolas, the till near the window (the shops' plan in a room of this size).
      box(IN + .2, W - IN - .2, D - IN - .75, D - IN, 0, 2.1, C.fridge);
      for (let l = 0; l < 4; l++) for (let x = IN + .35; x < W - IN - .35; x += .14) goods.push([x, D - IN - .4, .3 + l * .45, .1, .22, .1, pal(goodsPal.grocery)]);
      spots.push({id: 'fridge', a0: IN + .2, a1: W - IN - .2, b: D - IN - .75, face: 'b'});
      const nG = Math.max(1, Math.min(3, Math.floor((W - 2.2) / 2.4))), gz0 = 3.2, gz1 = D - 2.0;
      if (gz1 - gz0 > 1.4) for (let i = 0; i < nG; i++) {
        const gx = nG === 1 ? (doorLeft ? W * .62 : W * .38) : 1.5 + i * (W - 3.0) / (nG - 1);
        box(gx - .45, gx + .45, gz0, gz1, 0, 1.6, C.metal);
        for (const sd of [-1, 1]) for (let l = 0; l < 4; l++) for (let z = gz0 + .1; z < gz1 - .1; z += .16) goods.push([gx + sd * .32, z + .08, .2 + l * .4, .14, .22, .13, pal(goodsPal.grocery)]);
        spots.push({id: 'shelf' + i + 'l', a: gx - .6, b0: gz0, b1: gz1, face: 'a+'}, {id: 'shelf' + i + 'r', a: gx + .6, b0: gz0, b1: gz1, face: 'a-'});
      }
      const ta0 = doorLeft ? W - IN - 3.2 : IN + .8;cnt = counter(ta0, ta0 + 2.4, 1.0, 1.65, C.counter, 'b-');
      cnt.staff = {a: ta0 + 1.2, b: .55, yaw: 0};cnt.customer = {a: ta0 + 1.2, b: 2.3};
    } else if (kind === 'kiosk') {
      cnt = sideCounter(Math.min(3, D - 3));
      const ca = cnt.top.a;box(ca - .2, ca + .2, cnt.top.b - .6, cnt.top.b - .25, 1.05, 1.3, C.steel, 0);// the hot-dog grill
      box(ca - .18, ca + .18, cnt.top.b + .5, cnt.top.b + .8, 1.05, 1.55, C.black, 0);// the coffee machine
      wallShelf(doorLeft ? 'L' : 'R', 2.4, D - .6, goodsPal.kiosk, 1.8, 5, .4, [.1, .14, .08]);
      wallShelf('B', IN + .2, W - IN - .2, goodsPal.kiosk, 1.8, 4, .35, [.12, .18, .1]);
      box(doorLeft ? W * .45 : W * .3, doorLeft ? W * .45 + .9 : W * .3 + .9, D * .5, D * .5 + .6, 0, 1.2, C.fridge);// the ice-cream freezer
      for (let x = 0; x < 6; x++) goods.push([(doorLeft ? W * .45 : W * .3) + .1 + x * .13, D * .5 + .3, 1.2, .1, .06, .4, pal(goodsPal.kiosk)]);
    } else if (kind === 'bakery' || kind === 'cafe') {
      cnt = D > 6.5 ? backCounter(Math.min(3.4, W - 2.6), kind === 'bakery' ? C.cream : C.counter) : sideCounter();
      // A glass case with buns on the counter, bread on the wall behind.
      box(cnt.top.a - .8, cnt.top.a + .8, cnt.top.b - .25, cnt.top.b + .25, 1.05, 1.4, 'glass', 0);
      for (let k = 0; k < 10; k++) goods.push([cnt.top.a - .7 + k * .15, cnt.top.b, 1.1, .11, .06, .11, kind === 'bakery' ? 0xc68642 : 0x8d5a2b]);
      if (cnt.staff.yaw === Math.PI) wallShelf('B', IN + .3, W - IN - .3, [0xc68642, 0xa0682f, 0xd9a066], 1.7, 3, .35, [.22, .14, .14]);
      const tb = [];for (let b = 1.7; b < D - 2.7; b += 1.9) for (let a = 1.2; a < W - 1.0; a += 2.0) if (clearDoor(a - .8, a + .8, b - .8)) tb.push([a, b]);
      tb.slice(0, kind === 'cafe' ? 6 : 3).forEach(([a, b]) => table(a, b, .36, 2));
    } else if (kind === 'fastfood') {
      cnt = backCounter(Math.min(4, W - 2.4), C.red);
      box(cnt.top.a - 1.6, cnt.top.a + 1.6, D - IN - .3, D - IN - .05, 0, 1.4, C.steel);// the kitchen line
      const tb = [];for (let b = 1.8; b < D - 2.9; b += 2.0) for (let a = 1.3; a < W - 1.0; a += 2.2) if (clearDoor(a - .8, a + .8, b - .8)) tb.push([a, b]);
      tb.slice(0, 6).forEach(([a, b]) => table(a, b, .38, 4, C.red, C.white));
    } else if (kind === 'pub') {
      // The bar along the wall away from the door, the back bar with bottles, taps, stools; tables at the window.
      const bl = Math.min(D - 3.4, 5.5), b0 = D - IN - .3 - bl, aBar = doorLeft ? W - IN - 1.9 : IN + 1.2;
      cnt = counter(aBar, aBar + .7, b0, b0 + bl, C.leather, doorLeft ? 'a+' : 'a-');
      const wallA = doorLeft ? W - IN - .35 : IN;box(wallA, wallA + .35, b0, b0 + bl, 0, 2.2, C.wood);
      for (let l = 0; l < 3; l++) for (let z = b0 + .15; z < b0 + bl - .1; z += .12) goods.push([wallA + .17, z, 1.05 + l * .4, .07, .28, .07, pal(goodsPal.wine)]);
      for (let k = 0; k < 4; k++) box(cnt.top.a - .04, cnt.top.a + .04, b0 + .6 + k * .25, b0 + .64 + k * .25, 1.05, 1.45, C.gold, 0);
      for (let z = b0 + .4; z < b0 + bl - .2; z += .8) {const sa = doorLeft ? aBar - .55 : aBar + 1.25;box(sa - .18, sa + .18, z - .18, z + .18, .72, .78, C.leather, 0);box(sa - .03, sa + .03, z - .03, z + .03, 0, .72, C.steel, 0);seats.push({a: sa, b: z, h: .78, face: doorLeft ? Math.PI / 2 : -Math.PI / 2, stool: true});}
      const tb = [];for (let b = 1.8; b < D - 1.6; b += 2.1) for (let a = doorLeft ? 1.3 : W - 1.3; doorLeft ? a < aBar - 1.6 : a > aBar + 2.4; a += doorLeft ? 2.1 : -2.1) if (clearDoor(a - .8, a + .8, b - .8)) tb.push([a, b]);
      tb.slice(0, 5).forEach(([a, b]) => table(a, b, .42, 4, C.leather, C.wood));
    } else if (kind === 'monopolet') {
      wallShelf('L', 2.4, D - .4, goodsPal.wine, 2.0, 5, .45, [.08, .3, .08]);wallShelf('R', 2.4, D - .4, goodsPal.wine, 2.0, 5, .45, [.08, .3, .08]);wallShelf('B', IN + .6, W - IN - .6, goodsPal.wine, 2.0, 5, .45, [.08, .3, .08]);
      for (const gx of W > 8 ? [W * .38, W * .62] : [W / 2]) {box(gx - .4, gx + .4, 3.4, D - 2.0, 0, 1.4, C.wood);for (const sd of [-1, 1]) for (let l = 0; l < 3; l++) for (let z = 3.5; z < D - 2.1; z += .11) goods.push([gx + sd * .3, z, .25 + l * .42, .08, .3, .08, pal(goodsPal.wine)]);}
      const ta0 = doorLeft ? W - IN - 3.0 : IN + .8;cnt = counter(ta0, ta0 + 2.2, 1.0, 1.6, C.white, 'b-');cnt.staff = {a: ta0 + 1.1, b: .55, yaw: 0};cnt.customer = {a: ta0 + 1.1, b: 2.25};
    } else if (kind === 'pharmacy' || kind === 'books' || kind === 'hardware' || kind === 'library') {
      const p = goodsPal[kind === 'library' ? 'books' : kind], size = kind === 'pharmacy' ? [.1, .14, .08] : kind === 'hardware' ? [.18, .2, .18] : [.04, .24, .17];
      wallShelf('L', 2.4, D - .4, p, 2.0, 5, .4, size);wallShelf('R', 2.4, D - .4, p, 2.0, 5, .4, size);
      if (kind === 'pharmacy') cnt = backCounter(Math.min(3.6, W - 2.4), C.white);
      else {wallShelf('B', IN + .6, W - IN - .6, p, 2.0, 5, .4, size);const ta0 = doorLeft ? W - IN - 2.8 : IN + .7;cnt = counter(ta0, ta0 + 2.0, 1.0, 1.6, kind === 'hardware' ? C.steel : C.oak, 'b-');cnt.staff = {a: ta0 + 1.0, b: .55, yaw: 0};cnt.customer = {a: ta0 + 1.0, b: 2.25};}
      if (kind === 'books' || kind === 'library') {const tb = W > 7 ? [[W * .4, D * .55], [W * .65, D * .55]] : [[W / 2, D * .55]];for (const [a, b] of tb) {box(a - .6, a + .6, b - .45, b + .45, 0, .78, C.oak);for (let k = 0; k < 8; k++) goods.push([a - .5 + k * .14, b - .2 + (k % 2) * .3, .78, .12, .03, .18, pal(p)]);}}
      if (kind === 'library') {for (const [a, b] of [[W * .4, D * .8], [W * .62, D * .8]]) if (b < D - 1.4) table(a, b, .45, 4, C.green, C.oak);}
      if (kind === 'hardware') {const gx = W / 2;box(gx - .5, gx + .5, 3.4, D - 1.8, 0, 1.6, C.metal);for (const sd of [-1, 1]) for (let l = 0; l < 4; l++) for (let z = 3.5; z < D - 1.9; z += .22) goods.push([gx + sd * .32, z, .2 + l * .38, .18, .2, .18, pal(p)]);}
    } else if (kind === 'sports' || kind === 'clothes') {
      // Rails with clothes (the goods hang as thin boxes), a mirror, a fitting room, the counter.
      const p = goodsPal[kind === 'sports' ? 'sports' : 'clothes'];
      const rail = (a, b0, b1) => {box(a - .02, a + .02, b0, b1, 1.55, 1.6, C.metal, 0);box(a - .25, a + .25, b0, b0 + .05, 0, 1.6, C.metal, 1);box(a - .25, a + .25, b1 - .05, b1, 0, 1.6, C.metal, 1);box(a - .25, a + .25, b0, b1, 0, .05, C.metal, 0);
        for (let z = b0 + .12; z < b1 - .1; z += .1) goods.push([a, z, .75, .42, .8, .03, pal(p)]);extras.racks.push({a, b0, b1});
        box(a - .3, a + .3, b0, b1, .4, 1.4, 'none', 1);};
      for (let a = 2.2; a < W - 1.6; a += 2.0) if (Math.abs(a - aDoor) > 1.3) rail(a, 3.0, D - 2.4);
      wallShelf(doorLeft ? 'R' : 'L', 2.4, D * .55, p, 1.9, 4, .4, [.25, .1, .3]);
      // Mirror on the side wall nearest the door, fitting room in the back corner.
      const ma = doorLeft ? IN + .02 : W - IN - .02;box(ma - .01, ma + .01, D * .35, D * .35 + .8, .2, 2.0, C.mirror, 0);extras.mirrors.push({a: doorLeft ? IN + .05 : W - IN - .05, b: D * .35 + .4, y: 1.1, w: .8, h: 1.8, yaw: doorLeft ? Math.PI / 2 : -Math.PI / 2});
      const fa0 = doorLeft ? W - IN - 1.3 : IN, fa1 = fa0 + 1.3;box(fa0, fa1, D - IN - 1.3, D - IN - 1.25, 0, 2.2, C.cloth, 1);box(doorLeft ? fa0 : fa1 - .05, doorLeft ? fa0 + .05 : fa1, D - IN - 1.25, D - IN, 0, 2.2, C.cloth, 1);
      extras.fitting = {a: (fa0 + fa1) / 2, b: D - IN - .65};
      const ta0 = doorLeft ? W - IN - 2.8 : IN + .7;cnt = counter(ta0, ta0 + 2.0, 1.0, 1.6, C.white, 'b-');cnt.staff = {a: ta0 + 1.0, b: .55, yaw: 0};cnt.customer = {a: ta0 + 1.0, b: 2.25};
    } else if (kind === 'flowers') {
      cnt = backCounter(Math.min(2.4, W - 2.4), C.oak);
      for (let k = 0; k < 14; k++) {const side = k % 2, z = 2.2 + Math.floor(k / 2) * .55;if (z > D - 2) break;const a = side ? W - IN - .35 : IN + .35;box(a - .18, a + .18, z - .18, z + .18, 0, .35, C.steel);for (let f = 0; f < 5; f++) goods.push([a - .1 + (f % 3) * .1, z - .08 + (f >> 1) * .08, .35 + (f % 2) * .1, .09, .35 + (f % 3) * .1, .09, pal(goodsPal.flowers)]);}
      box(W / 2 - .5, W / 2 + .5, D * .5 - .4, D * .5 + .4, 0, .8, C.wood);for (let f = 0; f < 12; f++) goods.push([W / 2 - .4 + (f % 4) * .26, D * .5 - .3 + Math.floor(f / 4) * .3, .8, .2, .25, .2, f % 3 ? C.green : pal(goodsPal.flowers)]);
    } else if (kind === 'records') {
      cnt = backCounter(Math.min(2.6, W - 2.4), C.dark);
      box(cnt.top.a - .25, cnt.top.a + .25, cnt.top.b - .2, cnt.top.b + .2, 1.05, 1.15, C.black, 0);// the turntable
      for (const a of W > 7 ? [W * .35, W * .65] : [W / 2]) {box(a - .45, a + .45, 2.8, D - 2.4, 0, .85, C.wood);for (let z = 2.9; z < D - 2.5; z += .05) goods.push([a, z, .85, .32, .32, .01, pal(goodsPal.records)]);}
      wallShelf('L', 2.4, D - .4, goodsPal.records, 1.6, 3, .3, [.3, .3, .02]);wallShelf('R', 2.4, D - .4, goodsPal.records, 1.6, 3, .3, [.3, .3, .02]);
    } else if (kind === 'barber') {
      // Chairs along the wall away from the door, each facing its mirror; a counter by the window; a bench to wait on.
      const wa = doorLeft ? W - IN : IN, s = doorLeft ? -1 : 1;
      for (let b = 2.4, k = 0; b < D - 1.0 && k < 3; b += 1.7, k++) {
        box(wa, wa + s * .02, b - .45, b + .45, .9, 1.9, C.mirror, 0);box(wa, wa + s * .35, b - .55, b + .55, .8, .85, C.white, 1);
        const ca = wa + s * 1.0;box(ca - .3, ca + .3, b - .28, b + .28, .45, .6, C.black, 1);box(ca - .08, ca + .08, b - .08, b + .08, 0, .45, C.steel, 0);box(ca + s * .26 - .04, ca + s * .26 + .04, b - .28, b + .28, .6, 1.2, C.black, 0);
        extras.mirrors.push({a: wa + s * .03, b, y: 1.4, w: .9, h: 1.0, yaw: doorLeft ? -Math.PI / 2 : Math.PI / 2});extras.chairs.push({a: ca, b, h: .6, face: doorLeft ? Math.PI / 2 : -Math.PI / 2});
      }
      const ba = doorLeft ? IN + .3 : W - IN - .3;box(ba - .22, ba + .22, D * .4, D * .4 + 1.6, 0, .45, C.wood);seats.push({a: ba, b: D * .4 + .5, h: .45, face: doorLeft ? -Math.PI / 2 : Math.PI / 2}, {a: ba, b: D * .4 + 1.1, h: .45, face: doorLeft ? -Math.PI / 2 : Math.PI / 2});
      const ta0 = doorLeft ? aDoor + 1.5 : aDoor - 2.9;cnt = counter(clamp(ta0, IN + .6, W - IN - 2.0), clamp(ta0, IN + .6, W - IN - 2.0) + 1.4, 1.1, 1.6, C.dark, 'b+');
    } else if (kind === 'cinema') {
      cnt = backCounter(Math.min(5, W - 3), C.red);
      box(cnt.top.a + 1.0, cnt.top.a + 1.6, cnt.top.b - .25, cnt.top.b + .25, 1.05, 1.9, 'glass', 0);for (let k = 0; k < 20; k++) goods.push([cnt.top.a + 1.05 + (k % 5) * .1, cnt.top.b - .15 + Math.floor(k / 5) * .1, 1.1, .08, .08, .08, 0xfff3c4]);// popcorn
      const ba = doorLeft ? IN + .3 : W - IN - .3;box(ba - .22, ba + .22, 2.4, 4.4, 0, .45, C.red);seats.push({a: ba, b: 2.9, h: .45, face: doorLeft ? -Math.PI / 2 : Math.PI / 2}, {a: ba, b: 3.9, h: .45, face: doorLeft ? -Math.PI / 2 : Math.PI / 2});
    } else if (kind === 'swim') {
      cnt = backCounter(Math.min(3.6, W - 3), C.white);
      const ga = doorLeft ? cnt.top.a + 2.6 : cnt.top.a - 2.6;for (let k = 0; k < 3; k++) box(ga - .05 + k * .9 - .9, ga + .05 + k * .9 - .9, D - 3.4, D - 2.6, 0, 1.0, C.steel);// turnstiles
      for (const b of [2.4, 4.4]) if (b < D - 3.6) {const ba = doorLeft ? IN + .3 : W - IN - .3;box(ba - .22, ba + .22, b, b + 1.4, 0, .45, C.oak);seats.push({a: ba, b: b + .7, h: .45, face: doorLeft ? -Math.PI / 2 : Math.PI / 2});}
    } else if (kind === 'post') {
      cnt = backCounter(Math.min(3, W - 3), C.red);
      const la = doorLeft ? W - IN - .55 : IN;box(la, la + .55, 2.0, D - 1.0, 0, 2.1, 0xd7a21a);// parcel lockers
      for (let z = 2.05; z < D - 1.05; z += .5) for (let y = .1; y < 2.0; y += .5) goods.push([la + (doorLeft ? -.005 : .555), z + .22, y, .01, .45, .45, 0xb8860b]);
    } else if (kind === 'bank') {
      cnt = backCounter(Math.min(3.6, W - 3), C.white);
      const aa = doorLeft ? W - IN - .25 : IN;box(aa, aa + .25, 2.2, 3.0, 0, 1.8, C.steel);extras.atm = {a: doorLeft ? W - IN - .9 : IN + .9, b: 2.6};
      for (const [a, b] of [[W * .35, D * .5], [W * .6, D * .5]]) table(a, b, .4, 2, C.leather, C.white, 1);
    } else if (kind === 'church') {
      // The nave: pews in two blocks with the aisle in the middle, the altar rail, the altar, candles; the door at b = 0.
      const aisle = .9, pa0 = IN + .8, pa1 = W - IN - .8, mid = aDoor;
      for (let b = 3.0; b < D - 5.0; b += 1.05) for (const [a0, a1] of [[pa0, mid - aisle], [mid + aisle, pa1]]) if (a1 - a0 > 1) {
        box(a0, a1, b, b + .42, .42, .47, C.pew);box(a0, a1, b + .4, b + .46, .47, .95, C.pew, 0);box(a0, a0 + .06, b - .05, b + .46, 0, .9, C.pew, 0);box(a1 - .06, a1, b - .05, b + .46, 0, .9, C.pew, 0);
        for (let a = a0 + .5; a < a1 - .3; a += 1.0) seats.push({a, b: b + .2, h: .47, face: 0, pew: true});
      }
      box(IN, W - IN, D - 4.2, D - IN, 0, .35, C.oak, 0);// the chancel step (a floor of its own)
      box(pa0, mid - .8, D - 4.6, D - 4.5, .35, 1.2, C.gold, 1);box(mid + .8, pa1, D - 4.6, D - 4.5, .35, 1.2, C.gold, 1);
      box(mid - 1.1, mid + 1.1, D - 2.0, D - 1.2, .35, 1.35, C.white);box(mid - .02, mid + .02, D - 1.7, D - 1.66, 1.35, 2.0, C.gold, 0);box(mid - .25, mid + .25, D - 1.7, D - 1.66, 1.75, 1.8, C.gold, 0);
      // The candle stand by the door.
      const ca = mid + (W / 2 > mid ? 1.8 : -1.8);box(ca - .5, ca + .5, 1.4, 1.9, 0, .9, C.dark);for (let k = 0; k < 8; k++) goods.push([ca - .4 + k * .11, 1.65, .9, .03, .14, .03, 0xfff8e1]);
      cnt = {staff: {a: ca + (ca > mid ? 1.0 : -1.0), b: 1.6, yaw: ca > mid ? -Math.PI / 2 : Math.PI / 2}, customer: {a: ca, b: 2.4}, top: {a: ca, b: 1.65, y: .95}};
      extras.altar = {a: mid, b: D - 1.6};
    }
    if (!cnt) cnt = backCounter();
    people.push({role: 'staff', ...cnt.staff});
    return {boxes, goods, seats, people, spots, extras, counter: cnt, W, D, aDoor};
  }

  // ---------- The walk plan of a room in the world (pure) ----------
  // toWorld(x, s) -> {x, z}; height(x, z) -> the ground in world heights. -> {floorY, H, floors, obstacles, W, D, aDoor, at, …}
  const DW = {glass: .95, wood: .6, stone: .8};
  function plan(prep, {toWorld, height, top = null}) {
    const p = prep.p, K = KINDS[p.kind], F = prep.frame, W = F.W, D = F.D, aDoor = F.aDoor, half = DW[K.front] || .9;
    const L = frameAt(F), Wd = (a, b) => {const q = L(a, b);return toWorld(q[0], q[1]);};
    // The floor: the highest ground inside the room + 5 cm (never under the ground), as Joker and Kiwi.
    let maxH = -1e9;for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {const w = Wd(W * i / 8, D * j / 8);maxH = Math.max(maxH, height(w.x, w.z));}
    const floorY = maxH + .05, roofTop = Number.isFinite(top) ? top : floorY + 12;
    const H = clamp(Math.min(p.kind === 'church' ? 9 : p.kind === 'swim' || p.kind === 'cinema' ? 4.2 : 3.4, roofTop - floorY - .15), 2.6, 12);
    const rect = (a0, a1, b0, b1, y0, y1, kind = 'place', extra = {}) => ({points: [Wd(a0, b0), Wd(a1, b0), Wd(a1, b1), Wd(a0, b1)], minY: floorY + y0, maxY: floorY + y1, kind, ...extra});
    const floors = [], obstacles = [];
    floors.push({name: p.name, points: [Wd(0, 0), Wd(W, 0), Wd(W, D), Wd(0, D)], y: floorY, ceilingHeight: H, surfaceKind: p.kind === 'church' || p.kind === 'pub' ? 'wood' : 'tile'});
    // The slab from the door to the street: its far edge meets the ground (walk floors join within 5 cm).
    let rl = 1.2, rise = 0;for (let it = 0; it < 4; it++) {const e = Wd(aDoor, -rl);rise = floorY - height(e.x, e.z);rl = clamp(Math.abs(rise) / .2, 1.2, 6);}
    {const e = Wd(aDoor, -rl);rise = floorY - height(e.x, e.z);}
    const o = Wd(aDoor, 0), q = Wd(aDoor, 1), grad = rise / rl, hw = half + .35;
    floors.push({name: `${p.name} entrance`, points: [Wd(aDoor - hw, .02), Wd(aDoor + hw, .02), Wd(aDoor + hw, -rl), Wd(aDoor - hw, -rl)], y: floorY, slope: {x: (q.x - o.x) * grad, z: (q.z - o.z) * grad, origin: o}, ceilingHeight: Infinity, surfaceKind: 'stone'});
    // The front with the door gap, the linings (the building's own walls are round the notch already).
    const FT = .14;
    obstacles.push(rect(-.06, aDoor - half, -.08, FT, -.5, H), rect(aDoor + half, W + .06, -.08, FT, -.5, H));
    obstacles.push(rect(aDoor - half, aDoor + half, -.08, FT, 2.3, H));// over the door
    obstacles.push(rect(-.06, IN, 0, D, -.5, H), rect(W - IN, W + .06, 0, D, -.5, H), rect(0, W, D - IN, D + .06, -.5, H));
    const lay = layout(p.kind, W, D, aDoor, p.sub, hash(p.id));
    for (const [a0, a1, b0, b1, y0, y1, , solid] of lay.boxes) if (solid) obstacles.push(rect(a0 - .02, a1 + .02, b0 - .02, b1 + .02, y0 - .3, Math.max(y1, .9), 'furniture', solid === 2 ? {noJump: true} : {}));
    // The chancel step is a floor of its own.
    if (p.kind === 'church') floors.push({name: `${p.name} chancel`, points: [Wd(IN, D - 4.2), Wd(W - IN, D - 4.2), Wd(W - IN, D - IN), Wd(IN, D - IN)], y: floorY + .35, ceilingHeight: H - .35, surfaceKind: 'wood'});
    const toW = (a, b, y = 0) => ({...Wd(a, b), y: floorY + y});
    return {floorY, H, W, D, aDoor, half, rise, rl, floors, obstacles, lay, Wd, toW, front: K.front};
  }

  // ---------- Visits (saved; badges at 10, 30 and all) ----------
  const VISIT_KEY = 'haarklous-places-v1';
  function visits(storage) {
    const load = () => {try {const s = JSON.parse(storage.getItem(VISIT_KEY) || 'null');return s && Array.isArray(s.v) ? new Set(s.v) : new Set();} catch {return new Set();}};
    let set = load();
    return {get count() {return set.size;}, has: id => set.has(id), add(id) {if (set.has(id)) return false;set.add(id);try {storage.setItem(VISIT_KEY, JSON.stringify({v: [...set]}));} catch {}return true;}, reload() {set = load();}, get list() {return [...set];}};
  }

  // ---------- Browser ----------
  function create(opts) {return createRooms(opts);}
  let createRooms = () => null;
  return {KINDS, KIND_IDS, PRODUCTS, PARCEL, C, DAYS, hours, openAt, hoursText, monopolet, serving, DRUNK_LIMIT, decode, edgeOf, notchFor, cut, churchFrame, frameAt, prepare, layout, plan, visits, VISIT_KEY, hash, IN, DW,
    create, set browser(f) {createRooms = f;}};
});

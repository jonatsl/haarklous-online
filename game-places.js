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
      menu: [M('kanel', 'Kanelbolle', 42, {eat: 15, line: 'Warm cinnamon bun. Very good.'}), M('skole', 'Skolebolle', 39, {eat: 15}), M('croissant', 'Croissant', 36, {eat: 12}), M('grovbrod', 'Grovbrød', 59, {bag: 'grovbrod'}), M('kaffe', 'Kaffe', 38, {eat: 10, coffee: true})]},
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
      menu: [M('fotball', 'Fotball', 299, {bag: 'fotball'}), M('lue', 'Lue', 199, {bag: 'lue'}), M('sokker', 'Ullsokker', 149, {bag: 'sokker'}), M('flaske', 'Drikkeflaske', 99, {bag: 'flaske'}), M('stang', 'Fiskestang', 399, {bag: 'stang'})]},
    flowers: {label: 'Flower shop', glyph: '💐', colour: '#c2185b', W: 7, D: 7, front: 'glass', staff: 'Florist',
      menu: [M('roser', 'Bukett roser', 299, {bag: 'roser'}), M('tulipaner', 'Tulipaner', 149, {bag: 'tulipaner'}), M('potteplante', 'Potteplante', 199, {bag: 'potteplante'})]},
    hardware: {label: 'Hardware shop', glyph: '🔨', colour: '#e65100', W: 11, D: 11, front: 'glass', staff: 'Selger',
      menu: [M('hammer', 'Hammer', 249, {bag: 'hammer'}), M('skruer', 'Skruer', 59, {bag: 'skruer'}), M('maling', 'Maling 3 l', 399, {bag: 'maling'}), M('lyspare', 'Lyspære', 49, {bag: 'lyspare'})]},
    records: {label: 'Record shop', glyph: '💿', colour: '#311b92', W: 8, D: 9, front: 'glass', staff: 'Platebutikk',
      menu: [M('lp', 'LP (brukt)', 199, {bag: 'lp'}), M('lpny', 'LP (ny)', 349, {bag: 'lpny'}), M('singel', 'Singel 7"', 99, {bag: 'singel'})]},
    clothes: {label: 'Clothes', glyph: '👕', colour: '#6a1b9a', W: 10, D: 10, front: 'glass', staff: 'Butikkmedarbeider', hook: true},
    barber: {label: 'Barber', glyph: '💈', colour: '#37474f', W: 7, D: 8, front: 'glass', staff: 'Frisør', hook: true},
    // Issue #260: tattoo and nail studios (game-wardrobe.js), gyms (game-gym.js) and pet shops (game-pets.js) work through place.prompt.
    tattoo: {label: 'Tattoo studio', glyph: '🖋', colour: '#3a2e46', W: 7, D: 8, front: 'glass', staff: 'Tatovør', hook: true},
    nails: {label: 'Nail studio', glyph: '💅', colour: '#c2185b', W: 7, D: 7, front: 'glass', staff: 'Negledesigner', hook: true},
    gym: {label: 'Gym', glyph: '🏋', colour: '#d84315', W: 12, D: 12, front: 'glass', staff: 'Resepsjonen', hook: true},
    pets: {label: 'Pet shop', glyph: '🐕', colour: '#6d8b2f', W: 8, D: 9, front: 'glass', staff: 'Dyrebutikk', hook: true},
    // Issue #259: a real second-hand shop that sells furniture for your flat (game-furnish.js works through place.prompt).
    brukt: {label: 'Second-hand furniture', glyph: '🛋', colour: '#8d5524', W: 12, D: 11, front: 'glass', staff: 'Selger', hook: true},
    cinema: {label: 'Cinema', glyph: '🎬', colour: '#b71c1c', W: 12, D: 11, front: 'glass', staff: 'Kino',
      menu: [M('popcorn', 'Popcorn (stor)', 89, {eat: 15, line: 'Salty, buttery popcorn. The film starts in an hour.'}), M('brus', 'Brus 0,5 l', 49, {eat: 5}), M('billett', 'Billett', 165, {line: 'A ticket for tonight. The salon opens when the film starts.'})]},
    swim: {label: 'Swimming hall', glyph: '🏊', colour: '#0277bd', W: 13, D: 11, front: 'glass', staff: 'Resepsjonen',
      menu: [M('voksen', 'Bading voksen', 120, {hook: 'swim', line: 'Wristband on. The pool hall is closed for the evening clean today, but the showers are warm.'}), M('svomme', 'Svømmebriller', 149, {bag: 'briller'}), M('vaffel', 'Vaffel', 35, {eat: 10})]},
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
    {id: 'briller', name: 'Svømmebriller', price: 149, color: 0x00838f, use: 'keep'}, {id: 'pakke', name: 'A parcel', price: 0, color: 0xa1887f, use: 'parcel'},
    {id: 'grovbrod', name: 'Grovbrød', price: 59, color: 0x8d5a2b, use: 'food', sober: 20},
    {id: 'stang', name: 'Fiskestang', price: 399, color: 0x1b5e20, use: 'rod'}// fishing (issue #253, game-water.js)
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
  // PLACES.extra rows: as the list's (places placed by hand in tools/make-places.cjs; they come after the churches)
  function decode(P) {
    if (!P) return [];
    const row = r => ({id: r[0], osm: r[1], kind: r[2], sub: r[3] || '', name: r[4], patch: r[5] || null, bkey: r[6],
      edge: [[r[7][0], r[7][1]], [r[7][2], r[7][3]]], t: [r[8], r[9]], depth: r[10], doorA: r[11], hoursRaw: r[12] || '', street: r[13] || '', area: r[14] || ''});
    const out = (P.list || []).map(row);
    for (const r of P.churches || []) out.push({id: r[0], osm: r[1], kind: 'church', sub: '', name: r[2], patch: r[3], landmark: r[4], frame: r[5], room: r[6], side: r[7], doorA: r[8], street: r[9] || '', area: r[10] || '', hoursRaw: r[11] || ''});
    for (const r of P.extra || []) out.push(row(r));// hand-placed (Grefsenkollen restaurant, issue #212): last, so the others keep their order
    for (const r of P.west || []) out.push({...row(r), patch: 'west', bkey: r[6], tile: r[15]});// the west of Oslo (issue #219): after all the others
    for (const p of out) {p.week = hours(p.hoursRaw) || hours(DEFAULT_HOURS[p.kind] || '');p.hoursText = hoursText(p.week);}
    return out;
  }
  const DEFAULT_HOURS = {grocery: 'Mo-Sa 07:00-23:00', kiosk: 'Mo-Su 07:00-23:00', bakery: 'Mo-Fr 07:00-18:00; Sa 08:00-17:00; Su 09:00-16:00', cafe: 'Mo-Fr 08:00-19:00; Sa-Su 10:00-18:00',
    fastfood: 'Mo-Su 11:00-23:00', pub: 'Mo-Th 15:00-01:00; Fr-Sa 13:00-03:00; Su 15:00-24:00', monopolet: 'Mo-Fr 10:00-18:00; Sa 10:00-16:00; Su closed', pharmacy: 'Mo-Fr 09:00-19:00; Sa 10:00-16:00',
    books: 'Mo-Fr 10:00-19:00; Sa 10:00-17:00', sports: 'Mo-Fr 10:00-19:00; Sa 10:00-17:00', flowers: 'Mo-Fr 09:00-18:00; Sa 10:00-16:00', hardware: 'Mo-Fr 09:00-19:00; Sa 10:00-16:00',
    records: 'Mo-Fr 11:00-18:00; Sa 11:00-16:00', clothes: 'Mo-Fr 10:00-19:00; Sa 10:00-18:00', barber: 'Mo-Fr 09:00-18:00; Sa 10:00-15:00', cinema: 'Mo-Su 12:00-23:00',
    swim: 'Mo-Fr 07:00-19:30; Sa-Su 10:00-16:30', library: 'Mo-Th 10:00-19:00; Fr 11:00-16:00; Sa 10:00-16:00', post: 'Mo-Sa 07:00-23:00', bank: 'Mo-Fr 09:00-15:30', church: 'Mo-Su 10:00-16:00',
    tattoo: 'Tu-Sa 11:00-19:00', nails: 'Mo-Fr 10:00-19:00; Sa 10:00-16:00', gym: 'Mo-Su 05:00-24:00', pets: 'Mo-Fr 10:00-19:00; Sa 10:00-17:00', brukt: 'Tu-Fr 12:00-17:00; Sa 11:00-15:00'};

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
  // The patch's ground under a room goes below its floor (as the gyms and the police): grid points in the room (stretched one
  // grid step back and to the sides) drop to 25 cm under the floor, those in a strip in front only down to the door's height
  // (the street levels off in front of the shop instead of rising through the floor). Only the grid points near the room are visited.
  function lowerGround(d, at, W, D, floorRel) {
    if (!d || !d.h) return 0;
    const st = d.step, corners = [at(-st, 0), at(W + st, 0), at(W + st, D + st), at(-st, D + st), at(-st, -st), at(W + st, -st)];
    const xs = corners.map(p => p[0]), ss = corners.map(p => p[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - d.x0) / st)), i1 = Math.min(d.nx - 1, Math.ceil((Math.max(...xs) - d.x0) / st));
    const j0 = Math.max(0, Math.floor((Math.min(...ss) - d.s0) / st)), j1 = Math.min(d.ns - 1, Math.ceil((Math.max(...ss) - d.s0) / st));
    const o = at(0, 0), e = at(1, 0), u = [e[0] - o[0], e[1] - o[1]], v = [-u[1], u[0]];let n = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = d.x0 + i * st, s = d.s0 + j * st, a = (x - o[0]) * u[0] + (s - o[1]) * u[1], b = (x - o[0]) * v[0] + (s - o[1]) * v[1];
      if (a < -st || a > W + st || b < -st || b > D + st) continue;
      const rel = b >= 0 ? floorRel - .25 : floorRel - .05, k = j * d.nx + i;
      if (d.h[k] > rel) {d.h[k] = rel;n++;}
    }
    return n;
  }
  // A church's door: a passage cut through its wall (the ring gets a notch from the wall to the nave's front, as notchFor).
  function churchPassage(ring, F, half = 1.0) {
    const L = frameAt(F), pd = L(F.aDoor, 0), out = L(F.aDoor, -1), dir = [out[0] - pd[0], out[1] - pd[1]];
    let best = null;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], ex = b[0] - a[0], es = b[1] - a[1], den = dir[0] * es - dir[1] * ex;if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - pd[0]) * es - (a[1] - pd[1]) * ex) / den, w = ((a[0] - pd[0]) * dir[1] - (a[1] - pd[1]) * dir[0]) / den;
      if (t > 0 && w >= 0 && w <= 1 && (!best || t < best.t)) best = {t, i, w};
    }
    if (!best) return null;
    const a = ring[best.i], b = ring[(best.i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), eu = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], s0 = best.w * len;
    if (s0 - half < .3 || s0 + half > len - .3) return null;
    const E0 = [a[0] + eu[0] * (s0 - half), a[1] + eu[1] * (s0 - half)], E1 = [a[0] + eu[0] * (s0 + half), a[1] + eu[1] * (s0 + half)];
    const sameWay = eu[0] * F.u[0] + eu[1] * F.u[1] > 0, Q0 = L(F.aDoor + (sameWay ? -half : half), .2), Q1 = L(F.aDoor + (sameWay ? half : -half), .2);
    return {ring: [...ring.slice(0, best.i + 1), E0, Q0, Q1, E1, ...ring.slice(best.i + 1)], E0, E1, length: best.t};
  }
  // Before Surroundings.create: every room is cut into its building. Old square buildings (D.buildings[i].r.o) and patch
  // buildings (decoded rings) both. A building already cut by someone else, or a cut that does not fit, leaves the place out.
  // District (district.js) lowers the patch's ground under the rooms. -> [{p, frame, at(a, b) -> [x, s], bldg, patch, old, floorRel?}]
  function prepare(districts, D, list, District, west = null) {
    const out = [], used = new Set();
    for (const p of list || []) {
      if (p.patch === 'west') continue;// (prepareWest)
      if (p.kind === 'church') {
        const d = (districts || []).find(x => x && x.name === p.patch), l = d && d.landmarks.find(x => x.id === p.landmark);if (!l || l.door) continue;
        const frame = churchFrame(p), ring = [];for (let i = 0; i < l.ring.length; i += 2) ring.push([l.ring[i], l.ring[i + 1]]);
        // The nave's front stays inside the walls (a porch or buttresses can stand out at the end): moved in 0.4 m at a time.
        for (let k = 0; k < 10; k++) {
          const f = frameAt(frame);if ([-1.2, 0, 1.2].every(da => insidePoly(f(frame.aDoor + da, -.3), ring))) break;
          const v = [-frame.u[1], frame.u[0]];frame.o = [frame.o[0] + v[0] * .4, frame.o[1] + v[1] * .4];frame.D -= .4;
        }
        // The door goes where the wall in front of it is long enough for the passage (buttresses break some walls up).
        let pass = null;const a0 = frame.aDoor;
        for (const da of [0, -.4, .4, -.8, .8, -1.2, 1.2, -1.6, 1.6]) {frame.aDoor = clamp(a0 + da, 1.4, frame.W - 1.4);pass = churchPassage(ring, frame);if (pass) break;}
        if (!pass) continue;
        const at = frameAt(frame);
        const door = at(frame.aDoor, -pass.length - .8), floorRel = District ? District.height(d, door[0], door[1]) + .05 : 0;
        if (District) lowerGround(d, at, frame.W, frame.D, floorRel);
        l.door = {place: p.id, frame, ring: pass.ring, E0: pass.E0, E1: pass.E1, room: [at(0, 0), at(frame.W, 0), at(frame.W, frame.D), at(0, frame.D)]};
        out.push({p, frame, at, bldg: null, landmark: l, patch: d, old: false, floorRel, passage: pass.length});continue;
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
      const at = frameAt(c.frame), q = {p, frame: c.frame, at, bldg, patch, old: !p.patch};
      // Inside the old ±800 m square the ground is the square's own grid (road-surface.js RoadSurface.world), whoever owns the
      // building: there the floor follows the highest ground in the room, as on the old square.
      const sq = D && D.terrain ? D.terrain.half : 0, inSq = ([x, s]) => Math.abs(x) <= sq && Math.abs(s) <= sq;
      if (patch && District && ![at(0, 0), at(c.frame.W, 0), at(c.frame.W, c.frame.D), at(0, c.frame.D)].some(inSq)) {const door = at(c.frame.aDoor, -.8);q.floorRel = District.height(patch, door[0], door[1]) + .05;lowerGround(patch, at, c.frame.W, c.frame.D, q.floorRel);}
      out.push(q);
    }
    if (west) out.push(...prepareWest(list, west));
    return out;
  }
  // The west of Oslo (issue #219): its buildings are made tile by tile near the player (west-world.js). Each room is cut here
  // into its building's outline; west-world takes the cut outline every time it decodes that tile (W.placeCuts[tile]) and
  // draws the wall above the front (cut.fillY, set by create). The floor is the highest ground in the room (as the old square):
  // the rows are at least 30 m inside their tile, so the ground there is the tile's own street surface (create builds it first).
  // west = {W (window.WEST), WT (WestTiles)} -> [{p, frame, at, west: {k, i, cut}}]
  function prepareWest(list, {W, WT}) {
    const out = [], tiles = new Map();
    W.placeCuts = {};
    for (const p of list || []) {
      if (p.patch !== 'west' || !W.tiles[p.tile]) continue;
      if (!tiles.has(p.tile)) tiles.set(p.tile, WT.decode(W, W.tiles[p.tile]));
      const b = tiles.get(p.tile).buildings[p.bkey];if (!b || b.cutBy) continue;
      const c = cut(b.ring, p);if (!c) continue;
      b.cutBy = p.id;b.ring = c.ring;
      const k = p.tile, cutRec = {i: p.bkey, ring: c.ring, P0: c.frame.P0, P1: c.frame.P1, fillY: null, place: p.id};
      (W.placeCuts[k] = W.placeCuts[k] || []).push(cutRec);
      out.push({p, frame: c.frame, at: frameAt(c.frame), bldg: null, patch: null, old: false, west: {k, i: p.bkey, cut: cutRec}});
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
    // Open shelving (the goods stand on boards, not inside a block): along a (axis 'a': a0..a1 at b0..b1, the back at side 'b0'
    // or 'b1', or a spine down the middle 'mid') or along b. ys: the boards' heights; one solid for walking.
    const rack = (a0, a1, b0, b1, h, ys, col, back) => {
      box(a0, a1, b0, b1, 0, h, 'none', 1);box(a0, a1, b0, b1, 0, .1, col, 0);box(a0, a1, b0, b1, h - .03, h, col, 0);
      for (const y of ys) if (y > .14) box(a0, a1, b0, b1, y - .025, y, col, 0);
      const t = .035;
      if (back === 'a0') box(a0, a0 + t, b0, b1, 0, h, col, 0);else if (back === 'a1') box(a1 - t, a1, b0, b1, 0, h, col, 0);
      else if (back === 'b0') box(a0, a1, b0, b0 + t, 0, h, col, 0);else if (back === 'b1') box(a0, a1, b1 - t, b1, 0, h, col, 0);
      else if (back === 'midA') box((a0 + a1) / 2 - t, (a0 + a1) / 2 + t, b0, b1, 0, h, col, 0);else if (back === 'midB') box(a0, a1, (b0 + b1) / 2 - t, (b0 + b1) / 2 + t, 0, h, col, 0);
      if (back === 'b0' || back === 'b1' || back === 'midB') {box(a0, a0 + t, b0, b1, 0, h, col, 0);box(a1 - t, a1, b0, b1, 0, h, col, 0);}
      else {box(a0, a1, b0, b0 + t, 0, h, col, 0);box(a0, a1, b1 - t, b1, 0, h, col, 0);}
    };
    const levelsY = (y0, step, n) => Array.from({length: n}, (_, l) => y0 + l * step);
    const wallShelf = (side, f0, f1, palette, h = 1.9, levels = 4, dep = .45, size = [.12, .2, .12]) => {
      if (f1 - f0 < .6) return;
      const ys = levelsY(.35, (h - .4) / levels, levels);
      if (side === 'B') {rack(f0, f1, D - IN - dep, D - IN, h, ys, C.wood, 'b1');for (let l = 0; l < levels; l++) for (let x = f0 + .1; x < f1 - .1; x += size[0] + .03) goods.push([x + size[0] / 2, D - IN - dep / 2, .35 + l * (h - .4) / levels, size[0], size[1], size[2], pal(palette)]);}
      else {const a0 = side === 'L' ? IN : W - IN - dep, a1 = a0 + dep;rack(a0, a1, f0, f1, h, ys, C.wood, side === 'L' ? 'a0' : 'a1');for (let l = 0; l < levels; l++) for (let z = f0 + .1; z < f1 - .1; z += size[0] + .03) goods.push([(a0 + a1) / 2, z + size[0] / 2, .35 + l * (h - .4) / levels, size[2], size[1], size[0], pal(palette)]);}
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
    // Pub games (issue #256): the still furniture of the games goes in with the room's (merged, built near); the boards, pins,
    // weights, the quiz screen and the balls are game-pubgames.js's. x is measured from the wall away from the bar.
    // extras.games: [{k: 'd', a, b, y, n: [na, nb] (the board's facing), at {a, b} (where you throw from)},
    //   {k: 's', a, b0, b1, w, at {a, b}}, {k: 'q', a, b, y, w, h, n}, {k: 'b', lanes [{a, foul, head, w}], at {a, b}, n}]
    // Returns free(a, b): may a table stand here.
    function pubGames(games, barLeft) {
      const X = x => barLeft ? x : W - x, sx = barLeft ? 1 : -1, bx = (x0, x1, b0, b1, y0, y1, col, solid) => box(X(x0), X(x1), b0, b1, y0, y1, col, solid);
      const keep = [];extras.games = [];
      if (games.includes('b')) {
        // Two lanes (1.054 m maple, gutters, a ball return between), the approach, the bench, the masking unit over the pins.
        const lw = 1.054, gw = .235, bed = lw + 2 * gw, x1 = IN + .3 + bed / 2, x2 = x1 + bed + .5, foul = 5.2, head = D - IN - 1.25, xr = x2 + bed / 2 + .05;
        for (const xc of [x1, x2]) {
          bx(xc - lw / 2, xc + lw / 2, foul, D - IN - .45, 0, .02, 0xd9b382, 1);// the lane (you cannot walk down it)
          bx(xc - lw / 2, xc + lw / 2, 3.0, foul, 0, .012, 0xe3c08f, 0);// the approach
          for (const s of [-1, 1]) bx(xc + s * (lw / 2 + gw / 2) - gw / 2, xc + s * (lw / 2 + gw / 2) + gw / 2, foul, D - IN - .45, 0, .008, 0x55595e, 1);
          bx(xc - lw / 2, xc + lw / 2, foul - .012, foul + .012, .012, .022, 0x1c1c1c, 0);// the foul line
          bx(xc - bed / 2, xc + bed / 2, D - IN - .45, D - IN, 0, .55, 0x111214, 1);// the pit
        }
        bx(x1 + bed / 2 + .03, x2 - bed / 2 - .03, 3.3, 4.7, 0, .78, 0x30343a, 1);// the ball return
        bx(IN, xr, head - .95, head - .85, 1.05, 3.4, 0x14324f, 0);// the masking unit over the pins
        bx(IN, xr, head - .85, D - IN, 2.2, 3.4, 0x0f1012, 0);
        bx(xr, xr + .12, foul, D - IN, 0, 1.0, 0x2a2d31, 1);// the capping wall beside lane 2
        bx(IN + .3, xr - .4, 1.6, 2.15, 0, .45, C.leather, 1);for (let x = IN + .8; x < xr - .6; x += .8) seats.push({a: X(x), b: 1.88, h: .45, face: 0});// the bowlers' bench
        extras.games.push({k: 'b', lanes: [x1, x2].map(xc => ({a: X(xc), foul, head, w: lw})), at: {a: X(x1), b: 3.6}, n: [0, 1], sx});
        keep.push(x => x < xr + 1.2);
      } else if (games.includes('d') && !games.includes('s')) {
        // A darts bar: three boards on the back wall, an oche (2.37 m from the board) in front of each.
        const fy = D - IN - .1;
        for (let i = 0, x = 1.5; i < 3 && x < W - 4.2; i++, x += 2.1) {
          bx(x - .42, x + .42, fy - .02, D - IN, 1.3, 2.16, 0x2a1c12, 0);bx(x - .6, x + .6, fy - .02, D - IN, .2, 1.24, 0x22252a, 0);// cabinet, a dark panel under it
          bx(x - .45, x + .45, fy - 2.37 - .04, fy - 2.37, 0, .03, C.gold, 0);
          extras.games.push({k: 'd', i, a: X(x), b: fy - .02, y: 1.73, n: [0, -1], at: {a: X(x), b: fy - 2.37 - .3}, sx});
        }
        keep.push((x, b) => b > D - 3.9);
      } else {
        // A darts board on the side wall at the back, the shuffleboard table along the free wall, the quiz screen on the back wall.
        if (games.includes('d')) {
          const fb = D - 1.45, fx = IN + .1;
          bx(IN, fx, fb - .42, fb + .42, 1.3, 2.16, 0x2a1c12, 0);bx(IN, fx - .02, fb - .6, fb + .6, .2, 1.24, 0x22252a, 0);bx(fx + 2.37, fx + 2.41, fb - .45, fb + .45, 0, .03, C.gold, 0);
          extras.games.push({k: 'd', i: 0, a: X(fx), b: fb, y: 1.73, n: [sx, 0], at: {a: X(fx + 2.37 + .3), b: fb}, sx});
          keep.push((x, b) => x < IN + 3.9 && b > D - 3.0);
        }
        if (games.includes('s')) {
          const L = Math.min(4.27, D - 2.9 - 2.8), w = .6, xc = IN + .3 + w / 2, b0 = 2.9, b1 = b0 + L;
          bx(xc - w / 2, xc + w / 2, b0, b1, 0, .74, 0x3b2517, 1);bx(xc - w / 2 - .03, xc + w / 2 + .03, b0 - .03, b1 + .03, .74, .8, 0x2a1a10, 0);// cabinet, the rails' top
          for (const [y0, y1] of [[.08, .14], [.6, .66]]) bx(xc - w / 2 - .01, xc + w / 2 + .01, b0 + .05, b1 - .05, y0, y1, 0x5a3a22, 0);// trim
          extras.games.push({k: 's', a: X(xc), b0, b1, w: .508, y: .8, at: {a: X(xc), b: b0 - .45}, sx});
          keep.push((x, b) => x < xc + w / 2 + 1.25 && b > b0 - 1.2 && b < b1 + .6);
        }
        if (games.includes('q')) {
          const xq = Math.min(IN + 3.7, W / 2 - .3);bx(xq - .85, xq + .85, D - IN - .06, D - IN, 1.45, 2.45, 0x101112, 0);
          extras.games.push({k: 'q', a: X(xq), b: D - IN - .065, y: 1.95, w: 1.6, h: .9, n: [0, -1], sx});
        }
      }
      return (a, b) => {const x = barLeft ? a : W - a;return !keep.some(f => f(x, b) || f(x - .9, b) || f(x + .9, b) || f(x, b - .9) || f(x, b + .9));};
    }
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
        rack(gx - .45, gx + .45, gz0, gz1, 1.6, levelsY(.2, .4, 4), C.metal, 'midA');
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
      // Pub games (issue #256, sub: d darts, s shuffleboard, q quiz night, b bowling): the bowling bar has its bar on the door
      // side (the lanes take the other side); the games keep their floor free of tables (pubGames below).
      const games = /[dsqb]/.test(sub) ? sub : '', bowl = games.includes('b'), barLeft = bowl ? !doorLeft : doorLeft;
      const bl = Math.min(D - 3.4, 5.5), b0 = D - IN - .3 - bl, aBar = barLeft ? W - IN - 1.9 : IN + 1.2;
      cnt = counter(aBar, aBar + .7, b0, b0 + bl, C.leather, barLeft ? 'a+' : 'a-');
      const wallA = barLeft ? W - IN - .35 : IN;rack(wallA, wallA + .35, b0, b0 + bl, 2.2, [1.05, 1.45, 1.85], C.wood, barLeft ? 'a1' : 'a0');box(wallA, wallA + .35, b0, b0 + bl, 0, 1.0, C.wood, 0);
      for (let l = 0; l < 3; l++) for (let z = b0 + .15; z < b0 + bl - .1; z += .12) goods.push([wallA + .17, z, 1.05 + l * .4, .07, .28, .07, pal(goodsPal.wine)]);
      for (let k = 0; k < 4; k++) box(cnt.top.a - .04, cnt.top.a + .04, b0 + .6 + k * .25, b0 + .64 + k * .25, 1.05, 1.45, C.gold, 0);
      for (let z = b0 + .4; z < b0 + bl - .2; z += .8) {const sa = barLeft ? aBar - .55 : aBar + 1.25;box(sa - .18, sa + .18, z - .18, z + .18, .72, .78, C.leather, 0);box(sa - .03, sa + .03, z - .03, z + .03, 0, .72, C.steel, 0);seats.push({a: sa, b: z, h: .78, face: barLeft ? Math.PI / 2 : -Math.PI / 2, stool: true});}
      const free = games ? pubGames(games, barLeft) : () => true;
      const tb = [];for (let b = 1.8; b < D - 1.6; b += 2.1) for (let a = barLeft ? 1.3 : W - 1.3; barLeft ? a < aBar - 1.6 : a > aBar + 2.4; a += barLeft ? 2.1 : -2.1) if (clearDoor(a - .8, a + .8, b - .8) && free(a, b)) tb.push([a, b]);
      tb.slice(0, 5).forEach(([a, b]) => table(a, b, .42, 4, C.leather, C.wood));
    } else if (kind === 'monopolet') {
      wallShelf('L', 2.4, D - .4, goodsPal.wine, 2.0, 5, .45, [.08, .3, .08]);wallShelf('R', 2.4, D - .4, goodsPal.wine, 2.0, 5, .45, [.08, .3, .08]);wallShelf('B', IN + .6, W - IN - .6, goodsPal.wine, 2.0, 5, .45, [.08, .3, .08]);
      for (const gx of W > 8 ? [W * .38, W * .62] : [W / 2]) {rack(gx - .4, gx + .4, 3.4, D - 2.0, 1.4, levelsY(.25, .42, 3), C.wood, 'midA');for (const sd of [-1, 1]) for (let l = 0; l < 3; l++) for (let z = 3.5; z < D - 2.1; z += .11) goods.push([gx + sd * .3, z, .25 + l * .42, .08, .3, .08, pal(goodsPal.wine)]);}
      const ta0 = doorLeft ? W - IN - 3.0 : IN + .8;cnt = counter(ta0, ta0 + 2.2, 1.0, 1.6, C.white, 'b-');cnt.staff = {a: ta0 + 1.1, b: .55, yaw: 0};cnt.customer = {a: ta0 + 1.1, b: 2.25};
    } else if (kind === 'pharmacy' || kind === 'books' || kind === 'hardware' || kind === 'library') {
      const p = goodsPal[kind === 'library' ? 'books' : kind], size = kind === 'pharmacy' ? [.1, .14, .08] : kind === 'hardware' ? [.18, .2, .18] : [.04, .24, .17];
      wallShelf('L', 2.4, D - .4, p, 2.0, 5, .4, size);wallShelf('R', 2.4, D - .4, p, 2.0, 5, .4, size);
      if (kind === 'pharmacy') cnt = backCounter(Math.min(3.6, W - 2.4), C.white);
      else {wallShelf('B', IN + .6, W - IN - .6, p, 2.0, 5, .4, size);const ta0 = doorLeft ? W - IN - 2.8 : IN + .7;cnt = counter(ta0, ta0 + 2.0, 1.0, 1.6, kind === 'hardware' ? C.steel : C.oak, 'b-');cnt.staff = {a: ta0 + 1.0, b: .55, yaw: 0};cnt.customer = {a: ta0 + 1.0, b: 2.25};}
      if (kind === 'books' || kind === 'library') {const tb = W > 7 ? [[W * .4, D * .55], [W * .65, D * .55]] : [[W / 2, D * .55]];for (const [a, b] of tb) {box(a - .6, a + .6, b - .45, b + .45, 0, .78, C.oak);for (let k = 0; k < 8; k++) goods.push([a - .5 + k * .14, b - .2 + (k % 2) * .3, .78, .12, .03, .18, pal(p)]);}}
      if (kind === 'library') {for (const [a, b] of [[W * .4, D * .8], [W * .62, D * .8]]) if (b < D - 1.4) table(a, b, .45, 4, C.green, C.oak);}
      if (kind === 'hardware') {const gx = W / 2;rack(gx - .5, gx + .5, 3.4, D - 1.8, 1.6, levelsY(.2, .38, 4), C.metal, 'midA');for (const sd of [-1, 1]) for (let l = 0; l < 4; l++) for (let z = 3.5; z < D - 1.9; z += .22) goods.push([gx + sd * .32, z, .2 + l * .38, .18, .2, .18, pal(p)]);}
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
    } else if (kind === 'tattoo' || kind === 'nails') {
      // Issue #260. Tattoo: two padded chairs facing a mirror on the wall away from the door, an ink cart by each, the flash
      // (framed designs) on the back wall. Nails: two little tables against that wall (the client sits facing the wall and the
      // mirror over the table), polish on shelves on the back wall. The chairs are the barber's kind (extras.chairs + mirrors).
      const wa = doorLeft ? W - IN : IN, s = doorLeft ? -1 : 1, tat = kind === 'tattoo';
      for (let b = 2.5, k = 0; b < D - 1.2 && k < 2; b += 2.1, k++) {
        box(wa, wa + s * .02, b - .45, b + .45, 1.0, 1.9, C.mirror, 0);
        if (tat) {
          const ca = wa + s * 1.05;box(ca - .32, ca + .32, b - .3, b + .3, .42, .58, C.black, 1);box(ca - .1, ca + .1, b - .1, b + .1, 0, .42, C.steel, 0);
          box(ca + s * .28 - .05, ca + s * .28 + .05, b - .3, b + .3, .58, 1.25, C.black, 0);// the back
          for (const e of [-1, 1]) box(ca - .2, ca + .2, b + e * .38 - .06, b + e * .38 + .06, .62, .68, C.black, 0);// arm rests
          const ka = wa + s * .35;box(ka - .2, ka + .2, b + .55, b + .85, 0, .8, C.steel, 1);// the ink cart
          for (let i = 0; i < 6; i++) goods.push([ka - .14 + (i % 3) * .14, b + .62 + Math.floor(i / 3) * .14, .8, .04, .1, .04, [0x111111, 0xb3261e, 0x1f4f9c, 0x2e7d32, 0x6a1b9a, 0xf2c14e][i]]);
          extras.mirrors.push({a: wa + s * .03, b, y: 1.45, w: .9, h: .9, yaw: doorLeft ? -Math.PI / 2 : Math.PI / 2});extras.chairs.push({a: ca, b, h: .58, face: doorLeft ? Math.PI / 2 : -Math.PI / 2});
        } else {
          box(wa, wa + s * .62, b - .55, b + .55, .72, .76, C.white, 1);box(wa + s * .55 - .03, wa + s * .55 + .03, b - .5, b + .5, 0, .72, C.white, 0);// the table
          box(wa + s * .1, wa + s * .2, b - .5, b - .4, .76, 1.1, C.steel, 0);box(wa + s * .1, wa + s * .35, b - .5, b - .38, 1.06, 1.12, C.white, 0);// its lamp
          for (let i = 0; i < 5; i++) goods.push([wa + s * .2, b - .1 + i * .1, .76, .03, .07, .03, [0xc0392b, 0xe58fb0, 0x6c3483, 0x1b1c1f, 0xf2f0eb][i]]);
          box(wa + s * .35 - .2, wa + s * .35 + .2, b - .18, b + .18, .45, .5, C.leather, 0);// the technician's stool (by the wall)
          const ca = wa + s * 1.05;box(ca - .24, ca + .24, b - .24, b + .24, .44, .5, C.dark, 1);box(ca - .04, ca + .04, b - .04, b + .04, 0, .44, C.steel, 0);box(ca + s * .22 - .03, ca + s * .22 + .03, b - .24, b + .24, .5, .95, C.dark, 0);
          extras.mirrors.push({a: wa + s * .03, b, y: 1.45, w: .9, h: .9, yaw: doorLeft ? -Math.PI / 2 : Math.PI / 2});extras.chairs.push({a: ca, b, h: .5, face: doorLeft ? Math.PI / 2 : -Math.PI / 2});
        }
      }
      if (tat) {for (let x = IN + .5; x < W - IN - .5; x += .62) for (const y of [1.15, 1.75]) box(x, x + .5, D - IN - .02, D - IN, y, y + .45, x % 1.24 < .62 ? C.cream : C.white, 0);}// the flash
      else wallShelf('B', IN + .5, W - IN - .5, [0xc0392b, 0xe58fb0, 0x6c3483, 0x1b1c1f, 0xf2f0eb, 0xe67e22, 0x7fb2e0, 0x9fd8c0, 0xb9a3d6, 0xf4d03f], 1.5, 4, .2, [.04, .09, .04]);
      const ba = doorLeft ? IN + .3 : W - IN - .3;box(ba - .22, ba + .22, D * .45, D * .45 + 1.4, 0, .45, tat ? C.leather : C.white);seats.push({a: ba, b: D * .45 + .5, h: .45, face: doorLeft ? -Math.PI / 2 : Math.PI / 2});
      const ta0 = doorLeft ? aDoor + 1.5 : aDoor - 2.9;cnt = counter(clamp(ta0, IN + .6, W - IN - 2.0), clamp(ta0, IN + .6, W - IN - 2.0) + 1.4, 1.1, 1.6, tat ? C.black : C.white, 'b+');
    } else if (kind === 'gym') {
      // Issue #260: a gym. Treadmills facing the window, rowing machines along the side wall, squat racks at the back,
      // a mirror wall, rubber floor (the floor colour); extras.machines [{k: 'tread' | 'row' | 'squat', a, b, face}] for game-gym.js.
      extras.machines = [];const far = doorLeft ? W - IN : IN, s = doorLeft ? -1 : 1;
      const ta0 = doorLeft ? aDoor + 1.4 : aDoor - 2.8;cnt = counter(clamp(ta0, IN + .6, W - IN - 2.0), clamp(ta0, IN + .6, W - IN - 2.0) + 1.4, 1.0, 1.55, C.dark, 'b+');
      // Treadmills: in a row 2.9 m in, facing the street (face = toward b 0).
      const tb = 2.9;for (let k = 0, a = doorLeft ? IN + 1.0 : W - IN - 1.0; k < 3 && Math.abs(a - aDoor) > 1.3 && (doorLeft ? a < aDoor - 1.2 : a > aDoor + 1.2); k++, a += (doorLeft ? 1 : -1) * 1.15) {
        box(a - .38, a + .38, tb - .85, tb + .85, 0, .18, C.dark, 1);box(a - .27, a + .27, tb - .8, tb + .8, .18, .2, 0x202225, 0);// the deck and the belt
        for (const e of [-1, 1]) box(a + e * .36 - .03, a + e * .36 + .03, tb - .85, tb - .75, .18, 1.25, C.steel, 0);box(a - .4, a + .4, tb - .9, tb - .7, 1.2, 1.35, C.dark, 0);// the posts and the console
        extras.machines.push({k: 'tread', a, b: tb, face: Math.PI});
      }
      // Rowing machines along the far side wall.
      for (let k = 0, b = 4.6; k < 2 && b < D - 4.0; k++, b += 1.2) {
        const a0 = far + s * .4, a1 = far + s * 2.6;box(a0, a1, b - .1, b + .1, .12, .2, C.steel, 1);box(a0 - s * .05, a0 + s * .35, b - .28, b + .28, 0, .55, C.dark, 0);// the rail and the flywheel
        box(a1 - s * .12, a1, b - .08, b + .08, 0, .12, C.steel, 0);extras.machines.push({k: 'row', a: (a0 + a1) / 2 + s * .35, b, face: -s * Math.PI / 2, s});// you face the flywheel
      }
      // Squat racks at the back: a lifting platform, two posts, the bar with its plates (game-gym.js lifts the bar onto you).
      const bb = D - 2.2;for (let k = 0, a = W / 2 - 1.3; k < 2 && a < W - IN - 1; k++, a += 2.6) {
        box(a - .9, a + .9, bb - .7, bb + .7, 0, .03, 0x5a4030, 0);
        for (const e of [-1, 1]) {box(a + e * .62 - .04, a + e * .62 + .04, bb + .25, bb + .33, 0, 1.9, C.steel, 1);box(a + e * .62 - .04, a + e * .62 + .04, bb + .2, bb + .33, 1.36, 1.4, C.steel, 0);}// the rack
        extras.machines.push({k: 'squat', a, b: bb, face: Math.PI, bar: 1.42});
      }
      box(IN, W - IN, D - IN - .02, D - IN, .4, 2.2, C.mirror, 0);// the mirror wall
      for (let x = IN + .3; x < W / 2 - 2.6; x += .32) goods.push([x, D - IN - .3, .02, .2, .2, .2, 0x2a2c2f]);// dumbbells on the floor
    } else if (kind === 'pets') {
      // Issue #260: a pet shop. Shelves of food and toys, the counter, and a pen with puppies (game-pets.js puts the dogs in it).
      wallShelf(doorLeft ? 'L' : 'R', 2.4, D - .6, [0xc8102e, 0x1f4f9c, 0x2e7d32, 0xf7941d, 0x9b6a3a, 0xe8c31a], 1.8, 4, .45, [.3, .35, .2]);
      wallShelf('B', IN + .4, W / 2, [0x9b6a3a, 0xc8102e, 0xf2f2f2, 0x1e88e5], 1.8, 4, .45, [.25, .3, .2]);
      const pa0 = doorLeft ? IN + .3 : W - IN - 2.6, pb0 = D * .45, pb1 = Math.min(D - .6, pb0 + 2.4);
      for (const [a0, a1, b0, b1] of [[pa0, pa0 + 2.3, pb0, pb0 + .05], [pa0, pa0 + 2.3, pb1 - .05, pb1], [doorLeft ? pa0 + 2.25 : pa0, doorLeft ? pa0 + 2.3 : pa0 + .05, pb0, pb1]]) box(a0, a1, b0, b1, 0, .38, C.oak, 1);
      box(pa0, pa0 + 2.3, pb0, pb1, 0, .02, 0xd8c79a, 0);extras.pen = {a0: pa0, a1: pa0 + 2.3, b0: pb0, b1: pb1};
      cnt = backCounter(Math.min(2.6, W - 3), C.oak);
    } else if (kind === 'brukt') {
      // Issue #259: a second-hand furniture shop. Old sofas, armchairs, tables and lamps on the floor in rows, a shelf of
      // vases and lamps, the counter at the back (game-furnish.js sells the furniture through place.prompt).
      cnt = backCounter(Math.min(2.6, W - 3), C.oak);
      const cols = [0x6b3e26, 0x2f5a3d, 0x8a2e2e, 0x3a4a6a, 0xb07a3a, 0x5a5a5a], sofa = (a, b, w, col, face) => {
        box(a - w / 2, a + w / 2, b - .42, b + .42, 0, .42, col);box(a - w / 2, a + w / 2, b + face * .3 - .12, b + face * .3 + .12, .42, .82, col, 0);
        for (const s of [-1, 1]) box(a + s * (w / 2 - .1) - .1, a + s * (w / 2 - .1) + .1, b - .42, b + .42, .42, .6, col, 0);
        for (let k = 0; k < Math.floor(w / .7); k++) seats.push({a: a - w / 2 + .45 + k * .7, b: b - face * .08, h: .45, face: face > 0 ? Math.PI : 0});
      };
      const a0 = doorLeft ? 2.6 : IN + 1.2, a1 = doorLeft ? W - IN - 1.2 : W - 2.6;
      for (let b = 3.2, row = 0; b < D - 2.6; b += 2.3, row++) {
        let a = a0 + .2;
        for (let k = 0; a < a1 - 1.0; k++) {
          const kind2 = (row + k) % 4, col = cols[(row * 3 + k) % cols.length];
          if (kind2 === 0 && a + 2.0 < a1) {sofa(a + 1.0, b, 2.0, col, 1);a += 2.6;}
          else if (kind2 === 1) {box(a, a + .8, b - .4, b + .4, 0, .42, col);box(a, a + .8, b + .28, b + .4, .42, .85, col, 0);seats.push({a: a + .4, b: b - .05, h: .45, face: Math.PI});a += 1.3;}
          else if (kind2 === 2 && a + 1.4 < a1) {box(a, a + 1.4, b - .45, b + .45, .7, .75, C.oak);for (const [x, z] of [[.05, -.4], [1.3, -.4], [.05, .35], [1.3, .35]]) box(a + x, a + x + .05, b + z, b + z + .05, 0, .7, C.oak, 0);a += 1.9;}
          else {box(a, a + .9, b - .25, b + .25, 0, .8, 0x7a5232);for (const y of [.27, .54]) box(a + .03, a + .87, b - .26, b - .25, y - .01, y, C.gold, 0);box(a + .35, a + .55, b - .1, b + .1, .8, 1.15, 0xe8dcc0, 0);a += 1.4;}
        }
      }
      wallShelf(doorLeft ? 'L' : 'R', 2.4, D - 1.6, [0xc9a64a, 0x2e7d32, 0xe8dcc0, 0x8a2e2e, 0x3a4a6a, 0xf3f3f0], 1.9, 4, .45, [.18, .25, .18]);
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
  // floorY: the floor (world height) when the caller knows it (patch places: the door's ground + 5 cm); otherwise the highest
  // ground in the room + 5 cm (the old square, as Joker and Kiwi). A church's ramp reaches out through its passage.
  function plan(prep, {toWorld, height, top = null, floorY: fy = null}) {
    const p = prep.p, K = KINDS[p.kind], F = prep.frame, W = F.W, D = F.D, aDoor = F.aDoor, half = DW[K.front] || .9;
    const L = frameAt(F), Wd = (a, b) => {const q = L(a, b);return toWorld(q[0], q[1]);};
    // The floor: the highest ground inside the room + 5 cm (never under the ground), as Joker and Kiwi.
    let maxH = -1e9;if (!Number.isFinite(fy)) for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {const w = Wd(W * i / 8, D * j / 8);maxH = Math.max(maxH, height(w.x, w.z));}
    const floorY = Number.isFinite(fy) ? fy : maxH + .05, roofTop = Number.isFinite(top) ? top : floorY + 12;
    const H = clamp(Math.min(p.kind === 'church' ? 9 : p.kind === 'swim' || p.kind === 'cinema' ? 4.2 : 3.4, roofTop - floorY - .15), 2.6, 12);
    const rect = (a0, a1, b0, b1, y0, y1, kind = 'place', extra = {}) => ({points: [Wd(a0, b0), Wd(a1, b0), Wd(a1, b1), Wd(a0, b1)], minY: floorY + y0, maxY: floorY + y1, kind, ...extra});
    const floors = [], obstacles = [];
    floors.push({name: p.name, points: [Wd(0, 0), Wd(W, 0), Wd(W, D), Wd(0, D)], y: floorY, ceilingHeight: H, surfaceKind: p.kind === 'church' || p.kind === 'pub' ? 'wood' : 'tile'});
    // The slab from the door to the street: its far edge meets the ground (walk floors join within 5 cm).
    const minRl = prep.passage ? prep.passage + 1.2 : 1.2;
    let rl = minRl, rise = 0;for (let it = 0; it < 4; it++) {const e = Wd(aDoor, -rl);rise = floorY - height(e.x, e.z);rl = clamp(Math.abs(rise) / .2, minRl, minRl + 6);}
    {const e = Wd(aDoor, -rl);rise = floorY - height(e.x, e.z);}
    const o = Wd(aDoor, 0), q = Wd(aDoor, 1), grad = rise / rl, hw = half + .35;
    // (prep.ownEntrance: the module's own floor meets the door at the room's height: a flat walk floor through the door, not drawn.)
    if (prep.ownEntrance) floors.push({name: `${p.name} entrance`, points: [Wd(aDoor - hw, .3), Wd(aDoor + hw, .3), Wd(aDoor + hw, -1.2), Wd(aDoor - hw, -1.2)], y: floorY, ceilingHeight: Infinity, surfaceKind: 'wood'});
    // (its sides in 0.4 m pieces and steppable, issue #231: walking along the pavement you step over its low side edge, where it
    // is less than a step above the pavement, instead of being stopped by it)
    else {const n = Math.max(1, Math.ceil(rl / .4)), side = (a, b0, b1) => Array.from({length: n + 1}, (_, i) => Wd(a, b0 + (b1 - b0) * i / n));
      floors.push({name: `${p.name} entrance`, points: [...side(aDoor - hw, -rl, .02), ...side(aDoor + hw, .02, -rl)], y: floorY, slope: {x: (q.x - o.x) * grad, z: (q.z - o.z) * grad, origin: o}, ceilingHeight: Infinity, surfaceKind: 'stone', steppable: true});}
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
  // Signs: brand colours for the look-alike chains (background, text); the others take their kind's colour.
  const BRAND = [[/^Kniwi/, '#5aa02c', '#ffffff'], [/^Remo 1000/, '#13306d', '#ffffff'], [/^Co-op/, '#00539f', '#ffffff'], [/^Mini Bunnpris/, '#e3001b', '#ffffff'], [/^Menny/, '#c8102e', '#ffffff'],
    [/^Jokker/, '#e4002b', '#ffd200'], [/^7-Elleven/, '#ffffff', '#00813f'], [/^Narvessen/, '#e30613', '#ffffff'], [/^Deli di Luka/, '#c8102e', '#ffffff'], [/^Apotek 11/, '#00843d', '#ffffff'],
    [/^Vitaapotek/, '#00843d', '#ffffff'], [/^Bootz/, '#0b2d71', '#ffffff'], [/^Burger Kong/, '#f5ebdc', '#d62300'], [/^McDonut/, '#da291c', '#ffc72c'], [/^Vinmonopolet/, '#ffffff', '#7a1f3d'],
    [/^Sparebank 11/, '#002776', '#ffffff'], [/^H&N/, '#ffffff', '#e50010'], [/^XXXL/, '#111111', '#ffe600'], [/^Plateselskapet/, '#111111', '#ffffff'], [/^Norlie|^Arkk/, '#ffffff', '#1f4f8f'], [/^Deichman/, '#ffffff', '#e4002b']];
  const brandOf = (name, K) => {for (const [re, bg, fg] of BRAND) if (re.test(name)) return {bg, fg};return {bg: K.colour, fg: '#ffffff'};};
  // Wall and floor colours inside, per kind.
  const WALLS = {pub: [0x2f4a3a, 0x6b4a2e], church: [0xece6da, 0x9a7b55], cafe: [0xe9dccb, 0x8a6a4a], bakery: [0xf1e6d2, 0x9a7a55], records: [0x2a2a2e, 0x5a4a3a], barber: [0xdfe3e6, 0x3a3a3a],
    books: [0xefe9dc, 0x8a6a4a], monopolet: [0xf2f0ea, 0x8a7a6a], clothes: [0xf4f2ee, 0xb8ae9e], cinema: [0x3a1418, 0x2b2b2b], library: [0xf2efe6, 0x9a8a6a], flowers: [0xf2f5ee, 0x8a8a7a],
    tattoo: [0x2c2a30, 0x4a4446], nails: [0xf6e9ee, 0xd9c9cf], gym: [0xe9e9e6, 0x2a2c2f], pets: [0xeef3e2, 0xa89a7a], brukt: [0xece4d6, 0x7a5a3a]};
  const DEFAULT_WALL = [0xf2f1ec, 0xc9c5bc];
  const LAMP_COL = 0xfff4dc, ROOF_COL = 0x4a4d52, SLAB_COL = 0x9a9890, FRAME = {glass: 0x2b2d31, wood: 0x4a2e1c, stone: 0x8d8a84};
  const BUILD_NEAR = 60, DROP_FAR = 90, STAFF_NEAR = 28, STAFF_FAR = 40;

  // create({T, world, avatars, audio, hooks, preps (prepare's result), District}) -> {group, floors, obstacles, poi, prompt, tick, …}.
  // hooks (game-main fills them in once the wallet and the menu exist): pay(kr) -> bool, money(), kr(v), notice(text, s),
  // menu (lic.menu), drunk(), drink({name, drunk}), eat(name, seconds), bag(id), hasBag(id), pant(), sit(spot), sitTaken(id),
  // take(shop, product, price), payAt(shop), basket(shop) -> items, products() -> GameShops' products, lights() -> 0 (day) … 1,
  // visited(place, n, of).
  function createRooms({T, world, avatars, audio, hooks = {}, preps = [], District}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0, group = new T.Group();group.name = 'Places';
    const glow = {value: .1}, col = new T.Color(), toW = world.toWorld, sfx = n => {if (audio && audio.sfx) audio.sfx(n);};
    // The rooms' own glow (night: lit from inside), added to what the lights give: emissive = the surface colour × glow.
    const glowy = m => {
      m.onBeforeCompile = sh => {sh.uniforms.uPlaceGlow = glow;sh.fragmentShader = 'uniform float uPlaceGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uPlaceGlow;');};
      m.customProgramCacheKey = () => 'places-glow';return m;
    };
    const M = {
      outer: new T.MeshStandardMaterial({vertexColors: true, roughness: .75, metalness: .05}),
      inner: glowy(new T.MeshStandardMaterial({vertexColors: true, roughness: .8})),
      goods: glowy(new T.MeshStandardMaterial({roughness: .6})),
      glass: new T.MeshStandardMaterial({color: 0xa8c4d0, roughness: .05, metalness: .2, transparent: true, opacity: .2, depthWrite: false, side: T.DoubleSide}),
      lamp: new T.MeshStandardMaterial({vertexColors: true, color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: .8, roughness: .4}),
      wood: new T.MeshStandardMaterial({color: 0x5a3a22, roughness: .6}), frame: new T.MeshStandardMaterial({color: 0x2b2d31, roughness: .5, metalness: .4})
    };
    // A geometry from quads in world coordinates with a colour per vertex; each quad is turned to face `want`.
    function builder() {
      const pos = [], nor = [], cl = [], uv = [], idx = [];
      const quad = (p, c, want, uvs = null) => {
        const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
        let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];const l = Math.hypot(...n) || 1;n = n.map(v => v / l);
        if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) {p = [p[0], p[3], p[2], p[1]];if (uvs) uvs = [uvs[0], uvs[3], uvs[2], uvs[1]];n = n.map(v => -v);}
        col.set(c);const b = pos.length / 3;
        for (let k = 0; k < 4; k++) {pos.push(...p[k]);nor.push(...n);cl.push(col.r, col.g, col.b);uv.push(...(uvs ? uvs[k] : [0, 0]));}
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      };
      const geometry = () => {
        if (!idx.length) return null;
        const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(cl, 3));g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));g.setIndex(idx);g.computeBoundingSphere();return g;
      };
      return {quad, geometry, get count() {return idx.length / 3;}};
    }
    // A room's frame in the world: W3(a, b, y) -> [x, y, z]; ab(x, z) -> {a, b}; dir(a, b) a world direction; box() into a builder.
    function frameOf(R) {
      const o = toW(...R.prep.at(0, 0)), e = toW(...R.prep.at(1, 0)), f = toW(...R.prep.at(0, 1)), ua = [e.x - o.x, e.z - o.z], vb = [f.x - o.x, f.z - o.z], Y = R.plan.floorY;
      const W3 = (a, b, y) => [o.x + ua[0] * a + vb[0] * b, Y + y, o.z + ua[1] * a + vb[1] * b];
      const ab = (x, z) => {const dx = x - o.x, dz = z - o.z;return {a: dx * ua[0] + dz * ua[1], b: dx * vb[0] + dz * vb[1]};};
      const dir = (a, b) => [ua[0] * a + vb[0] * b, 0, ua[1] * a + vb[1] * b];
      // The same frame as a right-handed basis for objects: local x = a, y up, z = sb · b.
      const sb = ua[0] * vb[1] - ua[1] * vb[0] > 0 ? 1 : -1;
      const basis = new T.Matrix4().makeBasis(new T.Vector3(ua[0], 0, ua[1]), new T.Vector3(0, 1, 0), new T.Vector3(vb[0] * sb, 0, vb[1] * sb)).setPosition(o.x, Y, o.z);
      const box = (B, a0, a1, b0, b1, y0, y1, c, bottom = false) => {
        const P = W3;
        B.quad([P(a0, b0, y1), P(a1, b0, y1), P(a1, b1, y1), P(a0, b1, y1)], c, [0, 1, 0]);
        if (bottom) B.quad([P(a0, b0, y0), P(a1, b0, y0), P(a1, b1, y0), P(a0, b1, y0)], c, [0, -1, 0]);
        B.quad([P(a0, b0, y0), P(a1, b0, y0), P(a1, b0, y1), P(a0, b0, y1)], c, dir(0, -1));B.quad([P(a0, b1, y0), P(a1, b1, y0), P(a1, b1, y1), P(a0, b1, y1)], c, dir(0, 1));
        B.quad([P(a0, b0, y0), P(a0, b1, y0), P(a0, b1, y1), P(a0, b0, y1)], c, dir(-1, 0));B.quad([P(a1, b0, y0), P(a1, b1, y0), P(a1, b1, y1), P(a1, b0, y1)], c, dir(1, 0));
      };
      return {W3, ab, dir, basis, sb, box, o, ua, vb};
    }
    const L3 = (R, a, y, b) => new T.Vector3(a, y, R.F.sb * b);// a point in the room's right-handed group

    // ---------- Every room's plan and its shell (always there: front, linings, floor, ceiling, lamps, roof, sign) ----------
    const rooms = [], floors = [], obstacles = [], visitList = visitsFor(), signSlots = [];
    const outer = builder(), inner = builder(), lamps = builder(), glassB = builder(), signB = builder(), fills = [];
    const doorOf = q => q.at(q.frame.aDoor, -(q.passage || 0) - .8);
    let current = null;
    // The west's rooms (issue #219): their tiles' street surfaces first, so the floors and the entrance slabs meet the ground
    // as it is when the tile is built near you.
    const westPreps = preps.filter(q => q.west);
    if (westPreps.length && world.west && world.west.surfaceTiles) world.west.surfaceTiles([...new Set(westPreps.map(q => q.west.k))]);
    for (const prep of preps) {
      const p = prep.p, K = KINDS[p.kind];let floorY = null, top = null;
      if (prep.west && world.west && world.west.buildingTop) top = world.west.buildingTop(prep.west.k, prep.west.i);
      if (prep.floorRel !== undefined && District && prep.patch) {const d = doorOf(prep), w = toW(d[0], d[1]);floorY = world.heightWorld(w.x, w.z) - District.height(prep.patch, d[0], d[1]) + prep.floorRel;}
      if (typeof prep.floorAt === 'function') floorY = prep.floorAt(world);// a room set by its own module (the Grefsenkollen café: the terrace's height)
      if (prep.landmark) {const c = prep.landmark.c, w = toW(c[0], c[1]);top = (world.yLocal ? world.yLocal(c[0], c[1]) : world.heightWorld(w.x, w.z)) + prep.landmark.eave;}
      else if (prep.bldg && Number.isFinite(prep.bldg.top)) top = prep.bldg.top;
      const P = plan(prep, {toWorld: (x, s) => toW(x, s), height: world.heightWorld, top, floorY});
      const R = {i: rooms.length, id: p.id, p, K, prep, plan: P, lay: P.lay, top, built: null, staff: null, open: 0, dist: Infinity};
      R.F = frameOf(R);
      // The public face of a place for other modules (issue #197 builds buying clothes and haircuts on it): kind, name, the
      // counter (where you stand), the staff's spot, the mirrors, the barber's chairs, the fitting room (world x, y, z), a prompt hook.
      const wp = q => q && (([x, y, z]) => ({x, y, z}))(R.F.W3(q.a, q.b, q.y || 0));
      R.place = {id: p.id, kind: p.kind, name: p.name, street: p.street, counter: wp({...P.lay.counter.customer, y: 0}), staffSpot: wp({...P.lay.counter.staff, y: 0}),
        mirrors: P.lay.extras.mirrors.map(m => wp(m)), chairs: P.lay.extras.chairs.map(c => ({...wp({...c, y: c.h}), face: c.face})), fitting: wp(P.lay.extras.fitting), prompt: null,
        say: (no, en) => say(R, no, en), get inside() {return current === R;},
        // Issue #197: the room's frame and plan (racks, chairs, mirrors in metres along / into the room), open now, the staff figure,
        // and moving the staff (the barber steps behind your chair) and back.
        i: R.i, area: p.area, hoursText: p.hoursText, F: R.F, lay: P.lay, W: P.W, D: P.D, open: () => openAt(p.week, new Date()), get staff() {return R.staff ? R.staff.av : null;},
        staffAt: (a, b, yaw) => {if (!R.staff) return;R.staff.av.group.position.copy(L3(R, a, 0, b));R.staff.av.group.rotation.y = yaw;R.staff.holder.updateMatrixWorld(true);},
        staffHome: () => {if (!R.staff) return;staffOff(R);}};
      rooms.push(R);floors.push(...P.floors);obstacles.push(...P.obstacles);
      shell(R);
    }
    function shell(R) {
      const {W, D, H, aDoor, half} = R.plan, F = R.F, K = R.K, [wall, floorCol] = WALLS[R.p.kind] || DEFAULT_WALL, church = !!R.prep.landmark;
      const box = (B, ...a) => F.box(B, ...a), q = (B, pts, c, want, uvs) => B.quad(pts.map(([a, b, y]) => F.W3(a, b, y)), c, want, uvs);
      // Inside: floor, linings, ceiling, lamps.
      q(inner, [[IN, .14, 0], [W - IN, .14, 0], [W - IN, D - IN, 0], [IN, D - IN, 0]], floorCol, [0, 1, 0]);
      q(inner, [[IN, .14, 0], [IN, D - IN, 0], [IN, D - IN, H], [IN, .14, H]], wall, F.dir(1, 0));
      q(inner, [[W - IN, .14, 0], [W - IN, D - IN, 0], [W - IN, D - IN, H], [W - IN, .14, H]], wall, F.dir(-1, 0));
      q(inner, [[IN, D - IN, 0], [W - IN, D - IN, 0], [W - IN, D - IN, H], [IN, D - IN, H]], wall, F.dir(0, -1));
      q(inner, [[0, 0, H], [W, 0, H], [W, D, H], [0, D, H]], church ? 0x9a7b55 : 0xe8e6e0, [0, -1, 0]);
      for (const [a, b] of R.lay.extras.lamps) box(lamps, a - .6, a + .6, b - .07, b + .07, H - .07, H - .01, LAMP_COL, true);
      if (church) {
        // The nave's front wall with the door (seen from the passage too), tall windows on both long walls.
        for (const [a0, a1] of [[0, aDoor - half], [aDoor + half, W]]) if (a1 - a0 > .02) box(inner, a0, a1, -.08, .14, -.3, H, wall);
        box(inner, aDoor - half, aDoor + half, -.08, .14, 2.3, H, wall);
        for (let b = 3; b < D - 2.5; b += 3.4) for (const [a, s] of [[IN + .02, 1], [W - IN - .02, -1]]) q(lamps, [[a, b - .55, 3], [a, b + .55, 3], [a, b + .55, Math.min(H - 1, 7.4)], [a, b - .55, Math.min(H - 1, 7.4)]], 0xbcd6ee, F.dir(s, 0));
        return;
      }
      // The street front: posts, sill (a wooden panel for pubs, stone for the bank), the fascia with the sign, glass, the slab.
      const fr = FRAME[K.front] || FRAME.glass, gTop = clamp(H - .75, 2.45, 3.0), sill = K.front === 'wood' ? .9 : K.front === 'stone' ? .7 : .12, {bg} = brandOf(R.p.name, K);
      box(outer, -.02, W + .02, -.06, .14, gTop, H, new T.Color(bg).multiplyScalar(.82).getHex());
      for (const [a0, a1] of [[0, aDoor - half], [aDoor + half, W]]) if (a1 - a0 > .02) {
        box(outer, a0, a1, -.05, .14, 0, sill, K.front === 'glass' ? fr : K.front === 'wood' ? 0x5a3a22 : 0xb5b0a6);
        q(glassB, [[a0, .04, sill], [a1, .04, sill], [a1, .04, gTop], [a0, .04, gTop]], 0xffffff, F.dir(0, -1));
      }
      q(glassB, [[aDoor - half, .04, 2.38], [aDoor + half, .04, 2.38], [aDoor + half, .04, gTop], [aDoor - half, .04, gTop]], 0xffffff, F.dir(0, -1));
      const posts = [0, W, aDoor - half, aDoor + half];
      for (const [a0, a1] of [[0, aDoor - half], [aDoor + half, W]]) {const n = Math.floor((a1 - a0) / 2.2);for (let k = 1; k <= n; k++) posts.push(a0 + (a1 - a0) * k / (n + 1));}
      for (const a of posts) box(outer, clamp(a - .05, -.02, W - .08), clamp(a + .05, .08, W + .02), -.05, .12, 0, gTop, fr);
      box(outer, -.02, W + .02, -.05, .12, gTop - .06, gTop, fr);box(outer, aDoor - half, aDoor + half, -.05, .12, 2.3, 2.38, fr);
      // The roof over the room (the building's own roof leaves the notch open) and the wall above the front (Surroundings).
      const rt = Number.isFinite(R.top) ? R.top - R.plan.floorY : null;
      if (rt !== null && rt > H + .3) q(outer, [[0, 0, rt - .03], [W, 0, rt - .03], [W, D, rt - .03], [0, D, rt - .03]], ROOF_COL, [0, 1, 0]);
      if (rt !== null && rt > H + .05) {if (R.prep.west) R.prep.west.cut.fillY = R.plan.floorY + H;else fills.push([R.prep.bldg, R.prep.frame.P0, R.prep.frame.P1, R.plan.floorY + H]);}// (the west: drawn with its tile)
      // The entrance slab: from the door down (or up) to the street.
      const {rise, rl} = R.plan, hw = half + .35, yEnd = -rise + .02;
      if (!R.prep.ownEntrance) q(outer, [[aDoor - hw, .14, .015], [aDoor + hw, .14, .015], [aDoor + hw, -rl, yEnd], [aDoor - hw, -rl, yEnd]], SLAB_COL, [0, 1, 0]);// (prep.ownEntrance: the module's own floor meets the door)
      if (!R.prep.ownEntrance) for (const [a, s] of [[aDoor - hw, -1], [aDoor + hw, 1]]) q(outer, [[a, .14, .015], [a, -rl, yEnd], [a, -rl, yEnd - .4], [a, .14, -.4]], SLAB_COL, F.dir(s, 0));
      // The sign: a slot in the sign canvas.
      const sw = Math.min(W - .5, 5.5), sh = Math.min(.62, H - gTop - .12), yc = (gTop + H) / 2;signSlots.push(R);
      R.signQuad = [[W / 2 - sw / 2, -.075, yc - sh / 2], [W / 2 + sw / 2, -.075, yc - sh / 2], [W / 2 + sw / 2, -.075, yc + sh / 2], [W / 2 - sw / 2, -.075, yc + sh / 2]];R.signAspect = sw / sh;
    }
    // ---------- The signs: one canvas for all (512 × 64 a slot), lit at night ----------
    // (issue #242: the canvas is let go once on the graphics card; paintSigns() paints it again if three.js needs it again)
    const SW = 512, SH = 64, PER = 4, AW = SW * PER, AH = SH * Math.max(1, Math.ceil(signSlots.length / PER));
    const signSlot = (R, k) => {const x = (k % PER) * SW, y = Math.floor(k / PER) * SH, w = Math.round(Math.min(SW, SH * R.signAspect));return {x0: x + (SW - w) / 2, y, w};};
    function paintSigns() {
      const atlas = document.createElement('canvas');atlas.width = AW;atlas.height = AH;const c = atlas.getContext('2d');
      signSlots.forEach((R, k) => {
        const {x0, y, w} = signSlot(R, k), {bg, fg} = brandOf(R.p.name, R.K);
        c.fillStyle = bg;c.fillRect(x0, y, w, SH);c.fillStyle = fg;c.textAlign = 'center';c.textBaseline = 'middle';
        let fs = 40;c.font = `bold ${fs}px Arial, sans-serif`;while (c.measureText(R.p.name).width > w - 16 && fs > 12) {fs -= 2;c.font = `bold ${fs}px Arial, sans-serif`;}
        c.fillText(R.p.name, x0 + w / 2, y + SH / 2 + 2);
      });
      return atlas;
    }
    signSlots.forEach((R, k) => {
      const {x0, y, w} = signSlot(R, k);
      let u0 = x0 / AW, u1 = (x0 + w) / AW;const v1 = 1 - y / AH, v0 = 1 - (y + SH) / AH;
      // Seen from the street (looking along +b), +a must run to the right: right = (−vb.z, vb.x) in the world's x, z.
      if (R.F.ua[0] * -R.F.vb[1] + R.F.ua[1] * R.F.vb[0] < 0) [u0, u1] = [u1, u0];
      signB.quad(R.signQuad.map(([a, b, yy]) => R.F.W3(a, b, yy)), 0xffffff, R.F.dir(0, -1), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    });
    const signTex = new T.CanvasTexture(paintSigns());signTex.colorSpace = T.SRGBColorSpace;signTex.anisotropy = 4;
    if (typeof window !== 'undefined' && window.TexMemory) window.TexMemory.painter(signTex, paintSigns);
    M.sign = new T.MeshStandardMaterial({map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: .25, roughness: .5});
    const meshOf = (B, mat, name, shadow = false) => {const g = B.geometry();if (!g) return null;const m = new T.Mesh(g, mat);m.name = name;m.receiveShadow = true;m.castShadow = shadow;m.userData.noMerge = true;group.add(m);return m;};
    meshOf(outer, M.outer, 'Places (fronts)', true);meshOf(inner, M.inner, 'Places (rooms)');meshOf(lamps, M.lamp, 'Places (lamps)');
    {const m = meshOf(glassB, M.glass, 'Places (glass)');if (m) {m.receiveShadow = false;m.renderOrder = 2;}}
    meshOf(signB, M.sign, 'Places (signs)');
    if (fills.length && world.facadeFills) world.facadeFills(fills);else if (world.facadeFill) for (const f of fills) world.facadeFill(...f);

    const createMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;

    // ---------- Near a place: the furniture, the goods, the door, the boards; the staff when nearer ----------
    const unit = new T.BoxGeometry(1, 1, 1);
    function textPlane(w, h, px, draw) {
      const c = document.createElement('canvas');c.width = px;c.height = Math.round(px * h / w);draw(c.getContext('2d'), c.width, c.height);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .35, roughness: .6}));m.userData.noMerge = true;return m;
    }
    const face = (m, nx, nz) => {m.rotation.y = Math.atan2(nx, nz);return m;};// a plane (facing +z) turned to face (nx, nz) in a room's group
    function build(R) {
      const {W, D, H, aDoor, half} = R.plan, F = R.F, g = new T.Group();g.name = R.p.name;
      const fb = builder(), gb = builder();
      for (const [a0, a1, b0, b1, y0, y1, c] of R.lay.boxes) {if (c === 'none') continue;F.box(c === 'glass' ? gb : fb, a0, a1, b0, b1, y0, y1, c === 'glass' ? 0xffffff : c, y0 > .02);}
      const add = (B, mat) => {const geo = B.geometry();if (!geo) return null;const m = new T.Mesh(geo, mat);m.receiveShadow = true;m.userData.noMerge = true;g.add(m);return m;};
      add(fb, M.inner);add(gb, M.glass);
      const local = new T.Group();local.matrixAutoUpdate = false;local.matrix.copy(F.basis);g.add(local);
      const goods = R.lay.goods;
      if (goods.length) {
        const im = new T.InstancedMesh(unit, M.goods, goods.length), m4 = new T.Matrix4(), cc = new T.Color();
        goods.forEach(([a, b, y, w, h, d, c], k) => {m4.makeScale(w, h, d).setPosition(a, y + h / 2, F.sb * b);im.setMatrixAt(k, m4);im.setColorAt(k, cc.set(c));});
        im.instanceMatrix.needsUpdate = true;if (im.instanceColor) im.instanceColor.needsUpdate = true;im.computeBoundingSphere();im.userData.noMerge = true;local.add(im);
      }
      // The door: two sliding glass leaves, or a wooden leaf that swings in.
      const leaves = [];
      if (R.K.front === 'glass') for (const s of [-1, 1]) {
        const leaf = new T.Group(), pane = new T.Mesh(new T.PlaneGeometry(half - .02, 2.28), M.glass), rim = new T.Mesh(new T.BoxGeometry(half, .06, .05), M.frame), side = new T.Mesh(new T.BoxGeometry(.05, 2.28, .05), M.frame);
        pane.position.y = 1.15;rim.position.y = 2.27;side.position.set(-s * (half / 2 - .03), 1.14, 0);leaf.add(pane, rim, side);leaf.position.set(aDoor + s * half / 2, 0, F.sb * .07);local.add(leaf);leaves.push({o: leaf, s, base: aDoor + s * half / 2});
      } else {
        const hinge = new T.Group(), door = new T.Mesh(new T.BoxGeometry(2 * half - .04, 2.28, .06), M.wood);door.position.set(half - .02, 1.14, 0);hinge.add(door);
        hinge.position.set(aDoor - half + .02, 0, F.sb * .03);local.add(hinge);leaves.push({o: hinge, swing: true});
      }
      // The menu board behind the counter, the opening-hours plate by the door.
      const cnt = R.lay.counter, st = cnt.staff, cu = cnt.customer;
      if (R.K.menu && !R.K.church) {
        const items = R.K.menu, bw = Math.min(1.5, W - 1), bh = Math.min(1.0, H - 2.2);
        const board = textPlane(bw, bh, 512, (c, w, h) => {
          c.fillStyle = '#1d1f22';c.fillRect(0, 0, w, h);c.fillStyle = '#ffffff';c.font = `bold ${h * .1}px Arial, sans-serif`;c.textAlign = 'center';c.fillText(R.p.name, w / 2, h * .13);
          c.font = `${Math.min(h * .075, h * .8 / (items.length + 1))}px Arial, sans-serif`;
          items.forEach((it, k) => {const yy = h * .27 + k * h * .72 / Math.max(5, items.length);c.textAlign = 'left';c.fillText(it.name, w * .06, yy);c.textAlign = 'right';c.fillText(it.price ? `${it.price},-` : 'gratis', w * .94, yy);});
        });
        const da = st.a - cu.a, db = st.b - cu.b;let pos, n;
        if (Math.abs(db) >= Math.abs(da) && db > 0) {pos = [clamp(st.a, IN + bw / 2, W - IN - bw / 2), D - IN - .03];n = [0, -1];}
        else if (Math.abs(da) > Math.abs(db)) {pos = da > 0 ? [W - IN - .03, clamp(st.b, IN + bw / 2, D - IN - bw / 2)] : [IN + .03, clamp(st.b, IN + bw / 2, D - IN - bw / 2)];n = [da > 0 ? -1 : 1, 0];}
        else {const left = st.a < W / 2;pos = [left ? IN + .03 : W - IN - .03, clamp(st.b + 1.6, 1.4, D - 1)];n = [left ? 1 : -1, 0];}
        board.position.copy(L3(R, pos[0], Math.min(H - bh / 2 - .25, 2.1), pos[1]));face(board, n[0], F.sb * n[1]);local.add(board);
      }
      {
        const lines = R.p.hoursText ? R.p.hoursText.split(' · ') : [], plate = textPlane(.44, .58, 256, (c, w, h) => {
          c.fillStyle = '#f7f5ef';c.fillRect(0, 0, w, h);c.fillStyle = '#16191d';c.textAlign = 'center';c.font = `bold ${h * .065}px Arial, sans-serif`;
          const words = R.p.name.split(' ');let ln = '', y = h * .1;for (const wd of words) {if (c.measureText(ln + ' ' + wd).width > w * .9 && ln) {c.fillText(ln, w / 2, y);y += h * .075;ln = wd;} else ln = ln ? ln + ' ' + wd : wd;}c.fillText(ln, w / 2, y);
          c.font = `${h * .05}px Arial, sans-serif`;c.fillText(R.K.label, w / 2, y + h * .07);c.font = `bold ${h * .05}px Arial, sans-serif`;c.fillText('Åpningstider', w / 2, y + h * .17);
          c.font = `${h * .05}px Arial, sans-serif`;lines.forEach((t, k) => c.fillText(t, w / 2, y + h * (.25 + k * .07)));if (R.p.street) c.fillText(R.p.street, w / 2, h * .95);
        });
        if (R.prep.landmark) {
          const pa = clamp(aDoor + half + .9, .5, W - .5), pb = -(R.prep.passage || 0) - .6;plate.position.copy(L3(R, pa, 1.5, pb));face(plate, 0, -F.sb);local.add(plate);
          const post = new T.Mesh(new T.BoxGeometry(.06, 1.25, .06), M.frame);post.position.copy(L3(R, pa, .62, pb - .04));local.add(post);
        } else {const pa = aDoor + half + .5 < W - .3 ? aDoor + half + .5 : aDoor - half - .5;plate.position.copy(L3(R, pa, 1.5, -.075));face(plate, 0, -F.sb);local.add(plate);}
      }
      g.updateMatrixWorld(true);group.add(g);
      R.built = {g, leaves};R.open = -1;
    }
    function drop(R) {
      if (!R.built) return;group.remove(R.built.g);
      R.built.g.traverse(o => {if (o.geometry && o.geometry !== unit) o.geometry.dispose();if (o.material && o.material.map && o.material !== M.sign) {o.material.map.dispose();o.material.dispose();}});
      R.built = null;
    }
    function staffOn(R) {
      if (R.staff || !avatars) return;const st = R.lay.counter.staff, cu = R.lay.counter.customer, F = R.F, shirt = new T.Color(brandOf(R.p.name, R.K).bg).getHex();
      const av = avatars.avatar(3 + (R.i % 5), R.K.staff, shirt === 0xffffff ? 0x2f4a34 : shirt);
      const holder = new T.Group();holder.matrixAutoUpdate = false;holder.matrix.copy(F.basis);
      av.group.position.copy(L3(R, st.a, 0, st.b));const d = L3(R, cu.a - st.a, 0, cu.b - st.b);av.group.rotation.y = Math.atan2(d.x, d.z);av.group.userData.noMerge = true;av.pose({stance: 'stand'});
      holder.add(av.group);group.add(holder);holder.updateMatrixWorld(true);R.staff = {av, holder};
      if (hooks.dress) hooks.dress(av, R.place);// a look of their own (issue #197)
    }
    function staffOff(R) {if (!R.staff) return;group.remove(R.staff.holder);R.staff.av.dispose();R.staff = null;}
    function say(R, no, en) {if (R.staff && no) R.staff.av.say(no);if (en && hooks.notice) hooks.notice(en, 4);}

    // ---------- Where you are ----------
    function roomAt(x, z, feet) {
      for (const R of rooms) {
        const {a, b} = R.F.ab(x, z);if (a < 0 || a > R.plan.W || b < 0 || b > R.plan.D) continue;
        if (feet === undefined || (feet > R.plan.floorY - .6 && feet < R.plan.floorY + Math.min(R.plan.H, 3))) return R;
      }
      return null;
    }
    const inside = (x, z, feet) => !!roomAt(x, z, feet);
    function lampAt(x, z, feet) {const R = roomAt(x, z, feet);if (!R) return null;const [lx, ly, lz] = R.F.W3(R.plan.W / 2, R.plan.D / 2, Math.min(R.plan.H, 4) - .35);return {x: lx, y: ly, z: lz, power: R.prep.landmark ? 7 : 4.5, reach: Math.max(8, Math.hypot(R.plan.W, R.plan.D) + 2)};}
    function placeName(x, z, feet) {const R = roomAt(x, z, feet);return R ? `${R.p.name}${R.p.street && !R.p.name.includes(R.p.street) ? ', ' + R.p.street : ''}` : null;}
    const shopOf = R => R.shop || (R.shop = {id: R.id, name: R.p.name, place: R.place, say: t => say(R, t)});
    const shopAt = pl => {const R = roomAt(pl.x, pl.z, pl.feet);return R && R.K.shop ? shopOf(R) : null;};

    // ---------- The counter, the shelves, the cash machine, the seats ----------
    const KR = v => hooks.kr ? hooks.kr(v) : `${Math.round(v)} kr`;
    function prompt(player) {
      const R = roomAt(player.x, player.z, player.feet);if (!R) return null;
      const {a, b} = R.F.ab(player.x, player.z), lay = R.lay, cu = lay.counter.customer, K = R.K, near = (p, r) => Math.hypot(a - p.a, b - p.b) < r;
      if (typeof R.place.prompt === 'function') {const t = R.place.prompt(player, R.place, {a, b});if (t) return t;}
      if (near(cu, 1.15)) {
        if (K.shop) {
          const s = shopOf(R), mine = hooks.basket ? hooks.basket(s) : [], total = mine.reduce((t, x) => t + x.price, 0);
          return mine.length ? {text: `□ Pay ${KR(total)} (${mine.length} item${mine.length > 1 ? 's' : ''})`, act: () => hooks.payAt(s)} : {text: '□ Talk to the cashier', act: () => say(R, 'Hei! Ta det du trenger fra hyllene.', 'The cashier: "Take what you need from the shelves and pay here."')};
        }
        if (K.church) return {text: '□ Light a candle (10 kr)', act: () => buy(R, K.menu[0])};
        if (K.menu) return {text: `□ Order at the counter · ${R.p.name}`, act: () => openMenu(R)};
        if (K.hook) return {text: `□ Talk to the ${K.staff.toLowerCase()}`, act: () => say(R, 'Hei! Bare se deg rundt.', R.p.kind === 'barber' ? 'The barber: "Have a seat, I will be with you in a moment."' : 'The shop assistant: "Just have a look round – the fitting room is at the back."')};
      }
      if (K.shop) for (const sp of lay.spots) {
        const list = (hooks.products ? hooks.products() : []).filter(x => x.where === (sp.id === 'fridge' ? 'fridge' : 'shelf'));if (!list.length) continue;
        let t = -1;
        if (sp.id === 'fridge') {if (b > sp.b - 1.1 && b < sp.b && a > sp.a0 && a < sp.a1) t = (a - sp.a0) / (sp.a1 - sp.a0);}
        else if (Math.abs(a - sp.a) < .55 && b > sp.b0 && b < sp.b1) t = (b - sp.b0) / (sp.b1 - sp.b0);
        if (t < 0) continue;const pr = list[Math.min(list.length - 1, Math.floor(t * list.length))];
        return {text: `□ Take ${pr.name} – ${KR(pr.price)}`, act: () => hooks.take && hooks.take(shopOf(R), pr, pr.price)};
      }
      if (lay.extras.atm && near(lay.extras.atm, .9)) return {text: '□ Cash machine: show my balance', act: () => {sfx('beep');hooks.notice && hooks.notice(`${R.p.name} · Your balance: ${KR(hooks.money ? hooks.money() : 0)}`, 4);}};
      let best = null, bd = .8;lay.seats.forEach((s, k) => {const d = Math.hypot(a - s.a, b - s.b);if (d < bd) {bd = d;best = k;}});
      if (best !== null) {
        const s = lay.seats[best], id = 20000 + R.i * 64 + best;
        if (hooks.sitTaken && hooks.sitTaken(id)) return {text: 'Someone is sitting there', act: () => {}};
        return {text: s.pew ? '□ Sit in the pew' : '□ Sit down', act: () => sitAt(R, s, id)};
      }
      return null;
    }
    function sitAt(R, s, id) {
      const F = R.F, [x, y, z] = F.W3(s.a, s.b, s.h - .05), fd = [Math.sin(s.face), Math.cos(s.face)], d = F.dir(fd[0], fd[1]), [sx, , sz] = F.W3(s.a - fd[0] * .6, s.b - fd[1] * .6, 0);
      if (hooks.sit) hooks.sit({id, x, y, z, yaw: Math.atan2(-d[0], -d[2]), pitch: -.12, note: `Sitting in ${R.p.name} · □ stand up`, stand: {x: sx, z: sz, y: R.plan.floorY}});
    }
    const subOf = it => it.group ? `Alcohol · +${it.drunk} s drunk` : it.bag ? 'Goes into your bag' : it.eat ? `Eat or drink it now · −${it.eat} s drunk` : it.atm ? 'Your money' : it.parcel ? 'Is there one for you?' : '';
    function openMenu(R) {
      const K = R.K;
      hooks.menu.show({title: () => `${K.glyph} ${R.p.name} · ${KR(hooks.money ? hooks.money() : 0)}`,
        note: () => `${R.p.hoursText || ''}${openAt(R.p.week, new Date()) ? '' : ' · closed now'}${K.bar ? ' · beer and wine from 06, spirits from 13' : K.monopolet ? ' · by law: weekdays to 18, Saturdays to 16' : ''}`,
        items: () => K.menu.map(it => ({label: `${it.name} · ${it.price ? KR(it.price) : 'free'}`, sub: subOf(it), act: () => buy(R, it), keep: true})).concat([{label: 'Close', act: () => {}}])});
    }
    function buy(R, it) {
      const K = R.K, now = new Date(), drunk = hooks.drunk ? hooks.drunk() : 0;
      if (!openAt(R.p.week, now) && !it.atm) {say(R, 'Beklager, vi har stengt nå.', `${R.p.name} is closed now (${R.p.hoursText}).`);sfx('locked');return;}
      if (K.bar) {
        const r = serving(R.p.week, now, it, drunk);
        if (!r.ok) {const ln = {hours: [it.group === 3 ? 'Brennevin serverer vi først fra klokka 13.' : 'Skjenkingen er stengt nå.', it.group === 3 ? 'No spirits before 13:00 (alcohol act § 4-4, Oslo).' : 'No alcohol served between 03:00 and 06:00 (alcohol act § 4-4).'], drunk: ['Nei du, nå har du fått nok. Vil du ha en brus?', 'The bartender will not serve you: you are obviously drunk (alcohol act § 8-11).'], closed: ['Vi har stengt.', 'The pub is closed.']}[r.why];say(R, ln[0], ln[1]);sfx('locked');return;}
      }
      if (K.monopolet && !it.free) {
        const r = monopolet(R.p.week, now);
        if (!r.ok) {const ln = {sunday: ['Vi har stengt på søndager.', 'Vinmonopolet never sells on Sundays (alcohol act § 3-7).'], law: ['Salget er stengt for i dag.', 'Vinmonopolet sells weekdays 08.30–18 and Saturdays 08.30–16 (alcohol act § 3-7).'], closed: ['Vi har stengt nå.', `Closed now (${R.p.hoursText}).`]}[r.why];say(R, ln[0], ln[1]);sfx('locked');return;}
        if (drunk >= DRUNK_LIMIT) {say(R, 'Beklager, jeg kan ikke selge til deg nå.', 'Vinmonopolet will not sell to someone who is obviously drunk (alcohol act § 8-11).');sfx('locked');return;}
      }
      if (it.atm) {hooks.notice && hooks.notice(`Your balance: ${KR(hooks.money ? hooks.money() : 0)}`, 4);return;}
      if (it.parcel) {
        if (hooks.hasBag && hooks.hasBag('pakke')) {say(R, 'Du har allerede en pakke.', 'Open the parcel in your bag first (D-pad ↓).');return;}
        if (Math.random() < .35) {say(R, 'Beklager, det er ingen pakke til deg i dag.', 'No parcel for you today. Try another day.');return;}
        if (hooks.bag) hooks.bag('pakke');say(R, 'Værsågod, her er pakken din.', 'A parcel for you – it is in your bag (D-pad ↓ to open it).');return;
      }
      if (it.price > 0 && !(hooks.pay && hooks.pay(it.price))) {say(R, 'Kortet ble avvist.', `Card declined: ${it.name} costs ${KR(it.price)}.`);sfx('locked');return;}
      sfx(it.price ? 'register' : 'click');
      if (it.hook && hooks.special && hooks.special(it.hook, R.p)) {if (hooks.menu && hooks.menu.close) hooks.menu.close();return;}// Tøyenbadet: into the pool hall (issue #253)
      if (it.bag) {if (hooks.bag) hooks.bag(it.bag);say(R, 'Takk skal du ha!', `${it.name} is in your bag (D-pad ↓).`);return;}
      if (it.drunk) {if (hooks.drink) hooks.drink({name: it.name, drunk: it.drunk, group: it.group});say(R, 'Skål!');return;}
      if (it.eat && hooks.eat) hooks.eat(it.name, it.eat);
      if (it.pant && hooks.pant) hooks.pant();
      say(R, 'Takk!', it.line || `${it.name}${it.price ? ` – ${KR(it.price)}` : ''}.`);
    }

    // ---------- Visits (saved) ----------
    function visitsFor() {const none = {getItem: () => null, setItem() {}};try {return visits(typeof localStorage !== 'undefined' ? localStorage : none);} catch {return visits(none);}}
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('haarklous-progress', () => visitList.reload());

    // ---------- Every frame ----------
    let sweepT = 0;
    function tick(dt, camera, player) {
      const night = hooks.lights ? hooks.lights() : 0;glow.value = .06 + .32 * night;M.sign.emissiveIntensity = .22 + .85 * night;M.lamp.emissiveIntensity = .55 + .6 * night;
      const cx = camera.position.x, cz = camera.position.z;
      if ((sweepT -= dt) <= 0) {
        sweepT = .35;let want = null, wd = BUILD_NEAR;
        for (const R of rooms) {
          const [x, , z] = R.F.W3(R.plan.W / 2, R.plan.D / 2, 0), d = Math.hypot(x - cx, z - cz);R.dist = d;
          if (R.built && d > DROP_FAR) drop(R);else if (!R.built && d < wd) {wd = d;want = R;}
          if (R.staff && d > STAFF_FAR) staffOff(R);else if (!R.staff && R.built && d < STAFF_NEAR) staffOn(R);
        }
        if (want) build(want);
      }
      const R = player && player.mode === 'foot' ? roomAt(player.x, player.z, player.feet) : null;
      if (R !== current) {
        if (R && R.F.ab(player.x, player.z).b > .5) {
          current = R;
          if (visitList.add(R.id) && hooks.visited) hooks.visited(R.place, visitList.count, rooms.length);
          if (!R.K.shop && !R.K.church) say(R, 'Hei!');
        } else if (!R) current = null;
      }
      for (const Q of rooms) {
        if (!Q.built) continue;
        const [dx, , dz] = Q.F.W3(Q.plan.aDoor, -(Q.prep.passage || 0), 0), d = player ? Math.hypot(player.x - dx, player.z - dz) : 99, want = d < 3.2 ? 1 : 0;
        if (Q.open !== want) {
          Q.open = Q.open < 0 ? want : clamp(Q.open + Math.sign(want - Q.open) * dt * 2.5, 0, 1);
          for (const l of Q.built.leaves) {if (l.swing) l.o.rotation.y = -Q.F.sb * Q.open * 1.45;else l.o.position.x = l.base + l.s * Q.plan.half * .9 * Q.open;}
          Q.built.g.updateMatrixWorld(true);
        }
        if (Q.staff) Q.staff.av.update(dt, camera);
      }
    }
    // A line in the big map's legend (added the first time the map asks for the icons).
    const legend = () => {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.places-legend')) return;
      const s = document.createElement('span');s.className = 'places-legend';
      s.innerHTML = '<i class="lg" style="background:#8d6e63"></i>Shops, cafés, pubs and churches you can walk into (✓ = visited; zoom in for the name)';
      box.insertBefore(s, box.querySelector('small'));
    };
    const poi = () => {legend();return rooms.map(R => {const d = R.prep.at(R.plan.aDoor, 1.5);return {x: d[0], s: d[1], color: R.K.colour, label: `${R.p.name} · ${R.K.label}${visitList.has(R.id) ? ' ✓' : ''}`, glyph: R.K.glyph, zoomLabel: 2.5};});};
    const keepClear = () => rooms.map(R => {const [x, , z] = R.F.W3(R.plan.aDoor, -(R.prep.passage || 0) - 1.5, 0);return {x, z, r: 3};});
    return {group, floors, obstacles, hitboxes: [], rooms, visits: visitList, roomAt, inside, lampAt, placeName, shopAt, prompt, tick, poi, keepClear, build, drop, openMenu, buy, sitAt,
      get current() {return current;}, places: () => rooms.map(R => R.place),
      stats: () => ({rooms: rooms.length, built: rooms.filter(R => R.built).length, staff: rooms.filter(R => R.staff).length, signs: signSlots.length, fills: fills.length, createMs: Math.round(createMs)})};
  }

  const create = opts => createRooms(opts);
  return {KINDS, KIND_IDS, PRODUCTS, PARCEL, C, DAYS, hours, openAt, hoursText, monopolet, serving, DRUNK_LIMIT, decode, edgeOf, notchFor, cut, churchFrame, churchPassage, lowerGround, frameAt, prepare, prepareWest, layout, plan, visits, VISIT_KEY, hash, IN, DW, BRAND, brandOf, create};
});

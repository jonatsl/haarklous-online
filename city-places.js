/* Four real city places made playable (issue #254, ideas 3, 8, 12, 13): the pure part (Node-tested in tests/city-places.test.cjs).
 *   Trains: Oslo S as a fast-travel hub. STATIONS (the real stations inside the map, OpenStreetMap railway=station / halt nodes),
 *     LINES (Vy's local trains and Flytoget, simplified), trips(from), departures(ms, from, n), rideSeconds(trip), fare(trip).
 *   Penalties at Ullevaal stadion: GOAL, shotOutcome(shot, keeper, rnd), keeperDive(history, rnd), aiShot(rnd, level),
 *     saveOutcome(dive, shot, timing, rnd), Shootout (five shots, then five in goal, then sudden death), matchDay(ms).
 *   Akershus festning: GHOST.stops (the walk's stops: where, a history line, a legend line, the scare), isNight(day).
 *   The Botanical garden: GARDEN.trees (named trees to find), GARDEN.palm (the palm house).
 *   MUNCH: PAINT (brushes, colours), outline(scale) -> line strokes of our own simple drawing (a figure on a bridge, not a copy).
 *   Saves: readSave(store) / writeSave(store, save) under STORE (versioned).
 * Local map frame: x east, s south, metres from Haarklous plass 17A (59.936404 N, 10.776657 E).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CityPlaces = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const STORE = 'haarklous-cityplaces-v1';

  // ---------------- Oslo time (summer time from the last Sunday of March to the last Sunday of October, 01:00 UTC) ----------------
  function osloOffset(ms) {
    const y = new Date(ms).getUTCFullYear(), lastSun = m => {const d = new Date(Date.UTC(y, m + 1, 0, 1));d.setUTCDate(d.getUTCDate() - d.getUTCDay());return d.getTime();};
    return ms >= lastSun(2) && ms < lastSun(9) ? 2 * 3600e3 : 3600e3;
  }
  const oslo = ms => new Date(ms + osloOffset(ms));// read with getUTC…
  const hhmm = ms => {const d = oslo(ms);return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;};

  // ---------------- Trains ----------------
  // The stations (OSM nodes): at = the station; out = where you come out on the street (the arrival spot, local x, s), face = a
  // point you look at when you arrive. Nationaltheatret's platforms are deep under Karl Johan: you come up by the Stortingsgata exit.
  const STATIONS = [
    {id: 'oslos', name: 'Oslo S', at: [-1312, 2825], out: [-1462, 2832], face: [-1500, 2828]},
    {id: 'nth', name: 'Nationaltheatret', at: [-2590, 2399], out: [-2566, 2372], face: [-2600, 2350]},
    {id: 'skoyen', name: 'Skøyen', at: [-5474, 1556], out: [-5462, 1540], face: [-5440, 1500]},
    {id: 'lysaker', name: 'Lysaker', at: [-7789, 2556], out: [-7776, 2540], face: [-7740, 2520]},
    {id: 'stabekk', name: 'Stabekk', at: [-9443, 3157], out: [-9430, 3140], face: [-9400, 3120]},
    {id: 'hovik', name: 'Høvik', at: [-10845, 3948], out: [-10832, 3932], face: [-10800, 3910]},
    {id: 'bryn', name: 'Bryn', at: [2386, 3119], out: [2398, 3102], face: [2420, 3080]},
    {id: 'alna', name: 'Alna', at: [3269, 444], out: [3280, 428], face: [3300, 400]},
    {id: 'nyland', name: 'Nyland', at: [5253, -802], out: [5262, -818], face: [5290, -840]},
    {id: 'grefsen', name: 'Grefsen', at: [211, -602], out: [222, -616], face: [240, -640]},
    {id: 'kjelsas', name: 'Kjelsås', at: [355, -3302], out: [366, -3316], face: [390, -3340]}
  ];
  const ST = Object.fromEntries(STATIONS.map(s => [s.id, s]));
  // Lines from Oslo S: stops in order with the real minutes from Oslo S (rounded). fly: Flytoget (the fast one, few stops).
  const LINES = [
    {id: 'L1w', name: 'L1', to: 'Spikkestad', colour: '#e5372c', track: 4, every: 15, at: 5, stops: [['nth', 3], ['skoyen', 7], ['lysaker', 10], ['stabekk', 13], ['hovik', 15]]},
    {id: 'L1e', name: 'L1', to: 'Lillestrøm', colour: '#e5372c', track: 5, every: 15, at: 12, stops: [['bryn', 6], ['alna', 9], ['nyland', 12]]},
    {id: 'R30', name: 'R30', to: 'Gjøvik', colour: '#61a83d', track: 2, every: 30, at: 15, stops: [['grefsen', 9], ['kjelsas', 13]]},
    {id: 'FLYw', name: 'FLY', to: 'Drammen', colour: '#8b8f96', track: 13, every: 20, at: 7, fly: true, stops: [['nth', 3], ['skoyen', 6], ['lysaker', 8]]},
    {id: 'FLYa', name: 'FLY', to: 'Oslo lufthavn', colour: '#8b8f96', track: 13, every: 10, at: 0, fly: true, stops: [['airport', 19]]}
  ];
  const AIRPORT = {id: 'airport', name: 'Oslo lufthavn (Gardermoen)'};
  const FARE = {ruter: 46, flyTown: 110, flyAirport: 230};// kr: Ruter's zone 1 ticket (Oslo and Bærum), Flytoget in town / to the airport (about)
  // Every trip from a station: the lines through it, each later or earlier stop (a ride back toward Oslo S goes the other way).
  function trips(from) {
    const out = [];
    for (const L of LINES) {
      const path = [['oslos', 0], ...L.stops], i = path.findIndex(p => p[0] === from);if (i < 0) continue;
      path.forEach((p, j) => {
        if (j === i) return;if (p[0] === 'airport' && j < i) return;
        if (out.some(t => t.to === p[0] && (t.fly === !!L.fly))) return;// one entry per destination and kind (the first line wins)
        const via = (j > i ? path.slice(i + 1, j) : path.slice(j + 1, i).reverse()).map(q => q[0]);
        out.push({line: L.id, name: L.name, fly: !!L.fly, colour: L.colour, track: L.track, from, to: p[0], toName: p[0] === 'airport' ? AIRPORT.name : ST[p[0]].name, via, min: Math.abs(p[1] - path[i][1]), airport: p[0] === 'airport'});
      });
    }
    return out.sort((a, b) => (a.fly - b.fly) || a.min - b.min);
  }
  const fare = t => t.fly ? (t.airport ? FARE.flyAirport : FARE.flyTown) : FARE.ruter;
  // The ride in the game: Flytoget is quicker (it does not stop between), about 0.7 s a real minute, 5–14 s.
  const rideSeconds = t => clamp(t.min * (t.fly ? .45 : .75) + (t.fly ? 2 : 3) + (t.via.length * (t.fly ? 0 : .6)), 5, 14);
  // Departures from Oslo S (the board): the next n trains on the clock (each line every `every` minutes from :at).
  function departures(ms, n = 8) {
    const d = oslo(ms), minOfDay = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60, base = ms - minOfDay * 60e3, out = [];
    for (const L of LINES) {
      let m = Math.ceil((minOfDay - L.at) / L.every) * L.every + L.at;
      for (let k = 0; k < 4; k++, m += L.every) out.push({line: L.id, name: L.name, to: L.to, fly: !!L.fly, colour: L.colour, track: L.track, ms: base + m * 60e3, time: hhmm(base + m * 60e3), via: L.stops.slice(0, 3).map(s => s[0] === 'airport' ? 'Gardermoen' : ST[s[0]].name)});
    }
    return out.sort((a, b) => a.ms - b.ms).slice(0, n);
  }
  // The next departure of a line from a station (for a ticket's time).
  function nextFrom(ms, lineId, from) {
    const L = LINES.find(l => l.id === lineId);if (!L) return ms;
    const off = from === 'oslos' ? 0 : ((L.stops.find(s => s[0] === from) || [0, 0])[1]);
    const d = oslo(ms), minOfDay = d.getUTCHours() * 60 + d.getUTCMinutes(), base = ms - (minOfDay * 60 + d.getUTCSeconds()) * 1e3 - d.getUTCMilliseconds();
    const m = Math.ceil((minOfDay - L.at - off) / L.every) * L.every + L.at + off;
    return base + m * 60e3;
  }

  // ---------------- Penalties ----------------
  // The goal mouth in the goal's frame: u across (-3.66 left post … +3.66 right post, seen from the penalty spot), h up (0 … 2.44).
  const GOAL = {w: 7.32, h: 2.44, spot: 11, post: .06};
  const sideOf = u => u < -1.1 ? 0 : u > 1.1 ? 2 : 1;// 0 left, 1 middle, 2 right (seen from the spot)
  // The keeper reads you: each side's weight is 1 + 1.6 × the times you shot there (the last shot counts twice). rnd() in [0, 1).
  function keeperDive(history, rnd = Math.random) {
    const w = [1, .7, 1];
    history.forEach((s, i) => {w[s] += 1.6 * (i === history.length - 1 ? 2 : 1);});
    const sum = w[0] + w[1] + w[2];let r = rnd() * sum;const side = r < w[0] ? 0 : r < w[0] + w[1] ? 1 : 2;
    return {side, high: rnd() < .35};
  }
  // A shot: {u, h} where it was aimed, power 0..1 (the meter), sweet = how close the release was to the green (0 = perfect, 1 = way off).
  // The ball's real target: the aim plus scatter (more when the timing is off or the power high), over the bar when too hard.
  function shotFlight(shot, rnd = Math.random) {
    const sweet = clamp(shot.sweet ?? .2, 0, 1), p = clamp(shot.power, 0, 1), spread = .12 + sweet * 1.1 + Math.max(0, p - .85) * 2.2;
    const g = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;// about -1 … 1, most near 0
    const u = shot.u + g() * spread, h = Math.max(0, shot.h + g() * spread * .6 + Math.max(0, p - .88) * 9);
    const speed = 14 + p * 16;// m/s
    return {u, h, speed, time: GOAL.spot / speed};
  }
  function shotOutcome(flight, dive, rnd = Math.random) {
    const {u, h, speed} = flight, au = Math.abs(u);
    if (au > GOAL.w / 2 + GOAL.post + .11) return 'wide';
    if (h > GOAL.h + GOAL.post + .11) return 'over';
    if (au > GOAL.w / 2 - .11 || h > GOAL.h - .11) return 'post';
    // The keeper: in the middle he covers about ±1.3 m; diving to a side, 0.8 to 3.3 m that way (less high up and against a hard shot).
    const side = sideOf(u), slow = clamp((30 - speed) / 16, 0, 1), reach = 2.4 + slow * .9 - (h > 1.6 ? .5 : 0);
    let saved = false;
    if (dive.side === 1) saved = au < 1.0 + slow * .5 && h < 2.1;
    else if (dive.side === side || (side === 1 && Math.abs(u) < 1.6)) {
      const dir = dive.side === 0 ? -1 : 1, along = u * dir;
      saved = along > .2 && along < reach && (dive.high ? h > .5 : h < 1.6 || along < 2);
    }
    if (saved && slow < .25 && au > 2.7) saved = rnd() < .45;// a hard shot near the post: a fingertip, or not
    return saved ? 'save' : 'goal';
  }
  // The other team's taker: a corner chosen at random, a little better with the level (0 … 2); tell = which way his run-up leans.
  function aiShot(rnd = Math.random, level = 1) {
    const side = Math.floor(rnd() * 3), u = side === 1 ? (rnd() - .5) * 1.6 : (side === 0 ? -1 : 1) * (1.9 + rnd() * (1.2 + level * .2));
    const h = rnd() < .4 ? 1.3 + rnd() * .9 : .15 + rnd() * .5, tell = rnd() < .62 ? side : Math.floor(rnd() * 3);
    return {side, u, h, tell, speed: 20 + level * 3 + rnd() * 5};
  }
  // You in goal: dive {side 0 | 1 | 2, t: seconds before (-) / after (+) the kick}; too early and a good taker goes the other way.
  function saveOutcome(dive, shot, rnd = Math.random) {
    if (!dive) return Math.abs(shot.u) < .7 && shot.h < 1.8 ? 'save' : 'goal';
    let target = shot;
    if (dive.t < -.32 && rnd() < .7) {const other = dive.side === 0 ? 2 : 0;target = {...shot, side: other, u: (other === 0 ? -1 : 1) * Math.abs(shot.u || 2.2)};}
    if (dive.side !== target.side) return Math.abs(target.u) < .55 && target.h < 1.2 && dive.side !== 1 ? (rnd() < .3 ? 'save' : 'goal') : 'goal';
    const late = dive.t > .18 ? (dive.t - .18) * 4 : 0, corner = Math.abs(target.u) > 2.9 ? .35 : 0, high = target.h > 1.8 ? .2 : 0;
    return rnd() < clamp(.9 - late - corner - high, .08, .92) ? 'save' : 'goal';
  }
  // The shoot-out: five shots, then five saves; level after that: sudden death (one each) up to 5 times.
  class Shootout {
    constructor() {this.you = [];this.them = [];this.phase = 'shoot';this.history = [];this.done = false;}
    get round() {return this.phase === 'shoot' ? this.you.length : this.them.length;}
    scored(a) {return a.filter(r => r === 'goal').length;}
    get score() {return [this.scored(this.you), this.scored(this.them)];}
    get saves() {return this.them.filter(r => r !== 'goal').length;}
    shot(result, side) {if (this.done || this.phase !== 'shoot') return this.done;this.you.push(result);if (side !== undefined) this.history.push(side);return this.check();}
    faced(result) {if (this.done || this.phase !== 'save') return this.done;this.them.push(result);return this.check();}
    check() {
      const [a, b] = this.score, ny = this.you.length, nt = this.them.length;
      const finish = () => {this.done = true;this.phase = 'over';};
      if (ny < 5) return false;
      if (ny === 5 && nt < 5) {const left = 5 - nt;if (b > a || b + left < a) finish();else this.phase = 'save';return this.done;}// they cannot catch up / have passed you
      if (ny === nt) {if (a !== b || ny >= 10) finish();else this.phase = 'shoot';}// sudden death: one each
      else this.phase = 'save';
      return this.done;
    }
    get won() {const [a, b] = this.score;return this.done && a > b;}
    get suddenDeath() {return this.you.length > 5 || this.them.length > 5;}
  }
  // Match day at Ullevaal: Saturdays and Sundays, 12–22 Oslo time (a simple calendar; the crowd is there whenever you play).
  function matchDay(ms) {const d = oslo(ms), wd = d.getUTCDay(), h = d.getUTCHours();return (wd === 0 || wd === 6) && h >= 12 && h < 22;}
  // OSM: the pitch (way 181769523) is 110 × 71 m, its long side along u; the stadium (way 43222619) reaches about ±95 m along u, ±77 m across.
  // The gate: the open north-east corner (by Sognsveien and the metro), where the stands are cut away.
  const STADIUM = {name: 'Ullevaal stadion', c: [-2361.3, -1417.9], u: [.939, -.344], L: 105, W: 68, gate: [-2265, -1387]};

  // ---------------- Akershus festning: the ghost walk (night) and the history walk (day) ----------------
  // Stops at the real places (OSM): the legends are the well-known ones, told short; the scare is small and friendly.
  const GHOST = {
    name: 'Akershus festning',
    start: [-2126, 3312],
    stops: [
      {id: 'gate', name: 'The fortress gate', at: [-2126, 3312], scare: null,
        day: 'King Håkon V began the castle about 1299. It has been a royal home, a prison, a fortress and is still used by the Armed Forces.',
        night: 'Welcome, lantern bearer. The walls are more than 700 years old, and some of the people who lived here never quite left.'},
      {id: 'hoiland', name: 'The old prison', at: [-2206, 3256], scare: 'laugh',
        day: 'From the 1600s the fortress was also a prison: the "slaveriet", where prisoners in chains did hard work.',
        night: 'Ole Høiland, the master thief everyone loved to hear about, was a prisoner here and got out more than once. Some say you can still hear him laugh as he slips away.'},
      {id: 'yard', name: 'The castle walls', at: [-2222, 3292], scare: 'cloak',
        day: 'Behind these walls are the castle’s halls and its church; the kings and queens of Norway rest in the Royal Mausoleum below it.',
        night: 'Mantelgeisten, the ghost in a long cloak, walks the castle halls. Nobody has seen a face under the hood, and nobody wants to.'},
      {id: 'malcanisen', name: 'The castle gate', at: [-2240, 3250], scare: 'dog',
        day: 'The castle was rebuilt as a Renaissance palace by King Christian IV in the 1600s; the gate leads into its yard.',
        night: 'Malcanisen, a huge, fierce dog, is said to be buried alive under the gateway. Meet him here at night and, so the story goes, you will be dead within a year.'},
      {id: 'kannik', name: 'The west tower', at: [-2300, 3250], scare: 'steps',
        day: 'The castle’s towers are from the medieval castle; from the west side you look out over the fjord.',
        night: 'Guards on night watch tell of steps on the tower stairs and a cold draught, when the tower is locked and empty.'},
      {id: 'battery', name: 'Det dobbelte batteri', at: [-2288, 3170], scare: 'cannon',
        day: 'The guns of the double battery covered the harbour. The fortress has never been taken by an enemy in battle.',
        night: 'On still nights the old gunners are said to stand by their cannons, waiting for an order that never comes.'},
      {id: 'memorial', name: 'The memorial', at: [-2255, 3212], scare: null, quiet: true,
        day: 'Here, during the Second World War, Norwegian resistance fighters were executed. The memorial remembers them.',
        night: 'This stop has no ghost story. During the Second World War resistance fighters were executed here: we stand still for a moment.'}
    ]
  };
  const isNight = day => day < .32;// the light's day level (0 night … 1 day)

  // ---------------- The Botanical garden (Tøyen) ----------------
  // Named trees to find (planted by the game along the paths, from the tree library), and the palm house (Palmehuset, OSM way 33208853).
  const GARDEN = {
    name: 'Botanisk hage',
    trees: [
      {id: 'lime', name: 'Common lime', latin: 'Tilia × europaea', model: 'lime-a', at: [-430, 1940], h: 19},
      {id: 'maple', name: 'Norway maple', latin: 'Acer platanoides', model: 'maple-a', at: [-386, 1890], h: 16},
      {id: 'sycamore', name: 'Sycamore maple', latin: 'Acer pseudoplatanus', model: 'maple-b', at: [-332, 1980], h: 17},
      {id: 'chestnut', name: 'Horse chestnut', latin: 'Aesculus hippocastanum', model: 'chestnut', at: [-250, 2010], h: 15},
      {id: 'birch', name: 'Silver birch', latin: 'Betula pendula', model: 'birch-a', at: [-470, 2040], h: 17},
      {id: 'pine', name: 'Scots pine', latin: 'Pinus sylvestris', model: 'pine-b', at: [-520, 2120], h: 18},
      {id: 'omorika', name: 'Serbian spruce', latin: 'Picea omorika', model: 'spruce-tall', at: [-410, 2170], h: 20},
      {id: 'spruce', name: 'Norway spruce', latin: 'Picea abies', model: 'spruce-open', at: [-300, 2150], h: 22}
    ],
    palm: {osm: 'w33208853', ring: [[-314.1, 2073.3], [-311.7, 2084.7], [-274.5, 2076.8], [-276.9, 2065.4]]},
    beds: [[-360, 1960, 22, 6], [-300, 1925, 16, 5], [-420, 2085, 18, 6], [-250, 2105, 14, 5], [-345, 2120, 20, 5], [-470, 1985, 12, 5]]
  };

  // ---------------- MUNCH: the painting room ----------------
  const PAINT = {
    w: 480, h: 600,
    colours: ['#f08a24', '#d9381e', '#f4c430', '#e86f9a', '#1f3b73', '#3d7cc9', '#7fb3d5', '#2f6b3a', '#6b4a2b', '#c9a46b', '#1a1a1a', '#f4efe4'],
    brushes: [{id: 'round', name: 'Round brush', r: 7}, {id: 'big', name: 'Big brush', r: 18}, {id: 'flat', name: 'Flat brush', r: 14, flat: true}, {id: 'swirl', name: 'Swirl brush', r: 9, swirl: true}]
  };
  // Our own simple outline (in 0..1 of the canvas): the bridge rail running into the picture, a figure in front holding its face,
  // two figures far along the bridge, the fjord and the hills, and the long curves of the sky. Each stroke is a list of [x, y].
  function outline() {
    const S = [];
    S.push([[0, .58], [.5, .5], [1, .42]]);// the top rail of the bridge, across the picture
    S.push([[0, .7], [.55, .6], [1, .5]]);// the bridge's lower edge
    for (let i = 0; i < 9; i++) {const x = .06 + i * .11, y0 = .58 - x * .16, y1 = .7 - x * .2;S.push([[x, y0], [x + .01, y1]]);}// posts of the rail
    S.push([[0, .82], [.4, .78], [1, .72]]);// the foreground path
    // the figure: a long oval head with hands to it, a narrow body that sways
    const head = [];for (let k = 0; k <= 24; k++) {const a = k / 24 * Math.PI * 2;head.push([.47 + Math.cos(a) * .065, .62 + Math.sin(a) * .09]);}S.push(head);
    S.push([[.405, .6], [.39, .66], [.42, .72]]);S.push([[.535, .6], [.55, .66], [.52, .72]]);// the hands up to the head
    S.push([[.43, .71], [.4, .8], [.44, .9], [.42, 1]]);S.push([[.51, .71], [.54, .8], [.5, .9], [.53, 1]]);// the body
    S.push([[.445, .6], [.455, .6]]);S.push([[.485, .6], [.495, .6]]);S.push([[.46, .66], [.47, .68], [.48, .66]]);// eyes and mouth (a small "o")
    // two figures far along the bridge
    for (const [x, y] of [[.16, .48], [.21, .47]]) {S.push([[x, y], [x, y + .07]]);const r = [];for (let k = 0; k <= 10; k++) {const a = k / 10 * Math.PI * 2;r.push([x + Math.cos(a) * .012, y - .015 + Math.sin(a) * .015]);}S.push(r);}
    // the fjord shore and the hills
    S.push([[.55, .45], [.66, .4], [.76, .42], [.88, .36], [1, .38]]);S.push([[.6, .3], [.72, .26], [.84, .29], [1, .25]]);
    // the sky: long curves
    for (let i = 0; i < 4; i++) {const y = .06 + i * .055;S.push([[0, y + .03], [.25, y], [.5, y + .04], [.75, y + .01], [1, y + .05]]);}
    return S;
  }

  // ---------------- Saves ----------------
  const fresh = () => ({v: 1, trains: {trips: 0, airport: 0, seen: []}, pens: {played: 0, wins: 0, bestGoals: 0, bestSaves: 0}, ghost: {walks: 0, nights: 0, days: 0}, garden: {trees: []}, munch: {paintings: 0, hang: null}});
  function readSave(store) {
    let s = null;try {s = store && JSON.parse(store.getItem(STORE) || 'null');} catch (e) {s = null;}
    const f = fresh();if (!s || s.v !== 1) return f;
    for (const k of Object.keys(f)) s[k] = {...f[k], ...(s[k] || {})};
    if (!Array.isArray(s.garden.trees)) s.garden.trees = [];if (!Array.isArray(s.trains.seen)) s.trains.seen = [];
    return s;
  }
  function writeSave(store, s) {try {if (store) store.setItem(STORE, JSON.stringify(s));} catch (e) {/* private mode or full */}}
  // Two copies (two browsers, the account): the larger of each number, the union of lists; the newer painting.
  function mergeSave(a, b) {
    const A = readSave({getItem: () => JSON.stringify(a)}), B = readSave({getItem: () => JSON.stringify(b)}), out = fresh();
    for (const k of Object.keys(out)) for (const f of Object.keys(out[k])) {
      const x = A[k][f], y = B[k][f];
      out[k][f] = Array.isArray(x) ? [...new Set([...(x || []), ...(y || [])])] : typeof x === 'number' ? Math.max(x || 0, y || 0) : (y && (!x || (y.at || 0) > (x.at || 0)) ? y : x);
    }
    return out;
  }

  return {STORE, osloOffset, hhmm, STATIONS, ST, LINES, AIRPORT, FARE, trips, fare, rideSeconds, departures, nextFrom,
    GOAL, sideOf, keeperDive, shotFlight, shotOutcome, aiShot, saveOutcome, Shootout, matchDay, STADIUM,
    GHOST, isNight, GARDEN, PAINT, outline, readSave, writeSave, mergeSave, fresh};
});

/* Saved progress (issue #54). Without an account the game keeps your progress in this browser as before (localStorage; the
 * photos in IndexedDB). Logged in, the same values are your account's: they come from the server when you log in, on any PC or
 * browser, and are saved there by themselves – every 20 s when something changed, and when the tab is hidden or closed.
 * The first time you log in on a browser that has progress of its own, the game asks whether to move it into the account:
 * money, bottles and the bag add up, the better best score wins, badges, licences, climbing ticks, the catacomb and tunnel maps and the photos join.
 * If you say no, it stays in this browser and comes back when you log out (and you are not asked again for that account).
 * Photos go to the account's own album on the server (at most 60, cloud/src/progress.js). Graphics settings stay per device.
 *
 * Pure (Node-tested):
 *   KEYS, SETTINGS                 the localStorage keys that are your progress (SETTINGS: the ones that are settings)
 *   collect(store) -> {key: text}  apply(store, data, keep) writes data and removes the other KEYS except those in keep
 *   hasProgress(data) -> bool      more than a fresh start (settings do not count)
 *   merge(account, browser, rules, mode) -> data   mode 'move' (log in: add the browser's) | 'sync' (the account was saved elsewhere)
 *   hashes(data) -> {key: hash}    diff(data, hashes) -> {set, del}    describe(data) -> {money, badges}
 * GameProgress.create({account, store, camera, ask(text) -> Promise<bool>, notice(text), rules, onApplied()}) -> sync:
 *   sync.userChanged(user)   after a log-in, a successful session check, or a log-out (user null)
 *   sync.beforeLogout()      saves while the session is still valid
 *   sync.save({keepalive})   sync.status (text for the pause menu)   sync.user
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameProgress = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // haarklous-real-light-v1 and haarklous-snow-ground-v1: the pause menu's Real light and Snow on the ground (issues #190, #191).
  const SETTINGS = ['haarklous-look-sensitivity-v1', 'haarklous-music-volume-v1', 'haarklous-minimap-v1', 'haarklous-real-light-v1', 'haarklous-snow-ground-v1',
    'haarklous-conditions-v1',// (issue #262: Conditions – real or my choice of season, weather and time; it takes over the Real light setting)
    'haarklous-soundtrack-v1'];// (issue #325: the soundtrack you picked – Automatic, one tune, or Off; soundtrack.js)
  // haarklous-storgata-v1 (issue #65): the quests of the people at Kiwi Storgata and the magic powers you have learned.
  // haarklous-underground-v1 (issue #188): the tunnels under Oslo you have seen (map bits), the hatches you opened, the ducks you found.
  // haarklous-spawn-v1 (issue #185): the bed you sleep in, your spawn point (game-beds.js); the account's own one wins.
  // haarklous-places-v1 (issue #200): the shops, cafés, pubs and public buildings you have walked into.
  // haarklous-pennyboard-v1 (issue #195): whether you have the pink pennyboard, where you left it, how far you have ridden it.
  // haarklous-look-v1 (issue #197): your look (hair, beard, clothes …) and the clothes you have bought (game-look.js).
  // haarklous-skijump-v1 (issue #193): your ski jumps in Holmenkollbakken (the longest, the top 10, how many, today's longest).
  // haarklous-slalom-v1 (issue #194): your slalom and giant slalom runs in Grefsenkleiva (the best, the top 10, how many, today's best).
  // haarklous-water-v1 (issue #253): Sognsvann laps, dives, slides, the fish log, sausages grilled, metres swum.
  // haarklous-ice-v1, haarklous-badminton-v1 (issue #227): your shoot-out best, km skated, hockey wins; badminton games and wins per level.
  // haarklous-courts-v1, haarklous-pubgames-v1 (issue #256): football and basketball records; darts, bowling, shuffleboard and quiz bests.
  // haarklous-fornebu-v1 (issue #250): Fornebu's best ¼ mile, long jump, gymkhana, drift lesson scores and the drift diploma.
  // haarklous-lobbygames-v1 (issue #257): tag, capture the flag, scavenger hunt and heist records (best times alone, best heist stars).
  // haarklous-fitness-v1, haarklous-pets-v1 (issue #260): your strength and stamina from the gyms (fitness.js); your dog (pets.js).
  // haarklous-harbour-v1 (issue #252): the fjord (harbour.js): best rowing and sailing times, races, the islands you swam at, the Opera sunset.
  // haarklous-winter-v1 (issue #251): winter sports in the north (best times for Korketrekkeren, the ski rounds, the biathlon; runs; day cards).
  // haarklous-furnish-v1, haarklous-garage-v1 (issue #259): your furniture (placed and in boxes) and your garage boxes with the vehicles in them.
  // haarklous-busking-v1, haarklous-party-v1 (issue #258): busking on Karl Johan (best case, kr in all, songs); house parties thrown, dances.
  // haarklous-museums-v1 (issue #255): the Bygdøy museums' tickets (the day) and stamp cards, the Vigeland statue hunt, the Ekeberg trail, dinners.
  // haarklous-caches-v1, haarklous-glide-v1, haarklous-story-v1 (issue #263): geocaches found (day, prizes); paraglider flights and
  // the best landing; the story chain "A day in Oslo" (where you are, the chapters done, whether it was offered).
  // haarklous-oddjobs-v1 (issue #225): the odd jobs (oddjobs.js): the best shift of each job, shifts done, things done, kr earned.
  const KEYS = ['haarklous-wallet-v1', 'haarklous-records-v1', 'haarklous-badges-v1', 'haarklous-kayak-v1', 'haarklous-route-v1',
    'haarklous-klatreverket-v1', 'haarklous-catacomb-map-v1', 'haarklous-licences-v1', 'haarklous-storgata-v1', 'haarklous-underground-v1', 'haarklous-spawn-v1', 'haarklous-pennyboard-v1', 'haarklous-places-v1', 'haarklous-look-v1', 'haarklous-skijump-v1', 'haarklous-slalom-v1', 'haarklous-winter-v1', 'haarklous-harbour-v1', 'haarklous-oddjobs-v1', 'haarklous-ice-v1', 'haarklous-water-v1', 'haarklous-badminton-v1', 'haarklous-courts-v1', 'haarklous-pubgames-v1', 'haarklous-lobbygames-v1', 'haarklous-busking-v1', 'haarklous-party-v1', 'haarklous-fitness-v1', 'haarklous-pets-v1',
    'haarklous-races-v1', 'haarklous-skate-v1', 'haarklous-tuning-v1', 'haarklous-cityplaces-v1', 'haarklous-museums-v1', 'haarklous-furnish-v1', 'haarklous-garage-v1', 'haarklous-fornebu-v1', 'haarklous-caches-v1', 'haarklous-glide-v1', 'haarklous-story-v1', ...SETTINGS];
  const META = 'haarklous-progress-sync-v1', GUEST = 'haarklous-progress-guest-v1', DECLINED = 'haarklous-progress-declined-v1';
  const START_MONEY = 500, SAVE_EVERY = 20, KEEPALIVE_MAX = 60000;

  const J = t => {try {return JSON.parse(t);} catch {return null;}};
  const plain = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const obj = t => plain(J(t));
  const num = v => Number.isFinite(+v) ? +v : 0;
  const hash = s => {let h = 0x811c9dc5;for (let i = 0; i < s.length; i++) {h ^= s.charCodeAt(i);h = Math.imul(h, 0x01000193);}return (h >>> 0).toString(36) + ':' + s.length;};

  function collect(store) {const out = {};for (const k of KEYS) {const v = store.getItem(k);if (v !== null && v !== undefined) out[k] = String(v);}return out;}
  function apply(store, data, keep = []) {
    for (const k of KEYS) {if (data && typeof data[k] === 'string') store.setItem(k, data[k]);else if (!keep.includes(k)) store.removeItem(k);}
  }
  const pick = (data, keys) => Object.fromEntries(Object.entries(data || {}).filter(([k]) => keys.includes(k)));
  const bitsSet = t => {try {return [...atob(String(t))].some(c => c.charCodeAt(0) !== 0);} catch {return false;}};
  function hasProgress(data) {
    for (const [k, t] of Object.entries(data || {})) {
      if (SETTINGS.includes(k) || !KEYS.includes(k)) continue;
      if (k === 'haarklous-wallet-v1') {const w = obj(t);if (num(w.money) !== START_MONEY || num(w.pant) > 0 || Object.values(w.bag || {}).some(n => num(n) > 0)) return true;continue;}
      if (k === 'haarklous-catacomb-map-v1') {if (bitsSet(t)) return true;continue;}
      if (k === 'haarklous-underground-v1') {const u = obj(t);if ((u.map && bitsSet(u.map)) || (u.hatches || []).length || (u.ducks || []).length) return true;continue;}
      if (k === 'haarklous-places-v1') {if ((obj(t).v || []).length) return true;continue;}
      if (k === 'haarklous-cityplaces-v1') {const c = obj(t);if (num(plain(c.trains).trips) + num(plain(c.pens).played) + num(plain(c.ghost).walks) + num(plain(c.munch).paintings) + (plain(c.garden).trees || []).length > 0) return true;continue;}// issue #254
      if (k === 'haarklous-caches-v1') {if (Object.keys(plain(obj(t).f)).length) return true;continue;}// issue #263
      if (k === 'haarklous-glide-v1') {if (num(obj(t).flights) > 0) return true;continue;}
      if (k === 'haarklous-story-v1') {if ((obj(t).done || []).length) return true;continue;}
      if (k === 'haarklous-skijump-v1') {if (num(obj(t).jumps) > 0) return true;continue;}
      if (k === 'haarklous-slalom-v1') {if (num(obj(t).runs) > 0) return true;continue;}
      if (k === 'haarklous-harbour-v1') {const o = obj(t);if (Object.values(plain(o.n)).some(n => num(n) > 0) || Object.keys(plain(o.swims)).length || num(o.sunset) > 0) return true;continue;}// issue #252
      if (k === 'haarklous-winter-v1') {if (Object.values(plain(obj(t).n)).some(n => num(n) > 0)) return true;continue;}// issue #251
      if (k === 'haarklous-ice-v1') {const o = obj(t);if (num(o.rounds) > 0 || num(o.km) > 0) return true;continue;}// skating and hockey (issue #227)
      if (k === 'haarklous-museums-v1') {const m = obj(t), n = v => Array.isArray(v) ? v.filter(Boolean).length : 0;if (n(m.vig) + n(m.eke) + num(m.meals) + Object.values(plain(m.st)).reduce((a, v) => a + n(v), 0) > 0) return true;continue;}// the museums, the statue hunt, the trail (issue #255)
      if (k === 'haarklous-water-v1') {const w = obj(t);if (num(plain(w.lap).n) + num(plain(w.dive).n) + num(w.slides) + num(plain(w.fish).n) + num(plain(w.grill).n) + num(plain(w.swim).m) > 0) return true;continue;}// by and in the water (issue #253)
      if (k === 'haarklous-badminton-v1') {if (num(obj(t).games) > 0) return true;continue;}
      if (k === 'haarklous-courts-v1') {const c = obj(t);if (num(plain(c.f).games) + num(plain(c.b).games) + num(plain(c.f).wins) + num(plain(c.b).wins) > 0) return true;continue;}// issue #256
      if (k === 'haarklous-pubgames-v1') {if (num(obj(t).played) > 0) return true;continue;}
      if (k === 'haarklous-lobbygames-v1') {if (num(obj(t).played) > 0) return true;continue;}// issue #257
      if (k === 'haarklous-busking-v1') {if (num(obj(t).n) > 0) return true;continue;}if (k === 'haarklous-party-v1') {const o = obj(t);if (num(o.hosted) + num(o.danced) > 0) return true;continue;}// issue #258
      if (k === 'haarklous-races-v1') {if (Object.keys(plain(obj(t).best)).length) return true;continue;}// street races (issue #249)
      if (k === 'haarklous-fornebu-v1') {const M = (typeof window === 'undefined' ? globalThis : window).FornebuSport;if (M ? M.hasProgress(t) : Object.keys(obj(t)).length) return true;continue;}// Fornebu (issue #250)
      if (k === 'haarklous-skate-v1') {if (Object.keys(plain(obj(t).best)).length || num(obj(t).combos) > 0) return true;continue;}
      if (k === 'haarklous-tuning-v1') {if (num(obj(t).car) >= 0 && Array.isArray(obj(t).tune) && obj(t).tune.some(n => num(n) > 0)) return true;continue;}
      if (k === 'haarklous-furnish-v1') {const f = obj(t);if (num(f.spent) > 0 || (f.boxes || []).length || String(f.items || '').length) return true;continue;}// furniture (issue #259)
      if (k === 'haarklous-garage-v1') {if ((obj(t).own || []).length) return true;continue;}// the garage (issue #259)
      if (k === 'haarklous-oddjobs-v1') {if (Object.keys(plain(obj(t).done)).length) return true;continue;}
      if (k === 'haarklous-look-v1') {const l = obj(t);if ((l.own || []).length || l.start) return true;continue;}
      if (k === 'haarklous-fitness-v1') {if (num(obj(t).sessions) > 0) return true;continue;}// issue #260
      if (k === 'haarklous-pets-v1') {if (obj(t).dog) return true;continue;}
      if (k === 'haarklous-badges-v1') {if (Object.keys(obj(t).got || {}).length) return true;continue;}
      if (k === 'haarklous-licences-v1') {const l = obj(t);if (Object.keys(plain(l.have)).length || Object.keys(plain(l.theory)).length) return true;continue;}
      if (k === 'haarklous-route-v1') {const r = obj(t);if (r.best !== null && r.best !== undefined || num(r.runs) > 0) return true;continue;}
      if (k === 'haarklous-storgata-v1') {const g = obj(t);if (['q', 'powers', 'got'].some(f => Object.keys(g[f] || {}).length)) return true;continue;}
      if (Object.keys(obj(t)).length) return true;
    }
    return false;
  }
  function describe(data) {
    const w = obj((data || {})['haarklous-wallet-v1']), b = obj((data || {})['haarklous-badges-v1']);
    return {money: (data || {})['haarklous-wallet-v1'] ? num(w.money) : START_MONEY, badges: Object.keys(b.got || {}).length};
  }

  // How two copies of one value join (texts in, text out). 'move': a browser's progress goes into an account (amounts add up);
  // 'sync': the account was saved from another PC while this one had changes too (the account's amounts, the better of the rest).
  const minEach = (a, b) => {const o = {...b, ...a};for (const k of Object.keys(b)) if (k in a) o[k] = Math.min(num(a[k]), num(b[k]));return o;};
  const maxEach = (a, b) => {const o = {...b, ...a};for (const k of Object.keys(b)) if (k in a) o[k] = Math.max(num(a[k]), num(b[k]));return o;};
  const addEach = (a, b) => {const o = {...b, ...a};for (const k of Object.keys(b)) if (k in a) o[k] = num(a[k]) + num(b[k]);return o;};
  const better = (a, b, low) => a === null || a === undefined ? b ?? null : b === null || b === undefined ? a : low ? Math.min(a, b) : Math.max(a, b);
  const orBits = (a, b) => {
    let p, q;try {p = atob(a);q = atob(b);} catch {return a;}
    let out = '';for (let i = 0; i < Math.max(p.length, q.length); i++) out += String.fromCharCode((p.charCodeAt(i) || 0) | (q.charCodeAt(i) || 0));
    return btoa(out);
  };
  const RULES = {
    'haarklous-wallet-v1': (a, b, mode) => {
      if (mode !== 'move') return a;const x = obj(a), y = obj(b);
      return JSON.stringify({money: num(x.money) + num(y.money), pant: num(x.pant) + num(y.pant), bag: addEach(x.bag || {}, y.bag || {})});
    },
    'haarklous-kayak-v1': (a, b) => JSON.stringify(minEach(obj(a), obj(b))),
    'haarklous-route-v1': (a, b, mode) => {const x = obj(a), y = obj(b);return JSON.stringify({...y, ...x, best: better(x.best, y.best, true), runs: mode === 'move' ? num(x.runs) + num(y.runs) : Math.max(num(x.runs), num(y.runs))});},
    'haarklous-klatreverket-v1': (a, b) => {
      const x = obj(a), y = obj(b);
      // One gym's state (Klatreverket Torshov at the top level, the other gyms under gyms[id], issue #168).
      const one = (p, q) => ({...q, ...p, ticks: {...(q.ticks || {}), ...(p.ticks || {})}, tries: maxEach(p.tries || {}, q.tries || {}), bestHang: Math.max(num(p.bestHang), num(q.bestHang))});
      const gyms = {};for (const id of new Set([...Object.keys(plain(x.gyms)), ...Object.keys(plain(y.gyms))])) gyms[id] = one(plain(plain(x.gyms)[id]), plain(plain(y.gyms)[id]));
      return JSON.stringify({...one(x, y), brattkort: x.brattkort || y.brattkort || undefined, ...(Object.keys(gyms).length ? {gyms} : {})});
    },
    // Licences (issue #59): a licence or a passed theory part is never lost (the earlier date stays); the most failed tries (a failed part is free to retake).
    'haarklous-licences-v1': (a, b) => {
      const x = obj(a), y = obj(b), join = (p, q) => {p = plain(p);q = plain(q);const o = {...q, ...p};for (const k of Object.keys(q)) if (p[k] && q[k]) o[k] = String(p[k]) < String(q[k]) ? p[k] : q[k];return o;};
      return JSON.stringify({have: join(x.have, y.have), theory: join(x.theory, y.theory), fails: maxEach(plain(x.fails), plain(y.fails)), theoryFails: maxEach(plain(x.theoryFails), plain(y.theoryFails))});
    },
    'haarklous-catacomb-map-v1': (a, b) => orBits(a, b),
    // The walk-in places: every place either has been in.
    'haarklous-places-v1': (a, b) => {const x = obj(a), y = obj(b);return JSON.stringify({v: [...new Set([...(Array.isArray(x.v) ? x.v : []), ...(Array.isArray(y.v) ? y.v : [])])]});},
    // Your look: every piece of clothing either has bought; the account's look (unless only the browser has chosen one).
    'haarklous-look-v1': (a, b) => {
      const x = obj(a), y = obj(b), union = (p, q) => [...new Set([...(Array.isArray(p) ? p : []), ...(Array.isArray(q) ? q : [])])];
      return JSON.stringify({v: 1, look: x.start || !y.start ? x.look : y.look, own: union(x.own, y.own), start: !!(x.start || y.start)});
    },
    // Strength and stamina: the higher of each; your dog: the one you got first (fitness.js, pets.js; issue #260).
    'haarklous-fitness-v1': (a, b) => globalThis.GameFitness ? globalThis.GameFitness.merge(a, b) : a,
    'haarklous-pets-v1': (a, b) => globalThis.Pets ? globalThis.Pets.merge(a, b) : a,
    // Oslo S trains, the Ullevaal penalties, the ghost walk, the garden's trees, the MUNCH paintings (issue #254): the larger of each number, the union of lists.
    'haarklous-cityplaces-v1': (a, b) => globalThis.CityPlaces ? JSON.stringify(globalThis.CityPlaces.mergeSave(obj(a), obj(b))) : a,
    // Ski jumping: the longer best jump, the best 10 of both lists, the most jumps, the later day's longest.
    'haarklous-skijump-v1': (a, b) => {
      const x = obj(a), y = obj(b), best = [x.best, y.best].filter(j => j && Number.isFinite(+j.dist)).sort((p, q) => q.dist - p.dist)[0] || null;
      const seen = new Set(), top = [...(Array.isArray(x.top) ? x.top : []), ...(Array.isArray(y.top) ? y.top : [])].filter(e => e && Number.isFinite(+e.total) && !seen.has(e.at + '|' + e.dist) && seen.add(e.at + '|' + e.dist)).sort((p, q) => q.total - p.total || q.dist - p.dist).slice(0, 10);
      const tx = plain(x.today), ty = plain(y.today), today = !tx.date ? (ty.date ? ty : null) : !ty.date ? tx : tx.date === ty.date ? {date: tx.date, best: Math.max(num(tx.best), num(ty.best))} : tx.date > ty.date ? tx : ty;
      return JSON.stringify({v: 1, best, top, jumps: Math.max(num(x.jumps), num(y.jumps)), today});
    },
    // Slalom (ski-slope.js merge): the better best of each course, the best 10 of both lists, the most runs, the later day's best.
    'haarklous-slalom-v1': (a, b) => {
      const SS = (typeof window === 'undefined' ? globalThis : window).SkiSlope, x = obj(a), y = obj(b);
      return JSON.stringify(SS ? SS.merge(x, y) : num(y.runs) > num(x.runs) ? y : x);
    },
    // The fjord (issue #252, harbour.js merge): the better best time of each race, the most races, every island swum at, the sunset.
    'haarklous-harbour-v1': (a, b) => {const HB = (typeof window === 'undefined' ? globalThis : window).Harbour;return JSON.stringify(HB ? HB.merge(obj(a), obj(b)) : obj(b));},
    // Winter sports in the north (issue #251, winter-sports.js merge): the better best of each, the most runs, the later day.
    'haarklous-winter-v1': (a, b) => {const WS = (typeof window === 'undefined' ? globalThis : window).WinterSports;return JSON.stringify(WS ? WS.merge(obj(a), obj(b)) : obj(b));},
    // Ice skating and hockey, badminton (issue #227): their own merges (ice-rules.js, badminton.js): the better of each number.
    // By and in the water (issue #253): water-fun.js merges (the best lap times, the best dives, the fish log).
    'haarklous-water-v1': (a, b) => {const WF = (typeof window === 'undefined' ? globalThis : window).WaterFun;return JSON.stringify(WF ? WF.merge(obj(a), obj(b)) : num(plain(obj(b).fish).n) > num(plain(obj(a).fish).n) ? obj(b) : obj(a));},
    // The Bygdøy museums, the statue hunt, the trail (issue #255): museums.js merges (every stamp either side has, the later ticket).
    'haarklous-museums-v1': (a, b) => {const MU = (typeof window === 'undefined' ? globalThis : window).Museums;return JSON.stringify(MU ? MU.merge(obj(a), obj(b)) : obj(b));},
    'haarklous-ice-v1': (a, b) => {const IR = (typeof window === 'undefined' ? globalThis : window).IceRules;return JSON.stringify(IR ? IR.merge(obj(a), obj(b)) : num(obj(b).rounds) > num(obj(a).rounds) ? obj(b) : obj(a));},
    'haarklous-badminton-v1': (a, b) => {const BD = (typeof window === 'undefined' ? globalThis : window).Badminton;return JSON.stringify(BD ? BD.merge(obj(a), obj(b)) : num(obj(b).games) > num(obj(a).games) ? obj(b) : obj(a));},
    // Ball courts and pub games (issue #256): ball-games.js and pub-games.js merge them (the better of each record).
    'haarklous-courts-v1': (a, b) => {const BG = (typeof window === 'undefined' ? globalThis : window).BallGames;return JSON.stringify(BG ? BG.merge(obj(a), obj(b)) : obj(b));},
    // Busking and house parties (issue #258): the bigger of each number.
    'haarklous-caches-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).Geocache;return M ? JSON.stringify(M.merge(a, b)) : b || a;},// issue #263
    'haarklous-glide-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).Paraglide;return M ? JSON.stringify(M.merge(a, b)) : b || a;},
    'haarklous-story-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).Story;return M ? JSON.stringify(M.merge(a, b)) : b || a;},
    'haarklous-busking-v1': (a, b) => {const x = obj(a), y = obj(b);return JSON.stringify({v: 1, best: Math.max(num(x.best), num(y.best)), kr: Math.max(num(x.kr), num(y.kr)), n: Math.max(num(x.n), num(y.n))});},
    'haarklous-party-v1': (a, b) => {const x = obj(a), y = obj(b);return JSON.stringify({v: 1, hosted: Math.max(num(x.hosted), num(y.hosted)), danced: Math.max(num(x.danced), num(y.danced))});},
    'haarklous-pubgames-v1': (a, b) => {const PG = (typeof window === 'undefined' ? globalThis : window).PubGames;return JSON.stringify(PG ? PG.merge(obj(a), obj(b)) : num(obj(b).played) > num(obj(a).played) ? obj(b) : obj(a));},
    // Street races, skate tricks, car tuning (issue #249): each module joins its own two copies.
    'haarklous-races-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).StreetRaces;return M ? M.merge(a, b) : b || a;},
    'haarklous-skate-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).SkateTricks;return M ? M.merge(a, b) : b || a;},
    // Fornebu (issue #250, fornebu-sport.js merge): the better best of each (drag, jump, gymkhana, drift lessons), the most runs, the diploma.
    'haarklous-fornebu-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).FornebuSport;return M ? M.merge(a, b) : b || a;},
    'haarklous-tuning-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).CarTuning;return M ? M.merge(a, b) : b || a;},
    // Furniture and the garage (issue #259): furnish.js and garage.js join their own two copies.
    'haarklous-furnish-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).Furnish;return M ? M.merge(a, b) : b || a;},
    'haarklous-garage-v1': (a, b) => {const M = (typeof window === 'undefined' ? globalThis : window).Garage;return M ? M.merge(a, b) : b || a;},
    // Odd jobs (oddjobs.js merge): the better best of each job, the larger counts.
    'haarklous-oddjobs-v1': (a, b) => {
      const OJ = (typeof window === 'undefined' ? globalThis : window).OddJobs, x = obj(a), y = obj(b);
      return JSON.stringify(OJ ? OJ.merge(x, y) : num(y.kr) > num(x.kr) ? y : x);
    },
    // The tunnels: what either has seen, every hatch opened, every duck found.
    'haarklous-underground-v1': (a, b) => {
      const x = obj(a), y = obj(b), union = (p, q) => [...new Set([...(Array.isArray(p) ? p : []), ...(Array.isArray(q) ? q : [])])];
      return JSON.stringify({map: x.map && y.map ? orBits(x.map, y.map) : x.map || y.map || '', hatches: union(x.hatches, y.hatches), ducks: union(x.ducks, y.ducks)});
    }
  };
  function merge(account, browser, rules = {}, mode = 'move') {
    const out = {...(account || {})};
    for (const [k, v] of Object.entries(browser || {})) {
      if (!KEYS.includes(k)) continue;
      if (!(k in out)) {out[k] = v;continue;}
      if (SETTINGS.includes(k)) {if (mode === 'move') out[k] = v;continue;}
      const rule = rules[k] || RULES[k];
      if (rule) try {out[k] = rule(out[k], v, mode);} catch {}
    }
    return out;
  }
  const hashes = data => Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, hash(v)]));
  function diff(data, synced = {}) {
    const set = {}, del = [];
    for (const [k, v] of Object.entries(data)) if (synced[k] !== hash(v)) set[k] = v;
    for (const k of Object.keys(synced)) if (!(k in data) && KEYS.includes(k)) del.push(k);
    return {set, del};
  }

  // ---------- The account's album: photos on the server ----------
  function accountAlbum(call) {
    return {
      remote: true,
      list: async () => (await call('GET', '/api/photos')).photos.map(p => ({id: p.id, place: p.place, src: `/api/photos/${p.id}`})),
      add: async p => {
        const blob = p.blob || await (await fetch(p.data)).blob();
        return call('PUT', `/api/photos/${p.id}?place=${encodeURIComponent(p.place || '')}`, blob);
      },
      remove: id => call('DELETE', `/api/photos/${id}`)
    };
  }

  function create({account, store, camera, ask, notice = () => {}, rules = {}, onApplied = () => {}}) {
    const read = k => J(store.getItem(k)), write = (k, v) => {try {if (v === null) store.removeItem(k);else store.setItem(k, JSON.stringify(v));} catch {}};
    let meta = read(META), user = null, saving = null, status = '', queue = Promise.resolve(), stopped = false;
    async function call(method, path, body, {keepalive = false} = {}) {
      const opts = {method, credentials: 'same-origin', keepalive, headers: {}};
      if (body instanceof Blob) {opts.body = body;opts.headers['Content-Type'] = 'image/jpeg';}
      else if (body !== undefined) {opts.body = JSON.stringify(body);opts.headers['Content-Type'] = 'application/json';}
      const r = await fetch(path, opts);let j = null;try {j = await r.json();} catch {}
      if (!r.ok) {const e = new Error((j && j.error) || `The server answered ${r.status}`);e.status = r.status;e.body = j;throw e;}
      return j;
    }
    const album = accountAlbum(call);
    const setStatus = s => {status = s;};
    function applyData(data, keep) {apply(store, data, keep);onApplied();}
    const clock = () => new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});

    async function save({keepalive = false} = {}) {
      if (!user || !meta || meta.user !== user.id || stopped) return;
      if (saving) return saving;
      const data = collect(store), {set, del} = diff(data, meta.h);
      if (!Object.keys(set).length && !del.length) return;
      const body = {set, del};keepalive = keepalive && JSON.stringify(body).length < KEEPALIVE_MAX;
      saving = (async () => {
        try {
          const r = await call('PUT', '/api/progress', body, {keepalive});
          for (const [k, v] of Object.entries(set)) meta.h[k] = hash(v);for (const k of del) delete meta.h[k];
          meta.at = r.at;write(META, meta);setStatus(`Progress saved to your account at ${clock()}.`);
        } catch (e) {
          if (e.status === 401) {stopped = true;setStatus('Your login ran out – log in again to keep saving to your account.');}
          else setStatus(`Could not save to your account (${e.message}) – trying again soon.`);
        } finally {saving = null;}
      })();
      return saving;
    }

    // A browser's own progress meets the account (first log-in here, or after another account used this browser).
    async function join(u) {
      const server = await call('GET', '/api/progress'), local = collect(store);
      let photos = [];try {photos = await camera.local.all();} catch {}
      const browserHas = hasProgress(local) || photos.length > 0, declined = read(DECLINED) || [];
      let move = false;
      if (browserHas && !declined.includes(u.id)) {
        const d = describe(local), have = [d.money !== START_MONEY && `${d.money} kr`, d.badges && `${d.badges} badge${d.badges === 1 ? '' : 's'}`, photos.length && `${photos.length} photo${photos.length === 1 ? '' : 's'}`].filter(Boolean);
        move = await ask(`This browser has progress of its own${have.length ? ` (${have.join(', ')})` : ''}. Move it into your account “${u.name}”? ` +
          'Money, bottles and the bag add up, the better best scores win, and badges, climbing ticks, the catacomb map and photos join the account’s. ' +
          'If you keep it here, it comes back when you log out.');
      }
      // One synchronous block, so a tab closed in the middle can never leave the browser's copy marked as the account's.
      if (move) {
        write(GUEST, {data: pick(local, SETTINGS)});
        meta = {user: u.id, at: server.at, h: {}};write(META, meta);
        applyData(merge(server.data, local, rules, 'move'));
      } else {
        if (browserHas && !declined.includes(u.id)) write(DECLINED, [...declined, u.id].slice(-20));
        write(GUEST, {data: local});
        meta = {user: u.id, at: server.at, h: hashes(server.data)};write(META, meta);
        applyData({...pick(local, SETTINGS), ...server.data});
      }
      user = u;stopped = false;await save();
      await camera.useAlbum(album).catch(() => {});
      if (move && photos.length) await movePhotos(photos);
      setStatus(move ? 'This browser’s progress is now in your account and saves by itself.' : 'Your progress is saved to your account by itself.');
    }
    async function movePhotos(photos) {
      let moved = 0, full = false;
      for (const p of photos.sort((a, b) => a.id - b.id)) {
        try {await album.add(p);moved++;await camera.local.remove(p.id);}
        catch (e) {if (e.status === 409) {full = true;break;}}
      }
      await camera.useAlbum(album).catch(() => {});
      if (moved || full) notice(`${moved} photo${moved === 1 ? '' : 's'} moved into your account${full ? ` – the album is full (${album.limit || 60}); the rest stay in this browser` : ''}.`, 6);
    }
    // The browser already holds this account's progress (a reload while logged in): load newer saves made elsewhere.
    async function resume(u) {
      const server = await call('GET', '/api/progress'), local = collect(store);user = u;stopped = false;
      if (server.at > (meta.at || 0)) {
        const {set, del} = diff(local, meta.h), changed = Object.keys(set).length || del.length;
        const data = changed ? merge(server.data, pick(local, Object.keys(set)), rules, 'sync') : server.data;
        meta = {user: u.id, at: server.at, h: hashes(server.data)};write(META, meta);
        applyData({...pick(local, SETTINGS.filter(k => !(k in server.data))), ...data});
      }
      await save();await camera.useAlbum(album).catch(() => {});
      if (!status) setStatus('Your progress is saved to your account by itself.');
    }
    // Logged out: the browser's own progress comes back (or a fresh start with this browser's settings, if it was moved).
    function leave() {
      const g = read(GUEST);
      applyData(g && g.data ? g.data : pick(collect(store), SETTINGS));
      write(GUEST, null);write(META, null);meta = null;user = null;stopped = false;
      camera.useAlbum(null).catch(() => {});setStatus('');
    }
    function step(u) {
      if (!u) {if (meta) leave();return Promise.resolve();}
      if (meta && meta.user !== u.id) leave();
      return (meta ? resume(u) : join(u)).catch(e => {setStatus(`Could not load your progress (${e.message}).`);});
    }
    const sync = {
      userChanged: u => (queue = queue.then(() => step(u && u.id ? u : null))),
      beforeLogout: () => (queue = queue.then(() => save())),
      save, album,
      get user() {return user;}, get status() {return status;}, get linked() {return !!meta;}
    };
    if (typeof window !== 'undefined') {
      setInterval(() => {save();}, SAVE_EVERY * 1000);
      document.addEventListener('visibilitychange', () => {if (document.visibilityState === 'hidden') save({keepalive: true});});
      window.addEventListener('pagehide', () => save({keepalive: true}));
    }
    return sync;
  }
  return {KEYS, SETTINGS, START_MONEY, collect, apply, hasProgress, describe, merge, hashes, diff, hash, create, RULES};
});

/* Lobby games (issue #257, ideas 36, 39, 40): the rules, pure and Node-tested (tests/lobby-games.test.cjs). The browser part is
 * game-lobby-games.js; the places are lobby-games-data.js (tools/make-lobby-games.cjs).
 *
 * Everything rides in each player's own state, st.lg (the server relays it unchanged, older clients ignore it):
 *   {s: [key, game, arena, t0, seed] (the session: everyone in it carries the same copy, so nobody owns it),
 *    j: when you joined (s), n: your number in it (random, new at each join),
 *    tag:  it [seq, id, t, prev] (the newest "who is it" you know), ti: seconds you have been it (plus time out of bounds),
 *    ctf:  tm team 0 red | 1 blue, fc [flag team, picked up at] (the flag you carry), cp captures, tg [player id, t] (your last tag),
 *    hunt: v bits of the places you have been to, f when you had them all,
 *    heist: r role 'c' safe-cracker | 'l' lookout | 'd' driver, w [warnings, last warning t], sl seconds your game lost to slow
 *           frames since the getaway started, x [phase, strikes, opened t (at a win: seconds left), end t, result 0 on | 1 won |
 *           2 lost, why (FAIL code), crack s, good warnings, rules 2] (the safe-cracker's: the heist's own state; x[5..8] since
 *           #315, an older safe-cracker sends only the first five),
 *    e: 1 once your game is over (the result card): the session is no longer offered to join (#315)}
 * Across the district (#319): game T (tag) and C (capture the flag) are the same games across the whole district the sign stands
 *   in (lobby-games-data.js districts[arena]); s[5] is then the round's length (s), worked out from the district (tagPlan /
 *   ctfPlan), so every computer has the same clock. An older client does not know T or C: readLg drops them, so it neither sees
 *   nor joins such a game (and does not crash). A session of five (t, c) is the small area, as before.
 * Times are seconds on the lobby clock (the server's; Date.now() alone). Player ids are numbers (the server's); the game's own
 * runners in a game alone are -1, -2, -3.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LobbyGames = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const GAMES = {
    t: {id: 't', name: 'Tag', noun: 'tag', icon: '🏃', dur: 180, count: 12, solo: 'You are it: tag the three runners as fast as you can.',
      text: 'One player is it. Touch someone to make them it. The one who was it for the shortest time wins.'},
    c: {id: 'c', name: 'Capture the flag', noun: 'capture the flag', icon: '🚩', dur: 420, count: 12, target: 3, solo: 'Take the blue flag home to your red base. A guard chases you: if he touches you, the flag goes back.',
      text: 'Red against blue. Take the other team\'s flag to your own base while your flag is at home. Touch a flag carrier to send the flag back. First to 3.'},
    h: {id: 'h', name: 'Scavenger hunt', noun: 'scavenger hunt', icon: '🔎', dur: 1200, count: 20, n: 6, radius: 1000, solo: 'Six real places: visit them all against the clock. Walk, run, ride or drive.',
      text: 'Six real places, the same list for everyone. Visit them all; the first one to visit all six wins. Walk, run, ride or drive.'},
    x: {id: 'x', name: 'The Golden Cat heist', noun: 'Golden Cat heist', the: true, icon: '🐈', dur: 900, count: 15},
    // (#319) across the whole district: the same games, sized by tagPlan / ctfPlan (dur here: only when a session has no s[5])
    T: {id: 'T', base: 't', district: true, name: 'Tag across the district', icon: '🏃', dur: 360, count: 20, solo: 'You are it: tag the three runners somewhere in the district as fast as you can.',
      text: 'One player is it. Touch someone to make them it. The one who was it for the shortest time wins. The play zone shrinks round the middle of the district, so you meet; outside it, or not on foot, your time counts as time as it.'},
    C: {id: 'C', base: 'c', district: true, name: 'Capture the flag across the district', icon: '🚩', dur: 1080, count: 20, target: 1, solo: 'Take the blue flag from the far end of the district home to your red base. A guard chases you: if he touches you, the flag goes back.',
      text: 'Red against blue, the bases at opposite ends of the district. Take the other team\'s flag to your own base while your flag is at home. Touch a flag carrier to send the flag back.'}
  };
  // tag -> t, capture the flag across the district -> c: the rules are the same, only the area and the sizes differ
  const baseOf = g => (GAMES[g] && GAMES[g].base) || g;
  // (#317) a game's name inside a sentence: "Kari's Golden Cat heist", "Kari started the Golden Cat heist", "Kari's tag across
  // the Sagene district" (the name in small letters, but a proper name keeps its capitals and "the" goes only where it fits)
  const nounOf = (g, the = false) => {const b = GAMES[baseOf(g)] || {};return (the && b.the ? 'the ' : '') + (b.noun || String(b.name || g).toLowerCase());};
  const across = (g, place) => GAMES[g] && GAMES[g].district && place ? ` across ${place}` : '';
  const joinLine = (host, g, place) => `Join ${host}'s ${nounOf(g)}${across(g, place)}`;
  const startedLine = (host, g, place) => `${host} started ${nounOf(g, true)}${across(g, place)}`;
  const TAG = {range: 1.8, freeze: 3, noBack: 4};
  const CTF = {pick: 2.4, home: 4, tag: 1.8, safe: 5};// safe: after a tag you cannot take a flag for 5 s (#315)
  const HUNT = {n: 6, radius: 1000, spacing: 140, away: 70};
  // (#319) the sizes across a district: run m/s a player keeps up across the streets (with crossings and corners), spare s; tag: a
  // hunter's pace, spare, the zone (from zoneFrom to zoneTo of the round it shrinks from the farthest edge to zoneMin m round the
  // middle), how often the one who is it gets a ping of the nearest player
  const DIST = {run: 4, spare: 180, tagRun: 5, tagSpare: 60, tagMin: 240, tagMax: 600, zoneMin: 60, zoneFrom: .2, zoneTo: .85, ping: 10};

  // ---------- Seeds ----------
  function hash(str) {let h = 2166136261;for (const c of String(str)) {h ^= c.codePointAt(0);h = Math.imul(h, 16777619);}return h >>> 0;}
  function rng(seed) {let a = seed >>> 0;return () => {a |= 0;a = a + 0x6D2B79F5 | 0;let t = Math.imul(a ^ a >>> 15, 1 | a);t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;return ((t ^ t >>> 14) >>> 0) / 4294967296;};}
  const newKey = (rand = Math.random) => Array.from({length: 6}, () => '0123456789abcdefghijkmnpqrstuvwxyz'[Math.floor(rand() * 34)]).join('');

  // ---------- Shapes ----------
  function inPoly(p, poly) {let c = false;for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {const a = poly[i], b = poly[j];if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;}
  function nearestOnPoly(p, poly) {
    let best = null, bd = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], ds = b[1] - a[1], L = dx * dx + ds * ds || 1, t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L, 0, 1), q = [a[0] + t * dx, a[1] + t * ds], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) {bd = d;best = q;}
    }
    return {p: best, d: bd};
  }
  // posts along the border every `step` metres (the arena's tape posts)
  function borderPosts(poly, step = 4) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step));for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);}
    return out;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // ---------- The state ----------
  // what we accept from another player's st.lg (anything odd is dropped, so a newer or broken client cannot break the game)
  const num = v => typeof v === 'number' && Number.isFinite(v);
  function readLg(lg) {
    if (!lg || typeof lg !== 'object' || !Array.isArray(lg.s) || lg.s.length < 5) return null;
    let [key, g, a, t0, seed] = lg.s;
    if (typeof key !== 'string' || !GAMES[g] || !num(a) || !num(t0) || !num(seed)) return null;
    const out = {s: [key.slice(0, 12), g, a | 0, t0, seed >>> 0], j: num(lg.j) ? lg.j : t0, n: num(lg.n) ? lg.n : 0};if (lg.e === 1) out.e = 1;
    const dist = !!GAMES[g].district;
    if (dist) {out.s.push(num(lg.s[5]) ? clamp(Math.round(lg.s[5]), 60, 3600) : GAMES[g].dur);if (num(lg.sl)) out.sl = clamp(lg.sl, 0, 3600);}// (#319) the round's length; your time lost to slow frames
    g = baseOf(g);
    const pair = (v, k) => Array.isArray(v) && v.length >= k && v.slice(0, k).every(num) ? v.slice(0, k) : null;
    if (g === 't') {const it = pair(lg.it, 3);if (it) out.it = [it[0] | 0, it[1], it[2], num(lg.it[3]) ? lg.it[3] : null];out.ti = num(lg.ti) ? Math.max(0, lg.ti) : 0;}
    if (g === 'c') {out.tm = lg.tm === 1 ? 1 : 0;const fc = pair(lg.fc, 2);if (fc && (fc[0] === 0 || fc[0] === 1)) out.fc = fc;out.cp = num(lg.cp) ? Math.max(0, lg.cp | 0) : 0;const tg = pair(lg.tg, 2);if (tg) out.tg = tg;}
    if (g === 'h') {out.v = num(lg.v) ? lg.v >>> 0 : 0;if (num(lg.f)) out.f = lg.f;}
    if (g === 'x') {out.r = ['c', 'l', 'd'].includes(lg.r) ? lg.r : 'l';const w = pair(lg.w, 2);if (w) out.w = w;if (pair(lg.x, 5)) out.x = lg.x.slice(0, 9).map(v => num(v) ? v : 0);if (num(lg.sl)) out.sl = clamp(lg.sl, 0, 3600);}
    return out;
  }
  // everyone in the session `key` (you included), in the order they joined
  function members(list, key) {
    return list.filter(m => m && m.lg && m.lg.s[0] === key).sort((a, b) => a.lg.j - b.lg.j || a.id - b.id);
  }
  // the sessions going on in the lobby that you are not in: {key, s, host (first member), count}
  // (a game that is over is left out: someone in it shows the result card (e), or the heist's safe-cracker has a result)
  function sessions(list, now, mine) {
    const by = new Map(), over = new Set();
    for (const m of list) if (m && m.lg && (m.lg.e === 1 || (m.lg.s[1] === 'x' && m.lg.r === 'c' && m.lg.x && m.lg.x[4]))) over.add(m.lg.s[0]);
    for (const m of list) {
      if (!m || !m.lg) continue;const s = m.lg.s;if (s[0] === mine || now > s[3] + durOf(s) + 5 || over.has(s[0])) continue;
      const e = by.get(s[0]) || {key: s[0], s, count: 0, host: m};e.count++;if (m.lg.j < e.host.lg.j) e.host = m;by.set(s[0], e);
    }
    return [...by.values()];
  }
  // a round's length: a district game's own (s[5]), else the game's
  // (#317) the sessions to tell you about: new ones someone else started, never one you were in yourself (you just left it, and
  // it is still listed until its players' "over" mark arrives). ses: sessions(); told: keys already told; own: keys you were in
  // (#319) across a district the clock waits for the slowest game: the most any player in it lost to slow frames (st.lg.sl, s).
  // The game caps a frame at 0.05 s, so below 20 fps a player moves slower than the real clock; the round is sized for 20 fps
  // or more, and this gives a slower computer its lost time back (as the heist's getaway does since #315)
  const slowOf = mem => mem.reduce((a, m) => Math.max(a, m && m.lg && num(m.lg.sl) ? m.lg.sl : 0), 0);
  function invites(ses, told, own) {return ses.filter(e => !told.has(e.key) && !own.has(e.key) && !e.host.self);}
  function durOf(s) {const G = GAMES[s[1]];return G && G.district && num(s[5]) ? clamp(s[5], 60, 3600) : G ? G.dur : 0;}
  // extra: seconds added to the clock (#319: across a district, the slowest player's time lost to slow frames, slowOf)
  function phase(s, now, extra = 0) {
    const t0 = s[3], dur = durOf(s) + extra;
    if (now < t0) return {ph: 'count', left: t0 - now};
    if (now < t0 + dur) return {ph: 'play', left: t0 + dur - now, t: now - t0};
    return {ph: 'end', left: 0, t: now - t0};
  }

  // ---------- Tag ----------
  // the newest claim wins (highest seq; the same seq: the earlier one, then the lower id)
  function itNow(list) {
    let best = null;
    for (const m of list) {const c = m.lg && m.lg.it;if (!c) continue;if (!best || c[0] > best[0] || (c[0] === best[0] && (c[2] < best[2] || (c[2] === best[2] && c[1] < best[1])))) best = c;}
    return best;
  }
  // the first "it": picked from the session's seed among those who joined before the start
  function firstIt(seed, ids) {const s = [...ids].sort((a, b) => a - b);return s.length ? s[Math.floor(rng(seed)() * s.length)] : null;}
  // on the computer of the one who is it: whom it touches now (null = nobody). others: [{id, p: [x, s], ok}] (ok: on foot, in the game)
  function tagTry(me, claim, myP, others, now) {
    if (!claim || claim[1] !== me || now - claim[2] < TAG.freeze) return null;
    let best = null, bd = TAG.range;
    for (const o of others) {if (o.id === me || o.ok === false) continue;if (o.id === claim[3] && now - claim[2] < TAG.noBack) continue;const d = dist(o.p, myP);if (d < bd) {bd = d;best = o.id;}}
    return best;
  }
  const passIt = (claim, victim, now) => [claim[0] + 1, victim, now, claim[1]];
  // who did best: the least time as it first
  function tagBoard(list) {return list.map(m => ({id: m.id, name: m.name, v: m.lg.ti || 0})).sort((a, b) => a.v - b.v || a.id - b.id);}

  // ---------- Capture the flag ----------
  function pickTeam(list) {let n0 = 0, n1 = 0;for (const m of list) if (m.lg.tm === 1) n1++;else n0++;return n1 < n0 ? 1 : 0;}
  // where the two flags are: carried by someone (the earliest pick-up that has not been tagged since) or at home
  function flagsNow(list) {
    const out = [{team: 0, carrier: null, since: 0}, {team: 1, carrier: null, since: 0}];
    const tags = [];for (const m of list) if (m.lg.tg) tags.push({by: m, id: m.lg.tg[0], t: m.lg.tg[1]});
    for (const m of list) {
      const fc = m.lg.fc;if (!fc) continue;const f = out[fc[0]];
      if (fc[0] === m.lg.tm) continue;// your own flag cannot be carried by you
      if (tags.some(t => t.id === m.id && t.t > fc[1] && t.by.lg.tm !== m.lg.tm)) continue;// tagged since the pick-up: dropped
      if (!f.carrier || fc[1] < f.since || (fc[1] === f.since && m.id < f.carrier)) {f.carrier = m.id;f.since = fc[1];}
    }
    return out;
  }
  function ctfScore(list) {const s = [0, 0];for (const m of list) s[m.lg.tm] += m.lg.cp || 0;return s;}
  // one step on your own computer: what you do now. bases: [[x, s] red, [x, s] blue]; others [{id, p, team, ok}]
  function ctfStep(me, list, myP, bases, now) {
    const mine = list.find(m => m.id === me);if (!mine) return {};
    const team = mine.lg.tm, enemy = 1 - team, F = flagsNow(list), out = {};
    const carrying = F[enemy].carrier === me;
    if (mine.lg.fc && !carrying) out.dropped = true;// someone tagged you (or another got it first)
    // tagged a moment ago: a few seconds before you can take a flag again (no taking it back at once at their ring)
    let safe = 0;for (const m of list) if (m.lg.tg && m.lg.tg[0] === me && m.lg.tm !== team) safe = Math.max(safe, CTF.safe - (now - m.lg.tg[1]));
    if (safe > 0 && safe <= CTF.safe) out.safe = safe;
    if (!carrying && !F[enemy].carrier && !out.safe && dist(myP, bases[enemy]) < CTF.pick) out.pick = enemy;
    if (carrying && dist(myP, bases[team]) < CTF.home && !F[team].carrier) out.capture = true;
    // touch an enemy who carries your flag
    const c = F[team].carrier;
    if (c !== null && c !== me) {const o = list.find(m => m.id === c);if (o && o.p && o.lg.tm !== team && dist(o.p, myP) < CTF.tag && o.ok !== false) out.tag = c;}
    return out;
  }
  function ctfWinner(score, ended, target = GAMES.c.target) {
    if (score[0] >= target || score[1] >= target) return score[0] >= target ? 0 : 1;
    if (!ended) return null;
    return score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
  }

  // ---------- Across the district (#319) ----------
  // capture the flag: street = the bases' distance by the streets (m). A capture is a run there and back (2 x street) at DIST.run;
  // 1.5 km or more: first to 1, else first to 2; the clock: that, plus DIST.spare for the start and the tags, rounded up to a
  // minute. Pay grows with the distance (a won game, a lost one).
  function ctfPlan(street) {
    const target = street >= 1500 ? 1 : 2;
    return {target, dur: Math.ceil((target * 2 * street / DIST.run + DIST.spare) / 60) * 60, pay: [Math.round(60 + street / 25), Math.round(20 + street / 100)]};
  }
  // tag: rmax = how far the farthest edge is from the zone's middle (m); the round: running that far at DIST.tagRun plus a minute,
  // rounded up to a minute (4 – 10 minutes). Pay: the winner, the others
  function tagPlan(rmax) {return {dur: clamp(Math.ceil((rmax / DIST.tagRun + DIST.tagSpare) / 60) * 60, DIST.tagMin, DIST.tagMax), pay: [Math.round(50 + rmax / 50), Math.round(15 + rmax / 200)]};}
  // the tag zone's radius t s into a round of dur s: the whole district (rmax) at first, then smaller, zoneMin at the end
  function zoneR(rmax, t, dur) {const f = clamp((t / dur - DIST.zoneFrom) / (DIST.zoneTo - DIST.zoneFrom), 0, 1);return rmax + (DIST.zoneMin - rmax) * f;}
  // in the play area: inside the outline (and, for tag across the district, inside the zone: zone = {c: [x, s], r})
  const inArea = (p, poly, zone) => inPoly(p, poly) && (!zone || dist(p, zone.c) <= zone.r);
  // (#317) seconds as it in tag: the time you are it, or the time out of the area (or not on foot) – counted once, not twice
  const tagTime = (isIt, out, dt) => isIt || out ? dt : 0;
  // (#317) where the district's outline is: always on the big map; on the minimap only when the minimap is on (off at first)
  const outlineTip = (place, minimapOn) => `The outline of ${place} is on the big map${minimapOn ? ' and the minimap' : ' (and on the minimap, if you turn it on in the pause menu)'}.`;

  // ---------- Scavenger hunt ----------
  // the places: "name|kind|x|s|r" rows -> [{name, k, x, s, r}]
  const KIND = {p: 'park', q: 'square', c: 'church', s: 'school', l: 'library', t: 'theatre / museum', a: 'sports place', y: 'playground', m: 'station', o: 'statue / memorial', b: 'bridge', x: 'place'};
  function decodePlaces(text) {return String(text || '').split('\n').filter(Boolean).map(r => {const [name, k, x, s, rr] = r.split('|');return {name, k, kind: KIND[k] || 'place', x: +x, s: +s, r: +rr};});}
  // the same list for everyone: the session's seed, the start, the candidates (already only those inside the world)
  function huntList(seed, cands, start, o = {}) {
    const n = o.n || HUNT.n, R = o.radius || HUNT.radius, away = o.away ?? HUNT.away;
    const near = cands.map((c, i) => ({c, i, d: Math.hypot(c.x - start[0], c.s - start[1])})).filter(e => e.d <= R && e.d >= away);
    const rand = rng(seed);
    for (let i = near.length - 1; i > 0; i--) {const j = Math.floor(rand() * (i + 1));[near[i], near[j]] = [near[j], near[i]];}
    for (let sp = o.spacing || HUNT.spacing; sp >= 0; sp -= 40) {
      const pick = [];
      for (const e of near) {if (pick.length >= n) break;if (pick.every(q => Math.hypot(q.c.x - e.c.x, q.c.s - e.c.s) >= sp)) pick.push(e);}
      if (pick.length >= Math.min(n, near.length) || sp <= 0) return pick.map(e => e.i);
    }
    return [];
  }
  function visit(list, cands, p, mask) {let m = mask >>> 0;list.forEach((ci, b) => {const c = cands[ci];if (c && Math.hypot(c.x - p[0], c.s - p[1]) <= c.r) m |= 1 << b;});return m >>> 0;}
  const bits = m => {let n = 0;for (let v = m >>> 0; v; v &= v - 1) n++;return n;};
  function huntBoard(list, n) {
    return list.map(m => ({id: m.id, name: m.name, n: bits(m.lg.v || 0), f: m.lg.f || null})).sort((a, b) => (a.f !== null && b.f !== null ? a.f - b.f : a.f !== null ? -1 : b.f !== null ? 1 : b.n - a.n) || a.id - b.id).map(e => ({...e, done: e.n >= n}));
  }

  // ---------- The game's runners and guard (a game alone) ----------
  // a runner flees from the chaser and stays inside the arena (it slides along the border); returns the step [dx, ds]
  function fleeStep(bot, from, poly, dt, speed, zone = null) {
    let dx = bot.x - from[0], ds = bot.s - from[1];const d = Math.hypot(dx, ds) || 1;dx /= d;ds /= d;
    const calm = d > 28;// far away: a slow wander
    if (calm) {bot.wa = (bot.wa || 0) + (Math.sin(bot.x * .13 + bot.s * .07) * .8) * dt;dx = Math.cos(bot.wa);ds = Math.sin(bot.wa);}
    // look ahead: if the step would leave the arena, turn toward the inside (the side away from the chaser first)
    const v = calm ? speed * .35 : speed, look = 6;
    for (const turn of [0, .6, -.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) {
      const c = Math.cos(turn), s = Math.sin(turn), ex = dx * c - ds * s, es = dx * s + ds * c;
      if (inArea([bot.x + ex * look, bot.s + es * look], poly, zone)) return [ex * v * dt, es * v * dt];
    }
    // (#317) out of the shrinking zone of tag across a district: back toward its middle
    if (zone && inPoly([bot.x, bot.s], poly)) {const k = dist([bot.x, bot.s], zone.c) || 1;return [(zone.c[0] - bot.x) / k * v * dt, (zone.c[1] - bot.s) / k * v * dt];}
    const q = nearestOnPoly([bot.x, bot.s], poly).p;const k = Math.hypot(q[0] - bot.x, q[1] - bot.s) || 1;return [(q[0] - bot.x) / k * v * dt, (q[1] - bot.s) / k * v * dt];
  }
  function chaseStep(bot, to, dt, speed) {const dx = to[0] - bot.x, ds = to[1] - bot.s, d = Math.hypot(dx, ds);if (d < .05) return [0, 0];const v = Math.min(speed * dt, d);return [dx / d * v, ds / d * v];}

  // ---------- The heist ----------
  // warnEarly: a warning is good up to 8 s before the patrol comes near (#315: was 25 s); hide: how long a false alarm makes the
  // crew hide (a good warning: until that pass is over, hideAfter s after); pace / run / boardExtra size the getaway (getawayTime)
  const HEIST = {roles: ['c', 'l', 'd'], speed: 10, danger: 38, first: 10, gap: [10, 20], warnEarly: 8, hide: 9, hideAfter: .5, strikes: 3, time: 150, look: 75, checkR: 22, checkCost: 25, pickupR: 14, dropR: 16,
    pace: 9, run: 6, boardExtra: 10};
  // why a heist failed (x[5]): the same text on every screen
  const FAIL = {1: 'Herr Grådig woke up and called the police. The heist is off!', 2: 'Too slow – the police found the car. The cat goes back to Herr Grådig.', 3: 'The night is over.'};
  const ROLE = {c: 'safe-cracker', l: 'lookout', d: 'driver'};
  function roleFor(list, me) {const taken = list.filter(m => m.id !== me).map(m => m.lg.r);for (const r of HEIST.roles) if (!taken.includes(r)) return r;return 'l';}
  // (#315) two players who join at the same moment both see the same free role (both became the lookout). In the countdown every
  // computer settles it the same way: by join time (then the lower id) each keeps its role unless an earlier one has it; then the
  // first free role, or the lookout when all three are taken. Returns Map id -> role.
  function settleRoles(mem) {
    const out = new Map(), taken = [];
    for (const m of mem.filter(m => m && m.lg && !m.bot).sort((a, b) => a.lg.j - b.lg.j || a.id - b.id)) {
      let r = m.lg.r;if (!HEIST.roles.includes(r) || taken.includes(r)) r = HEIST.roles.find(q => !taken.includes(q)) || 'l';
      out.set(m.id, r);taken.push(r);
    }
    return out;
  }
  function routeLen(route) {const out = [0];for (let i = 1; i < route.length; i++) out.push(out[i - 1] + dist(route[i], route[i - 1]));return out;}
  // the patrol's passes from the start t0: [{t, dir}] (dir 1 along the route, -1 back), the same for everyone (the seed)
  function patrolPasses(seed, t0, dur, route) {
    const rand = rng(seed ^ 0x9e3779b9), L = routeLen(route), len = L[L.length - 1] / HEIST.speed, out = [];
    for (let t = t0 + HEIST.first; t < t0 + dur; t += len + HEIST.gap[0] + rand() * (HEIST.gap[1] - HEIST.gap[0])) out.push({t, dir: rand() < .5 ? 1 : -1, len});
    return out;
  }
  function patrolAt(route, passes, now, L = routeLen(route)) {
    for (const P of passes) {
      if (now < P.t || now > P.t + P.len) continue;
      let d = (now - P.t) * HEIST.speed;if (P.dir < 0) d = L[L.length - 1] - d;
      let i = 1;while (i < L.length - 1 && L[i] < d) i++;
      const a = route[i - 1], b = route[i], f = clamp((d - L[i - 1]) / ((L[i] - L[i - 1]) || 1), 0, 1);
      const hx = (b[0] - a[0]) * P.dir, hs = (b[1] - a[1]) * P.dir;
      return {x: a[0] + (b[0] - a[0]) * f, s: a[1] + (b[1] - a[1]) * f, hx, hs, pass: P, d};
    }
    return null;
  }
  // the patrol is near the site office: turning the dial now is heard
  const danger = (pos, office) => !!pos && Math.hypot(pos.x - office[0], pos.s - office[1]) < HEIST.danger;
  // when each pass is near the office: [{a, b}] (in, out; null: never), the same for everyone (the seed)
  function dangerSpans(route, passes, office, step = .1) {
    const L = routeLen(route);
    return passes.map(P => {let a = null, b = null;for (let t = P.t; t <= P.t + P.len + 1e-9; t += step) if (danger(patrolAt(route, [P], t, L), office)) {if (a === null) a = t;b = t;}return a === null ? null : {a, b};});
  }
  // what a warning at t is about: {k: the pass (-1: none, a false alarm), good: before the patrol comes near, within warnEarly s}
  function warnFor(spans, t) {
    for (let k = 0; k < spans.length; k++) {const D = spans[k];if (!D) continue;if (t >= D.a - HEIST.warnEarly && t < D.a) return {k, good: true};if (t >= D.a && t <= D.b) return {k, good: false};}
    return {k: -1, good: false};
  }
  // a warning counts when the patrol is on its way in (on the street, not yet near the office, and not long before it comes)
  function warnGood(route, passes, office, now) {return warnFor(dangerSpans(route, passes, office), now).good;}
  // (#317) what a warning at t was: good (in time), late (the car is at the office), early (the car is on the street but not near
  // yet), gone (it has passed and drives away), none (no car on the street: a false alarm). passes: patrolPasses
  function warnKind(spans, passes, t) {
    const w = warnFor(spans, t);if (w.k >= 0) return w.good ? 'good' : 'late';
    for (let k = 0; k < passes.length; k++) {const P = passes[k], D = spans[k];if (t < P.t || t > P.t + P.len) continue;return D && t > D.b ? 'gone' : 'early';}
    return 'none';
  }
  // (#317) the lookout's tally by warnKind: a too-early warning is not a false alarm (nothing was there); one when the car is
  // already there or driving away is too late. n = {good, early, late, gone, none}
  const warnTally = n => {const k = x => n[x] || 0, late = k('late') + k('gone');return `${k('good')} good${k('early') ? `, ${k('early')} too early` : ''}${late ? `, ${late} too late` : ''}, ${k('none')} false`;};
  // the crew hides from a warning at t until: that pass is past the office (a good or late warning); a false alarm (no car out): a
  // short while (the crew cannot tell). (#317) A too-early warning (or one when the car drives away) does not make anyone hide:
  // the lookout's screen says so. Without passes (an older caller): as before #317
  function hideUntil(spans, t, passes) {
    const w = warnFor(spans, t);if (w.k >= 0) return spans[w.k].b + HEIST.hideAfter;
    if (passes) {const k = warnKind(spans, passes, t);if (k === 'early' || k === 'gone') return t;}
    return t + HEIST.hide;
  }
  // hide now? warns: the times of the lookouts' last warnings
  const hiding = (spans, warns, now, passes) => warns.some(t => t <= now + .05 && now < hideUntil(spans, t, passes));
  // the getaway: the street route's length (m), the time (s) for it: the crew runs from the farthest spot (board m) to the car, gets
  // in, and drives the streets at a steady pace with the bends (HEIST.pace), rounded up to 5 s
  function getawayTime(L, board) {return Math.ceil((board / HEIST.run + HEIST.boardExtra + L / HEIST.pace) / 5) * 5;}
  // how far it still is by the streets from p: to the nearest point of the route, then along it (route: [x, s] points; cum: routeLen)
  function streetLeft(route, cum, p) {
    let bd = Infinity, left = 0;const L = cum[cum.length - 1];
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1], b = route[i], dx = b[0] - a[0], ds = b[1] - a[1], q = dx * dx + ds * ds || 1, t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / q, 0, 1), d = Math.hypot(a[0] + dx * t - p[0], a[1] + ds * t - p[1]);
      if (d < bd) {bd = d;left = d + L - (cum[i - 1] + (cum[i] - cum[i - 1]) * t);}
    }
    return route.length > 1 ? left : dist(route[0] || p, p);
  }
  // the cat counts at the drop only in the driver's car (when the crew has a driver): you (mode, v the vehicle's number) and the
  // driver's online state (st.v, st.s 'd')
  const inDriversCar = (you, dst) => !!you && you.mode === 'passenger' && you.v >= 0 && !!dst && dst.s === 'd' && dst.v === you.v;
  // the getaway clock: the deadline, plus the time the crew's games lost to slow frames (x[8] >= 2: a safe-cracker of #315 or later)
  function getawayLeft(x, mem, now) {
    if (!x || x[0] < 2) return null;let lost = 0;
    if (x[8] >= 2) for (const m of mem) if ((m.lg.r === 'c' || m.lg.r === 'd') && num(m.lg.sl)) lost = Math.max(lost, m.lg.sl);
    return x[3] + lost - now;
  }
  // the dial: 40 numbers, three numbers to find (right, left, right), a click within half a number of the right one
  class Safe {
    constructor(seed) {
      const r = rng(seed ^ 0x5afe);this.combo = [];while (this.combo.length < 3) {const n = Math.floor(r() * 40);if (this.combo.every(c => Math.abs(c - n) > 6)) this.combo.push(n);}
      this.step = 0;this.pos = 0;this.dir = 0;this.turned = 0;this.wrong = 0;this.open = false;
    }
    get want() {return this.step % 2 === 0 ? 1 : -1;}// clockwise, then anticlockwise, then clockwise
    turn(d) {if (this.open || !d) return;this.pos = ((this.pos + d) % 40 + 40) % 40;const dir = Math.sign(d);if (dir !== this.dir) {this.dir = dir;this.turned = 0;}this.turned += Math.abs(d);}
    // how near the right number (1 = on it): the click and the rumble come only when you turn the right way
    feel() {if (this.open || this.dir !== this.want) return 0;const c = this.combo[this.step], d = Math.min(Math.abs(this.pos - c), 40 - Math.abs(this.pos - c));return d <= .5 ? 1 : d < 2 ? .25 : 0;}
    set() {
      if (this.open) return {open: true};
      const c = this.combo[this.step], d = Math.min(Math.abs(this.pos - c), 40 - Math.abs(this.pos - c));
      if (d <= .5 && this.dir === this.want && this.turned >= 2) {this.step++;this.turned = 0;if (this.step >= 3) this.open = true;return {ok: true, open: this.open, step: this.step};}
      this.wrong++;return {ok: false, step: this.step};
    }
  }
  const spotted = (checks, p) => checks.some(c => Math.hypot(c.p[0] - p[0], c.p[1] - p[1]) < HEIST.checkR);
  // stars (1-3) and pay from how it went
  // (#315: every computer works it out from the safe-cracker's x alone, so all see the same stars and pay: heistPay)
  function heistResult({strikes = 0, crack = 120, left = 0, good = 0, passes = 0}) {
    let stars = 1;if (strikes === 0) stars++;if (left > 30 && crack < 150) stars++;
    const pay = Math.round(120 + stars * 60 + Math.min(60, good * 15) + Math.max(0, Math.min(60, left)));
    return {stars: clamp(stars, 1, 3), pay, good, passes};
  }
  // the result from the shared state (x of a safe-cracker of #315 or later; an older one: the numbers this computer has, as before)
  function heistPay(x, local = {}) {
    const shared = x.length >= 9 && x[8] >= 2;
    return heistResult({strikes: x[1], crack: shared ? x[6] : local.crack || 100, left: x[4] === 1 ? x[2] : 0, good: shared ? x[7] : local.good || 0});
  }

  // ---------- Saved records ----------
  const STORE = 'haarklous-lobbygames-v1';
  function readSave(store) {
    let o = null;try {o = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {o = null;}
    const plain = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    o = plain(o);const best = plain(o.best), out = {played: num(o.played) ? o.played : 0, wins: num(o.wins) ? o.wins : 0, best: {}};
    for (const k of ['tag', 'ctf', 'hunt', 'heist', 'heistStars']) if (num(best[k]) && best[k] > 0) out.best[k] = best[k];
    const gs = plain(o.games);for (const g of Object.keys(GAMES)) {const v = gs[g];if (Array.isArray(v) && num(v[0]) && num(v[1])) (out.games || (out.games = {}))[g] = [Math.max(0, v[0] | 0), Math.max(0, v[1] | 0)];}
    return out;
  }
  // a game played to its end (alone or with others): played +1, won +1 (#315: before, only games alone and the heist counted);
  // games: per game [played, won] (older saves have none: they start at 0)
  function record(save, g, won) {
    save.played++;if (won) save.wins++;
    if (!save.games) save.games = {};const e = save.games[g] || (save.games[g] = [0, 0]);e[0]++;if (won) e[1]++;
    return save;
  }
  // lower is better for times; heistStars: higher is better
  function better(save, k, v, higher) {const b = save.best[k];if (b === undefined || (higher ? v > b : v < b)) {save.best[k] = v;return true;}return false;}
  const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

  return {GAMES, TAG, CTF, HUNT, HEIST, ROLE, KIND, DIST, baseOf, nounOf, joinLine, startedLine, tagTime, outlineTip, warnTally, durOf, slowOf, invites, ctfPlan, tagPlan, zoneR, inArea, warnKind, hash, rng, newKey, inPoly, nearestOnPoly, borderPosts, readLg, members, sessions, phase,
    itNow, firstIt, tagTry, passIt, tagBoard, pickTeam, flagsNow, ctfScore, ctfStep, ctfWinner, decodePlaces, huntList, visit, bits, huntBoard,
    fleeStep, chaseStep, roleFor, settleRoles, routeLen, patrolPasses, patrolAt, danger, dangerSpans, warnFor, warnGood, hideUntil, hiding, getawayTime, streetLeft,
    inDriversCar, getawayLeft, FAIL, Safe, spotted, heistResult, heistPay, STORE, readSave, record, better, clock};
});

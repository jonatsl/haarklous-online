/* The Bygdøy museums, the Vigeland statue hunt and Ekebergparken (issue #255): the rules, with no three.js (Node-tested in
 * tests/museums.test.cjs). The places come from museums-data.js (tools/make-museums.cjs); the game round them is
 * game-museums.js (the museums) and game-parks.js (Vigelandsparken, Ekebergparken).
 * - POSES: the poses a figure can take ({y hips height, px hips pitch, t torso [x, y, z], n neck [x, y], aL / aR arms
 *   [forward, out, twist, elbow], lL / lR legs [forward, out, knee]}); the same numbers pose a statue and a player
 *   (applyPose on a GameAvatars figure's joints). figure(pose, scale) -> the statue's parts as capsules and balls (the same
 *   skeleton as game-avatars.js), for the statue models.
 * - GROUPS: the extra figures of a statue group ([dx, dy, dz, yaw, pitch, pose, scale]); the main figure is the one you copy.
 * - MUSEUMS: Frammuseet, Kon-Tiki Museet, Norsk Folkemuseum: ticket price, the five things to find (stamp card), the signs.
 * - TRAIL: the ten made-up sculptures of the Ekeberg trail (kind, name, material); MEAL: the window table's dinner.
 * - The save (KEY): stamps per museum, the day of each ticket, the statues posed (20 bits), the trail (10 bits), meals;
 *   load / merge (two copies join as a union) / badges(save).
 * - netPose(i) / readPose(st): st.vp, the statue whose pose you hold (others see your figure in it).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Museums = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-museums-v1';
  const P2 = Math.PI / 2;
  // ---------------- Poses ----------------
  const base = {y: .95, px: 0, t: [0, 0, 0], n: [0, 0], aL: [0, .08, 0, 0], aR: [0, .08, 0, 0], lL: [0, 0, 0], lR: [0, 0, 0]};
  const pose = o => ({...base, ...o});
  const POSES = {
    stand: pose({}),
    angry: pose({t: [.08, 0, 0], n: [-.12, 0], aL: [-.3, .38, 0, .25], aR: [-.3, .38, 0, .25], lL: [.3, .06, -.55], lR: [-.05, .06, 0]}),
    swing: pose({t: [.18, 0, 0], n: [.25, 0], aL: [1.15, .55, 0, .3], aR: [1.15, .55, 0, .3], lL: [.15, .22, -.15], lR: [-.1, .22, -.05]}),
    run: pose({y: .9, t: [-.28, 0, 0], n: [.2, 0], aL: [-.75, .12, 0, 1.0], aR: [.95, .12, 0, 1.3], lL: [.95, 0, -1.0], lR: [-.65, 0, -1.1]}),
    lookup: pose({t: [.12, 0, 0], n: [.65, 0], aL: [.15, .2, 0, .2], aR: [.5, .1, 0, 1.6]}),
    dance: pose({t: [0, 0, .12], aL: [2.55, .55, 0, .6], aR: [2.2, .35, 0, .45], lR: [.45, .5, -.85]}),
    carry: pose({t: [.06, 0, -.06], n: [-.2, .3], aL: [.55, -.1, 0, 1.7], aR: [.1, .15, 0, .3], lL: [.05, .05, -.1]}),
    think: pose({t: [-.12, 0, 0], n: [-.3, 0], aL: [.45, -.25, 0, 1.25], aR: [.95, -.15, 0, 2.3], lR: [.12, .02, -.25]}),
    stretch: pose({y: 1.0, t: [.1, 0, 0], n: [.35, 0], aL: [3.0, .15, 0, .05], aR: [3.0, .15, 0, .05]}),
    leap: pose({y: 1.1, t: [-.1, 0, 0], aL: [.35, 1.35, 0, .2], aR: [.35, 1.35, 0, .2], lL: [1.0, 0, -.2], lR: [-.75, 0, -.45]}),
    old: pose({y: .88, t: [-.5, 0, 0], n: [.45, 0], aL: [.35, .1, 0, .3], aR: [.75, .05, 0, .35], lL: [.25, 0, -.4], lR: [.05, 0, -.3]}),
    wrestle: pose({y: .82, t: [-.38, 0, 0], n: [.3, 0], aL: [1.35, .3, 0, .6], aR: [1.35, .3, 0, .6], lL: [.45, .3, -.6], lR: [-.25, .3, -.45]}),
    lift: pose({y: .9, t: [.06, 0, 0], n: [.25, 0], aL: [2.9, .35, 0, .25], aR: [2.9, .35, 0, .25], lL: [.1, .28, -.25], lR: [-.05, .28, -.2]}),
    sitback: pose({y: .2, t: [.12, 0, 0], aL: [.95, -.05, 0, 1.0], aR: [.95, -.05, 0, 1.0], lL: [1.35, .1, -1.75], lR: [1.35, .1, -1.75]}),
    kneel: pose({y: .55, t: [-.08, 0, 0], n: [-.15, 0], aL: [.35, .05, 0, .55], aR: [.35, .05, 0, .55], lL: [0, .08, -1.57], lR: [0, .08, -1.57]}),
    box: pose({y: .9, t: [-.18, .2, 0], aL: [1.45, .15, 0, 2.1], aR: [1.1, .25, 0, 2.3], lL: [.35, .1, -.35], lR: [-.25, .1, -.2]}),
    sitface: pose({y: .2, t: [-.15, 0, 0], n: [-.1, 0], aL: [1.25, .1, 0, .3], aR: [1.25, .1, 0, .3], lL: [1.3, .55, -2.3], lR: [1.3, .55, -2.3]}),
    hug: pose({y: .62, t: [-.15, 0, 0], aL: [.95, .95, 0, .75], aR: [.95, .95, 0, .75], lL: [1.45, .1, -1.5], lR: [-.2, .1, -1.45]}),
    stoop: pose({y: .86, t: [-.75, 0, 0], n: [.65, 0], aL: [.85, .05, 0, .1], aR: [.85, .05, 0, .1], lL: [.3, .05, -.45], lR: [.3, .05, -.45]}),
    reach: pose({y: 1.0, t: [.08, 0, 0], n: [.5, 0], aL: [3.0, .1, 0, .1], aR: [2.6, .15, 0, .55], lL: [.95, 0, -1.25]}),
    wheel: pose({t: [.4, 0, 0], n: [.5, 0], aL: [2.95, .25, 0, .2], aR: [2.95, .25, 0, .2], lL: [-.45, 0, -1.0], lR: [-.3, 0, -.8]})
  };
  // The extra figures of a group: [dx, dy, dz, yaw, pitch, pose, scale] (the main figure stands at 0, facing -z).
  const GROUPS = {
    swing: [[0, 1.25, -.55, 0, 1.3, 'leap', .5]],
    run: [[.85, 0, .1, 0, 0, 'run', .78]],
    lookup: [[.75, 0, 0, -.2, 0, 'lookup', .72]],
    carry: [[-.25, .98, -.12, .5, 0, 'sitback', .38]],
    wrestle: [[0, 0, -.95, Math.PI, 0, 'wrestle', 1]],
    lift: [[0, 1.95, -.05, P2, P2, 'stand', .92]],
    sitback: [[0, 0, .42, Math.PI, 0, 'sitback', 1]],
    kneel: [[.85, 0, .25, -.35, 0, 'kneel', 1], [-.85, 0, .25, .35, 0, 'kneel', 1]],
    box: [[0, 0, -1.05, Math.PI, 0, 'box', 1]],
    sitface: [[0, 0, -1.25, Math.PI, 0, 'sitface', .95]],
    hug: [[.45, 0, -.55, .3, 0, 'stand', .45], [-.45, 0, -.55, -.3, 0, 'lookup', .45], [.2, 0, -.85, 0, 0, 'angry', .42], [-.2, 0, -.9, .1, 0, 'run', .4]],
    stoop: [[.9, 0, .05, -.15, 0, 'stoop', 1]]
  };
  // How big the main figure of each statue is (children are smaller); the decoration figures use DECOR.
  const SCALE = {angry: .62, run: .78, lookup: .72, kneel: .75, box: .8, hug: 1};
  const DECOR = ['stand', 'dance', 'think', 'stretch', 'carry', 'run', 'lookup', 'old', 'angry', 'leap', 'kneel', 'hug'];

  // ---------------- The skeleton (as game-avatars.js): a figure's parts in its own frame (feet at y 0, facing -z) ----------------
  function euler(x, y, z) {// three.js Euler order XYZ: R = Rx * Ry * Rz
    const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
    return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
  }
  const mul = (A, B) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]));
  const app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  const child = (F, pos, rot) => {const p = app(F.R, pos);return {o: [F.o[0] + p[0], F.o[1] + p[1], F.o[2] + p[2]], R: mul(F.R, rot ? euler(rot[0], rot[1], rot[2]) : euler(0, 0, 0))};};
  const at = (F, v) => {const p = app(F.R, v);return [F.o[0] + p[0], F.o[1] + p[1], F.o[2] + p[2]];};
  // -> {caps: [[ax, ay, az, bx, by, bz, r]], balls: [[x, y, z, r]]}
  function figure(P, sc = 1) {
    P = typeof P === 'string' ? POSES[P] || POSES.stand : P;
    const caps = [], balls = [], S = v => v.map(q => q * sc);
    const cap = (F, a, b, r) => {const A = at(F, a), B = at(F, b);caps.push([...S(A), ...S(B), r * sc]);};
    const hips = {o: [0, P.y, 0], R: euler(P.px, 0, 0)};
    cap(hips, [-.09, -.01, 0], [.09, -.01, 0], .135);
    const torso = child(hips, [0, 0, 0], P.t);
    cap(torso, [0, .1, 0], [0, .42, 0], .165);
    const neck = child(torso, [0, .58, 0], [P.n[0], P.n[1], 0]);cap(neck, [0, -.06, 0], [0, .08, 0], .055);
    const head = child(neck, [0, .14, 0]);const hc = at(head, [0, .03, 0]);balls.push([...S(hc), .118 * sc]);
    for (const [side, A] of [[-1, P.aL], [1, P.aR]]) {
      const sh = child(torso, [side * .22, .5, 0], [A[0], A[2], side > 0 ? A[1] : -A[1]]);// out: the left arm's z is negative
      cap(sh, [0, 0, 0], [0, -.27, 0], .058);
      const el = child(sh, [0, -.29, 0], [A[3], 0, 0]);cap(el, [0, 0, 0], [0, -.23, 0], .047);balls.push([...S(at(el, [0, -.28, 0])), .052 * sc]);
    }
    for (const [side, L] of [[-1, P.lL], [1, P.lR]]) {
      const hp = child(hips, [side * .1, -.05, 0], [L[0], 0, side > 0 ? L[1] : -L[1]]);cap(hp, [0, 0, 0], [0, -.41, 0], .078);
      const kn = child(hp, [0, -.43, 0], [L[2], 0, 0]);cap(kn, [0, 0, 0], [0, -.4, 0], .062);cap(kn, [0, -.44, .03], [0, -.46, -.15], .048);
    }
    return {caps, balls};
  }
  // The lowest point of a figure (for standing it on its plinth): min y of its parts less their radius.
  function lowest(f) {let m = Infinity;for (const c of f.caps) m = Math.min(m, c[1] - c[6], c[4] - c[6]);for (const b of f.balls) m = Math.min(m, b[1] - b[3]);return m;}
  // On a GameAvatars figure (after its own pose()): the joints take the pose. k blends from the figure's pose (0..1).
  function applyPose(av, name, k = 1) {
    const P = POSES[name];if (!P || !av || !av.joints) return false;const J = av.joints, mix = (o, x, y, z) => {o.rotation.x += (x - o.rotation.x) * k;o.rotation.y += (y - o.rotation.y) * k;o.rotation.z += (z - o.rotation.z) * k;};
    J.hips.position.y += (P.y - J.hips.position.y) * k;mix(J.hips, P.px, 0, 0);mix(J.torso, P.t[0], P.t[1], P.t[2]);mix(J.neck, P.n[0], P.n[1], 0);if (J.head) mix(J.head, 0, 0, 0);
    mix(J.L.sh, P.aL[0], P.aL[2], -P.aL[1]);mix(J.L.el, P.aL[3], 0, 0);mix(J.R.sh, P.aR[0], P.aR[2], P.aR[1]);mix(J.R.el, P.aR[3], 0, 0);
    mix(J.legs.L.hip, P.lL[0], 0, -P.lL[1]);mix(J.legs.L.kn, P.lL[2], 0, 0);mix(J.legs.R.hip, P.lR[0], 0, P.lR[1]);mix(J.legs.R.kn, P.lR[2], 0, 0);
    return true;
  }

  // ---------------- The museums ----------------
  // things: [id, label, where ('deck' on the ship, 'floor' in the hall, 'raft' on the raft, 'post' outdoors), a (m along the hall
  // from its middle, + away from the door), b (m across): where its brass plate stands (□ there), what the plate says]
  const MUSEUMS = {
    fram: {name: 'Frammuseet', short: 'Fram', price: 140, glyph: '🏛', colour: '#5d4037',
      hello: 'The polar ship Fram: walk up the stairs and onto her deck.',
      things: [
        ['wheel', 'The ship\'s wheel', 'deck', -13.3, 1.3, 'Steer from here: the wheel at the back of the deck.'],
        ['bell', 'The ship\'s bell', 'deck', 10.6, 2.9, 'The bell rang every half hour, day and night.'],
        ['sledge', 'The dog sledge', 'floor', -9, -6.1, 'A sledge and a dog team took them over the ice.'],
        ['bear', 'The polar bear', 'floor', 18.5, -4.7, 'A polar bear on the ice: they met many of them.'],
        ['kayak', 'The skin kayak', 'floor', 4, -7.0, 'A light kayak of skin on a wooden frame.']]},
    kontiki: {name: 'Kon-Tiki Museet', short: 'Kon-Tiki', price: 140, glyph: '🏛', colour: '#bf360c',
      hello: 'The balsa raft Kon-Tiki: step onto it and look round.',
      things: [
        ['oar', 'The steering oar', 'raft', -6.4, 1.0, 'One long oar at the back steered the whole raft.'],
        ['cabin', 'The bamboo cabin', 'raft', .4, 2.2, 'Six men slept in this small cabin of bamboo and leaves.'],
        ['parrot', 'The parrot', 'raft', -1.2, -2.1, 'A green parrot sailed with them for a while.'],
        ['shark', 'The whale shark', 'floor', 9, 4.3, 'The biggest fish in the sea: it only eats tiny things.'],
        ['head', 'The stone head', 'floor', -10, -4.8, 'A big stone head, like the ones on Rapa Nui.']]},
    folk: {name: 'Norsk Folkemuseum', short: 'Folkemuseet', price: 180, glyph: '🏛', colour: '#6d4c41',
      hello: 'An open-air walk among old farm houses: find the five things on your card.',
      things: [
        ['church', 'The stave church', 'post', 0, 0, 'A church of wood with dragons on the roof, about 800 years old.'],
        ['stabbur', 'The storehouse on posts', 'post', 0, 0, 'Food was kept up on posts, away from mice and damp.'],
        ['cabin', 'The turf-roof cabin', 'post', 0, 0, 'Grass on the roof kept the house warm in winter.'],
        ['well', 'The old well', 'post', 0, 0, 'Water for the farm came up in a bucket from here.'],
        ['goat', 'The farm goat', 'post', 0, 0, 'Goats gave milk for cheese. This one wants a pat.']]}
  };
  const MUSEUM_IDS = ['fram', 'kontiki', 'folk'];
  // ---------------- The Ekeberg trail: ten made-up sculptures (shapes of the game's own) ----------------
  const TRAIL = [
    ['stack', 'Stacked Light', 'steel'], ['ring', 'The Open Ring', 'steel'], ['twist', 'Turning Column', 'granite'], ['slabs', 'Three Leaning Stones', 'granite'],
    ['arch', 'Gate to the Fjord', 'red'], ['spheres', 'Seven Moons', 'bronze'], ['ribbon', 'Wind Ribbon', 'red'], ['disc', 'The Lid', 'bronze'],
    ['cone', 'Broken Cone', 'marble'], ['frame', 'Empty Cube', 'steel']];
  const MEAL = {name: 'Dagens middag', price: 289, text: 'Baked cod with butter sauce and potatoes'};

  // ---------------- The save ----------------
  const dayOf = (ms = Date.now()) => {const d = new Date(ms);return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();};
  const bits = (v, n) => Array.from({length: n}, (_, i) => !!(Array.isArray(v) ? v[i] : 0)).map(b => b ? 1 : 0);
  function load(text) {
    let o = null;try {o = text ? JSON.parse(text) : null;} catch (e) {o = null;}
    o = o && typeof o === 'object' ? o : {};
    const st = {}, tk = {};for (const id of MUSEUM_IDS) {st[id] = bits(o.st && o.st[id], 5);tk[id] = Number.isFinite(+(o.tk && o.tk[id])) ? +(o.tk && o.tk[id]) : 0;}
    return {st, tk, vig: bits(o.vig, 20), eke: bits(o.eke, 10), meals: Math.max(0, +o.meals || 0)};
  }
  function merge(a, b) {
    const A = load(JSON.stringify(a || {})), B = load(JSON.stringify(b || {})), or = (x, y) => x.map((v, i) => v || y[i] ? 1 : 0);
    const st = {}, tk = {};for (const id of MUSEUM_IDS) {st[id] = or(A.st[id], B.st[id]);tk[id] = Math.max(A.tk[id], B.tk[id]);}
    return {st, tk, vig: or(A.vig, B.vig), eke: or(A.eke, B.eke), meals: Math.max(A.meals, B.meals)};
  }
  const count = v => v.reduce((n, b) => n + (b ? 1 : 0), 0);
  const hasTicket = (save, id, ms = Date.now()) => save.tk[id] === dayOf(ms);
  // A stamp (thing i in museum id): needs today's ticket. -> 'new' | 'had' | 'ticket'
  function stamp(save, id, i, ms = Date.now()) {if (!hasTicket(save, id, ms)) return 'ticket';if (save.st[id][i]) return 'had';save.st[id][i] = 1;return 'new';}
  const cardDone = (save, id) => count(save.st[id]) === 5;
  function badges(save) {
    const out = [];for (const id of MUSEUM_IDS) if (cardDone(save, id)) out.push('museum-' + id);
    if (MUSEUM_IDS.every(id => cardDone(save, id))) out.push('museum-all');
    if (count(save.vig) >= 1) out.push('vigeland-1');if (count(save.vig) === 20) out.push('vigeland-20');
    if (count(save.eke) === 10) out.push('ekeberg-trail');if (save.meals > 0) out.push('ekeberg-dinner');
    return out;
  }
  // ---------------- Online ----------------
  const netPose = i => Number.isInteger(i) && i >= 0 && i < 20 ? i : undefined;
  const readPose = st => st && Number.isInteger(st.vp) && st.vp >= 0 && st.vp < 20 ? st.vp : -1;
  // ---------------- Shapes ----------------
  // The smallest rectangle round a ring [[x, s]]: {c: [x, s], L, W, u (unit along L), v} (u is a long side's direction).
  function frame(P) {
    let best = null;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);if (L < .3) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]];let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of P) {const pu = p[0] * u[0] + p[1] * u[1], pv = p[0] * v[0] + p[1] * v[1];u0 = Math.min(u0, pu);u1 = Math.max(u1, pu);v0 = Math.min(v0, pv);v1 = Math.max(v1, pv);}
      const A = (u1 - u0) * (v1 - v0);if (!best || A < best.A) best = {A, u, v, u0, u1, v0, v1};
    }
    let {u, v, u0, u1, v0, v1} = best;
    if (v1 - v0 > u1 - u0) {[u, v] = [v, [-u[0], -u[1]]];[u0, u1, v0, v1] = [v0, v1, -u1, -u0];}// the long side along u (v stays at right angles)
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    return {c: [u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv], L: u1 - u0, W: v1 - v0, u, v};
  }
  // A frame's point (a along u, b along v from the middle) -> [x, s]; and back.
  const fpt = (F, a, b) => [F.c[0] + F.u[0] * a + F.v[0] * b, F.c[1] + F.u[1] * a + F.v[1] * b];
  const fab = (F, x, s) => {const dx = x - F.c[0], ds = s - F.c[1];return [dx * F.u[0] + ds * F.u[1], dx * F.v[0] + ds * F.v[1]];};
  // The heading (0 = facing -s, as GameWater's) of a direction [x, s].
  const heading = (dx, ds) => Math.atan2(dx, -ds);
  const pairs = f => {const out = [];for (let i = 0; i + 1 < f.length; i += 2) out.push([f[i], f[i + 1]]);return out;};
  // The nearest of a list of points within r: -> index or -1
  function nearest(list, x, s, r) {let best = -1, bd = r;list.forEach((p, i) => {const d = Math.hypot(p[0] - x, p[1] - s);if (d < bd) {bd = d;best = i;}});return best;}

  return {KEY, POSES, GROUPS, SCALE, DECOR, figure, lowest, applyPose, MUSEUMS, MUSEUM_IDS, TRAIL, MEAL,
    dayOf, load, merge, count, hasTicket, stamp, cardDone, badges, netPose, readPose, frame, fpt, fab, heading, pairs, nearest};
});

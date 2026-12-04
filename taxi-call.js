/* Call a taxi on the phone (issue #301, idea 46 "a phone: map, messages, camera, taxi call"): the pure part, Node-tested in
 * tests/taxi-call.test.cjs. The game side is game-taxi-call.js.
 * Roads: every car street the map has (the old square's D.roads, the district patches' roads and the roads of every west /
 *   north / east / fjord tile, read straight from the tiles' packed road streams by tileRoads, so no tile is decoded whole).
 *   No tunnels: the map tools leave tunnel ways out, so a taxi always drives on the ground. No one-way data (as traffic.js).
 * TaxiCall.builder() -> {add(ways), finish()} -> the graph G (typed arrays): nodes x / s, edges a / b / kind / len (CSR adjacency
 *   off / adj), comp (the connected piece of each node; G.main = the biggest), a 50 m grid of edges for nearest().
 *   Ways share points where OSM ways share nodes (merged within 0.6 m); a dead end within 8 m of another street is joined to it
 *   (the seams between the map's data sets).
 * nearest(G, x, s, {small}) -> the nearest street point {e, t, x, s, d} on the main piece (small: no motorway or trunk, for a
 *   pick-up or a drop-off: nobody stands on the E6).
 * route(G, A, B) -> {pts (x, s pairs), kind (per piece), cum (metres), L, time (s)} along the streets from A to B (A*, the time
 *   at each street kind's speed); spawnFor(G, P, {min, max}) -> a street point some hundred metres from P by the streets and the
 *   route from it to P (where the called taxi appears).
 * Drive(route): the taxi along a route: speed by street kind, slow in bends and at the end, keeps a gap to what is ahead
 *   (step(dt, gap)), pose(d) (x, s, heading, keeping right), eta().
 * fare(m): start fee + per km (the taxi driver job's prices, game-jobs.js taxiFare: 65 kr + 20 kr a km of street).
 * Call: the state machine finding -> coming -> waiting -> riding -> arrived -> leaving -> gone (or failed / cancelled).
 * PLACES + resolve(sources): the well-known places on the list, found by name in data the game already has.
 */
(function (root, factory) {
  const api = factory();api.factory = factory;// (game-taxi-call.js runs the same code in a Web Worker)
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TaxiCall = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // ---------- Street kinds a taxi drives on, and how fast (km/h) ----------
  // (the last, 'tunnel', is made here: a main street the map tools cut where it goes into a tunnel, joined again below ground)
  const KINDS = ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'tunnel'];
  const KMH = {motorway: 80, motorway_link: 50, trunk: 70, trunk_link: 45, primary: 50, primary_link: 40, secondary: 50, secondary_link: 40, tertiary: 40, tertiary_link: 35, residential: 30, unclassified: 30, living_street: 15, tunnel: 50};
  const WIDTH = {motorway: 12, motorway_link: 7, trunk: 12, trunk_link: 7, primary: 11, primary_link: 7, secondary: 9, secondary_link: 6, tertiary: 8, tertiary_link: 6, residential: 6.5, unclassified: 6, living_street: 5, tunnel: 8};
  const KIND = Object.fromEntries(KINDS.slice(0, -1).map((k, i) => [k, i])), TUN = KINDS.length - 1;
  const SPEED = KINDS.map(k => KMH[k] / 3.6), VMAX = Math.max(...SPEED);
  const BIG = KINDS.map(k => /^(motorway|trunk)/.test(k));
  // Keep right: the middle of the right half, leaving room for parked cars (traffic.js laneOffset).
  const laneOffset = w => Math.max(1.15, Math.min(w / 4, w / 2 - 3.05));
  const OFF = KINDS.map(k => laneOffset(WIDTH[k]));
  // ---------- The fare ----------
  const FARE = {start: 65, perKm: 20};
  const fare = m => Math.round(FARE.start + FARE.perKm * Math.max(0, m) / 1000);
  // A guess before the route is known: streets are about 1.35 x the straight line.
  const guess = m => fare(m * 1.35);

  // ---------- The packed roads of a west-format tile (west-tiles.js: road = kind, name + 1, n, line), car streets only ----------
  const bytes = b64 => {
    if (typeof atob === 'function') {const bin = atob(b64), out = new Uint8Array(bin.length);for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);return out;}
    return new Uint8Array(Buffer.from(b64, 'base64'));
  };
  function tileRoads(W, tile) {
    const out = [];if (!tile.r) return out;
    const b = bytes(tile.r), Q = W.q || .2, ox = tile.x0 - (W.pad ?? 100), os = tile.s0 - (W.pad ?? 100);let i = 0;
    const u = () => {let v = 0, m = 1, c;do {c = b[i++];v += (c & 127) * m;m *= 128;} while (c & 128);return v;};
    const z = () => {const v = u();return v % 2 ? -(v + 1) / 2 : v / 2;};
    const r2 = v => Math.round(v * 100) / 100;
    while (i < b.length) {
      const k = W.roadKinds[u()];u();const n = u();const car = KIND[k] !== undefined;
      let x = u(), s = u();const p = car ? new Array(n * 2) : null;if (car) {p[0] = r2(ox + x * Q);p[1] = r2(os + s * Q);}
      for (let c = 1; c < n; c++) {x += z();s += z();if (car) {p[c * 2] = r2(ox + x * Q);p[c * 2 + 1] = r2(os + s * Q);}}
      if (car) out.push({k, p});
    }
    return out;
  }

  // ---------- The street graph ----------
  const SNAP = .6, JOIN = 8, GAP = 45, TUNNEL = 450, RAMP = 250, CELL = 50;
  function builder() {
    const xs = [], ss = [], ea = [], eb = [], ek = [], seen = new Map(), cells = new Map();
    const ck = (i, j) => (i + 60000) * 120000 + (j + 60000);
    function vertex(x, s) {
      const i = Math.round(x / SNAP), j = Math.round(s / SNAP);
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {const l = cells.get(ck(i + a, j + c));if (l !== undefined) for (const n of Array.isArray(l) ? l : [l]) if (Math.abs(xs[n] - x) <= SNAP && Math.abs(ss[n] - s) <= SNAP) return n;}
      const n = xs.length;xs.push(x);ss.push(s);const key = ck(i, j), l = cells.get(key);
      if (l === undefined) cells.set(key, n);else if (Array.isArray(l)) l.push(n);else cells.set(key, [l, n]);
      return n;
    }
    function edge(a, b, k) {
      if (a === b) return;const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 4194304 + hi, was = seen.get(key);
      if (was !== undefined) {if (SPEED[k] > SPEED[ek[was]]) ek[was] = k;return;}
      seen.set(key, ea.length);ea.push(a);eb.push(b);ek.push(k);
    }
    let ways = 0;
    return {
      add(list) {
        for (const w of list || []) {
          const k = KIND[w.k];if (k === undefined || !w.p || w.p.length < 4) continue;ways++;
          let prev = vertex(w.p[0], w.p[1]);
          for (let i = 2; i + 1 < w.p.length; i += 2) {const n = vertex(w.p[i], w.p[i + 1]);edge(prev, n, k);prev = n;}
        }
      },
      get size() {return {ways, nodes: xs.length, edges: ea.length};},
      finish() {
        const N = xs.length;
        // dead ends near another street: the seams between data sets (a coarse grid of nodes)
        const deg = new Uint16Array(N);for (let e = 0; e < ea.length; e++) {deg[ea[e]]++;deg[eb[e]]++;}
        const kindOf = new Uint8Array(N).fill(255);for (let e = 0; e < ea.length; e++) {for (const n of [ea[e], eb[e]]) if (kindOf[n] === 255 || SPEED[ek[e]] > SPEED[kindOf[n]]) kindOf[n] = ek[e];}
        const G10 = new Map(), c10 = (x, s) => ck(Math.floor(x / JOIN), Math.floor(s / JOIN));
        for (let n = 0; n < N; n++) {if (!deg[n]) continue;const key = c10(xs[n], ss[n]);let l = G10.get(key);if (!l) G10.set(key, l = []);l.push(n);}
        // neighbours of each node (to skip a dead end's own street when joining)
        const adj0 = Array.from({length: N}, () => null);
        for (let e = 0; e < ea.length; e++) {(adj0[ea[e]] || (adj0[ea[e]] = [])).push(eb[e]);(adj0[eb[e]] || (adj0[eb[e]] = [])).push(ea[e]);}
        const near2 = (n, m) => {if (n === m) return true;for (const a of adj0[n] || []) {if (a === m) return true;for (const b of adj0[a] || []) if (b === m) return true;}return false;};
        const joins = [];
        for (let n = 0; n < N; n++) {
          if (deg[n] !== 1) continue;
          const i = Math.floor(xs[n] / JOIN), j = Math.floor(ss[n] / JOIN);let best = -1, bd = JOIN;
          for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const m of G10.get(ck(i + a, j + c)) || []) {
            if (near2(n, m)) continue;if (BIG[kindOf[m]] && !BIG[kindOf[n]]) continue;
            const d = Math.hypot(xs[m] - xs[n], ss[m] - ss[n]);if (d < bd) {bd = d;best = m;}
          }
          if (best >= 0) {joins.push([n, best, BIG[kindOf[n]] ? kindOf[best] : kindOf[n]]);deg[n] = 99;}
        }
        // A street cut by a short tunnel or underpass (the map leaves tunnels out): two dead ends up to GAP m apart that point
        // at each other are joined straight across.
        const endDir = n => {const m = adj0[n][0], dx = xs[n] - xs[m], ds = ss[n] - ss[m], l = Math.hypot(dx, ds) || 1;return [dx / l, ds / l];};
        const G40 = new Map(), c40 = (x, s) => ck(Math.floor(x / GAP), Math.floor(s / GAP));
        for (let n = 0; n < N; n++) if (deg[n] === 1) {const key = c40(xs[n], ss[n]);let l = G40.get(key);if (!l) G40.set(key, l = []);l.push(n);}
        for (const [, l] of G40) for (const n of l) {
          if (deg[n] !== 1) continue;const i = Math.floor(xs[n] / GAP), j = Math.floor(ss[n] / GAP), u = endDir(n);let best = -1, bd = GAP;
          for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const m of G40.get(ck(i + a, j + c)) || []) {
            if (m === n || deg[m] !== 1 || BIG[kindOf[m]] !== BIG[kindOf[n]]) continue;
            const dx = xs[m] - xs[n], ds = ss[m] - ss[n], d = Math.hypot(dx, ds);if (d >= bd || d < .1) continue;
            const w = endDir(m);if ((u[0] * dx + u[1] * ds) / d < .85 || -(w[0] * dx + w[1] * ds) / d < .85) continue;
            best = m;bd = d;
          }
          if (best >= 0) {joins.push([n, best, SPEED[kindOf[n]] < SPEED[kindOf[best]] ? kindOf[n] : kindOf[best]]);deg[n] = deg[best] = 99;}
        }
        // A main street (tertiary or bigger) cut by a longer tunnel: two dead ends up to TUNNEL m apart that point straight at each
        // other become a tunnel piece (kind TUN): the taxi drives it under the ground (the game shows the dark of a tunnel).
        let tunnels = 0;
        const ends = [];for (let n = 0; n < N; n++) if (deg[n] === 1 && kindOf[n] <= KIND.tertiary_link) ends.push(n);
        const GT = new Map(), ct = (x, s) => ck(Math.floor(x / TUNNEL), Math.floor(s / TUNNEL));
        for (const n of ends) {const key = ct(xs[n], ss[n]);let l = GT.get(key);if (!l) GT.set(key, l = []);l.push(n);}
        for (const n of ends) {
          if (deg[n] !== 1) continue;const i = Math.floor(xs[n] / TUNNEL), j = Math.floor(ss[n] / TUNNEL), u = endDir(n);let best = -1, bd = TUNNEL;
          for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const m of GT.get(ck(i + a, j + c)) || []) {
            if (m === n || deg[m] !== 1 || (BIG[kindOf[m]] !== BIG[kindOf[n]] && !/_link$/.test(KINDS[kindOf[m]] + KINDS[kindOf[n]]))) continue;
            const dx = xs[m] - xs[n], ds = ss[m] - ss[n], d = Math.hypot(dx, ds);if (d >= bd || d < GAP * .5) continue;
            const w = endDir(m);if ((u[0] * dx + u[1] * ds) / d < .92 || -(w[0] * dx + w[1] * ds) / d < .92) continue;
            best = m;bd = d;
          }
          if (best >= 0) {joins.push([n, best, TUN]);deg[n] = deg[best] = 99;tunnels++;}
        }
        // A main street that goes into a tunnel and comes up in a crossing or a slip road: the dead end is joined to the nearest
        // main street point straight ahead (within 13°) up to RAMP m away.
        const mains = new Map(), cm = (x, s) => ck(Math.floor(x / RAMP), Math.floor(s / RAMP));
        for (let n = 0; n < N; n++) if (deg[n] && kindOf[n] <= KIND.tertiary_link) {const key = cm(xs[n], ss[n]);let l = mains.get(key);if (!l) mains.set(key, l = []);l.push(n);}
        for (const n of ends) {
          if (deg[n] !== 1) continue;const i = Math.floor(xs[n] / RAMP), j = Math.floor(ss[n] / RAMP), u = endDir(n);let best = -1, bd = RAMP;
          for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const m of mains.get(ck(i + a, j + c)) || []) {
            if (near2(n, m)) continue;const dx = xs[m] - xs[n], ds = ss[m] - ss[n], d = Math.hypot(dx, ds);if (d >= bd || d < GAP * .5) continue;
            if ((u[0] * dx + u[1] * ds) / d < .975) continue;best = m;bd = d;
          }
          if (best >= 0) {joins.push([n, best, TUN]);deg[n] = 99;tunnels++;}
        }
        for (const [a, b, k] of joins) edge(a, b, k);
        const E = ea.length, G = {N, E, x: new Float64Array(xs), s: new Float64Array(ss), a: new Int32Array(ea), b: new Int32Array(eb), kind: new Uint8Array(ek), len: new Float32Array(E), joins: joins.length, tunnels, ways};
        for (let e = 0; e < E; e++) G.len[e] = Math.hypot(G.x[G.b[e]] - G.x[G.a[e]], G.s[G.b[e]] - G.s[G.a[e]]);
        // CSR adjacency: adj holds edge ids
        const off = new Int32Array(N + 1);for (let e = 0; e < E; e++) {off[G.a[e] + 1]++;off[G.b[e] + 1]++;}
        for (let n = 0; n < N; n++) off[n + 1] += off[n];
        const fill = off.slice(0, N), adj = new Int32Array(2 * E);for (let e = 0; e < E; e++) {adj[fill[G.a[e]]++] = e;adj[fill[G.b[e]]++] = e;}
        G.off = off;G.adj = adj;
        // connected pieces
        const comp = new Int32Array(N).fill(-1), sizes = [];const stack = [];
        for (let n = 0; n < N; n++) {
          if (comp[n] >= 0 || off[n + 1] === off[n]) continue;const c = sizes.length;let size = 0;comp[n] = c;stack.push(n);
          while (stack.length) {const m = stack.pop();size++;for (let q = off[m]; q < off[m + 1]; q++) {const e = adj[q], o = G.a[e] === m ? G.b[e] : G.a[e];if (comp[o] < 0) {comp[o] = c;stack.push(o);}}}
          sizes.push(size);
        }
        G.comp = comp;G.sizes = sizes;G.main = sizes.indexOf(Math.max(...sizes));
        // a grid of edges (50 m) for the nearest street point
        const grid = new Map();
        for (let e = 0; e < E; e++) {
          const x0 = Math.min(G.x[G.a[e]], G.x[G.b[e]]), x1 = Math.max(G.x[G.a[e]], G.x[G.b[e]]), s0 = Math.min(G.s[G.a[e]], G.s[G.b[e]]), s1 = Math.max(G.s[G.a[e]], G.s[G.b[e]]);
          for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(s0 / CELL); j <= Math.floor(s1 / CELL); j++) {const key = ck(i, j);const l = grid.get(key);if (l) l.push(e);else grid.set(key, [e]);}
        }
        G.grid = grid;G.ck = ck;
        // let the build lists go
        xs.length = ss.length = ea.length = eb.length = ek.length = 0;seen.clear();cells.clear();
        return G;
      }
    };
  }
  function graph(lists) {const B = builder();for (const l of lists) B.add(l);return B.finish();}

  // ---------- Nearest street point ----------
  function project(G, e, x, s) {
    const ax = G.x[G.a[e]], as = G.s[G.a[e]], dx = G.x[G.b[e]] - ax, ds = G.s[G.b[e]] - as, L2 = dx * dx + ds * ds || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (s - as) * ds) / L2)), px = ax + dx * t, ps = as + ds * t;
    return {e, t, x: px, s: ps, d: Math.hypot(x - px, s - ps)};
  }
  function nearest(G, x, s, {small = false, maxR = 1500} = {}) {
    const i0 = Math.floor(x / CELL), j0 = Math.floor(s / CELL);let best = null;
    for (let r = 0; r * CELL <= maxR; r++) {
      for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
        for (const e of G.grid.get(G.ck(i, j)) || []) {
          if (G.comp[G.a[e]] !== G.main) continue;if (G.kind[e] === TUN || (small && BIG[G.kind[e]])) continue;
          const p = project(G, e, x, s);if (!best || p.d < best.d) best = p;
        }
      }
      if (best && best.d < (r - 1) * CELL) break;
    }
    return best;
  }

  // ---------- Route: A* by time ----------
  function heap() {
    const k = [], v = [];
    return {
      get size() {return k.length;},
      push(key, val) {k.push(key);v.push(val);let i = k.length - 1;while (i) {const p = (i - 1) >> 1;if (k[p] <= k[i]) break;[k[p], k[i]] = [k[i], k[p]];[v[p], v[i]] = [v[i], v[p]];i = p;}},
      pop() {
        const top = v[0], lk = k.pop(), lv = v.pop();if (k.length) {k[0] = lk;v[0] = lv;let i = 0;for (;;) {const l = 2 * i + 1, r = l + 1;let m = i;if (l < k.length && k[l] < k[m]) m = l;if (r < k.length && k[r] < k[m]) m = r;if (m === i) break;[k[m], k[i]] = [k[i], k[m]];[v[m], v[i]] = [v[i], v[m]];i = m;}}
        return top;
      }
    };
  }
  const other = (G, e, n) => G.a[e] === n ? G.b[e] : G.a[e];
  const cost = (G, e) => G.len[e] / SPEED[G.kind[e]];
  // A and B: street points from nearest(). Returns null when there is no way.
  function route(G, A, B) {
    if (!A || !B) return null;
    const pts = [A.x, A.s], kind = [];
    if (A.e === B.e) {pts.push(B.x, B.s);kind.push(G.kind[A.e]);return finishRoute(pts, kind);}
    const N = G.N, gs = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const h = n => Math.hypot(G.x[n] - B.x, G.s[n] - B.s) / VMAX, H = heap();
    const startT = A.t * G.len[A.e] / SPEED[G.kind[A.e]], endT = B.t * G.len[B.e] / SPEED[G.kind[B.e]];
    const seed = (n, t) => {if (t < gs[n]) {gs[n] = t;prev[n] = -2;via[n] = A.e;H.push(t + h(n), n);}};
    seed(G.a[A.e], startT);seed(G.b[A.e], G.len[A.e] / SPEED[G.kind[A.e]] - startT);
    const goal = n => n === G.a[B.e] ? endT : n === G.b[B.e] ? G.len[B.e] / SPEED[G.kind[B.e]] - endT : Infinity;
    let best = Infinity, bestN = -1;
    while (H.size) {
      const n = H.pop();if (done[n]) continue;done[n] = 1;
      if (gs[n] + h(n) >= best) break;
      const gl = goal(n);if (gl < Infinity && gs[n] + gl < best) {best = gs[n] + gl;bestN = n;}
      for (let q = G.off[n]; q < G.off[n + 1]; q++) {const e = G.adj[q], m = other(G, e, n), t = gs[n] + cost(G, e);if (t < gs[m]) {gs[m] = t;prev[m] = n;via[m] = e;H.push(t + h(m), m);}}
    }
    if (bestN < 0) return null;
    const chain = [];for (let n = bestN; n >= 0; n = prev[n]) {chain.push(n);if (prev[n] === -2) break;}
    chain.reverse();
    kind.push(G.kind[A.e]);
    for (let i = 0; i < chain.length; i++) {const n = chain[i];pts.push(G.x[n], G.s[n]);if (i) kind.push(G.kind[via[n]]);}
    kind.push(G.kind[B.e]);pts.push(B.x, B.s);
    return finishRoute(pts, kind);
  }
  // Drops points closer than 0.5 m, sums the lengths.
  function finishRoute(p0, k0) {
    const pts = [p0[0], p0[1]], kind = [];
    for (let i = 1; i < p0.length / 2; i++) {const x = p0[i * 2], s = p0[i * 2 + 1], n = pts.length;if (Math.hypot(x - pts[n - 2], s - pts[n - 1]) < .5) {if (i === p0.length / 2 - 1 && n > 2) {pts[n - 2] = x;pts[n - 1] = s;}continue;}pts.push(x, s);kind.push(k0[i - 1] ?? k0[k0.length - 1]);}
    if (pts.length < 4) {pts.push(pts[0] + .5, pts[1]);kind.push(k0[0] || 0);}
    const n = pts.length / 2, cum = new Float64Array(n);let time = 0;
    for (let i = 1; i < n; i++) {const l = Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);cum[i] = cum[i - 1] + l;time += l / SPEED[kind[i - 1]];}
    return {pts: new Float64Array(pts), kind: new Uint8Array(kind), cum, L: cum[n - 1], time};
  }
  // The same route driven the other way.
  function reverse(R) {
    const n = R.pts.length / 2, pts = [], kind = [];
    for (let i = n - 1; i >= 0; i--) pts.push(R.pts[i * 2], R.pts[i * 2 + 1]);
    for (let i = R.kind.length - 1; i >= 0; i--) kind.push(R.kind[i]);
    return finishRoute(pts, kind);
  }
  // Where the called taxi appears: a street point min..max metres from P along the streets (not on a motorway), and its route to P.
  // dir {x, s, sign}: start only on the side of P where sign * (node - P) . dir > 0 (sign -1: the taxi comes from behind the
  // ride's way out, so it need not turn round; sign 1: it drives on the way it faces). Both sides if that finds nothing.
  function spawnFor(G, P, {min = 380, max = 650, want = 480, seed = 1, dir = null} = {}) {
    if (!P) return null;
    if (dir) {
      const r = spawnFor(G, {...P, only: dir}, {min, max, want, seed});
      if (r) return r;
    }
    const N = G.N, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1), H = heap();
    const o = P.only, side = n => !o || o.sign * ((G.x[n] - P.x) * o.x + (G.s[n] - P.s) * o.s) > 0;
    const start = (n, d) => {if (side(n) && d < dist[n]) {dist[n] = d;prev[n] = -2;via[n] = P.e;H.push(d, n);}};
    start(G.a[P.e], P.t * G.len[P.e]);start(G.b[P.e], (1 - P.t) * G.len[P.e]);
    let best = -1, bestScore = Infinity, r = (seed * 2654435761 >>> 0) / 4294967296;
    while (H.size) {
      const n = H.pop(), d = dist[n];if (d > max) break;
      if (d >= min) {
        let big = false;for (let q = G.off[n]; q < G.off[n + 1]; q++) if (BIG[G.kind[G.adj[q]]]) big = true;
        const sc = Math.abs(d - want) - (G.off[n + 1] - G.off[n] >= 3 ? 40 : 0) + (big ? 1e4 : 0) + r * 60;r = (r * 9301 + .49297) % 1;
        if (sc < bestScore) {bestScore = sc;best = n;}
      }
      for (let q = G.off[n]; q < G.off[n + 1]; q++) {const e = G.adj[q], m = other(G, e, n), t = d + G.len[e];if (t < dist[m]) {dist[m] = t;prev[m] = n;via[m] = e;H.push(t, m);}}
    }
    if (best < 0) return null;
    // the chain from the spawn node back to P
    const pts = [], kind = [];
    for (let n = best; n >= 0; n = prev[n]) {pts.push(G.x[n], G.s[n]);kind.push(G.kind[via[n]]);if (prev[n] === -2) break;}
    pts.push(P.x, P.s);
    return {x: G.x[best], s: G.s[best], route: finishRoute(pts, kind)};
  }

  // ---------- Driving along a route ----------
  const ACC = 1.8, BRAKE = 2.4, HARD = 5, LAT = 2.5;
  // The speed a bend at point i allows (the angle between the pieces, over the shorter piece up to 14 m).
  function bends(R) {
    const n = R.pts.length / 2, v = new Float32Array(n).fill(Infinity), P = R.pts;
    for (let i = 1; i < n - 1; i++) {
      const ax = P[i * 2] - P[i * 2 - 2], as = P[i * 2 + 1] - P[i * 2 - 1], bx = P[i * 2 + 2] - P[i * 2], bs = P[i * 2 + 3] - P[i * 2 + 1];
      const la = Math.hypot(ax, as), lb = Math.hypot(bx, bs), c = (ax * bx + as * bs) / (la * lb || 1), th = Math.acos(Math.max(-1, Math.min(1, c)));
      if (th > .05) v[i] = Math.max(2.5, Math.sqrt(LAT * Math.min(la, lb, 14) / th));
    }
    return v;
  }
  class Drive {
    constructor(R, {v = 0} = {}) {this.R = R;this.d = 0;this.v = v;this.i = 0;this.bend = bends(R);this.off = OFF[R.kind[0]];this.done = false;this.t = 0;}
    seg(d) {const c = this.R.cum;let i = Math.min(this.i, c.length - 2);while (i < c.length - 2 && c[i + 1] <= d) i++;while (i > 0 && c[i] > d) i--;return i;}
    // The speed allowed now: the street's, the bends ahead and the end (braking at BRAKE), and the gap to what is ahead.
    limit(gap = Infinity) {
      const R = this.R, c = R.cum, i = this.i;let v = SPEED[R.kind[i]];
      const reach = this.v * this.v / (2 * BRAKE) + 25;
      for (let j = i + 1; j < c.length && c[j] - this.d < reach; j++) {
        const dj = c[j] - this.d;v = Math.min(v, Math.sqrt(this.bend[j] * this.bend[j] + 2 * BRAKE * dj));
        if (j < R.kind.length) v = Math.min(v, Math.sqrt(SPEED[R.kind[j]] * SPEED[R.kind[j]] + 2 * BRAKE * dj));
      }
      v = Math.min(v, Math.sqrt(2 * BRAKE * Math.max(0, R.L - this.d)));
      if (gap < Infinity) v = Math.min(v, Math.sqrt(2 * BRAKE * Math.max(0, gap - 4)));
      return v;
    }
    step(dt, gap = Infinity) {
      if (this.done) {this.v = 0;return this;}
      this.t += dt;const want = this.limit(gap);
      this.v = want >= this.v ? Math.min(want, this.v + ACC * dt) : Math.max(want, this.v - (gap < 12 ? HARD : BRAKE * 1.4) * dt);
      if (this.v < .05 && want < .05) this.v = 0;
      this.d = Math.min(this.R.L, this.d + this.v * dt);this.i = this.seg(this.d);
      const off = OFF[this.R.kind[this.i]];this.off += Math.max(-dt, Math.min(dt, off - this.off));
      if (this.R.L - this.d < .15 && this.v < .3) {this.done = true;this.d = this.R.L;this.v = 0;}
      return this;
    }
    // A point on the centre line at distance d.
    at(d) {
      const R = this.R, c = R.cum, P = R.pts, dd = Math.max(0, Math.min(R.L, d));let i = this.seg(dd);
      const l = c[i + 1] - c[i] || 1, k = (dd - c[i]) / l;return {x: P[i * 2] + (P[i * 2 + 2] - P[i * 2]) * k, s: P[i * 2 + 1] + (P[i * 2 + 3] - P[i * 2 + 1]) * k};
    }
    // Where the taxi is: the heading from a point 3 m behind to 3 m ahead (round the corners), the lane to the right of it.
    pose(d = this.d) {
      const a = this.at(d - 3), b = this.at(d + 3), m = this.at(d), dx = b.x - a.x, ds = b.s - a.s, L = Math.hypot(dx, ds) || 1;
      const fx = dx / L, fs = ds / L, h = Math.atan2(fx, -fs);// heading: 0 = north (-s), clockwise
      return {x: m.x - fs * this.off, s: m.s + fx * this.off, h, fx, fs};
    }
    // About how long it still takes (s).
    eta() {
      const R = this.R, c = R.cum;let t = 0;
      for (let i = this.i; i < c.length - 1; i++) {const from = Math.max(c[i], this.d), l = c[i + 1] - from;if (l > 0) t += l / (SPEED[R.kind[i]] * .8);}
      return t + 4;
    }
  }
  // The gap ahead along the route to the nearest obstacle ({x, s}, within r of the lane) up to `ahead` m.
  function gapAhead(D, obstacles, {ahead = 30, r = 1.6} = {}) {
    if (!obstacles || !obstacles.length) return Infinity;
    const p0 = D.pose(), near = obstacles.filter(o => Math.hypot(o.x - p0.x, o.s - p0.s) < ahead + 6);if (!near.length) return Infinity;
    for (let k = 2; k <= ahead; k += 1.5) {
      if (D.d + k > D.R.L + 2) break;const q = D.pose(D.d + k);
      for (const o of near) if (Math.hypot(o.x - q.x, o.s - q.s) < (o.r || r)) return k;
    }
    return Infinity;
  }

  // ---------- The call ----------
  const PHASES = ['finding', 'coming', 'waiting', 'riding', 'arrived', 'leaving', 'gone', 'failed', 'cancelled'];
  const MOVES = {
    finding: {found: 'coming', fail: 'failed', cancel: 'cancelled'},
    coming: {arrive: 'waiting', cancel: 'cancelled'},
    waiting: {board: 'riding', cancel: 'cancelled', timeout: 'cancelled'},
    riding: {stop: 'arrived', skip: 'arrived', out: 'arrived'},
    arrived: {leave: 'leaving'},
    leaving: {gone: 'gone'},
    cancelled: {gone: 'gone', leave: 'leaving'},
    failed: {gone: 'gone'}
  };
  const WAIT_S = 180;// the taxi waits 3 min at the pick-up, then drives on
  class Call {
    constructor(dest, {money = Infinity} = {}) {this.phase = 'finding';this.dest = dest;this.money = money;this.driven = 0;this.paid = null;this.why = '';this.waitT = 0;this.L = 0;}
    can(ev) {return !!(MOVES[this.phase] && MOVES[this.phase][ev]);}
    go(ev, why) {const to = MOVES[this.phase] && MOVES[this.phase][ev];if (!to) return false;this.phase = to;if (why) this.why = why;return true;}
    // The ride's route is known: send the taxi only if the fare can be paid.
    found(L, money = this.money) {this.L = L;this.quote = fare(L);if (money < this.quote) {this.go('fail', 'money');return false;}return this.go('found');}
    get meter() {return fare(this.driven);}
    get active() {return this.phase === 'finding' || this.phase === 'coming' || this.phase === 'waiting' || this.phase === 'riding';}
    get busy() {return this.phase !== 'gone' && this.phase !== 'failed';}
    tickWait(dt) {if (this.phase !== 'waiting') return false;this.waitT += dt;if (this.waitT > WAIT_S) {this.go('timeout', 'waited');return true;}return false;}
    // The end of the ride: the whole fare (arrived, or skipped), or the metres driven (out early).
    end(ev, driven = this.driven) {if (!this.go(ev)) return null;this.driven = ev === 'out' ? Math.min(driven, this.L) : this.L;this.paid = fare(this.driven);return this.paid;}
  }

  // ---------- The places on the list (found by name in the game's own data) ----------
  // from: 'home' (game-main's home), 'stop' (a Ruter stop's first pole), 'station' (a station of the west's tiles or a patch),
  // 'place' (a place name of the west's tiles or a patch), 'spot' (a named spot), 'eger' (Egertorget on Karl Johan, the street life data).
  const PLACES = [
    {id: 'home', name: 'Home (Haarklous plass)', from: 'home'},
    {id: 'oslo-s', name: 'Oslo S (Jernbanetorget)', from: 'stop', key: 'Jernbanetorget'},
    {id: 'karl-johan', name: 'Karl Johans gate (Egertorget)', from: 'eger'},
    {id: 'aker-brygge', name: 'Aker Brygge', from: 'stop', key: 'Aker brygge'},
    {id: 'majorstuen', name: 'Majorstuen', from: 'station', key: 'Majorstuen'},
    {id: 'vigeland', name: 'Vigelandsparken', from: 'stop', key: 'Vigelandsparken'},
    {id: 'grunerlokka', name: 'Grünerløkka (Schous plass)', from: 'stop', key: 'Schous plass'},
    {id: 'storo', name: 'Storo', from: 'stop', key: 'Storo (A)'},
    {id: 'grefsenkollen', name: 'Grefsenkollen', from: 'stop', key: 'Grefsenkollen'},
    {id: 'holmenkollen', name: 'Holmenkollen', from: 'place', key: 'Holmenkollen'},
    {id: 'sognsvann', name: 'Sognsvann', from: 'station', key: 'Sognsvann'},
    {id: 'ekeberg', name: 'Ekebergparken', from: 'stop', key: 'Ekebergparken'},
    {id: 'bygdoy', name: 'Bygdøy', from: 'place', key: 'Bygdøy'},
    {id: 'skoyen', name: 'Skøyen', from: 'place', key: 'Skøyen'},
    {id: 'fornebu', name: 'Fornebu (Telenor Arena)', from: 'stop', key: 'Telenor Fornebu'}
  ];
  // sources: {home: {x, s}, stops: [{name, x, s}], stations: [...], places: [...], spots: [...], eger: [x, s]}
  function resolve(sources, list = PLACES) {
    const out = [];
    for (const P of list) {
      let at = null;
      if (P.from === 'home') at = sources.home || null;
      else if (P.from === 'eger') at = sources.eger ? {x: sources.eger[0], s: sources.eger[1]} : null;
      else {const l = sources[P.from + 's'] || [];const f = l.find(q => q.name === P.key);if (f) at = {x: f.x, s: f.s};}
      if (at && Number.isFinite(at.x) && Number.isFinite(at.s)) out.push({id: P.id, name: P.name, x: at.x, s: at.s});
    }
    return out;
  }
  // ---------- The work of a Web Worker (or of the page, if it cannot start one) ----------
  // packWays(list): the car streets of a road list as typed arrays (cheap to send to the worker).
  function packWays(list) {
    const ways = (list || []).filter(w => KIND[w.k] !== undefined && w.p && w.p.length >= 4);let n = 0;for (const w of ways) n += w.p.length;
    const k = new Uint8Array(ways.length), c = new Uint32Array(ways.length), p = new Float32Array(n);let o = 0;
    ways.forEach((w, i) => {k[i] = KIND[w.k];c[i] = w.p.length / 2;p.set(w.p, o);o += w.p.length;});
    return {k, c, p};
  }
  function unpackWays(P) {const out = [];let o = 0;for (let i = 0; i < P.k.length; i++) {const n = P.c[i] * 2;out.push({k: KINDS[P.k[i]], p: P.p.subarray(o, o + n)});o += n;}return out;}
  const PICK_MAX = 250;// farther from a street than this, no taxi can come for you
  // plan(G, {from, to, seed}): the pick-up and drop-off street points, the taxi's way to you and the ride.
  function plan(G, {from, to, seed = 1}) {
    const P = nearest(G, from.x, from.s, {small: true, maxR: 600});
    if (!P || P.d > PICK_MAX) return {ok: false, why: 'street'};
    const B = nearest(G, to.x, to.s, {small: true, maxR: 1500});
    if (!B) return {ok: false, why: 'there'};
    if (Math.hypot(B.x - P.x, B.s - P.s) < 80) return {ok: false, why: 'here'};
    const ride = route(G, P, B);if (!ride) return {ok: false, why: 'route'};
    // the taxi comes from behind the ride's first way (no turning round at the pick-up)
    const dirOf = (R, end) => {const p = R.pts, n = p.length;return end ? {x: p[n - 2] - p[n - 4], s: p[n - 1] - p[n - 3]} : {x: p[2] - p[0], s: p[3] - p[1]};};
    const sp = spawnFor(G, P, {seed, dir: {...dirOf(ride, false), sign: -1}});if (!sp) return {ok: false, why: 'taxi'};
    // and where it drives off to: on from the drop-off the way it faces, or on from the pick-up (a cancelled call)
    const away = (Q, d, k) => {const a = spawnFor(G, Q, {min: 200, max: 450, want: 260, seed: seed + k, dir: {...d, sign: 1}});return a ? reverse(a.route) : null;};
    return {ok: true, pickup: {x: P.x, s: P.s, d: P.d}, drop: {x: B.x, s: B.s, d: B.d}, come: sp.route, ride, fare: fare(ride.L),
      away0: away(P, dirOf(sp.route, true), 1), away1: away(B, dirOf(ride, true), 2)};
  }
  // service(): a message handler: {op: 'build', lists: [packWays…], tiles: [{r, x0, s0}], W: {q, pad, roadKinds}} -> {op: 'built'},
  // {op: 'plan', id, from, to, seed} -> {op: 'plan', id, …plan}.
  function service() {
    let G = null;
    return function handle(m) {
      if (m.op === 'build') {
        const t0 = Date.now(), B = builder();for (const l of m.lists) B.add(unpackWays(l));for (const t of m.tiles) B.add(tileRoads(m.W, t));G = B.finish();
        return {op: 'built', N: G.N, E: G.E, tunnels: G.tunnels, ms: Date.now() - t0};
      }
      if (m.op === 'plan') return {op: 'plan', id: m.id, ...(G ? plan(G, m) : {ok: false, why: 'graph'})};
      return {op: 'error'};
    };
  }
  const kr = v => `${Math.round(v)} kr`;
  const mins = s => s < 50 ? 'less than 1 min' : `${Math.max(1, Math.round(s / 60))} min`;
  return {KINDS, TUN, KMH, SPEED, OFF, BIG, laneOffset, FARE, fare, guess, tileRoads, builder, graph, nearest, project, route, reverse, spawnFor, finishRoute, bends, Drive, gapAhead, PHASES, MOVES, WAIT_S, Call, PLACES, resolve, kr, mins, packWays, unpackWays, plan, service, PICK_MAX};
});

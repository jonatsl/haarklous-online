/* The tunnels under Oslo (issue #188): the service tunnel under Storgata from the owner's photo and video, and a network like it
 * under the streets of the centre. Pure data, no three.js, so it runs in Node tests. Local frame of the map: x east, s south (m),
 * y = world height.
 * The network is made from the real street graph (the gamle-oslo patch's roads, clipped to BOX) with a seed, so it is the same for
 * every player: streets become chains of corridor pieces (≤ 8 m, straight) between joints; a joint is a mitre (a small bend), a hub
 * (a junction, a sharp bend, a change of width: a polygon whose edges are walls or openings) or a dead end. Every piece and hub is
 * a "space": a polygon loop with per-edge walls / openings, a floor (flat or a ramp) and a ceiling height.
 * The Storgata entrance: a round shaft under an open hatch in the pavement outside the 7-Eleven (OSM node 10911462668), a steel stair
 * in flights down to the corridor; the long corridor runs south-west under Storgata (the photo), a wide dark room lies to the
 * north-east (the end of the video). Other hatches are ladder shafts at the end of short side passages under the pavement.
 * UndergroundLayout.build({roads, heightLocal, buildings, avoid, seed}) -> layout (see the return value at the end)
 * UndergroundLayout.entrancePoint(roads, buildings) -> {x, s, f: [x, s] (along Storgata to the south-west), side} (2D only, for the ground cut)
 * UndergroundLayout.inputs(district, transit) -> {roads, buildings, avoid} (from the decoded Gamle Oslo patch and metro)
 * UndergroundLayout.explorer(layout, saved) -> {seen, reveal(x, s, radius), count, save(), load(saved)}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.UndergroundLayout = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const BOX = {x0: -1545, x1: -775, s0: 1470, s1: 2610};
  const KINDS = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'pedestrian', 'living_street']);
  // Streets that always get a tunnel (the owner's list and the main streets of the centre); the rest are drawn with the seed.
  const PRIORITY = ['Storgata', 'Torggata', 'Youngstorget', 'Møllergata', 'Hausmanns gate', 'Brugata', 'Stenersgata', 'Grønland', 'Christian Krohgs gate',
    'Markveien', 'Thorvald Meyers gate', 'Schous plass', 'Nordre gate', 'Søndre gate', 'Fred Olsens gate', 'Brenneriveien', 'Seilduksgata', 'Maridalsveien', 'Vulkan', 'Rosteds gate'];
  const SHOP = {osm: 10911462668, name: '7-Eleven, Storgata', x: -1358.2, s: 2457.0};// OSM (assets/osm/underground-osm-2026-12-03.json)
  // The open hatch over the top flight (shaft frame u, v); radius 0.95 m, so your head clears its edge all the way down that flight.
  const HATCH_AT = [.05, -.55], HATCH_R = .95;
  const DEPTH = 6.2, PIECE = 8, CLUSTER = 16, MITRE = 32 * Math.PI / 180;
  // Corridor kinds: half-width w, ceiling h. utility = the photo's tunnel; dark = an older side tunnel with few lamps; brick = the old
  // sewer; wide = the room at the end of the video; stub = a side passage to a ladder shaft or a room.
  const STYLE = {utility: {w: 1.3, h: 2.5}, dark: {w: 1.2, h: 2.5}, brick: {w: 1.05, h: 2.45}, wide: {w: 3.25, h: 2.55}, stub: {w: .8, h: 2.4}, shaftlink: {w: 1.0, h: 2.75}};
  const INNER = .62;// the walkway in a utility tunnel: racks and pipes beyond ±0.62 m
  // The other ways in: a target spot by a street or square; the hatch is put on the pavement beside the nearest tunnel.
  const HATCHES = [
    {id: 'youngstorget', name: 'Youngstorget', at: [-1510, 2392]},
    {id: 'torggata', name: 'Torggata', at: [-1400, 2262]},
    {id: 'kirkeristen', name: 'Storgata by Jernbanetorget', at: [-1500, 2552]},
    {id: 'brugata', name: 'Brugata', at: [-1215, 2480]},
    {id: 'gronland', name: 'Grønland', at: [-1030, 2556]},
    {id: 'hausmanns', name: 'Hausmanns gate', at: [-1190, 2160]},
    {id: 'mollergata', name: 'Møllergata', at: [-1500, 2140]},
    {id: 'krohgs', name: 'Christian Krohgs gate', at: [-1000, 2380]},
    {id: 'schous', name: 'Schous plass', at: [-920, 1706]},
    {id: 'markveien', name: 'Markveien', at: [-1077, 1640]},
    {id: 'nybrua', name: 'Storgata by Nybrua', at: [-1060, 2200]},
  ];
  // Rooms off the tunnels (a short side passage, then the room): kind, name, size (across × deep), near which spot.
  const ROOMS = [
    {id: 'heating', kind: 'heating', name: 'District heating hall', size: [11, 16], at: [-1110, 2420], deep: 4.4, h: 5.2},
    {id: 'pump', kind: 'pump', name: 'Pump room', size: [6, 7], at: [-1150, 2290], h: 3.2},
    {id: 'valve', kind: 'valve', name: 'Valve room', size: [5, 6], at: [-1265, 2085], h: 3.0},
    {id: 'transformer', kind: 'transformer', name: 'Transformer room', size: [6, 6], at: [-1330, 2200], h: 3.2},
    {id: 'break', kind: 'break', name: 'Break room', size: [5, 5.5], at: [-1460, 2360], h: 2.7},
    {id: 'graffiti', kind: 'graffiti', name: 'Graffiti hall', size: [8, 12], at: [-1250, 2400], h: 3.6},
    {id: 'store', kind: 'store', name: 'Old store room', size: [5, 6], at: [-1000, 1900], h: 2.7},
  ];
  const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const len2 = (ax, as, bx, bs) => Math.hypot(bx - ax, bs - as);
  const norm = (x, s) => {const l = Math.hypot(x, s) || 1;return [x / l, s / l];};
  const left = d => [d[1], -d[0]];// facing d (x east, s south), the left hand side
  const inBox = (x, s, m = 0) => x > BOX.x0 - m && x < BOX.x1 + m && s > BOX.s0 - m && s < BOX.s1 + m;
  function segDist(px, ps, ax, as, bx, bs) {const dx = bx - ax, ds = bs - as, L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (ps - as) * ds) / L));return Math.hypot(px - ax - dx * t, ps - as - ds * t);}
  function lineDist(px, ps, p) {let b = Infinity;for (let i = 0; i + 3 < p.length; i += 2) b = Math.min(b, segDist(px, ps, p[i], p[i + 1], p[i + 2], p[i + 3]));return b;}
  function inPoly(x, s, P) {let r = false;for (let i = 0, j = P.length - 1; i < P.length; j = i++) {const a = P[i], b = P[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;}
  const bbOf = p => {let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;for (let i = 0; i < p.length; i += 2) {a = Math.min(a, p[i]);b = Math.min(b, p[i + 1]);c = Math.max(c, p[i]);d = Math.max(d, p[i + 1]);}return [a, b, c, d];};
  const polyLen = p => {let L = 0;for (let i = 0; i + 3 < p.length; i += 2) L += len2(p[i], p[i + 1], p[i + 2], p[i + 3]);return L;};
  // A point along a flat polyline at arc length t (clamped), with its direction.
  function along(p, t) {
    let acc = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const l = len2(p[i], p[i + 1], p[i + 2], p[i + 3]);
      if (acc + l >= t || i + 4 >= p.length) {const f = l ? Math.max(0, Math.min(1, (t - acc) / l)) : 0, d = norm(p[i + 2] - p[i], p[i + 3] - p[i + 1]);return {x: p[i] + (p[i + 2] - p[i]) * f, s: p[i + 1] + (p[i + 3] - p[i + 1]) * f, d, i};}
      acc += l;
    }
    return {x: p[0], s: p[1], d: [1, 0], i: 0};
  }
  // The arc length of the point of a polyline nearest to (x, s).
  function project(p, x, s) {
    let best = {d: Infinity, t: 0}, acc = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], as = p[i + 1], dx = p[i + 2] - ax, ds = p[i + 3] - as, L = Math.hypot(dx, ds) || 1e-9, f = Math.max(0, Math.min(1, ((x - ax) * dx + (s - as) * ds) / (L * L)));
      const d = Math.hypot(x - ax - dx * f, s - as - ds * f);if (d < best.d) best = {d, t: acc + f * L};
      acc += L;
    }
    return best;
  }
  // The part of a polyline between arc lengths a and b (a < b).
  function slice(p, a, b) {
    const out = [], A = along(p, a), B = along(p, b);out.push(A.x, A.s);let acc = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {const l = len2(p[i], p[i + 1], p[i + 2], p[i + 3]);acc += l;if (acc > a + .01 && acc < b - .01) out.push(p[i + 2], p[i + 3]);}
    out.push(B.x, B.s);return out;
  }
  function simplify(p, tol) {
    const n = p.length / 2;if (n <= 2) return p.slice();const keep = new Uint8Array(n);keep[0] = keep[n - 1] = 1;
    const rec = (a, b) => {let m = -1, md = tol;for (let i = a + 1; i < b; i++) {const d = segDist(p[i * 2], p[i * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1]);if (d > md) {md = d;m = i;}}if (m >= 0) {keep[m] = 1;rec(a, m);rec(m, b);}};
    rec(0, n - 1);const out = [];for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);return out;
  }
  function segCross(a, b, c, d) {
    const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }

  // ---------- The street graph: chains of polyline between junctions (clusters of nearby junction nodes) ----------
  function streetChains(roads) {
    const nodes = new Map(), key = (x, s) => Math.round(x * 10) + ',' + Math.round(s * 10);
    const node = (x, s) => {const k = key(x, s);if (!nodes.has(k)) nodes.set(k, {id: nodes.size, x, s, adj: []});return nodes.get(k);};
    for (const r of roads) {
      if (!r.n || !KINDS.has(r.k)) continue;
      const p = r.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        if (!inBox(p[i], p[i + 1]) || !inBox(p[i + 2], p[i + 3])) continue;
        const a = node(p[i], p[i + 1]), b = node(p[i + 2], p[i + 3]);if (a === b || a.adj.some(e => e.to === b)) continue;
        a.adj.push({to: b, name: r.n, k: r.k});b.adj.push({to: a, name: r.n, k: r.k});
      }
    }
    const list = [...nodes.values()], done = new Set(), chains = [];
    const ekey = (a, b) => a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
    for (const start of list) {
      if (start.adj.length === 2) continue;
      for (const e0 of start.adj) {
        if (done.has(ekey(start, e0.to))) continue;
        const pts = [start.x, start.s], names = {};let prev = start, e = e0;
        for (;;) {
          done.add(ekey(prev, e.to));const cur = e.to;pts.push(cur.x, cur.s);names[e.name] = (names[e.name] || 0) + len2(prev.x, prev.s, cur.x, cur.s);
          if (cur.adj.length !== 2) {chains.push({a: start, b: cur, p: pts, name: Object.entries(names).sort((u, v) => v[1] - u[1])[0][0]});break;}
          const nx = cur.adj.find(q => q.to !== prev);prev = cur;e = nx;
        }
      }
    }
    // Cluster the junction nodes that lie within CLUSTER m of each other (roundabouts, staggered crossings, dual carriageways).
    const J = [...new Set(chains.flatMap(c => [c.a, c.b]))], parent = new Map(J.map(n => [n, n]));
    const find = n => {while (parent.get(n) !== n) n = parent.get(n);return n;};
    for (let i = 0; i < J.length; i++) for (let j = i + 1; j < J.length; j++) if (J[i].adj.length > 2 && J[j].adj.length > 2 && len2(J[i].x, J[i].s, J[j].x, J[j].s) < CLUSTER) parent.set(find(J[i]), find(J[j]));
    const groups = new Map();for (const n of J) {const r = find(n);if (!groups.has(r)) groups.set(r, []);groups.get(r).push(n);}
    const centre = new Map();let cid = 0;
    for (const g of groups.values()) {const c = {id: cid++, x: g.reduce((a, n) => a + n.x, 0) / g.length, s: g.reduce((a, n) => a + n.s, 0) / g.length, edge: g.every(n => n.adj.length === 1)};for (const n of g) centre.set(n, c);}
    const out = new Map();
    for (const c of chains) {
      const A = centre.get(c.a), B = centre.get(c.b);if (A === B) continue;
      const mid = [];for (let i = 2; i + 2 < c.p.length; i += 2) if (len2(c.p[i], c.p[i + 1], A.x, A.s) > 9 && len2(c.p[i], c.p[i + 1], B.x, B.s) > 9) mid.push(c.p[i], c.p[i + 1]);
      const p = simplify([A.x, A.s, ...mid, B.x, B.s], 2.5), k = A.id < B.id ? A.id + ':' + B.id : B.id + ':' + A.id, L = polyLen(p);
      if (!out.has(k) || out.get(k).L > L) out.set(k, {A, B, p, L, name: c.name});
    }
    return [...out.values()];
  }
  // Shortest path between two clusters over the chains, skipping one; Infinity when there is none within `limit`.
  function pathLen(adj, from, to, skip, limit) {
    const dist = new Map([[from, 0]]), heap = [[0, from]];
    const push = e => {heap.push(e);let i = heap.length - 1;while (i) {const j = (i - 1) >> 1;if (heap[j][0] <= heap[i][0]) break;[heap[i], heap[j]] = [heap[j], heap[i]];i = j;}};
    const pop = () => {const top = heap[0], last = heap.pop();if (heap.length) {heap[0] = last;let i = 0;for (;;) {const a = 2 * i + 1, b = a + 1;let m = i;if (a < heap.length && heap[a][0] < heap[m][0]) m = a;if (b < heap.length && heap[b][0] < heap[m][0]) m = b;if (m === i) break;[heap[i], heap[m]] = [heap[m], heap[i]];i = m;}}return top;};
    while (heap.length) {
      const [d, u] = pop();if (u === to) return d;if (d > limit) return Infinity;if (d > (dist.get(u) ?? Infinity)) continue;
      for (const c of adj.get(u) || []) {if (c === skip || c.dropped) continue;const v = c.A === u ? c.B : c.A, nd = d + c.L;if (nd < (dist.get(v) ?? Infinity)) {dist.set(v, nd);push([nd, v]);}}
    }
    return Infinity;
  }
  function component(chains, start) {
    const adj = new Map();for (const c of chains) if (!c.dropped) for (const [u, v] of [[c.A, c.B], [c.B, c.A]]) {if (!adj.has(u)) adj.set(u, []);adj.get(u).push(v);}
    const seen = new Set([start]), q = [start];while (q.length) {const u = q.pop();for (const v of adj.get(u) || []) if (!seen.has(v)) {seen.add(v);q.push(v);}}
    return seen;
  }
  // The pavement spot outside the 7-Eleven, over Storgata's tunnel (2D; the same in prepare() and build()).
  function entrancePoint(roads, buildings = []) {
    let best = null;
    for (const r of roads) {if (r.n !== 'Storgata' || !KINDS.has(r.k)) continue;const q = project(r.p, SHOP.x, SHOP.s);if (!best || q.d < best.q.d) best = {r, q};}
    if (!best) return null;
    const P = along(best.r.p, best.q.t);let f = P.d;if (f[0] > 0) f = [-f[0], -f[1]];// along Storgata toward Jernbanetorget (south-west)
    const n0 = left(f), side = (SHOP.x - P.x) * n0[0] + (SHOP.s - P.s) * n0[1] > 0 ? 1 : -1, nS = [n0[0] * side, n0[1] * side];// nS: toward the shop
    // The round shaft (radius 1.9 m) lies under the pavement; a short passage (direction a, 70° off the street) joins the tunnel
    // under the street. In the shaft's frame u runs along f, v toward the tunnel (−nS). The hatch is over the top flight.
    const a = norm(f[0] * .34 - nS[0] * .94, f[1] * .34 - nS[1] * .94), c = [P.x - a[0] * 6.3, P.s - a[1] * 6.3], l = [-nS[0], -nS[1]];
    const at = (u, v) => [c[0] + f[0] * u + l[0] * v, c[1] + f[1] * u + l[1] * v], h = at(HATCH_AT[0], HATCH_AT[1]);
    return {x: h[0], s: h[1], f, l, side, nS, a, shaft: c, at, street: [P.x, P.s], t: best.q.t};
  }

  function build({roads, heightLocal, buildings = [], avoid = [], seed = 1880}) {
    const rnd = rng(seed);
    let chains = streetChains(roads);
    const prio = c => PRIORITY.includes(c.name);
    // Dual carriageways and roundabouts: a chain whose ends are joined by a much shorter way round goes.
    chains.sort((a, b) => b.L - a.L);
    const adj0 = new Map();for (const c of chains) for (const u of [c.A, c.B]) {if (!adj0.has(u)) adj0.set(u, []);adj0.get(u).push(c);}
    for (const c of chains) if (pathLen(adj0, c.A, c.B, c, 2 * c.L + 40) < 2 * c.L + 40 && !(prio(c) && c.L > 60)) c.dropped = true;
    // Metro tunnels and stations, and anything else to keep away from.
    // (a 4 m grid of the cells within reach of them, so the test is a lookup)
    const blocked = new Set(), C4 = 4;
    for (const a of avoid) {
      const pts = a.p || [a.x, a.s];
      for (let i = 0; i < pts.length; i += 2) {
        const ax = pts[i], as = pts[i + 1], bx = pts[i + 2] ?? ax, bs = pts[i + 3] ?? as;if (i + 2 >= pts.length && a.p) continue;if (!inBox(ax, as, a.r + 10) && !inBox(bx, bs, a.r + 10)) continue;
        for (let gx = Math.floor((Math.min(ax, bx) - a.r) / C4); gx <= Math.floor((Math.max(ax, bx) + a.r) / C4); gx++) for (let gs = Math.floor((Math.min(as, bs) - a.r) / C4); gs <= Math.floor((Math.max(as, bs) + a.r) / C4); gs++)
          if (segDist((gx + .5) * C4, (gs + .5) * C4, ax, as, bx, bs) < a.r + 2.9) blocked.add(gx + ',' + gs);
      }
    }
    const isBlocked = (x, s) => blocked.has(Math.floor(x / C4) + ',' + Math.floor(s / C4));
    const near = c => {for (let i = 0; i + 3 < c.p.length; i += 2) {const n = Math.ceil(len2(c.p[i], c.p[i + 1], c.p[i + 2], c.p[i + 3]) / 2);for (let k = 0; k <= n; k++) if (isBlocked(c.p[i] + (c.p[i + 2] - c.p[i]) * k / n, c.p[i + 1] + (c.p[i + 3] - c.p[i + 1]) * k / n)) return true;}return false;};
    for (const c of chains) if (!c.dropped && near(c)) c.dropped = true;
    // Thin the side streets with the seed; short chains go (no room for two junction rooms).
    for (const c of chains.slice().sort((a, b) => a.A.id - b.A.id || a.B.id - b.B.id)) {const r = rnd();if (!c.dropped && !prio(c) && r > .55) c.dropped = true;if (c.L < 14) c.dropped = true;}
    // Corridors never cross without a junction.
    const live = () => chains.filter(c => !c.dropped);
    for (const c of live()) c.bb = bbOf(c.p);
    for (const c of live()) for (const o of live()) {
      if (c === o || c.dropped || o.dropped || c.bb[0] > o.bb[2] || o.bb[0] > c.bb[2] || c.bb[1] > o.bb[3] || o.bb[1] > c.bb[3]) continue;
      let hit = false;
      for (let i = 0; i + 3 < c.p.length && !hit; i += 2) for (let j = 0; j + 3 < o.p.length && !hit; j += 2) {
        const a = [c.p[i], c.p[i + 1]], b = [c.p[i + 2], c.p[i + 3]], q = [o.p[j], o.p[j + 1]], r = [o.p[j + 2], o.p[j + 3]];
        if ([q, r].some(v => len2(v[0], v[1], a[0], a[1]) < 1 || len2(v[0], v[1], b[0], b[1]) < 1)) continue;
        if (segCross(a, b, q, r)) hit = true;
      }
      if (hit) {const lose = prio(c) && !prio(o) ? o : prio(o) && !prio(c) ? c : c.L < o.L ? c : o;lose.dropped = true;}
    }
    // Two corridors leaving a junction at less than 30° apart: the less important one goes.
    const rev = p => {const o = [];for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]);return o;};
    for (let pass = 0; pass < 3; pass++) {
      const arms = new Map();for (const c of live()) for (const [n, p] of [[c.A, c.p], [c.B, rev(c.p)]]) {const q = along(p, Math.min(8, c.L / 2));
        const dir = norm(q.x - n.x, q.s - n.s);if (!arms.has(n)) arms.set(n, []);arms.get(n).push({c, dir});}
      for (const list of arms.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];if (a.c.dropped || b.c.dropped) continue;
        if (Math.acos(Math.max(-1, Math.min(1, a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1]))) < 30 * Math.PI / 180) {const lose = prio(a.c) && !prio(b.c) ? b.c : prio(b.c) && !prio(a.c) ? a.c : a.c.L < b.c.L ? a.c : b.c;lose.dropped = true;}
      }
    }
    // The connected network that holds Storgata at the 7-Eleven; short dead ends go.
    const E = entrancePoint(roads, buildings);
    let main = null;{let bd = Infinity;for (const c of live()) if (c.name === 'Storgata') {const q = project(c.p, E.street[0], E.street[1]);if (q.d < bd) {bd = q.d;main = c;}}}
    for (let pass = 0; pass < 6; pass++) {
      const comp = component(chains, main.A);for (const c of live()) if (!comp.has(c.A)) c.dropped = true;
      const deg = new Map();for (const c of live()) for (const n of [c.A, c.B]) deg.set(n, (deg.get(n) || 0) + 1);
      for (const c of live()) if (c !== main && c.L < 30 && (deg.get(c.A) === 1 || deg.get(c.B) === 1)) c.dropped = true;
    }
    const mainOld = main;chains = live().map(c => ({A: c.A, B: c.B, p: c.p.slice(), L: c.L, name: c.name, style: 'utility', prio: prio(c), old: c, bb: null}));main = chains.find(c => c.old === mainOld);
    // Dark side tunnels: an older, darker style for some of the side streets.
    for (const c of chains.slice().sort((a, b) => a.A.id - b.A.id || a.B.id - b.B.id)) if (!c.prio && rnd() < .5) c.style = 'dark';
    // The old brick sewer: the streets down by Akerselva (Brenneriveien, Vulkan, Maridalsveien, Seilduksgata).
    for (const c of chains) if (['Brenneriveien', 'Vulkan', 'Maridalsveien', 'Seilduksgata', 'Nedre gate', 'Øvre gate'].includes(c.name)) c.style = 'brick';
    let nodeId = 1e6;const mkNode = (x, s, opts = {}) => ({id: nodeId++, x, s, ...opts});
    // Split a chain at arc length t into two chains meeting at a new node N (optionally moved off the line).
    function split(c, t, N) {
      const a = slice(c.p, 0, t), b = slice(c.p, t, c.L);a[a.length - 2] = N.x;a[a.length - 1] = N.s;b[0] = N.x;b[1] = N.s;
      if (chains.indexOf(c) < 0) throw new Error('split: not a chain');
      const c1 = {...c, B: N, p: simplify(a, .3), L: 0, bb: null}, c2 = {...c, A: N, p: simplify(b, .3), L: 0, bb: null};c1.L = polyLen(c1.p);c2.L = polyLen(c2.p);
      chains.splice(chains.indexOf(c), 1, c1, c2);return [c1, c2];
    }
    // ---------- The Storgata entrance: shaft hub H on the corridor; a short corridor, then the wide room to the north-east ----------
    // J0: a junction on the tunnel under the street; a short passage up to the round shaft H under the pavement; the wide room
    // (W1–W2) a little to the north-east along the tunnel.
    const H = mkNode(E.shaft[0], E.shaft[1], {hub: 'shaft', rho: 1.9, name: 'Storgata shaft', entrance: true}), entranceNodes = [H];
    {
      const q = project(main.p, E.street[0], E.street[1]), dir = along(main.p, q.t).d, sw = dir[0] * E.f[0] + dir[1] * E.f[1] > 0 ? 1 : -1;// +1: arc length grows to the south-west
      const J0 = mkNode(along(main.p, q.t).x, along(main.p, q.t).s, {hub: 'plain', name: 'Storgata, at the 7-Eleven'});
      const tW1 = q.t - sw * 9, tW2 = q.t - sw * 23;
      if (Math.min(q.t, tW1, tW2) < 14 || Math.max(q.t, tW1, tW2) > main.L - 14) throw new Error('Storgata entrance too near a junction');
      const W1 = mkNode(along(main.p, tW1).x, along(main.p, tW1).s, {hub: 'plain'}), W2 = mkNode(along(main.p, tW2).x, along(main.p, tW2).s, {hub: 'plain'});entranceNodes.push(J0, W1, W2);
      // Cut the chain at the three points (from the far end first, so the arc lengths stay right).
      const cuts = [[q.t, J0], [tW1, W1], [tW2, W2]].sort((x, y) => y[0] - x[0]);
      let rest = main;for (const [t, N] of cuts) rest = split(rest, t, N)[0];
      const wide = chains.find(c => (c.A === W1 && c.B === W2) || (c.A === W2 && c.B === W1));wide.style = 'wide';wide.room = 'wide';
      chains.push({A: J0, B: H, p: [J0.x, J0.s, H.x, H.s], L: 6.3, name: 'Storgata', style: 'shaftlink', entrance: true});
      main = chains.find(c => c.A === J0 || c.B === J0);
    }
    // ---------- Hatches: a hub on the nearest tunnel, a side passage under the pavement, a ladder shaft under the hatch ----------
    const spaceFree = (pts, margin, skip) => {const pb = bbOf(pts.flat());return chains.every(c => {
      if (skip && skip.includes(c)) return true;const hw = STYLE[c.style].w, cb = c.bb || (c.bb = bbOf(c.p)), m = hw + margin + 1;if (cb[0] > pb[2] + m || cb[2] < pb[0] - m || cb[1] > pb[3] + m || cb[3] < pb[1] - m) return true;
      for (let i = 0; i < pts.length; i++) {const a = pts[i], b = pts[(i + 1) % pts.length];for (let k = 0; k <= 6; k++) {const x = a[0] + (b[0] - a[0]) * k / 6, s = a[1] + (b[1] - a[1]) * k / 6;if (lineDist(x, s, c.p) < hw + margin) return false;}}
      for (let i = 0; i < c.p.length; i += 2) if (inPoly(c.p[i], c.p[i + 1], pts)) return false;return true;});};
    const bld = buildings.filter(b => inBox(b[0][0], b[0][1], 150)).map(b => {const xs = b.map(q => q[0]), ss = b.map(q => q[1]);return {b, bb: [Math.min(...xs), Math.min(...ss), Math.max(...xs), Math.max(...ss)]};}).filter(o => inBox((o.bb[0] + o.bb[2]) / 2, (o.bb[1] + o.bb[3]) / 2, 120));
    const clearOfBuildings = (x, s, m) => bld.every(({b, bb}) => {if (x < bb[0] - m || x > bb[2] + m || s < bb[1] - m || s > bb[3] + m) return true;for (let i = 0; i < b.length; i++) {const a = b[i], c = b[(i + 1) % b.length];if (segDist(x, s, a[0], a[1], c[0], c[1]) < m) return false;}return !inPoly(x, s, b);});
    const roadsNamed = roads.filter(r => r.n && KINDS.has(r.k) && r.p.some((v, i) => i % 2 === 0 && inBox(v, r.p[i + 1], 40)));
    const onCarriageway = (x, s) => roadsNamed.some(r => r.k !== 'pedestrian' && r.k !== 'living_street' && lineDist(x, s, r.p) < r.w / 2 + .9);
    const hubs = entranceNodes.slice();
    function sideBranch(target, length, width, test) {
      // The nearest point on a tunnel at least 14 m from any junction or other branch.
      const cands = [];
      for (const c of chains) {
        if (c.room || c.style === 'stub') continue;
        const q = project(c.p, target[0], target[1]);if (q.d > 70) continue;
        for (const dt of [0, -8, 8, -16, 16, -24, 24]) {
          const t = q.t + dt;if (t < 14 || t > c.L - 14) continue;const P = along(c.p, t);
          if (hubs.some(h => len2(h.x, h.s, P.x, P.s) < 16)) continue;
          cands.push({c, t, P, d: len2(P.x, P.s, target[0], target[1])});
        }
      }
      cands.sort((a, b) => a.d - b.d);
      for (const k of cands) {
        const n = left(k.P.d), sides = [1, -1].sort((a, b) => ((target[0] - k.P.x) * n[0] + (target[1] - k.P.s) * n[1]) * b - ((target[0] - k.P.x) * n[0] + (target[1] - k.P.s) * n[1]) * a);
        for (const sd of sides) for (const L of length) {
          const ex = k.P.x + n[0] * sd * L, es = k.P.s + n[1] * sd * L, r = test(ex, es, [n[0] * sd, n[1] * sd], k);
          if (r) return {...k, end: [ex, es], dir: [n[0] * sd, n[1] * sd], L, extra: r};
        }
      }
      return null;
    }
    const hatches = [];
    for (const h of HATCHES) {
      const b = sideBranch(h.at, [7, 6, 8, 5.5, 9], .8, (x, s, dir, k) => {
        if (!inBox(x, s, -3) || !clearOfBuildings(x, s, 1.6) || onCarriageway(x, s)) return false;
        const ring = Array.from({length: 8}, (_, i) => [x + Math.cos(i * Math.PI / 4) * 2.2, s + Math.sin(i * Math.PI / 4) * 2.2]);
        return spaceFree(ring, .4, [k.c]) && hatches.every(o => len2(o.x, o.s, x, s) > 40) && len2(x, s, H.x, H.s) > 40;
      });
      if (!b) continue;
      const N = mkNode(b.P.x, b.P.s, {hub: 'plain'}), S = mkNode(b.end[0], b.end[1], {hub: 'ladder', rho: 1.25, name: `${h.name} hatch`, hatch: h.id});
      split(b.c, b.t, N);hubs.push(N, S);
      chains.push({A: N, B: S, p: [N.x, N.s, S.x, S.s], L: b.L, name: b.c.name, style: 'stub', hatch: h.id});
      hatches.push({id: h.id, name: h.name, x: S.x, s: S.s, node: S, dir: b.dir, street: b.c.name});
    }
    // ---------- Rooms off the tunnels ----------
    const rooms = [];
    for (const R of ROOMS) {
      const [wR, dR] = R.size;
      const b = sideBranch(R.at, R.deep ? [9] : [3.5, 5], .8, (x, s, dir) => {
        const n = left(dir), c = [x + dir[0] * dR / 2, s + dir[1] * dR / 2];
        const pts = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, v]) => [x + n[0] * u * wR / 2 + dir[0] * v * dR, s + n[1] * u * wR / 2 + dir[1] * v * dR]);
        if (!pts.every(p => inBox(p[0], p[1], -2))) return false;
        if (!spaceFree(pts, 1.2) || hatches.some(o => len2(o.x, o.s, c[0], c[1]) < dR / 2 + wR / 2 + 4)) return false;
        return {pts, c};
      });
      if (!b) continue;
      const N = mkNode(b.P.x, b.P.s, {hub: 'plain'}), S = mkNode(b.end[0], b.end[1], {hub: 'room', room: R.id});split(b.c, b.t, N);hubs.push(N);
      // The district heating hall lies deeper: its passage goes down a steel stair.
      const p = R.deep ? [N.x, N.s, N.x + b.dir[0] * 2.6, N.s + b.dir[1] * 2.6, S.x - b.dir[0] * .01, S.s - b.dir[1] * .01] : [N.x, N.s, S.x, S.s];
      if (R.deep) p.splice(4, 0, N.x + b.dir[0] * 8.6, N.s + b.dir[1] * 8.6);
      const c = {A: N, B: S, p: R.deep ? [N.x, N.s, N.x + b.dir[0] * 2.6, N.s + b.dir[1] * 2.6, N.x + b.dir[0] * 8.6, N.s + b.dir[1] * 8.6, S.x, S.s] : [N.x, N.s, S.x, S.s], name: b.c.name, style: 'stub', toRoom: R.id, deep: R.deep || 0};
      c.L = polyLen(c.p);chains.push(c);
      rooms.push({...R, x: S.x, s: S.s, dir: b.dir, pts: b.extra.pts, cx: b.extra.c[0], cs: b.extra.c[1], node: S, street: b.c.name});
    }

    // ---------- Joints and pieces ----------
    // Every node gets the arms of its chains; interior polyline vertices become mitres or bend hubs; long runs are split.
    const joints = [], jointOf = new Map(), pieces = [];
    const joint = (n) => {if (!jointOf.has(n)) {const j = {i: joints.length, x: n.x, s: n.s, node: n, arms: [], kind: null, name: n.name || null, hub: n.hub || null, rho: n.rho || 0, room: n.room || null, hatch: n.hatch || null, entrance: !!n.entrance};joints.push(j);jointOf.set(n, j);}return jointOf.get(n);};
    // First the arms' directions at the nodes (from the point 8 m along), to size each hub before its pieces are cut.
    for (const c of chains) {
      for (const [n, p] of [[c.A, c.p], [c.B, rev(c.p)]]) {const j = joint(n), q = along(p, Math.min(8, c.L / 2));j.arms.push({c, dir: norm(q.x - n.x, q.s - n.s), w: STYLE[c.style].w});}
    }
    const angOf = d => Math.atan2(d[1], d[0]);
    function sizeHub(j) {
      const arms = j.arms.slice().sort((a, b) => angOf(a.dir) - angOf(b.dir));j.arms = arms;
      if (arms.length === 1 && !j.hub) {j.kind = 'dead';j.r = 0;return;}
      if (arms.length === 2 && !j.hub) {
        const cosT = -(arms[0].dir[0] * arms[1].dir[0] + arms[0].dir[1] * arms[1].dir[1]);
        if (Math.acos(Math.max(-1, Math.min(1, cosT))) < MITRE && arms[0].w === arms[1].w) {j.kind = 'mitre';j.r = 0;return;}
      }
      j.kind = j.hub === 'room' ? 'room' : 'hub';
      let r = j.hub === 'room' ? 0 : .5;
      for (let i = 0; i < arms.length && arms.length > 1; i++) {
        const a = arms[i], b = arms[(i + 1) % arms.length];let g = angOf(b.dir) - angOf(a.dir);if (g <= 0) g += Math.PI * 2;
        if (g < Math.PI * .98) r = Math.max(r, (Math.max(a.w, b.w) + .35) / Math.tan(g / 2));
      }
      if (j.rho) for (const a of arms) r = Math.max(r, Math.sqrt(Math.max(0, j.rho * j.rho - a.w * a.w)));
      j.r = Math.min(r, 9);
    }
    joints.forEach(sizeHub);
    // Cut the chains into pieces: mouths at the hubs' radius, bends over MITRE become hubs, straight runs ≤ PIECE m.
    for (const c of chains) {
      const ja = jointOf.get(c.A), jb = jointOf.get(c.B), ra = ja.r || 0, rb = jb.r || 0;
      if (c.L < ra + rb + 1.2) throw new Error(`chain ${c.name} too short for its junctions (${c.L.toFixed(1)} m)`);
      // The polyline with the points near the ends replaced by the arm's straight line (so the mouth sits square on the hub).
      const pa = along(c.p, Math.min(c.L / 2, Math.max(ra + 2, 3))), pb = along(c.p, c.L - Math.min(c.L / 2, Math.max(rb + 2, 3)));
      let mid = [];{let acc = 0;for (let i = 0; i + 3 < c.p.length; i += 2) {acc += len2(c.p[i], c.p[i + 1], c.p[i + 2], c.p[i + 3]);if (acc > ra + 3 && acc < c.L - rb - 3 && i + 4 < c.p.length) mid.push(c.p[i + 2], c.p[i + 3]);}}
      let pts = [c.A.x, c.A.s, pa.x, pa.s, ...mid, pb.x, pb.s, c.B.x, c.B.s];
      if (c.deep) pts = c.p.slice();// the stair passage keeps its own points
      pts = simplify(pts, c.deep ? .01 : .6);
      // Joints along the chain: start node, bend vertices, end node; runs between are cut into pieces.
      const vs = [];for (let i = 0; i < pts.length; i += 2) vs.push([pts[i], pts[i + 1]]);
      const chainJoints = [ja];
      for (let k = 1; k < vs.length - 1; k++) {
        const d1 = norm(vs[k][0] - vs[k - 1][0], vs[k][1] - vs[k - 1][1]), d2 = norm(vs[k + 1][0] - vs[k][0], vs[k + 1][1] - vs[k][1]), turn = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
        const j = {i: joints.length, x: vs[k][0], s: vs[k][1], arms: [{c, dir: [-d1[0], -d1[1]], w: STYLE[c.style].w}, {c, dir: d2, w: STYLE[c.style].w}], kind: turn < MITRE ? 'mitre' : 'hub', r: 0, name: null, chainVertex: true};
        if (j.kind === 'hub') {j.arms.sort((a, b) => angOf(a.dir) - angOf(b.dir));let g = angOf(j.arms[1].dir) - angOf(j.arms[0].dir);if (g > Math.PI) g = Math.PI * 2 - g;j.r = Math.min(6, (STYLE[c.style].w + .35) / Math.tan(g / 2));}
        joints.push(j);chainJoints.push(j);
      }
      chainJoints.push(jb);
      // Pieces between consecutive joints (with extra mitre joints every ≤ PIECE m).
      let chainage = 0;
      for (let k = 0; k + 1 < chainJoints.length; k++) {
        const A = chainJoints[k], B = chainJoints[k + 1], d = norm(B.x - A.x, B.s - A.s), L = len2(A.x, A.s, B.x, B.s), r0 = A.r || 0, r1 = B.r || 0;
        const usable = L - r0 - r1, n = Math.max(1, Math.ceil(usable / PIECE));
        let prev = A;
        for (let q = 1; q <= n; q++) {
          let next;
          if (q === n) next = B;
          else {const t = r0 + usable * q / n;next = {i: joints.length, x: A.x + d[0] * t, s: A.s + d[1] * t, arms: [{c, dir: [-d[0], -d[1]], w: STYLE[c.style].w}, {c, dir: d, w: STYLE[c.style].w}], kind: 'mitre', r: 0, name: null, chainVertex: true};joints.push(next);}
          const piece = {i: pieces.length, a: prev, b: next, c, style: c.style, name: c.name, w: STYLE[c.style].w, h: STYLE[c.style].h, chainage, room: c.room || null};
          chainage += len2(prev.x, prev.s, next.x, next.s) - (q === 1 ? r0 : 0) - (q === n ? r1 : 0);
          pieces.push(piece);prev = next;
        }
      }
      c.pieces = pieces.filter(p => p.c === c);
    }
    // Each joint's arms point to their pieces (a piece's end at the joint).
    for (const j of joints) j.arms = [];
    for (const p of pieces) {
      const d = norm(p.b.x - p.a.x, p.b.s - p.a.s);
      p.a.arms.push({piece: p, end: 0, dir: d, w: p.w});p.b.arms.push({piece: p, end: 1, dir: [-d[0], -d[1]], w: p.w});
    }
    for (const j of joints) j.arms.sort((a, b) => angOf(a.dir) - angOf(b.dir));
    // A point at offset o (to the left of the arm's direction) on the arm's mouth line.
    function corner(j, arm, o) {
      const l = left(arm.dir);
      if (j.kind === 'mitre') {
        const other = j.arms[0] === arm ? j.arms[1] : j.arms[0], l2 = left(other.dir), den = 1 - (l[0] * l2[0] + l[1] * l2[1]), m = [(l[0] - l2[0]) / den, (l[1] - l2[1]) / den];
        return [j.x + m[0] * o, j.s + m[1] * o];
      }
      const r = j.kind === 'dead' || j.kind === 'room' ? 0 : j.r;
      return [j.x + arm.dir[0] * r + l[0] * o, j.s + arm.dir[1] * r + l[1] * o];
    }
    const armOf = (p, end) => (end ? p.b : p.a).arms.find(a => a.piece === p && a.end === end);
    // Piece-local point: u 0..1 along, o metres to the left of the piece's direction.
    for (const p of pieces) {
      const A = armOf(p, 0), B = armOf(p, 1);p.d = A.dir;
      p.at = (u, o) => {const a = corner(p.a, A, o), b = corner(p.b, B, -o);return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];};
      const m0 = p.at(0, 0), m1 = p.at(1, 0);p.len = len2(m0[0], m0[1], m1[0], m1[1]);
    }
    // Each piece is named after the street right over it (a chain of street can run on from one street into the next).
    {
      const G2 = 20, segs = new Map(), cell = (x, s) => Math.floor(x / G2) + ',' + Math.floor(s / G2);
      for (const r of roads) {
        if (!r.n || !KINDS.has(r.k)) continue;
        for (let i = 0; i + 3 < r.p.length; i += 2) {
          const ax = r.p[i], as = r.p[i + 1], bx = r.p[i + 2], bs = r.p[i + 3];if (!inBox(ax, as, 30) && !inBox(bx, bs, 30)) continue;
          for (let gx = Math.floor((Math.min(ax, bx) - 14) / G2); gx <= Math.floor((Math.max(ax, bx) + 14) / G2); gx++) for (let gs = Math.floor((Math.min(as, bs) - 14) / G2); gs <= Math.floor((Math.max(as, bs) + 14) / G2); gs++) {const k = gx + ',' + gs;if (!segs.has(k)) segs.set(k, []);segs.get(k).push([ax, as, bx, bs, r.n]);}
        }
      }
      for (const p of pieces) {
        if (p.style === 'stub' || p.style === 'shaftlink' || p.c.deep) continue;
        const m = p.at(.5, 0);let best = 14, name = null;for (const q of segs.get(cell(m[0], m[1])) || []) {const d = segDist(m[0], m[1], q[0], q[1], q[2], q[3]);if (d < best) {best = d;name = q[4];}}
        if (name) p.name = name;
      }
    }
    // ---------- Heights ----------
    const depthOf = j => j.room && rooms.find(r => r.id === j.room)?.deep ? DEPTH + rooms.find(r => r.id === j.room).deep : DEPTH;
    for (const j of joints) j.ground = heightLocal(j.x, j.s);
    for (const j of joints) j.y = j.ground - depthOf(j);
    // Along a chain, interior joints are smoothed toward the line between the ends' heights (no humps under a crossing street).
    for (const c of chains) {
      const js = [c.pieces[0].a, ...c.pieces.map(p => p.b)];
      if (c.deep) {// the heating hall's passage: flat 2.6 m, a stair down, flat to the hall
        js.forEach(j => {j.y = js[0].y;});const k = js.findIndex(j => len2(j.x, j.s, js[0].x, js[0].s) > 8);for (let i = k; i < js.length; i++) js[i].y = js[0].y - c.deep;continue;
      }
      for (let pass = 0; pass < 3; pass++) for (let i = 1; i + 1 < js.length; i++) js[i].y = (js[i - 1].y + js[i].y * 2 + js[i + 1].y) / 4;
      // Keep at least 3.9 m of street over every interior joint's floor (the ceiling is 2.75 m, the slab 0.3 m).
      for (let i = 1; i + 1 < js.length; i++) js[i].y = Math.min(js[i].y, js[i].ground - 5.2);
    }
    // And 1.4 m of ground over every ceiling between the joints too (a street can stay flat for a while, then climb).
    for (let pass = 0; pass < 4; pass++) for (const c of chains) {
      if (c.deep) continue;
      for (const p of c.pieces) {
        let need = 0;for (const u of [.25, .5, .75]) {const a = p.a, b = p.b, x = a.x + (b.x - a.x) * u, s = a.s + (b.s - a.s) * u;need = Math.max(need, a.y + (b.y - a.y) * u + STYLE[c.style].h + 1.4 - heightLocal(x, s));}
        if (need > 0) {p.a.y -= need + .05;p.b.y -= need + .05;}
      }
    }
    for (const p of pieces) {p.y0 = p.a.y;p.y1 = p.b.y;p.slope = (p.y1 - p.y0) / Math.max(.1, p.len);p.stair = Math.abs(p.slope) > .16;}

    // ---------- Spaces: pieces and hubs as polygon loops ----------
    // A space: {i, kind: 'piece' | 'hub', loop [[x, s]], edges [{wall: bool, to: space index | -1}], y (floor at a point), h, name, ...}
    const spaces = [];
    for (const p of pieces) {
      const endWall = j => j.kind === 'dead';
      p.loop = [p.at(0, -p.w), p.at(1, -p.w), p.at(1, p.w), p.at(0, p.w)];
      p.edges = [{wall: true}, {wall: endWall(p.b), open: !endWall(p.b), end: 1}, {wall: true}, {wall: endWall(p.a), open: !endWall(p.a), end: 0}];
      p.kind = 'piece';p.space = spaces.length;spaces.push(p);
      p.floorAt = (x, s) => {const m0 = p.at(0, 0), u = ((x - m0[0]) * p.d[0] + (s - m0[1]) * p.d[1]) / Math.max(.01, p.len);return p.y0 + (p.y1 - p.y0) * Math.max(0, Math.min(1, u));};
    }
    for (const j of joints) {
      if (j.kind !== 'hub' && j.kind !== 'room') continue;
      const loop = [], edges = [];
      if (j.kind === 'room') {
        const R = rooms.find(r => r.id === j.room), a = j.arms[0], l = left(a.dir), [wR, dR] = R.size, w = a.w;
        // In the arm's frame the room lies behind the mouth (−dir); the loop: the opening, then the room's corners.
        const P = (u, v) => [j.x - a.dir[0] * u + l[0] * v, j.s - a.dir[1] * u + l[1] * v];
        loop.push(P(0, w), P(0, -w), P(0, -wR / 2), P(dR, -wR / 2), P(dR, wR / 2), P(0, wR / 2));
        edges.push({wall: false, open: true, piece: a.piece}, {wall: true}, {wall: true}, {wall: true}, {wall: true}, {wall: true});
        j.h = R.h;j.name = R.name;j.roomDef = R;j.cx = R.cx;j.cs = R.cs;
      } else {
        const arcR = j.rho || 0;
        for (let i = 0; i < j.arms.length; i++) {
          const a = j.arms[i], b = j.arms[(i + 1) % j.arms.length];
          loop.push(corner(j, a, a.w), corner(j, a, -a.w));edges.push({wall: false, open: true, piece: a.piece});
          const R = corner(j, a, -a.w), L = corner(j, b, b.w);
          if (arcR) {
            let a0 = Math.atan2(R[1] - j.s, R[0] - j.x), a1 = Math.atan2(L[1] - j.s, L[0] - j.x);if (j.arms.length === 1 || a1 <= a0) a1 += Math.PI * 2;
            const n = Math.max(0, Math.ceil((a1 - a0) / (Math.PI / 8)) - 1);
            for (let k = 1; k <= n; k++) {edges.push({wall: true});const t = a0 + (a1 - a0) * k / (n + 1);loop.push([j.x + Math.cos(t) * arcR, j.s + Math.sin(t) * arcR]);}
          }
          edges.push({wall: true});
        }
        j.h = j.hub === 'shaft' || j.hub === 'ladder' ? null : j.arms.length > 2 ? 3.1 : 2.9;
        j.cx = j.x;j.cs = j.s;
      }
      j.loop = loop;j.edges = edges;j.space = spaces.length;j.y0 = j.y1 = j.y;j.floorAt = () => j.y;
      // A shaft rises to the street (its walls stop 10 cm under the ground; the hatch and its collar cover the rest).
      if (j.h === null) {let g = Infinity;for (const [x, s] of loop) g = Math.min(g, heightLocal(x, s));j.top = Math.max(g, j.ground);j.h = j.top - j.y;}
      spaces.push(j);
    }
    // Openings: a piece's end edge leads to the next piece (mitre) or the hub.
    for (const p of pieces) for (const [k, end] of [[1, 1], [3, 0]]) {
      const j = end ? p.b : p.a, e = p.edges[k];if (!e.open) {e.to = -1;continue;}
      if (j.kind === 'mitre') {const o = j.arms.find(a => a.piece !== p);e.to = o.piece.space;} else e.to = j.space;
    }
    for (const j of joints) if (j.edges) for (const e of j.edges) if (e.open) e.to = e.piece.space;
    // Names: rooms by their kind, hubs by the streets that meet there.
    for (const j of joints) if (j.kind === 'hub' && !j.name) {const names = [...new Set(j.arms.map(a => a.piece.name))].filter(Boolean);j.name = names.length > 1 ? `${names.slice(0, 2).join(' × ')} junction` : j.arms.length > 2 ? `${names[0]} junction` : null;}
    spaces.forEach((sp, i) => {sp.idx = i;if (sp.kind === 'piece') {sp.cx = (sp.loop[0][0] + sp.loop[1][0] + sp.loop[2][0] + sp.loop[3][0]) / 4;sp.cs = (sp.loop[0][1] + sp.loop[1][1] + sp.loop[2][1] + sp.loop[3][1]) / 4;}});
    for (const r of rooms) r.space = jointOf.get(r.node).space;
    for (const h of hatches) {const j = jointOf.get(h.node);h.space = j.space;h.joint = j;h.y = j.y;h.top = heightLocal(h.x, h.s);}

    // ---------- Spatial index and queries ----------
    const G = 12, grid = new Map();
    spaces.forEach((sp, i) => {const xs = sp.loop.map(p => p[0]), ss = sp.loop.map(p => p[1]);sp.bb = [Math.min(...xs), Math.min(...ss), Math.max(...xs), Math.max(...ss)];
      for (let a = Math.floor(sp.bb[0] / G); a <= Math.floor(sp.bb[2] / G); a++) for (let b = Math.floor(sp.bb[1] / G); b <= Math.floor(sp.bb[3] / G); b++) {const k = a + ',' + b;if (!grid.has(k)) grid.set(k, []);grid.get(k).push(i);}});
    function spaceAt(x, s) {const list = grid.get(Math.floor(x / G) + ',' + Math.floor(s / G));if (!list) return -1;for (const i of list) {const sp = spaces[i];if (x >= sp.bb[0] && x <= sp.bb[2] && s >= sp.bb[1] && s <= sp.bb[3] && inPoly(x, s, sp.loop)) return i;}return -1;}
    function los(xa, sa, xb, sb) {const L = len2(xa, sa, xb, sb), n = Math.max(1, Math.ceil(L / .5));for (let k = 0; k <= n; k++) if (spaceAt(xa + (xb - xa) * k / n, sa + (sb - sa) * k / n) < 0) return false;return true;}
    const floorAt = (i, x, s) => spaces[i].floorAt(x, s);
    const groundOver = i => spaces[i].kind === 'piece' ? Math.min(spaces[i].a.ground ?? heightLocal(spaces[i].a.x, spaces[i].a.s), spaces[i].b.ground ?? heightLocal(spaces[i].b.x, spaces[i].b.s)) : spaces[i].ground;
    // Underground: in a space's outline, below the street over it (a shaft counts from 1.2 m under its hatch).
    function inside(x, s, y) {const i = spaceAt(x, s);if (i < 0) return false;const sp = spaces[i];return y < heightLocal(x, s) - 1.2 && y > sp.floorAt(x, s) - 1.5;}
    function deep(x, s, y) {const i = spaceAt(x, s);if (i < 0) return false;return y < heightLocal(x, s) - 3.2 && y > spaces[i].floorAt(x, s) - 1.5;}
    // Hatches, the shaft and the trolley are also reached by this: the shaft's hatch opening (radius 0.78 m) is the ground cut.
    const shaft = jointOf.get(H);
    // ---------- The Storgata shaft: the steel stair in flights ----------
    // Frame: f along the corridor to the south-west, v to the left of f. Flights run along f at v = ±0.55 (0.8 m wide), landings at
    // u = ±(0.85 … 1.6); the last flight lands facing the long corridor on the right-hand side (as in the video).
    const stair = (() => {
      const f = E.f, l = E.l, depth = 0, P = (u, v) => [shaft.x + f[0] * u + l[0] * v, shaft.s + f[1] * u + l[1] * v];
      const hc = P(HATCH_AT[0], HATCH_AT[1]), top = heightLocal(hc[0], hc[1]), D = top - shaft.y;
      // The top flight is steep and drops 2.2 m (it is under the open hatch: below that your head is under the shaft's roof); the
      // rest share what is left in an odd number of flights, so there are an even number in all.
      const d1 = Math.min(2.25, D * .42), m = Math.max(1, 2 * Math.ceil((D - d1) / 3.0) - 1), n = m + 1, drop = (D - d1) / m;
      const flights = [];
      for (let k = 0; k < n; k++) {
        // Counted from the bottom: the last flight (v = +0.55, next to the passage) goes down along +u; n is even, so the
        // first one starts at u = +0.85, v = -0.55, under the hatch.
        const fromBottom = n - 1 - k, v = fromBottom % 2 === 0 ? .55 : -.55, dirU = fromBottom % 2 === 0 ? 1 : -1, yTop = k ? top - d1 - drop * (k - 1) : top;
        flights.push({k, v, dirU, u0: -.85 * dirU, u1: .85 * dirU, yTop, yBot: k ? yTop - drop : top - d1});
      }
      const landings = [];for (let k = 0; k + 1 < n; k++) {const fl = flights[k];landings.push({u0: fl.dirU > 0 ? .85 : -1.6, u1: fl.dirU > 0 ? 1.6 : -.85, y: fl.yBot});}
      return {f, l, P, flights, landings, top, depth: D, drop, n, hatch: {x: hc[0], s: hc[1], r: HATCH_R, cut: 1.35, collar: 1.75, rail: 1.45, top}, enterDir: [f[0] * flights[0].dirU, f[1] * flights[0].dirU]};
    })();
    function cutsGround(x, s) {return len2(x, s, stair.hatch.x, stair.hatch.s) < stair.hatch.r;}

    // ---------- Lamps: tube lamps on the ceiling of the lit tunnels and rooms; a few flicker ----------
    const lamps = [];
    {
      const spacing = {utility: 9, wide: 6, dark: 26, brick: 13, stub: 99};
      for (const c of chains) {
        const sp = spacing[c.style];let next = c.style === 'stub' ? 99 : 2.5 + rnd() * 2;
        for (const p of c.pieces) {
          while (next < p.chainage + p.len) {
            const u = (next - p.chainage) / p.len;if (u >= 0) {const off = c.style === 'utility' ? -.35 : 0, q = p.at(u, off);
              lamps.push({x: q[0], s: q[1], y: p.y0 + (p.y1 - p.y0) * u + p.h - .1, dir: p.d, space: p.space, i: c.style === 'dark' ? .55 : c.style === 'brick' ? .75 : c.style === 'utility' ? 1.8 : 1, flicker: rnd() < .06 ? 1 + Math.floor(rnd() * 2) : 0, tube: true});}
            next += sp;
          }
        }
      }
      for (const j of joints) if (j.loop) {
        if (j.hub === 'shaft') {const q = stair.P(-.3, -1.72);lamps.push({x: q[0], s: q[1], y: stair.top - 2.3, space: j.space, i: .9, flicker: 0, flood: true, dir: stair.l});const q2 = stair.P(1.2, -1.3);lamps.push({x: q2[0], s: q2[1], y: j.y + 2.6, space: j.space, i: .6, flicker: 0, bulk: true});continue;}// the work lamp, a bulkhead lamp by the arch
        if (j.hub === 'ladder') {lamps.push({x: j.x, s: j.s, y: j.y + 2.6, space: j.space, i: .7, flicker: 0, bulk: true});continue;}
        if (j.roomDef) {const R = j.roomDef, n = R.kind === 'heating' ? 4 : R.kind === 'graffiti' ? 3 : 2, a = j.arms[0].dir;for (let k = 0; k < n; k++) {const t = (k + .5) / n * R.size[1];lamps.push({x: j.x - a[0] * t, s: j.s - a[1] * t, y: j.y + j.h - .1, dir: a, space: j.space, i: R.kind === 'store' ? .5 : 1.1, flicker: R.kind === 'store' ? 2 : 0, tube: true});}continue;}
        lamps.push({x: j.x, s: j.s, y: j.y + j.h - .1, dir: j.arms[0].dir, space: j.space, i: 1, flicker: rnd() < .08 ? 1 : 0, tube: true});
      }
    }
    // ---------- Distances to the nearest way out (the green signs) ----------
    const exits = [{id: 'storgata', name: 'Storgata (7-Eleven)', x: stair.hatch.x, s: stair.hatch.s, space: shaft.space}, ...hatches.map(h => ({id: h.id, name: h.name, x: h.x, s: h.s, space: h.space}))];
    function distances(forbid = -1) {
      const D = new Float64Array(spaces.length).fill(Infinity), open = [];
      for (const e of exits) {D[e.space] = 0;open.push([0, e.space]);}
      while (open.length) {
        let bi = 0;for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;const [d, i] = open.splice(bi, 1)[0];if (d > D[i]) continue;
        for (const e of spaces[i].edges) if (e.open && e.to >= 0 && e.to !== forbid) {const o = spaces[e.to], nd = d + len2(spaces[i].cx, spaces[i].cs, o.cx, o.cs);if (nd < D[e.to]) {D[e.to] = nd;open.push([nd, e.to]);}}
      }
      return D;
    }
    const toExit = distances();
    // Which street are you under? The piece's chain name; a hub gives its junction name.
    function streetAt(x, s) {const i = spaceAt(x, s);if (i < 0) return null;const sp = spaces[i];return sp.kind === 'piece' ? sp.name : sp.arms && sp.arms[0] ? sp.arms[0].piece.name : null;}

    // ---------- Collision (world coordinates from the caller's toWorld) ----------
    const cap = (pts, top) => {let g = Infinity;for (let i = 0; i < pts.length; i++) {const a = pts[i], b = pts[(i + 1) % pts.length];for (let t = 0; t <= 1; t += .5) g = Math.min(g, heightLocal(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));}return Math.min(top, g - .05);};
    function obstacles(toWorld) {
      const list = [], W = pts => pts.map(p => toWorld(p[0], p[1]));
      const quadOut = (a, b, inward, th = .4) => {const n = norm(-inward[0], -inward[1]);return [a, b, [b[0] + n[0] * th, b[1] + n[1] * th], [a[0] + n[0] * th, a[1] + n[1] * th]];};
      for (const sp of spaces) {
        const area = signedArea(sp.loop), lo = Math.min(sp.y0, sp.y1), hi = Math.max(sp.y0, sp.y1) + sp.h;
        sp.loop.forEach((a, k) => {
          if (!sp.edges[k].wall) return;const b = sp.loop[(k + 1) % sp.loop.length], e = norm(b[0] - a[0], b[1] - a[1]), inward = area > 0 ? [-e[1], e[0]] : [e[1], -e[0]];
          // Extend each wall 0.15 m at both ends so corners close.
          const a2 = [a[0] - e[0] * .15, a[1] - e[1] * .15], b2 = [b[0] + e[0] * .15, b[1] + e[1] * .15], q = quadOut(a2, b2, inward);
          list.push({points: W(q), minY: lo - .6, maxY: cap(q, hi + .4), kind: 'tunnel'});
        });
        // The utility tunnel's racks and pipes: you walk on the grating between them.
        if (sp.kind === 'piece' && (sp.style === 'utility' || sp.style === 'wide')) {
          const inner = sp.style === 'wide' ? sp.w - .9 : INNER;
          for (const sd of [1, -1]) {const q = [sp.at(0, sd * inner), sp.at(1, sd * inner), sp.at(1, sd * sp.w), sp.at(0, sd * sp.w)];list.push({points: W(q), minY: lo - .5, maxY: Math.max(sp.y0, sp.y1) + 2.3, kind: 'tunnel'});}
        }
      }
      // The shaft's stair: rails beside the flights and landings, and the space under them.
      const S = stair, P = S.P;
      for (const fl of S.flights) for (const v of [fl.v - .42, fl.v + .42]) {
        const q = [P(-.85, v - .03), P(.85, v - .03), P(.85, v + .03), P(-.85, v + .03)];
        // The inner rail between the two flights runs the flights' length; the outer one also.
        list.push({points: W(q), minY: Math.min(fl.yTop, fl.yBot) - .3, maxY: Math.max(fl.yTop, fl.yBot) + 1.05, kind: 'rail'});
      }
      for (const ld of S.landings) {const ue = ld.u1 > 0 ? ld.u1 : ld.u0, q = [P(ue - .03, -1.0), P(ue + .03, -1.0), P(ue + .03, 1.0), P(ue - .03, 1.0)];list.push({points: W(q), minY: ld.y - .3, maxY: ld.y + 1.05, kind: 'rail'});}
      // Under the stair at the bottom: no walking in under the lowest landing and the flight above it.
      const yb = shaft.y, low = S.landings[S.landings.length - 1].y - .08;
      list.push({points: W([P(-1.95, -1.95), P(-.85, -1.95), P(-.85, 1.95), P(-1.95, 1.95)]), minY: yb - .5, maxY: low, kind: 'rail'});
      list.push({points: W([P(-.85, -1.95), P(.85, -1.95), P(.85, -.12), P(-.85, -.12)]), minY: yb - .5, maxY: low, kind: 'rail'});
      // The railing round the open hatch on the street (a gap where you step onto the stair).
      const hc = S.hatch, g = hc.top, ang0 = Math.atan2(-S.enterDir[1], -S.enterDir[0]);
      for (let k = 0; k < 12; k++) {
        const a0 = ang0 + .45 + k / 12 * (Math.PI * 2 - .9), a1 = ang0 + .45 + (k + 1) / 12 * (Math.PI * 2 - .9), R = hc.rail;
        const p0 = [hc.x + Math.cos(a0) * R, hc.s + Math.sin(a0) * R], p1 = [hc.x + Math.cos(a1) * R, hc.s + Math.sin(a1) * R], q = quadOut(p0, p1, [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2)], .06);
        list.push({points: W(q), minY: g - .5, maxY: g + 1.1, kind: 'railing'});
      }
      return list;
    }
    function floors(toWorld) {
      const list = [], W = pts => pts.map(p => toWorld(p[0], p[1]));
      for (const sp of spaces) {
        if (sp.kind === 'piece') {
          const a = sp.at(0, 0), b = sp.at(1, 0), wa = toWorld(a[0], a[1]), wb = toWorld(b[0], b[1]), L = Math.hypot(wb.x - wa.x, wb.z - wa.z) || .01, g = (sp.y1 - sp.y0) / L;
          list.push({name: `Tunnel (${sp.name})`, points: W(sp.loop), y: sp.y0, slope: {x: (wb.x - wa.x) / L * g, z: (wb.z - wa.z) / L * g, origin: wa}, ceilingHeight: sp.h - .2, surfaceKind: 'metal'});
        } else list.push({name: sp.name || 'Tunnel hub', points: W(sp.loop), y: sp.y, ceilingHeight: sp.h - .2, surfaceKind: 'metal'});
      }
      const S = stair, P = S.P;
      for (const fl of S.flights) {
        const q = [P(fl.u0, fl.v - .4), P(fl.u1, fl.v - .4), P(fl.u1, fl.v + .4), P(fl.u0, fl.v + .4)], a = P(fl.u0, fl.v), b = P(fl.u1, fl.v), wa = toWorld(a[0], a[1]), wb = toWorld(b[0], b[1]), L = Math.hypot(wb.x - wa.x, wb.z - wa.z), g = (fl.yBot - fl.yTop) / L;
        list.push({name: 'Shaft stair', points: W(q), y: fl.yTop, slope: {x: (wb.x - wa.x) / L * g, z: (wb.z - wa.z) / L * g, origin: wa}, ceilingHeight: 2.1, surfaceKind: 'metal'});
      }
      for (const ld of S.landings) list.push({name: 'Shaft landing', points: W([P(ld.u0, -.95), P(ld.u1, -.95), P(ld.u1, .95), P(ld.u0, .95)]), y: ld.y, ceilingHeight: 2.1, surfaceKind: 'metal'});
      // The top step: from the street into the opening (it meets the pavement at the hatch's rim).
      {const fl = S.flights[0], q = [P(fl.u0 - fl.dirU * .9, fl.v - .4), P(fl.u0, fl.v - .4), P(fl.u0, fl.v + .4), P(fl.u0 - fl.dirU * .9, fl.v + .4)];list.push({name: 'Shaft top', points: W(q), y: fl.yTop, ceilingHeight: 2.1, surfaceKind: 'metal'});}
      return list;
    }
    function signedArea(P) {let a = 0;for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] - P[i][0]) * (P[j][1] + P[i][1]);return a / 2;}
    let total = 0;for (const p of pieces) total += p.len;
    return {BOX, STYLE, INNER, DEPTH, SHOP, entrance: E, shaft, stair, spaces, pieces, joints, chains, hatches, rooms, lamps, exits, toExit, distances, total,
      spaceAt, los, floorAt, inside, deep, streetAt, groundOver, cutsGround, obstacles, floors, signedArea, left, norm};
  }

  // ---------- What you have discovered (the map shows only this) ----------
  // A space is seen when the line from you to its middle (or near one of its corners) stays inside the tunnels.
  function explorer(L, saved) {
    const n = L.spaces.length, seen = new Uint8Array(n);let count = 0;
    function load(saved) {
      seen.fill(0);
      if (saved) {try {const bin = typeof atob === 'function' ? atob(saved) : Buffer.from(saved, 'base64').toString('binary');for (let i = 0; i < n; i++) seen[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;} catch {}}
      count = seen.reduce((a, b) => a + b, 0);
    }
    load(saved);
    function reveal(x, s, radius) {
      const here = L.spaceAt(x, s);if (here < 0) return 0;let added = 0;
      if (!seen[here]) {seen[here] = 1;added++;}
      // Breadth-first through the openings, as far as the radius; each space needs a clear line of sight.
      const q = [here], done = new Set([here]);
      while (q.length) {
        const i = q.shift();
        for (const e of L.spaces[i].edges) {
          if (!e.open || e.to < 0 || done.has(e.to)) continue;done.add(e.to);const sp = L.spaces[e.to];
          const near = sp.loop.reduce((b, p) => Math.min(b, Math.hypot(p[0] - x, p[1] - s)), Infinity);if (near > radius) continue;
          const pts = [[sp.cx, sp.cs], ...sp.loop.map(p => [p[0] + (sp.cx - p[0]) * .2, p[1] + (sp.cs - p[1]) * .2])];
          if (!pts.some(p => L.los(x, s, p[0], p[1]))) continue;
          if (!seen[e.to]) {seen[e.to] = 1;added++;}q.push(e.to);
        }
      }
      count += added;return added;
    }
    function save() {const bytes = new Uint8Array(Math.ceil(n / 8));for (let i = 0; i < n; i++) if (seen[i]) bytes[i >> 3] |= 1 << (i & 7);let bin = '';for (const b of bytes) bin += String.fromCharCode(b);return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');}
    return {seen, reveal, save, load, get count() {return count;}, n};
  }
  // The inputs from the game's data: the Gamle Oslo patch (decoded) and the transit network (TransitTimetable.decode): the streets,
  // the buildings, and what to keep away from (the metro's tunnels, 14 m; its stations, 60 m).
  function inputs(district, transit) {
    const avoid = [];
    if (transit) for (const d of transit.dirs || []) {if (!d.line || d.line.mode !== 'metro') continue;const p = [];for (let k = 0; k < d.n; k += 4) p.push(d.X[k], d.S[k]);avoid.push({p, r: 14});}
    for (const st of district.stations || []) avoid.push({x: st.x, s: st.s, r: 60});
    return {roads: district.roads, buildings: district.buildings.map(b => b.ring), avoid};
  }
  return {build, explorer, entrancePoint, inputs, streetChains, BOX, STYLE, HATCHES, ROOMS, SHOP, DEPTH, PRIORITY};
});

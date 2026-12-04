/* Moving traffic and people on the main streets (issue #261): the pure part (Node-tested); game-traffic.js draws it.
 *
 * The road network round the player is built from the map's road centre lines (the old square, the district patches and the
 * west / north / east tiles that are built near you). Only the main streets get traffic: tertiary, secondary, primary, trunk,
 * motorway and their links (not residential streets: their parked cars leave no room for a lane each way; not pedestrian
 * streets like Karl Johan). Local frame: x east, s south (metres), like the map data.
 *
 *   build(ways, {box, src}) -> graph G
 *     ways [{k, w, p (flat x, s, …), src}]: the same road can come from two data sets where they overlap (the old square and
 *     Gamle Oslo): a stretch within 2.5 m of, and parallel to, a stretch from an earlier data set is left out. Vertices closer
 *     than SNAP are one; a vertex used by two ways (or a way's end) is a node; the ways are cut into edges at the nodes.
 *     Every edge has two lanes (right-hand traffic: each lane is the centre line moved to the right of its direction).
 *     Lanes end TRIM before a crossing; a turn (a curve from one lane's end to the next lane's start) joins them.
 *     Crossings of two bigger streets (two or more secondary or bigger, no slip road) get traffic lights; the others are
 *     give-way crossings: one car in the crossing at a time, the smaller street waits for the bigger one.
 *     Every edge has a pavement on each side (sidewalks) for the walkers.
 *   signalState(G, node, lane, tSec) -> 0 green, 1 amber, 2 red (a function of the lobby clock: everyone sees the same lights)
 *   Sim (new Sim({seed})): setGraph(G) (the cars and walkers are moved onto the new graph), validate(env, budget),
 *     step(dt, env), cars, walkers. env: {t (lobby seconds), px, ps, py (the player), obstacles [{x, s, y, r, vx, vs, kind}],
 *     visible(x, s), cars, walkers (how many are wanted), probeLane(x, s, hx, hs) / probeWalk(x, s) -> true when free,
 *     quiet (a race: no cars), horn(car)}.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Traffic = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-traffic-v1';// 'off' | 'some' | 'lots' (this PC only, like the fps display)
  const AMOUNTS = ['off', 'some', 'lots'];
  const readAmount = v => AMOUNTS.includes(v) ? v : 'some';
  // Road classes that get traffic: rank (bigger streets go first), speed (m/s: Oslo's limits) and road width when the data has none.
  const CLASS = {
    motorway: {rank: 5, v: 22}, trunk: {rank: 4, v: 16.7}, primary: {rank: 3, v: 13.9}, secondary: {rank: 2, v: 11.5}, tertiary: {rank: 1, v: 8.8},
    motorway_link: {rank: 2, v: 12, link: true}, trunk_link: {rank: 2, v: 11, link: true}, primary_link: {rank: 2, v: 10, link: true},
    secondary_link: {rank: 1, v: 9, link: true}, tertiary_link: {rank: 1, v: 8, link: true}
  };
  // A lane's centre from the road's centre line: as far out as the road allows with a parked car (1.8 m wide, 1.05 m from the
  // kerb to its middle) left room, at least 1.15 m (two cars pass), at most a quarter of the road.
  const laneOffset = w => Math.max(1.15, Math.min(w / 4, w / 2 - 3.05));
  const PAVE = {primary: 3.2, secondary: 3, tertiary: 2.8};// pavement widths (road-surface.js SIDEWALK)
  const SNAP = .8, CELL = 40, SAMPLE = 2, WALK_OUT = 1.7, CAR = {hw: .9, hl: 2.2};
  const WALK_SHIFT = [0, .6, -.6, 1.2, -1.2];// where a pavement is blocked (a tree, a lamp post), walkers go round it
  const rng = seed => {let a = seed >>> 0 || 1;return () => {a = (a + 0x6D2B79F5) >>> 0;let t = a;t = Math.imul(t ^ (t >>> 15), t | 1);t ^= t + Math.imul(t ^ (t >>> 7), t | 61);return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};};
  // How many cars and walkers near you: the setting, the time of day (day 0 night … 1 day) and the weather.
  function targets(amount, {day = 1, rain = 0, snow = 0} = {}) {
    const k = amount === 'lots' ? 2 : amount === 'some' ? 1 : 0;
    const dayK = .35 + .65 * Math.max(0, Math.min(1, day)), wet = Math.max(0, Math.min(1, rain)), white = Math.max(0, Math.min(1, snow));
    return {cars: Math.round(18 * k * (.45 + .55 * dayK)), walkers: Math.round(24 * k * dayK * (1 - .6 * wet) * (1 - .4 * white))};
  }

  // ---------- Geometry helpers ----------
  const segDist = (x, s, ax, as, bx, bs) => {const dx = bx - ax, ds = bs - as, L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (s - as) * ds) / L));return Math.hypot(x - ax - dx * t, s - as - ds * t);};
  function cumOf(p) {const n = p.length / 2, c = new Float32Array(n);for (let i = 1; i < n; i++) c[i] = c[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);return c;}
  // A line moved off to the right of its direction (x east, s south: right of (dx, ds) is (-ds, dx)), mitred at the bends.
  function offsetLine(p, off) {
    const n = p.length / 2, o = new Float32Array(p.length);
    for (let i = 0; i < n; i++) {
      let nx = 0, ns = 0;
      for (const j of [i - 1, i]) {if (j < 0 || j + 1 >= n) continue;const dx = p[j * 2 + 2] - p[j * 2], ds = p[j * 2 + 3] - p[j * 2 + 1], L = Math.hypot(dx, ds) || 1;nx += -ds / L;ns += dx / L;}
      const L = Math.hypot(nx, ns) || 1;nx /= L;ns /= L;
      // the mitre: as long as it must be for the lane to keep its distance from both segments (not over 2 × at sharp bends)
      let k = 1;if (i > 0 && i + 1 < n) {const dx = p[i * 2] - p[i * 2 - 2], ds = p[i * 2 + 1] - p[i * 2 - 1], l = Math.hypot(dx, ds) || 1;k = 1 / Math.max(.5, nx * (-ds / l) + ns * (dx / l));}
      o[i * 2] = p[i * 2] + nx * off * k;o[i * 2 + 1] = p[i * 2 + 1] + ns * off * k;
    }
    return o;
  }
  // The point and direction at distance u along a polyline with cumulative lengths c (into out {x, s, hx, hs}).
  function pointAt(p, c, u, out) {
    const n = c.length;if (n < 2) {out.x = p[0];out.s = p[1];out.hx = 1;out.hs = 0;return out;}
    let lo = 0, hi = n - 1;if (u <= 0) hi = 1;else if (u >= c[n - 1]) lo = n - 2;else while (hi - lo > 1) {const m = (lo + hi) >> 1;if (c[m] <= u) lo = m;else hi = m;}
    const i = Math.min(lo, n - 2), L = c[i + 1] - c[i] || 1e-6, t = (u - c[i]) / L, dx = p[i * 2 + 2] - p[i * 2], ds = p[i * 2 + 3] - p[i * 2 + 1], l = Math.hypot(dx, ds) || 1;
    out.x = p[i * 2] + dx * t;out.s = p[i * 2 + 1] + ds * t;out.hx = dx / l;out.hs = ds / l;return out;
  }

  // ---------- The road network ----------
  // Leaves out the stretches a data set has that an earlier one has too (within 2.5 m, parallel); returns the pieces kept.
  function dedupe(ways) {
    const grid = new Map(), C = 20, key = (i, j) => i * 73856093 ^ j * 19349663, out = [];
    for (const w of ways) {
      const p = w.p, n = p.length / 2, keep = new Uint8Array(Math.max(0, n - 1));
      for (let i = 0; i + 1 < n; i++) {
        const ax = p[i * 2], as = p[i * 2 + 1], bx = p[i * 2 + 2], bs = p[i * 2 + 3], mx = (ax + bx) / 2, ms = (as + bs) / 2, L = Math.hypot(bx - ax, bs - as) || 1;
        let dup = false;const ci = Math.floor(mx / C), cj = Math.floor(ms / C);
        for (let a = -1; a <= 1 && !dup; a++) for (let b = -1; b <= 1 && !dup; b++) for (const g of grid.get(key(ci + a, cj + b)) || []) {
          if (g[4] === w.src) continue;const gl = Math.hypot(g[2] - g[0], g[3] - g[1]) || 1;
          if (Math.abs(((bx - ax) * (g[2] - g[0]) + (bs - as) * (g[3] - g[1])) / (L * gl)) > .94 && segDist(mx, ms, g[0], g[1], g[2], g[3]) < 2.5) {dup = true;break;}
        }
        keep[i] = dup ? 0 : 1;
      }
      let run = null;
      for (let i = 0; i + 1 < n; i++) {
        if (keep[i]) {if (!run) {run = [p[i * 2], p[i * 2 + 1]];}run.push(p[i * 2 + 2], p[i * 2 + 3]);}
        if ((!keep[i] || i + 2 >= n) && run) {out.push({k: w.k, w: w.w, p: run, src: w.src});run = null;}
      }
      for (let i = 0; i + 1 < n; i++) if (keep[i]) {
        const seg = [p[i * 2], p[i * 2 + 1], p[i * 2 + 2], p[i * 2 + 3], w.src], mx = (seg[0] + seg[2]) / 2, ms = (seg[1] + seg[3]) / 2;
        // (a long segment is put in every cell it passes)
        const steps = Math.ceil(Math.hypot(seg[2] - seg[0], seg[3] - seg[1]) / C) + 1, seen = new Set();
        for (let k = 0; k <= steps; k++) {const x = seg[0] + (seg[2] - seg[0]) * k / steps, s = seg[1] + (seg[3] - seg[1]) * k / steps, kk = key(Math.floor(x / C), Math.floor(s / C));if (seen.has(kk)) continue;seen.add(kk);if (!grid.has(kk)) grid.set(kk, []);grid.get(kk).push(seg);}
        void mx;void ms;
      }
    }
    return out;
  }

  // One-way streets (the map data has no oneway tag): a slip road runs the way it is drawn; a street with a twin of the same
  // size 3–14 m beside it is one half of a dual carriageway, and (right-hand traffic) runs the way that has its twin on the
  // left. A ring drawn as one closed way is a roundabout: anticlockwise. Sets e.one = 1 / -1 (the way it may be driven) or 0.
  // (Checked against Ruter's bus routes in transit-data.js: 96 % of the bus route samples on such halves run the way chosen;
  // the rest are in the big interchanges, Helsfyr and Ensjø.)
  function oneWays(edges) {
    const grid = new Map(), C = 25, key = (i, j) => i * 73856093 ^ j * 19349663;
    for (const e of edges) {
      e.one = 0;e.twin = 0;
      for (let i = 0; i + 3 < e.p.length; i += 2) {
        const steps = Math.ceil(Math.hypot(e.p[i + 2] - e.p[i], e.p[i + 3] - e.p[i + 1]) / C) + 1, seen = new Set();
        for (let k = 0; k <= steps; k++) {const kk = key(Math.floor((e.p[i] + (e.p[i + 2] - e.p[i]) * k / steps) / C), Math.floor((e.p[i + 1] + (e.p[i + 3] - e.p[i + 1]) * k / steps) / C));if (seen.has(kk)) continue;seen.add(kk);if (!grid.has(kk)) grid.set(kk, []);grid.get(kk).push([e.id, i]);}
      }
    }
    const q = {};
    for (const e of edges) {
      if (e.link) {e.one = 1;continue;}
      if (e.a === e.b) {let A = 0;for (let i = 0; i + 3 < e.p.length; i += 2) A += e.p[i] * -e.p[i + 3] - e.p[i + 2] * -e.p[i + 1];e.one = A > 0 ? 1 : -1;continue;}// (x, -s: north up; A > 0 = drawn anticlockwise)
      if (e.rank < 2 || e.L < 25) continue;// (a short piece at a crossing: from its neighbours, below)
      let left = 0, right = 0, tries = 0;
      for (let f = 1; f <= 5; f++) {
        const P = pointAt(e.p, e.c, e.L * f / 6, q), px = P.x, ps = P.s, hx = P.hx, hs = P.hs;tries++;let bd = Infinity, side = 0;
        const ci = Math.floor(px / C), cj = Math.floor(ps / C);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [fi, i] of grid.get(key(ci + a, cj + b)) || []) {
          if (fi === e.id) continue;const o = edges[fi];if (o.link || o.rank < 2 || Math.abs(o.w - e.w) > 3.5 || o.L < 15) continue;// (a twin: not a slip road beside it)
          const ax = o.p[i], as = o.p[i + 1], bx = o.p[i + 2], bs = o.p[i + 3], L = Math.hypot(bx - ax, bs - as) || 1;
          if (Math.abs(((bx - ax) * hx + (bs - as) * hs) / L) < .92) continue;
          const d = segDist(px, ps, ax, as, bx, bs);if (d < 3 || d > 14 || d > (e.w + o.w) / 2 + 4 || d >= bd) continue;
          const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (ps - as) * (bs - as)) / (L * L))), vx = ax + (bx - ax) * t - px, vs = as + (bs - as) * t - ps;
          bd = d;side = (-vx * hs + vs * hx) > 0 ? 1 : -1;// > 0: the twin is on the right
        }
        if (side > 0) right++;else if (side < 0) left++;
      }
      if (left >= 3 && left > right) {e.one = 1;e.twin = -1;} else if (right >= 3 && right > left) {e.one = -1;e.twin = 1;}
    }
  }
  // A short piece of a dual carriageway (between slip roads) has no twin of its own: it runs on the way the piece before or
  // after it runs, where that is the only other piece of the same street at the node.
  function spreadOneWays(edges, nodes) {
    for (let round = 0; round < 6; round++) {
      let changed = 0;
      for (const e of edges) {
        if (e.one || e.link || e.rank < 2 || e.a === e.b) continue;
        let want = 0, clash = false;
        for (const nid of [e.a, e.b]) {
          const N = nodes[nid], same = N.ends.filter(i => i !== e.id && !edges[i].link && edges[i].k === e.k).map(i => edges[i]);
          if (same.length !== 1 || !same[0].one) continue;const F = same[0];
          const fIn = (F.one > 0 ? F.b : F.a) === nid;// F's traffic arrives at this node
          const mine = fIn ? (e.a === nid ? 1 : -1) : (e.b === nid ? 1 : -1);
          if (want && want !== mine) clash = true;want = mine;
        }
        if (want && !clash) {e.one = want;if (!e.twin) e.twin = -want;changed++;}
      }
      if (!changed) break;
    }
  }

  function build(ways, {box = null, keepOut = []} = {}) {
    const inBox = (x, s) => !box || (x >= box.x0 && x <= box.x1 && s >= box.s0 && s <= box.s1);
    const outLine = p => {if (!keepOut.length) return false;for (let i = 0; i < p.length; i += 2) for (const r of keepOut) if (p[i] >= r.x0 && p[i] <= r.x1 && p[i + 1] >= r.s0 && p[i + 1] <= r.s1) return true;return false;};
    // 1. the main streets that reach into the box, the doubles left out
    const mine = [];
    for (const w of ways) {
      if (!CLASS[w.k] || !w.p || w.p.length < 4) continue;
      let any = false;for (let i = 0; i < w.p.length && !any; i += 2) if (inBox(w.p[i], w.p[i + 1])) any = true;
      if (any) mine.push(w);
    }
    const pieces = dedupe(mine);
    // 2. vertices (snapped), how many ways use each
    const vx = [], vs = [], vcount = [], vend = [], vgrid = new Map(), vkey = (i, j) => i * 73856093 ^ j * 19349663;
    function vertex(x, s) {
      const i = Math.floor(x), j = Math.floor(s);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const v of vgrid.get(vkey(i + a, j + b)) || []) if (Math.hypot(vx[v] - x, vs[v] - s) < SNAP) return v;
      const v = vx.length;vx.push(x);vs.push(s);vcount.push(0);vend.push(0);const k = vkey(i, j);if (!vgrid.has(k)) vgrid.set(k, []);vgrid.get(k).push(v);return v;
    }
    const pv = pieces.map(w => {
      const ids = [];for (let i = 0; i < w.p.length; i += 2) {const v = vertex(w.p[i], w.p[i + 1]);if (ids[ids.length - 1] !== v) ids.push(v);}
      for (const v of new Set(ids)) vcount[v]++;if (ids.length) {vend[ids[0]] = 1;vend[ids[ids.length - 1]] = 1;}
      return ids;
    });
    // 3. nodes and edges
    const nodeOf = new Map(), nodes = [], edges = [];
    const node = v => {if (!nodeOf.has(v)) {nodeOf.set(v, nodes.length);nodes.push({id: nodes.length, x: vx[v], s: vs[v], ends: [], lanesIn: [], lanesOut: [], deg: 0, maxW: 0, rank: 0, signal: null, holder: -1, holdT: 0});}return nodeOf.get(v);};
    const seenEdge = new Set();
    pieces.forEach((w, wi) => {
      const ids = pv[wi];if (ids.length < 2) return;
      let start = 0;
      for (let i = 1; i < ids.length; i++) {
        const v = ids[i];if (!(vcount[v] > 1 || vend[v] || i === ids.length - 1)) continue;
        const run = ids.slice(start, i + 1), p = [];for (const q of run) p.push(vx[q], vs[q]);
        const a = node(run[0]), b = node(run[run.length - 1]), c = cumOf(p), L = c[c.length - 1];
        const dk = `${Math.min(a, b)},${Math.max(a, b)},${Math.round(L)}`;
        if (L > 1 && !seenEdge.has(dk) && !(a === b && L < 30)) {
          seenEdge.add(dk);
          const cls = CLASS[w.k], width = w.w || 7;
          edges.push({id: edges.length, a, b, p: Float32Array.from(p), c, L, k: w.k, w: width, rank: cls.rank, v: cls.v, link: !!cls.link, lanes: [-1, -1], walks: [-1, -1]});
        }
        start = i;
      }
    });
    for (const e of edges) for (const n of [nodes[e.a], nodes[e.b]]) {n.ends.push(e.id);n.deg++;n.maxW = Math.max(n.maxW, e.w);n.rank = Math.max(n.rank, e.rank);}
    oneWays(edges);spreadOneWays(edges, nodes);
    // 4. trims: lanes stop before a crossing (the widest street's half width + 1.2 m), a little before a bend
    const trim = n => n.deg >= 3 ? n.maxW / 2 + 1.2 : n.deg === 2 ? 2.5 : 3;
    // 5. lanes
    const lanes = [];
    for (const e of edges) {
      const off = e.one ? 0 : laneOffset(e.w);// (a one-way street: one lane down its middle)
      for (const dir of [1, -1]) {
        let p = e.p;if (dir < 0) {const r = new Float32Array(p.length);for (let i = 0; i < p.length; i += 2) {r[i] = p[p.length - 2 - i];r[i + 1] = p[p.length - 1 - i];}p = r;}
        const pts = offsetLine(p, off), c = cumOf(pts), L = c[c.length - 1], from = dir > 0 ? e.a : e.b, to = dir > 0 ? e.b : e.a;
        let r0 = trim(nodes[from]), r1 = trim(nodes[to]);if (r0 + r1 > L * .8) {const k = L * .8 / (r0 + r1);r0 *= k;r1 *= k;}
        const lane = {id: lanes.length, e: e.id, dir, from, to, pts, c, L, r0, r1, off, w: e.w, k: e.k, rank: e.rank, v: e.v, link: e.link, next: [], rev: -1, chk: 0, ok: true, out: outLine(pts)};
        if (e.one && dir !== e.one) {lane.chk = 1;lane.ok = false;lane.wrong = true;}// (the wrong way down a one-way street)
        e.lanes[dir > 0 ? 0 : 1] = lane.id;lanes.push(lane);nodes[from].lanesOut.push(lane.id);nodes[to].lanesIn.push(lane.id);
      }
      lanes[e.lanes[0]].rev = e.lanes[1];lanes[e.lanes[1]].rev = e.lanes[0];
    }
    for (const l of lanes) {
      const n = nodes[l.to];for (const o of n.lanesOut) if (o !== l.rev) l.next.push(o);
      l.uturn = !l.next.length;if (l.uturn) l.next.push(l.rev);// a dead end: turn round
    }
    // 6. traffic lights: a crossing of two or more streets of secondary or bigger, three or more ways, no slip road
    for (const n of nodes) {
      if (n.deg < 3) continue;const es = n.ends.map(i => edges[i]);
      if (es.some(e => e.link) || es.filter(e => e.rank >= 2).length < 2) continue;
      // the approach directions (the way you come in), grouped along two axes: the biggest street's and the other
      const dirs = n.lanesIn.map(id => {const l = lanes[id], m = l.pts.length;const dx = l.pts[m - 2] - l.pts[m - 4], ds = l.pts[m - 1] - l.pts[m - 3], L = Math.hypot(dx, ds) || 1;return {id, a: Math.atan2(ds / L, dx / L), rank: l.rank};});
      const main = dirs.reduce((b, d) => d.rank > b.rank ? d : b, dirs[0]), group = new Map();
      for (const d of dirs) {let da = Math.abs(d.a - main.a) % Math.PI;if (da > Math.PI / 2) da = Math.PI - da;group.set(d.id, da < Math.PI / 4 ? 0 : 1);}
      if (![...group.values()].includes(1)) continue;// everyone the same way: no use for lights
      // the cycle starts at a time from the place (40 m squares: the two halves of a dual carriageway's crossing agree)
      const h = Math.imul(Math.floor(n.x / 40) * 73856093 ^ Math.floor(n.s / 40) * 19349663, 2654435761) >>> 0;
      n.signal = {group, offset: h % 997};
    }
    // 7. pavements: a line each side down the middle of the pavement the game draws (road-surface.js's widths; trunk roads and
    // motorways have none), stopping short of a crossing
    const walks = [];
    for (const e of edges) for (const side of [1, -1]) {
      const pw = PAVE[e.k] || 0, pts = offsetLine(e.p, side * (e.w / 2 + (pw ? pw / 2 + .1 : WALK_OUT))), c = cumOf(pts), L = c[c.length - 1];
      const t = n => n.deg >= 3 ? n.maxW / 2 + 1.0 : 0;let a = t(nodes[e.a]), b = L - t(nodes[e.b]);if (b - a < 2) {a = L / 2 - 1;b = L / 2 + 1;}
      const w = {id: walks.length, e: e.id, side, pts, c, L, a, b, chk: 0, shift: null, out: !pw || e.link || side === e.twin || outLine(pts)};// (no pavement on a slip road or between a dual carriageway's halves)
      e.walks[side > 0 ? 0 : 1] = w.id;walks.push(w);
    }
    // 8. a grid of the lanes (40 m cells), to find the ones near a point
    const grid = new Map(), gk = (i, j) => i * 73856093 ^ j * 19349663;
    for (const l of lanes) {
      if (l.dir < 0) continue;const e = edges[l.e];let last = null;
      for (let u = 0; u <= e.L; u += 10) {const q = pointAt(e.p, e.c, Math.min(u, e.L), {}), k = gk(Math.floor(q.x / CELL), Math.floor(q.s / CELL));if (k === last) continue;last = k;if (!grid.has(k)) grid.set(k, []);const g = grid.get(k);if (g[g.length - 1] !== e.id) g.push(e.id);}
    }
    const G = {nodes, edges, lanes, walks, grid, turns: new Map(), box};
    G.near = (x, s, r) => {const out = new Set();for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((s - r) / CELL); j <= Math.floor((s + r) / CELL); j++) for (const e of grid.get(gk(i, j)) || []) out.add(e);return [...out];};
    return G;
  }
  // The light for a lane coming into a crossing: green 17 s, amber 3 s, all red 2 s, then the other way.
  const GREEN = 17, AMBER = 3, ALLRED = 2, CYCLE = 2 * (GREEN + AMBER + ALLRED);
  function signalState(G, node, laneId, t) {
    const sg = node.signal;if (!sg) return 0;const g = sg.group.get(laneId) || 0;
    const ph = (((t + sg.offset) % CYCLE) + CYCLE) % CYCLE - g * (GREEN + AMBER + ALLRED), q = ph < 0 ? ph + CYCLE : ph;
    return q < GREEN ? 0 : q < GREEN + AMBER ? 1 : 2;
  }
  // Seconds of green left for a group (0 when it is not green): walkers cross only with enough time.
  function greenLeft(node, group, t) {
    const sg = node.signal;if (!sg) return 0;
    const ph = (((t + sg.offset) % CYCLE) + CYCLE) % CYCLE - group * (GREEN + AMBER + ALLRED), q = ph < 0 ? ph + CYCLE : ph;
    return q < GREEN ? GREEN - q : 0;
  }
  // The curve from one lane's end into the next lane's start (a quadratic Bézier through the corner of the two lane lines).
  function turnOf(G, a, b) {
    const key = a * 1048576 + b;let T = G.turns.get(key);if (T) return T;
    const A = G.lanes[a], B = G.lanes[b], p0 = pointAt(A.pts, A.c, A.L - A.r1, {}), p2 = pointAt(B.pts, B.c, B.r0, {});
    const Dx = p2.x - p0.x, Ds = p2.s - p0.s, D = Math.hypot(Dx, Ds), cr = p0.hx * p2.hs - p0.hs * p2.hx;
    let cx = (p0.x + p2.x) / 2 + (p0.hx - p2.hx) * D * .25, cs = (p0.s + p2.s) / 2 + (p0.hs - p2.hs) * D * .25;
    if (Math.abs(cr) > .05) {
      const ka = (Dx * p2.hs - Ds * p2.hx) / cr, kb = (Dx * p0.hs - Ds * p0.hx) / cr;
      if (ka > 0 && kb > 0 && ka < 2.5 * D + 1 && kb < 2.5 * D + 1) {cx = p0.x + p0.hx * ka;cs = p0.s + p0.hs * ka;}
    }
    let L = 0, px = p0.x, ps = p0.s;for (let i = 1; i <= 8; i++) {const t = i / 8, u = 1 - t, x = u * u * p0.x + 2 * u * t * cx + t * t * p2.x, s = u * u * p0.s + 2 * u * t * cs + t * t * p2.s;L += Math.hypot(x - px, s - ps);px = x;ps = s;}
    const cos = p0.hx * p2.hx + p0.hs * p2.hs;
    T = {p0x: p0.x, p0s: p0.s, cx, cs, p2x: p2.x, p2s: p2.s, L: Math.max(.5, L), vmax: cos > .95 ? 99 : cos > .5 ? 9 : cos > -.3 ? 6 : 3.5};
    G.turns.set(key, T);return T;
  }
  function turnPoint(T, u, out) {
    const t = Math.max(0, Math.min(1, u / T.L)), k = 1 - t;
    out.x = k * k * T.p0x + 2 * k * t * T.cx + t * t * T.p2x;out.s = k * k * T.p0s + 2 * k * t * T.cs + t * t * T.p2s;
    let hx = 2 * k * (T.cx - T.p0x) + 2 * t * (T.p2x - T.cx), hs = 2 * k * (T.cs - T.p0s) + 2 * t * (T.p2s - T.cs);const L = Math.hypot(hx, hs);
    if (L < 1e-6) {hx = T.p2x - T.p0x;hs = T.p2s - T.p0s;}const l = Math.hypot(hx, hs) || 1;out.hx = hx / l;out.hs = hs / l;return out;
  }

  // ---------- The simulation ----------
  const IDM = {a: 1.6, b: 2.6, T: 1.3, s0: 2.2};
  const RING = {car: 180, walker: 95};// how far from you cars and walkers come and go (metres)
  const PALETTE = [0xe6e8e6, 0x17191c, 0x585d63, 0xaab0b6, 0x1f3f6e, 0x1a2536, 0x9a1d20, 0x2f5a3d, 0xb8aa8c, 0x86abc8, 0x3d4146];
  const PAL_W = [24, 18, 17, 12, 9, 5, 6, 3, 2, 1.5, 6];
  const JACKETS = [0x1d1f24, 0x2b3a55, 0x5a2a2a, 0x3d4a36, 0x7a6a55, 0xb9b3a8, 0x1f4f7a, 0x8a2f3c, 0x404448, 0xc2a04a, 0x2e5d57, 0x6b5b8a];
  class Sim {
    constructor({seed = 261} = {}) {
      this.rand = rng(seed);this.G = null;this.cars = [];this.walkers = [];this.nextId = 1;this.t = 0;this.fresh = 4;
      this.stats = {spawned: 0, gone: 0, stuck: 0, horn: 0, walkersSpawned: 0, validated: 0};this.cache = new Map();
      this.tmp = {x: 0, s: 0, hx: 0, hs: 0};this.closed = [];
    }
    pick(list, weights) {let t = 0;for (const w of weights) t += w;let r = this.rand() * t;for (let i = 0; i < list.length; i++) {r -= weights[i];if (r <= 0) return list[i];}return list[list.length - 1];}
    refill(s = 3) {this.fresh = s;}
    // ---- the graph changes (you moved on): every car and walker onto the nearest matching lane / pavement, or gone
    setGraph(G) {
      const old = this.G;this.G = G;this.nearT = 0;this.nearEdges = null;if (!old) return;// (the edges near you: found again in the new graph)
      for (const c of this.cars) {
        const best = this.snapLane(c.x, c.s, c.hx, c.hs, 3);
        if (!best) {c.gone = true;continue;}
        c.lane = best.lane;c.u = Math.max(G.lanes[best.lane].r0, Math.min(best.u, G.lanes[best.lane].L - G.lanes[best.lane].r1));c.mode = 0;c.next = this.chooseNext(G.lanes[c.lane]);c.hold = -1;
      }
      this.cars = this.cars.filter(c => {if (c.gone) this.stats.gone++;return !c.gone;});
      for (const w of this.walkers) {
        const best = this.snapWalk(w.x, w.s, 3);if (!best) {w.gone = true;continue;}
        w.walk = best.walk;w.u = best.u;w.mode = 0;w.link = null;w.wait = 0;
      }
      this.walkers = this.walkers.filter(w => !w.gone);
    }
    snapLane(x, s, hx, hs, r) {
      const G = this.G;let best = null, bd = r;const q = this.tmp;
      for (const ei of G.near(x, s, r + 10)) for (const li of G.edges[ei].lanes) {
        const l = G.lanes[li];
        for (let i = 0; i + 1 < l.c.length; i++) {
          const ax = l.pts[i * 2], as = l.pts[i * 2 + 1], bx = l.pts[i * 2 + 2], bs = l.pts[i * 2 + 3], d = segDist(x, s, ax, as, bx, bs);if (d >= bd) continue;
          const L = l.c[i + 1] - l.c[i] || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (s - as) * (bs - as)) / (L * L)));
          pointAt(l.pts, l.c, l.c[i] + t * L, q);if (q.hx * hx + q.hs * hs < .7) continue;
          bd = d;best = {lane: li, u: l.c[i] + t * L};
        }
      }
      return best;
    }
    snapWalk(x, s, r) {
      const G = this.G;let best = null, bd = r;
      for (const ei of G.near(x, s, r + 10)) for (const wi of G.edges[ei].walks) {
        const w = G.walks[wi];
        for (let i = 0; i + 1 < w.c.length; i++) {
          const ax = w.pts[i * 2], as = w.pts[i * 2 + 1], bx = w.pts[i * 2 + 2], bs = w.pts[i * 2 + 3], d = segDist(x, s, ax, as, bx, bs);if (d >= bd) continue;
          const L = w.c[i + 1] - w.c[i] || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (s - as) * (bs - as)) / (L * L)));
          bd = d;best = {walk: wi, u: Math.max(w.a, Math.min(w.b, w.c[i] + t * L))};
        }
      }
      return best;
    }
    // ---- checking lanes and pavements against the solids (buildings, trees, parked cars), a few at a time
    checkLane(l, env) {
      if (l.chk) return l.ok;
      const key = `L${Math.round(l.pts[0] * 2)},${Math.round(l.pts[1] * 2)},${Math.round(l.pts[l.pts.length - 2] * 2)},${Math.round(l.pts[l.pts.length - 1] * 2)}`;
      if (this.cache.has(key)) {l.ok = this.cache.get(key);l.chk = 1;return l.ok;}
      let ok = !l.out;const q = this.tmp;
      for (let u = l.r0; ok && u <= l.L - l.r1 + .01; u += SAMPLE) {pointAt(l.pts, l.c, Math.min(u, l.L - l.r1), q);if (!env.probeLane(q.x, q.s, q.hx, q.hs)) ok = false;this.stats.validated++;}
      l.ok = ok;l.chk = 1;if (this.cache.size > 6000) this.cache.clear();this.cache.set(key, ok);return ok;
    }
    checkWalk(w, env) {
      if (w.chk) return;
      const key = `W${Math.round(w.pts[0] * 2)},${Math.round(w.pts[1] * 2)},${Math.round(w.pts[w.pts.length - 2] * 2)},${Math.round(w.pts[w.pts.length - 1] * 2)}`;
      if (this.cache.has(key)) {w.shift = this.cache.get(key);w.chk = 1;return;}
      const n = Math.max(1, Math.ceil(w.L / SAMPLE) + 1), shift = new Int8Array(n), q = this.tmp;
      for (let i = 0; i < n; i++) {
        const u = Math.min(w.L, i * SAMPLE);if (w.out || u < w.a - SAMPLE || u > w.b + SAMPLE) {shift[i] = w.out ? -1 : 0;continue;}
        pointAt(w.pts, w.c, u, q);const nx = -q.hs * w.side, ns = q.hx * w.side;// outwards, away from the road
        shift[i] = -1;for (let k = 0; k < WALK_SHIFT.length; k++) {this.stats.validated++;if (env.probeWalk(q.x + nx * WALK_SHIFT[k], q.s + ns * WALK_SHIFT[k])) {shift[i] = k;break;}}
      }
      w.shift = shift;w.chk = 1;if (this.cache.size > 6000) this.cache.clear();this.cache.set(key, shift);
    }
    // (budget: how many probes this frame, each one look into the collision grids)
    validate(env, budget = 300) {
      const G = this.G;if (!G) return 0;const v0 = this.stats.validated;
      if (!this.queue || this.queueT !== G) {
        // nearest first
        const d = e => {const m = e.p.length >> 2 << 1;return Math.hypot(e.p[m] - env.px, e.p[m + 1] - env.ps) - e.L / 2;};
        this.queue = G.edges.map(e => [d(e), e]).filter(q => q[0] < RING.car + 120).sort((a, b) => a[0] - b[0]).map(q => q[1]);this.queueT = G;
      }
      while (this.queue.length && this.stats.validated - v0 < budget) {
        const e = this.queue.shift();
        for (const li of e.lanes) if (!G.lanes[li].chk) this.checkLane(G.lanes[li], env);
        if (env.walkers > 0) for (const wi of e.walks) if (!G.walks[wi].chk) this.checkWalk(G.walks[wi], env);
      }
      return this.queue.length;
    }
    chooseNext(l) {
      const G = this.G, opts = [], ws = [];
      const end = pointAt(l.pts, l.c, l.L - l.r1, {});
      for (const id of l.next) {
        const n = G.lanes[id];if (n.wrong) continue;if (!n.chk && this.env) this.checkLane(n, this.env);if (n.chk && !n.ok) continue;if (n.out) continue;
        const st = pointAt(n.pts, n.c, n.r0, {}), cos = end.hx * st.hx + end.hs * st.hs;
        // (a lane that leads nowhere, a one-way street's wrong end, only when there is nothing else)
        const onward = n.next.some(k => !G.lanes[k].wrong && !(G.lanes[k].chk && !G.lanes[k].ok));
        opts.push(id);ws.push((id === l.rev ? .02 : .25 + Math.max(0, cos) * 2 + n.rank * .3) * (onward ? 1 : .01));
      }
      return opts.length ? this.pick(opts, ws) : -1;
    }
    // ---- the cars' poses
    pose(c) {
      const G = this.G, q = this.tmp;
      if (c.mode === 0) {const l = G.lanes[c.lane];pointAt(l.pts, l.c, c.u, q);} else turnPoint(turnOf(G, c.lane, c.next), c.u, q);
      c.x = q.x + c.bx;c.s = q.s + c.bs;c.hx = q.hx;c.hs = q.hs;
    }
    // The car's way ahead as points every 2.5 m from its nose: [x, s, hx, hs, d] (d from the car's middle), and the stops on it.
    ahead(c, look, pts) {
      const G = this.G, q = this.tmp;let n = 0, d = 0;
      const pieces = [];
      if (c.mode === 0) {const l = G.lanes[c.lane];pieces.push([0, c.lane, c.u, l.L - l.r1]);if (c.next >= 0) {const T = turnOf(G, c.lane, c.next);pieces.push([1, T, 0, T.L]);const m = G.lanes[c.next];pieces.push([0, c.next, m.r0, m.L - m.r1]);}}
      else {const T = turnOf(G, c.lane, c.next), m = G.lanes[c.next];pieces.push([1, T, c.u, T.L]);pieces.push([0, c.next, m.r0, m.L - m.r1]);}
      let want = CAR.hl;
      for (const [kind, ref, u0, u1] of pieces) {
        const len = Math.max(0, u1 - u0);
        while (want <= d + len && want <= look) {
          const u = u0 + (want - d);if (kind === 0) {const l = G.lanes[ref];pointAt(l.pts, l.c, u, q);} else turnPoint(ref, u, q);
          pts[n * 5] = q.x;pts[n * 5 + 1] = q.s;pts[n * 5 + 2] = q.hx;pts[n * 5 + 3] = q.hs;pts[n * 5 + 4] = want;n++;want += 2.5;
        }
        d += len;if (d > look) break;
      }
      return n;
    }
    spawnCar(env, initial) {
      const G = this.G;if (!G) return null;
      // (out of sight from 45 m; where you look only from 150 m, so you do not see them appear)
      const near = this.nearEdges || [];if (!near.length) return null;
      for (let tries = 0; tries < 6; tries++) {
        const e = G.edges[near[Math.floor(this.rand() * near.length)]], li = e.lanes[this.rand() < .5 ? 0 : 1], l = G.lanes[li];
        if (!l.chk || !l.ok) continue;
        const span = l.L - l.r1 - l.r0;if (span < 4) continue;
        if (this.chooseNext(l) < 0) continue;// (not on a lane that leads nowhere)
        const u = l.r0 + this.rand() * span, q = pointAt(l.pts, l.c, u, {}), d = Math.hypot(q.x - env.px, q.s - env.ps);
        if (d < (initial ? 20 : 45) || d > RING.car) continue;
        if (!initial && d < 150 && env.visible(q.x, q.s)) continue;
        if (this.cars.some(o => Math.hypot(o.x - q.x, o.s - q.s) < 14)) continue;
        if (env.obstacles.some(o => Math.hypot(o.x - q.x, o.s - q.s) < o.r + 6)) continue;
        const van = this.rand() < .16, col = van ? [0xe6e8e6, 0xe6e8e6, 0xaab0b6, 0x585d63, 0x1f3f6e][Math.floor(this.rand() * 5)] : this.pick(PALETTE, PAL_W);
        return this.place(li, u, Math.min(l.v, 8) * (.6 + .3 * this.rand()), {type: van ? 'van' : 'car', col, vf: .88 + .2 * this.rand()});
      }
      return null;
    }
    // A car on lane li at u (metres along it), going v m/s.
    place(li, u, v = 0, {type = 'car', col = 0x8a8f96, vf = 1, next} = {}) {
      const l = this.G.lanes[li], q = pointAt(l.pts, l.c, u, {});
      const c = {id: this.nextId++, lane: li, u, mode: 0, next: -1, v, vf, type, col,
        x: q.x, s: q.s, hx: q.hx, hs: q.hs, y: 0, bx: 0, bs: 0, hold: -1, blockedBy: 0, brake: false, stuck: 0, horn: 0, wait: 0, acc: 0, why: ''};
      c.next = next !== undefined ? next : this.chooseNext(l);this.cars.push(c);this.stats.spawned++;return c;
    }
    // ---- one step of the cars
    stepCars(dt, env) {
      const G = this.G, t = env.t, pts = this.pts || (this.pts = new Float64Array(5 * 24));
      // obstacles: what env gives (you, your car, other players, trams and buses, other vehicles) and every car (two circles)
      const obs = env.obstacles.slice();
      for (const c of this.cars) for (const k of [-1.25, 1.25]) obs.push({x: c.x + c.hx * k, s: c.s + c.hs * k, y: c.y, r: .95, vx: c.hx * c.v, vs: c.hs * c.v, kind: 'car', car: c});
      for (const w of this.walkers) if (w.mode === 1 || Math.abs(w.lat) > 1.4) obs.push({x: w.x, s: w.s, y: w.y, r: .45, vx: 0, vs: 0, kind: 'walker'});
      for (const c of this.cars) {
        const l = G.lanes[c.lane], cur = c.mode === 0 ? l : G.lanes[c.next], v0 = Math.max(1, (c.mode === 1 ? Math.min(cur.v, turnOf(G, c.lane, c.next).vmax) : cur.v) * c.vf);
        let acc = IDM.a * (1 - Math.pow(c.v / v0, 4)), why = '', stopObs = null;
        const look = Math.min(46, 10 + c.v * 3), n = this.ahead(c, look, pts), sq = Math.sqrt(IDM.a * IDM.b);
        const gapAcc = (gap, vl, s0) => {const ss = s0 + Math.max(0, c.v * IDM.T + c.v * (c.v - vl) / (2 * sq));return IDM.a * (1 - Math.pow(c.v / v0, 4) - Math.pow(ss / Math.max(.1, gap), 2));};
        // (a) things on the way ahead
        let best = Infinity, bestV = 0, bestO = null;
        for (const o of obs) {
          if (o.car === c) continue;const dx0 = o.x - c.x, ds0 = o.s - c.s;if (dx0 * dx0 + ds0 * ds0 > (look + 4) * (look + 4)) continue;
          if (o.y !== undefined && c.y && Math.abs(o.y - c.y) > 2.6) continue;
          const R = CAR.hw + o.r + .05;
          for (let i = 0; i < n; i++) {
            const dx = o.x - pts[i * 5], ds = o.s - pts[i * 5 + 1];if (dx * dx + ds * ds > R * R) continue;
            if (o.car) {
              // two cars that each have the other on their way (a crossing) and have both stood still for a while: the one with
              // the lower number goes on (squeezing past; seldom: the crossings take one car at a time)
              const oc = o.car, head = c.hx * oc.hx + c.hs * oc.hs;
              if (head < .5 && oc.blockedBy === c.id && c.id < oc.id && c.stuck > 2.5 && oc.v < .3) break;
              // the car behind me on my lane is never ahead (its circle can touch my path's first point in a bend)
              if (dx0 * c.hx + ds0 * c.hs < 0) break;
            }
            const gap = pts[i * 5 + 4] + dx * pts[i * 5 + 2] + ds * pts[i * 5 + 3] - CAR.hl - o.r;
            if (gap < best) {best = gap;bestV = Math.max(0, o.vx * pts[i * 5 + 2] + o.vs * pts[i * 5 + 3]);bestO = o;}
            break;
          }
        }
        c.blockedBy = bestO && bestO.car && best < 8 ? bestO.car.id : 0;
        if (bestO) {const a = gapAcc(best, bestV, IDM.s0);if (a < acc) {acc = a;why = bestO.kind;stopObs = bestO;}}
        // (b) the crossing at the end of my lane: a red light, or give way
        if (c.mode === 0) {
          // (dist: from my nose to the stop line, where the lane ends before the crossing)
          const N = G.nodes[l.to], dist = l.L - l.r1 - c.u - CAR.hl;
          let stop = false, sw = '';// (sw: why it stops there; it is why the car brakes only when it is the nearest reason)
          if (N.signal) {const st = signalState(G, N, l.id, t);if (st === 2 || (st === 1 && dist > c.v * c.v / 7 + 1.5)) {stop = true;sw = st === 2 ? 'red' : 'amber';}}
          else if (N.deg >= 3 && dist < Math.max(9, c.v * c.v / 5 + 5)) {
            // Give way: the biggest street goes straight on; the others wait for a gap and take the crossing one at a time.
            const straight = c.next >= 0 && turnOf(G, c.lane, c.next).vmax > 9;
            const major = l.rank >= N.rank && straight && G.lanes[c.next].rank >= l.rank;
            if (!major) {
              const held = N.holder > 0 && N.holder !== c.id && this.cars.some(o => o.id === N.holder) && t - N.holdT < 25;
              let yieldTo = false;
              if (!held) for (const o of this.cars) {
                if (o === c || o.mode !== 0) continue;const ol = G.lanes[o.lane];if (ol.to !== N.id || ol === l) continue;
                const oStraight = o.next >= 0 && turnOf(G, o.lane, o.next).vmax > 9;
                if (!(ol.rank > l.rank || (ol.rank === l.rank && oStraight && !straight))) continue;
                const od = ol.L - ol.r1 - o.u - CAR.hl;if (od < 28 && (o.v > .8 || od < 4)) {yieldTo = true;break;}
              }
              if (held || yieldTo) {stop = true;sw = 'give way';}
              else if (N.holder !== c.id) {N.holder = c.id;N.holdT = t;c.hold = N.id;}
            }
          }
          if (c.next < 0) {stop = true;sw = 'end';}
          // one car at a time into the same lane (two turning into it from either side would meet)
          if (!stop && c.next >= 0 && dist < 4 && this.cars.some(o => o !== c && o.mode === 1 && o.next === c.next && o.lane !== c.lane)) {stop = true;sw = 'merge';}
          if (stop) {const a = gapAcc(Math.max(.05, dist), 0, .4);if (a < acc) {acc = a;why = sw;stopObs = null;}}
          // a sharp turn ahead: slow down for it
          if (!stop && c.next >= 0) {const T = turnOf(G, c.lane, c.next), vt = T.vmax * c.vf;if (c.v > vt && dist > 0) acc = Math.min(acc, -(c.v * c.v - vt * vt) / (2 * Math.max(.5, dist)));}
          // the light at the end of the next lane, when it is close
          if (!stop && c.next >= 0) {
            const m = G.lanes[c.next], M = G.nodes[m.to], d2 = dist + turnOf(G, c.lane, c.next).L + (m.L - m.r1 - m.r0);// (nose to that stop line)
            if (M.signal && d2 < look && signalState(G, M, m.id, t) === 2) {const a = gapAcc(d2, 0, .4);if (a < acc) {acc = a;why = 'red';}}
          }
        }
        acc = Math.max(-9, Math.min(IDM.a, acc));
        c.brake = acc < -.6 || (c.v < .3 && why !== '');c.acc = acc;c.why = why;
        c.v = Math.max(0, c.v + acc * dt);if (best < .15 && c.v > 0) c.v = 0;
        // honk at you (once in a while) when you stand in the way
        if (stopObs && (stopObs.kind === 'player' || stopObs.kind === 'playerCar') && c.v < .2) {c.wait += dt;if (c.wait > 3 && c.horn <= 0) {c.horn = 7 + this.rand() * 5;this.stats.horn++;if (env.horn) env.horn(c);}}
        else c.wait = Math.max(0, c.wait - dt);
        c.horn -= dt;
        c.stuck = c.v < .1 ? c.stuck + dt : 0;
        // the bump (another car pushed it) eases back
        if (c.bx || c.bs) {const k = Math.max(0, 1 - dt * .8);c.bx *= k;c.bs *= k;if (Math.abs(c.bx) + Math.abs(c.bs) < .01) c.bx = c.bs = 0;}
      }
      // move
      for (const c of this.cars) {
        let step = c.v * dt;
        for (let guard = 0; guard < 4 && step > 0; guard++) {
          if (c.mode === 0) {
            const l = G.lanes[c.lane], end = l.L - l.r1;
            if (c.u + step < end || c.next < 0) {c.u = Math.min(end, c.u + step);step = 0;break;}
            step -= end - c.u;c.mode = 1;c.u = 0;
          } else {
            const T = turnOf(G, c.lane, c.next);
            if (c.u + step < T.L) {c.u += step;step = 0;break;}
            step -= T.L - c.u;const from = c.lane;c.lane = c.next;c.mode = 0;const m = G.lanes[c.lane];c.u = m.r0;
            c.next = this.chooseNext(m);void from;
          }
        }
        // the crossing is free again once I am well into the next lane
        if (c.hold >= 0) {const N = G.nodes[c.hold], l = G.lanes[c.lane];if (!N || (c.mode === 0 && l.from === c.hold && c.u > l.r0 + 3) || (c.mode === 0 && l.to !== c.hold && l.from !== c.hold)) {if (N && N.holder === c.id) N.holder = -1;c.hold = -1;}}
        this.pose(c);
      }
    }
    // ---- walkers
    walkPoint(w, out) {
      const G = this.G, q = this.tmp;
      if (w.mode === 0) {
        const P = G.walks[w.walk];pointAt(P.pts, P.c, w.u, q);
        let sh = 0;if (P.shift) {const i = Math.max(0, Math.min(P.shift.length - 1, Math.round(w.u / SAMPLE))), k = P.shift[i];sh = k >= 0 ? WALK_SHIFT[k] : 0;}
        const nx = -q.hs * P.side, ns = q.hx * P.side;// outwards
        w.shiftNow += (sh - w.shiftNow) * Math.min(1, .08 * (1 + w.v));
        // (w.lat: to the walker's own right; keeping right, they pass the ones coming the other way)
        out.x = q.x + nx * w.shiftNow - q.hs * w.lat * w.dir;out.s = q.s + ns * w.shiftNow + q.hx * w.lat * w.dir;out.hx = q.hx * w.dir;out.hs = q.hs * w.dir;
      } else {
        const L = w.link, t = Math.max(0, Math.min(1, w.u / L.L));out.x = L.x0 + (L.x1 - L.x0) * t;out.s = L.s0 + (L.s1 - L.s0) * t;out.hx = (L.x1 - L.x0) / L.L;out.hs = (L.s1 - L.s0) / L.L;
        out.x += -out.hs * w.lat;out.s += out.hx * w.lat;
      }
      return out;
    }
    inClosed(x, s) {for (const o of this.closed || []) if (Math.hypot(o.x - x, o.s - s) < o.r) return true;return false;}
    blockedAt(P, u) {if (!P.shift) return false;const i = Math.max(0, Math.min(P.shift.length - 1, Math.round(u / SAMPLE)));return P.shift[i] < 0;}
    spawnWalker(env, initial) {
      const G = this.G, near = this.nearEdges || [];if (!near.length) return null;
      for (let tries = 0; tries < 6; tries++) {
        const e = G.edges[near[Math.floor(this.rand() * near.length)]], P = G.walks[e.walks[this.rand() < .5 ? 0 : 1]];
        if (!P.chk || P.out || P.b - P.a < 4) continue;
        const u = P.a + this.rand() * (P.b - P.a);if (this.blockedAt(P, u)) continue;
        const q = pointAt(P.pts, P.c, u, {}), d = Math.hypot(q.x - env.px, q.s - env.ps);
        if (d < (initial ? 8 : 25) || d > RING.walker) continue;
        if (!initial && d < 75 && env.visible(q.x, q.s)) continue;
        if (this.walkers.some(o => Math.hypot(o.x - q.x, o.s - q.s) < 3)) continue;
        if (this.inClosed(q.x, q.s)) continue;
        const r = this.rand;
        const w = {id: this.nextId++, walk: P.id, u, dir: r() < .5 ? 1 : -1, mode: 0, link: null, v: 0, vWant: 1.15 + .4 * r(), lat: 0, latWant: 0, shiftNow: 0, phase: r() * 6.28, wait: 0,
          x: q.x, s: q.s, hx: q.hx, hs: q.hs, y: 0, jacket: JACKETS[Math.floor(r() * JACKETS.length)], skin: r() < .75 ? r() * .35 : .4 + r() * .6, hair: r(), legs: r(), size: .93 + .13 * r()};
        w.latWant = .45;this.walkers.push(w);this.stats.walkersSpawned++;return w;
      }
      return null;
    }
    // At the end of a pavement: turn the corner, cross the street (at a light, on its green), or turn round.
    walkerArrive(w, env) {
      const G = this.G, P = G.walks[w.walk], e = G.edges[P.e], N = G.nodes[w.dir > 0 ? e.b : e.a], q = pointAt(P.pts, P.c, w.u, {});
      if (N.deg <= 1) {w.dir = -w.dir;return;}
      // the other pavements' ends at this node
      const ends = [];
      for (const ei of new Set(N.ends)) {
        const f = G.edges[ei];
        for (const wi of f.walks) {
          if (wi === P.id) continue;const Q = G.walks[wi];if (!Q.chk || Q.out) continue;
          const at = [];if (f.a === N.id) at.push([Q.a, 1]);if (f.b === N.id) at.push([Q.b, -1]);
          for (const [u, dir] of at) {
            if (this.blockedAt(Q, u)) continue;
            const p = pointAt(Q.pts, Q.c, u, {});ends.push({wi, u, dir, x: p.x, s: p.s, own: Q.e === P.e, d: Math.hypot(p.x - q.x, p.s - q.s)});
          }
        }
      }
      if (!ends.length) {w.dir = -w.dir;return;}
      const own = ends.find(o => o.own), others = ends.filter(o => !o.own).sort((a, b) => a.d - b.d);
      let to = others[0], cross = false;
      if (N.deg >= 3 && own && (this.rand() < .45 || !to)) {to = own;cross = true;}
      if (!to) {w.dir = -w.dir;return;}
      if (!cross && to.d > 14) {w.dir = -w.dir;return;}// (no corner close by: the street goes on over a crossing)
      const L = Math.hypot(to.x - q.x, to.s - q.s) || .1;
      w.mode = 1;w.u = 0;w.wait = cross ? 1 : 0;
      w.link = {x0: q.x, s0: q.s, x1: to.x, s1: to.s, L, to, cross, node: N.id, edge: P.e};
    }
    canCross(w, env) {
      const G = this.G, L = w.link, N = G.nodes[L.node], e = G.edges[L.edge];
      if (N.signal) {
        // across this street: when its lanes into the crossing are red, while the other way has green for long enough
        const into = e.lanes.map(id => G.lanes[id]).find(l => l.to === N.id);if (!into) return true;
        const g = N.signal.group.get(into.id) || 0;return greenLeft(N, 1 - g, env.t) > L.L / 1.2 + 2;
      }
      const mx = (L.x0 + L.x1) / 2, ms = (L.s0 + L.s1) / 2;
      return !this.cars.some(c => c.v > .5 && Math.hypot(c.x - mx, c.s - ms) < 9 + c.v * 2.2);
    }
    stepWalkers(dt, env) {
      const G = this.G, q = this.tmp;
      for (const w of this.walkers) {
        // you (on foot or in a car) in the way: step aside, slow down, wait
        let slow = 1, aside = 0;
        const fx = w.hx, fs = w.hs, dx = env.px - w.x, ds = env.ps - w.s, along = dx * fx + ds * fs, side = -dx * fs + ds * fx;
        if (env.pyOk && along > -.5 && along < 3.2 && Math.abs(side) < 1.1) {slow = along < .9 ? 0 : .5;aside = side > 0 ? -1 : 1;}
        if (env.car && Math.hypot(dx, ds) < 7 && env.carSpeed > 2.5) {aside = side > 0 ? -2 : 2;slow = .3;}
        w.latWant = .45 + aside * 1.1;
        w.lat += Math.max(-1.6 * dt, Math.min(1.6 * dt, w.latWant - w.lat));
        if (w.mode === 1 && w.wait > 0) {
          if (this.canCross(w, env) || w.wait > 40) w.wait = 0;else {w.wait += dt;w.v = Math.max(0, w.v - 3 * dt);}
        }
        const want = (w.mode === 1 && w.wait > 0) ? 0 : w.vWant * slow;
        w.v += Math.max(-3 * dt, Math.min(1.5 * dt, want - w.v));
        const step = w.v * dt;
        if (w.mode === 0) {
          const P = G.walks[w.walk], nu = w.u + step * w.dir;
          if (this.blockedAt(P, nu + w.dir * 1.2)) {w.dir = -w.dir;}
          else if (nu > P.b || nu < P.a) {w.u = Math.max(P.a, Math.min(P.b, nu));this.walkerArrive(w, env);}
          else w.u = nu;
        } else {
          w.u += step;
          if (w.u >= w.link.L) {const to = w.link.to;w.mode = 0;w.walk = to.wi;w.u = to.u;w.dir = to.dir;w.link = null;}
        }
        w.phase += step / .7 * Math.PI;
        this.walkPoint(w, q);
        // a closed street ahead (the parade): turn round on the pavement
        if (w.mode === 0 && this.closed.length && this.inClosed(q.x + q.hx * 1.5, q.s + q.hs * 1.5)) {w.dir = -w.dir;w.u -= step * -w.dir;this.walkPoint(w, q);}
        w.x = q.x;w.s = q.s;w.hx = q.hx;w.hs = q.hs;
      }
    }
    // ---- one frame
    step(dt, env) {
      const G = this.G;this.env = env;this.t = env.t;if (!G) return;dt = Math.min(dt, .1);
      this.closed = env.obstacles.filter(o => o.kind === 'closed');// (streets closed for a while: no walkers there either)
      if (!this.nearT || (this.nearT -= dt) <= 0) {this.nearT = 1;this.nearEdges = G.near(env.px, env.ps, RING.car);}
      // cars: away, stuck out of sight, too many, a race on
      const wantCars = env.quiet ? 0 : env.cars;
      this.cars = this.cars.filter(c => {
        const d = Math.hypot(c.x - env.px, c.s - env.ps), vis = env.visible(c.x, c.s);
        const gone = d > RING.car + 20 || env.quiet || (c.stuck > 40 && (!vis || d > 120)) || (c.stuck > 90) || (this.cars.length > wantCars && !vis && d > 60) || (c.next < 0 && c.stuck > 4 && (!vis || d > 90));
        if (gone) {this.stats.gone++;if (c.hold >= 0 && G.nodes[c.hold] && G.nodes[c.hold].holder === c.id) G.nodes[c.hold].holder = -1;if (c.stuck > 40) this.stats.stuck++;}
        return !gone;
      });
      const initial = this.fresh > 0;this.fresh -= dt;
      for (let k = 0; k < (initial ? 40 : 2) && this.cars.length < wantCars; k++) this.spawnCar(env, initial);
      this.walkers = this.walkers.filter(w => {
        const d = Math.hypot(w.x - env.px, w.s - env.ps);return !(d > RING.walker + 20 || (this.walkers.length > env.walkers && !env.visible(w.x, w.s) && d > 30));
      });
      for (let k = 0; k < (initial ? 60 : 2) && this.walkers.length < env.walkers; k++) this.spawnWalker(env, initial);
      this.stepCars(dt, env);this.stepWalkers(dt, env);
    }
  }
  return {KEY, AMOUNTS, readAmount, CLASS, laneOffset, targets, dedupe, build, signalState, greenLeft, turnOf, turnPoint, pointAt, offsetLine, Sim, rng, CYCLE, GREEN, AMBER, ALLRED, CAR, JACKETS, RING};
});

/* The harbour and the fjord (issue #252): pure parts, Node-tested in tests/harbour.test.cjs. The browser part is game-harbour.js.
 * Local frame: metres east (x) and south (s) of Haarklous plass 17A; a heading h is a bearing (0 north = -s, clockwise),
 * so forward is (sin h, -cos h).
 *   Harbour.island(raw) -> {key, name, x0, s0, x1, s1, step, nx, ns, h (Float32Array, m a.s.l.), paths, areas, buildings, ruin, quay}
 *   Harbour.heightOn(I, x, s) -> m a.s.l. (bilinear, clamped)          Harbour.inRing(x, s, ring) (ring [[x, s]] or flat)
 *   Harbour.seaMask({islands, W, WT, districts, far, FarLand}) -> {sea(x, s), why(x, s)}: true where a boat floats
 *   Harbour.JETTIES, Harbour.TAXI (the boat taxi's routes), Harbour.FERRY (line B1), Harbour.trip(route, speed), Harbour.along(trip, d)
 *   Harbour.ferryAt(ms) -> where the B1 ferry is on its timetable
 *   Harbour.sauna (heat model), Harbour.paddleStep (kayak), Harbour.rowStroke / rowStep (rowing),
 *   Harbour.sailStep (the sailing dinghy and its wind), Harbour.course (race gates), Harbour.nextStart(ms)
 *   Harbour.readSave / merge / record (best times), Harbour.STORE
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Harbour = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clamp01 = v => clamp(v, 0, 1);
  const wrap = a => {while (a > Math.PI) a -= 2 * Math.PI;while (a < -Math.PI) a += 2 * Math.PI;return a;};
  const bytes = b64 => {
    if (typeof atob === 'function') {const bin = atob(b64), out = new Uint8Array(bin.length);for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);return out;}
    return new Uint8Array(Buffer.from(b64, 'base64'));
  };
  const int16 = b64 => {if (!b64) return new Int16Array(0);const b = bytes(b64);return new Int16Array(b.buffer, b.byteOffset, b.length >> 1);};
  const inFlat = (x, s, f) => {let r = false;for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {if ((f[i + 1] > s) !== (f[j + 1] > s) && x < (f[j] - f[i]) * (s - f[i + 1]) / (f[j + 1] - f[i + 1]) + f[i]) r = !r;}return r;};
  const inRing = (x, s, ring) => {if (typeof ring[0] === 'number') return inFlat(x, s, ring);let r = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const a = ring[i], b = ring[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) r = !r;}return r;};

  // ---------- The islands (harbour-data.js) ----------
  function island(raw) {
    const {nx, ns, step} = raw, h = new Float32Array(nx * ns), code = bytes(raw.h);
    let k = 0;
    for (let j = 0; j < ns; j++) {
      let v = 0;
      for (let i = 0; i < nx; i++) {
        const b = code[k] > 127 ? code[k] - 256 : code[k];
        if (b === -128) {v = (code[k + 1] | code[k + 2] << 8) << 16 >> 16;k += 3;} else {v += b;k++;}
        h[j * nx + i] = v / 10;
      }
    }
    // single cells far above all four neighbours are noise in the terrain model (out in the sea east of Gressholmen): flatten them
    for (let pass = 0; pass < 2; pass++) for (let j = 1; j < ns - 1; j++) for (let i = 1; i < nx - 1; i++) {const q = j * nx + i, m = Math.max(h[q - 1], h[q + 1], h[q - nx], h[q + nx]);if (h[q] - m > 2.5) h[q] = m;}
    // and specks of 'land' with sea nearly all round them (5 × 5 cells): sea
    {const sea0 = [];for (let j = 2; j < ns - 2; j++) for (let i = 2; i < nx - 2; i++) {const q = j * nx + i;if (h[q] < .5) continue;let n = 0;for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (h[q + b * nx + a] < 0) n++;if (n >= 17) sea0.push(q);}for (const q of sea0) h[q] = -1;}
    const P = (a, i) => [raw.x0 + a[i] / 2, raw.s0 + a[i + 1] / 2];
    const paths = [], areas = [], buildings = [];
    {const a = int16(raw.paths);for (let i = 0; i < a.length;) {const n = a[i], wide = a[i + 1];i += 2;const p = [];for (let c = 0; c < n; c++, i += 2) p.push(P(a, i));paths.push({wide: !!wide, p});}}
    {const a = int16(raw.areas);for (let i = 0; i < a.length;) {const kind = a[i], n = a[i + 1];i += 2;const ring = [];for (let c = 0; c < n; c++, i += 2) ring.push(P(a, i));areas.push({k: KINDS[kind], ring});}}
    {const a = int16(raw.buildings);for (let i = 0; i < a.length;) {const n = a[i], hh = a[i + 1] / 10;i += 2;const ring = [];for (let c = 0; c < n; c++, i += 2) ring.push(P(a, i));buildings.push({h: hh, ring});}}
    let ruin = null;if (raw.ruin) {const a = int16(raw.ruin);ruin = [];for (let i = 0; i < a.length; i += 2) ruin.push(P(a, i));}
    return {key: raw.key, name: raw.name, x0: raw.x0, s0: raw.s0, x1: raw.x0 + (nx - 1) * step, s1: raw.s0 + (ns - 1) * step, step, nx, ns, h, paths, areas, buildings, ruin, quay: raw.quay || null};
  }
  const KINDS = ['beach', 'wood', 'scrub', 'rock', 'grass', 'meadow'];
  const covers = (I, x, s) => x >= I.x0 && x <= I.x1 && s >= I.s0 && s <= I.s1;
  function heightOn(I, x, s) {
    const fi = Math.min(I.nx - 1.001, Math.max(0, (x - I.x0) / I.step)), fj = Math.min(I.ns - 1.001, Math.max(0, (s - I.s0) / I.step)), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, n = I.nx, h = I.h;
    return h[j * n + i] * (1 - u) * (1 - v) + h[j * n + i + 1] * u * (1 - v) + h[(j + 1) * n + i] * (1 - u) * v + h[(j + 1) * n + i + 1] * u * v;
  }
  const areaAt = (I, x, s, kind) => I.areas.some(a => a.k === kind && inRing(x, s, a.ring));

  // ---------- Where a boat floats ----------
  // The map's own sea (the west's tiles, the district patches), the islands' heights, and beyond them the far land's 150 m grid.
  function seaMask({islands = [], W = null, WT = null, districts = [], far = null, FarLand = null}) {
    const ix = W && WT ? WT.index(W) : null, LAND = .15;
    function raw(x, s) {
      for (const I of islands) if (covers(I, x, s)) return [heightOn(I, x, s) < LAND ? 'island-sea' : 'island', I];
      if (ix) {const t = ix.at(x, s);if (t >= 0) {const tile = W.tiles[t];return [(tile.sea || []).some(f => inFlat(x, s, f)) ? 'tile-sea' : 'tile', tile];}}
      for (const d of districts) if (x >= d.x0 && x <= d.x1 && s >= d.s0 && s <= d.s1) return [(d.sea || []).some(f => inFlat(x, s, f)) ? 'patch-sea' : 'patch', d];
      if (far && FarLand && FarLand.covers(far, x, s)) return [FarLand.height(far, x, s) < 1 ? 'far-sea' : 'far', null];
      return ['none', null];
    }
    // The tiles' and patches' sea polygons stop a little short of their box: on a seam between two boxes, land with sea on both
    // sides of the seam (4 m in and 4 m out) is sea.
    const SEAM = 3, isSea = w => /sea$/.test(w);
    function why(x, s) {
      const [w, B] = raw(x, s);
      if (isSea(w) || !B || (w !== 'tile' && w !== 'patch')) return w;
      const x1 = B.x1 ?? B.x0, s1 = B.s1 ?? B.s0, d = [[x - B.x0, -1, 0], [x1 - x, 1, 0], [s - B.s0, 0, -1], [s1 - s, 0, 1]];
      for (const [dist, ex, es] of d) if (dist < SEAM && isSea(raw(x + ex * (dist + 4), s + es * (dist + 4))[0]) && isSea(raw(x - ex * (4 - dist), s - es * (4 - dist))[0])) return 'seam-sea';
      if (d.some(q => q[0] < SEAM) && [[-5, -5], [5, -5], [-5, 5], [5, 5]].every(([a, b]) => isSea(raw(x + a, s + b)[0]))) return 'seam-sea';// a corner of four boxes
      return w;
    }
    return {why, sea: (x, s) => isSea(why(x, s))};
  }

  // ---------- Jetties, the boat taxi and the B1 ferry ----------
  // The real quays (OpenStreetMap ferry terminals and quays; harbour-data.js places): [x, s] where a boat lies (in the water),
  // `land` the spot on the quay where you call it and wait, `h` the boat's heading when it lies there.
  const JETTIES = [
    {id: 'aker', name: 'Aker Brygge', boat: [-2600, 2866], land: [-2607, 2867]},
    {id: 'radhus', name: 'Rådhusbrygge 4', boat: [-2486, 2864], land: [-2493, 2864]},
    {id: 'tjuv', name: 'Tjuvholmen', boat: [-2966, 3214], land: [-2972, 3210]},
    {id: 'opera', name: 'The Opera (Langkaia)', boat: [-1591, 3228], land: [-1598, 3224]},
    {id: 'vipp', name: 'Vippetangen', boat: [-2007, 3853], land: [-2000, 3854]},
    {id: 'hoved', name: 'Hovedøya', boat: [-2568, 4161], land: [-2545, 4169]},
    {id: 'gress', name: 'Gressholmen', boat: [-2907, 5781], land: [-2913, 5785]}
  ];
  // the boat lies alongside the pier (at right angles to the way out from the land), its heading in radians
  for (const J of JETTIES) {const out = Math.atan2(J.boat[0] - J.land[0], -(J.boat[1] - J.land[1]));J.out = out;J.h = out + Math.PI / 2;}

  // Water waypoints (a small graph through the open water of the inner harbour; every leg is in the sea: tests/harbour.test.cjs).
  // A trip is jetty -> its lane point -> the shortest way through the graph -> the other jetty's lane point -> that jetty.
  const NODES = {
    aker: [-2640, 2960], radhus: [-2512, 2952], tjuv: [-2957, 3219], pip: [-2560, 3420], mid: [-2480, 3700], tip: [-2150, 3950], vipp: [-2060, 3880],
    mouth: [-1650, 3930], bjv: [-1530, 3600], opera: [-1560, 3330], hoved: [-2560, 4080], hw: [-3150, 4300], lind: [-3110, 4800], bleik: [-2900, 5250], sund: [-2750, 5550], gress: [-2800, 5700]
  };
  const EDGES = [['aker', 'pip'], ['radhus', 'pip'], ['tjuv', 'pip'], ['pip', 'mid'], ['mid', 'tip'], ['tip', 'vipp'], ['tip', 'mouth'], ['mouth', 'bjv'], ['bjv', 'opera'],
    ['tip', 'hoved'], ['mid', 'hoved'], ['hoved', 'hw'], ['hw', 'lind'], ['lind', 'bleik'], ['bleik', 'sund'], ['sund', 'gress']];
  const LANES = Object.fromEntries(Object.entries(NODES).map(([k, p]) => [k, [p]]));
  const HUB = ['pip', 'mid', 'tip', 'mouth', 'bjv', 'hw', 'lind', 'bleik', 'sund'].map(k => NODES[k]);
  function path(a, b) {
    const dist = {[a]: 0}, prev = {}, todo = new Set(Object.keys(NODES)), len = (p, q) => Math.hypot(NODES[p][0] - NODES[q][0], NODES[p][1] - NODES[q][1]);
    while (todo.size) {
      let u = null;for (const k of todo) if (dist[k] !== undefined && (u === null || dist[k] < dist[u])) u = k;if (u === null) break;todo.delete(u);if (u === b) break;
      for (const [p, q] of EDGES) {const v = p === u ? q : q === u ? p : null;if (v && todo.has(v)) {const d = dist[u] + len(u, v);if (dist[v] === undefined || d < dist[v]) {dist[v] = d;prev[v] = u;}}}
    }
    const out = [b];while (out[0] !== a && prev[out[0]]) out.unshift(prev[out[0]]);return out[0] === a ? out : null;
  }
  function route(fromId, toId) {
    const A = JETTIES.find(j => j.id === fromId), B = JETTIES.find(j => j.id === toId);if (!A || !B || A === B) return null;
    const ks = path(A.id, B.id);if (!ks) return null;
    return {from: A, to: B, pts: tidy([A.boat, ...ks.map(k => NODES[k]), B.boat])};
  }
  // (a waypoint that would make the boat go back on itself is dropped)
  function tidy(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {const p = pts[i];if (Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 5) out.push(p);}
    return out;
  }
  // A path for a boat: arc lengths, and positions / headings along it with rounded corners.
  function trip(pts) {
    const seg = [];let L = 0;for (let i = 0; i + 1 < pts.length; i++) {const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);seg.push(d);L += d;}
    return {pts, seg, L};
  }
  function along(T, d) {
    d = clamp(d, 0, T.L);let i = 0;for (; i < T.seg.length - 1 && d > T.seg[i]; i++) d -= T.seg[i];
    const a = T.pts[i], b = T.pts[i + 1], f = T.seg[i] ? clamp(d / T.seg[i], 0, 1) : 0;
    let h = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
    // round the corner: within 18 m of a waypoint blend toward the next leg's heading
    const R = 18, left = T.seg[i] * (1 - f);
    if (i + 2 < T.pts.length && left < R) {const c = T.pts[i + 2], h2 = Math.atan2(c[0] - b[0], -(c[1] - b[1]));h += wrap(h2 - h) * (1 - left / R) * .5;}
    if (i > 0 && T.seg[i] * f < R) {const z = T.pts[i - 1], h0 = Math.atan2(a[0] - z[0], -(a[1] - z[1]));h += wrap(h0 - h) * (1 - T.seg[i] * f / R) * .5;}
    return {x: a[0] + (b[0] - a[0]) * f, s: a[1] + (b[1] - a[1]) * f, h};
  }
  // Speed along a trip: away from the quay slowly, cruise, slow down to the next one.
  function tripTime(T, v = 9, a = 1.2) {const ramp = v * v / (2 * a), cruise = Math.max(0, T.L - 2 * ramp);return 2 * v / a + cruise / v;}
  function tripAt(T, t, v = 9, a = 1.2) {
    const ramp = v * v / (2 * a), tr = v / a;
    if (T.L < 2 * ramp) {const vv = Math.sqrt(a * T.L), tt = vv / a;if (t < tt) return .5 * a * t * t;const r = t - tt;return Math.min(T.L, T.L / 2 + vv * r - .5 * a * r * r);}
    if (t <= 0) return 0;if (t < tr) return .5 * a * t * t;
    const cruise = T.L - 2 * ramp, tc = cruise / v;if (t < tr + tc) return ramp + v * (t - tr);
    const r = Math.min(tr, t - tr - tc);return ramp + cruise + v * r - .5 * a * r * r;
  }
  // Line B1 (Ruter): Aker brygge (Rådhusbrygge 4) – Hovedøya – Gressholmen and back, on a 30 minute cycle, the same for everyone.
  const FERRY = {period: 1800, dwell: 60, speed: 6, stops: ['radhus', 'hoved', 'gress'],
    // where the 24 m ferry lies: alongside the quay, all of its hull in the sea, clear of the taxi's pier; its right side to the quay
    // (found against the map's sea, see tests/harbour.test.cjs): [x, s, heading]
    berth: {radhus: [-2500.5, 2898.5, 3.491], hoved: [-2509, 4160, 1.571], gress: [-2916, 5822.5, 1.134]}};
  const berthOf = id => {const b = FERRY.berth[id];if (b) return {x: b[0], s: b[1], h: b[2]};const J = JETTIES.find(j => j.id === id);return {x: J.boat[0], s: J.boat[1], h: J.h};};
  function ferryLegs() {
    if (ferryLegs.c) return ferryLegs.c;
    const legs = [];let t = 0;const order = [...FERRY.stops, ...FERRY.stops.slice(1, -1).reverse(), FERRY.stops[0]];
    for (let i = 0; i + 1 < order.length; i++) {
      const R = route(order[i], order[i + 1]), a = berthOf(order[i]), b = berthOf(order[i + 1]), T = trip([[a.x, a.s], ...R.pts.slice(1, -1), [b.x, b.s]]), dur = tripTime(T, FERRY.speed, .5);
      legs.push({at: order[i], t0: t, t1: t + FERRY.dwell, kind: 'dock'});t += FERRY.dwell;
      legs.push({from: order[i], to: order[i + 1], T, t0: t, t1: t + dur, kind: 'sail'});t += dur;
    }
    ferryLegs.c = {legs, total: t};return ferryLegs.c;
  }
  function ferryAt(ms) {
    const {legs, total} = ferryLegs(), period = Math.max(FERRY.period, Math.ceil(total / 60) * 60), t = ((ms / 1000) % period + period) % period;
    for (const L of legs) {
      if (t >= L.t0 && t < L.t1) {
        if (L.kind === 'dock') {const b = berthOf(L.at);return {dock: L.at, x: b.x, s: b.s, h: b.h, left: L.t1 - t, next: null};}
        // (it turns from the berth's heading into the lane in its first 20 s, and back to the next berth's in its last 20 s)
        const d = tripAt(L.T, t - L.t0, FERRY.speed, .5), p = along(L.T, d), turn = (h0, h1, k) => {k = k * k * (3 - 2 * k);return h0 + wrap(h1 - h0) * k;};
        let h = p.h;const a = t - L.t0, z = L.t1 - t;if (a < 20) h = turn(berthOf(L.from).h, h, a / 20);else if (z < 20) h = turn(h, berthOf(L.to).h, 1 - z / 20);
        return {dock: null, x: p.x, s: p.s, h, from: L.from, to: L.to, left: L.t1 - t, d, L: L.T.L};
      }
    }
    const b = berthOf(FERRY.stops[0]);return {dock: FERRY.stops[0], x: b.x, s: b.s, h: b.h, left: period - t, next: null};
  }
  // When the ferry next lies at a jetty (seconds from ms), for the timetable on the sign.
  function ferryNext(ms, id) {
    const {legs, total} = ferryLegs(), period = Math.max(FERRY.period, Math.ceil(total / 60) * 60), t = ((ms / 1000) % period + period) % period;
    let best = Infinity;for (const L of legs) if (L.kind === 'dock' && L.at === id) {let w = L.t0 - t;if (w < -(L.t1 - L.t0)) w += period;best = Math.min(best, Math.max(0, w));}
    return best;
  }

  // ---------- The sauna ----------
  // heat 0..1: how warm you are. In the sauna it rises (faster with löyly, water on the stones: a steam burst that fades);
  // in the fjord it falls fast; on the deck slowly. Over 0.92 for long: "too hot, go and cool off".
  function saunaStep(S, dt, where, cold = 4) {
    S.steam = Math.max(0, (S.steam || 0) - dt * .12);
    const air = where === 'bench' ? .55 + .45 * S.steam : 0;
    if (where === 'bench') S.heat = clamp01(S.heat + dt * (.004 + .012 * air));
    else if (where === 'water') S.heat = clamp01(S.heat - dt * (.05 + clamp((12 - cold) / 12, 0, 1) * .07));
    else S.heat = clamp01(S.heat - dt * .006);
    S.hot = S.heat > .92 ? (S.hot || 0) + dt : 0;
    return S;
  }
  const loyly = S => {S.steam = Math.min(1, (S.steam || 0) + .45);return S;};

  // ---------- A small boat on flat water ----------
  // B {x, s, h, v (forward m/s), w (turn rad/s), side (sideways m/s)}. Each kind sets the push (thrust m/s²) and the turn;
  // drag is linear + quadratic. A step into land stops the boat (a soft bump).
  function boatMove(B, dt, thrust, turnWant, k, water) {
    B.v += (thrust - k.lin * B.v - k.quad * B.v * Math.abs(B.v)) * dt;
    B.w += (turnWant * (k.turn + Math.abs(B.v) * (k.turnV || 0)) - B.w) * Math.min(1, dt * (k.turnK || 3));
    B.h = wrap(B.h + B.w * dt);
    B.side = (B.side || 0) * Math.max(0, 1 - dt * 2);
    const fx = Math.sin(B.h), fs = -Math.cos(B.h), nx = B.x + (fx * B.v - fs * B.side) * dt, ns = B.s + (fs * B.v + fx * B.side) * dt;
    const r = k.len / 2, ok = p => water(p[0], p[1]);
    if (ok([nx + fx * r, ns + fs * r]) && ok([nx - fx * r, ns - fs * r]) && ok([nx, ns])) {B.x = nx;B.s = ns;return null;}
    const hit = Math.abs(B.v);B.v *= -.2;B.side = 0;return {kind: 'bump', v: hit};
  }
  // The kayak (the Akerselva kayak's feel): left stick ↑ paddle, ↓ back-paddle, ←→ turn, R2 sprint.
  const KAYAK = {lin: .35, quad: .12, turn: .9, turnV: .05, turnK: 3, len: 4.6, push: 1.35, sprint: 2.6};
  function paddleStep(B, dt, {fwd = 0, turn = 0, sprint = false}, water) {
    const thrust = fwd > 0 ? fwd * (sprint ? KAYAK.sprint : KAYAK.push) : fwd * .7;
    return boatMove(B, dt, thrust, turn, KAYAK, water);
  }
  // Rowing (a single scull): a stroke is both oars pulled together (both sticks back, or L2 + R2, or L1 + R1); the rhythm
  // counts: at the ideal rate (one stroke each 1.9 s at rate 32) a stroke gives most; too soon cuts the glide, too late loses
  // speed. One oar alone (or one much earlier) turns the boat.
  const ROW = {lin: .04, quad: .03, turn: .55, turnV: .02, turnK: 2, len: 8.2, ideal: 1.9, window: .45, dv: 1.3, together: .16};
  function rowStroke(R, t, side) {
    // side: -1 left oar, 1 right oar (a catch). Returns null until both are in, or {rating, dv, yaw} when a stroke is made.
    R.catch = R.catch || {};R.catch[side] = t;
    const l = R.catch[-1], r = R.catch[1];
    if (l === undefined || r === undefined) {
      if (R.single && t - R.single.t < ROW.together) return null;
      R.single = {t, side};return null;
    }
    const gap = Math.abs(l - r), last = R.last === undefined ? -10 : R.last, since = Math.max(l, r) - last;
    R.catch = {};R.single = null;
    if (gap > ROW.together) return {rating: 'one oar', dv: ROW.dv * .35, yaw: (l < r ? 1 : -1) * .18};
    R.last = Math.max(l, r);
    const off = Math.abs(since - ROW.ideal) / ROW.ideal;
    const rating = since > 4 ? 'start' : off < .12 ? 'perfect' : off < .28 ? 'good' : since < ROW.ideal ? 'rushed' : 'late';
    const k = rating === 'perfect' ? 1 : rating === 'good' ? .66 : rating === 'start' ? .7 : rating === 'rushed' ? .2 : .6;
    return {rating, dv: ROW.dv * k, yaw: 0};
  }
  // A lone oar after the together-window: a turning stroke.
  function rowSingle(R, t) {if (R.single && t - R.single.t > ROW.together) {const s = R.single.side;R.single = null;R.catch = {};return {rating: s < 0 ? 'left oar' : 'right oar', dv: ROW.dv * .3, yaw: -s * .22};}return null;}
  function rowStep(B, dt, stroke, steer, water) {
    if (stroke) {B.v += stroke.dv;B.w += stroke.yaw;}
    return boatMove(B, dt, 0, steer * .35, ROW, water);
  }

  // ---------- Sailing (a small dinghy) ----------
  // Wind: from the game's weather, `from` degrees (where it blows from, a bearing) and m/s. The boat cannot sail closer than
  // NO_GO to the wind; the sail's best angle to the boat is about half the angle to the wind; over-sheeted it stalls, under-sheeted
  // it flaps. Heel grows with the force across the boat; too much (over 40°) and you capsize unless you ease the sheet.
  const SAIL = {lin: .18, quad: .09, turn: .75, turnV: .07, turnK: 2.4, len: 4.2, noGo: 38, area: 7.1, cap: 42};
  // polar: speed made good as a part of the wind speed by the angle off the wind (0 = head to wind)
  function polar(twa) {
    const a = Math.abs(twa) / RAD;if (a < SAIL.noGo) return 0;
    if (a < 55) return .42 * (a - SAIL.noGo) / (55 - SAIL.noGo) + .08;
    if (a < 105) return .5 + .12 * (a - 55) / 50;
    return .62 - .14 * (a - 105) / 75;
  }
  // best boom angle (deg off the centre line) for that wind angle
  const bestSheet = twa => clamp(Math.abs(twa) / RAD / 2 - 6, 8, 85);
  function sailStep(B, dt, {steer = 0, sheet = 0}, wind, water) {
    // B.boom: the boom angle you let out (deg 8..85), changed by sheet (+ in, - out); wind {from (deg), v (m/s)}
    B.boom = clamp((B.boom ?? 40) - sheet * 45 * dt, 6, 88);
    const toWind = wrap(wind.from * RAD - B.h);// 0: the bow points into the wind
    const twa = Math.abs(toWind), off = B.boom - bestSheet(toWind);// + = eased too far (flapping), - = sheeted too hard (stall)
    const trim = twa / RAD < SAIL.noGo ? 0 : off >= 0 ? Math.max(0, 1 - off / 35) : Math.max(.15, 1 - (-off) / 22);
    const target = wind.v * polar(toWind) * trim * 1.35;
    // drive pulls the boat toward its target speed; heel from the side force (wind² × trim, less when running)
    const drive = (target - B.v) * .45 + (target > B.v ? 0 : -.05 * B.v);
    const side = wind.v * wind.v * trim * Math.sin(Math.min(Math.PI / 2, twa)) * (twa / RAD < 120 ? 1 : .4);
    B.heelWant = clamp(side * .35, 0, 60) * (toWind > 0 ? -1 : 1);// heel to leeward
    B.heel = (B.heel || 0) + (B.heelWant - (B.heel || 0)) * Math.min(1, dt * 2);
    B.luff = twa / RAD < SAIL.noGo ? 1 : off > 20 ? clamp01((off - 20) / 25) : 0;
    B.stall = off < -12 ? clamp01((-off - 12) / 20) : 0;
    B.leeway = (B.leeway || 0) + ((toWind > 0 ? -1 : 1) * side * .004 - (B.leeway || 0)) * Math.min(1, dt);
    B.side = B.leeway;
    B.twa = toWind;
    let ev = boatMove(B, dt, drive + SAIL.lin * B.v + SAIL.quad * B.v * Math.abs(B.v), steer, SAIL, water);
    if (Math.abs(B.heel) > SAIL.cap && !B.capsized) {B.capsized = 3.5;B.v = 0;ev = {kind: 'capsize'};}
    if (B.capsized) {B.capsized -= dt;B.v *= Math.max(0, 1 - dt * 3);if (B.capsized <= 0) {B.capsized = 0;B.heel = 0;B.boom = 70;}}
    return ev;
  }

  // ---------- Races: gates, lanes, the shared start ----------
  // A course: an ordered list of marks {x, s, r (counts within r m), side}; a race is started at a shared time and the clock
  // runs until the last mark. nextStart(ms): the next start on the lobby's clock (every 20 s, at least 6 s away), so everyone at the
  // start line who asks in the same window starts together.
  const nextStart = (ms, every = 20000, min = 6000) => Math.ceil((ms + min) / every) * every;
  function courseTick(C, x, s) {
    const m = C.marks[C.next];if (!m) return null;
    if (Math.hypot(x - m.x, s - m.s) < m.r) {C.next++;return C.next >= C.marks.length ? 'finish' : 'mark';}
    return null;
  }

  // ---------- Saves ----------
  const STORE = 'haarklous-harbour-v1';
  const blank = () => ({v: 1, best: {}, n: {}, badges: [], swims: {}, sunset: 0});
  function readSave(store) {try {const s = JSON.parse(store && store.getItem(STORE));return s && s.v === 1 ? {...blank(), ...s} : blank();} catch (e) {return blank();}}
  function record(save, kind, t, at) {
    const old = save.best[kind], isBest = !old || t < old.t, best = isBest ? {...save.best, [kind]: {t: Math.round(t * 100) / 100, at}} : save.best;
    return {save: {...save, best, n: {...save.n, [kind]: (save.n[kind] || 0) + 1}}, isBest};
  }
  function merge(a, b) {
    const A = a && a.v === 1 ? a : blank(), B = b && b.v === 1 ? b : blank(), best = {...A.best};
    for (const [k, r] of Object.entries(B.best || {})) if (!best[k] || r.t < best[k].t) best[k] = r;
    const n = {...A.n};for (const [k, c] of Object.entries(B.n || {})) n[k] = Math.max(n[k] || 0, c);
    return {v: 1, best, n, badges: [...new Set([...(A.badges || []), ...(B.badges || [])])], swims: {...(B.swims || {}), ...(A.swims || {})}, sunset: Math.max(A.sunset || 0, B.sunset || 0)};
  }
  const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

  return {RAD, wrap, clamp, inRing, inFlat, island, heightOn, covers, areaAt, KINDS, seaMask, JETTIES, LANES, HUB, NODES, EDGES, path, route, trip, along, tripTime, tripAt, FERRY, ferryAt, ferryNext,
    saunaStep, loyly, boatMove, KAYAK, paddleStep, ROW, rowStroke, rowSingle, rowStep, SAIL, polar, bestSheet, sailStep, nextStart, courseTick,
    STORE, readSave, record, merge, fmt};
});

/* Streets through buildings (issue #231). OpenStreetMap has streets that run through a building or under it: a gateway into a
 * courtyard (tunnel=building_passage), a building over the road (tunnel=yes, covered=yes), a road under a bus terminal. The game
 * drew the building whole and made it solid, so the street ran into a wall. Here every car street, service road or pedestrian
 * street that goes into a building and out again (itself, or through the street or path that goes on from its end inside the
 * building) gets a passage: a corridor along its line, as wide as the street plus 0.5 m each side, open from the ground up to a
 * ceiling 4.5 m over the street (or 1 m under the roof of a low building).
 * A street that goes into a building and ends there (a garage door, a loading bay, a courtyard that the map fills in) is a real
 * end: it stays as it is, and the street scan lists it as one.
 * Pure (Node-tested in tests/through-streets.test.cjs), all in the local frame (x east, s south):
 *   BuildingPassages.find(rings, chains) -> {passages: Map(building index -> [passage]), ends: [{b, n, k, at}], small: Set}
 *     rings: building outlines [[x, s], ...]; chains: road-surface.js chains ({p, cum, L, k, w, hw, n, path}).
 *     A passage: {line: [[x, s]] (its centre line, from 1.5 m outside one wall to 1.5 m outside the other), hw, poly (the corridor's
 *     outline), quads (the corridor in convex pieces), left, right (its two sides as lines), n, k}.
 *     small: the buildings under 40 m² that a street crosses (a shed or a booth on the road line): not drawn and not solid.
 *   BuildingPassages.cutEdge(a, c, passages) -> [[t0, t1, open]]: a wall a -> c in pieces, open where it is in a corridor.
 *   BuildingPassages.sides(ring, passage) -> [[p, q]]: the corridor's side walls inside the building, each facing into the corridor.
 *   BuildingPassages.ceilings(ring, passage) -> [[[x, s], ...]]: the corridor's ceiling inside the building, in convex pieces.
 *   BuildingPassages.solids(ring, passages, floorMax, top) -> {voids: [{points, maxY}], walls: [{points, minY?, maxY}]}: for the walk
 *     world, the corridor is a void of the building's solid (walk-collision.js: an obstacle does not stop you inside its void while
 *     your feet are under the void's top) and its two sides are thin walls up to the ceiling.
 *   BuildingPassages.height(passage, yAt) -> {floor, top}: the highest street point in it and its ceiling (top 4.5 m higher).
 */
(function (root, factory) {
  const m = factory();root.BuildingPassages = m;if (typeof module !== 'undefined' && module.exports) module.exports = m;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const CLEAR = 4.5, MARGIN = .5, OUT = 1.5, MIN_HW = 2.1, SMALL = 40, WALL = .12;
  const KINDS = new Set(['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
    'unclassified', 'living_street', 'service', 'pedestrian', 'motorway', 'motorway_link']);
  const inside = (x, s, r) => {let ins = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) {const a = r[j], c = r[i];if ((a[1] > s) !== (c[1] > s) && x < (c[0] - a[0]) * (s - a[1]) / (c[1] - a[1]) + a[0]) ins = !ins;}return ins;};
  const area = r => {let a = 0;for (let i = 0; i < r.length; i++) {const p = r[i], q = r[(i + 1) % r.length];a += p[0] * q[1] - q[0] * p[1];}return a / 2;};
  function at(c, t) {
    const n = c.p.length / 2;t = Math.max(0, Math.min(c.L, t));let k = 0;while (k < n - 2 && c.cum[k + 1] < t) k++;
    const ax = c.p[k * 2], as = c.p[k * 2 + 1], dx = c.p[k * 2 + 2] - ax, ds = c.p[k * 2 + 3] - as, l = Math.hypot(dx, ds) || 1, f = (t - c.cum[k]) / l;
    return [ax + dx * f, as + ds * f, dx / l, ds / l];
  }
  // Douglas–Peucker
  function simplify(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [i, j] = st.pop(), [ax, as] = pts[i], [bx, bs] = pts[j], l = Math.hypot(bx - ax, bs - as) || 1;let m = -1, md = tol;
      for (let k = i + 1; k < j; k++) {const d = Math.abs((pts[k][0] - ax) * (bs - as) - (pts[k][1] - as) * (bx - ax)) / l;if (d > md) {md = d;m = k;}}
      if (m > 0) {keep[m] = 1;st.push([i, m], [m, j]);}
    }
    return pts.filter((p, i) => keep[i]);
  }
  // The line offset by o to the left (mitred corners).
  function offset(line, o) {
    const n = line.length, out = [];
    const dir = i => {const dx = line[i + 1][0] - line[i][0], ds = line[i + 1][1] - line[i][1], l = Math.hypot(dx, ds) || 1;return [dx / l, ds / l];};
    for (let i = 0; i < n; i++) {
      const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i)), m = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(m[0], m[1]) || 1, cos = Math.max(.5, (m[0] * b[0] + m[1] * b[1]) / l);
      out.push([line[i][0] + m[1] / l * o / cos, line[i][1] - m[0] / l * o / cos]);
    }
    return out;
  }
  function passageOf(line, hw, c) {
    line = simplify(line, .35);
    const left = offset(line, hw), right = offset(line, -hw), quads = [];
    for (let i = 0; i + 1 < line.length; i++) quads.push([left[i], left[i + 1], right[i + 1], right[i]]);
    return {line, hw, left, right, quads, poly: [...left, ...right.slice().reverse()], n: c.n || '', k: c.k};
  }
  const inPassage = (x, s, P) => P.quads.some(q => inside(x, s, q));

  function find(rings, chains) {
    const cells = new Map(), key = (i, j) => i + ',' + j;
    rings.forEach((r, b) => {
      if (!r || r.length < 3) return;let x0 = 1e9, x1 = -1e9, s0 = 1e9, s1 = -1e9;for (const [x, s] of r) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}
      for (let i = Math.floor(x0 / 32); i <= Math.floor(x1 / 32); i++) for (let j = Math.floor(s0 / 32); j <= Math.floor(s1 / 32); j++) {const k = key(i, j);if (!cells.has(k)) cells.set(k, []);cells.get(k).push(b);}
    });
    const bAt = (x, s) => {for (const b of cells.get(key(Math.floor(x / 32), Math.floor(s / 32))) || []) if (!small.has(b) && inside(x, s, rings[b])) return b;return -1;};
    const small = new Set();// (a shed or booth under 40 m2 on a street's line: taken away, so it is no building here)
    for (const c of chains) {
      if (c.path || !KINDS.has(c.k)) continue;
      for (let t = 0; t <= c.L; t += 1) {const [x, s] = at(c, t), b = bAt(x, s);if (b >= 0 && Math.abs(area(rings[b])) < SMALL) small.add(b);}
    }
    // chain ends, to go on from a street that ends inside a building
    const endCells = new Map();
    chains.forEach((c, i) => {for (const t of [0, c.L]) {const [x, s] = at(c, t), k = key(Math.floor(x / 8), Math.floor(s / 8));if (!endCells.has(k)) endCells.set(k, []);endCells.get(k).push([i, t, x, s]);}});
    const goOn = (ci, x, s) => {const out = [];for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of endCells.get(key(Math.floor(x / 8) + i, Math.floor(s / 8) + j)) || []) if (e[0] !== ci && Math.hypot(e[2] - x, e[3] - s) < 1.5) out.push(e);return out;};
    // From the end (x, s) of chain ci inside a building, going (dx, ds): the way out (points up to the first one outside every
    // building), along a chain going on from there or, within 3 m, straight on (a street whose line stops at the far wall); or null.
    const wayOut = (ci, x, s, dx, ds) => {
      for (const [j, t] of goOn(ci, x, s)) {
        const c = chains[j], dir = t === 0 ? 1 : -1, pts = [];
        for (let u = 0; u <= Math.min(60, c.L); u += .5) {const [px, ps] = at(c, t + dir * u);pts.push([px, ps]);if (bAt(px, ps) < 0) return pts;}
      }
      const pts = [];for (let u = .5; u <= 3; u += .5) {pts.push([x + dx * u, s + ds * u]);if (bAt(x + dx * u, s + ds * u) < 0) return pts;}
      return null;
    };
    const list = [], ends = [], pending = [];
    const ext = (p, q) => {const dx = p[0] - q[0], ds = p[1] - q[1], l = Math.hypot(dx, ds) || 1;return [p[0] + dx / l * OUT, p[1] + ds / l * OUT];};
    const within = (A, B) => A.hw <= B.hw && A.line.every(p => inPassage(p[0], p[1], B));
    const add = (pts, c) => {
      const hw = Math.max(MIN_HW, (c.hw || (c.w || 6) / 2) + MARGIN), P = passageOf(pts, hw, c);
      // the same corridor twice (a street's two carriageways, or a street and the one going on from it): keep the wider
      if (list.some(Q => within(P, Q))) return;
      const twin = list.findIndex(Q => within(Q, P));if (twin >= 0) list[twin] = P;else list.push(P);
    };
    chains.forEach((c, ci) => {
      if (c.path || !KINDS.has(c.k) || !(c.L > 1)) return;
      const n = Math.ceil(c.L / .5);let run = null;
      const close = (tEnd) => {
        const r = run;run = null;if (tEnd - r.t0 < 1) return;
        const inner = [];for (let t = r.t0; t <= tEnd + 1e-6; t += .5) {const [x, s] = at(c, t);inner.push([x, s]);}
        let pts = inner.slice(), stuck0 = false, stuck1 = false;
        // each end: out of the buildings along this street, or along the street or path that goes on from its end
        if (r.t0 <= 0) {const [, , fx, fs] = at(c, 0), w = wayOut(ci, pts[0][0], pts[0][1], -fx, -fs);if (w) pts = [...w.reverse(), ...pts];else stuck0 = true;}
        else {const [x, s] = at(c, r.t0 - .5);pts.unshift([x, s]);}
        if (tEnd >= c.L) {const [, , fx, fs] = at(c, c.L), e = pts[pts.length - 1], w = wayOut(ci, e[0], e[1], fx, fs);if (w) pts = [...pts, ...w];else stuck1 = true;}
        else {const [x, s] = at(c, tEnd + .5);pts.push([x, s]);}
        if (pts.length < 2) return;
        // 1.5 m further out at an open end
        if (!stuck0) pts.unshift(ext(pts[0], pts[1]));if (!stuck1) pts.push(ext(pts[pts.length - 1], pts[pts.length - 2]));
        if (stuck0 || stuck1) pending.push({c, pts, inner, stuck0, stuck1});else add(pts, c);
      };
      for (let i = 0; i <= n; i++) {
        const t = Math.min(c.L, i * .5), [x, s] = at(c, t), b = bAt(x, s);
        if (run && b < 0) close(t - .5);
        if (b >= 0 && !run) run = {b, t0: t};
      }
      if (run) close(c.L);
    });
    // A street that ends inside a building where it meets another street's passage (a junction under the building) is a passage
    // too, joined to that one; the others are real ends.
    for (let round = 0, more = true; round < 4 && more; round++) {
      more = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const q = pending[i], a = q.pts[0], z = q.pts[q.pts.length - 1];
        if ((q.stuck0 && !list.some(P => inPassage(a[0], a[1], P))) || (q.stuck1 && !list.some(P => inPassage(z[0], z[1], P)))) continue;
        add(q.pts, q.c);pending.splice(i, 1);more = true;
      }
    }
    for (const q of pending) for (const [st, e] of [[q.stuck0, q.pts[0]], [q.stuck1, q.pts[q.pts.length - 1]]]) if (st) ends.push({b: bAt(e[0], e[1]), n: q.c.n || '', k: q.c.k, at: e, run: q.inner});
    // every building a corridor runs through gets it
    const passages = new Map();
    for (const P of list) {
      const seen = new Set();
      for (const q of P.quads) {
        let x0 = 1e9, x1 = -1e9, s0 = 1e9, s1 = -1e9;for (const [x, s] of q) {x0 = Math.min(x0, x);x1 = Math.max(x1, x);s0 = Math.min(s0, s);s1 = Math.max(s1, s);}
        for (let i = Math.floor(x0 / 32); i <= Math.floor(x1 / 32); i++) for (let j = Math.floor(s0 / 32); j <= Math.floor(s1 / 32); j++) for (const b of cells.get(key(i, j)) || []) {
          if (seen.has(b) || small.has(b)) continue;
          if (clipConvex(rings[b], q).length >= 3 && Math.abs(area(clipConvex(rings[b], q))) > .5) {seen.add(b);if (!passages.has(b)) passages.set(b, []);passages.get(b).push(P);}
        }
      }
    }
    return {passages, list, ends, small};
  }

  // Where the segment a -> c crosses the passages' quads: pieces [t0, t1, open].
  function cutEdge(a, c, list) {
    const ts = [0, 1], dx = c[0] - a[0], ds = c[1] - a[1];
    for (const P of list) for (const q of P.quads) for (let i = 0; i < 4; i++) {
      const p = q[i], r = q[(i + 1) % 4], ex = r[0] - p[0], es = r[1] - p[1], den = dx * es - ds * ex;if (Math.abs(den) < 1e-12) continue;
      const t = ((p[0] - a[0]) * es - (p[1] - a[1]) * ex) / den, u = ((p[0] - a[0]) * ds - (p[1] - a[1]) * dx) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    const out = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      const t0 = ts[i], t1 = ts[i + 1];if (t1 - t0 < 1e-6) continue;const tm = (t0 + t1) / 2, x = a[0] + dx * tm, s = a[1] + ds * tm, open = list.some(P => inPassage(x, s, P));
      if (out.length && out[out.length - 1][2] === open) out[out.length - 1][1] = t1;else out.push([t0, t1, open]);
    }
    return out;
  }
  // The corridor's sides inside the building (and not inside another corridor of it), each turned to face the corridor.
  function sides(ring, P, others = []) {
    const out = [];
    for (const [line, sign] of [[P.left, 1], [P.right, -1]]) for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], c = line[i + 1], dx = c[0] - a[0], ds = c[1] - a[1], L = Math.hypot(dx, ds);if (L < .02) continue;
      // pieces of a -> c inside the ring
      // pieces of a -> c, cut where it crosses the building's outline or any corridor's edge (its own other pieces too)
      const ts = [0, 1], cross = (p, r) => {const ex = r[0] - p[0], es = r[1] - p[1], den = dx * es - ds * ex;if (Math.abs(den) < 1e-12) return;
        const t = ((p[0] - a[0]) * es - (p[1] - a[1]) * ex) / den, u = ((p[0] - a[0]) * ds - (p[1] - a[1]) * dx) / den;if (t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1) ts.push(t);};
      for (let k = 0; k < ring.length; k++) cross(ring[k], ring[(k + 1) % ring.length]);
      for (const Q of [P, ...others]) for (const q of Q.quads) for (let k = 0; k < 4; k++) cross(q[k], q[(k + 1) % 4]);
      ts.sort((x, y) => x - y);
      for (let k = 0; k + 1 < ts.length; k++) {
        const t0 = ts[k], t1 = ts[k + 1], tm = (t0 + t1) / 2, mx = a[0] + dx * tm, ms = a[1] + ds * tm;
        // (no wall where the other side is a corridor too: two passages crossing, or a passage that bends back beside itself)
        const ox = mx + ds / L * .05 * sign, os = ms - dx / L * .05 * sign;
        if (t1 - t0 < 1e-4 || !inside(mx, ms, ring) || [P, ...others].some(Q => inPassage(ox, os, Q))) continue;
        const p = [a[0] + dx * t0, a[1] + ds * t0], q = [a[0] + dx * t1, a[1] + ds * t1];
        // the left side faces right of the travel direction (into the corridor), the right side faces left
        out.push(sign > 0 ? [p, q] : [q, p]);
      }
    }
    return out;
  }
  // Sutherland–Hodgman: the ring clipped by a convex polygon.
  function clipConvex(subject, clip) {
    const ccw = area(clip) > 0;let out = subject;
    for (let i = 0; i < clip.length && out.length; i++) {
      const a = clip[i], b = clip[(i + 1) % clip.length], side = p => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * (ccw ? 1 : -1);
      const inp = out;out = [];
      for (let k = 0; k < inp.length; k++) {
        const p = inp[k], q = inp[(k + 1) % inp.length], sp = side(p), sq = side(q);
        if (sp >= 0) out.push(p);
        if ((sp >= 0) !== (sq >= 0)) {const t = sp / (sp - sq);out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);}
      }
    }
    return out;
  }
  function ceilings(ring, P) {return P.quads.map(q => clipConvex(ring, q)).filter(c => c.length >= 3 && Math.abs(area(c)) > .05);}
  function height(P, yAt) {
    let floor = -Infinity;for (let i = 0; i + 1 < P.line.length; i++) {const a = P.line[i], c = P.line[i + 1], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1])));for (let k = 0; k <= n; k++) floor = Math.max(floor, yAt(a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n));}
    return {floor, top: floor + CLEAR};
  }
  // For the walk world: voids in the building's solid and the two sides as thin walls (local polygons; the caller turns them to
  // world points). top: the ceiling; the void holds while your feet are 1.8 m or more under it.
  function solids(ring, list, others) {
    const voids = [], walls = [];
    for (const P of list) {
      for (const q of P.quads) voids.push({points: q, maxY: P.top - 1.8});// (in convex pieces: a corridor that bends back over itself is no hole in its own void)
      for (const [p, q] of sides(ring, P, others || list)) {
        const dx = q[0] - p[0], ds = q[1] - p[1], L = Math.hypot(dx, ds), nx = ds / L * WALL, ns = -dx / L * WALL;// (behind the face: the face looks along (-ds, dx))
        walls.push({points: [p, q, [q[0] + nx, q[1] + ns], [p[0] + nx, p[1] + ns]], maxY: P.top});
      }
    }
    return {voids, walls};
  }
  return {find, cutEdge, sides, ceilings, height, solids, clipConvex, inside, area, CLEAR, KINDS};
});

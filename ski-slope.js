/* Downhill skiing and slalom (issue #194): the pure parts (Node-tested in tests/slalom.test.cjs). The game round them is game-ski.js.
 * Coordinates: the map's local frame (x east, s south, metres); a heading is a bearing (rad, 0 = north = -s, + clockwise), so the
 * way you face is (sin yaw, -cos yaw) and your right is (cos yaw, sin yaw).
 * - line(flat [x0, s0, x1, s1, ...]) -> {L, at(a) -> {x, s, ux, us}, project(x, s, hint) -> {a, o}} : a piste's centre line,
 *   sampled every metre; a = metres along it, o = metres to its right. project() searches near `hint` (the last a) so a piste that
 *   bends back on itself (Familieløypa) does not jump between its parts.
 * - The skier: skier({x, s, y, yaw}) -> state; step(S, dt, inp, env) -> events. inp {steer -1..1, tuck 0..1, brake 0..1,
 *   push 0..1, hop}; env {h(x, s) the snow's height, mu(x, s) the friction (SkiKit.SURFACE), hit(x, s, y) -> true at a tree,
 *   a pylon, a wall}. Carving: the skis turn (fast at any speed: easy to steer) and the snow takes the sideways speed and gives
 *   most of it back along the skis (you keep your speed through a turn); tuck = less air drag and wider turns; brake = snow-plough
 *   when slow, a hockey stop (the skis across, snow spraying) when fast; push = skating / poling on the flat; hop = a small jump.
 *   Where the snow bends away faster than gravity can follow (a roller, a bump) you fly; a hard landing or a crash at speed is a fall.
 *   Events: {type: 'air'}, {type: 'land', vn}, {type: 'spray', v}, {type: 'fall', why}, {type: 'up'}, {type: 'bump'} (a soft hit).
 * - course(piste, kind 'sl' | 'gs', {clear}) -> {kind, name, line, a0 (the start wand), a1 (the finish line), gates [{n, a, c, w, colour,
 *   poles [{x, s}, {x, s}]}], splits [gate numbers]} : slalom gates every 14 m (two poles 4.2 m apart), giant slalom every 32 m
 *   (6.5 m), alternately left and right of the centre line, red and blue; the finish is 45 m before `clear` (the first
 *   building on the piste's run-out: clearUntil(line, w, building rings)).
 * - run(course) -> {state 'ready' | 'running' | 'done' | 'dnf', t, next, missed [n], splits [{k, t}], tick(dt, a, o) -> events}:
 *   the clock starts when you pass the start wand and stops at the finish line; each gate is passed (between its poles) or missed
 *   (+ PENALTY s each: a time penalty, not a disqualification). Events: start, gate {n, ok}, split {k, t}, finish {time, missed,
 *   total}, dnf {why}.
 * - Records (localStorage STORE): readSave(store), record(save, kind, result, date) -> {save, isBest, rank}, badgesFor(kind, result),
 *   prize(kind, result), merge(a, b) (two saves join: GameProgress), PAR {sl, gs} (s).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkiSlope = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, RHO = 1.15, MASS = 75, STORE = 'haarklous-slalom-v1', PENALTY = 5;
  // Par times (s): a clean run at a good pace (the test's pilot skis about par). Under par on the slalom earns a badge.
  const PAR = {sl: 25, gs: 45};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clamp01 = v => clamp(v, 0, 1);

  // ---------------- A piste's centre line ----------------
  function line(flat) {
    const P = [];for (let i = 0; i + 1 < flat.length; i += 2) if (!P.length || Math.hypot(flat[i] - P[P.length - 1][0], flat[i + 1] - P[P.length - 1][1]) > .01) P.push([flat[i], flat[i + 1]]);
    // samples every metre (xs, ss, the direction ux, us)
    const xs = [], ss = [], ux = [], us = [];let L = 0;
    for (let i = 0; i + 1 < P.length; i++) {
      const [ax, as] = P[i], [bx, bs] = P[i + 1], d = Math.hypot(bx - ax, bs - as), dx = (bx - ax) / d, ds = (bs - as) / d;
      for (let t = xs.length ? Math.ceil(L) - L : 0; t < d - 1e-9; t += 1) {xs.push(ax + dx * t);ss.push(as + ds * t);ux.push(dx);us.push(ds);}
      L += d;
    }
    const last = P[P.length - 1];xs.push(last[0]);ss.push(last[1]);ux.push(ux[ux.length - 1] || 0);us.push(us[us.length - 1] || 1);
    // smooth the direction over ±6 m so a corner of the line is a curve for the frame (gates and o stay continuous)
    const n = xs.length, sx = new Float64Array(n), sz = new Float64Array(n);
    for (let i = 0; i < n; i++) {let a = 0, b = 0;for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) {a += ux[k];b += us[k];}const m = Math.hypot(a, b) || 1;sx[i] = a / m;sz[i] = b / m;}
    function at(a) {
      const f = clamp(a, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i;
      const dx = sx[i] + (sx[i + 1] - sx[i]) * t, ds = sz[i] + (sz[i + 1] - sz[i]) * t, m = Math.hypot(dx, ds) || 1;
      return {x: xs[i] + (xs[i + 1] - xs[i]) * t, s: ss[i] + (ss[i + 1] - ss[i]) * t, ux: dx / m, us: ds / m};
    }
    function project(x, s, hint) {
      const i0 = hint === undefined ? 0 : clamp(Math.floor(hint) - 40, 0, n - 1), i1 = hint === undefined ? n - 1 : clamp(Math.ceil(hint) + 80, 0, n - 1);
      let best = -1, bd = Infinity;for (let i = i0; i <= i1; i++) {const d = (xs[i] - x) ** 2 + (ss[i] - s) ** 2;if (d < bd) {bd = d;best = i;}}
      // refine on the segments either side
      let a = best, o = 0, bd2 = Infinity;
      for (const j of [best - 1, best]) {
        if (j < 0 || j >= n - 1) continue;const dx = xs[j + 1] - xs[j], ds = ss[j + 1] - ss[j], LL = dx * dx + ds * ds || 1;
        const t = clamp(((x - xs[j]) * dx + (s - ss[j]) * ds) / LL, 0, 1), px = xs[j] + dx * t, ps = ss[j] + ds * t, d = (x - px) ** 2 + (s - ps) ** 2;
        if (d < bd2) {bd2 = d;a = j + t;}
      }
      const p = at(a);o = (x - p.x) * -p.us + (s - p.s) * p.ux;
      // beyond the ends: along the end direction
      if (a <= 0) {const q = at(0);a = (x - q.x) * q.ux + (s - q.s) * q.us;o = (x - q.x) * -q.us + (s - q.s) * q.ux;if (a > 0) a = 0;}
      else if (a >= n - 1) {const q = at(n - 1);a = n - 1 + (x - q.x) * q.ux + (s - q.s) * q.us;o = (x - q.x) * -q.us + (s - q.s) * q.ux;if (a < n - 1) a = n - 1;}
      return {a, o};
    }
    return {L: n - 1, P, at, project, right: a => {const p = at(a);return {x: -p.us, s: p.ux};}};
  }

  // ---------------- The skier ----------------
  function skier({x = 0, s = 0, y = 0, yaw = 0} = {}) {
    return {x, s, y, yaw, vx: 0, vs: 0, vy: 0, air: false, airT: 0, fall: 0, spin: 0, hockey: false, plough: 0, edge: 0, tuck: 0, turn: 0, t: 0, v: 0, why: ''};
  }
  // The snow's slope at (x, s): the gradient, smoothed over ±1.5 m (the ground is a bilinear 8 m grid: its creases are not bumps).
  function grad(env, x, s) {const e = 1.5;return {hx: (env.h(x + e, s) - env.h(x - e, s)) / (2 * e), hs: (env.h(x, s + e) - env.h(x, s - e)) / (2 * e)};}
  function step(S, dt, inp, env) {
    const ev = [];S.t += dt;
    const steer = clamp(inp.steer || 0, -1, 1), tuck = clamp01(inp.tuck || 0), brake = clamp01(inp.brake || 0), push = clamp01(inp.push || 0);
    S.tuck += (tuck - S.tuck) * Math.min(1, dt * 6);
    const fx = Math.sin(S.yaw), fs = -Math.cos(S.yaw);
    if (S.fall > 0) {
      // tumbling and sliding to a stop
      S.fall -= dt;S.spin += dt * Math.min(10, 2 + S.v * .5);
      const v = Math.hypot(S.vx, S.vs), nv = Math.max(0, v - (4.5 + v * .25) * dt);if (v > 0) {S.vx *= nv / v;S.vs *= nv / v;}
      move(S, dt, env, true, ev);
      if (S.fall <= 0) {if (nv > 1.5) S.fall = .3;else {S.fall = 0;S.spin = 0;S.vx = S.vs = S.vy = 0;S.air = false;S.y = env.h(S.x, S.s);ev.push({type: 'up'});}}
      S.v = Math.hypot(S.vx, S.vs, S.vy);return ev;
    }
    if (S.air) {
      // in the air: a little steering (style), the drag
      S.airT += dt;S.yaw += steer * 1.2 * dt;
      const v = Math.hypot(S.vx, S.vs, S.vy), d = .5 * RHO * (.5 - .25 * S.tuck) * v * v / MASS;if (v > 0) {const k = Math.max(0, v - d * dt) / v;S.vx *= k;S.vs *= k;S.vy *= k;}
      S.vy -= G * dt;
      move(S, dt, env, false, ev);
      S.v = Math.hypot(S.vx, S.vs, S.vy);return ev;
    }
    const {hx, hs} = grad(env, S.x, S.s), G2 = 1 + hx * hx + hs * hs, cosN = 1 / Math.sqrt(G2);
    let vh = Math.hypot(S.vx, S.vs);const V = Math.hypot(S.vx, S.vs, S.vx * hx + S.vs * hs);
    // Brake: a snow-plough when slow, a hockey stop (the skis swung across, skidding) when fast.
    const wasHockey = S.hockey;S.hockey = brake > .45 && (V > 7 || (wasHockey && V > 2.5));S.plough = !S.hockey && brake > .05 ? brake : 0;
    // Steering: the skis turn at a rate that is quick at every speed (a carved radius of 7 m, 16 m tucked; pivoting when slow).
    const R = 7 + 9 * S.tuck, rate = clamp(V / R, 1.8, 3.2) * (S.plough ? .7 : 1);
    if (S.hockey) {
      // swing the skis across the way you slide (to the side you steer, else the side they are already on)
      const vb = Math.atan2(S.vx, -S.vs);let rel = wrap(S.yaw - vb);const side = steer ? Math.sign(steer) : (Math.sign(rel) || 1), want = vb + side * 1.35;
      S.yaw += clamp(wrap(want - S.yaw), -7 * dt, 7 * dt);
      if (!wasHockey) ev.push({type: 'spray', v: V});
    } else S.yaw += steer * rate * dt;
    S.yaw = wrap(S.yaw);S.turn = steer * rate;
    // Gravity along the snow (its horizontal part).
    S.vx += -G * hx / G2 * dt;S.vs += -G * hs / G2 * dt;
    // The edges: the sideways speed is taken by the snow; carving gives most of it back along the skis.
    const gx = Math.sin(S.yaw), gs = -Math.cos(S.yaw), rx = -gs, rs = gx;
    let vf = S.vx * gx + S.vs * gs, vl = S.vx * rx + S.vs * rs;
    const k = S.hockey ? 1.3 : S.plough ? 5 : 10, lost = vl * (1 - Math.exp(-k * dt));vl -= lost;
    // (energy, not speed: 70 % of the sideways part's energy goes along the skis, so a turn never adds speed)
    if (!S.hockey && Math.abs(vf) > 1) vf = Math.sign(vf) * Math.sqrt(vf * vf + .7 * (2 * vl * lost + lost * lost));
    if (push > 0 && vf < 6) vf += 1.8 * push * dt;// skating, poling
    if (vf < -.3) vf *= Math.exp(-2.5 * dt);// skis hardly slide backwards
    S.vx = gx * vf + rx * vl;S.vs = gs * vf + rs * vl;
    // Friction (more in a tight turn), air drag, the brake.
    vh = Math.hypot(S.vx, S.vs);
    if (vh > 0) {
      const mu = env.mu ? env.mu(S.x, S.s) : .05, cdA = .55 - .32 * S.tuck + (S.hockey ? .1 : 0);
      const dec = mu * G * cosN * (1 + .4 * Math.abs(steer) * Math.min(1, V / 10)) + .5 * RHO * cdA * V * V / MASS + (S.hockey ? 7.5 * brake : S.plough ? 3.2 * S.plough : 0);
      const nv = Math.max(0, vh - dec * dt);S.vx *= nv / vh;S.vs *= nv / vh;
    }
    if (inp.hop) {S.vy = (S.vx * hx + S.vs * hs) + 3.3;S.air = true;S.airT = 0;S.y += .02;ev.push({type: 'air', hop: true});move(S, dt, env, false, ev);S.v = Math.hypot(S.vx, S.vs, S.vy);return ev;}
    S.edge = clamp(Math.atan2(V * S.turn, G) * 180 / Math.PI, -55, 55);
    move(S, dt, env, true, ev);
    S.v = Math.hypot(S.vx, S.vs, S.vy);return ev;
  }
  const wrap = a => {while (a > Math.PI) a -= 2 * Math.PI;while (a < -Math.PI) a += 2 * Math.PI;return a;};
  // Moves the skier; on the snow it follows it (or takes off where it bends away), in the air it lands; it stops at solids.
  function move(S, dt, env, ground, ev) {
    const nx = S.x + S.vx * dt, ns = S.s + S.vs * dt;
    if (env.hit && env.hit(nx, ns, S.y)) {
      const v = Math.hypot(S.vx, S.vs);
      if (v > 5.5 && !S.fall) {S.fall = 2;S.spin = 0;S.why = 'crash';ev.push({type: 'fall', why: 'crash'});}
      else ev.push({type: 'bump', v});
      S.vx *= -.25;S.vs *= -.25;S.vy = 0;return;
    }
    const h1 = env.h(nx, ns);
    if (ground && !S.air) {
      // The vertical speed the snow asks for at the new point; if it bends away faster than gravity pulls, you leave it.
      const g1 = grad(env, nx, ns), vyWant = S.vx * g1.hx + S.vs * g1.hs, need = (vyWant - S.vy) / dt;
      const V = Math.hypot(S.vx, S.vs);
      if (need < -G * 1.05 && V > 6 && !S.fall) {S.air = true;S.airT = 0;S.vy -= G * dt;S.x = nx;S.s = ns;S.y += S.vy * dt;if (S.y < h1) {S.y = h1;S.air = false;} else ev.push({type: 'air'});return;}
      S.x = nx;S.s = ns;S.y = h1;S.vy = vyWant;return;
    }
    S.x = nx;S.s = ns;S.y += S.vy * dt;
    if (S.y <= h1) {
      // landing: the speed into the snow (along its normal)
      const {hx, hs} = grad(env, nx, ns), m = Math.hypot(hx, 1, hs), nX = -hx / m, nY = 1 / m, nS = -hs / m, vn = -(S.vx * nX + S.vy * nY + S.vs * nS);
      S.y = h1;S.air = false;
      // keep the speed along the snow
      const k = S.vx * nX + S.vy * nY + S.vs * nS;S.vx -= k * nX;S.vs -= k * nS;S.vy = S.vx * hx + S.vs * hs;
      const vb = Math.atan2(S.vx, -S.vs), skew = Math.abs(wrap(S.yaw - vb)), v = Math.hypot(S.vx, S.vs);
      if (!S.fall && (vn > 8.5 || (skew > 1.1 && skew < Math.PI - .6 && v > 8))) {S.fall = 2;S.spin = 0;S.why = vn > 8.5 ? 'hard landing' : 'landed sideways';ev.push({type: 'fall', why: S.why});}
      ev.push({type: 'land', vn: Math.max(0, vn)});
    }
  }

  // ---------------- The courses ----------------
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  function course(piste, kind = 'sl', opts = {}) {
    const ln = line(piste.p), half = piste.w / 2, gs = kind === 'gs';
    // opts.clear: where the run-out stops being clear (a building at the bottom); the finish is at least 45 m before it
    const a0 = gs ? 20 : 22, a1 = Math.min(ln.L - (gs ? 22 : 25), opts.clear > 0 ? opts.clear - 45 : Infinity), first = gs ? 45 : 40, every = gs ? 32 : 14, w = gs ? 6.5 : 4.2, off = gs ? 5.5 : 3.2;
    const gates = [];let side = 1, n = 0;
    for (let a = first; a <= a1 - (gs ? 25 : 16); a += every) {
      n++;let c = side * (off + (hash(n * 31 + (gs ? 7 : 3)) - .5) * (gs ? 2.5 : 1.2));
      // keep the outer pole 3 m inside the piste's edge
      const lim = half - 3 - w / 2;c = clamp(c, -lim, lim);
      const p = ln.at(a), r = {x: -p.us, s: p.ux};
      gates.push({n, a, c, w, colour: n % 2 ? 'red' : 'blue', poles: [-1, 1].map(k => ({x: p.x + r.x * (c + k * w / 2), s: p.s + r.s * (c + k * w / 2)}))});
      side = -side;
    }
    const k = gates.length, splits = [Math.round(k / 3), Math.round(2 * k / 3)].filter((v, i, arr) => v > 0 && v < k && arr.indexOf(v) === i);
    return {kind, name: piste.name, line: ln, a0, a1, gates, splits, half};
  }
  // clearUntil(line, w, rings [[[x, s], ...], ...]) -> metres along the line to the first building corner standing on the piste's
  // lower half (inside w/2 - 2 m of the centre), Infinity if none: course()'s opts.clear.
  function clearUntil(ln, w, rings) {
    const L = ln.L, end = ln.at(L);let clear = Infinity;
    for (const ring of rings) for (const [x, s] of ring) {
      if (Math.abs(x - end.x) > L / 2 || Math.abs(s - end.s) > L / 2) continue;
      const pr = ln.project(x, s, Math.max(0, L - 100));if (pr.a > L / 2 && pr.a < L - .5 && Math.abs(pr.o) < w / 2 - 2) clear = Math.min(clear, pr.a);
    }
    return clear;
  }
  function run(C) {
    const R = {state: 'ready', t: 0, next: 0, missed: [], splits: [], last: null, maxA: -Infinity, result: null};
    R.tick = (dt, a, o) => {
      const ev = [], last = R.last;R.last = {a, o};
      if (R.state === 'ready') {
        if (last && last.a < C.a0 && a >= C.a0) {R.state = 'running';R.t = dt * (a - C.a0) / Math.max(1e-6, a - last.a);R.maxA = a;ev.push({type: 'start'});}
        return ev;
      }
      if (R.state !== 'running') return ev;
      R.t += dt;R.maxA = Math.max(R.maxA, a);
      // the gates you came past since the last frame (interpolating where you were across them)
      while (R.next < C.gates.length && C.gates[R.next].a <= a) {
        const g = C.gates[R.next], f = last && a > last.a ? clamp01((g.a - last.a) / (a - last.a)) : 1, oo = last ? last.o + (o - last.o) * f : o;
        const ok = Math.abs(oo - g.c) <= g.w / 2 + .25;if (!ok) R.missed.push(g.n);ev.push({type: 'gate', n: g.n, ok});R.next++;
        if (C.splits.includes(g.n)) {R.splits.push({k: R.splits.length + 1, t: R.t, n: g.n});ev.push({type: 'split', k: R.splits.length, t: R.t});}
      }
      if (a >= C.a1) {
        const over = last && a > last.a ? dt * (a - C.a1) / (a - last.a) : 0, time = Math.max(0, R.t - over);
        R.state = 'done';R.result = {kind: C.kind, time, missed: R.missed.length, total: time + PENALTY * R.missed.length, splits: R.splits.map(s => s.t)};
        ev.push({type: 'finish', ...R.result});return ev;
      }
      let why = '';if (Math.abs(o) > C.half + 25) why = 'off the course';else if (a < R.maxA - 30) why = 'back up the hill';else if (R.t > 240) why = 'too slow';
      if (why) {R.state = 'dnf';R.result = {kind: C.kind, dnf: why};ev.push({type: 'dnf', why});}
      return ev;
    };
    return R;
  }

  // ---------------- Records ----------------
  const empty = () => ({best: null, top: []});
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1, sl: empty(), gs: empty(), runs: 0, today: null};
    for (const k of ['sl', 'gs']) {if (!s[k] || typeof s[k] !== 'object') s[k] = empty();s[k].top = Array.isArray(s[k].top) ? s[k].top.slice(0, 10) : [];}
    s.runs = s.runs | 0;return s;
  }
  // A finished run -> the new save, a personal best?, its place in your top 10 (1..10, 0 = not in it).
  function record(save, kind, r, date) {
    const s = {...save, [kind]: {best: save[kind].best, top: save[kind].top.slice()}};s.runs = (s.runs | 0) + 1;
    let isBest = false;if (!s[kind].best || r.total < s[kind].best.total) {s[kind].best = {total: r.total, time: r.time, missed: r.missed, at: date};isBest = true;}
    const entry = {total: r.total, time: r.time, missed: r.missed, at: date};
    s[kind].top.push(entry);s[kind].top.sort((a, b) => a.total - b.total || a.missed - b.missed);s[kind].top = s[kind].top.slice(0, 10);
    const rank = s[kind].top.indexOf(entry) + 1, day = date.slice(0, 10);
    if (!s.today || s.today.date !== day) s.today = {date: day, sl: 0, gs: 0};s.today = {...s.today};if (!s.today[kind] || r.total < s.today[kind]) s.today[kind] = Math.round(r.total * 100) / 100;
    return {save: s, isBest, rank};
  }
  // Badges (game-badges.js): slalom (finish a run), slalom-clean (a slalom with every gate), slalom-fast (a clean slalom under
  // par), gs-clean (a giant slalom with every gate).
  function badgesFor(kind, r) {
    const out = ['slalom'];if (r.missed) return out;
    if (kind === 'sl') {out.push('slalom-clean');if (r.total <= PAR.sl) out.push('slalom-fast');} else out.push('gs-clean');
    return out;
  }
  // Prize money: 5 kr for finishing; a clean run 2 kr for each second under 1.4 × par (at most 60 kr).
  const prize = (kind, r) => r.missed ? 5 : clamp(Math.round((PAR[kind] * 1.4 - r.total) * 2), 5, 60);
  // Two saves join (a browser and the account): the better best, the best 10 of both, the most runs, the later day.
  function merge(a, b) {
    const A = readSave({getItem: () => JSON.stringify(a)}), B = readSave({getItem: () => JSON.stringify(b)}), out = {v: 1, runs: Math.max(A.runs, B.runs), today: null};
    for (const k of ['sl', 'gs']) {
      const best = [A[k].best, B[k].best].filter(Boolean).sort((p, q) => p.total - q.total)[0] || null, seen = new Set(), top = [];
      for (const e of [...A[k].top, ...B[k].top].sort((p, q) => p.total - q.total)) {const key = `${e.at}|${e.total}`;if (!seen.has(key)) {seen.add(key);top.push(e);}}
      out[k] = {best, top: top.slice(0, 10)};
    }
    const ta = A.today, tb = B.today;out.today = !ta ? tb : !tb ? ta : ta.date > tb.date ? ta : tb.date > ta.date ? tb : {date: ta.date, sl: Math.min(ta.sl || Infinity, tb.sl || Infinity) % Infinity || 0, gs: Math.min(ta.gs || Infinity, tb.gs || Infinity) % Infinity || 0};
    return out;
  }
  const fmtTime = t => {if (!(t >= 0)) return '–';const m = Math.floor(t / 60), s = t - m * 60;return m ? `${m}:${s.toFixed(2).padStart(5, '0')}` : s.toFixed(2);};

  // ---------------- The lifts (T-bars) ----------------
  // lift({x0, s0, x1, s1} bottom -> top) -> {L, at(d) -> {x, s, yaw}} along the up track (1.5 m right of the line, under the cable).
  function lift(l, side = 1.5) {
    const L = Math.hypot(l.x1 - l.x0, l.s1 - l.s0), ux = (l.x1 - l.x0) / L, us = (l.s1 - l.s0) / L, rx = -us, rs = ux;
    return {L, ux, us, at: d => ({x: l.x0 + ux * d + rx * side, s: l.s0 + us * d + rs * side, yaw: Math.atan2(ux, -us)})};
  }

  // ---------------- Rollers (bumps you can jump off) ----------------
  // bump height at (x, s) from rollers [{x, s, r, h}]: a smooth hump, cos² across its radius.
  function bumpAt(list, x, s) {let y = 0;for (const b of list) {const d = Math.hypot(x - b.x, s - b.s);if (d < b.r) {const c = Math.cos(Math.PI / 2 * d / b.r);y = Math.max(y, b.h * c * c);}}return y;}

  return {line, skier, step, course, clearUntil, run, readSave, record, badgesFor, prize, merge, lift, bumpAt, fmtTime, wrap, PAR, PENALTY, STORE, G};
});

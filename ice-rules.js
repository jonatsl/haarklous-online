/* Ice skating and ice hockey (issue #227): the pure parts, Node-tested in tests/ice.test.cjs. The game round them is game-ice.js.
 * Local map frame: x east, s south (metres); a heading is a bearing (0 = north = -s, + clockwise): facing (sin, -cos).
 * - status(site, {temp, snow, date, force}) -> {open: true, ice 'made' | 'safe' | 'thin', why, game}: the ice is always
 *   there (open-rule.js, issue #332: skate at any time of the year). The season and the weather only say which ice: made
 *   ice on the rinks; on a pond 0 to -4 °C = thin ice (a marked thin spot), colder or snow lying = safe ice; in warm weather
 *   or with no weather report the pond has the game's own safe ice (game: true). force (?ice=1) = safe ice everywhere.
 * - edge(ring, x, s) -> {d (metres inside the outline, < 0 outside), nx, ns (the inward normal at the nearest edge)}.
 * - The skater: skater({x, s, yaw}) -> S; skate(S, dt, inp {steer, push, brake, sprint, back, jump, spin}, env {edge(x, s),
 *   soft (snow banks: no fall)}) -> events [{type: 'stroke' | 'spray' | 'fall' | 'jump' | 'land' | 'bump' | 'spin'}].
 * - The hockey rink (frame {c [x, s], u [ux, us], L, W}): rinkFrame(h) -> {toR(x, s) -> {a, b}, toL(a, b) -> [x, s], goalA,
 *   R (corner radius)}; puck({a, b}), stepPuck(P, dt, F, goalies) -> events (board, post, save, goal {end}); shoot(P, F, from,
 *   end, aimB, high, power) sets the puck's velocity; goalie(end), stepGoalie(G, dt, P, F, level).
 * - Shoot-out: shootout() -> {shots, goals, n, done} and its record; match scoring for a pick-up game: matchScore(players, id).
 * - Records: readSave(store), record(save, goals, date), badgesFor(result), merge(a, b).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IceRules = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const OR = (typeof window !== 'undefined' && window.OpenRule) || (typeof require === 'function' ? require('./open-rule.js') : null);// the one rule: everything is always open (issue #332)
  const G = 9.81, STORE = 'haarklous-ice-v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = a => {while (a > Math.PI) a -= 2 * Math.PI;while (a < -Math.PI) a += 2 * Math.PI;return a;};

  // ---------------- When there is ice ----------------
  const fmtT = t => `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(Math.round(t))} °C`;
  // Oslo's month (0 = January) for a date (Oslo is UTC+1 / +2: one hour is close enough for a month).
  const osloMonth = date => new Date(date.getTime() + 3600e3).getUTCMonth();
  function status(site, {temp = null, snow = 0, date = new Date(), force = false} = {}) {
    if (force) return {open: true, ice: site.made ? 'made' : 'safe', why: 'Test ice (?ice=1)'};
    const m = osloMonth(date), winter = m >= 10 || m <= 2;
    // Outside the real season the ice is there all the same (OpenRule 'season'): made ice on a rink, the game's own ice on a pond.
    if (site.made) {
      if (winter) return {open: true, ice: 'made', why: 'Made ice'};
      if (snow >= .3) return {open: true, ice: 'made', why: 'Made ice: snow lies on the ground'};
      return {open: OR.open('season'), ice: 'made', game: true, why: 'Made ice all year in the game (the real rink: November to March)'};
    }
    if (snow >= .3) return {open: true, ice: 'safe', why: 'Frozen: snow lies on the ground'};
    const known = temp !== null && temp !== undefined && Number.isFinite(+temp);
    if (known && temp <= -4) return {open: true, ice: 'safe', why: `Safe ice: ${fmtT(temp)}`};
    if (known && temp <= 0) return {open: true, ice: 'thin', why: `Thin ice: only just frozen (${fmtT(temp)}). Keep away from the red mark`};
    return {open: OR.open('season'), ice: 'safe', game: true, why: known ? `Game ice: the pond is frozen for you at any time (it is ${fmtT(temp)})` : 'Game ice: the pond is frozen for you at any time'};
  }

  // ---------------- Outlines ----------------
  const inside = (ring, x, s) => {let r = false;for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {const ax = ring[i], as = ring[i + 1], bx = ring[j], bs = ring[j + 1];if ((as > s) !== (bs > s) && x < (bx - ax) * (s - as) / (bs - as) + ax) r = !r;}return r;};
  function edge(ring, x, s) {
    let best = Infinity, nx = 0, ns = 0;
    for (let i = 0, n = ring.length; i < n; i += 2) {
      const ax = ring[i], as = ring[i + 1], bx = ring[(i + 2) % n], bs = ring[(i + 3) % n], dx = bx - ax, ds = bs - as, L2 = dx * dx + ds * ds || 1e-9;
      const t = clamp(((x - ax) * dx + (s - as) * ds) / L2, 0, 1), px = ax + dx * t, ps = as + ds * t, d = Math.hypot(x - px, s - ps);
      if (d < best) {best = d;const k = d > 1e-6 ? 1 / d : 0;nx = (px - x) * k;ns = (ps - s) * k;if (!k) {const L = Math.sqrt(L2);nx = -ds / L;ns = dx / L;}}
    }
    const inn = inside(ring, x, s);
    // the inward normal: from the point to the edge when outside, away from the edge when inside
    return {d: inn ? best : -best, nx: inn ? -nx : nx, ns: inn ? -ns : ns};
  }

  // The cleared oval on a pond {c, u, a, b}: inward distance (approximate, exact on the axes) and the inward normal.
  function ovalEdge(o, x, s) {
    const dx = x - o.c[0], ds = s - o.c[1], ux = o.u[0], us = o.u[1], p = dx * ux + ds * us, q = -dx * us + ds * ux;
    const f = Math.hypot(p / o.a, q / o.b) || 1e-9, gp = p / (o.a * o.a), gq = q / (o.b * o.b), gl = Math.hypot(gp, gq) || 1e-9;
    // the radius of the oval along this direction
    const r = Math.hypot(p, q) / f, d = (1 - f) * r;
    const np = -gp / gl, nq = -gq / gl;
    return {d: f < 1e-6 ? Math.min(o.a, o.b) : d, nx: np * ux - nq * us, ns: np * us + nq * ux};
  }

  // ---------------- The skater ----------------
  function skater({x = 0, s = 0, yaw = 0} = {}) {return {x, s, yaw, vx: 0, vs: 0, y: 0, vy: 0, air: false, fall: 0, spin: 0, spinRate: 0, back: false, stroke: 0, hockey: false, plough: 0, v: 0, lean: 0, why: ''};}
  function skate(S, dt, inp, env) {
    const ev = [], steer = clamp(inp.steer || 0, -1, 1), push = clamp(inp.push || 0, 0, 1), brake = clamp(inp.brake || 0, 0, 1);
    if (inp.back !== undefined) S.back = !!inp.back;
    let V = Math.hypot(S.vx, S.vs);
    if (S.fall > 0) {
      S.fall = Math.max(0, S.fall - dt);const k = Math.max(0, 1 - 3 * dt);S.vx *= k;S.vs *= k;
      move(S, dt, env, ev);S.v = Math.hypot(S.vx, S.vs);S.hockey = false;S.plough = 0;if (!S.fall) ev.push({type: 'up'});return ev;
    }
    // a spin (△): fast on the spot, slowing down
    if (inp.spin && !S.air && S.spin <= 0 && V < 6) {S.spin = 2.4;S.spinRate = 10;ev.push({type: 'spin'});}
    if (S.spin > 0) {S.spin -= dt;S.spinRate *= Math.exp(-.9 * dt);S.yaw = wrap(S.yaw + S.spinRate * dt);const k = Math.exp(-2 * dt);S.vx *= k;S.vs *= k;move(S, dt, env, ev);S.v = Math.hypot(S.vx, S.vs);return ev;}
    const dir = S.back ? S.yaw + Math.PI : S.yaw, fx = Math.sin(dir), fs = -Math.cos(dir), rx = Math.cos(dir), rs = Math.sin(dir);
    if (!S.air) {
      // turning: quick when slow, still sharp when fast (the blades' edges); skating backwards turns the other way round
      const rate = clamp(3.2 - V * .17, 1.5, 3.2) * (brake > .5 && V > 3 ? 0 : 1);
      S.yaw = wrap(S.yaw + steer * rate * dt);
      // the blades: sideways speed is taken by the edges and most of it given back along the blade
      const vf = S.vx * fx + S.vs * fs, vl = S.vx * rx + S.vs * rs, hockey = brake > .5 && V > 3.2;
      const grip = hockey ? 2.2 : 9, nvl = vl * Math.exp(-grip * dt), lost = Math.abs(vl) - Math.abs(nvl);
      let nf = vf;if (!hockey && Math.abs(vf) > .5) nf = Math.sign(vf) * Math.sqrt(vf * vf + .85 * (2 * Math.abs(nvl) * lost + lost * lost));
      // strides: each push adds speed up to the top speed (lower going backwards)
      const top = S.back ? 4.2 : inp.sprint ? 9.5 : 7;
      if (push > 0 && nf < top) {nf += (inp.sprint ? 4.2 : 3.4) * push * dt * clamp(1.15 - nf / top, .2, 1);S.stroke += dt * (1.6 + nf * .12) * push;if (S.stroke > 1) {S.stroke -= 1;ev.push({type: 'stroke'});}}
      S.vx = fx * nf + rx * nvl;S.vs = fs * nf + rs * nvl;
      // friction and air drag; brake: a hockey stop (the skates across, ice spraying) when fast, a snow-plough when slow
      V = Math.hypot(S.vx, S.vs);
      if (hockey && !S.hockey) ev.push({type: 'spray', v: V});
      S.hockey = hockey;S.plough = !hockey && brake > .1 ? brake : 0;
      const dec = .06 * G * .01 * 10 + .5 * 1.2 * .5 * V * V / 75 + (hockey ? 8 * brake : S.plough ? 2.6 * S.plough : 0);
      if (V > 0) {const nv = Math.max(0, V - dec * dt);S.vx *= nv / V;S.vs *= nv / V;}
      S.lean = clamp(-steer * V * .09, -.5, .5);
      // a small jump (✕)
      if (inp.jump && V > .8) {S.air = true;S.vy = 3.1;ev.push({type: 'jump'});}
    }
    move(S, dt, env, ev);
    S.v = Math.hypot(S.vx, S.vs);return ev;
  }
  function move(S, dt, env, ev) {
    if (S.air) {
      S.vy -= G * dt;S.y += S.vy * dt;
      if (S.y <= 0) {
        S.y = 0;S.air = false;const v = Math.hypot(S.vx, S.vs), vb = Math.atan2(S.vx, -S.vs), skew = Math.abs(wrap((S.back ? S.yaw + Math.PI : S.yaw) - vb));
        ev.push({type: 'land', vn: -S.vy});S.vy = 0;
        if (v > 3 && skew > 1.2 && skew < Math.PI - .5) {S.fall = 1.8;S.why = 'landed sideways';ev.push({type: 'fall', why: S.why});}
      }
    }
    const nx = S.x + S.vx * dt, ns = S.s + S.vs * dt, e = env && env.edge ? env.edge(nx, ns) : null, R = .3;
    if (e && e.d < R) {
      // into the boards (or the snow bank round a cleared pond)
      const vn = -(S.vx * e.nx + S.vs * e.ns);
      if (vn > 0) {
        const hard = vn > (env.soft ? 9 : 4.6);
        S.vx += e.nx * vn * (hard ? 1.25 : 1.3);S.vs += e.ns * vn * (hard ? 1.25 : 1.3);
        if (hard && !S.fall) {S.fall = 2;S.spin = 0;S.why = env.soft ? 'into the snow bank' : 'into the boards';ev.push({type: 'fall', why: S.why});} else ev.push({type: 'bump', v: vn});
      }
      // stay inside
      const push = R - e.d;S.x = nx + e.nx * push;S.s = ns + e.ns * push;return;
    }
    S.x = nx;S.s = ns;
  }

  // ---------------- Ice hockey ----------------
  // Rink frame: a along the rink (the goals at a = ±goalA), b across (+ to the left of u), corners rounded.
  const GOAL = {w: 1.83, h: 1.22, d: 1.1, post: .05};
  function rinkFrame(h) {
    const [cx, cs] = h.c, [ux, us] = h.u, vx = -us, vs = ux, L = h.L, W = h.W, R = Math.min(8.5, W * .28), goalA = L / 2 - Math.max(3, L / 15);
    return {L, W, R, goalA, ux, us, vx, vs, c: h.c,
      toR: (x, s) => ({a: (x - cx) * ux + (s - cs) * us, b: (x - cx) * vx + (s - cs) * vs}),
      toL: (a, b) => [cx + ux * a + vx * b, cs + us * a + vs * b],
      // the boards: inward distance and normal (rounded rectangle)
      boards(a, b) {
        const ha = L / 2 - R, hb = W / 2 - R, qa = Math.abs(a), qb = Math.abs(b);
        if (qa > ha && qb > hb) {const da = qa - ha, db = qb - hb, d = Math.hypot(da, db) || 1e-9;return {d: R - d, na: -Math.sign(a) * da / d, nb: -Math.sign(b) * db / d};}
        const dA = L / 2 - qa, dB = W / 2 - qb;return dA < dB ? {d: dA, na: -Math.sign(a) || -1, nb: 0} : {d: dB, na: 0, nb: -Math.sign(b) || -1};
      }};
  }
  // the edge function for a skater on a hockey rink (in the map frame)
  const rinkEdge = F => (x, s) => {const r = F.toR(x, s), e = F.boards(r.a, r.b);return {d: e.d, nx: F.ux * e.na + F.vx * e.nb, ns: F.us * e.na + F.vs * e.nb};};
  function puck({a = 0, b = 0} = {}) {return {a, b, y: 0, va: 0, vb: 0, vy: 0, owner: null, still: 0};}
  function stepPuck(P, dt, F, goalies = []) {
    const ev = [], pa = P.a, pb = P.b, py = P.y;
    // ice friction (a puck slides far), a little air drag
    const v = Math.hypot(P.va, P.vb);
    if (P.y <= 0 && v > 0) {const nv = Math.max(0, v - (.35 + .012 * v * v) * dt);P.va *= nv / v;P.vb *= nv / v;}
    if (P.y > 0 || P.vy > 0) {P.vy -= G * dt;P.y += P.vy * dt;if (P.y <= 0) {P.y = 0;P.vy = P.vy < -1.5 ? -P.vy * .25 : 0;}}
    P.a += P.va * dt;P.b += P.vb * dt;
    // the goals: crossing a goal line between the posts and under the bar is a goal; the frame and the net stop it
    for (const end of [1, -1]) {
      const gl = end * F.goalA, was = (pa - gl) * end, now = (P.a - gl) * end;
      if (was < 0 && now >= 0) {
        const f = (gl - pa) / ((P.a - pa) || 1e-9), bb = pb + (P.b - pb) * f, yy = py + (P.y - py) * f;
        // the goalie first
        const gk = goalies.find(g => g.end === end);
        if (gk && Math.abs(bb - gk.b) < gk.reach && yy < 1.05 && !gk.beaten) {P.a = gl - end * .25;P.va = -P.va * .3;P.vb = P.vb * .4 + (bb - gk.b) * 2;P.vy = Math.max(P.vy, 0);ev.push({type: 'save', end});continue;}
        if (Math.abs(bb) < GOAL.w / 2 - .04 && yy < GOAL.h - .04) {ev.push({type: 'goal', end});P.a = gl + end * .4;P.b = bb;P.va = end * .5;P.vb = 0;P.vy = 0;P.y = 0;P.inNet = end;continue;}
        if (Math.abs(bb) < GOAL.w / 2 + .05 && yy < GOAL.h + .05) {P.a = gl - end * .06;P.va = -P.va * .5;ev.push({type: 'post', end});}
      }
      // behind the goal line inside the net: it stops
      if (P.inNet === end && (P.a - gl) * end > GOAL.d - .1) {P.a = gl + end * (GOAL.d - .1);P.va = 0;P.vb *= .5;}
      // the back and sides of the net from behind: bounce
      const behind = (P.a - gl) * end;
      if (!P.inNet && behind > 0 && behind < GOAL.d && Math.abs(P.b) < GOAL.w / 2 + .1 && P.y < GOAL.h && (pa - gl) * end >= GOAL.d) {P.a = gl + end * (GOAL.d + .02);P.va = -P.va * .4;ev.push({type: 'board'});}
    }
    // the boards
    const e = F.boards(P.a, P.b);
    if (e.d < .04) {
      const vn = -(P.va * e.na + P.vb * e.nb);
      if (vn > 0) {P.va += e.na * vn * 1.55;P.vb += e.nb * vn * 1.55;P.va *= .92;P.vb *= .92;if (vn > 1.5) ev.push({type: 'board', v: vn});}
      P.a += e.na * (.04 - e.d);P.b += e.nb * (.04 - e.d);
    }
    P.still = Math.hypot(P.va, P.vb) < .05 ? P.still + dt : 0;
    return ev;
  }
  // a shot from where the puck is toward the goal at `end`: aimB across the mouth (-1..1 = post to post), high 0..1, power 0..1
  function shoot(P, F, end, aimB, high, power, err = 0) {
    const tb = clamp(aimB, -4, 4) * (GOAL.w / 2 - .12), ta = end * F.goalA, da = ta - P.a, db = tb - P.b, d = Math.hypot(da, db) || 1;
    const speed = 9 + 23 * clamp(power, 0, 1), dir = Math.atan2(db, da) + err;
    P.va = Math.cos(dir) * speed;P.vb = Math.sin(dir) * speed;
    // lift: the height at the goal line (0.1 .. 1.0 m) at this speed
    const t = d / speed, want = .08 + .95 * clamp(high, 0, 1.5);P.vy = (want + .5 * G * t * t) / t * (high > .05 ? 1 : 0);P.y = high > .05 ? .02 : 0;
    P.owner = null;P.inNet = 0;return speed;
  }
  // The goalie: slides across the crease to stay between the puck and the goal's middle; quicker at higher levels.
  function goalie(end, level = 1) {level = clamp(level | 0, 0, 2);return {end, b: 0, vb: 0, level, reach: [.42, .5, .58][clamp(level, 0, 2)], speed: [2.2, 3.0, 3.8][clamp(level, 0, 2)], beaten: false};}
  function stepGoalie(Gk, dt, P, F) {
    const gl = Gk.end * F.goalA, dA = Math.abs(gl - P.a) + .5, want = clamp(P.b * Math.min(1, 1.6 / dA) * 1.0, -.62, .62);
    // a fast shot coming: it reads where it will cross (worse at lower levels)
    let target = want;const va = P.va * Gk.end;
    if (va > 4) {const t = (gl - P.a) / P.va;if (t > 0 && t < 1.2) target = clamp(P.b + P.vb * t * [.55, .8, .95][Gk.level], -.75, .75);}
    const d = target - Gk.b, mv = clamp(d, -Gk.speed * dt, Gk.speed * dt);Gk.b += mv;Gk.vb = mv / dt;
    return Gk;
  }
  // Shoot-out: five pucks; each attempt ends with a goal, a save, a miss or 10 s.
  function shootout() {return {shots: 5, n: 0, goals: 0, results: [], done: false};}
  function shotResult(SO, r) {if (SO.done) return SO;SO.results.push(r);SO.n++;if (r === 'goal') SO.goals++;if (SO.n >= SO.shots) SO.done = true;return SO;}
  // A pick-up match in the lobby: each player's net field hk = {r rink, m match id, t team, g [goals for team 0, team 1] that
  // they scored}; the score is the sum over the players in the same rink and match; first to 3 wins.
  const teamOf = slot => (slot | 0) % 2;
  function matchScore(players, r, m) {
    const sc = [0, 0];for (const p of players) {const h = p && p.hk;if (!h || h.r !== r || h.m !== m || !Array.isArray(h.g)) continue;sc[0] += h.g[0] | 0;sc[1] += h.g[1] | 0;}
    return {score: sc, winner: sc[0] >= 3 ? 0 : sc[1] >= 3 ? 1 : null};
  }
  // The newest touch of the shared puck (the player who touched it last sends where it was and how it moved, at the lobby clock).
  function latestTouch(players, r, m) {let best = null;for (const p of players) {const h = p && p.hk;if (!h || h.r !== r || h.m !== m || !h.p) continue;if (!best || h.p[0] > best[0]) best = h.p;}return best;}
  // Puck state from a touch [t0, a, b, y, va, vb, vy] at time now (s on the lobby clock), simulated forward.
  function puckAt(touch, now, F) {
    const P = puck({a: touch[1], b: touch[2]});P.y = touch[3];P.va = touch[4];P.vb = touch[5];P.vy = touch[6];
    let t = clamp(now - touch[0], 0, 12);while (t > 1e-6) {const h = Math.min(1 / 120, t);stepPuck(P, h, F);t -= h;}
    return P;
  }

  // What other players see of a skater, st.ice = [flags, stroke x100, push x10, crouch x10, lean x100, wind x10]: flags 1 on
  // skates, 2 a hockey stick, 4 backwards, 8 in the air, 16 fallen, 32 spinning, 64 a hockey stop. Older clients ignore it.
  const FLAGS = ['skate', 'stick', 'back', 'air', 'fall', 'spin', 'stop'];
  function netPose(p) {
    let f = 0;FLAGS.forEach((k, i) => {if (p[k]) f |= 1 << i;});
    return [f, Math.round((p.stroke || 0) % 1 * 100), Math.round(clamp(p.push || 0, 0, 1) * 10), Math.round(clamp(p.crouch || 0, 0, 1) * 10), Math.round(clamp(p.lean || 0, -1, 1) * 100), Math.round(clamp(p.wind || 0, 0, 1) * 10)];
  }
  function readPose(a) {
    if (!Array.isArray(a) || !(a[0] & 1)) return null;const p = {};FLAGS.forEach((k, i) => {p[k] = !!(a[0] & (1 << i));});
    return Object.assign(p, {stroke: (+a[1] || 0) / 100, push: (+a[2] || 0) / 10, crouch: (+a[3] || 0) / 10, lean: (+a[4] || 0) / 100, wind: (+a[5] || 0) / 10});
  }

  // ---------------- Records ----------------
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1, best: 0, rounds: 0, goals: 0, km: 0, wins: 0};
    for (const k of ['best', 'rounds', 'goals', 'km', 'wins']) s[k] = +s[k] || 0;return s;
  }
  function record(save, goals) {const s = {...save, rounds: save.rounds + 1, goals: save.goals + goals};const isBest = goals > save.best;if (isBest) s.best = goals;return {save: s, isBest};}
  // Badges: skate (skate 500 m), hockey (a goal in the shoot-out), hattrick (3 of 5), perfect (5 of 5), pond (skate on a pond).
  function badgesFor(r) {const out = [];if (r.goals >= 1) out.push('hockey-goal');if (r.goals >= 3) out.push('hockey-hattrick');if (r.goals >= 5) out.push('hockey-perfect');return out;}
  function merge(a, b) {
    const A = readSave({getItem: () => JSON.stringify(a)}), B = readSave({getItem: () => JSON.stringify(b)});
    return {v: 1, best: Math.max(A.best, B.best), rounds: Math.max(A.rounds, B.rounds), goals: Math.max(A.goals, B.goals), km: Math.max(A.km, B.km), wins: Math.max(A.wins, B.wins)};
  }

  return {status, osloMonth, inside, edge, ovalEdge, netPose, readPose, skater, skate, rinkFrame, rinkEdge, puck, stepPuck, shoot, goalie, stepGoalie, shootout, shotResult, teamOf,
    matchScore, latestTouch, puckAt, readSave, record, badgesFor, merge, wrap, GOAL, STORE, G};
});

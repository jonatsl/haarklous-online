/* Football and basketball with a real ball on real pitches and courts (issue #256, idea 33). Pure part (Node-tested in
 * tests/ball-games.test.cjs); the browser part is game-courts.js.
 *
 * A court's own frame: u along its long axis (metres from the centre), v across, y up from the court's surface.
 *   field(row)                 -> the play field of a COURTS row: {kind, L, W, goals: {w, h, d} | hoops: {rimU, boardU, ...}}
 *   ball(kind) / stepBall(B, dt, F) -> events [{type: goal | basket | post | rim | board | bounce | out, end, pts}]
 *   kick(B, dirU, dirV, power, lift)   a football kick or pass (power 0..1, lift 0..1)
 *   shotFor(F, from, end, err)  a basketball shot from `from` at the hoop of `end` (+1 / -1): the velocity, solved with drag
 *   ballAt(touch, now, F)       the shared ball from the newest touch [t0, u, y, v, vu, vy, vv] simulated to `now`
 *   latestTouch(players, c, m), matchScore(players, c, m), Solo (first to 5 against the clock), records.
 * Online: every player on a court sends st.golf = ['bc', court, match, team, goals [team 0, team 1], match start, touch…, flags];
 * the ball is simulated by every client from the newest touch (as the hockey puck, ice-rules.js); a goal is counted by the client
 * of the player who touched the ball last; the score is the sum over the players on that court in that match.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BallGames = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TARGET = 5, LIMIT = 180;// first to 5, or the most after 3 minutes
  // The balls: radius, bounce, rolling resistance (m/s²), air drag k (a = -k v |v|).
  const BALLS = {
    f: {r: .11, e: .55, roll: .75, drag: .0135, name: 'football'},// size 5, 430 g, on artificial turf
    b: {r: .12, e: .78, roll: .45, drag: .0205, name: 'basketball'}// size 7, 620 g, on asphalt
  };
  // A basketball hoop (FIBA): rim 3.05 m high, 0.45 m across, its centre 1.575 m in from the baseline; the board 1.2 m in.
  const HOOP = {y: 3.05, R: .225, tube: .01, in: 1.575, board: 1.2, bw: 1.8, bh: 1.05, by: 2.9, three: 6.75};

  // ---------------- The field ----------------
  // row: [id, kind 'f' | 'b', name, cx, cs, ux, us, L, W] (tools/make-courts.py). The field is a little inside the outline (the
  // fence and the run-off); a full-size pitch is played as a 7-a-side field in its middle (you play alone or with a few).
  function field(row) {
    const kind = row[1], L0 = +row[7], W0 = +row[8];
    if (kind === 'b') {
      const L = clamp(L0 - 1.2, 12, 28), W = clamp(W0 - 1, 7, 15);
      return {kind, L, W, hoops: {rimU: L / 2 - HOOP.in, boardU: L / 2 - HOOP.board, ...HOOP}, ball: BALLS.b};
    }
    const L = clamp(L0 * .94, 18, 68), W = clamp(W0 * .92, 11, 46);
    const goals = L >= 60 ? {w: 5, h: 2, d: 1.5} : L >= 30 ? {w: 5, h: 2, d: 1.2} : {w: 3, h: 2, d: 1};
    return {kind, L, W, goals, ball: BALLS.f};
  }
  const inField = (F, u, v, m = 0) => Math.abs(u) <= F.L / 2 + m && Math.abs(v) <= F.W / 2 + m;

  // ---------------- The ball ----------------
  function ball(kind = 'f', at = {}) {return {kind, u: at.u || 0, v: at.v || 0, y: BALLS[kind].r, vu: 0, vv: 0, vy: 0, inNet: 0, out: false, from: null, still: 0};}
  function stepBall(B, dt, F) {
    const K = BALLS[B.kind] || BALLS.f, r = K.r, ev = [], pu = B.u, pv = B.v, py = B.y;
    // air drag and gravity
    const sp = Math.hypot(B.vu, B.vv, B.vy);
    if (sp > 0) {const k = 1 - Math.min(.5, K.drag * sp * dt);B.vu *= k;B.vv *= k;B.vy *= k;}
    const ground = B.y <= r + 1e-4 && Math.abs(B.vy) < 1e-6;
    if (!ground) B.vy -= G * dt;
    B.u += B.vu * dt;B.v += B.vv * dt;B.y += B.vy * dt;
    // the ground: a bounce, then rolling
    if (B.y < r) {
      B.y = r;
      if (B.vy < -.7) {B.vy = -B.vy * K.e;B.vu *= .9;B.vv *= .9;ev.push({type: 'bounce', v: -B.vy / K.e});}
      else B.vy = 0;
    }
    if (B.y <= r + 1e-4 && B.vy === 0) {const h = Math.hypot(B.vu, B.vv);if (h > 0) {const n = Math.max(0, h - (K.roll + .02 * h * h) * dt);B.vu *= n / h;B.vv *= n / h;}}
    if (F.goals) goalsStep(B, F, pu, pv, py, ev, dt);
    if (F.hoops) hoopStep(B, F, pu, pv, py, ev);
    // out of play: over a line (a goal is not out)
    if (!B.out && !B.inNet && !inField(F, B.u, B.v, r)) {B.out = true;ev.push({type: 'out', u: B.u, v: B.v});}
    B.still = Math.hypot(B.vu, B.vv, B.vy) < .05 ? B.still + dt : 0;
    return ev;
  }
  // Football goals at u = ±L/2: posts (round, 6 cm) and a bar; over the line between them and under the bar is a goal; the
  // net (a box behind the line) catches the ball.
  function goalsStep(B, F, pu, pv, py, ev, dt) {
    const g = F.goals, r = B.kind === 'b' ? BALLS.b.r : BALLS.f.r, pr = .06;
    for (const end of [1, -1]) {
      const gl = end * F.L / 2, was = (pu - gl) * end, now = (B.u - gl) * end;
      if (was < 0 && now >= 0 && !B.inNet) {
        const f = (gl - pu) / ((B.u - pu) || 1e-9), vv = pv + (B.v - pv) * f, yy = py + (B.y - py) * f;
        if (Math.abs(vv) < g.w / 2 - pr && yy < g.h - pr) {B.inNet = end;ev.push({type: 'goal', end});continue;}
        // the frame: a post or the bar sends it back
        const nearPost = Math.abs(Math.abs(vv) - g.w / 2) < pr + r && yy < g.h + r, nearBar = Math.abs(yy - g.h) < pr + r && Math.abs(vv) < g.w / 2 + r;
        if (nearPost || nearBar) {B.u = gl - end * (r + pr);B.vu = -B.vu * .55;if (nearBar && !nearPost) B.vy = Math.abs(B.vy) * .5 + .5;ev.push({type: 'post', end});}
      }
      // inside the net: it slows hard and stays in the box
      if (B.inNet === end) {
        const k = Math.exp(-6 * dt);B.vu *= k;B.vv *= k;
        const back = gl + end * (g.d - r);if ((B.u - back) * end > 0) {B.u = back;B.vu = -B.vu * .2;}
        if (Math.abs(B.v) > g.w / 2 - r) {B.v = Math.sign(B.v) * (g.w / 2 - r);B.vv = -B.vv * .2;}
        if (B.y > g.h - r) {B.y = g.h - r;B.vy = -Math.abs(B.vy) * .2;}
      }
      // the back and sides of the net from outside: it stops the ball
      const behind = (B.u - gl) * end;
      if (!B.inNet && behind > 0 && behind < g.d && Math.abs(B.v) < g.w / 2 + r && B.y < g.h + r && (pu - gl) * end >= behind - .001 && was >= 0) {
        const side = Math.abs(pv) >= g.w / 2 + r - .02;
        if (side) {B.v = Math.sign(pv) * (g.w / 2 + r);B.vv = -B.vv * .3;} else if ((pu - gl) * end >= g.d) {B.u = gl + end * (g.d + r);B.vu = -B.vu * .3;}
      }
    }
  }
  // Basketball hoops at both ends: the rim (a ring the ball bounces off), the board; down through the ring is a basket.
  function hoopStep(B, F, pu, pv, py, ev) {
    const H = F.hoops, r = BALLS.b.r;
    for (const end of [1, -1]) {
      const cu = end * H.rimU, bu = end * H.boardU;
      // the board: a plate facing the court
      const wasB = (pu - bu) * end, nowB = (B.u - bu) * end;
      if (nowB > -r && wasB <= -r + 1e-6 && Math.abs(B.v) < H.bw / 2 + r * .5 && B.y > H.by - r * .5 && B.y < H.by + H.bh + r * .5) {B.u = bu - end * r;B.vu = -B.vu * .62;ev.push({type: 'board', end});}
      // the rim: the nearest point on the ring
      const du = B.u - cu, dv = B.v, dh = Math.hypot(du, dv) || 1e-9, qu = cu + du / dh * H.R, qv = dv / dh * H.R;
      const nu = B.u - qu, nv = B.v - qv, ny = B.y - H.y, d = Math.hypot(nu, nv, ny), reach = r + H.tube;
      if (d < reach && d > 1e-9) {
        const n = [nu / d, nv / d, ny / d], vn = B.vu * n[0] + B.vv * n[1] + B.vy * n[2];
        B.u += n[0] * (reach - d);B.v += n[1] * (reach - d);B.y += n[2] * (reach - d);
        if (vn < 0) {const j = -(1 + .55) * vn;B.vu += j * n[0];B.vv += j * n[1];B.vy += j * n[2];B.vu *= .92;B.vv *= .92;if (-vn > .4) ev.push({type: 'rim', end});}
      }
      // down through the ring
      if (py >= H.y && B.y < H.y && B.vy < 0) {
        const f = (H.y - py) / ((B.y - py) || -1e-9), uu = pu + (B.u - pu) * f, vv = pv + (B.v - pv) * f;
        if (Math.hypot(uu - cu, vv) < H.R - .02) {
          const pts = B.from && Math.hypot(B.from.u - cu, B.from.v) > H.three ? 3 : 2;
          ev.push({type: 'basket', end, pts});B.from = null;
        }
      }
    }
  }
  // A football kick: along (dirU, dirV) in the court frame. power 0..1 (a pass is about .3); lift 0 a drive along the grass,
  // 1 a high lob.
  function kick(B, dirU, dirV, power, lift = 0) {
    const n = Math.hypot(dirU, dirV) || 1, sp = 5 + 23 * clamp(power, 0, 1), el = clamp(lift, 0, 1) * .62 + .04;
    B.vu = dirU / n * sp * Math.cos(el);B.vv = dirV / n * sp * Math.cos(el);B.vy = sp * Math.sin(el);B.y = Math.max(B.y, BALLS[B.kind].r + .01);
    B.inNet = 0;B.out = false;B.still = 0;return sp;
  }
  // A basketball shot from `from` {u, v, y} at the hoop of `end`, launched at `angle` (rad) up: the speed that brings the ball
  // to the rim's centre (searched with the same drag as stepBall). err: {speed (fraction), side (rad), angle (rad)}.
  function shotFor(F, from, end, err = {}, angle = .92) {
    const H = F.hoops, cu = end * H.rimU, du = cu - from.u, dv = -from.v, dist = Math.hypot(du, dv), K = BALLS.b;
    const heightAt = sp => {// the ball's height where it has come dist across
      let x = 0, y = from.y, vx = sp * Math.cos(angle), vy = sp * Math.sin(angle);
      for (let i = 0; i < 2000 && x < dist; i++) {const dt = 1 / 240, s = Math.hypot(vx, vy), k = 1 - K.drag * s * dt;vx *= k;vy *= k;vy -= G * dt;const nx = x + vx * dt;if (nx >= dist) {y += vy * dt * (dist - x) / (nx - x);x = dist;break;}x = nx;y += vy * dt;if (y < -2) return -2;}
      return x >= dist ? y : -2;
    };
    let lo = 2, hi = 20;for (let i = 0; i < 40; i++) {const m = (lo + hi) / 2;if (heightAt(m) < H.y) lo = m;else hi = m;}
    const sp = (lo + hi) / 2 * (1 + (err.speed || 0)), yaw = Math.atan2(dv, du) + (err.side || 0), a = angle + (err.angle || 0);
    return {vu: Math.cos(yaw) * Math.cos(a) * sp, vv: Math.sin(yaw) * Math.cos(a) * sp, vy: Math.sin(a) * sp, speed: sp, dist};
  }
  // The meter for a shot: the marker goes up and down (period 1.1 s); the green band is the sweet spot. -> err for shotFor.
  function shotMeter(t, period = 1.1) {const x = (t % period) / period;return x < .5 ? x * 2 : 2 - x * 2;}
  function meterError(m, rnd = Math.random, drunk = 0) {
    const off = m - .78, k = Math.abs(off) < .07 ? 0 : off;// .71 – .85: green
    return {speed: k * .16 + (rnd() - .5) * .012 * (1 + drunk * 3), side: (rnd() - .5) * .025 * (1 + drunk * 3), angle: (rnd() - .5) * .02};
  }

  // ---------------- Online ----------------
  // st.golf = ['bc', court, m, team, goals0, goals1, matchStart, t0, u, y, v, vu, vy, vv, flags (1 held by me, 2 alone)]
  function netState(o) {
    const r3 = v => Math.round(v * 1000) / 1000, t = o.touch || [0, 0, 0, 0, 0, 0, 0];
    return ['bc', o.court | 0, o.m | 0, o.team | 0, o.goals[0] | 0, o.goals[1] | 0, r3(o.start || 0), ...t.map(r3), (o.held ? 1 : 0) | (o.solo ? 2 : 0)];
  }
  function readNet(a) {
    if (!Array.isArray(a) || a[0] !== 'bc' || a.length < 15) return null;
    return {court: a[1] | 0, m: a[2] | 0, team: a[3] | 0, goals: [a[4] | 0, a[5] | 0], start: +a[6] || 0, touch: +a[7] > 0 ? a.slice(7, 14).map(Number) : null, held: !!(a[14] & 1), solo: !!(a[14] & 2)};
  }
  // players: [{id, bc (readNet)}] on the same court: the newest touch of match m, and the score.
  function latestTouch(players, c, m) {let best = null;for (const p of players) {const g = p && p.bc;if (!g || g.court !== c || g.m !== m || !g.touch) continue;if (!best || g.touch[0] > best.touch[0]) best = {touch: g.touch, held: g.held, id: p.id};}return best;}
  function matchScore(players, c, m, now = null) {
    const sc = [0, 0];let start = 0;
    for (const p of players) {const g = p && p.bc;if (!g || g.court !== c || g.m !== m || g.solo) continue;sc[0] += g.goals[0];sc[1] += g.goals[1];if (g.start && (!start || g.start < start)) start = g.start;}
    const over = now !== null && start && now - start >= LIMIT;
    return {score: sc, start, winner: sc[0] >= TARGET ? 0 : sc[1] >= TARGET ? 1 : over ? (sc[0] > sc[1] ? 0 : sc[1] > sc[0] ? 1 : -1) : null};
  }
  // The ball from a touch, at `now` (seconds on the lobby clock).
  function ballAt(touch, now, F, kind = F.kind) {
    const B = ball(kind);[, B.u, B.y, B.v, B.vu, B.vy, B.vv] = touch;
    let t = clamp(now - touch[0], 0, 15);while (t > 1e-6) {const h = Math.min(1 / 120, t);stepBall(B, h, F);t -= h;}
    return B;
  }
  // Which team a newcomer joins: the one with fewer players (team 0 on a tie). players: readNet states on this court.
  function pickTeam(states) {const n = [0, 0];for (const g of states) if (g && !g.solo) n[g.team & 1]++;return n[1] < n[0] ? 1 : 0;}
  // The end a team attacks: team 0 the +u end, team 1 the -u end.
  const attackEnd = team => team ? -1 : 1;

  // ---------------- Alone against the clock ----------------
  // First to 5 inside 3 minutes; the time it took is the record.
  class Solo {
    constructor() {this.t = 0;this.goals = 0;this.points = 0;this.done = false;this.won = false;}
    tick(dt) {if (this.done) return this;this.t += dt;if (this.t >= LIMIT) {this.t = LIMIT;this.done = true;}return this;}
    score(pts = 1) {if (this.done) return this;this.goals++;this.points += pts;if (this.goals >= TARGET) {this.done = true;this.won = true;}return this;}
    get left() {return Math.max(0, LIMIT - this.t);}
  }

  // ---------------- Records ----------------
  const STORE = 'haarklous-courts-v1';
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1};
    for (const k of ['f', 'b']) {const o = s[k] || {};s[k] = {best: +o.best || 0, most: +o.most || 0, games: +o.games || 0, goals: +o.goals || 0, wins: +o.wins || 0};}
    return s;
  }
  // a finished solo game: best = the fewest seconds to 5; most = the most goals in a game that ran out of time
  function record(save, kind, solo) {
    const o = save[kind];o.games++;o.goals += solo.goals;
    let isBest = false;
    if (solo.won) {if (!o.best || solo.t < o.best) {o.best = Math.round(solo.t * 10) / 10;isBest = true;}}
    else if (solo.goals > o.most) {o.most = solo.goals;isBest = !o.best;}
    return isBest;
  }
  // two saves (two computers or the account): the best of each
  function merge(a, b) {
    const s = readSave(null);
    for (const k of ['f', 'b']) {const x = a && a[k] || {}, y = b && b[k] || {};const bests = [+x.best || 0, +y.best || 0].filter(v => v > 0);
      s[k] = {best: bests.length ? Math.min(...bests) : 0, most: Math.max(+x.most || 0, +y.most || 0), games: Math.max(+x.games || 0, +y.games || 0), goals: Math.max(+x.goals || 0, +y.goals || 0), wins: Math.max(+x.wins || 0, +y.wins || 0)};}
    return s;
  }
  return {BALLS, HOOP, TARGET, LIMIT, field, inField, ball, stepBall, kick, shotFor, shotMeter, meterError, netState, readNet, latestTouch, matchScore, ballAt, pickTeam, attackEnd, Solo, STORE, readSave, record, merge, G};
});

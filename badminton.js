/* Badminton (issue #227): the pure parts, Node-tested in tests/badminton.test.cjs. The halls and the play are game-badminton.js.
 * Court frame: u along the court (you at u < 0, the other side at u > 0, the net at u = 0), v across, y up from the floor (m).
 * - COURT: a singles court 13.4 × 5.18 m (the doubles lines are drawn too), the net 1.524 m high in the middle, the short service
 *   line 1.98 m from the net.
 * - The shuttlecock: quadratic air drag with a terminal speed of 6.7 m/s (a real feather shuttle), so a smash at 80 m/s slows to a
 *   crawl and a clear falls nearly straight down at the back. stepShuttle(b, dt); solveShot(from, target {u, v}, time) -> velocity
 *   (lands on the floor at target after about `time` s); SHOTS: clear, drop, drive, smash, lift, serves (short and long).
 * - Match: rally-point scoring, games to 11 (two clear, 15 at most: the short format), the rally's winner serves; the server
 *   stands in the right court on an even score, the left on odd, and serves across (diagonally).
 * - Rally(server, serverSide): hit(by, vel), step(dt) -> events (net, land {in}, over {loser, why}). The rules: the serve lands in the
 *   receiver's diagonal service court; afterwards in the singles court on the other side; the net and out lose the point.
 * - AI: ai(level 0..2) = {speed, react, err, smash}; aiChoose(level, shuttle, me, rnd) -> {type, target}.
 * - Online (two players on one court): st.bd = {h hall, c court, s side 0 / 1, m match, h0 hit [t0, u, y, v, vu, vy, vv], l points
 *   lost, lt the time of the last lost point}; versus(mine, theirs) -> score, server, winner.
 * - Records: readSave(store), record(save, {won, level, score}), merge(a, b), badgesFor(result).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Badminton = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const G = 9.81, VT = 6.7, K = G / (VT * VT), STORE = 'haarklous-badminton-v1';
  const COURT = {L: 13.4, W: 6.1, Ws: 5.18, net: 1.524, netPost: 1.55, short: 1.98, longDoubles: .76};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const other = w => w === 'you' ? 'npc' : 'you';
  const sideOf = u => u < 0 ? 'you' : 'npc';

  // ---------------- The shuttlecock ----------------
  function stepShuttle(b, dt) {
    if (dt > 1 / 100) {const n = Math.ceil(dt * 120);for (let i = 0; i < n; i++) stepShuttle(b, dt / n);return;}// slow frames: small steps (the drag is stiff)
    const sp = Math.hypot(b.vu, b.vy, b.vv), k = K * sp;
    b.vu -= b.vu * k * dt;b.vv -= b.vv * k * dt;b.vy -= (G + b.vy * k) * dt;
    b.u += b.vu * dt;b.y += b.vy * dt;b.v += b.vv * dt;
  }
  // where a flight comes down to the floor: {u, v, t}
  function landing(b0, maxT = 6) {const b = {...b0};let t = 0;while (t < maxT) {stepShuttle(b, 1 / 240);t += 1 / 240;if (b.y <= 0) return {u: b.u, v: b.v, t};}return {u: b.u, v: b.v, t};}
  // the height of a flight where it crosses the net (u = 0), or null
  function atNet(b0) {const b = {...b0};for (let t = 0; t < 6; t += 1 / 240) {const u0 = b.u;stepShuttle(b, 1 / 240);if ((u0 < 0) !== (b.u < 0)) return b.y;if (b.y < 0) return null;}return null;}
  // The velocity from `from` {u, y, v} that lands at target {u, v} after `time` s (shooting with a few corrections).
  function solveShot(from, target, time) {
    let vu = (target.u - from.u) / time, vv = (target.v - from.v) / time, vy = (.5 * G * time * time - from.y) / time;
    // first guess against the drag: horizontal speed must be higher
    const d = Math.hypot(target.u - from.u, target.v - from.v), f = 1 + K * d * .9;vu *= f;vv *= f;
    for (let it = 0; it < 24; it++) {
      const b = {...from, vu, vy, vv};let t = 0;
      while (t < time * 3 + 1) {stepShuttle(b, 1 / 240);t += 1 / 240;if (b.y <= 0 && b.vy < 0) break;}
      const eu = target.u - b.u, ev = target.v - b.v, et = time - t;
      if (Math.abs(eu) < .05 && Math.abs(ev) < .05 && Math.abs(et) < .03) break;
      const sc = Math.max(.3, t);vu += eu / sc * .9;vv += ev / sc * .9;vy += et * G * .55;
    }
    return {vu, vy, vv};
  }
  // A shot of a kind toward the other side (dir +1 = toward u > 0), aimed across at v (−1..1 of the half width).
  const SHOTS = {
    clear: {depth: [5.6, 6.4], time: 1.7},
    lift: {depth: [5.2, 6.3], time: 1.8},
    drop: {depth: [.7, 2.1], time: 1.05},
    drive: {depth: [3.8, 5.6], time: .62},
    smash: {depth: [3.0, 5.2], time: .42},
    serveShort: {depth: [2.05, 2.6], time: 1.0},
    serveLong: {depth: [5.7, 6.5], time: 1.85}
  };
  function shotVel(type, from, dir, aimV, rnd = Math.random, err = 0) {
    const S = SHOTS[type] || SHOTS.drive, depth = S.depth[0] + (S.depth[1] - S.depth[0]) * rnd();
    let tu = dir * depth, tv = clamp(aimV, -1, 1) * (COURT.Ws / 2 - .35);
    tu += (rnd() - .5) * err * 2;tv += (rnd() - .5) * err * 2;
    let vel = solveShot(from, {u: tu, v: tv}, S.time * (1 + (rnd() - .5) * .1));
    // over the net (unless the error is big): lift until it passes 10 cm over
    for (let k = 0; k < 8; k++) {const h = atNet({...from, ...vel});if (h === null || h > COURT.net + .1 - (err > .9 ? .2 : 0)) break;vel = solveShot(from, {u: tu, v: tv}, S.time * (1.12 + k * .1));}
    return vel;
  }
  // The serve: from the server's service court to the diagonal one, short or long.
  const serveSide = (score, who) => (score % 2 === 0 ? 1 : -1) * (who === 'you' ? -1 : 1);// v sign of the server's court (right on even)

  // ---------------- Scoring ----------------
  class Match {
    constructor(first = 'you', to = 11, cap = 15) {this.score = {you: 0, npc: 0};this.server = first;this.winner = null;this.to = to;this.cap = cap;}
    point(to) {
      if (this.winner) return this.winner;this.score[to]++;this.server = to;
      const a = this.score[to], b = this.score[other(to)];if ((a >= this.to && a - b >= 2) || a >= this.cap) this.winner = to;
      return this.winner;
    }
    // where the server stands (v sign) and where the serve must land
    serveCourt() {const w = this.server, v = serveSide(this.score[w], w);return {who: w, v, target: -v};}
  }

  // ---------------- A rally ----------------
  // serveV: the v sign of the server's court (the serve must land in the receiver's court on the other v side, i.e. -serveV).
  class Rally {
    constructor(server, serveV) {this.server = server;this.serveV = serveV;this.ball = null;this.last = null;this.hits = 0;this.over = null;}
    hit(by, vel) {
      if (this.over) return false;
      if (this.hits > 0 && sideOf(this.ball.u) !== by) return false;// only on your own side
      Object.assign(this.ball, vel);this.last = by;this.hits++;return true;
    }
    step(dt) {
      const ev = [];const b = this.ball;if (this.over || !b || !this.last) return ev;
      if (dt > 1 / 100) {const n = Math.ceil(dt * 120), all = [];for (let i = 0; i < n && !this.over; i++) all.push(...this.step(dt / n));return all;}// slow frames: small steps, so the net is judged right
      const u0 = b.u, y0 = b.y;stepShuttle(b, dt);
      if ((u0 < 0) !== (b.u < 0) && Math.abs(b.v) < COURT.W / 2 + .1) {
        const y = y0 + (b.y - y0) * Math.abs(u0) / Math.abs(b.u - u0 || 1);
        if (y < COURT.net) {b.u = u0 < 0 ? -.03 : .03;b.vu *= -.1;b.vv *= .2;b.vy = Math.min(b.vy, 0);ev.push({type: 'net'});this.over = {loser: this.last, why: 'into the net'};}
      }
      if (!this.over && b.y <= 0) {
        b.y = 0;const opp = other(this.last), side = sideOf(b.u), au = Math.abs(b.u), av = Math.abs(b.v);
        let inside = side === opp && au <= COURT.L / 2 && av <= COURT.Ws / 2;
        if (this.hits === 1) inside = side === opp && au >= COURT.short && au <= COURT.L / 2 && av <= COURT.Ws / 2 && Math.sign(b.v || 1e-9) === -this.serveV;
        ev.push({type: 'land', in: inside, u: b.u, v: b.v});
        this.over = inside ? {loser: opp, why: 'it landed in'} : {loser: this.last, why: side !== opp ? 'it did not cross the net' : this.hits === 1 ? 'the serve was out of the service court' : 'out'};
      }
      if (this.over) ev.push({type: 'over', ...this.over});
      return ev;
    }
  }

  // ---------------- The AI ----------------
  const LEVELS = [
    {name: 'Easy', speed: 3.0, react: .42, err: .75, smash: .15, drop: .15, miss: .14},
    {name: 'Club player', speed: 4.0, react: .28, err: .45, smash: .4, drop: .3, miss: .06},
    {name: 'Elite', speed: 5.0, react: .16, err: .22, smash: .75, drop: .4, miss: .02}
  ];
  const ai = level => LEVELS[clamp(level | 0, 0, 2)];
  // The AI's shot from where the shuttle is (its side is u > 0, it hits toward -u); `opp` is the other player's v.
  function aiChoose(level, b, opp, rnd = Math.random) {
    const L = ai(level), high = b.y > 2.3, deep = b.u > 4;let type = 'clear';
    if (high && rnd() < L.smash) type = 'smash';
    else if (rnd() < L.drop) type = 'drop';
    else if (b.y < 1.2) type = rnd() < .6 ? 'lift' : 'drop';
    else type = deep ? 'clear' : rnd() < .5 ? 'drive' : 'clear';
    // away from the other player
    const aim = clamp(-Math.sign(opp || (rnd() - .5)) * (.45 + rnd() * .5), -1, 1);
    return {type, aim, err: L.err};
  }

  // ---------------- Two players online ----------------
  // a = my state, b = theirs (st.bd); my score is the points they lost.
  function versus(a, b, to = 11, cap = 15) {
    const me = b ? b.l | 0 : 0, them = a ? a.l | 0 : 0;
    const last = (a && a.lt || 0) > (b && b.lt || 0) ? 'them' : (b && b.lt) ? 'me' : null;// whoever won the last rally serves
    const done = s => (s.x >= to && s.x - s.y >= 2) || s.x >= cap;
    return {me, them, server: last === 'them' ? 'them' : last === 'me' ? 'me' : (a && a.s === 0 ? 'me' : 'them'), winner: done({x: me, y: them}) ? 'me' : done({x: them, y: me}) ? 'them' : null};
  }
  // the newest hit of the two players: [t0, u, y, v, vu, vy, vv]
  const newest = (...hs) => hs.filter(h => Array.isArray(h) && h.length >= 7).sort((p, q) => q[0] - p[0])[0] || null;
  function shuttleAt(h, now) {const b = {u: h[1], y: h[2], v: h[3], vu: h[4], vy: h[5], vv: h[6]};let t = clamp(now - h[0], 0, 6);while (t > 1e-6) {const d = Math.min(1 / 120, t);stepShuttle(b, d);t -= d;if (b.y <= 0) {b.y = 0;break;}}return b;}

  // ---------------- Records ----------------
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1, games: 0, wins: [0, 0, 0], best: 0, versus: 0, level: 1};
    s.games = +s.games || 0;s.wins = [0, 1, 2].map(i => +(s.wins || [])[i] || 0);s.best = +s.best || 0;s.versus = +s.versus || 0;s.level = clamp(+s.level || 0, 0, 2);return s;
  }
  function record(save, {won, level = 0, score = [0, 0], versus: vs = false}) {
    const s = {...save, wins: save.wins.slice(), games: save.games + 1};
    if (won && !vs) {s.wins[level]++;s.best = Math.max(s.best, level + 1);}
    if (won && vs) s.versus++;
    void score;return s;
  }
  function badgesFor({won, level = 0, versus: vs = false, score = [0, 0]}) {
    const out = [];if (!won) return out;
    if (vs) out.push('badminton-versus');else {out.push('badminton-win');if (level >= 2) out.push('badminton-elite');if (score[1] === 0) out.push('badminton-love');}
    return out;
  }
  function merge(a, b) {
    const A = readSave({getItem: () => JSON.stringify(a)}), B = readSave({getItem: () => JSON.stringify(b)});
    return {v: 1, games: Math.max(A.games, B.games), wins: [0, 1, 2].map(i => Math.max(A.wins[i], B.wins[i])), best: Math.max(A.best, B.best), versus: Math.max(A.versus, B.versus), level: A.level};
  }

  return {COURT, SHOTS, LEVELS, G, VT, STORE, stepShuttle, landing, atNet, solveShot, shotVel, serveSide, Match, Rally, ai, aiChoose, versus, newest, shuttleAt, readSave, record, badgesFor, merge, sideOf, other};
});

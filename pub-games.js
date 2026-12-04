/* Pub games: darts, bowling, shuffleboard and quiz night (issue #256, ideas 34 and 35). Pure part (Node-tested in
 * tests/pub-games.test.cjs); the browser part is game-pubgames.js, the questions are quiz-data.js.
 *
 * Darts (301): dartScore(x, y) on a standard board (metres from the bull, y up); Darts301 (a visit of three darts, bust, exactly 0
 *   wins; no double needed); throwDart(aim, power, sway, rnd) -> where it lands.
 * Bowling (ten-pin): PINS (positions from the head pin), simBowl(input) (ball and pins, 2D, the same on every computer: the
 *   thrower sends the input), score(rolls) (strikes, spares, the 10th frame), nextBall(rolls).
 * Shuffleboard: TABLE zones (3, 2, 1 from the far end; a weight hanging over the edge is 4), simShuffle(weights, throw),
 *   roundScore(weights) (only the player with the furthest weight scores: every weight of theirs further than anyone else's best).
 * Quiz night: decode(QUIZ), round(seed) (8 questions, answers shuffled), phaseAt(now, t0) (20 s to answer, 5 s to see the answer),
 *   seedOf(lobby, place, t0). Everyone in the same pub, lobby and round gets the same questions: no server.
 * Turns between the players at the same board, lane or table: turnOf(players) -> the id whose turn it is (fewest throws, then id).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PubGames = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function rng(seed) {let a = seed >>> 0;return () => {a = (a + 0x6D2B79F5) | 0;let t = Math.imul(a ^ (a >>> 15), 1 | a);t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};}
  const hash = s => {let h = 2166136261;for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);return h >>> 0;};

  // ---------------- Darts ----------------
  // A standard (BDO / WDF) board: radii in metres; the numbers clockwise from the top.
  const BOARD = {dbull: .00635, bull: .0159, tin: .099, tout: .107, din: .162, dout: .170, edge: .2255, height: 1.73, oche: 2.37};
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  function dartScore(x, y) {
    const r = Math.hypot(x, y);
    if (r <= BOARD.dbull) return {score: 50, mult: 2, seg: 25, label: 'Bullseye'};
    if (r <= BOARD.bull) return {score: 25, mult: 1, seg: 25, label: 'Bull (25)'};
    if (r > BOARD.dout) return {score: 0, mult: 0, seg: 0, label: r > BOARD.edge ? 'Missed the board' : 'Outside the numbers'};
    const deg = (Math.atan2(x, y) * 180 / Math.PI + 360 + 9) % 360, seg = ORDER[Math.floor(deg / 18) % 20];
    const mult = r >= BOARD.din ? 2 : r >= BOARD.tin && r <= BOARD.tout ? 3 : 1;
    return {score: seg * mult, mult, seg, label: (mult === 3 ? 'Treble ' : mult === 2 ? 'Double ' : '') + seg};
  }
  // Where a dart lands: aim {x, y} on the board; power 0..1 from the meter (.5 is right: weak drops low, strong goes high);
  // sway {x, y} the hand's wobble now; rnd for the small scatter; drunk 0..1 makes it all bigger.
  function throwDart(aim, power, sway = {x: 0, y: 0}, rnd = Math.random, drunk = 0) {
    const g = () => (rnd() + rnd() + rnd() - 1.5) / 1.5, sc = .009 * (1 + drunk * 2.5);
    return {x: aim.x + sway.x + g() * sc, y: aim.y + sway.y + (clamp(power, 0, 1) - .5) * .32 + g() * sc};
  }
  // The hand's wobble at time t (s): a slow figure eight, bigger when drunk.
  const sway = (t, drunk = 0) => {const k = .012 + drunk * .05;return {x: Math.sin(t * 1.3) * k, y: Math.sin(t * 2.1 + .7) * k * .8};};
  // 301: start at 301, each dart takes off its score; below 0 is a bust (the visit counts nothing, the turn ends); exactly 0 wins.
  class Darts301 {
    constructor(start = 301) {this.start = start;this.left = start;this.darts = 0;this.visit = [];this.visitStart = start;this.done = false;this.busts = 0;this.history = [];}
    throw(hit) {
      if (this.done) return {over: true};
      if (!this.visit.length) this.visitStart = this.left;
      this.darts++;this.visit.push(hit.score);const left = this.left - hit.score;
      if (left < 0) {this.left = this.visitStart;this.busts++;const v = this.visit;this.visit = [];this.history.push({darts: v, bust: true});return {bust: true, turnOver: true, visit: v};}
      this.left = left;
      if (left === 0) {this.done = true;const v = this.visit;this.visit = [];this.history.push({darts: v});return {won: true, turnOver: true, visit: v};}
      if (this.visit.length === 3) {const v = this.visit;this.visit = [];this.history.push({darts: v});return {turnOver: true, visit: v};}
      return {};
    }
    get visits() {return Math.ceil(this.darts / 3);}
  }

  // ---------------- Bowling ----------------
  // Ten pins (numbers 1..10) at 12 inches apart: x across (+ = right as the bowler looks), d along the lane from the head pin.
  const PIN_R = .0605, BALL_R = .109, LANE_W = 1.054, ROW = .3048 * Math.sqrt(3) / 2;
  const PINS = [[0, 0], [-.1524, ROW], [.1524, ROW], [-.3048, 2 * ROW], [0, 2 * ROW], [.3048, 2 * ROW], [-.4572, 3 * ROW], [-.1524, 3 * ROW], [.1524, 3 * ROW], [.4572, 3 * ROW]];
  const ALL = 1023;
  // One roll. input: {x0 (where the ball is let go, across), aim (radians off straight, + = right), speed (m/s at the foul line),
  // spin (-1..1: + hooks right late on the lane), standing (bit mask of the pins still up), len (foul line to the head pin, m)}.
  // -> {down (mask knocked down by this roll), gutter, frames: [[t, bx, bd, ...pins x, d, tilt]] (30 a second, for the picture)}
  function simBowl(o) {
    const len = o.len || 18.29, dt = 1 / 240, standing = o.standing === undefined ? ALL : o.standing;
    const B = {x: clamp(o.x0 || 0, -LANE_W / 2 + BALL_R, LANE_W / 2 - BALL_R), d: 0, vx: Math.sin(o.aim || 0) * o.speed, vd: Math.cos(o.aim || 0) * o.speed, gutter: false};
    const P = PINS.map(([x, d], i) => ({i, x, d: len + d, vx: 0, vd: 0, up: !!(standing & (1 << i)), fall: 0, hit: false, gone: !(standing & (1 << i))}));
    const frames = [], oil = len * .62, deckEnd = len + 3 * ROW + .45;let t = 0, quiet = 0, down = 0;
    const shot = () => {const f = [Math.round(t * 1000) / 1000, +B.x.toFixed(3), +B.d.toFixed(3)];for (const p of P) f.push(+p.x.toFixed(3), +p.d.toFixed(3), +p.fall.toFixed(2));frames.push(f);};
    shot();let next = 1 / 30;
    for (let k = 0; k < 240 * 9; k++) {
      // the ball: slides straight in the oil, hooks with its spin after it; in a gutter it runs straight to the pit
      if (!B.gutter) {
        if (B.d > oil && B.d < len + .6) B.vx += (o.spin || 0) * 1.25 * dt;
        if (Math.abs(B.x) > LANE_W / 2 - BALL_R * .35 && B.d < len - .2) {B.gutter = true;B.x = Math.sign(B.x) * (LANE_W / 2 + .1);B.vx = 0;}
      }
      B.x += B.vx * dt;B.d += B.vd * dt;B.vd -= .06 * dt;
      // the ball hits pins (heavy: it loses a little, the pin flies)
      if (!B.gutter) for (const p of P) {
        if (p.gone) continue;const dx = p.x - B.x, dd = p.d - B.d, dist = Math.hypot(dx, dd), min = PIN_R + BALL_R;
        if (dist < min && dist > 1e-9) {
          const nx = dx / dist, nd = dd / dist, rel = (B.vx - p.vx) * nx + (B.vd - p.vd) * nd;
          if (rel > 0) {const mB = 6.8, mP = 1.5, j = (1 + .55) * rel / (1 / mB + 1 / mP);B.vx -= j / mB * nx;B.vd -= j / mB * nd;p.vx += j / mP * nx;p.vd += j / mP * nd;p.hit = true;}
          p.x += nx * (min - dist);p.d += nd * (min - dist);
        }
      }
      // the pins: they slide and tumble, and knock each other
      for (const p of P) {
        if (p.gone) continue;const v = Math.hypot(p.vx, p.vd);
        if (v > 0) {const n = Math.max(0, v - 2.2 * dt);p.vx *= n / v;p.vd *= n / v;}
        p.x += p.vx * dt;p.d += p.vd * dt;
        if (p.hit && p.fall < 1) p.fall = Math.min(1, p.fall + dt * (2.5 + v * 2));
        if (Math.abs(p.x) > LANE_W / 2 + .2 || p.d > deckEnd || p.d < len - 1) {p.gone = true;p.fall = 1;p.hit = true;}
      }
      for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
        const p = P[a], q = P[b];if (p.gone || q.gone) continue;
        const dx = q.x - p.x, dd = q.d - p.d, dist = Math.hypot(dx, dd), min = 2 * PIN_R * (p.fall > .5 || q.fall > .5 ? 1.6 : 1);
        if (dist < min && dist > 1e-9) {
          const nx = dx / dist, nd = dd / dist, rel = (p.vx - q.vx) * nx + (p.vd - q.vd) * nd;
          if (rel > 0) {const j = (1 + .5) * rel / 2;p.vx -= j * nx;p.vd -= j * nd;q.vx += j * nx;q.vd += j * nd;if (rel > .25) {p.hit = true;q.hit = true;}}
          p.x -= nx * (min - dist) / 2;p.d -= nd * (min - dist) / 2;q.x += nx * (min - dist) / 2;q.d += nd * (min - dist) / 2;
        }
      }
      t += dt;if (t >= next) {shot();next += 1 / 30;}
      const moving = P.some(p => !p.gone && Math.hypot(p.vx, p.vd) > .02) || (p => p.some(q => q.hit && q.fall < 1))(P);
      if (B.d > deckEnd + .3 && !moving) {quiet += dt;if (quiet > .4) break;}
    }
    for (const p of P) if (p.hit && (standing & (1 << p.i))) down |= 1 << p.i;
    shot();
    return {down, gutter: B.gutter, frames, len};
  }
  const count = m => {let n = 0;for (let i = 0; i < 10; i++) if (m & (1 << i)) n++;return n;};
  // Ten-pin score: rolls = pins knocked down by each ball, in order. -> {frames: [{rolls, total (running, or null while a
  // strike or spare waits for its bonus)}], total, done, frame (0..9 the frame now), ball (0..2 in it)}
  function score(rolls) {
    const frames = [];let i = 0, total = 0;
    for (let f = 0; f < 10; f++) {
      if (i >= rolls.length) break;
      if (f === 9) {
        const r = rolls.slice(i, i + 3), need = r[0] === 10 || r[0] + (r[1] || 0) === 10 ? 3 : 2, done = r.length >= need;
        if (done) total += r.slice(0, need).reduce((a, b) => a + b, 0);
        frames.push({rolls: r.slice(0, need), total: done ? total : null, strike: r[0] === 10, spare: r[0] !== 10 && r[0] + (r[1] || 0) === 10});i += r.length;break;
      }
      if (rolls[i] === 10) {const b = rolls.slice(i + 1, i + 3), ok = b.length === 2;if (ok) total += 10 + b[0] + b[1];frames.push({rolls: [10], total: ok ? total : null, strike: true});i += 1;continue;}
      const r = rolls.slice(i, i + 2);
      if (r.length < 2) {frames.push({rolls: r, total: null});i += r.length;break;}
      if (r[0] + r[1] === 10) {const ok = rolls.length > i + 2;if (ok) total += 10 + rolls[i + 2];frames.push({rolls: r, total: ok ? total : null, spare: true});}
      else {total += r[0] + r[1];frames.push({rolls: r, total});}
      i += 2;
    }
    const nb = nextBall(rolls);
    return {frames, total, done: nb.done, frame: nb.frame, ball: nb.ball};
  }
  // The next ball: which frame and ball, and whether the pins are set up again (fresh rack).
  function nextBall(rolls) {
    let i = 0;
    for (let f = 0; f < 10; f++) {
      if (f === 9) {
        const r = rolls.slice(i);
        if (r.length === 0) return {frame: 9, ball: 0, fresh: true, done: false};
        if (r.length === 1) return {frame: 9, ball: 1, fresh: r[0] === 10, done: false};
        if (r.length === 2) {const extra = r[0] === 10 || r[0] + r[1] === 10;if (!extra) return {frame: 9, ball: 2, done: true};return {frame: 9, ball: 2, fresh: r[1] === 10 || (r[0] !== 10 && r[0] + r[1] === 10) || (r[0] === 10 && r[1] === 10), done: false};}
        return {frame: 9, ball: 3, done: true};
      }
      if (i >= rolls.length) return {frame: f, ball: 0, fresh: true, done: false};
      if (rolls[i] === 10) {i++;continue;}
      if (i + 1 >= rolls.length) return {frame: f, ball: 1, fresh: false, done: false};
      i += 2;
    }
    return {frame: 9, ball: 0, done: true};
  }
  // Pins standing before the next ball: a fresh rack, or what the last ball left.
  function standingFor(rolls, lastDownMask, lastStanding) {
    const nb = nextBall(rolls);if (nb.done) return 0;
    return nb.fresh ? ALL : (lastStanding & ~lastDownMask) & ALL;
  }
  const rollsText = rolls => rolls.map(n => n === 10 ? 'X' : String(n)).join('');
  const rollsRead = s => String(s || '').split('').map(c => c === 'X' ? 10 : +c).filter(n => n >= 0 && n <= 10);
  // The score card's marks for a frame: X, /, -, numbers.
  function marks(fr, last = false) {
    const r = fr.rolls, out = [];
    for (let k = 0; k < r.length; k++) {
      const prev = k > 0 ? r[k - 1] : null, freshBall = k === 0 || (last && (prev === 10 || (k === 2 && r[0] + r[1] === 10 && r[0] !== 10)));
      if (r[k] === 10 && freshBall) out.push('X');else if (!freshBall && prev + r[k] === 10) out.push('/');else out.push(r[k] === 0 ? '-' : String(r[k]));
    }
    return out;
  }

  // ---------------- Shuffleboard ----------------
  // A pub table (14 ft): the playing surface len × .508 m; the zones from the far end: 3 (0–15 cm), 2 (15–45), 1 (45–105 cm,
  // the foul line); a weight hanging over the far edge is 4. A weight short of the foul line is taken off.
  const TABLE = {len: 4.27, w: .508, r: .0293, zones: [.15, .45, 1.05], decel: .62};
  // weights: [{p (player index), x (across), d (from the near end)}]; th: {x0, aim (rad), speed, p}. -> {weights, frames, events}
  function simShuffle(weights, th, T = TABLE) {
    const W = weights.map(w => ({...w, vx: 0, vd: 0})), me = {p: th.p, x: clamp(th.x0 || 0, -T.w / 2 + T.r, T.w / 2 - T.r), d: .15, vx: Math.sin(th.aim || 0) * th.speed, vd: Math.cos(th.aim || 0) * th.speed};
    W.push(me);const frames = [], dt = 1 / 240, ev = [];let t = 0, next = 0;
    const shot = () => {const f = [Math.round(t * 1000) / 1000];for (const w of W) f.push(w.off ? 99 : +w.x.toFixed(3), w.off ? 99 : +w.d.toFixed(3));frames.push(f);};
    for (let k = 0; k < 240 * 12; k++) {
      let moving = false;
      for (const w of W) {
        if (w.off) continue;const v = Math.hypot(w.vx, w.vd);if (v < 1e-4) continue;moving = true;
        const n = Math.max(0, v - T.decel * dt);w.vx *= n / v;w.vd *= n / v;w.x += w.vx * dt;w.d += w.vd * dt;
        if (Math.abs(w.x) > T.w / 2) {w.off = 'side';ev.push({type: 'off', p: w.p});}
        else if (w.d > T.len + T.r * .2) {w.off = 'end';ev.push({type: 'off', p: w.p});}
      }
      for (let a = 0; a < W.length; a++) for (let b = a + 1; b < W.length; b++) {
        const p = W[a], q = W[b];if (p.off || q.off) continue;const dx = q.x - p.x, dd = q.d - p.d, dist = Math.hypot(dx, dd), min = 2 * T.r;
        if (dist < min && dist > 1e-9) {
          const nx = dx / dist, nd = dd / dist, rel = (p.vx - q.vx) * nx + (p.vd - q.vd) * nd;
          if (rel > 0) {const j = (1 + .85) * rel / 2;p.vx -= j * nx;p.vd -= j * nd;q.vx += j * nx;q.vd += j * nd;if (rel > .2) ev.push({type: 'knock', v: rel});}
          p.x -= nx * (min - dist) / 2;p.d -= nd * (min - dist) / 2;q.x += nx * (min - dist) / 2;q.d += nd * (min - dist) / 2;
        }
      }
      if (t >= next) {shot();next += 1 / 30;}
      t += dt;if (!moving) break;
    }
    // short of the foul line: off the table
    const foul = T.len - T.zones[2];if (!me.off && me.d < foul) {me.off = 'short';ev.push({type: 'short', p: me.p});}
    shot();
    return {weights: W.filter(w => !w.off).map(w => ({p: w.p, x: +w.x.toFixed(4), d: +w.d.toFixed(4)})), frames, events: ev};
  }
  const zoneOf = (d, T = TABLE) => {const e = T.len - d;if (e < 0) return 4;if (e <= T.zones[0]) return 3;if (e <= T.zones[1]) return 2;if (e <= T.zones[2]) return 1;return 0;};
  // Only the player with the weight furthest down scores: each of their weights further than every other player's best.
  function roundScore(weights, T = TABLE) {
    if (!weights.length) return {p: -1, pts: 0};
    const best = new Map();for (const w of weights) best.set(w.p, Math.max(best.get(w.p) ?? -1, w.d));
    const lead = [...best.entries()].sort((a, b) => b[1] - a[1])[0][0], other = Math.max(-1, ...[...best.entries()].filter(([p]) => p !== lead).map(([, d]) => d));
    let pts = 0;for (const w of weights) if (w.p === lead && w.d > other) pts += zoneOf(w.d, T);
    return {p: lead, pts};
  }

  // ---------------- Quiz night ----------------
  // QUIZ: one question a line, 'question|right answer|wrong|wrong|wrong|category' (p places, h history, t transport, f food,
  // s sport, g the game's own map). decode -> [{q, a: [4 answers, right first], c}]
  function decode(text) {return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {const f = l.split('|');return {q: f[0], a: f.slice(1, 5), c: f[5] || ''};});}
  const QN = 8, ANSWER = 20, REVEAL = 5, STEP = ANSWER + REVEAL, BOARD_S = 12, LENGTH = QN * STEP + BOARD_S;
  const seedOf = (lobby, place, t0) => hash(`${lobby || 'solo'}|${place}|${Math.round(t0)}`);
  // A round: 8 different questions (from different categories where it can), each with its answers in a shuffled order.
  function round(seed, Q) {
    const R = rng(seed), idx = Q.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {const j = Math.floor(R() * (i + 1));[idx[i], idx[j]] = [idx[j], idx[i]];}
    const pick = [], cats = new Map();
    for (const i of idx) {const c = Q[i].c, n = cats.get(c) || 0;if (n < 2) {pick.push(i);cats.set(c, n + 1);}if (pick.length === QN) break;}
    for (const i of idx) {if (pick.length === QN) break;if (!pick.includes(i)) pick.push(i);}
    return pick.map(i => {const order = [0, 1, 2, 3];for (let k = 3; k > 0; k--) {const j = Math.floor(R() * (k + 1));[order[k], order[j]] = [order[j], order[k]];}return {i, order, right: order.indexOf(0)};});
  }
  // Where the round is at `now` (seconds): {q (0..7), phase 'answer' | 'reveal' | 'board' | 'over', left (s in this phase)}.
  function phaseAt(now, t0) {
    const e = now - t0;if (e < 0) return {q: 0, phase: 'wait', left: -e};
    if (e >= LENGTH) return {q: QN - 1, phase: 'over', left: 0};
    if (e >= QN * STEP) return {q: QN - 1, phase: 'board', left: LENGTH - e};
    const q = Math.floor(e / STEP), w = e - q * STEP;
    return w < ANSWER ? {q, phase: 'answer', left: ANSWER - w} : {q, phase: 'reveal', left: STEP - w};
  }
  // answers: a string, one character per question: '-' none yet, '0'..'3' the answer chosen (in the shown order).
  const quizPoints = (answers, R) => {let n = 0;for (let k = 0; k < R.length; k++) if (answers[k] === String(R[k].right)) n++;return n;};
  // the prize: 20 kr a right answer, 100 kr more for 8 of 8
  const quizPrize = n => n * 20 + (n === QN ? 100 : 0);

  // ---------------- Turns ----------------
  // players: [{id, n (throws done in this game), at (when they joined)}] at the same board / lane / table, same match.
  // The one with the fewest throws goes; then the one who came first; then by id.
  function turnOf(players) {
    let best = null;
    for (const p of players) if (!best || p.n < best.n || (p.n === best.n && ((p.at || 0) < (best.at || 0) || ((p.at || 0) === (best.at || 0) && String(p.id) < String(best.id))))) best = p;
    return best ? best.id : null;
  }

  // ---------------- Records (this PC; the account keeps the best of two) ----------------
  const STORE = 'haarklous-pubgames-v1';
  function readSave(store) {
    let s = null;try {s = JSON.parse(store && store.getItem(STORE) || 'null');} catch (e) {s = null;}
    if (!s || s.v !== 1) s = {v: 1};
    s.darts = +s.darts || 0;s.bowl = +s.bowl || 0;s.shuffle = +s.shuffle || 0;s.quiz = +s.quiz || 0;s.strikes = +s.strikes || 0;s.played = +s.played || 0;return s;
  }
  // darts: the fewest darts to finish 301; bowling: the highest game; shuffleboard: the fewest weights to 15; quiz: the most right.
  function better(save, game, v) {
    const low = game === 'darts' || game === 'shuffle';
    if (!save[game] || (low ? v < save[game] : v > save[game])) {save[game] = v;return true;}
    return false;
  }
  function merge(a, b) {
    const s = readSave(null), x = a || {}, y = b || {};
    for (const k of ['darts', 'shuffle']) {const v = [+x[k] || 0, +y[k] || 0].filter(n => n > 0);s[k] = v.length ? Math.min(...v) : 0;}
    for (const k of ['bowl', 'quiz', 'strikes', 'played']) s[k] = Math.max(+x[k] || 0, +y[k] || 0);
    return s;
  }
  return {rng, hash, BOARD, ORDER, dartScore, throwDart, sway, Darts301, PIN_R, BALL_R, LANE_W, PINS, ALL, simBowl, count, score, nextBall, standingFor, rollsText, rollsRead, marks,
    TABLE, simShuffle, zoneOf, roundScore, decode, QN, ANSWER, REVEAL, STEP, LENGTH, seedOf, round, phaseAt, quizPoints, quizPrize, turnOf, STORE, readSave, better, merge};
});

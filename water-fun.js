/* By and in the water (issue #253): the pure rules (Node-tested in tests/water.test.cjs). The game round them is game-water.js.
 * - Seasons: seasonOf(cond, date) (the Conditions setting: Real conditions = the date, My choice = the chosen season),
 *   waterTemp(kind, season, month), frognerOpen(cond, date) (Frognerbadet is an outdoor pool: open in summer only).
 * - Swimming: Swimmer (breaststroke, crawl when you hold L3), cold(temp) -> seconds you can stay in cold water.
 * - The lap round Sognsvann: Lap(loop) -> tick(x, s, how, now) -> events (start, split, finish, off), progress, time.
 * - Diving: Dive(height, base) -> run-up (a timing bar), take-off, somersaults (hold to tuck), entry; judge(d) -> five judges.
 * - The slide: helix(opts) (the flume's path), Slide(path) -> step(dt) (speed down the flume).
 * - Fishing: FISH (the real fish of each water), pick(kind, month, rnd), Fishing (cast, wait, bite, strike, reel, caught / lost).
 * - The grill: Grill (a disposable grill: lit, ready, burnt out), Sausage (two sides, turn, done / burnt), quality(sausage).
 * - Saved: KEY 'haarklous-water-v1' = {v, lap {foot, bike, n}, dive {best {height: points}, n}, slides, fish {log {id: {n, kg}},
 *   n}, grill {n, perfect}, swim {m, ice}}; load(text), merge(a, b) (account progress), badges(save) -> ids.
 * - Online: netPose(...) / readPose(arr) for st.wf (what others see: swimming, a dive, the slide, fishing); grill state st.gr.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WaterFun = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const G = 9.81, TAU = Math.PI * 2;
  const num = v => Number.isFinite(+v) ? +v : 0;

  // ---------------- Seasons and water ----------------
  const MONTH_SEASON = ['winter', 'winter', 'winter', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
  function seasonOf(cond, date = new Date()) {
    if (cond && cond.mode === 'mine' && cond.season) return cond.season === 'christmas' ? 'winter' : cond.season;
    return MONTH_SEASON[date.getMonth()];
  }
  // Sognsvann's surface temperature by month (about: ice-cold in winter, 18–20 °C at the end of July).
  const LAKE_T = [1, 1, 2, 5, 11, 16, 19, 18, 14, 9, 5, 2], SEA_T = [4, 3, 3, 5, 9, 14, 18, 18, 15, 11, 8, 5];
  const SEASON_MONTH = {winter: 1, spring: 4, summer: 7, autumn: 9};
  function waterTemp(kind, season, month) {
    if (kind === 'pool') return 27;// Tøyenbadet indoors
    if (kind === 'outdoor') return 25;// Frognerbadet is heated
    const m = month ?? SEASON_MONTH[season] ?? 6;
    return (kind === 'fjord' ? SEA_T : LAKE_T)[clamp(m | 0, 0, 11)];
  }
  // Frognerbadet: an outdoor pool, open from late May to mid August (Real conditions); My choice: open when you choose summer.
  function frognerOpen(cond, date = new Date()) {
    if (cond && cond.mode === 'mine') return seasonOf(cond, date) === 'summer' ? {open: true, why: 'summer (your choice)'} : {open: false, why: 'open in summer only (choose summer in Conditions)'};
    const m = date.getMonth(), d = date.getDate(), day = m * 31 + d, from = 4 * 31 + 24, to = 7 * 31 + 20;
    return day >= from && day <= to ? {open: true, why: 'the summer season'} : {open: false, why: 'closed until late May (an outdoor pool)'};
  }
  // How long you stay in cold water (seconds) before you must get out; Infinity when it is warm enough.
  function cold(temp, stamina = 0) {return temp >= 14 ? Infinity : temp >= 9 ? 240 : Math.round((temp <= 4 ? 25 : 60) * (1 + .6 * clamp(stamina, 0, 1)));}

  // ---------------- Swimming ----------------
  const SWIM = {breast: 1.15, crawl: 2.1, turn: 1.6, crawlS: 10};
  class Swimmer {
    constructor(o = {}) {this.x = o.x || 0;this.s = o.s || 0;this.yaw = o.yaw || 0;this.v = 0;this.phase = 0;this.crawl = false;this.sprintLeft = SWIM.crawlS;this.dist = 0;}
    // inp: {fwd -1..1, turn -1..1, sprint, stamina 0..1}; edge(x, s) -> {d (metres inside the water), nx, ns (into the water)}
    step(dt, inp, edge) {
      const ev = [], st = clamp(inp.stamina || 0, 0, 1), cap = SWIM.crawlS * (1 + 2.5 * st);
      this.crawl = !!inp.sprint && !this.tired && this.sprintLeft > 0 && inp.fwd > .2;
      this.sprintLeft = this.crawl ? Math.max(0, this.sprintLeft - dt) : Math.min(cap, this.sprintLeft + dt * .5);
      if (this.sprintLeft <= 0) this.tired = true;else if (this.tired && this.sprintLeft > 3) this.tired = false;// out of breath: breaststroke until you have 3 s again
      const want = inp.fwd > 0 ? inp.fwd * (this.crawl ? SWIM.crawl : SWIM.breast) : inp.fwd * .4;
      this.v += (want - this.v) * (1 - Math.exp(-dt * 1.8));
      this.yaw += (inp.turn || 0) * SWIM.turn * dt * (this.crawl ? .7 : 1);
      const ph = this.phase;this.phase += dt * (this.crawl ? 1.4 : .9) * (Math.abs(this.v) > .1 ? 1 : .35);
      if (Math.floor(this.phase) !== Math.floor(ph) && Math.abs(this.v) > .2) ev.push({type: 'stroke', crawl: this.crawl});
      let nx = this.x + Math.sin(this.yaw) * this.v * dt, ns = this.s - Math.cos(this.yaw) * this.v * dt;
      if (edge) {const e = edge(nx, ns);if (e && e.d < .35) {nx += e.nx * (.35 - e.d);ns += e.ns * (.35 - e.d);if (Math.abs(this.v) > .5) ev.push({type: 'wall'});this.v *= .5;}}
      this.dist += Math.hypot(nx - this.x, ns - this.s);this.x = nx;this.s = ns;
      return ev;
    }
  }

  // ---------------- The lap round the lake ----------------
  // loop: flat [x, s, ...] closed (last = first). Both ways round count. how: 'foot' | 'bike' | 'other' (time on each is kept).
  class Lap {
    constructor(loop, o = {}) {
      const n = loop.length / 2;this.P = loop;this.n = n;this.cum = new Float64Array(n);
      for (let k = 1; k < n; k++) this.cum[k] = this.cum[k - 1] + Math.hypot(loop[2 * k] - loop[2 * k - 2], loop[2 * k + 1] - loop[2 * k - 1]);
      this.L = this.cum[n - 1];this.bins = o.bins || 64;this.startR = o.startR || 9;this.offR = o.offR || 55;
      this.state = 'idle';this.t0 = 0;this.got = new Uint8Array(this.bins);this.how = {foot: 0, bike: 0, other: 0};this.last = 0;this.splits = 0;
    }
    nearest(x, s) {
      let best = {d: Infinity, a: 0};
      for (let k = 0; k + 1 < this.n; k++) {
        const ax = this.P[2 * k], as = this.P[2 * k + 1], bx = this.P[2 * k + 2], bs = this.P[2 * k + 3], dx = bx - ax, ds = bs - as, L2 = dx * dx + ds * ds || 1e-9;
        const t = clamp(((x - ax) * dx + (s - as) * ds) / L2, 0, 1), d = Math.hypot(x - ax - dx * t, s - as - ds * t);
        if (d < best.d) best = {d, a: this.cum[k] + Math.sqrt(L2) * t};
      }
      return best;
    }
    get covered() {let c = 0;for (const b of this.got) c += b;return c / this.bins;}
    time(now) {return this.state === 'run' ? now - this.t0 : 0;}
    tick(x, s, how, now) {
      const ev = [], dStart = Math.hypot(x - this.P[0], s - this.P[1]), q = this.nearest(x, s), dt = this.last ? clamp(now - this.last, 0, 1) : 0;this.last = now;
      if (this.state === 'idle') {if (dStart < this.startR) {this.state = 'ready';ev.push({type: 'ready'});}}
      else if (this.state === 'ready') {
        if (dStart > this.startR * 4) {this.state = 'idle';}
        else if (dStart > this.startR && q.d < this.offR) {this.state = 'run';this.t0 = now;this.got.fill(0);this.how = {foot: 0, bike: 0, other: 0};this.splits = 0;ev.push({type: 'start'});}
      } else if (this.state === 'run') {
        this.how[how in this.how ? how : 'other'] += dt;
        if (q.d > this.offR) {this.state = 'idle';ev.push({type: 'off', why: 'You left the path round the lake: the lap is off.'});return ev;}
        if (now - this.t0 > 7200) {this.state = 'idle';ev.push({type: 'off', why: 'Two hours: the lap is off.'});return ev;}
        if (q.d < 30) this.got[Math.min(this.bins - 1, Math.floor(q.a / this.L * this.bins))] = 1;
        const quarter = Math.floor(this.covered * 4);if (quarter > this.splits && quarter < 4) {this.splits = quarter;ev.push({type: 'split', part: quarter, t: now - this.t0});}
        if (dStart < this.startR && this.covered >= .9 && now - this.t0 > 60) {
          const t = now - this.t0, h = this.how, tot = h.foot + h.bike + h.other || 1, mode = h.bike / tot > .5 ? 'bike' : h.foot / tot > .5 ? 'foot' : 'other';
          ev.push({type: 'finish', t, mode});this.state = 'ready';
        }
      }
      return ev;
    }
  }
  const clock = t => {t = Math.max(0, t);const m = Math.floor(t / 60), s = t - m * 60;return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;};

  // ---------------- Diving ----------------
  // Phases: 'stand' (on the board: ✕ starts the run-up), 'run' (a marker runs along the board: ✕ again in the green at the edge),
  // 'air' (hold R2 to tuck: you turn fast; let go to open up and turn slowly), 'in' (under water) -> judged.
  const DIVE = {runT: 1.15, green: [.8, .96], tuck: 2.6 * TAU / 2, open: .38 * TAU / 2, ten: 10};
  class Dive {
    constructor(height, o = {}) {this.h = height;this.phase = 'stand';this.run = 0;this.take = 0;this.t = 0;this.y = height;this.f = 0;this.vy = 0;this.vf = 0;this.th = 0;this.tuck = false;this.springy = !!o.springboard;this.rot = 0;this.result = null;}
    get somersaults() {return Math.round(this.th / TAU * 2) / 2;}
    step(dt, inp) {// inp: {go (✕ pressed), hold (R2 / ✕ held)}
      const ev = [];
      if (this.phase === 'stand') {if (inp.go) {this.phase = 'run';this.run = 0;ev.push({type: 'run'});}return ev;}
      if (this.phase === 'run') {
        this.run += dt / DIVE.runT;
        if (inp.go || this.run >= 1.08) {
          const r = this.run, [g0, g1] = DIVE.green, mid = (g0 + g1) / 2;
          this.take = r > 1.05 ? .15 : r >= g0 && r <= g1 ? 1 - Math.abs(r - mid) / (g1 - g0) * .3 : clamp(1 - Math.abs(r - mid) * 2.6, .1, .85);
          this.phase = 'air';this.t = 0;this.vy = (this.springy ? 3.6 : 2.4) * (.55 + .45 * this.take);this.vf = 1.3;this.y = this.h;this.f = 0;
          ev.push({type: 'jump', take: this.take});
        }
        return ev;
      }
      if (this.phase === 'air') {
        this.t += dt;this.tuck = !!inp.hold;
        const w = (this.tuck ? DIVE.tuck : DIVE.open) * (.75 + .25 * this.take);this.th += w * dt;this.rot = w;
        this.vy -= G * dt;this.y += this.vy * dt;this.f += this.vf * dt;
        if (this.y <= 0) {this.phase = 'in';this.result = judge(this);ev.push({type: 'enter', result: this.result});}
      }
      return ev;
    }
  }
  // The judges: the entry angle (head first: straight down; feet first: straight up), the take-off, the turns, how open you were.
  // Five judges score 0–10 in halves; the best and the worst go; the three left × the difficulty.
  function judge(d, rnd = Math.random) {
    const a = ((d.th % TAU) + TAU) % TAU, head = Math.abs(a - Math.PI), feet = Math.min(a, TAU - a), headFirst = head < feet, err = Math.min(head, feet) * 180 / Math.PI;
    const turns = Math.round(d.th / TAU * 2) / 2, open = !d.tuck;
    const flop = err > 55;
    const dd = Math.round((1 + .18 * d.h + .45 * Math.max(0, Math.floor(d.th / TAU + .25)) + (headFirst ? .2 : 0)) * 10) / 10;
    const base = flop ? 1.5 : 10 - err / 5.5 - (1 - d.take) * 3 - (open ? 0 : 1.6);
    const scores = [];for (let i = 0; i < 5; i++) scores.push(clamp(Math.round((base + (rnd() - .5) * 1.4) * 2) / 2, 0, 10));
    const kept = scores.slice().sort((x, y) => x - y).slice(1, 4), points = Math.round(kept.reduce((s, v) => s + v, 0) * dd * 10) / 10;
    const label = flop ? 'Belly flop!' : err < 8 ? (headFirst ? 'Rip entry!' : 'Clean entry!') : err < 20 ? 'Good entry' : 'Splashy entry';
    return {scores, kept, dd, points, err: Math.round(err), turns, headFirst, flop, label};
  }

  // ---------------- The slide ----------------
  // A helix flume: from the top (centre cx, cs, radius r, height y0) down turns × 2π to y1, then a straight run-out of `out` m.
  function helix(o) {
    const {cx, cs, r = 3.5, y0 = 7, y1 = .6, turns = 2.25, a0 = 0, dir = 1, out = 6, step = .5} = o, pts = [];
    const arc = turns * TAU * r, n = Math.max(8, Math.ceil(arc / step));
    for (let k = 0; k <= n; k++) {const u = k / n, a = a0 + dir * u * turns * TAU;pts.push([cx + Math.cos(a) * r, cs + Math.sin(a) * r, y0 + (y1 - y0) * u]);}
    const [ex, es, ey] = pts[pts.length - 1], a1 = a0 + dir * turns * TAU, tx = -Math.sin(a1) * dir, ts = Math.cos(a1) * dir;
    for (let k = 1; k <= Math.ceil(out / step); k++) {const u = k * step;pts.push([ex + tx * u, es + ts * u, ey - .12 * Math.min(u, out) / out]);}
    return pts;
  }
  class Slide {
    constructor(pts) {this.P = pts;this.cum = [0];for (let k = 1; k < pts.length; k++) this.cum.push(this.cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));this.L = this.cum[this.cum.length - 1];this.d = 0;this.v = 1.2;this.done = false;this.top = 0;}
    at(d) {
      d = clamp(d, 0, this.L);let k = 1;while (k < this.cum.length - 1 && this.cum[k] < d) k++;
      const a = this.P[k - 1], b = this.P[k], u = (d - this.cum[k - 1]) / ((this.cum[k] - this.cum[k - 1]) || 1);
      return {x: a[0] + (b[0] - a[0]) * u, s: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u, dx: b[0] - a[0], ds: b[1] - a[1], dy: b[2] - a[2]};
    }
    step(dt) {
      const p = this.at(this.d), L = Math.hypot(p.dx, p.ds, p.dy) || 1, sinA = -p.dy / L;
      this.v = Math.max(.8, this.v + (G * sinA - .06 * this.v * this.v - .35) * dt);this.top = Math.max(this.top, this.v);
      this.d += this.v * dt;if (this.d >= this.L) {this.d = this.L;this.done = true;}
      return this.done ? [{type: 'splash', v: this.v}] : [];
    }
  }

  // ---------------- Fishing ----------------
  // where: r = Akerselva, f = the fjord, l = Sognsvann. kg: [small, usual, big]; months it bites well (0 = January).
  const FISH = [
    {id: 'orret', no: 'Ørret', en: 'Brown trout', where: 'rl', kg: [.2, .6, 3.5], fight: .5, months: [4, 5, 6, 7, 8, 9]},
    {id: 'laks', no: 'Laks', en: 'Atlantic salmon', where: 'r', kg: [2, 4.5, 12], fight: .95, months: [5, 6, 7, 8], rare: .18},
    {id: 'sjoorret', no: 'Sjøørret', en: 'Sea trout', where: 'rf', kg: [.5, 1.4, 6], fight: .7, months: [2, 3, 4, 5, 8, 9, 10]},
    {id: 'torsk', no: 'Torsk', en: 'Cod', where: 'f', kg: [.5, 1.8, 9], fight: .6, months: [0, 1, 2, 3, 9, 10, 11, 4, 5, 6, 7, 8]},
    {id: 'makrell', no: 'Makrell', en: 'Mackerel', where: 'f', kg: [.2, .45, 1.1], fight: .55, months: [5, 6, 7, 8]},
    {id: 'abbor', no: 'Abbor', en: 'Perch', where: 'l', kg: [.08, .25, 1.4], fight: .35, months: [3, 4, 5, 6, 7, 8, 9]},
    {id: 'gjedde', no: 'Gjedde', en: 'Pike', where: 'l', kg: [1, 3, 12], fight: .85, months: [2, 3, 4, 5, 6, 7, 8, 9, 10], rare: .25}
  ];
  const FISH_BY = Object.fromEntries(FISH.map(f => [f.id, f]));
  // A fish for this water and month: in season more often; a rare kind less often. rnd() in [0, 1).
  function pick(kind, month, rnd = Math.random) {
    const list = FISH.filter(f => f.where.includes(kind));if (!list.length) return null;
    const w = list.map(f => (f.months.includes(month) ? 1 : .15) * (f.rare || 1));let tot = w.reduce((a, b) => a + b, 0), r = rnd() * tot, i = 0;
    while (i < list.length - 1 && r > w[i]) {r -= w[i];i++;}
    const f = list[i], u = rnd(), [a, m, b] = f.kg;// most near the usual size, now and then a big one
    const kg = u < .8 ? a + (m - a) * Math.sqrt(u / .8) * 1.35 : m + (b - m) * Math.pow((u - .8) / .2, 2.2);
    return {id: f.id, kg: Math.round(clamp(kg, a, b) * 100) / 100};
  }
  // How long until a bite (s): shorter in season, in the morning and evening; winter slow.
  function biteWait(kind, month, hour, rnd = Math.random) {
    const winter = [11, 0, 1].includes(month), dusk = (hour >= 5 && hour <= 9) || (hour >= 18 && hour <= 22);
    return (5 + rnd() * 14) * (winter ? 1.8 : 1) * (dusk ? .7 : 1) * (kind === 'f' ? .85 : 1);
  }
  // The fishing round: 'ready' (hold R2 to wind up) -> 'charge' -> 'fly' -> 'wait' -> 'nibble' (do not strike yet!) -> 'bite'
  // (✕ to strike within the window) -> 'reel' (hold R2 to reel: keep the line tension out of the red) -> 'caught' | 'lost'.
  const ROD = {maxCast: 26, minCast: 5, chargeT: 1.1, strikeT: .95, snap: 1};
  class Fishing {
    constructor(o = {}) {this.kind = o.kind || 'r';this.month = o.month ?? 6;this.hour = o.hour ?? 12;this.rnd = o.rnd || Math.random;this.state = 'ready';this.power = 0;this.t = 0;this.dist = 0;this.fish = null;this.tension = 0;this.line = 0;this.surge = 0;this.why = '';this.maxCast = o.maxCast || ROD.maxCast;}
    step(dt, inp) {// inp: {hold (R2), strike (✕ pressed)}
      const ev = [], S = this.state;this.t += dt;
      if (S === 'ready') {if (inp.hold) {this.state = 'charge';this.power = 0;}}
      else if (S === 'charge') {
        if (inp.hold) this.power = Math.min(1, this.power + dt / ROD.chargeT);
        else {this.dist = ROD.minCast + (this.maxCast - ROD.minCast) * this.power;this.state = 'fly';this.t = 0;ev.push({type: 'cast', dist: this.dist});}
      } else if (S === 'fly') {if (this.t > .45 + this.dist / 40) {this.state = 'wait';this.t = 0;this.wait = biteWait(this.kind, this.month, this.hour, this.rnd);this.nibbles = this.rnd() < .6 ? 1 + Math.floor(this.rnd() * 2) : 0;ev.push({type: 'land'});}}
      else if (S === 'wait') {
        if (inp.strike) {ev.push({type: 'early'});this.reset();this.why = 'Too soon: nothing there.';return ev;}
        if (inp.hold) {this.dist = Math.max(0, this.dist - dt * 3);if (this.dist < 2) {this.reset();ev.push({type: 'in'});return ev;}}
        if (this.t > this.wait * (this.nibbles ? .55 : 1)) {this.state = this.nibbles ? 'nibble' : 'bite';this.t = 0;ev.push({type: this.nibbles ? 'nibble' : 'bite'});}
      } else if (S === 'nibble') {
        if (inp.strike) {ev.push({type: 'early'});this.reset();this.why = 'Too soon: the fish was only nibbling.';return ev;}
        if (this.t > .7) {this.nibbles--;this.state = this.nibbles > 0 ? 'nibble' : 'bite';this.t = 0;ev.push({type: this.nibbles > 0 ? 'nibble' : 'bite'});}
      } else if (S === 'bite') {
        if (inp.strike) {this.fish = pick(this.kind, this.month, this.rnd);const F = FISH_BY[this.fish.id];this.state = 'reel';this.t = 0;this.line = this.dist;this.tension = .35;this.energy = 4 + F.fight * 8 + this.fish.kg * 1.2;ev.push({type: 'hooked'});}
        else if (this.t > ROD.strikeT) {ev.push({type: 'missed'});this.reset();this.why = 'Too late: the fish took the bait and went.';}
      } else if (S === 'reel') {
        const F = FISH_BY[this.fish.id], pull = F.fight * (.6 + Math.min(1.5, this.fish.kg / 4));
        this.surge -= dt;if (this.surge <= 0) this.surge = this.energy > 0 ? 1.2 + this.rnd() * 2.2 : 3;
        const surging = this.surge < .9 && this.energy > 0;
        if (inp.hold) {this.line -= dt * (surging ? .4 : 2.4);this.tension += dt * (surging ? 1.15 * pull + .25 : .18 * pull - .05);}
        else {this.line += dt * (surging ? 2.2 * pull : .1);this.tension -= dt * (surging ? .15 : .55);}
        this.energy -= dt * (surging ? 1.4 : .6) * (inp.hold ? 1.2 : 1);
        this.tension = clamp(this.tension, 0, 1.2);
        if (this.tension >= ROD.snap) {ev.push({type: 'snap'});this.state = 'lost';this.why = 'Snap! The line broke: let go of R2 when the fish pulls.';this.t = 0;}
        else if (this.line > this.maxCast + 12) {ev.push({type: 'away'});this.state = 'lost';this.why = 'The fish ran off with all the line.';this.t = 0;}
        else if (this.line <= .5) {this.state = 'caught';this.t = 0;ev.push({type: 'caught', fish: this.fish});}
        this.surging = surging;
      } else if (S === 'caught' || S === 'lost') {if (this.t > 3 || inp.strike) {this.reset();}}
      return ev;
    }
    reset() {this.state = 'ready';this.t = 0;this.power = 0;this.dist = 0;this.fish = null;this.tension = 0;this.line = 0;}
  }

  // ---------------- The grill ----------------
  // A disposable grill: white coals after READY s, burns for LIFE s. A sausage cooks one side at a time: 1.0 = just right.
  const GRILL = {READY: 25, LIFE: 9 * 60, side: 32};
  const grillHeat = (age) => age < GRILL.READY ? 0 : age > GRILL.LIFE ? 0 : age > GRILL.LIFE - 60 ? (GRILL.LIFE - age) / 60 : 1;
  class Sausage {
    constructor() {this.side = [0, 0];this.down = 0;}
    step(dt, heat) {this.side[this.down] += dt * heat / GRILL.side;}
    turn() {this.down = 1 - this.down;}
    get look() {const m = Math.max(...this.side), lo = Math.min(...this.side);return m > 1.7 ? 'burnt' : lo >= .8 && m <= 1.35 ? 'done' : lo < .35 ? 'raw' : 'half';}
  }
  function quality(z) {const [a, b] = z.side, lo = Math.min(a, b), hi = Math.max(a, b);if (hi > 1.7) return 'burnt';if (lo >= .8 && hi <= 1.3) return 'perfect';if (lo >= .6 && hi <= 1.55) return 'good';return 'raw';}

  // ---------------- Saved ----------------
  const KEY = 'haarklous-water-v1';
  const newSave = () => ({v: 1, lap: {foot: 0, bike: 0, n: 0}, dive: {best: {}, n: 0}, slides: 0, fish: {log: {}, n: 0}, grill: {n: 0, perfect: 0}, swim: {m: 0, ice: 0}});
  function load(text) {
    let o = null;try {o = JSON.parse(text || 'null');} catch (e) {o = null;}
    const s = newSave();if (!o || typeof o !== 'object') return s;
    s.lap.foot = num(o.lap?.foot);s.lap.bike = num(o.lap?.bike);s.lap.n = num(o.lap?.n);
    for (const [h, p] of Object.entries(o.dive?.best || {})) s.dive.best[h] = num(p);s.dive.n = num(o.dive?.n);s.slides = num(o.slides);
    for (const [id, e] of Object.entries(o.fish?.log || {})) if (FISH_BY[id]) s.fish.log[id] = {n: num(e?.n), kg: num(e?.kg)};s.fish.n = num(o.fish?.n);
    s.grill.n = num(o.grill?.n);s.grill.perfect = num(o.grill?.perfect);s.swim.m = num(o.swim?.m);s.swim.ice = num(o.swim?.ice);
    return s;
  }
  const best = (a, b) => (a && b ? Math.min(a, b) : a || b);// lap times: the lower one that is not 0
  function merge(a, b) {
    const A = load(JSON.stringify(a)), B = load(JSON.stringify(b)), s = newSave();
    s.lap = {foot: best(A.lap.foot, B.lap.foot), bike: best(A.lap.bike, B.lap.bike), n: Math.max(A.lap.n, B.lap.n)};
    for (const h of new Set([...Object.keys(A.dive.best), ...Object.keys(B.dive.best)])) s.dive.best[h] = Math.max(A.dive.best[h] || 0, B.dive.best[h] || 0);
    s.dive.n = Math.max(A.dive.n, B.dive.n);s.slides = Math.max(A.slides, B.slides);
    for (const id of new Set([...Object.keys(A.fish.log), ...Object.keys(B.fish.log)])) {const x = A.fish.log[id] || {n: 0, kg: 0}, y = B.fish.log[id] || {n: 0, kg: 0};s.fish.log[id] = {n: Math.max(x.n, y.n), kg: Math.max(x.kg, y.kg)};}
    s.fish.n = Math.max(A.fish.n, B.fish.n);s.grill = {n: Math.max(A.grill.n, B.grill.n), perfect: Math.max(A.grill.perfect, B.grill.perfect)};
    s.swim = {m: Math.max(A.swim.m, B.swim.m), ice: Math.max(A.swim.ice, B.swim.ice)};
    return s;
  }
  function logFish(save, fish) {const e = save.fish.log[fish.id] || (save.fish.log[fish.id] = {n: 0, kg: 0}), isNew = !e.n, big = fish.kg > e.kg;e.n++;if (big) e.kg = fish.kg;save.fish.n++;return {isNew, biggest: big};}
  // The badges this save has earned (game-badges.js lists them; the game marks them with records.marks).
  function badges(save) {
    const out = [];if (save.lap.n > 0) out.push('sognsvann-lap');if (save.lap.foot && save.lap.foot < 15 * 60) out.push('sognsvann-run');
    if (save.swim.ice > 0) out.push('ice-bath');if (save.dive.best['10']) out.push('dive-10');if (Object.values(save.dive.best).some(p => p >= 60)) out.push('dive-judges');
    if (save.slides > 0) out.push('water-slide');if (save.fish.n > 0) out.push('fish-first');if (FISH.every(f => save.fish.log[f.id]?.n)) out.push('fish-all');
    if (Object.values(save.fish.log).some(e => e.kg >= 5)) out.push('fish-big');if (save.grill.perfect > 0) out.push('grill-perfect');
    return out;
  }

  // ---------------- Online: what others see ----------------
  // st.wf = [kind, ...]: 's' swimming [s, phase, crawl 0/1]; 'd' a dive [d, angle, tuck 0/1]; 'l' the slide [l];
  // 'f' fishing [f, rod state 0 ready 1 out 2 fighting, bobber x, y, z (world), bend 0..1]; 'b' on a diving board [b].
  const r2 = v => Math.round(v * 100) / 100;
  function netPose(kind, a = []) {return [kind, ...a.map(v => typeof v === 'number' ? r2(v) : v)];}
  function readPose(arr) {
    if (!Array.isArray(arr) || typeof arr[0] !== 'string') return null;const k = arr[0], n = i => num(arr[i]);
    if (k === 's') return {kind: 'swim', phase: n(1), crawl: !!n(2)};
    if (k === 'd') return {kind: 'dive', th: n(1), tuck: !!n(2)};
    if (k === 'l') return {kind: 'slide'};
    if (k === 'b') return {kind: 'board'};
    if (k === 'f') return {kind: 'fish', state: n(1), bob: arr.length >= 5 ? [n(2), n(3), n(4)] : null, bend: n(5)};
    return null;
  }
  // st.gr = [grill place index, lit at (lobby clock, s), sausages on it (0–4), how done 0..1 each (×10, rounded)]
  function grillNet(spot, litAt, sausages) {return [spot, Math.round(litAt), sausages.length, ...sausages.map(z => Math.round(Math.min(2, Math.max(...z.side)) * 10))];}
  function readGrill(arr) {if (!Array.isArray(arr) || arr.length < 3) return null;const n = clamp(num(arr[2]) | 0, 0, 4);return {spot: num(arr[0]) | 0, litAt: num(arr[1]), sausages: Array.from({length: n}, (_, i) => num(arr[3 + i]) / 10)};}

  return {MONTH_SEASON, seasonOf, waterTemp, frognerOpen, cold, SWIM, Swimmer, Lap, clock, DIVE, Dive, judge, helix, Slide, FISH, FISH_BY, pick, biteWait, ROD, Fishing,
    GRILL, grillHeat, Sausage, quality, KEY, newSave, load, merge, logFish, badges, netPose, readPose, grillNet, readGrill};
});

/* Fornebu, the old airport (issue #250, ideas 10 and 24): the drag strip on the old runway's line, the stunt ground and the
 * drift school. The rules and the places; pure, Node-tested (tests/fornebu.test.cjs). The browser part is game-fornebu.js.
 *
 * Places (local metres: x east, s south), measured in the map data (west-data.js + fjord-data.js; the test checks them):
 *   STRIP   the drag strip: 12 m wide and 580 m long in Nansenparken, on the line of the old main runway 06/24 (bearing 58°,
 *           within 15 m of the line through the preserved touchdown zone at -9988, 5207). It is the longest free straight
 *           there (no building, tree or water within 6 m of the middle for 670 m) and nearly flat (3 m over the first 430 m).
 *           Two lanes (left / right of the middle), the start line 24 m from the south-west end, the finish 402.34 m on.
 *   LOT     "Telenor Arena grusplass", the gravel car park by the arena (32,822 m²): the drift school. Parked cars are kept
 *           out of it (keepClear), so the lessons have room.
 *   STUNT   the building-site ground between Forneburingen and Nansenparken: a long jump into the pit (the ground falls
 *           about 2 m), a table top and a small kicker, and a gymkhana course on the flat part.
 *   A frame F = {o: [x, s], d: [ux, us]} (d a unit vector); at(F, f, w) is the point f metres along d and w metres to the
 *   right of it (right = [-us, ux]); fw(F, x, s) -> {f, w} the other way.
 *
 * Drag strip:
 *   stage(d) -> {pre, stage, out} for the front of the vehicle d metres past the start line (pre-stage 1.2 m before the line,
 *     stage within 0.45 m of it, out = rolled more than 0.5 m over it).
 *   schedule(me, other) -> the lobby time of the green light or null. me / other = {armed, staged, since} (since = the lobby
 *     time in seconds the lane was staged). Alone: 1 s after staging the three ambers come 0.5 s apart, then green. Two lanes:
 *     the same, counted from the later of the two (every computer gets the same time from the lobby clock).
 *   bulbs(now, green, lane) -> bit mask (B.PRE, B.STAGE, B.A1, B.A2, B.A3, B.GREEN, B.RED) for one lane of the tree;
 *     lane = {pre, stage, moved (time or null), foul}.
 *   new DragRun(green); run.update(t, d) -> events ['go', '60', '8', '4', 'done']; run.result() -> {rt, et60, et8, et4, kmh,
 *     foul}. The clock starts when the vehicle has moved 5 cm (the reaction time is that moment less green; moving before
 *     green is a red light). The 60 ft, 1/8 and 1/4 mile times are from then; the end speed is over the last 66 ft (20.1 m).
 *   winner(a, b) -> 0 | 1 | -1 (the first past the line: reaction + ET; a red light loses).
 *   Ghost: packGhost(list of d every 0.1 s from green) / unpackGhost(text) / ghostD(g, t).
 * Drift school:
 *   LESSONS [{id, name, how, time, zones [{c, r0, r1, area}], clips [{p, r, pts}], cones [[x, s]], trans, medal [b, s, g]}];
 *   the last one is the exam (every lesson's zones and clips, 75 s; passed with silver and 250 points in each lesson's area).
 *   new DriftJudge(lesson); judge.update(dt, car) -> events [{k: 'clip' | 'trans' | 'cone', pts}]; car = {x, s, slip (rad),
 *   speed (m/s), airborne, hx, hs (unit heading), hl, hw (half length / width)}. Points: angle (degrees) × speed (km/h) ×
 *   seconds × 0.15 (the street drift score's rate) while sliding (over 11.5° at over 18 km/h) inside a zone, + clips (passing
 *   a clip marker while sliding over 15°), + transitions (the slide changes side within 2 s, in a zone), − 100 a cone hit.
 *   judge.done, judge.score, judge.areas (points per lesson area), medal(lesson, score), passed(lesson, judge).
 * Stunt ground:
 *   RAMPS [{id, F, W, prof [[f, h], ...]}], rampH(ramp, f) (height on the profile), rampAt(x, s) -> {ramp, f, w, h} | null.
 *   JUMP {F (f = 0 at the lip, along the jump), land}; new JumpMeter(); meter.update(t, {x, s}, airborne, speed) -> {dist} once
 *     a vehicle that left the kicker's lip lands (the distance along the jump from the lip).
 *   GYM {F, gate, slalom [f], turn, box, cones [[f, w]], par}; new GymRun(); run.update(dt, car) -> events; run.time (with
 *     penalties: 2 s a cone hit, 5 s a slalom cone passed on the wrong side), run.done (stopped in the box after the turn).
 * Saved: KEY = 'haarklous-fornebu-v1' {v: 1, drag: {et, rt, kmh, runs, veh} (ms, ms, km/h), jump: {best (cm), n},
 *   gym: {best (cs), runs}, drift: {l1..l4, exam} (points), dip (1 = the diploma)}; load / save / merge (the better of each).
 *   GHOST_KEY = 'haarklous-fornebu-ghost-v1' (this browser only).
 * Lobby: netBest(saved) -> st.fz = [drag ms, jump cm, gym cs, exam, l1, l2, l3, l4]; lobbyBest(list) -> [{v, name}] per index.
 * keepClear(x, s): the parked vehicles kept away (the lot, the strip, the stunt ground); trafficBoxes() the same as boxes for
 *   the moving traffic (no cars or walkers there); pay*(…) -> kroner.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.FornebuSport = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-fornebu-v1', GHOST_KEY = 'haarklous-fornebu-ghost-v1';
  const MILE = 1609.344, D60 = 18.288, D8 = MILE / 8, D4 = MILE / 4, TRAP = 20.117;
  const unit = (x, s) => {const L = Math.hypot(x, s);return [x / L, s / L];};
  const frame = (o, d) => ({o, d: unit(d[0], d[1])});
  const at = (F, f, w) => [F.o[0] + F.d[0] * f - F.d[1] * w, F.o[1] + F.d[1] * f + F.d[0] * w];
  const fw = (F, x, s) => {const dx = x - F.o[0], ds = s - F.o[1];return {f: dx * F.d[0] + ds * F.d[1], w: -dx * F.d[1] + ds * F.d[0]};};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- The drag strip ----------
  // The old runway 06/24 runs at a bearing of 58° (the touchdown zone's long side): d = [sin 58°, -cos 58°] (north = -s).
  const STRIP = {F: frame([-9176, 4713.8], [0.848048, -0.529919]), len: 580, start: 24, half: 6, lanes: [-2.75, 2.75], laneW: 4.6};
  STRIP.finish = STRIP.start + D4;
  const B = {PRE: 1, STAGE: 2, A1: 4, A2: 8, A3: 16, GREEN: 32, RED: 64};
  const HOLD = 1, AMBER = .5;
  const laneOf = w => w < 0 ? 0 : 1;
  function stage(d) {return {pre: d >= -1.2 && d <= .5, stage: d >= -.45 && d <= .5, out: d > .5};}
  function schedule(me, other) {
    if (!me || !me.staged) return null;
    if (other && other.armed && !other.staged) return null;
    const t = Math.max(me.since, other && other.armed && other.staged ? other.since : -Infinity);
    return Math.round((t + HOLD + 3 * AMBER) * 1000) / 1000;
  }
  function bulbs(now, green, lane) {
    let m = 0;const L = lane || {};
    const gone = L.moved !== null && L.moved !== undefined;
    if (!gone || now - L.moved < .3) {if (L.pre) m |= B.PRE;if (L.stage) m |= B.STAGE;}
    if (green !== null && green !== undefined) {
      const k = now - (green - 3 * AMBER);
      if (k >= 0 && k < AMBER) m |= B.A1;else if (k >= AMBER && k < 2 * AMBER) m |= B.A2;else if (k >= 2 * AMBER && k < 3 * AMBER) m |= B.A3;
      if (L.foul && gone && now >= Math.min(L.moved, green)) m |= B.RED;
      else if (now >= green && now - green < 4) m |= B.GREEN;
    } else if (L.foul && gone) m |= B.RED;
    return m;
  }
  class DragRun {
    constructor(green) {this.green = green === undefined ? null : green;this.d0 = null;this.moved = null;this.foul = false;this.rt = null;this.t = {};this.prev = null;this.done = false;this.kmh = 0;}
    // t: the lobby clock (s); d: the vehicle's front, metres past the start line.
    update(t, d) {
      const ev = [];if (this.done) return ev;
      if (this.d0 === null) this.d0 = d;
      if (this.moved === null) {
        if (d > this.d0 + .05) {
          // (between two frames: when it passed d0 + 0.15)
          const p = this.prev, tm = p && d > p.d ? p.t + (t - p.t) * clamp((this.d0 + .05 - p.d) / (d - p.d), 0, 1) : t;
          this.moved = tm;this.foul = this.green === null || tm < this.green;this.rt = this.green === null ? null : tm - this.green;ev.push('go');
        } else this.d0 = Math.min(this.d0, d);
      }
      if (this.moved !== null && this.prev) {
        const p = this.prev;
        for (const [k, dist] of [['60', D60], ['8', D8], ['trap', D4 - TRAP], ['4', D4]]) {
          if (this.t[k] === undefined && p.d < dist && d >= dist) {const tc = p.t + (t - p.t) * (dist - p.d) / (d - p.d);this.t[k] = tc - this.moved;if (k !== 'trap') ev.push(k);}
        }
        if (this.t['4'] !== undefined) {this.done = true;this.kmh = TRAP / Math.max(.05, this.t['4'] - this.t.trap) * 3.6;ev.push('done');}
      }
      this.prev = {t, d};
      return ev;
    }
    elapsed(t) {return this.moved === null ? 0 : (this.done ? this.t['4'] : t - this.moved);}
    result() {return {rt: this.rt, et60: this.t['60'] ?? null, et8: this.t['8'] ?? null, et4: this.t['4'] ?? null, kmh: this.done ? Math.round(this.kmh * 10) / 10 : null, foul: this.foul};}
  }
  // Who won: the first past the finish line (reaction + ET); a red light loses; -1 = no winner yet / none.
  function winner(a, b) {
    const ok = r => r && Number.isFinite(r.et4) && !r.foul, sum = r => (r.rt || 0) + r.et4;
    if (ok(a) && ok(b)) return sum(a) <= sum(b) ? 0 : 1;
    if (ok(a) && b && (b.foul || Number.isFinite(b.et4))) return 0;
    if (ok(b) && a && (a.foul || Number.isFinite(a.et4))) return 1;
    return -1;
  }
  // The ghost of the best run: the front's distance past the start line every 0.1 s from green, in centimetres as base-36
  // differences ('.' separated).
  const GSTEP = .1;
  function packGhost(list) {const out = [];let p = 0;for (const d of list) {const c = Math.round(d * 100);out.push((c - p).toString(36));p = c;}return out.join('.');}
  function unpackGhost(text) {
    if (typeof text !== 'string' || !text) return null;const a = text.split('.'), d = new Float32Array(a.length);let p = 0;
    for (let i = 0; i < a.length; i++) {const v = parseInt(a[i], 36);if (!Number.isFinite(v)) return null;p += v;d[i] = p / 100;}
    return d;
  }
  function ghostD(g, t) {if (!g || !g.length) return null;const k = clamp(t / GSTEP, 0, g.length - 1), i = Math.floor(k), j = Math.min(g.length - 1, i + 1);return g[i] + (g[j] - g[i]) * (k - i);}

  // ---------- The drift school (Telenor Arena grusplass) ----------
  const LOT = [[-8733, 3995], [-8707, 3991], [-8683, 3978], [-8581, 3846], [-8633, 3811], [-8676, 3768], [-8702, 3756], [-8764, 3774], [-8791, 3790], [-8784, 3889], [-8762, 4011]];
  const SCHOOL = {sign: [-8722, 3952], exam: [-8722, 3940], centre: [-8700, 3880]};
  const ring = (c, n, r, a0 = 0) => Array.from({length: n}, (_, i) => [Math.round((c[0] + Math.cos(a0 + i * 2 * Math.PI / n) * r) * 10) / 10, Math.round((c[1] + Math.sin(a0 + i * 2 * Math.PI / n) * r) * 10) / 10]);
  const L3C = [-8690, 3880], L4 = [[-8705, 3800], [-8683, 3814], [-8661, 3828], [-8639, 3842]];
  const LESSONS = [
    {id: 'l1', name: 'Round the cone', how: 'Slide round the cone and hold it: throttle and steering into the turn keep the slide going.', time: 30,
      zones: [{c: [-8752, 3818], r0: 3.5, r1: 22, area: 0}], clips: [], cones: [[-8752, 3818]], trans: 0, medal: [1200, 2600, 4000]},
    {id: 'l2', name: 'Figure of eight', how: 'Slide round one cone, flick the car through the middle and slide round the other the other way.', time: 35,
      zones: [{c: [-8755, 3864], r0: 3.5, r1: 18, area: 1}, {c: [-8755, 3904], r0: 3.5, r1: 18, area: 1}], clips: [{p: [-8755, 3884], r: 4, pts: 100}],
      cones: [[-8755, 3864], [-8755, 3904]], trans: 250, medal: [1300, 2800, 4300]},
    {id: 'l3', name: 'The long sweeper', how: 'A long steady slide round the big circle: brush past the red-and-white inside poles and swing wide at the outside flags.', time: 35,
      zones: [{c: L3C, r0: 15, r1: 33, area: 2}], clips: [...ring(L3C, 3, 16.5, .3).map(p => ({p, r: 4, pts: 150})), ...ring(L3C, 2, 30.5, 1.35).map(p => ({p, r: 4.5, pts: 200}))],
      cones: ring(L3C, 10, 13.5), poles: [...ring(L3C, 3, 16.5, .3), ...ring(L3C, 2, 30.5, 1.35)], trans: 0, medal: [1500, 3200, 4800]},
    {id: 'l4', name: 'Transitions', how: 'Slide past each cone on alternate sides: swing the back out one way, then the other (a transition).', time: 30,
      zones: L4.map(c => ({c, r0: 1.5, r1: 12, area: 3})), clips: L4.map(p => ({p, r: 6, pts: 120})), cones: L4, trans: 200, medal: [1000, 2200, 3500]}
  ];
  LESSONS.push({id: 'exam', name: 'Final exam', how: 'Every lesson in one go: score in all four areas (250 points in each) and get silver or better for the diploma.', time: 75,
    zones: LESSONS.flatMap(l => l.zones), clips: LESSONS.flatMap(l => l.clips), cones: LESSONS.flatMap(l => l.cones), poles: [], trans: 200, medal: [4000, 7000, 10500], exam: true});
  const DEG = 180 / Math.PI;
  function inZone(z, x, s) {const d = Math.hypot(x - z.c[0], s - z.c[1]);return d >= z.r0 && d <= z.r1;}
  // A cone (radius 0.25) is hit when it is inside the vehicle's box (half length / width, + 0.25).
  function hitsBox(car, c) {
    const dx = c[0] - car.x, ds = c[1] - car.s, a = dx * car.hx + ds * car.hs, b = -dx * car.hs + ds * car.hx;
    return Math.abs(a) < (car.hl || 2.1) + .25 && Math.abs(b) < (car.hw || .9) + .25;
  }
  class DriftJudge {
    constructor(lesson) {
      this.L = lesson;this.t = 0;this.score = 0;this.done = false;this.side = 0;this.sideT = -9;this.armed = lesson.clips.map(() => true);
      this.hits = new Set();this.areas = [0, 0, 0, 0];this.sliding = 0;
    }
    update(dt, car) {
      const ev = [];if (this.done) return ev;
      this.t += dt;if (this.t >= this.L.time) {this.done = true;ev.push({k: 'done'});return ev;}
      const a = Math.abs(car.slip || 0), V = Math.abs(car.speed || 0), sliding = a > .2 && V > 5 && !car.airborne;
      const z = this.L.zones.find(q => inZone(q, car.x, car.s));
      if (sliding && z) {const p = a * DEG * V * 3.6 * dt * .15;this.score += p;this.areas[z.area] += p;this.sliding += dt;}
      if (sliding && a > .25) {
        const sd = Math.sign(car.slip);
        if (this.side && sd !== this.side && this.t - this.sideT < 2 && z && this.L.trans) {this.score += this.L.trans;this.areas[z.area] += this.L.trans;ev.push({k: 'trans', pts: this.L.trans});}
        this.side = sd;this.sideT = this.t;
      }
      this.L.clips.forEach((c, i) => {
        const d = Math.hypot(car.x - c.p[0], car.s - c.p[1]);
        if (d < c.r) {if (this.armed[i] && sliding && a > .26) {this.armed[i] = false;this.score += c.pts;const q = this.L.zones.find(zz => inZone(zz, c.p[0], c.p[1])) || this.L.zones[0];this.areas[q.area] += c.pts;ev.push({k: 'clip', pts: c.pts, i});}}
        else if (d > c.r + 5) this.armed[i] = true;
      });
      this.L.cones.forEach((c, i) => {if (!this.hits.has(i) && hitsBox(car, c)) {this.hits.add(i);this.score = Math.max(0, this.score - 100);ev.push({k: 'cone', pts: -100, i});}});
      return ev;
    }
    get left() {return Math.max(0, this.L.time - this.t);}
  }
  const medal = (L, pts) => pts >= L.medal[2] ? 'gold' : pts >= L.medal[1] ? 'silver' : pts >= L.medal[0] ? 'bronze' : '';
  function passed(L, j) {return !!L.exam && j.score >= L.medal[1] && j.areas.every(v => v >= 250);}

  // ---------- The stunt ground ----------
  const curve = (L, H, p, n = 7) => Array.from({length: n + 1}, (_, i) => [Math.round((-L + L * i / n) * 100) / 100, Math.round(H * Math.pow(i / n, p) * 1000) / 1000]);
  const JUMP = {F: frame([-8893, 4145], [-1, 0]), land: 80, approach: 100};
  const RAMPS = [
    {id: 'kicker', name: 'long-jump kicker', F: JUMP.F, W: 5, prof: curve(7, 1.4, 1.8)},
    {id: 'table', name: 'table top', F: frame([-8940, 4022], [1, 0]), W: 5, prof: [[-8.5, 0], [-2.5, 1], [2.5, 1], [8.5, 0]]},
    {id: 'kick2', name: 'small kicker', F: frame([-8930, 4042], [1, 0]), W: 4.5, prof: curve(5, .8, 1.6, 5)}
  ];
  function rampH(r, f) {
    const P = r.prof;if (f < P[0][0] || f > P[P.length - 1][0]) return null;
    for (let i = 1; i < P.length; i++) if (f <= P[i][0]) {const a = P[i - 1], b = P[i];return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0] || 1);}
    return P[P.length - 1][1];
  }
  function rampAt(x, s) {
    for (const r of RAMPS) {const q = fw(r.F, x, s);if (Math.abs(q.w) > r.W / 2) continue;const h = rampH(r, q.f);if (h !== null) return {ramp: r, f: q.f, w: q.w, h};}
    return null;
  }
  class JumpMeter {
    constructor() {this.state = 0;this.prevF = null;this.t0 = 0;}
    update(t, p, airborne, speed) {
      const q = fw(JUMP.F, p.x, p.s), out = null;
      if (this.state === 0 && this.prevF !== null && this.prevF < 0 && q.f >= 0 && Math.abs(q.w) < 3 && speed > 5) {this.state = 1;this.t0 = t;}
      else if (this.state === 1) {if (airborne) this.state = 2;else if (t - this.t0 > .5 || q.f > 4) this.state = 0;}
      else if (this.state === 2 && !airborne) {this.state = 0;this.prevF = q.f;return {dist: Math.round(Math.max(0, q.f) * 100) / 100, w: q.w};}
      this.prevF = q.f;return out;
    }
  }
  // The gymkhana: through the gate, a slalom of five cones (pass the first on its right, then alternate), round the turn cone,
  // back along the left and stop in the box. f along the course, w to its right (local).
  // (10 m south of Forneburingen's carriageway: the start was on the street, issue #250 with moving traffic, #261)
  const GYM = {F: frame([-9028, 4047.8], [.2, .98]), gate: {f: 0, w: 5}, slalom: [12, 24, 36, 48, 60], turn: 76, box: {f0: 4, f1: 11, w0: -12.5, w1: -7.5},
    par: {gold: 26, silver: 32, bronze: 40}};
  GYM.cones = [[0, -5], [0, 5], ...GYM.slalom.map(f => [f, 0]), [GYM.turn, 0], [GYM.box.f0, GYM.box.w0], [GYM.box.f0, GYM.box.w1], [GYM.box.f1, GYM.box.w0], [GYM.box.f1, GYM.box.w1]];
  GYM.start = {f: -6, w: 0};
  class GymRun {
    constructor() {this.t = 0;this.pen = 0;this.started = false;this.next = 0;this.back = false;this.done = false;this.hits = new Set();this.missed = 0;this.prevF = null;this.still = 0;}
    get time() {return this.t + this.pen;}
    update(dt, car) {
      const ev = [], q = fw(GYM.F, car.x, car.s);if (this.done) return ev;
      if (!this.started) {if (this.prevF !== null && this.prevF < 0 && q.f >= 0) {this.started = true;ev.push('go');}}
      else this.t += dt;
      if (this.started && !this.back) {
        const cf = GYM.slalom[this.next];
        if (cf !== undefined && this.prevF !== null && this.prevF < cf && q.f >= cf) {const want = this.next % 2 ? -1 : 1;if (Math.sign(q.w) !== want) {this.pen += 5;this.missed++;ev.push('miss');}this.next++;}
        if (q.f > GYM.turn + 1.5) {this.back = true;this.next = GYM.slalom.length;ev.push('turn');}
      }
      // cones: 2 s each, once
      const box = {x: car.x, s: car.s, hx: car.hx, hs: car.hs, hl: car.hl, hw: car.hw};
      GYM.cones.forEach((c, i) => {if (!this.hits.has(i)) {const p = at(GYM.F, c[0], c[1]);if (hitsBox(box, p)) {this.hits.add(i);this.pen += 2;ev.push('cone');}}});
      if (this.back && q.f >= GYM.box.f0 && q.f <= GYM.box.f1 && q.w >= GYM.box.w0 && q.w <= GYM.box.w1 && Math.abs(car.speed) < .5) {this.still += dt;if (this.still > .3) {this.done = true;ev.push('done');}} else this.still = 0;
      this.prevF = q.f;return ev;
    }
  }
  const gymMedal = sec => sec <= GYM.par.gold ? 'gold' : sec <= GYM.par.silver ? 'silver' : sec <= GYM.par.bronze ? 'bronze' : '';

  // ---------- Parked vehicles kept away ----------
  function inRing(x, s, R) {let c = false;for (let i = 0, j = R.length - 1; i < R.length; j = i++) {const a = R[i], b = R[j];if ((a[1] > s) !== (b[1] > s) && x < (b[0] - a[0]) * (s - a[1]) / (b[1] - a[1]) + a[0]) c = !c;}return c;}
  function keepClear(x, s) {
    const q = fw(STRIP.F, x, s);if (q.f > -12 && q.f < STRIP.len + 10 && Math.abs(q.w) < STRIP.half + 3) return true;
    if (x > -8800 && x < -8570 && s > 3745 && s < 4020 && inRing(x, s, LOT)) return true;
    const j = fw(JUMP.F, x, s);if (j.f > -JUMP.approach && j.f < JUMP.land + 5 && Math.abs(j.w) < 9) return true;
    const g = fw(GYM.F, x, s);if (g.f > -11 && g.f < GYM.turn + 8 && g.w > -16 && g.w < 9) return true;
    for (const r of RAMPS) {const p = fw(r.F, x, s);if (p.f > r.prof[0][0] - 4 && p.f < r.prof[r.prof.length - 1][0] + 4 && Math.abs(p.w) < r.W / 2 + 3) return true;}
    return false;
  }
  // Boxes for the moving traffic's keepOut hook (game-traffic.js / traffic.js build: local {x0, x1, s0, s1}; a lane or a
  // pavement with a point inside one is left out): the 8 m squares whose middle is in keepClear, joined along each row.
  // About 60 boxes; worked out once.
  let boxes = null;
  function trafficBoxes(cell = 8) {
    if (boxes && cell === 8) return boxes;const out = [], X0 = -9300, X1 = -8500, S0 = 3700, S1 = 4800;
    for (let s = S0; s < S1; s += cell) {
      let run = null;
      for (let x = X0; x <= X1; x += cell) {
        if (x < X1 && keepClear(x + cell / 2, s + cell / 2)) {if (!run) run = {x0: x, x1: x + cell, s0: s, s1: s + cell};else run.x1 = x + cell;}
        else if (run) {out.push(run);run = null;}
      }
    }
    if (cell === 8) boxes = out;return out;
  }

  // ---------- The strip's ground profile ----------
  // The strip lies over the ground smoothed along it: m[i] = the highest ground across the strip at sample i, then a running
  // mean over ±win samples; the surface is never under the ground (max of the two), so hollows are filled and bumps eased.
  function profile(m, win = 6) {
    const n = m.length, out = new Float32Array(n);
    for (let i = 0; i < n; i++) {let a = 0, k = 0;for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) {a += m[j];k++;}out[i] = Math.max(m[i], a / k);}
    return out;
  }

  // ---------- Saved ----------
  const pos = v => Number.isFinite(+v) && +v > 0 ? Math.round(+v) : 0;
  function load(text) {
    let o = null;try {o = typeof text === 'string' ? JSON.parse(text) : text;} catch {}
    o = o && typeof o === 'object' ? o : {};const g = k => o[k] && typeof o[k] === 'object' ? o[k] : {};
    const dr = g('drag'), jp = g('jump'), gy = g('gym'), df = g('drift'), drift = {};
    for (const L of LESSONS) drift[L.id] = pos(df[L.id]);
    return {drag: {et: pos(dr.et), rt: Number.isFinite(+dr.rt) ? Math.round(+dr.rt) : 0, kmh: pos(dr.kmh), runs: pos(dr.runs), veh: typeof dr.veh === 'string' ? dr.veh.slice(0, 40) : ''},
      jump: {best: pos(jp.best), n: pos(jp.n)}, gym: {best: pos(gy.best), runs: pos(gy.runs)}, drift, dip: o.dip ? 1 : 0};
  }
  const save = s => JSON.stringify({v: 1, ...s});
  function merge(a, b) {
    const A = load(a), B2 = load(b), out = load('{}');
    const better = (x, y) => x && (!y || x <= y);
    out.drag = better(A.drag.et, B2.drag.et) ? {...A.drag} : {...B2.drag};out.drag.runs = Math.max(A.drag.runs, B2.drag.runs);
    out.jump = {best: Math.max(A.jump.best, B2.jump.best), n: Math.max(A.jump.n, B2.jump.n)};
    out.gym = {best: better(A.gym.best, B2.gym.best) ? A.gym.best : B2.gym.best, runs: Math.max(A.gym.runs, B2.gym.runs)};
    for (const L of LESSONS) out.drift[L.id] = Math.max(A.drift[L.id], B2.drift[L.id]);
    out.dip = A.dip || B2.dip ? 1 : 0;
    return save(out);
  }
  const hasProgress = s => {const o = load(s);return !!(o.drag.runs || o.jump.n || o.gym.runs || Object.values(o.drift).some(Boolean));};
  // ---------- Lobby ----------
  const FZ = ['drag', 'jump', 'gym', 'exam', 'l1', 'l2', 'l3', 'l4'], LOWER = [true, false, true, false, false, false, false, false];
  function netBest(s) {return [s.drag.et, s.jump.best, s.gym.best, s.drift.exam, s.drift.l1, s.drift.l2, s.drift.l3, s.drift.l4].map(v => v || 0);}
  function lobbyBest(list) {
    const out = FZ.map(() => null);
    for (const r of list || []) {
      const z = r && r.st && Array.isArray(r.st.fz) ? r.st.fz : null;if (!z) continue;
      FZ.forEach((k, i) => {const v = Math.round(+z[i]);if (!(Number.isFinite(v) && v > 0)) return;const o = out[i];if (!o || (LOWER[i] ? v < o.v : v > o.v)) out[i] = {v, name: String(r.name || 'Player').slice(0, 24)};});
    }
    return out;
  }
  // ---------- Pay ----------
  const payDrag = (res, best, won) => !res || res.foul || !Number.isFinite(res.et4) ? 0 : 20 + (!best || res.et4 * 1000 < best ? 30 : 0) + (won ? 40 : 0);
  const payLesson = (L, pts, best) => {const m = medal(L, pts);return (m === 'gold' ? 100 : m === 'silver' ? 60 : m === 'bronze' ? 30 : 0) * (L.exam ? 2 : 1) + (pts > (best || 0) && m ? 20 : 0);};
  const payJump = (dist, best) => dist < 15 ? 0 : Math.min(60, Math.floor(dist)) + (dist * 100 > (best || 0) ? 20 : 0);
  const payGym = (sec, best) => {const m = gymMedal(sec);return (m === 'gold' ? 150 : m === 'silver' ? 80 : m === 'bronze' ? 40 : 10) + (!best || sec * 100 < best ? 25 : 0);};
  const fmt = (sec, n = 3) => Number.isFinite(sec) ? sec.toFixed(n) : '–';

  return {KEY, GHOST_KEY, D60, D8, D4, TRAP, B, HOLD, AMBER, GSTEP, STRIP, LOT, SCHOOL, LESSONS, JUMP, RAMPS, GYM, FZ,
    frame, at, fw, laneOf, stage, schedule, bulbs, DragRun, winner, packGhost, unpackGhost, ghostD, inZone, hitsBox, DriftJudge, medal, passed,
    rampH, rampAt, JumpMeter, GymRun, gymMedal, inRing, keepClear, trafficBoxes, profile, load, save, merge, hasProgress, netBest, lobbyBest,
    payDrag, payLesson, payJump, payGym, fmt};
});

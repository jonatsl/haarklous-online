/* Ski jumping on Holmenkollbakken (issue #193): the hill, the physics of the in-run, the take-off, the flight and the landing,
 * and the scoring. Pure (Node-tested in tests/skijump.test.cjs); game-skijump.js puts it in the world.
 * The frame of the jump: d = metres along the hill's axis from the take-off edge (+ down the hill, horizontal), y = metres up from
 * the edge, o = metres to the right of the axis looking down the hill.
 * The hill: the real landing hill and out-run from Kartverket's terrain model (HOLMENKOLLEN.jump.prof, tools/make-holmenkollen.py),
 * the take-off table 3 m over the knoll; the in-run from the hill's certificate values (skisprungschanzen.com: in-run 90.35 m at
 * 36°, take-off table 6.6 m at 11°, speed about 94.7 km/h; HS 134, K 120), transition radius 105 m (FIS norm for this speed).
 * SkiJump.hill(J) -> {groundY(d), slope(d) (radians, + = falling), arcAt(d) (official distance: along the profile from d 0),
 *   dAtArc(m), K, HS, Kd, HSd, inrun: {length, at(sb) -> {d, y, a (radians below horizontal), r (radius or Infinity)},
 *   gateSb(g), gates, refGate}}; sb = metres along the in-run up from the edge.
 * SkiJump.Jump(hill, {rng, seed, wind(t)}) -> a jump: start(gate, seed), step(dt, input) -> events; input {crouch 0..1, balance -1..1 (left / right
 *   on the in-run), lean -1..1 (+ = forward over the skis), vee 0..1 (open the V), roll -1..1, takeoff (pressed), land: 'telemark' |
 *   'two' (pressed), brake 0..1}; state: phase 'bar' | 'inrun' | 'air' | 'landed' | 'fall' | 'done', d, y, o, v (in-run / out-run speed),
 *   vd, vy, vo (air), alpha (deg, angle of attack), vee (deg), rollDeg, crouch, wind {head, side}, result (after the landing).
 * SkiJump.score({dist, style, wind, gateDiff}) -> points; SkiJump.judges(flight, rng) -> five marks; SkiJump.WIND / GATE factors.
 * SkiJump.Wind(seed) -> {at(t) -> {head, side}} gentle changes and gusts.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports, api = factory(node ? require('./ski-kit.js') : root.SkiKit);
  if (node) module.exports = api;
  else root.SkiJump = api;
})(typeof window === 'undefined' ? globalThis : window, function (Kit) {
  'use strict';
  const G = 9.81, RAD = Math.PI / 180, RHO = 1.15, MASS = 72;// air (cold, 370 m), the jumper with skis, suit and helmet
  const TABLE = 3.0, K = 120, HS = 134, METER = 1.8;// take-off table height over the knoll; distance points per metre (large hill)
  // FIS compensation for this hill: points per m/s of head wind (tail wind × 1.21) and per gate step (0.8 m of in-run).
  const WIND = {head: 9.72, tail: 11.76}, GATE = {step: .8, points: 5.8};
  const INRUN = {length: 90.35, angle: 36, table: 6.6, takeoff: 11, r1: 105, gates: 20, gateStep: .8, refGate: 16};
  const CERT = {b0: 14, bP: 36, dP: 60, bL: 33.2, dL: 112, r2: 95};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function hill(J) {
    const step = J.step, d0 = J.d0, prof = J.prof.map(v => v / 100 - TABLE), n = prof.length, dEnd = d0 + (n - 1) * step;
    // Monotone cubic (Catmull-Rom) through the samples: the ground and its slope are smooth.
    const at = d => {
      const f = clamp((d - d0) / step, 0, n - 1.0001), i = Math.floor(f), t = f - i;
      const p0 = prof[Math.max(0, i - 1)], p1 = prof[i], p2 = prof[Math.min(n - 1, i + 1)], p3 = prof[Math.min(n - 1, i + 2)];
      return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    };
    // The landing hill itself is shaped like a certified profile (the terrain model alone is a little too flat below K: landings
    // there were far too hard): the knoll from 14° under the edge to 36° (cosine ease over 60 m), 36° -> 33.2° (βL) to 112 m, then
    // the transition (radius 95 m) to the flat out-run. Fitted to the terrain model: within about 0.6 m (rms) from 20 to 140 m.
    // Beyond the transition the terrain model again (the bowl's counter-slope), eased in over 30 m.
    const syn = [];
    {let y = 0, a = CERT.b0 * RAD;for (let d = 0; ; d += .25) {
      if (d < CERT.dP) a = (CERT.b0 + (CERT.bP - CERT.b0) * (1 - Math.cos(Math.PI * d / CERT.dP)) / 2) * RAD;
      else if (d < CERT.dL) a = (CERT.bP + (CERT.bL - CERT.bP) * (d - CERT.dP) / (CERT.dL - CERT.dP)) * RAD;
      else a = Math.max(0, a - .25 / Math.cos(a) / CERT.r2);
      syn.push(y - TABLE);if (a <= 0 || d > 400) break;y -= Math.tan(a) * .25;
    }}
    const dU = (syn.length - 1) * .25, shift = syn[syn.length - 1] - at(dU);
    const groundY = d => {
      if (d < 0) return -TABLE;// the knoll starts under the edge: in front of it the table's own front
      if (d <= dU) {const f = d / .25, i = Math.min(syn.length - 2, Math.floor(f));return syn[i] + (syn[i + 1] - syn[i]) * (f - i);}
      const k = Math.min(1, (d - dU) / 30), e = k * k * (3 - 2 * k);return at(d) + shift * (1 - e);
    };
    const slope = d => Math.atan2(groundY(d - .25) - groundY(d + .25), .5);
    // Official distance: measured along the profile from the point under the edge (a table of 0.25 m steps).
    const arc = [0];for (let d = 0, y = groundY(0); d < dEnd; d += .25) {const y2 = groundY(d + .25);arc.push(arc[arc.length - 1] + Math.hypot(.25, y2 - y));y = y2;}
    const arcAt = d => {if (d <= 0) return 0;const f = Math.min(arc.length - 1.001, d / .25), i = Math.floor(f);return arc[i] + (arc[i + 1] - arc[i]) * (f - i);};
    const dAtArc = m => {let lo = 0, hi = dEnd;for (let k = 0; k < 40; k++) {const mid = (lo + hi) / 2;if (arcAt(mid) < m) lo = mid;else hi = mid;}return (lo + hi) / 2;};
    // The in-run up from the edge: table (11°), transition (radius r1, 11° -> 36°), straight (36°).
    const I = INRUN, a0 = I.takeoff * RAD, a1 = I.angle * RAD, arcLen = I.r1 * (a1 - a0), sArc = I.table, sStr = I.table + arcLen;
    function inrunAt(sb) {
      sb = clamp(sb, -2, I.length);
      if (sb <= sArc) return {d: -sb * Math.cos(a0), y: sb * Math.sin(a0), a: a0, r: Infinity};
      const tD = -sArc * Math.cos(a0), tY = sArc * Math.sin(a0);
      if (sb <= sStr) {const th = a0 + (sb - sArc) / I.r1;return {d: tD - I.r1 * (Math.sin(th) - Math.sin(a0)), y: tY + I.r1 * (Math.cos(a0) - Math.cos(th)), a: th, r: I.r1};}
      const aD = tD - I.r1 * (Math.sin(a1) - Math.sin(a0)), aY = tY + I.r1 * (Math.cos(a0) - Math.cos(a1)), u = sb - sStr;
      return {d: aD - u * Math.cos(a1), y: aY + u * Math.sin(a1), a: a1, r: Infinity};
    }
    const gateSb = g => I.length - (I.gates - clamp(Math.round(g), 1, I.gates)) * I.gateStep;
    const Kd = dAtArc(K), HSd = dAtArc(HS);
    return {groundY, slope, arcAt, dAtArc, K, HS, Kd, HSd, dEnd, table: TABLE,
      inrun: {...I, at: inrunAt, gateSb, top: inrunAt(I.length)}};
  }

  // ---------------- Aerodynamics (areas in m², from wind-tunnel ranges for the V style: L·A 0.5–0.9, D·A 0.4–0.8) ----------------
  // alpha: degrees between the skis / body and the air flow; vee: degrees between the skis.
  function lift(alpha, vee) {
    const bell = Math.exp(-(((alpha - 35) / 17) ** 2)), v = .7 + .3 * Math.min(1, vee / 30) - Math.max(0, vee - 38) * .012;
    return .79 * bell * v;
  }
  function drag(alpha, vee) {return .2 + .66 * Math.pow(Math.sin(clamp(alpha, 0, 90) * RAD), 1.5) + Math.max(0, vee - 30) * .004;}
  // In-run drag area by crouch (0 standing, 1 deep and tight) and the friction of skis on the ice track.
  const inrunDrag = crouch => .42 - .28 * clamp(crouch, 0, 1), MU = .016;
  const groundEffect = h => h < 3.5 ? 1 + .22 * (1 - Math.max(0, h) / 3.5) : 1;

  // Wind: a base head wind for the round and slow changes and gusts (deterministic from the seed, smooth in time).
  function Wind(seed = 1) {
    let s = seed >>> 0 || 1;const r = () => {s = (s * 1664525 + 1013904223) >>> 0;return s / 4294967296;};
    const base = -.6 + r() * 2.4, side = (r() - .5) * 1.6, ph = [r() * 6.3, r() * 6.3, r() * 6.3, r() * 6.3];
    return {base, at(t) {
      const head = base + .45 * Math.sin(t * .23 + ph[0]) + .25 * Math.sin(t * .71 + ph[1]) + .18 * Math.sin(t * 2.3 + ph[2]);
      return {head, side: side + .35 * Math.sin(t * .37 + ph[3]) + .15 * Math.sin(t * 1.9 + ph[1]), gust: Math.sin(t * 2.3 + ph[2]) * .5 + Math.sin(t * 3.7 + ph[3]) * .5};
    }};
  }

  // ---------------- One jump ----------------
  function Jump(H, opts = {}) {
    const rng = opts.rng || Math.random;
    const j = {phase: 'bar', d: 0, y: 0, o: 0, v: 0, vd: 0, vy: 0, vo: 0, alpha: 45, vee: 0, rollDeg: 0, crouch: 0, balance: 0, sb: 0, gate: INRUN.refGate,
      t: 0, wind: {head: 0, side: 0}, windSum: 0, windT: 0, events: [], result: null, flight: null, take: null, prep: null, edgeT: null, pressT: null, airT: 0, maxH: 0};
    let windF = opts.wind ? {at: opts.wind} : Wind(opts.seed || 1), aState = 0, rState = 0;// opts.wind(t) -> {head, side, gust}: a set wind (tests)
    j.start = (gate = INRUN.refGate, seed) => {
      if (seed != null && !opts.wind) windF = Wind(seed);
      Object.assign(j, {phase: 'bar', gate: clamp(Math.round(gate), 1, INRUN.gates), t: 0, v: 0, vd: 0, vy: 0, vo: 0, o: 0, alpha: 45, vee: 0, rollDeg: 0, crouch: .5, balance: 0,
        windSum: 0, windT: 0, result: null, take: null, prep: null, edgeT: null, pressT: null, airT: 0, maxH: 0,
        flight: {aErr: 0, rErr: 0, n: 0, worst: 0}});
      j.sb = H.inrun.gateSb(j.gate);const p = H.inrun.at(j.sb);j.d = p.d;j.y = p.y;j.wind = windF.at(0);
      return j;
    };
    j.push = () => {if (j.phase === 'bar') {j.phase = 'inrun';j.v = 1.2;}};
    function ev(type, extra) {j.events.push({type, ...extra});}
    function takeoff(q, dtFromEdge) {
      // The push: up to 2.6 m/s at right angles to the table; the body comes up, then the jumper must lean forward into flight.
      const a = INRUN.takeoff * RAD, vp = 2.1 * q, v = j.v;
      j.vd = v * Math.cos(a) + vp * Math.sin(a);j.vy = -v * Math.sin(a) + vp * Math.cos(a);j.vo = 0;
      j.alpha = 47 - 7 * q;j.vee = 4;aState = 0;rState = 0;
      j.take = {q, dt: dtFromEdge, speed: v, perfect: Math.abs(dtFromEdge) <= .05, label: Math.abs(dtFromEdge) <= .05 ? 'perfect' : dtFromEdge < 0 ? 'early' : 'late'};
      j.phase = 'air';j.airT = 0;ev('takeoff', {take: j.take});
    }
    function land(input) {
      const s = H.slope(j.d), n = [Math.sin(s), Math.cos(s)];// hill normal in (d, y)
      const vn = -(j.vd * n[0] + j.vy * n[1]), vt = j.vd * Math.cos(s) - j.vy * Math.sin(s);
      const dist = Math.floor(H.arcAt(j.d) * 2) / 2;
      const prep = j.prep, lead = prep ? j.t - prep.t : 0;
      let fall = false, why = '';
      const tol = prep && prep.kind === 'two' ? 9.4 : 8.6;
      if (!prep || lead < .08) {fall = true;why = prep ? 'late' : 'no landing';}
      else if (Math.abs(j.rollDeg) > 16) {fall = true;why = 'leaning';}
      else if (vn > tol) {fall = true;why = 'too hard';}
      else if (j.alpha < 8) {fall = true;why = 'nose dive';}
      j.result = {dist, vn: +vn.toFixed(2), lead: +lead.toFixed(2), kind: prep ? prep.kind : null, fall, why, take: j.take, gate: j.gate,
        wind: j.windT > 0 ? j.windSum / j.windT : j.wind.head, flight: j.flight, speed: j.take ? j.take.speed : 0, maxH: j.maxH};
      j.v = Math.max(0, vt);j.phase = fall ? 'fall' : 'landed';ev('land', {result: j.result});
    }
    j.step = (dt, input = {}) => {
      j.events = [];if (dt <= 0) return j.events;j.t += dt;
      j.wind = windF.at(j.t);
      if (j.phase === 'bar' || j.phase === 'done') return j.events;
      if (j.phase === 'inrun') {
        // Crouch (left stick down): less air drag. Balance: drifts a little, the stick holds it; off balance costs speed.
        j.crouch += (clamp(input.crouch ?? .5, 0, 1) - j.crouch) * Math.min(1, dt * 4);
        j.balance = clamp(j.balance + ((rng() - .5) * 1.4 + j.balance * .9 - (input.balance || 0) * 2.2) * dt, -1, 1);
        const p = H.inrun.at(j.sb);
        j.v = Math.max(0, j.v + Kit.accel({v: j.v, slope: p.a, mu: MU * (1 + Math.abs(j.balance) * .8), cdA: inrunDrag(j.crouch), mass: MASS, curv: isFinite(p.r) ? 1 / p.r : 0}) * dt);
        if (input.takeoff && j.pressT == null) j.pressT = j.t;
        j.sb -= j.v * dt;
        if (j.sb <= 0) {
          const back = -j.sb / Math.max(1, j.v);j.edgeT = j.t - back;const pe = H.inrun.at(0);j.d = pe.d;j.y = pe.y;
          if (j.pressT != null && j.edgeT - j.pressT <= .35) takeoff(clamp(1 - (Math.max(.05, j.edgeT - j.pressT) - .05) / .3, 0, 1), j.pressT - j.edgeT);
          else {j.pressT = null;j.vd = j.v * Math.cos(INRUN.takeoff * RAD);j.vy = -j.v * Math.sin(INRUN.takeoff * RAD);j.alpha = 48;j.phase = 'air';j.airT = 0;j.take = null;aState = 0;rState = 0;ev('edge');}
          return j.events;
        }
        if (j.pressT != null && j.edgeT == null && j.sb > j.v * .35) j.pressT = null;// pressed far too early: nothing yet
        const q = H.inrun.at(j.sb);j.d = q.d;j.y = q.y;return j.events;
      }
      if (j.phase === 'air') {
        j.airT += dt;
        // A late push, within 0.3 s after the edge.
        if (!j.take && input.takeoff && j.airT <= .3) takeoff(clamp(1 - j.airT / .25, 0, 1) ** 2 * .6, j.airT);
        if (input.land && !j.prep) {j.prep = {kind: input.land === 'two' ? 'two' : 'telemark', t: j.t};ev('prep', {kind: j.prep.kind});}
        const w = j.wind, gust = w.gust;
        // Body angle: unstable round 34° (the air pushes a jumper who sits back further back, and one who leans too far into a dive).
        const prep = j.prep ? Math.min(1, (j.t - j.prep.t) / .25) : 0;
        aState += ((rng() - .5) * 6 + gust * 2.2 - aState) * Math.min(1, dt * 1.5);
        const lean = clamp(input.lean || 0, -1, 1);
        j.alpha += ((j.alpha - 34) * .45 - lean * 32 + aState * (1 - prep)) * dt;
        if (prep) j.alpha += (46 - j.alpha) * Math.min(1, dt * 5) * prep;// opening up for the landing
        j.alpha = clamp(j.alpha, -5, 80);
        j.vee += ((j.prep ? 8 : 6 + 34 * clamp(input.vee || 0, 0, 1)) - j.vee) * Math.min(1, dt * 4);
        rState += ((rng() - .5) * 9 + w.side * 3 + gust * 3 - rState) * Math.min(1, dt * 1.2);
        j.rollDeg = clamp(j.rollDeg + (j.rollDeg * .35 + rState * .6 - clamp(input.roll || 0, -1, 1) * 45) * dt, -60, 60);
        // Forces in the plane of the hill (d, y) plus the side drift.
        // the wind blows along the hill (up it: head wind, down it: tail wind), so a head wind also lifts
        const ws = clamp(H.slope(Math.max(0, j.d)), 0, .7), ad = j.vd + w.head * Math.cos(ws), ay = j.vy - w.head * Math.sin(ws), ao = j.vo - w.side * .3, V = Math.hypot(ad, ay) || 1, h = j.y - H.groundY(j.d);
        const q = .5 * RHO * V * V, cr = Math.cos(j.rollDeg * RAD);
        const L = q * lift(j.alpha, j.vee) * cr * groundEffect(h) * (1 - prep * .15), Dr = q * drag(j.alpha, j.vee) * (1 + prep * .15);
        const fd = (-ad / V) * Dr + (-ay / V) * L, fy = (-ay / V) * Dr + (ad / V) * L;
        j.vd += fd / MASS * dt;j.vy += (fy / MASS - G) * dt;
        j.vo += (q * lift(j.alpha, j.vee) * Math.sin(j.rollDeg * RAD) * .25 / MASS - ao * .35) * dt;
        j.d += j.vd * dt;j.y += j.vy * dt;j.o += j.vo * dt;
        j.windSum += w.head * dt;j.windT += dt;j.maxH = Math.max(j.maxH, h);
        const f = j.flight;if (f && j.airT > .6 && !j.prep) {const e = j.alpha - 34;f.aErr += e * e * dt;f.rErr += j.rollDeg * j.rollDeg * dt;f.n += dt;f.worst = Math.max(f.worst, Math.abs(e), Math.abs(j.rollDeg));}
        if (j.y <= H.groundY(j.d)) {j.y = H.groundY(j.d);land(input);}
        return j.events;
      }
      // Landed (sliding out) or fallen (tumbling down): along the profile, braking in the out-run, stopping on the counter-slope.
      const s = H.slope(j.d), fall = j.phase === 'fall';
      const brake = j.d > 150 ? 2.6 + 3 * clamp(input.brake || 0, 0, 1) : 2.2 * clamp(input.brake || 0, 0, 1);
      j.v += Kit.accel({v: j.v, slope: s, mu: fall ? .45 : .04, cdA: .45, mass: MASS, brake: j.v > .3 ? brake : 0}) * dt;
      if (j.v <= .25 && (s <= .05 || fall)) {j.v = 0;j.phase = 'done';ev('stop');return j.events;}
      j.v = Math.max(j.v, s > .05 ? .3 : 0);
      j.d += j.v * Math.cos(s) * dt;j.y = H.groundY(j.d);j.o *= Math.max(0, 1 - dt * .5);
      j.crouch += ((fall ? 0 : .35) - j.crouch) * Math.min(1, dt * 2);j.alpha += (90 - j.alpha) * Math.min(1, dt * 4);j.vee += (0 - j.vee) * Math.min(1, dt * 4);j.rollDeg *= Math.max(0, 1 - dt * 3);
      if (j.d > H.dEnd - 5) {j.v = 0;j.phase = 'done';ev('stop');}
      return j.events;
    };
    return j;
  }

  // ---------------- Scoring ----------------
  const distancePoints = dist => +(60 + METER * (dist - K)).toFixed(1);
  // Five judges: 20 less deductions for the flight (steadiness), the landing and the out-run, each with a little of their own eye.
  function judges(r, rng = Math.random) {
    const f = r.flight || {n: 0}, rmsA = f.n ? Math.sqrt(f.aErr / f.n) : 8, rmsR = f.n ? Math.sqrt(f.rErr / f.n) : 6;
    let flight = Math.min(4, Math.max(0, rmsA - 4) * .22 + Math.max(0, rmsR - 3) * .2 + (r.take && r.take.q < .5 ? .5 : 0) + (r.take ? 0 : 3));// no take-off: you slid off the table
    let landing = 0;
    if (r.fall) landing = 8.5;
    else {
      if (r.kind === 'two') landing += 2;
      else if (r.lead > .9) landing += .5;
      if (r.lead < .15) landing += 1;
      landing += Math.max(0, r.vn - 5.2) * .7;
    }
    const base = 20 - flight - Math.min(9, landing);
    return Array.from({length: 5}, () => clamp(Math.round((base + (rng() - .5) * 1.1) * 2) / 2, 0, 20));
  }
  const styleOf = marks => {const s = marks.slice().sort((a, b) => a - b);return s[1] + s[2] + s[3];};
  const windPoints = head => +(head >= 0 ? -WIND.head * head : WIND.tail * -head).toFixed(1);
  const gatePoints = gate => +((INRUN.refGate - gate) * GATE.points).toFixed(1);
  function score({dist, marks, wind = 0, gate = INRUN.refGate}) {
    const dp = distancePoints(dist), st = marks ? styleOf(marks) : 0, wp = windPoints(wind), gp = gatePoints(gate);
    return {distance: dp, style: st, wind: wp, gate: gp, total: +Math.max(0, dp + st + wp + gp).toFixed(1)};
  }
  return {hill, Jump, Wind, lift, drag, inrunDrag, judges, styleOf, score, distancePoints, windPoints, gatePoints, K, HS, METER, WIND, GATE, INRUN, TABLE, MASS};
});

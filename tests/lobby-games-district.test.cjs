// Tag and capture the flag across a whole district (issue #319), and the two heist faults from #317.
// The rules are lobby-games.js; the outlines, bases and zone middles are tools/make-lobby-games.cjs's lobby-games-data.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const LG = require('../lobby-games.js');
const DATA = require('../lobby-games-data.js');
const ROOT = path.join(__dirname, '..');
const D = DATA.districts || [];

// the game's built world and its street planner (the phone taxi's), as the data tool uses them
function world() {
  globalThis.window = globalThis;
  for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'grefsen-extra-data.js', 'holmenkollen-data.js', 'holmenkollen-extra-data.js', 'west-data.js', 'north-data.js', 'east-data.js', 'fjord-data.js']) require(path.join(ROOT, f));
  require(path.join(ROOT, 'map-regions.js')).joinAll(globalThis);
  require(path.join(ROOT, 'surroundings.js'));
  const TC = require(path.join(ROOT, 'taxi-call.js')), District = require(path.join(ROOT, 'district.js'));
  const SD = window.SURROUNDINGS, W = window.WEST, districts = window.DISTRICTS.map(d => District.decode(d)), handle = TC.service();
  handle({op: 'build', lists: [TC.packWays(SD.roads), ...districts.map(d => TC.packWays(d.roads))], tiles: W.tiles.map(t => ({r: t.r, x0: t.x0, s0: t.s0})), W: {q: W.q, pad: W.pad, roadKinds: W.roadKinds}});
  const Sur = globalThis.Surroundings, rects = Sur.walkRects(SD.terrain.half, Sur.PLAY_HALF, districts);
  return {inWorld: (x, s) => rects.some(q => x >= q.x0 && x <= q.x1 && s >= q.s0 && s <= q.s1),
    street: (a, b) => {const r = handle({op: 'plan', id: 1, from: {x: a[0], s: a[1]}, to: {x: b[0], s: b[1]}, seed: 1});assert.ok(r.ok, r.why);return r.ride.L;}};
}
let W = null;const w = () => W || (W = world());

test('each arena has its district: a closed outline from OSM, inside the built map, a few hundred points at most', () => {
  assert.equal(D.length, DATA.arenas.length, 'one district per arena');
  let pts = 0;
  D.forEach((d, i) => {
    const A = DATA.arenas[i];
    assert.ok(Number.isInteger(d.osm) && d.osm > 0, `${d.name}: the OSM relation`);
    assert.ok(d.poly.length >= 3 && d.poly.length <= 300, `${d.name}: ${d.poly.length} points`);pts += d.poly.length;
    const [a, z] = [d.poly[0], d.poly[d.poly.length - 1]];assert.ok(a[0] !== z[0] || a[1] !== z[1], 'closed without repeating the first point');
    // a simple ring (no edge crosses another), so "inside" is well defined
    const P = d.poly, n = P.length, cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    for (let i2 = 0; i2 < n; i2++) for (let j = i2 + 2; j < n; j++) {
      if (i2 === 0 && j === n - 1) continue;
      const [p1, p2, p3, p4] = [P[i2], P[(i2 + 1) % n], P[j], P[(j + 1) % n]];
      assert.ok(!(cross(p1, p2, p3) * cross(p1, p2, p4) < 0 && cross(p3, p4, p1) * cross(p3, p4, p2) < 0), `${d.name}: edges ${i2} and ${j} cross`);
    }
    // inside the built map: every corner (the tracing walks the 5 m grid's edge, so a corner may sit up to one cell outside)
    for (const [x, s] of d.poly) assert.ok([[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [5, 5], [-5, -5], [5, -5], [-5, 5]].some(([u, v]) => w().inWorld(x + u, s + v)), `${d.name}: [${x}, ${s}] outside the built map`);
    // the sign stands in its district, and the district is far bigger than the small area
    assert.ok(LG.inPoly(A.post, d.poly), `${d.name}: the sign ${A.name} is inside`);
    const area = q => Math.abs(q.reduce((t, p, k) => t + p[0] * q[(k + 1) % q.length][1] - q[(k + 1) % q.length][0] * p[1], 0)) / 2;
    assert.ok(area(d.poly) > 1e6 && area(d.poly) > 10 * area(A.poly), `${d.name}: ${(area(d.poly) / 1e6).toFixed(2)} km²`);
  });
  assert.ok(pts <= 400, `${pts} outline points in all`);
});

test('capture the flag across a district: the bases are real places inside, at opposite ends, at least 1 km apart by the streets', () => {
  for (const d of D) {
    assert.equal(d.bases.length, 2);assert.equal(d.baseNames.length, 2);
    for (const [k, b] of d.bases.entries()) {
      assert.ok(LG.inArea(b, d.poly), `${d.baseNames[k]} is inside ${d.name}`);
      assert.ok(LG.nearestOnPoly(b, d.poly).d > 25, `${d.baseNames[k]} is not on the edge`);
      assert.ok(DATA.places.includes(`${d.baseNames[k]}|`), `${d.baseNames[k]} is a real place from the map`);
    }
    const straight = Math.hypot(d.bases[0][0] - d.bases[1][0], d.bases[0][1] - d.bases[1][1]), street = w().street(d.bases[0], d.bases[1]);
    assert.ok(Math.abs(straight - d.straight) < 2 && Math.abs(street - d.street) < 2, `${d.name}: the numbers on the HUD are the real ones`);
    assert.ok(street >= 1000 && street <= 2000, `${d.name}: ${Math.round(street)} m by the streets`);
    assert.ok(straight >= 1000, `${d.name}: ${Math.round(straight)} m straight`);
    // red is the base nearer the sign
    const post = DATA.arenas[D.indexOf(d)].post, far = b => Math.hypot(b[0] - post[0], b[1] - post[1]);
    assert.ok(far(d.bases[0]) <= far(d.bases[1]));
    // the zone's middle (tag) is inside, and the farthest edge is rmax from it
    assert.ok(LG.inArea(d.centre, d.poly));
    assert.ok(Math.abs(Math.max(...d.poly.map(p => Math.hypot(p[0] - d.centre[0], p[1] - d.centre[1]))) - d.rmax) < 2);
  }
});

test('the clock, the score to win and the pay come from the street distance (capture the flag) and the size (tag)', () => {
  // capture the flag: one capture from 1.5 km (else two); time for the carries at a jog (4 m/s) both ways plus 3 minutes
  assert.deepEqual(LG.ctfPlan(1752), {target: 1, dur: 1080, pay: [130, 38]});
  assert.deepEqual(LG.ctfPlan(1944), {target: 1, dur: 1200, pay: [138, 39]});
  assert.deepEqual(LG.ctfPlan(1200), {target: 2, dur: 1380, pay: [108, 32]});
  for (let L = 1000; L <= 2000; L += 50) {const p = LG.ctfPlan(L);assert.equal(p.dur % 60, 0);assert.ok(p.dur >= p.target * 2 * L / LG.DIST.run + LG.DIST.spare);assert.ok(p.pay[0] > 60);}
  // tag: crossing to the farthest edge at 5 m/s plus a minute, 4 – 10 minutes
  assert.deepEqual(LG.tagPlan(1428), {dur: 360, pay: [79, 22]});
  assert.deepEqual(LG.tagPlan(1776), {dur: 420, pay: [86, 24]});
  assert.equal(LG.tagPlan(10).dur, 240);assert.equal(LG.tagPlan(9000).dur, 600);
  // the zone: the whole district for the first fifth, then shrinking, 60 m from 85 % of the round
  assert.equal(LG.zoneR(1400, 0, 360), 1400);assert.equal(LG.zoneR(1400, 72, 360), 1400);
  assert.equal(LG.zoneR(1400, 306, 360), 60);assert.equal(LG.zoneR(1400, 360, 360), 60);
  const mid = LG.zoneR(1400, 189, 360);assert.ok(mid > 60 && mid < 1400);
  // the district's own numbers are the ones the HUD says
  for (const d of D) {const c = LG.ctfPlan(d.street), t = LG.tagPlan(d.rmax);assert.ok(c.dur >= 900 && c.dur <= 1500 && t.dur >= 240 && t.dur <= 600, d.name);}
});

test('a slow computer gets its lost time back: the clock adds the most any player lost to slow frames', () => {
  const C = LG.readLg({s: ['K2', 'C', 0, 1000, 7, 1080], tm: 0, sl: 42.5}), D = LG.readLg({s: ['K2', 'C', 0, 1000, 7, 1080], tm: 1, sl: 3});
  assert.equal(C.sl, 42.5);assert.equal(LG.readLg({s: ['K2', 'C', 0, 1000, 7, 1080], sl: 1e9}).sl, 3600);
  assert.equal(LG.readLg({s: ['K5', 'c', 0, 1000, 7], sl: 9}).sl, undefined, 'the small game keeps its fixed clock');
  const mem = [{lg: C}, {lg: D}, {lg: {s: C.s}}];
  assert.equal(LG.slowOf(mem), 42.5);assert.equal(LG.slowOf([]), 0);
  assert.equal(LG.phase(C.s, 1000 + 1100).ph, 'end');
  assert.equal(LG.phase(C.s, 1000 + 1100, LG.slowOf(mem)).ph, 'play');
  assert.equal(LG.phase(C.s, 1000 + 1080 + 42.5, LG.slowOf(mem)).ph, 'end');
});

test('inside or outside the play area: the outline, and for tag the shrinking zone', () => {
  const sq = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]];
  assert.ok(LG.inArea([500, 500], sq));assert.ok(!LG.inArea([1100, 500], sq));assert.ok(!LG.inArea([-1, 500], sq));
  const zone = {c: [500, 500], r: 100};
  assert.ok(LG.inArea([550, 550], sq, zone));assert.ok(!LG.inArea([700, 500], sq, zone), 'inside the outline but out of the zone');
  assert.ok(!LG.inArea([1100, 500], sq, {c: [1100, 500], r: 100}), 'in the zone but out of the outline');
  for (const d of D) {
    assert.ok(LG.inArea(d.centre, d.poly, {c: d.centre, r: 60}));
    assert.ok(!LG.inArea([d.centre[0] + 3000, d.centre[1]], d.poly));
  }
});

test('the shared session: a district game carries its clock; an older session (five values) is still the small area', () => {
  // a district session: the length rides in s[5], so every computer has the same clock
  const C = LG.readLg({s: ['K2', 'C', 0, 1000, 7, 1080], j: 999, n: 1, tm: 1, fc: [0, 1001]});
  assert.deepEqual(C.s, ['K2', 'C', 0, 1000, 7, 1080]);assert.deepEqual(C.fc, [0, 1001]);assert.equal(C.tm, 1);
  assert.equal(LG.durOf(C.s), 1080);assert.equal(LG.phase(C.s, 1000 + 1079).ph, 'play');assert.equal(LG.phase(C.s, 1000 + 1080).ph, 'end');
  const T = LG.readLg({s: ['K3', 'T', 1, 1000, 7, 360], it: [1, 5, 1000, null], ti: 3});
  assert.equal(LG.durOf(T.s), 360);assert.deepEqual(T.it, [1, 5, 1000, null]);assert.equal(T.ti, 3);
  // a district session without its length (a hand-made one) falls back to the game's own; a mad value is held in range
  assert.equal(LG.readLg({s: ['K4', 'T', 0, 1000, 7]}).s[5], LG.GAMES.T.dur);
  assert.equal(LG.readLg({s: ['K4', 'C', 0, 1000, 7, 1e9]}).s[5], 3600);
  // an older session of five: the small area and its own clock, no sixth value
  for (const g of ['t', 'c']) {
    const o = LG.readLg({s: ['K5', g, 1, 1000, 7, 999], j: 999});
    assert.equal(o.s.length, 5);assert.equal(LG.durOf(o.s), LG.GAMES[g].dur);
  }
  assert.equal(LG.baseOf('T'), 't');assert.equal(LG.baseOf('C'), 'c');assert.equal(LG.baseOf('t'), 't');assert.equal(LG.baseOf('x'), 'x');
  // an older client (no T or C in its list) drops such a player's game: it neither sees nor joins it, and does not crash
  const keep = {T: LG.GAMES.T, C: LG.GAMES.C};
  try {
    delete LG.GAMES.T;delete LG.GAMES.C;
    assert.equal(LG.readLg({s: ['K2', 'C', 0, 1000, 7, 1080], tm: 1}), null);
    assert.equal(LG.readLg({s: ['K3', 'T', 0, 1000, 7, 360]}), null);
    assert.equal(LG.sessions([{id: 2, name: 'B', lg: null}], 1000, null).length, 0);
  } finally {Object.assign(LG.GAMES, keep);}
  // the lobby list shows a district session with its own clock
  const list = [{id: 2, name: 'B', p: [0, 0], lg: C}];
  const ses = LG.sessions(list, 1500, null);assert.equal(ses.length, 1);assert.equal(ses[0].s[1], 'C');
});

test('(#317) the one who left a game is not told it started: no invitation for a game you were in', () => {
  const host = {self: false}, ses = [{key: 'AB', host}, {key: 'CD', host}, {key: 'EF', host: {self: true}}];
  assert.deepEqual(LG.invites(ses, new Set(), new Set()).map(e => e.key), ['AB', 'CD']);
  assert.deepEqual(LG.invites(ses, new Set(['CD']), new Set()).map(e => e.key), ['AB'], 'told already');
  assert.deepEqual(LG.invites(ses, new Set(), new Set(['AB'])).map(e => e.key), ['CD'], 'you were in AB: you left it, it is still listed');
});

test('(#317) a too-early warning does not make the safe-cracker hide; a good, late or false one does', () => {
  const H = DATA.heist, HE = LG.HEIST;
  for (const seed of [1, 77, 12345]) {
    const passes = LG.patrolPasses(seed, 1000, 900, H.patrol), spans = LG.dangerSpans(H.patrol, passes, H.office);
    const k = spans.findIndex((S, i) => S && S.a - HE.warnEarly - passes[i].t > 2);if (k < 0) continue;
    const S = spans[k], P = passes[k];
    // too early: the car is out but far from the office
    const early = P.t + .5;assert.equal(LG.warnKind(spans, passes, early), 'early');
    assert.equal(LG.hideUntil(spans, early, passes), early);assert.ok(!LG.hiding(spans, [early], early + 1, passes), 'keeps working');
    // without the passes (an older caller) it hid as before
    assert.ok(LG.hiding(spans, [early], early + 1));
    // good: hides until the pass has gone
    const good = S.a - 2;assert.equal(LG.warnKind(spans, passes, good), 'good');
    assert.ok(LG.hiding(spans, [good], S.b, passes));assert.ok(!LG.hiding(spans, [good], S.b + HE.hideAfter + .05, passes));
    // late: hides too
    assert.equal(LG.warnKind(spans, passes, (S.a + S.b) / 2), LG.warnFor(spans, (S.a + S.b) / 2).good ? 'good' : 'late');
    assert.ok(LG.hiding(spans, [(S.a + S.b) / 2], S.b - .1, passes));
    // a false alarm (no car out): a short hide
    let quiet = null;for (let t = 1000; t < 1900; t += 1) if (LG.warnKind(spans, passes, t) === 'none') {quiet = t;break;}
    assert.ok(quiet !== null);assert.equal(LG.hideUntil(spans, quiet, passes), quiet + HE.hide);
    // after the pass, while the car drives away: no hide
    if (P.t + P.len > S.b + 1) {const gone = S.b + HE.hideAfter + .5;if (gone < P.t + P.len && LG.warnFor(spans, gone).k < 0) {assert.equal(LG.warnKind(spans, passes, gone), 'gone');assert.equal(LG.hideUntil(spans, gone, passes), gone);}}
  }
});

// ---------- the leftovers of #317 found in the re-check of the district games ----------
const fs = require('fs');
const SRC = fs.readFileSync(path.join(ROOT, 'game-lobby-games.js'), 'utf8');

test('tag: time as it counts once a second, also out of the zone or not on foot (small area and district)', () => {
  assert.equal(LG.tagTime(true, false, 1), 1);assert.equal(LG.tagTime(false, true, 1), 1, 'out, not it: counts');
  assert.equal(LG.tagTime(true, true, 1), 1, 'it and out: once, not twice');assert.equal(LG.tagTime(false, false, 1), 0);
  // the game adds it in one place, by this rule
  const tick = SRC.slice(SRC.indexOf('function tagTick'), SRC.indexOf('function soloTag'));
  assert.equal((tick.match(/mine\.ti = /g) || []).length, 1, 'one place adds to the time as it');assert.match(tick, /LG\.tagTime\(/);
});

test('the lookout\'s tally: a too-early warning is not a false alarm', () => {
  assert.equal(LG.warnTally({good: 1, early: 1}), '1 good, 1 too early, 0 false');
  assert.equal(LG.warnTally({good: 0, late: 1, gone: 1, none: 2}), '0 good, 2 too late, 2 false');
  assert.equal(LG.warnTally({}), '0 good, 0 false');
  assert.match(SRC, /S\.tally\[kind\] = \(S\.tally\[kind\] \|\| 0\) \+ 1/);assert.match(SRC, /LG\.warnTally\(\{\.\.\.S\.tally, good: S\.good\}\)/);
  assert.doesNotMatch(SRC, /\$\{S\.good\} good, \$\{S\.bad\} false/);
});

test('the join, started and start lines read as English for every game', () => {
  assert.equal(LG.joinLine('Kari', 'x'), "Join Kari's Golden Cat heist");assert.equal(LG.startedLine('Kari', 'x'), 'Kari started the Golden Cat heist');
  assert.equal(LG.joinLine('Kari', 't', 'Torshovdalen'), "Join Kari's tag");assert.equal(LG.joinLine('Ola', 'c'), "Join Ola's capture the flag");
  assert.equal(LG.joinLine('Ola', 'h'), "Join Ola's scavenger hunt");
  assert.equal(LG.joinLine('Kari', 'T', 'the Sagene district'), "Join Kari's tag across the Sagene district");
  assert.equal(LG.startedLine('Kari', 'C', 'the Grünerløkka district'), 'Kari started capture the flag across the Grünerløkka district');
  for (const g of Object.keys(LG.GAMES)) {const t = LG.joinLine('Kari', g, 'X');assert.doesNotMatch(t, /'s the /i, t);assert.doesNotMatch(t, /'s [a-z]+ [A-Z]/, t);}
  assert.match(SRC, /text: LG\.joinLine\(e\.host\.name, g, Ar\.name\)/);assert.match(SRC, /LG\.startedLine\(e\.host\.name, g, Ar\.name\)/);
  assert.doesNotMatch(SRC, /name\.toLowerCase\(\)\}\$\{G\[g\]\.district/);
});

test('tag alone across a district: the runners keep inside the shrinking zone, and the HUD speaks of the zone', () => {
  const poly = [[-500, -500], [500, -500], [500, 500], [-500, 500]], zone = {c: [0, 0], r: 60};
  // a runner at the zone's edge, chased from the middle: it does not step out of the zone
  const b = {x: 55, s: 0};for (let i = 0; i < 40; i++) {const st = LG.fleeStep(b, [b.x - 10, b.s], poly, .1, 5, zone);b.x += st[0];b.s += st[1];assert.ok(Math.hypot(b.x, b.s) <= 62, `step ${i}: ${Math.hypot(b.x, b.s)}`);}
  // a runner outside the zone (it shrank past it) heads back in
  const o = {x: 200, s: 0}, st = LG.fleeStep(o, [190, 0], poly, .1, 5, zone);assert.ok(st[0] < 0, 'toward the middle');
  // without a zone (the small area) as before: only the outline
  const f = {x: 55, s: 0}, st2 = LG.fleeStep(f, [45, 0], poly, .1, 5);assert.ok(st2[0] > 0);
  const solo = SRC.slice(SRC.indexOf('function soloTag'), SRC.indexOf('// ---- Capture the flag ----'));
  assert.match(solo, /botsTick\(dt, null, zone\)/);assert.match(solo, /zoneLine\(zone\)/);assert.match(solo, /S\.dz \? 'the zone \(the circle on the map\)' : 'the orange posts'/);
});

test('a district game says once where its outline is (the minimap is off at first)', () => {
  assert.match(LG.outlineTip('the Sagene district', false), /big map \(and on the minimap, if you turn it on in the pause menu\)/);
  assert.equal(LG.outlineTip('the Sagene district', true), 'The outline of the Sagene district is on the big map and the minimap.');
  assert.match(SRC, /S\.dz \? ' ' \+ LG\.outlineTip\(A\.name, !!\(ctx\.minimap && ctx\.minimap\(\)\)\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'game-main.js'), 'utf8'), /minimap: \(\) => !!map\.minimap/);
  // the starter's "starts in 20 s" notice replaces the join notice: it carries the tip too
  assert.match(SRC, /asked to join\.\$\{S && S\.dz \? ' ' \+ LG\.outlineTip\(S\.dz\.name/);
  // no waypoint to the place you stand on: its "Waypoint reached." would replace the join notice (and the tip) at once
  assert.match(SRC, /if \(Math\.hypot\(to\[0\] - L\[0\], to\[1\] - L\[1\]\) > 10\) ctx\.waypoint\(\.\.\.to\)/);
});

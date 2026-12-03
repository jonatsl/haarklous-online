// Holmenkollen and ski jumping (issue #193): the hill's profile, the flight model (timing, lean, V, wind, K and HS), the scoring,
// the skiing kit, the way up (lift, platform, stair, start house, in-run), the records, and the patch's box among the others.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = globalThis;
if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const f of [...html.matchAll(/<script src="([^"]+-data\.js)"><\/script>/g)].map(m => m[1])) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');if (/window\.(DISTRICTS|HOLMENKOLLEN)\b/.test(src)) require(path.join(root, f));
}
const District = require(path.join(root, 'district.js')), SJ = require(path.join(root, 'ski-jump.js')), Kit = require(path.join(root, 'ski-kit.js'));
const HM = require(path.join(root, 'holmenkollen-model.js')), GS = require(path.join(root, 'game-skijump.js')), Progress = require(path.join(root, 'game-progress.js'));
const H = SJ.hill(window.HOLMENKOLLEN.jump), I = H.inrun, RAD = Math.PI / 180;

// A steady pilot: crouched in the in-run, the take-off `early` seconds before the edge (negative: late), the body held round
// `target` degrees, the V open, the roll held level, the Telemark `prep` metres over the snow.
function fly({gate = I.refGate, early = 0, target = 34, gain = .14, vee = 1, seed = 3, wind = null, lean = null, prep = 1.2} = {}) {
  let s = seed;const rng = () => {s = (s * 1103515245 + 12345) >>> 0;return s / 4294967296;};
  const j = SJ.Jump(H, {rng, seed, wind});j.start(gate);j.push();let pressed = false, res = null;const dt = 1 / 120;
  for (let k = 0; k < 20000 && j.phase !== 'done'; k++) {
    const inp = {crouch: 1, balance: j.balance * 1.2};
    if (j.phase === 'inrun' && !pressed && early >= 0 && j.sb - j.v * early <= j.v * dt) {inp.takeoff = true;pressed = true;}
    if (j.phase === 'air' && early < 0 && !pressed && j.airT >= -early) {inp.takeoff = true;pressed = true;}
    if (j.phase === 'air') {
      inp.lean = lean ?? Math.max(-1, Math.min(1, (j.alpha - target) * gain));inp.vee = vee;inp.roll = Math.max(-1, Math.min(1, j.rollDeg * .1));
      const h = j.y - H.groundY(j.d);if (j.airT > .5 && h < prep) inp.land = 'telemark';
    }
    for (const e of j.step(dt, inp)) if (e.type === 'land') res = e.result;
  }
  return res;
}

test('the hill: a continuous profile, the in-run from 36° to the 11° table, K and HS where they belong', () => {
  let prevY = H.groundY(1), prevS = H.slope(1), worstY = 0, worstS = 0;
  for (let d = 1.1; d <= H.dEnd - 2; d += .1) {const y = H.groundY(d), s = H.slope(d);worstY = Math.max(worstY, Math.abs(y - prevY));worstS = Math.max(worstS, Math.abs(s - prevS));prevY = y;prevS = s;}
  assert.ok(worstY < .1, `no step in the landing hill (worst ${worstY.toFixed(3)} m per 10 cm)`);
  assert.ok(worstS < .02, `no kink in the landing hill (worst ${(worstS / RAD).toFixed(2)}° per 10 cm)`);
  assert.ok(Math.abs(H.groundY(0) + H.table) < .05, `the table stands ${H.table} m over the knoll`);
  assert.ok(Math.abs(H.arcAt(H.Kd) - H.K) < .2 && Math.abs(H.arcAt(H.HSd) - H.HS) < .2, 'K and HS measured along the profile');
  const kSlope = H.slope(H.Kd) / RAD;assert.ok(kSlope > 32 && kSlope < 37, `the slope at K is ${kSlope.toFixed(1)}°`);
  // the in-run
  let p0 = I.at(0), worstP = 0;
  assert.ok(Math.abs(p0.d) < 1e-9 && Math.abs(p0.y) < 1e-9, 'the in-run ends at the edge');
  assert.ok(Math.abs(p0.a / RAD - I.takeoff) < .01, 'the table is at 11°');
  for (let sb = .05; sb <= I.length; sb += .05) {const p = I.at(sb);worstP = Math.max(worstP, Math.hypot(p.d - p0.d, p.y - p0.y) - .05);p0 = p;}
  assert.ok(worstP < 1e-3, 'the in-run has no gap');
  assert.ok(Math.abs(I.at(I.length).a / RAD - I.angle) < .01, 'the top is at 36°');
  for (let g = 1; g < I.gates; g++) assert.ok(I.gateSb(g + 1) > I.gateSb(g), 'gate ' + (g + 1) + ' is higher than gate ' + g);
  assert.ok(I.gateSb(I.gates) <= I.length + 1e-9, 'the top gate is on the in-run');
});

test('the flight: about 93 km/h at the table, K and HS reachable, timing, the V and the gate matter', () => {
  const ref = fly();
  assert.ok(ref && !ref.fall, 'a good jump stands');
  assert.ok(ref.speed * 3.6 > 90 && ref.speed * 3.6 < 96, `${(ref.speed * 3.6).toFixed(1)} km/h at the table (the real hill: about 94)`);
  assert.ok(ref.dist >= 125 && ref.dist <= 142, `a perfect jump from the reference gate: ${ref.dist} m`);
  const low = fly({gate: 1}), mid = fly({gate: 10}), high = fly({gate: 20});
  assert.ok(low.dist < mid.dist && mid.dist < ref.dist && ref.dist < high.dist, `gates: ${low.dist} < ${mid.dist} < ${ref.dist} < ${high.dist}`);
  assert.ok(low.dist >= 85 && low.dist <= 115, `the lowest gate: an average jump (${low.dist} m)`);
  assert.ok(high.dist >= 138, `the highest gate goes past HS (${high.dist} m)`);
  assert.ok([5, 8, 12, 16].map(g => fly({gate: g})).some(r => !r.fall && r.dist >= H.K), 'K is reachable standing');
  assert.ok([16, 17, 18, 19].map(g => fly({gate: g})).some(r => !r.fall && r.dist >= H.HS), 'HS is reachable standing');
  const e2 = fly({early: .2}), e3 = fly({early: .3}), late = fly({early: -.15});
  assert.ok(e2.dist < ref.dist - 5 && e3.dist < e2.dist, `early take-offs cost distance: ${ref.dist} > ${e2.dist} > ${e3.dist}`);
  assert.ok(late.dist < ref.dist - 10, `a late take-off costs more: ${late.dist} m`);
  assert.ok(ref.take.perfect && e2.take.label === 'early' && late.take.label === 'late');
  const noV = fly({vee: 0});assert.ok(noV.dist < ref.dist - 15, `without the V: ${noV.dist} m`);
});

test('the flight: leaning too far forward dives, sitting back stalls; head wind carries, tail wind presses down', () => {
  const ref = fly(), dive = fly({target: 18}), stall = fly({target: 50});
  assert.ok(dive.dist < ref.dist - 20 || dive.fall, `nose dive: ${dive.dist} m${dive.fall ? ' (fall)' : ''}`);
  assert.ok(stall.dist < ref.dist - 20, `stall: ${stall.dist} m`);
  const flat = fly({lean: 1});assert.ok(flat.fall || flat.dist < ref.dist - 30, 'holding the stick forward the whole flight goes wrong');
  const calm = t => ({head: 0, side: 0, gust: 0}), head = t => ({head: 2, side: 0, gust: 0}), tail = t => ({head: -2, side: 0, gust: 0});
  const c = fly({gate: 10, wind: calm}), h = fly({gate: 10, wind: head}), tl = fly({gate: 10, wind: tail});
  assert.ok(h.dist > c.dist + 6 && tl.dist < c.dist - 6, `wind: tail ${tl.dist} < calm ${c.dist} < head ${h.dist}`);
  assert.ok(Math.abs(h.wind - 2) < .01 && Math.abs(tl.wind + 2) < .01, 'the mean wind in the flight is measured');
  // the side wind pushes you sideways (rolled level)
  const side = (() => {const j = SJ.Jump(H, {rng: () => .5, wind: () => ({head: 0, side: 3, gust: 0})});j.start(16);j.push();let p = false;
    while (j.phase === 'bar' || j.phase === 'inrun' || j.phase === 'air') {const inp = {crouch: 1};if (j.phase === 'inrun' && !p && j.sb <= j.v / 120) {inp.takeoff = true;p = true;}if (j.phase === 'air') {inp.vee = 1;inp.lean = (j.alpha - 34) * .14;}j.step(1 / 120, inp);}
    return j.o;})();
  assert.ok(Math.abs(side) > .3, `a side wind drifts the jumper ${side.toFixed(2)} m`);
});

test('the landing: too late or a hard landing is a fall; Telemark versus two feet', () => {
  const late = fly({prep: 0});assert.ok(late.fall, 'no landing position: a fall');
  const ok = fly();assert.equal(ok.kind, 'telemark');
  const marks = SJ.judges(ok, () => .5), fall = SJ.judges({...ok, fall: true}, () => .5), two = SJ.judges({...ok, kind: 'two'}, () => .5);
  assert.ok(marks.every(m => m >= 17), `a clean Telemark: ${marks}`);
  assert.ok(fall.every(m => m <= 12), `a fall: ${fall}`);
  assert.ok(SJ.styleOf(two) < SJ.styleOf(marks), 'two feet costs style');
  assert.ok(SJ.styleOf(SJ.judges({...ok, take: null}, () => .5)) <= SJ.styleOf(marks) - 8, 'no take-off costs style');
  assert.deepEqual(GS.badgesFor({dist: 66, fall: false, kind: 'telemark', take: null, marks: [20, 20, 20, 20, 20]}), ['skijump'], 'no Telemark badge without a take-off');
});

test('scoring: 60 points at K and 1.8 a metre, five judges less the highest and the lowest, wind and gate points', () => {
  assert.equal(SJ.distancePoints(120), 60);
  assert.equal(SJ.distancePoints(144), 103.2);// Robert Johansson's hill record (2019)
  assert.equal(SJ.distancePoints(134.5), 86.1);
  assert.equal(SJ.distancePoints(100), 24);
  assert.equal(SJ.styleOf([18.5, 19, 19, 18.5, 19]), 56.5);
  assert.equal(SJ.styleOf([17, 20, 18, 18.5, 16]), 53.5);
  assert.equal(SJ.windPoints(1), -9.7);assert.equal(SJ.windPoints(-1), 11.8);assert.equal(SJ.windPoints(0), 0);
  assert.equal(SJ.gatePoints(I.refGate - 2), 11.6);assert.equal(SJ.gatePoints(I.refGate + 1), -5.8);
  const s = SJ.score({dist: 134.5, marks: [18.5, 19, 19, 18.5, 19], wind: .35, gate: I.refGate});
  assert.deepEqual(s, {distance: 86.1, style: 56.5, wind: -3.4, gate: 0, total: 139.2});
});

test('the skiing kit: legs reach, the net field goes and comes back, snow and ice', () => {
  for (const [hy, z] of [[.84, 0], [.6, .2], [.48, .1], [.8, -.25]]) {
    const k = Kit.legIK(hy, z), th = .43, kx = Math.sin(k.hip) * th, ky = -Math.cos(k.hip) * th, a = k.hip + k.knee, fx = kx + Math.sin(a) * th, fy = ky - Math.cos(a) * th;
    assert.ok(Math.hypot(fx - z, fy + hy) < .01, `the foot reaches ${hy}, ${z}`);
  }
  const st = {kind: 1, phase: 'fly', lean: 72, vee: 38, roll: -6, crouch: .4, skiPitch: 12, tele: .5}, back = Kit.readNet(JSON.parse(JSON.stringify(Kit.netState(st))));
  assert.deepEqual(back, st);assert.equal(Kit.readNet(null), null);
  assert.ok(Kit.accel({v: 20, slope: 36 * RAD, mu: Kit.SURFACE.ice}) > Kit.accel({v: 20, slope: 36 * RAD, mu: Kit.SURFACE.soft}), 'ice is faster than soft snow');
  assert.ok(Kit.accel({v: 30, slope: 0}) < 0, 'on the flat you slow down');
});

test('the way up: lobby → lift → platform → stair → start house → the bar, and the in-run down to the table', () => {
  const top = I.at(I.length), P = HM.PLATFORM, S = HM.STAIR, Ho = HM.HOUSE, C = HM.CABIN, M = HM.MUSEUM, Tw = HM.TOWER;
  const inside = (r, d, o) => d >= r.d0 && d <= r.d1 && o >= r.o0 && o <= r.o1;
  // the lift: its cabin stands in the museum and comes up through the platform, outside the tower's core
  assert.ok(inside(M, C.d, C.o) && inside(P, C.d, C.o) && !inside(Tw, C.d, C.o), 'the lift runs from the museum to the platform');
  const out = C.o - C.w / 2 - .9;assert.ok(inside(P, C.d, out) && !inside(Tw, C.d, out) && !(out >= S.o0 && out <= S.o1), 'you step out onto the platform');
  // the stair from the platform down to the start house: inside both, at a walkable angle
  assert.ok(inside(P, S.dTop, S.o0) && inside(Ho, S.dLow, S.o1), 'the stair joins the platform and the start house');
  const angle = Math.atan2(P.y - top.y, S.dTop - S.dLow) / RAD;assert.ok(angle > 20 && angle < 40, `the stair is ${angle.toFixed(0)}°`);
  // the start house floor is the in-run's top; the start bars are in the in-run below it
  assert.ok(top.d > Ho.d0 && top.d <= Ho.d1 + .01, 'the in-run starts at the start house');
  for (const g of [1, I.gates]) {const p = I.at(I.gateSb(g));assert.ok(p.d >= top.d && p.d <= top.d + 15, `gate ${g} is just below the start house (d ${p.d.toFixed(1)})`);}
  // the in-run (with its stairs) falls steadily to the edge, and the steps at the table go down onto the knoll
  let prev = top.y;for (let sb = I.length; sb >= 0; sb -= .5) {const y = I.at(sb).y;assert.ok(y <= prev + 1e-9, 'the in-run falls all the way');prev = y;}
  assert.ok(Math.abs(I.at(0).y) < 1e-9 && H.groundY(6) < -3 && H.groundY(6) > -5, 'the table to the knoll');
  // the hill is wider than the in-run everywhere, so you can walk off the table onto it
  for (let d = 0; d <= 200; d += 10) assert.ok(HM.halfWidth(d) > HM.DECK.o1, 'the hill is wider than the in-run at ' + d);
});

test('records, badges and prize money; the account keeps the better of two', () => {
  let s = GS.readSave(null);assert.deepEqual(s, {v: 1, best: null, top: [], jumps: 0, today: null});
  const jumps = [[118, 112.4, 0], [131.5, 136.2, 0], [140, 80, 1], [96, 70, 0], [125, 120, 0], [102, 80, 0], [110, 95, 0], [100, 75, 0], [90, 60, 0], [99, 72, 0], [101, 74, 0], [127, 125, 0]];
  let last = null;
  jumps.forEach(([dist, total, fall], i) => {last = GS.record(s, {dist, total, gate: 16, kind: 'telemark', fall: !!fall}, `2026-12-03T10:${String(i).padStart(2, '0')}:00Z`);s = last.save;});
  assert.equal(s.jumps, 12);assert.equal(s.top.length, 10);assert.equal(s.best.dist, 131.5, 'a fall is never the best jump');
  assert.ok(s.top.every((e, i) => i === 0 || s.top[i - 1].total >= e.total), 'the top 10 by points');
  assert.equal(last.rank, 2);assert.equal(s.today.best, 131.5);
  assert.deepEqual(GS.badgesFor({dist: 136, fall: false, kind: 'telemark', take: {q: 1}, marks: [19, 19.5, 19, 18, 20]}), ['skijump', 'skijump-k', 'skijump-hs', 'skijump-telemark']);
  assert.deepEqual(GS.badgesFor({dist: 136, fall: true, kind: null}), ['skijump']);
  assert.deepEqual(GS.badgesFor({dist: 121, fall: false, kind: 'telemark', take: {q: 1}, marks: [19, 18.5, 18.5, 19, 20]}), ['skijump', 'skijump-k']);
  assert.equal(GS.prize({fall: true, total: 100}), 0);assert.ok(GS.prize({fall: false, total: 120}) === 20);
  const a = JSON.stringify(s), b = JSON.stringify({v: 1, best: {dist: 133, total: 140}, top: [{dist: 133, total: 140, at: 'x'}], jumps: 3, today: {date: '2026-12-04', best: 133}});
  const m = JSON.parse(Progress.merge({'haarklous-skijump-v1': a}, {'haarklous-skijump-v1': b})['haarklous-skijump-v1']);
  assert.equal(m.best.dist, 133);assert.equal(m.jumps, 12);assert.equal(m.top.length, 10);assert.equal(m.top[0].total, 140);assert.equal(m.today.date, '2026-12-04');
  assert.ok(Progress.hasProgress({'haarklous-skijump-v1': a}) && !Progress.hasProgress({'haarklous-skijump-v1': JSON.stringify({jumps: 0})}));
});

test('the patch: its box, the south edge at s -1200 for the west, no overlap with the other patches, within the budget', () => {
  const patches = window.DISTRICTS.map(District.decode), h = patches.find(d => d.name === 'holmenkollen');
  assert.ok(h, 'the holmenkollen patch is loaded');
  assert.ok(h.x0 >= -7008 && h.x1 <= -4800 && h.s0 >= -3904 && h.s1 <= -1200 && h.s1 > -1210, `box ${h.x0}…${h.x1}, ${h.s0}…${h.s1}`);
  for (const d of patches) {
    if (d === h) continue;
    const ox = Math.min(h.x1, d.x1) - Math.max(h.x0, d.x0), os = Math.min(h.s1, d.s1) - Math.max(h.s0, d.s0);
    assert.ok(ox <= 1e-6 || os <= 1e-6, `overlaps ${d.name}`);
  }
  // the old ±800 m square and Grefsen (-800…2304 × -3504…-400) are far to the east
  assert.ok(h.x1 < -800, 'west of the old square and of Grefsen');
  const kb = f => fs.statSync(path.join(root, f)).size / 1024;
  assert.ok(kb('holmenkollen-data.js') + kb('holmenkollen-extra-data.js') < 1200, 'the data stays within about 1.2 MB');
  // the jump is inside the patch, and its hill was shaped into the patch's ground
  const F = HM.frameOf(window.HOLMENKOLLEN);for (const [d, o] of [[-110, -20], [260, 40], [260, -40]]) {const p = F.L(d, o);assert.ok(District.covers(h, p[0], p[1]), `the jump's corner ${d}, ${o} is in the patch`);}
  const copy = [District.decode(window.DISTRICTS.find(d => d.name === 'holmenkollen'))], r = HM.prepare(copy, window.HOLMENKOLLEN, District, H.groundY);
  assert.ok(r.shaped > 200, `${r.shaped} ground points shaped under the hill`);
  const p = F.L(H.Kd, 0), y = District.height(copy[0], p[0], p[1]) - (window.HOLMENKOLLEN.jump.groundAsl + H.table + copy[0].seaRel);
  assert.ok(Math.abs(y - (H.groundY(H.Kd) - .35)) < .3, `the ground at K lies just under the hill (${(y - H.groundY(H.Kd)).toFixed(2)} m)`);
  assert.ok(!copy[0].buildings.some(b => (window.HOLMENKOLLEN.drop || []).includes(b.id)), 'the stands and the old jump building in the patch are gone');
  const onHill = (x, s) => {const q = F.toJ(x, s);return q.d > -12 && q.d < 245 && Math.abs(q.o) < HM.halfWidth(Math.max(0, q.d)) + 8;};
  assert.ok(copy[0].roads.every(r => {for (let i = 0; i < r.p.length; i += 2) if (onHill(r.p[i], r.p[i + 1])) return false;return true;}), 'no road or path is left on the hill');
});

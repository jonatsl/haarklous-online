// Driver jobs (issue #248): the bike courier's terms and tips, the bus and tram termini and routes read from the transit data,
// the timetable's pay per stop, the tram and bus driving steps, the passengers, and the boards that offer the jobs.
const test = require('node:test');
const assert = require('node:assert/strict');
const DJ = require('../driving-jobs.js');
const TT = require('../transit-timetable.js');
const DATA = require('../transit-data.js');
const OJ = require('../oddjobs.js');
const N = TT.decode(DATA);

test('courier: a moped gets less time than a bicycle; tips for speed, none when late', () => {
  const b = DJ.courierTerms(400, 'bicycle'), m = DJ.courierTerms(400, 'moped');
  assert.ok(m.limit < b.limit, 'the moped is faster');
  assert.ok(b.pay >= 60 && b.pay <= 70, `bicycle pay ${b.pay}`);
  assert.ok(DJ.courierTerms(800, 'bicycle').pay > b.pay, 'further pays more');
  assert.equal(DJ.courierTerms(400, 'car').ride, 'bicycle', 'anything else counts as a bicycle');
  const fast = DJ.courierTip(b, b.limit * .4), mid = DJ.courierTip(b, b.limit * .75), slow = DJ.courierTip(b, b.limit * .99), late = DJ.courierTip(b, b.limit + 1);
  assert.equal(fast, Math.round(b.pay * .45), 'the full tip at half the time or less');
  assert.ok(fast > mid && mid > slow, 'faster = more');
  assert.equal(late, 0);assert.equal(DJ.courierTip(b, -1), 0);
});

test('termini are read from the transit data: buses and trams that start inside the map', () => {
  const T = DJ.termini(N);
  const bus = T.filter(t => t.mode === 'bus'), tram = T.filter(t => t.mode === 'tram');
  assert.ok(bus.length >= 8, `bus termini ${bus.length}`);assert.ok(tram.length >= 3, `tram termini ${tram.length}`);
  const gref = tram.find(t => /Grefsen stasjon/.test(t.name));assert.ok(gref, 'Grefsen stasjon (trams 17 and 18) near home');
  assert.deepEqual(gref.dirs.map(d => d.dir.line.ref).sort(), ['17', '18']);
  assert.ok(tram.find(t => t.name === 'Majorstuen'), 'Majorstuen');
  assert.ok(bus.find(t => /Helsfyr/.test(t.name)), 'Helsfyr T');assert.ok(bus.find(t => /Jernbanetorget/.test(t.name)), 'Jernbanetorget');
  for (const t of T) for (const e of t.dirs) {assert.equal(e.dir.edge[0], 0, 'starts inside the map');assert.ok(!e.dir.line.night);assert.equal(e.dir.line.mode, t.mode);}
  // a smaller map: only the termini inside it
  const near = DJ.termini(N, (x, s) => Math.hypot(x, s) < 1500);assert.ok(near.length < T.length && near.every(t => Math.hypot(t.x, t.s) < 1500));
});

test('a route: the line\'s stops in order with the timetable\'s times, ending where the line leaves the map', () => {
  const gref = DJ.termini(N).find(t => /Grefsen stasjon/.test(t.name)), dir = gref.dirs[0].dir, R = DJ.route(dir, 0, 6);
  assert.equal(R.mode, 'tram');assert.equal(R.stops.length, 7, 'the first stop and six more');
  assert.equal(R.stops[0].plan, R.hold, 'the first departure after the hold');
  for (let i = 1; i < R.stops.length; i++) {
    const a = R.stops[i - 1], b = R.stops[i];
    assert.ok(b.d > a.d && b.k > a.k, 'in order along the line');
    const real = dir.TD[b.k] - dir.TD[a.k];assert.ok(b.plan - a.plan >= real && b.plan - a.plan < real * 1.2 + 1, 'the real running time with a little slack');
    assert.ok(b.name && b.pole, `${b.name}: a stop pole`);
  }
  assert.ok(R.stops[6].last && !R.stops[5].last);
  // a line that leaves the map: the route stops at its last stop inside
  const out = N.dirs.find(d => d.line.mode === 'bus' && !d.edge[0] && d.stops.some(s => !s.place));
  if (out) {const R2 = DJ.route(out, 0, 99);assert.ok(R2.stops.every(s => out.stops[s.si].place));}
});

test('pay per stop: full inside the window, less when late, even less when early, never under a quarter', () => {
  for (const mode of ['bus', 'tram']) {
    const P = DJ.PAY[mode], full = P.base + P.bonus;
    assert.deepEqual(DJ.stopPay(mode, 0), {kr: full, verdict: 'on time', diff: 0});
    assert.equal(DJ.stopPay(mode, P.win).kr, full);assert.equal(DJ.stopPay(mode, -P.win).verdict, 'on time');
    const late = DJ.stopPay(mode, P.win + 30), early = DJ.stopPay(mode, -(P.win + 30));
    assert.equal(late.verdict, 'late');assert.equal(early.verdict, 'early');
    assert.ok(late.kr < full && early.kr < late.kr, `${mode}: early costs more than late (${early.kr} < ${late.kr})`);
    assert.equal(DJ.stopPay(mode, 3600).kr, Math.round(full * .25));assert.equal(DJ.stopPay(mode, -3600).kr, Math.round(full * .25));
  }
  assert.ok(DJ.PAY.tram.win < DJ.PAY.bus.win, 'the tram keeps a tighter timetable');
});

test('the tram: power to 50 km/h, the brakes stop it and never back it, the emergency brake is harder', () => {
  const v = {speed: 0};for (let i = 0; i < 600; i++) DJ.tramStep(v, {throttle: 1}, 1 / 30);
  assert.ok(v.speed > 13 && v.speed <= DJ.TRAM.vmax, `top ${v.speed}`);
  const a = {speed: 10}, b = {speed: 10};DJ.tramStep(a, {brake: .5}, .5);DJ.tramStep(b, {brake: 1}, .5);assert.ok(b.speed < a.speed, 'the emergency brake');
  const c = {speed: 1};for (let i = 0; i < 100; i++) DJ.tramStep(c, {brake: 1}, 1 / 30);assert.equal(c.speed, 0);
  const d = {speed: 5};for (let i = 0; i < 30; i++) DJ.tramStep(d, {}, 1 / 30);assert.ok(d.speed < 5 && d.speed > 4.9, 'it rolls on');
});

test('the bus: about 60 km/h, the door brake holds it, L2 at a standstill backs it, it turns wider than a car', () => {
  const v = {speed: 0, steer: 0, yaw: 0};for (let i = 0; i < 900; i++) DJ.busStep(v, {throttle: 1}, 1 / 30);
  assert.ok(v.speed > 15 && v.speed <= DJ.BUS.vmax);
  const h = {speed: 0, steer: 0, yaw: 0};for (let i = 0; i < 60; i++) DJ.busStep(h, {throttle: 1, doorBrake: true}, 1 / 30);assert.equal(h.speed, 0, 'doors open: it stays');
  const r = {speed: 0, steer: 0, yaw: 0};for (let i = 0; i < 60; i++) DJ.busStep(r, {brake: 1}, 1 / 30);assert.ok(r.speed < -1, 'backing');
  // turning circle at 5 m/s with full lock: a radius of about wb / tan(lock) (a car's 2.6 m wheelbase would be much tighter)
  const t = {speed: 5, steer: 0, yaw: 0};for (let i = 0; i < 90; i++) {DJ.busStep(t, {throttle: .3, steer: 1}, 1 / 30);t.speed = 5;}
  const R = t.speed / Math.abs((t.yaw - (() => {const q = {...t};DJ.busStep(q, {throttle: .3, steer: 1}, 1 / 30);return q.yaw;})()) * 30);
  assert.ok(R > 7 && R < 14, `radius ${R.toFixed(1)} m`);
});

test('passengers: a few get on, a few off, everyone off at the last stop; the same on every computer', () => {
  let on = 0, off = 0;for (let i = 0; i < 7; i++) {const r = DJ.riders(42, i, 7);assert.deepEqual(r, DJ.riders(42, i, 7));assert.ok(r.on <= 4 && r.off <= 4);on += r.on;off += r.off;}
  assert.equal(DJ.riders(42, 0, 7).off, 0, 'nobody gets off at the first stop');assert.equal(DJ.riders(42, 6, 7).on, 0);assert.ok(DJ.riders(42, 6, 7).off >= 1);
  assert.ok(on > 0, 'people get on');
});

test('the boards offer the driver jobs; the record of a shift is the odd jobs\' record', () => {
  for (const id of ['courier', 'bus', 'tram']) {const j = OJ.OLD[id];assert.ok(j && j.icon && j.name && j.pay && j.text, id);assert.ok(OJ.boardJobs('jernbanetorget').includes(id));}
  const save = OJ.fresh();assert.ok(OJ.record(save, {id: 'tram', n: 7, kr: 300}).best);assert.ok(!OJ.record(save, {id: 'tram', n: 7, kr: 200}).best);
  assert.equal(save.best.tram, 300);assert.equal(save.done.tram, 2);
  assert.deepEqual(OJ.marks(save), [], 'driver jobs do not count for the odd-jobs badges');
});

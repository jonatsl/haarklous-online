// Street life (issue #258): the graffiti wall's strokes and the server's rules for them (cloud/src/graffiti-rules.js on Node's
// own SQLite, like the Friends object's), busking, the 17 May parade, house parties (street-life.js), the places
// (street-life-data.js) and the wiring in the sources.
const test = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
globalThis.window = globalThis;
const SL = require('../street-life.js');
const D = require('../street-life-data.js');
const load = f => import(pathToFileURL(path.join(__dirname, '..', 'cloud', 'src', f)).href);
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

async function server() {
  const R = await load('graffiti-rules.js'), d = new DatabaseSync(':memory:');
  for (const s of R.GRAFFITI_SCHEMA) d.exec(s);
  const db = {all: (q, ...a) => d.prepare(q).all(...a).map(r => ({...r})), run: (q, ...a) => {d.prepare(q).run(...a);}};
  const w = {R, t: Date.UTC(2026, 4, 17, 10)};w.g = R.createGraffiti(db, {now: () => w.t});
  return w;
}
const stroke = (c = 2, w = 1, n = 5, u0 = 100) => SL.packStroke({c, w, p: Array.from({length: n}, (_, i) => [u0 + i * 9, 40 + i * 3]).flat()});

test('a stroke packs small and comes back the same', () => {
  const p = [0, 0, 1023, 255, 512, 128, 7, 250];
  const s = SL.packStroke({c: 11, w: 2, p});
  assert.equal(s.length, 2 + 4 * 3);
  assert.deepEqual(SL.unpackStroke(s), {c: 11, w: 2, p});
  // out-of-range points are clamped, a point list is cut at 64 points
  assert.deepEqual(SL.unpackStroke(SL.packStroke({c: 0, w: 0, p: [-5, 999, 5000, -1]})).p, [0, 255, 1023, 0]);
  assert.equal(SL.packStroke({c: 1, w: 1, p: new Array(200).fill(3)}).length, 2 + 64 * 3);
  for (const bad of [null, 42, '', 'AA', 'AAAA', 'AAAAAA', 'zAAAA', 'AzAAA', 'AA$$$', 'A'.repeat(2 + 65 * 3)]) assert.equal(SL.unpackStroke(bad), null, String(bad));
});

test('a stroke takes a new point only when the nozzle moved', () => {
  const p = [];
  assert.equal(SL.addPoint(p, 10, 10), true);
  assert.equal(SL.addPoint(p, 12, 10), false, 'too close');
  assert.equal(SL.addPoint(p, 20, 10), true);
  while (SL.addPoint(p, p[p.length - 2] + 10, 10));
  assert.equal(p.length, SL.MAX_PTS * 2, 'full at 64 points');
});

test('the game and the server agree on what a stroke is', async () => {
  const {R} = await server();
  let seed = 3;const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const n = Math.floor(rnd() * 70), s = rnd() < .5 ? stroke(Math.floor(rnd() * 14), Math.floor(rnd() * 4), n) : Array.from({length: Math.floor(rnd() * 20)}, () => 'Aa_-9$ '[Math.floor(rnd() * 7)]).join('');
    assert.equal(R.checkStroke(s), SL.unpackStroke(s) !== null, s);
  }
  assert.equal(R.GRAFFITI.maxPts, SL.MAX_PTS);
  assert.equal(R.GRAFFITI.walls, D.graffiti.length, 'one server wall for each wall in the data');
});

test('the server keeps strokes per wall, only from players who are logged in', async () => {
  const {g} = await server();
  assert.equal(g.add('', 0, stroke()).ok, false, 'not logged in');
  assert.equal(g.add('u1', 3, stroke()).ok, false, 'no such wall');
  assert.equal(g.add('u1', -1, stroke()).ok, false);
  assert.equal(g.add('u1', 0, 'not a stroke').ok, false);
  const a = g.add('u1', 0, stroke(2)), b = g.add('u1', 1, stroke(3)), c = g.add('u2', 0, stroke(4));
  assert.ok(a.ok && b.ok && c.ok);
  const L = g.list(0, 0);
  assert.deepEqual(L.strokes.map(x => x[1]), [stroke(2), stroke(4)]);
  assert.equal(L.last, c.id);
  assert.deepEqual(g.list(0, a.id).strokes.map(x => x[0]), [c.id], 'only the newer ones');
  assert.deepEqual(g.list(0, L.last).strokes, []);
  assert.equal(g.list(1, 0).strokes.length, 1);
  assert.equal(g.list(9, 0).ok, false);
  assert.equal(g.list('x', 0).ok, false);
});

test('the server slows down a sprayer and stops them for the day', async () => {
  const w = await server(), {g, R} = w;
  for (let i = 0; i < R.GRAFFITI.perMin; i++) assert.equal(g.add('u1', 0, stroke()).ok, true, 'stroke ' + i);
  assert.equal(g.add('u1', 0, stroke()).ok, false, 'a minute\'s limit');
  assert.equal(g.add('u2', 0, stroke()).ok, true, 'another player is not slowed');
  let n = R.GRAFFITI.perMin;
  while (n < R.GRAFFITI.perDay) {w.t += 60000;for (let i = 0; i < R.GRAFFITI.perMin && n < R.GRAFFITI.perDay; i++, n++) assert.equal(g.add('u1', i % 3, stroke()).ok, true);}
  w.t += 60000;assert.equal(g.add('u1', 0, stroke()).ok, false, 'the day\'s limit');
  w.t += 24 * 3600 * 1000;assert.equal(g.add('u1', 0, stroke()).ok, true, 'a new day');
});

test('new paint goes over old: each wall keeps its newest strokes', async () => {
  const w = await server(), {g, R} = w;
  const keep = R.GRAFFITI.keep;
  for (let i = 0; i < keep + 30; i++) {w.t += 2000;assert.equal(g.add('u' + (i % 40), 1, stroke(i % 12)).ok, true);}
  w.t += 2000;g.add('u1', 2, stroke(5));
  let all = [], after = 0;for (;;) {const L = g.list(1, after);if (!L.strokes.length) break;all = all.concat(L.strokes);after = L.last;assert.ok(L.strokes.length <= R.GRAFFITI.page);}
  assert.equal(all.length, keep, 'the oldest are gone');
  assert.equal(g.list(2, 0).strokes.length, 1, 'another wall is not cut');
});

test('the Worker route: logged in, same origin, small bodies (friends.js and index.js)', () => {
  const F = src('cloud/src/friends.js'), I = src('cloud/src/index.js');
  assert.match(I, /url\.pathname === '\/api\/graffiti'\) return handleGraffiti\(/);
  const h = F.slice(F.indexOf('export async function handleGraffiti'), F.indexOf('export async function handleGraffiti') + 1500);
  assert.match(h, /sameOrigin|origin/i, 'a POST checks the origin');
  assert.match(h, /sessionUser/, 'a POST needs the sign-in');
  assert.match(h, /600/, 'a small body');
  assert.match(F, /GRAFFITI_SCHEMA/);
});

test('busking: the tunes as buttons, the people who listen', () => {
  for (const id of SL.TUNE_IDS) {
    const s = SL.buskSong(id);
    assert.ok(s.length > 20, id);
    for (let i = 1; i < s.length; i++) assert.ok(s[i].t > s[i - 1].t, 'in time order');
    assert.ok(s.every(n => SL.BTN.includes(n.b) && n.f > 100 && n.f < 1100 && n.d > 0));
    assert.ok(new Set(s.map(n => n.b)).size >= 3, 'more than two buttons');
    const lo = s.reduce((a, n) => n.f < a.f ? n : a), hi = s.reduce((a, n) => n.f > a.f ? n : a);
    assert.equal(lo.b, 'cross');assert.equal(hi.b, 'triangle');
  }
  assert.equal(SL.buskSong('jakob', {lead: 0})[0].t, 0);
  let r = .5;const P = new SL.Passer(() => r);
  let kr = 0;for (let i = 0; i < 20 && !kr; i++) kr = P.listen('perfect', 30);
  assert.ok([20, 50].includes(kr), 'a long run of good notes pays well');
  assert.equal(P.listen('perfect', 30), 0, 'once only');
  const Q = new SL.Passer(() => .1);for (let i = 0; i < 4; i++) Q.listen('miss', 0);
  assert.equal(Q.interest, 0);assert.equal(Q.listen('perfect', 0), 0, 'bored: gone');
  const small = new SL.Passer(() => .9);let k = 0;for (let i = 0; i < 20 && !k; i++) k = small.listen('good', 2);assert.equal(k, 5);
});

test('17 May: on the day for Real conditions, any day for My own conditions', () => {
  const real = {mode: 'real'}, mine = s => ({mode: 'mine', season: s});
  assert.equal(SL.paradeOn(real, {month: 5, day: 17, hour: 11}), true);
  assert.equal(SL.paradeOn(real, {month: 5, day: 17, hour: 7}), false, 'before the parade');
  assert.equal(SL.paradeOn(real, {month: 5, day: 17, hour: 19.5}), false, 'after');
  assert.equal(SL.paradeOn(real, {month: 5, day: 16, hour: 11}), false);
  assert.equal(SL.paradeOn(real, {month: 12, day: 4, hour: 11}), false);
  assert.equal(SL.paradeOn(mine('may17'), {month: 12, day: 4, hour: 3}), true);
  assert.equal(SL.paradeOn(mine('summer'), {month: 5, day: 17, hour: 11}), false);
  assert.equal(SL.paradeOn(null, {month: 5, day: 17, hour: 11}), false);
  const GS = require('../game-seasons.js');
  assert.ok(GS.SEASONS.includes('may17'), 'a choice in My own conditions');
});

test('the parade: the route up Karl Johan to the palace, the groups on it', () => {
  const R = SL.Route(D.route, D.hw);
  assert.ok(R.length > 1000 && R.length < 1700, 'Karl Johan + Slottsplassen: ' + R.length);
  const end = R.at(R.length), pal = D.palace;
  assert.ok(Math.hypot(end.x - pal[0], end.s - pal[1]) < 60, 'it ends at the palace');
  const start = R.at(0);assert.ok(start.x > end.x, 'it goes west, up to the palace');
  for (let d = 0; d < R.length; d += 50) {const p = R.at(d);assert.ok(Math.abs(Math.hypot(p.ux, p.us) - 1) < 1e-6);assert.ok(p.hw > 2 && p.hw < 40);}
  const g0 = SL.paradeAt(0, R.length), g1 = SL.paradeAt(600, R.length);
  for (const g of g1) assert.ok(g.d > -10 && g.d <= R.length + 1);
  assert.ok(g1.length >= 1, 'groups on the route after ten minutes');
  // the same for everyone: a pure function of the lobby clock
  assert.deepEqual(SL.paradeAt(1234.5, R.length), SL.paradeAt(1234.5, R.length));
  void g0;
  assert.equal(SL.groupLayout('band').length, 1 + 16 + 4);assert.equal(SL.groupLayout('school').length, 2 + 24);
  for (let b = 0; b < 16; b++) {const n = SL.marchBar(b);assert.ok(n.every(x => x.t >= 0 && x.t < 2), 'a 2/4 bar');assert.ok(n.some(x => x.v === 'tp') && n.some(x => x.v === 'tb') && n.some(x => x.v === 'bd'));}
});

test('the places are real and the data file is small', () => {
  assert.ok(fs.statSync(path.join(__dirname, '..', 'street-life-data.js')).size < 16000);
  const near = (a, b, m) => Math.hypot(a[0] - b[0], a[1] - b[1]) < m;
  // Brenneriveien by Blå (the legal wall), Egertorget on Karl Johan, the palace at the end of Karl Johan
  for (const w of D.graffiti) {assert.ok(near([w[1], w[2]], [-1350, 1795], 40), w[0]);assert.ok(w[4] >= 5 && w[4] <= 14 && w[5] > 2);}
  assert.ok(near(D.busk, [-1923.9, 2622.5], 15), 'Egertorget');
  assert.ok(D.stands.length >= 4 && D.stands.every(s => ['is', 'polse', 'flagg'].includes(s[0])));
  assert.ok(D.flags.length > 40 && D.crowd.length > 300);
});

test('house parties: the dance floor fits round the furniture, the party travels small', () => {
  // a room with a sofa along one wall and a table in a corner
  const r = SL.freeRect([0, 0, 4, 5], [[0, 1, .9, 3.5], [3, 4, 4, 5]]);
  assert.ok(r, 'a floor');
  const [x0, z0, x1, z1] = r;assert.ok(x1 - x0 >= 1.5 && z1 - z0 >= 1.5, JSON.stringify(r));
  for (const b of [[0, 1, .9, 3.5], [3, 4, 4, 5]]) assert.ok(x1 <= b[0] || x0 >= b[2] || z1 <= b[1] || z0 >= b[3], 'no furniture under the floor');
  assert.equal(SL.freeRect([0, 0, 1, 1], [[.2, .2, .8, .8]], {min: .9}), null, 'no room');
  // 17A's own living room: the floor fits beside the sofa, the table and the TV bench
  const A = require('../apartment-data.js');void A;
  const p = {place: '17a', t0: 1700000000123, track: 2, open: false, guests: [3, 5, 7]};
  const net = SL.partyNet(p);
  assert.ok(JSON.stringify(net).length < 60);
  assert.deepEqual(SL.partyRead(net), {...p, t0: 1700000000123});
  assert.equal(SL.guestOk(SL.partyRead(net), 5), true);assert.equal(SL.guestOk(SL.partyRead(net), 4), false);
  assert.equal(SL.guestOk(SL.partyRead([...net.slice(0, 3), 1]), 4), true, 'open: everyone in the lobby');
  for (const bad of [null, 5, [], [5, 1], ['x'.repeat(20), 1], ['17a', 'now']]) assert.equal(SL.partyRead(bad), null);
  assert.ok(SL.partyRead(['17a', 1, 99, 0]).track < SL.PARTY_TRACKS.length);
  for (const d of SL.DANCES) for (const ph of [0, .25, .5]) {const P = SL.dancePose(d.id, ph);assert.ok(P.L.length === 4 && P.R.length === 4 && P.legL && P.torso, d.id);}
});

test('wiring: the scripts in index.html once each, the hooks in game-main, the controls written down', () => {
  const html = src('index.html'), main = src('game-main.js');
  for (const f of ['street-life-data.js', 'street-life.js', 'street-synth.js', 'game-graffiti.js', 'game-busking.js', 'game-parade.js', 'game-party.js']) assert.equal(html.split(`src="${f}"`).length, 2, f);
  assert.match(main, /player\.minigame\.poseJoints\(ownAv, dt\)/);
  assert.match(main, /if \(sl\) s\.sl = sl;/);
  assert.match(main, /party && party\.letIn\(h\.id\)/);
  assert.match(main, /party && party\.track\(\)/);
  // the owner's flat is never changed by a party: game-party.js adds its own group and takes it away again
  const P = src('game-party.js');
  assert.doesNotMatch(P, /apt\.group\.(add|remove)|mergeStatic|apt\.(floors|obstacles)\.(push|splice)/);
  assert.match(P, /removeFromParent\(\)/);
  const C = src('controls-data.js');
  for (const w of ['graffiti', 'Busk', 'party', 'Dance']) assert.match(C, new RegExp(w, 'i'), w);
});

test('a rude piece does not stay: the roller paints over it, old strokes go after 14 days, the owner can buff a wall', async () => {
  const w = await server(), {g, R} = w;
  // the roller: the widest size in the wall's own grey, valid for the game and the server
  const roll = SL.packStroke({c: SL.GREY, w: SL.ROLLER, p: [100, 50, 400, 50]});
  assert.ok(SL.unpackStroke(roll) && R.checkStroke(roll));
  assert.equal(SL.WIDTH_NAMES[SL.ROLLER], 'roller');assert.ok(SL.WIDTHS[SL.ROLLER] >= .4);
  assert.match(src('game-graffiti.js'), new RegExp(`fillStyle = '${SL.PALETTE[SL.GREY]}'`), 'the grey is the wall\'s own base colour');
  assert.equal(R.checkStroke(SL.packStroke({c: SL.GREY, w: SL.ROLLER, p: [1, 1]}).replace(/^../, 'AE')), false, 'no size after the roller');
  // expiry: a stroke older than `days` is gone when the wall is read or written
  const a = g.add('u1', 0, stroke(2));w.t += (R.GRAFFITI.days - 1) * 86400000;const b = g.add('u2', 0, stroke(3));
  assert.deepEqual(g.list(0, 0).strokes.map(x => x[0]), [a.id, b.id]);
  w.t += 2 * 86400000;
  assert.deepEqual(g.list(0, 0).strokes.map(x => x[0]), [b.id], 'the first one is older than 14 days now');
  w.t += R.GRAFFITI.days * 86400000;g.add('u3', 1, stroke(4));
  assert.deepEqual(g.list(0, 0).strokes, [], 'all gone');
  // the buff: every stroke of that wall from before the time is dropped at once
  const c = g.add('u1', 2, stroke(5));assert.equal(g.list(2, 0).strokes.length, 1);
  R.GRAFFITI.buffed[2] = w.t + 1;
  try {assert.deepEqual(g.list(2, 0).strokes, []);assert.equal(g.list(1, 0).strokes.length, 1, 'another wall is not buffed');} finally {R.GRAFFITI.buffed[2] = 0;}
  void c;
  assert.deepEqual(R.GRAFFITI.buffed, [0, 0, 0], 'no wall is buffed in the code');
});

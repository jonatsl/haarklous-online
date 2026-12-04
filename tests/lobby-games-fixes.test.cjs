// Lobby games, the faults found when the heist was played with three real players and capture the flag with two (issue #315).
// The rules are lobby-games.js; the data is tools/make-lobby-games.cjs's lobby-games-data.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const LG = require('../lobby-games.js');
const DATA = require('../lobby-games-data.js');
const H = DATA.heist, HE = LG.HEIST;
const SEEDS = [1, 77, 12345, 3033547702];

// a tiny lobby: each player keeps its own st.lg; the "server" passes them round as JSON (as the Worker relays them)
function lobby(n, s) {
  const P = Array.from({length: n}, (_, i) => ({id: i + 1, name: `P${i + 1}`, p: [0, 0], lg: {s, j: s[3] - 5 + i * .1, n: i}}));
  const view = () => P.map(q => ({id: q.id, name: q.name, p: q.p.slice(), ok: true, lg: LG.readLg(JSON.parse(JSON.stringify(q.lg)))})).filter(q => q.lg);
  return {P, view};
}

test('the heist: after a good warning the safe-cracker hides until the patrol has passed, so a good lookout means no strike', () => {
  for (const seed of SEEDS) {
    const passes = LG.patrolPasses(seed, 1000, 900, H.patrol), spans = LG.dangerSpans(H.patrol, passes, H.office), L = LG.routeLen(H.patrol);
    let strikes = 0, turned = 0, longest = 0;
    spans.forEach((D, k) => {
      if (!D) return;longest = Math.max(longest, D.b - D.a);
      // the lookout shouts 2 s before the car comes near; the cracker turns the dial every 0.05 s unless the HUD says HIDE
      const warn = D.a - 2;assert.ok(LG.warnFor(spans, warn).good && LG.warnFor(spans, warn).k === k);
      for (let t = D.a - 6; t < D.b + 3; t += .05) {
        if (LG.hiding(spans, [warn], t)) continue;turned++;
        if (LG.danger(LG.patrolAt(H.patrol, passes, t, L), H.office)) strikes++;
      }
      assert.ok(!LG.hiding(spans, [warn], D.b + HE.hideAfter + .05), 'and the crew can go on after the pass');
    });
    assert.equal(strikes, 0, `seed ${seed}: no strike with a good lookout`);assert.ok(turned > 0);
    // why the old 9 s of hiding gave a strike on every pass: the patrol is near for longer than that
    assert.ok(longest + 2 > 9, `the patrol is near for ${longest.toFixed(1)} s`);
    // alone the game's own lookout warns 4 s before; the hide lasts past the danger too (it ended 2.5 s too early before)
    for (const D of spans) if (D) for (let t = D.a; t <= D.b; t += .05) assert.ok(D.a - 4 < t && t < D.b + HE.hideAfter);
    // a false alarm: a short hide, not until some pass far ahead
    const quiet = spans[0].b + 2;assert.equal(LG.warnFor(spans, quiet).k, -1);assert.equal(LG.hideUntil(spans, quiet), quiet + HE.hide);
  }
});

test('the heist: a warning is about the pass it comes before (no "they heard you" for the next pass), within 8 s of it', () => {
  for (const seed of SEEDS) {
    const passes = LG.patrolPasses(seed, 1000, 900, H.patrol), spans = LG.dangerSpans(H.patrol, passes, H.office), L = LG.routeLen(H.patrol);
    // the lookout's own keys (game-lobby-games.js: S.warned): an early good warning on every pass is counted once per pass
    const warned = new Set();let good = 0, again = 0;
    for (const D of spans.slice(0, 6)) {
      const t = D.a - HE.warnEarly + .05, w = LG.warnFor(spans, t);
      assert.ok(w.good);if (!warned.has(w.k)) {warned.add(w.k);good++;} else again++;
      const w2 = LG.warnFor(spans, t + 2.5);assert.ok(w2.good);if (!warned.has(w2.k)) good++;else again++;// the same pass again
    }
    assert.equal(good, 6, 'one good warning on each of six passes');assert.equal(again, 6);
    // the window fits the HUD ("warn when the car is nearly at the corner"): the car is on the street for the whole window,
    // a warning 8+ s early is too early, one while it is near is too late
    for (const D of spans) {
      if (!D) continue;
      for (let t = D.a - HE.warnEarly; t < D.a; t += .5) assert.ok(LG.patrolAt(H.patrol, passes, t, L), 'the car is on the street');
      assert.ok(!LG.warnFor(spans, D.a - HE.warnEarly - .5).good, 'too early');
      assert.ok(!LG.warnFor(spans, D.a - 20).good, 'the old 25 s window counted this');
      assert.ok(!LG.warnFor(spans, D.a + 1).good && LG.warnFor(spans, D.a + 1).k >= 0, 'too late');
    }
  }
  assert.ok(HE.warnEarly <= 10);
});

test('the heist: stars and pay come from the safe-cracker\'s shared state, the same on every computer; the reason too', () => {
  const s = ['hz', 'x', 0, 0, 9], L = lobby(3, s);
  L.P[0].lg.r = 'c';L.P[1].lg.r = 'l';L.P[2].lg.r = 'd';
  // the cracker's x at a win: strikes 0, 52 s left, deadline, won, why 0, crack 140 s, 3 good warnings, rules 2
  L.P[0].lg.x = [2, 0, 52, 1190, 1, 0, 140, 3, 2];
  // each computer has its own local numbers (the old way: the lookout counted 3 good warnings, the cracker took 140 s)
  const local = [{crack: 140, good: 0}, {crack: undefined, good: 3}, {crack: undefined, good: 0}];
  const res = L.P.map((p, i) => {const x = L.view().find(m => m.lg.r === 'c').lg.x;return LG.heistPay(x, local[i]);});
  for (const r of res) assert.deepEqual(r, res[0]);
  assert.equal(res[0].stars, 3);assert.equal(res[0].pay, LG.heistResult({strikes: 0, crack: 140, left: 52, good: 3}).pay);
  // without the shared numbers each computer got a different pay (what the tester read in the code)
  const old = local.map(l => LG.heistResult({strikes: 0, crack: l.crack || 100, left: 52, good: l.good}).pay);assert.notEqual(old[0], old[1]);
  // the pay the job board promises
  const lo = LG.heistResult({strikes: 2, crack: 300, left: 0, good: 0}).pay, hi = LG.heistResult({strikes: 0, crack: 60, left: 200, good: 9}).pay;
  assert.deepEqual([lo, hi], [180, 420]);
  // a failed heist: the reason by its code in x[5], read the same everywhere
  L.P[0].lg.x = [1, 3, 0, 1100, 2, 1, 0, 0, 2];
  for (const p of L.P) {const x = L.view().find(m => m.lg.r === 'c').lg.x;assert.equal(LG.FAIL[x[5]], LG.FAIL[1]);}
  assert.ok(LG.FAIL[2] && LG.FAIL[3]);
  // an older safe-cracker sends five numbers: still read, the pay from local numbers as before
  L.P[0].lg.x = [2, 1, 40, 1100, 1];const ox = L.view().find(m => m.lg.r === 'c').lg.x;assert.equal(ox.length, 5);
  assert.equal(LG.heistPay(ox, {crack: 100, good: 2}).pay, LG.heistResult({strikes: 1, crack: 100, left: 40, good: 2}).pay);
});

test('the heist: the getaway time comes from the street route; a good crew makes it with time to spare, a slow one does not', () => {
  const route = [];for (let i = 0; i < H.getaway.length; i += 2) route.push([H.getaway[i], H.getaway[i + 1]]);
  const cum = LG.routeLen(route), L = cum[cum.length - 1], straight = Math.hypot(H.drop[0] - H.pickup[0], H.drop[1] - H.pickup[1]);
  assert.ok(Math.hypot(route[0][0] - H.pickup[0], route[0][1] - H.pickup[1]) < 20 && Math.hypot(route.at(-1)[0] - H.drop[0], route.at(-1)[1] - H.drop[1]) < 20, 'from the pickup to the drop');
  assert.ok(L > straight * 1.2, `the streets are longer than the straight line (${Math.round(L)} m, ${Math.round(straight)} m)`);
  // it goes round both police checks
  for (const c of H.checks) assert.ok(!LG.spotted([c], route[0]) && route.every(p => Math.hypot(p[0] - c.p[0], p[1] - c.p[1]) > HE.checkR));
  const board = Math.max(Math.hypot(H.lookout[0] - H.pickup[0], H.lookout[1] - H.pickup[1]), Math.hypot(H.office[0] - H.pickup[0], H.office[1] - H.pickup[1]));
  const T = LG.getawayTime(L, board);
  assert.equal(T % 5, 0);assert.ok(T > HE.time, `more than the old 150 s (${T} s)`);
  // a good crew: runs to the car (6 m/s) and gets in (10 s), drives at 12 m/s on average: a star's worth to spare (> 30 s)
  const good = board / 6 + 10 + L / 12;assert.ok(T - good > 30, `good crew: ${Math.round(T - good)} s left`);
  // a slow crew: walks to the car (2.5 m/s, 20 s to get going), drives at 8 m/s: too slow
  const slow = board / 2.5 + 20 + L / 8;assert.ok(slow > T, `slow crew: ${Math.round(slow - T)} s over`);
  // the HUD's distance is by the streets: the whole route at the pickup, nothing at the drop, never less than the straight line
  assert.ok(Math.abs(LG.streetLeft(route, cum, H.pickup) - L) < 15);assert.ok(LG.streetLeft(route, cum, H.drop) < 2);
  for (const p of [[-700, 400], [-860, 900], H.office]) assert.ok(LG.streetLeft(route, cum, p) >= Math.hypot(p[0] - H.drop[0], p[1] - H.drop[1]) - 1);
});

test('the heist: with a driver the cat counts only in the driver\'s car; the clock makes up for slow frames', () => {
  assert.ok(LG.inDriversCar({mode: 'passenger', v: 12}, {v: 12, s: 'd'}));
  assert.ok(!LG.inDriversCar({mode: 'passenger', v: 12}, {v: 13, s: 'd'}), 'another car');
  assert.ok(!LG.inDriversCar({mode: 'vehicle', v: 12}, {v: 12, s: 'p'}), 'the cracker drives herself');
  assert.ok(!LG.inDriversCar({mode: 'foot', v: -1}, {v: -1, s: 'd'}), 'on foot');
  assert.ok(!LG.inDriversCar({mode: 'passenger', v: 12}, null), 'the driver has no car');
  // the getaway clock: the deadline plus the slowest of the cracker's and the driver's lost time (st.lg.sl); the lookout's not
  const s = ['hw', 'x', 0, 0, 9], L = lobby(3, s);L.P[0].lg.r = 'c';L.P[1].lg.r = 'l';L.P[2].lg.r = 'd';
  L.P[0].lg.x = [2, 0, 1000, 1190, 0, 0, 100, 1, 2];L.P[0].lg.sl = 4;L.P[1].lg.sl = 60;L.P[2].lg.sl = 20.5;
  assert.equal(LG.getawayLeft(L.view().find(m => m.lg.r === 'c').lg.x, L.view(), 1100), 110.5);
  // an older cracker (five numbers) does not make up for it, so every screen shows its clock
  L.P[0].lg.x = [2, 0, 1000, 1190, 0];assert.equal(LG.getawayLeft(L.view()[0].lg.x, L.view(), 1100), 90);
  assert.equal(LG.getawayLeft([1, 0, 0, 0, 0], L.view(), 1100), null);
});

test('a game that is over is not offered to join any more (the result card still carries the session)', () => {
  const s = ['hv', 'x', 0, 100, 9], L = lobby(2, s);L.P[0].lg.r = 'c';L.P[1].lg.r = 'l';
  const other = [{id: 9, name: 'P9', p: [0, 0], ok: true, lg: null}];
  const list = () => [...L.view(), ...other];
  assert.equal(LG.sessions(list(), 200, null).length, 1, 'on: offered');
  L.P[0].lg.x = [1, 3, 0, 150, 2, 1, 0, 0, 2];assert.equal(LG.sessions(list(), 200, null).length, 0, 'the heist has a result');
  // any game: someone in it shows the result card (e)
  const c = ['cv', 'c', 0, 100, 3], M = lobby(2, c);M.P.forEach((p, i) => {p.lg.tm = i;});
  assert.equal(LG.sessions(M.view(), 200, null).length, 1);
  M.P[1].lg.e = 1;assert.equal(LG.sessions(M.view(), 200, null).length, 0, 'over');
  // the safe-cracker left: the lookout's card (e) ends the offer too
  delete L.P[0].lg;L.P.shift();L.P[0].lg.e = 1;assert.equal(LG.sessions(L.P.map(q => ({...q, lg: LG.readLg(JSON.parse(JSON.stringify(q.lg)))})), 200, null).length, 0);
});

test('lobby games with others are recorded: played and wins for every game, alone or together; old saves still load', () => {
  const store = {v: null, getItem() {return this.v;}, setItem(k, v) {this.v = v;}};
  store.v = '{"played":1,"wins":0,"best":{"heistStars":2}}';// a save from before #315
  let save = LG.readSave(store);assert.equal(save.played, 1);assert.equal(save.best.heistStars, 2);
  LG.record(save, 'c', true);// capture the flag with a friend, won
  LG.record(save, 't', false);LG.record(save, 'x', true);
  store.setItem(LG.STORE, JSON.stringify(save));save = LG.readSave(store);
  assert.equal(save.played, 4);assert.equal(save.wins, 2);
  assert.deepEqual(save.games, {c: [1, 1], t: [1, 0], x: [1, 1]});
  // broken per-game entries are dropped, the rest is kept
  store.v = '{"played":2,"wins":1,"games":{"c":[2,1],"t":"x","zz":[1,1]}}';assert.deepEqual(LG.readSave(store).games, {c: [2, 1]});
});

test('capture the flag: a tagged player cannot take a flag for a few seconds (no taking it back at the enemy ring at once)', () => {
  const A = DATA.arenas[1], B = A.bases, s = ['cs', 'c', 1, 0, 5], L = lobby(2, s);
  L.P[0].lg.tm = 0;L.P[1].lg.tm = 1;const [r, b] = L.P;
  r.p = B[1].slice();assert.equal(LG.ctfStep(r.id, L.view(), r.p, B, 10).pick, 1);r.lg.fc = [1, 10];
  // blue tags red right at the blue ring
  b.p = [r.p[0] + 1, r.p[1]];assert.equal(LG.ctfStep(b.id, L.view(), b.p, B, 11).tag, r.id);b.lg.tg = [r.id, 11];
  let st = LG.ctfStep(r.id, L.view(), r.p, B, 11.1);assert.ok(st.dropped);delete r.lg.fc;
  assert.equal(st.pick, undefined, 'not at once');assert.ok(st.safe > 4.5 && st.safe <= LG.CTF.safe);
  st = LG.ctfStep(r.id, L.view(), r.p, B, 14);assert.equal(st.pick, undefined);assert.ok(Math.abs(st.safe - 2) < 1e-9, 'the HUD counts down');
  st = LG.ctfStep(r.id, L.view(), r.p, B, 11 + LG.CTF.safe + .1);assert.equal(st.pick, 1, 'then again');assert.equal(st.safe, undefined);
  // only a tag by the other team counts; the tagger can still take a flag
  assert.equal(LG.ctfStep(b.id, L.view(), B[0], B, 12).pick, 0);
});

test('the shared state reads the new heist fields and stays readable for an older client', () => {
  const lg = {s: ['k', 'x', 0, 0, 1], j: 0, n: 1, r: 'c', x: [2, 1, 30, 400, 1, 0, 120, 2, 2, 'junk'], sl: 3.5, e: 1, w: [3, 120, 9]};
  const r = LG.readLg(JSON.parse(JSON.stringify(lg)));
  assert.deepEqual(r.x, [2, 1, 30, 400, 1, 0, 120, 2, 2]);assert.equal(r.sl, 3.5);assert.equal(r.e, 1);assert.deepEqual(r.w, [3, 120]);
  assert.equal(LG.readLg({...lg, x: [2, 1, 'a', 4, 0]}).x, undefined, 'a broken x is dropped');
});

test('the heist: two players who join at the same moment both took the lookout; the countdown settles it the same way on every computer', () => {
  const s = ['hx', 'x', 0, 1000, 77], L = lobby(4, s), [A, B, C, D] = L.P;
  A.lg.r = LG.roleFor(L.view().filter(q => q.id === 1), 1);
  // B and C press "join" at once: each sees only A, so both take the lookout (what three real clients did)
  B.lg.r = LG.roleFor(L.view().filter(q => q.id === 1), 2);C.lg.r = LG.roleFor(L.view().filter(q => q.id === 1), 3);
  assert.deepEqual([A.lg.r, B.lg.r, C.lg.r], ['c', 'l', 'l']);
  C.lg.j = B.lg.j;// the same join time: the lower id keeps its role
  for (let round = 0; round < 3; round++) for (const p of [A, B, C]) {const v = L.view().filter(q => q.id <= 3);p.lg.r = LG.settleRoles(v).get(p.id);}
  assert.deepEqual([A.lg.r, B.lg.r, C.lg.r], ['c', 'l', 'd']);
  // a fourth player later is a second lookout, and nobody else changes
  D.lg.r = LG.roleFor(L.view().filter(q => q.id <= 3), 4);
  const m = LG.settleRoles(L.view());assert.deepEqual([1, 2, 3, 4].map(i => m.get(i)), ['c', 'l', 'd', 'l']);
  // every computer gets the same answer whatever order its list is in
  assert.deepEqual([...LG.settleRoles(L.view().reverse())].sort(), [...m].sort());
});

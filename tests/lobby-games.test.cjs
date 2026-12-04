// Lobby games (issue #257): tag, capture the flag, the scavenger hunt and the Golden Cat heist. The rules run here with two to
// twelve simulated players who only see each other's st.lg (as online), plus the data from tools/make-lobby-games.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const LG = require('../lobby-games.js');
const DATA = require('../lobby-games-data.js');

// A tiny lobby: each player keeps its own st.lg; the "server" passes them round as JSON (as the Worker relays them).
function lobby(n, s) {
  const P = Array.from({length: n}, (_, i) => ({id: i + 1, name: `P${i + 1}`, p: [0, 0], lg: {s, j: s[3] - 5 + i * .1, n: i}}));
  const view = me => P.map(q => ({id: q.id, name: q.name, p: q.p.slice(), ok: true, lg: LG.readLg(JSON.parse(JSON.stringify(q.lg)))})).filter(q => q.lg);
  return {P, view};
}

test('the data: two arenas with their bases inside, places, the heist', () => {
  assert.equal(DATA.arenas.length, 2);
  for (const A of DATA.arenas) {
    assert.ok(A.poly.length >= 4, A.name);
    for (const b of A.bases) assert.ok(LG.inPoly(b, A.poly), `${A.name} base ${b}`);
    assert.ok(LG.inPoly(A.post, A.poly), `${A.name} post`);
    assert.ok(Math.hypot(A.bases[0][0] - A.bases[1][0], A.bases[0][1] - A.bases[1][1]) > 150, 'bases apart');
  }
  const places = LG.decodePlaces(DATA.places);
  assert.ok(places.length > 100, `${places.length} places`);
  for (const p of places) {assert.ok(p.name && Number.isFinite(p.x) && Number.isFinite(p.s) && p.r >= 15 && p.r <= 60, JSON.stringify(p));}
  const H = DATA.heist;assert.ok(H.patrol.length > 5 && H.checks.length === 2);
  assert.ok(Math.hypot(H.drop[0] - H.office[0], H.drop[1] - H.office[1]) > 700, 'the drop is a real drive away');
  assert.ok(Buffer.byteLength(require('fs').readFileSync(require('path').join(__dirname, '..', 'lobby-games-data.js'))) < 20000, 'data under 20 KB');
});

test('readLg: older or broken states are ignored, numbers are kept', () => {
  assert.equal(LG.readLg(null), null);
  assert.equal(LG.readLg({s: ['k', 'zz', 0, 1, 2]}), null);
  assert.equal(LG.readLg({s: ['k', 't', 0, 'x', 2]}), null);
  const r = LG.readLg({s: ['abc', 'c', 1, 100, 7], j: 99, tm: 1, fc: [0, 120], cp: 2, tg: [5, 130], junk: 'x'});
  assert.deepEqual([r.tm, r.fc, r.cp, r.tg], [1, [0, 120], 2, [5, 130]]);
  assert.equal(r.junk, undefined);
});

test('sessions: a game started by someone else shows as an invitation until it ends', () => {
  const s = ['abc123', 't', 0, 1000, 42];
  const list = [{id: 2, name: 'Ola', lg: LG.readLg({s, j: 990})}, {id: 3, name: 'Kari', lg: LG.readLg({s, j: 995})}];
  const ses = LG.sessions(list, 1010, null);
  assert.equal(ses.length, 1);assert.equal(ses[0].host.name, 'Ola');assert.equal(ses[0].count, 2);
  assert.equal(LG.sessions(list, 1010, 'abc123').length, 0, 'not your own');
  assert.equal(LG.sessions(list, 1000 + LG.GAMES.t.dur + 6, null).length, 0, 'over');
  assert.deepEqual(LG.phase(s, 990).ph, 'count');assert.equal(LG.phase(s, 1100).ph, 'play');assert.equal(LG.phase(s, 1200).ph, 'end');
});

test('tag with 2, 5 and 12 players: everyone agrees who is it; a tag passes it on; no tag back at once', () => {
  for (const n of [2, 5, 12]) {
    const t0 = 1000, s = ['tag' + n, 't', 0, t0, 99];
    const L = lobby(n, s);
    // at the start each player claims the same first "it" from the seed
    const first = LG.firstIt(99, L.P.map(p => p.id));
    for (const p of L.P) p.lg.it = [1, first, t0, null];
    for (const p of L.P) assert.equal(LG.itNow(L.view(p.id))[1], first);
    // it runs to the next player and touches them
    const it = L.P.find(p => p.id === first), victim = L.P.find(p => p.id !== first);
    victim.p = [10, 0];it.p = [10.5, 0];
    const now = t0 + 5;
    const claim = LG.itNow(L.view(it.id)), others = L.view(it.id).filter(q => q.id !== it.id);
    const got = LG.tagTry(it.id, claim, it.p, others, now);
    assert.equal(got, victim.id, `n=${n}`);
    it.lg.it = LG.passIt(claim, got, now);
    // the others learn it from the tagger's state and pass it on (gossip): everyone agrees
    for (const p of L.P) p.lg.it = LG.itNow(L.view(p.id));
    for (const p of L.P) assert.equal(LG.itNow(L.view(p.id))[1], victim.id);
    // the new it is frozen for 3 s and may not tag the old it back for 4 s
    const c2 = LG.itNow(L.view(victim.id));
    assert.equal(LG.tagTry(victim.id, c2, victim.p, L.view(victim.id), now + 1), null);
    assert.equal(LG.tagTry(victim.id, c2, victim.p, L.view(victim.id).filter(q => q.id !== victim.id), now + 3.5), null, 'no tag back');
    // two taggers at once (latency): the earlier claim of the same seq wins on every computer
    if (n >= 5) {
      const a = L.P[2], b = L.P[3];a.lg.it = [c2[0] + 1, a.id, now + 6, victim.id];b.lg.it = [c2[0] + 1, b.id, now + 6.2, victim.id];
      for (const p of L.P) assert.equal(LG.itNow(L.view(p.id))[1], a.id);
    }
  }
});

test('tag score: the least time as it wins', () => {
  const s = ['x', 't', 0, 0, 1];
  const list = [{id: 1, name: 'A', lg: LG.readLg({s, ti: 50})}, {id: 2, name: 'B', lg: LG.readLg({s, ti: 12.5})}, {id: 3, name: 'C', lg: LG.readLg({s, ti: 30})}];
  assert.deepEqual(LG.tagBoard(list).map(e => e.name), ['B', 'C', 'A']);
});

test('capture the flag with 2 and 6 players: teams, pick up, tag the carrier, capture, score', () => {
  const A = DATA.arenas[0], B = A.bases;
  for (const n of [2, 6]) {
    const t0 = 0, s = ['ctf' + n, 'c', 0, t0, 5], L = lobby(n, s);
    // teams: each new member takes the smaller team
    for (const p of L.P) {const before = L.view(p.id).filter(q => q.id < p.id);p.lg.tm = LG.pickTeam(before);}
    const red = L.P.filter(p => p.lg.tm === 0), blue = L.P.filter(p => p.lg.tm === 1);
    assert.equal(red.length, Math.ceil(n / 2));assert.equal(blue.length, Math.floor(n / 2));
    const r = red[0], b = blue[0];
    // red walks to the blue base and takes the flag
    r.p = B[1].slice();let st = LG.ctfStep(r.id, L.view(r.id), r.p, B, 10);
    assert.equal(st.pick, 1);r.lg.fc = [1, 10];
    assert.equal(LG.flagsNow(L.view(b.id))[1].carrier, r.id, 'everyone sees red carry the blue flag');
    // blue catches up and touches the carrier: the flag goes home
    b.p = [r.p[0] + 1, r.p[1]];st = LG.ctfStep(b.id, L.view(b.id), b.p, B, 12);
    assert.equal(st.tag, r.id);b.lg.tg = [r.id, 12];
    assert.equal(LG.flagsNow(L.view(r.id))[1].carrier, null);
    assert.ok(LG.ctfStep(r.id, L.view(r.id), r.p, B, 12.1).dropped);delete r.lg.fc;
    // red tries again, gets away and brings it home while the red flag is at home: a capture
    r.p = B[1].slice();assert.equal(LG.ctfStep(r.id, L.view(r.id), r.p, B, 20).pick, 1);r.lg.fc = [1, 20];
    b.p = [B[1][0] + 40, B[1][1]];
    r.p = B[0].slice();st = LG.ctfStep(r.id, L.view(r.id), r.p, B, 60);
    assert.ok(st.capture);r.lg.cp = 1;delete r.lg.fc;
    assert.deepEqual(LG.ctfScore(L.view(b.id)), [1, 0]);
    // not while your own flag is away
    r.p = B[1].slice();r.lg.fc = [1, 70];b.p = B[0].slice();b.lg.fc = [0, 69];r.p = B[0].slice();
    assert.ok(!LG.ctfStep(r.id, L.view(r.id), r.p, B, 80).capture, 'own flag away');
    assert.equal(LG.ctfWinner([3, 1], false), 0);assert.equal(LG.ctfWinner([1, 1], true), -1);assert.equal(LG.ctfWinner([1, 2], false), null);
  }
});

test('the scavenger hunt: the same six places for everyone, spread out, near the start; first with all six wins', () => {
  const places = LG.decodePlaces(DATA.places);
  for (const A of DATA.arenas) {
    const a = LG.huntList(1234, places, A.post), b = LG.huntList(1234, places, A.post), c = LG.huntList(999, places, A.post);
    assert.deepEqual(a, b);assert.notDeepEqual(a, c);
    assert.equal(a.length, 6, `${A.name}: ${a.length}`);
    for (const i of a) assert.ok(Math.hypot(places[i].x - A.post[0], places[i].s - A.post[1]) <= LG.HUNT.radius);
    for (const i of a) for (const j of a) if (i !== j) assert.ok(Math.hypot(places[i].x - places[j].x, places[i].s - places[j].s) >= 60);
  }
  const A = DATA.arenas[1], list = LG.huntList(7, places, A.post), s = ['h1', 'h', 1, 0, 7], L = lobby(3, s);
  // P1 visits all six, P2 four
  for (const [k, ci] of list.entries()) {
    const c = places[ci];L.P[0].lg.v = LG.visit(list, places, [c.x + c.r * .7, c.s], L.P[0].lg.v || 0);if (k < 4) L.P[1].lg.v = LG.visit(list, places, [c.x, c.s], L.P[1].lg.v || 0);
  }
  assert.equal(LG.bits(L.P[0].lg.v), 6);assert.equal(LG.bits(L.P[1].lg.v), 4);
  assert.equal(LG.visit(list, places, [99999, 99999], 0), 0);
  L.P[0].lg.f = 300;
  const board = LG.huntBoard(L.view(3), 6);
  assert.deepEqual(board.map(e => e.id), [1, 2, 3]);assert.ok(board[0].done && !board[1].done);
});

test('the game\'s runners stay inside the arena and get away from the chaser', () => {
  for (const A of DATA.arenas) {
    const bots = [0, 1, 2].map(i => ({x: A.bases[0][0] + i * 3, s: A.bases[0][1] + i * 2}));const me = [A.bases[0][0] - 3, A.bases[0][1]];
    for (let k = 0; k < 600; k++) for (const b of bots) {const [dx, ds] = LG.fleeStep(b, me, A.poly, 1 / 30, 5.2);b.x += dx;b.s += ds;}
    for (const b of bots) {assert.ok(LG.inPoly([b.x, b.s], A.poly) || LG.nearestOnPoly([b.x, b.s], A.poly).d < 2, `${A.name} inside`);assert.ok(Math.hypot(b.x - me[0], b.s - me[1]) > 20, 'got away');}
    const g = {x: 0, s: 0};const [dx, ds] = LG.chaseStep(g, [10, 0], 1, 4);assert.deepEqual([dx, ds], [4, 0]);
  }
});

test('the heist: roles, the patrol (the same for everyone), good warnings, the safe, the result', () => {
  const s = ['hx', 'x', 0, 0, 77], L = lobby(4, s);
  for (const p of L.P) p.lg.r = LG.roleFor(L.view(p.id).filter(q => q.id < p.id), p.id);
  assert.deepEqual(L.P.map(p => p.lg.r), ['c', 'l', 'd', 'l']);
  const H = DATA.heist, passes = LG.patrolPasses(77, 0, 900, H.patrol);
  assert.deepEqual(passes, LG.patrolPasses(77, 0, 900, H.patrol));
  assert.ok(passes.length >= 10);
  // somewhere in each pass the patrol comes near the office; just before, a warning is good; while it is there, it is too late
  const P = passes[0];let tIn = null;
  for (let t = P.t; t < P.t + P.len; t += .25) if (LG.danger(LG.patrolAt(H.patrol, passes, t), H.office)) {tIn = t;break;}
  assert.ok(tIn !== null, 'the patrol passes the office');
  assert.ok(LG.warnGood(H.patrol, passes, H.office, tIn - 4));
  assert.ok(!LG.warnGood(H.patrol, passes, H.office, tIn + .5));
  assert.ok(!LG.warnGood(H.patrol, passes, H.office, P.t - 60));
  // the safe: right, left, right; a click on the number; a wrong number does not open it
  const S = new LG.Safe(77), [a, b, c] = S.combo;
  assert.equal(S.set().ok, false);
  const go = (n, dir) => {let k = 0;do {S.turn(dir * .5);if (++k > 400) throw new Error("stuck");} while (Math.round(S.pos) !== n || S.turned < 2);};
  go(a, 1);assert.equal(S.feel(), 1);assert.ok(S.set().ok);
  go(b, 1);assert.equal(S.feel(), 0, 'wrong way: no click');assert.equal(S.set().ok, false);
  go(b, -1);assert.ok(S.set().ok);go(c, 1);const r = S.set();assert.ok(r.ok && r.open);
  assert.ok(LG.spotted(H.checks, H.checks[0].p));assert.ok(!LG.spotted(H.checks, H.office));
  const best = LG.heistResult({strikes: 0, crack: 60, left: 50, good: 3}), worst = LG.heistResult({strikes: 2, crack: 200, left: 5});
  assert.equal(best.stars, 3);assert.equal(worst.stars, 1);assert.ok(best.pay > worst.pay);
});

test('saved records: a broken save starts over; better times are kept', () => {
  const store = {v: '{"best":{"tag":"x","hunt":300},"played":2}', getItem() {return this.v;}};
  const s = LG.readSave(store);assert.equal(s.played, 2);assert.equal(s.best.tag, undefined);assert.equal(s.best.hunt, 300);
  assert.ok(LG.better(s, 'hunt', 250));assert.ok(!LG.better(s, 'hunt', 260));assert.ok(LG.better(s, 'heistStars', 2, true));
  assert.deepEqual(LG.readSave({getItem() {return '{bad';}}), {played: 0, wins: 0, best: {}});
});

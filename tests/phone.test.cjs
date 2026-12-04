// The phone (issue #247): the server's rules for the photo of the week, the lobby album and messages (cloud/src/phone-rules.js,
// on Node's own SQLite like the Friends object's), and the game's pure parts (game-phone.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
globalThis.window = globalThis;
const load = f => import(pathToFileURL(path.join(__dirname, '..', 'cloud', 'src', f)).href);
const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// Kari (k) and Ola (o) are friends; Per (p) is nobody's friend. Lobbies: w.lobby[uid].
async function world(t = Date.UTC(2026, 11, 2, 12)) {
  const R = await load('friends-rules.js'), F = await load('feed-rules.js'), P = await load('phone-rules.js'), d = new DatabaseSync(':memory:');
  for (const s of [...R.SCHEMA, ...F.FEED_SCHEMA, ...P.PHONE_SCHEMA]) d.exec(s);
  const db = {all: (q, ...a) => d.prepare(q).all(...a).map(r => ({...r})), run: (q, ...a) => {d.prepare(q).run(...a);}};
  const w = {P, t, lobby: {}};
  w.friends = R.createFriends(db, {now: () => w.t});w.feed = F.createFeed(db, {now: () => w.t});
  w.phone = P.createPhone(db, {now: () => w.t, lobbyOf: uid => w.lobby[uid] || null});
  for (const [id, n] of [['k', 'Kari'], ['o', 'Ola'], ['p', 'Per'], ['q', 'Quinn'], ['r', 'Rut']]) w.friends.register(id, n);
  assert.ok(w.friends.add('k', 'Ola').answer.ok);assert.ok(w.friends.accept('o', 'k').answer.ok);
  return w;
}
// A small real JPEG frame: SOI, a frame header with the size, SOS, some bytes, EOI.
function jpeg(w = 320, h = 180, n = 2000) {
  const b = new Uint8Array(n);b.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3], 0);
  b.set([0xff, 0xda, 0, 8], 19);b[n - 2] = 0xff;b[n - 1] = 0xd9;return b;
}

test('weeks are Oslo weeks: Monday 00:00 Oslo time, winter and summer, the year boundary', async () => {
  const {osloWeek, osloOffset} = await load('phone-rules.js');
  assert.equal(osloOffset(Date.UTC(2026, 11, 4)), 60);assert.equal(osloOffset(Date.UTC(2026, 6, 1)), 120);
  // Summer time 2026: 29 March 01:00 UTC to 25 October 01:00 UTC.
  assert.equal(osloOffset(Date.UTC(2026, 2, 29, 0, 59)), 60);assert.equal(osloOffset(Date.UTC(2026, 2, 29, 1, 0)), 120);
  assert.equal(osloOffset(Date.UTC(2026, 9, 25, 0, 59)), 120);assert.equal(osloOffset(Date.UTC(2026, 9, 25, 1, 0)), 60);
  // Friday 4 Dec 2026 is week 49; it started Monday 30 Nov 00:00 Oslo = 29 Nov 23:00 UTC.
  const w = osloWeek(Date.UTC(2026, 11, 4, 12));assert.equal(w.key, '2026-W49');assert.equal(w.start, Date.UTC(2026, 10, 29, 23));assert.equal(w.end, Date.UTC(2026, 11, 6, 23));
  assert.equal(osloWeek(Date.UTC(2026, 10, 29, 22, 30)).key, '2026-W48', 'Sunday 23:30 in Oslo');
  assert.equal(osloWeek(Date.UTC(2026, 10, 29, 23, 30)).key, '2026-W49', 'Monday 00:30 in Oslo');
  // Summer: Monday 29 June 2026 00:00 Oslo = 28 June 22:00 UTC.
  assert.equal(osloWeek(Date.UTC(2026, 5, 28, 21, 30)).key, '2026-W26');assert.equal(osloWeek(Date.UTC(2026, 5, 28, 22, 30)).key, '2026-W27');
  assert.equal(osloWeek(Date.UTC(2026, 5, 28, 22, 30)).start, Date.UTC(2026, 5, 28, 22));
  // The week that holds the change to summer time is 167 hours long.
  const dst = osloWeek(Date.UTC(2026, 2, 25));assert.equal(dst.end - dst.start, 167 * 3600e3);
  // 2026 has 53 weeks: Friday 1 Jan 2027 is still 2026-W53; Monday 4 Jan 2027 is 2027-W01. 1 Jan 2026 (a Thursday) is 2026-W01.
  assert.equal(osloWeek(Date.UTC(2027, 0, 1, 12)).key, '2026-W53');assert.equal(osloWeek(Date.UTC(2027, 0, 4, 12)).key, '2027-W01');
  assert.equal(osloWeek(Date.UTC(2026, 0, 1, 12)).key, '2026-W01');assert.equal(osloWeek(Date.UTC(2025, 11, 29, 12)).key, '2026-W01');
  // Keys sort in time order.
  assert.ok('2026-W09' < '2026-W10' && '2026-W53' < '2027-W01');
});

test('photo of the week: enter, one vote per account and week, the winner next week, the prize once', async () => {
  const w = await world(), f = w.feed, ph = w.phone;
  const a = f.post('k', 'Utsikt fra Grefsenkollen', jpeg()).id, b = f.post('o', 'Ved elva', jpeg()).id, plain = f.post('k', 'Bare tekst').id, c = f.post('p', 'Per sin', jpeg()).id;
  assert.equal(ph.enter('o', a).ok, false, 'only your own post');assert.equal(ph.enter('k', plain).ok, false, 'a picture is needed');
  assert.ok(ph.enter('k', a).ok);assert.equal(ph.enter('k', a).ok, false, 'once');assert.ok(ph.enter('o', b).ok);assert.ok(ph.enter('p', c).ok);
  // Everyone logged in sees the entries, friends or not; the pictures too.
  const seen = ph.week('q');assert.equal(seen.week, '2026-W49');assert.deepEqual(seen.entries.map(e => e.id).sort(), [a, b, c].sort());
  assert.equal(seen.entries.find(e => e.id === a).by.name, 'Kari');assert.ok(ph.publicImage(a));assert.equal(ph.publicImage(plain), null);
  // Voting: not your own; one vote a week (moving it is allowed: still one).
  assert.equal(ph.vote('k', a).ok, false);assert.ok(ph.vote('q', a).ok);assert.ok(ph.vote('r', a).ok);assert.ok(ph.vote('p', b).ok);assert.ok(ph.vote('o', a).ok);
  assert.ok(ph.vote('o', c).ok, 'moved');assert.equal(ph.week('o').myVote, c);
  let st = ph.week('q');assert.deepEqual(st.entries.map(e => [e.id, e.votes]), [[a, 2], [c, 1], [b, 1]]);assert.equal(st.entries[0].voted, true);
  assert.equal(st.winner, null, 'no winner before the week has ended');
  // At most PHONE.entries a week.
  for (let i = 0; i < 2; i++) assert.ok(ph.enter('k', f.post('k', `nr ${i}`, jpeg()).id).ok);
  assert.match(ph.enter('k', f.post('k', 'one more', jpeg()).id).why, /3 pictures/);
  // Next week: the winner is shown to everybody, the prize can be claimed once; last week's pictures cannot be voted for.
  w.t += 7 * 864e5;st = ph.week('p');
  assert.equal(st.week, '2026-W50');assert.equal(st.winner.id, a);assert.equal(st.winner.by.name, 'Kari');assert.equal(st.winner.votes, 2);assert.equal(st.entries.length, 0);
  assert.equal(ph.week('k').prize, 1);assert.equal(ph.vote('q', b).ok, false);
  assert.equal(ph.enter('o', b).ok, false, 'a post of last week cannot be entered this week');
  assert.deepEqual(ph.claim('k').wins, [{week: '2026-W49', votes: 2, kr: w.P.PHONE.prize}]);assert.deepEqual(ph.claim('k').wins, []);assert.equal(ph.week('k').prize, 0);
  // The week after that: no winner shown (nobody entered in week 50).
  w.t += 7 * 864e5;assert.equal(ph.week('q').winner, null);
});

test('a tie goes to the picture posted first; no votes, no winner; a deleted or hidden picture cannot win', async () => {
  const w = await world(), f = w.feed, ph = w.phone;
  const a = f.post('k', 'A', jpeg()).id, b = f.post('o', 'B', jpeg()).id;ph.enter('k', a);ph.enter('o', b);
  ph.vote('o', a);ph.vote('k', b);w.t += 7 * 864e5;assert.equal(ph.week('p').winner.id, a);
  // A week with entries and no votes.
  const c = f.post('k', 'C', jpeg()).id;ph.enter('k', c);w.t += 7 * 864e5;assert.equal(ph.week('p').winner, null);
  // The most voted is hidden after reports: the next one wins.
  const d = f.post('k', 'D', jpeg()).id, e = f.post('o', 'E', jpeg()).id;ph.enter('k', d);ph.enter('o', e);
  ph.vote('p', d);ph.vote('q', d);ph.vote('r', e);
  for (const u of ['p', 'q', 'r']) assert.ok(ph.report(u, 'week', d, 'not ok').ok);
  assert.equal(ph.week('o').entries.map(x => x.id).join(), String(e), 'hidden for everyone');assert.equal(ph.publicImage(d), null);
  assert.equal(ph.vote('o', d).ok, false);
  w.t += 7 * 864e5;assert.equal(ph.week('p').winner.id, e);
  // Deleting the post takes it out.
  const g = f.post('k', 'G', jpeg()).id;ph.enter('k', g);ph.vote('o', g);f.remove('k', g);assert.equal(ph.week('o').entries.length, 0);
  w.t += 7 * 864e5;assert.equal(ph.week('o').winner, null);
});

test('the lobby album: only the lobby you are in, real small JPEGs, limits, reports, your own', async () => {
  const w = await world(), ph = w.phone, L = w.P.PHONE;
  assert.equal(ph.album('k').ok, false, 'not in a lobby');assert.equal(ph.albumAdd('k', jpeg()).ok, false);
  w.lobby = {k: 'ABCD', o: 'ABCD', p: 'ABCD', q: 'WXYZ'};
  const r = ph.albumAdd('k', jpeg(), '  Kveld på Torshov ');assert.ok(r.ok, r.why);assert.equal(r.lobby, 'ABCD');
  assert.equal(ph.albumAdd('k', new Uint8Array(3000)).ok, false, 'not a JPEG');assert.equal(ph.albumAdd('k', jpeg(2000, 1000)).ok, false, 'too large a side');
  assert.equal(ph.albumAdd('k', jpeg(320, 180, L.albumBytes + 10)).ok, false, 'too many bytes');
  assert.ok(ph.albumAdd('p', jpeg()).ok, 'not a friend, but in the lobby');
  const seenO = ph.album('o');assert.equal(seenO.lobby, 'ABCD');assert.deepEqual(seenO.pictures.map(p => [p.by.name, p.text, p.w, p.h]), [['Per', '', 320, 180], ['Kari', 'Kveld på Torshov', 320, 180]]);
  assert.ok(ph.albumImage('o', r.id));assert.equal(ph.albumImage('q', r.id), null, 'another lobby');assert.equal(ph.album('q').pictures.length, 0);
  // Leaving the lobby: no longer seen, except your own.
  w.lobby.k = 'WXYZ';assert.ok(ph.albumImage('k', r.id));assert.equal(ph.album('k').pictures.length, 0);w.lobby.k = 'ABCD';
  // Deleting: your own only.
  assert.equal(ph.albumRemove('o', r.id).ok, false);
  // Reports: not your own; hidden for all after three accounts; the poster still sees it marked.
  assert.equal(ph.report('k', 'album', r.id).ok, false);w.lobby.r = 'ABCD';w.lobby.q = 'ABCD';
  for (const u of ['o', 'p', 'q']) assert.ok(ph.report(u, 'album', r.id, 'x').ok);
  assert.equal(ph.album('r').pictures.length, 1);assert.equal(ph.albumImage('r', r.id), null);
  assert.equal(ph.album('k').pictures.find(p => p.id === r.id).hidden, true);
  assert.ok(ph.albumRemove('k', r.id).ok);assert.equal(ph.albumImage('k', r.id), null);
  // A day's adds; old pictures go after PHONE.albumDays.
  for (let i = 0; i < L.albumPerDay; i++) assert.ok(ph.albumAdd('o', jpeg()).ok);
  assert.match(ph.albumAdd('o', jpeg()).why, /Try again tomorrow/);
  w.t += (L.albumDays + 1) * 864e5;assert.equal(ph.album('o').count, 0);
});

test('a reporter has a daily limit', async () => {
  const w = await world(), f = w.feed, ph = w.phone, L = w.P.PHONE;
  for (let i = 0; i < L.reportsPerDay + 1; i++) {const id = f.post('o', `p${i}`, jpeg()).id;w.t += 1;if (i < 3) ph.enter('o', id);}
  w.lobby = {o: 'ABCD', p: 'ABCD'};const ids = [];for (let i = 0; i < L.reportsPerDay; i++) ids.push(ph.albumAdd('o', jpeg()).id);
  for (const id of ids) assert.ok(ph.report('p', 'album', id).ok);
  assert.match(ph.report('p', 'week', ph.week('p').entries[0].id).why, /many reports/);
});

test('messages: friends only, unread counts, the thread marks them read, kept short', async () => {
  const w = await world(), ph = w.phone, L = w.P.PHONE;
  assert.equal(ph.dmSend('k', 'p', 'hei').ok, false, 'not a friend');assert.equal(ph.dmSend('k', 'o', '   ').ok, false);
  const m = ph.dmSend('k', 'o', 'Hei Ola! Kom til bålet');assert.ok(m.ok);assert.deepEqual([m.msg.from, m.msg.to, m.msg.text], ['k', 'o', 'Hei Ola! Kom til bålet']);
  w.t += 1000;ph.dmSend('k', 'o', 'x'.repeat(500));assert.deepEqual(ph.dmUnread('o'), {k: 2});assert.deepEqual(ph.dmUnread('k'), {});
  const t = ph.dmThread('o', 'k');assert.deepEqual(t.list.map(x => x.text.length), [22, L.dmText]);assert.deepEqual(ph.dmUnread('o'), {});
  assert.equal(ph.dmThread('p', 'k').ok, false);
  for (let i = 0; i < L.dmKeep + 5; i++) ph.dmSend(i % 2 ? 'k' : 'o', i % 2 ? 'o' : 'k', `nr ${i}`);
  const all = [];let before = 0;for (;;) {const r = ph.dmThread('k', 'o', {before});all.unshift(...r.list);if (!r.more) break;before = r.list[0].id;}
  assert.equal(all.length, L.dmKeep);assert.equal(all[all.length - 1].text, `nr ${L.dmKeep + 4}`);
  // No longer friends: nothing is read or sent.
  assert.ok(w.friends.remove('k', 'o').answer.ok);assert.equal(ph.dmSend('k', 'o', 'hei').ok, false);assert.deepEqual(ph.dmUnread('o'), {});
});

/* The phone's sharing (issue #247): the photo of the week, the lobby album and messages between friends. Stored in the
 * Friends object's SQLite beside the feed (feed-rules.js) and the face pictures (face-rules.js), kept apart from the
 * Cloudflare plumbing (friends.js) so the Node tests run it on Node's own SQLite (tests/phone.test.cjs).
 *
 * Who sees what
 *   - A feed post (feed-rules.js): its writer and the writer's friends. Unchanged.
 *   - Photo of the week: a post with a picture that its writer ENTERED (a box when posting, or "Enter" on your own post of
 *     this week) is seen by every logged-in player in the week's list, and may be voted for. At most PHONE.entries a week.
 *     Hidden for everyone after reports from PHONE.hideAt accounts. Deleting the post takes it out.
 *   - The lobby album: the album of the lobby your game is in now (the lobby your friends connection reports). Everyone
 *     logged in who is in that lobby sees it and can add to it; a picture is kept PHONE.albumDays days (and the newest
 *     PHONE.albumKeep per lobby). Your own pictures you can always see and delete. Hidden after PHONE.hideAt reports.
 *   - Messages: between two friends only; the newest PHONE.dmKeep per pair, PHONE.dmDays days.
 *
 * Weeks are Oslo weeks (ISO weeks, Monday 00:00 to Sunday 24:00 Oslo time, summer time from the last Sunday of March to the
 * last Sunday of October at 01:00 UTC, the EU rule), counted on the server. Each account has one vote a week (it may be
 * moved to another picture until the week ends; not your own picture). The week's winner: the entry with the most votes
 * (at least one; a tie goes to the picture posted first), settled the first time anyone looks after the week ended. It is
 * shown at the top of Photos the next week. The winner's game collects the prize once (claim).
 *
 * osloOffset(ms) -> minutes (60 | 120)        osloWeek(ms) -> {key: '2026-W49', start, end} (ms, UTC)
 * createPhone(db, {now, lobbyOf(uid) -> 'ABCD' | null}) -> {
 *   enter(uid, post), week(uid), vote(uid, post), claim(uid), publicImage(post), settle(),
 *   album(uid, {before}), albumAdd(uid, bytes, text), albumImage(uid, id), albumRemove(uid, id),
 *   report(uid, kind ('week' | 'album'), id, why),
 *   dmSend(uid, to, text), dmThread(uid, other, {before}), dmUnread(uid) }
 */
import {checkJpeg, cleanWhy} from './face-rules.js';
import {cleanText} from './feed-rules.js';

export const PHONE = {
  entries: 3, prize: 500, text: 140,
  albumBytes: 220000, albumSide: 1280, albumMinSide: 64, albumKeep: 60, albumDays: 30, albumPerDay: 20, page: 15,
  reportsPerDay: 20, hideAt: 3,
  dmText: 200, dmKeep: 100, dmDays: 30, dmPerDay: 300, dmPage: 30
};
export const PHONE_SCHEMA = [
  'create table if not exists week_entries (post integer primary key, uid text not null, week text not null, at integer not null, hidden integer not null default 0)',
  'create index if not exists week_entries_week on week_entries (week)',
  'create table if not exists week_votes (uid text not null, week text not null, post integer not null, at integer not null, primary key (uid, week))',
  'create table if not exists week_wins (week text primary key, post integer, uid text, votes integer not null default 0, at integer not null, claimed integer not null default 0)',
  'create table if not exists photo_reports (by text not null, kind text not null, id integer not null, at integer not null, why text not null, primary key (by, kind, id))',
  'create table if not exists album (id integer primary key autoincrement, lobby text not null, uid text not null, text text not null, at integer not null, w integer not null, h integer not null, img blob, hidden integer not null default 0)',
  'create index if not exists album_lobby on album (lobby, id)',
  'create index if not exists album_uid on album (uid, at)',
  'create table if not exists dms (id integer primary key autoincrement, src text not null, dst text not null, text text not null, at integer not null)',
  'create index if not exists dms_pair on dms (src, dst, id)',
  'create table if not exists dm_seen (uid text not null, other text not null, last integer not null, primary key (uid, other))'
];
const DAY = 24 * 3600e3, WEEK = 7 * DAY, CODE = /^[A-HJ-NP-Z2-9]{4}$/;

// ---------- Oslo time ----------
// The EU rule: summer time from the last Sunday of March 01:00 UTC to the last Sunday of October 01:00 UTC.
const lastSunday = (y, m) => {const d = new Date(Date.UTC(y, m + 1, 0, 1));d.setUTCDate(d.getUTCDate() - d.getUTCDay());return d.getTime();};
export function osloOffset(ms) {const y = new Date(ms).getUTCFullYear();return ms >= lastSunday(y, 2) && ms < lastSunday(y, 9) ? 120 : 60;}
// Local midnight (as a UTC-style number) -> the real moment. Summer time never changes near midnight, so one look is enough.
const realOf = local => local - osloOffset(local - 3600e3) * 60e3;
export function osloWeek(ms) {
  const l = new Date(ms + osloOffset(ms) * 60e3), dow = (l.getUTCDay() + 6) % 7;// Monday = 0
  const mon = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - dow);
  // ISO week: the week belongs to the year of its Thursday; week 1 holds the 4th of January.
  const year = new Date(mon + 3 * DAY).getUTCFullYear(), jan4 = Date.UTC(year, 0, 4), w1 = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY;
  const n = Math.round((mon - w1) / WEEK) + 1;
  return {key: `${year}-W${String(n).padStart(2, '0')}`, n, year, start: realOf(mon), end: realOf(mon + WEEK)};
}

export function createPhone(db, {now = () => Date.now(), lobbyOf = () => null} = {}) {
  const one = (q, ...a) => db.all(q, ...a)[0] || null, no = why => ({ok: false, why}), num = v => Number(v) || 0;
  const userOf = uid => one('select name, tag from users where uid = ?', uid);
  const by = r => ({id: r.uid, name: r.name, tag: r.tag});

  // ---------- the photo of the week ----------
  function enter(uid, post) {
    if (!userOf(uid)) return no('Log in first.');
    const p = one('select id, uid, at, (img is not null) as img from posts where id = ?', num(post));
    if (!p || p.uid !== uid) return no('That is not your post.');
    if (!p.img) return no('Only a post with a picture can be entered.');
    const w = osloWeek(now());
    if (num(p.at) < w.start) return no('Only pictures posted this week can be entered.');
    if (one('select post from week_entries where post = ?', num(post))) return no('That picture is already entered.');
    if (num(one('select count(*) as n from week_entries where uid = ? and week = ?', uid, w.key).n) >= PHONE.entries) return no(`You have entered ${PHONE.entries} pictures this week.`);
    db.run('insert into week_entries (post, uid, week, at) values (?, ?, ?, ?)', num(post), uid, w.key, now());
    return {ok: true, week: w.key};
  }
  // The winner of every week that has ended and has entries, once.
  function settle() {
    const cur = osloWeek(now()).key;
    for (const r of db.all('select distinct week from week_entries where week < ? and week not in (select week from week_wins)', cur)) {
      const best = one(`select e.post, e.uid, (select count(*) from week_votes v where v.week = e.week and v.post = e.post) as votes
        from week_entries e join posts p on p.id = e.post where e.week = ? and e.hidden = 0 order by votes desc, e.post asc limit 1`, r.week);
      if (best && num(best.votes) > 0) db.run('insert into week_wins (week, post, uid, votes, at) values (?, ?, ?, ?, ?)', r.week, num(best.post), best.uid, num(best.votes), now());
      else db.run('insert into week_wins (week, post, uid, votes, at) values (?, null, null, 0, ?)', r.week, now());
    }
  }
  function week(uid) {
    settle();
    const w = osloWeek(now()), last = osloWeek(w.start - 3600e3);
    const mine = one('select post from week_votes where uid = ? and week = ?', uid, w.key);
    const entries = db.all(`select e.post as id, e.uid, p.text, p.at, u.name, u.tag, (select count(*) from week_votes v where v.week = e.week and v.post = e.post) as votes,
      exists (select 1 from photo_reports r where r.by = ? and r.kind = 'week' and r.id = e.post) as rep
      from week_entries e join posts p on p.id = e.post join users u on u.uid = e.uid where e.week = ? and e.hidden = 0 order by votes desc, e.post desc limit 60`, uid, w.key)
      .map(r => ({id: num(r.id), by: by(r), mine: r.uid === uid, text: r.text, at: num(r.at), votes: num(r.votes), voted: !!mine && num(mine.post) === num(r.id), reported: !!num(r.rep)}));// (#317) reported: by you
    const win = one(`select w.week, w.post, w.votes, w.uid, p.text, p.at, u.name, u.tag from week_wins w join posts p on p.id = w.post join users u on u.uid = w.uid
      where w.week = ? and w.post is not null and not exists (select 1 from week_entries e where e.post = w.post and e.hidden = 1)`, last.key);
    const prize = num(one('select count(*) as n from week_wins where uid = ? and claimed = 0', uid).n);
    return {week: w.key, n: w.n, endsAt: w.end, myVote: mine ? num(mine.post) : 0, entries, left: Math.max(0, PHONE.entries - num(one('select count(*) as n from week_entries where uid = ? and week = ?', uid, w.key).n)),
      winner: win ? {week: win.week, id: num(win.post), by: by(win), mine: win.uid === uid, text: win.text, at: num(win.at), votes: num(win.votes)} : null, prize, prizeKr: PHONE.prize};
  }
  function vote(uid, post) {
    if (!userOf(uid)) return no('Log in to vote.');
    const w = osloWeek(now()), e = one('select uid, hidden from week_entries where post = ? and week = ?', num(post), w.key);
    if (!e || e.hidden || !one('select id from posts where id = ?', num(post))) return no('That picture is not in this week\'s vote.');
    if (e.uid === uid) return no('You cannot vote for your own picture.');
    db.run('insert into week_votes (uid, week, post, at) values (?, ?, ?, ?) on conflict (uid, week) do update set post = excluded.post, at = excluded.at', uid, w.key, num(post), now());
    return {ok: true, myVote: num(post)};
  }
  // The prize of each won week, once: the game adds the money and the badge.
  function claim(uid) {
    settle();
    const wins = db.all('select week, votes from week_wins where uid = ? and claimed = 0 order by week', uid);
    db.run('update week_wins set claimed = 1 where uid = ? and claimed = 0', uid);
    return {ok: true, wins: wins.map(w => ({week: w.week, votes: num(w.votes), kr: PHONE.prize}))};
  }
  // An entered picture (not hidden) is for every logged-in player; so is a week's winner.
  function publicImage(post) {
    const r = one('select p.img from posts p join week_entries e on e.post = p.id where p.id = ? and e.hidden = 0', num(post));
    return r && r.img ? new Uint8Array(r.img) : null;
  }

  // ---------- the lobby album ----------
  function clean() {
    db.run('delete from album where at < ?', now() - PHONE.albumDays * DAY);
  }
  function album(uid, {before = 0} = {}) {
    const lobby = lobbyOf(uid);if (!lobby) return {...no('Play online in a lobby to see its album.'), lobby: null, pictures: [], more: false};
    clean();
    const b = num(before) > 0 ? num(before) : 9e15, n = PHONE.page;
    const rows = db.all(`select a.id, a.uid, a.text, a.at, a.w, a.h, a.hidden, u.name, u.tag,
      exists (select 1 from photo_reports r where r.by = ? and r.kind = 'album' and r.id = a.id) as rep from album a join users u on u.uid = a.uid
      where a.lobby = ? and a.id < ? and (a.hidden = 0 or a.uid = ?) order by a.id desc limit ?`, uid, lobby, b, uid, n + 1);
    const count = num(one('select count(*) as n from album where lobby = ? and hidden = 0', lobby).n);
    return {ok: true, lobby, count, left: Math.max(0, PHONE.albumPerDay - addsToday(uid)), more: rows.length > n,
      pictures: rows.slice(0, n).map(r => ({id: num(r.id), by: by(r), mine: r.uid === uid, text: r.text, at: num(r.at), w: num(r.w), h: num(r.h), hidden: !!r.hidden, reported: !!num(r.rep)}))};// (#317) reported: by you
  }
  const addsToday = uid => num(one('select count(*) as n from album where uid = ? and at > ?', uid, now() - DAY).n);
  function albumAdd(uid, bytes, text) {
    if (!userOf(uid)) return no('Log in first.');
    const lobby = lobbyOf(uid);if (!lobby || !CODE.test(lobby)) return no('Play online in a lobby to add to its album.');
    const c = checkJpeg(bytes, {bytes: PHONE.albumBytes, minBytes: 300, side: PHONE.albumSide, minSide: PHONE.albumMinSide});if (!c.ok) return c;
    if (addsToday(uid) >= PHONE.albumPerDay) return no(`That is ${PHONE.albumPerDay} album pictures in a day. Try again tomorrow.`);
    const t = now();
    db.run('insert into album (lobby, uid, text, at, w, h, img) values (?, ?, ?, ?, ?, ?, ?)', lobby, uid, cleanText(text).slice(0, PHONE.text), t, c.w, c.h, bytes);
    const id = num(one('select max(id) as id from album where uid = ?', uid).id);
    for (const r of db.all('select id from album where lobby = ? order by id desc limit -1 offset ?', lobby, PHONE.albumKeep)) db.run('delete from album where id = ?', r.id);
    clean();
    return {ok: true, id, lobby};
  }
  function albumImage(uid, id) {
    const r = one('select uid, lobby, hidden, img from album where id = ?', num(id));if (!r || !r.img) return null;
    if (r.uid !== uid && (r.hidden || r.lobby !== lobbyOf(uid))) return null;
    return new Uint8Array(r.img);
  }
  function albumRemove(uid, id) {
    const r = one('select uid from album where id = ?', num(id));if (!r || r.uid !== uid) return no('That is not your picture.');
    db.run('delete from album where id = ?', num(id));return {ok: true};
  }

  // ---------- reports (the week's pictures and the album, which strangers see) ----------
  function report(uid, kind, id, why) {
    if (!userOf(uid)) return no('Log in to report a picture.');
    const k = kind === 'album' ? 'album' : kind === 'week' ? 'week' : null;if (!k) return no('Bad request');
    const r = k === 'album' ? one('select uid from album where id = ?', num(id)) : one('select uid from week_entries where post = ?', num(id));
    if (!r) return no('That picture is gone.');
    if (r.uid === uid) return no('That is your own picture.');
    if (k === 'album' && one('select lobby from album where id = ?', num(id)).lobby !== lobbyOf(uid)) return no('That picture is gone.');
    const t = now();
    if (num(one('select count(*) as n from photo_reports where by = ? and at > ?', uid, t - DAY).n) >= PHONE.reportsPerDay) return no('You have sent many reports today. Try again tomorrow.');
    db.run('insert or ignore into photo_reports (by, kind, id, at, why) values (?, ?, ?, ?, ?)', uid, k, num(id), t, cleanWhy(why));
    const hidden = num(one('select count(*) as n from photo_reports where kind = ? and id = ?', k, num(id)).n) >= PHONE.hideAt;
    if (hidden) db.run(k === 'album' ? 'update album set hidden = 1 where id = ?' : 'update week_entries set hidden = 1 where post = ?', num(id));
    return {ok: true, hidden};
  }

  // ---------- messages between friends ----------
  const friends = (a, b) => !!one('select a from friends where a = ? and b = ?', a, b);
  const row = r => ({id: num(r.id), from: r.src, to: r.dst, text: r.text, at: num(r.at)});
  function dmSend(uid, to, text) {
    if (!userOf(uid)) return no('Log in first.');
    to = String(to ?? '');if (!friends(uid, to)) return no('You can only send messages to your friends.');
    text = cleanText(text).slice(0, PHONE.dmText);if (!text) return no('Write something first.');
    const t = now();
    if (num(one('select count(*) as n from dms where src = ? and at > ?', uid, t - DAY).n) >= PHONE.dmPerDay) return no('That is a lot of messages today. Try again tomorrow.');
    db.run('insert into dms (src, dst, text, at) values (?, ?, ?, ?)', uid, to, text, t);
    const m = one('select * from dms where src = ? order by id desc limit 1', uid);
    const pair = '((src = ? and dst = ?) or (src = ? and dst = ?))';
    db.run(`delete from dms where ${pair} and id not in (select id from dms where ${pair} order by id desc limit ?)`, uid, to, to, uid, uid, to, to, uid, PHONE.dmKeep);
    db.run('delete from dms where at < ?', t - PHONE.dmDays * DAY);
    return {ok: true, msg: row(m)};
  }
  function dmThread(uid, other, {before = 0} = {}) {
    other = String(other ?? '');if (!friends(uid, other)) return {...no('You can only read messages with your friends.'), list: []};
    const b = num(before) > 0 ? num(before) : 9e15;
    const rows = db.all('select * from dms where ((src = ? and dst = ?) or (src = ? and dst = ?)) and id < ? order by id desc limit ?', uid, other, other, uid, b, PHONE.dmPage + 1);
    const list = rows.slice(0, PHONE.dmPage).map(row).reverse();
    if (!num(before) && list.length) db.run('insert into dm_seen (uid, other, last) values (?, ?, ?) on conflict (uid, other) do update set last = max(last, excluded.last)', uid, other, list[list.length - 1].id);
    return {ok: true, with: other, list, more: rows.length > PHONE.dmPage};
  }
  // Unread messages per friend: {friendId: n}.
  function dmUnread(uid) {
    const out = {};
    for (const r of db.all(`select d.src, count(*) as n from dms d left join dm_seen s on s.uid = ? and s.other = d.src
      where d.dst = ? and d.id > coalesce(s.last, 0) and d.src in (select b from friends where a = ?) group by d.src`, uid, uid, uid)) out[r.src] = num(r.n);
    return out;
  }
  return {enter, week, vote, claim, publicImage, settle, album, albumAdd, albumImage, albumRemove, report, dmSend, dmThread, dmUnread};
}

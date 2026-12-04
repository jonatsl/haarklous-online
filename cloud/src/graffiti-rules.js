/* Graffiti walls (issue #258): the strokes players spray on the legal walls in Brenneriveien, kept so they stay on the wall
 * for everybody. Strokes only (no pictures, no text): a colour, a nozzle size and at most 64 points, 3 characters a point (the
 * game's street-life.js packStroke). Kept apart from the Cloudflare plumbing (friends.js) so the Node tests run it on Node's
 * own SQLite (tests/street-life.test.cjs).
 *
 * Like a real legal wall, new paint goes over old: each wall keeps its newest GRAFFITI.keep strokes, a stroke older than
 * GRAFFITI.days days is dropped (when the wall is read or written), and anybody can roll the wall's own grey over a piece
 * (the roller: the last colour and the widest size). There is no wipe button: to wipe a wall at once, the owner sets its
 * time in GRAFFITI.buffed (ms, e.g. Date.now() of today) and deploys: every stroke older than that is dropped (the city's buff).
 * createGraffiti(db, {now}) -> graffiti        db = {all(sql, ...args) -> rows, run(sql, ...args)}
 *   list(wall, after) -> {ok, strokes: [[id, text], ...], last}     the strokes newer than `after` (id), oldest first, at most `page`
 *   add(uid, wall, text) -> {ok, why, id}                           a logged-in player's stroke (rate-limited per account)
 * checkStroke(text) -> bool
 */
export const GRAFFITI = {walls: 3, keep: 900, page: 400, perMin: 45, perDay: 900, maxPts: 64, days: 14, buffed: [0, 0, 0]};
export const GRAFFITI_SCHEMA = [
  'create table if not exists graffiti (id integer primary key autoincrement, wall integer not null, uid text not null, at integer not null, s text not null)',
  'create index if not exists graffiti_wall on graffiti (wall, id)',
  'create table if not exists graffiti_rate (uid text primary key, day text not null, n integer not null, minute integer not null, mn integer not null)'
];
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const COLOURS = 13, SIZES = 4;// the game's StreetLife.PALETTE (12 + the wall's grey) and WIDTHS (3 + the roller)
// The same rules as the game's unpackStroke: 2 + 3 × (1..64) characters from the URL-safe base-64 alphabet, a colour and a size in range.
export function checkStroke(s) {
  if (typeof s !== 'string' || s.length < 5 || s.length > 2 + GRAFFITI.maxPts * 3 || (s.length - 2) % 3) return false;
  for (let i = 0; i < s.length; i++) if (B64.indexOf(s[i]) < 0) return false;
  return B64.indexOf(s[0]) < COLOURS && B64.indexOf(s[1]) < SIZES;
}
export function createGraffiti(db, {now = () => Date.now()} = {}) {
  const wallOk = w => Number.isInteger(w) && w >= 0 && w < GRAFFITI.walls;
  // old paint goes: older than `days`, or from before the wall's last buff
  const expire = wall => db.run('delete from graffiti where wall = ? and at < ?', wall, Math.max(now() - GRAFFITI.days * 86400000, GRAFFITI.buffed[wall] || 0));
  function list(wall, after = 0) {
    wall = Number(wall);if (!wallOk(wall)) return {ok: false, why: 'No such wall.'};
    after = Math.max(0, Math.floor(Number(after) || 0));expire(wall);
    const rows = db.all('select id, s from graffiti where wall = ? and id > ? order by id limit ?', wall, after, GRAFFITI.page);
    return {ok: true, strokes: rows.map(r => [Number(r.id), r.s]), last: rows.length ? Number(rows[rows.length - 1].id) : after};
  }
  function add(uid, wall, s) {
    wall = Number(wall);if (!uid) return {ok: false, why: 'Log in to keep your painting on the wall.'};
    if (!wallOk(wall)) return {ok: false, why: 'No such wall.'};
    if (!checkStroke(s)) return {ok: false, why: 'That is not a stroke.'};
    const t = now(), day = new Date(t).toISOString().slice(0, 10), minute = Math.floor(t / 60000);
    const r = db.all('select day, n, minute, mn from graffiti_rate where uid = ?', uid)[0] || {day, n: 0, minute, mn: 0};
    const n = r.day === day ? Number(r.n) : 0, mn = Number(r.minute) === minute ? Number(r.mn) : 0;
    if (mn >= GRAFFITI.perMin) return {ok: false, why: 'Slow down – the can needs a shake.'};
    if (n >= GRAFFITI.perDay) return {ok: false, why: 'Your cans are empty for today.'};
    db.run('insert into graffiti_rate (uid, day, n, minute, mn) values (?, ?, ?, ?, ?) on conflict(uid) do update set day = excluded.day, n = excluded.n, minute = excluded.minute, mn = excluded.mn', uid, day, n + 1, minute, mn + 1);
    expire(wall);db.run('insert into graffiti (wall, uid, at, s) values (?, ?, ?, ?)', wall, String(uid), t, s);
    const id = Number(db.all('select max(id) as id from graffiti where wall = ?', wall)[0].id);
    // new paint over old: only the newest `keep` strokes of the wall stay
    const cut = db.all('select id from graffiti where wall = ? order by id desc limit 1 offset ?', wall, GRAFFITI.keep)[0];
    if (cut) db.run('delete from graffiti where wall = ? and id <= ?', wall, Number(cut.id));
    return {ok: true, id};
  }
  return {list, add};
}

/* Face pictures (issue #246): a small picture a logged-in player puts on the front of their figure's head. Stored the Feed's
 * way (feed-rules.js): a JPEG blob in the Friends object's SQLite, checked the same way (logged in, the type by its bytes, a
 * size limit). Kept apart from the Cloudflare plumbing (friends.js) so the Node tests run it on Node's own SQLite
 * (tests/face.test.cjs).
 *
 * Every account with a picture has a random key (not the account id: other players see the key in the player state `st.fc`
 * as "key.version"). A new picture keeps the key and gets the next version, so other games fetch it again.
 *
 * createFaces(db, {now, rand}) -> faces         db = {all(sql, ...args) -> rows, run(sql, ...args)}
 *   mine(uid)                  -> {key, ver, has, hidden, left}           your picture's key and version, changes left today
 *   put(uid, bytes)            -> {ok, why, key, ver, left}               bytes = the JPEG (Uint8Array)
 *   remove(uid)                -> {ok}                                    always allowed (does not count as a change)
 *   image(key)                 -> {bytes, ver} | null                     null: no picture, or hidden after reports
 *   report(uid, key, why)      -> {ok, why, hidden}                       who / whom / when are stored; HIDE_AT accounts hide it
 * checkJpeg(bytes) -> {ok, why, w, h}: really a JPEG (start and end marks), small, its size from the frame header.
 */
export const FACE = {bytes: 40000, minBytes: 300, side: 320, minSide: 32, perDay: 5, reportsPerDay: 20, hideAt: 3};
export const FACE_SCHEMA = [
  'create table if not exists faces (uid text primary key, key text not null unique, ver integer not null, img blob, at integer not null, hidden integer not null default 0)',
  'create table if not exists face_changes (uid text not null, at integer not null)',
  'create index if not exists face_changes_uid on face_changes (uid, at)',
  'create table if not exists face_reports (by text not null, uid text not null, key text not null, ver integer not null, at integer not null, why text not null, primary key (by, uid, ver))'
];
const KEY_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';
export const KEY_RE = /^[a-z2-9]{12}$/;

// A baseline or progressive JPEG: FF D8 FF at the start, FF D9 at the end, and a frame header (SOF0..SOF15 but not the
// DHT / JPG / DAC marks) with the height and width, both in range. Anything else (a PNG, a GIF, a script, a huge picture) is not.
export function checkJpeg(b, L = FACE) {
  const no = why => ({ok: false, why});
  if (!b || !(b instanceof Uint8Array)) return no('No picture came.');
  if (b.length > L.bytes) return no('The picture is too large.');
  if (b.length < L.minBytes) return no('That is not a picture.');
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return no('That is not a JPEG picture.');
  // The end: FF D9, perhaps followed by a few zero bytes.
  let e = b.length - 1;while (e > 2 && b[e] === 0 && b.length - e < 16) e--;
  if (b[e - 1] !== 0xff || b[e] !== 0xd9) return no('The picture is cut off.');
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return no('The picture could not be read.');
    const m = b[i + 1];
    if (m === 0xff) {i++;continue;}// fill bytes
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {i += 2;continue;}// marks without a length
    const len = (b[i + 2] << 8) | b[i + 3];if (len < 2 || i + 2 + len > b.length) return no('The picture could not be read.');
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8];
      if (w < L.minSide || h < L.minSide) return no('The picture is too small.');
      if (w > L.side || h > L.side) return no(`The picture must be at most ${L.side} × ${L.side} pixels.`);
      return {ok: true, w, h};
    }
    if (m === 0xda) break;// the picture data starts before any frame header: not a picture we take
    i += 2 + len;
  }
  return no('The picture could not be read.');
}
export const cleanWhy = s => String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 120);

export function createFaces(db, {now = () => Date.now(), rand = () => Math.random()} = {}) {
  const one = (q, ...a) => db.all(q, ...a)[0] || null, no = why => ({ok: false, why}), DAY = 24 * 3600e3;
  const changesToday = uid => Number(one('select count(*) as n from face_changes where uid = ? and at > ?', uid, now() - DAY).n);
  const left = uid => Math.max(0, FACE.perDay - changesToday(uid));
  function newKey() {
    for (;;) {
      let k = '';for (let i = 0; i < 12; i++) k += KEY_CHARS[Math.floor(rand() * KEY_CHARS.length) % KEY_CHARS.length];
      if (!one('select uid from faces where key = ?', k)) return k;
    }
  }
  function mine(uid) {
    const r = one('select key, ver, (img is not null) as has, hidden from faces where uid = ?', uid);
    return {key: r ? r.key : null, ver: r ? Number(r.ver) : 0, has: !!(r && r.has), hidden: !!(r && r.hidden && r.has), left: left(uid)};
  }
  function put(uid, bytes) {
    if (!uid) return no('Log in first.');
    const c = checkJpeg(bytes);if (!c.ok) return c;
    if (changesToday(uid) >= FACE.perDay) return no(`That is ${FACE.perDay} new pictures in a day. Try again tomorrow.`);
    const t = now(), r = one('select key, ver from faces where uid = ?', uid);
    if (r) db.run('update faces set ver = ?, img = ?, at = ?, hidden = 0 where uid = ?', Number(r.ver) + 1, bytes, t, uid);
    else db.run('insert into faces (uid, key, ver, img, at, hidden) values (?, ?, 1, ?, ?, 0)', uid, newKey(), bytes, t);
    db.run('insert into face_changes (uid, at) values (?, ?)', uid, t);
    db.run('delete from face_changes where at < ?', t - 2 * DAY);
    const m = mine(uid);return {ok: true, key: m.key, ver: m.ver, left: m.left};
  }
  function remove(uid) {db.run('update faces set img = null, hidden = 0 where uid = ?', uid);return {ok: true};}
  function image(key) {
    if (!KEY_RE.test(String(key))) return null;
    const r = one('select img, ver, hidden from faces where key = ?', String(key));
    return r && r.img && !r.hidden ? {bytes: new Uint8Array(r.img), ver: Number(r.ver)} : null;
  }
  function report(by, key, why) {
    if (!by) return no('Log in to report a picture.');
    if (!KEY_RE.test(String(key))) return no('That picture is gone.');
    const r = one('select uid, ver, (img is not null) as has from faces where key = ?', String(key));
    if (!r || !r.has) return no('That picture is gone.');
    if (r.uid === by) return no('That is your own picture.');
    const t = now();
    if (Number(one('select count(*) as n from face_reports where by = ? and at > ?', by, t - DAY).n) >= FACE.reportsPerDay) return no('You have sent many reports today. Try again tomorrow.');
    db.run('insert or ignore into face_reports (by, uid, key, ver, at, why) values (?, ?, ?, ?, ?, ?)', by, r.uid, String(key), Number(r.ver), t, cleanWhy(why));
    // Enough different accounts reported this version: it is hidden for everyone until its owner puts in a new one.
    const n = Number(one('select count(*) as n from face_reports where uid = ? and ver = ?', r.uid, Number(r.ver)).n), hidden = n >= FACE.hideAt;
    if (hidden) db.run('update faces set hidden = 1 where uid = ?', r.uid);
    return {ok: true, hidden};
  }
  return {mine, put, remove, image, report};
}

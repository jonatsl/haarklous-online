/* The phone (issues #246 #247, ideas 46 and 38): one phone you take out with D-pad → / P. A phone-shaped screen over the
 * game (the world keeps running) with app icons, moved with the D-pad, the left stick or the mouse:
 *   Map (the big map) · Messages (the lobby chat, and messages with friends) · Camera (a picture of what you see, or a selfie;
 *   zoom, filters; the last pictures stay on this phone) · Pictures (those pictures: share or delete) · Photos (the feed of
 *   issue #184 moved in here: posts with pictures from you and your friends, likes) · Album (the shared album of the lobby you
 *   are in) · Photo of the week (vote once a week; the winner is at the top of Photos the next week) · Jobs, Taxi, Rides and
 *   Licences (the lists the phone had before, game-jobs.js `phone`, still used by the job boards and the termini).
 * Server: the feed's /api/feed (feed-rules.js) and the phone's /api/week, /api/album and the friends WebSocket's messages
 * (phone-rules.js, friends.js). Posting and voting need an account; a guest can use the camera and sees why sharing is grey.
 *
 * Pure parts (Node-tested in tests/phone.test.cjs):
 *   GamePhone.APPS [{id, icon, label, bg}] · gridMove(sel, dir, n, cols) · ago(ms) · fit(w, h, max) · FILTERS [{id, name, css}]
 *   tries(w, h, side) -> the sizes and qualities to try when a picture must be made small · keepNewest(list, max) -> ids to drop
 *   shareRules({user, online, lobby, picture}) -> {feed, week, album: {ok, why}} · timeLeft(ms) -> '2 d 4 h'
 *   threads(state, unread, lobby) -> the Messages list · selfieCam(head, yaw, pitch, d) -> {x, y, z} (the selfie camera)
 *   dropPicture(album, pic, sel) -> {album, sel} (#317: after deleting your album picture: one fewer in the count, the cursor on the
 *   row above, never on someone else's Report) · reportAction(pic, key, confirm) -> the Report button ('Reported ✓' once sent)
 * GamePhone.create({root, account, friends, keyboard (GameFriends: OSK, osk), notice, sound, hooks}) -> phone:
 *   show(app = 'home'), close(), isOpen, app, input(input, dt) -> 'shoot' | null, shoot(canvas, place), camOn, selfie, zoom,
 *   liveFilter (CSS filter for the game canvas),
 *   chat(m, mine, old), friendMsg(m), news(from), userChanged(), stats()
 *   hooks: {openMap(), app(id, back) (Jobs, Taxi, Rides, Licences lists), lobby() -> {code, online}, sendChat(text) -> bool,
 *     cameraPhotos() -> [{id, data | src, place}], unlock(), lock(), prize(kr, week), canCamera() -> '' | why, padNow() -> bool}
 * Saved: the phone's pictures in IndexedDB 'haarklous-phone' (store 'roll': {id, at, place, filter, w, h, pic: Blob, thumb:
 *   Blob}), the newest KEEP; nothing else. Nothing is held while the phone is closed (thumbnails are object URLs, let go on close).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GamePhone = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const APPS = [
    {id: 'map', icon: '🗺️', label: 'Map', bg: '#2f8f5b,#1d5e3b'},
    {id: 'messages', icon: '💬', label: 'Messages', bg: '#3aa0ff,#1f5fbf'},
    {id: 'camera', icon: '📷', label: 'Camera', bg: '#5b6470,#2c3138'},
    {id: 'roll', icon: '🖼️', label: 'Pictures', bg: '#f0a35e,#c2622b'},
    {id: 'photos', icon: '🌄', label: 'Photos', bg: '#ff6fa3,#b8336a'},
    {id: 'album', icon: '👥', label: 'Album', bg: '#9b7bff,#5a3fc0'},
    {id: 'week', icon: '🏆', label: 'Photo of the week', bg: '#ffd166,#d99a1c'},
    {id: 'jobs', icon: '🛵', label: 'Jobs', bg: '#41c7b9,#1f7f77'},
    {id: 'taxi', icon: '🚕', label: 'Taxi', bg: '#ffe04d,#c9a400'},
    {id: 'rides', icon: '🛴', label: 'Rides', bg: '#7ad3ff,#2e86b8'},
    {id: 'licences', icon: '🪪', label: 'Licences', bg: '#c3c9d3,#7b8494'},
    {id: 'fish', icon: '🎣', label: 'Fish log', bg: '#4fb38a,#1f6e52'},
    {id: 'furniture', icon: '🛋️', label: 'My flat', bg: '#c58b4e,#7a4e25'},// your flat: IKEA delivery, the second-hand shop (issue #259)
    {id: 'caches', icon: '📦', label: 'Geocaching', bg: '#a1887f,#5d4037'},
    {id: 'story', icon: '📖', label: 'A day in Oslo', bg: '#ffb74d,#e65100'},
    {id: 'music', icon: '🎵', label: 'Music', bg: '#b56bff,#5b2a9c'}// the soundtrack: now playing, next, the list, the mode (issue #325)
  ];
  const FILTERS = [
    {id: 'none', name: 'Normal', css: ''},
    {id: 'vivid', name: 'Vivid', css: 'saturate(1.55) contrast(1.08)'},
    {id: 'warm', name: 'Warm', css: 'sepia(.3) saturate(1.35) hue-rotate(-10deg)'},
    {id: 'cool', name: 'Cool', css: 'saturate(.85) hue-rotate(14deg) brightness(1.05)'},
    {id: 'bw', name: 'Black and white', css: 'grayscale(1) contrast(1.15)'},
    {id: 'retro', name: 'Retro', css: 'sepia(.65) contrast(.88) brightness(1.06) saturate(1.2)'}
  ];
  const KEEP = 12, SIDE = 960, THUMB = 240, POST_CHARS = 380000, ALBUM_BYTES = 215000, TEXT = 140, ZOOM = [1, 4], SELFIE_D = .78;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  function ago(ms) {
    if (!(ms >= 0)) return 'now';const m = Math.floor(ms / 60000);
    return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : m < 7 * 1440 ? `${Math.floor(m / 1440)} d` : null;
  }
  function fit(w, h, max = SIDE) {const k = Math.min(1, max / Math.max(w, h, 1));return {w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k))};}
  // The sizes to try, largest first, until the JPEG is small enough (the Feed's rule: at most 960 px on the long side).
  function tries(w, h, side = SIDE) {const out = [];let s = side, q = .82;for (let k = 0; k < 4; k++) {out.push({...fit(w, h, s), q: Math.round(q * 100) / 100});s = Math.round(s * .8);q -= .1;}return out;}
  function keepNewest(list, max = KEEP) {return [...list].sort((a, b) => b.id - a.id).slice(max).map(p => p.id);}
  // A 3-column grid: the D-pad / stick moves; it stops at the edges (no wrap).
  function gridMove(sel, dir, n, cols = 3) {
    const r = Math.floor(sel / cols), c = sel % cols;
    if (dir === 'left') return c > 0 ? sel - 1 : sel;
    if (dir === 'right') return c < cols - 1 && sel + 1 < n ? sel + 1 : sel;
    if (dir === 'up') return r > 0 ? sel - cols : sel;
    if (dir === 'down') return sel + cols < n ? sel + cols : (Math.floor((n - 1) / cols) > r ? n - 1 : sel);
    return sel;
  }
  function timeLeft(ms) {
    if (!(ms > 0)) return 'now';const h = Math.floor(ms / 3600e3), d = Math.floor(h / 24);
    return d ? `${d} d ${h % 24} h` : h ? `${h} h ${Math.floor(ms / 60e3) % 60} min` : `${Math.max(1, Math.floor(ms / 60e3))} min`;
  }
  // (#317) your album picture deleted: the list and the count without it; the cursor goes to the row above (the rows are the
  // lobby's header row, then one per picture), so it never lands lit on the next player's Report button
  function dropPicture(album, pic, sel) {
    const pictures = album.pictures.filter(q => q !== pic && q.id !== pic.id), gone = pictures.length < album.pictures.length;
    return {album: {...album, pictures, count: Math.max(0, (album.count || 0) - (gone && !pic.hidden ? 1 : 0))}, sel: Math.max(0, sel - 1)};
  }
  // (#317) the Report button of someone else's picture: once you have reported it (the server says so, or you did in this session)
  // it says so and does nothing more
  const reportAction = (pic, key, confirm) => pic.reported ? {op: 'none', label: 'Reported ✓', off: true} : {op: key[0] === 'w' ? 'reportWeek' : 'report', label: confirm === key ? 'Report – sure?' : '⚑ Report', danger: true};
  // Who may share where (the buttons are grey with the reason).
  function shareRules({user, online, lobby, picture}) {
    const login = !online ? 'Sharing works in the online game (haarklous-online.no) with an account.' : !user ? 'Log in (pause menu → Account) to share. Your pictures stay on this phone.' : '';
    return {
      feed: {ok: !login, why: login},
      week: {ok: !login && !!picture, why: login || (!picture ? 'Choose a picture first.' : '')},
      album: {ok: !login && !!picture && !!lobby, why: login || (!picture ? 'Choose a picture first.' : !lobby ? 'Play in an online lobby to use its album.' : '')}
    };
  }
  // The Messages list: the lobby chat first, then friends (online first, those with new messages before the rest).
  function threads(state, unread = {}, lobby = null) {
    const out = [{id: 'lobby', name: lobby ? `Lobby chat · ${lobby}` : 'Lobby chat', lobby: true, unread: 0}];
    const fr = ((state && state.friends) || []).map(f => ({id: f.id, name: f.name, tag: f.tag, online: !!f.online, unread: unread[f.id] || 0}));
    fr.sort((a, b) => (b.unread > 0) - (a.unread > 0) || b.online - a.online || a.name.localeCompare(b.name));
    return out.concat(fr);
  }
  // The selfie camera: at arm's length in front of the face, raised or lowered with the look (pitch), looking back at the head.
  // The selfie's pose and camera (game-main uses them): the right arm (shoulder x forward raise, y, z out to the side; elbow x)
  // reaches forward, out and down so it leaves the picture at a bottom corner; the camera is `lift` (radians) above the eyes
  // and looks `aim` metres (÷ zoom) below the eyes, so the head is in the upper middle and the face is clear.
  const SELFIE = {sh: [.9, 0, .5], el: .2, lift: .25, aim: .1};
  function selfieCam(head, yaw, pitch, d = SELFIE_D) {
    const p = Math.max(-.9, Math.min(.7, -pitch * .8 + SELFIE.lift)), c = Math.cos(p);
    return {x: head.x - Math.sin(yaw) * d * c + Math.cos(yaw) * .1, y: head.y + Math.sin(p) * d, z: head.z - Math.cos(yaw) * d * c - Math.sin(yaw) * .1};
  }

  const CSS = `
#hphone{position:absolute;right:28px;top:50%;transform:translateY(-50%);width:340px;height:min(660px,calc(100% - 70px));z-index:6;pointer-events:auto;user-select:none;-webkit-user-select:none}
#hphone .hp-frame{position:absolute;inset:0;border-radius:40px;background:#07090c;border:9px solid #20252c;box-shadow:0 0 0 2px #3a414b,0 14px 40px #000a;display:flex;flex-direction:column;overflow:hidden;color:#f3f5f8}
#hphone .hp-bar{display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:8px 18px 4px;opacity:.85;font-weight:600}
#hphone .hp-bar i{font-style:normal;width:74px;height:20px;border-radius:12px;background:#000;display:block}
#hphone .hp-head{display:flex;align-items:center;gap:8px;padding:2px 14px 8px;font-size:17px;font-weight:700}#hphone .hp-head small{font-weight:400;opacity:.7;font-size:12px;margin-left:auto}
#hphone .hp-screen{flex:1;overflow-y:auto;scrollbar-width:thin;padding:2px 10px 8px}
#hphone.home .hp-frame{background:radial-gradient(circle at 30% 10%,#3b4f8f 0,#1b2244 45%,#0b0d18 100%)}
#hphone .hp-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 8px;padding:14px 6px}
#hphone .hp-app{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11.5px;text-align:center;line-height:1.15;cursor:pointer;position:relative}
#hphone .hp-app b{width:62px;height:62px;border-radius:17px;display:grid;place-items:center;font-size:30px;box-shadow:0 3px 8px #0006;transition:transform .08s}
#hphone .hp-app.sel b{outline:3px solid #ffd166;outline-offset:3px;transform:scale(1.07)}#hphone .hp-app.off{opacity:.55}
#hphone .hp-app em{position:absolute;top:-5px;right:8px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#e5484d;font-style:normal;font-size:12px;font-weight:700;display:grid;place-items:center;box-sizing:border-box}
#hphone .hp-help{font-size:11.5px;opacity:.72;padding:6px 14px 12px;text-align:center;line-height:1.35}
#hphone .hp-row{padding:8px 10px;margin:6px 0;border-radius:12px;background:#ffffff0e;border:2px solid transparent;font-size:13.5px;line-height:1.35}
#hphone .hp-row.sel{border-color:#ffd166;background:#ffffff1a}#hphone .hp-row.off{opacity:.6}
#hphone .hp-row header{display:flex;gap:6px;align-items:baseline}#hphone .hp-row header small{opacity:.65;font-size:11.5px}
#hphone .hp-row p{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere}
#hphone .hp-row img.pic{display:block;width:100%;border-radius:8px;margin:6px 0;background:#0b0f14;min-height:60px;object-fit:cover}
#hphone .hp-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
#hphone .hp-acts button{margin:0;padding:6px 10px;font:inherit;font-size:12.5px;border-radius:8px;background:#ffffff1a;color:#fff;border:1px solid #ffffff33;cursor:pointer}
#hphone .hp-acts button.on{background:#ffd166;color:#111;border-color:#ffd166}#hphone .hp-acts button.off{opacity:.45}
#hphone .hp-acts button.danger{color:#ff9a8a}#hphone .hp-acts button.danger.on{background:#e5484d;color:#fff;border-color:#e5484d}
#hphone .hp-acts button.th{padding:0;width:calc(33.3% - 4px);aspect-ratio:4/3;overflow:hidden;background:#000}#hphone .hp-acts button.th img{width:100%;height:100%;object-fit:cover;display:block}
#hphone .hp-acts button.th.on{outline:3px solid #ffd166;outline-offset:1px}
#hphone .hp-msg{min-height:1.2em;color:#ffd166;font-size:12.5px;margin:4px 2px}
#hphone .hp-note{font-size:12px;opacity:.75;margin:4px 2px;line-height:1.35}
#hphone .hp-win{background:linear-gradient(135deg,#ffd16633,#ff6fa322);border:2px solid #ffd16688}
#hphone .hp-text{width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:inherit;background:#0b0f14;border:1px solid #ffffff33;border-radius:8px;padding:6px 8px;margin-top:4px}
#hphone .hp-osk{display:grid;grid-template-columns:repeat(10,1fr);gap:3px;margin-top:6px}
#hphone .hp-osk span{padding:6px 0;text-align:center;border-radius:5px;background:#ffffff14;font-weight:600;font-size:12px}#hphone .hp-osk span.wide{grid-column:span 2}#hphone .hp-osk span.sel{background:#ffd166;color:#111}
#hphone .hp-chat{display:flex;flex-direction:column;gap:5px;padding:4px 0}
#hphone .hp-chat div{max-width:82%;padding:6px 10px;border-radius:14px;background:#ffffff16;font-size:13px;line-height:1.3;overflow-wrap:anywhere;align-self:flex-start}
#hphone .hp-chat div.me{align-self:flex-end;background:#2f7dff}#hphone .hp-chat div small{display:block;opacity:.7;font-size:11px}
#hphone .hp-dot{display:inline-block;width:8px;height:8px;border-radius:4px;background:#5be37d;margin-right:4px}
#hphone .hp-count{display:inline-block;margin-left:6px;padding:0 7px;border-radius:9px;background:#e5484d;font-size:12px;font-weight:700}
.hp-camera #wallet,.hp-camera #basket,.hp-camera #jobHud,.hp-camera #questHud,.hp-camera #speedo,.hp-camera #prompt{visibility:hidden}
#hpCam{position:absolute;inset:0;pointer-events:none;z-index:5;color:#fff;text-shadow:0 1px 3px #000}
#hpCam .hc-frame{position:absolute;inset:7% 9%;border:1px solid #ffffff40;border-radius:10px}
#hpCam .hc-frame::before,#hpCam .hc-frame::after{content:'';position:absolute;inset:33.3% 0;border-top:1px solid #ffffff26;border-bottom:1px solid #ffffff26}
#hpCam .hc-top{position:absolute;top:2.2%;left:50%;transform:translateX(-50%);background:#000a;border-radius:16px;padding:5px 14px;font-size:14px;white-space:nowrap}
#hpCam .hc-filters{position:absolute;bottom:9%;left:50%;transform:translateX(-50%);display:flex;gap:6px}
#hpCam .hc-filters span{background:#0009;border-radius:12px;padding:4px 10px;font-size:13px;opacity:.75}#hpCam .hc-filters span.on{background:#ffd166;color:#111;opacity:1;text-shadow:none;font-weight:700}
#hpCam .hc-help{position:absolute;bottom:3%;left:50%;transform:translateX(-50%);background:#000a;border-radius:12px;padding:5px 14px;font-size:13px;white-space:nowrap}
#hpCam .hc-shot{position:absolute;left:3%;bottom:3%;width:150px;border:3px solid #fff;border-radius:6px;opacity:0;transition:opacity .3s}#hpCam .hc-shot.on{opacity:1}
#hpCam .hc-flash{position:absolute;inset:0;background:#fff;opacity:0}#hpCam .hc-flash.on{animation:hcFlash .35s}
@keyframes hcFlash{from{opacity:.85}to{opacity:0}}
#phone{right:28px;width:340px;box-sizing:border-box;height:min(660px,calc(100% - 70px));max-height:none;border:9px solid #20252c;border-radius:40px;box-shadow:0 0 0 2px #3a414b,0 14px 40px #000a;pointer-events:auto;padding:14px 14px 16px}
#phone > div{cursor:pointer}`;

  function create({root, account, friends = null, keyboard = null, notice = () => {}, sound = () => {}, hooks = {}}) {
    const H = Object.assign({openMap() {}, app() {}, lobby: () => ({code: null, online: false}), sendChat: () => false, cameraPhotos: () => [], unlock() {}, lock() {}, prize() {}, canCamera: () => '', padNow: () => false}, hooks);
    const style = document.createElement('style');style.textContent = CSS;document.head.append(style);
    const el = document.createElement('div');el.id = 'hphone';el.hidden = true;
    el.innerHTML = '<div class="hp-frame"><div class="hp-bar"><span class="hp-clock"></span><i></i><span>▮▮▮ 4G</span></div><div class="hp-head"></div><div class="hp-screen"></div><div class="hp-help"></div></div>';
    root.append(el);
    const cam = document.createElement('div');cam.id = 'hpCam';cam.hidden = true;
    cam.innerHTML = '<div class="hc-flash"></div><div class="hc-frame"></div><div class="hc-top"></div><div class="hc-filters"></div><img class="hc-shot" alt=""><div class="hc-help"></div>';
    root.append(cam);
    const $ = s => el.querySelector(s), screen = $('.hp-screen'), head = $('.hp-head'), help = $('.hp-help');
    // ui: sel / act = the row and the button; osk = the on-screen keyboard; view = the screen inside an app.
    const ui = {open: false, app: 'home', view: null, home: 0, sel: 0, act: 0, osk: null, msg: '', confirm: null, stickY: false, stickX: false, sig: ''};
    const camS = {selfie: false, zoom: 1, filter: 0, held: false, shots: 0, shotT: 0};
    const reported = new Set();// (#317) the pictures you reported in this session ('a' + id album, 'w' + id the week's)
    const data = {feed: {posts: [], more: false, loaded: false}, week: null, album: null, chat: [], dms: {}, unread: {}, fresh: 0, busy: false, roll: null, urls: []};
    let share = null;// {src: {kind: 'roll', id} | {kind: 'cam', data} | {kind: 'file', blob} | null, url, text, back}
    const ready = () => account.available && !!account.user;
    const api = (path, opt = {}) => fetch('/api' + path, {credentials: 'same-origin', ...opt}).then(async r => {let b = null;try {b = await r.json();} catch {}return {status: r.status, ok: r.ok, body: b || {}};});
    const jsonPost = (path, body) => api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body || {})});
    const say = m => {ui.msg = m;render();};

    // ---------- the phone's pictures (IndexedDB) ----------
    let dbP = null;
    function db() {
      if (!dbP) dbP = new Promise(res => {
        try {const q = indexedDB.open('haarklous-phone', 1);q.onupgradeneeded = () => q.result.createObjectStore('roll', {keyPath: 'id'});q.onsuccess = () => res(q.result);q.onerror = () => res(null);} catch {res(null);}
      });
      return dbP;
    }
    const req = r => new Promise((ok, no) => {r.onsuccess = () => ok(r.result);r.onerror = () => no(r.error);});
    const roll = {
      async all() {const d = await db();if (!d) return [];return (await req(d.transaction('roll').objectStore('roll').getAll())).sort((a, b) => b.id - a.id);},
      async put(p) {const d = await db();if (!d) return;await req(d.transaction('roll', 'readwrite').objectStore('roll').put(p));const drop = keepNewest(await roll.all(), KEEP);for (const id of drop) await roll.remove(id);},
      async get(id) {const d = await db();return d ? req(d.transaction('roll').objectStore('roll').get(id)) : null;},
      async remove(id) {const d = await db();if (d) await req(d.transaction('roll', 'readwrite').objectStore('roll').delete(id));}
    };
    const url = blob => {const u = URL.createObjectURL(blob);data.urls.push(u);return u;};
    function letGo() {for (const u of data.urls) URL.revokeObjectURL(u);data.urls = [];data.roll = null;}
    function loadRoll() {roll.all().then(list => {if (!ui.open) return;data.roll = list.map(p => ({id: p.id, at: p.at, place: p.place, filter: p.filter, thumb: url(p.thumb)}));render();}).catch(() => {data.roll = [];render();});}

    // ---------- pictures: a canvas or a picture made into a JPEG Blob of at most `side` px and `max` bytes ----------
    const toBlob = (c, q) => new Promise(res => c.toBlob(b => res(b), 'image/jpeg', q));
    async function jpegFrom(src, side = SIDE, max = ALBUM_BYTES, filter = '') {
      const w = src.naturalWidth || src.videoWidth || src.width, h = src.naturalHeight || src.videoHeight || src.height;
      for (const t of tries(w, h, side)) {
        const c = document.createElement('canvas');c.width = t.w;c.height = t.h;const g = c.getContext('2d');
        if (filter && 'filter' in g) g.filter = filter;g.drawImage(src, 0, 0, t.w, t.h);
        const b = await toBlob(c, t.q);c.width = c.height = 0;
        if (b && b.size <= max) return {blob: b, w: t.w, h: t.h};
      }
      throw new Error('size');
    }
    function imageOf(blobOrUrl) {
      return new Promise((ok, no) => {
        const im = new Image(), u = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
        im.onload = () => {if (u !== blobOrUrl) URL.revokeObjectURL(u);ok(im);};im.onerror = () => {if (u !== blobOrUrl) URL.revokeObjectURL(u);no(new Error('load'));};im.src = u;
      });
    }
    const dataUrl = blob => new Promise((ok, no) => {const r = new FileReader();r.onload = () => ok(r.result);r.onerror = () => no(r.error);r.readAsDataURL(blob);});
    // The picture being shared, as a JPEG Blob that fits the server's limits.
    async function sharedJpeg() {
      const s = share && share.src;if (!s) return null;
      if (s.kind === 'roll') {const p = await roll.get(s.id);if (!p) throw new Error('gone');if (p.pic.size <= ALBUM_BYTES) return p.pic;return (await jpegFrom(await imageOf(p.pic))).blob;}
      return (await jpegFrom(await imageOf(s.kind === 'cam' ? s.data : s.blob))).blob;
    }

    // ---------- the camera ----------
    function shoot(canvas, place) {
      const f = FILTERS[camS.filter], at = Date.now();sound('shutter');
      camS.shots++;const fl = cam.querySelector('.hc-flash');fl.classList.remove('on');void fl.offsetWidth;fl.classList.add('on');
      Promise.all([jpegFrom(canvas, SIDE, ALBUM_BYTES, f.css), jpegFrom(canvas, THUMB, 60000, f.css)]).then(([pic, th]) => {
        const p = {id: at, at, place: place || '', filter: f.id, w: pic.w, h: pic.h, pic: pic.blob, thumb: th.blob};
        const im = cam.querySelector('.hc-shot'), u = URL.createObjectURL(th.blob);im.onload = () => URL.revokeObjectURL(u);im.src = u;im.classList.add('on');camS.shotT = 2.2;
        return roll.put(p);
      }).catch(() => notice('The picture could not be saved on the phone.', 4));
    }
    function renderCam() {
      cam.hidden = !(ui.open && ui.app === 'camera');if (root) root.classList.toggle('hp-camera', !cam.hidden);if (cam.hidden) return;
      cam.querySelector('.hc-top').textContent = `📱 ${camS.selfie ? 'Selfie' : 'Camera'} · ${FILTERS[camS.filter].name} · ${camS.zoom.toFixed(1)}×`;
      cam.querySelector('.hc-filters').innerHTML = FILTERS.map((f, i) => `<span class="${i === camS.filter ? 'on' : ''}">${f.name}</span>`).join('');
      cam.querySelector('.hc-help').textContent = 'R2 / ✕ take a picture · △ selfie · D-pad ←→ filter · D-pad ↑↓ zoom · □ your pictures · ○ back';
    }

    // ---------- the servers ----------
    function loadFeed(more = false) {
      if (!ready() || data.busy) return;data.busy = true;
      const before = more && data.feed.posts.length ? data.feed.posts[data.feed.posts.length - 1].id : 0;
      api('/feed' + (before ? `?before=${before}` : '')).then(r => {
        data.busy = false;if (!r.ok) {say(r.status === 401 ? 'Log in to see Photos.' : 'Photos did not answer – try again.');return;}
        const got = (Array.isArray(r.body.posts) ? r.body.posts : []).map(p => ({id: Number(p.id) || 0, by: {name: String((p.by && p.by.name) ?? ''), tag: String((p.by && p.by.tag) ?? '')}, mine: !!p.mine, text: String(p.text ?? ''), at: Number(p.at) || 0, img: !!p.img, likes: Number(p.likes) || 0, liked: !!p.liked}));
        data.feed = {posts: more ? [...data.feed.posts, ...got] : got, more: !!r.body.more, loaded: true};render();
      }).catch(() => {data.busy = false;say('No connection – try again.');});
    }
    function loadWeek() {
      if (!ready()) return;
      api('/week').then(r => {
        if (!r.ok) {say(r.status === 401 ? 'Log in to see the photo of the week.' : 'The photo of the week did not answer.');return;}
        const b = r.body;data.week = {week: String(b.week || ''), n: Number(b.n) || 0, endsAt: Number(b.endsAt) || 0, myVote: Number(b.myVote) || 0, left: Number(b.left) || 0,
          entries: (Array.isArray(b.entries) ? b.entries : []).map(e => ({id: Number(e.id) || 0, by: {name: String((e.by && e.by.name) ?? ''), tag: String((e.by && e.by.tag) ?? '')}, mine: !!e.mine, text: String(e.text ?? ''), at: Number(e.at) || 0, votes: Number(e.votes) || 0, voted: !!e.voted, reported: !!e.reported || reported.has('w' + e.id)})),
          winner: b.winner ? {week: String(b.winner.week), id: Number(b.winner.id) || 0, by: {name: String((b.winner.by && b.winner.by.name) ?? ''), tag: String((b.winner.by && b.winner.by.tag) ?? '')}, mine: !!b.winner.mine, text: String(b.winner.text ?? ''), votes: Number(b.winner.votes) || 0} : null};
        if (Number(b.prize) > 0) claim();
        render();
      }).catch(() => say('No connection – try again.'));
    }
    // A won week's prize: once (the server marks it), the money and the badge in this game.
    function claim() {
      if (!ready()) return;
      jsonPost('/week/claim').then(r => {for (const w of (r.ok && Array.isArray(r.body.wins) ? r.body.wins : [])) H.prize(Number(w.kr) || 0, String(w.week || ''), Number(w.votes) || 0);}).catch(() => {});
    }
    function loadAlbum(more = false) {
      if (!ready()) return;const a = data.album, before = more && a && a.pictures.length ? a.pictures[a.pictures.length - 1].id : 0;
      api('/album' + (before ? `?before=${before}` : '')).then(r => {
        if (r.status === 401) {say('Log in to see the album.');return;}
        const b = r.body, got = (Array.isArray(b.pictures) ? b.pictures : []).map(p => ({id: Number(p.id) || 0, by: {name: String((p.by && p.by.name) ?? ''), tag: String((p.by && p.by.tag) ?? '')}, mine: !!p.mine, text: String(p.text ?? ''), at: Number(p.at) || 0, w: Number(p.w) || 4, h: Number(p.h) || 3, hidden: !!p.hidden, reported: !!p.reported || reported.has('a' + p.id)}));
        data.album = {lobby: b.lobby || null, why: b.ok === false ? String(b.why || '') : '', count: Number(b.count) || 0, left: Number(b.left) || 0, more: !!b.more, pictures: more && a ? [...a.pictures, ...got] : got};render();
      }).catch(() => say('No connection – try again.'));
    }

    // ---------- screens: each is {title, note (HTML above the rows), rows: [{key, html, actions: [{op, label, html, off, danger, on}]}], help} ----------
    const who = b => `<b data-raw>${esc(b.name)}</b><small data-raw>#${esc(b.tag)}</small>`;
    const when = at => {const a = ago(Date.now() - at);return a || new Date(at).toLocaleDateString();};
    const caption = t => t ? `<p data-raw>${esc(t)}</p>` : '';
    function screenOf() {
      const lob = H.lobby(), online = account.available;
      switch (ui.app) {
        case 'messages': {
          if (ui.view) {
            const t = ui.view;let msgs = '';
            if (t === 'lobby') msgs = data.chat.length ? data.chat.map(m => `<div class="${m.mine ? 'me' : ''}" data-raw>${m.mine ? '' : `<small>${esc(m.name)}</small>`}${esc(m.text)}</div>`).join('') : '<p class="hp-note">Nothing said in this lobby yet.</p>';
            else {const th = data.dms[t];msgs = !th ? '<p class="hp-note">Loading…</p>' : th.list.length ? th.list.map(m => `<div class="${m.from === t ? '' : 'me'}" data-raw>${esc(m.text)}<small>${when(m.at)}</small></div>`).join('') : '<p class="hp-note">No messages yet. Say hello!</p>';}
            const f = t !== 'lobby' && friendBy(t);
            return {title: t === 'lobby' ? `🌐 Lobby chat${lob.code ? ' · ' + lob.code : ''}` : `💬 ${esc(f ? f.name : 'Friend')}`, back: true, note: `<div class="hp-chat">${msgs}</div>${t === 'lobby' ? `<p class="hp-note">${lob.online ? 'Everyone in your lobby reads this (the chat at the bottom left, too).' : 'You are offline: only you see what you write.'}</p>` : ''}`,
              rows: [{key: 'say', compose: true, actions: [{op: 'write', label: '✎ Write'}, {op: 'send', label: 'Send'}]}], bottom: true};
          }
          const fs = friends && friends.state, list = threads(fs, data.unread, lob.code), rows = list.map(x => ({key: 't:' + x.id, html: `${x.lobby ? '🌐' : x.online ? '<span class="hp-dot"></span>' : '⚪'} <b data-raw>${esc(x.name)}</b>${x.tag ? `<small data-raw> #${esc(x.tag)}</small>` : ''}${x.unread ? `<span class="hp-count">${x.unread}</span>` : ''}${x.lobby && data.chat.length ? `<p class="hp-note" data-raw>${esc(data.chat[data.chat.length - 1].name)}: ${esc(data.chat[data.chat.length - 1].text)}</p>` : ''}`, actions: [{op: 'open', label: 'Open'}]}));
          const note = !online ? 'Messages to friends work in the online game with an account. The lobby chat works for everyone.' : !account.user ? 'Log in (pause menu → Account) to send messages to your friends. The lobby chat works for everyone.' : !(fs && fs.friends && fs.friends.length) ? 'Add friends (pause menu → Friends, L1 / N) to send them messages.' : '';
          return {title: '💬 Messages', note: note ? `<p class="hp-note">${note}</p>` : '', rows};
        }
        case 'roll': {
          const pick = ui.view === 'pick', R = data.roll, cams = (H.cameraPhotos() || []).slice(-6).reverse(), rows = [];
          if (!R) return {title: '🖼️ Pictures', note: '<p class="hp-note">Loading…</p>', rows: []};
          for (let i = 0; i < R.length; i += 3) rows.push({key: 'r' + i, actions: R.slice(i, i + 3).map(p => ({op: 'pick', arg: p.id, thumb: p.thumb}))});
          rows.push({key: 'more', actions: [{op: 'file', label: '📁 A picture from this device'}, {op: 'camera', label: '📷 Take a picture'}]});
          if (cams.length) {rows.push({key: 'camhead', html: '<b>Camera album</b> <small>(the △ camera)</small>', actions: []});for (let i = 0; i < cams.length; i += 3) rows.push({key: 'c' + i, actions: cams.slice(i, i + 3).map(p => ({op: 'pickCam', arg: p.id, thumb: p.data || p.src}))});}
          return {title: pick ? '🖼️ Choose a picture' : '🖼️ Pictures', back: pick, note: `<p class="hp-note">${R.length ? `The last ${KEEP} pictures you take with the phone stay on it (on this device). ✕ on one to share it.` : 'No pictures yet: open the Camera and press R2.'}</p>`, rows: rows.filter(r => r.actions.length || r.html)};
        }
        case 'share': {
          const s = share, rules = shareRules({user: ready(), online, lobby: lob.code, picture: !!(s && s.src)});
          const rows = [{key: 'text', compose: true, html: s && s.url ? `<img class="pic" src="${s.url}" alt="">` : '<p class="hp-note">No picture: a text post.</p>', actions: [{op: 'write', label: '✎ Caption'}, {op: 'change', label: '🖼️ Another picture'}]},
            {key: 'send', html: '<b>Share it</b>', actions: [
              {op: 'post', label: '🌄 Post to Photos', off: !rules.feed.ok},
              {op: 'postWeek', label: '🏆 Post + enter the photo of the week', off: !rules.week.ok},
              {op: 'album', label: '👥 Add to the lobby album', off: !rules.album.ok}]}];
          if (s && s.src && s.src.kind === 'roll') rows.push({key: 'del', actions: [{op: 'delPic', label: 'Delete from the phone', danger: true}]});
          const why = rules.feed.why || [rules.week.why, rules.album.why].filter(Boolean)[0] || '';
          return {title: '📤 Share', back: true, note: '', after: `<p class="hp-note">Who sees it: <b>Photos</b> = you and your friends · <b>photo of the week</b> = every player with an account (and your friends in Photos) · <b>album</b> = everyone in lobby ${esc(lob.code || '–')}, for 30 days.${why ? `<br><b>${esc(why)}</b>` : ''}</p>`, rows};
        }
        case 'photos': {
          if (!ready()) return {title: '🌄 Photos', note: `<p class="hp-note">${!online ? 'Photos (the feed) works in the online game with an account. This copy of the game is offline.' : 'Log in (pause menu → Account) to see what your friends post, and to post your own pictures. You can still take pictures with the Camera.'}</p>`, rows: []};
          const rows = [], w = data.week && data.week.winner, inVote = new Set(((data.week && data.week.entries) || []).map(e => e.id));
          if (w) rows.push({key: 'win', cls: 'hp-win', html: `<header>🏆 <b>Photo of the week ${esc(w.week.replace(/^\d+-W0?/, ''))}</b><small>${w.votes} vote${w.votes === 1 ? '' : 's'}</small></header><img class="pic" src="/api/feed/img/${w.id}" alt="photo of the week"><header>${who(w.by)}</header>${caption(w.text)}`, actions: [{op: 'week', label: 'Vote for this week\'s'}]});
          rows.push({key: 'new', html: '<b>New post</b> <small>for you and your friends</small>', actions: [{op: 'newPic', label: '🖼️ A picture'}, {op: 'camera', label: '📷 Camera'}, {op: 'newText', label: '✎ Text only'}]});
          for (const p of data.feed.posts) rows.push({key: 'p' + p.id, item: p, html: `<header>${who(p.by)}<small>${when(p.at)}</small></header>${caption(p.text)}${p.img ? `<img class="pic" src="/api/feed/img/${p.id}" alt="" loading="lazy">` : ''}`,
            actions: [{op: 'like', label: `${p.liked ? '♥' : '♡'} ${p.likes || ''}`.trim()}, ...(p.mine && inVote.has(p.id) ? [{op: 'week', label: '🏆 In the vote'}] : p.mine && p.img && Date.now() - p.at < 7 * 864e5 ? [{op: 'enter', label: '🏆 Enter'}] : []), ...(p.mine ? [{op: 'del', label: ui.confirm === p.id ? 'Delete – sure?' : 'Delete', danger: true}] : [])]});
          if (data.feed.more) rows.push({key: 'older', actions: [{op: 'older', label: 'Older posts'}]});
          return {title: '🌄 Photos', note: data.feed.loaded && !data.feed.posts.length ? '<p class="hp-note">Nothing here yet. Post the first picture – and add friends (pause menu → Friends) to see theirs.</p>' : '', rows};
        }
        case 'album': {
          if (!ready()) return {title: '👥 Album', note: `<p class="hp-note">${!online ? 'The lobby album works in the online game with an account.' : 'Log in (pause menu → Account) to see and add to the album of your lobby.'}</p>`, rows: []};
          const a = data.album;if (!a) return {title: '👥 Album', note: '<p class="hp-note">Loading…</p>', rows: []};
          if (!a.lobby) return {title: '👥 Album', note: `<p class="hp-note">${esc(a.why || 'Play in an online lobby to use its album.')} Every lobby has one album: everyone in it can add pictures and see them.</p>`, rows: []};
          const rows = [{key: 'add', html: `<b>Lobby ${esc(a.lobby)}</b> <small>${a.count} picture${a.count === 1 ? '' : 's'}</small>`, actions: [{op: 'newPic', label: '➕ Add a picture'}, {op: 'camera', label: '📷 Camera'}]}];
          for (const p of a.pictures) rows.push({key: 'a' + p.id, item: p, html: `<header>${who(p.by)}<small>${when(p.at)}${p.hidden ? ' · hidden after reports' : ''}</small></header><img class="pic" src="/api/album/img/${p.id}" alt="" loading="lazy" style="aspect-ratio:${p.w}/${p.h}">${caption(p.text)}`,
            actions: p.mine ? [{op: 'delAlbum', label: ui.confirm === 'a' + p.id ? 'Delete – sure?' : 'Delete', danger: true}] : [reportAction(p, 'r' + p.id, ui.confirm)]});
          if (a.more) rows.push({key: 'older', actions: [{op: 'olderAlbum', label: 'Older pictures'}]});
          return {title: '👥 Album', note: '<p class="hp-note">Everyone logged in who plays in this lobby sees these pictures and can add theirs (kept 30 days). Pictures reported by 3 players are hidden.</p>', rows};
        }
        case 'week': {
          if (!ready()) return {title: '🏆 Photo of the week', note: `<p class="hp-note">${!online ? 'The vote works in the online game with an account.' : 'Log in (pause menu → Account) to enter a picture and to vote.'}</p>`, rows: []};
          const W = data.week;if (!W) return {title: '🏆 Photo of the week', note: '<p class="hp-note">Loading…</p>', rows: []};
          const rows = [];
          if (W.winner) rows.push({key: 'win', cls: 'hp-win', html: `<header>🥇 <b>Last week's winner</b><small>${W.winner.votes} vote${W.winner.votes === 1 ? '' : 's'}</small></header><img class="pic" src="/api/feed/img/${W.winner.id}" alt=""><header>${who(W.winner.by)}</header>${caption(W.winner.text)}`, actions: []});
          rows.push({key: 'enter', html: `<b>Week ${W.n}</b> <small>voting ends in ${timeLeft(W.endsAt - Date.now())} · ${W.myVote ? 'you have voted ✓' : 'you have not voted yet'}</small>`, actions: [{op: 'newPic', label: `🏆 Enter a picture (${W.left} left)`, off: !W.left}]});
          for (const e of W.entries) rows.push({key: 'e' + e.id, item: e, cls: e.voted ? 'hp-win' : '', html: `<header>${who(e.by)}<small>${when(e.at)} · ${e.votes} vote${e.votes === 1 ? '' : 's'}</small></header><img class="pic" src="/api/feed/img/${e.id}" alt="" loading="lazy">${caption(e.text)}`,
            actions: e.mine ? [{op: 'none', label: 'Your picture', off: true}] : [{op: 'vote', label: e.voted ? '✓ Your vote' : 'Vote', on: e.voted}, reportAction(e, 'w' + e.id, ui.confirm)]});
          return {title: '🏆 Photo of the week', note: `<p class="hp-note">${W.entries.length ? 'One vote a week (you can move it until the week ends; not your own picture).' : 'No pictures in this week\'s vote yet: be the first!'} The winner shows at the top of Photos all next week and gets a badge and ${500} kr. Every player with an account sees the pictures in the vote.</p>`, rows};
        }
      }
      return null;
    }
    function friendBy(id) {const fs = friends && friends.state;return fs && fs.friends ? fs.friends.find(f => f.id === id) : null;}

    // ---------- drawing ----------
    function render() {
      renderCam();
      el.hidden = !ui.open || ui.app === 'camera';if (el.hidden) return;
      const d = new Date();$('.hp-clock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      el.classList.toggle('home', ui.app === 'home');
      if (ui.app === 'home') {
        head.innerHTML = '';const badges = {messages: Object.values(data.unread).reduce((a, b) => a + b, 0), photos: data.fresh};
        const camWhy = H.canCamera();
        const h = `<div class="hp-grid">${APPS.map((a, i) => `<div class="hp-app${i === ui.home ? ' sel' : ''}${a.id === 'camera' && camWhy ? ' off' : ''}" data-app="${i}"><b style="background:linear-gradient(160deg,${a.bg})">${a.icon}</b>${esc(a.label)}${badges[a.id] ? `<em>${badges[a.id]}</em>` : ''}</div>`).join('')}</div>`;
        if (ui.sig !== h) {screen.innerHTML = h;ui.sig = h;}
        help.textContent = `${ui.msg ? ui.msg + ' · ' : ''}D-pad / left stick move · ✕ open · ○ put away`;
        return;
      }
      const S = screenOf();if (!S) return;
      head.innerHTML = `${S.back || ui.app !== 'home' ? '<span>‹</span>' : ''}<span>${S.title}</span>`;
      ui.sel = Math.max(0, Math.min(S.rows.length - 1, ui.sel));const cur = S.rows[ui.sel];if (cur) ui.act = Math.max(0, Math.min(cur.actions.length - 1, ui.act));
      const acts = (r, i) => r.actions.map((a, k) => `<button type="button" data-k="${k}" class="${a.thumb ? 'th ' : ''}${i === ui.sel && k === ui.act ? 'on' : a.on ? 'on' : ''}${a.off ? ' off' : ''}${a.danger ? ' danger' : ''}">${a.thumb ? `<img src="${esc(a.thumb)}" alt="">` : esc(a.label)}</button>`).join('');
      let h = S.note || '';
      S.rows.forEach((r, i) => {
        h += `<div class="hp-row${i === ui.sel ? ' sel' : ''}${r.cls ? ' ' + r.cls : ''}" data-row="${i}">${r.html || ''}`;
        if (r.compose) h += `<input class="hp-text" maxlength="${ui.app === 'messages' ? 200 : TEXT}" placeholder="${ui.app === 'messages' ? 'Write a message…' : 'Write a caption…'}" value="${esc(composeText())}">${ui.osk ? oskHtml() : ''}`;
        h += `${r.actions.length ? `<div class="hp-acts">${acts(r, i)}</div>` : ''}</div>`;
      });
      h += `${S.after || ''}<p class="hp-msg" role="status">${esc(ui.msg)}</p>`;
      if (ui.sig !== h) {
        const field = screen.querySelector('.hp-text'), focused = field && document.activeElement === field;
        screen.innerHTML = h;ui.sig = h;
        if (focused) {const f = screen.querySelector('.hp-text');if (f) {f.focus();f.setSelectionRange(f.value.length, f.value.length);}}
        if (S.bottom) screen.scrollTop = screen.scrollHeight;
      }
      if (ui.scroll) {ui.scroll = false;const s = screen.querySelector('.hp-row.sel');if (s && s.scrollIntoView) s.scrollIntoView({block: 'nearest'});}
      help.textContent = ui.osk ? 'D-pad move · ✕ type · □ delete · △ done' : `↑↓ choose · ←→ button · ✕ do it · ○ back`;
    }
    const oskHtml = () => !keyboard ? '' : `<div class="hp-osk">${keyboard.OSK.map((row, r) => row.map((k, c) => (c > 0 && row[c - 1] === k) ? '' :
      `<span class="${row[c + 1] === k ? 'wide' : ''}${ui.osk.r === r && (ui.osk.c === c || row[ui.osk.c] === k) ? ' sel' : ''}">${{space: '␣', del: '⌫', ok: '✓'}[k] || k}</span>`).join('')).join('')}</div>`;
    function composeText() {return ui.app === 'messages' ? (data.draft || '') : (share ? share.text : '');}
    function setCompose(t) {if (ui.app === 'messages') data.draft = t;else if (share) share.text = t;}

    // ---------- doing things ----------
    function go(app, view = null) {
      if (ui.app === 'camera' && app !== 'camera') H.unlock();
      ui.app = app;ui.view = view;ui.sel = 0;ui.act = 0;ui.osk = null;ui.msg = '';ui.confirm = null;ui.sig = '';screen.scrollTop = 0;
      if (app === 'map') {H.openMap();close();return;}
      if (app === 'jobs' || app === 'taxi' || app === 'rides' || app === 'licences' || app === 'fish' || app === 'furniture' || app === 'caches' || app === 'story' || app === 'music') {const back = () => show('home', APPS.findIndex(a => a.id === app));hide();H.app(app, back);return;}
      if (app === 'camera') {const why = H.canCamera();if (why) {ui.app = 'home';say(why);return;}camS.held = true;H.lock();}
      if (app === 'photos') {data.fresh = 0;loadFeed();loadWeek();}
      if (app === 'week') loadWeek();
      if (app === 'album') {data.album = null;loadAlbum();}
      if (app === 'roll') {letGo();loadRoll();}
      if (app === 'messages' && view && view !== 'lobby' && friends) {friends.send({t: 'dms', id: view});}
      sound('click');render();
    }
    // Back: a view inside an app goes to the app; an app goes home; home puts the phone away.
    function back() {
      if (ui.osk) {ui.osk = null;render();return;}
      if (ui.app === 'share') {const b = share && share.back;share = null;go(b || 'photos');return;}
      if (ui.app === 'roll' && ui.view === 'pick') {go(share && share.back ? share.back : 'photos');return;}
      if (ui.view) {const v = ui.view;go(ui.app);if (ui.app === 'messages') ui.sel = Math.max(0, threads(friends && friends.state, data.unread, H.lobby().code).findIndex(t => t.id === v));render();return;}
      if (ui.app !== 'home') {const i = APPS.findIndex(a => a.id === ui.app);go('home');if (i >= 0) ui.home = i;render();return;}
      close();
    }
    function startShare(src, backTo) {
      share = {src, url: null, text: share ? share.text : '', back: backTo || (share && share.back) || 'photos'};
      if (src && src.kind === 'roll') roll.get(src.id).then(p => {if (share && share.src === src && p) {share.url = url(p.pic);render();}});
      else if (src && src.kind === 'cam') share.url = src.data;
      else if (src && src.kind === 'file') share.url = url(src.blob);
      ui.app = 'share';ui.view = null;ui.sel = src ? 1 : 0;ui.act = 0;ui.msg = '';ui.sig = '';render();
    }
    function choosePicture(backTo) {share = {src: null, url: null, text: share ? share.text : '', back: backTo};letGo();ui.app = 'roll';ui.view = 'pick';ui.sel = 0;ui.act = 0;ui.msg = '';ui.sig = '';loadRoll();render();}
    const fileEl = document.createElement('input');fileEl.type = 'file';fileEl.accept = 'image/*';fileEl.hidden = true;el.append(fileEl);
    fileEl.addEventListener('change', () => {const f = fileEl.files && fileEl.files[0];fileEl.value = '';if (!f) return;if (!/^image\//.test(f.type)) {say('That is not a picture.');return;}startShare({kind: 'file', blob: f}, share && share.back);});
    async function send(kind) {
      if (data.busy) return;const text = (share && share.text || '').trim();
      if (kind !== 'album' && !text && !(share && share.src)) {say('Write a caption, or choose a picture.');return;}
      data.busy = true;say(kind === 'album' ? 'Adding…' : 'Posting…');
      try {
        const pic = share && share.src ? await sharedJpeg() : null;
        let r;
        if (kind === 'album') {
          r = await api('/album', {method: 'POST', headers: {'Content-Type': 'image/jpeg', 'X-Text': encodeURIComponent(text.slice(0, TEXT))}, body: pic});
        } else {
          const img = pic ? await dataUrl(pic) : null;if (img && img.length > POST_CHARS) throw new Error('size');
          r = await jsonPost('/feed', {text, img, week: kind === 'week'});
        }
        data.busy = false;
        if (!r.ok || r.body.ok === false) {say(r.body.why || (r.status === 401 ? 'Log in first.' : r.status === 413 ? 'The picture is too large.' : 'It could not be sent – try again.'));return;}
        sound('post');
        const wk = r.body.week, dest = kind === 'album' ? 'album' : kind === 'week' && wk && wk.ok ? 'week' : 'photos';
        share = null;go(dest);
        say(kind === 'album' ? 'Added to the lobby album.' : kind === 'week' ? (wk && wk.ok ? 'Posted, and in this week\'s vote.' : `Posted to Photos, but not entered: ${wk && wk.why || 'try again'}`) : 'Posted. Your friends can see it now.');
      } catch (e) {data.busy = false;say(e && e.message === 'gone' ? 'That picture is gone.' : 'That picture could not be used.');}
    }
    function perform(row, a) {
      if (!a || a.off) {if (a && a.off && ui.app === 'share') {const r = shareRules({user: ready(), online: account.available, lobby: H.lobby().code, picture: !!(share && share.src)});say((r[{post: 'feed', postWeek: 'week', album: 'album'}[a.op]] || {}).why || '');}return;}
      const op = a.op, it = row.item;if (!/^(del|delAlbum|report|reportWeek|delPic)$/.test(op)) ui.confirm = null;
      const sure = key => {if (ui.confirm !== key) {ui.confirm = key;render();return false;}ui.confirm = null;return true;};
      switch (op) {
        case 'open': go('messages', row.key.slice(2));break;
        case 'write': if (keyboard && H.padNow()) {ui.osk = ui.osk ? null : {r: 0, c: 0};render();} else {const f = screen.querySelector('.hp-text');if (f) f.focus();}break;
        case 'send': sendMessage();break;
        case 'pick': startShare({kind: 'roll', id: a.arg});break;
        case 'pickCam': {const p = (H.cameraPhotos() || []).find(q => q.id === a.arg);if (p) startShare({kind: 'cam', data: p.data || p.src});break;}
        case 'file': fileEl.click();break;
        case 'camera': go('camera');break;
        case 'change': choosePicture(share ? share.back : 'photos');break;
        case 'post': send('feed');break;
        case 'postWeek': send('week');break;
        case 'album': send('album');break;
        case 'delPic': if (sure('pic')) {const id = share.src.id;roll.remove(id).then(() => {share = null;go('roll');say('Deleted from the phone.');});}else say('Delete this picture from the phone? Press it once more.');break;
        case 'newPic': choosePicture(ui.app);break;
        case 'newText': startShare(null, 'photos');break;
        case 'week': go('week');break;
        case 'older': loadFeed(true);break;
        case 'olderAlbum': loadAlbum(true);break;
        case 'like': {const on = !it.liked;it.liked = on;it.likes = Math.max(0, it.likes + (on ? 1 : -1));render();jsonPost(`/feed/${it.id}/like`, {on}).then(r => {if (r.ok && r.body.ok) {it.likes = r.body.likes;it.liked = r.body.liked;render();}}).catch(() => {});break;}
        case 'enter': jsonPost('/week/enter', {id: it.id}).then(r => {say(r.body.ok ? 'Entered in this week\'s vote.' : r.body.why || 'It could not be entered.');if (r.body.ok) loadWeek();}).catch(() => say('No connection – try again.'));break;
        case 'del': if (sure(it.id)) api(`/feed/${it.id}`, {method: 'DELETE'}).then(r => {if (r.ok) {data.feed.posts = data.feed.posts.filter(q => q !== it);say('Deleted.');} else say(r.body.why || 'Could not delete it.');});else say('Delete this post? Press Delete once more.');break;
        case 'delAlbum': if (sure('a' + it.id)) api(`/album/${it.id}`, {method: 'DELETE'}).then(r => {if (r.ok && r.body.ok !== false) {const d = dropPicture(data.album, it, ui.sel);data.album = d.album;ui.sel = d.sel;ui.act = 0;ui.confirm = null;ui.scroll = true;say('Deleted.');} else say(r.body.why || 'Could not delete it.');});else say('Delete your picture from the album? Press once more.');break;
        case 'report': if (sure('r' + it.id)) jsonPost(`/album/${it.id}/report`, {why: 'phone'}).then(r => {if (r.body.ok) {it.reported = true;reported.add('a' + it.id);}say(r.body.ok ? (r.body.hidden ? 'Reported. The picture is hidden now.' : 'Reported. Thank you.') : r.body.why || 'It could not be reported.');if (r.body.hidden) loadAlbum();});else say('Report this picture as not OK? Press once more.');break;
        case 'reportWeek': if (sure('w' + it.id)) jsonPost('/week/report', {id: it.id, why: 'phone'}).then(r => {if (r.body.ok) {it.reported = true;reported.add('w' + it.id);}say(r.body.ok ? (r.body.hidden ? 'Reported. The picture is hidden now.' : 'Reported. Thank you.') : r.body.why || 'It could not be reported.');if (r.body.hidden) loadWeek();});else say('Report this picture as not OK? Press once more.');break;
        case 'vote': if (it.voted) {say('That is your vote. Vote for another picture to move it.');break;}jsonPost('/week/vote', {id: it.id}).then(r => {say(r.body.ok ? `You voted for ${it.by.name}'s picture.` : r.body.why || 'The vote did not count.');if (r.body.ok) {sound('post');loadWeek();}}).catch(() => say('No connection – try again.'));break;
      }
      render();
    }
    function sendMessage() {
      const f = screen.querySelector('.hp-text'), text = String((f ? f.value : data.draft) || '').trim();if (!text) {say('Write something first.');return;}
      const t = ui.view;
      if (t === 'lobby') {if (!H.sendChat(text) && !H.lobby().online) say('You are offline – only you can see that.');}
      else if (!friends || !friends.send({t: 'dm', id: t, text})) {say('No connection to the friends server – try again.');return;}
      data.draft = '';ui.osk = null;ui.sig = '';render();
    }
    function oskKey(action) {
      if (!ui.osk || !keyboard) return;
      if (action === 'press' && keyboard.OSK[ui.osk.r][ui.osk.c] === 'ok') {ui.osk = null;if (ui.app === 'messages') sendMessage();render();return;}
      const max = ui.app === 'messages' ? 200 : TEXT, k = keyboard.osk({...ui.osk, text: composeText()}, action, max, true);setCompose(k.text);ui.osk = {r: k.r, c: k.c};render();
    }
    screen.addEventListener('click', e => {
      const app = e.target.closest('[data-app]');if (app) {ui.home = +app.dataset.app;go(APPS[ui.home].id);return;}
      const b = e.target.closest('button[data-k]'), row = e.target.closest('[data-row]');if (!row) return;
      const S = screenOf();if (!S) return;ui.sel = +row.dataset.row;
      if (b) {ui.act = +b.dataset.k;const r = S.rows[ui.sel];perform(r, r.actions[ui.act]);} else render();
    });
    head.addEventListener('click', () => back());
    screen.addEventListener('input', e => {if (e.target.classList.contains('hp-text')) setCompose(e.target.value);});
    screen.addEventListener('keydown', e => {
      if (!e.target.classList.contains('hp-text')) return;e.stopPropagation();
      if (e.code === 'Enter') {e.preventDefault();e.target.blur();if (ui.app === 'messages') sendMessage();}
      else if (e.code === 'Escape') e.target.blur();
    });

    // ---------- input (from game-main's frame loop) ----------
    function input(inp, dt) {
      const p = inp.pressed;
      ui.t = (ui.t || 0) + dt;if (ui.t > 1) {ui.t = 0;if (ui.app !== 'camera') render();}// the clock, friends coming online (drawn only when it changed)
      if (ui.app === 'camera') {
        // The sticks walk and look (aim); the buttons belong to the camera.
        const r2 = inp.r2 > .6;let out = null;
        if ((r2 || p.has('cross')) && !camS.held) {camS.held = true;out = 'shoot';}
        if (!r2 && !p.has('cross') && !inp.held.cross) camS.held = false;
        if (p.has('triangle')) {camS.selfie = !camS.selfie;camS.zoom = 1;sound('click');}
        if (p.has('left')) camS.filter = (camS.filter + FILTERS.length - 1) % FILTERS.length;
        if (p.has('right')) camS.filter = (camS.filter + 1) % FILTERS.length;
        const z = (inp.held.up || inp.held.zoomIn ? 1 : 0) - (inp.held.down || inp.held.zoomOut ? 1 : 0);
        if (z || inp.mouse.wheel) camS.zoom = Math.max(ZOOM[0], Math.min(camS.selfie ? 2 : ZOOM[1], camS.zoom * Math.exp(z * dt * 1.1 - inp.mouse.wheel * .0022)));
        camS.shotT -= dt;if (camS.shotT < 0) cam.querySelector('.hc-shot').classList.remove('on');
        if (p.has('square') || p.has('gallery')) {camS.selfie = false;go('roll');}
        else if (p.has('circle')) {camS.selfie = false;back();}
        else if (p.has('phone')) {camS.selfie = false;close();}
        renderCam();
        inp.r2 = inp.l2 = 0;inp.mouse.wheel = 0;for (const b of ['cross', 'circle', 'square', 'triangle', 'up', 'down', 'left', 'right', 'phone', 'gallery', 'r1', 'l1', 'r3', 'l3', 'touchpad', 'share', 'mouseLeft', 'feed', 'reload', 'prone', 'view']) p.delete(b);
        inp.held.l1 = inp.held.r1 = inp.held.cross = false;
        return out;
      }
      const x = inp.move.x, y = inp.move.y;
      const dir = (name, axis, neg, latch) => p.has(name) || ((neg ? axis < -.5 : axis > .5) && !ui[latch]);
      const up = dir('up', y, true, 'stickY'), down = dir('down', y, false, 'stickY'), left = dir('left', x, true, 'stickX'), right = dir('right', x, false, 'stickX');
      ui.stickY = Math.abs(y) > .5;ui.stickX = Math.abs(x) > .5;
      const typing = document.activeElement && el.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
      if (p.has('phone') && !typing) close();
      else if (ui.osk) {
        if (up) oskKey('up');if (down) oskKey('down');if (left) oskKey('left');if (right) oskKey('right');
        if (p.has('cross')) oskKey('press');if (p.has('square') || p.has('delete')) oskKey('delete');
        if (p.has('triangle') || p.has('circle')) {ui.osk = null;render();}
      } else if (ui.app === 'home') {
        const n = APPS.length;let s = ui.home;
        if (up) s = gridMove(s, 'up', n);if (down) s = gridMove(s, 'down', n);if (left) s = gridMove(s, 'left', n);if (right) s = gridMove(s, 'right', n);
        if (s !== ui.home) {ui.home = s;ui.msg = '';sound('move');render();}
        if (p.has('cross')) go(APPS[ui.home].id);else if (p.has('circle')) {sound('back');close();}
      } else if (!typing) {
        const S = screenOf(), R = S ? S.rows : [];let moved = false;
        if (up && ui.sel > 0) {ui.sel--;ui.act = 0;moved = true;}
        if (down && ui.sel < R.length - 1) {ui.sel++;ui.act = 0;moved = true;}
        if (left && ui.act > 0) {ui.act--;moved = true;}
        if (right && R[ui.sel] && ui.act < R[ui.sel].actions.length - 1) {ui.act++;moved = true;}
        if (moved) {ui.confirm = null;ui.scroll = true;sound('move');render();}
        if (p.has('cross')) {const r = R[ui.sel];if (r) perform(r, r.actions[ui.act]);}
        else if (p.has('circle')) {sound('back');back();}
        // The right stick scrolls a long screen.
        if (Math.abs(inp.look.y) > .2) screen.scrollTop += inp.look.y * 900 * dt;
      }
      inp.move.x = inp.move.y = 0;inp.look.x = inp.look.y = 0;inp.r2 = 0;inp.l2 = 0;
      for (const b of ['cross', 'circle', 'square', 'triangle', 'up', 'down', 'left', 'right', 'phone', 'gallery', 'r1', 'l1', 'r3', 'l3', 'touchpad', 'mouseLeft', 'feed', 'reload', 'prone', 'view', 'delete']) p.delete(b);
      inp.held.l1 = inp.held.r1 = inp.held.cross = false;
      return null;
    }

    // ---------- open and close ----------
    function show(app = 'home', homeSel) {
      const was = ui.open;ui.open = true;if (!was) {ui.home = 0;H.unlock();}
      if (typeof homeSel === 'number') ui.home = homeSel;
      if (app === 'home') {ui.app = 'home';ui.view = null;ui.msg = '';ui.osk = null;ui.sig = '';if (!was) sound('click');render();return;}
      go(app);
    }
    // The job lists take over the screen (game-jobs.js `phone`): this one hides but stays "away".
    function hide() {ui.open = false;el.hidden = true;cam.hidden = true;if (root) root.classList.remove('hp-camera');screen.innerHTML = '';ui.sig = '';letGo();}
    function close() {
      const wasCam = ui.app === 'camera';hide();camS.selfie = false;camS.zoom = 1;share = null;ui.osk = null;ui.app = 'home';data.feed = {posts: [], more: false, loaded: false};data.album = null;data.dms = {};
      if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
      if (!wasCam) H.lock();
    }

    // ---------- news from the game and the servers ----------
    // A lobby chat line (game-main's chatLine).
    function chat(m, mine, old) {
      data.chat.push({name: String(m.name || ''), text: String(m.text || ''), mine: !!mine, at: Date.now()});if (data.chat.length > 40) data.chat.shift();
      if (ui.open && ui.app === 'messages') {ui.sig = '';render();}
    }
    // The friends WebSocket: messages ('dm', 'dms', 'dmu', the 'dm' answers).
    function friendMsg(m) {
      if (m.t === 'dmu') {data.unread = m.unread && typeof m.unread === 'object' ? m.unread : {};if (ui.open) render();return;}
      if (m.t === 'dms') {const w = m.with || (ui.app === 'messages' && ui.view);if (w) data.dms[w] = {list: Array.isArray(m.list) ? m.list : [], more: !!m.more};if (m.ok === false && m.why && ui.open) ui.msg = m.why;if (ui.open) {ui.sig = '';render();}return;}
      if (m.t === 'answer' && m.op === 'dm') {if (!m.ok && m.why) {if (ui.open) say(m.why);else notice(m.why, 4);}return;}
      if (m.t === 'dm' && m.msg) {
        const other = friendBy(m.msg.from) ? m.msg.from : m.msg.to;// you are not your own friend
        const th = data.dms[other];if (th) th.list.push(m.msg);
        const reading = ui.open && ui.app === 'messages' && ui.view === other;
        if (reading && m.msg.from === other && friends) friends.send({t: 'dms', id: other});// marks it read
        if (!reading && m.msg.from === other) {notice(`💬 ${m.from ? m.from.name : 'A friend'}: ${String(m.msg.text).slice(0, 80)} · phone (D-pad → / P) → Messages`, 5);sound('message');}
        if (ui.open) {ui.sig = '';render();}
      }
    }
    // A friend posted (the friends server says so).
    function news() {data.fresh++;if (ui.open && ui.app === 'photos') loadFeed();else if (ui.open) render();}
    function userChanged() {data.feed = {posts: [], more: false, loaded: false};data.week = null;data.album = null;data.dms = {};data.unread = {};data.fresh = 0;share = null;if (ui.open) render();if (ready()) setTimeout(() => {if (ready()) api('/week').then(r => {if (r.ok && Number(r.body.prize) > 0) claim();}).catch(() => {});}, 4000);}

    return {
      show, close, input, shoot, chat, friendMsg, news, userChanged, render,
      get isOpen() {return ui.open;}, get app() {return ui.app;}, get view() {return ui.view;},
      get camOn() {return ui.open && ui.app === 'camera';}, get selfie() {return ui.open && ui.app === 'camera' && camS.selfie;}, get zoom() {return camS.zoom;}, set zoom(v) {camS.zoom = Math.max(ZOOM[0], Math.min(camS.selfie ? 2 : ZOOM[1], Number(v) || 1));renderCam();},
      get liveFilter() {return ui.open && ui.app === 'camera' ? FILTERS[camS.filter].css : '';},
      set filter(i) {camS.filter = ((i % FILTERS.length) + FILTERS.length) % FILTERS.length;renderCam();}, set selfieOn(v) {camS.selfie = !!v;renderCam();},
      stats: () => ({urls: data.urls.length, roll: data.roll ? data.roll.length : 0, html: screen.innerHTML.length, open: ui.open}),
      debug: {ui, data, roll, share: () => share, startShare, choosePicture, send, go}
    };
  }
  return {APPS, FILTERS, KEEP, gridMove, ago, fit, tries, keepNewest, shareRules, dropPicture, reportAction, timeLeft, threads, selfieCam, SELFIE, create};
});

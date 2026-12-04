/* Face pictures (issue #246): "Allow players to upload an image (intended to be their own face) which will be their player's face."
 *
 * A logged-in player chooses a picture (a file, or the camera on a phone), moves and zooms it inside a face-shaped frame,
 * sees it on their figure at once and saves it. The game makes it small first (OUT × OUT pixels, a JPEG of a few kB; the
 * original file is never sent). The server (cloud/src/face-rules.js, in the Friends object beside the feed's pictures)
 * keeps it with the account and gives it a random key; the player state carries `st.fc = "key.version"`, and other games
 * fetch /api/face/img/<key>?v=<version> once and keep one small texture per player (disposed when the player leaves).
 * On the figure (game-avatars.js `av.face(tex)`) the picture is painted on the front of the head by the head's own material
 * (a shader that maps it from the front and fades it into the skin colour with a soft oval), so it wraps round the cheeks.
 *
 * Pure (Node-tested, tests/face.test.cjs):
 *   ASPECT (the frame's width / height), OUT, MAX_ZOOM, startView(w, h), move(view, dx, dy, w, h), zoomBy(view, k, w, h),
 *   srcRect(view, w, h) -> {sx, sy, sw, sh} (the part of the picture inside the frame), clampView
 *   tag(key, ver) -> 'key.ver' | null, parseTag(s) -> {key, ver} | null
 *   KEY ('haarklous-faces-v1', this browser only): {v, show, hidden: [keys]}; loadSettings(text), saveSettings(s), shows(s, key), hideKey(s, key, on)
 * Browser: GameFace.create({T, root, account, notice, sound, store, hooks: {changed()}}) -> api (see the end of create()).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameFace = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // The frame is a face's shape: a little narrower than high. The head's shader maps the square picture onto a box of the
  // same shape (game-avatars.js FACE_BOX), so what is in the frame is what is on the head.
  const ASPECT = .82, OUT = 128, MAX_ZOOM = 6, QUALITY = .86, KEY = 'haarklous-faces-v1';
  const KEY_RE = /^[a-z2-9]{12}$/;

  // ---------- The crop (in the picture's own pixels) ----------
  // view = {cx, cy, zoom}: the frame's centre in the picture and how far in (1 = the biggest frame that fits).
  function frameSize(w, h, zoom) {
    const fw0 = w / h > ASPECT ? h * ASPECT : w, fh0 = fw0 / ASPECT;
    return {fw: fw0 / zoom, fh: fh0 / zoom};
  }
  function clampView(v, w, h) {
    const zoom = Math.max(1, Math.min(MAX_ZOOM, Number(v.zoom) || 1)), {fw, fh} = frameSize(w, h, zoom);
    const cx = Math.max(fw / 2, Math.min(w - fw / 2, Number(v.cx) || 0)), cy = Math.max(fh / 2, Math.min(h - fh / 2, Number(v.cy) || 0));
    return {cx, cy, zoom};
  }
  const startView = (w, h) => clampView({cx: w / 2, cy: h / 2, zoom: 1}, w, h);
  const move = (v, dx, dy, w, h) => clampView({...v, cx: v.cx + dx, cy: v.cy + dy}, w, h);
  const zoomBy = (v, k, w, h) => clampView({...v, zoom: v.zoom * k}, w, h);
  function srcRect(v, w, h) {const {fw, fh} = frameSize(w, h, v.zoom);return {sx: v.cx - fw / 2, sy: v.cy - fh / 2, sw: fw, sh: fh};}

  // ---------- The player state ----------
  const tag = (key, ver) => key && KEY_RE.test(key) && ver > 0 ? `${key}.${ver | 0}` : null;
  function parseTag(s) {
    if (typeof s !== 'string') return null;const m = /^([a-z2-9]{12})\.(\d{1,7})$/.exec(s);
    return m && +m[2] > 0 ? {key: m[1], ver: +m[2]} : null;
  }

  // ---------- Settings (this browser) ----------
  function loadSettings(text) {
    let o = null;try {o = JSON.parse(text);} catch {}
    const hidden = o && Array.isArray(o.hidden) ? [...new Set(o.hidden.filter(k => typeof k === 'string' && KEY_RE.test(k)))].slice(-500) : [];
    return {v: 1, show: !(o && o.show === false), hidden};
  }
  const saveSettings = s => JSON.stringify({v: 1, show: !!s.show, hidden: s.hidden});
  const shows = (s, key) => !!s.show && !s.hidden.includes(key);
  const hideKey = (s, key, on) => ({...s, hidden: on ? [...s.hidden.filter(k => k !== key), key] : s.hidden.filter(k => k !== key)});

  // ---------- The browser part ----------
  function create({T, root, account, notice, sound, store = typeof localStorage !== 'undefined' ? localStorage : null, hooks = {}, base = ''}) {
    const say = (t, s = 4) => {if (notice) notice(t, s);};
    const sfx = n => {if (sound) sound(n);};
    let settings = loadSettings(store ? (() => {try {return store.getItem(KEY);} catch {return null;}})() : null);
    const keep = () => {try {if (store) store.setItem(KEY, saveSettings(settings));} catch {}};
    const loggedIn = () => !!(account && account.user);
    const online = () => !!(account && account.available);
    let own = null;// {key, ver, has, hidden, left}
    let ownTex = null, ownTag = null, busy = false, lastWhy = '';
    const changed = () => {if (hooks.changed) hooks.changed();};

    // A texture from JPEG bytes (a Blob): decoded off the main thread, no canvas kept; the bitmap is let go once it is on
    // the graphics card (the texture is never uploaded again).
    async function texFrom(blob) {
      const bmp = await createImageBitmap(blob, {imageOrientation: 'none', premultiplyAlpha: 'none'});
      const tex = new T.Texture(bmp);tex.flipY = false;tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 2;tex.needsUpdate = true;
      tex.onUpdate = () => {tex.onUpdate = null;try {if (bmp.close) setTimeout(() => bmp.close(), 0);} catch {}};
      tex.userData.face = true;return tex;
    }
    const url = (key, ver) => `${base}/api/face/img/${key}?v=${ver}`;

    // ---------- Your own picture ----------
    async function refresh() {
      if (!loggedIn() || !online()) {setOwn(null);return;}
      try {
        const r = await fetch(`${base}/api/face`, {credentials: 'same-origin'});const b = await r.json().catch(() => null);
        if (!r.ok || !b) {setOwn(null);return;}
        await setOwn(b);
      } catch {setOwn(null);}
    }
    async function setOwn(b, blob) {
      own = b && b.key ? {key: b.key, ver: b.ver | 0, has: !!b.has, hidden: !!b.hidden, left: b.left ?? null} : b ? {key: null, ver: 0, has: false, hidden: false, left: b.left ?? null} : null;
      const want = own && own.has && !own.hidden ? tag(own.key, own.ver) : null;
      if (want !== ownTag) {
        if (ownTex) {ownTex.dispose();ownTex = null;}ownTag = want;
        if (want) {
          try {const bl = blob || await fetch(url(own.key, own.ver), {credentials: 'same-origin'}).then(r => r.ok ? r.blob() : null);if (bl && ownTag === want) ownTex = await texFrom(bl);} catch {}
        }
      }
      changed();renderRows();
    }
    // What other players see in your state: only while you are logged in and the picture is shown.
    const stateTag = () => loggedIn() && own && own.has && !own.hidden ? tag(own.key, own.ver) : null;
    // The texture for your own figures (while editing: the live one from the frame).
    const ownTexture = () => (ed && ed.tex) || (loggedIn() ? ownTex : null);

    // ---------- Other players' pictures ----------
    const cache = new Map();// key -> {ver, tex, users: Set(remote id), loading, failed}
    const userKey = new Map();// remote id -> key
    function forRemote(id, fc) {
      const t = parseTag(fc);
      if (!t || !settings.show || settings.hidden.includes(t.key) || !online()) {release(id);return null;}
      if (userKey.get(id) !== t.key) {release(id);userKey.set(id, t.key);}
      let e = cache.get(t.key);
      if (e && e.ver !== t.ver && !e.loading) {if (e.tex) e.tex.dispose();e.tex = null;e.failed = false;e.ver = t.ver;}
      if (!e) {e = {ver: t.ver, tex: null, users: new Set(), loading: false, failed: false};cache.set(t.key, e);}
      e.users.add(id);
      if (!e.tex && !e.loading && !e.failed) {
        e.loading = true;const ver = e.ver;
        fetch(url(t.key, ver), {credentials: 'same-origin'}).then(r => r.ok ? r.blob() : null).then(b => b && b.size < 60000 ? texFrom(b) : null).then(tex => {
          e.loading = false;if (!tex) {e.failed = true;return;}
          if (cache.get(t.key) !== e || e.ver !== ver || !e.users.size) {tex.dispose();return;}e.tex = tex;
        }).catch(() => {e.loading = false;e.failed = true;});
      }
      return e.tex;
    }
    function release(id) {
      const k = userKey.get(id);if (k == null) return;userKey.delete(id);
      const e = cache.get(k);if (!e) return;e.users.delete(id);
      if (!e.users.size) {if (e.tex) e.tex.dispose();cache.delete(k);}
    }
    // The setting and one player's picture (the lobby list in the pause menu).
    function setShow(on) {settings = {...settings, show: !!on};keep();changed();renderRows();}
    function hide(key, on) {if (!KEY_RE.test(key || '')) return;settings = hideKey(settings, key, on);keep();changed();}
    async function report(key) {
      if (!loggedIn()) {say('Log in to report a picture (pause menu → Account). You can hide it for yourself without an account.', 5);return false;}
      try {
        const r = await fetch(`${base}/api/face/report`, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({key, why: 'game'})});
        const b = await r.json().catch(() => ({}));
        if (!b.ok) {say(b.why || 'The report could not be sent.', 4);return false;}
        hide(key, true);say('Thank you – the picture is reported and hidden for you. After reports from several players it is hidden for everyone.', 6);return true;
      } catch {say('The report could not be sent (no connection).', 4);return false;}
    }

    // ---------- The rows in the look screen (game-wardrobe.js shows them as the "Face picture" section) ----------
    const fileEl = document.createElement('input');fileEl.type = 'file';fileEl.accept = 'image/*';fileEl.hidden = true;root.append(fileEl);
    const camEl = document.createElement('input');camEl.type = 'file';camEl.accept = 'image/*';camEl.setAttribute('capture', 'user');camEl.hidden = true;root.append(camEl);
    for (const el of [fileEl, camEl]) el.addEventListener('change', () => {const f = el.files && el.files[0];el.value = '';if (f) edit(f);});
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    function rows() {
      const guest = !loggedIn(), why = !online() ? 'Face pictures need the online game (haarklous-online.no) and an account.' : guest ? 'Log in to use a face picture (pause menu → Account).' : null;
      const out = [
        {op: 'file', label: 'Choose a picture from this device…', dim: !!why},
        ...(touch ? [{op: 'camera', label: 'Take a photo with the camera…', dim: !!why}] : []),
        {op: 'remove', label: 'Remove my face picture', dim: !!why || !(own && own.has)},
        {op: 'show', label: `Show other players' face pictures: <b>${settings.show ? 'on' : 'off'}</b>`, dim: false}
      ];
      const state = why ? `<span class="warn">${why}</span>` : !own ? 'Loading…' : own.hidden ? '<span class="warn">Your picture was hidden after reports from other players. Choose a new one to show a face again.</span>'
        : own.has ? 'You have a face picture (others see it).' : 'No face picture: your figure has its drawn face.';
      const left = own && own.left != null && !why ? ` · ${own.left} new picture${own.left === 1 ? '' : 's'} left today` : '';
      const note = `<p class="face-note">${state}${left}</p><p class="face-note">Other players in your lobby see your face picture. Only upload a picture of yourself, or one you have the right to use. It is made small (${OUT} × ${OUT}) before it is sent; the file itself is never sent.</p>` +
        (lastWhy ? `<p class="face-note warn">${esc(lastWhy)}</p>` : '');
      return {rows: out, note};
    }
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
    let rowsChanged = null;const renderRows = () => {if (rowsChanged) rowsChanged();};
    // A row's action. A file window only opens from a click or a tap (the browser's rule): with the controller ✕ says so.
    function act(op, fromClick) {
      if (op === 'show') {setShow(!settings.show);sfx('click');return;}
      if (!online()) {say('Face pictures need the online game (haarklous-online.no) and an account.', 5);return;}
      if (!loggedIn()) {say('Log in to use a face picture (pause menu → Account).', 5);return;}
      if (op === 'remove') {removeMine();return;}
      if (op === 'file' || op === 'camera') {
        // A key press or a click counts for the browser; a controller button does not (then the line must be clicked or tapped).
        const ua = typeof navigator !== 'undefined' && navigator.userActivation;
        if (!fromClick && ua && !ua.isActive) {if (hooks.unlock) hooks.unlock();say('Click or tap the line with the mouse or your finger: the browser opens a file window only on a click or a key.', 6);return;}
        (op === 'camera' ? camEl : fileEl).click();
      }
    }
    async function removeMine() {
      if (busy || !own || !own.has) return;busy = true;
      try {
        const r = await fetch(`${base}/api/face`, {method: 'DELETE', credentials: 'same-origin'});const b = await r.json().catch(() => null);
        if (r.ok && b) {lastWhy = '';await setOwn(b);say('Your face picture is removed. Your figure has its drawn face again.', 4);sfx('click');}
        else say((b && b.why) || 'That did not work.', 4);
      } catch {say('No connection to the server.', 4);}
      busy = false;
    }

    // ---------- The frame: move and zoom (the picture moves under a fixed face-shaped frame) ----------
    let ed = null;// {img (canvas, at most 1024), w, h, view, tex (the live 128² texture), out (its canvas), dirty, drag}
    const box = document.createElement('div');box.id = 'faceEdit';box.hidden = true;root.append(box);
    box.innerHTML = `<b>Face picture</b><small>Move and zoom: put your face inside the oval, your eyes on the line.</small>
      <div class="fe-stage"><canvas width="246" height="300"></canvas></div>
      <small class="fe-help">[[Left stick move · right stick ↑↓ or L2 / R2 zoom · right stick ←→ turn your figure|Drag or WASD move · mouse wheel or + − zoom]]</small>
      <p class="face-note">Other players see this picture. Only use a picture of yourself, or one you have the right to use.</p>
      <div class="fe-acts"><button type="button" data-fe="save">✕ Save</button><button type="button" data-fe="cancel">○ Cancel</button></div><p class="fe-msg"></p>`;
    const cv = box.querySelector('canvas'), cx2 = cv.getContext('2d'), msg = box.querySelector('.fe-msg');
    box.querySelector('[data-fe="save"]').onclick = () => save();box.querySelector('[data-fe="cancel"]').onclick = () => cancel();
    cv.addEventListener('pointerdown', e => {if (!ed) return;ed.drag = {x: e.clientX, y: e.clientY};cv.setPointerCapture(e.pointerId);});
    cv.addEventListener('pointermove', e => {if (!ed || !ed.drag) return;const k = srcRect(ed.view, ed.w, ed.h).sw / cv.width;ed.view = move(ed.view, -(e.clientX - ed.drag.x) * k, -(e.clientY - ed.drag.y) * k, ed.w, ed.h);ed.drag = {x: e.clientX, y: e.clientY};ed.dirty = true;});
    cv.addEventListener('pointerup', () => {if (ed) ed.drag = null;});
    cv.addEventListener('wheel', e => {if (!ed) return;e.preventDefault();ed.view = zoomBy(ed.view, Math.exp(-e.deltaY * .0015), ed.w, ed.h);ed.dirty = true;}, {passive: false});
    async function edit(file) {
      if (!loggedIn()) return;
      if (!/^image\//.test(file.type || 'image/')) {say('That is not a picture.', 3);return;}
      if (file.size > 40e6) {say('That file is too large (more than 40 MB).', 4);return;}
      let bmp = null;try {bmp = await createImageBitmap(file);} catch {say('That picture could not be read. Try a JPEG or PNG.', 4);return;}
      // A working copy of at most 1024 pixels; the big original goes at once.
      const s = Math.min(1, 1024 / Math.max(bmp.width, bmp.height)), img = document.createElement('canvas');img.width = Math.max(1, Math.round(bmp.width * s));img.height = Math.max(1, Math.round(bmp.height * s));
      img.getContext('2d').drawImage(bmp, 0, 0, img.width, img.height);if (bmp.close) bmp.close();
      if (img.width < 32 || img.height < 32) {say('That picture is too small.', 4);return;}
      const out = document.createElement('canvas');out.width = out.height = OUT;
      const tex = new T.CanvasTexture(out);tex.userData.keepCanvas = true;tex.flipY = false;tex.colorSpace = T.SRGBColorSpace;
      if (ed) stopEdit();
      ed = {img, w: img.width, h: img.height, view: startView(img.width, img.height), out, tex, dirty: true, drag: null, t: 0};
      lastWhy = '';msg.textContent = '';box.hidden = false;if (hooks.editing) hooks.editing(true);draw();changed();
    }
    function draw() {
      if (!ed) return;const r = srcRect(ed.view, ed.w, ed.h), W = cv.width, H = cv.height;
      cx2.fillStyle = '#111';cx2.fillRect(0, 0, W, H);cx2.drawImage(ed.img, r.sx, r.sy, r.sw, r.sh, 0, 0, W, H);
      // Outside the face: darker; the oval; the eye line (the head's eyes sit 38 % down the frame).
      cx2.save();cx2.fillStyle = 'rgba(8,10,14,.62)';cx2.beginPath();cx2.rect(0, 0, W, H);cx2.ellipse(W / 2, H / 2, W * .44, H * .46, 0, 0, Math.PI * 2, true);cx2.fill('evenodd');
      cx2.strokeStyle = '#ffd166';cx2.lineWidth = 2;cx2.beginPath();cx2.ellipse(W / 2, H / 2, W * .44, H * .46, 0, 0, Math.PI * 2);cx2.stroke();
      cx2.setLineDash([6, 6]);cx2.strokeStyle = 'rgba(255,255,255,.55)';cx2.beginPath();cx2.moveTo(W * .2, H * EYE_LINE);cx2.lineTo(W * .8, H * EYE_LINE);cx2.stroke();cx2.restore();
      // The live picture for your figure.
      const o = ed.out.getContext('2d');o.drawImage(ed.img, r.sx, r.sy, r.sw, r.sh, 0, 0, OUT, OUT);ed.tex.needsUpdate = true;ed.dirty = false;
    }
    // Every frame while the frame is open: the controller and the keys (from the look screen's update).
    function input(inp, dt) {
      if (!ed) return false;const p = inp.pressed;
      if (p.has('cross')) {save();return true;}
      if (p.has('circle')) {cancel();return true;}
      const r = srcRect(ed.view, ed.w, ed.h), mx = Math.abs(inp.move.x) > .12 ? inp.move.x : 0, my = Math.abs(inp.move.y) > .12 ? inp.move.y : 0;
      if (mx || my) {ed.view = move(ed.view, mx * r.sw * .6 * dt, my * r.sh * .6 * dt, ed.w, ed.h);ed.dirty = true;}
      const ly = Math.abs(inp.look.y) > .15 ? -inp.look.y : 0, trig = (inp.r2 || 0) - (inp.l2 || 0), keys = (inp.held && inp.held.zoomIn ? 1 : 0) - (inp.held && inp.held.zoomOut ? 1 : 0);
      const z = ly + (Math.abs(trig) > .1 ? trig : 0) + keys;
      if (z) {ed.view = zoomBy(ed.view, Math.exp(z * 1.2 * dt), ed.w, ed.h);ed.dirty = true;}
      ed.t += dt;if (ed.dirty && ed.t > 1 / 30) {ed.t = 0;draw();}
      return true;
    }
    function stopEdit() {if (!ed) return;ed.tex.dispose();ed.out.width = ed.out.height = 0;ed.img.width = ed.img.height = 0;ed = null;box.hidden = true;if (hooks.editing) hooks.editing(false);}
    function cancel() {stopEdit();changed();sfx('click');}
    // Save: the frame's picture as a small JPEG (smaller again if it is somehow large), sent as bytes.
    async function save() {
      if (!ed || busy) return;busy = true;msg.textContent = 'Saving…';draw();
      let blob = null;for (const q of [QUALITY, .75, .6]) {blob = await new Promise(res => ed.out.toBlob(res, 'image/jpeg', q));if (blob && blob.size < 30000) break;}
      if (!blob) {busy = false;msg.textContent = 'The picture could not be made.';return;}
      try {
        const r = await fetch(`${base}/api/face`, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'image/jpeg'}, body: blob});
        const b = await r.json().catch(() => null);
        if (!r.ok || !b || !b.ok) {busy = false;msg.textContent = (b && b.why) || (r.status === 401 ? 'Log in first.' : 'That did not work.');lastWhy = msg.textContent;return;}
        stopEdit();lastWhy = '';busy = false;await setOwn({...b, has: true, hidden: false}, blob);sfx('ding');
        say(`Saved: your face picture (${Math.round(blob.size / 100) / 10} kB). Other players see it now.`, 5);
      } catch {busy = false;msg.textContent = 'No connection to the server.';}
    }
    const EYE_LINE = .38;

    return {
      refresh, userChanged: () => refresh(), stateTag, ownTexture, forRemote, release, setShow, hide, report, rows, act, input, cancel, edit,
      get settings() {return settings;}, get own() {return own;}, get editing() {return !!ed;}, get loggedIn() {return loggedIn();},
      shows: key => shows(settings, key), set onRows(f) {rowsChanged = f;},
      debug: {cache, userKey, view: () => ed && ed.view, draw}
    };
  }
  return {ASPECT, OUT, MAX_ZOOM, KEY, KEY_RE, startView, move, zoomBy, srcRect, clampView, tag, parseTag, loadSettings, saveSettings, shows, hideKey, create};
});

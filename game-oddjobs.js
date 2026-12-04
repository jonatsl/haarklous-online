/* Odd jobs in the game (issue #225): the job boards round the city and the fifteen jobs (the rules are in oddjobs.js, the
 * places in oddjobs-data.js, the other thirteen jobs in game-oddjobs-more.js).
 * Boards: paper posters on walls, poster columns, notice boards in parks and digital screens at stops, built when you come
 *   near (110 m) and dropped again further away. □ at a board opens its list: ↑↓ choose, ✕ take the job (a waypoint to where it
 *   starts; at the start sign □ starts it), ○ close. The Jernbanetorget screen lists every job; the others only some.
 * A job: one shift (OddJobs.Shift) with a time limit; the pay is added up and paid at the end (earn), the best shift and the
 *   count are saved in localStorage 'haarklous-oddjobs-v1' (part of the account's progress). The HUD shows the job.
 * Tools: the air rifle (GameWeapons' Gun and model; R2 fire, L2 aim, □ / R reload), the shovel (R2 swing), the snow shovel /
 *   broom (hold R2), a box, a Christmas tree, Pusur the cat. Holding a tool, R2 is the tool, so run with L3 / Shift.
 * Online: others see your tool and your sack (st.oj = {k: job, g: tool, n: rats in the sack}); every player has their own rats.
 * GameOddJobs.create({T, lib, scene, overlay, view, data, audio, W, store}) -> {group, ctx (filled in by game-main), poi(),
 *   prompt(player), input(dt, input), update(dt, input, env), localState(), holdsGun(id), stop(why), armed, zoom, slow,
 *   viewVisible, busy, menu, cur, debug}
 */
(function (root) {
  'use strict';
  const OJ = root.OddJobs, RT = {};// RT[id]: each job's runtime (rats here, the rest in game-oddjobs-more.js)
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
  const esc = s => String(s).replace(/[<>&"]/g, c => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;'})[c]);
  // The air rifle: GameWeapons' Gun runs it (magazine, rate, recoil, aiming), buildGun draws it (a wooden stock, no scope).
  const AIR = {id: 'air', name: 'Air rifle', cls: 'sniper', cal: '4.5 mm pellet', mag: 10, mags: 99, rpm: 90, auto: false, dmg: 100, r0: 30, r1: 60, min: 50, v0: 175,
    hip: 1.6, ads: .12, kick: .45, reload: 1.4, zoom: 1.8, pellets: 1, move: 1, loud: 12, len: .98, wood: true};

  function create({T, lib, scene, overlay, view, data, audio, W, store}) {
    const group = new T.Group();group.name = 'Odd jobs';scene.add(group);
    const ctx = {};
    const DATA = data || {boards: [], jobs: {}};
    const sfx = (n, o) => audio && audio.sfx(n, o);
    // ---------- Frames: local (x east, s south) and world ----------
    const toW = (x, s) => ctx.toWorld(x, s), toL = (x, z) => ctx.toLocal(x, z), yAt = (x, z) => ctx.groundAt(x, z);
    const dirW = f => {const a = toW(Math.sin(f), Math.cos(f)), o = toW(0, 0);return {x: a.x - o.x, z: a.z - o.z};};
    const rotY = f => {const d = dirW(f);return Math.atan2(d.x, d.z);};// an object built facing +z, turned to face local yaw f
    const P = () => ctx.player;
    const here = () => toL(P().x, P().z);
    const distL = (a, b) => Math.hypot(a.x - b.x, a.s - b.s);
    const tex = (w, h, draw) => {const c = document.createElement('canvas');c.width = w;c.height = h;const g = c.getContext('2d');draw(g, w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;t.userData = {canvas: c, g};return t;};
    const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => {const m = new T.Mesh(geo, mat);m.position.set(x, y, z);m.castShadow = true;if (parent) parent.add(m);return m;};
    const M = {
      metal: lib.metal(0x2d3238, .45), steel: lib.metal(0x8a9096, .35), green: lib.paint(0x2e4a35, .6), wood: lib.paint(0x7a5634, .75), dark: lib.paint(0x1b1e22, .6),
      paper: new T.MeshStandardMaterial({color: 0xf2eee4, roughness: .9}), cork: lib.paint(0xa77b4f, .95), grey: lib.paint(0x8d9196, .7), card: lib.paint(0xb8895a, .9),
      red: lib.paint(0xb3261e, .5), orange: lib.paint(0xd9822b, .6), white: lib.paint(0xf0f0ea, .6), yellow: lib.paint(0xf2c230, .5), fur: lib.paint(0x4a4038, .95), pink: lib.paint(0xd99a9a, .8)
    };
    // ---------- Poster pictures (canvas) ----------
    const jobsOf = id => OJ.boardJobs(id).map(j => OJ.job(j) || OJ.OLD[j]).filter(Boolean);
    function wrap(g, text, x, y, maxW, lh) {const words = String(text).split(' ');let line = '';for (const w of words) {const t = line ? line + ' ' + w : w;if (g.measureText(t).width > maxW && line) {g.fillText(line, x, y);y += lh;line = w;} else line = t;}if (line) g.fillText(line, x, y);return y + lh;}
    // A paper poster: a yellow head, the jobs, tear-off strips at the bottom.
    function paperPoster(g, w, h, b, list) {
      g.fillStyle = '#f4efe2';g.fillRect(0, 0, w, h);g.fillStyle = '#f2c230';g.fillRect(0, 0, w, h * .17);
      g.fillStyle = '#1b1e22';g.textAlign = 'center';g.font = `900 ${w * .12}px Arial Black, Arial, sans-serif`;g.fillText('LEDIG JOBB!', w / 2, h * .09);
      g.font = `700 ${w * .045}px Arial, sans-serif`;g.fillText('Odd jobs · pay the same day', w / 2, h * .145);
      g.textAlign = 'left';let y = h * .23;
      for (const j of list.slice(0, 5)) {
        g.font = `${w * .075}px Segoe UI Emoji, Apple Color Emoji, sans-serif`;g.fillText(j.icon, w * .05, y + w * .02);
        g.fillStyle = '#1b1e22';g.font = `800 ${w * .052}px Arial, sans-serif`;g.fillText(j.no || j.name.toUpperCase(), w * .19, y);
        g.fillStyle = '#5b4a2e';g.font = `600 ${w * .036}px Arial, sans-serif`;g.fillText(`${j.where} · ${j.pay}`.slice(0, 44), w * .19, y + w * .05);g.fillStyle = '#1b1e22';
        y += h * .115;
      }
      g.fillStyle = '#8a7a5a';g.font = `600 ${w * .034}px Arial, sans-serif`;g.textAlign = 'center';g.fillText(`Småjobbsentralen · ${b.name}`, w / 2, h * .83);
      // Tear-off strips with a phone number (some already taken).
      const n = 8, sw = w / n;g.strokeStyle = '#b9ad94';g.setLineDash([6, 5]);g.beginPath();g.moveTo(0, h * .86);g.lineTo(w, h * .86);g.stroke();g.setLineDash([]);
      for (let i = 0; i < n; i++) {if (i === 2 || i === 5) {g.fillStyle = '#2b2b2b33';g.fillRect(i * sw + 3, h * .86, sw - 6, h * .14);continue;}g.save();g.translate(i * sw + sw / 2, h * .93);g.rotate(-Math.PI / 2);g.fillStyle = '#1b1e22';g.font = `600 ${w * .028}px Arial`;g.fillText('415 00 225', 0, 4);g.restore();g.strokeStyle = '#b9ad94';g.beginPath();g.moveTo(i * sw, h * .86);g.lineTo(i * sw, h);g.stroke();}
    }
    // A digital screen: dark blue, the list, one job lit up with its text (it changes every few seconds).
    function screenPage(g, w, h, b, list, k) {
      const grd = g.createLinearGradient(0, 0, 0, h);grd.addColorStop(0, '#0d2a4a');grd.addColorStop(1, '#071526');g.fillStyle = grd;g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffd166';g.textAlign = 'left';g.font = `800 ${w * .075}px Arial, sans-serif`;g.fillText('LEDIGE JOBBER', w * .06, h * .075);
      g.fillStyle = '#9fc3e6';g.font = `600 ${w * .038}px Arial, sans-serif`;g.fillText(`Jobs near ${b.name}`, w * .06, h * .115);
      const rows = list.slice(0, 17), rh = Math.min(h * .07, h * .6 / Math.max(1, rows.length));let y = h * .16;
      rows.forEach((j, i) => {
        if (i === k % rows.length) {g.fillStyle = '#ffd16633';g.fillRect(w * .03, y - rh * .75, w * .94, rh);}
        g.fillStyle = '#fff';g.font = `${rh * .62}px Segoe UI Emoji, sans-serif`;g.fillText(j.icon, w * .05, y);
        g.font = `700 ${rh * .45}px Arial, sans-serif`;g.fillText(j.name.slice(0, 30), w * .16, y - rh * .12);g.fillStyle = '#9fc3e6';g.font = `${rh * .32}px Arial, sans-serif`;g.fillText(`${j.where} · ${j.pay}`.slice(0, 48), w * .16, y + rh * .18);
        y += rh;
      });
      const j = rows[k % rows.length];if (!j) return;
      g.fillStyle = '#ffffff14';g.fillRect(0, h * .78, w, h * .22);g.fillStyle = '#ffd166';g.font = `800 ${w * .05}px Arial, sans-serif`;g.fillText(`${j.icon} ${j.name}`, w * .05, h * .82);
      g.fillStyle = '#e8f1fb';g.font = `${w * .045}px Arial, sans-serif`;wrap(g, signText(j.text), w * .05, h * .87, w * .9, w * .052);
    }
    // One poster of a column / notice board: one job, big.
    function onePoster(g, x, y, w, h, j, tint) {
      g.fillStyle = tint;g.fillRect(x, y, w, h);g.fillStyle = '#1b1e22';g.textAlign = 'center';
      g.font = `${w * .3}px Segoe UI Emoji, sans-serif`;g.fillText(j.icon, x + w / 2, y + h * .3);
      g.font = `900 ${w * .1}px Arial Black, Arial, sans-serif`;g.fillText((j.no || j.name).slice(0, 16), x + w / 2, y + h * .48);
      g.font = `700 ${w * .062}px Arial, sans-serif`;wrap(g, j.where, x + w / 2, y + h * .58, w * .9, w * .075);
      g.fillStyle = '#b3261e';g.font = `800 ${w * .07}px Arial, sans-serif`;wrap(g, j.pay, x + w / 2, y + h * .78, w * .9, w * .08);
    }
    // In-world signs never name a button: the text's first sentences that do not.
    const signText = t => (String(t).match(/[^.!?]+[.!?]+/g) || [t]).filter(x => !/[✕○□△]|R2|L2/.test(x)).slice(0, 2).join('').trim();
    const TINTS = ['#f4efe2', '#e7f0f7', '#fbe3d6', '#e6f2df', '#f6e8f2'];
    // ---------- Boards: built near, dropped far ----------
    const boards = DATA.boards.map(([id, kind, x, s, yaw]) => ({id, kind, x, s, yaw, meta: OJ.BOARDS[id] || {name: id}, built: null, solids: null}));
    function buildBoard(b) {
      const w = toW(b.x, b.s), y = yAt(w.x, w.z), g = new T.Group(), list = jobsOf(b.id);g.position.set(w.x, y, w.z);g.rotation.y = rotY(b.yaw);
      let solid = null, page = null;
      if (b.kind === 'poster') {
        const t = tex(512, 720, (c, W2, H2) => paperPoster(c, W2, H2, b.meta, list)), face = new T.MeshStandardMaterial({map: t, roughness: .95});
        mesh(new T.BoxGeometry(.86, 1.2, .012), [M.paper, M.paper, M.paper, M.paper, face, M.paper], 0, 1.62, 0, g).castShadow = false;
        // two older posters half torn beside it
        const old = tex(128, 180, c => {c.fillStyle = '#d9d2bf';c.fillRect(0, 0, 128, 180);c.fillStyle = '#7a3b2e';c.font = '900 21px Arial Black, Arial';c.fillText('KONSERT', 6, 40);c.fillStyle = '#555';c.font = '14px Arial';c.fillText('Blå · fredag', 10, 70);c.fillStyle = '#f4efe2';c.beginPath();c.moveTo(80, 180);c.lineTo(128, 120);c.lineTo(128, 180);c.fill();});
        mesh(new T.BoxGeometry(.44, .62, .01), [M.paper, M.paper, M.paper, M.paper, new T.MeshStandardMaterial({map: old, roughness: .95}), M.paper], .72, 1.45, -.004, g).castShadow = false;
      } else if (b.kind === 'column') {
        // A poster column (plakatsøyle): dark green base and cap, three job posters round it.
        const t = tex(1536, 512, (c, W2, H2) => {c.fillStyle = '#d9d2bf';c.fillRect(0, 0, W2, H2);list.slice(0, 6).forEach((j, i) => onePoster(c, i * 256 + 8, 10, 240, 492, j, TINTS[i % TINTS.length]));});
        t.wrapS = T.RepeatWrapping;
        mesh(new T.CylinderGeometry(.56, .62, .5, 28), M.green, 0, .25, 0, g);
        mesh(new T.CylinderGeometry(.55, .55, 1.9, 36, 1, true), new T.MeshStandardMaterial({map: t, roughness: .9}), 0, 1.45, 0, g);
        mesh(new T.CylinderGeometry(.5, .5, 1.95, 20), M.green, 0, 1.45, 0, g).castShadow = false;// the core (no face meets the paper)
        mesh(new T.CylinderGeometry(.66, .6, .14, 28), M.green, 0, 2.47, 0, g);mesh(new T.ConeGeometry(.62, .4, 28), M.green, 0, 2.74, 0, g);mesh(new T.SphereGeometry(.07, 10, 8), M.yellow, 0, 2.98, 0, g);
        solid = {r: .65, h: 3};
      } else if (b.kind === 'board') {
        // A park notice board: two posts, a small roof, cork with pinned posters (both sides).
        const t = tex(1024, 512, (c, W2, H2) => {c.fillStyle = '#a77b4f';c.fillRect(0, 0, W2, H2);for (let i = 0; i < 900; i++) {c.fillStyle = `rgba(60,35,15,${Math.random() * .25})`;c.fillRect(Math.random() * W2, Math.random() * H2, 3, 3);}
          list.slice(0, 3).forEach((j, i) => {c.save();c.translate(30 + i * 330, 30 + (i % 2) * 14);c.rotate((i - 1) * .03);onePoster(c, 0, 0, 300, 440, j, TINTS[i]);c.fillStyle = '#c0392b';c.beginPath();c.arc(150, 14, 9, 0, 7);c.fill();c.restore();});});
        const face = new T.MeshStandardMaterial({map: t, roughness: .9});
        for (const x of [-.95, .95]) mesh(new T.BoxGeometry(.1, 2.3, .1), M.wood, x, 1.15, 0, g);
        mesh(new T.BoxGeometry(1.8, .95, .06), [M.wood, M.wood, M.wood, M.wood, face, face], 0, 1.5, 0, g);
        mesh(new T.BoxGeometry(2.1, .06, .5), M.wood, 0, 2.06, 0, g).rotation.x = 0;
        solid = {w: 2.1, d: .3, h: 2.3};
      } else {
        // A screen: a dark totem with a lit screen on both sides (Jernbanetorget: a big one).
        const big = b.id === 'jernbanetorget', sw = big ? 1.5 : .9, sh = big ? 2.4 : 1.55;
        const t = tex(512, Math.round(512 * sh / sw), (c, W2, H2) => screenPage(c, W2, H2, b.meta, list, 0)), face = new T.MeshBasicMaterial({map: t});
        page = {t, k: 0, list, at: 0};
        mesh(new T.BoxGeometry(sw + .14, sh + .5, .26), M.metal, 0, (sh + .5) / 2 + .05, 0, g);
        for (const z of [.131, -.131]) {const s = mesh(new T.PlaneGeometry(sw, sh), face, 0, .45 + sh / 2, z, g);s.castShadow = false;if (z < 0) s.rotation.y = Math.PI;}
        mesh(new T.BoxGeometry(sw + .3, .08, .4), M.dark, 0, .04, 0, g);
        solid = {w: sw + .2, d: .3, h: sh + .6};
      }
      group.add(g);g.updateMatrixWorld(true);b.built = {g, page};
      if (solid && ctx.solids) {
        const pts = solid.r ? Array.from({length: 10}, (_, i) => {const a = i / 10 * Math.PI * 2;return {x: w.x + Math.cos(a) * solid.r, z: w.z + Math.sin(a) * solid.r};})
          : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => new T.Vector3(a * solid.w / 2, 0, c * solid.d / 2).applyMatrix4(g.matrixWorld)).map(v => ({x: v.x, z: v.z}));
        b.solids = [{points: pts, minY: y - .3, maxY: y + solid.h, kind: 'job board'}];ctx.solids.add(b.solids);
      }
    }
    function dropBoard(b) {
      if (!b.built) return;group.remove(b.built.g);b.built.g.traverse(o => {if (o.geometry) o.geometry.dispose();if (o.material) [].concat(o.material).forEach(m => {if (m.map && m.map.userData && m.map.userData.canvas) m.map.dispose();});});
      b.built = null;if (b.solids && ctx.solids) ctx.solids.remove(b.solids);b.solids = null;
    }
    // The screens change their page every 4 s while you are near.
    function boardsTick(dt, cam) {
      for (const b of boards) {
        const w = toW(b.x, b.s), d = Math.hypot(cam.x - w.x, cam.z - w.z);
        if (!b.built && d < 110) buildBoard(b);else if (b.built && d > 150) dropBoard(b);
        const pg = b.built && b.built.page;if (pg && d < 40 && (pg.at += dt) > 4) {pg.at = 0;pg.k++;const c = pg.t.userData.canvas;screenPage(pg.t.userData.g, c.width, c.height, b.meta, pg.list, pg.k);pg.t.needsUpdate = true;}
      }
    }
    const boardAt = (pl, r = 2.4) => {const L = toL(pl.x, pl.z);let best = null, bd = r;for (const b of boards) {const d = Math.hypot(b.x - L.x, b.s - L.s);if (d < bd) {bd = d;best = b;}}return best;};

    // ---------- Job start signs (an A-frame sign with the job's poster) ----------
    const sites = {};// id -> {x, s} local start (from the runtimes)
    const signs = new Map();
    function siteOf(id) {if (!(id in sites)) {const rt = RT[id];sites[id] = rt && rt.site ? rt.site(K) : null;}return sites[id];}
    function buildSign(id) {
      const st = siteOf(id), j = OJ.job(id);if (!st) return;
      const w = toW(st.x + (st.sx || 0), st.s + (st.ss || 0)), y = yAt(w.x, w.z), g = new T.Group();g.position.set(w.x, y, w.z);g.rotation.y = rotY(st.yaw || 0);
      const t = tex(256, 360, (c, W2, H2) => onePoster(c, 0, 0, W2, H2, j, '#f4efe2')), face = new T.MeshStandardMaterial({map: t, roughness: .9});
      for (const k of [-1, 1]) {const p = mesh(new T.BoxGeometry(.62, .86, .03), [M.metal, M.metal, M.metal, M.metal, face, face], 0, .5, k * .14, g);p.rotation.x = k * .2;}
      const dress = RT[id] && RT[id].dress ? RT[id].dress(K, g, st) : null;
      group.add(g);g.updateMatrixWorld(true);signs.set(id, {g, dress});
    }
    function dropSign(id) {const s = signs.get(id);if (!s) return;if (s.dress && s.dress.drop) s.dress.drop();group.remove(s.g);signs.delete(id);}
    function signsTick(cam) {
      for (const j of OJ.JOBS) {
        const st = siteOf(j.id);if (!st) continue;const w = toW(st.x, st.s), d = Math.hypot(cam.x - w.x, cam.z - w.z);
        if (!signs.has(j.id) && d < 90) buildSign(j.id);else if (signs.has(j.id) && d > 130) dropSign(j.id);
      }
    }

    // ---------- The job you are on ----------
    let cur = null, pending = null, wp = null;
    const save = OJ.load(store ? store.getItem(OJ.KEY) : null);
    const writeSave = () => {try {store && store.setItem(OJ.KEY, JSON.stringify(save));} catch {}};
    function waypoint(x, s) {if (x === null || x === undefined) {if (wp && ctx.map.waypoint === wp) ctx.map.waypoint = null;wp = null;return;}wp = ctx.map.waypoint = {x, s};}
    // A waypoint the job keeps: it comes back when you have left it behind (the map removes it within 7 m).
    function keepWaypoint(x, s) {const L = here();if (!ctx.map.waypoint && Math.hypot(L.x - x, L.s - s) > 25) waypoint(x, s);}
    function start(id) {
      const j = OJ.job(id), rt = RT[id];if (!j || !rt) return false;
      if (!OJ.inSeason(j)) {ctx.notice(`${j.icon} ${j.name}: only from the 1st to the 24th of December.`, 4);return false;}
      if (cur) stop('switch');if (ctx.stopOld) ctx.stopOld();
      const c = {id, job: j, shift: new OJ.Shift(j), st: {}, objs: new T.Group(), gear: null, sack: 0};group.add(c.objs);
      cur = c;pending = null;waypoint(null);
      if (rt.begin(K, c) === false) {group.remove(c.objs);cur = null;return false;}
      sfx('quest');ctx.notice(`${j.icon} ${j.name} – ${c.st.hello || j.text}`, 7);
      return true;
    }
    function stop(why = 'stop') {
      const c = cur;if (!c) return null;cur = null;
      const rt = RT[c.id];if (rt.end) try {rt.end(K, c, why);} catch (e) {console.error(e);}
      group.remove(c.objs);c.objs.traverse(o => {if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();});
      waypoint(null);gearSet(null);
      const r = c.shift.finish(why);if (!r) return null;
      if (rt.payEnd) r.kr = Math.round(rt.payEnd(K, c, r) ?? r.kr);
      const rec = OJ.record(save, r);writeSave();for (const m of OJ.marks(save)) ctx.mark && ctx.mark(m);
      const what = rt.summary ? rt.summary(K, c, r) : `${r.n} done`;
      if (r.kr > 0) {ctx.earn(r.kr, `${c.job.icon} ${c.job.name}: ${what}${rec.best ? ' – your best' : ''}`);}
      else ctx.notice(`${c.job.icon} ${c.job.name} is over: ${what}.${why === 'switch' ? '' : ' No pay this time.'}`, 5);
      return r;
    }
    // Pay on top while the shift runs (added up, paid at the end).
    const add = (n, kr) => cur && cur.shift.add(n, kr);

    // ---------- Tools: what you hold (first person in the overlay) ----------
    const vm = new T.Group();vm.visible = false;overlay.add(vm);
    const models = {};let gearNow = null, swing = 0, bob = 0, speed = 0, lastPos = null, gun = null, flashT = 0, kickBack = 0;
    const flash = new T.Mesh(new T.ConeGeometry(.02, .07, 8, 1, true), new T.MeshBasicMaterial({color: 0xfff3c4, transparent: true, opacity: .7, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide}));flash.rotation.x = -Math.PI / 2;flash.visible = false;
    function tool(kind) {
      if (models[kind]) return models[kind];const g = new T.Group();
      if (kind === 'r') {const m = W.buildGun(T, AIR);g.add(m);flash.position.set(0, .045, m.userData.muzzle - .02);g.add(flash);}
      else if (kind === 's' || kind === 'm' || kind === 'k') {
        // shovel (s), snow shovel (m), broom (k): a shaft along -z with the head at its end
        mesh(new T.CylinderGeometry(.016, .016, 1.1, 8), M.wood, 0, 0, -.45, g).rotation.x = Math.PI / 2;
        mesh(new T.BoxGeometry(.1, .03, .03), M.dark, 0, 0, .12, g);
        if (kind === 's') {const b = mesh(new T.BoxGeometry(.22, .015, .28), M.steel, 0, -.02, -1.1, g);b.rotation.x = .2;}
        else if (kind === 'm') mesh(new T.BoxGeometry(.5, .3, .02), lib.paint(0x2f6fb3, .5), 0, -.1, -1.02, g);
        else {mesh(new T.BoxGeometry(.4, .06, .08), M.wood, 0, -.03, -1.02, g);mesh(new T.BoxGeometry(.38, .12, .06), M.orange, 0, -.11, -1.02, g);}
      } else if (kind === 'b') {const box = mesh(new T.BoxGeometry(.5, .36, .38), M.card, 0, 0, 0, g);box.userData.box = true;mesh(new T.BoxGeometry(.51, .05, .385), lib.paint(0xc7a46a, .9), 0, .16, 0, g);}
      else if (kind === 't') {mesh(new T.CylinderGeometry(.03, .03, .4, 6), M.wood, 0, -.2, 0, g);for (let i = 0; i < 4; i++) mesh(new T.ConeGeometry(.42 - i * .09, .5, 9), lib.paint(0x1f5a32, .9), 0, .1 + i * .3, 0, g);}
      else if (kind === 'c') {mesh(new T.SphereGeometry(.16, 12, 9), M.orange, 0, 0, 0, g).scale.set(1, .8, 1.5);mesh(new T.SphereGeometry(.1, 10, 8), M.orange, 0, .1, -.22, g);for (const x of [-.05, .05]) mesh(new T.ConeGeometry(.03, .06, 4), M.orange, x, .19, -.22, g);}
      else if (kind === 'f') {mesh(new T.BoxGeometry(.21, .03, .3), M.white, 0, 0, 0, g);mesh(new T.BoxGeometry(.19, .002, .26), M.yellow, 0, .017, 0, g);}
      else if (kind === 'd') {mesh(new T.BoxGeometry(.08, .15, .03), M.dark, 0, 0, 0, g);mesh(new T.PlaneGeometry(.06, .07), new T.MeshBasicMaterial({color: 0x7CFC9A}), 0, .03, .016, g);}
      else if (kind === 'p') {mesh(new T.BoxGeometry(.32, .3, .14), lib.paint(0x23374f, .8), 0, 0, 0, g);mesh(new T.BoxGeometry(.24, .1, .12), M.white, 0, .17, 0, g);}
      g.traverse(o => {o.castShadow = false;});models[kind] = g;return g;
    }
    function gearSet(kind) {
      if (gearNow === kind) return;if (gearNow && models[gearNow]) vm.remove(models[gearNow]);gearNow = kind;if (cur) cur.gear = kind;
      if (kind) vm.add(tool(kind));
      gun = kind === 'r' ? (gun || new W.Gun(AIR)) : gun;if (kind === 'r') gun.refill();
    }
    const HELD = {r: 1, s: 1, m: 1, k: 1};// tools that use R2 (and stop R2 from running)
    function viewmodel(dt, foot) {
      vm.visible = !!gearNow && foot && !menu.open;if (!vm.visible) return;
      bob += dt * (4 + speed * 2.2);const bx = Math.sin(bob) * .006 * Math.min(3, speed), by = -Math.abs(Math.cos(bob)) * .006 * Math.min(3, speed);
      const m = models[gearNow];
      if (gearNow === 'r') {
        const a = gun.aimT, rl = gun.reloadT > 0 ? Math.sin(Math.PI * (1 - gun.reloadT / (AIR.reload + .25))) : 0, k = Math.min(1, gun.kick);
        vm.position.set(.17 * (1 - a) + bx * (1 - a), -.19 + (-.118 + .19) * a + by * (1 - a) - rl * .1, -.62 + .06 * a + k * .03);vm.rotation.set(k * .05 - rl * .5, .09 * (1 - a), rl * .4);
        flash.visible = flashT > 0;
      } else if (gearNow === 's' || gearNow === 'm' || gearNow === 'k') {
        // Shovel: held down to the right; a swing comes over from the right and down in front.
        // (rotation.x > 0 lifts the blade.) A swing: up over the first third, then down hard to the ground in front.
        const k = 1 - clamp(swing, 0, 1), lift = swing > 0 ? (k < .35 ? .8 * k / .35 : .8 - 1.4 * (k - .35) / .65) : 0, push = gearNow !== 's' ? (st.pushing ? Math.sin(performance.now() / 120) * .05 : 0) : 0;
        vm.position.set(.2 + bx - lift * .08, -.3 + by, -.32 + push);vm.rotation.set((gearNow === 's' ? -.1 : -.35) + lift + push, .3 - Math.abs(lift) * .25, -.1);
      } else if (gearNow === 'b') {vm.position.set(bx, -.42 + by, -.55);vm.rotation.set(.05, 0, 0);}
      else if (gearNow === 't') {vm.position.set(.32 + bx, -.85 + by, -.6);vm.rotation.set(-.15, 0, -.2);}
      else if (gearNow === 'c') {vm.position.set(.05 + bx, -.38 + by, -.45);vm.rotation.set(.1, Math.sin(performance.now() / 500) * .1, 0);}
      else {vm.position.set(-.2 + bx, -.3 + by, -.45);vm.rotation.set(.4, .3, 0);}
      if (m) m.visible = true;
    }
    const st = {pushing: false};

    // ---------- Shooting the air rifle (rat hunt) ----------
    const tA = new T.Vector3(), tB = new T.Vector3();
    function fireRifle(dt, input, live) {
      const out = gun.update(dt, live ? {r2: input.r2, l2: input.l2, reload: input.pressed.has('reload') || (input.pressed.has('square') && live.promptFree)} : {}, !!live);
      if (out.started) sfx('click', {gain: .4});if (out.empty) sfx('pistolClick');
      if (!out.shots) return;
      sfx('airgun');flashT = .05;kickBack += .012;
      const cam = ctx.camera, o = cam.getWorldPosition(tA), f = cam.getWorldDirection(tB), sp = W.spreadOf(AIR, {aim: gun.aimT, moving: Math.min(1, speed / 5), stance: P().stance});
      const d = W.inCone({x: f.x, y: f.y, z: f.z}, sp, Math.random(), Math.random()), max = Math.min(70, ctx.blockDist({x: o.x, y: o.y, z: o.z}, d, 70));
      const hit = RT[cur.id].shoot ? RT[cur.id].shoot(K, cur, {x: o.x, y: o.y, z: o.z}, d, max) : false;
      if (!hit && max < 70) puff({x: o.x + d.x * max, y: o.y + d.y * max, z: o.z + d.z * max}, .35, 0xb59a74);
    }
    // ---------- Puffs (a pooled little cloud: smoke for a hit rat, dust for a miss, snow …) ----------
    const puffs = [];
    function puff(p, size = .6, color = 0xffffff) {
      let q = puffs.find(x => x.t <= 0);if (!q && puffs.length < 12) {q = {m: new T.Mesh(new T.IcosahedronGeometry(.5, 1), new T.MeshBasicMaterial({transparent: true, depthWrite: false})), t: 0};group.add(q.m);puffs.push(q);}if (!q) return;
      q.m.position.set(p.x, p.y, p.z);q.m.material.color.setHex(color);q.t = .5;q.size = size;q.m.visible = true;
    }
    function puffsTick(dt) {for (const q of puffs) if (q.t > 0) {q.t -= dt;const k = 1 - q.t / .5;q.m.scale.setScalar(q.size * (.3 + k));q.m.material.opacity = Math.max(0, .85 * (1 - k));q.m.position.y += dt * .4;if (q.t <= 0) q.m.visible = false;}}

    // ---------- The board's list (□ at a board) ----------
    const menuEl = document.createElement('div');menuEl.id = 'ojMenu';menuEl.hidden = true;view.append(menuEl);
    const hudEl = document.createElement('div');hudEl.id = 'ojHud';hudEl.hidden = true;view.append(hudEl);
    const panelEl = document.createElement('div');panelEl.id = 'ojPanel';panelEl.hidden = true;view.append(panelEl);
    const menu = {open: false, sel: 0, stick: false, board: null, items: [],
      show(b) {this.board = b;this.items = [...(cur ? [{stop: true}] : []), ...jobsOf(b.id)];this.sel = cur ? 1 : 0;this.open = true;menuEl.hidden = false;this.render();sfx('click', {gain: .4});},
      close() {this.open = false;menuEl.hidden = true;},
      render() {
        const it = this.items[this.sel] || {}, L = here();let list = '', card = '';
        this.items.forEach((j, i) => {list += `<li class="${i === this.sel ? 'sel' : ''}">${j.stop ? `<small class="leave">STOP</small> ${esc(cur.job.name)}` : `${j.icon} ${esc(j.name)}${OJ.job(j.id) && !OJ.inSeason(j) ? ' <em>December</em>' : save.best[j.id] ? ` <em>best ${save.best[j.id]} kr</em>` : ''}`}</li>`;});
        if (it.stop) card = `<h3>Stop: ${esc(cur.job.name)}</h3><p>You get what you have earned so far (${Math.round(cur.shift.kr)} kr).</p>`;
        else if (it.id) {
          const s = siteOf(it.id), far = s ? Math.round(Math.hypot(s.x - L.x, s.s - L.s)) : null, j = OJ.job(it.id);
          card = `<h3>${it.icon} ${esc(it.name)}</h3><p><b>${esc(it.where)}</b>${far !== null ? ` · ${far < 1000 ? far + ' m' : (far / 1000).toFixed(1) + ' km'} from here` : ''}</p><p>${esc(it.text)}</p><p>Pay: ${esc(it.pay)}${j ? ` · time: ${clock(j.time)}` : ''}</p>`
            + (j ? `<p class="dim">${!OJ.inSeason(j) ? 'Christmas trees are sold from the 1st to the 24th of December.' : `✕ sets a waypoint to the job sign; □ there starts the job.${save.done[it.id] ? ` You have done it ${save.done[it.id]} time${save.done[it.id] === 1 ? '' : 's'}; your best shift: ${save.best[it.id] || 0} kr.` : ''}`}</p>` : `<p class="dim">${it.hint ? esc(it.hint) : it.id === 'taxi' ? '✕ sets a waypoint to the taxi rank at Oslo S (or use the phone in any car).' : it.id === 'bus' || it.id === 'tram' ? '✕ sets a waypoint to the nearest terminus; □ at the blue ring there starts it.' : it.id === 'courier' ? '✕ starts the courier shift now: take a bicycle or a moped.' : '✕ starts the delivery shift now.'}${save.best[it.id] ? ` Your best shift: ${save.best[it.id]} kr.` : ''}</p>`);
        }
        menuEl.innerHTML = `<div class="ar-m"><header>JOBB · ${esc(this.board.meta.name.toUpperCase())}</header><div class="ar-mb"><ul>${list}</ul><section>${card}</section></div><footer>↑↓ choose · ✕ / Space ${it.stop ? 'stop' : 'take the job'} · ○ / C close</footer></div>`;
        const s = menuEl.querySelector('li.sel');if (s && s.scrollIntoView) s.scrollIntoView({block: 'nearest'});
      },
      pick() {
        const it = this.items[this.sel];if (!it) return;this.close();
        if (it.stop) {stop('stop');return;}
        if (it.id === 'delivery') {if (ctx.jobs) ctx.jobs.startDelivery(P());return;}
        if (typeof it.go === 'function') {it.go();return;}// an entry another module put on the boards (the lobby games, issue #257)
        if (ctx.startDrive && (it.id === 'taxi' || OJ.DRIVE.includes(it.id))) {ctx.startDrive(it.id);return;}// the driver jobs (issue #248)
        if (it.id === 'taxi') {if (ctx.openPhone) ctx.openPhone();return;}
        const j = OJ.job(it.id);if (!OJ.inSeason(j)) {ctx.notice('Christmas trees are sold from the 1st to the 24th of December.', 4);return;}
        const s = siteOf(it.id);if (!s) return;pending = it.id;waypoint(s.x, s.s);
        ctx.notice(`${j.icon} ${j.name}: the waypoint shows the way to the job sign (${j.where}). □ there starts the job.`, 6);sfx('beep');
      },
      input(input) {
        const p = input.pressed, y = input.move.y, n = this.items.length;let step = 0;
        if (p.has('up') || (y < -.5 && !this.stick)) step = -1;if (p.has('down') || (y > .5 && !this.stick)) step = 1;this.stick = Math.abs(y) > .5;if (input.mouse && input.mouse.wheel) step = Math.sign(input.mouse.wheel);
        if (step) {this.sel = (this.sel + step + n) % n;this.render();sfx('click', {gain: .2});}
        if (p.has('cross') || p.has('enter')) this.pick();else if (p.has('circle') || p.has('options') || p.has('square')) this.close();
        input.move.x = input.move.y = 0;input.look.x = input.look.y = 0;if (input.mouse) input.mouse.dx = input.mouse.dy = 0;input.r2 = input.l2 = 0;
        for (const k of ['cross', 'square', 'circle', 'triangle', 'up', 'down', 'left', 'right', 'reload', 'options', 'l3', 'touchpad', 'phone']) p.delete(k);
      }};
    // ---------- HUD ----------
    let hudKey = '';
    function drawHud() {
      let html = '';
      if (cur) {const rt = RT[cur.id], s = cur.shift, line = rt.hud ? rt.hud(K, cur) : '';html = `<b>${cur.job.icon} ${esc(cur.job.name)}</b>${line ? `<span>${line}</span>` : ''}<small>${s.n} · ${Math.round(s.kr)} kr · ${s.timeUp ? 'time is up' : clock(s.left) + ' left'}${cur.gear === 'r' && gun ? ` · ${gun.reloading ? 'reloading' : `${gun.mag} / 10 pellets`}` : ''}</small>`;}
      else if (pending) {const j = OJ.job(pending);html = `<b>${j.icon} ${esc(j.name)}</b><small>Go to the job sign (${esc(j.where)}): □ there starts the job</small>`;}
      if (html !== hudKey) {hudKey = html;hudEl.innerHTML = html;hudEl.hidden = !html;}
    }

    // ---------- Others: their tools and sacks ----------
    const remoteGear = new Map();
    const hang = (parent, obj, pos, rot) => {obj.position.set(...pos);obj.rotation.set(...rot);parent.add(obj);return obj;};
    function remoteModel(g) {
      const m = g === 'r' ? W.buildGun(T, AIR) : tool(g).clone();m.traverse(o => {o.castShadow = true;});return m;
    }
    function remotesTick(remotes) {
      const seen = new Set();
      for (const r of remotes || []) {
        const o = r.st && r.st.oj;if (!o || !r.av || !r.av.joints) continue;seen.add(r.id);
        let e = remoteGear.get(r.id);const key = `${o.g || ''}:${Math.min(10, o.n | 0)}`;
        if (e && e.av === r.av && e.key === key) continue;
        if (e) e.parts.forEach(p => p.parent && p.parent.remove(p));
        const J = r.av.joints, parts = [];
        if (o.g === 'r') parts.push(hang(J.R.el, remoteModel('r'), [0, -.28, -.02], [-Math.PI / 2, 0, 0]));
        else if (o.g === 's' || o.g === 'm' || o.g === 'k') parts.push(hang(J.R.el, remoteModel(o.g), [0, -.3, 0], [-.3, 0, 0]));
        else if (o.g) parts.push(hang(J.R.el, remoteModel(o.g), [0, -.32, -.12], [0, 0, 0]));
        if (o.n > 0) {const sack = new T.Mesh(new T.SphereGeometry(.12 + Math.min(10, o.n) * .012, 10, 8), lib.paint(0x8a7a52, .95));sack.scale.y = 1.25;parts.push(hang(J.L.el, sack, [0, -.42, 0], [0, 0, 0]));}
        remoteGear.set(r.id, {av: r.av, key, parts});
      }
      for (const [id, e] of remoteGear) if (!seen.has(id)) {e.parts.forEach(p => p.parent && p.parent.remove(p));remoteGear.delete(id);}
    }

    // ---------- The kit every job's runtime gets ----------
    const K = {T, lib, M, ctx, OJ, AIR, W, group, mesh, tex, toW, toL, yAt, rotY, dirW, here, distL, sfx, puff, add, waypoint, keepWaypoint, gearSet, clock, esc, panelEl, onePoster,
      get gun() {return gun;}, get speed() {return speed;}, get gearNow() {return gearNow;}, get swing() {return swing;}, set swing(v) {swing = v;}, st, data: DATA.jobs, stop, save, finishSoon: why => {if (cur) cur.endWhy = why;},
      // A sound from a place: quieter further away (nothing beyond max).
      sfxAt: (name, w, max = 40, gain = 1) => {const c = ctx.camera.position, d = Math.hypot(w.x - c.x, w.z - c.z);if (d < max) sfx(name, {gain: gain * Math.max(.08, 1 - d / max)});},
      avatars: () => ctx.avatars,
      // A walking person from GameAvatars (an NPC for the jobs: customers, people on the square).
      npc(seed, name, shirt) {const av = ctx.avatars.avatar(seed % 12, name, shirt);group.add(av.group);return av;},
      dropNpc(av) {if (!av) return;group.remove(av.group);av.dispose();}};
    for (const id of Object.keys(RT)) if (RT[id].init) RT[id].init(K);

    // ---------- □ prompts: the board, the job's start, what the job asks for ----------
    function prompt(pl) {
      if (pl.mode !== 'foot' && !(cur && RT[cur.id].anyMode)) return null;
      if (cur) {const p = RT[cur.id].prompt ? RT[cur.id].prompt(K, cur, pl) : null;if (p) return p;}
      if (pl.mode !== 'foot') return null;
      const b = boardAt(pl);if (b) return {text: `□ Job board: ${b.meta.name}`, act: () => menu.show(b)};
      const L = toL(pl.x, pl.z);
      for (const j of OJ.JOBS) {
        const s = siteOf(j.id);if (!s || (cur && cur.id === j.id) || Math.hypot(s.x - L.x, s.s - L.s) > (s.r || 2.6)) continue;
        if (!OJ.inSeason(j)) return {text: `${j.icon} ${j.name}: back in December`, act: () => ctx.notice('Christmas trees are sold from the 1st to the 24th of December.', 3)};
        return {text: `□ ${cur ? 'Switch to' : 'Start'}: ${j.icon} ${j.name} (${j.pay})`, act: () => start(j.id)};
      }
      return null;
    }
    // ---------- Buttons that a job's panel owns (the musician, the hot dog stand), and the board's list ----------
    function input(dt, inp) {
      if (menu.open) {menu.input(inp);return true;}
      if (cur && RT[cur.id].input) return RT[cur.id].input(K, cur, dt, inp);
      return false;
    }
    // ---------- Every frame ----------
    let hudT = 0, boardT = 0;
    function update(dt, inp, env = {}) {
      const pl = P(), foot = pl.mode === 'foot', cam = ctx.camera.position;
      {const x = pl.x, z = pl.z;if (lastPos && dt > 0) speed += (Math.min(12, Math.hypot(x - lastPos.x, z - lastPos.z) / dt) - speed) * Math.min(1, dt * 8);lastPos = {x, z};}
      if ((boardT -= dt) <= 0) {boardT = .5;boardsTick(.5, cam);signsTick(cam);}
      if (cur) {
        const rt = RT[cur.id], live = foot && !menu.open && !env.blocked ? env : null;
        if (cur.shift.tick(dt)) {if (rt.timeUp) rt.timeUp(K, cur);else cur.endWhy = 'time';}
        if (cur.gear === 'r' && foot) fireRifle(dt, inp, live);
        else if (HELD[cur.gear] && foot) {swing = Math.max(0, swing - dt * 2.4);if (live && inp.r2 > .55 && cur.gear === 's' && swing <= 0) {swing = 1;sfx('swish', {gain: .6});cur.st.swingAt = .2;}}
        st.pushing = !!(live && inp.r2 > .4 && (cur.gear === 'm' || cur.gear === 'k'));
        if (cur.st.swingAt !== undefined) {cur.st.swingAt -= dt;if (cur.st.swingAt <= 0) {delete cur.st.swingAt;if (rt.swing) rt.swing(K, cur);}}
        rt.tick(K, cur, dt, inp, live);
        if (cur && cur.endWhy) {const why = cur.endWhy;stop(why);}
      } else if (pending) {const s = siteOf(pending);if (s) keepWaypoint(s.x, s.s);}
      if (kickBack > 0 && ctx.kick) {const r = Math.min(kickBack, dt * (.5 + kickBack * 9));kickBack -= r;ctx.kick(r, 0);}
      flashT = Math.max(0, flashT - dt);puffsTick(dt);
      for (const id of Object.keys(RT)) if (RT[id].always) RT[id].always(K, dt);
      viewmodel(dt, foot);
      remotesTick(env.remotes);
      if ((hudT -= dt) <= 0) {hudT = .2;drawHud();}
    }
    const poi = () => {
      legend();
      return [...boards.map(b => ({x: b.x, s: b.s, color: '#c99a1a', label: `Job board: ${b.meta.name}`, glyph: b.kind === 'screen' ? '📺' : '📋', zoomLabel: 1.5})),
        ...(cur || pending ? [(id => {const s = siteOf(id), j = OJ.job(id);return s ? {x: s.x, s: s.s, color: '#c99a1a', label: `${j.name} (job)`, glyph: j.icon} : null;})(cur ? cur.id : pending)].filter(Boolean) : [])];
    };
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.oddjobs-legend')) return;
      const s = document.createElement('span');s.className = 'oddjobs-legend';s.innerHTML = '<i class="lg" style="background:#c99a1a"></i>Job boards: posters and screens with odd jobs (□ there)';box.insertBefore(s, box.querySelector('small'));
    }
    function localState() {if (!cur) return null;return {oj: {k: cur.id, g: cur.gear || '', n: cur.sack || 0}};}
    // A shift of another job (delivery, taxi and the driver jobs, issue #248) goes into the same record: the best shift, the count.
    function recordOther(r) {if (!r || !r.id) return null;const rec = OJ.record(save, {id: r.id, n: r.n | 0, kr: Math.round(r.kr) || 0});writeSave();for (const m of OJ.marks(save)) ctx.mark && ctx.mark(m);return rec;}
    return {group, ctx, poi, prompt, input, update, localState, stop, start, menu, boards, save, recordOther,
      holdsGun: id => {const e = remoteGear.get(id);return !!e && e.key[0] === 'r';},
      get cur() {return cur;}, get pending() {return pending;},
      get armed() {return !!cur && !!HELD[cur.gear] && P().mode === 'foot';},
      get zoom() {return cur && cur.gear === 'r' && gun ? 1 + (AIR.zoom - 1) * gun.aimT : 1;},
      get slow() {return cur && cur.gear === 'b' ? .8 : 1;},
      get viewVisible() {return vm.visible;},
      get busy() {return menu.open || !!(cur && RT[cur.id].busy && RT[cur.id].busy(K, cur));},
      debug: {K, RT, siteOf, buildBoard, boardAt, get gun() {return gun;}}};
  }

  // =====================================================================================================================
  // The two rat jobs by Akerselva: holes and bushes along both banks, rats from OddJobs.RatPack, drawn as instances.
  // =====================================================================================================================
  const RAT = {
    // The holes along a stretch of the river (both banks, every ~6 m, 1.2–3.2 m from the water, on dry ground you can stand on).
    holes(K, t0, t1, seed) {
      const R = K.ctx.kayak.riverModel, G = root.SURROUNDINGS ? root.SURROUNDINGS.ground : 0, out = [];let a = seed;const rnd = () => {a = (a * 1664525 + 1013904223) >>> 0;return a / 4294967296;};
      const RP = root.RIVER_PATH, path = [];if (RP) for (let i = 0; i + 1 < RP.pts.length; i += 2) path.push([RP.pts[i], RP.pts[i + 1]]);
      const c0 = R.at(t0), c1 = R.at(t1), near = path.filter(p => Math.hypot(p[0] - c0.x, p[1] - c0.s) + Math.hypot(p[0] - c1.x, p[1] - c1.s) < (t1 - t0) * 1.6 + 60);
      for (let t = t0; t <= t1; t += 6) for (const side of [-1, 1]) {
        const c = R.at(t + rnd() * 4), half = side < 0 ? c.wl : c.wr, d = half + 1.2 + rnd() * 2, x = c.x - c.ds * side * d, s = c.s + c.dx * side * d;
        if (near.some(p => Math.hypot(p[0] - x, p[1] - s) < 2.2)) continue;
        const w = K.toW(x, s), y = K.yAt(w.x, w.z), water = G + c.level;
        if (y < water + .25 || y > water + 4) continue;
        if (K.ctx.clear && !K.ctx.clear(w.x, w.z)) continue;
        out.push({x, s, w, y, bush: rnd() < .3, k: rnd()});
      }
      return out;
    },
    // The rat model: a body, a head with a pointed nose, ears and a long tail (grey-brown and pink), as two instanced meshes.
    geos(T) {
      if (RAT._g) return RAT._g;
      const merge = list => {
        const pos = [], nor = [], idx = [];let base = 0;
        for (const [geo, mat] of list) {const g = geo.toNonIndexed ? geo.clone() : geo;g.applyMatrix4(mat);const p = g.attributes.position, n = g.attributes.normal, ix = g.index;for (let i = 0; i < p.count; i++) {pos.push(p.getX(i), p.getY(i), p.getZ(i));nor.push(n.getX(i), n.getY(i), n.getZ(i));}if (ix) for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));else for (let i = 0; i < p.count; i++) idx.push(base + i);base += p.count;}
        const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));g.setIndex(idx);g.userData.keep = true;return g;
      };
      const m4 = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
      // The rat faces +z (its nose), origin on the ground under its belly.
      const body = merge([[new T.SphereGeometry(.07, 10, 8), m4(0, .065, 0, 1, .85, 1.7)], [new T.SphereGeometry(.045, 9, 7), m4(0, .075, .12, 1, .9, 1.25)], [new T.ConeGeometry(.026, .06, 7), m4(0, .07, .18, 1, 1, 1, Math.PI / 2)]]);
      const pink = merge([[new T.CylinderGeometry(.008, .003, .2, 5), m4(0, .05, -.2, 1, 1, 1, -1.25)], [new T.SphereGeometry(.018, 7, 5), m4(-.03, .115, .1, 1, 1, .4)], [new T.SphereGeometry(.018, 7, 5), m4(.03, .115, .1, 1, 1, .4)],
        [new T.SphereGeometry(.006, 5, 4), m4(0, .07, .21)]]);
      RAT._g = {body, pink};return RAT._g;
    },
    // Build the holes, bushes and the rats' instanced meshes for a pack.
    scene(K, c, holes, maxRats = 24) {
      const {T, M, lib} = K, G = c.objs, g = RAT.geos(T);
      const mound = new T.InstancedMesh(new T.CylinderGeometry(.13, .36, .12, 12), lib.paint(0x5a4632, .95), holes.length), hole = new T.InstancedMesh(new T.CircleGeometry(.11, 12), new T.MeshBasicMaterial({color: 0x120d08}), holes.length);
      const bushes = holes.filter(h => h.bush), bush = new T.InstancedMesh(new T.IcosahedronGeometry(.55, 2), lib.paint(0x3d5e2c, .95), Math.max(1, bushes.length * 2));
      const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sc = new T.Vector3();
      holes.forEach((h, i) => {
        m.compose(v.set(h.w.x, h.y + .04, h.w.z), q.identity(), sc.set(1, 1, 1));mound.setMatrixAt(i, m);
        m.compose(v.set(h.w.x, h.y + .102, h.w.z), q.setFromEuler(e.set(-Math.PI / 2, 0, 0)), sc.set(1, 1, 1));hole.setMatrixAt(i, m);
      });
      let k = 0;for (const h of bushes) for (let j = 0; j < 2; j++) {m.compose(v.set(h.w.x + (j ? .4 : -.35), h.y + .25 + j * .08, h.w.z + (j ? -.3 : .25)), q.setFromEuler(e.set(h.k * 3, j, 0)), sc.set(1 + h.k * .4, .75, 1.1));bush.setMatrixAt(k++, m);}
      bush.count = k;for (const o of [mound, hole, bush]) {o.instanceMatrix.needsUpdate = true;o.castShadow = o !== hole;o.receiveShadow = true;G.add(o);}
      const body = new T.InstancedMesh(g.body, M.fur, maxRats), pink = new T.InstancedMesh(g.pink, M.pink, maxRats), stars = new T.InstancedMesh(new T.OctahedronGeometry(.035), new T.MeshBasicMaterial({color: 0xffe14d}), maxRats * 3);
      for (const o of [body, pink, stars]) {o.count = 0;o.frustumCulled = false;G.add(o);}body.castShadow = true;
      return {body, pink, stars, m, q, e, v, sc};
    },
    // Place the visible rats (run: a little hop; stunned: on its back with stars).
    draw(K, c, pack, S) {
      const {m, q, e, v, sc} = S, now = performance.now() / 1000;let n = 0, ns = 0;
      pack.rats.forEach((r, i) => {
        if (!pack.visible(i)) return;
        const w = K.toW(r.x, r.s), y = K.yAt(w.x, w.z), hop = r.speed > 1 ? Math.abs(Math.sin(now * 18 + i)) * .03 : 0, yaw = K.rotY(r.yaw);
        if (r.mode === 'stunned') {
          m.compose(v.set(w.x, y + .02, w.z), q.setFromEuler(e.set(0, yaw, 2.6)), sc.set(1, 1, 1));
          for (let j = 0; j < 3; j++) {const a = now * 4 + j * 2.1;const ms = new K.T.Matrix4().compose(new K.T.Vector3(w.x + Math.cos(a) * .12, y + .25, w.z + Math.sin(a) * .12), q.clone().setFromEuler(new K.T.Euler(a, a, 0)), sc.clone().set(1, 1, 1));S.stars.setMatrixAt(ns++, ms);}
        } else m.compose(v.set(w.x, y + hop, w.z), q.setFromEuler(e.set(r.speed > 1 ? -.08 : 0, yaw, 0)), sc.set(1, 1, 1));
        S.body.setMatrixAt(n, m);S.pink.setMatrixAt(n, m);n++;
      });
      S.body.count = S.pink.count = n;S.stars.count = ns;S.body.instanceMatrix.needsUpdate = S.pink.instanceMatrix.needsUpdate = S.stars.instanceMatrix.needsUpdate = true;
    },
    worldOf(K, r) {const w = K.toW(r.x, r.s);return {x: w.x, y: K.yAt(w.x, w.z) + .07, z: w.z};},
    // Squeaks and the like, from where the rat is.
    events(K, c, pack, ev) {for (const x of ev) {const r = pack.rats[x.i];if (x.kind === 'squeak' || x.kind === 'wake' || (x.kind === 'out' && Math.random() < .35)) K.sfxAt('squeak', K.toW(r.x, r.s), 30, x.kind === 'out' ? .5 : 1);}}
  };
  const startOf = (K, key) => {const d = K.data[key];return d ? {x: d.start[0], s: d.start[1], yaw: d.yaw || 0} : null;};
  RT['rat-rifle'] = {
    site: K => startOf(K, 'rat-rifle'),
    begin(K, c) {
      const d = K.data['rat-rifle'], home = startOf(K, 'rat-rifle'), holes = RAT.holes(K, d.t[0], d.t[1], 225).filter(h => K.distL(h, home) < 95);// within reach of the startif (holes.length < 8) {K.ctx.notice('The river bank is not ready here yet – try again in a moment.', 3);return false;}
      c.st.holes = holes;c.st.pack = new K.OJ.RatPack({holes, n: 11, maxOut: 6, fear: 6});c.st.S = RAT.scene(K, c, holes);c.st.home = startOf(K, 'rat-rifle');
      K.gearSet('r');c.st.hello = 'You got an air rifle. Rats come out of their holes and bushes on both banks: R2 shoots, L2 aims, □ / R reloads. Two minutes!';
    },
    shoot(K, c, o, d, max) {
      const pack = c.st.pack;let best = -1, bt = max + .3;
      pack.rats.forEach((r, i) => {
        if (!pack.visible(i) || r.mode === 'stunned') return;const p = RAT.worldOf(K, r), mx = p.x - o.x, my = p.y - o.y, mz = p.z - o.z, t = mx * d.x + my * d.y + mz * d.z;if (t < 0 || t > bt) return;
        const qx = mx - d.x * t, qy = my - d.y * t, qz = mz - d.z * t;if (qx * qx + qy * qy + qz * qz < .17 * .17) {bt = t;best = i;}
      });
      if (best < 0) return false;
      const p = RAT.worldOf(K, pack.rats[best]);pack.hit(best, 'rifle');K.puff(p, .45, 0xf4f4f4);K.sfxAt('squeak', p, 60, 1);K.sfx('puff', {gain: .6});K.add(1, 25);c.st.hits = (c.st.hits || 0) + 1;
      setTimeout(() => {if (c.st.pack === pack) pack.spawn();}, 2500 + Math.random() * 3000);
      return true;
    },
    tick(K, c, dt) {
      const L = K.here(), pack = c.st.pack;RAT.events(K, c, pack, pack.step(dt, [L]));RAT.draw(K, c, pack, c.st.S);
      if (K.distL(L, c.st.home) > 140) {K.ctx.notice('You left the river: the rat hunt is over.', 4);c.endWhy = 'left';}
    },
    timeUp(K, c) {c.endWhy = 'time';},
    payEnd: (K, c, r) => K.OJ.PAY.ratRifle(r.n),
    summary: (K, c, r) => `${r.n} rat${r.n === 1 ? '' : 's'}${r.n >= 10 ? ' (+50 kr for ten or more)' : ''}`,
    hud: (K, c) => `${c.st.pack.out} rat${c.st.pack.out === 1 ? '' : 's'} out now · shoot along both banks`
  };
  RT['rat-shovel'] = {
    site: K => startOf(K, 'rat-shovel'),
    // Rotte-Ragnar's cargo bike with a big box: the sack goes in here.
    dress(K, g) {
      const {T, M, lib, mesh} = K, bike = new T.Group();bike.position.set(1.4, 0, .4);g.add(bike);
      mesh(new T.BoxGeometry(.85, .7, 1.0), lib.paint(0x1e5f8a, .5), 0, .75, .35, bike);
      const t = K.tex(256, 128, c2 => {c2.fillStyle = '#1e5f8a';c2.fillRect(0, 0, 256, 128);c2.fillStyle = '#fff';c2.font = '900 34px Arial Black, Arial';c2.textAlign = 'center';c2.fillText('ROTTE-', 128, 48);c2.fillText('RAGNAR', 128, 88);c2.font = '16px Arial';c2.fillText('skadedyrkontroll', 128, 116);});
      for (const x of [-.427, .427]) {const s = mesh(new T.PlaneGeometry(.95, .6), new T.MeshStandardMaterial({map: t, roughness: .6}), x, .75, .35, bike);s.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;}
      for (const z of [.6, .1]) for (const x of [-.38, .38]) {const w = mesh(new T.TorusGeometry(.2, .035, 6, 16), M.dark, x, .2, z, bike);w.rotation.y = Math.PI / 2;}
      mesh(new T.CylinderGeometry(.02, .02, .9, 6), M.metal, 0, .6, -.5, bike).rotation.x = .5;const wb = mesh(new T.TorusGeometry(.28, .035, 6, 18), M.dark, 0, .28, -.85, bike);wb.rotation.y = Math.PI / 2;
      mesh(new T.BoxGeometry(.25, .06, .1), M.dark, 0, .95, -.25, bike);mesh(new T.BoxGeometry(.5, .04, .04), M.metal, 0, 1.05, -.75, bike);
      return {bike};
    },
    begin(K, c) {
      const d = K.data['rat-shovel'], home = startOf(K, 'rat-shovel'), holes = RAT.holes(K, d.t[0], d.t[1], 77).filter(h => K.distL(h, home) < 110);// a short walk from the cargo bikeif (holes.length < 8) {K.ctx.notice('The river bank is not ready here yet – try again in a moment.', 3);return false;}
      c.st.pack = new K.OJ.RatPack({holes, n: 12, maxOut: 6, fear: 3.5, run: 2.8});c.st.S = RAT.scene(K, c, holes);c.st.home = startOf(K, 'rat-shovel');c.sack = 0;c.st.delivered = 0;
      K.gearSet('s');c.st.hello = 'Find the rats (listen for squeaks) and sneak up (crouch: ○), R2 swings the shovel – they are fast (run: L3 / Shift). □ puts a knocked-out rat in the sack; bring it back to the cargo bike.';
    },
    swing(K, c) {
      const pl = K.ctx.player, L = K.here(), f = K.ctx.camera.getWorldDirection(new K.T.Vector3()), fl = K.toL(pl.x + f.x, pl.z + f.z), fx = fl.x - L.x, fs = fl.s - L.s, fn = Math.hypot(fx, fs) || 1;
      const pack = c.st.pack;let hit = false;
      pack.rats.forEach((r, i) => {
        if (!pack.visible(i) || r.mode === 'stunned') return;const dx = r.x - L.x, ds = r.s - L.s, d = Math.hypot(dx, ds);if (d > 2.2 || d < .05) return;
        if ((dx * fx + ds * fs) / (d * fn) < .45) return;pack.hit(i, 'shovel');hit = true;K.sfxAt('squeak', K.toW(r.x, r.s), 20, 1);
      });
      if (hit) K.sfx('bonk');
    },
    prompt(K, c, pl) {
      const L = K.toL(pl.x, pl.z), pack = c.st.pack;
      if (K.distL(L, c.st.home) < 3 && c.sack > 0) return {text: `□ Put the sack in Rotte-Ragnar's box (${c.sack} rat${c.sack === 1 ? '' : 's'}: ${K.OJ.PAY.ratShovel(c.sack)} kr)`, act: () => {K.add(c.sack, K.OJ.PAY.ratShovel(c.sack));c.st.delivered += c.sack;c.sack = 0;K.sfx('dump');K.ctx.notice('The rats go in the box. Ragnar nods: "Fler!" (More!)', 3);}};
      let best = -1, bd = 1.8;pack.rats.forEach((r, i) => {if (r.mode !== 'stunned') return;const d = Math.hypot(r.x - L.x, r.s - L.s);if (d < bd) {bd = d;best = i;}});
      if (best >= 0) return c.sack >= 10 ? {text: 'The sack is full (10) – take it to the cargo bike', act: () => {}} : {text: `□ Put the rat in the sack (${c.sack + 1} / 10)`, act: () => {if (pack.take(best)) {c.sack++;K.sfx('scrape', {gain: .5});setTimeout(() => {if (c.st.pack === pack) pack.spawn();}, 3000);}}};
      return null;
    },
    tick(K, c, dt) {
      // They hear you late when you sneak (crouch: ○): 3.5 m standing, 2 m crouching.
      const L = K.here(), pack = c.st.pack;pack.fear = K.ctx.player.stance === 'stand' ? 3.5 : 2;RAT.events(K, c, pack, pack.step(dt, [L]));RAT.draw(K, c, pack, c.st.S);
      if (c.sack > 0 || c.shift.n) K.keepWaypoint(c.st.home.x, c.st.home.s);
      if (K.distL(L, c.st.home) > 160) {K.ctx.notice('You left the river: the rat catching is over.', 4);c.endWhy = 'left';}
    },
    timeUp(K, c) {c.endWhy = 'time';},
    summary: (K, c, r) => `${r.n} rat${r.n === 1 ? '' : 's'} delivered${c.sack ? ` (${c.sack} still in the sack: Ragnar does not pay for those)` : ''}`,
    hud: (K, c) => c.sack >= 10 ? 'The sack is full: bring it to the cargo bike' : c.sack ? `${c.sack} in the sack – bring them to the cargo bike (□)` : 'Find the rats, R2 swings the shovel'
  };
  root.GameOddJobs = {create, RT, RAT, AIR, startOf};
})(typeof window === 'undefined' ? globalThis : window);

/* Pub games and quiz night (issue #256, ideas 34 and 35). Browser part; the rules are pub-games.js (PubGames), the questions
 * quiz-data.js (QUIZ), the rooms and their game spots game-places.js (the pub layout's extras.games).
 *
 * GamePubGames.create({T, scene, places, audio, store, now() (ms, the lobby clock), peers() (the lobby's remotes), lobby(),
 *   play(game) (game-main's startMinigame), earn(kr, why)}) -> a minigame for game-main:
 *   {start(p), update(dt, inp, camera), stop(), net(), tickRemote(dt, player), poi(), name, stations, test}
 * Places: darts at Oche (three boards), Lincoln Sports Bar and Den Glade Munk; shuffleboard at Lincoln and Den Glade Munk;
 * bowling at Billy Bob's (two lanes); quiz night at Lincoln and Den Glade Munk.
 * The moving things (the board's face and the darts, the pins and the ball, the weights and the table's markings, the quiz
 * screen) are made when you walk into the pub and freed when you leave it.
 * Online: st.golf = ['pg', station key, kind, turns taken, joined at, score text, last throw, throw count]; players at the same
 * board, lane or table take turns (the fewest turns goes first); others' throws are shown from 'last' (the same rules give the
 * same roll). The quiz: the round is picked from the lobby code, the pub and the clock, so everyone there gets the same.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GamePubGames = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r4 = v => Math.round(v * 1e4) / 1e4;
  const PERIOD = 240;// a quiz round starts every 4 minutes (lobby clock)
  const NAMES = {d: 'Darts', b: 'Bowling', s: 'Shuffleboard', q: 'Quiz night'};
  function create(o) {
    const W = typeof window === 'undefined' ? globalThis : window, PG = W.PubGames, {T, places} = o;
    if (!PG || !places || !T) return null;
    const Q = PG.decode(W.QUIZ || ''), audio = o.audio, sfx = (n, x) => audio && audio.sfx && audio.sfx(n, x);
    const nowS = () => (o.now ? o.now() : Date.now()) / 1000, store = o.store || null;
    let save = PG.readSave(store);const persist = () => {try {if (store) store.setItem(PG.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};
    const V = (x, y, z) => new T.Vector3(x, y, z);

    // ---------------- The stations (a board, a lane, a table, a screen) in each pub ----------------
    const stations = [], byPlace = new Map();
    function station(P, k, g, i) {
      const F = P.F, nrm = d => {const n = Math.hypot(d[0], d[2]) || 1;return [d[0] / n, 0, d[2] / n];};
      let O, fw, stand, lane = null;
      if (k === 'd' || k === 'q') {const nw = nrm(F.dir(g.n[0], g.n[1])), off = k === 'd' ? .015 : .012;O = F.W3(g.a + g.n[0] * off, g.b + g.n[1] * off, g.y);fw = [-nw[0], 0, -nw[2]];stand = k === 'd' ? g.at : {a: g.a + g.n[0] * 2.6, b: g.b + g.n[1] * 2.6};}
      else if (k === 'b') {lane = g;O = F.W3(g.a, g.foul, .02);fw = nrm(F.dir(0, 1));stand = {a: g.a, b: g.foul - .55};}
      else {O = F.W3(g.a, g.b0, g.y);fw = nrm(F.dir(0, 1));stand = g.at;}
      const rt = [-fw[2], 0, fw[0]], yaw = Math.atan2(-fw[0], -fw[2]);
      // a point in the station's frame: x to the right, y up, d forward (along the lane / table, into the board)
      const toW = (x, y, d) => V(O[0] + rt[0] * x + fw[0] * d, O[1] + y, O[2] + rt[2] * x + fw[2] * d);
      const S = {P, k, g, i, key: `${P.id}:${k}${i}`, O, fw, rt, yaw, toW, stand, lane, len: lane ? lane.head - lane.foul : 0, built: null,
        name: k === 'b' ? `Lane ${i + 1}` : k === 'd' ? (P.lay.extras.games.filter(x => x.k === 'd').length > 1 ? `Board ${i + 1}` : 'The dart board') : k === 's' ? 'The shuffleboard table' : 'The quiz screen'};
      return S;
    }
    for (const P of places.places()) {
      const G = P.lay && P.lay.extras && P.lay.extras.games;if (!G || !G.length) continue;
      const list = [];
      for (const g of G) {if (g.k === 'b') g.lanes.forEach((l, i) => list.push(station(P, 'b', l, i)));else list.push(station(P, g.k, g, g.i || 0));}
      stations.push(...list);byPlace.set(P.id, {P, list, built: false});
      // the room's prompt hook (asked first while you are inside): a game spot near you
      const prev = P.prompt;
      P.prompt = (pl, place, ab) => near(list, ab) || (typeof prev === 'function' ? prev(pl, place, ab) : null);
    }
    function near(list, {a, b}) {
      for (const S of list) {
        const st = S.stand, d = Math.hypot(a - st.a, b - st.b);
        if (S.k === 'b' ? Math.abs(a - S.g.a) < .7 && b > 2.6 && b < S.g.foul : S.k === 'q' ? d < 2.4 : d < 1.1) {
          const ps = peersAt(S.key).length, who = ps ? ` (${ps} playing)` : '';
          const text = S.k === 'd' ? `□ Play darts: 301${who}` : S.k === 'b' ? `□ Bowl on lane ${S.i + 1}: ten frames${who}` : S.k === 's' ? `□ Play shuffleboard: first to 15${who}` : `□ Join the quiz: 8 questions, ${quizWhen()}`;
          return {text, act: () => {pending = S;if (o.play) o.play(game);}};
        }
      }
      return null;
    }
    const quizWhen = () => {const t = nowS(), p = PG.phaseAt(t, Math.floor(t / PERIOD) * PERIOD);return p.q < 3 && p.phase !== 'board' && p.phase !== 'over' ? 'a round is on now' : `the next round in ${fmt(PERIOD - t % PERIOD)}`;};
    const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

    // ---------------- Online ----------------
    const readNet = a => Array.isArray(a) && a[0] === 'pg' && typeof a[1] === 'string' ? {key: a[1], kind: a[2], n: +a[3] || 0, at: +a[4] || 0, total: String(a[5] || ''), last: String(a[6] || ''), seq: +a[7] || 0} : null;
    function peersAt(key) {const out = [];for (const r of (o.peers ? o.peers() : [])) {const g = readNet(r.st && r.st.golf);if (g && g.key === key) out.push({id: r.id, name: r.name || 'A player', ...g});}return out;}
    const seen = new Map();// remote id -> {seq, t}: when they last threw (a player who does nothing for 45 s on their turn is skipped)

    // ---------------- Shared looks (made once, small) ----------------
    const mk = p => {const m = new T.MeshStandardMaterial(p);m.userData.noSnow = true;return m;};
    let looks = null;
    function getLooks() {
      if (looks) return looks;
      const pin = [[0, 0], [.026, 0], [.038, .03], [.055, .09], [.0605, .13], [.055, .17], [.036, .22], [.026, .25], [.03, .29], [.032, .32], [.026, .36], [.012, .378], [0, .381]].map(([x, y]) => new T.Vector2(x, y));
      const dart = new T.CylinderGeometry(.0035, .0012, .11, 6);dart.rotateX(Math.PI / 2);dart.translate(0, 0, .055);
      const flight = new T.BoxGeometry(.03, .0008, .028);flight.translate(0, 0, .1);const f2 = flight.clone();f2.rotateZ(Math.PI / 2);
      looks = {pinGeo: new T.LatheGeometry(pin, 12), pinMat: mk({color: 0xf6f3ee, roughness: .3}), ballGeo: new T.SphereGeometry(PG.BALL_R, 20, 14), ballMat: mk({color: 0x1d3f8f, roughness: .2, metalness: .1}),
        dartGeo: dart, flightGeo: [flight, f2], dartMat: mk({color: 0x9aa3ad, metalness: .7, roughness: .3}), flightMat: [mk({color: 0xd32f2f, roughness: .6}), mk({color: 0x1e88e5, roughness: .6}), mk({color: 0xfdd835, roughness: .6})],
        weightGeo: new T.CylinderGeometry(PG.TABLE.r, PG.TABLE.r, .02, 16), weightMat: mk({color: 0xffffff, roughness: .35, metalness: .6}),
        markMat: new T.MeshBasicMaterial({color: 0xff2d2d}), guideMat: new T.MeshBasicMaterial({color: 0xffe082, transparent: true, opacity: .45, depthWrite: false}), board: null, table: null};
      return looks;
    }
    function canvasTex(w, h, draw, keep) {
      const c = document.createElement('canvas');c.width = w;c.height = h;draw(c.getContext('2d'), w, h);const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;if (keep) t.userData.keepCanvas = true;return t;
    }
    // the dart board's face, drawn once: numbers, the 20 segments, trebles, doubles, the bulls (radii from PG.BOARD)
    function boardTex() {
      const L = getLooks();if (L.board) return L.board;
      L.board = canvasTex(512, 512, (g, w) => {
        const B = PG.BOARD, k = w / 2 / B.edge, c = w / 2, ring = (r0, r1, a0, a1, col) => {g.beginPath();g.arc(c, c, r1 * k, a0, a1);g.arc(c, c, r0 * k, a1, a0, true);g.closePath();g.fillStyle = col;g.fill();};
        g.fillStyle = '#141414';g.beginPath();g.arc(c, c, c, 0, Math.PI * 2);g.fill();
        for (let s = 0; s < 20; s++) {
          const a0 = (s * 18 - 9 - 90) * Math.PI / 180, a1 = a0 + 18 * Math.PI / 180, even = s % 2 === 0;
          ring(B.bull, B.dout, a0, a1, even ? '#1b1b1b' : '#efe3c2');ring(B.tin, B.tout, a0, a1, even ? '#d22b2b' : '#1f8a3b');ring(B.din, B.dout, a0, a1, even ? '#d22b2b' : '#1f8a3b');
          const m = (s * 18 - 90) * Math.PI / 180, r = (B.dout + B.edge) / 2 * k;g.save();g.translate(c + Math.cos(m) * r, c + Math.sin(m) * r);g.rotate(m + Math.PI / 2);
          g.fillStyle = '#f4f4f4';g.font = 'bold 30px Arial, sans-serif';g.textAlign = 'center';g.textBaseline = 'middle';g.fillText(String(PG.ORDER[s]), 0, 0);g.restore();
        }
        g.strokeStyle = '#c9c9c9';g.lineWidth = 1.5;for (const r of [B.tin, B.tout, B.din, B.dout]) {g.beginPath();g.arc(c, c, r * k, 0, Math.PI * 2);g.stroke();}
        g.fillStyle = '#1f8a3b';g.beginPath();g.arc(c, c, B.bull * k, 0, Math.PI * 2);g.fill();g.fillStyle = '#d22b2b';g.beginPath();g.arc(c, c, B.dbull * k, 0, Math.PI * 2);g.fill();
      });
      return L.board;
    }
    // the shuffleboard's playing surface: maple, the zone lines and their numbers (the far end at the top)
    function tableTex() {
      const L = getLooks();if (L.table) return L.table;
      const TB = PG.TABLE;
      L.table = canvasTex(128, 1024, (g, w, h) => {
        const k = h / TB.len;g.fillStyle = '#d9b07a';g.fillRect(0, 0, w, h);for (let i = 0; i < 40; i++) {g.fillStyle = `rgba(120,70,20,${.03 + Math.random() * .05})`;g.fillRect(0, Math.random() * h, w, 1 + Math.random() * 3);}
        g.strokeStyle = '#2b1a0c';g.lineWidth = 3;g.fillStyle = '#2b1a0c';g.font = 'bold 34px Arial, sans-serif';g.textAlign = 'center';g.textBaseline = 'middle';
        let prev = 0;for (const [z, n] of [[TB.zones[0], 3], [TB.zones[1], 2], [TB.zones[2], 1]]) {const y = z * k;g.beginPath();g.moveTo(0, y);g.lineTo(w, y);g.stroke();g.fillText(String(n), w / 2, (prev + y) / 2 + 2);prev = y;}
      });
      return L.table;
    }

    // ---------------- Building a pub's games when you are inside ----------------
    function buildStation(S) {
      const L = getLooks(), grp = new T.Group();grp.name = `${NAMES[S.k]}: ${S.P.name}`;grp.position.set(S.O[0], S.O[1], S.O[2]);grp.rotation.y = S.yaw;o.scene.add(grp);
      const b = {grp, own: []};
      if (S.k === 'd') {
        // the face looks along local +z, toward the thrower (local -z is forward, into the board)
        const face = new T.Mesh(new T.CircleGeometry(PG.BOARD.edge, 48), mk({map: boardTex(), roughness: .9}));grp.add(face);b.own.push(face.geometry, face.material);
        b.darts = [0, 1, 2].map(i => {const d = new T.Group();d.add(new T.Mesh(L.dartGeo, L.dartMat));for (const fg of L.flightGeo) d.add(new T.Mesh(fg, L.flightMat[i]));d.visible = false;grp.add(d);return d;});
        const mark = new T.Mesh(new T.RingGeometry(.004, .009, 16), L.markMat);mark.position.z = .004;mark.visible = false;grp.add(mark);b.mark = mark;b.own.push(mark.geometry);
      } else if (S.k === 'b') {
        b.pins = new T.InstancedMesh(L.pinGeo, L.pinMat, 10);b.pins.frustumCulled = false;grp.add(b.pins);
        b.ball = new T.Mesh(L.ballGeo, L.ballMat);b.ball.visible = false;grp.add(b.ball);
        b.guide = new T.Mesh(new T.PlaneGeometry(.025, 6), L.guideMat);b.guide.rotation.x = -Math.PI / 2;b.guide.visible = false;grp.add(b.guide);b.own.push(b.guide.geometry);
        b.standing = PG.ALL;b.anim = null;pinsAt(S, b, null, PG.ALL);
      } else if (S.k === 's') {
        const TB = PG.TABLE, top = new T.Mesh(new T.PlaneGeometry(TB.w, TB.len), mk({map: tableTex(), roughness: .25, metalness: .05}));top.rotation.x = -Math.PI / 2;top.position.set(0, .005, -TB.len / 2);grp.add(top);b.own.push(top.geometry, top.material);
        b.weights = new T.InstancedMesh(L.weightGeo, L.weightMat, 12);b.weights.count = 0;b.weights.frustumCulled = false;// (its bounds were taken while empty)grp.add(b.weights);b.list = [];b.anim = null;
      } else if (S.k === 'q') {
        b.tex = canvasTex(512, 288, () => {}, true);const scr = new T.Mesh(new T.PlaneGeometry(S.g.w - .08, S.g.h - .08), new T.MeshBasicMaterial({map: b.tex, toneMapped: false}));grp.add(scr);b.own.push(scr.geometry, scr.material, b.tex);b.drawn = '';
      }
      S.built = b;
    }
    function freeStation(S) {
      const b = S.built;if (!b) return;o.scene.remove(b.grp);if (b.pins) b.pins.dispose();if (b.weights) b.weights.dispose();for (const x of b.own) x.dispose();S.built = null;
    }
    function keepBuilt() {
      let any = false;
      for (const e of byPlace.values()) {
        const inside = e.P.inside || (S0 && S0.st.P === e.P);
        if (inside && !e.built) {for (const S of e.list) buildStation(S);e.built = true;}
        else if (!inside && e.built) {for (const S of e.list) freeStation(S);e.built = false;}
        any = any || e.built;
      }
      // nothing built: the shared textures go too
      if (!any && looks) {if (looks.board) {looks.board.dispose();looks.board = null;}if (looks.table) {looks.table.dispose();looks.table = null;}}
    }
    // the pins: standing ones up, knocked ones from a frame of the roll (f: [t, bx, bd, ...x, d, fall])
    const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1), _ax = new T.Vector3();
    function pinsAt(S, b, f, standing) {
      for (let i = 0; i < 10; i++) {
        let x = PG.PINS[i][0], d = S.len + PG.PINS[i][1], fall = 0;
        if (f) {x = f[3 + i * 3];d = f[4 + i * 3];fall = f[5 + i * 3];}
        const up = f ? true : !!(standing & (1 << i));
        if (!up || d > S.len + 1.6) {_s.set(0, 0, 0);_m.compose(_p.set(0, -1, 0), _q.identity(), _s);}
        else {_s.set(1, 1, 1);_ax.set(Math.cos(i * 1.7), 0, Math.sin(i * 1.7));_q.setFromAxisAngle(_ax, fall * Math.PI / 2);_m.compose(_p.set(x, 0, -d), _q, _s);}
        b.pins.setMatrixAt(i, _m);
      }
      b.pins.instanceMatrix.needsUpdate = true;
    }
    function weightsAt(b, list) {
      const cols = [0xd32f2f, 0x1e88e5, 0xfdd835, 0x43a047];let n = 0;const c = new T.Color();
      for (const w of list) {if (w.x === 99 || n >= 12) continue;_m.compose(_p.set(w.x, .015, -w.d), _q.identity(), _s.set(1, 1, 1));b.weights.setMatrixAt(n, _m);b.weights.setColorAt(n, c.setHex(cols[w.p % 4]));n++;}
      b.weights.count = n;b.weights.instanceMatrix.needsUpdate = true;if (b.weights.instanceColor) b.weights.instanceColor.needsUpdate = true;
    }
    function dartsAt(b, list) {for (let i = 0; i < 3; i++) {const d = b.darts[i], h = list[i];d.visible = !!h;if (h) d.position.set(h.x, h.y, 0);}}

    // ---------------- Playing ----------------
    const doc = typeof document !== 'undefined' ? document : null, hud = doc ? Object.assign(doc.createElement('div'), {className: 'game-card', id: 'pubHud'}) : null;
    if (hud) {hud.hidden = true;doc.body.appendChild(hud);}
    let hudHtml = '';const show = h => {if (!hud) return;hud.hidden = false;if (h !== hudHtml) {hud.innerHTML = h;hudHtml = h;}};
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);
    const game = {name: 'Pub games', walk: null, stations, music: null};
    let pending = null, S0 = null;// S0: {st, kind, n (turns), at, seq, last, total, msg, ...the game's own}
    const myId = '\u0000me';
    game.near = () => null;// the prompts come from the pub's own prompt hook
    game.start = p => {
      const st = pending || stations[0];pending = null;
      const t = nowS(), others = peersAt(st.key), n0 = others.length ? Math.min(...others.map(x => x.n)) : 0;
      S0 = {st, kind: st.k, n: n0, at: t, seq: 0, last: '', total: '', msg: '', aim0: null, wait: 0};
      if (!st.built) {const e = byPlace.get(st.P.id);if (e && !e.built) {for (const s of e.list) buildStation(s);e.built = true;}}
      if (st.k === 'd') {S0.D = new PG.Darts301();S0.mine = [];S0.fly = null;S0.msg = 'Aim with the right stick or mouse · hold R2, let go at the middle of the meter';}
      if (st.k === 'b') {S0.rolls = [];S0.standing = PG.ALL;S0.x0 = .15;S0.msg = 'Move with the left stick · aim with the right · hold R2 and let go · L2 held: a hook';}
      if (st.k === 's') {S0.list = [];S0.thrown = 0;S0.inRound = 0;S0.score = 0;S0.x0 = 0;S0.msg = 'Slide the weight to the far end: 3 at the edge, 4 hanging over it';}
      if (st.k === 'q') {const t0 = Math.floor(t / PERIOD) * PERIOD, ph = PG.phaseAt(t, t0);S0.t0 = ph.q < 3 && ph.phase !== 'board' && ph.phase !== 'over' ? t0 : t0 + PERIOD;quizRound(S0);}
      const at = st.k === 'b' ? st.toW(S0.x0, -.02, -.55) : st.k === 'q' ? null : null;
      const w = at || (() => {const [x, y, z] = st.P.F.W3(st.stand.a, st.stand.b, 0);return V(x, y, z);})();
      return {x: w.x, z: w.z, y: w.y, yaw: st.yaw};
    };
    function quizRound(S) {S.seed = PG.seedOf(o.lobby ? o.lobby() : 'solo', S.st.P.id, S.t0);S.R = PG.round(S.seed, Q);S.answers = '--------';S.paid = false;S.heard = -1;}
    game.stop = () => {
      if (S0) {const b = S0.st.built;if (b && b.mark) b.mark.visible = false;if (b && b.guide) b.guide.visible = false;}
      S0 = null;if (hud) {hud.hidden = true;hudHtml = '';}
    };
    // whose turn: the fewest turns; a player who has not thrown for 45 s on their turn is passed over
    function turn(S) {
      const t = nowS(), ps = peersAt(S.st.key).filter(p => {const k = seen.get(p.id);if (!k || k.seq !== p.seq) {seen.set(p.id, {seq: p.seq, t});return true;}return t - k.t < 45 || p.n > S.n;});
      const id = PG.turnOf([...ps.map(p => ({id: p.id, n: p.n, at: p.at})), {id: myId, n: S.n, at: S.at}]);
      return {mine: id === myId, who: ps.find(p => p.id === id), ps};
    }
    game.update = (dt, inp) => {
      const S = S0;if (!S) return {done: 'Pub game over.'};
      if (inp.cancel) {const m = S.kind === 'q' ? 'You left the quiz.' : `You left the ${NAMES[S.kind].toLowerCase()}.`;game.stop();return {done: m};}
      if (!S.st.built) buildStation(S.st);
      if (S.aim0 === null) S.aim0 = inp.aimYaw;
      const r = S.kind === 'd' ? darts(S, dt, inp) : S.kind === 'b' ? bowl(S, dt, inp) : S.kind === 's' ? shuffle(S, dt, inp) : quiz(S, dt, inp);
      return r || {};
    };
    // the aim from turning (right stick / mouse): an offset that stops at the edges (it does not wind up past them)
    function aimFrom(S, inp, k, lim) {let v = -(inp.aimYaw - S.aim0) * k;if (Math.abs(v) > lim) {v = Math.sign(v) * lim;S.aim0 = inp.aimYaw + v / k;}return v;}
    function aimUp(S, inp, k, lim) {if (S.pitch0 === undefined) S.pitch0 = inp.aimPitch;let v = (inp.aimPitch - S.pitch0) * k;if (Math.abs(v) > lim) {v = Math.sign(v) * lim;S.pitch0 = inp.aimPitch - v / k;}return v;}
    const meter = (v, good) => `<span class="meter" style="position:relative"><u style="width:${Math.round(v * 100)}%"></u>${good ? `<i style="position:absolute;left:${good[0] * 100}%;width:${(good[1] - good[0]) * 100}%;top:0;bottom:0;border:2px solid #7ee787;border-radius:3px"></i>` : ''}</span>`;
    const turnLine = T0 => T0.mine ? (T0.ps.length ? 'Your turn' : '') : `${esc(T0.who ? T0.who.name : 'Someone')}'s turn – wait`;

    // ---- Darts: 301, three darts a visit ----
    function darts(S, dt, inp) {
      const st = S.st, b = st.built, B = PG.BOARD, t = performance.now() / 1000, T0 = turn(S);
      const aim = {x: aimFrom(S, inp, .3, .24), y: aimUp(S, inp, .3, .24)}, sw = PG.sway(t, inp.drunk || 0), shown = {x: aim.x + sw.x, y: aim.y + sw.y};
      b.mark.visible = !S.fly && T0.mine && !S.D.done;b.mark.position.set(shown.x, shown.y, .004);
      if (S.fly) {
        S.fly.t += dt / .28;const f = Math.min(1, S.fly.t), d = b.darts[S.fly.i], h = S.fly.hit;
        d.visible = true;d.position.set(.12 + (h.x - .12) * f, -.25 + (h.y + .25) * f + Math.sin(f * Math.PI) * .05, 1.0 * (1 - f));
        if (f >= 1) {S.fly = null;landed(S, h);}
      } else if (S.pull > 0) {S.pull -= dt;if (S.pull <= 0) dartsAt(b, []);}
      else if (inp.release && T0.mine && !S.D.done) {
        const hit = PG.throwDart(aim, inp.power, sw, Math.random, inp.drunk || 0);S.fly = {t: 0, i: S.mine.length, hit};sfx('throw', {gain: .4});
      }
      if (S.D.done && inp.triangle) {S.D = new PG.Darts301();S.mine = [];dartsAt(b, []);S.msg = 'A new game of 301';S.total = '301';S.n = T0.ps.length ? Math.min(...T0.ps.map(p => p.n)) : 0;}
      // others' visits on this board
      if (!T0.mine || !S.mine.length) for (const p of T0.ps) replay(st, p);
      const v = S.D.visit, lines = `${S.D.left} left · dart ${S.D.darts % 3 + 1} of 3${v.length ? ' · this visit ' + v.join(' + ') : ''}`;
      show(`<b>Darts 301 · ${esc(st.P.name)}</b><span>${S.D.done ? `Finished in ${S.D.darts} darts` : lines}</span>${!S.D.done && T0.mine ? meter(inp.charge || 0, [.44, .56]) : ''}<small>${esc(turnLine(T0) || S.msg)}</small>`
        + `<small>Your best: ${save.darts ? save.darts + ' darts' : 'none yet'} · ${others(T0)}</small><small>Right stick / mouse: aim · hold R2 / left mouse, let go in the green · ${S.D.done ? '△ new game · ' : ''}○ leave</small>`);
      return {camera: camAt(st.toW(0, .02, -.95), st.toW(0, 0, 0))};
    }
    function landed(S, h) {
      const st = S.st, b = st.built, sc = PG.dartScore(h.x, h.y), r = S.D.throw(sc);
      S.mine.push(h);dartsAt(b, S.mine);
      sfx(sc.score ? 'thud' : 'click', {gain: .5});
      S.msg = sc.label + (sc.score ? ` – ${sc.score}` : '');
      if (r.bust) S.msg += ` · Bust! Back to ${S.D.left}`;
      if (r.turnOver) {
        S.n++;S.seq++;S.last = S.mine.map(p => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`).join(';');S.total = `${S.D.left}`;S.pull = 1.6;S.mine = [];
        if (r.won) {
          const best = PG.better(save, 'darts', S.D.darts);save.played++;persist();S.total = 'done';S.n = 999;
          S.msg = `Checked out! 301 in ${S.D.darts} darts${best ? ' – your best' : ''}`;sfx('cheer');if (o.earn) o.earn(40, `Darts: 301 in ${S.D.darts} darts`);
        }
      }
    }
    const others = T0 => T0.ps.length ? T0.ps.map(p => `${esc(p.name)} ${esc(p.total || '')}`).join(' · ') : 'alone at the board';
    const camAt = (pos, look) => ({x: pos.x, y: pos.y, z: pos.z, lookAt: look});
    // what another player threw last at this station (shown when it changes)
    function replay(st, p) {
      const b = st.built;if (!b || !p.last || b.shown === `${p.id}:${p.seq}`) return;b.shown = `${p.id}:${p.seq}`;
      if (st.k === 'd') dartsAt(b, p.last.split(';').map(s => {const [x, y] = s.split(',').map(Number);return {x: x / 1000, y: y / 1000};}));
      else if (st.k === 'b') {const [x0, aim, speed, spin, standing] = p.last.split(',').map(Number);const sim = PG.simBowl({x0, aim, speed, spin, standing, len: st.len});b.anim = {sim, t: 0, standing: standing & ~sim.down, mine: false};}
      else if (st.k === 's') {const list = p.last.split(';').filter(Boolean).map(s => {const [x, d, q] = s.split(',').map(Number);return {x: x / 1000, d: d / 1000, p: q};});b.list = list;weightsAt(b, list);}
    }

    // ---- Bowling: ten frames ----
    function bowl(S, dt, inp) {
      const st = S.st, b = st.built, T0 = turn(S), sc = PG.score(S.rolls), busy = !!b.anim;
      if (!busy) {S.x0 = clamp(S.x0 + (inp.move ? inp.move.x : 0) * dt * .5, -.42, .42);}
      const aim = aimFrom(S, inp, .12, .07);
      b.guide.visible = !busy && T0.mine && !sc.done;b.guide.position.set(S.x0 + Math.sin(aim) * 3.2, .012, -3.2);b.guide.rotation.set(-Math.PI / 2, 0, -aim);
      if (!busy) {if (!b.anim) {b.ball.visible = T0.mine && !sc.done;b.ball.position.set(S.x0, PG.BALL_R, .45);}}
      if (!busy && inp.release && T0.mine && !sc.done) {
        const p = {x0: r4(S.x0), aim: r4(aim * (1 + (Math.random() - .5) * .1 * (inp.drunk || 0) * 4)), speed: r4(5 + inp.power * 5), spin: inp.alt ? r4(-.6 * Math.sign(S.x0 || 1)) : 0, standing: S.standing, len: st.len};
        const sim = PG.simBowl(p);b.anim = {sim, t: 0, standing: S.standing & ~sim.down, mine: true};S.last = [p.x0, p.aim, p.speed, p.spin, p.standing].join(',');S.seq++;sfx('thud', {gain: .5});
      }
      // the roll on the lane
      let cam = null;
      if (b.anim) {
        const A = b.anim, fr = A.sim.frames, k = Math.min(fr.length - 1, Math.floor(A.t * 30)), f = fr[k];A.t += dt;
        b.ball.visible = f[2] < st.len + 1.4;b.ball.position.set(f[1], PG.BALL_R, -f[2]);b.ball.rotation.x -= dt * 25;pinsAt(st, b, f);
        if (A.mine) {const bd = Math.min(f[2], st.len - 3.2);cam = camAt(st.toW(f[1] * .4, .95, bd - 2.6), st.toW(f[1] * .5, .15, bd + 4));}
        if (!A.hitSound && f[2] > st.len - .3) {A.hitSound = true;if (!A.sim.gutter) sfx('crash', {gain: .45});}
        if (A.t * 30 > fr.length + 30) {b.anim = null;b.standing = A.standing;if (A.mine) rolled(S, A.sim.down);pinsAt(st, b, null, A.mine ? S.standing : b.standing);}
      } else if (!T0.mine) for (const p of T0.ps) replay(st, p);
      if (sc.done && inp.triangle) {S.rolls = [];S.standing = PG.ALL;pinsAt(st, b, null, PG.ALL);S.msg = 'A new game';S.n = T0.ps.length ? Math.min(...T0.ps.map(p => p.n)) : 0;}
      const card = PG.score(S.rolls), frames = card.frames.map((fr, i) => `${PG.marks(fr, i === 9).join(' ') || '·'}${fr.total !== null ? `<sup>${fr.total}</sup>` : ''}`).join(' | ');
      show(`<b>Bowling · ${esc(st.P.name)} · lane ${st.i + 1}</b><span>Frame ${Math.min(10, card.frame + 1)} · ball ${card.ball + 1} · ${card.total} points</span><small>${frames || 'No balls yet'}</small>${!busy && T0.mine && !card.done ? meter(inp.charge || 0, [.5, .7]) : ''}`
        + `<small>${esc(turnLine(T0) || S.msg)}</small><small>Your best: ${save.bowl || 'none yet'} · strikes ${save.strikes} · ${others(T0)}</small><small>Left stick / A D: where you stand · right stick / mouse: aim · hold R2 / left mouse, let go (green: the right speed) · hold L2 / right mouse too: a hook · ${card.done ? '△ new game · ' : ''}○ leave</small>`);
      return {camera: cam || camAt(st.toW(S.x0 * .5, 1.55, -2.3), st.toW(0, .1, st.len * .7)), stand: (w => ({x: w.x, z: w.z, y: w.y - .02}))(st.toW(S.x0, 0, -.55))};
    }
    function rolled(S, down) {
      const n = PG.count(down), before = PG.nextBall(S.rolls);S.rolls.push(n);
      const after = PG.nextBall(S.rolls), fresh = before.ball === 0 || (before.frame === 9 && before.fresh), strike = n === 10 && fresh, spare = !fresh && PG.count(S.standing) === n && n > 0;
      S.msg = strike ? 'STRIKE!' : spare ? 'Spare!' : n === 0 ? 'A gutter ball' : `${n} pin${n > 1 ? 's' : ''}`;if (strike) {save.strikes++;sfx('cheer');}if (spare) sfx('cheer', {gain: .5});
      S.standing = after.done ? 0 : after.fresh ? PG.ALL : S.standing & ~down;
      if (after.frame !== before.frame || after.done) {S.n++;}
      const sc = PG.score(S.rolls);S.total = `${sc.total}`;
      if (after.done) {const best = PG.better(save, 'bowl', sc.total);save.played++;persist();S.msg = `Game over: ${sc.total}${best ? ' – your best' : ''}`;S.n = 999;const kr = Math.min(80, Math.round(sc.total / 4));if (o.earn && kr > 0) o.earn(kr, `Bowling: ${sc.total} points`);}
      else persist();
    }

    // ---- Shuffleboard: rounds of four weights, first to 15 ----
    function shuffle(S, dt, inp) {
      const st = S.st, b = st.built, TB = PG.TABLE, T0 = turn(S), busy = !!b.anim, done = S.score >= 15;
      if (!busy) S.x0 = clamp(S.x0 + (inp.move ? inp.move.x : 0) * dt * .3, -TB.w / 2 + TB.r, TB.w / 2 - TB.r);
      const aim = aimFrom(S, inp, .06, .05);
      if (!busy && inp.release && T0.mine && !done) {
        if (S.inRound === 0) {S.list = [];}
        const th = {p: 0, x0: r4(S.x0), aim: r4(aim), speed: r4(1.2 + inp.power * 2)}, sim = PG.simShuffle(S.list, th);b.anim = {sim, t: 0};S.thrown++;S.inRound++;sfx('scrape', {gain: .5});
      }
      if (b.anim) {
        const A = b.anim, fr = A.sim.frames, k = Math.min(fr.length - 1, Math.floor(A.t * 30)), f = fr[k];A.t += dt;
        const list = [...S.list.map((w, i) => ({p: w.p, x: f[1 + i * 2], d: f[2 + i * 2]})), {p: 0, x: f[1 + S.list.length * 2], d: f[2 + S.list.length * 2]}];weightsAt(b, list);
        const wd = list[list.length - 1].d === 99 ? TB.len : list[list.length - 1].d;S.follow = Math.min(TB.len - 1.4, Math.max(S.follow || 0, wd - 1.1));S.viewT = 1.8;
        if (A.t * 30 > fr.length + 15) {
          b.anim = null;S.list = A.sim.weights;weightsAt(b, S.list);
          const mineNow = S.list.filter(w => w.p === 0).map(w => PG.zoneOf(w.d)), z = A.sim.weights.length ? PG.zoneOf(A.sim.weights[A.sim.weights.length - 1].d) : 0;
          S.msg = A.sim.events.some(e => e.type === 'short') ? 'Short of the line: off' : A.sim.events.some(e => e.type === 'off' && e.p === 0) ? 'Off the table' : z === 4 ? 'Hanging over the edge: 4!' : `In the ${z}`;void mineNow;
          if (S.inRound >= 4) {
            const r = PG.roundScore(S.list);S.score += r.pts;S.inRound = 0;S.n++;S.seq++;S.last = S.list.map(w => `${Math.round(w.x * 1000)},${Math.round(w.d * 1000)},${w.p}`).join(';');S.total = `${S.score}`;
            S.msg = `This round: ${r.pts} · ${S.score} of 15`;
            if (S.score >= 15) {const best = PG.better(save, 'shuffle', S.thrown);save.played++;persist();S.msg = `15 with ${S.thrown} weights${best ? ' – your best' : ''}`;sfx('cheer');if (o.earn) o.earn(30, `Shuffleboard: 15 with ${S.thrown} weights`);S.n = 999;}
          }
        }
      } else if (!T0.mine) for (const p of T0.ps) replay(st, p);
      if (done && inp.triangle) {S.list = [];S.thrown = 0;S.inRound = 0;S.score = 0;weightsAt(b, []);S.msg = 'A new game';S.n = T0.ps.length ? Math.min(...T0.ps.map(p => p.n)) : 0;}
      show(`<b>Shuffleboard · ${esc(st.P.name)}</b><span>${S.score} of 15 · weight ${S.inRound + 1} of 4 this round · ${S.thrown} thrown</span>${!busy && T0.mine && !done ? meter(inp.charge || 0, [.4, .58]) : ''}`
        + `<small>${esc(turnLine(T0) || S.msg)}</small><small>Your best: ${save.shuffle ? save.shuffle + ' weights to 15' : 'none yet'} · ${others(T0)}</small><small>Left stick / A D: where you let go · right stick / mouse: aim · hold R2 / left mouse, let go in the green · ${done ? '△ new game · ' : ''}○ leave</small>`);
      let cam = camAt(st.toW(S.x0 * .4, .95, -.7), st.toW(0, 0, TB.len * .7));
      if (b.anim && S.follow) cam = camAt(st.toW(0, .55, S.follow), st.toW(0, 0, S.follow + 1.6));
      else if (S.viewT > 0) {S.viewT -= dt;S.follow = 0;cam = camAt(st.toW(0, .9, TB.len - 1.5), st.toW(0, 0, TB.len - .35));}
      return {camera: cam};
    }

    // ---- Quiz night ----
    const KEYS = [['up', 'magic1', '↑', '1'], ['right', 'magic2', '→', '2'], ['down', 'magic3', '↓', '3'], ['left', 'magic4', '←', '4']];
    function quiz(S, dt, inp) {
      const st = S.st, t = nowS(), ph = PG.phaseAt(t, S.t0), raw = inp.raw || {pressed: new Set()}, R = S.R;
      if (ph.phase === 'over') {S.t0 = Math.ceil(t / PERIOD) * PERIOD;if (S.t0 - t < 1) S.t0 += PERIOD;quizRound(S);return quiz(S, dt, inp);}
      if (ph.phase === 'answer' && S.answers[ph.q] === '-') for (let k = 0; k < 4; k++) if (KEYS[k].slice(0, 2).some(n => raw.pressed && raw.pressed.has(n))) {
        S.answers = S.answers.slice(0, ph.q) + k + S.answers.slice(ph.q + 1);sfx('click', {gain: .6});for (const n of KEYS[k]) if (raw.pressed) raw.pressed.delete(n);break;
      }
      if (ph.phase === 'reveal' && S.heard !== ph.q) {S.heard = ph.q;sfx(S.answers[ph.q] === String(R[ph.q].right) ? 'ding' : 'beep', {gain: .5});}
      // what others see: the answers so far, only the ones already shown (no peeking)
      const shownN = ph.phase === 'answer' ? ph.q : ph.phase === 'wait' ? 0 : ph.q + 1, mine = PG.quizPoints(S.answers.slice(0, shownN), R.slice(0, shownN));
      S.last = S.answers.slice(0, shownN);S.total = `${mine}`;S.seq = shownN;
      if (ph.phase === 'board' && !S.paid) {S.paid = true;const n = PG.quizPoints(S.answers, R), kr = PG.quizPrize(n), best = PG.better(save, 'quiz', n);save.played++;persist();if (o.earn && kr > 0) o.earn(kr, `Quiz night: ${n} of 8 right`);S.msg = `${n} of 8${best ? ' – your best' : ''}`;sfx(n >= 6 ? 'cheer' : 'ding');}
      const ps = peersAt(st.key).filter(p => p.at === S.t0), board = [{name: 'You', n: mine}, ...ps.map(p => ({name: p.name, n: PG.quizPoints(p.last, R.slice(0, p.last.length))}))].sort((a, b) => b.n - a.n);
      const q = Q[R[ph.q].i], order = R[ph.q].order, ans = S.answers[ph.q];
      let body;
      if (ph.phase === 'wait') body = `<span>The next round starts in ${fmt(ph.left)}</span><small>Eight questions about Oslo and the game · 20 seconds each · 20 kr a right answer, 100 kr more for all 8</small>`;
      else if (ph.phase === 'board') body = `<span>The scores</span>${board.map((x, i) => `<small>${i + 1}. ${esc(x.name)}: ${x.n} of 8</small>`).join('')}<small>${esc(S.msg)} · the next round in ${fmt(PERIOD - (t - S.t0) % PERIOD)}</small>`;
      else body = `<span>Question ${ph.q + 1} of 8 · ${ph.phase === 'answer' ? `${Math.ceil(ph.left)} s` : 'the answer'}</span><b style="font-size:15px">${esc(q.q)}</b>` + order.map((ai, k) => {
        const right = ph.phase === 'reveal' && ai === 0, chose = ans === String(k), col = right ? 'color:#7ee787;font-weight:bold' : chose ? (ph.phase === 'reveal' ? 'color:#ff8a80' : 'color:#ffd27a;font-weight:bold') : '';
        return `<span style="${col}">${KEYS[k][2]} ${esc(q.a[ai])}${chose ? ' ◀' : ''}</span>`;
      }).join('') + `<small>${board.length > 1 ? board.map(x => `${esc(x.name)} ${x.n}`).join(' · ') : `${mine} right so far`}</small>`;
      show(`<b>Quiz night · ${esc(st.P.name)}</b>${body}<small>D-pad ↑ → ↓ ← or keys 1–4: answer (the first answer counts) · ○ leave</small>`);
      drawScreen(st, ph, q, order);
      return null;
    }
    // the screen on the pub's wall: the question for everyone in the room (redrawn when it changes)
    function drawScreen(st, ph, q, order) {
      const b = st.built;if (!b || !b.tex) return;
      const key = ph.phase === 'wait' || ph.phase === 'over' ? `w${Math.ceil(ph.left)}` : ph.phase === 'board' ? 'board' : `${ph.q}${ph.phase}`;if (b.drawn === key) return;b.drawn = key;
      const c = b.tex.image, g = c.getContext('2d'), w = c.width, h = c.height;
      g.fillStyle = '#0d1b3e';g.fillRect(0, 0, w, h);g.fillStyle = '#ffd36a';g.font = 'bold 26px Arial, sans-serif';g.textAlign = 'left';g.textBaseline = 'top';g.fillText('QUIZ NIGHT', 18, 14);
      g.fillStyle = '#ffffff';g.font = '20px Arial, sans-serif';
      const wrap = (text, x, y, max, lh) => {let line = '';for (const word of text.split(' ')) {const tt = line ? line + ' ' + word : word;if (g.measureText(tt).width > max && line) {g.fillText(line, x, y);line = word;y += lh;} else line = tt;}g.fillText(line, x, y);return y + lh;};
      if (ph.phase === 'wait' || ph.phase === 'over') {g.font = '24px Arial, sans-serif';wrap(`The next round starts in ${fmt(ph.left)}`, 18, 70, w - 36, 30);g.font = '18px Arial, sans-serif';g.fillStyle = '#b9c6e8';wrap('8 questions about Oslo · walk up to the screen and press □ to join', 18, 130, w - 36, 24);}
      else if (ph.phase === 'board') {g.font = '26px Arial, sans-serif';g.fillText('Scores in your quiz panel', 18, 80);}
      else {
        g.fillStyle = '#b9c6e8';g.font = '16px Arial, sans-serif';g.fillText(`Question ${ph.q + 1} of 8`, 18, 48);g.fillStyle = '#fff';g.font = 'bold 21px Arial, sans-serif';let y = wrap(q.q, 18, 72, w - 36, 26) + 6;
        g.font = '19px Arial, sans-serif';order.forEach((ai, k) => {g.fillStyle = ph.phase === 'reveal' ? (ai === 0 ? '#7ee787' : '#6b7a99') : '#ffffff';g.fillText(`${KEYS[k][2]}  ${q.a[ai]}`, 28, y + k * 25);});
      }
      b.tex.needsUpdate = true;
    }
    // the quiz screens in pubs you are in, for those not playing (the next round, the question)
    function idleScreens() {
      const t = nowS();
      for (const st of stations) {
        if (st.k !== 'q' || !st.built || (S0 && S0.st === st)) continue;
        const t0 = Math.floor(t / PERIOD) * PERIOD, ph = PG.phaseAt(t, t0);
        if ((ph.phase === 'answer' || ph.phase === 'reveal') && st.built.drawn === `${ph.q}${ph.phase}`) continue;
        if (ph.phase === 'answer' || ph.phase === 'reveal') {const R = PG.round(PG.seedOf(o.lobby ? o.lobby() : 'solo', st.P.id, t0), Q);drawScreen(st, ph, Q[R[ph.q].i], R[ph.q].order);}
        else drawScreen(st, {phase: 'wait', left: PERIOD - t % PERIOD}, null, null);
      }
    }

    // ---------------- Every frame ----------------
    game.net = () => S0 ? ['pg', S0.st.key, S0.kind, S0.kind === 'q' ? 0 : S0.n, S0.kind === 'q' ? S0.t0 : r4(S0.at), S0.total, S0.last, S0.seq] : null;
    game.tickRemote = (dt) => {
      keepBuilt();
      for (const st of stations) {
        if (!st.built || (S0 && S0.st === st)) continue;
        const ps = peersAt(st.key);for (const p of ps) replay(st, p);
        const b = st.built;
        if (b.anim && st.k === 'b') {const A = b.anim, fr = A.sim.frames, f = fr[Math.min(fr.length - 1, Math.floor(A.t * 30))];A.t += dt;b.ball.visible = f[2] < st.len + 1.4;b.ball.position.set(f[1], PG.BALL_R, -f[2]);pinsAt(st, b, f);if (A.t * 30 > fr.length + 30) {b.anim = null;b.ball.visible = false;pinsAt(st, b, null, A.standing || PG.ALL);}}
      }
      idleScreens();
    };
    game.poi = () => {
      legend();
      return [...byPlace.values()].map(({P, list}) => {
        const ks = [...new Set(list.map(s => s.k))], what = ks.map(k => NAMES[k].toLowerCase()).join(', ');
        const [x, , z] = P.F.W3(P.lay.W / 2, P.lay.D / 2, 0), l = o.toLocal ? o.toLocal(x, z) : {x: 0, s: 0};
        return {x: l.x, s: l.s, label: `${P.name}: ${what}`, glyph: ks.includes('b') ? '🎳' : ks.includes('q') ? '❓' : '🎯', color: '#ad1457', kind: 'pubgames', zoomLabel: 3};
      });
    };
    const legend = () => {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.pubgames-legend')) return;
      const s = document.createElement('span');s.className = 'pubgames-legend';s.innerHTML = '<i class="lg" style="background:#ad1457"></i>Pub games: 🎯 darts and shuffleboard, 🎳 bowling, ❓ quiz night every 4 minutes';
      box.insertBefore(s, box.querySelector('small'));
    };
    game.test = {get S() {return S0;}, stations, save: () => save, station: (place, k) => stations.find(s => s.P.name.includes(place) && s.k === k), start: st => {pending = st;if (o.play) o.play(game);},
      darts: (x, y) => {if (S0 && S0.kind === 'd') landed(S0, {x, y});}, bowl: p => {const S = S0, st = S.st, sim = PG.simBowl({...p, standing: S.standing, len: st.len});st.built.anim = {sim, t: 0, standing: S.standing & ~sim.down, mine: true};S.last = [p.x0, p.aim, p.speed, p.spin || 0, S.standing].join(',');S.seq++;return sim;},
      slide: th => {const S = S0, b = S.st.built;if (S.inRound === 0) S.list = [];const sim = PG.simShuffle(S.list, {p: 0, ...th});b.anim = {sim, t: 0};S.thrown++;S.inRound++;return sim;},
      answer: k => {if (!S0 || S0.kind !== 'q') return null;const ph = PG.phaseAt(nowS(), S0.t0);if (ph.phase !== 'answer') return ph;S0.answers = S0.answers.slice(0, ph.q) + k + S0.answers.slice(ph.q + 1);return {q: ph.q, right: S0.R[ph.q].right, chose: k};},
      now: nowS,
      quizClock: (t0, keep) => {if (S0 && S0.kind === 'q') {S0.t0 = t0;if (!keep) quizRound(S0);}}};
    return game;
  }
  return {create};
});

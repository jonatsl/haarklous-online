/* The harbour and the fjord (issue #252, ideas 2, 9, 14 and 29). The pure parts are harbour.js (Harbour), the data harbour-data.js
 * (HARBOUR: tools/make-harbour.py). What was there before: the Opera with its walkable roof (game-landmarks.js), the quays of
 * Bjørvika, Aker Brygge and Tjuvholmen (the district patch and the west's tiles), the north half of Hovedøya (a west tile), the
 * kayak on Akerselva (game-kayak.js, river only). This module adds:
 * - The Opera roof at sunset: a badge for standing at the top while the sun sets (Real conditions or a chosen evening).
 * - A floating sauna raft at Langkaia beside the Opera (Oslo Badstuforening's raft): a gangway, a wood-fired sauna with benches
 *   (□ sit, R2 water on the stones, a heat meter), a ladder; □ at the deck's end jumps into the fjord; swim back to the ladder.
 * - Jetties with the boat taxi (Aker Brygge, Rådhusbrygge 4, Tjuvholmen, the Opera / Langkaia, Vippetangen, Hovedøya,
 *   Gressholmen): □ calls it, pay, it comes in, you sit in it and look round while it sails (✕ held: faster); others on the
 *   pier can ride along. Line B1 (Ruter) sails Rådhusbrygge 4 – Hovedøya – Gressholmen on a timetable, the same for everyone.
 * - Hovedøya's south half (the monastery ruin, the beaches, paths, the powder magazines, woods) and Gressholmen with Rambergøya
 *   and Heggholmen as small regions of their own, built when you come near; walk into the water from a beach to swim; a badge
 *   for a swim at each island.
 * - Kayaks for hire at Akerselva Padleklubb in Bjørvika, for the fjord.
 * - Regattas: a rowing race (a single scull, 500 m on Bestumkilen by Oslo Roklubb: L2 + R2 or both sticks back together, in
 *   rhythm) and a dinghy race round three buoys off KNS at Dronningen with the weather's real wind (no sailing into the wind,
 *   sheet in and out, heel, capsize). A clock, best times, a shared start every 20 s so boats in the lobby start together.
 * Everything is built only near you and freed when you go away. Online: st.hb = [kind, x, z, yaw, a, b] (1 kayak, 2 scull,
 * 3 dinghy, 5 taxi, 6 ferry, 7 sauna; swimming is game-water.js's, in a fjord body of ours), st.hbt = the taxi trip [from, to, departure ms] (others draw the boat and can
 * ride along), st.rr / st.sr your best rowing / sailing time today.
 * GameHarbour.create({T, lib, world, audio, store, notice, earn, pay, markBadge, now, lobby, myName, onStart, waypoint, menu,
 *   light, weather, patch, swim(body, x, s, h, msg), swimming()}) -> null | {update(camera, dt, player), prompt(player), ride(dt, input, camera), poseOwn(av),
 *   poseRemote(av, st, g, dt, id), drop(id), netState(), poi(), end(), active, stats(), test}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameHarbour = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clamp01 = v => clamp(v, 0, 1);
  const wrap = a => {while (a > Math.PI) a -= 2 * Math.PI;while (a < -Math.PI) a += 2 * Math.PI;return a;};
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  const hxs = (x, s, k = 0) => hash(Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(s * 4), 19349663) ^ Math.imul(k + 1, 83492791));
  // The real places (OpenStreetMap, harbour-data.js places): the sauna raft (Oslo Badstuforening at Langkaia), the kayak hire
  // (Akerselva Padleklubb, Bjørvika), Oslo Roklubb's water on Bestumkilen, KNS at Dronningen.
  const RAFT = {x: -1488.0, s: 3129.0, h: 45 * RAD, quay: [-1491.3, 3125.7], name: 'Oslo Badstuforening: the sauna raft at Langkaia'};
  const KAYAK_HIRE = {x: -1149, s: 3381, name: 'Akerselva Padleklubb (kayak hire)'};
  const ROWING = {name: 'Bestumkilen (Oslo Roklubb)', start: [-5749, 1918], finish: [-6196, 2143], club: [-5614, 2094]};// 500 m, all in the map's sea (tests/harbour.test.cjs)
  const SAILING = {name: 'KNS, Dronningen', pier: [-4300, 3300], centre: [-3400, 3850], r: 230};// the course in open water south of Tjuvholmen

  function create(o) {
    const W = typeof window === 'undefined' ? globalThis : window, H = W.Harbour, D = W.HARBOUR;
    if (!H || !D || !o.world || !o.world.toWorld || !o.world.geoNear) return null;
    const {T, world} = o, audio = o.audio || {sfx() {}}, store = o.store || null, doc = typeof document !== 'undefined' ? document : null;
    const toW = (x, s) => world.toWorld(x, s), toL = (x, z) => world.toLocal(x, z);
    const WEST = W.WEST, DOOR = WEST ? WEST.door : 84.854, SEA = world.ground + (WEST ? WEST.seaRel : -84.85), WATER = SEA + .25;
    const worldYaw = (x, s, h) => {const a = toW(x, s), b = toW(x + Math.sin(h), s - Math.cos(h));return Math.atan2(-(b.x - a.x), -(b.z - a.z));};
    const localHeading = (x, s, yaw) => {const w0 = toW(x, s), a = toL(w0.x - Math.sin(yaw), w0.z - Math.cos(yaw));return Math.atan2(a.x - x, -(a.s - s));};
    const nowMs = () => (o.now ? o.now() : Date.now());
    let ferryShift = 0;const ferryNow = () => nowMs() + ferryShift;// (the tests move the ferry's clock)
    let save = H.readSave(store);
    const keep = () => {try {if (store) store.setItem(H.STORE, JSON.stringify(save));} catch (e) {/* private mode */}};
    const today = () => new Date().toISOString().slice(0, 10);
    const mark = id => {if (o.markBadge) o.markBadge(id);};

    // ---------------- The islands and the sea ----------------
    const islands = D.islands.map(H.island);
    const far = W.FarLand && W.FAR_LAND ? W.FarLand.decode(W.FAR_LAND) : null;
    const mask = H.seaMask({islands, W: WEST, WT: W.WestTiles, districts: world.districts || [], far, FarLand: W.FarLand});
    const sea = (x, s) => mask.sea(x, s);
    const islandAt = (x, s) => islands.find(I => H.covers(I, x, s)) || null;
    // the island's ground (world y); Hovedøya meets the west tile at s 4400: within 24 m of the seam it blends into the tile's ground
    function islandY(I, x, s) {
      let y = world.ground + H.heightOn(I, x, s) - DOOR;
      if (I.key === 'hovedoya' && s < I.s0 + 24) {const e = world.yLocal(x, I.s0 - .05), k = (s - I.s0) / 24;y = e + (y - e) * k * k * (3 - 2 * k);}
      return y;
    }
    const groundL = (x, s) => {const I = islandAt(x, s);return I ? islandY(I, x, s) : world.yLocal(x, s);};

    // ---------------- Materials (made once, small) ----------------
    let M = null;
    function mats() {
      if (M) return M;
      const std = (p) => {const m = new T.MeshStandardMaterial(p);if (o.patch && !p.transparent) o.patch(m);return m;};
      const planks = (() => {if (!doc) return null;const c = doc.createElement('canvas');c.width = c.height = 128;const x = c.getContext('2d');x.fillStyle = '#7a5a3e';x.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 8; i++) {x.fillStyle = `hsl(28,${28 + (i * 37) % 14}%,${30 + (i * 53) % 9}%)`;x.fillRect(0, i * 16 + 1, 128, 14);}x.fillStyle = 'rgba(0,0,0,.35)';for (let i = 0; i < 8; i++) x.fillRect(0, i * 16, 128, 1.5);
        const t = new T.CanvasTexture(c);t.wrapS = t.wrapT = T.RepeatWrapping;t.colorSpace = T.SRGBColorSpace;return t;})();
      M = {
        deck: std({color: 0xb08a66, map: planks, roughness: .85}), wood: std({color: 0x5b4330, roughness: .8}), cabin: std({color: 0x3d2c22, roughness: .85}),
        bench: std({color: 0xc9a27a, roughness: .7}), black: std({color: 0x1d1f22, roughness: .6, metalness: .3}), steel: std({color: 0x9aa3ab, roughness: .35, metalness: .7}),
        stones: std({color: 0x5f5a55, roughness: .95}), glass: new T.MeshStandardMaterial({color: 0x24323c, roughness: .08, metalness: .6, emissive: 0xffa040, emissiveIntensity: 0}),
        float: std({color: 0x2a2d30, roughness: .7}), white: std({color: 0xf2f2ee, roughness: .45}), navy: std({color: 0x18304f, roughness: .5}), red: std({color: 0xb3261e, roughness: .5}),
        yellow: std({color: 0xf6c12b, roughness: .5}), orange: std({color: 0xf26a1b, roughness: .5}), sail: std({color: 0xf7f5ef, roughness: .8, side: T.DoubleSide}), rope: std({color: 0xd8d2bc, roughness: .9}),
        hullWhite: std({color: 0xeeeeea, roughness: .35}), hullRed: std({color: 0x7a1f1a, roughness: .5}), stone: std({color: 0x8a8378, roughness: .95}), sign: null,
        ground: std({vertexColors: true, roughness: .96}), path: new T.MeshStandardMaterial({color: 0xb7a98d, roughness: .95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3}),
        house: std({vertexColors: true, roughness: .8}), roof: std({color: 0x3b3b3d, roughness: .7}),
        water: new T.MeshStandardMaterial({color: 0x3e5d70, roughness: .15, metalness: .2, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
        steam: doc ? new T.MeshBasicMaterial({map: (() => {const c = doc.createElement('canvas');c.width = c.height = 64;const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);g.addColorStop(0, 'rgba(255,255,255,.75)');g.addColorStop(1, 'rgba(255,255,255,0)');x.fillStyle = g;x.fillRect(0, 0, 64, 64);return new T.CanvasTexture(c);})(), transparent: true, depthWrite: false, opacity: 0}) : null
      };
      M.water.userData.noSnow = true;
      return M;
    }
    // a sign board with text, drawn once (the canvas is let go after upload by texture-memory.js)
    function signMesh(lines, w = 1.6, h = .8, bg = '#0d3b66') {
      const c = doc ? doc.createElement('canvas') : null;let mat;
      if (c) {
        c.width = 512;c.height = Math.round(512 * h / w);const x = c.getContext('2d');x.fillStyle = bg;x.fillRect(0, 0, c.width, c.height);x.fillStyle = '#fff';x.textAlign = 'center';
        const n = lines.length;lines.forEach((t, i) => {x.font = `${i === 0 ? 'bold ' : ''}${Math.round(c.height / (n + 1.2) * (i === 0 ? .62 : .5))}px Arial, sans-serif`;x.fillText(t, c.width / 2, c.height * (i + .9) / (n + .4));});
        const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;mat = new T.MeshStandardMaterial({map: tex, roughness: .6});
      } else mat = mats().navy;
      const g = new T.Group(), board = new T.Mesh(new T.PlaneGeometry(w, h), mat);board.position.y = 1.6;g.add(board);
      const back = new T.Mesh(new T.BoxGeometry(w + .06, h + .06, .04), mats().black);back.position.set(0, 1.6, -.03);g.add(back);
      for (const sx of [-w / 2 + .08, w / 2 - .08]) {const p = new T.Mesh(new T.CylinderGeometry(.035, .035, 1.6 + h / 2, 6), mats().steel);p.position.set(sx, (1.6 + h / 2) / 2, -.06);g.add(p);}
      return g;
    }
    const disposeObj = obj => {if (!obj) return;if (obj.parent) obj.parent.remove(obj);obj.traverse(c => {if (c.geometry && !c.userData.sharedGeo) c.geometry.dispose();if (c.material && c.material.map && c.userData.ownTex) c.material.map.dispose();if (c.material && c.userData.ownMat) c.material.dispose();});};
    const root = world.geoNear;// local frame: x east, y = world height, z = s south
    const farRoot = world.geoFar || null;
    // local box geometry helper: centre (x, y, s) in a frame (cx, cs, heading h), size (w across, ht, l along)
    function boxAt(g, mat, a, b, y, w, ht, l, cx, cs, h, rotY = 0) {
      const m = new T.Mesh(new T.BoxGeometry(w, ht, l), mat), c = Math.cos(h), sn = Math.sin(h);
      // a: across (to the right of the heading), b: along (forward)
      m.position.set(cx + a * c + b * sn, y, cs + a * sn - b * c);m.rotation.y = -h + rotY;m.castShadow = m.receiveShadow = true;g.add(m);return m;
    }
    const frameP = (cx, cs, h, a, b) => [cx + a * Math.cos(h) + b * Math.sin(h), cs + a * Math.sin(h) - b * Math.cos(h)];
    const frameL = (cx, cs, h, x, s) => {const dx = x - cx, ds = s - cs;return {a: dx * Math.cos(h) + ds * Math.sin(h), b: dx * Math.sin(h) - ds * Math.cos(h)};};
    // walk solids and floors in the world frame (game-main's walk world), keyed so they can be taken away again
    const ring4 = (cx, cs, h, a0, a1, b0, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => {const p = frameP(cx, cs, h, a, b);return toW(p[0], p[1]);});
    const solid = (pts, minY, maxY) => ({points: pts, minY, maxY, kind: 'building'});
    const floor = (name, pts, y) => ({name, points: pts, height: typeof y === 'function' ? y : () => y, ceilingHeight: Infinity, surfaceKind: 'wood'});

    // ---------------- A hull ----------------
    // A boat's hull: L long, B wide, D deep (gunwale to keel), bow toward -z, origin at the waterline amidships; stern 0..1 = the
    // transom's width as a part of B (0 = pointed both ends, a kayak or a scull).
    function hullGeo(L, B, D, stern = 0, free = .25) {
      const N = 24, Mn = 10, pos = [], idx = [];
      const width = t => {const u = t;// t 0 bow .. 1 stern
        const bow = Math.pow(Math.sin(Math.min(1, u / .55) * Math.PI / 2), .75);return B / 2 * (stern > 0 ? (u < .55 ? bow : 1 - (1 - stern) * Math.pow((u - .55) / .45, 2)) : Math.pow(Math.sin(u * Math.PI), .6));};
      for (let i = 0; i <= N; i++) {
        const t = i / N, z = -L / 2 + t * L, w = Math.max(.004, width(t)), keel = -D + free + (stern > 0 ? 0 : Math.pow(Math.abs(t - .5) * 2, 3) * D * .5), sheer = free + Math.pow(1 - t, 2) * D * .25;
        for (let j = 0; j <= Mn; j++) {const a = j / Mn * Math.PI, x = -Math.cos(a) * w, y = sheer - (sheer - keel) * Math.pow(Math.sin(a), .7);pos.push(x, y, z);}
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < Mn; j++) {const a = i * (Mn + 1) + j, b = a + Mn + 1;idx.push(a, a + 1, b, b, a + 1, b + 1);}
      // the transom
      if (stern > 0) {const base = N * (Mn + 1);for (let j = 1; j < Mn; j++) idx.push(base, base + j + 1, base + j);}
      const g = new T.BufferGeometry();g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setIndex(idx);g.computeVertexNormals();return g;
    }
    function deckGeo(L, B, D, stern = 0, free = .25, y0 = null) {
      // a flat deck over the hull's top (the sheer, a little in)
      const shape = new T.Shape(), N = 20, pts = [];
      const width = t => {const bow = Math.pow(Math.sin(Math.min(1, t / .55) * Math.PI / 2), .75);return B / 2 * .96 * (stern > 0 ? (t < .55 ? bow : 1 - (1 - stern) * Math.pow((t - .55) / .45, 2)) : Math.pow(Math.sin(t * Math.PI), .6));};
      for (let i = 0; i <= N; i++) {const t = i / N;pts.push([width(t), -L / 2 + t * L]);}
      shape.moveTo(0, -L / 2);for (const [x, z] of pts) shape.lineTo(x, z);for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(-pts[i][0], pts[i][1]);
      const g = new T.ShapeGeometry(shape);g.rotateX(Math.PI / 2);g.translate(0, y0 === null ? free + .02 : y0, 0);return g;
    }

    // ---------------- Boats (meshes): bow toward -z, origin at the waterline ----------------
    const boatCache = {};
    function boatModel(kind) {
      const m = mats(), g = new T.Group();g.name = 'Harbour boat ' + kind;
      const add = (geo, mat, x = 0, y = 0, z = 0, cast = true) => {const me = new T.Mesh(geo, mat);me.position.set(x, y, z);me.castShadow = cast;me.receiveShadow = true;g.add(me);return me;};
      if (kind === 'taxi') {// a 9 m water taxi: white hull, a cabin forward, open seats aft, the yellow TAXI board
        add(hullGeo(9, 2.9, 1.3, .85, .55), m.hullWhite);add(deckGeo(9, 2.9, 1.3, .85, .55), m.deck);
        add(new T.BoxGeometry(2.92, .12, 8.2), m.navy, 0, .32, .25);
        add(new T.BoxGeometry(2.3, 1.2, 2.6), m.white, 0, 1.2, -1.4);add(new T.BoxGeometry(2.32, .55, 2.3), m.glass, 0, 1.45, -1.35);add(new T.BoxGeometry(2.5, .1, 2.9), m.navy, 0, 1.85, -1.4);
        add(new T.BoxGeometry(1.1, .35, .12), m.yellow, 0, 2.1, -1.4);
        for (const z of [.9, 2.2]) add(new T.BoxGeometry(2.2, .45, .55), m.bench, 0, .8, z);
        for (const x of [-1.35, 1.35]) add(new T.BoxGeometry(.06, .5, 5.2), m.steel, x, .95, 1.6);
      } else if (kind === 'ferry') {// Ruter's island ferry (about 24 m): dark hull, white superstructure, an open upper deck
        add(hullGeo(24, 6.6, 2.4, .9, 1.1), m.hullRed);add(deckGeo(24, 6.6, 2.4, .9, 1.1), m.deck);add(new T.BoxGeometry(6.62, .5, 20), m.white, 0, 1.0, 1.4);
        add(new T.BoxGeometry(5.4, 2.4, 13), m.white, 0, 2.3, 1.5);add(new T.BoxGeometry(5.45, .9, 12.6), m.glass, 0, 2.5, 1.5);
        add(new T.BoxGeometry(5.8, .14, 16), m.white, 0, 3.55, 1.5);add(new T.BoxGeometry(3, 1.6, 2.6), m.white, 0, 4.4, -2.5);add(new T.BoxGeometry(3.02, .7, 2.4), m.glass, 0, 4.6, -2.5);
        for (const x of [-2.85, 2.85]) add(new T.BoxGeometry(.05, .8, 15.5), m.steel, x, 4.0, 1.5);
        add(new T.BoxGeometry(1.4, .6, .1), m.navy, 0, 5.5, -2.5);
        for (const z of [3.5, 6, 8.5]) add(new T.BoxGeometry(4.8, .45, .6), m.bench, 0, 3.85, z);
      } else if (kind === 'kayak') {
        add(hullGeo(4.6, .62, .36, 0, .12), m.yellow);add(deckGeo(4.6, .62, .36, 0, .12, .13), m.yellow);
        add(new T.CylinderGeometry(.24, .26, .08, 14), m.black, 0, .16, .3);
      } else if (kind === 'scull') {// a single scull: 8.2 m, a slim white shell, riggers, two oars
        add(hullGeo(8.2, .34, .26, 0, .1), m.hullWhite);add(deckGeo(8.2, .34, .26, 0, .1, .11), m.white);
        add(new T.BoxGeometry(1.7, .03, .06), m.steel, 0, .32, .55);add(new T.BoxGeometry(.3, .06, .4), m.black, 0, .2, .2);
        for (const side of [-1, 1]) {const oar = new T.Group();oar.position.set(side * .82, .34, .55);const shaft = new T.Mesh(new T.CylinderGeometry(.018, .018, 2.9, 6), m.white);shaft.rotation.z = Math.PI / 2;shaft.position.x = side * .7;oar.add(shaft);
          const blade = new T.Mesh(new T.BoxGeometry(.48, .02, .2), m.red);blade.position.x = side * 2.05;oar.add(blade);oar.userData.side = side;oar.name = 'oar';g.add(oar);}
      } else if (kind === 'dinghy') {// a 4.2 m sailing dinghy: mast, boom, a sail that swings with the boom
        add(hullGeo(4.2, 1.4, .55, .7, .3), m.hullWhite);add(deckGeo(4.2, 1.4, .55, .7, .3), m.white);add(new T.BoxGeometry(.9, .08, 1.6), m.deck, 0, .33, .9);
        add(new T.CylinderGeometry(.035, .045, 6.2, 8), m.steel, 0, 3.4, -.55);
        const boomG = new T.Group();boomG.position.set(0, 1.25, -.55);boomG.name = 'boom';g.add(boomG);
        const boom = new T.Mesh(new T.CylinderGeometry(.03, .03, 2.6, 6), m.steel);boom.rotation.x = Math.PI / 2;boom.position.z = 1.3;boomG.add(boom);
        const sg = new T.BufferGeometry();sg.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0, 0, 2.55, 0, 5.3, .05, 0, 2.6, 1.0], 3));sg.setIndex([0, 1, 3, 0, 3, 2]);sg.computeVertexNormals();
        const sailM = new T.Mesh(sg, m.sail);sailM.castShadow = true;boomG.add(sailM);
        add(new T.BoxGeometry(.04, .6, .32), m.black, 0, -.35, 1.95);// the rudder
      }
      return g;
    }
    function boat(kind) {
      const g = boatModel(kind);if (W.SceneMatrices) {/* moving: plain matrices */}
      return g;
    }

    // ---------------- Near / far bookkeeping ----------------
    const parts = [];// {key, x, s, rIn, rOut, build() -> {obj, solids, floors, extra}, built}
    function part(key, x, s, rIn, rOut, build) {const P = {key, x, s, rIn, rOut, build, built: null};parts.push(P);return P;}
    function setOn(P, on) {
      if (on && !P.built) {
        P.built = P.build();if (P.built.obj) root.add(P.built.obj);if (P.built.far && farRoot) farRoot.add(P.built.far);
        if (P.built.solids && P.built.solids.length && o.onSolids) o.onSolids('hb:' + P.key, P.built.solids, true);
        if (P.built.floors && P.built.floors.length && o.onFloors) o.onFloors('hb:' + P.key, P.built.floors, true);
        if (P.built.trees && world.treeField) world.treeField.addSource(P.built.trees);
      } else if (!on && P.built) {
        const B = P.built;P.built = null;
        if (B.solids && B.solids.length && o.onSolids) o.onSolids('hb:' + P.key, B.solids, false);
        if (B.floors && B.floors.length && o.onFloors) o.onFloors('hb:' + P.key, null, false);
        if (B.trees && world.treeField) world.treeField.removeSource(B.trees);
        disposeObj(B.obj);disposeObj(B.far);if (B.imp) {if (B.imp.parent) B.imp.parent.remove(B.imp);if (B.imp.userData.ownGeo) B.imp.geometry.dispose();}
      }
    }

    // ---------------- The Opera roof at sunset ----------------
    const opera = (world.districts || []).flatMap(d => d.landmarks || []).find(l => l.kind === 'opera') || null;
    let operaMsgT = 0, operaTold = false;
    function operaTop(x, s, y) {
      if (!opera) return false;const c = opera.c, u = opera.axis, along = (x - c[0]) * u[0] + (s - c[1]) * u[1];
      const ring = [];for (let i = 0; i + 1 < opera.ring.length; i += 2) ring.push([opera.ring[i], opera.ring[i + 1]]);
      if (!H.inRing(x, s, ring) || along > -opera.L * .2 + 6) return false;
      return y > SEA + opera.roof * .8;
    }
    // the sun low in the west or north-west in the evening (Real conditions, or My choice of an evening hour)
    function sunsetNow() {
      const L = o.light;if (!L || !L.info) return {ok: false, why: 'no light'};const I = L.info();if (!I || !I.sun) return {ok: false, why: 'no light'};
      const el = I.sun.el, az = I.sun.az;const ok = el > -2.5 && el < 7 && az > 205 && az < 345;return {ok, why: ok ? '' : 'day', el, az, I};
    }

    // ---------------- The sauna raft ----------------
    const RL = 12, RB = 5.2, DECK_Y = WATER + .55;// the raft: 12 m along the quay, 5.2 m wide; the deck's top
    const RF = (a, b) => frameP(RAFT.x, RAFT.s, RAFT.h, a, b);// a across (into the fjord +), b along
    // the cabin at the north-east end: b 1.2..6; door on the deck side (b = 1.2), benches along the far wall (b 5..6)
    const CAB = {a0: -2.4, a1: 2.4, b0: 1.2, b1: 5.9, top: 2.5};
    const BENCH = [{a: -1.2, b: 5.25, y: .95}, {a: 0, b: 5.25, y: .95}, {a: 1.2, b: 5.25, y: .95}, {a: -1.6, b: 4.2, y: .5}, {a: 1.6, b: 4.2, y: .5}];
    const STOVE = {a: 1.75, b: 2.1};
    const LADDER = {a: RB / 2 + .25, b: -4.8};// the ladder on the fjord side near the south-west end
    const JUMP = {a: 0, b: -5.4};
    let steam = null;
    function buildRaft() {
      const m = mats(), g = new T.Group();g.name = 'Sauna raft (Langkaia)';const cx = RAFT.x, cs = RAFT.s, h = RAFT.h, y = DECK_Y;
      boxAt(g, m.deck, 0, 0, y - .08, RB, .16, RL, cx, cs, h);
      for (const a of [-RB / 2 + .6, RB / 2 - .6]) {const f = boxAt(g, m.float, a, 0, WATER - .05, .9, .7, RL - .4, cx, cs, h);f.castShadow = false;}
      // cabin walls (door gap on the deck side), the window toward the fjord, the roof and the chimney
      const wallH = CAB.top, wy = y + wallH / 2;
      boxAt(g, m.cabin, CAB.a0 + .06, (CAB.b0 + CAB.b1) / 2, wy, .12, wallH, CAB.b1 - CAB.b0, cx, cs, h);
      boxAt(g, m.cabin, CAB.a1 - .06, (CAB.b0 + CAB.b1) / 2 + 1.2, wy, .12, wallH, CAB.b1 - CAB.b0 - 2.4, cx, cs, h);
      boxAt(g, m.cabin, CAB.a1 - .06, CAB.b0 + .3, wy, .12, wallH, .6, cx, cs, h);
      boxAt(g, m.cabin, CAB.a1 - .06, CAB.b0 + 1.2, y + .45, .12, .9, 1.2, cx, cs, h);boxAt(g, m.cabin, CAB.a1 - .06, CAB.b0 + 1.2, y + 2.25, .12, .5, 1.2, cx, cs, h);
      boxAt(g, m.glass, CAB.a1 - .02, CAB.b0 + 1.2, y + 1.45, .04, 1.1, 1.2, cx, cs, h);// the window over the fjord
      boxAt(g, m.cabin, 0, CAB.b1 - .06, wy, CAB.a1 - CAB.a0, wallH, .12, cx, cs, h);
      boxAt(g, m.cabin, -1.45, CAB.b0 + .06, wy, 2.0, wallH, .12, cx, cs, h);boxAt(g, m.cabin, 1.75, CAB.b0 + .06, wy, 1.3, wallH, .12, cx, cs, h);boxAt(g, m.cabin, .15, CAB.b0 + .06, y + 2.3, 1.0, .4, .12, cx, cs, h);
      const roof = boxAt(g, m.black, 0, (CAB.b0 + CAB.b1) / 2, y + wallH + .1, CAB.a1 - CAB.a0 + .5, .16, CAB.b1 - CAB.b0 + .5, cx, cs, h);roof.rotation.z = .04;
      const ch = new T.Mesh(new T.CylinderGeometry(.09, .09, 1.6, 8), m.steel), cp = RF(STOVE.a, STOVE.b);ch.position.set(cp[0], y + wallH + .6, cp[1]);g.add(ch);
      // inside: benches (two levels), the stove with its stones, a bucket
      boxAt(g, m.bench, 0, 5.25, y + .9, 4.5, .08, 1.0, cx, cs, h);boxAt(g, m.wood, 0, 5.25, y + .45, 4.5, .9, .9, cx, cs, h);
      boxAt(g, m.bench, -1.6, 4.2, y + .45, 1.0, .08, 1.1, cx, cs, h);boxAt(g, m.bench, 1.6, 4.2, y + .45, 1.0, .08, 1.1, cx, cs, h);
      boxAt(g, m.black, STOVE.a, STOVE.b, y + .4, .55, .8, .55, cx, cs, h);
      const st = boxAt(g, m.stones, STOVE.a, STOVE.b, y + .86, .5, .14, .5, cx, cs, h);st.castShadow = false;
      boxAt(g, m.wood, 1.2, 2.4, y + .14, .3, .28, .3, cx, cs, h);
      // the deck: a railing on the quay side and the cabin end, a bench, the ladder down into the water
      for (const b of [-5.9, -3, 0]) boxAt(g, m.steel, -RB / 2 + .05, b, y + .5, .05, 1.0, .05, cx, cs, h);
      boxAt(g, m.steel, -RB / 2 + .05, -2.95, y + 1.0, .05, .05, 5.9, cx, cs, h);
      boxAt(g, m.bench, -1.8, -2.4, y + .45, .5, .08, 2.2, cx, cs, h);boxAt(g, m.wood, -1.8, -2.4, y + .22, .4, .44, 2.0, cx, cs, h);
      for (const d of [-.25, .25]) boxAt(g, m.steel, LADDER.a, LADDER.b + d, y - .5, .05, 2.0, .05, cx, cs, h);
      for (let k = 0; k < 4; k++) boxAt(g, m.steel, LADDER.a, LADDER.b, y - 1.3 + k * .4, .05, .04, .5, cx, cs, h);
      // the gangway from the quay
      const q = RAFT.quay, qy = world.yLocal(q[0], q[1]), near = RF(-RB / 2, -1.2), len = Math.hypot(near[0] - q[0], near[1] - q[1]);
      const gw = new T.Mesh(new T.BoxGeometry(1.1, .08, len + .4), m.deck);gw.position.set((q[0] + near[0]) / 2, (qy + y) / 2, (q[1] + near[1]) / 2);
      gw.rotation.order = 'YXZ';gw.rotation.y = Math.atan2(-(near[0] - q[0]), -(near[1] - q[1]));gw.rotation.x = Math.atan2(qy - y, len);gw.castShadow = gw.receiveShadow = true;g.add(gw);
      // the sign on the quay
      const sg = signMesh(['BADSTU · SAUNA', 'Oslo Badstuforening · Langkaia'], 1.7, .7, '#3e2723');const sp = frameP(RAFT.x, RAFT.s, RAFT.h, -RB / 2 - 2.4, .6);sg.position.set(sp[0], world.yLocal(sp[0], sp[1]), sp[1]);sg.rotation.y = -RAFT.h + Math.PI / 2;g.add(sg);
      // steam over the stones (shown after löyly)
      if (m.steam) {steam = new T.Mesh(new T.PlaneGeometry(1.4, 1.4), m.steam);const p = RF(STOVE.a - .2, STOVE.b + .2);steam.position.set(p[0], y + 1.6, p[1]);steam.userData.noMerge = true;steam.renderOrder = 2;g.add(steam);}
      if (o.lib && o.lib.mergeStatic) o.lib.mergeStatic(g, me => me === steam, {share: true});
      // walk: the deck and the gangway are floors; the cabin walls, the stove and the railing are solids
      const sol = [];const wall = (a0, a1, b0, b1, top = wallH) => sol.push(solid(ring4(cx, cs, h, a0, a1, b0, b1), y - .2, y + top));
      wall(CAB.a0, CAB.a0 + .14, CAB.b0, CAB.b1);wall(CAB.a1 - .14, CAB.a1, CAB.b0, CAB.b1);wall(CAB.a0, CAB.a1, CAB.b1 - .14, CAB.b1);
      wall(CAB.a0, -.45, CAB.b0, CAB.b0 + .14);wall(1.1, CAB.a1, CAB.b0, CAB.b0 + .14);
      wall(STOVE.a - .3, STOVE.a + .3, STOVE.b - .3, STOVE.b + .3, .9);wall(-2.3, 2.3, 4.8, 5.8, .95);
      wall(-RB / 2 - .05, -RB / 2 + .1, -6, -1.9, 1.05);// the railing (the gangway comes on at b -1.2)
      const fl = [floor('Sauna raft', ring4(cx, cs, h, -RB / 2, RB / 2, -RL / 2, RL / 2), y)];
      {const qq = toW(q[0], q[1]), nw = toW(near[0], near[1]), dx = nw.x - qq.x, dz = nw.z - qq.z, L2 = dx * dx + dz * dz, nx = -dz / Math.sqrt(L2) * .7, nz = dx / Math.sqrt(L2) * .7;
        fl.push(floor('Sauna raft gangway', [{x: qq.x + nx, z: qq.z + nz}, {x: nw.x + nx, z: nw.z + nz}, {x: nw.x - nx, z: nw.z - nz}, {x: qq.x - nx, z: qq.z - nz}], p => {const t = clamp(((p.x - qq.x) * dx + (p.z - qq.z) * dz) / L2, 0, 1);return qy + (y - qy) * t;}));}
      return {obj: g, solids: sol, floors: fl};
    }
    const raftPart = part('raft', RAFT.x, RAFT.s, 260, 380, buildRaft);
    const onRaft = (x, s, y) => {const l = frameL(RAFT.x, RAFT.s, RAFT.h, x, s);return Math.abs(l.a) < RB / 2 + .3 && Math.abs(l.b) < RL / 2 + .3 && Math.abs(y - DECK_Y) < .6 ? l : null;};
    const heat = {heat: 0, steam: 0, hot: 0};let heatWhere = 'deck', dipArmed = false;

    // ---------------- Jetties: piers, signs; the boat taxi; the B1 ferry ----------------
    function buildJetty(J) {
      const m = mats(), g = new T.Group();g.name = 'Jetty ' + J.name;
      const ly = world.yLocal(J.land[0], J.land[1]), dx = J.boat[0] - J.land[0], ds = J.boat[1] - J.land[1], L = Math.hypot(dx, ds), out = Math.atan2(dx, -ds), len = Math.max(2, L - 2.2);
      const deckY = Math.max(WATER + .6, Math.min(ly, WATER + 1.6)), mid = [J.land[0] + dx / L * len / 2, J.land[1] + ds / L * len / 2];
      boxAt(g, m.deck, 0, 0, deckY - .1, 2.6, .2, len + 1, mid[0], mid[1], out);
      for (let b = -len / 2; b <= len / 2; b += 2.5) for (const a of [-1.15, 1.15]) {const p = boxAt(g, m.wood, a, b, (deckY + SEA - 1.5) / 2, .22, deckY - SEA + 1.3, .22, mid[0], mid[1], out);p.castShadow = false;}
      if (ly > deckY + .3) {// steps down from a high quay
        const steps = Math.ceil((ly - deckY) / .2);for (let k = 0; k < steps; k++) boxAt(g, m.deck, 0, -len / 2 - .2 - k * .28, deckY + (k + .5) * (ly - deckY) / steps - .1, 2.2, (ly - deckY) / steps + .02, .3, mid[0], mid[1], out);
      }
      const sg = signMesh([J.ferry ? 'BÅTTAXI · B1' : 'BÅTTAXI', J.name], 1.5, .7);const sp = frameP(mid[0], mid[1], out, 1.6, -len / 2 + .4);sg.position.set(sp[0], deckY, sp[1]);sg.rotation.y = -out - Math.PI / 2;g.add(sg);
      // the ferry's stop: a floating pontoon along its right side, against the quay (the ferry lies at H.FERRY.berth)
      let pontoon = null;const B = J.ferry && H.FERRY.berth[J.id];
      if (B) {
        const q = frameP(B[0], B[1], B[2], 6.6, 0), py = Math.max(WATER + .6, Math.min(groundL(q[0], q[1]), WATER + 1.2));J.pontoonY = py;
        boxAt(g, m.deck, 4.9, 0, py - .1, 2.6, .2, 16, B[0], B[1], B[2]);boxAt(g, m.float, 4.9, 0, (py - .2 + WATER - .4) / 2, 2.4, py - .2 - WATER + .4, 15.6, B[0], B[1], B[2]);
        for (const b of [-7.6, 7.6]) boxAt(g, m.steel, 6.1, b, py + .5, .08, 1, .08, B[0], B[1], B[2]);
        pontoon = floor('Ferry pontoon ' + J.name, ring4(B[0], B[1], B[2], 3.6, 6.2, -8, 8), py);
      }
      if (o.lib && o.lib.mergeStatic) o.lib.mergeStatic(g, () => false, {share: true});
      const fl = [floor('Jetty ' + J.name, ring4(mid[0], mid[1], out, -1.3, 1.3, -len / 2 - .6 - (ly > deckY + .3 ? Math.ceil((ly - deckY) / .2) * .28 : 0), len / 2 + .5), p => {
        const l = toL(p.x, p.z), f = frameL(mid[0], mid[1], out, l.x, l.s);if (f.b > -len / 2) return deckY;const k = clamp((-len / 2 - f.b) / Math.max(.3, Math.ceil((ly - deckY) / .2) * .28), 0, 1);return deckY + (ly - deckY) * k;})];
      J.deckY = deckY;J.mid = mid;J.out = out;J.len = len;if (pontoon) fl.push(pontoon);
      return {obj: g, floors: fl, solids: []};
    }
    for (const J of H.JETTIES) {J.ferry = H.FERRY.stops.includes(J.id);part('jetty:' + J.id, J.land[0], J.land[1], 300, 450, () => buildJetty(J));}
    const onJetty = (x, s) => H.JETTIES.find(J => J.mid && (() => {const f = frameL(J.mid[0], J.mid[1], J.out, x, s);return Math.abs(f.a) < 2 && f.b > -J.len / 2 - 3 && f.b < J.len / 2 + 1;})()) || null;
    const TAXI = {v: 9, a: 1.2, come: 14, board: 8, linger: 14};
    const price = R => Math.round((60 + H.trip(R.pts).L / 1000 * 55) / 10) * 10;
    let taxi = null;// my own trip: {from, to, R, T, t0 (departure, ms), dur (s), obj}
    const remoteTaxis = new Map();// id -> {key, R, T, t0, obj}
    function taxiState(R, Tr, t0, now) {
      // before t0: coming in along the approach (the first leg reversed, from the lane point); then the trip; then lingering at the pier
      const t = (now - t0) / 1000, dur = H.tripTime(Tr, TAXI.v, TAXI.a);
      if (t < -TAXI.board) {const k = clamp01(1 - (-t - TAXI.board) / TAXI.come), A = R.pts[1], B = R.pts[0], e = 1 - Math.pow(1 - k, 2);return {x: A[0] + (B[0] - A[0]) * e, s: A[1] + (B[1] - A[1]) * e, h: Math.atan2(B[0] - A[0], -(B[1] - A[1])) * (1 - e) + R.from.h * e * 0 + (e > .98 ? 0 : 0), phase: 'coming', k};}
      if (t < 0) return {x: R.pts[0][0], s: R.pts[0][1], h: R.from.h, phase: 'boarding', left: -t};
      if (t < dur) {const p = H.along(Tr, H.tripAt(Tr, t, TAXI.v, TAXI.a));return {x: p.x, s: p.s, h: p.h, phase: 'sailing', t, dur};}
      const e = R.pts[R.pts.length - 1];return {x: e[0], s: e[1], h: R.to.h, phase: t < dur + TAXI.linger ? 'arrived' : 'gone'};
    }
    function placeBoat(obj, x, s, h, y = WATER, roll = 0, pitch = 0) {obj.position.set(x, y, s);obj.rotation.set(0, 0, 0);obj.rotation.order = 'YXZ';obj.rotation.y = -h;obj.rotation.z = roll;obj.rotation.x = pitch;}
    const bob = (t, k = 1) => Math.sin(t * 1.3) * .04 * k + Math.sin(t * .7 + 1) * .03 * k;
    let ferryObj = null, ferryPos = null;

    // ---------------- The islands (built near) ----------------
    const lin = c => Math.pow(clamp01(c), 2.2);// vertex colours are linear
    function buildIsland(I) {
      const m = mats(), g = new T.Group();g.name = 'Island ' + I.name;
      const nx = I.nx, ns = I.ns, pos = new Float32Array(nx * ns * 3), col = new Float32Array(nx * ns * 3), idx = [];
      const C = {beach: [.70, .64, .50], shore: [.34, .33, .29], wood: [.24, .33, .18], scrub: [.36, .40, .22], rock: [.36, .35, .31], grass: [.38, .50, .24], meadow: [.50, .56, .30], under: [.42, .40, .33], deep: [.25, .28, .27]};
      for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) {
        const x = I.x0 + i * I.step, s = I.s0 + j * I.step, k = j * nx + i, hh = I.h[k], y = islandY(I, x, s);
        pos[k * 3] = x;pos[k * 3 + 1] = y;pos[k * 3 + 2] = s;
        let c;
        if (hh < .1) c = hh < -1 ? C.deep : C.under;
        else if (hh < 1.1) c = I.areas.some(A => A.k === 'beach' && H.inRing(x, s, A.ring)) ? C.beach : C.shore;// (sand only on OSM's beaches; elsewhere stones and rock)
        else {const a = I.areas.find(A => H.inRing(x, s, A.ring));c = a ? C[a.k] : C.grass;
          // steep ground is rock
          const sl = Math.abs(H.heightOn(I, x + 4, s) - H.heightOn(I, x - 4, s)) + Math.abs(H.heightOn(I, x, s + 4) - H.heightOn(I, x, s - 4));if (sl > 4.5) c = C.rock;}
        const v = .9 + hxs(x, s) * .2;col[k * 3] = lin(c[0] * v);col[k * 3 + 1] = lin(c[1] * v);col[k * 3 + 2] = lin(c[2] * v);
      }
      for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nx - 1; i++) {const a = j * nx + i, b = a + 1, c2 = a + nx, d = c2 + 1;if (I.h[a] < -1.5 && I.h[b] < -1.5 && I.h[c2] < -1.5 && I.h[d] < -1.5) continue;idx.push(a, c2, b, b, c2, d);}
      const geo = new T.BufferGeometry();geo.setAttribute('position', new T.BufferAttribute(pos, 3));geo.setAttribute('color', new T.BufferAttribute(col, 3));geo.setIndex(idx);geo.computeVertexNormals();
      const groundM = new T.Mesh(geo, m.ground);groundM.receiveShadow = true;groundM.name = 'Island ground';groundM.userData.noMerge = true;g.add(groundM);
      // the water round it (a little beyond the box, so the far land's coarse island does not show through)
      const pad = 160, wg = new T.PlaneGeometry(I.x1 - I.x0 + 2 * pad, I.s1 - I.s0 + 2 * pad);wg.rotateX(-Math.PI / 2);wg.translate((I.x0 + I.x1) / 2, WATER, (I.s0 + I.s1) / 2);
      if (I.key === 'hovedoya') {const p = wg.attributes.position;for (let k = 0; k < p.count; k++) if (p.getZ(k) < I.s0) p.setZ(k, I.s0);}// (the west tile has its own sea north of the seam)
      const water = new T.Mesh(wg, m.water);water.name = 'Island sea';water.receiveShadow = true;water.userData.noMerge = true;g.add(water);
      // paths: ribbons on the ground
      {const P = [], ix2 = [];
        for (const pa of I.paths) {
          const w = pa.wide ? 1.5 : .8, pts = [];for (let k = 0; k + 1 < pa.p.length; k++) {const a = pa.p[k], b = pa.p[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 3));for (let q = 0; q < n; q++) pts.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n]);}pts.push(pa.p[pa.p.length - 1]);
          for (let k = 0; k < pts.length; k++) {const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx2 = -(b[1] - a[1]) / L * w, ns2 = (b[0] - a[0]) / L * w, base = P.length / 3;
            for (const sd of [-1, 1]) {const x = pts[k][0] + nx2 * sd, s = pts[k][1] + ns2 * sd;P.push(x, groundL(x, s) + .07, s);}
            if (k) ix2.push(base - 2, base, base - 1, base - 1, base, base + 1);}
        }
        if (P.length) {const pg = new T.BufferGeometry();pg.setAttribute('position', new T.Float32BufferAttribute(P, 3));pg.setIndex(ix2);pg.computeVertexNormals();const pm = new T.Mesh(pg, m.path);pm.receiveShadow = true;pm.userData.noMerge = true;pm.name = 'Island paths';g.add(pm);}}
      // buildings: walls and a flat roof (wooden cabins in red, ochre or white; the stone powder magazines grey)
      const sol = [];
      {const P = [], Cc = [], R = [];
        for (const b of I.buildings) {
          const ys = b.ring.map(p => groundL(p[0], p[1])), y0 = Math.min(...ys) - .3, top = Math.max(...ys) + b.h, hv = hash(Math.round(b.ring[0][0] * 7) ^ Math.round(b.ring[0][1] * 3));
          const c = b.h > 5 ? [.62, .6, .56] : hv < .45 ? [.55, .16, .12] : hv < .7 ? [.78, .6, .3] : [.9, .89, .84];
          for (let k = 0; k < b.ring.length; k++) {const a = b.ring[k], q = b.ring[(k + 1) % b.ring.length];P.push(a[0], y0, a[1], q[0], y0, q[1], q[0], top, q[1], a[0], y0, a[1], q[0], top, q[1], a[0], top, a[1]);for (let r = 0; r < 6; r++) Cc.push(lin(c[0]), lin(c[1]), lin(c[2]));}
          const tris = T.ShapeUtils.triangulateShape(b.ring.map(p => new T.Vector2(p[0], p[1])), []);for (const t of tris) for (const v of t) R.push(b.ring[v][0], top, b.ring[v][1]);
          sol.push(solid(b.ring.map(p => toW(p[0], p[1])), y0, top));
        }
        if (P.length) {const bg = new T.BufferGeometry();bg.setAttribute('position', new T.Float32BufferAttribute(P, 3));bg.setAttribute('color', new T.Float32BufferAttribute(Cc, 3));bg.computeVertexNormals();
          const bm = new T.Mesh(bg, m.house);bm.castShadow = bm.receiveShadow = true;bm.material.side = T.DoubleSide;g.add(bm);
          const rg = new T.BufferGeometry();rg.setAttribute('position', new T.Float32BufferAttribute(R, 3));rg.computeVertexNormals();const rm = new T.Mesh(rg, m.roof);rm.material.side = T.DoubleSide;rm.castShadow = true;g.add(rm);}}
      // Hovedøya kloster: the Cistercian abbey's ruin (1147–1532), low stone walls on its outline with gaps where the doors were
      if (I.ruin) {
        const P = [];const r = I.ruin, n = r.length;
        for (let k = 0; k < n; k++) {
          const a = r[k], q = r[(k + 1) % n], L = Math.hypot(q[0] - a[0], q[1] - a[1]);if (L < .5 || hash(k * 31 + 7) < .12) continue;
          const hgt = .7 + hash(k * 17 + 3) * 2.4, nx2 = -(q[1] - a[1]) / L * .55, ns2 = (q[0] - a[0]) / L * .55, y0 = Math.min(groundL(a[0], a[1]), groundL(q[0], q[1])) - .3, top = y0 + .3 + hgt;
          const c4 = [[a[0] + nx2, a[1] + ns2], [q[0] + nx2, q[1] + ns2], [q[0] - nx2, q[1] - ns2], [a[0] - nx2, a[1] - ns2]];
          for (let e = 0; e < 4; e++) {const u = c4[e], v = c4[(e + 1) % 4];P.push(u[0], y0, u[1], v[0], y0, v[1], v[0], top, v[1], u[0], y0, u[1], v[0], top, v[1], u[0], top, u[1]);}
          P.push(c4[0][0], top, c4[0][1], c4[1][0], top, c4[1][1], c4[2][0], top, c4[2][1], c4[0][0], top, c4[0][1], c4[2][0], top, c4[2][1], c4[3][0], top, c4[3][1]);
          sol.push(solid(c4.map(p => toW(p[0], p[1])), y0, top));
        }
        const rg = new T.BufferGeometry();rg.setAttribute('position', new T.Float32BufferAttribute(P, 3));rg.computeVertexNormals();const rm = new T.Mesh(rg, m.stone);rm.material.side = T.DoubleSide;rm.castShadow = rm.receiveShadow = true;rm.name = 'Hovedøya kloster';g.add(rm);
        const c = r.reduce((acc, p) => [acc[0] + p[0] / n, acc[1] + p[1] / n], [0, 0]), sp = [c[0] + 4, c[1] - 26];
        const sg = signMesh(['HOVEDØYA KLOSTER', 'Cistercian abbey 1147–1532 · ruin'], 1.6, .7, '#33691e');sg.position.set(sp[0], groundL(sp[0], sp[1]), sp[1]);sg.rotation.y = Math.PI;g.add(sg);
      }
      // the ferry quay sign is the jetty's; a beach sign at the biggest beach
      // trees: in the woods and the scrub, a few on the grass, never on paths, buildings, the ruin or the beach
      let recs = [], imp = null, src = null;
      const kit = world.treeKit;
      if (kit && kit.rec) {
        const nearPath = (x, s) => I.paths.some(pa => pa.p.some((p, k) => {if (k === 0) return false;const a = pa.p[k - 1], dx = p[0] - a[0], ds = p[1] - a[1], L2 = dx * dx + ds * ds || 1, t = clamp(((x - a[0]) * dx + (s - a[1]) * ds) / L2, 0, 1);return Math.hypot(x - a[0] - dx * t, s - a[1] - ds * t) < 2.2;}));
        const inB = (x, s) => I.buildings.some(b => H.inRing(x, s, b.ring)) || (I.ruin && H.inRing(x, s, I.ruin));
        // (a 6.5 m grid over the whole island; both islands are wooded: Gressholmen's woods are mostly not drawn in OSM)
        for (let s = I.s0 + 3; s < I.s1; s += 6.5) for (let x = I.x0 + 3; x < I.x1; x += 6.5) {
          const jx = x + (hxs(x, s, 1) - .5) * 5, js = s + (hxs(x, s, 2) - .5) * 5, hh = H.heightOn(I, jx, js);if (hh < 1.6) continue;
          const a = I.areas.find(A => (A.k === 'wood' || A.k === 'scrub' || A.k === 'beach' || A.k === 'meadow') && H.inRing(jx, js, A.ring));
          const dens = a ? (a.k === 'wood' ? .85 : a.k === 'scrub' ? .35 : a.k === 'meadow' ? .03 : 0) : I.key === 'gressholmen' ? .4 : .12;if (hxs(jx, js, 3) > dens) continue;
          if (nearPath(jx, js) || inB(jx, js)) continue;
          const ht = a && a.k === 'scrub' ? 3 + hxs(jx, js, 4) * 3 : 7 + hxs(jx, js, 5) * 9;
          recs.push(kit.rec(jx, islandY(I, jx, js), js, ht, I.key === 'hovedoya' ? 'broad' : 'wood'));
        }
        if (recs.length > 7000) recs = recs.filter((r, k) => k % Math.ceil(recs.length / 7000) === 0);// (a budget: one picture each)
        if (recs.length) {imp = kit.impostors(g, recs, {cut: 'near', name: 'Island trees ' + I.name});src = kit.listSource(recs);}
      }
      // far copy (lifted a little over the far land's coarse ground)
      let farG = null;
      if (farRoot) {farG = new T.Group();farG.name = 'Island (far) ' + I.name;farG.position.y = 1.2;
        const fg = new T.Mesh(geo, m.ground);fg.userData.sharedGeo = true;farG.add(fg);
        if (recs.length && kit && kit.impostors) {const tg = new T.Group();tg.position.y = -1.2;farG.add(tg);kit.impostors(tg, recs, {cut: 'far', name: 'Island trees (far) ' + I.name});}}// the woods seen from afar (past the near camera's reach)// (the far land's own sea is round it)
      // walk: the island's ground is a floor of its own (the beaches go down into the water; deep water = swimming)
      const fl = [{name: 'Island ' + I.name, points: [[I.x0, I.s0], [I.x1, I.s0], [I.x1, I.s1], [I.x0, I.s1]].map(([x, s]) => toW(x, s)), height: p => {const l = toL(p.x, p.z);return islandY(I, l.x, l.s);}, ceilingHeight: Infinity, surfaceKind: 'grass'}];
      return {obj: g, far: farG, solids: sol, floors: fl, trees: src, imp};
    }
    for (const I of islands) part('island:' + I.key, (I.x0 + I.x1) / 2, (I.s0 + I.s1) / 2, 900 + Math.hypot(I.x1 - I.x0, I.s1 - I.s0) / 2, 1300 + Math.hypot(I.x1 - I.x0, I.s1 - I.s0) / 2, () => buildIsland(I));

    // ---------------- The kayak hire, the rowing and sailing places ----------------
    // (the launch spots are the nearest clear water; found the first time they are needed)
    const nearestSea = (x, s, r = 4, R = 90) => {for (let d = 0; d <= R; d += 1.5) for (let a = 0; a < Math.max(1, d * 4); a++) {const t = a / Math.max(1, d * 4) * 2 * Math.PI, px = x + Math.cos(t) * d, ps = s + Math.sin(t) * d;if (!sea(px, ps)) continue;let ok = true;for (let q = 0; q < 8 && ok; q++) if (!sea(px + Math.cos(q * Math.PI / 4) * r, ps + Math.sin(q * Math.PI / 4) * r)) ok = false;if (ok) return [px, ps];}return null;};
    const nearestLand = (x, s, R = 30) => {for (let d = 0; d <= R; d += .75) for (let a = 0; a < Math.max(1, d * 4); a++) {const t = a / Math.max(1, d * 4) * 2 * Math.PI, px = x + Math.cos(t) * d, ps = s + Math.sin(t) * d;if (sea(px, ps)) continue;let ok = true;for (let q = 0; q < 6 && ok; q++) if (sea(px + Math.cos(q * Math.PI / 3) * 1.2, ps + Math.sin(q * Math.PI / 3) * 1.2)) ok = false;if (ok && groundL(px, ps) > SEA + .3) return [px, ps];}return null;};
    let kayakLaunch = null;
    function buildRack(x, s, label, n, kind) {
      const m = mats(), g = new T.Group();g.name = label;const y = world.yLocal(x, s);
      boxAt(g, m.wood, 0, -.9, y + .45, .12, .9, .12, x, s, 0);boxAt(g, m.wood, 0, .9, y + .45, .12, .9, .12, x, s, 0);
      for (let k = 0; k < n; k++) {const b = boat(kind);b.position.set(x + (k - (n - 1) / 2) * .7, y + .35 + (k % 2) * .5, s);b.rotation.y = Math.PI / 2;b.scale.setScalar(kind === 'scull' ? .5 : 1);g.add(b);}
      const sg = signMesh(label.split(' · '), 1.7, .7, '#004d40');sg.position.set(x, y, s - 2.2);g.add(sg);
      if (o.lib && o.lib.mergeStatic) o.lib.mergeStatic(g, () => false, {share: true});
      return {obj: g};
    }
    part('kayak-hire', KAYAK_HIRE.x, KAYAK_HIRE.s, 220, 330, () => buildRack(KAYAK_HIRE.x, KAYAK_HIRE.s, 'KAJAKK · KAYAKS · Akerselva Padleklubb', 4, 'kayak'));
    // the buoys of a course: one instanced mesh, built near
    function buoyMesh(list, color) {
      const m = mats(), geo = new T.CylinderGeometry(.35, .45, 1.1, 10);geo.translate(0, .3, 0);
      const im = new T.InstancedMesh(geo, color === 'yellow' ? m.yellow : m.orange, list.length), d = new T.Object3D();
      list.forEach((p, i) => {d.position.set(p[0], WATER, p[1]);d.scale.setScalar(p[2] || 1);d.updateMatrix();im.setMatrixAt(i, d.matrix);});im.castShadow = true;im.userData.noMerge = true;return im;
    }
    const rowLane = (() => {const [a, b] = [ROWING.start, ROWING.finish], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];return {a, b, L, u, n: [-u[1], u[0]], h: Math.atan2(u[0], -u[1])};})();
    function buildRowing() {
      const g = new T.Group();g.name = 'Rowing course (Bestumkilen)';const list = [];
      for (let d = 0; d <= rowLane.L + .1; d += 25) for (const off of [-9, 9]) list.push([rowLane.a[0] + rowLane.u[0] * d + rowLane.n[0] * off, rowLane.a[1] + rowLane.u[1] * d + rowLane.n[1] * off, d % 250 === 0 ? 1.3 : .6]);
      g.add(buoyMesh(list, 'yellow'));
      const land = nearestLand(rowLane.a[0], rowLane.a[1], 60) || ROWING.club;
      const r = buildRack(land[0], land[1], 'ROKLUBB · ROWING · Single scull, 500 m', 2, 'scull');g.add(r.obj);ROWING.land = land;
      return {obj: g};
    }
    part('rowing', ROWING.start[0], ROWING.start[1], 500, 750, buildRowing);
    let sailMarks = null;// [[x, s], …] laid by the wind when a race starts
    function buildSailing() {
      const g = new T.Group();g.name = 'Sailing (KNS)';const land = nearestLand(SAILING.pier[0], SAILING.pier[1], 80) || SAILING.pier;SAILING.land = land;
      const r = buildRack(land[0], land[1], 'SEILING · SAILING · KNS Dronningen', 2, 'dinghy');g.add(r.obj);
      return {obj: g};
    }
    part('sailing', SAILING.pier[0], SAILING.pier[1], 500, 750, buildSailing);
    let marksObj = null;

    // ---------------- HUD ----------------
    const hud = doc ? Object.assign(doc.createElement('div'), {id: 'hbHud'}) : null, board = doc ? Object.assign(doc.createElement('div'), {id: 'hbBoard'}) : null;
    const css = 'position:fixed;left:50%;transform:translateX(-50%);z-index:30;font:600 15px/1.35 system-ui,Segoe UI,Arial,sans-serif;color:#fff;pointer-events:none;';
    if (hud) {hud.style.cssText = css + 'top:14px;text-align:center;background:rgba(6,28,44,.66);border-radius:10px;padding:8px 16px;min-width:300px;';hud.hidden = true;doc.body.appendChild(hud);}
    if (board) {board.style.cssText = css + 'top:9%;width:min(560px,92vw);background:rgba(6,20,34,.92);border:2px solid #0277bd;border-radius:12px;padding:14px 20px;';board.hidden = true;doc.body.appendChild(board);}
    const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]), ft = H.fmt;
    let hudKey = '';const showHud = html => {if (!hud) return;if (html === null) {hud.hidden = true;hudKey = '';return;}if (html !== hudKey) {hud.innerHTML = html;hudKey = html;}hud.hidden = false;};
    const meter = (v, col) => `<span style="display:inline-block;width:130px;height:10px;background:rgba(255,255,255,.18);border-radius:5px;vertical-align:middle;margin:0 6px;overflow:hidden"><span style="display:block;height:100%;width:${Math.round(clamp01(v) * 100)}%;background:${col}"></span></span>`;
    const heatHtml = () => {const v = heat.heat, col = v > .9 ? '#ff3d00' : v > .6 ? '#ff9100' : v > .3 ? '#ffd54f' : '#4fc3f7';return `🔥 Heat ${meter(v, col)} ${v > .92 ? '<span style="color:#ff8a65">too hot: cool off in the fjord!</span>' : v > .7 ? 'warm through: a dip in the fjord?' : ''}`;};

    // ---------------- Swimming: the shared swimming (game-water.js, issue #253) in the fjord ----------------
    // The fjord is a body of water for game-water.js: its edge comes from the sea mask (the raft counts as an edge), and where
    // you climb out is ours: the raft's deck by the ladder, a jetty, an island's beach or the nearest shore.
    const seaCache = new Map();
    const seaQ = (x, s) => {const k = Math.round(x * 2) * 100003 + Math.round(s * 2);let v = seaCache.get(k);if (v === undefined) {if (seaCache.size > 60000) seaCache.clear();v = sea(x, s) && !(raftPart.built && raftHit(x, s));seaCache.set(k, v);}return v;};
    const raftHit = (x, s) => {const l = frameL(RAFT.x, RAFT.s, RAFT.h, x, s);return Math.abs(l.a) < RB / 2 + .2 && Math.abs(l.b) < RL / 2 + .2;};
    const RADII = [.5, 1, 1.5, 2.2, 3, 4.5, 6];
    function fjordEdge(x, s) {
      for (const r of RADII) {
        let best = null;
        for (let k = 0; k < 16; k++) {const t = k / 16 * 2 * Math.PI, px = x + Math.cos(t) * r, ps = s + Math.sin(t) * r;if (!seaQ(px, ps) && !best) best = {px, ps};}
        if (best) {const dx = x - best.px, ds = s - best.ps, d = Math.hypot(dx, ds) || 1e-6, inside = seaQ(x, s);return inside ? {d, nx: dx / d, ns: ds / d, px: best.px, ps: best.ps} : {d: -d, nx: -dx / d, ns: -ds / d, px: best.px, ps: best.ps};}
      }
      return {d: 6.5, nx: 0, ns: 0, px: x, ps: s};
    }
    // where you come out: by the raft its deck; near a jetty its deck; on an island its beach; else the shore you are at; out in open
    // water (sent out by the cold) the nearest of those
    function fjordOut(x, s, h, e) {
      const lr = frameL(RAFT.x, RAFT.s, RAFT.h, x, s);
      if (raftPart.built && Math.abs(lr.a) < RB / 2 + 2.5 && Math.abs(lr.b) < RL / 2 + 2.5) {const q = RF(clamp(lr.a, -RB / 2 + .8, RB / 2 - .8), clamp(lr.b, -RL / 2 + .8, CAB.b0 - .5));return {x: q[0], s: q[1], y: DECK_Y + .03, h: RAFT.h + Math.PI / 2 * Math.sign(-lr.a || 1)};}
      const J = H.JETTIES.find(j => j.deckY && j.mid && (() => {const f = frameL(j.mid[0], j.mid[1], j.out, x, s);return Math.abs(f.a) < 4 && f.b > -j.len / 2 - 2 && f.b < j.len / 2 + 4;})());
      if (J) {const f = frameL(J.mid[0], J.mid[1], J.out, x, s), q = frameP(J.mid[0], J.mid[1], J.out, 0, clamp(f.b, -J.len / 2, J.len / 2));return {x: q[0], s: q[1], y: J.deckY + .03, h: J.out + Math.PI};}
      if (e && e.d < 6) {const ox = e.px - e.nx * 1.2, os = e.ps - e.ns * 1.2;return {x: ox, s: os, y: groundL(ox, os) + .05, h: Math.atan2(-e.nx, e.ns)};}
      const outs = [{p: RF(-1, -3), y: DECK_Y + .03}, ...H.JETTIES.filter(j => j.deckY).map(j => ({p: j.land, y: null})), ...islands.filter(I => I.beach).map(I => ({p: I.beach, y: null}))];
      let best = null;for (const q of outs) {const d = Math.hypot(q.p[0] - x, q.p[1] - s);if (!best || d < best.d) best = {...q, d};}
      return best ? {x: best.p[0], s: best.p[1], y: best.y ?? groundL(best.p[0], best.p[1]) + .05, h: h || 0} : null;
    }
    // in the shallows off an island's beach you can stand up (○) as at an edge
    const fjordEdgeOrShallow = (x, s) => {const e = fjordEdge(x, s), I = islandAt(x, s);if (I && e.d > 1.2 && H.heightOn(I, x, s) > -.5) return {...e, d: 1.2};return e;};
    const FJORD = {id: 'fjord', name: 'The fjord', kind: 'fjord', site: 'fjord', y: WATER - .05, ring: [], holes: [], edge: fjordEdgeOrShallow, out: fjordOut};
    let swimT = 0, swimArmed = false;
    function startSwim(x, s, h, dive = false) {
      if (!o.swim || !o.swim(FJORD, x, s, h, dive ? 'Splash! Into the fjord' : '')) {o.notice && o.notice('No swimming here', 2);return;}
      if (dive) audio.sfx('splash', {gain: .9});dipArmed = dive && heat.heat > .55;swimT = 0;swimArmed = true;
    }
    const swimmingNow = () => {const w = o.swimming ? o.swimming() : null;return w && w.id === 'fjord' ? w : null;};
    // ---------------- The ride (sauna, taxi, ferry, kayak, rowing, sailing) ----------------
    let ride = null, cam = 1, camInit = false, lookYaw = 0, lookPitch = 0;const camPos = new T.Vector3(), tmp = new T.Vector3();
    let ownBoat = null, ownKind = '', ownVisible = false, t = 0;
    const say = (msg, sec = 2.5) => {if (ride) {ride.msg = msg;ride.msgT = sec;}};
    function begin(r) {ride = {msg: '', msgT: 0, t: 0, ...r};lookYaw = lookPitch = 0;camInit = false;cam = r.cam ?? 1;if (o.onStart) o.onStart();}
    function setBoat(kind) {if (ownKind === kind && ownBoat) return ownBoat;if (ownBoat) disposeObj(ownBoat);ownBoat = kind ? boat(kind) : null;ownKind = kind;if (ownBoat) root.add(ownBoat);return ownBoat;}
    function look(dt, input) {
      lookYaw = clamp(lookYaw - (input.look ? input.look.x : 0) * 2 * dt - (input.mouse ? input.mouse.dx * .0024 : 0), -2.8, 2.8);lookPitch = clamp(lookPitch - (input.look ? input.look.y : 0) * 1.2 * dt - (input.mouse ? input.mouse.dy * .0024 : 0), -.9, .7);
    }
    // the camera: first person at the seat, or behind and above the boat (R3 / V)
    function frame(dt, camera, pl) {
      if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
      const w = toW(pl.x, pl.s), wy = worldYaw(pl.x, pl.s, pl.h);
      if (cam === 1) {ownVisible = false;camera.position.set(w.x, pl.eye, w.z);camera.rotation.order = 'YXZ';camera.rotation.set(clamp(lookPitch + (pl.pitch || 0), -1.3, 1), wy + lookYaw, pl.roll || 0);camInit = false;}
      else {
        ownVisible = true;const back = pl.back || 6, yawC = pl.h + lookYaw, bx = pl.x - Math.sin(yawC) * back, bs = pl.s + Math.cos(yawC) * back, bw = toW(bx, bs);
        const want = tmp.set(bw.x, Math.max(pl.eye + (pl.up || 2) + lookPitch * 3, WATER + 1), bw.z);if (!camInit) {camPos.copy(want);camInit = true;} else camPos.lerp(want, 1 - Math.exp(-dt * 5));
        const ah = toW(pl.x + Math.sin(yawC) * 4, pl.s - Math.cos(yawC) * 4);camera.position.copy(camPos);camera.lookAt(ah.x, pl.eye - .6, ah.z);
      }
      return {x: w.x, y: pl.feet, z: w.z, yaw: wy};
    }
    const done = at => {const r = ride;ride = null;if (hud) showHud(null);if (board) board.hidden = true;setBoat(null);if (o.waypoint && r && r.wp) o.waypoint(null);return {done: true, at};};
    const atL = (x, s, h, y) => {const w = toW(x, s);return {x: w.x, z: w.z, y: y ?? groundL(x, s) + .05, yaw: worldYaw(x, s, h || 0)};};

    // --- the sauna bench ---
    function saunaTick(dt, input, camera) {
      const R = ride, p = input.pressed;look(dt, input);
      if (p.has('circle') || p.has('square')) {const q = RF(R.seat.a, R.seat.b - .8);return done(atL(q[0], q[1], RAFT.h + Math.PI, DECK_Y));}
      const r2 = (input.r2 || 0) > .5 || (input.mouse && input.mouse.left);if (r2 && !R.r2) {H.loyly(heat);audio.sfx('puff', {gain: .8});audio.sfx('splash', {gain: .15});say('Löyly! Water on the hot stones', 1.6);}R.r2 = r2;
      if (steam) {steam.material.opacity = Math.min(.85, heat.steam * .9);steam.scale.setScalar(1 + heat.steam * 1.5);steam.position.y = DECK_Y + 1.4 + (1 - heat.steam) * .8;if (camera) steam.quaternion.copy(camera.quaternion);}
      const q = RF(R.seat.a, R.seat.b), y = DECK_Y + R.seat.y;
      showHud(`<div>The sauna · about ${Math.round(70 + heat.steam * 18)} °C</div>${heatHtml()}<div style="font-size:12px;opacity:.85">R2 water on the stones · ○ stand up${R.msgT > 0 ? ' · ' + esc(R.msg) : ''}</div>`);R.msgT -= dt;
      return frame(dt, camera, {x: q[0], s: q[1], h: RAFT.h + Math.PI, eye: y + .75, feet: y - .47});
    }
    // --- boats you steer: kayak, scull, dinghy ---
    const WIND_MIN = 3;
    let windSet = null;
    function windNow() {if (windSet) return {...windSet, real: windSet.v};const c = (o.weather && o.weather()) || {};const v = clamp(+c.wind || 0, 0, 14), from = +c.windFrom || 225;return {v: Math.max(WIND_MIN, v), from, real: v};}
    function steerTick(dt, input, camera) {
      const R = ride, B = R.B, p = input.pressed, mv = input.move || {x: 0, y: 0};look(dt, input);R.t += dt;
      if (p.has('r3') || p.has('view')) {cam = cam ? 0 : 1;camInit = false;}
      if (R.board) {if (p.has('cross')) {board.hidden = true;R.board = false;restartRace();} else if (p.has('circle')) {board.hidden = true;R.board = false;R.race = null;}return steerFrame(dt, camera);}
      // get out: □ when slow, at a shore or a pier (kayak) / at the start (race boats)
      if (p.has('square') && Math.abs(B.v) < 1.2) {
        const land = R.kind === 'kayak' ? nearestLand(B.x, B.s, 14) : (R.kind === 'row' ? ROWING.land : SAILING.land);
        if (land && (R.kind !== 'kayak' || Math.hypot(land[0] - B.x, land[1] - B.s) < 14)) return done(atL(land[0], land[1], B.h));
        say(R.kind === 'kayak' ? 'Paddle to a quay, a pier or a beach to get out' : 'Row back to the start to get out', 2);
      }
      if (p.has('circle') && R.race) {R.race = null;if (o.waypoint) o.waypoint(null);say('Race given up', 2);}
      let ev = null;const water = (x, s) => sea(x, s);
      if (R.kind === 'kayak') {
        const fwd = -mv.y, sprint = (input.r2 || 0) > .5 || !!(input.held && input.held.l3);
        ev = H.paddleStep(B, dt, {fwd, turn: mv.x, sprint}, water);
        if (Math.abs(fwd) > .2) {R.stroke = (R.stroke || 0) + dt * (sprint ? 1.9 : 1.2);if (Math.floor(R.stroke) !== Math.floor(R.stroke - dt * (sprint ? 1.9 : 1.2))) audio.sfx('paddle', {gain: .5});}
      } else if (R.kind === 'row') {
        const lp = (input.l2 || 0) > .55 || (mv.y > .6) || (input.held && input.held.l1), rp = (input.r2 || 0) > .55 || ((input.look ? input.look.y : 0) > .6) || (input.held && (input.held.r1 || input.held.cast)) || (input.mouse && input.mouse.left);
        let st = null;
        if (lp && !R.lp) st = H.rowStroke(R.Ro, R.t, -1) || st;if (rp && !R.rp) st = H.rowStroke(R.Ro, R.t, 1) || st;R.lp = lp;R.rp = rp;
        st = st || H.rowSingle(R.Ro, R.t);
        if (st) {R.rating = st.rating;R.ratingT = 1.2;R.cyc = 0;audio.sfx('paddle', {gain: .7});startOnStroke();}
        const ready = R.race && R.race.state === 'ready';
        ev = H.rowStep(B, dt, ready ? null : st, Math.abs(mv.x) > .3 ? mv.x : 0, water);if (ready) {B.v = 0;B.w = 0;}
        R.cyc = Math.min(1, (R.cyc ?? 1) + dt / H.ROW.ideal);
      } else if (R.kind === 'sail') {
        const wind = windNow();R.wind = wind;
        const sheet = clamp((input.r2 || 0) - (input.l2 || 0) + (mv.y < -.4 ? 1 : mv.y > .4 ? -1 : 0) + (input.mouse && input.mouse.left ? 1 : 0), -1, 1);
        const ready = R.race && R.race.state === 'ready';
        ev = H.sailStep(B, dt, {steer: mv.x, sheet}, wind, water);if (ready) {const st0 = sailStart();if (Math.hypot(B.x - st0[0], B.s - st0[1]) > 40) {B.v *= .9;}}
        if (ev && ev.kind === 'capsize') {say('Capsized! Ease the sheet (L2) when the boat heels hard', 3.5);audio.sfx('splash', {gain: .8});}
      }
      if (ev && ev.kind === 'bump' && ev.v > .6) {audio.sfx('thud', {gain: clamp(ev.v / 3, .2, 1)});say('Bump!', 1);}
      raceTick(dt);
      R.msgT = Math.max(0, R.msgT - dt);R.ratingT = Math.max(0, (R.ratingT || 0) - dt);
      steerHud();
      return steerFrame(dt, camera);
    }
    function steerFrame(dt, camera) {
      const R = ride, B = R.B, k = R.kind, bo = setBoat(k === 'kayak' ? 'kayak' : k === 'row' ? 'scull' : 'dinghy');
      const heel = k === 'sail' ? (B.heel || 0) * RAD : Math.sin(R.t * 1.7) * .015, by = WATER + bob(R.t, k === 'sail' ? 1.2 : .6) + (B.capsized ? -.25 : 0);
      placeBoat(bo, B.x, B.s, B.h, by, B.capsized ? 1.4 * Math.sign(B.heel || 1) : heel, 0);
      if (k === 'row') bo.children.forEach(c => {if (c.name === 'oar') {const ph = R.cyc ?? 1, sw = ph < .35 ? -.6 + ph / .35 * 1.2 : .6 - (ph - .35) / .65 * 1.2;c.rotation.y = c.userData.side * sw;c.rotation.z = c.userData.side * (ph < .35 ? .05 : -.12);}});
      if (k === 'sail') {const boom = bo.children.find(c => c.name === 'boom');if (boom) boom.rotation.y = (B.twa > 0 ? -1 : 1) * (B.boom || 40) * RAD + (B.luff ? Math.sin(R.t * 14) * .05 * B.luff : 0);}
      const eye = by + (k === 'kayak' ? .75 : k === 'row' ? .85 : 1.05), seatB = k === 'row' ? .2 : k === 'sail' ? .7 : .3;
      const sx = B.x - Math.sin(B.h) * seatB, ss = B.s + Math.cos(B.h) * seatB;
      return frame(dt, camera, {x: sx, s: ss, h: B.h, eye, feet: by - .2, roll: cam === 1 ? heel * .6 : 0, back: k === 'row' ? 9 : 7, up: k === 'sail' ? 3.2 : 2.2});
    }
    function steerHud() {
      const R = ride, B = R.B, kmh = (Math.abs(B.v) * 3.6).toFixed(1), msg = R.msgT > 0 ? `<div style="color:#ffd54f">${esc(R.msg)}</div>` : '';
      let line = '', help = '';
      if (R.kind === 'kayak') {line = `Kayak · ${kmh} km/h`;help = 'left stick ↑ paddle, ←→ turn · R2 / Shift sprint · □ get out at a quay or a beach';}
      else if (R.kind === 'row') {
        const f = R.cyc ?? 1, win = Math.abs(f - 1) < .14 && f > .86;
        line = `Single scull · ${kmh} km/h${R.ratingT > 0 ? ` · <span style="color:${R.rating === 'perfect' ? '#69f0ae' : R.rating === 'good' ? '#c5e1a5' : '#ffb74d'}">${R.rating}</span>` : ''}`;
        help = `${meter(f, win ? '#69f0ae' : '#81d4fa')} L2 + R2 together (or both sticks ↓): a stroke, when the bar is full · left stick ←→ steer${R.race ? '' : ' · □ get out at the start'}`;
      } else {
        const wd = R.wind || windNow(), twa = Math.abs(B.twa || 0) / RAD, trim = B.luff > .2 ? 'flapping: sheet in (R2)' : B.stall > .2 ? 'stalled: ease out (L2)' : twa < H.SAIL.noGo ? 'in irons: bear away' : 'trimmed';
        line = `Dinghy · ${kmh} km/h · wind ${wd.v.toFixed(1)} m/s${wd.real < WIND_MIN ? ' (a light breeze added)' : ''} · heel ${Math.round(Math.abs(B.heel || 0))}° · ${trim}`;
        help = 'left stick ←→ steer · R2 / ↑ sheet in · L2 / ↓ ease out · you cannot sail closer than about 40° to the wind';
      }
      let race = '';const rc = R.race;
      if (rc) {
        if (rc.state === 'ready') race = `<div style="font-size:22px">Start in ${Math.max(0, Math.ceil((rc.start - nowMs()) / 1000))} s</div>`;
        else if (rc.state === 'running') race = `<div style="font-size:22px">${ft(rc.t)}</div><div style="font-size:13px">${rc.kind === 'row' ? `${Math.max(0, Math.round(rowLane.L - rc.d))} m to go` : `Mark ${Math.min(rc.C.next + 1, rc.C.marks.length)} of ${rc.C.marks.length}`}${rc.others ? ` · ${rc.others} other boat${rc.others > 1 ? 's' : ''} racing` : ''}</div>`;
      }
      showHud(`<div>${line}</div>${race}${msg}<div style="font-size:12px;opacity:.85">${help} · R3 / V view</div>`);
    }
    // --- races ---
    const sailStart = () => {const wd = windNow(), u = [Math.sin(wd.from * RAD), -Math.cos(wd.from * RAD)];return [SAILING.centre[0] - u[0] * SAILING.r * .8, SAILING.centre[1] - u[1] * SAILING.r * .8];};
    function layMarks() {
      // a triangle laid by the wind: the windward mark upwind of the start, a wing mark, back to the start line (finish)
      const wd = windNow(), u = [Math.sin(wd.from * RAD), -Math.cos(wd.from * RAD)], n = [-u[1], u[0]], c = SAILING.centre, r = SAILING.r;
      const st = sailStart(), ww = [c[0] + u[0] * r * .8, c[1] + u[1] * r * .8], wing = [c[0] + n[0] * r * .8, c[1] + n[1] * r * .8];
      return [ww, wing, st];
    }
    function startRace(kind) {
      const R = ride, now = nowMs(), start = H.nextStart(now);
      if (kind === 'row') {const C = {marks: [{x: rowLane.b[0], s: rowLane.b[1], r: 30}], next: 0};R.race = {kind, state: 'ready', start, t: 0, d: 0, C};R.B.x = rowLane.a[0];R.B.s = rowLane.a[1];R.B.h = rowLane.h;R.B.v = 0;if (o.waypoint) {o.waypoint(rowLane.b[0], rowLane.b[1]);R.wp = true;}}
      else {
        sailMarks = layMarks();const C = {marks: sailMarks.map((p, i) => ({x: p[0], s: p[1], r: i === sailMarks.length - 1 ? 30 : 22})), next: 0};
        R.race = {kind, state: 'ready', start, t: 0, C};const st = sailStart();R.B.x = st[0] - 25;R.B.s = st[1];R.B.v = 0;
        const wd = windNow();R.B.h = wd.from * RAD + Math.PI / 2;// on a reach, ready to go
        if (marksObj) disposeObj(marksObj);marksObj = buoyMesh(sailMarks.map((p, i) => [p[0], p[1], i === sailMarks.length - 1 ? 1 : 1.6]), 'orange');marksObj.name = 'Sailing marks';root.add(marksObj);
        if (o.waypoint) {o.waypoint(sailMarks[0][0], sailMarks[0][1]);R.wp = true;}
      }
      audio.sfx('beep');say(`Next start in ${Math.ceil((start - now) / 1000)} s (boats in the lobby that start now race with you)`, 4);
    }
    function restartRace() {const R = ride;if (R && (R.kind === 'row' || R.kind === 'sail')) startRace(R.kind);}
    function startOnStroke() {/* (the clock starts at the shared start, not on the first stroke) */}
    function raceTick(dt) {
      const R = ride, rc = R.race;if (!rc) return;const now = nowMs();
      if (rc.state === 'ready') {
        const left = (rc.start - now) / 1000;if (left <= 3 && !rc.b3) {rc.b3 = true;audio.sfx('beep');}if (left <= 2 && !rc.b2) {rc.b2 = true;audio.sfx('beep');}if (left <= 1 && !rc.b1) {rc.b1 = true;audio.sfx('beep');}
        if (left <= 0) {rc.state = 'running';rc.t = (now - rc.start) / 1000;audio.sfx('starter');say('Go!', 1.2);}
        return;
      }
      if (rc.state !== 'running') return;
      rc.t = (now - rc.start) / 1000;
      rc.others = (o.lobby ? o.lobby() : []).filter(r => r.st && r.st.hb && r.st.hb[0] === (rc.kind === 'row' ? 2 : 3)).length;
      if (rc.kind === 'row') {const B = R.B;rc.d = (B.x - rowLane.a[0]) * rowLane.u[0] + (B.s - rowLane.a[1]) * rowLane.u[1];if (rc.d >= rowLane.L) finishRace();return;}
      const ev = H.courseTick(rc.C, R.B.x, R.B.s);
      if (ev === 'mark') {audio.sfx('bell');const m2 = rc.C.marks[rc.C.next];if (o.waypoint) o.waypoint(m2.x, m2.s);say(rc.C.next === rc.C.marks.length - 1 ? 'Round! Now to the finish line' : 'Mark rounded!', 2);}
      if (ev === 'finish') finishRace();
    }
    function finishRace() {
      const R = ride, rc = R.race;rc.state = 'done';const key = rc.kind === 'row' ? 'row500' : 'sail';
      const rec = H.record(save, key, rc.t, new Date().toISOString());save = rec.save;
      const td = save.today && save.today.date === today() ? save.today : {date: today()};if (!td[key] || rc.t < td[key]) td[key] = Math.round(rc.t * 10) / 10;save = {...save, today: td};keep();
      mark(rc.kind === 'row' ? 'regatta-row' : 'regatta-sail');if (rc.kind === 'row' && rc.t < 135) mark('regatta-row-fast');
      const kr = rc.kind === 'row' ? Math.max(10, Math.round(100 - (rc.t - 100) * .8)) : Math.max(10, Math.round(140 - (rc.t - 150) * .4));if (o.earn) o.earn(kr, `${rc.kind === 'row' ? 'Rowing, 500 m' : 'Sailing race'} in ${ft(rc.t)}`);
      audio.sfx('ding');if (o.waypoint) o.waypoint(null);
      const lead = lobbyBest(rc.kind === 'row' ? 'rr' : 'sr', td[key]);
      if (board) {board.innerHTML = `<div style="font-size:13px;opacity:.8">${rc.kind === 'row' ? 'ROWING · single scull · 500 m · ' + esc(ROWING.name) : 'SAILING · dinghy · three marks · ' + esc(SAILING.name)}</div><div style="font-size:36px;font-weight:800;margin:2px 0">${ft(rc.t)} ${rec.isBest ? '<span style="color:#ffd54f;font-size:18px">personal best!</span>' : ''}</div>
        <div style="margin-top:8px;font-size:14px"><b>Your best</b>: ${save.best[key] ? ft(save.best[key].t) : '–'} · races: ${save.n[key] || 0}${lead ? `<br><b>Best today in this lobby</b>: <span data-raw>${esc(lead.name)}</span>, ${ft(lead.t)}` : ''}<br>Prize money: ${kr} kr</div><div style="margin-top:10px;text-align:center">✕ Race again · ○ Go on</div>`;board.hidden = false;}
      R.board = true;
    }
    function lobbyBest(key, mine) {let best = mine > 0 ? {name: o.myName ? o.myName() : 'You', t: mine} : null;for (const r of o.lobby ? o.lobby() : []) {const v = r.st && +r.st[key];if (v > 0 && (!best || v < best.t)) best = {name: r.name || 'Player', t: v};}return best;}
    // --- the taxi and the ferry (you sit; the boat follows its trip) ---
    function taxiTick(dt, input, camera) {
      const R = ride, p = input.pressed;look(dt, input);
      if (p.has('r3') || p.has('view')) {cam = cam ? 0 : 1;camInit = false;}
      const fast = input.held && input.held.cross;
      if (fast) R.skip = (R.skip || 0) + dt * 3;// ✕ held: four times as fast (the trip's clock runs on)
      const now = nowMs() + (R.skip || 0) * 1000, st = taxiState(R.trip.R, R.trip.T, R.trip.t0, now), bo = R.trip.obj || (R.trip.obj = (() => {const b = boat('taxi');root.add(b);return b;})());
      placeBoat(bo, st.x, st.s, st.h, WATER + bob(now / 1000, .5), 0, st.phase === 'sailing' ? -.03 : 0);
      if (st.phase === 'sailing' && Math.floor(now / 2500) !== Math.floor((now - dt * 1000) / 2500)) audio.sfx('splash', {gain: .08});
      if ((st.phase === 'arrived' || st.phase === 'gone') && (p.has('square') || p.has('circle') || st.phase === 'gone')) {
        const J = R.trip.R.to;if (!R.rider) taxi = {...R.trip, done: true};mark('boat-taxi');return done(atL(J.land[0], J.land[1], J.out + Math.PI, J.deckY));
      }
      if (st.phase === 'boarding' && p.has('circle') && !R.rider) {taxi = null;const J = R.trip.R.from;return done(atL(J.land[0], J.land[1], J.out + Math.PI, J.deckY));}
      const seat = [0, .55 + (R.seat % 3) * 1.3, 2.2 - Math.floor(R.seat / 3) * 1.3], sx = st.x + Math.cos(st.h) * (seat[0] + (R.seat % 2 ? .6 : -.6)) + Math.sin(st.h) * -seat[2], ss = st.s + Math.sin(st.h) * (R.seat % 2 ? .6 : -.6) - Math.cos(st.h) * -seat[2];
      const left = st.phase === 'sailing' ? Math.max(0, st.dur - st.t) : 0;
      showHud(`<div>Boat taxi · ${esc(R.trip.R.from.name)} → ${esc(R.trip.R.to.name)}</div><div style="font-size:13px">${st.phase === 'coming' ? 'The boat is coming in' : st.phase === 'boarding' ? `Leaving in ${Math.ceil(st.left)} s${R.rider ? '' : ' · ○ cancel'}` : st.phase === 'sailing' ? `${Math.ceil(left / 60)} min to go · hold ✕ to go faster` : `At ${esc(R.trip.R.to.name)} · □ get off`}</div><div style="font-size:12px;opacity:.85">right stick look round · R3 / V view</div>`);
      return frame(dt, camera, {x: sx, s: ss, h: st.h + (R.seat % 2 ? .3 : -.3), eye: WATER + 1.55, feet: WATER + .8, back: 11, up: 4});
    }
    function ferryTick(dt, input, camera) {
      const R = ride, p = input.pressed;look(dt, input);
      if (p.has('r3') || p.has('view')) {cam = cam ? 0 : 1;camInit = false;}
      const f = H.ferryAt(ferryNow());ferryPos = f;
      if (f.dock && f.dock !== R.from && (p.has('square') || p.has('circle'))) {const J = H.JETTIES.find(j => j.id === f.dock);mark('ferry-b1');return done(ferryOff(J));}
      if (f.dock && f.dock !== R.from) R.from = null;
      const a = ((R.seat % 4) - 1.5) * 1.1, b = 3 + Math.floor(R.seat / 4) * 2.5, sx = f.x + Math.cos(f.h) * a + Math.sin(f.h) * -b, ss = f.s + Math.sin(f.h) * a - Math.cos(f.h) * -b;
      const next = f.dock ? f.dock : f.to, J = H.JETTIES.find(j => j.id === next);
      showHud(`<div>Ferry B1 (Ruter) · ${f.dock ? `at ${esc(J.name)}: leaving in ${Math.ceil(f.left)} s${f.dock !== R.from ? ' · □ get off here' : ''}` : `next stop ${esc(J.name)} in ${Math.ceil(f.left / 60)} min`}</div><div style="font-size:12px;opacity:.85">right stick look round · R3 / V view</div>`);
      return frame(dt, camera, {x: sx, s: ss, h: f.h + Math.PI / 2 * (R.seat % 2 ? 1 : -1) * .5, eye: WATER + 4.6, feet: WATER + 3.9, back: 22, up: 7});
    }
    function ferryBoard(J) {const next = nextFerryStop(J.id);return {text: `□ Board the B1 ferry (Ruter, 42 kr)${next ? ' · next stop ' + next : ''}`, act: () => {if (o.pay && !o.pay(42)) {o.notice && o.notice('The ferry costs 42 kr: not enough money', 3);return;}audio.sfx('register');begin({kind: 'ferry', from: J.id, seat: (Math.random() * 12) | 0, cam: 1});}};}
    // off the ferry: onto its pontoon (or the jetty if the pontoon is not built)
    const ferryOff = J => {const B = H.FERRY.berth[J.id];if (B && J.pontoonY) {const q = frameP(B[0], B[1], B[2], 5, 0);return atL(q[0], q[1], B[2] + Math.PI / 2, J.pontoonY);}return atL(J.land[0], J.land[1], J.out + Math.PI, J.deckY);};
    function rideTick(dt, input, camera) {
      if (!ride) return {done: true, at: null};o.camera = camera;ride.t = (ride.t || 0);
      if (ride.kind === 'view') {
        const v = ride.v, e = toW(v.x, v.s), a = toW(v.lx, v.ls);camera.position.set(e.x, (v.abs ? v.y : groundL(v.x, v.s) + v.y), e.z);camera.lookAt(a.x, v.abs ? v.ly : groundL(v.lx, v.ls) + (v.ly || 0), a.z);
        if (camera.fov !== (v.fov || 70)) {camera.fov = v.fov || 70;camera.updateProjectionMatrix();}
        if (input.pressed.has('circle')) {ride = null;return {done: true, at: {x: e.x, z: e.z, y: undefined, yaw: 0}};}
        return {x: e.x, y: camera.position.y - 1.6, z: e.z, yaw: 0};
      }
      if (ride.kind === 'sauna') return saunaTick(dt, input, camera);
      if (ride.kind === 'taxi') return taxiTick(dt, input, camera);
      if (ride.kind === 'ferry') return ferryTick(dt, input, camera);
      return steerTick(dt, input, camera);
    }

    // ---------------- Starting things ----------------
    function startSauna(seat) {begin({kind: 'sauna', seat: BENCH[seat], cam: 1});heatWhere = 'bench';audio.sfx('doorClose', {gain: .3});}
    function startBoat(kind, x, s, h) {const B = {x, s, h, v: 0, w: 0, side: 0, boom: 45};begin({kind, B, Ro: {}, cam: 0, cyc: 1});return B;}
    function callTaxi(from, to, t0, rider = false, seat = 0) {
      const R = H.route(from.id, to.id), Tr = H.trip(R.pts);if (!rider) taxi = {from: from.id, to: to.id, t0, R, T: Tr};
      begin({kind: 'taxi', trip: {R, T: Tr, t0, obj: null}, rider, seat, cam: 1});
    }

    // ---------------- Prompts on foot ----------------
    function prompt(player) {
      if (ride || player.mode !== 'foot') return null;
      const l = toL(player.x, player.z), x = l.x, s = l.s, y = player.feet;
      // the sauna raft
      const rl = raftPart.built ? onRaft(x, s, y) : null;
      if (rl) {
        if (rl.b > CAB.b0 + .2 && rl.b < CAB.b1 && Math.abs(rl.a) < CAB.a1) {let bi = 0, bd = Infinity;BENCH.forEach((b, i) => {const d = Math.hypot(b.a - rl.a, b.b - rl.b);if (d < bd) {bd = d;bi = i;}});return {text: `□ Sit in the sauna (about 75 °C)${heat.heat > .7 ? ' · you are warm: try the fjord!' : ''}`, act: () => startSauna(bi)};}
        if (rl.b < -3.8 || rl.a > RB / 2 - 1) return {text: `□ Jump into the fjord${heat.heat > .5 ? ' (from the hot sauna!)' : ''}`, act: () => {const q = RF(RB / 2 + .8, clamp(rl.b, -RL / 2 + .5, CAB.b0 - .5));startSwim(q[0], q[1], RAFT.h + Math.PI / 2, true);}};// (in beside the deck, so ○ climbs straight back up)
      }
      // the ferry's pontoon: board it when it lies here
      const PJ = H.JETTIES.find(j => j.pontoonY && (() => {const b = H.FERRY.berth[j.id], l = frameL(b[0], b[1], b[2], x, s);return l.a > 2.5 && l.a < 7.5 && Math.abs(l.b) < 9;})());
      if (PJ && Math.abs(y - PJ.pontoonY) < 1.2) {const f = H.ferryAt(ferryNow());if (f.dock === PJ.id) return ferryBoard(PJ);return {text: `Ferry B1 · ${esc(PJ.name)} · the next ferry in ${Math.ceil(H.ferryNext(ferryNow(), PJ.id) / 60)} min`, act: () => {}};}
      // jetties: the boat taxi and the ferry
      const J = onJetty(x, s);
      if (J && Math.abs(y - J.deckY) < 1.2) {
        // ride along with someone's taxi that is waiting here
        for (const [id, rt] of remoteTaxis) {const st2 = taxiState(rt.R, rt.T, rt.t0, nowMs());if (rt.R.from.id === J.id && (st2.phase === 'boarding' || st2.phase === 'coming')) return {text: `□ Ride along in ${esc(rt.name)}'s boat taxi to ${rt.R.to.name} (free)`, act: () => callTaxi(rt.R.from, rt.R.to, rt.t0, true, 1 + (hash(id.length * 31 + (id.charCodeAt(0) || 0)) * 4 | 0))};}
        const f = H.ferryAt(ferryNow());
        if (J.ferry && f.dock === J.id) return ferryBoard(J);
        const ferryTxt = J.ferry ? ` · ferry B1 in ${Math.ceil(H.ferryNext(ferryNow(), J.id) / 60)} min` : '';
        return {text: `□ Call the boat taxi (from ${price(H.route(J.id, J.id === 'aker' ? 'radhus' : 'aker') || {pts: [[0, 0], [1, 1]]})} kr)${ferryTxt}`, act: () => taxiMenu(J)};
      }
      // the kayak hire
      if (Math.hypot(x - KAYAK_HIRE.x, s - KAYAK_HIRE.s) < 7) return {text: '□ Hire a kayak (100 kr): paddle in the fjord', act: () => {
        if (o.pay && !o.pay(100)) {o.notice && o.notice('A kayak costs 100 kr: not enough money', 3);return;}audio.sfx('register');
        kayakLaunch = kayakLaunch || nearestSea(KAYAK_HIRE.x, KAYAK_HIRE.s, 4, 120);if (!kayakLaunch) return;const h = Math.atan2(kayakLaunch[0] - KAYAK_HIRE.x, -(kayakLaunch[1] - KAYAK_HIRE.s));startBoat('kayak', kayakLaunch[0], kayakLaunch[1], h);say('Left stick ↑ paddle · □ get out at a quay or a beach', 4);}};
      // rowing and sailing
      if (ROWING.land && Math.hypot(x - ROWING.land[0], s - ROWING.land[1]) < 8) return {text: `□ Rowing: a single scull, 500 m race on Bestumkilen (free) · your best ${save.best.row500 ? ft(save.best.row500.t) : '–'}`, act: () => {startBoat('row', rowLane.a[0], rowLane.a[1], rowLane.h);startRace('row');}};
      if (SAILING.land && Math.hypot(x - SAILING.land[0], s - SAILING.land[1]) < 8) {const wd = windNow();return {text: `□ Sailing race: a dinghy round three marks (free) · wind ${wd.v.toFixed(1)} m/s · your best ${save.best.sail ? ft(save.best.sail.t) : '–'}`, act: () => {const st = sailStart();startBoat('sail', st[0], st[1], 0);startRace('sail');}};}
      return null;
    }
    function nextFerryStop(id) {const f = H.FERRY.stops, i = f.indexOf(id);const n = i < f.length - 1 ? f[i + 1] : f[i - 1];const J = H.JETTIES.find(j => j.id === n);return J ? J.name : '';}
    function taxiMenu(J) {
      const others = H.JETTIES.filter(K => K !== J);
      const go = K => {const R = H.route(J.id, K.id);if (!R) return;const kr = price(R);if (o.pay && !o.pay(kr)) {o.notice && o.notice(`The boat taxi to ${K.name} costs ${kr} kr: not enough money`, 3);return;}audio.sfx('register');callTaxi(J, K, nowMs() + (TAXI.come + TAXI.board) * 1000);};
      if (o.menu && o.menu.show) o.menu.show({title: () => `🚤 Boat taxi from ${J.name}`, note: () => 'It comes in about 15 s · you can look round on the way · others on the pier can ride along', items: () => others.map(K => {const R = H.route(J.id, K.id);return {label: `${K.name} · ${price(R)} kr`, sub: `${(H.trip(R.pts).L / 1000).toFixed(1)} km · about ${Math.ceil(H.tripTime(H.trip(R.pts), TAXI.v, TAXI.a) / 60)} min`, act: () => go(K)};})});
      else go(others[0]);
    }

    // ---------------- Update (every frame) ----------------
    let checkT = 0, sunT = 0, frozen = false;const camL = {x: 0, s: 0};let night = 0;
    function update(camera, dt = 0, player = null) {
      t += dt;
      const L = o.light && o.light.state;night = L ? L.lights || 0 : 0;if (M) {M.glass.emissiveIntensity = .8 * night;}
      checkT -= dt;if (checkT <= 0 && !frozen) {checkT = .7;const l = toL(camera.position.x, camera.position.z);camL.x = l.x;camL.s = l.s;for (const P of parts) {const d = Math.hypot(P.x - l.x, P.s - l.s);if (!P.built && d < P.rIn) setOn(P, true);else if (P.built && d > P.rOut) setOn(P, false);}}
      // the heat: in the sauna it rises, in the fjord it falls
      const sw = swimmingNow(), where = ride && ride.kind === 'sauna' ? 'bench' : sw ? 'water' : 'deck', wx = (o.weather && o.weather()) || {};
      H.saunaStep(heat, dt, where, wx.temp ?? 10);
      if (sw) {swimT += dt;if (dipArmed && swimT > 1.5) {dipArmed = false;mark('sauna-dip');o.notice && o.notice('Hot sauna, cold fjord: that is the way!', 3);audio.sfx('ding');}
        // a swim at each island: 8 s in the water within 260 m of its beach
        for (const I2 of islands) if (I2.beach && swimT > 8 && Math.hypot(sw.x - I2.beach[0], sw.s - I2.beach[1]) < 260 && !(save.swims || {})[I2.key]) {save = {...save, swims: {...(save.swims || {}), [I2.key]: today()}};keep();mark(I2.key + '-swim');o.notice && o.notice(`A swim at ${I2.name}!`, 3);audio.sfx('ding');}} else if (swimArmed) {swimArmed = false;dipArmed = false;}
      if (heat.hot > 6 && ride && ride.kind === 'sauna') {say('Too hot! Go out and cool off', 2);}
      // walking into deep water on an island (or off its beach): swimming
      if (player && !ride && player.mode === 'foot') {
        const l = toL(player.x, player.z), I = islandAt(l.x, l.s);
        // under the island's ground (put there by the map's own ground, or the island was built under you): stand on it
        if (I && !player.air && parts.some(P => P.key === 'island:' + I.key && P.built)) {const gy = islandY(I, l.x, l.s);if (player.feet < gy - .25 && player.feet > gy - 60) player.feet = gy;}
        if (I && H.heightOn(I, l.x, l.s) < -.55 && player.feet < WATER - .45 && !player.air) startSwim(l.x, l.s, localHeading(l.x, l.s, player.yaw));
        // the top of the Opera roof
        if (opera && Math.abs(l.x - opera.c[0]) < 200 && Math.abs(l.s - opera.c[1]) < 200) {
          sunT -= dt;if (sunT <= 0) {sunT = 1;
            if (operaTop(l.x, l.s, player.feet)) {
              const sn = sunsetNow();
              if (sn.ok && !save.sunset) {save = {...save, sunset: Date.now()};keep();mark('opera-sunset');o.notice && o.notice('Sunset from the top of the Opera roof. Beautiful!', 5);audio.sfx('ding');}
              else if (!operaTold && !sn.ok) {operaTold = true;o.notice && o.notice('The top of the Opera roof. Come back at sunset for a badge (Conditions: Real, or choose an evening).', 6);}
            }
          }
        }
      }
      // the B1 ferry: built while it is within 1.5 km
      const f = H.ferryAt(ferryNow());ferryPos = f;
      if (Math.hypot(f.x - camL.x, f.s - camL.s) < 1500) {if (!ferryObj) {ferryObj = boat('ferry');root.add(ferryObj);}placeBoat(ferryObj, f.x, f.s, f.h, WATER + bob(t, .3));
        // at a stop: a gangway from its right side up (or down) to the quay
        if (!ferryObj.userData.gw) {const gw = new T.Group(), pl = new T.Mesh(new T.BoxGeometry(2.8, .1, 1.3), mats().deck);pl.position.x = 1.4;gw.add(pl);for (const z of [-.62, .62]) {const r = new T.Mesh(new T.BoxGeometry(2.8, .05, .05), mats().steel);r.position.set(1.4, .9, z);gw.add(r);}gw.position.set(3.25, 1.05, 1.5);ferryObj.add(gw);ferryObj.userData.gw = gw;}
        const gw = ferryObj.userData.gw;gw.visible = !!f.dock;
        if (f.dock) {const q = [f.x + Math.cos(f.h) * 6 + Math.sin(f.h) * -1.5, f.s + Math.sin(f.h) * 6 - Math.cos(f.h) * -1.5], J0 = H.JETTIES.find(j => j.id === f.dock), dy = (J0 && J0.pontoonY ? J0.pontoonY : groundL(q[0], q[1])) - (ferryObj.position.y + 1.05);gw.rotation.z = Math.atan2(clamp(dy, -1.2, 1.4), 2.8);}}
      else if (ferryObj) {disposeObj(ferryObj);ferryObj = null;}
      // my taxi after the trip: it lingers at the pier, then goes
      if (taxi && taxi.done) {const st = taxiState(taxi.R, taxi.T, taxi.t0, nowMs());if (st.phase === 'gone') taxi = null;}
      // others' taxis
      for (const [id, rt] of remoteTaxis) {const st = taxiState(rt.R, rt.T, rt.t0, nowMs());if (st.phase === 'gone' || nowMs() - rt.seen > 5000) {disposeObj(rt.obj);remoteTaxis.delete(id);continue;}if (!rt.obj) {rt.obj = boat('taxi');root.add(rt.obj);}placeBoat(rt.obj, st.x, st.s, st.h, WATER + bob(t, .5));}
      if (!ride) {if (!sw && heat.heat > .05 && raftPart.built && player && onRaft(toL(player.x, player.z).x, toL(player.x, player.z).s, player.feet)) showHud(heatHtml());else if (hud && !hud.hidden) showHud(null);}
      if (steam && !(ride && ride.kind === 'sauna')) steam.material.opacity = Math.max(0, steam.material.opacity - dt * .5);
    }

    // ---------------- Your figure, others ----------------
    function poseOwn(av) {
      if (!ride || ride.kind === 'view') {return false;}
      const g = av.group;g.visible = ownVisible && cam !== 1;if (!g.visible) return true;
      let x, s, h, y, stance = 'sit';
      if (ride.B) {const B = ride.B, sb = ride.kind === 'row' ? .2 : ride.kind === 'sail' ? .7 : .3;x = B.x - Math.sin(B.h) * sb;s = B.s + Math.cos(B.h) * sb;h = ride.kind === 'row' ? B.h + Math.PI : B.h;y = WATER + (ride.kind === 'kayak' ? .12 : ride.kind === 'row' ? .2 : .35);}
      else return true;
      const w = toW(x, s);g.position.set(w.x, y, w.z);g.rotation.set(0, worldYaw(x, s, h), 0);av.pose({stance, speed: 0, dt: .016});
      if (ride.kind === 'row' && av.joints) {const ph = ride.cyc ?? 1, k = ph < .35 ? ph / .35 : 1 - (ph - .35) / .65;for (const sd of [av.joints.L, av.joints.R]) {sd.sh.rotation.x = .9 + .6 * (1 - k);sd.el.rotation.x = .2 + .9 * k;}if (av.joints.torso) av.joints.torso.rotation.x = -.35 + .7 * (1 - k);}
      if (ride.kind === 'kayak' && av.joints) {const k = Math.sin((ride.stroke || 0) * Math.PI);av.joints.L.sh.rotation.x = 1.1 + k * .4;av.joints.R.sh.rotation.x = 1.1 - k * .4;}
      return true;
    }
    const remoteBoats = new Map();// id -> {kind, obj}
    const KINDS = {1: 'kayak', 2: 'scull', 3: 'dinghy'};
    function poseRemote(av, st, g, dt, id0, name) {
      const id = String(id0), hb = st && st.hb;
      if (st && st.hbt && Array.isArray(st.hbt)) {const [fi, ti, t0] = st.hbt, A = H.JETTIES[fi], B = H.JETTIES[ti];if (A && B) {let rt = remoteTaxis.get(id);if (!rt || rt.key !== st.hbt.join()) {if (rt && rt.obj) disposeObj(rt.obj);const R = H.route(A.id, B.id);rt = {key: st.hbt.join(), R, T: H.trip(R.pts), t0, obj: null, name: name || 'a player'};remoteTaxis.set(id, rt);}rt.seen = nowMs();}}
      const want = hb && KINDS[hb[0]];let rb = remoteBoats.get(id);
      if (rb && rb.kind !== want) {disposeObj(rb.obj);remoteBoats.delete(id);rb = null;}
      if (want && !rb) {rb = {kind: want, obj: boat(want)};root.add(rb.obj);remoteBoats.set(id, rb);}
      if (rb) {const l = toL(hb[1], hb[2]), h = localHeading(l.x, l.s, hb[3]);placeBoat(rb.obj, l.x, l.s, h, WATER + bob(t + id.length, .6), want === 'dinghy' ? (hb[4] || 0) * RAD : 0);
        if (want === 'dinghy') {const boom = rb.obj.children.find(c => c.name === 'boom');if (boom) boom.rotation.y = (hb[5] || 0) * RAD;}}
    }
    function drop(id0) {const id = String(id0), rb = remoteBoats.get(id);if (rb) {disposeObj(rb.obj);remoteBoats.delete(id);}const rt = remoteTaxis.get(id);if (rt) {disposeObj(rt.obj);remoteTaxis.delete(id);}}
    function netState() {
      const out = {}, td = save.today && save.today.date === today() ? save.today : null, r = v => Math.round(v * 100) / 100;
      if (td && td.row500) out.rr = td.row500;if (td && td.sail) out.sr = td.sail;
      if (taxi && !taxi.done) out.hbt = [H.JETTIES.findIndex(j => j.id === taxi.from), H.JETTIES.findIndex(j => j.id === taxi.to), Math.round(taxi.t0)];
      if (!ride || ride.kind === 'view') return out;
      if (ride.B) {
        const B = ride.B, kind = ride.kind === 'kayak' ? 1 : ride.kind === 'row' ? 2 : 3, w = toW(B.x, B.s), sb = ride.kind === 'row' ? .2 : ride.kind === 'sail' ? .7 : .3, sx = B.x - Math.sin(B.h) * sb, ss = B.s + Math.cos(B.h) * sb, sw = toW(sx, ss);
        out.hb = [kind, r(w.x), r(w.z), r(worldYaw(B.x, B.s, B.h)), kind === 3 ? Math.round(B.heel || 0) : 0, kind === 3 ? Math.round((B.twa > 0 ? -1 : 1) * (B.boom || 40)) : 0];
        out.st = 'sit';out.p = [r(sw.x), r(WATER + (kind === 1 ? .12 : kind === 2 ? .2 : .35)), r(sw.z)];out.y = r(worldYaw(sx, ss, ride.kind === 'row' ? B.h + Math.PI : B.h));
      }
      else if (ride.kind === 'sauna') {const q = RF(ride.seat.a, ride.seat.b), w = toW(q[0], q[1]);out.hb = [7, r(w.x), r(w.z), 0, 0, 0];out.st = 'sit';out.p = [r(w.x), r(DECK_Y + ride.seat.y), r(w.z)];out.y = r(worldYaw(q[0], q[1], RAFT.h + Math.PI));}
      else if (ride.kind === 'taxi' || ride.kind === 'ferry') {const cp = o.camera ? o.camera.position : null;if (cp) {out.st = 'sit';out.p = [r(cp.x), r(cp.y - 1.25), r(cp.z)];out.hb = [ride.kind === 'taxi' ? 5 : 6, r(cp.x), r(cp.z), 0, 0, 0];}}
      return out;
    }
    let legendDone = false;
    function poi() {
      if (!legendDone && doc) {const box = doc.querySelector('.map-legend');if (box && !box.querySelector('.harbour-legend')) {const sp = doc.createElement('span');sp.className = 'harbour-legend';sp.innerHTML = '<i class="lg" style="background:#0277bd"></i>The fjord (🧖 sauna raft, 🚤 boat taxi, ⛴ ferry B1, 🏝 islands, 🛶 kayaks, 🚣 rowing, ⛵ sailing)';box.insertBefore(sp, box.querySelector('small'));legendDone = true;}}
      return [
        {x: RAFT.x, s: RAFT.s, label: 'Sauna raft at Langkaia (sit, then jump in the fjord)', glyph: '🧖', color: '#6d4c41'},
        ...H.JETTIES.map(J => ({x: J.land[0], s: J.land[1], label: `Boat taxi: ${J.name}${J.ferry ? ' · ferry B1' : ''}`, glyph: J.ferry ? '⛴' : '🚤', color: '#0277bd'})),
        ...islands.map(I => ({x: (I.x0 + I.x1) / 2, s: (I.s0 + I.s1) / 2 - (I.key === 'hovedoya' ? 120 : 0), label: `${I.name} (swim from the beach)`, glyph: '🏝', color: '#2e7d32'})),
        {x: KAYAK_HIRE.x, s: KAYAK_HIRE.s, label: 'Kayak hire for the fjord (Akerselva Padleklubb)', glyph: '🛶', color: '#00695c'},
        {x: ROWING.start[0], s: ROWING.start[1], label: 'Rowing: 500 m on Bestumkilen (Oslo Roklubb)', glyph: '🚣', color: '#1565c0'},
        {x: SAILING.pier[0], s: SAILING.pier[1], label: 'Sailing race off KNS, Dronningen', glyph: '⛵', color: '#1565c0'}
      ];
    }
    // the biggest beach of each island (where the swim badge counts, and a way out of the water)
    for (const I of islands) {let best = null;for (const a of I.areas) if (a.k === 'beach') {const c = a.ring.reduce((q, p) => [q[0] + p[0] / a.ring.length, q[1] + p[1] / a.ring.length], [0, 0]);let area = 0;for (let k = 0; k < a.ring.length; k++) {const p = a.ring[k], q = a.ring[(k + 1) % a.ring.length];area += p[0] * q[1] - q[0] * p[1];}if (!best || Math.abs(area) > best.area) best = {area: Math.abs(area), c};}
      if (!best) {let hi = -1e9, at = null;for (let j = 0; j < I.ns; j++) for (let i = 0; i < I.nx; i++) {const v = I.h[j * I.nx + i];if (v > 1 && v < 2.5 && hi < 0) {hi = v;at = [I.x0 + i * I.step, I.s0 + j * I.step];}}best = at ? {c: at} : null;}
      I.beach = best ? best.c : null;}
    function finish() {if (ride && ride.trip && ride.trip.obj) disposeObj(ride.trip.obj);ride = null;setBoat(null);if (hud) showHud(null);if (board) board.hidden = true;}
    const stats = () => ({parts: parts.filter(P => P.built).map(P => P.key), ride: ride ? ride.kind : null, heat: Math.round(heat.heat * 100) / 100, ferry: ferryPos ? {dock: ferryPos.dock, x: Math.round(ferryPos.x), s: Math.round(ferryPos.s)} : null, ferryBuilt: !!ferryObj, taxi: taxi ? {from: taxi.from, to: taxi.to} : null, remoteBoats: remoteBoats.size, remoteTaxis: remoteTaxis.size, save});
    return {update, prompt, ride: rideTick, poseOwn, poseRemote, drop, netState, poi, end: finish, get active() {return !!ride;}, get riding() {return ride ? ride.kind : null;}, stats, islands, sea, mask,
      test: {get ride() {return ride;}, sea, ferryShift: ms => {ferryShift = ms;}, RAFT, KAYAK_HIRE, ROWING, SAILING, rowLane, sunsetNow, heat, build: () => {checkT = 0;}, groundL, islandY, WATER, DECK_Y,
        raftSpot: (a, b) => {const q = RF(a, b), w = toW(q[0], q[1]);return {x: w.x, z: w.z, y: DECK_Y};}, sauna: i => startSauna(i || 0), swim: (x, s, h, dive) => startSwim(x, s, h || 0, !!dive),
        jump: () => {const q = RF(RB / 2 + .8, -4.4);startSwim(q[0], q[1], RAFT.h + Math.PI / 2, true);}, loyly: () => H.loyly(heat), setHeat: v => {heat.heat = v;},
        taxi: (from, to, soon = 0) => {const A = H.JETTIES.find(j => j.id === from), B = H.JETTIES.find(j => j.id === to);callTaxi(A, B, nowMs() + soon * 1000);}, skip: s => {if (ride) ride.skip = (ride.skip || 0) + s;},
        ferry: from => begin({kind: 'ferry', from, seat: 3, cam: 1}), kayak: (x, s, h) => startBoat('kayak', x, s, h || 0), row: () => {startBoat('row', rowLane.a[0], rowLane.a[1], rowLane.h);startRace('row');},
        sail: () => {const st = sailStart();startBoat('sail', st[0], st[1], 0);startRace('sail');}, boat: () => ride && ride.B, view(v) {ride = {kind: 'view', v};o.onStart && o.onStart();}, setCam(c) {cam = c;camInit = false;},
        setWind: w => {windSet = w;}, stroke: side => {if (ride && ride.Ro) {const st = H.rowStroke(ride.Ro, ride.t, side);return st;}return null;}, windNow, layMarks, jetty: id => H.JETTIES.find(j => j.id === id), lift: () => {for (const P of parts) setOn(P, false);checkT = 0;}, freeze: v => {frozen = !!v;if (v) for (const P of parts) setOn(P, false);}}};
  }
  return {create, RAFT, KAYAK_HIRE, ROWING, SAILING};
});

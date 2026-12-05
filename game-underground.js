/* The tunnels under Oslo (issue #188): the service tunnel under Storgata (an open hatch outside the 7-Eleven, a round shaft with a
 * steel stair, the long corridor of cable racks and district-heating pipes) and a network like it under the streets of the centre.
 * Layout from underground-layout.js (pure, tested). Like the catacomb (game-catacomb.js): the tube lamps' light is baked into the
 * vertices, so no three.js lights are added; your head torch (L1 / Q) is a spot light in these materials' shader. The tunnels are
 * built in 40 m chunks when you come near (one chunk a frame), drawn only when you are down there, and thrown away far off.
 * The map underground is its own: empty at first, it draws the tunnels you have seen (saved in localStorage, in your account too).
 * Fun: rubber ducks hidden in the tunnels (a counter and a badge), steam valves, a radio in the break room, a graffiti hall, rats.
 * Other hatches (ladder shafts) open from below; then □ on the street opens them again.
 * GameUnderground.prepare(districts)   before the world is made: cuts the open hatch out of the ground
 * GameUnderground.create({T, lib, world, audio}) -> {group, layout, floors, obstacles, cutsGround(x, z), poi(), update(dt, {camera, player}),
 *   prompt(player), ride(dt, player) (player.mode 'hatch': climbing a ladder), toggleLamp(), setOrb(), mapLayer, placeName(player), state}
 */
(function (root, factory) {
  root.GameUnderground = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const SAVE_KEY = 'haarklous-underground-v1', DUCKS = 12, TREE_CLEAR = 3.5;
  let SRC = null;// the Gamle Oslo patch (its roads, buildings and metro stations make the network)
  function prepare(districts) {
    const UL = window.UndergroundLayout;if (!UL) return null;
    const d = (districts || []).find(q => q.name === 'gamle-oslo');if (!d) return null;
    SRC = d;const E = UL.entrancePoint(d.roads);if (!E) return null;
    // The ground's hole round the open hatch (its collar hides the 0.5 m steps of the cut).
    const ring = Array.from({length: 20}, (_, i) => [E.x + Math.cos(i / 20 * Math.PI * 2) * 1.35, E.s + Math.sin(i / 20 * Math.PI * 2) * 1.35]);
    // Outside the 7-Eleven the hatch is in the pavement: paving from the kerb to the shop front along 14 m (the map painted
    // grass there), and no tree within 3.5 m of it.
    const pave = [[-7, -2.6], [7, -2.6], [7, 6], [-7, 6]].map(([u, v]) => [E.x + E.f[0] * u + E.nS[0] * v, E.s + E.f[1] * u + E.nS[1] * v]);
    for (const q of districts) {
      if (E.x >= q.x0 && E.x <= q.x1 && E.s >= q.s0 && E.s <= q.s1) {q.cuts = (q.cuts || []).concat([ring]);q.areas = (q.areas || []).concat([{k: 'pavement', o: pave.flat()}]);}
      if (Array.isArray(q.trees)) q.trees = q.trees.filter(t => Math.hypot(t.x - E.x, t.s - E.s) > TREE_CLEAR);
    }
    return E;
  }

  function create({T, lib, world, audio}) {
    const UL = window.UndergroundLayout;if (!UL || !SRC) return null;
    const heightLocal = (x, s) => {const w = world.toWorld(x, s);return world.heightWorld(w.x, w.z);};
    const net = window.TRANSIT && window.TransitTimetable ? window.TransitTimetable.decode(window.TRANSIT) : null;
    const L = UL.build({...UL.inputs(SRC, net), heightLocal});
    const {spaces, stair, shaft, hatches, rooms} = L, left = L.left;
    const group = new T.Group();group.name = 'Underground';group.rotation.y = world.data.geo.theta;group.position.set(world.data.geo.x, 0, world.data.geo.z);
    let seed = 18801;const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rngOf = k => {let q = (k * 7919 + 1013) % 2147483647 || 1;return () => (q = (q * 16807) % 2147483647) / 2147483647;};

    // ---------- Procedural textures ----------
    const cv = (w, h = w) => {const c = document.createElement('canvas');c.width = w;c.height = h;return c;};
    function normalFrom(height, strength) {
      const w = height.width, h = height.height, src = height.getContext('2d').getImageData(0, 0, w, h).data, out = cv(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h);
      const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;img.data[i] = (-dx / l * .5 + .5) * 255;img.data[i + 1] = (dy / l * .5 + .5) * 255;img.data[i + 2] = (1 / l * .5 + .5) * 255;img.data[i + 3] = 255;}
      ctx.putImageData(img, 0, 0);return out;
    }
    const tex = (c, tile, color = true) => {const t = new T.CanvasTexture(c);t.wrapS = t.wrapT = T.RepeatWrapping;t.anisotropy = 8;if (color) t.colorSpace = T.SRGBColorSpace;t.repeat.set(1 / tile[0], 1 / tile[1]);return t;};
    const blur = (c, r) => {const o = cv(c.width, c.height), x = o.getContext('2d');x.filter = `blur(${r}px)`;for (const dx of [-c.width, 0, c.width]) for (const dy of [-c.height, 0, c.height]) x.drawImage(c, dx, dy);return o;};
    function blobs(ctxs, w, h, n, r, f) {for (let i = 0; i < n; i++) {const x = rand() * w, y = rand() * h, rr = r * (.4 + rand()), v = rand();for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) ctxs.forEach((c, k) => {c.fillStyle = f(v, k);c.beginPath();c.arc(x + dx, y + dy, rr, 0, 7);c.fill();});}}
    function cloud(W, H, n, r, soft) {const c = cv(W, H), x = c.getContext('2d');x.fillStyle = '#c8c8c8';x.fillRect(0, 0, W, H);blobs([x], W, H, n, r, v => `rgba(${v > .5 ? '255,255,255' : '40,40,40'},.16)`);return blur(c, soft);}
    function grain(ctxs, W, H, n, a) {for (let i = 0; i < n; i++) {const px = rand() * W, py = rand() * H, s = 1 + rand() * 2, v = rand() > .5;ctxs.forEach((c, k) => {c.fillStyle = k ? (v ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.16)') : (v ? `rgba(235,232,225,${a})` : `rgba(30,30,28,${a})`);c.fillRect(px, py, s, s);});}}
    // Cast concrete: mottled grey, streaks running down, formwork joints and tie holes (walls, ceilings, the old side tunnels).
    function concrete({base = [172, 170, 164], streaks = 40, joints = true, ties = true, stains = 0, tile = 2.4}) {
      const W = 512, c = cv(W), h = cv(W), x = c.getContext('2d'), y = h.getContext('2d');
      x.fillStyle = `rgb(${base})`;x.fillRect(0, 0, W, W);y.fillStyle = '#909090';y.fillRect(0, 0, W, W);
      x.globalCompositeOperation = 'multiply';x.drawImage(cloud(W, W, 280, 46, 22), 0, 0);x.globalCompositeOperation = 'source-over';
      grain([x, y], W, W, 9000, .09);
      for (let i = 0; i < streaks; i++) {const px = rand() * W, py = rand() * W, len = 30 + rand() * 220, a = .04 + rand() * .07, wd = 1 + rand() * 4;x.fillStyle = `rgba(55,50,45,${a})`;for (const dy of [0, -W]) x.fillRect(px, py + dy, wd, len);}
      for (let i = 0; i < stains; i++) {const px = rand() * W, py = rand() * W;x.fillStyle = `rgba(35,32,28,${.1 + rand() * .2})`;for (let k = 0; k < 12; k++) {x.beginPath();x.arc(px + (rand() - .5) * 60, py + (rand() - .5) * 30, 2 + rand() * 9, 0, 7);x.fill();}}
      if (joints) {x.fillStyle = 'rgba(40,38,35,.5)';y.fillStyle = '#404040';x.fillRect(0, 0, W, 3);x.fillRect(0, 0, 3, W);y.fillRect(0, 0, W, 4);y.fillRect(0, 0, 4, W);}
      if (ties) for (const [u, v] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {x.fillStyle = 'rgba(30,28,26,.7)';x.beginPath();x.arc(u * W, v * W, 4, 0, 7);x.fill();y.fillStyle = '#303030';y.beginPath();y.arc(u * W, v * W, 5, 0, 7);y.fill();}
      return {map: tex(c, [tile, tile]), normal: tex(normalFrom(blur(h, 1.2), 2.2), [tile, tile], false)};
    }
    // Board-marked concrete (the round shafts): vertical boards 10 cm wide, each a little different, with the wood's grain.
    function boards() {
      const W = 512, c = cv(W), h = cv(W), x = c.getContext('2d'), y = h.getContext('2d'), n = 16, bw = W / n;
      for (let i = 0; i < n; i++) {
        const v = 140 + rand() * 22, hv = 120 + rand() * 40;x.fillStyle = `rgb(${v | 0},${v | 0},${v - 2 | 0})`;x.fillRect(i * bw, 0, bw, W);y.fillStyle = `rgb(${hv | 0},${hv | 0},${hv | 0})`;y.fillRect(i * bw + 1, 0, bw - 2, W);
        for (let k = 0; k < 7; k++) {const gx = i * bw + rand() * bw;x.strokeStyle = `rgba(60,58,55,${.03 + rand() * .04})`;y.strokeStyle = 'rgba(0,0,0,.25)';x.lineWidth = y.lineWidth = .6 + rand();x.beginPath();y.beginPath();x.moveTo(gx, 0);y.moveTo(gx, 0);for (let t = 0; t <= W; t += 32) {const ox = gx + Math.sin(t / 50 + k) * 2;x.lineTo(ox, t);y.lineTo(ox, t);}x.stroke();y.stroke();}
        x.fillStyle = 'rgba(40,36,32,.35)';x.fillRect(i * bw, 0, 1.5, W);
      }
      grain([x, y], W, W, 6000, .08);x.globalCompositeOperation = 'multiply';x.drawImage(cloud(W, W, 160, 50, 24), 0, 0);x.globalCompositeOperation = 'source-over';
      return {map: tex(c, [1.6, 1.6]), normal: tex(normalFrom(blur(h, 1), 2.4), [1.6, 1.6], false)};
    }
    // Galvanised grating: bars along the walkway every 3 cm, cross bars every 10 cm, dark below.
    function grating() {
      const W = 256, c = cv(W), x = c.getContext('2d');x.fillStyle = '#15171a';x.fillRect(0, 0, W, W);
      for (let i = 0; i < 12; i++) {x.fillStyle = '#9ea4a8';x.fillRect(i * W / 12, 0, 4, W);x.fillStyle = 'rgba(255,255,255,.25)';x.fillRect(i * W / 12, 0, 1, W);}
      for (let j = 0; j < 4; j++) {x.fillStyle = '#8d9397';x.fillRect(0, j * W / 4, W, 5);}
      grain([x], W, W, 1500, .2);
      return tex(c, [.36, .4]);
    }
    function bricks() {
      const W = 512, c = cv(W), h = cv(W), x = c.getContext('2d'), y = h.getContext('2d'), rows = 12, rh = W / rows, bw = W / 4;
      x.fillStyle = '#6b6258';x.fillRect(0, 0, W, W);y.fillStyle = '#303030';y.fillRect(0, 0, W, W);
      for (let r = 0; r < rows; r++) for (let b = -1; b < 5; b++) {
        const ox = (r % 2 ? bw / 2 : 0) + b * bw, v = rand();x.fillStyle = `rgb(${120 + v * 50 | 0},${58 + v * 26 | 0},${42 + v * 18 | 0})`;x.fillRect(ox + 3, r * rh + 3, bw - 6, rh - 6);
        y.fillStyle = '#c0c0c0';y.fillRect(ox + 4, r * rh + 4, bw - 8, rh - 8);
      }
      grain([x, y], W, W, 7000, .12);x.globalCompositeOperation = 'multiply';x.drawImage(cloud(W, W, 200, 50, 20), 0, 0);x.globalCompositeOperation = 'source-over';
      // Damp and soot lower down.
      const g = x.createLinearGradient(0, 0, 0, W);g.addColorStop(0, 'rgba(0,0,0,0)');g.addColorStop(1, 'rgba(20,18,14,.15)');x.fillStyle = g;x.fillRect(0, 0, W, W);
      return {map: tex(c, [.9, .9]), normal: tex(normalFrom(blur(h, 1.2), 3), [.9, .9], false)};
    }
    // The graffiti hall: tags and bubble letters over concrete.
    function graffiti() {
      const W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');x.fillStyle = '#8f8c86';x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = 'multiply';x.drawImage(cloud(W, H, 200, 60, 24), 0, 0);x.globalCompositeOperation = 'source-over';
      const cols = ['#e8452c', '#f2b234', '#3fb0d8', '#7ad151', '#c64fd6', '#f5f5f5', '#1f1f1f', '#ff7aa8'];
      for (let i = 0; i < 26; i++) {x.strokeStyle = cols[i % cols.length];x.lineWidth = 3 + rand() * 6;x.lineCap = 'round';x.beginPath();let px = rand() * W, py = H * .25 + rand() * H * .6;x.moveTo(px, py);for (let k = 0; k < 6; k++) {px += (rand() - .3) * 60;py += (rand() - .5) * 50;x.quadraticCurveTo(px + (rand() - .5) * 40, py - 30, px, py);}x.stroke();}
      const words = ['OSLO', 'KUM', 'TUNNEL', 'HAARKLOU', 'RAT', 'SHHH', 'ØST'];
      for (let i = 0; i < 7; i++) {
        const t = words[i], size = 70 + rand() * 60, px = (i / 7) * W + rand() * 40, py = H * .35 + rand() * H * .45;
        x.font = `900 ${size}px Impact, 'Arial Black', sans-serif`;x.lineJoin = 'round';x.lineWidth = size * .16;x.strokeStyle = cols[(i + 6) % cols.length];x.strokeText(t, px, py);
        const g = x.createLinearGradient(px, py - size, px, py);g.addColorStop(0, cols[i % cols.length]);g.addColorStop(1, cols[(i + 2) % cols.length]);x.fillStyle = g;x.fillText(t, px, py);
        x.lineWidth = 2;x.strokeStyle = '#fff';x.strokeText(t, px, py);
      }
      return tex(c, [8, 4]);
    }
    // Red spray-painted digits (the numbers counting along the tunnel).
    function digitAtlas() {
      const c = cv(640, 96), x = c.getContext('2d');x.font = 'bold 84px Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';
      for (let i = 0; i < 10; i++) {
        x.save();x.translate(i * 64 + 32, 50);x.transform(1, 0, -.08, 1, 0, 0);x.shadowColor = 'rgba(235,60,40,.9)';x.shadowBlur = 5;x.fillStyle = 'rgba(232,58,40,.95)';x.fillText(String(i), 0, 0);x.restore();
        for (let k = 0; k < 40; k++) {x.fillStyle = 'rgba(232,58,40,.6)';x.fillRect(i * 64 + 8 + rand() * 48, 10 + rand() * 80, 1.4, 1.4);}
      }
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;return t;
    }
    // The district-heating pipe's insulation: dark grey foam, mottled and creased.
    function foam() {
      const W = 256, c = cv(W), h = cv(W), x = c.getContext('2d'), y = h.getContext('2d');
      x.fillStyle = '#4b4d51';x.fillRect(0, 0, W, W);y.fillStyle = '#808080';y.fillRect(0, 0, W, W);
      blobs([x, y], W, W, 160, 14, (v, k) => k ? `rgba(${v > .5 ? '255,255,255' : '0,0,0'},.1)` : `rgba(${v > .5 ? '120,122,126' : '30,31,33'},.18)`);
      for (let i = 0; i < 26; i++) {const py = rand() * W, a = .1 + rand() * .2;y.strokeStyle = `rgba(0,0,0,${a})`;x.strokeStyle = `rgba(25,25,27,${a * .6})`;x.lineWidth = y.lineWidth = 1 + rand() * 2;for (const c2 of [x, y]) {c2.beginPath();c2.moveTo(0, py);for (let t = 0; t <= W; t += 16) c2.lineTo(t, py + Math.sin(t / 30 + i) * 3);c2.stroke();}}
      grain([x, y], W, W, 5000, .1);
      return {map: tex(c, [.6, .6]), normal: tex(normalFrom(blur(h, 1), 3), [.6, .6], false)};
    }
    const TX = {wall: concrete({tile: 2.4}), foam: foam(), ceil: concrete({base: [178, 176, 170], streaks: 10, ties: false, stains: 3, tile: 2.4}), old: concrete({base: [118, 114, 106], streaks: 70, stains: 14, ties: false, tile: 2}),
      floor: concrete({base: [104, 101, 96], streaks: 0, joints: false, ties: false, stains: 10, tile: 2}), board: boards(), grate: grating(), brick: bricks(), graffiti: graffiti(), digits: digitAtlas()};

    // ---------- Materials: baked lamp light, daylight only at the top of the shaft, your head torch ----------
    const U = {uFlick: {value: new T.Vector4(1, 1, 1, 1)}, uLamp: {value: new T.Vector4(1, .95, .86, 0)}, uLampPos: {value: new T.Vector3(.12, .1, .05)}, uLampDir: {value: new T.Vector3(-.02, -.12, -1).normalize()}, uLampCos: {value: new T.Vector2(Math.cos(.5), Math.cos(.2))}, uDark: {value: .035},
      uOrb: {value: new T.Vector4(1, .89, .69, 0)}, uOrbPos: {value: new T.Vector3()}};
    function bake(params) {
      const m = new T.MeshStandardMaterial({metalness: 0, envMapIntensity: 0, ...params});
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bake;attribute vec3 bakeDir;attribute vec2 bakeX;varying vec3 vBake;varying vec3 vBakeDir;varying vec2 vBakeX;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake;vBakeX = bakeX;vBakeDir = mat3(modelViewMatrix) * bakeDir;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBake;varying vec3 vBakeDir;varying vec2 vBakeX;uniform vec4 uFlick;uniform vec4 uLamp;uniform vec3 uLampPos;uniform vec3 uLampDir;uniform vec2 uLampCos;uniform float uDark;uniform vec4 uOrb;uniform vec3 uOrbPos;')
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          {
            float sky = vBakeX.x;
            reflectedLight.directDiffuse *= sky;reflectedLight.directSpecular *= sky;reflectedLight.indirectDiffuse *= sky;reflectedLight.indirectSpecular *= sky;
            reflectedLight.indirectDiffuse += material.diffuseColor * uDark;
            float relief = 1.0;
            if (dot(vBakeDir, vBakeDir) > .0004) {vec3 d = normalize(vBakeDir);vec3 g = normalize(vNormal);relief = clamp((max(dot(geometryNormal, d), 0.0) + .25) / (max(dot(g, d), 0.0) + .25), .4, 1.7);}
            int ph = int(vBakeX.y + .5);float fl = ph == 0 ? uFlick.x : ph == 1 ? uFlick.y : ph == 2 ? uFlick.z : uFlick.w;
            reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) * vBake * fl * relief;
            // A sheen from the baked light's main direction: pipes read round, the wet floor glints (bare concrete stays matt).
            if (dot(vBakeDir, vBakeDir) > .0004) {vec3 d = normalize(vBakeDir);float nl = clamp(dot(geometryNormal, d), 0.0, 1.0);reflectedLight.directSpecular += min(vBake, vec3(1.5)) * fl * nl * BRDF_GGX(d, geometryViewDir, geometryNormal, material) * .6;}
            totalEmissiveRadiance *= fl;
            if (uLamp.w > 0.0) {
              vec3 lv = uLampPos - geometryPosition;float dl = length(lv);vec3 ld = lv / max(dl, .001);
              float spot = smoothstep(uLampCos.x, uLampCos.y, dot(-ld, uLampDir));
              IncidentLight il;il.direction = ld;il.visible = true;il.color = uLamp.rgb * uLamp.w * (spot * .93 + .07) * getDistanceAttenuation(dl, 30.0, 2.0);
              RE_Direct(il, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
            }
            if (uOrb.w > 0.0) {
              vec3 ov = uOrbPos - geometryPosition;float od = length(ov);
              IncidentLight io;io.direction = ov / max(od, .001);io.visible = true;io.color = uOrb.rgb * uOrb.w * getDistanceAttenuation(od, 16.0, 1.6);
              RE_Direct(io, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
            }
          }`);
      };
      m.customProgramCacheKey = () => 'tunnel';
      return m;
    }
    const MAT = {
      wall: bake({map: TX.wall.map, normalMap: TX.wall.normal, roughness: .9, color: 0xdedbd4}),
      ceil: bake({map: TX.ceil.map, normalMap: TX.ceil.normal, roughness: .9, color: 0xdedbd4}),
      old: bake({map: TX.old.map, normalMap: TX.old.normal, roughness: .95, color: 0xc4bfb4}),
      floor: bake({map: TX.floor.map, normalMap: TX.floor.normal, roughness: .95, color: 0xb0aca4}),
      board: bake({map: TX.board.map, normalMap: TX.board.normal, roughness: .9, color: 0xdcdcd8}),
      grate: bake({map: TX.grate, roughness: .5, metalness: .15, color: 0xffffff}),
      brick: bake({map: TX.brick.map, normalMap: TX.brick.normal, roughness: .9, color: 0xe0d4c8}),
      graffiti: bake({map: TX.graffiti, roughness: .85, color: 0xffffff}),
      galv: bake({color: 0x7f8589, roughness: .45, metalness: .2}), steel: bake({color: 0x5e6265, roughness: .5, metalness: .2}),
      foam: bake({map: TX.foam.map, normalMap: TX.foam.normal, roughness: .45, color: 0x8a8a8c}), wet: bake({map: TX.floor.map, normalMap: TX.floor.normal, roughness: .28, color: 0x8c8882}),
      alarm: bake({color: 0x8e1d1f, roughness: .45}), tray: bake({color: 0x9aa0a3, roughness: .5, metalness: .25}),
      pipeBlack: bake({color: 0x3a3b3e, roughness: .45}), pipeWhite: bake({color: 0xc9c9c3, roughness: .55}), pipeBrown: bake({color: 0x6e3f2b, roughness: .4}), pipeBeige: bake({color: 0xb7ab97, roughness: .8}),
      yellow: bake({color: 0xd8c128, roughness: .5}), red: bake({color: 0xc2282b, roughness: .5}), lime: bake({color: 0xd3df78, roughness: .5}),
      cableBlack: bake({color: 0x222224, roughness: .45}), cableRed: bake({color: 0x8e4a47, roughness: .45}), cableOrange: bake({color: 0xa25a2e, roughness: .45}), cableGrey: bake({color: 0x5d6064, roughness: .5}),
      tube: bake({color: 0xffffff, emissive: 0xf2f5ff, emissiveIntensity: 2.4, roughness: .4}), flood: bake({color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 3, roughness: .4}),
      lampBody: bake({color: 0xd2d5d6, roughness: .5}), black: bake({color: 0x060606, roughness: 1}), stone: bake({map: TX.old.map, normalMap: TX.old.normal, roughness: .95, color: 0x8a8278}),
      wood: bake({color: 0x7a5a3a, roughness: .8}), blue: bake({color: 0x2d5c8e, roughness: .5}), green: bake({color: 0x3f7350, roughness: .5}), bag: bake({color: 0xdccdaa, roughness: .95}), grey: bake({color: 0x8d9092, roughness: .6}),
      digits: bake({map: TX.digits, alphaTest: .35, roughness: .9, color: 0xffffff}), exit: bake({color: 0x1c8a3c, emissive: 0x0c5a22, roughness: .5}),
    };
    // Exit signs ("→ 90 m") and the room signs: one small canvas each, made when their chunk is built.
    const signMats = new Map();
    function exitSign(dist, arrow) {
      const key = dist + arrow;if (signMats.has(key)) return signMats.get(key);
      const c = cv(256, 96), x = c.getContext('2d');x.fillStyle = '#17883a';x.fillRect(0, 0, 256, 96);x.strokeStyle = '#e8f5ea';x.lineWidth = 4;x.strokeRect(4, 4, 248, 88);
      // The running man and the door.
      x.fillStyle = '#fff';const ox = arrow === '←' ? 150 : 14;x.fillRect(ox + 52, 18, 26, 60);x.fillStyle = '#17883a';x.fillRect(ox + 56, 22, 18, 56);
      x.fillStyle = '#fff';x.beginPath();x.arc(ox + 30, 24, 8, 0, 7);x.fill();x.lineWidth = 8;x.lineCap = 'round';x.strokeStyle = '#fff';x.beginPath();x.moveTo(ox + 28, 34);x.lineTo(ox + 22, 56);x.lineTo(ox + 34, 76);x.moveTo(ox + 22, 56);x.lineTo(ox + 8, 72);x.moveTo(ox + 28, 38);x.lineTo(ox + 44, 48);x.moveTo(ox + 26, 40);x.lineTo(ox + 12, 46);x.stroke();
      x.font = 'bold 34px Arial, sans-serif';x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(`${arrow === '←' ? '← ' : ''}${dist} m${arrow === '→' ? ' →' : ''}`, arrow === '←' ? 76 : 172, 50);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;const m = bake({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .55, roughness: .5});signMats.set(key, m);return m;
    }
    function plate(text, bg = '#f2f2ee', fg = '#1a1a1a', w = 512, h = 128) {
      const key = 'p:' + text + bg;if (signMats.has(key)) return signMats.get(key);
      const c = cv(w, h), x = c.getContext('2d');x.fillStyle = bg;x.fillRect(0, 0, w, h);x.strokeStyle = fg;x.lineWidth = 6;x.strokeRect(6, 6, w - 12, h - 12);
      x.fillStyle = fg;x.font = `bold ${Math.round(h * .42)}px Arial, sans-serif`;x.textAlign = 'center';x.textBaseline = 'middle';x.fillText(text, w / 2, h / 2 + 2);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;const m = bake({map: t, roughness: .6});signMats.set(key, m);return m;
    }

    // ---------- Light: the tube lamps baked into the vertices ----------
    const LAMP_RGB = [1, .97, .9], FLOOD_RGB = [1, .94, .82], RANGE = 12;
    const lamps = L.lamps.map((q, i) => ({...q, idx: i, ph: q.flicker || 0, rgb: q.flood ? FLOOD_RGB : LAMP_RGB, I: (q.flood ? 4.5 : q.bulk ? 2.6 : 5.2) * q.i}));
    // Light thrown back by the walls (light grey concrete): every surface a lamp can see gets a share of it from all round, so
    // the ceiling between the lamps is not black (as in the owner's photo). The old tunnels keep less of it.
    const FILL = {utility: .55, wide: .25, shaftlink: .45, stub: .3, dark: .18, brick: .25};
    const fillOf = sp => {const o = spaces[sp];if (!o) return .4;return o.kind === 'piece' ? FILL[o.style] ?? .3 : o.roomDef ? .4 : .45;};
    const bins = new Map();for (const q of lamps) {const k = Math.floor(q.x / 12) + ',' + Math.floor(q.s / 12);if (!bins.has(k)) bins.set(k, []);bins.get(k).push(q);}
    const seesCache = new Map();
    function sees(q, sp) {
      if (q.space === sp) return true;const k = q.idx * 4096 + sp;let v = seesCache.get(k);
      if (v === undefined) {const o = spaces[sp];v = Math.abs(q.y - (o.y0 + o.y1) / 2) < 7 && L.los(q.x, q.s, o.cx, o.cs);seesCache.set(k, v);}
      return v;
    }
    const shaftTop = stair.top;
    function skyAt(sp, y) {if (sp !== shaft.space && sp !== -2) return 0;return Math.pow(Math.max(0, Math.min(1, 1 - (shaftTop - y) / 5)), 2) * .7;}
    function lightAt(x, y, s, nx, ny, ns, sp) {
      let r = 0, g = 0, b = 0, dx = 0, dy = 0, ds = 0, best = 0, phase = 0;const fl0 = fillOf(sp) * .4;
      const bi = Math.floor(x / 12), bj = Math.floor(s / 12);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const list = bins.get((bi + di) + ',' + (bj + dj));if (!list) continue;
        for (const q of list) {
          const vx = q.x - x, vy = q.y - y, vs = q.s - s, d = Math.hypot(vx, vy, vs);if (d > RANGE || d < 1e-4) continue;
          if (sp >= 0 && !sees(q, sp)) continue;
          // Concrete throws light back: surfaces turned away still get some.
          const ndl = nx === null ? 1 : .22 + .78 * Math.max(0, (vx * nx + vy * ny + vs * ns) / d);
          const aim = q.tube ? .5 + .5 * Math.max(0, vy / d) : q.flood ? .35 + .65 * Math.max(0, -(vx * q.dir[0] + vs * q.dir[1]) / d) : 1;
          const k = 1 - Math.pow(d / RANGE, 4), w0 = q.I * k * k / (.3 + d * d * .32), w = w0 * aim;
          r += q.rgb[0] * w * ndl;g += q.rgb[1] * w * ndl;b += q.rgb[2] * w * ndl;dx += vx / d * w;dy += vy / d * w;ds += vs / d * w;if (w > best) {best = w;phase = q.ph;}
          // The bounce: soft, from all round, falling off more slowly than the direct light (fl0: this space's share; ceilings
          // get the most, from the lit floor and walls below them).
          const f = q.I * k * k / (1.6 + d * d * .12) * fl0 * (nx === null ? 1 : 1 + 1.2 * Math.max(0, -ny));r += q.rgb[0] * f;g += q.rgb[1] * f;b += q.rgb[2] * f;
        }
      }
      const dl = Math.hypot(dx, dy, ds) || 1, top = Math.max(r, g, b), cap = top > 3.5 ? 3.5 / top : 1;// no surface burns out white next to a lamp
      return [r * cap, g * cap, b * cap, dx / dl, dy / dl, ds / dl, phase];
    }

    // ---------- Geometry buckets: per chunk and material ----------
    const CH = 40, chunks = new Map();
    const chunkKeyOf = sp => {const o = spaces[sp];if (o === shaft || Math.hypot(o.cx - shaft.cx, o.cs - shaft.cs) < 14) return 'entrance';return Math.floor(o.cx / CH) + ',' + Math.floor(o.cs / CH);};
    spaces.forEach((o, i) => {const k = chunkKeyOf(i);if (!chunks.has(k)) chunks.set(k, {key: k, spaces: [], built: false, group: null, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]});const ch = chunks.get(k);ch.spaces.push(i);
      for (const p of o.loop) {ch.min[0] = Math.min(ch.min[0], p[0]);ch.max[0] = Math.max(ch.max[0], p[0]);ch.min[2] = Math.min(ch.min[2], p[1]);ch.max[2] = Math.max(ch.max[2], p[1]);}
      ch.min[1] = Math.min(ch.min[1], Math.min(o.y0, o.y1) - 1);ch.max[1] = Math.max(ch.max[1], Math.max(o.y0, o.y1) + o.h);});
    let B = null;// the chunk being built: Map(material -> arrays)
    function bucket(mat) {if (!B.has(mat)) B.set(mat, {pos: [], nrm: [], uv: [], bake: [], dir: [], x: [], idx: []});return B.get(mat);}
    // A grid of (nu+1) x (nv+1) points from f(u, v) -> {p: [x, y, s], n?: [x, y, s], uv}; n is the side it faces.
    function patch(mat, nu, nv, f, n, sp, opts = {}) {
      const b = bucket(mat), base = b.pos.length / 3, raw = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) raw.push(f(i / nu, j / nv));
      const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], crs = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
      let nn = crs(sub(raw[nu + 1].p, raw[0].p), sub(raw[1].p, raw[0].p));if (Math.hypot(...nn) < 1e-9) nn = crs(sub(raw[nu + 1].p, raw[1].p), sub(raw[nu + 2].p, raw[1].p));// (a fan's first triangle has no area)
      const flip = nn[0] * n[0] + nn[1] * n[1] + nn[2] * n[2] < 0;
      for (const q of raw) {
        const qn = q.n || n, lit = opts.unlit ? [0, 0, 0, 0, 0, 0, opts.phase || 0] : lightAt(q.p[0], q.p[1] + qn[1] * .03, q.p[2], qn[0], qn[1], qn[2], sp);
        b.pos.push(q.p[0], q.p[1], q.p[2]);b.nrm.push(qn[0], qn[1], qn[2]);b.uv.push(q.uv[0], q.uv[1]);b.bake.push(lit[0], lit[1], lit[2]);b.dir.push(lit[3], lit[4], lit[5]);b.x.push(opts.sky ?? skyAt(sp, q.p[1]), opts.phase ?? lit[6]);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {const a = base + j * (nu + 1) + i, c = a + nu + 1;if (flip) b.idx.push(a, a + 1, c, a + 1, c + 1, c);else b.idx.push(a, c, a + 1, a + 1, c, c + 1);}
    }
    const tmpV = new T.Vector3(), tmpN = new T.Vector3(), nm = new T.Matrix3();
    function addGeo(mat, geo, m, sp, opts = {}) {
      const b = bucket(mat), base = b.pos.length / 3, P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv;nm.getNormalMatrix(m);
      // One light value for small parts (sampled at their middle), per vertex for big ones.
      let one = null;if (opts.one) {tmpV.set(0, 0, 0).applyMatrix4(m);one = lightAt(tmpV.x, tmpV.y, tmpV.z, null, 0, 0, sp);}
      for (let i = 0; i < P.count; i++) {
        tmpV.fromBufferAttribute(P, i).applyMatrix4(m);tmpN.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        const lit = opts.unlit ? [0, 0, 0, 0, 0, 0, 0] : one || lightAt(tmpV.x, tmpV.y + tmpN.y * .03, tmpV.z, tmpN.x, tmpN.y, tmpN.z, sp);
        b.pos.push(tmpV.x, tmpV.y, tmpV.z);b.nrm.push(tmpN.x, tmpN.y, tmpN.z);b.uv.push(UV ? UV.getX(i) * (opts.uvx || 1) : 0, UV ? UV.getY(i) * (opts.uvy || 1) : 0);
        b.bake.push(lit[0], lit[1], lit[2]);b.dir.push(lit[3], lit[4], lit[5]);b.x.push(opts.sky ?? skyAt(sp, tmpV.y), opts.phase ?? lit[6]);
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) b.idx.push(base + geo.index.getX(i));else for (let i = 0; i < P.count; i++) b.idx.push(base + i);
    }
    const M4 = (x, y, s, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) => new T.Matrix4().compose(new T.Vector3(x, y, s), new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')), new T.Vector3(sx, sy, sz));
    const BOX = new T.BoxGeometry(1, 1, 1), CYL = {6: new T.CylinderGeometry(1, 1, 1, 6, 1, true), 10: new T.CylinderGeometry(1, 1, 1, 10, 1, true), 16: new T.CylinderGeometry(1, 1, 1, 16, 1, true)}, DISC = new T.CylinderGeometry(1, 1, 1, 16);
    // A box: centre (x, y, s), size across (local x), height, along (local z), turned so local z is d = [dx, ds].
    const yawOf = d => Math.atan2(d[0], d[1]);
    function box(mat, x, y, s, w, h, d, yaw, sp, opts = {one: true}) {addGeo(mat, BOX, M4(x, y, s, yaw, w, h, d, opts.pitch || 0, opts.roll || 0), sp, opts);}
    const UP = new T.Vector3(0, 1, 0), vA = new T.Vector3(), vB = new T.Vector3(), qT = new T.Quaternion();
    function cyl(mat, a, b, r, n, sp, opts = {}) {
      vA.set(a[0], a[1], a[2]);vB.set(b[0], b[1], b[2]);const len = vA.distanceTo(vB);if (len < 1e-3) return;
      qT.setFromUnitVectors(UP, vB.clone().sub(vA).divideScalar(len));
      addGeo(mat, opts.closed ? DISC : CYL[n] || CYL[10], new T.Matrix4().compose(vA.clone().add(vB).multiplyScalar(.5), qT, new T.Vector3(r, len, r)), sp, opts);
    }
    // A flat quad facing n: centre c, right vector rv and up vector uv (unit), size w x h, texture rect [u0, v0, u1, v1].
    function quad(mat, c, rv, uv, w, h, n, sp, rect = [0, 0, 1, 1], opts = {}) {
      patch(mat, 1, 1, (u, v) => ({p: [c[0] + rv[0] * (u - .5) * w + uv[0] * (v - .5) * h, c[1] + rv[1] * (u - .5) * w + uv[1] * (v - .5) * h, c[2] + rv[2] * (u - .5) * w + uv[2] * (v - .5) * h], uv: [rect[0] + (rect[2] - rect[0]) * u, rect[1] + (rect[3] - rect[1]) * v]}), n, sp, opts);
    }

    // ---------- Pieces: the tunnel's cross-section swept along it ----------
    const HAUNCH = {utility: .32, wide: .25, dark: .2, stub: .14, shaftlink: .2, brick: 0};
    const TROUGH = .45;// the utility tunnel's floor below the walkway
    const ceilAt = (sp, o) => {const a = Math.abs(o), w = sp.w, h = sp.h;if (sp.style === 'brick') {const spring = h - w;return a >= w ? spring : spring + Math.sqrt(w * w - a * a);}const hc = HAUNCH[sp.style] || 0;return a > w - hc ? h - hc + (w - a) : h;};
    const trough = sp => sp.kind === 'piece' && sp.style === 'utility' && !sp.stair;
    const P3 = (sp, u, o, yr) => {const q = sp.at(u, o);return [q[0], sp.y0 + (sp.y1 - sp.y0) * u + yr, q[1]];};
    const wallMatOf = sp => sp.style === 'brick' ? MAT.brick : sp.style === 'dark' ? MAT.old : MAT.wall;
    // Which wall the racks are on: the left when you walk south-west (as in the photo); the pipes on the other.
    const rackSide = new Map();for (const c of L.chains) {const d = L.norm(c.B.x - c.A.x, c.B.s - c.A.s);rackSide.set(c, d[0] * L.entrance.f[0] + d[1] * L.entrance.f[1] >= 0 ? 1 : -1);}
    // The numbers sprayed on the wall: 254 a little south-west of the stair, counting up to the south-west (the photo).
    const numbering = new Map();
    {
      const j0 = L.joints.find(j => j.node && j.node.name === 'Storgata, at the 7-Eleven');
      for (const c of L.chains) {const h = (c.A.id * 31 + c.B.id * 17) % 500;numbering.set(c, {base: 120 + h, sign: 1, from: 0});}
      if (j0) for (const c of L.chains) if ((c.A === j0.node || c.B === j0.node) && c.style === 'utility' && c.pieces && c.pieces.length) {
        const sw = (c.A === j0.node ? 1 : -1) * (L.norm(c.B.x - c.A.x, c.B.s - c.A.s)[0] * L.entrance.f[0] + L.norm(c.B.x - c.A.x, c.B.s - c.A.s)[1] * L.entrance.f[1]);
        if (sw > 0) {const total = c.pieces.reduce((a, p) => a + p.len, 0);numbering.set(c, c.A === j0.node ? {base: 251, sign: 1, from: 0} : {base: 251, sign: -1, from: total});}
      }
    }
    const numberAt = (c, chainage) => {const n = numbering.get(c);return Math.max(1, Math.round(n.base + n.sign * (chainage - n.from) / 3.6));};
    function digits(sp, u, side, yr, value) {
      const str = String(value), dw = .2, dh = .3, d = sp.d, l = left(d), n = [-l[0] * side, 0, -l[1] * side], rv = [d[0] * side, 0, d[1] * side];// faces into the tunnel; reads along +d on the left wall
      const c0 = P3(sp, u, side * (sp.w - .015), yr);
      [...str].forEach((ch, i) => {const k = +ch, off = (i - (str.length - 1) / 2) * dw * .82;quad(MAT.digits, [c0[0] + rv[0] * off, c0[1], c0[2] + rv[2] * off], rv, [0, 1, 0], dw, dh, n, sp.idx, [k / 10, 0, (k + 1) / 10, 1]);});
    }
    function buildPiece(sp) {
      const w = sp.w, h = sp.h, len = sp.len, nu = Math.max(1, Math.ceil(len / 1.2)), l = left(sp.d), i = sp.idx, st = sp.style, c = sp.c, rnd = rngOf(i);
      const fl = trough(sp) ? -TROUGH : sp.stair ? -.32 : 0, hc = HAUNCH[st] || 0;
      const n3 = (no, ny) => [l[0] * no, ny, l[1] * no];
      const along0 = sp.chainage || 0, U = (u, o) => along0 + u * len;
      const seg = (mat, a, b, nIn, nv = 1, uvAcross = 0) => patch(mat, nu, nv, (u, v) => {const o = a[0] + (b[0] - a[0]) * v, yr = a[1] + (b[1] - a[1]) * v;return {p: P3(sp, u, o, yr), uv: [U(u), uvAcross + Math.hypot(b[0] - a[0], b[1] - a[1]) * v]};}, n3(nIn[0], nIn[1]), i);
      const wm = wallMatOf(sp), cm = st === 'brick' ? MAT.brick : st === 'dark' ? MAT.old : MAT.ceil;
      // Floor (not on a stair: steps instead), walls, haunches, ceiling (a vault in the brick sewer).
      if (!sp.stair) seg(st === 'wide' ? MAT.grate : st === 'brick' ? MAT.brick : trough(sp) ? MAT.wet : MAT.floor, [-w, fl], [w, fl], [0, 1], 2);
      if (st === 'brick') {
        const spring = h - w;seg(wm, [w, fl], [w, spring], [-1, 0], 3);seg(wm, [-w, spring], [-w, fl], [1, 0], 3);
        patch(wm, nu, 8, (u, v) => {const t = v * Math.PI, o = w * Math.cos(t), yr = spring + w * Math.sin(t);return {p: P3(sp, u, o, yr), n: n3(-Math.cos(t), -Math.sin(t)), uv: [U(u), t * w]};}, n3(-1, 0), i);
      } else {
        seg(wm, [w, fl], [w, h - hc], [-1, 0], 4);seg(wm, [-w, h - hc], [-w, fl], [1, 0], 4);
        if (hc) {seg(cm, [w, h - hc], [w - hc, h], [-.707, -.707]);seg(cm, [-(w - hc), h], [-w, h - hc], [.707, -.707]);}
        seg(cm, [w - hc, h], [-(w - hc), h], [0, -1], 2);
      }
      // Steps on a stair piece (the walking ramp runs through the middle of every tread).
      if (sp.stair) {
        const n = Math.max(2, Math.round(len / .27)), yAt = u => sp.y0 + (sp.y1 - sp.y0) * u, down = sp.y1 < sp.y0 ? 1 : -1;
        for (let k = 0; k < n; k++) {
          const u0 = k / n, u1 = (k + 1) / n, y = yAt((u0 + u1) / 2);
          patch(MAT.floor, 1, 1, (u, v) => {const q = sp.at(u0 + (u1 - u0) * u, -w + 2 * w * v);return {p: [q[0], y, q[1]], uv: [U(u0 + (u1 - u0) * u), v * 2 * w]};}, [0, 1, 0], i);
          if (k + 1 < n) {const y2 = yAt((u1 + (k + 2) / n) / 2);patch(MAT.floor, 1, 1, (u, v) => {const q = sp.at(u1, -w + 2 * w * u);return {p: [q[0], y + (y2 - y) * v, q[1]], uv: [u * 2 * w, v * .2]};}, [sp.d[0] * down, 0, sp.d[1] * down], i);}
        }
      }
      // Trough ends: where the next space is not a trough at the same level, close it.
      if (trough(sp)) for (const [k, end] of [[1, 1], [3, 0]]) {
        const e = sp.edges[k], o = e.to >= 0 ? spaces[e.to] : null;if (o && trough(o)) continue;
        const sgn = end ? -1 : 1;patch(MAT.floor, 2, 1, (u, v) => {const q = sp.at(end, -w + 2 * w * u);return {p: [q[0], sp.y0 + (sp.y1 - sp.y0) * end - TROUGH + TROUGH * v, q[1]], uv: [u * 2 * w, v * TROUGH]};}, [sp.d[0] * sgn, 0, sp.d[1] * sgn], i);
      }
      // A dead end gets its end wall.
      for (const [k, end] of [[1, 1], [3, 0]]) if (sp.edges[k].wall) {
        const sgn = end ? -1 : 1;patch(wm, 3, 3, (u, v) => {const o = -w + 2 * w * u, top = ceilAt(sp, o);const q = sp.at(end, o);return {p: [q[0], sp.y0 + (sp.y1 - sp.y0) * end + fl + (top - fl) * v, q[1]], uv: [u * 2 * w, v * top]};}, [sp.d[0] * sgn, 0, sp.d[1] * sgn], i);
      }
      if (st === 'utility') utilityDressing(sp, rnd);
      else if (st === 'wide') wideDressing(sp, rnd);
      else if (st === 'dark' || st === 'stub' || st === 'shaftlink') {
        // A few cables on hooks and a conduit; the old tunnels are bare.
        const sd = rackSide.get(c) || 1;
        for (const [yr, r, m] of [[1.9, .025, MAT.cableBlack], [1.95, .02, MAT.cableGrey]]) cyl(m, P3(sp, 0, sd * (w - .08), yr), P3(sp, 1, sd * (w - .08), yr), r, 6, i, {one: true});
        for (let t = .6; t < len; t += 1.5) {const u = t / len;box(MAT.steel, ...P3(sp, u, sd * (w - .06), 1.85), .1, .03, .03, yawOf(sp.d), i);}
      } else if (st === 'brick') {
        // The sewer's gutter: a dark wet strip down the middle (a hair above the floor, so they never fight).
        patch(MAT.black, nu, 1, (u, v) => ({p: P3(sp, u, -.18 + .36 * v, .012), uv: [0, 0]}), [0, 1, 0], i);
      }
      // Lamps on this piece.
      for (const q of lampsOf.get(i) || []) lampFixture(q, sp);
      // The green signs: every 30 m, the way to the nearest exit.
      if (sp.style !== 'stub') {
        const at = Math.ceil(along0 / 30) * 30;if (at > along0 && at <= along0 + len && sp.edges[1].to >= 0 && sp.edges[3].to >= 0) {
          const u = (at - along0) / len, fwd = L.toExit[sp.edges[1].to], back = L.toExit[sp.edges[3].to];
          if (Number.isFinite(fwd) || Number.isFinite(back)) {
            const sd = st === 'utility' ? rackSide.get(c) : 1, dirS = fwd <= back ? 1 : -1, dist = Math.max(10, Math.round((Math.min(fwd, back) + len * (dirS > 0 ? 1 - u : u)) / 10) * 10);
            const arrow = dirS * sd > 0 ? '→' : '←', p = P3(sp, u, sd * (sp.w - .035), st === 'utility' ? 1.45 : 1.9), n = [-l[0] * sd, 0, -l[1] * sd], rv = [sp.d[0] * sd, 0, sp.d[1] * sd];
            box(MAT.exit, p[0] + l[0] * sd * .02, p[1], p[2] + l[1] * sd * .02, .42, .17, .02, yawOf(l), i);
            quad(exitSign(dist, arrow), p, rv, [0, 1, 0], .4, .15, n, i);
          }
        }
      }
    }
    // The walkway snakes gently from side to side (S bends, as in the photo): its middle by distance along the chain.
    const snake = (c, t) => .1 * Math.sin(t / 2.9 + ((c && c.A ? c.A.id : 0) % 7)) * (.6 + .4 * Math.sin(t / 7.3 + 1.1));
    // A cable lying in a tray: a chain of short round pieces, a little wavy, never quite parallel with its neighbours.
    function cableRun(sp, sd, o0, yr, r, mat, seed) {
      const n = Math.max(2, Math.ceil(sp.len / 2)), along0 = sp.chainage || 0, pts = [];
      for (let k = 0; k <= n; k++) {const u = k / n, t = along0 + u * sp.len, o = o0 + .026 * Math.sin(t / 1.9 + seed * 2.3) + .012 * Math.sin(t / .9 + seed * 5.1);pts.push(P3(sp, u, sd * (sp.w - o), yr + r));}
      for (let k = 0; k < n; k++) cyl(mat, pts[k], pts[k + 1], r, 6, sp.idx);
    }
    // Cable racks on a wall (sd = the wall's side): a post every metre, brackets with end caps, a thin steel tray on each
    // bracket level (its front lip lime-yellow on the main level) and bundles of round cables lying in the trays.
    const CABLES = [
      [[.045, 'cableBlack'], [.045, 'cableBlack'], [.04, 'cableGrey']],
      [[.04, 'cableBlack'], [.035, 'cableRed'], [.04, 'cableBlack'], [.03, 'cableGrey']],
      [[.04, 'cableBlack'], [.034, 'cableGrey'], [.042, 'cableBlack'], [.034, 'cableRed'], [.04, 'cableBlack'], [.036, 'cableBlack'], [.03, 'cableGrey'], [.034, 'cableRed']],
      [[.032, 'cableOrange'], [.032, 'cableOrange'], [.03, 'cableBlack'], [.028, 'cableRed']],
      [[.018, 'cableBlack'], [.018, 'cableGrey'], [.016, 'cableBlack'], [.02, 'cableOrange']],
    ], ON_TOP = [[.036, 'cableBlack'], [.034, 'cableRed'], [.032, 'cableBlack'], [.03, 'cableGrey']];
    function rackRun(sp, sd, levels, reach, limeLevel, every = 1.0) {
      const w = sp.w, h = sp.h, len = sp.len, i = sp.idx, yaw = yawOf(sp.d), lf = left(sp.d), nIn = [-lf[0] * sd, 0, -lf[1] * sd];
      const yTop = levels[levels.length - 1] + .2;
      for (let t = every / 2; t < len; t += every) {
        const u = t / len;box(MAT.steel, ...P3(sp, u, sd * (w - .035), (levels[0] - .35 + yTop) / 2), .05, yTop - levels[0] + .35, .07, yaw, i);
        levels.forEach((yr, k) => {
          box(MAT.steel, ...P3(sp, u, sd * (w - reach / 2 - .02), yr - .02), reach, .035, .05, yaw, i);
          box(k >= levels.length - 2 ? MAT.yellow : MAT.red, ...P3(sp, u, sd * (w - reach - .012), yr + .01), .05, k >= levels.length - 2 ? .11 : .08, .07, yaw, i);
        });
      }
      levels.forEach((yr, k) => {
        const a = .045, b = reach - .005;
        patch(MAT.tray, 1, 1, (u, v) => ({p: P3(sp, u, sd * (w - a - (b - a) * v), yr + .002), uv: [u, v]}), [0, 1, 0], i);
        patch(MAT.tray, 1, 1, (u, v) => ({p: P3(sp, u, sd * (w - a - (b - a) * v), yr - .001), uv: [u, v]}), [0, -1, 0], i);
        patch(k === limeLevel ? MAT.lime : MAT.tray, 1, 1, (u, v) => ({p: P3(sp, u, sd * (w - b), yr - .006 + (k === limeLevel ? .06 : .024) * v), uv: [u, v]}), nIn, i);
        // The cables, side by side from the wall out; on the main level a second layer in the grooves.
        const list = CABLES[Math.min(k, CABLES.length - 1)], laid = [];let o = .06;
        list.forEach(([r, m], q) => {o += r;if (o + r > reach - .02) return;cableRun(sp, sd, o, yr + .002, r, MAT[m], k * 7 + q);laid.push([o, r]);o += r + .006;});
        if (k === limeLevel) ON_TOP.forEach(([r, m], q) => {const g = laid[q] && laid[q + 1];if (!g) return;cableRun(sp, sd, (g[0] + laid[q + 1][0]) / 2, yr + .002 + Math.max(g[1], laid[q + 1][1]) * 1.55, r, MAT[m], 40 + q);});
      });
    }
    // A bend in a round pipe: from point A going along e (horizontal), turning down with radius R.
    function bendDown(mat, A, e, R, r, i) {
      const pts = [];for (let k = 0; k <= 4; k++) {const th = k / 4 * Math.PI / 2;pts.push([A[0] + e[0] * R * Math.sin(th), A[1] - R + R * Math.cos(th), A[2] + e[1] * R * Math.sin(th)]);}
      for (let k = 0; k < 4; k++) cyl(mat, pts[k], pts[k + 1], r, 16, i);
      for (let k = 1; k < 4; k++) addGeo(mat, BALL, M4(...pts[k], 0, r, r, r), i);
      return pts[4];
    }
    const BALL = new T.SphereGeometry(1, 16, 8);
    function utilityDressing(sp, rnd) {
      const w = sp.w, h = sp.h, len = sp.len, i = sp.idx, c = sp.c, sR = rackSide.get(c), sP = -sR, yaw = yawOf(sp.d), along0 = sp.chainage || 0, lf = left(sp.d);
      const oP = o => sP * (w - o);// o metres out from the pipe wall
      // The walkway: grating on a low frame over the wet floor of the trough, snaking a little; a big pale pipe under its edge.
      if (!sp.stair) {
        const n = Math.max(2, Math.ceil(len / .6)), mid = u => snake(c, along0 + u * len), HW = .4;
        patch(MAT.grate, n, 1, (u, v) => {const o = mid(u) - HW + 2 * HW * v;return {p: P3(sp, u, o, 0), uv: [along0 + u * len, v * 2 * HW]};}, [0, 1, 0], i);
        for (const sd of [1, -1]) {
          patch(MAT.galv, n, 1, (u, v) => ({p: P3(sp, u, mid(u) + sd * HW, -.08 * v), uv: [u, v]}), [lf[0] * sd, 0, lf[1] * sd], i);
          for (let t = .6; t < len; t += 1.2) {const u = t / len;box(MAT.steel, ...P3(sp, u, mid(u) + sd * (HW - .03), -.25), .05, .4, .05, yaw, i);}
        }
        for (let t = .6; t < len; t += 1.2) {const u = t / len;box(MAT.steel, ...P3(sp, u, mid(u), -.11), 2 * HW, .04, .05, yaw, i);}
        cyl(MAT.pipeBeige, P3(sp, 0, sR * .6, -.25), P3(sp, 1, sR * .6, -.25), .19, 16, i);
      }
      rackRun(sp, sR, [.3, .7, 1.1, 1.75, 2.0], .55, 2);
      // The pipe wall: the big black district-heating pipe in its foam with steel straps, a smaller pipe under it, brown drain
      // pipes with collars low down (now and then a Y branch), the white pipe under the ceiling; all on steel brackets.
      cyl(MAT.foam, P3(sp, 0, oP(.3), 1.25), P3(sp, 1, oP(.3), 1.25), .25, 16, i, {uvx: 1.57, uvy: len});
      cyl(MAT.pipeBlack, P3(sp, 0, oP(.17), .76), P3(sp, 1, oP(.17), .76), .1, 12, i);
      cyl(MAT.pipeBrown, P3(sp, 0, oP(.13), .44), P3(sp, 1, oP(.13), .44), .07, 10, i);
      cyl(MAT.pipeBrown, P3(sp, 0, oP(.36), .16), P3(sp, 1, oP(.36), .16), .06, 10, i);
      cyl(MAT.pipeWhite, P3(sp, 0, oP(.3), 2.05), P3(sp, 1, oP(.3), 2.05), .12, 16, i);
      for (let t = .6; t < len; t += 1.2) {
        const u = t / len;
        cyl(MAT.galv, P3(sp, u - .02 / len, oP(.3), 1.25), P3(sp, u + .02 / len, oP(.3), 1.25), .258, 16, i, {one: true});// a strap
        box(MAT.steel, ...P3(sp, u, oP(.03), .85), .05, 2.4, .06, yaw, i);
        for (const [yr, reach] of [[.985, .56], [.645, .3], [.36, .24], [.09, .46], [1.91, .44]]) box(MAT.steel, ...P3(sp, u, oP(reach / 2 + .02), yr), reach, .04, .05, yaw, i);
      }
      for (let t = 1.1; t < len; t += 2.2) {
        const u = t / len;
        for (const [yr, o, r] of [[.44, .13, .085], [.16, .36, .073]]) cyl(MAT.pipeBrown, P3(sp, u - .05 / len, oP(o), yr), P3(sp, u + .05 / len, oP(o), yr), r, 10, i, {one: true, closed: true});
      }
      if (!sp.stair && len > 3 && rnd() < .3) {// a Y branch down from the lower drain pipe into the trough
        const u = .35, a = P3(sp, u, oP(.36), .16), b = P3(sp, u + .5 / len, oP(.5), -.42);cyl(MAT.pipeBrown, a, b, .055, 10, i);addGeo(MAT.pipeBrown, BALL, M4(...a, 0, .07, .07, .07), i);
      }
      // The white pipe coming down beside the walkway in a 90° elbow (the photo: just ahead of the camera).
      const el = elbows.get(i);
      if (el) {
        const e = [sp.d[0] * el.e, sp.d[1] * el.e], start = P3(sp, Math.max(0, Math.min(1, el.u - el.e * 1.3 / len)), oP(.3), 2.05), A = P3(sp, el.u - el.e * .22 / len, oP(.72), 2.05);
        cyl(MAT.pipeWhite, start, A, .13, 16, i);const B2 = bendDown(MAT.pipeWhite, A, e, .22, .13, i);cyl(MAT.pipeWhite, B2, [B2[0], P3(sp, el.u, 0, -TROUGH)[1], B2[2]], .13, 16, i);
        for (const yr of [.3, 1.1]) box(MAT.steel, ...P3(sp, el.u, oP(.36), yr), .72, .04, .05, yaw, i);
      }
      // The ceiling: beams with 45° haunches every 3.6 m, conduits; the red numbers on the pipe wall at each beam.
      for (let k = Math.ceil(along0 / 3.6); k * 3.6 <= along0 + len; k++) {
        const u = (k * 3.6 - along0) / len;if (u < 0 || u > 1) continue;
        box(MAT.ceil, ...P3(sp, u, 0, h - .08), 2 * w + .1, .36, .42, yaw, i, {one: false});
        for (const sd of [1, -1]) box(MAT.ceil, ...P3(sp, u, sd * w, h - .02), .62, .62, .42, yaw, i, {one: false, roll: Math.PI / 4});
        if (!sp.stair) digits(sp, Math.min(.97, u + .14 / len), sP, 1.74, numberAt(c, k * 3.6));
      }
      for (const o of [.42, .5]) cyl(MAT.galv, P3(sp, 0, sP * (w - o), h - .04), P3(sp, 1, sP * (w - o), h - .04), .018, 6, i, {one: true});
    }
    function wideDressing(sp, rnd) {
      const w = sp.w, h = sp.h, len = sp.len, i = sp.idx, yaw = yawOf(sp.d);
      // Racks along both walls (two levels of cables), big sacks at one end, round hatches in the ceiling.
      for (const sd of [1, -1]) rackRun(sp, sd, [.6, 1.15, 1.7], .8, 1, 1.2);
      for (const q of wideProps) if (q.space === i) {
        if (q.kind === 'bag') {const g = new T.CylinderGeometry(.48, .5, 1.05, 12);addGeo(MAT.bag, g, M4(q.x, q.y + .52, q.s, q.yaw, 1, 1, 1), i);addGeo(MAT.bag, new T.CylinderGeometry(.2, .45, .14, 12), M4(q.x, q.y + 1.1, q.s), i);}
      }
      for (let t = 2; t < len - 1; t += 4) {const p = P3(sp, t / len, 0, h - .015);patch(MAT.black, 12, 1, (u, v) => {const a = u * Math.PI * 2, r = .45 + .1 * v;return {p: [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r], uv: [0, 0]};}, [0, -1, 0], i);}
    }
    function lampFixture(q, sp) {
      const i = sp.idx, yaw = yawOf(q.dir || [0, 1]);
      if (q.tube) {box(MAT.lampBody, q.x, q.y + .045, q.s, .12, .05, 1.3, yaw, i, {one: true});box(MAT.tube, q.x, q.y, q.s, .07, .045, 1.2, yaw, i, {one: true, phase: q.ph});}
      else if (q.bulk) {box(MAT.lampBody, q.x, q.y, q.s, .22, .16, .1, yaw, i, {one: true});box(MAT.tube, q.x, q.y, q.s, .16, .1, .12, yaw, i, {one: true, phase: q.ph});}
    }

    // ---------- Hubs, rooms and shafts: polygon floors, walls, ceilings ----------
    const boardShaft = sp => sp.hub === 'shaft' || sp.hub === 'ladder';
    function buildHub(sp) {
      const i = sp.idx, y = sp.y, h = sp.h, loop = sp.loop, n = loop.length, cx = sp.cx, cs = sp.cs;
      const area = L.signedArea(loop), roomKind = sp.roomDef ? sp.roomDef.kind : null;
      const wm = boardShaft(sp) ? MAT.board : roomKind === 'graffiti' ? MAT.graffiti : roomKind === 'store' ? MAT.old : MAT.wall;
      const fan = (mat, yy, down) => {for (let k = 0; k < n; k++) {const a = loop[k], b = loop[(k + 1) % n];patch(mat, 1, 1, (u, v) => {const p0 = [cx + (a[0] - cx) * v, cs + (a[1] - cs) * v], p1 = [cx + (b[0] - cx) * v, cs + (b[1] - cs) * v], x = p0[0] + (p1[0] - p0[0]) * u, s = p0[1] + (p1[1] - p0[1]) * u;return {p: [x, yy, s], uv: [x, s]};}, [0, down ? -1 : 1, 0], i);}};
      fan(roomKind === 'heating' || sp.hub === 'shaft' ? MAT.grate : MAT.floor, y, false);
      const top = boardShaft(sp) ? sp.top - .3 : y + h;
      if (boardShaft(sp)) roofSlab(sp);else fan(roomKind === 'graffiti' ? MAT.old : MAT.ceil, top, true);
      for (let k = 0; k < n; k++) {
        const a = loop[k], b = loop[(k + 1) % n], e = sp.edges[k], dx = b[0] - a[0], ds = b[1] - a[1], ln = Math.hypot(dx, ds) || 1, inward = area > 0 ? [-ds / ln, dx / ln] : [ds / ln, -dx / ln];
        if (e.wall) {patch(wm, Math.max(1, Math.ceil(ln / 1.2)), Math.max(2, Math.ceil((top - y) / 1.2)), (u, v) => {const x = a[0] + dx * u, s = a[1] + ds * u, yy = y - .5 + (top - y + .5) * v;return {p: [x, yy, s], uv: [u * ln, yy - y]};}, [inward[0], 0, inward[1]], i);continue;}
        // A mouth: the lintel from the corridor's ceiling up to this space's ceiling, facing in here.
        const o = e.to >= 0 ? spaces[e.to] : null;if (!o || o.kind !== 'piece') continue;
        const ol = left(o.d), endU = Math.hypot(o.at(1, 0)[0] - (a[0] + b[0]) / 2, o.at(1, 0)[1] - (a[1] + b[1]) / 2) < Math.hypot(o.at(0, 0)[0] - (a[0] + b[0]) / 2, o.at(0, 0)[1] - (a[1] + b[1]) / 2) ? 1 : 0;
        const oy = o.y0 + (o.y1 - o.y0) * endU;
        patch(wm === MAT.board ? MAT.wall : wm, 6, 1, (u, v) => {
          const x = a[0] + dx * u, s = a[1] + ds * u, off = (x - o.at(endU, 0)[0]) * ol[0] + (s - o.at(endU, 0)[1]) * ol[1], lo = oy + ceilAt(o, off), yy = lo + (Math.max(top, lo + .01) - lo) * v;
          return {p: [x, yy, s], uv: [u * ln, yy - y]};
        }, [inward[0], 0, inward[1]], i);
      }
      for (const q of lampsOf.get(i) || []) lampFixture(q, sp);
      if (sp.hub === 'shaft') buildShaft(sp);
      if (sp.hub === 'ladder') buildLadder(sp);
      if (roomKind) buildRoom(sp, roomKind);
      if (sp.node && sp.node.name === 'Storgata, at the 7-Eleven') stairFoot(sp);
    }
    // The roof of a round shaft, with the hatch's hole (seen from below), and the hatch's throat up to the street.
    // How far from (x, s) along angle a to the edge of a polygon.
    function rayOut(x, s, a, loop) {
      const dx = Math.cos(a), ds = Math.sin(a);let best = Infinity;
      for (let k = 0; k < loop.length; k++) {const p = loop[k], q = loop[(k + 1) % loop.length], ex = q[0] - p[0], es = q[1] - p[1], den = dx * es - ds * ex;if (Math.abs(den) < 1e-9) continue;const t = ((p[0] - x) * es - (p[1] - s) * ex) / den, v = ((p[0] - x) * ds - (p[1] - s) * dx) / den;if (t > 0 && v >= -1e-6 && v <= 1 + 1e-6) best = Math.min(best, t);}
      return Number.isFinite(best) ? best : 2;
    }
    // The roof of a round shaft, seen from below: board-marked concrete whose boards run in toward the hatch (as in the video),
    // a ring of steel segments round the opening, and the hatch's throat up to the street.
    function roofSlab(sp) {
      const i = sp.idx, shaftHub = sp.hub === 'shaft', hole = shaftHub ? {x: stair.hatch.x, s: stair.hatch.s, r: stair.hatch.r} : {x: sp.x, s: sp.s, r: .62}, y = sp.top - .3;
      const sky = shaftHub ? .7 : 0, drop = shaftHub ? .4 : .2;
      // A shallow cone: lowest at the wall, rising to the ring (the video: the boards run up into the hatch).
      const coneY = (a, r) => {const R = rayOut(hole.x, hole.s, a, sp.loop) + .05;return y - drop * Math.max(0, Math.min(1, (r - hole.r) / (R - hole.r)));};
      patch(MAT.board, 48, 3, (u, v) => {const a = u * Math.PI * 2, R = rayOut(hole.x, hole.s, a, sp.loop) + .05, r = hole.r + (R - hole.r) * v, k = drop / (R - hole.r), l = Math.hypot(k, 1);return {p: [hole.x + Math.cos(a) * r, coneY(a, r), hole.s + Math.sin(a) * r], n: [-k * Math.cos(a) / l, -1 / l, -k * Math.sin(a) / l], uv: [u * 6.4, r]};}, [0, -1, 0], i);
      // The ring: a steel band under the slab round the opening, cut into segments by ribs.
      const rr = hole.r + .17;
      patch(MAT.steel, 24, 1, (u, v) => {const a = u * Math.PI * 2, r = hole.r + (rr - hole.r) * v;return {p: [hole.x + Math.cos(a) * r, coneY(a, r) - .035, hole.s + Math.sin(a) * r], uv: [0, 0]};}, [0, -1, 0], i);
      patch(MAT.steel, 24, 1, (u, v) => {const a = u * Math.PI * 2;return {p: [hole.x + Math.cos(a) * rr, coneY(a, rr) - .035 + .04 * v, hole.s + Math.sin(a) * rr], n: [Math.cos(a), 0, Math.sin(a)], uv: [0, 0]};}, [1, 0, 0], i);
      for (let k = 0; k < 8; k++) {const a = (k + .5) / 8 * Math.PI * 2, r = (hole.r + rr) / 2;box(MAT.steel, hole.x + Math.cos(a) * r, coneY(a, r) - .045, hole.s + Math.sin(a) * r, .025, .02, rr - hole.r, Math.atan2(Math.cos(a), Math.sin(a)), i, {one: true});}
      // The throat: a short steel tube from the slab to the street, with ribs.
      patch(MAT.steel, 24, 1, (u, v) => {const a = u * Math.PI * 2, x = hole.x + Math.cos(a) * hole.r, s = hole.s + Math.sin(a) * hole.r;return {p: [x, y - .035 + (sp.top + .025 - y + .035) * v, s], n: [-Math.cos(a), 0, -Math.sin(a)], uv: [u * 5, v * .3]};}, [-1, 0, 0], i, {sky});
      for (let k = 0; k < 8; k++) {const a = k / 8 * Math.PI * 2, r = hole.r - .02;box(MAT.steel, hole.x + Math.cos(a) * r, (y + sp.top) / 2, hole.s + Math.sin(a) * r, .03, sp.top - y, .03, 0, i, {one: true, sky});}
      if (sp.hub === 'ladder') {
        // The closed lid seen from below: dark iron with a little daylight round its edge.
        patch(MAT.steel, 16, 1, (u, v) => {const a = u * Math.PI * 2, r = hole.r * v;return {p: [hole.x + Math.cos(a) * r, sp.top - .06, hole.s + Math.sin(a) * r], uv: [0, 0]};}, [0, -1, 0], i);
      }
    }
    // The Storgata shaft: the steel stair in flights, rails, the work lamp, the alarm box.
    function buildShaft(sp) {
      const i = sp.idx, S = stair, P = (u, v, y) => {const q = S.P(u, v);return [q[0], y, q[1]];}, fyaw = yawOf(S.f);
      for (const fl of S.flights) {
        const n = Math.max(4, Math.round(Math.abs(fl.u1 - fl.u0) / .24)), rise = (fl.yTop - fl.yBot) / n;
        for (let k = 0; k < n; k++) {
          const u = fl.u0 + (fl.u1 - fl.u0) * (k + .5) / n, yT = fl.yTop - rise * (k + .5);
          box(MAT.grate, ...P(u, fl.v, yT - .02), .8, .04, Math.abs(fl.u1 - fl.u0) / n + .02, fyaw, i, {one: true});
          box(MAT.galv, ...P(u + (fl.u1 - fl.u0) / n * .5, fl.v, yT - .02), .8, .05, .02, fyaw, i, {one: true});
        }
        // Stringers and handrails (the rails slope with the flight, posts at each end).
        for (const dv of [-.42, .42]) {
          const a = P(fl.u0, fl.v + dv, fl.yTop - .12), b = P(fl.u1, fl.v + dv, fl.yBot - .12);cyl(MAT.steel, a, b, .045, 6, i, {one: true});
          const ra = P(fl.u0, fl.v + dv, fl.yTop + .95), rb = P(fl.u1, fl.v + dv, fl.yBot + .95);cyl(MAT.galv, ra, rb, .022, 10, i, {one: true});
          for (const [uu, yy] of [[fl.u0, fl.yTop], [fl.u1, fl.yBot]]) cyl(MAT.galv, P(uu, fl.v + dv, yy - .1), P(uu, fl.v + dv, yy + .96), .02, 6, i, {one: true});
        }
      }
      for (const ld of S.landings) {
        box(MAT.grate, ...P((ld.u0 + ld.u1) / 2, 0, ld.y - .025), 1.9, .05, ld.u1 - ld.u0, fyaw, i, {one: true});
        const ue = ld.u1 > 0 ? ld.u1 : ld.u0;cyl(MAT.galv, P(ue, -.95, ld.y + .95), P(ue, .95, ld.y + .95), .022, 10, i, {one: true});
        for (const v of [-.95, 0, .95]) cyl(MAT.galv, P(ue, v, ld.y), P(ue, v, ld.y + .96), .02, 6, i, {one: true});
      }
      // The work lamp high on the wall, the bulkhead lamp by the passage, the red alarm box, cables up the wall.
      for (const q of lamps) if (q.space === i && q.flood) {const back = [q.x + S.l[0] * -.12, q.s + S.l[1] * -.12];box(MAT.lampBody, q.x, q.y, q.s, .34, .26, .14, yawOf(S.l), i, {one: true});quad(MAT.flood, [q.x + S.l[0] * .075, q.y, q.s + S.l[1] * .075], [S.f[0], 0, S.f[1]], [0, 1, 0], .27, .19, [S.l[0], 0, S.l[1]], i, [0, 0, 1, 1], {phase: 0});box(MAT.steel, back[0], q.y - .2, back[1], .05, .3, .05, 0, i);}
      const al = S.P(1.55, -1.0), alarm = [al[0], sp.y + 1.45, al[1]];box(MAT.alarm, ...alarm, .25, .25, .11, yawOf([-S.f[0], -S.f[1]]), i, {one: true});
      quad(plate('BRANNALARM', '#f2f2ee', '#a01818', 512, 128), [alarm[0] - S.f[0] * .057, alarm[1] - .07, alarm[2] - S.f[1] * .057], [-S.l[0], 0, -S.l[1]], [0, 1, 0], .19, .048, [-S.f[0], 0, -S.f[1]], i);
      box(MAT.tube, alarm[0] - S.f[0] * .06, alarm[1] + .07, alarm[2] - S.f[1] * .06, .03, .03, .02, yawOf(S.f), i, {one: true, phase: 3});
      for (const dv of [-.08, 0, .08]) {const a = S.P(1.7, -1.0 + dv);cyl(MAT.cableBlack, [a[0], sp.y + 1.6, a[1]], [a[0], sp.top - .5, a[1]], .015, 6, i, {one: true});}
    }
    // At the foot of the stair: the old stone sewer arch (dark, a grate, something glinting) beside the passage.
    const archSpot = (() => {
      const j0 = spaces.find(o => o.node && o.node.name === 'Storgata, at the 7-Eleven');if (!j0) return null;
      // The wall of the junction on the shop's side, south-west of the passage to the shaft.
      let best = null;j0.loop.forEach((a, k) => {if (!j0.edges[k].wall) return;const b = j0.loop[(k + 1) % j0.loop.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ln = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const sc = (m[0] - j0.x) * L.entrance.nS[0] + (m[1] - j0.s) * L.entrance.nS[1] + ((m[0] - j0.x) * L.entrance.f[0] + (m[1] - j0.s) * L.entrance.f[1]) * .5;if (ln > 1.4 && (!best || sc > best.sc)) best = {a, b, m, ln, sc, k};});
      if (!best) return null;const t = L.norm(best.b[0] - best.a[0], best.b[1] - best.a[1]), area = L.signedArea(j0.loop), inward = area > 0 ? [-t[1], t[0]] : [t[1], -t[0]];
      return {j0, x: best.m[0] + inward[0] * .35, s: best.m[1] + inward[1] * .35, t, inward, y: j0.y};
    })();
    function stairFoot(sp) {
      if (!archSpot) return;const A = archSpot, i = sp.idx, yaw = yawOf(A.inward);
      // A concrete block with the round mouth of the old sewer cut in its face: stone voussoirs, black inside, an iron grate.
      box(MAT.old, A.x, A.y + .8, A.s, 1.5, 1.6, .7, yaw, i, {one: false});
      const face = [A.x + A.inward[0] * .351, A.y, A.s + A.inward[1] * .351], R = .5, cy = A.y + .75;
      patch(MAT.black, 16, 1, (u, v) => {const a = u * Math.PI * 2, r = R * v;return {p: [face[0] + A.t[0] * Math.cos(a) * r, cy + Math.sin(a) * r * 1.15, face[2] + A.t[1] * Math.cos(a) * r], uv: [0, 0]};}, [A.inward[0], 0, A.inward[1]], i);
      for (let k = 0; k < 14; k++) {const a = k / 14 * Math.PI * 2, r = R + .09;box(MAT.stone, face[0] + A.t[0] * Math.cos(a) * r + A.inward[0] * .02, cy + Math.sin(a) * r * 1.15, face[2] + A.t[1] * Math.cos(a) * r + A.inward[1] * .02, .16, .2, .08, yaw, i, {one: true, roll: -a});}
      for (let k = -3; k <= 3; k++) cyl(MAT.steel, [face[0] + A.t[0] * k * .12 + A.inward[0] * .05, cy - .5, face[2] + A.t[1] * k * .12 + A.inward[1] * .05], [face[0] + A.t[0] * k * .12 + A.inward[0] * .05, cy + .5, face[2] + A.t[1] * k * .12 + A.inward[1] * .05], .012, 6, i, {one: true});
      box(MAT.tube, face[0] - A.inward[0] * .4 + A.t[0] * .15, cy - .45, face[2] - A.inward[1] * .4 + A.t[1] * .15, .03, .02, .03, 0, i, {one: true, phase: 0});// something glinting in there
    }
    function buildLadder(sp) {
      const i = sp.idx, a = sp.arms[0].dir, w = left(a), back = sp.rho - .12, x = sp.x - a[0] * back, s = sp.s - a[1] * back;
      for (const o of [-.22, .22]) cyl(MAT.galv, [x + w[0] * o, sp.y, s + w[1] * o], [x + w[0] * o, sp.top - .32, s + w[1] * o], .022, 6, i, {one: true});
      for (let yy = sp.y + .3; yy < sp.top - .4; yy += .3) cyl(MAT.galv, [x - w[0] * .22, yy, s - w[1] * .22], [x + w[0] * .22, yy, s + w[1] * .22], .015, 6, i, {one: true});
      const h = hatches.find(q => q.space === i);if (h) {const p = [sp.x + a[0] * (sp.rho - .02), sp.y + 1.9, sp.s + a[1] * (sp.rho - .02)];quad(plate(h.name.toUpperCase(), '#f2f2ee', '#1a1a1a', 640, 96), p, [w[0], 0, w[1]], [0, 1, 0], .8, .12, [-a[0], 0, -a[1]], i);}
    }
    // ---------- Rooms ----------
    function buildRoom(sp, kind) {
      const i = sp.idx, R = sp.roomDef, a = sp.arms[0].dir, l = left(a), y = sp.y, Pr = (dv, du, yy) => [sp.x - a[0] * du + l[0] * dv, yy, sp.s - a[1] * du + l[1] * dv], yawA = yawOf(a), [wR, dR] = R.size;
      const signP = Pr(0, .03, y + Math.min(sp.h - .25, 2.55));quad(plate(R.name.toUpperCase(), '#2e3b44', '#f2f2ee', 640, 110), signP, [-l[0], 0, -l[1]], [0, 1, 0], 1.2, .2, [-a[0], 0, -a[1]], i);
      for (const q of roomProps.filter(q => q.space === i)) drawProp(q, sp);
    }
    function drawProp(q, sp) {
      const i = sp.idx, yaw = q.yaw || 0;
      if (q.kind === 'pipe') cyl(q.mat || MAT.pipeBlack, q.a, q.b, q.r, 16, i);
      else if (q.kind === 'box') box(q.mat, q.x, q.y + q.h / 2, q.s, q.w, q.h, q.d, yaw, i, {one: false});
      else if (q.kind === 'pump') {addGeo(MAT.blue, new T.CylinderGeometry(.35, .35, .8, 16), M4(q.x, q.y + .55, q.s), i);addGeo(MAT.green, new T.CylinderGeometry(.25, .25, .6, 12), M4(q.x, q.y + 1.25, q.s), i);box(MAT.steel, q.x, q.y + .08, q.s, .9, .16, .9, yaw, i);}
      else if (q.kind === 'transformer') {box(MAT.grey, q.x, q.y + 1.0, q.s, 1.3, 2.0, 1.0, yaw, i, {one: false});for (let k = -4; k <= 4; k++) box(MAT.steel, q.x + Math.cos(yaw) * k * .14, q.y + 1.0, q.s - Math.sin(yaw) * k * .14, .03, 1.6, 1.15, yaw, i);box(MAT.yellow, q.x, q.y + 1.7, q.s, 1.32, .12, 1.02, yaw, i);}
      else if (q.kind === 'table') {box(MAT.wood, q.x, q.y + .74, q.s, 1.2, .05, .7, yaw, i);for (const [u, v] of [[-.55, -.3], [.55, -.3], [-.55, .3], [.55, .3]]) box(MAT.steel, q.x + Math.cos(yaw) * u + Math.sin(yaw) * v, q.y + .36, q.s - Math.sin(yaw) * u + Math.cos(yaw) * v, .04, .72, .04, yaw, i);}
      else if (q.kind === 'chair') {box(MAT.blue, q.x, q.y + .45, q.s, .42, .05, .42, yaw, i);box(MAT.blue, q.x - Math.sin(yaw) * .2, q.y + .7, q.s - Math.cos(yaw) * .2, .42, .45, .04, yaw, i);for (const [u, v] of [[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]]) box(MAT.steel, q.x + Math.cos(yaw) * u + Math.sin(yaw) * v, q.y + .22, q.s - Math.sin(yaw) * u + Math.cos(yaw) * v, .03, .44, .03, yaw, i);}
      else if (q.kind === 'radio') {box(MAT.black, q.x, q.y + .1, q.s, .34, .2, .12, yaw, i);box(MAT.grey, q.x + Math.sin(yaw) * .061, q.y + .1, q.s + Math.cos(yaw) * .061, .14, .14, .005, yaw, i);cyl(MAT.galv, [q.x + .1, q.y + .2, q.s], [q.x + .16, q.y + .55, q.s], .005, 6, i, {one: true});}
      else if (q.kind === 'valve') {
        const n = q.n, p = [q.x, q.y, q.s];cyl(MAT.pipeBlack, [q.x - n[0] * .35, q.y, q.s - n[1] * .35], p, .07, 10, i, {one: true});
        addGeo(MAT.red, new T.TorusGeometry(.17, .02, 6, 16), M4(q.x + n[0] * .02, q.y, q.s + n[1] * .02, yawOf(n)), i, {one: true});for (let k = 0; k < 3; k++) {const t = k / 3 * Math.PI;box(MAT.red, q.x + n[0] * .02, q.y, q.s + n[1] * .02, .34, .02, .02, yawOf(n), i, {one: true, roll: t});}
      } else if (q.kind === 'shelf') {for (const yy of [.05, .6, 1.2, 1.8]) box(MAT.steel, q.x, q.y + yy, q.s, 1.8, .03, .5, yaw, i);for (const [u, yy] of [[-.5, .08], [.3, .08], [-.2, .63], [.5, 1.23]]) box(MAT.wood, q.x + Math.cos(yaw) * u, q.y + yy + .17, q.s - Math.sin(yaw) * u, .45, .34, .4, yaw + .1, i);}
    }
    // Props (positions now: their obstacles join the walk collision at the start; geometry when their chunk is built).
    const roomProps = [], wideProps = [], valves = [], extraObs = [];let radioSpot = null;
    const blockObs = (x, s, hw, hd, yaw, y0, y1) => {const c = Math.cos(yaw), sn = Math.sin(yaw);extraObs.push({pts: [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [x + u * c + v * sn, s - u * sn + v * c]), minY: y0, maxY: y1});};
    for (const R of rooms) {
      const sp = spaces[R.space], a = sp.arms[0].dir, l = left(a), y = sp.y, [wR, dR] = R.size, yawA = yawOf(a);
      const at = (dv, du) => [sp.x - a[0] * du + l[0] * dv, sp.s - a[1] * du + l[1] * dv];
      const add = (q, obs) => {roomProps.push({space: sp.idx, y, ...q});if (obs) blockObs(q.x, q.s, obs[0], obs[1], q.yaw || 0, y - .5, y + (obs[2] || 2));};
      const wallValve = (dv, du, hgt) => {const p = at(dv, du), n = dv > 0 ? [-l[0], -l[1]] : [l[0], l[1]];const q = {kind: 'valve', x: p[0] - n[0] * 0, s: p[1] - n[1] * 0, y: y + hgt, n, space: sp.idx, room: R.id};roomProps.push(q);valves.push(q);};
      if (R.kind === 'heating') {
        for (const dv of [-wR / 2 + 1.1, wR / 2 - 1.1]) {const p0 = at(dv, 1.5), p1 = at(dv, dR - .3);roomProps.push({kind: 'pipe', space: sp.idx, a: [p0[0], y + 1.0, p0[1]], b: [p1[0], y + 1.0, p1[1]], r: .5});const m = at(dv, (1.5 + dR) / 2);blockObs(m[0], m[1], .6, (dR - 1.8) / 2, yawA, y - .5, y + 1.6);}
        const p0 = at(-wR / 2 + 1.1, dR - 1.2), p1 = at(wR / 2 - 1.1, dR - 1.2);roomProps.push({kind: 'pipe', space: sp.idx, a: [p0[0], y + 3.6, p0[1]], b: [p1[0], y + 3.6, p1[1]], r: .35});
        wallValve(-wR / 2 + .02, dR * .45, 1.3);wallValve(wR / 2 - .02, dR * .7, 1.3);
      } else if (R.kind === 'pump') {
        for (const dv of [-1.2, 1.2]) {const p = at(dv, dR * .55);add({kind: 'pump', x: p[0], s: p[1], yaw: yawA}, [.5, .5, 1.6]);}
        wallValve(wR / 2 - .02, dR * .3, 1.2);
      } else if (R.kind === 'valve') {
        wallValve(-wR / 2 + .02, dR * .4, 1.25);wallValve(wR / 2 - .02, dR * .55, 1.25);wallValve(-wR / 2 + .02, dR * .75, 1.25);
        const p0 = at(-wR / 2 + .3, .5), p1 = at(-wR / 2 + .3, dR - .3);roomProps.push({kind: 'pipe', space: sp.idx, a: [p0[0], y + 2.3, p0[1]], b: [p1[0], y + 2.3, p1[1]], r: .14});
      } else if (R.kind === 'transformer') {
        for (const dv of [-1.4, 1.4]) {const p = at(dv, dR * .6);add({kind: 'transformer', x: p[0], s: p[1], yaw: yawA}, [.75, .65, 2.1]);}
      } else if (R.kind === 'break') {
        const t = at(0, dR * .62);add({kind: 'table', x: t[0], s: t[1], yaw: yawA + Math.PI / 2}, [.65, .4, .8]);
        {const p = at(-.5, dR * .62 - .65);add({kind: 'chair', x: p[0], s: p[1], yaw: yawA + Math.PI});const p2 = at(.5, dR * .62 + .65);add({kind: 'chair', x: p2[0], s: p2[1], yaw: yawA});}
        const r = at(.25, dR * .62);roomProps.push({kind: 'radio', space: sp.idx, x: r[0], s: r[1], y: y + .77, yaw: yawA + Math.PI});radioSpot = {x: r[0], s: r[1], y: y + .9, space: sp.idx};
        const k = at(wR / 2 - .35, dR - .5);add({kind: 'box', x: k[0], s: k[1], w: .4, h: .9, d: .4, mat: MAT.grey, yaw: yawA}, [.25, .25, 1]);
      } else if (R.kind === 'store') {
        for (const du of [1.6, 3.6]) {const p = at(-wR / 2 + .3, du);add({kind: 'shelf', x: p[0], s: p[1], yaw: yawA + Math.PI / 2}, [.95, .3, 2]);}
      }
    }
    // The wide room: big sacks along the end wall.
    {
      const wp = L.pieces.filter(p => p.style === 'wide');
      for (const sp of wp) {const u = .85, l = left(sp.d);for (const o of [-2.1, -1.0]) {const p = sp.at(u, o * (rackSide.get(sp.c) || 1));wideProps.push({kind: 'bag', space: sp.idx, x: p[0], s: p[1], y: sp.y0 + (sp.y1 - sp.y0) * u, yaw: 0});blockObs(p[0], p[1], .5, .5, 0, sp.y0 - .5, sp.y0 + 1.2);}}
    }
    // Where the white pipe comes down beside the walkway in an elbow: now and then, and the one in the owner's photo, a few
    // metres south-west of the stair (it comes from the south-west along the ceiling and turns down toward the camera).
    const elbows = new Map();
    {
      const r = rngOf(5150);
      for (const sp of L.pieces) if (sp.style === 'utility' && !sp.stair && sp.len > 3 && r() < .1) elbows.set(sp.idx, {u: .3, e: -1});
      const j0 = spaces.find(o => o.node && o.node.name === 'Storgata, at the 7-Eleven'), f = L.entrance.f;
      if (j0) {const k = L.spaceAt(j0.x + f[0] * 13, j0.s + f[1] * 13), sp = spaces[k];if (sp && sp.kind === 'piece' && sp.style === 'utility' && !sp.stair) {const a = sp.at(0, 0), u = ((j0.x + f[0] * 13 - a[0]) * sp.d[0] + (j0.s + f[1] * 13 - a[1]) * sp.d[1]) / sp.len;elbows.set(k, {u: Math.max(.2, Math.min(.8, u)), e: sp.d[0] * f[0] + sp.d[1] * f[1] > 0 ? -1 : 1});}}
      for (const [k, el] of elbows) {const sp = spaces[k], sd = -(rackSide.get(sp.c) || 1), p = sp.at(el.u, sd * (sp.w - .72)), y = sp.y0 + (sp.y1 - sp.y0) * el.u;blockObs(p[0], p[1], .15, .15, 0, y - .6, y + 2.1);}
    }
    // Valves on the tunnel walls too, now and then (on the pipe side of the photo's tunnel).
    {
      const r = rngOf(4242);
      for (const sp of L.pieces) if (sp.style === 'utility' && !sp.stair && sp.len > 4 && r() < .045) {const sd = -(rackSide.get(sp.c) || 1), l = left(sp.d), p = sp.at(.5, sd * (sp.w - .62));const q = {kind: 'valve', x: p[0], s: p[1], y: sp.y0 + (sp.y1 - sp.y0) * .5 + 1.0, n: [-l[0] * sd, -l[1] * sd], space: sp.idx};roomProps.push(q);valves.push(q);}
    }
    // Rubber ducks: twelve, in dead ends, the rooms, the old sewer and the wide room (seeded: the same for everyone).
    const ducks = [];
    {
      const r = rngOf(777), cands = spaces.filter(o => (o.kind === 'piece' && (o.edges[1].wall || o.edges[3].wall || o.style === 'brick' || o.style === 'wide')) || o.roomDef || o.hub === 'ladder');
      const pick = [];const pool = cands.slice();while (pick.length < DUCKS && pool.length) {const k = Math.floor(r() * pool.length);const o = pool.splice(k, 1)[0];if (pick.every(q => Math.hypot(q.cx - o.cx, q.cs - o.cs) > 60)) pick.push(o);}
      pick.forEach((o, k) => {
        let x, s, y;
        if (o.kind === 'piece') {const u = o.edges[1].wall ? .85 : o.edges[3].wall ? .15 : .5, side = o.style === 'utility' ? .3 : o.w - .35, q = o.at(u, side);x = q[0];s = q[1];y = o.y0 + (o.y1 - o.y0) * u;}
        else if (o.roomDef) {const a = o.arms[0].dir, l = left(a), [wR, dR] = o.roomDef.size;x = o.x - a[0] * (dR - .5) + l[0] * (wR / 2 - .5);s = o.s - a[1] * (dR - .5) + l[1] * (wR / 2 - .5);y = o.y;}
        else {x = o.x + .4;s = o.s;y = o.y;}
        ducks.push({id: 'd' + k, x, s, y, space: o.idx, mesh: null});
      });
    }
    // Lamps by the space they hang in.
    const lampsOf = new Map();for (const q of lamps) {if (!lampsOf.has(q.space)) lampsOf.set(q.space, []);lampsOf.get(q.space).push(q);}

    // ---------- Building a chunk ----------
    function buildChunk(ch) {
      B = new Map();
      for (const i of ch.spaces) {const o = spaces[i];if (o.kind === 'piece') buildPiece(o);else buildHub(o);}
      const g = new T.Group();g.name = 'Tunnels ' + ch.key;
      for (const [mat, b] of B) {
        if (!b.idx.length) continue;const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));geo.setAttribute('normal', new T.Float32BufferAttribute(b.nrm, 3));geo.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        geo.setAttribute('bake', new T.Float32BufferAttribute(b.bake, 3));geo.setAttribute('bakeDir', new T.Float32BufferAttribute(b.dir, 3));geo.setAttribute('bakeX', new T.Float32BufferAttribute(b.x, 2));
        geo.setIndex(b.idx.length > 65535 ? new T.Uint32BufferAttribute(b.idx, 1) : new T.Uint16BufferAttribute(b.idx, 1));geo.computeBoundingSphere();
        const m = new T.Mesh(geo, mat);m.castShadow = m.receiveShadow = false;m.matrixAutoUpdate = false;m.updateMatrix();g.add(m);
      }
      B = null;ch.group = g;ch.built = true;g.visible = false;group.add(g);
    }
    function dropChunk(ch) {if (!ch.group) return;group.remove(ch.group);ch.group.traverse(o => {if (o.geometry) o.geometry.dispose();});ch.group = null;ch.built = false;}
    const chunkList = [...chunks.values()];

    // ---------- On the street: the open hatch outside the 7-Eleven, the closed ones ----------
    const surface = new T.Group();surface.name = 'Tunnel hatches';group.add(surface);
    const sGalv = lib.metal ? lib.metal(0xa3a9ac, .45) : new T.MeshStandardMaterial({color: 0xa3a9ac, metalness: .6, roughness: .45});
    const sIron = new T.MeshStandardMaterial({color: 0x2c2b2a, roughness: .6, metalness: .5});
    const sCollar = new T.MeshStandardMaterial({color: 0x5c5a56, roughness: .9});
    function lidTexture() {
      const c = cv(256), x = c.getContext('2d');x.fillStyle = '#2f2d2b';x.fillRect(0, 0, 256, 256);x.strokeStyle = '#4a4744';x.lineWidth = 6;
      for (let r = 30; r < 128; r += 22) {x.beginPath();x.arc(128, 128, r, 0, 7);x.stroke();}for (let k = 0; k < 12; k++) {const a = k / 12 * Math.PI * 2;x.beginPath();x.moveTo(128 + Math.cos(a) * 30, 128 + Math.sin(a) * 30);x.lineTo(128 + Math.cos(a) * 124, 128 + Math.sin(a) * 124);x.stroke();}
      x.fillStyle = '#5a5652';x.font = 'bold 26px Arial';x.textAlign = 'center';x.fillText('OSLO', 128, 120);x.fillText('KOMMUNE', 128, 150);
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;return t;
    }
    const lidMat = new T.MeshStandardMaterial({map: lidTexture(), roughness: .55, metalness: .5});
    {
      const H = stair.hatch, top = H.top;
      // The collar: a steel ring a hair above the pavement, its inner face down to the shaft's roof.
      const collar = new T.Mesh(new T.RingGeometry(H.r, H.collar, 32).rotateX(-Math.PI / 2), sCollar);collar.position.set(H.x, top + .028, H.s);surface.add(collar);
      const rim = new T.Mesh(new T.CylinderGeometry(H.collar, H.collar, .06, 32, 1, true), sCollar);rim.position.set(H.x, top, H.s);surface.add(rim);
      const steel = new T.Mesh(new T.RingGeometry(H.r, H.r + .09, 32).rotateX(-Math.PI / 2), sIron);steel.position.set(H.x, top + .033, H.s);surface.add(steel);
      // The lid, open: stood up against its hinge on the side away from the stair.
      const lid = new T.Mesh(new T.CylinderGeometry(H.r - .02, H.r - .02, .04, 24), [sIron, lidMat, sIron]);
      const away = L.norm(-stair.enterDir[0], -stair.enterDir[1]), hinge = [H.x + away[0] * (H.r + .05), H.s + away[1] * (H.r + .05)];
      lid.position.set(hinge[0] + away[0] * .03, top + H.r - .02, hinge[1] + away[1] * .03);lid.rotateOnAxis(new T.Vector3(-away[1], 0, away[0]).normalize(), Math.PI / 2 * .92);surface.add(lid);
      // The railing round the hatch (a gap where the stair starts) and the small warning sign on it.
      const ang0 = Math.atan2(-stair.enterDir[1], -stair.enterDir[0]), R = H.rail, n = 12, span = Math.PI * 2 - .9;
      const railPts = [];for (let k = 0; k <= n; k++) {const a = ang0 + .45 + k / n * span;railPts.push([H.x + Math.cos(a) * R, H.s + Math.sin(a) * R]);}
      for (let k = 0; k <= n; k++) {const p = railPts[k];const post = new T.Mesh(new T.CylinderGeometry(.022, .022, 1.1, 8), sGalv);post.position.set(p[0], top + .55, p[1]);surface.add(post);}
      for (const yy of [1.08, .55]) for (let k = 0; k < n; k++) {const a = railPts[k], b = railPts[k + 1], m = new T.Mesh(new T.CylinderGeometry(.02, .02, Math.hypot(b[0] - a[0], b[1] - a[1]), 8), sGalv);m.position.set((a[0] + b[0]) / 2, top + yy, (a[1] + b[1]) / 2);m.quaternion.setFromUnitVectors(UP, new T.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize());surface.add(m);}
      {
        const c = cv(256, 256), x = c.getContext('2d');x.fillStyle = '#f2f2ee';x.fillRect(0, 0, 256, 256);x.fillStyle = '#f3c400';x.strokeStyle = '#111';x.lineWidth = 12;x.lineJoin = 'round';x.beginPath();x.moveTo(128, 20);x.lineTo(238, 200);x.lineTo(18, 200);x.closePath();x.fill();x.stroke();
        x.fillStyle = '#111';x.font = 'bold 120px Arial';x.textAlign = 'center';x.fillText('!', 128, 182);x.font = 'bold 28px Arial';x.fillText('ÅPEN KUM', 128, 240);
        const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;const sign = new T.Mesh(new T.PlaneGeometry(.32, .32), new T.MeshStandardMaterial({map: t, roughness: .6, side: T.DoubleSide}));
        const k = Math.floor(n / 2), a = railPts[k], b = railPts[k + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = L.norm(m[0] - H.x, m[1] - H.s);
        sign.position.set(m[0] + out[0] * .03, top + .82, m[1] + out[1] * .03);sign.rotation.y = Math.atan2(out[0], out[1]);surface.add(sign);
      }
    }
    for (const h of hatches) {
      // A closed hatch in the pavement: an iron lid in a collar, 2 cm proud of the ground.
      const sp = spaces[h.space], top = sp.top;
      const ring = new T.Mesh(new T.CylinderGeometry(.78, .8, .05, 24), sCollar);ring.position.set(h.x, top + .005, h.s);surface.add(ring);
      const lid = new T.Mesh(new T.CylinderGeometry(.6, .6, .03, 24), [sIron, lidMat, sIron]);lid.position.set(h.x, top + .03, h.s);surface.add(lid);
    }
    lib.mergeStatic(surface);
    // Daylight in the hatch when the world above is not drawn (deep down).
    const skyDisc = new T.Mesh(new T.CircleGeometry(stair.hatch.r, 24).rotateX(Math.PI / 2), new T.MeshBasicMaterial({color: 0xdfe8ee, fog: false}));skyDisc.position.set(stair.hatch.x, stair.top + .2, stair.hatch.s);skyDisc.visible = false;group.add(skyDisc);

    // ---------- Ducks ----------
    const duckMat = new T.MeshStandardMaterial({color: 0xffd21f, emissive: 0x5a4300, roughness: .45}), beakMat = new T.MeshStandardMaterial({color: 0xff7a1a, emissive: 0x401800, roughness: .5}), eyeMat = new T.MeshBasicMaterial({color: 0x111111});
    function duckMesh() {
      const g = new T.Group(), body = new T.Mesh(new T.SphereGeometry(.09, 14, 10), duckMat);body.scale.set(1.25, .85, 1);body.position.y = .075;g.add(body);
      const head = new T.Mesh(new T.SphereGeometry(.055, 12, 10), duckMat);head.position.set(.07, .17, 0);g.add(head);
      const beak = new T.Mesh(new T.ConeGeometry(.025, .06, 8).rotateZ(-Math.PI / 2), beakMat);beak.position.set(.13, .165, 0);g.add(beak);
      for (const z of [-.028, .028]) {const e = new T.Mesh(new T.SphereGeometry(.009, 6, 6), eyeMat);e.position.set(.11, .19, z);g.add(e);}
      const tail = new T.Mesh(new T.ConeGeometry(.03, .06, 8).rotateZ(Math.PI / 2.6), duckMat);tail.position.set(-.11, .12, 0);g.add(tail);
      return g;
    }
    // ---------- Steam, the rat ----------
    const puffTex = (() => {const c = cv(64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);g.addColorStop(0, 'rgba(255,255,255,.8)');g.addColorStop(1, 'rgba(255,255,255,0)');x.fillStyle = g;x.fillRect(0, 0, 64, 64);return new T.CanvasTexture(c);})();
    const steamN = 48, steamGeo = new T.BufferGeometry(), steamPos = new Float32Array(steamN * 3);steamGeo.setAttribute('position', new T.BufferAttribute(steamPos, 3));
    const steam = new T.Points(steamGeo, new T.PointsMaterial({map: puffTex, size: .55, transparent: true, depthWrite: false, opacity: .55, color: 0xe9eef2, fog: false}));steam.frustumCulled = false;steam.visible = false;group.add(steam);
    const steamParts = Array.from({length: steamN}, () => ({t: 99, x: 0, y: 0, s: 0, vx: 0, vy: 0, vs: 0}));let steamOn = null;
    const ratMat = new T.MeshStandardMaterial({color: 0x4a4440, roughness: .9, emissive: 0x0d0b0a});
    const rat = new T.Group();{const b = new T.Mesh(new T.SphereGeometry(.06, 10, 8), ratMat);b.scale.set(1, .8, 2);b.position.y = .05;rat.add(b);const hd = new T.Mesh(new T.ConeGeometry(.04, .1, 8).rotateX(Math.PI / 2), ratMat);hd.position.set(0, .06, .15);rat.add(hd);const tl = new T.Mesh(new T.CylinderGeometry(.006, .003, .2, 5).rotateX(Math.PI / 2.3), ratMat);tl.position.set(0, .04, -.2);rat.add(tl);}
    rat.visible = false;group.add(rat);let ratRun = null, ratT = 8;

    // ---------- Collision ----------
    const toWorld = (x, s) => world.toWorld(x, s);
    const floors = L.floors(toWorld), obstacles = [...L.obstacles(toWorld), ...extraObs.map(o => ({points: o.pts.map(([x, s]) => toWorld(x, s)), minY: o.minY, maxY: o.maxY, kind: 'tunnel'}))];
    const cutsGround = (x, z) => {const l = world.toLocal(x, z);return L.cutsGround(l.x, l.s);};

    // ---------- Saved: the map, the hatches you opened, the ducks you found ----------
    let save0 = {};try {save0 = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {};} catch {}
    const explorer = UL.explorer(L, save0.map || null);const opened = new Set(save0.hatches || []), found = new Set(save0.ducks || []);
    let savedCount = explorer.count, dirtySave = false, saveT = 0, dirtyMap = true;
    const persist = () => {try {localStorage.setItem(SAVE_KEY, JSON.stringify({map: explorer.save(), hatches: [...opened], ducks: [...found]}));} catch {}savedCount = explorer.count;dirtySave = false;};
    window.addEventListener('haarklous-progress', () => {let o = {};try {o = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {};} catch {}explorer.load(o.map || null);opened.clear();(o.hatches || []).forEach(h => opened.add(h));found.clear();(o.ducks || []).forEach(d => found.add(d));savedCount = explorer.count;dirtyMap = true;});

    // ---------- Head torch ----------
    const lamp = {on: false, level: 0}, orb = {level: 0};
    function setOrb(viewPos, level) {orb.level = level || 0;U.uOrb.value.w = orb.level > .01 && viewPos ? orb.level * 14 : 0;if (viewPos) U.uOrbPos.value.copy(viewPos);}
    function toggleLamp(on = !lamp.on) {lamp.on = on;if (audio) audio.sfx('click');return lamp.on;}

    // ---------- Sounds: the hum of the ventilation, drips, the tube lamps' buzz, steam, the radio, squeaks ----------
    let snd = null, dripT = 2;
    function sounds(dt, depth, near) {
      const ctx = audio && audio.context;if (!ctx) return;
      if (!snd) {
        // The loops run for ever, so the whole group is a bed of the sound engine: off the output while it is silent (issue #323).
        const out = ctx.createGain();out.gain.value = 0;out.connect(audio.output || ctx.destination);if (audio.loop) audio.loop(out);
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);let b = 0;for (let i = 0; i < len; i++) {b = b * .97 + (Math.random() * 2 - 1) * .1;d[i] = b;}
        const hum = ctx.createBufferSource();hum.buffer = buf;hum.loop = true;const lp = ctx.createBiquadFilter();lp.type = 'lowpass';lp.frequency.value = 220;const hg = ctx.createGain();hg.gain.value = .55;hum.connect(lp).connect(hg).connect(out);hum.start();
        const buzz = ctx.createOscillator();buzz.type = 'sawtooth';buzz.frequency.value = 100;const bf = ctx.createBiquadFilter();bf.type = 'bandpass';bf.frequency.value = 1200;bf.Q.value = 2;const bg = ctx.createGain();bg.gain.value = 0;buzz.connect(bf).connect(bg).connect(out);buzz.start();
        const nb = ctx.createBuffer(1, len, ctx.sampleRate), nd = nb.getChannelData(0);for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
        const hiss = ctx.createBufferSource();hiss.buffer = nb;hiss.loop = true;const hf = ctx.createBiquadFilter();hf.type = 'highpass';hf.frequency.value = 2500;const hsg = ctx.createGain();hsg.gain.value = 0;hiss.connect(hf).connect(hsg).connect(out);hiss.start();
        const echo = ctx.createDelay(1);echo.delayTime.value = .23;const fb = ctx.createGain();fb.gain.value = .35;echo.connect(fb).connect(echo);echo.connect(out);
        snd = {ctx, out, bg, hsg, echo, nb};
      }
      const t = ctx.currentTime, set = (p, v, tau) => {if (audio.glide) audio.glide(p, v, t, tau);else p.setTargetAtTime(v, t, tau);};
      set(snd.out.gain, depth * .32, .4);set(snd.bg.gain, near.buzz * .05, .1);set(snd.hsg.gain, steamOn ? .35 : 0, .08);
      if (depth > .5 && (dripT -= dt) <= 0) {
        dripT = 2 + Math.random() * 6;const o = ctx.createOscillator(), g = ctx.createGain(), f = 1000 + Math.random() * 1500;
        o.frequency.setValueAtTime(f, t);o.frequency.exponentialRampToValueAtTime(f * .5, t + .08);g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(.08 + Math.random() * .06, t + .004);g.gain.exponentialRampToValueAtTime(.001, t + .15);
        o.connect(g);g.connect(snd.out);g.connect(snd.echo);o.start(t);o.stop(t + .2);o.onended = () => g.disconnect();// off the output when done (issue #244)
      }
    }
    function squeak(pitch = 1, loud = .25) {
      const ctx = audio && audio.context;if (!ctx || !snd) return;const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();o.type = 'triangle';
      o.frequency.setValueAtTime(1400 * pitch, t);o.frequency.exponentialRampToValueAtTime(2400 * pitch, t + .06);o.frequency.exponentialRampToValueAtTime(1100 * pitch, t + .16);g.gain.setValueAtTime(0, t);g.gain.linearRampToValueAtTime(loud, t + .01);g.gain.exponentialRampToValueAtTime(.001, t + .2);
      o.connect(g);g.connect(snd.out);g.connect(snd.echo);o.start(t);o.stop(t + .22);o.onended = () => g.disconnect();
    }
    // The break room's radio: a little tune through a tinny filter, on a loop while it is on.
    let radio = null;
    function radioToggle() {
      const ctx = audio && audio.context;if (!ctx || !snd) return false;
      if (radio) {radio.g.gain.setTargetAtTime(0, ctx.currentTime, .05);const r = radio;setTimeout(() => {try {r.stop();} catch {}}, 300);radio = null;return false;}
      const g = ctx.createGain();g.gain.value = 0;const bp = ctx.createBiquadFilter();bp.type = 'bandpass';bp.frequency.value = 1100;bp.Q.value = .8;g.connect(bp).connect(snd.out);
      const notes = [0, 4, 7, 12, 7, 4, 2, 5, 9, 14, 9, 5, 4, 7, 11, 16, 11, 7, 5, 9, 12, 17, 12, 9], base = 330, step = .19, voices = [];let t0 = ctx.currentTime + .05, timer = 0;
      const sched = () => {for (let k = 0; k < notes.length; k++) {const t = t0 + k * step, o = ctx.createOscillator(), e = ctx.createGain();o.type = k % 2 ? 'square' : 'triangle';o.frequency.value = base * Math.pow(2, notes[k] / 12);e.gain.setValueAtTime(0, t);e.gain.linearRampToValueAtTime(.08, t + .01);e.gain.exponentialRampToValueAtTime(.001, t + step * .95);o.connect(e).connect(g);o.start(t);o.stop(t + step);o.onended = () => {e.disconnect();const i = voices.indexOf(o);if (i >= 0) voices.splice(i, 1);};voices.push(o);}t0 += notes.length * step;};
      sched();sched();timer = setInterval(() => {if (t0 - ctx.currentTime < 3) sched();}, 1000);
      g.gain.setTargetAtTime(1, ctx.currentTime, .1);radio = {g, stop: () => {clearInterval(timer);voices.forEach(o => {try {o.stop();} catch {}});}};return true;
    }

    // ---------- Climbing a ladder (player.mode 'hatch') ----------
    let climb = null;
    const ladderOf = h => {const sp = spaces[h.space], a = sp.arms[0].dir, back = sp.rho - .12;return {sp, a, x: sp.x - a[0] * back + a[0] * .5, s: sp.s - a[1] * back + a[1] * .5};};
    function startClimb(player, h, dir) {
      const lad = ladderOf(h), top = lad.sp.top, bottom = lad.sp.y;
      const l = left(lad.a), street = [h.x + l[0] * 1.4, h.s + l[1] * 1.4];// beside the hatch, along the pavement
      climb = {h, dir, t: 0, lad, top, bottom, street, yaw0: player.yaw};
      player.mode = 'hatch';player.stance = 'stand';player.jumpY = player.jumpV = 0;player.air = null;
      if (dir < 0) {const w = toWorld(lad.x, lad.s);player.x = w.x;player.z = w.z;player.feet = top - 1.2;}
      if (audio) audio.sfx('click');
    }
    function ride(dt, player) {
      if (!climb) return {done: true};
      const c = climb, H = c.top - 1.2 - c.bottom, dur = Math.max(1.2, H / 1.0);c.t += dt;
      const w = toWorld(c.lad.x, c.lad.s);player.x = w.x;player.z = w.z;
      const f = Math.min(1, c.t / dur);player.feet = c.dir > 0 ? c.bottom + H * f : c.top - 1.2 - H * f;
      if (Math.floor(c.t * 3.2) !== Math.floor((c.t - dt) * 3.2) && audio) audio.footstep('metal', true, .6);
      if (f < 1) return null;
      climb = null;
      if (c.dir > 0) {
        if (!opened.has(c.h.id)) {opened.add(c.h.id);dirtySave = true;}
        const sw = toWorld(c.street[0], c.street[1]);return {done: true, place: {x: sw.x, z: sw.z, y: c.top}, text: `You push the hatch open and climb out: ${c.h.name}. □ on the hatch takes you down again.`};
      }
      const bw = toWorld(c.lad.x + c.lad.a[0] * .3, c.lad.s + c.lad.a[1] * .3);return {done: true, place: {x: bw.x, z: bw.z, y: c.bottom}, text: `Down in the tunnels under ${c.h.street}.`};
    }

    // ---------- Update ----------
    let visT = 0, flickT = 0, revealT = 0, last = {depth: 0, deep: false, camDeep: false, inside: false, dark: false, space: -1};
    const fl = [1, 1, 1, 1];
    const spaceLight = i => {const o = spaces[i];const l = lightAt(o.cx, (o.y0 + o.y1) / 2 + 1.2, o.cs, null, 0, 0, i);return l[0] + l[1] + l[2];};
    const lightCache = new Map();const litOf = i => {if (!lightCache.has(i)) lightCache.set(i, spaceLight(i));return lightCache.get(i);};
    function update(dt, {camera, player}) {
      const lp = world.toLocal(player.x, player.z), sp = L.spaceAt(lp.x, lp.s), inside = sp >= 0 && L.inside(lp.x, lp.s, player.feet), deep = sp >= 0 && L.deep(lp.x, lp.s, player.feet);
      const depth = inside ? Math.max(0, Math.min(1, (heightLocal(lp.x, lp.s) - player.feet - 1.2) / 3)) : 0;
      const dark = inside && litOf(sp) < .35;
      // Tube lamps flicker now and then (three groups); the alarm box's light blinks.
      flickT -= dt;if (flickT <= 0) {flickT = .05;const tt = performance.now() / 1000;fl[1] = Math.random() < .08 ? .1 + Math.random() * .4 : 1;fl[2] = Math.sin(tt * 1.7) > .93 ? (Math.random() < .5 ? .05 : 1) : 1;fl[3] = (tt % 1.6) < .12 ? 1.6 : .25;}
      U.uFlick.value.set(fl[0], fl[1], fl[2], fl[3]);
      if (lamp.on && !inside && player.mode !== 'hatch') lamp.on = false;
      lamp.level += ((lamp.on ? 1 : 0) - lamp.level) * Math.min(1, dt * 12);U.uLamp.value.w = lamp.level < .01 ? 0 : lamp.level * 34;
      // Chunks: built near you (one a frame), drawn when you are down here (the entrance's from the street too), dropped far off.
      const cl = world.toLocal(camera.position.x, camera.position.z), cy = camera.position.y, under = sp >= 0 && (inside || player.feet < heightLocal(lp.x, lp.s) - .5) || player.mode === 'hatch';
      visT -= dt;let built = false;
      for (const ch of chunkList) {
        const dx = Math.max(ch.min[0] - cl.x, 0, cl.x - ch.max[0]), dy = Math.max(ch.min[1] - cy, 0, cy - ch.max[1]), ds = Math.max(ch.min[2] - cl.s, 0, cl.s - ch.max[2]), d = Math.hypot(dx, dy, ds);
        if (!ch.built && !built && d < (ch.key === 'entrance' ? 90 : 60)) {buildChunk(ch);built = true;}
        if (ch.built && d > 140) dropChunk(ch);
        if (ch.group) ch.group.visible = ch.key === 'entrance' ? d < 90 : under && d < 55;
      }
      const camSp = L.spaceAt(cl.x, cl.s), camDeep = camSp >= 0 && L.deep(cl.x, cl.s, cy - 1.6);
      skyDisc.visible = camDeep;
      // Ducks: shown near, picked up when you walk over them.
      for (const dk of ducks) {
        if (found.has(dk.id)) {if (dk.mesh) dk.mesh.visible = false;continue;}
        const d = Math.hypot(dk.x - cl.x, dk.s - cl.s, dk.y - cy);
        if (d < 40 && under) {if (!dk.mesh) {dk.mesh = duckMesh();dk.mesh.position.set(dk.x, dk.y + .01, dk.s);dk.mesh.rotation.y = (dk.x * 13) % 6.28;group.add(dk.mesh);}dk.mesh.visible = true;dk.mesh.rotation.y += dt * .6;}
        else if (dk.mesh) dk.mesh.visible = false;
        if (inside && Math.hypot(dk.x - lp.x, dk.s - lp.s) < 1.1 && Math.abs(player.feet - dk.y) < 1.2) {found.add(dk.id);dirtySave = true;squeak(1.1, .35);if (onDuck) onDuck(found.size, DUCKS);}
      }
      // Steam from a valve you turned.
      if (steamOn) {
        steamOn.t -= dt;steam.visible = true;
        for (const p of steamParts) {p.t += dt;if (p.t > 1.6 && steamOn.t > 0) {p.t = Math.random() * .2;p.x = steamOn.x;p.y = steamOn.y;p.s = steamOn.s;p.vx = steamOn.n[0] * (1 + Math.random()) + (Math.random() - .5) * .6;p.vy = .4 + Math.random() * .8;p.vs = steamOn.n[1] * (1 + Math.random()) + (Math.random() - .5) * .6;}p.x += p.vx * dt;p.y += p.vy * dt;p.s += p.vs * dt;p.vx *= .97;p.vs *= .97;}
        steamParts.forEach((p, k) => {steamPos[k * 3] = p.t < 1.6 ? p.x : 0;steamPos[k * 3 + 1] = p.t < 1.6 ? p.y : -999;steamPos[k * 3 + 2] = p.t < 1.6 ? p.s : 0;});steamGeo.attributes.position.needsUpdate = true;
        if (steamOn.t < -1.6) {steamOn = null;steam.visible = false;}
      }
      // A rat now and then in the darker tunnels: it runs off ahead of you and is gone.
      if (ratRun) {
        ratRun.t += dt;const o = spaces[ratRun.space];const u = Math.min(1, ratRun.u0 + ratRun.dir * ratRun.t * 2.6 / o.len);const q = o.at(u, ratRun.o);rat.position.set(q[0], o.y0 + (o.y1 - o.y0) * u, q[1]);rat.rotation.y = yawOf([o.d[0] * ratRun.dir, o.d[1] * ratRun.dir]);
        if (ratRun.t > 2.4 || u <= 0 || u >= 1) {ratRun = null;rat.visible = false;}
      } else if (inside && (ratT -= dt) <= 0) {
        ratT = 25 + Math.random() * 40;const o = spaces[sp];
        if (o.kind === 'piece' && o.style !== 'utility' && o.len > 4) {
          const fwd = [-Math.sin(player.yaw), -Math.cos(player.yaw)], fl2 = world.toLocal(player.x + fwd[0], player.z + fwd[1]), fd = [fl2.x - lp.x, fl2.s - lp.s], dir = fd[0] * o.d[0] + fd[1] * o.d[1] > 0 ? 1 : -1;
          const m0 = o.at(0, 0), uMe = ((lp.x - m0[0]) * o.d[0] + (lp.s - m0[1]) * o.d[1]) / o.len, u0 = uMe + dir * 2.5 / o.len;
          if (u0 > .05 && u0 < .95) {ratRun = {space: sp, u0, dir, t: 0, o: (Math.random() < .5 ? -1 : 1) * (o.w - .25)};rat.visible = true;squeak(1.6, .12);}
        }
      }
      if (inside) {revealT -= dt;if (revealT <= 0) {revealT = .25;const r = !dark ? 18 : lamp.on ? 14 : orb.level > .5 ? 10 : 4;if (explorer.reveal(lp.x, lp.s, r)) {dirtyMap = true;dirtySave = true;}}}
      saveT -= dt;if (saveT <= 0 && dirtySave) {saveT = 2;persist();}
      let buzz = 0;if (inside) for (const q of lampsOf.get(sp) || []) if (q.ph === 1 || q.ph === 2) buzz = 1;
      sounds(dt, inside ? Math.max(.3, depth) : 0, {buzz});
      last = {depth, deep, camDeep, inside, dark, space: sp, under};return last;
    }
    let onDuck = null;
    // What □ does here: the torch in the dark, a valve, the radio, a ladder up, a hatch on the street.
    function prompt(player) {
      const lp = world.toLocal(player.x, player.z);
      if (last.inside) {
        for (const q of valves) if (Math.hypot(q.x - lp.x, q.s - lp.s) < 1.4 && Math.abs(q.y - player.feet - 1.2) < 1.2) return {text: '□ Turn the valve', act: () => {steamOn = {x: q.x + q.n[0] * .1, y: q.y + .25, s: q.s + q.n[1] * .1, n: q.n, t: 2.2};if (audio) audio.sfx('click');}};
        if (radioSpot && Math.hypot(radioSpot.x - lp.x, radioSpot.s - lp.s) < 1.6) return {text: radio ? '□ Switch the radio off' : '□ Switch the radio on', act: () => radioToggle()};
        for (const h of hatches) {const lad = ladderOf(h);if (lad.sp.idx === last.space && Math.hypot(lad.x - lp.x, lad.s - lp.s) < 1.3) return {text: `□ Climb the ladder up to ${h.name}`, act: () => startClimb(player, h, 1)};}
        if (last.dark && !lamp.on) return {text: '□ / L1  Switch on your head torch – it is dark here', act: () => toggleLamp(true)};
        return null;
      }
      for (const h of hatches) {
        if (Math.hypot(h.x - lp.x, h.s - lp.s) > 1.3 || Math.abs(player.feet - h.top) > 1) continue;
        if (opened.has(h.id)) return {text: '□ Open the hatch and climb down', act: () => startClimb(player, h, -1)};
        return {text: 'A locked service hatch – it opens from below', act: () => {if (audio) audio.sfx('locked');}};
      }
      return null;
    }
    // ---------- Where are you: the street above and which way you face ----------
    const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    function heading(player) {const lp = world.toLocal(player.x, player.z), f = world.toLocal(player.x - Math.sin(player.yaw), player.z - Math.cos(player.yaw)), b = Math.atan2(f.x - lp.x, -(f.s - lp.s));return COMPASS[((Math.round(b / (Math.PI / 4)) % 8) + 8) % 8];}
    function placeName(player) {
      const lp = world.toLocal(player.x, player.z), i = L.spaceAt(lp.x, lp.s);if (i < 0 || !(L.inside(lp.x, lp.s, player.feet) || player.mode === 'hatch')) return null;
      const o = spaces[i], st = L.streetAt(lp.x, lp.s), face = `facing ${heading(player)}`;
      if (o.roomDef) return `${o.roomDef.name} (under ${o.roomDef.street}) · ${face}`;
      if (o.hub === 'shaft') return `The shaft at the 7-Eleven, Storgata · ${face}`;
      if (o.hub === 'ladder') {const h = hatches.find(q => q.space === i);return `Ladder up to ${h ? h.name : 'the street'} · ${face}`;}
      if (o.kind === 'piece' && o.style === 'wide') return `The wide room under Storgata · ${face}`;
      return `${o.style === 'brick' ? 'The old sewer under' : 'Under'} ${st || 'the city'} · ${face}`;
    }

    // ---------- The map underground: only what you have seen ----------
    let paths = null;
    const COL = {utility: '#9aa5ab', dark: '#68727a', brick: '#a36f58', wide: '#7f8b93', stub: '#8a959c', shaftlink: '#9aa5ab', hub: '#a8b2b8', room: '#c9b27c', shaft: '#e0e0dc'};
    function buildPaths() {
      const fills = new Map(), walls = new Path2D();
      for (let i = 0; i < spaces.length; i++) {
        if (!explorer.seen[i]) continue;const o = spaces[i], key = o.roomDef ? 'room' : o.hub === 'shaft' || o.hub === 'ladder' ? 'shaft' : o.kind === 'hub' ? 'hub' : o.style;
        if (!fills.has(key)) fills.set(key, new Path2D());const p = fills.get(key);o.loop.forEach((q, k) => k ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]));p.closePath();
        o.loop.forEach((a, k) => {if (!o.edges[k].wall) return;const b = o.loop[(k + 1) % o.loop.length];walls.moveTo(a[0], a[1]);walls.lineTo(b[0], b[1]);});
      }
      paths = {fills, walls};dirtyMap = false;
    }
    const exitSeen = e => e.id === 'storgata' || opened.has(e.id) || explorer.seen[e.space];
    const mapLayer = {
      draw(ctx, {P, k, w, h, dpr = 1, rotation = 0, player}) {
        if (dirtyMap || !paths) buildPaths();
        ctx.fillStyle = '#0b0d0f';ctx.fillRect(0, 0, w, h);
        const o = P(0, 0), ex = P(1, 0), es = P(0, 1);
        ctx.save();ctx.transform(ex[0] - o[0], ex[1] - o[1], es[0] - o[0], es[1] - o[1], o[0], o[1]);
        for (const [key, p] of paths.fills) {ctx.fillStyle = COL[key] || '#8a959c';ctx.fill(p);}
        ctx.strokeStyle = '#1a1e21';ctx.lineWidth = Math.max(.2, 1.6 * dpr / k);ctx.lineCap = 'round';ctx.stroke(paths.walls);
        ctx.restore();
        const label = (x, s, text, color = '#eef2f4', size = 12, up = 0) => {const [u, v] = P(x, s);ctx.font = `bold ${size * dpr}px system-ui, sans-serif`;ctx.textAlign = 'center';ctx.textBaseline = 'alphabetic';ctx.lineWidth = 3 * dpr;ctx.strokeStyle = '#0b0d0f';ctx.strokeText(text, u, v - up * dpr);ctx.fillStyle = color;ctx.fillText(text, u, v - up * dpr);};
        const big = w > 300;
        if (big && k > .5 * dpr) for (const R of rooms) if (explorer.seen[R.space]) label(R.cx, R.cs, R.name, '#f4e3b5', 11);
        // The street names over the tunnels you know (one label per street, on its longest known piece).
        if (big && k > 1.2 * dpr) {const best = new Map();for (const p of L.pieces) if (explorer.seen[p.space] && p.name && p.style !== 'stub') {const b = best.get(p.name);if (!b || p.len > b.len) best.set(p.name, p);}for (const [name, p] of best) label(p.cx, p.cs, name, '#c9d3d8', 10, -4);}
        for (const e of L.exits) {
          if (!exitSeen(e)) continue;const [u, v] = P(e.x, e.s);ctx.fillStyle = '#1c8a3c';ctx.beginPath();ctx.arc(u, v, 9 * dpr, 0, 7);ctx.fill();ctx.strokeStyle = '#fff';ctx.lineWidth = 2 * dpr;ctx.stroke();
          ctx.fillStyle = '#fff';ctx.font = `bold ${11 * dpr}px system-ui`;ctx.textAlign = 'center';ctx.textBaseline = 'middle';ctx.fillText('↑', u, v + .5);ctx.textBaseline = 'alphabetic';if (big) label(e.x, e.s, e.name, '#bff0cc', 11, 13);
        }
        for (const dk of ducks) if (found.has(dk.id)) {const [u, v] = P(dk.x, dk.s);ctx.fillStyle = '#ffd21f';ctx.beginPath();ctx.arc(u, v, 3 * dpr, 0, 7);ctx.fill();}
        const arrow = (x, z, a, color, size, name) => {const l = world.toLocal(x, z), [u, v] = P(l.x, l.s), r = size * dpr;ctx.save();ctx.translate(u, v);ctx.rotate(a + rotation);ctx.fillStyle = color;ctx.beginPath();ctx.moveTo(0, -r * 1.4);ctx.lineTo(r, r);ctx.lineTo(0, r * .45);ctx.lineTo(-r, r);ctx.closePath();ctx.fill();ctx.strokeStyle = '#fff';ctx.lineWidth = 2;ctx.stroke();ctx.restore();if (name) label(l.x, l.s, name, '#fff', 11, 16);};
        // Other players: only those down here too.
        for (const p of (player && player.others) || []) {const l = world.toLocal(p.x, p.z);if (p.y !== undefined && L.inside(l.x, l.s, p.y)) arrow(p.x, p.z, p.headingLocal, p.color, 7, p.name);}
        if (player) arrow(player.x, player.z, player.headingLocal, '#4fa3ff', 8);
        if (big) {
          ctx.fillStyle = '#eef2f4';ctx.font = `bold ${15 * dpr}px Georgia, serif`;ctx.textAlign = 'left';ctx.fillText('Under Oslo – the service tunnels', 20 * dpr, 30 * dpr);
          ctx.font = `${12 * dpr}px system-ui`;ctx.fillText(`The map shows the tunnels you have seen · ${Math.min(100, Math.round(explorer.count / spaces.length * 100))} % explored · rubber ducks ${found.size} / ${DUCKS} · green ↑ = a way out`, 20 * dpr, 48 * dpr);
          ctx.fillStyle = '#a9b4ba';ctx.fillText('Left stick / drag: pan · right stick / wheel: zoom · ○ / M: close', 20 * dpr, 66 * dpr);
          const bar = 50 * k;ctx.fillRect(20 * dpr, h - 30 * dpr, bar, 4 * dpr);ctx.fillText('50 m', 20 * dpr, h - 38 * dpr);
          // North is up.
          const nx = w - 40 * dpr, ny = 46 * dpr;ctx.fillStyle = '#0b0d0f';ctx.beginPath();ctx.arc(nx, ny, 18 * dpr, 0, 7);ctx.fill();ctx.strokeStyle = '#eef2f4';ctx.lineWidth = 2 * dpr;ctx.stroke();
          ctx.fillStyle = '#eef2f4';ctx.beginPath();ctx.moveTo(nx, ny - 14 * dpr);ctx.lineTo(nx + 6 * dpr, ny);ctx.lineTo(nx - 6 * dpr, ny);ctx.closePath();ctx.fill();ctx.font = `bold ${11 * dpr}px system-ui`;ctx.textAlign = 'center';ctx.fillText('N', nx, ny + 12 * dpr);
        }
      }
    };
    const poi = () => [{x: stair.hatch.x, s: stair.hatch.s, color: '#4a5560', label: 'Tunnel hatch (Storgata)', glyph: '⊙'}, ...hatches.filter(h => opened.has(h.id)).map(h => ({x: h.x, s: h.s, color: '#4a5560', label: `Tunnel hatch (${h.name})`, glyph: '⊙'}))];
    return {group, layout: L, floors, obstacles, cutsGround, poi, update, prompt, ride, toggleLamp, lamp, setOrb, mapLayer, placeName, explorer, chunks: chunkList, ducks, valves, found, opened, DUCKS,
      set onDuck(f) {onDuck = f;}, get state() {return last;}, get climbing() {return !!climb;},
      // For tests and screenshots: a spot in the tunnels (world coordinates) and the chunks built so far.
      spot: (x, s) => {const w = toWorld(x, s), i = L.spaceAt(x, s);return {x: w.x, z: w.z, y: i >= 0 ? L.floorAt(i, x, s) : heightLocal(x, s)};}, buildAll: () => chunkList.forEach(ch => {if (!ch.built) buildChunk(ch);})};
  }
  return {prepare, create};
});

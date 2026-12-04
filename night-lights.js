/* The city's lights at night (issue #190): lit windows and street lamps as thousands of small glowing points out to the horizon,
 * so the city seen from far away or from above glitters, plus the street lamps' glow up close and the vehicles' head and tail
 * lights. No three.js lights: everything is a few Points draws with one small shader; the lamp pools on the ground and the
 * headlights' beam are drawn by the world's materials (GameLight.patch, uniforms U.uWlLamps / U.uWlHead).
 *
 * Pure parts (Node-tested, tests/light.test.cjs):
 *   NightLights.windowLights(buildings, {maxShare, seed}) -> {pos [x, y, s, …], col [r, g, b, …], info [size m, rank 0..1, kind, …]}
 *     buildings [{ring [[x, s], …], base, top, look?}] (local metres): one light per lit window bay (3.2 m × one storey) on each
 *     wall, 0.7 m outside it; `rank` is a stable random number (the window is lit while rank < the share of the hour); a few
 *     cool, a few coloured (kind 4: fewer are drawn far away); red aviation lights blink on roofs over 40 m (kind 1).
 *   NightLights.roadLamps(roads, {avoid}) -> [{x, s, h (height above the street), k: 'street' | 'main' | 'path', q (the street's own
 *     random number 0..1: far away whole streets are dropped, not single lamps, issue #237)}]; a road with `dark` gets none and
 *     a track with `lit` gets path lamps (the new map regions, issue #245: forest paths are dark, the lit ski tracks lit)
 *     car streets: a lamp hung over the middle every 28 m (as Oslo's wire-hung lamps), main roads brighter; footways, paths and
 *     cycleways: a lamp beside them every 38 m; none within 12 m of a mapped lamp in `avoid` ([x, s, …]).
 *   NightLights.lampPoints(lamps, yAt) -> {pos, col, info, farInfo}   NightLights.LAMP_COLOURS
 *     farInfo: the same with kind 3 + 0.45 × q (the far field's street lamps; size 2.2 main road, 1.8 street, 1.6 path)
 *   NightLights.officeLights(buildings) -> {pos, col, info}: the big offices and towers lit cool-white, seen from far (issue #228);
 *     towers of 50 m or more (Oslo Plaza, Postgirobygget, the Barcode row) lit more densely, with a ring of light round the top (issue #237)
 *   NightLights.landmarkLights(landmarks, yAt) -> {pos, col, info}: the district landmarks' own lights (issue #237): the Opera's
 *     glass foyer (warm white, its ring's walls up to 11 m) and MUNCH's leaning slab (cool white, every 4 m storey); others none
 * Browser part: NightLights.create({T, world, renderer}) -> {
 *   update(camera, {night, share, fogNear, fogFar, nearFar, time, vehicles, own}) once a frame,
 *   lampsNear(x, z, n) -> the n nearest lamps [{x, y, z, w}] (world) for the lamp pools,
 *   addField({pos, col, info, far = true, frame = 'local' | 'world', name}) -> Points: the hook for more far light fields;
 *   removeField(points) takes one away again (its geometry and material are disposed)
 *     (Grefsenkollen's houses, a ferry …): pos in the world's local frame (x, y, s) unless frame: 'world'; col rgb 0..~3; info
 *     [size in metres, rank (0 = always lit when it is dark), kind (0 steady, 1 blinking red, 2 twinkling, 3 a street lamp: in the
 *     far field only beyond the near pass, 4 a building's window: thinned out with distance, 5 a far town's light: thinned more
 *     gently)] per point.
 *   stats() -> point counts }
 * Data-driven: every district patch's buildings and roads (and any patch added later) get windows and lamps with no extra data.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NightLights = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  const hash3 = (a, b, c) => hash(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791));
  const signedArea = ring => ring.reduce((s, p, i) => {const q = ring[(i + 1) % ring.length];return s + p[0] * q[1] - q[0] * p[1];}, 0) / 2;
  // Warm room light (most), cooler LED / TV light, now and then a coloured one.
  const WARM = [[1.0, .62, .30], [1.0, .70, .38], [1.0, .55, .25], [.98, .76, .48]], COOL = [[.85, .88, 1.0], [.70, .78, 1.0]], COLOURED = [[1.0, .25, .45], [.35, 1.0, .55], [.4, .6, 1.0], [1.0, .45, .1]];
  // (white-warm LED as in the owner's photo from Grefsenkollen, a few old sodium lamps, issue #237)
  const LAMP_COLOURS = {street: [1.0, .87, .70], main: [1.0, .90, .78], sodium: [1.0, .58, .24], path: [1.0, .90, .78], pole: [1.0, .86, .68]};

  function windowLights(buildings, {maxShare = .36, seed = 190} = {}) {
    const pos = [], col = [], info = [];
    buildings.forEach((b, bi) => {
      const ring = b.ring;if (!ring || ring.length < 3 || !(b.top > b.base)) return;
      const h = b.top - b.base, storeys = Math.max(1, Math.min(60, Math.round(h / 3))), sh = h / storeys, cw = signedArea(ring) > 0;
      // (the building's own number rides in the size's 3rd and 4th decimals: far away whole buildings drop out, not single windows,
      // so the far city is lit blocks with dark roofs between, issue #237)
      const bsz = 1.5 + .0098 * hash(bi * 7919 + seed * 3);
      const office = b.look === 'glass' || b.look === 'newBlock' || b.look === 'concrete60', shed = b.look === 'shed' || b.look === 'industrial';
      const share = maxShare * (shed ? .25 : office ? 1.15 : b.look === 'house' ? .8 : 1);// (a villa has fewer, smaller windows than a block's bays; seen from Grefsenkollen they still read as lit)
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e], c = ring[(e + 1) % ring.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);if (len < 2.5) continue;
        const nx = (cw ? 1 : -1) * (c[1] - a[1]) / len, ns = (cw ? -1 : 1) * (c[0] - a[0]) / len, bays = Math.max(1, Math.round(len / 3.2));
        for (let k = 0; k < bays; k++) for (let f = 0; f < storeys; f++) {
          const r = hash3(bi * 131 + seed, e * 977 + k, f), rank = r / share;if (rank >= 1) continue;
          const t = (k + .5) / bays, u = hash3(bi + 7, e * 31 + k, f * 17 + seed);
          pos.push(a[0] + (c[0] - a[0]) * t + nx * .7, b.base + (f + .55) * sh, a[1] + (c[1] - a[1]) * t + ns * .7);
          const tone = u < .03 ? COLOURED[Math.floor(u / .03 * 4) % 4] : u < (office ? .45 : .2) ? COOL[Math.floor(u * 97) % 2] : WARM[Math.floor(u * 101) % 4], k2 = .8 + .5 * hash(Math.floor(u * 1e6));
          col.push(tone[0] * k2, tone[1] * k2, tone[2] * k2);info.push(bsz, rank, 4);
        }
      }
      if (h > 40) {const p = ring[Math.floor(hash(bi + 3) * ring.length)];pos.push(p[0], b.top + 1.5, p[1]);col.push(2.6, .15, .1);info.push(3, 0, 1);}
    });
    return {pos, col, info};
  }
  // The offices and towers seen from far away (issue #228: the Barcode row, Oslo Plaza, Postgirobygget and the other big lit blocks
  // of the centre stand out white-blue in the owner's photo from Grefsenkollen): buildings 24 m or more high with 600 m² or more
  // of plan (or 40 m or more), one cool-white point every 12 m of wall on every other storey, about a third of them lit, not thinned
  // with distance (kind 0). Towers of 50 m or more (issue #237: Oslo Plaza, Postgirobygget, the Barcode row are what you pick out
  // from the hill) are lit a little more densely (a point every 10 m, about 45 % lit, more of them cool) with a ring of bright cool
  // light round the top every 4 m. -> {pos, col, info}
  function officeLights(buildings, {seed = 228} = {}) {
    const pos = [], col = [], info = [];
    buildings.forEach((b, bi) => {
      const ring = b.ring;if (!ring || ring.length < 3 || !(b.top > b.base)) return;
      const h = b.top - b.base;if (h < 24 || (Math.abs(signedArea(ring)) < 600 && h < 40)) return;
      const cw = signedArea(ring) > 0, tower = h >= 50, du = tower ? 10 : 12, keep = tower ? .45 : .32;
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e], c = ring[(e + 1) % ring.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const nx = (cw ? 1 : -1) * (c[1] - a[1]) / len, ns = (cw ? -1 : 1) * (c[0] - a[0]) / len;
        if (tower && len > 1) for (let u = 1; u < len; u += 4) {const t = u / len;pos.push(a[0] + (c[0] - a[0]) * t + nx, b.top - .8, a[1] + (c[1] - a[1]) * t + ns);col.push(1.9, 2.3, 3.0);info.push(1.8, 0, 0);}
        if (len < 6) continue;
        for (let u = 4; u < len - 2; u += du) for (let f = 1; f * 3.3 < h - 2; f += 2) {
          const r = hash3(bi * 37 + seed, e * 131 + Math.round(u), f);if (r > keep) continue;
          const t = u / len, k = .5 + .35 * hash3(bi, e, f * 7 + seed), cool = r < (tower ? .25 : .14);
          pos.push(a[0] + (c[0] - a[0]) * t + nx * .8, b.base + f * 3.3, a[1] + (c[1] - a[1]) * t + ns * .8);
          col.push((cool ? 1.6 : 2.3) * k, (cool ? 2.0 : 2.35) * k, (cool ? 2.8 : 2.4) * k);info.push(1.4, r * 1.8, 0);
        }
      }
    });
    return {pos, col, info};
  }
  // The district landmarks' own lights (issue #237), seen from the hill with the towers: the Opera's glass foyer under the white
  // roof (warm white, three rows up to 11 m on every wall, a point every 3 m) and MUNCH's slab (cool white on every 4 m storey, a
  // point every 3.5 m, its top floors leaning toward the fjord as game-landmarks.js builds them). landmarks: the district data's
  // [{kind, ring (flat), c, axis, L, W, top, …}]; yAt(x, s) the ground. -> {pos, col, info} (kind 0, not thinned)
  function landmarkLights(landmarks, yAt) {
    const pos = [], col = [], info = [];
    const wall = (ring, rows, step, share, rgb, seed, lean = null) => {
      const cw = signedArea(ring) > 0;
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e], c = ring[(e + 1) % ring.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);if (len < 1) continue;
        const nx = (cw ? 1 : -1) * (c[1] - a[1]) / len, ns = (cw ? -1 : 1) * (c[0] - a[0]) / len;
        for (let u = step / 2; u < len; u += step) rows.forEach((y, f) => {
          const r = hash3(seed, e * 131 + Math.round(u * 3), f);if (r > share) return;
          const t = u / len, k = .75 + .35 * hash3(seed + 1, e * 7 + f, Math.round(u));let x = a[0] + (c[0] - a[0]) * t + nx * .8, s = a[1] + (c[1] - a[1]) * t + ns * .8;
          if (lean) [x, s] = lean([x, s], y);
          pos.push(x, y, s);col.push(rgb[0] * k, rgb[1] * k, rgb[2] * k);info.push(1.5, r / share * .5, 0);
        });
      }
    };
    const pairs = f => {const o = [];for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]);return o;};
    for (const l of landmarks || []) {
      if (!l || !l.ring || !l.c) continue;
      const yb = yAt(l.c[0], l.c[1]);
      if (l.kind === 'opera') wall(pairs(l.ring), [yb + 2.5, yb + 6.5, yb + 10.5], 3, .7, [2.4, 2.2, 1.85], 811);
      else if (l.kind === 'munch' && l.axis) {
        const u = l.axis, n = [-u[1], u[0]], c = l.c, hl = l.L * .44, hw = Math.min(l.W / 2, 16), top = yb + l.top, kink = yb + l.top * .72;
        const slab = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [c[0] + u[0] * p * hl + n[0] * q * hw, c[1] + u[1] * p * hl + n[1] * q * hw]);
        const lean = (p, y) => {const t = Math.max(0, (y - kink) / (top - kink));return [p[0] - u[0] * 11 * t * t, p[1] - u[1] * 11 * t * t];};
        const rows = [];for (let y = yb + 8; y < top - 1.5; y += 4) rows.push(y);
        wall(slab, rows, 3.5, .55, [1.9, 2.2, 2.7], 545, lean);wall(pairs(l.ring), [yb + 2.2], 3, .8, [2.3, 2.15, 1.9], 546);
      }
    }
    return {pos, col, info};
  }

  const CAR = new Set(['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'trunk_link', 'unclassified', 'living_street', 'primary_link', 'secondary_link', 'tertiary_link', 'motorway', 'motorway_link']);
  const MAIN = new Set(['primary', 'trunk', 'trunk_link', 'motorway', 'motorway_link', 'primary_link', 'secondary']);
  const PATHS = new Set(['footway', 'path', 'cycleway', 'pedestrian']);
  function roadLamps(roads, {avoid = []} = {}) {
    const out = [], grid = new Map(), G = 25, key = (x, s) => `${Math.floor(x / G)},${Math.floor(s / G)}`;
    for (let i = 0; i + 1 < avoid.length; i += 2) {const k = key(avoid[i], avoid[i + 1]);if (!grid.has(k)) grid.set(k, []);grid.get(k).push([avoid[i], avoid[i + 1]]);}
    const near = (x, s, r) => {for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of grid.get(`${Math.floor(x / G) + a},${Math.floor(s / G) + b}`) || []) if (Math.hypot(p[0] - x, p[1] - s) < r) return true;return false;};
    roads.forEach((r, ri) => {
      if (r.dark) return;// (a path with no lamps: the forest, a ski track; a lit track has them: r.lit, issue #245)
      const car = CAR.has(r.k), path = PATHS.has(r.k) || (!car && !!r.lit);if (!car && !path) return;
      const every = car ? 28 : 38, side = path ? (r.w || 2) / 2 + .9 : 0;
      let along = hash(ri * 7 + 1) * every;const q = hash(ri * 7 + 3);// where along the road the first lamp stands; the street's number
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], as = r.p[i + 1], bx = r.p[i + 2], bs = r.p[i + 3], L = Math.hypot(bx - ax, bs - as);if (L < 1e-3) continue;
        while (along < L) {
          const t = along / L, x = ax + (bx - ax) * t + (bs - as) / L * side, s = as + (bs - as) * t - (bx - ax) / L * side;
          if (!near(x, s, car ? 12 : 8)) out.push({x, s, h: car ? 6.8 : 4.4, k: car ? (MAIN.has(r.k) ? 'main' : 'street') : 'path', q});
          along += every;
        }
        along -= L;
      }
    });
    return out;
  }
  function lampPoints(lamps, yAt) {
    const pos = [], col = [], info = [], farInfo = [];
    lamps.forEach((l, i) => {
      const c = l.k === 'street' && hash(i * 3 + 11) < .1 ? LAMP_COLOURS.sodium : LAMP_COLOURS[l.k] || LAMP_COLOURS.pole, k = l.k === 'main' ? 2.6 : 2.0;
      pos.push(l.x, yAt(l.x, l.s) + l.h, l.s);col.push(c[0] * k, c[1] * k, c[2] * k);info.push(l.k === 'main' ? 2.2 : 1.8, 0, 0);
      // (a mapped lamp has no street: lamps in the same 90 m square go together)
      const q = l.q !== undefined ? l.q : hash3(Math.floor(l.x / 90), Math.floor(l.s / 90), 237);farInfo.push(l.k === 'main' ? 2.2 : l.k === 'path' ? 1.6 : 1.8, 0, 3 + .45 * q);
    });
    return {pos, col, info, farInfo};
  }

  // ======================================================================================================================
  // Browser
  // ======================================================================================================================
  const VERT = `
    uniform float uOn;uniform float uShare;uniform float uFar;uniform float uMode;uniform float uPx;uniform float uTime;uniform float uFogD;uniform float uMin;
    attribute vec3 aInfo;attribute vec3 aCol;varying vec3 vC;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);float dist = max(-mv.z, .1);gl_Position = projectionMatrix * mv;
      // A building's windows (kind 4) thin out with distance: a city kilometres away is a carpet of single dots, not a white blur.
      // The far towns' lights (kind 5, issue #189) thin out more gently: the land kilometres away is not one white band.
      // (issue #228: and fewer again beyond 2 km, so the city centre seen from Grefsenkollen is single points with dark between)
      // (issue #237: a window's building drops out as a whole: its number is in the size's decimals, see windowLights)
      float kind = aInfo.z, thin = kind > 4.5 ? min(1.0, pow(1200.0 / dist, 1.8)) : kind > 3.5 ? 1.0 - .5 * smoothstep(500.0, 1500.0, dist) : 1.0;
      float on = uOn * step(aInfo.y, uShare * thin);
      if (kind > 3.5 && kind < 4.5) on *= step(fract(aInfo.x * 100.0 + .001), min(1.0, pow(750.0 / dist, 1.5)) * (1.0 - .85 * smoothstep(1500.0, 5000.0, dist)));
      // A street's far lamps thin out too (kind 3 + 0.45 × the street's number): whole streets drop out, not single lamps, so the
      // street pattern stays (issue #237): (1 km / distance)^1.6 of the side streets, (2.5 km / distance)^1.2 of the main roads
      // (bigger lamps), (0.7 km / distance)^1.6 of the park paths (smaller: the parks stay dark far away).
      if (abs(kind - 3.0) < .5) on *= step(clamp((kind - 3.0) / .45, 0.0, 1.0), aInfo.x < 1.7 ? pow(700.0 / dist, 1.6) : aInfo.x < 2.0 ? pow(1000.0 / dist, 1.6) : pow(2500.0 / dist, 1.2));
      // Near field: gone at the near pass's end. Far field: street lamps (kind 3) only beyond it (the near field shows them there);
      // windows need no fade, the near pass's own buildings cover their points.
      float fade = uMode < .5 ? 1.0 - smoothstep(uFar * .86, uFar * .99, dist) : abs(kind - 3.0) < .5 ? smoothstep(uFar * .86, uFar * .99, dist) : 1.0;
      if (abs(kind - 1.0) < .5) on *= .15 + .85 * step(.72, fract(uTime * .55 + aInfo.y * 7.3 + position.x * .013));
      if (abs(kind - 2.0) < .5) on *= .75 + .25 * sin(uTime * 3.1 + position.x * .7 + position.z * 1.3);
      float px = aInfo.x * uPx / dist, size = max(min(px, 16.0), uMin * (1.0 - .3 * smoothstep(1500.0, 6000.0, dist)));// (smaller still far away)
      float k = on * fade * exp(-dist * dist * uFogD * uFogD * .45) * min(1.0, .45 + .55 * px / uMin);
      if (kind > 3.5) k *= 1.0 - .45 * smoothstep(900.0, 5000.0, dist);
      if (kind > 4.5) k *= .65;
      // A side street's lamps grow fainter far away, the main roads' (bigger lamps) stay bright: Ring 3 and the big roads read as
      // ribbons of light across the city (issue #228).
      if (abs(kind - 3.0) < .5 && aInfo.x < 2.0) k *= 1.0 - .45 * smoothstep(1500.0, 6000.0, dist);
      // The city kilometres off is a fine dust, dimmer than the streets below you (the owner's photo): all but the red aviation
      // lights fade by half from 1.5 km to 6 km, and the far street lamps by 40 % more from 0.5 km to 2 km (issue #237: the main
      // roads were white bands, the lamps white blobs; in the photo they are small points, the roads faint rows).
      if (abs(kind - 1.0) > .5) k *= 1.0 - .5 * smoothstep(1500.0, 6000.0, dist);
      if (abs(kind - 3.0) < .5) k *= 1.0 - .4 * smoothstep(500.0, 2000.0, dist);
      if (dist > 1500.0) k *= .82 + .18 * sin(uTime * 2.3 + position.x * 1.7 + position.z * .9);// the air shimmers far away
      vC = aCol * k;gl_PointSize = k > .002 ? min(size * 3.0, 110.0) : 0.0;
    }`;
  const FRAG = `
    varying vec3 vC;
    void main(){
      vec2 q = gl_PointCoord * 2.0 - 1.0;float r2 = dot(q, q);if (r2 > 1.0) discard;
      gl_FragColor = vec4(vC * (exp(-r2 * 14.0) + exp(-r2 * 3.5) * .16), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  function create({T, world, renderer}) {
    const fields = [], shared = {uOn: {value: 0}, uShare: {value: 1}, uPx: {value: 500}, uTime: {value: 0}};
    function points(pos, col, info, far, name, parent, shareGeo = null) {
      const g = shareGeo || new T.BufferGeometry();
      if (!shareGeo) {g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));g.setAttribute('aCol', new T.Float32BufferAttribute(col, 3));g.setAttribute('aInfo', new T.Float32BufferAttribute(info, 3));}
      const mat = new T.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
        uniforms: {...shared, uFar: {value: 450}, uMode: {value: far ? 1 : 0}, uFogD: {value: 0}, uMin: {value: far ? 1.7 : 2.2}}});
      const p = new T.Points(g, mat);p.frustumCulled = false;p.name = name;p.renderOrder = 5;p.visible = false;p.userData.far = far;parent.add(p);fields.push(p);return p;
    }
    // Local frame (x, y, s) groups in each pass (geoNear / geoFar are the world's own local frames).
    const nearRoot = world.geoNear, farRoot = world.geoFar, flat = (out, list) => {for (const v of list) out.push(v);return out;};
    // ---------- Windows ----------
    const blds = [];
    for (const b of world.data.buildings) if (b.base !== undefined) {const o = b.r.o, ring = [];for (let i = 0; i < o.length; i += 2) ring.push([o[i], o[i + 1]]);blds.push({ring, base: b.base, top: b.top, look: b.look});}
    for (const d of world.districts) for (const b of d.buildings) if (b.base !== undefined) blds.push({ring: b.ring, base: b.base, top: b.top, look: b.look});
    const win = windowLights(blds);
    // (Storo and Nydalen have their own, game-grefsen.js)
    const offices = officeLights([...world.districts.filter(d => d.name !== 'grefsen').flatMap(d => d.buildings), ...world.data.buildings.map(b => ({ring: b.r ? (() => {const o = b.r.o, r = [];for (let i = 0; i < o.length; i += 2) r.push([o[i], o[i + 1]]);return r;})() : null, base: b.base, top: b.top}))].filter(b => b.base !== undefined));
    // ---------- Street lamps ---------- (the map's own: world.streetLamps gives each head's height; wire-hung ones hang higher, issue #226)
    const mapped = [];for (let i = 0; i + 1 < world.data.lamps.length; i += 2) mapped.push(world.data.lamps[i], world.data.lamps[i + 1]);
    const pathLamps = world.riverPath ? world.riverPath.lamps : [];for (const l of pathLamps) mapped.push(l.x, l.s);
    const roads = [...world.data.roads, ...world.districts.flatMap(d => d.roads)];
    const lamps = [...roadLamps(roads, {avoid: mapped}), ...(world.streetLamps ? world.streetLamps.map(l => ({x: l.x, s: l.s, h: l.h, k: 'pole'})) : [...Array(world.data.lamps.length >> 1)].map((_, i) => ({x: world.data.lamps[i * 2], s: world.data.lamps[i * 2 + 1], h: 5.05, k: 'pole'}))), ...pathLamps.map(l => ({x: l.x, s: l.s, h: 4.68, k: 'pole'}))];
    const lp = lampPoints(lamps, world.yLocal);
    // ---------- Beyond the map: towns on the land out to the horizon, houses up the hills, boats on the fjord ----------
    const hz = {pos: [], col: [], info: []}, H = world.horizon;
    if (H) {
      const vnoise = (x, s) => {const i = Math.floor(x), j = Math.floor(s), fx = x - i, fs = s - j, a = hash3(i, j, 5), b = hash3(i + 1, j, 5), c = hash3(i, j + 1, 5), d = hash3(i + 1, j + 1, 5), ux = fx * fx * (3 - 2 * fx), us = fs * fs * (3 - 2 * fs);return a + (b - a) * ux + (c - a) * us + (a - b - c + d) * ux * us;};
      // With the real far land (far-land.js, issue #189) the towns follow the ground: none at sea, thick on the low land round the
      // fjord, thin up the hills and in the forests; out to 14 km (sparser beyond 9 km), so the far side of the fjord glitters too.
      const L = H.land, inData = (x, s) => H.regions.some(r => x > r.x0 - 30 && x < r.x1 + 30 && s > r.s0 - 30 && s < r.s1 + 30), wet = (x, s) => L ? L.sea(x, s) : H.water.some(r => x > r.x0 && x < r.x1 && s > r.s0 && s < r.s1);
      const REACH = L ? 14000 : 9000, cells = [];
      for (let gx = -8800; gx < 8800; gx += 70) for (let gs = -8800; gs < 8800; gs += 70) cells.push([gx, gs, 70]);
      if (L) for (let gx = -14080; gx < 14080; gx += 110) for (let gs = -14080; gs < 14080; gs += 110) if (Math.max(Math.abs(gx + 55), Math.abs(gs + 55)) > 8800) cells.push([gx, gs, 110]);
      for (const [gx, gs, C] of cells) {
        const n = vnoise(gx / 1300, gs / 1300) * .65 + vnoise(gx / 380 + 9, gs / 380) * .35, dens = Math.max(0, n - (L ? .22 : .32)) * 2.2 * (C / 70);if (dens <= 0) continue;
        const cnt = Math.floor(dens * dens * 3 + hash3(gx, gs, 1));
        for (let q = 0; q < cnt; q++) {
          const x = gx + hash3(gx, gs, q * 2 + 2) * C, s = gs + hash3(gx, gs, q * 2 + 3) * C;if (inData(x, s) || wet(x, s) || Math.hypot(x, s) > REACH) continue;
          if (L && hash3(gx, gs, q + 90) > .06 + .94 * L.town(x, s)) continue;
          const u = hash3(gx, gs, q + 40), street = u < .3, tone = street ? LAMP_COLOURS[u < .1 ? 'sodium' : 'street'] : WARM[Math.floor(u * 40) % 4], k = street ? 2.2 : 1.6;
          hz.pos.push(x, H.y(x, s) + (street ? 7 : 3 + hash3(gx, gs, q + 60) * 9), s);hz.col.push(tone[0] * k, tone[1] * k, tone[2] * k);hz.info.push(street ? 2.4 : 1.8, street ? (L ? hash3(gx, gs, q + 81) * .6 : 0) : hash3(gx, gs, q + 80), L ? 5 : 0);
        }
      }
      // The hills round Oslo: houses on their lower slopes (fewer higher up), dark forest above; a red light on the highest top.
      if (H.hills) {
        const P = H.hills.attributes.position, idx = H.hills.index.array, A = new T.Vector3(), B = new T.Vector3(), Cc = new T.Vector3();let top = null;
        for (let t = 0; t < idx.length; t += 3) {
          A.fromBufferAttribute(P, idx[t]);B.fromBufferAttribute(P, idx[t + 1]);Cc.fromBufferAttribute(P, idx[t + 2]);
          for (const v of [A, B, Cc]) if (!top || v.y > top.y) top = v.clone();
          const area = new T.Vector3().subVectors(B, A).cross(new T.Vector3().subVectors(Cc, A)).length() / 2, dist = Math.hypot(A.x, A.z);if (dist > 9500) continue;
          const n = area / 9000 * (1 - Math.min(1, dist / 11000));
          for (let q = 0, m = Math.floor(n + hash(t * 13 + 1)); q < m; q++) {
            let a = hash(t * 31 + q * 7 + 2), b = hash(t * 17 + q * 5 + 3);if (a + b > 1) {a = 1 - a;b = 1 - b;}
            const x = A.x + (B.x - A.x) * a + (Cc.x - A.x) * b, y = A.y + (B.y - A.y) * a + (Cc.y - A.y) * b, z = A.z + (B.z - A.z) * a + (Cc.z - A.z) * b;
            if (hash(t * 3 + q * 11) > Math.max(.04, 1 - (y - H.ground - 30) / 220)) continue;
            const u = hash(t * 7 + q), tone = u < .25 ? LAMP_COLOURS.street : WARM[Math.floor(u * 40) % 4];
            hz.pos.push(x, y + 4, z);hz.col.push(tone[0] * 1.9, tone[1] * 1.9, tone[2] * 1.9);hz.info.push(2.5, u < .25 ? 0 : hash(t + q * 3), 0);
          }
        }
        if (top) {hz.pos.push(top.x, top.y + 110, top.z);hz.col.push(3, .18, .12);hz.info.push(14, 0, 1);hz.pos.push(top.x, top.y + 60, top.z);hz.col.push(3, .18, .12);hz.info.push(12, .5, 1);}
      }
      // A few boats and the lights along the far shore of the fjord.
      if (L) for (let q = 0, n = 0; q < 900 && n < 46; q++) {// boats on the real fjord, most in the inner part
        const a = hash(q * 7 + 1) * 6.283, r = 600 + Math.sqrt(hash(q * 7 + 2)) * 9000, x = -1500 + Math.sin(a) * r, s = 5200 + Math.cos(a) * r * 1.2;
        if (inData(x, s) || !L.sea(x, s) || !L.sea(x + 150, s) || !L.sea(x - 150, s) || !L.sea(x, s + 150) || !L.sea(x, s - 150)) continue;
        const u = hash(q * 7 + 3), c = u < .55 ? [2.2, 2.1, 1.9] : u < .78 ? [2.4, .2, .15] : [.2, 2.3, .5];hz.pos.push(x, L.seaY + 3 + hash(q * 7 + 4) * 6, s);hz.col.push(...c);hz.info.push(3, 0, 2);n++;
      }
      for (const r of H.water) for (let q = 0; q < 40; q++) {
        const x = r.x0 + hash(q * 5 + 1) * (r.x1 - r.x0), s = r.s0 + hash(q * 5 + 2) * (r.s1 - r.s0);if (inData(x, s) || Math.hypot(x, s) > 9000) continue;
        const u = hash(q * 5 + 3), c = u < .5 ? [2.2, 2.1, 1.9] : u < .75 ? [2.4, .2, .15] : [.2, 2.3, .5];hz.pos.push(x, r.y + 3, s);hz.col.push(...c);hz.info.push(3, 0, 2);
      }
    }
    // Far: windows, lamps and the land beyond (shown beyond the near pass); near: the lamps' glow (within the near pass).
    // The windows are also drawn in the near pass when you fly (the near pass's own buildings cover the far pass's points there):
    // the same geometry, shown only while the near pass reaches far (on foot the facades' own lit windows do it).
    const farLampInfo = lp.farInfo;
    const winFar = points(win.pos, win.col, win.info, true, 'Night lights (windows)', farRoot);
    if (offices.pos.length) points(offices.pos, offices.col, offices.info, true, 'Night lights (offices and towers)', farRoot);
    const marks = landmarkLights(world.districts.flatMap(d => d.landmarks || []), world.yLocal);// (the Opera, MUNCH, issue #237)
    if (marks.pos.length) points(marks.pos, marks.col, marks.info, true, 'Night lights (landmarks)', farRoot);
    points(flat(flat([], lp.pos), hz.pos), flat(flat([], lp.col), hz.col), flat(flat([], farLampInfo), hz.info), true, 'Night lights (far)', farRoot);
    points(lp.pos, lp.col.map(v => v * .9), lp.info.map((v, i) => i % 3 === 0 ? v * .55 : v), false, 'Night lights (street lamps)', nearRoot);
    const winNear = points(null, null, null, false, 'Night lights (windows, near pass)', nearRoot, winFar.geometry);winNear.userData.flyingOnly = true;
    winFar.material.uniforms.uMin.value = winNear.material.uniforms.uMin.value = 1.3;// a window is a small dot, a street lamp a bigger one
    // ---------- Vehicles' head and tail lights (world frame, refilled every frame) ----------
    const VMAX = 96, vPos = new Float32Array(VMAX * 4 * 3), vCol = new Float32Array(VMAX * 4 * 3), vInfo = new Float32Array(VMAX * 4 * 3);
    const vg = new T.BufferGeometry();vg.setAttribute('position', new T.BufferAttribute(vPos, 3).setUsage(T.DynamicDrawUsage));vg.setAttribute('aCol', new T.BufferAttribute(vCol, 3).setUsage(T.DynamicDrawUsage));vg.setAttribute('aInfo', new T.BufferAttribute(vInfo, 3));
    const vMat = new T.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, uniforms: {...shared, uFar: {value: 450}, uMode: {value: 0}, uFogD: {value: 0}, uMin: {value: 2.2}}});
    const vehiclePoints = new T.Points(vg, vMat);vehiclePoints.frustumCulled = false;vehiclePoints.name = 'Night lights (vehicles)';vehiclePoints.renderOrder = 5;vehiclePoints.visible = false;
    // ---------- Lamps for the pools on the ground (world frame, 40 m grid) ----------
    const lampGrid = new Map(), LG = 40;
    lamps.forEach(l => {const w = world.toWorld(l.x, l.s), y = world.yLocal(l.x, l.s) + l.h, k = `${Math.floor(w.x / LG)},${Math.floor(w.z / LG)}`;if (!lampGrid.has(k)) lampGrid.set(k, []);lampGrid.get(k).push({x: w.x, y, z: w.z, w: l.k === 'main' ? 3.4 : l.k === 'path' ? 2.2 : 2.8});});
    function lampsNear(x, z, n = 16, reach = 2) {
      const found = [], i0 = Math.floor(x / LG), j0 = Math.floor(z / LG);
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (const l of lampGrid.get(`${i0 + a},${j0 + b}`) || []) found.push([(l.x - x) ** 2 + (l.z - z) ** 2, l]);
      found.sort((p, q) => p[0] - q[0]);return found.slice(0, n).map(p => p[1]);
    }
    function addField({pos, col, info, far = true, frame = 'local', name = 'Night lights (extra)'}) {
      const parent = frame === 'world' ? (far ? world.far : world.near) : far ? farRoot : nearRoot;
      return points(Array.from(pos), Array.from(col), Array.from(info), far, name, parent);
    }
    // A field that comes and goes (issue #262: the Christmas lights, built only near you): gone from the list, its data freed.
    function removeField(p) {const i = fields.indexOf(p);if (i < 0) return;fields.splice(i, 1);p.removeFromParent();p.geometry.dispose();p.material.dispose();}
    const fwd = new T.Vector3(), up = new T.Vector3(), right = new T.Vector3(), q = new T.Quaternion();
    function vehicleLights(list, own) {
      let n = 0;
      const put = (x, y, z, r, g, b, size) => {if (n >= VMAX * 4) return;vPos[n * 3] = x;vPos[n * 3 + 1] = y;vPos[n * 3 + 2] = z;vCol[n * 3] = r;vCol[n * 3 + 1] = g;vCol[n * 3 + 2] = b;vInfo[n * 3] = size;vInfo[n * 3 + 1] = 0;vInfo[n * 3 + 2] = 0;n++;};
      for (const v of list) {
        if (!v || !v.group || v.aircraft) continue;
        v.group.getWorldQuaternion(q);fwd.set(0, 0, -1).applyQuaternion(q);up.set(0, 1, 0).applyQuaternion(q);right.set(1, 0, 0).applyQuaternion(q);
        const L = (v.length || 4) / 2 - .05, W = (v.width || 1.8) / 2 - .18, hgt = Math.min(1.1, (v.height || 1.4) * .45), x = v.x, y = (v.y ?? 0), z = v.z, single = v.kind === 'motorcycle' || (v.width || 2) < 1;
        const front = (sx, k) => put(x + fwd.x * L + right.x * sx + up.x * hgt, y + fwd.y * L + up.y * hgt + right.y * sx, z + fwd.z * L + right.z * sx + up.z * hgt, 2.6 * k, 2.45 * k, 2.1 * k, .38);
        const back = (sx, k) => put(x - fwd.x * L + right.x * sx + up.x * hgt, y - fwd.y * L + up.y * hgt + right.y * sx, z - fwd.z * L + right.z * sx + up.z * hgt, 2.2 * k, .12 * k, .08 * k, .3);
        if (single) {front(0, v === own ? 1.3 : 1);back(0, 1);} else {front(W, 1);front(-W, 1);back(W, 1);back(-W, 1);}
      }
      vg.setDrawRange(0, n);vg.attributes.position.needsUpdate = true;vg.attributes.aCol.needsUpdate = true;vg.attributes.aInfo.needsUpdate = true;
      return n;
    }
    let attached = false;
    function update(camera, o) {
      const on = o.night > .002;shared.uOn.value = o.night;shared.uShare.value = o.share ?? 1;shared.uTime.value = o.time || 0;
      const h = renderer.getDrawingBufferSize ? renderer.getDrawingBufferSize(new T.Vector2()).y : 720;shared.uPx.value = h / (2 * Math.tan(camera.fov * Math.PI / 360));
      for (const f of fields) {f.visible = on && !f.userData.off && !(f.userData.flyingOnly && (o.nearFar || camera.far) < 600);f.material.uniforms.uFar.value = o.nearFar || camera.far;f.material.uniforms.uFogD.value = f.userData.far ? o.fogFar || 0 : o.fogNear || 0;}
      if (!attached && o.scene) {o.scene.add(vehiclePoints);attached = true;}
      vehiclePoints.visible = on && !!(o.vehicles && o.vehicles.length);vMat.uniforms.uFar.value = 1e5;vMat.uniforms.uFogD.value = o.fogNear || 0;
      if (vehiclePoints.visible) vehicleLights(o.vehicles, o.own);
    }
    // (issue #242: only the counts are kept; the build-time lists of numbers go once the fields are made)
    const counts = {windows: win.pos.length / 3, offices: offices.pos.length / 3, lamps: lamps.length, beyond: hz.pos.length / 3};
    // (V8 keeps a function's variables that any closure uses for as long as the closures live: the lists are emptied here)
    for (const o of [win, offices, marks, lp, hz]) o.pos = o.col = o.info = o.farInfo = null;
    blds.length = mapped.length = roads.length = 0;
    const stats = () => ({...counts, fields: fields.length});
    return {update, lampsNear, addField, removeField, stats, fields, lamps};
  }

  return {windowLights, officeLights, landmarkLights, roadLamps, lampPoints, LAMP_COLOURS, create, hash};
});

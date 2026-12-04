/* Real light and snow on the ground (issues #190 and #191).
 * Pure parts (Node-tested, tests/light.test.cjs):
 *   GameLight.OSLO = {lat, lon}   Haarklous plass
 *   GameLight.osloOffset(ms) -> minutes ahead of UTC in Oslo (60 in winter, 120 in summer: the EU rule, the last Sundays of
 *     March and October at 01:00 UTC), so the game follows Oslo's clock whatever the PC's own time zone is.
 *   GameLight.osloHour(ms) -> the hour of the day in Oslo (0..24, fractional)
 *   GameLight.atOsloHour(hour, ms) -> the moment (UTC ms) of that hour on the Oslo day of `ms` (for the test override)
 *   GameLight.sun(ms, lat, lon) -> {el, az} in degrees (az from north, clockwise; NOAA's low-precision formulas, ~0.1°)
 *   GameLight.moon(ms, lat, lon) -> {el, az, fraction (lit part 0..1), waxing}
 *   GameLight.phase(el) -> 'day' | 'civil' (sun 0..-6°) | 'nautical' (-6..-12°) | 'night'
 *   GameLight.light({sunEl, moonEl, moonFraction, overcast, snow, hour}) -> how the world is lit (weights and factors, see below)
 *   GameLight.snowStep(cover, seconds, {mode, kind, intensity, temp}) -> the new snow cover 0..1
 *   GameLight.SNOW_MODES = ['off', 'auto', 'always'] (the pause menu's three choices; 'auto' is the default)
 * Browser part: GameLight.create({T, renderer}) -> {U (shared uniforms), patch(material, opts), environment(level, tint)}
 *   patch(material, {snow, ground, lamps, far}) adds to a MeshStandardMaterial (after its own onBeforeCompile, with its own cache
 *   key kept): snow on surfaces that face up (U.uWlSnow), the light pools of the nearest street lamps and your headlights at
 *   night (U.uWlLamps, U.uWlHead), and on far buildings a faint pattern of lit windows. No three.js lights are added.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameLight = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const OSLO = {lat: 59.936404, lon: 10.776657};
  const RAD = Math.PI / 180, clamp01 = v => Math.max(0, Math.min(1, v));
  const smooth = (a, b, x) => {const t = clamp01((x - a) / (b - a));return t * t * (3 - 2 * t);};
  const mix = (a, b, t) => a + (b - a) * t;

  // ---------- Oslo's clock ----------
  // The last Sunday of a month (UTC date) at 01:00 UTC.
  function lastSunday(year, month) {const d = new Date(Date.UTC(year, month + 1, 0, 1));d.setUTCDate(d.getUTCDate() - d.getUTCDay());return d.getTime();}
  function osloOffset(ms) {const y = new Date(ms).getUTCFullYear();return ms >= lastSunday(y, 2) && ms < lastSunday(y, 9) ? 120 : 60;}
  function osloHour(ms) {const t = ms + osloOffset(ms) * 60000, d = new Date(t);return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;}
  function atOsloHour(hour, ms = Date.now()) {
    const off = osloOffset(ms), local = new Date(ms + off * 60000), midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    const guess = midnight + hour * 3600000 - off * 60000;return midnight + hour * 3600000 - osloOffset(guess) * 60000;
  }

  // ---------- Sun and moon ----------
  const days = ms => ms / 86400000 + 2440587.5 - 2451545.0;// days since J2000.0
  const OBL = 23.4397 * RAD;
  function horizontal(ra, dec, d, lat, lon) {
    const lst = (280.16 + 360.9856235 * d) * RAD + lon * RAD, H = lst - ra, phi = lat * RAD;
    const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));// from south, westward
    return {el: el / RAD, az: ((az / RAD + 180) % 360 + 360) % 360};
  }
  function sunCoords(d) {
    const M = (357.5291 + 0.98560028 * d) * RAD, C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
    const L = M + C + 102.9372 * RAD + Math.PI;
    return {ra: Math.atan2(Math.sin(L) * Math.cos(OBL), Math.cos(L)), dec: Math.asin(Math.sin(OBL) * Math.sin(L)), dist: 149598000};
  }
  function moonCoords(d) {
    const L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.229350 * d) * RAD;
    const l = L + 6.289 * RAD * Math.sin(M), b = 5.128 * RAD * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
    return {ra: Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l)), dec: Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l)), dist};
  }
  // A little refraction near the horizon (the sun is seen ~0.5° higher there).
  const refract = el => el > -1.5 ? el + 1.02 / Math.tan((el + 10.3 / (el + 5.11)) * RAD) / 60 : el;
  function sun(ms, lat = OSLO.lat, lon = OSLO.lon) {const d = days(ms), c = sunCoords(d), h = horizontal(c.ra, c.dec, d, lat, lon);return {el: refract(h.el), az: h.az};}
  function moon(ms, lat = OSLO.lat, lon = OSLO.lon) {
    const d = days(ms), m = moonCoords(d), s = sunCoords(d), h = horizontal(m.ra, m.dec, d, lat, lon);
    const phi = Math.acos(Math.max(-1, Math.min(1, Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra))));
    const inc = Math.atan2(s.dist * Math.sin(phi), m.dist - s.dist * Math.cos(phi));
    const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return {el: refract(h.el), az: h.az, fraction: (1 + Math.cos(inc)) / 2, waxing: angle < 0};
  }
  const phase = el => el >= 0 ? 'day' : el >= -6 ? 'civil' : el >= -12 ? 'nautical' : 'night';

  // ---------- How the world is lit ----------
  // Weights: day (the game's day sky), twilight and night (they add up to 1). Factors multiply the game's day values:
  //   sun (sunlight; 0 below the horizon), moon (moonlight), sky (the hemisphere light), exposure (the camera), lights (street
  //   lamps, windows and headlights on, 0..1), share (how many windows are lit: fewer late at night), glow (the city's light on a
  //   cloudy night sky), stars.
  function light({sunEl = 38, moonEl = -10, moonFraction = 0, overcast = 0, snow = 0, hour = 12} = {}) {
    const day = smooth(-3, 6, sunEl), night = 1 - smooth(-15, -5, sunEl), twilight = Math.max(0, 1 - day - night);
    const sunK = smooth(-1, 10, sunEl) * (.72 + .28 * smooth(10, 40, sunEl));
    const moonK = (1 - day) * moonFraction * smooth(-2, 12, moonEl) * (1 - .85 * overcast);
    const dark = 1 - day;// 0 by day … 1 from twilight on
    const lights = 1 - smooth(-4, 4 + overcast * 4, sunEl);
    const glow = dark * overcast;
    // Windows: most lit in the evening, fewer after midnight, the early birds from half past five.
    const h = ((hour % 24) + 24) % 24, share = h < 12 ? (h < 1 ? mix(1, .75, h) : h < 2.5 ? mix(.75, .45, (h - 1) / 1.5) : h < 5.5 ? .45 : h < 7 ? mix(.45, .9, (h - 5.5) / 1.5) : .9) : 1;
    return {day, twilight, night, sun: sunK, moon: moonK, sky: day + twilight * .5 + night * (.16 + .08 * moonK + .06 * glow) + dark * snow * .04,
      exposure: 1.05 + twilight * .25 + night * .55, lights, share, glow, stars: night * (1 - overcast) * (1 - .6 * moonK), snow};
  }

  // ---------- Snow on the ground ----------
  // 'auto': it settles while it snows (faster in heavy snow; less above 0.5 °C, none above 2.5 °C) and melts slowly when it is
  // above zero (faster in rain). Unknown temperature: no melting unless it rains.
  const SNOW_MODES = ['off', 'auto', 'always'];
  function snowStep(cover, seconds, {mode = 'auto', kind = 'clear', intensity = 0, temp = null} = {}) {
    if (mode === 'off') return 0;if (mode === 'always') return 1;
    let c = clamp01(cover || 0);const t = Number.isFinite(temp) ? temp : null, warm = t === null ? 0 : t;
    const settles = t === null || t <= .5 ? 1 : clamp01((2.5 - t) / 2);
    const falling = kind === 'snow' ? 1 : kind === 'sleet' && warm < 1.5 ? .4 : 0;
    if (falling && settles > 0) c += falling * settles * (.25 + intensity) / 1200 * seconds;
    else {
      const melt = (t !== null && t > 0 ? t * .12 : 0) + (kind === 'rain' || kind === 'sleet' ? .3 + intensity : 0);
      c -= melt / 3600 * seconds;
    }
    return clamp01(c);
  }

  // ======================================================================================================================
  // Browser: shared uniforms, the material patch and a dimmable environment map
  // ======================================================================================================================
  const LAMPS = 16;
  const GLSL = `
    uniform float uWlNight;uniform float uWlSnow;uniform vec3 uWlSeason;uniform vec4 uWlLamps[${LAMPS}];uniform vec3 uWlLampCol;uniform vec4 uWlHead;uniform vec3 uWlHeadDir;uniform vec3 uWlHeadCol;
    varying vec3 vWlPos;varying vec3 vWlN;
    float wlHash(vec2 p){return fract(sin(dot(p, vec2(41.37, 289.13))) * 43758.5453);}
    float wlNoise(vec2 p){vec2 i = floor(p), f = fract(p);f = f * f * (3.0 - 2.0 * f);return mix(mix(wlHash(i), wlHash(i + vec2(1, 0)), f.x), mix(wlHash(i + vec2(0, 1)), wlHash(i + vec2(1, 1)), f.x), f.y);}
    vec3 wlLights(vec3 p, vec3 n){
      vec3 acc = vec3(0.0);
      for (int i = 0; i < ${LAMPS}; i++) {
        vec4 L = uWlLamps[i];if (L.w <= 0.0) continue;
        vec3 d = L.xyz - p;float d2 = dot(d, d);
        acc += uWlLampCol * (L.w * max(0.0, dot(n, d) * inversesqrt(d2 + 1e-3)) / (1.0 + d2 * .055) * (1.0 - smoothstep(160.0, 420.0, d2)));
      }
      if (uWlHead.w > 0.0) {
        vec3 d = p - uWlHead.xyz;float dist = length(d);vec3 dn = d / max(dist, .01);
        float cone = smoothstep(.83, .97, dot(dn, uWlHeadDir));
        acc += uWlHeadCol * (uWlHead.w * cone * 40.0 / (dist * dist + 8.0) * (1.0 - smoothstep(45.0, 75.0, dist)) * (.4 + .6 * max(0.0, dot(n, -dn))));
      }
      return acc;
    }`;
  function create({T}) {
    const U = {uWlNight: {value: 0}, uWlSnow: {value: 0}, uWlSeason: {value: new T.Vector3(0, 0, 0)}, uWlLamps: {value: Array.from({length: LAMPS}, () => new T.Vector4(0, -1e4, 0, 0))}, uWlLampCol: {value: new T.Color(1, .82, .6)},
      uWlHead: {value: new T.Vector4(0, -1e4, 0, 0)}, uWlHeadDir: {value: new T.Vector3(0, 0, -1)}, uWlHeadCol: {value: new T.Color(1, .93, .8)}};
    // material -> {fn, keyFn} of our patch. A material whose shader change is set again later (the city's terrain gets its shader
    // when the textures are ready) is patched again on top of the new one: call patch() again, it is cheap when nothing changed.
    const patched = new WeakMap();
    // opts: snow (whiten what faces up), ground (the street-aware terrain shader: less snow on the roads), lamps (lamp pools and
    // headlights), far (far buildings: a faint pattern of lit windows on their walls at night).
    function patch(mat, opts = {}) {
      if (!mat || !mat.isMeshStandardMaterial || mat.userData.noWorldLight) return mat;
      const was = patched.get(mat);if (was && mat.onBeforeCompile === was.fn) return mat;
      const o = {snow: opts.snow !== false && !mat.userData.noSnow, ground: !!(opts.ground || mat.userData.cityGround), lamps: !!opts.lamps, far: !!(opts.far || mat.userData.farWalls), farGround: !!mat.userData.farGround, distWin: !!mat.userData.distWindows};
      const prev = mat.onBeforeCompile, own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') && !(was && mat.customProgramCacheKey === was.keyFn);
      const prevKey = own ? mat.customProgramCacheKey.bind(mat) : (src => () => src)(prev.toString());
      const key = `|wl2${o.snow ? 's' : ''}${o.ground ? 'g' : ''}${o.lamps ? 'l' : ''}${o.far ? 'f' : ''}${o.farGround ? 'G' : ''}${o.distWin ? 'w' : ''}`;
      mat.onBeforeCompile = function (sh, r) {
        prev.call(this, sh, r);
        Object.assign(sh.uniforms, U);
        sh.vertexShader = 'varying vec3 vWlPos;varying vec3 vWlN;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
          {vec4 wlP = vec4(transformed, 1.0);vec3 wlN = objectNormal;
          #ifdef USE_INSTANCING
            wlP = instanceMatrix * wlP;wlN = mat3(instanceMatrix) * wlN;
          #endif
          vWlPos = (modelMatrix * wlP).xyz;vWlN = normalize(mat3(modelMatrix) * wlN);}`);
        const defs = (o.snow ? '#define WL_SNOW\n' : '') + (o.ground ? '#define WL_GROUND\n' : '') + (o.lamps ? '#define WL_LAMPS\n' : '') + (o.far ? '#define WL_FAR\n' : '') + (o.farGround ? '#define WL_FARGROUND\n' : '') + (o.distWin ? '#define WL_DISTWIN\n' : '');
        sh.fragmentShader = defs + GLSL + '\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            vec3 wlNw = normalize(vWlN);
            #ifdef DOUBLE_SIDED
              wlNw *= faceDirection;// the side you see (the hills' and roofs' triangles may face down)
            #endif
            float wlCover = 0.0;
            #ifdef WL_SNOW
            // The season on the grass and the parks (issue #262): what is green and faces up turns fresher in spring, straw-yellow in
            // autumn and dull in winter (uWlSeason = spring, autumn, winter; all 0 in summer: the colours as before). Streets and
            // pavements, the forests of the far ground and the far hills keep theirs.
            if (uWlSeason.x + uWlSeason.y + uWlSeason.z > .001) {
              vec3 sc = diffuseColor.rgb;float sl = dot(sc, vec3(.3, .59, .11));
              float green = smoothstep(.004, .05, sc.g - max(sc.r, sc.b)) * smoothstep(.35, .7, wlNw.y) * (1.0 - .8 * smoothstep(1500.0, 5000.0, distance(vWlPos.xz, cameraPosition.xz)));
              #ifdef WL_GROUND
                green *= clamp(1.0 - cRoad - cPave - cKerb, 0.0, 1.0);
              #endif
              #ifdef WL_FARGROUND
                green *= 1.0 - smoothstep(.91, .93, diffuseColor.a) * (1.0 - smoothstep(.965, .985, diffuseColor.a));
              #endif
              sc = mix(sc, sc * vec3(1.02, 1.16, .78) + vec3(.012, .03, 0.0), uWlSeason.x * green);
              sc = mix(sc, vec3(1.32, 1.06, .42) * sl, uWlSeason.y * green * .78);
              sc = mix(sc, vec3(1.12, 1.0, .74) * sl * .92, uWlSeason.z * green * .8);
              diffuseColor.rgb = sc;
            }
            if (uWlSnow > .001) {
              float nz = wlNoise(vWlPos.xz * .21) * .55 + wlNoise(vWlPos.xz * 1.7 + 3.1) * .3 + wlNoise(vWlPos.xz * 6.9) * .15;
              float cover = smoothstep(nz - .07, nz + .07, max(uWlSnow * 1.5 - .16, smoothstep(.5, .62, uWlSnow) * 1.1)) * smoothstep(.45, .82, wlNw.y);// (from 0.62 on no bare holes at all: they read as dark smudges)
              vec3 snowC = vec3(.80, .83, .88) * (.93 + .07 * wlNoise(vWlPos.xz * 13.0));
              #ifdef WL_GROUND
                cover *= 1.0 - .7 * cRoad - .3 * (cPave + cKerb);// the driven road keeps the least; the pavements a little less than grass
                snowC = mix(snowC, vec3(.45, .46, .48), cRoad * .55);// slush where the cars drive
              #endif
              #ifdef WL_FARGROUND
                // The far ground's map painting keeps what is street in its alpha (.55 road … 1 other ground): the streets stay dark
                // lines in the snow, as from a hill in winter, and the forests dark (issue #228).
                // (the share of street in a texel, also where many streets are averaged far away; .93–.97 is forest: it stays dark)
                float a = diffuseColor.a, fRoad = clamp((1.0 - a) / .45, 0.0, 1.0) * (1.0 - smoothstep(.9, .92, a)), fWood = smoothstep(.91, .93, a) * (1.0 - smoothstep(.965, .985, a));
                cover *= (1.0 - .85 * fRoad) * (1.0 - .75 * fWood);
                // kilometres off the snow lets the map show through a little (walls, yards and trees between the roofs): no pale flat land
                cover *= 1.0 - .35 * smoothstep(3000.0, 9000.0, distance(vWlPos.xz, cameraPosition.xz));
                snowC = mix(snowC, vec3(.42, .43, .45), fRoad * .5);
              #endif
              snowC *= 1.0 - .5 * uWlNight;// snow at night: grey, not paper white (the owner's night photo)
              diffuseColor.rgb = mix(diffuseColor.rgb, snowC, cover);
              roughnessFactor = mix(roughnessFactor, .72, cover);wlCover = cover;
            }
            #endif
            #ifdef WL_LAMPS
            if (uWlNight > .002) totalEmissiveRadiance += diffuseColor.rgb * wlLights(vWlPos, wlNw) * uWlNight * (1.0 - .65 * smoothstep(120.0, 350.0, distance(vWlPos.xz, cameraPosition.xz)));// (seen from far, e.g. from a hill, the lamps' pools on walls are faint: houses stay dark)
            #endif
            #if defined(WL_FAR) || defined(WL_DISTWIN)
            {
              // Rows of windows on the far buildings' walls (issue #228): 3.2 m bays, 3 m storeys, the glass a little darker by day and
              // a share of them lit at night; where a bay is smaller than a pixel the pattern fades to its average (no shimmer).
              // WL_DISTWIN (the near pass's city buildings, issue #237): the same rows by day from 200 m out, where the facade pictures
              // blur to one colour (the blocks below Grefsenkollen), seen from above; at night the facades' own lit windows do it.
              #ifdef WL_FAR
                float wlFade = 1.0;
              #else
                float wlFade = smoothstep(200.0, 320.0, distance(vWlPos, cameraPosition)) * smoothstep(40.0, 120.0, cameraPosition.y - vWlPos.y);// (seen from above only)
              #endif
              float wall = 1.0 - smoothstep(.25, .5, abs(wlNw.y));
              vec2 wt = normalize(vec2(-wlNw.z, wlNw.x) + vec2(1e-4, 0.0)), wq = vec2(dot(vWlPos.xz, wt) / 3.2, vWlPos.y / 3.0), wf = fract(wq), wc = floor(wq), dw = fwidth(wq);
              float win = mix(.33, step(.2, wf.x) * step(wf.x, .8) * step(.3, wf.y) * step(wf.y, .85), 1.0 - smoothstep(.3, .7, max(dw.x, dw.y)));
              diffuseColor.rgb *= 1.0 - .4 * win * wall * wlFade;
              #ifdef WL_FAR
              if (uWlNight > .002) {
                // (issue #237: far away fewer lit and dimmer, and whole 61 m squares dark, so the far city is not an even carpet)
                float wh = wlHash(wc * vec2(1.0, 7.13) + floor(vWlPos.xz / 61.0) * 3.71), wlD = distance(vWlPos, cameraPosition);
                float wlShare = .24 * (1.0 - .55 * smoothstep(1200.0, 5000.0, wlD)) * step(.35 * smoothstep(700.0, 2500.0, wlD), wlHash(floor(vWlPos.xz / 61.0) + vec2(5.3, 1.7)));
                totalEmissiveRadiance += mix(vec3(1.0, .66, .34), vec3(.95, .9, .8), step(.8, fract(wh * 17.0))) * step(wh, wlShare) * win * wall * uWlNight * .5 * (1.0 - .45 * smoothstep(1500.0, 6000.0, wlD));
              }
              #endif
            }
            #endif
            // At night what is far from you goes dark (only its lit windows and the lamps' light stay): walls, roofs and snow 20 m off
            // and more are lit by the sky alone. After the lamp pools above, so they keep their light.
            // (snow keeps a little more: under the town's lit clouds the snowy roofs and gardens below a hill stay grey, as in the photo)
            if (uWlNight > .002) diffuseColor.rgb *= 1.0 - (.8 - .25 * wlCover) * uWlNight * smoothstep(20.0, 200.0, distance(vWlPos.xz, cameraPosition.xz));
          }`);
      };
      mat.customProgramCacheKey = () => prevKey() + key;
      patched.set(mat, {fn: mat.onBeforeCompile, keyFn: mat.customProgramCacheKey});
      mat.needsUpdate = true;
      return mat;
    }
    // The environment map (reflections and soft fill on every material) is a day room; at night it is the same room, dimmer and
    // bluer (or warm under a lit cloud cover, or warm indoors). Same PMREM size as lib.environment(): no shader changes.
    let pm = null, envScene = null, panels = [], current = null, currentKey = '';
    function environment(renderer, level, tint) {
      const key = level.toFixed(2) + (tint ? tint.getHexString() : '');if (key === currentKey && current) return current.texture;
      if (!pm) {
        pm = new T.PMREMGenerator(renderer);envScene = new T.Scene();
        const box = new T.Mesh(new T.BoxGeometry(20, 10, 20), new T.MeshBasicMaterial({color: 0x9aa3a8, side: T.BackSide}));box.userData.base = new T.Color(0x9aa3a8);envScene.add(box);panels.push(box);
        const panel = (w, h, x, y, z, rx, ry, color, intensity) => {const c = new T.Color(color).multiplyScalar(intensity), m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({color: c.clone(), side: T.DoubleSide}));m.userData.base = c;m.position.set(x, y, z);m.rotation.set(rx, ry, 0);envScene.add(m);panels.push(m);};
        panel(18, 18, 0, 4.9, 0, Math.PI / 2, 0, 0xdfeaf4, 2.2);panel(10, 5, 0, 2, -9.9, 0, 0, 0xcfe3f5, 3.4);panel(6, 4, 9.9, 2, 3, 0, -Math.PI / 2, 0xfff1d8, 2.6);panel(18, 18, 0, -4.9, 0, -Math.PI / 2, 0, 0x8a7d6c, .9);
      }
      for (const m of panels) {m.material.color.copy(m.userData.base).multiplyScalar(level);if (tint) m.material.color.multiply(tint);}
      const old = current;current = pm.fromScene(envScene, .02);currentKey = key;
      if (old) setTimeout(() => old.dispose(), 0);
      return current.texture;
    }
    return {U, patch, environment, LAMPS};
  }

  // ---------- The director: sets the game's lights, sky, haze and exposure from the time in Oslo, the weather and the snow ----------
  // c = {T, renderer, scene, farScene, sun, sky, sunDir (the light direction the game uses, changed in place), world, lib, night
  //   (NightLights), city (CityTextures instance), theta, haze (GameWeather.haze), setNearFog(density), store (localStorage)}
  // Saved: haarklous-real-light-v1 'on' | 'off' (default off: the game as before, always day), haarklous-snow-ground-v1 'off' |
  // 'auto' | 'always' (default auto), haarklous-snow-cover-v1 {c, t} (the snow lying, so it is still there next time).
  // Test overrides: ?hour=21.5 (Oslo hour today; turns real light on for the session), ?snow=0..1 (the snow lying).
  const KEY_REAL = 'haarklous-real-light-v1', KEY_SNOW = 'haarklous-snow-ground-v1', KEY_COVER = 'haarklous-snow-cover-v1';
  function director(c) {
    const {T, sunDir, world, scene, farScene} = c, sunL = c.sun, skyL = c.sky, gl = create({T}), U = gl.U, store = c.store || {getItem: () => null, setItem() {}};
    const get = k => {try {return store.getItem(k);} catch {return null;}}, set = (k, v) => {try {store.setItem(k, v);} catch {}};
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new Map();
    const num = v => v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v;
    let real = get(KEY_REAL) === 'on', snowMode = SNOW_MODES.includes(get(KEY_SNOW)) ? get(KEY_SNOW) : 'auto';
    let hourOver = num(q.get('hour')), timeOver = null, snowOver = num(q.get('snow'));if (hourOver !== null) real = true;
    if (snowOver !== null) snowOver = clamp01(snowOver);
    const base = {sun: sunL.intensity, sky: skyL.intensity, sunColor: sunL.color.clone(), skyColor: skyL.color.clone(), groundColor: skyL.groundColor.clone(), fog: scene.fog.density, farFog: farScene.fog.density, fogColor: scene.fog.color.clone(), dir: sunDir.clone(), env: scene.environment};
    // High up the far haze is thinner (issue #228: the view from Grefsenkollen; c.airK() from the camera's height, else 1).
    const air = () => (c.airK ? c.airK() : 1);
    let cond = null;// My choice's snow (issue #262): {fixed: 1 (winter) | null, c (the snow lying in that choice)}; null = the real snow
    let weather = null, cover = 0, indoorK = 0, saveT = 0, lampT = 0, S = null, astro = null, astroT = -1, applyT = 0, envT = 0;
    {const saved = (() => {try {return JSON.parse(get(KEY_COVER) || 'null');} catch {return null;}})();if (saved && Number.isFinite(saved.c)) {cover = clamp01(saved.c);c.pendingAway = Math.min(48 * 3600, Math.max(0, (Date.now() - (saved.t || Date.now())) / 1000));}}
    const now = () => timeOver !== null ? timeOver : hourOver !== null ? atOsloHour(hourOver, Date.now()) : Date.now();
    // A direction from height and compass bearing, in the game's world (the map is turned by theta, like the fixed sun).
    const dirOf = (el, az, out = new T.Vector3()) => {const b = az * RAD, e = el * RAD, x = Math.sin(b), z = -Math.cos(b), th = c.theta;return out.set((x * Math.cos(th) + z * Math.sin(th)) * Math.cos(e), Math.sin(e), (-x * Math.sin(th) + z * Math.cos(th)) * Math.cos(e)).normalize();};
    const C = hex => new T.Color(hex), tmp = new T.Color(), tmp2 = new T.Color();
    const COL = {twiSky: C(0x9aa8d4), twiGround: C(0x56504c), nightSky: C(0x5b6c9c), nightGround: C(0x24242a), glowSky: C(0xb89c80), glowGround: C(0x4c4036), snowGround: C(0xc4c9d2),
      inSky: C(0xfff0dc), inGround: C(0x8a7a68), lowSun: C(0xffa05a), moonLight: C(0x9fb2d6), grey: C(0xa7aeb5)};
    // Sky colours in linear light (the sky shader tone-maps them like everything else).
    const LIN = {twiHor: new T.Color(.46, .38, .40), twiZen: new T.Color(.07, .12, .27), nightHor: new T.Color(.028, .033, .05), nightZen: new T.Color(.004, .007, .016),
      cityHaze: new T.Color(.034, .022, .012), twiCloud: new T.Color(.27, .25, .28), nightCloud: new T.Color(.105, .086, .068), dusk: new T.Color(1.0, .40, .12)};
    const sky3 = {hor: new T.Color(), zen: new T.Color(), cloudLit: new T.Color(), dusk: new T.Color()}, trueSun = new T.Vector3(), moonDir = new T.Vector3(), keyDir = new T.Vector3();
    const blend = (out, parts) => {out.setRGB(0, 0, 0);for (const [col, w] of parts) if (w > 0) {out.r += col.r * w;out.g += col.g * w;out.b += col.b * w;}return out;};

    function apply() {
      const w = weather, hz = c.haze(w, {near: base.fog, far: base.farFog}), ov = hz.overcast, snow = U.uWlSnow.value;
      if (!real) {
        S = null;sunDir.copy(base.dir);sunL.color.copy(base.sunColor);sunL.intensity = base.sun * (1 - .72 * Math.pow(ov, 1.3));
        skyL.color.copy(base.skyColor);skyL.groundColor.copy(base.groundColor);skyL.intensity = base.sky * (1 + .12 * ov);
        c.setNearFog(hz.near);farScene.fog.density = hz.far * air();scene.fog.color.copy(base.fogColor).lerp(COL.grey, ov);farScene.fog.color.copy(scene.fog.color);
        c.exposure = 1.05;if (scene.environment !== base.env) scene.environment = base.env;
        world.setOvercast(ov);world.setLight({night: 0, lowSun: 0, stars: 0, moonOn: 0, sunTrue: base.dir, key: base.dir, farSun: {k: 1, color: world.FAR_LIGHT.sun}, farSky: {k: 1, color: world.FAR_LIGHT.sky, ground: world.FAR_LIGHT.ground}, lights: 0});
        U.uWlNight.value = 0;if (c.city) c.city.night.night.value = 0;
        return;
      }
      const t = now();if (!astro || Math.abs(t - astroT) > 2000) {astroT = t;astro = {sun: sun(t), moon: moon(t), hour: osloHour(t)};}
      const sp = astro.sun, mp = astro.moon;
      S = light({sunEl: sp.el, moonEl: mp.el, moonFraction: mp.fraction, overcast: ov, snow, hour: astro.hour});
      const dark = 1 - S.day, nightW = dark > 0 ? S.night / dark : 0, twiW = 1 - nightW;
      dirOf(sp.el, sp.az, trueSun);dirOf(mp.el, mp.az, moonDir);
      // The light's direction: the sun (at least 3° up, for the shadows), else the moon, else a soft light from high up.
      if (S.sun > .002) dirOf(Math.max(3, sp.el), sp.az, keyDir);else if (S.moon > .03) dirOf(Math.max(10, mp.el), mp.az, keyDir);else dirOf(58, 200, keyDir);
      sunDir.copy(keyDir);
      const sunI = base.sun * S.sun * (1 - .72 * Math.pow(ov, 1.3)), moonI = .32 * S.moon, softI = .07 * S.night * (1 - Math.min(1, S.moon * 2));
      sunL.intensity = sunI + moonI + softI;
      sunL.color.copy(COL.lowSun).lerp(base.sunColor, smooth(2, 22, sp.el));if (sunI < moonI + softI) sunL.color.lerp(COL.moonLight, Math.min(1, (moonI + softI) / Math.max(1e-3, sunI + moonI + softI)));
      // The hemisphere light: day as before; twilight blue; night blue, or warm under clouds lit by the city; snow brightens the ground.
      const glow = ov;
      blend(skyL.color, [[base.skyColor, S.day], [COL.twiSky, S.twilight], [tmp.copy(COL.nightSky).lerp(COL.glowSky, glow), S.night]]);
      blend(skyL.groundColor, [[base.groundColor, S.day], [COL.twiGround, S.twilight], [tmp2.copy(COL.nightGround).lerp(COL.glowGround, glow), S.night]]);
      skyL.groundColor.lerp(COL.snowGround, snow * .4 * dark);
      const inK = indoorK * dark;// indoors at night the flats' own lamps take over: warm, nearly day-bright fill
      skyL.color.lerp(COL.inSky, inK);skyL.groundColor.lerp(COL.inGround, inK);
      // (Outdoors at night a third dimmer than the light model's sky factor: the city between its lights is dark, as in the owner's
      // photo from Grefsenkollen, issue #189.)
      skyL.intensity = base.sky * (1 + .12 * ov) * (S.sky + (Math.max(S.sky, .75) - S.sky) * inK) * (1 - .33 * S.night * (1 - inK));
      // Haze: clearer air at night; its colour is the sky's at the horizon.
      c.setNearFog(hz.near * (1 - .35 * S.night));farScene.fog.density = hz.far * (1 - .3 * S.night) * air();
      blend(sky3.hor, [[LIN.twiHor, twiW], [LIN.nightHor, nightW]]).add(tmp.copy(LIN.cityHaze).multiplyScalar(nightW * (.6 + .4 * (1 - ov))));
      blend(sky3.zen, [[LIN.twiZen, twiW], [LIN.nightZen, nightW]]);
      blend(sky3.cloudLit, [[LIN.twiCloud, twiW], [LIN.nightCloud, nightW * (1 + .35 * snow)]]);
      const duskK = smooth(-12, -1, sp.el) * (1 - smooth(3, 14, sp.el));sky3.dusk.copy(LIN.dusk).multiplyScalar(duskK * 1.1);
      const dayFog = tmp.copy(base.fogColor).lerp(COL.grey, ov), nightFog = tmp2.copy(sky3.hor).lerp(sky3.cloudLit, ov * ov * .3);// (darker than the clouds: the city between its lights is dark, issue #189)
      scene.fog.color.copy(dayFog).lerp(nightFog, dark);farScene.fog.color.copy(scene.fog.color);
      c.exposure = S.exposure + (1.15 - S.exposure) * inK;
      // Reflections (the environment map) dim with the light (kept low at night: they lit snow and walls like dusk); refreshed when the level changes by a step, at most twice a second.
      const level = Math.max(.08, S.day + (1 - S.day) * (.02 + .04 * glow + .03 * snow) + inK * .45);
      if (envT <= 0) {const qv = Math.round(Math.min(1, level) * 20) / 20;if (qv >= 1) {if (scene.environment !== base.env) scene.environment = base.env;} else {tmp.setRGB(1, 1, 1).lerp(ov > .5 ? COL.glowSky : COL.nightSky, dark * (1 - inK) * .6);scene.environment = gl.environment(c.renderer, qv, tmp);}envT = .5;}
      world.setOvercast(ov);
      world.setLight({night: dark, lowSun: S.day * (1 - smooth(2, 15, sp.el)), stars: S.stars, moonOn: mp.el > -2 ? 1 - S.day : 0, moon: moonDir, sunTrue: trueSun, key: keyDir,
        hor: sky3.hor, zen: sky3.zen, cloudLit: sky3.cloudLit, dusk: sky3.dusk, lights: S.lights,
        farSun: {k: (sunI + moonI + softI) / base.sun, color: sunL.color}, farSky: {k: S.sky * (1 + .12 * ov), color: blend(tmp, [[world.FAR_LIGHT.sky, S.day], [COL.twiSky, S.twilight], [tmp2.copy(COL.nightSky).lerp(COL.glowSky, glow), S.night]]).clone(), ground: skyL.groundColor}});
      U.uWlNight.value = S.lights;if (c.city) {c.city.night.night.value = S.lights;c.city.night.share.value = S.share;}
    }
    const fwd = new T.Vector3(), qq = new T.Quaternion();
    // Once a frame (except deep underground, where the catacomb sets its own light).
    function tick(dt, {camera, indoor = false, deep = false, vehicles = [], own = null, time = 0} = {}) {
      // The snow lying: grows and melts with the weather (or the test override); shown eased in.
      // (My choice, issue #262: its own snow, from none (or full in winter); the real snow lying is kept and saved as before)
      let shown = cover;
      if (snowOver !== null) shown = cover = snowOver;
      else if (cond) {cond.c = cond.fixed !== null ? (snowMode === 'off' ? 0 : 1) : snowStep(cond.c, dt, {mode: snowMode, ...(weather || {})});shown = cond.c;}
      else {if (c.pendingAway && weather) {cover = snowStep(cover, c.pendingAway, {mode: snowMode, ...weather});c.pendingAway = 0;}shown = cover = snowStep(cover, dt, {mode: snowMode, ...(weather || {})});}
      U.uWlSnow.value += (shown - U.uWlSnow.value) * Math.min(1, dt * (snowOver !== null ? 4 : .4));
      if ((saveT -= dt) <= 0) {saveT = 30;if (snowOver === null && !cond) set(KEY_COVER, JSON.stringify({c: +cover.toFixed(3), t: Date.now()}));}
      indoorK += ((indoor ? 1 : 0) - indoorK) * Math.min(1, dt * 2.5);envT -= dt;
      if (deep) return;
      if ((applyT -= dt) <= 0 || Math.abs((indoor ? 1 : 0) - indoorK) > .01) {applyT = .25;apply();}
      const lights = S ? S.lights : 0;
      // Lamp pools: the 16 lamps nearest the camera; your headlights light the road ahead.
      if ((lampT -= dt) <= 0) {lampT = .25;const list = lights > 0 && c.night ? c.night.lampsNear(camera.position.x, camera.position.z, gl.LAMPS) : [];for (let i = 0; i < gl.LAMPS; i++) {const l = list[i];U.uWlLamps.value[i].set(l ? l.x : 0, l ? l.y : -1e4, l ? l.z : 0, l ? l.w : 0);}}
      if (own && !own.aircraft && lights > .01) {
        own.group.getWorldQuaternion(qq);fwd.set(0, 0, -1).applyQuaternion(qq);const L = (own.length || 4) / 2;
        U.uWlHead.value.set(own.x + fwd.x * L, (own.y ?? 0) + .75, own.z + fwd.z * L, own.kind === 'motorcycle' || own.kind === 'bike' ? .8 : 1);U.uWlHeadDir.value.copy(fwd).setY(fwd.y - .07).normalize();
      } else U.uWlHead.value.w = 0;
      if (c.night) c.night.update(camera, {night: lights, share: S ? S.share : 1, fogNear: scene.fog.density, fogFar: farScene.fog.density, nearFar: camera.far, time, vehicles, own, scene});
    }
    const api = {
      gl, U, tick, apply,
      setWeather(w) {weather = w;applyT = 0;},
      // Issue #262: null = the snow lying follows the real weather (saved); {fixed: 1 | null} = My choice's own snow (winter: full).
      setCondition(o) {if (!o) {cond = null;return;}const fixed = o.fixed ?? null;if (!cond) cond = {fixed, c: 0};else if (cond.fixed !== fixed) {cond.fixed = fixed;cond.c = 0;}},
      get condition() {return cond;},
      get real() {return real;}, setReal(on) {real = !!on;set(KEY_REAL, real ? 'on' : 'off');applyT = 0;envT = 0;astro = null;},
      get snowMode() {return snowMode;}, setSnowMode(m) {if (!SNOW_MODES.includes(m)) return;snowMode = m;set(KEY_SNOW, m);},
      get snow() {return U.uWlSnow.value;}, get cover() {return cover;},
      get state() {return S;}, get exposure() {return c.exposure ?? 1.05;},
      // Test handles: an hour in Oslo today (null: the real time), an exact moment, the snow lying (null: the weather decides).
      setHour(h) {hourOver = h === null || h === undefined ? null : +h;timeOver = null;astro = null;applyT = 0;envT = 0;if (hourOver !== null) real = true;},
      setTime(ms) {timeOver = ms === null || ms === undefined ? null : +ms;astro = null;applyT = 0;envT = 0;},
      setSnow(v) {snowOver = v === null || v === undefined ? null : clamp01(+v);},
      info() {const t = now();return {real, time: new Date(t).toISOString(), osloHour: +osloHour(t).toFixed(2), sun: sun(t), moon: moon(t), phase: phase(sun(t).el), light: S, snowMode, cover, snow: U.uWlSnow.value};},
      osloClock() {const h = osloHour(now());return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;}
    };
    return api;
  }

  return {OSLO, osloOffset, osloHour, atOsloHour, sun, moon, phase, light, snowStep, SNOW_MODES, create, director, KEYS: {real: KEY_REAL, snow: KEY_SNOW, cover: KEY_COVER}};
});

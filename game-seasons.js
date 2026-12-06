/* Seasons, "Conditions" and the northern lights (issue #262, ideas 47 and 49).
 *
 * Conditions (one setting in the start screen and the pause menu, saved in haarklous-conditions-v1):
 *   'real'  Real conditions: the date, season, weather and light as in Oslo now (the real clock and MET Norway's weather).
 *   'mine'  My choice: the season (spring, summer, autumn, winter, Christmas), the weather (the real weather or a fixed one), the
 *           time of day (always day as before, the Oslo clock, or a fixed hour) and a tick box for the northern lights.
 *   Each player's own view (as Real light was): nothing is sent to the lobby. With Real conditions everyone in a lobby sees the
 *   same, because the clock, the weather server and the northern-lights night are the same for everybody.
 *
 * Pure (Node-tested, tests/seasons.test.cjs):
 *   KEY, SEASONS, WEATHERS, TIMES, defaults(), read(store, oldReal) (with the move from the old Real light setting), write(store, c)
 *   doy(month, day), seasonOf(month, day), look(month, day) -> {bare, autumn, spring, blossom, grass: [spring, autumn, winter]}
 *   christmas(month, day) -> {lights, market}, daylight(month, day, lat) -> hours of daylight
 *   DATES (My choice: the day each season shows), dateOf(season, year) -> {month, day}
 *   preset(kind, season) -> a weather state like GameWeather.parse's (My choice's fixed weather)
 *   auroraNight(ms) -> {key, on, strength}: seeded by the Oslo date of the evening, so every player gets the same nights
 *   auroraChance(month), auroraLevel({night, clouds, kind, intensity, on, strength})
 * Browser: GameSeasons.controller(o), GameSeasons.aurora(T), GameSeasons.mountUI(el, ctl) (see the end of the file).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameSeasons = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const ramp = (a, b, x) => clamp01((x - a) / (b - a));
  const KEY = 'haarklous-conditions-v1';
  const SEASONS = ['spring', 'summer', 'autumn', 'winter', 'christmas', 'may17'];// may17: the national day (issue #258: the children's parade on Karl Johan)
  const SEASON_NAMES = {spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter', christmas: 'Christmas (December)', may17: '17 May (national day)'};
  const WEATHERS = ['real', 'clear', 'partly', 'cloudy', 'rain', 'snow', 'fog'];
  const WEATHER_NAMES = {real: 'The real weather now', clear: 'Clear sky', partly: 'Partly cloudy', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow', fog: 'Fog'};
  // 'day' = always day (the fixed sun the game had before Real light), 'clock' = the Oslo clock now, or an hour.
  const TIMES = ['day', 'clock', '6', '9', '12', '16', '19', '22', '1'];
  const TIME_NAMES = {day: 'Always day (classic)', clock: 'The clock in Oslo now', 6: '06:00 morning', 9: '09:00', 12: '12:00 midday', 16: '16:00 afternoon', 19: '19:00 evening', 22: '22:00 late evening', 1: '01:00 night'};
  // The day each season shows in My choice (month, day): its daylight, its leaves and its grass.
  const DATES = {spring: [5, 14], summer: [7, 10], autumn: [10, 14], winter: [1, 22], christmas: [12, 14], may17: [5, 17]};
  const defaults = () => ({v: 1, mode: 'mine', season: 'summer', weather: 'real', time: 'day', aurora: false});
  function clean(c) {
    const d = defaults();if (!c || typeof c !== 'object') return d;
    return {v: 1, mode: c.mode === 'real' ? 'real' : 'mine', season: SEASONS.includes(c.season) ? c.season : d.season, weather: WEATHERS.includes(c.weather) ? c.weather : d.weather,
      time: TIMES.includes(String(c.time)) ? String(c.time) : d.time, aurora: !!c.aurora};
  }
  // The old setting (haarklous-real-light-v1 'on' / 'off', issue #190) becomes: on -> Real conditions; off (or nothing) -> My choice
  // with summer, the real weather and always day: exactly the game as it was.
  function read(store, oldReal = null) {
    let raw = null;try {raw = store && store.getItem(KEY);} catch {raw = null;}
    if (raw) {try {return clean(JSON.parse(raw));} catch {/* broken: start again */}}
    if (oldReal === null || oldReal === undefined) {try {oldReal = store && store.getItem('haarklous-real-light-v1');} catch {oldReal = null;}}
    const c = defaults();if (oldReal === 'on') c.mode = 'real';return c;
  }
  function write(store, c) {try {if (store) store.setItem(KEY, JSON.stringify(clean(c)));} catch {/* private mode */}}

  // ---------- The calendar ----------
  const MONTH0 = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const doy = (month, day) => MONTH0[Math.max(0, Math.min(11, (month | 0) - 1))] + (day | 0);// (no leap day)
  function seasonOf(month, day) {
    if ((month === 11 && day >= 20) || month === 12) return 'christmas';
    if (month <= 3 || month === 11) return month === 11 ? 'autumn' : 'winter';
    if (month <= 5) return month === 4 && day < 15 ? 'winter' : 'spring';
    if (month <= 8) return 'summer';
    return 'autumn';
  }
  // How the plants look on a day (Oslo): the broad-leaved trees' leaves (bare, autumn colour, fresh spring green, blossom on some)
  // and the grass (fresh, autumn straw, winter dull). Leaves turn from 20 Sep, strongest mid-October, gone by 8 Nov; buds break
  // 28 Apr; blossom early to late May; the grass is dull from early November to the middle of April. Summer: all 0 (as before).
  function look(month, day) {
    const d = doy(month, day);
    let bare = 0, autumn = 0;
    if (d >= 312 || d < 118) bare = 1;
    else if (d >= 263) {autumn = Math.min(1, (d - 263) / 25);if (d > 300) bare = (d - 300) / 12;}
    const spring = d >= 116 && d < 170 ? ramp(116, 126, d) * (1 - ramp(140, 170, d)) : 0;
    const blossom = d >= 120 && d < 156 ? ramp(120, 130, d) * (1 - ramp(146, 156, d)) : 0;
    const gWinter = d >= 300 || d < 115 ? (d >= 300 ? ramp(300, 318, d) : 1 - ramp(100, 115, d)) : 0;
    const gAutumn = d >= 250 && d < 318 ? ramp(250, 280, d) * (1 - ramp(300, 318, d)) : 0;
    const gSpring = d >= 105 && d < 165 ? ramp(105, 122, d) * (1 - ramp(140, 165, d)) : 0;
    const r = v => +v.toFixed(3);
    return {bare: r(bare), autumn: r(autumn), spring: r(spring), blossom: r(blossom), grass: [r(gSpring), r(gAutumn), r(gWinter)]};
  }
  // Christmas lights from 20 November to Twelfth Night; the market (Jul i Vinterland) from 20 November to 30 December.
  const christmas = (month, day) => ({lights: (month === 11 && day >= 20) || month === 12 || (month === 1 && day <= 6), market: (month === 11 && day >= 20) || (month === 12 && day <= 30)});
  // Hours of daylight (sunrise to sunset, the sun's top edge with refraction: -0.833°) at a latitude on a day.
  function daylight(month, day, lat = 59.936) {
    const n = doy(month, day), dec = -23.44 * Math.cos(2 * Math.PI / 365 * (n + 10)) * Math.PI / 180, phi = lat * Math.PI / 180;
    const c = (Math.sin(-.833 * Math.PI / 180) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    return c >= 1 ? 0 : c <= -1 ? 24 : 24 / Math.PI * Math.acos(c);
  }
  const dateOf = (season) => {const [month, day] = DATES[season] || DATES.summer;return {month, day};};
  // My choice's fixed weather (a state like GameWeather.parse's; `mine` marks it).
  function preset(kind, season = 'summer') {
    const temp0 = {spring: 11, summer: 21, autumn: 8, winter: -6, christmas: -4, may17: 14}[season] ?? 12;
    const W = {clear: {clouds: 0, kind: 'clear', symbol: 'clearsky'}, partly: {clouds: .45, kind: 'partly', symbol: 'partlycloudy'}, cloudy: {clouds: .95, kind: 'cloudy', symbol: 'cloudy'},
      rain: {clouds: 1, kind: 'rain', symbol: 'rain', precip: 1.6, intensity: .6}, snow: {clouds: 1, kind: 'snow', symbol: 'snow', precip: 1.2, intensity: .6}, fog: {clouds: .9, kind: 'fog', symbol: 'fog', fog: .9}}[kind];
    if (!W) return null;
    const temp = kind === 'snow' ? Math.min(temp0, -1) : kind === 'rain' ? Math.max(temp0, 3) : temp0;
    return {time: 'mine:' + kind + ':' + season, temp, wind: kind === 'clear' ? 2 : 4, windFrom: 200, gust: kind === 'clear' ? 4 : 8, clouds: W.clouds, fog: W.fog || 0, humidity: 70,
      precip: W.precip || 0, symbol: W.symbol, kind: W.kind, intensity: W.intensity || 0, thunder: false, mine: true};
  }

  // ---------- The northern lights ----------
  const hash = n => {let h = (n | 0) ^ 0x9e3779b9;h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);return ((h ^ (h >>> 16)) >>> 0) / 4294967296;};
  // The chance of a night with northern lights seen from Oslo (a clear sky still needed): more in the dark half of the year.
  const auroraChance = month => [0, .14, .14, .12, .06, .02, .01, .01, .03, .08, .12, .13, .14][Math.max(1, Math.min(12, month | 0))];
  // The night of a moment = the Oslo date of the evening it belongs to (noon to noon): every player online gets the same answer.
  function auroraNight(ms, offsetMin = null) {
    const off = offsetMin !== null ? offsetMin : osloOffset(ms), d = new Date(ms + off * 60000 - 12 * 3600000);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate(), key = y * 10000 + m * 100 + day;
    const u = hash(key * 7 + 262), on = u < auroraChance(m);
    return {key, on, strength: on ? +(.55 + .45 * hash(key * 13 + 49)).toFixed(3) : 0};
  }
  // How strongly they show: only when it is dark (night 0..1) and clear (no rain, snow or fog; little cloud).
  function auroraLevel({night = 0, clouds = 0, kind = 'clear', on = false, strength = 1} = {}) {
    if (!on || night <= 0) return 0;
    const wet = ['rain', 'sleet', 'snow', 'fog'].includes(kind) ? 0 : 1;
    return +(strength * ramp(.35, .9, night) * wet * (1 - ramp(.25, .7, clouds))).toFixed(3);
  }
  // Oslo's clock offset (the EU rule; the same as GameLight.osloOffset, kept here so the pure part stands alone).
  function lastSunday(year, month) {const d = new Date(Date.UTC(year, month + 1, 0, 1));d.setUTCDate(d.getUTCDate() - d.getUTCDay());return d.getTime();}
  function osloOffset(ms) {const y = new Date(ms).getUTCFullYear();return ms >= lastSunday(y, 2) && ms < lastSunday(y, 9) ? 120 : 60;}
  function osloDate(ms) {const d = new Date(ms + osloOffset(ms) * 60000);return {year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours() + d.getUTCMinutes() / 60};}

  const pure = {KEY, SEASONS, SEASON_NAMES, WEATHERS, WEATHER_NAMES, TIMES, TIME_NAMES, DATES, defaults, clean, read, write, doy, seasonOf, look, christmas, daylight, dateOf, preset,
    auroraChance, auroraNight, auroraLevel, osloOffset, osloDate, hash};
  if (typeof document === 'undefined') return pure;

  // ======================================================================================================================
  // Browser
  // ======================================================================================================================
  // The controller: reads the setting and turns it into the game's light (GameLight director), weather (GameWeather) and the
  // season's look. o = {store, light, weather, GL (GameLight), query (URLSearchParams), onChange}
  function controller(o) {
    const {light, weather, GL} = o, q = o.query || new URLSearchParams('');
    const testHour = q.get('hour') !== null;// (?hour= is the test override of the light: the time is then left alone)
    let cond = read(o.store), lookNow = look(7, 10), xmas = {lights: false, market: false}, aur = {key: 0, on: false, strength: 0}, recalcT = 0, label = '';
    const S = {get cond() {return cond;}, get look() {return lookNow;}, get christmas() {return xmas;}, get aurora() {return aur;}, get label() {return label;}};
    function seasonTime(c, now) {
      const {month, day} = dateOf(c.season), y = osloDate(now).year, noon = Date.UTC(y, month - 1, day, 11);
      const h = c.time === 'clock' ? osloDate(now).hour : +c.time;return GL.atOsloHour(h, noon);
    }
    let lastTime;
    const setTime = ms => {if (ms !== lastTime) {lastTime = ms;light.setTime(ms);}};
    // A borrowed night (issue #332): a thing that needs the dark (the Akershus ghost walk) starts at any time of day and brings
    // its own night. Only the sky's clock moves: the setting, the season and the weather stay, and nothing is saved.
    let borrowed = null;// the Oslo hour the sky shows while a night is borrowed
    const borrowTime = (c, now) => {const d = c.mode === 'real' ? osloDate(now) : {...dateOf(c.season), year: osloDate(now).year};return GL.atOsloHour(borrowed, Date.UTC(d.year, d.month - 1, d.day, 11));};
    function apply(force = false) {
      const now = Date.now(), c = cond;
      if (force) lastTime = undefined;
      if (c.mode === 'real') {
        if (!testHour) {if (!light.real || force) light.setReal(true);setTime(borrowed !== null ? borrowTime(c, now) : null);}
        weather.setOverride(null);light.setCondition(null);
        const d = osloDate(now);lookNow = look(d.month, d.day);xmas = christmas(d.month, d.day);aur = auroraNight(now);
        label = `Real conditions · ${SEASON_NAMES[seasonOf(d.month, d.day)].replace(' (December)', '')} · ${d.day}.${d.month}.`;
      } else {
        if (!testHour) {if (c.time === 'day' && borrowed === null) {if (light.real || force) light.setReal(false);setTime(null);} else {if (!light.real || force) light.setReal(true);setTime(borrowed !== null ? borrowTime(c, now) : seasonTime(c, now));}}
        weather.setOverride(c.weather === 'real' ? null : preset(c.weather, c.season));
        const winter = c.season === 'winter' || c.season === 'christmas';light.setCondition({fixed: winter ? 1 : null});
        const {month, day} = dateOf(c.season);lookNow = look(month, day);xmas = {lights: c.season === 'christmas', market: c.season === 'christmas'};// (17 May: game-parade.js reads cond itself)
        aur = {key: -1, on: c.aurora, strength: c.aurora ? 1 : 0};
        label = `My choice · ${SEASON_NAMES[c.season]} · ${WEATHER_NAMES[c.weather].toLowerCase()} · ${TIME_NAMES[c.time].toLowerCase()}`;
      }
      if (o.onChange) o.onChange(S);
    }
    // (light.setReal keeps the old key haarklous-real-light-v1 in step, for older games on the same account: on = the sun follows a time)
    S.set = patch => {cond = clean({...cond, ...patch});write(o.store, cond);apply(true);};
    S.reload = () => {cond = read(o.store);apply(true);};
    // borrowNight(hour = 1) -> give(): the sky shows that Oslo hour of the night until give() is called (once is enough).
    S.borrowNight = (hour = 1) => {borrowed = hour;apply(true);let given = false;return () => {if (given) return;given = true;borrowed = null;apply(true);};};
    Object.defineProperty(S, 'borrowed', {get: () => borrowed});
    // Every few seconds: the clock moves on (My choice with the Oslo clock), the date changes, a new northern-lights night.
    S.tick = dt => {if ((recalcT -= dt) > 0) return;recalcT = 5;apply(false);};
    S.apply = apply;
    // How dark it is and how much of the northern lights shows now: night weight 0..1 from the light director's state.
    const AL = {night: 0, clouds: 0, kind: 'clear', on: false, strength: 0};// (reused: called every frame)
    S.auroraNow = () => {
      const st = light.state, w = weather.state;if (!st || !aur.on) return 0;
      AL.night = 1 - st.day;AL.clouds = w ? w.clouds || 0 : 0;AL.kind = w ? w.kind || 'clear' : 'clear';AL.on = aur.on;AL.strength = aur.strength;
      return auroraLevel(AL);
    };
    S.daylightText = () => {
      const c = cond, d = c.mode === 'real' ? osloDate(Date.now()) : dateOf(c.season), h = daylight(d.month, d.day);
      return `daylight ${Math.floor(h)} h ${String(Math.round(h % 1 * 60)).padStart(2, '0')} min`;
    };
    apply(true);
    return S;
  }

  // The northern lights: one mesh (a band of the sky to the north, 15 km out, following the camera) and one shader. Additive,
  // no depth writes; the far pass's hills and the city cover its foot. Hidden (no cost) when they do not show.
  function aurora(T, {theta = 0} = {}) {
    const R = 15000, NA = 72, NE = 18, A0 = -1.45, A1 = 1.45, E0 = 1 * Math.PI / 180, E1 = 62 * Math.PI / 180;
    const pos = new Float32Array((NA + 1) * (NE + 1) * 3), idx = [];
    for (let j = 0; j <= NE; j++) for (let i = 0; i <= NA; i++) {
      const a = A0 + (A1 - A0) * i / NA, e = E0 + (E1 - E0) * Math.pow(j / NE, 1.3), k = ((NA + 1) * j + i) * 3;
      pos[k] = Math.sin(a) * Math.cos(e) * R;pos[k + 1] = Math.sin(e) * R;pos[k + 2] = -Math.cos(a) * Math.cos(e) * R;
    }
    for (let j = 0; j < NE; j++) for (let i = 0; i < NA; i++) {const a = (NA + 1) * j + i, b = a + NA + 1;idx.push(a, b, a + 1, a + 1, b, b + 1);}
    const g = new T.BufferGeometry();g.setAttribute('position', new T.BufferAttribute(pos, 3));g.setIndex(idx);
    const U = {uTime: {value: 0}, uK: {value: 0}, uSeed: {value: 0}};
    const mat = new T.ShaderMaterial({uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide,
      vertexShader: 'varying vec3 vD;void main(){vD = normalize(position);gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);}',
      fragmentShader: `uniform float uTime;uniform float uK;uniform float uSeed;varying vec3 vD;
        float h1(float x){return fract(sin(x * 127.1 + uSeed) * 43758.5453);}
        float n1(float x){float i = floor(x), f = fract(x);f = f * f * (3.0 - 2.0 * f);return mix(h1(i), h1(i + 1.0), f);}
        float h2(vec2 p){return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453);}
        float n2(vec2 p){vec2 i = floor(p), f = fract(p);f = f * f * (3.0 - 2.0 * f);return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);}
        void main(){
          float az = atan(vD.x, -vD.z), el = asin(clamp(vD.y, -1.0, 1.0)), t = uTime;
          vec3 col = vec3(0.0);
          for (int i = 0; i < 3; i++) {
            float fi = float(i);
            // the curtain's foot: a slow wavy line low over the north; folds that drift along it
            float foot = radians(7.5 + 5.5 * fi) + .05 * sin(az * 2.1 + t * .035 + fi * 2.3) + .035 * sin(az * 4.7 - t * .06 + fi) + .03 * (n1(az * 3.0 + t * .02 + fi * 9.0) - .5);
            float h = el - foot;
            float rays = .35 + .65 * n2(vec2(az * 34.0 + fi * 11.0, t * .12)) ;rays *= .55 + .45 * n2(vec2(az * 90.0 - t * .05, fi + t * .3));
            float pulse = .65 + .35 * n1(az * 1.3 + t * .09 + fi * 4.0);
            float ends = smoothstep(1.4, .55, abs(az - .25 * fi + .15 * sin(t * .01 + fi)));
            float body = smoothstep(-.012, .012, h) * exp(-max(h, 0.0) * (4.2 + 2.5 * fi));
            float a = body * rays * pulse * ends * (1.0 - .32 * fi);
            // green low down, a violet-pink fringe on the tops
            vec3 c = mix(vec3(.18, 1.0, .42), vec3(.55, .28, .95), smoothstep(.08, .32, h));
            col += c * a;
          }
          // soft ends where the band mesh stops (±1.45 rad), so no curtain is cut off by its edge
          col *= uK * smoothstep(.0, .05, el) * smoothstep(1.44, 1.0, abs(az)) * .55;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    const mesh = new T.Mesh(g, mat);mesh.name = 'Northern lights';mesh.frustumCulled = false;mesh.renderOrder = -1;mesh.visible = false;mesh.rotation.y = theta;
    let k = 0, seenT = 0;
    const fwd = new T.Vector3(), north = new T.Vector3(-Math.sin(theta), 0, -Math.cos(theta));
    // level: 0..1 from the controller; returns true the moment you have watched them (outdoors, looking north) for 2 s.
    function update(camera, dt, level, {outdoors = true} = {}) {
      k += (level - k) * Math.min(1, dt * .5);
      mesh.visible = k > .01;U.uK.value = k;U.uTime.value += dt;
      if (!mesh.visible) return false;
      mesh.position.copy(camera.position);
      camera.getWorldDirection(fwd);const looks = (fwd.x * north.x + fwd.z * north.z) / Math.max(1e-3, Math.hypot(fwd.x, fwd.z));
      if (outdoors && k > .25 && looks > .3) {seenT += dt;if (seenT > 2) {seenT = -1e9;return true;}}
      return false;
    }
    return {mesh, U, update, get level() {return k;}, setSeed(s) {U.uSeed.value = s % 1000;}, dispose() {g.dispose();mat.dispose();}};
  }

  // The "Conditions" rows (both the start screen and the pause menu mount a copy): selects and a tick box, so the controller's
  // cursor (↑↓, ←→ changes a choice, ✕ ticks) and the mouse both work.
  function mountUI(el, ctl, {onChange} = {}) {
    const opt = (list, names) => list.map(v => `<option value="${v}">${names[v]}</option>`).join('');
    el.innerHTML = `<label>Conditions <select data-c="mode"><option value="real">Real conditions – Oslo now: date, season, weather, light</option><option value="mine">My choice – season, weather and time of day</option></select></label>
      <label data-mine>Season <select data-c="season">${opt(SEASONS, SEASON_NAMES)}</select></label>
      <label data-mine>Weather <select data-c="weather">${opt(WEATHERS, WEATHER_NAMES)}</select></label>
      <label data-mine>Time of day <select data-c="time">${opt(TIMES, TIME_NAMES)}</select></label>
      <label class="row" data-mine><input type="checkbox" data-c="aurora"> Northern lights in the sky to the north (when it is dark and clear)</label>
      <p class="small" data-c="line"></p>`;
    const get = k => el.querySelector(`[data-c="${k}"]`);
    for (const k of ['mode', 'season', 'weather', 'time']) get(k).addEventListener('change', e => {
      const v = e.target.value, patch = {[k]: v};
      // (the northern lights need a dark sky: ticking them with "always day" moves the time to the late evening)
      ctl.set(patch);render();if (onChange) onChange();
    });
    get('aurora').addEventListener('change', e => {const p = {aurora: e.target.checked};if (p.aurora && ['day', '9', '12', '16'].includes(ctl.cond.time)) p.time = '22';ctl.set(p);render();if (onChange) onChange();});
    function render() {
      const c = ctl.cond;get('mode').value = c.mode;get('season').value = c.season;get('weather').value = c.weather;get('time').value = c.time;get('aurora').checked = c.aurora;
      for (const r of el.querySelectorAll('[data-mine]')) r.hidden = c.mode !== 'mine';
      get('line').textContent = ctl.label + ' · ' + ctl.daylightText() + (ctl.christmas.market ? ' · Christmas market at Spikersuppa' : ctl.christmas.lights ? ' · Christmas lights in the streets' : '');
    }
    render();
    return {render};
  }

  return Object.assign(pure, {controller, aurora, mountUI});
});

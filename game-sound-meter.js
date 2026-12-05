/* The sound meter and the sound quality choice (issue #323).
 * The meter: a small box under the fps display, off by default, remembered on this PC, switched with the "Sound meter" box
 * in the pause menu. It is for telling us numbers when the sound is wrong on a PC:
 *   "sound running · load 12 %"   the sound context's state, and how much of its time the sound card's thread needs
 *   "gaps 3 (0.4 s) · repairs 0"  times (and seconds) the sound card ran dry since the game started (the browser's own
 *                                 count, playbackStats), and what the engine's watchdog had to repair
 *   "music late 0 · full"         bars of music that were ready late, and the sound quality in use (full / light)
 * The load is an estimate, except at 100 %: the browser does not tell a page how busy the sound thread is, so every 15 s a
 * small reference sound is rendered silently on another thread (how fast is this PC right now), and that is multiplied by
 * what is playing (one-shot sources, looping beds, engines, music). 100 % is real: the sound's clock ran slower than the
 * wall clock in the last second, so the thread did not keep up. Nothing is added to the sound thread, and when the meter is
 * off tick() returns at once.
 * The quality choice: "Automatic" (full; light for a while when gaps keep coming), "Full", "Light". The engine does it
 * (game-audio.js setQuality); this module only remembers the choice on this PC.
 *   pure:    KEY, QKEY, read(v), readQuality(v), units(audio, music), load(units, unitMs, rate), format(s) -> text
 *   browser: create({el, boxes, select, storage, audio, music, now, Offline}) -> {on, set(v), toggle(), tick(), text, quality, setQuality(q)}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameSoundMeter = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-sound-meter-v1';// 'on' | 'off'
  const QKEY = 'haarklous-sound-quality-v1';// 'auto' | 'full' | 'light'
  const EVERY = 1, BENCH_EVERY = 15, BENCH_UNITS = 40, BENCH_S = .5;
  const read = v => v === 'on';
  const readQuality = v => v === 'full' || v === 'light' ? v : 'auto';
  // What plays, in units of the reference sound (one oscillator through a filter and a gain). Fitted to the browser's own
  // load numbers (DevTools) on the owner's PC; good to about a factor of two.
  const COST = {fixed: 4, source: 1, bed: 1.5, engine: 6, piece: .5, liveMusic: 70};
  function units(a, m) {
    return COST.fixed + (a.sources || 0) * COST.source + (a.beds || 0) * COST.bed + (a.engines || 0) * COST.engine
      + (m ? (m.pieces || 0) * COST.piece + (m.live ? COST.liveMusic : 0) : 0);
  }
  // 0..1, or null when not known yet. unitMs = ms this PC needs for one unit for one second; rate = the sound's clock against the wall clock.
  function load(u, unitMs, rate) {
    if (rate !== null && rate < .97) return 1;
    if (!(unitMs > 0)) return null;
    return Math.min(1, u * unitMs / 1000);
  }
  function format(s) {
    const l = s.load === null || s.load === undefined ? '–' : Math.round(s.load * 100);
    const gaps = s.underruns === null || s.underruns === undefined ? '–' : `${s.underruns}${s.underruns ? ` (${s.underrunS < 10 ? s.underrunS.toFixed(1) : Math.round(s.underrunS)} s)` : ''}`;
    return `sound ${s.state} · load ${l} %\ngaps ${gaps} · repairs ${s.repairs || 0}\nmusic late ${s.late || 0} · ${s.light ? 'light' : 'full'}`;
  }
  // How fast this PC renders the reference sound now -> Promise<ms for one unit for one second>
  function bench(Offline, sampleRate, now) {
    const c = new Offline(1, Math.ceil(sampleRate * BENCH_S), sampleRate);
    for (let i = 0; i < BENCH_UNITS; i++) {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth';o.frequency.value = 110 + i * 37;f.frequency.value = 1200;g.gain.value = .01;
      o.connect(f);f.connect(g);g.connect(c.destination);o.start(0);
    }
    const t0 = now();
    return c.startRendering().then(() => (now() - t0) / (BENCH_UNITS * BENCH_S));
  }
  function create({el, boxes = [], select, storage, audio, music, now = () => performance.now(), Offline = typeof OfflineAudioContext === 'function' ? OfflineAudioContext : null} = {}) {
    let on = false, quality = 'auto';
    try {on = read(storage && storage.getItem(KEY));quality = readQuality(storage && storage.getItem(QKEY));} catch {}
    let last = null, lastT = 0, unitMs = 0, benchAt = -1e9, benching = false;
    const api = {
      get on() {return on;},
      get quality() {return quality;},
      get unitMs() {return unitMs;},
      text: '', state: null,
      set(v) {
        on = !!v;
        try {storage && storage.setItem(KEY, on ? 'on' : 'off');} catch {}
        for (const b of boxes) if (b) b.checked = on;
        if (el) {el.hidden = !on;if (on) el.textContent = api.text = 'sound …';}
        last = null;
        return on;
      },
      toggle() {return api.set(!on);},
      setQuality(q) {
        quality = readQuality(q);
        try {storage && storage.setItem(QKEY, quality);} catch {}
        if (select) select.value = quality;
        if (audio && audio.setQuality) audio.setQuality(quality);
        return quality;
      },
      // once a frame: costs nothing when off; when on, one reading a second
      tick() {
        if (!on) return;
        const t = now();
        if (last !== null && (t - last) / 1000 < EVERY) return;
        const a = audio.stats(), dt = last === null ? 0 : (t - last) / 1000;
        // the sound's clock against the wall clock (only over a fair second: not after the page itself stood still)
        const rate = a.state === 'running' && dt > .5 && dt < 2.5 ? (a.time - lastT) / dt : null;
        last = t;lastT = a.time;
        if (Offline && a.state === 'running' && !benching && t - benchAt > BENCH_EVERY * 1000) {
          benching = true;benchAt = t;
          try {bench(Offline, audio.context.sampleRate, now).then(ms => {unitMs = ms;benching = false;}, () => {benching = false;});} catch {benching = false;}
        }
        const m = music ? {pieces: music.piecesPending || 0, live: !music.rendering && !!music.current} : null;
        api.state = {state: a.state, load: load(units(a, m), unitMs, rate), underruns: a.underruns, underrunS: a.underrunS || 0,
          repairs: a.repairs + (music ? music.stats.fixes || 0 : 0), late: music ? music.stats.skips : 0, light: a.light};
        api.text = format(api.state);
        if (el) el.textContent = api.text;
      }
    };
    for (const b of boxes) if (b) {b.checked = on;b.addEventListener('change', e => api.set(e.target.checked));}
    if (select) {select.value = quality;select.addEventListener('change', e => api.setQuality(e.target.value));}
    if (el) el.hidden = !on;
    if (audio && audio.setQuality) audio.setQuality(quality);
    return api;
  }
  return {KEY, QKEY, EVERY, COST, read, readQuality, units, load, format, bench, create};
});

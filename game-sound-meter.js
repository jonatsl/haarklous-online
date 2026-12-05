/* The sound meter and the sound quality choice (issue #323).
 * The meter: a small box under the fps display, off by default, remembered on this PC, switched with the "Sound meter" box
 * in the pause menu. It is for telling us numbers when the sound is wrong on a PC:
 *   "sound running · load 12 %"   the sound context's state, and how much of its time the sound card's thread needs
 *   "gaps 3 (0.4 s) · repairs 0"  times (and seconds) the sound card ran dry since the game started (the browser's own
 *                                 count, playbackStats), and what the engine's watchdog had to repair
 *   "music late 0 · full"         bars of music that were ready late, and the sound quality in use (full / light)
 * The load is an estimate, except at 100 %: the browser does not tell a page how busy the sound thread is. So it is what
 * is playing (one-shot sources, looping beds, engines, music), in percent as measured with DevTools on the owner's PC, times
 * how fast this PC is right now against that PC at full speed (a small piece of filter arithmetic timed once a second on
 * the game's own thread, about 1.5 ms in all; a PC that drops to a tenth of its speed shows ten times the load). 100 % is real: the
 * sound's clock ran slower than the wall clock in the last second, so the thread did not keep up. Nothing is added to the
 * sound thread, and when the meter is off tick() returns at once.
 * The quality choice: "Automatic" (full; light for a while when gaps keep coming), "Full", "Light". The engine does it
 * (game-audio.js setQuality); this module only remembers the choice on this PC.
 *   pure:    KEY, QKEY, read(v), readQuality(v), units(audio, music), load(units, speed, rate), bench(now), format(s) -> text
 *   browser: create({el, boxes, select, storage, audio, music, now, bench}) -> {on, set(v), toggle(), tick(), text, quality, benchMs, setQuality(q)}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameSoundMeter = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-sound-meter-v1';// 'on' | 'off'
  const QKEY = 'haarklous-sound-quality-v1';// 'auto' | 'full' | 'light'
  const EVERY = 1, BENCH_ROUNDS = 48, BENCH_TRIES = 3, REF_MS = .45;// REF_MS: the bench on the owner's PC at full speed (0.4-0.5 ms in the game, 5 Dec 2026)
  const read = v => v === 'on';
  const readQuality = v => v === 'full' || v === 'light' ? v : 'auto';
  // What plays, in percent of the sound thread's time on the owner's PC at full speed (fitted to the browser's own load
  // numbers, DevTools renderCapacity, there; good to about a factor of two).
  const COST = {fixed: 1.8, source: .1, bed: .1, engine: .9, piece: .03, liveMusic: 25};
  function units(a, m) {
    return COST.fixed + (a.sources || 0) * COST.source + (a.beds || 0) * COST.bed + (a.engines || 0) * COST.engine
      + (m ? (m.pieces || 0) * COST.piece + (m.live ? COST.liveMusic : 0) : 0);
  }
  // 0..1, or null when not known yet. speed = this PC's time for the bench against REF_MS (1 = the owner's PC at full speed,
  // 10 = ten times slower); rate = the sound's clock against the wall clock.
  function load(u, speed, rate) {
    if (rate !== null && rate < .97) return 1;
    if (!(speed > 0)) return null;
    return Math.min(1, u * speed / 100);
  }
  function format(s) {
    const l = s.load === null || s.load === undefined ? '–' : Math.round(s.load * 100);
    const gaps = s.underruns === null || s.underruns === undefined ? '–' : `${s.underruns}${s.underruns ? ` (${s.underrunS < 10 ? s.underrunS.toFixed(1) : Math.round(s.underrunS)} s)` : ''}`;
    return `sound ${s.state} · load ${l} %\ngaps ${gaps} · repairs ${s.repairs || 0}\nmusic late ${s.late || 0} · ${s.light ? 'light' : 'full'}`;
  }
  // How fast this PC is right now: a fixed piece of filter arithmetic (the kind of work the sound thread does), timed on the
  // game's own thread; the best of three, so a moment of waiting does not count -> ms (REF_MS on the owner's PC at full speed)
  const WORK = new Float32Array(4096);
  function work(rounds) {
    let y1 = 0, y2 = 0, s = 0;
    for (let r = 0; r < rounds; r++) for (let i = 0; i < 4096; i++) {
      const x = (i & 63) * .01 - .3, y = .2 * x + 1.5 * y1 - .7 * y2;
      y2 = y1;y1 = y;WORK[i] = y;s += y;
    }
    return s;
  }
  function bench(now, rounds = BENCH_ROUNDS) {
    let best = Infinity;
    for (let k = 0; k < BENCH_TRIES; k++) {const t0 = now();work(rounds);const d = now() - t0;if (d < best) best = d;}
    return Math.max(best, .05);
  }
  function create({el, boxes = [], select, storage, audio, music, now = () => performance.now(), bench: speedTest = bench} = {}) {
    let on = false, quality = 'auto';
    try {on = read(storage && storage.getItem(KEY));quality = readQuality(storage && storage.getItem(QKEY));} catch {}
    let last = null, lastT = 0, benchMs = 0;
    const api = {
      get on() {return on;},
      get quality() {return quality;},
      get benchMs() {return benchMs;},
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
        benchMs = speedTest(now);
        const m = music ? {pieces: music.piecesPending || 0, live: !music.rendering && !!music.current} : null;
        api.state = {state: a.state, load: load(units(a, m), benchMs / REF_MS, rate), underruns: a.underruns, underrunS: a.underrunS || 0,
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
  return {KEY, QKEY, EVERY, COST, REF_MS, read, readQuality, units, load, format, bench, work, create};
});

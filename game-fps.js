/* The fps display (issue #243): a small "60 fps · 16.7 ms" in the top-right corner, off by default, remembered on this PC.
 * Switched with the "Show fps" box on the start screen and in the pause menu, the I key, or Share in the pause menu.
 * It measures the real time between frames (performance.now), not game-main's fpsAvg (whose dt is capped at 50 ms),
 * and writes the text 4 times a second. When it is off, tick() returns at once: no timing, no DOM work.
 *   pure:    KEY, format(frames, seconds) -> text, read(value) -> bool
 *   browser: create({el, boxes, storage, now}) -> {on, set(v), toggle(), tick(), text}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameFps = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-fps-v1';// 'on' | 'off' (this PC only, like the controller choice)
  const EVERY = .25;// seconds between updates of the text
  const read = v => v === 'on';
  // frames drawn in `seconds` -> "58 fps · 17.2 ms" (ms = the average time from one frame to the next)
  function format(frames, seconds) {
    if (!(frames > 0) || !(seconds > 0)) return '– fps';
    const fps = frames / seconds, ms = seconds / frames * 1000;
    return `${Math.round(fps)} fps · ${ms < 100 ? ms.toFixed(1) : Math.round(ms)} ms`;
  }
  function create({el, boxes = [], storage, now = () => performance.now()} = {}) {
    let on = false;
    try {on = read(storage && storage.getItem(KEY));} catch {}
    let start = null, frames = 0;
    const api = {
      get on() {return on;},
      text: '',
      set(v) {
        on = !!v;
        try {storage && storage.setItem(KEY, on ? 'on' : 'off');} catch {}
        for (const b of boxes) if (b) b.checked = on;
        if (el) {el.hidden = !on;if (on) el.textContent = api.text = '– fps';}
        start = null;frames = 0;
        return on;
      },
      toggle() {return api.set(!on);},
      // once a frame, first thing: costs nothing when off
      tick() {
        if (!on) return;
        const t = now();
        if (start === null) {start = t;frames = 0;return;}
        frames++;
        if ((t - start) / 1000 >= EVERY) {
          api.text = format(frames, (t - start) / 1000);
          if (el) el.textContent = api.text;
          start = t;frames = 0;
        }
      }
    };
    for (const b of boxes) if (b) {b.checked = on;b.addEventListener('change', e => api.set(e.target.checked));}
    if (el) el.hidden = !on;
    return api;
  }
  return {KEY, EVERY, format, read, create};
});

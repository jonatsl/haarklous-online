/* Texture memory (issue #242): pictures drawn on canvases are kept by three.js only on the graphics card, not twice.
 *
 * The game draws most of its pictures (the ground, signs, facades, menus …) on 2D canvases and gives them to three.js as
 * CanvasTextures. three.js keeps the canvas after sending it to the graphics card, so every picture was in memory twice
 * (about 600 MB at home, measured 3 Dec 2026). Now:
 *   - install(T) (game-main.js, before anything is built): after a CanvasTexture is sent to the graphics card, it holds its
 *     canvas only weakly. A canvas nobody else keeps is then freed by the browser; a canvas its module keeps (it draws on it
 *     again: a scoreboard, the map) stays, and redrawing it works as before. Code that draws through `tex.image` after the
 *     canvas went gets a fresh blank canvas of the same size from `getContext` (so a full redraw works).
 *     `tex.userData.keepCanvas = true` opts a texture out.
 *   - lazy(T, w, h, draw, setup): a CanvasTexture painted only when it is first drawn (not at the start), and painted again
 *     after drop(tex) gave its graphics-card copy back (a hall's signs while you are far away).
 *   - The ground's paintings (surroundings.js): a district's near ground is painted at full size only while you are near it
 *     (sharp(); its half-size painting otherwise), in steps of a few milliseconds (Runner).
 *
 * Pure parts (Node-tested, tests/texture-memory.test.cjs):
 *   TexMemory.sharp(prev, dist, {near = 600, far = 900}) -> bool: full size within `near` metres, half size beyond `far`
 *     (between them it keeps what it had, so walking along the edge does not flip it back and forth)
 *   TexMemory.halfSize(size, min = 1024) -> the size of a painting seen from far (half, not below min)
 *   TexMemory.bytes(w, h, mips = true) -> bytes on the graphics card (RGBA8, + a third for the mipmaps)
 *   TexMemory.Runner(now) -> {add(job, done), cancel(job), step(ms), busy}: runs generator jobs one after another, at most `ms`
 *     milliseconds a call (now() gives the time; performance.now in the browser)
 * Browser: install(T), lazy(...), lazyCanvas(T, w, h, make, setup) (make() gives the canvas), drop(tex), dropIn(object3d), stats()
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TexMemory = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';

  function sharp(prev, dist, {near = 600, far = 900} = {}) {
    if (dist <= near) return true;
    if (dist >= far) return false;
    return !!prev;
  }
  const halfSize = (size, min = 1024) => size > min ? Math.max(min, size / 2) : size;
  const bytes = (w, h, mips = true) => Math.round(w * h * 4 * (mips ? 4 / 3 : 1));

  function Runner(now = () => Date.now()) {
    const queue = [];
    return {
      add(job, done) {queue.push({job, done});return job;},
      cancel(job) {const i = queue.findIndex(q => q.job === job);if (i >= 0) queue.splice(i, 1);},
      get busy() {return queue.length > 0;},
      step(ms) {
        const t0 = now();
        while (queue.length && now() - t0 < ms) {
          const q = queue[0], r = q.job.next();
          if (r.done) {queue.shift();if (q.done) q.done(r.value);}
        }
      }
    };
  }

  // ---------------- Browser ----------------
  const counts = {weak: 0, lazy: 0, painted: 0, dropped: 0, blank: 0};
  const isCanvas = c => !!c && typeof c.getContext === 'function' && typeof c.width === 'number';
  const newCanvas = (w, h) => {const c = document.createElement('canvas');c.width = w;c.height = h;return c;};
  // The image a texture shows when its canvas is gone: its size, and a blank canvas of that size for code that draws on it.
  function standIn(st) {
    if (!st.stand) st.stand = {width: st.w, height: st.h, getContext(type, o) {counts.blank++;st.strong = newCanvas(st.w, st.h);return st.strong.getContext(type, o);}};
    return st.stand;
  }
  // The texture's image becomes: the canvas it holds now (strong), else the one it held (weak, while someone else keeps it),
  // else repaint() for a lazy texture, else the stand-in.
  function hold(tex, repaint = null) {
    const src = tex.source;if (src.userData && src.userData.texMem) return src.userData.texMem;
    const first = src.data, st = {strong: isCanvas(first) || first ? first : null, weak: null, w: first ? first.width : 0, h: first ? first.height : 0, repaint, uploaded: false, stand: null};
    src.userData = src.userData || {};src.userData.texMem = st;
    Object.defineProperty(src, 'data', {configurable: true, enumerable: true,
      get() {
        if (st.strong) return st.strong;
        const w = st.weak && st.weak.deref();if (w) return w;
        if (st.repaint && !st.uploaded) {st.strong = st.repaint();st.w = st.strong.width;st.h = st.strong.height;counts.painted++;return st.strong;}
        return standIn(st);
      },
      set(v) {st.strong = v || null;st.weak = null;st.stand = null;if (v) {st.w = v.width;st.h = v.height;}}});
    // (a new version means a new upload: a lazy texture is painted again for it)
    let version = src.version || 0;
    Object.defineProperty(src, 'version', {configurable: true, enumerable: true, get: () => version, set(v) {version = v;st.uploaded = false;}});
    const prev = tex.onUpdate;
    tex.onUpdate = t => {
      st.uploaded = true;
      if (isCanvas(st.strong) && !(t.userData && t.userData.keepCanvas)) {
        if (typeof WeakRef === 'function') st.weak = new WeakRef(st.strong);else st.weak = {deref: () => null};
        st.strong = null;
      }
      if (prev) prev(t);
    };
    tex.addEventListener('dispose', () => {st.uploaded = false;});
    return st;
  }
  // Every CanvasTexture made after this holds its canvas weakly once it is on the graphics card.
  function install(T) {
    if (!T || !T.CanvasTexture || T.CanvasTexture.texMemory) return;
    const Base = T.CanvasTexture;
    class CanvasTexture extends Base {constructor(...a) {super(...a);if (!(this.userData && this.userData.keepCanvas)) {hold(this);counts.weak++;}}}
    CanvasTexture.texMemory = true;
    T.CanvasTexture = CanvasTexture;
  }
  // A canvas texture painted when it is first drawn (draw(ctx, w, h) on a w × h canvas), and again after drop().
  function lazy(T, w, h, draw, setup) {return lazyCanvas(T, w, h, () => {const c = newCanvas(w, h);draw(c.getContext('2d'), w, h);return c;}, setup);}
  // The same with make() -> a canvas of w × h made by the caller (the ground's paintings, surroundings.js).
  function lazyCanvas(T, w, h, make, setup) {
    const tex = new T.Texture();tex.isCanvasTexture = true;
    const st = hold(tex, make);
    st.w = w;st.h = h;counts.lazy++;
    if (setup) setup(tex);
    tex.needsUpdate = true;tex.userData.texLazy = true;
    return tex;
  }
  // Give a lazy texture's graphics-card copy back (it is painted again when it is next drawn).
  function drop(tex) {if (!tex || !tex.userData || !tex.userData.texLazy) return false;tex.dispose();counts.dropped++;return true;}
  function dropIn(obj) {
    const seen = new Set();let n = 0;
    obj.traverse(o => {for (const m of [].concat(o.material || [])) for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap']) {const t = m[k];if (t && !seen.has(t)) {seen.add(t);if (drop(t)) n++;}}});
    return n;
  }
  const stats = () => ({...counts});

  return {sharp, halfSize, bytes, Runner, install, hold, lazy, lazyCanvas, drop, dropIn, stats};
});

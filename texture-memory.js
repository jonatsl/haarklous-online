/* Texture memory (issue #242): pictures drawn on canvases are kept by three.js only on the graphics card, not twice.
 *
 * The game draws many pictures (the ground, signs, boards …) on 2D canvases and gives them to three.js as CanvasTextures.
 * three.js keeps the canvas after sending it to the graphics card, so a picture was in memory twice. Here a texture's canvas
 * is let go once it is on the graphics card ONLY when the texture has a painter: a function that makes the same canvas again.
 * three.js needs the pixels again whenever it makes a new graphics-card copy: after tex.dispose() (shared textures that a far
 * thing disposes and a near thing still uses), for a clone, after a change of its settings, after a lost context. The painter
 * is then called (in that frame). A texture without a painter keeps its canvas: a picture can never come out black
 * (the black flat after a long walk, Dec 2026: lib textures were let go, then disposed by a far place and used again).
 *   - painter(tex, make): make() -> a canvas like the texture's; the canvas is let go after each upload and made again when
 *     needed. painter(tex, null) keeps the canvas from now on (an aerial photo, which cannot be painted again).
 *   - lazy(T, w, h, draw, setup) / lazyCanvas(T, w, h, make, setup): a texture painted only when it is first drawn (not at the
 *     start); drop(tex) / dropIn(object3d) give its graphics-card copy back (a hall's signs while you are far away).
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
 * Browser: painter(tex, make), lazy(...), lazyCanvas(...), drop(tex), dropIn(object3d), stats()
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
  const counts = {held: 0, lazy: 0, painted: 0, dropped: 0, freed: 0};
  const isCanvas = c => !!c && typeof c.getContext === 'function' && typeof c.width === 'number';
  const newCanvas = (w, h) => {const c = document.createElement('canvas');c.width = w;c.height = h;return c;};
  // The texture's image becomes: the canvas it holds (strong), else the one it let go while someone else still keeps it (weak),
  // else a new one from its painter. The canvas is let go after an upload only while there is a painter.
  function hold(tex) {
    const src = tex.source;if (src.userData && src.userData.texMem) return src.userData.texMem;
    const first = src.data, st = {strong: first || null, weak: null, repaint: null, w: first ? first.width : 0, h: first ? first.height : 0};
    src.userData = src.userData || {};src.userData.texMem = st;counts.held++;
    Object.defineProperty(src, 'data', {configurable: true, enumerable: true,
      get() {
        if (st.strong) return st.strong;
        const w = st.weak && st.weak.deref();if (w) return w;
        if (st.repaint) {st.strong = st.repaint();st.weak = null;if (st.strong) {st.w = st.strong.width;st.h = st.strong.height;}counts.painted++;return st.strong;}
        return null;// (never: nothing is let go without a painter)
      },
      set(v) {st.strong = v || null;st.weak = null;if (v) {st.w = v.width;st.h = v.height;}}});
    // (on the source, so a clone or a second texture of the same picture lets go only after its own upload too)
    const prev = tex.onUpdate;
    tex.onUpdate = t => {
      if (st.repaint && isCanvas(st.strong) && typeof WeakRef === 'function') {st.weak = new WeakRef(st.strong);st.strong = null;counts.freed++;}
      if (prev) prev(t);
    };
    return st;
  }
  // Give a texture a painter (its canvas may then be let go after each upload), or take it away (make = null: keep the canvas).
  function painter(tex, make) {
    const st = hold(tex);
    if (!make && !st.strong) {const c = (st.weak && st.weak.deref()) || (st.repaint ? st.repaint() : null);st.strong = c || null;st.weak = null;}
    st.repaint = make || null;
    return tex;
  }
  // A canvas texture painted when it is first drawn (draw(ctx, w, h) on a w × h canvas), and again after drop().
  function lazy(T, w, h, draw, setup) {return lazyCanvas(T, w, h, () => {const c = newCanvas(w, h);draw(c.getContext('2d'), w, h);return c;}, setup);}
  // The same with make() -> a canvas of w × h made by the caller (the ground's paintings, surroundings.js).
  function lazyCanvas(T, w, h, make, setup) {
    const tex = new T.Texture();tex.isCanvasTexture = true;
    const st = hold(tex);st.repaint = make;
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

  return {sharp, halfSize, bytes, Runner, painter, lazy, lazyCanvas, drop, dropIn, stats};
});

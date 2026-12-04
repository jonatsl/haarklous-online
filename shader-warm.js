/* Shaders made ready before they are needed (issue #272).
 *
 * The first frames after the start stood still for 1 to 20 s: three.js compiles a shader program the first time a material
 * is drawn, and the page waits for the graphics driver (getProgramInfoLog in the profile). Here every material of the scenes
 * is compiled behind the loading and start screens with renderer.compileAsync: with KHR_parallel_shader_compile the
 * driver compiles in the background and the page goes on. While that runs, the start screen does not draw the scene
 * behind it (a draw would wait for the programs). Programs needed later (a new kind of material far away) still compile
 * when first drawn, as before.
 *
 * ShaderWarm.start(renderer, passes, {limitMs, now, onDone}) -> state {pending, ready, ms, programs}
 *   passes: [[scene, camera], ...]; state.pending turns false when all are ready, or after limitMs (never waits forever),
 *   or at once when the renderer has no compileAsync.
 * Pure enough to test in Node with a stand-in renderer (tests/shader-warm.test.cjs).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ShaderWarm = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function start(renderer, passes, {limitMs = 60000, now = () => Date.now(), onDone = null, later = (f, ms) => setTimeout(f, ms)} = {}) {
    const st = {pending: false, ready: false, ms: 0, programs: 0, failed: 0};
    if (!renderer || typeof renderer.compileAsync !== 'function') return st;
    const t0 = now();st.pending = true;
    const finish = ready => {
      if (!st.pending) return;st.pending = false;st.ready = ready;st.ms = Math.round(now() - t0);
      st.programs = renderer.info && renderer.info.programs ? renderer.info.programs.length : 0;if (onDone) onDone(st);
    };
    const jobs = [];
    for (const [scene, camera] of passes) {
      if (!scene || !camera) continue;
      try {jobs.push(Promise.resolve(renderer.compileAsync(scene, camera)).catch(() => {st.failed++;}));} catch (e) {st.failed++;}
    }
    Promise.all(jobs).then(() => finish(true));
    later(() => finish(false), limitMs);
    return st;
  }
  return {start};
});

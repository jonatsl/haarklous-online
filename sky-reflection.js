/* The water reflects the sky (issue #272, the coordinator's note on the fjord pictures).
 *
 * Before, the sea, lakes and pools reflected the game's environment map: a soft grey room with bright panels for windows
 * (materials.js environment, made for the flat). On glossy water one of those panels showed as a big white rectangle with
 * straight sides. Here the water's materials get their own environment map, made from the sky dome itself (its own shader:
 * the blue, the clouds, the sun's glow, dusk, night, stars, the moon): the sun's glitter is round and soft, and at night the
 * water is dark like the sky.
 *
 * SkyReflection.create({T, renderer, sky, every}) -> {add(material), tick(dt), texture, stats}
 *   sky: the sky dome's ShaderMaterial (its uniforms are read; the dome is drawn on a small sphere of its own);
 *   the map is made again at most every `every` s, and only when the sky changed (sun, cloud cover, night, moon).
 * SkyReflection.signature(uniforms) -> string: the sky's state, rounded (pure, Node-tested).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkyReflection = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const r = (v, q) => Math.round(v / q);
  function signature(U) {
    const v = k => (U[k] ? U[k].value : 0), out = [];
    const sun = v('sun');if (sun && sun.x !== undefined) out.push(r(sun.x, .03), r(sun.y, .03), r(sun.z, .03));
    for (const k of ['overcast', 'night', 'lowSun', 'stars', 'moonOn']) out.push(r(+v(k) || 0, .05));
    for (const k of ['hor', 'zen', 'cloudLit', 'dusk']) {const c = v(k);if (c && c.r !== undefined) out.push(r(c.r, .02), r(c.g, .02), r(c.b, .02));}
    const m = v('moon');if (m && m.x !== undefined) out.push(r(m.x, .05), r(m.y, .05), r(m.z, .05));
    return out.join(',');
  }
  function create({T, renderer, sky, every = 2}) {
    const mats = new Set(), stats = {made: 0, ms: 0};
    let pm = null, rt = null, sig = '', t = every, scene = null;
    function make() {
      const t0 = performance.now();
      if (!pm) {pm = new T.PMREMGenerator(renderer);scene = new T.Scene();const dome = new T.Mesh(new T.SphereGeometry(10, 32, 16), sky);dome.frustumCulled = false;scene.add(dome);}
      const next = pm.fromScene(scene, 0, .1, 100);
      for (const m of mats) {if (!m.envMap) m.needsUpdate = true;m.envMap = next.texture;}
      if (rt) rt.dispose();rt = next;stats.made++;stats.ms = Math.round((performance.now() - t0) * 10) / 10;
    }
    return {
      get texture() {return rt ? rt.texture : null;}, stats,
      add(m) {if (!m || mats.has(m)) return;mats.add(m);if (rt) {m.envMap = rt.texture;m.needsUpdate = true;}},
      tick(dt) {
        if (!mats.size || (t += dt) < every) return;t = 0;
        const s = signature(sky.uniforms);if (s === sig && rt) return;sig = s;make();
      }
    };
  }
  return {create, signature};
});

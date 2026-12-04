/* The same number of lamps in the shaders all the time (issue #272).
 *
 * three.js builds every lit material's shader for the number of lamps (point lights) in view. The game has lamps in many
 * places (shops, halls, the flat, fires, a light orb …) that show and hide with their buildings, so the number changed as
 * you walked, and then every material's shader was compiled again: the start stood still for 20 to 35 s (26 lamps on the
 * start screen, 12 after it), and walking or driving off stood still too.
 * Here the main scene has a fixed set of `size` lamps of its own. Each frame the lit lamps that matter most (the nearest,
 * counting their reach) lend their place, colour, strength, reach and fall-off to these; unused ones are dark (strength 0).
 * The game's own lamps stay where they are (code turns them on, off, hides and moves them as before) but do not count in
 * the shaders of the main scene. Lamps in other scenes (the far view, the figure preview, the case game) work as before.
 * A lamp that casts shadows is left alone (none does today).
 *
 * LightPool.install(T) -> wraps T.PointLight so every lamp made after it is known (once, before any lamp is made)
 * LightPool.create({T, scene, size}) -> {update(camera), stats}: call update after scene.updateMatrixWorld(), before render
 * LightPool.pick(list, size) -> the `size` lamps with the lowest score (distance - reach; reach 0 = endless), pure (Node-tested)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LightPool = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const known = [];// WeakRefs (or the lamps themselves where WeakRef is missing)
  let installedOn = null;
  function install(T) {
    if (installedOn === T || !T || !T.PointLight) return false;
    installedOn = T;
    const Base = T.PointLight;
    T.PointLight = class PointLight extends Base {
      constructor(...a) {super(...a);known.push(typeof WeakRef === 'function' ? new WeakRef(this) : {deref: () => this});}
    };
    return true;
  }
  // list: [{score}], returns the `size` best (lowest score) in order
  function pick(list, size) {
    if (list.length <= size) return list.slice().sort((a, b) => a.score - b.score);
    return list.slice().sort((a, b) => a.score - b.score).slice(0, size);
  }
  function create({T, scene, size = 12}) {
    const pool = [], stats = {lamps: 0, lit: 0, shown: 0};
    for (let i = 0; i < size; i++) {const l = new T.PointLight(0xffffff, 0, 1, 2);l.name = 'Lamp pool ' + i;l.userData.pool = true;scene.add(l);pool.push(l);}
    const poolSet = new Set(pool), cam = {x: 0, y: 0, z: 0};
    // the lamp's scene, and whether it and all its parents are shown
    const where = l => {let shown = l.visible, p = l;while (p.parent) {p = p.parent;if (!p.visible) shown = false;}return {root: p, shown};};
    function update(camera) {
      const e = camera.matrixWorld.elements;cam.x = e[12];cam.y = e[13];cam.z = e[14];
      const cands = [];let n = 0;
      for (let i = known.length - 1; i >= 0; i--) {
        const l = known[i].deref();
        if (!l) {known[i] = known[known.length - 1];known.pop();continue;}
        if (poolSet.has(l)) continue;
        n++;
        const {root, shown} = where(l), ours = root === scene && !l.castShadow;
        if (ours) {if (l.layers.mask !== 0) {l.userData.poolMask = l.layers.mask;l.layers.mask = 0;}}
        else {if (l.layers.mask === 0 && l.userData.poolMask !== undefined) {l.layers.mask = l.userData.poolMask;delete l.userData.poolMask;}continue;}
        if (!shown || !(l.intensity > 0)) continue;
        const m = l.matrixWorld.elements, d = Math.hypot(m[12] - cam.x, m[13] - cam.y, m[14] - cam.z);
        cands.push({l, x: m[12], y: m[13], z: m[14], score: l.distance > 0 ? d - l.distance : -Infinity});
      }
      const best = pick(cands, size);
      for (let i = 0; i < size; i++) {
        const p = pool[i], c = best[i];
        if (c) {p.position.set(c.x, c.y, c.z);p.color.copy(c.l.color);p.intensity = c.l.intensity;p.distance = c.l.distance;p.decay = c.l.decay;}
        else p.intensity = 0;
        p.updateMatrixWorld();
      }
      stats.lamps = n;stats.lit = cands.length;stats.shown = best.length;
    }
    return {update, stats, pool};
  }
  return {install, create, pick};
});

/* The sun's shadow map is drawn only when it would look different (issue #242, speed 2).
 * Before, three.js drew the whole shadow map every frame (about 1,300 draw calls at home). Now:
 *   - the shadow box follows the player in steps of GRID metres (snap), so standing or walking slowly it does not move;
 *   - each frame the casters the shadow map would draw are walked (the same choice as three.js: visible, castShadow, inside the
 *     sun's box) and compared with the last drawing: a caster that moved, turned, changed shape, instances or material, came
 *     in or went out means a new drawing; so do a new box position, sun direction, box size or map size;
 *   - and a fresh drawing at least every `every` seconds, in case something changes in a way the walk cannot see.
 * Moving things (your car, other players, doors, lifts, the tram, people) still cast moving shadows: when one of them is in
 * the box, the map is drawn every frame, as before.
 *   pure:    GRID, snap(v, grid), key(x, y, z, dir, reach, size) -> text
 *   browser: create({T, renderer, light, every}) -> {frame(scene, camera, centre {x, y, z}, dir, reach, dt) -> drew?, force(),
 *            stats {frames, draws}}
 * The caller sets renderer.shadowMap.autoUpdate = false (create does) and places the light from centre (snapped) itself.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameShadowCache = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const GRID = 2;
  const snap = (v, grid = GRID) => Math.round(v / grid) * grid;
  const key = (x, y, z, dir, reach, size) => [x, y, z, Math.round(dir.x * 2000), Math.round(dir.y * 2000), Math.round(dir.z * 2000), reach, size].join(',');
  // One number for a world matrix: any move or turn changes it.
  const W = [1, 1.7, 2.3, 0, 3.1, 3.7, 4.3, 0, 5.3, 5.9, 6.7, 0, 7.1, 7.9, 8.3, 0];
  const matrixSum = e => {let t = 0;for (let i = 0; i < 15; i++) if (W[i]) t += e[i] * W[i];return t;};

  function create({T, renderer, light, every = 2}) {
    renderer.shadowMap.autoUpdate = false;
    const seen = new WeakMap(), sm = renderer.shadowMap;
    let stamp = 0, lastCount = -1, lastKey = '', since = 0, forced = true;
    const stats = {frames: 0, draws: 0};
    let dirty = false, count = 0, cam = null, fr = null, why = null;
    function visit(o) {
      if (o.visible === false) return;
      if ((o.isMesh || o.isLine || o.isPoints) && o.castShadow && o.layers.test(cam.layers) && (o.frustumCulled === false || fr.intersectsObject(o))) {
        count++;
        const g = o.geometry, m = o.material, a = g.attributes.position;
        let v = (a ? a.version : 0) + (g.index ? g.index.version * 3 : 0) + g.drawRange.start * 7 + (g.drawRange.count === Infinity ? 0 : g.drawRange.count * 11);
        if (o.isInstancedMesh) v += o.instanceMatrix.version * 13 + o.count * 17;
        if (Array.isArray(m)) for (let i = 0; i < m.length; i++) v += m[i].id * 19 + m[i].version * 23 + i;
        else if (m) v += m.id * 19 + m.version * 23;
        if (o.morphTargetInfluences) for (let i = 0; i < o.morphTargetInfluences.length; i++) v += o.morphTargetInfluences[i] * (29 + i);
        if (o.isSkinnedMesh) dirty = true;// bones: always draw
        const t = matrixSum(o.matrixWorld.elements);
        const r = seen.get(o);
        if (!r) {seen.set(o, {t, v, s: stamp});dirty = true;why = why || o;}
        else {if (r.t !== t || r.v !== v || r.s !== stamp - 1) {dirty = true;why = why || o;}r.t = t;r.v = v;r.s = stamp;}
      }
      const c = o.children;for (let i = 0; i < c.length; i++) visit(c[i]);
    }
    // Call before renderer.render(scene, camera), after the light and its target are placed. Returns whether the map is drawn.
    function frame(scene, camera, centre, dir, reach, dt = 0) {
      stats.frames++;stamp++;since += dt;
      if (!sm.enabled || !light.castShadow) return false;
      const k = key(centre.x, centre.y, centre.z, dir, reach, light.shadow.mapSize.x);
      light.updateMatrixWorld();light.target.updateMatrixWorld();light.shadow.updateMatrices(light);
      cam = camera;fr = light.shadow.getFrustum();dirty = false;count = 0;why = null;
      visit(scene);
      const draw = forced || dirty || count !== lastCount || k !== lastKey || since >= every;
      lastCount = count;lastKey = k;
      if (draw) {sm.needsUpdate = true;forced = false;since = 0;stats.draws++;}
      return draw;
    }
    // why: the first caster that changed in the last frame (for checks)
    return {frame, force() {forced = true;}, stats, get count() {return lastCount;}, get why() {return why;}};
  }
  return {GRID, snap, key, matrixSum, create};
});

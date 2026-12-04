/* The sun's shadow map is drawn only when it would look different, and still things are not drawn again for moving ones
 * (issue #242, speed 2). Before, three.js drew every shadow caster into the shadow map every frame (about 1,300 draw calls at
 * home). Now:
 *   - the shadow box follows the player in steps of GRID metres (snap), so standing or walking slowly it does not move;
 *   - each frame the casters the shadow map would draw are walked (the same choice as three.js: visible, castShadow, inside the
 *     sun's box) and compared with the last frame: a caster that moved, turned, changed shape, instances or material is
 *     "moving" for HOLD seconds after its last change; the others are "still";
 *   - the still casters are drawn into their own map only when that would change: a still caster came, went or started to
 *     move, a moving one stood still for HOLD seconds, the box or the sun moved, or `every` seconds passed;
 *   - the moving casters (your car, people, doors that swing, the tram) are drawn into a second map whenever one of them
 *     changed, and the two maps are joined (the nearer depth of the two, texel by texel) into the map the scene reads. That is
 *     what drawing all casters together gives, so shadows look as before and moving shadows follow every frame.
 *   pure:    GRID, HOLD, snap(v, grid), key(x, y, z, dir, reach, size) -> text, matrixSum(elements)
 *   browser: create({T, renderer, light, every, hold}) -> {frame(scene, camera, centre {x, y, z}, dir, reach, dt) -> what is
 *            drawn ('' | 'moving' | 'all'), force(), stats {frames, draws, all, still, moving}, count, why}
 * The caller places the light from centre (snapped) itself; create sets renderer.shadowMap.autoUpdate = false and wraps
 * renderer.shadowMap.render (three.js calls it inside renderer.render when needsUpdate is set).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameShadowCache = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const GRID = 2, HOLD = 1;
  const snap = (v, grid = GRID) => Math.round(v / grid) * grid;
  const key = (x, y, z, dir, reach, size) => [x, y, z, Math.round(dir.x * 2000), Math.round(dir.y * 2000), Math.round(dir.z * 2000), reach, size].join(',');
  // One number for a world matrix: any move or turn changes it.
  const W = [1, 1.7, 2.3, 0, 3.1, 3.7, 4.3, 0, 5.3, 5.9, 6.7, 0, 7.1, 7.9, 8.3, 0];
  const matrixSum = e => {let t = 0;for (let i = 0; i < 15; i++) if (W[i]) t += e[i] * W[i];return t;};
  // Joins two shadow maps: each texel keeps the nearer depth of the two, copied bit for bit.
  const JOIN_VS = 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}';
  const JOIN_FS = `#include <packing>
    uniform sampler2D a, b; uniform vec2 size;
    void main(){vec2 uv = gl_FragCoord.xy / size;vec4 ta = texture2D(a, uv), tb = texture2D(b, uv);
      gl_FragColor = unpackRGBAToDepth(ta) <= unpackRGBAToDepth(tb) ? ta : tb;}`;

  function create({T, renderer, light, every = 2, hold = HOLD}) {
    const sm = renderer.shadowMap;sm.autoUpdate = false;
    const seen = new WeakMap(), stats = {frames: 0, draws: 0, all: 0, still: 0, moving: 0};
    let now = 0, stamp = 0, lastKey = '', since = 0, forced = true, lastStill = -1, lastMoving = -1, lastCount = -1;
    let cam = null, fr = null, why = null, count = 0, changed = false, stillDirty = false;
    let still = [], moving = [], mode = '', stockNext = false;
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
        const t = matrixSum(o.matrixWorld.elements);
        let r = seen.get(o), moved;
        if (!r) {r = {t, v, s: stamp, ch: now, still: false};seen.set(o, r);moved = true;}
        else {moved = r.t !== t || r.v !== v || r.s !== stamp - 1 || o.isSkinnedMesh === true;r.t = t;r.v = v;r.s = stamp;if (moved) r.ch = now;}
        const isStill = !moved && now - r.ch >= hold;
        if (moved) {changed = true;why = why || o;}
        if (isStill !== r.still) {stillDirty = true;r.still = isStill;}// started to move, or stood still long enough
        (isStill ? still : moving).push(o);
      }
      const c = o.children;for (let i = 0; i < c.length; i++) visit(c[i]);
    }
    // Call before renderer.render(scene, camera), after the light and its target are placed. Returns what is drawn.
    function frame(scene, camera, centre, dir, reach, dt = 0) {
      stats.frames++;stamp++;since += dt;now += dt;
      mode = '';
      if (!sm.enabled || !light.castShadow) return mode;
      const k = key(centre.x, centre.y, centre.z, dir, reach, light.shadow.mapSize.x);
      light.updateMatrixWorld();light.target.updateMatrixWorld();light.shadow.updateMatrices(light);
      cam = camera;fr = light.shadow.getFrustum();why = null;count = 0;changed = false;stillDirty = false;still = [];moving = [];
      visit(scene);
      const all = forced || k !== lastKey || since >= every || stillDirty || still.length !== lastStill;
      if (all) mode = 'all';
      else if (changed || moving.length !== lastMoving || count !== lastCount) mode = 'moving';
      lastKey = k;lastStill = still.length;lastMoving = moving.length;lastCount = count;
      stats.still = still.length;stats.moving = moving.length;
      if (mode) {sm.needsUpdate = true;stats.draws++;if (all) {stats.all++;forced = false;since = 0;}}
      return mode;
    }

    // ---- Drawing: the still casters into one map, the moving ones into another, then the two joined into the light's map.
    const opts = {minFilter: T.NearestFilter, magFilter: T.NearestFilter};
    let stillRT = null, movingRT = null;
    const join = new T.ShaderMaterial({uniforms: {a: {value: null}, b: {value: null}, size: {value: new T.Vector2()}}, vertexShader: JOIN_VS, fragmentShader: JOIN_FS,
      depthTest: false, depthWrite: false, blending: T.NoBlending, toneMapped: false});
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), join);quad.frustumCulled = false;
    const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const sized = (rt, w, h) => rt && rt.width === w && rt.height === h;
    const target = (rt, w, h) => {if (sized(rt, w, h)) return rt;if (rt) rt.dispose();const r = new T.WebGLRenderTarget(w, h, opts);r.texture.name = 'Shadow cache';return r;};
    const orig = sm.render;
    sm.render = function (lights, scene, camera) {
      const sh = light.shadow;
      // a render that wants no shadows (lib.uploadStill's quick upload pass turns needsUpdate off): three.js does nothing
      if (!this.autoUpdate && !this.needsUpdate) return orig.call(this, lights, scene, camera);
      // the first frame (three.js makes the map), or nothing chosen by frame() (deep mode): as three.js does it
      if (stockNext || !mode || !sh.map || lights.indexOf(light) < 0) {if (!sh.map || stockNext) forced = true;stockNext = false;mode = '';return orig.call(this, lights, scene, camera);}
      const others = lights.filter(l => l !== light), real = sh.map, w = real.width, h = real.height;
      const rt = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
      if (!sized(stillRT, w, h)) mode = 'all';// a new map size: the still map is empty
      stillRT = target(stillRT, w, h);movingRT = target(movingRT, w, h);
      if (others.length) {this.needsUpdate = true;orig.call(this, others, scene, camera);}
      const draw = (into, hide) => {for (const o of hide) o.castShadow = false;sh.map = into;this.needsUpdate = true;try {orig.call(this, [light], scene, camera);} finally {sh.map = real;for (const o of hide) o.castShadow = true;}};
      if (mode === 'all') draw(stillRT, moving);
      draw(movingRT, still);
      join.uniforms.a.value = stillRT.texture;join.uniforms.b.value = movingRT.texture;join.uniforms.size.value.set(w, h);
      renderer.setRenderTarget(real);renderer.renderBufferDirect(quadCam, null, quad.geometry, join, quad, null);
      renderer.setRenderTarget(rt, face, level);
      this.needsUpdate = false;mode = '';
    };
    // stock(): the next drawing is three.js's own (all casters at once), to compare with (checks)
    return {frame, force() {forced = true;}, stock() {stockNext = true;sm.needsUpdate = true;}, stats, get count() {return lastCount;}, get why() {return why;},
      maps: () => ({still: stillRT, moving: movingRT})};
  }
  return {GRID, HOLD, snap, key, matrixSum, create};
});

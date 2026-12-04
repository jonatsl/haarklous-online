/* Still things keep their matrices (issue #242, speed 3). three.js recomputes every object's matrix and world matrix every
 * frame (46,000 objects in the game's scene), although almost all of them never move. install(T) changes
 * Object3D.updateMatrixWorld so that an object's matrix is composed again only when its position, rotation or scale changed
 * (a one-number fingerprint of the ten values), and its world matrix only when that or its parent's changed. Moving things
 * (vehicles, doors, people, lifts, the tram) work as before: changing position / rotation / scale is all they need.
 * add() marks the added object, so a thing moved to another parent gets its new world matrix.
 *   install(T) -> true the first time (it patches T.Object3D.prototype once); stats() -> {composed, worlds} since install;
 *   trace(list | null): while a list is given, every object whose matrix is composed is pushed to it (for checks)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SceneMatrices = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  let installed = null;
  const counts = {composed: 0, worlds: 0};let traced = null;
  // position, quaternion and scale in one number (weights chosen so that no ordinary change cancels out)
  const print = o => {const p = o.position, q = o.quaternion, s = o.scale;
    return p.x * 1.0137 + p.y * 1.6180 + p.z * 2.7183 + q._x * 3.1416 + q._y * 4.6692 + q._z * 5.8309 + q._w * 7.3891 + s.x * 11.0723 + s.y * 13.2971 + s.z * 17.9035;};
  function install(T) {
    if (installed === T) return false;
    installed = T;
    const P = T.Object3D.prototype, add = P.add;
    P.updateMatrixWorld = function (force) {
      if (this.matrixAutoUpdate) {
        const h = print(this);
        if (h !== this._mPrint) {this._mPrint = h;this.updateMatrix();counts.composed++;if (traced) traced.push(this);}
      }
      if (this.matrixWorldNeedsUpdate || force) {
        if (this.parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
        this.matrixWorldNeedsUpdate = false;force = true;counts.worlds++;
      }
      const c = this.children;
      for (let i = 0, l = c.length; i < l; i++) {const ch = c[i];if (ch.matrixWorldAutoUpdate === true || force === true) ch.updateMatrixWorld(force);}
    };
    P.add = function (...objects) {
      for (const o of objects) if (o && o !== this && o.isObject3D) o.matrixWorldNeedsUpdate = true;
      return add.apply(this, objects);
    };
    return true;
  }
  return {install, print, stats: () => ({...counts}), trace(list) {traced = list;}};
});

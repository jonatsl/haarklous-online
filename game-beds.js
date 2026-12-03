/* Beds and your spawn point (issue #185: "click on beds to change spawn point similarly to Minecraft").
 * □ beside a bed you may sleep in (the bed in your own flat at Haarklous plass 17A, the beds in a flat you own from "Flats you
 * can buy", the three beds of Rathkes gate flat 501): a short fade, "You slept", and the bed is your spawn point. From then on
 * you start the game there and wake up there after being shot in a mission (the hostage rescue, an Arsenalet mission). □ at the
 * same bed again resets it: you start by the street door of 17A as before. The time of day does not change.
 * Saved in localStorage 'haarklous-spawn-v1' (part of the account progress, game-progress.js): {bed, name, x, y, z, yaw} = the
 * bed's id and name, and where you stood beside it (feet) and which way you looked. A bed that is no longer yours (you sold the
 * flat) is forgotten the next time the game would use it, and you start at the normal place again.
 *
 * Pure (Node-tested): KEY, parse(text) -> spawn | null, distToQuad(pts, x, z), near(beds, p, fwd) -> bed | null,
 *   resolve(saved, owns) -> {spot, drop}, near(beds, p, fwd, reach, see(bed, q)), use(saved, bed, stand) -> {next, action: 'set' | 'reset'}, bedQuad(cx, cz, w, d, rot).
 * GameBeds.create({root, store, apartment, rathkes, homes, mine}) -> {list(), near(p, fwd, see), owns(id), saved(), isSpawn(id),
 *   sleep(bed, stand, done), reset(), current(onLost), fade(text, mid)}
 *   mine() -> the id of the flat you own, null (none), or undefined (not known yet: then a flat's bed is neither used nor forgotten).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameBeds = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-spawn-v1', REACH = .9;
  const fin = v => typeof v === 'number' && isFinite(v);
  function parse(text) {
    let o = null;try {o = JSON.parse(text);} catch {return null;}
    if (!o || typeof o !== 'object' || typeof o.bed !== 'string' || !o.bed || ![o.x, o.y, o.z].every(fin)) return null;
    return {bed: o.bed, name: typeof o.name === 'string' ? o.name : 'your bed', x: o.x, y: o.y, z: o.z, yaw: fin(o.yaw) ? o.yaw : 0};
  }
  // The four corners of a w × d bed at (cx, cz) turned by rot (radians, like a three.js rotation.y).
  function bedQuad(cx, cz, w, d, rot = 0) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
  }
  // Distance from a point to a quad (0 inside); and the nearest point on it.
  function distToQuad(pts, x, z) {
    let inside = false;for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {const a = pts[i], b = pts[j];if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;}
    let best = {d: Infinity, x, z};
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz, u = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)) : 0;
      const px = a[0] + dx * u, pz = a[1] + dz * u, d = Math.hypot(x - px, z - pz);if (d < best.d) best = {d, x: px, z: pz};
    }
    return inside ? {d: 0, x, z} : best;
  }
  // The bed you stand beside (within REACH of its edge, on its floor) and look towards; the nearest if there are two.
  // see(bed, q) (optional): is the way to q, the bed's nearest point, free (no wall between you and a bed in the next room)?
  function near(beds, p, fwd, reach = REACH, see = null) {
    let best = null, bd = Infinity;
    for (const b of beds || []) {
      if (Math.abs(p.feet - b.y) > .6) continue;const q = distToQuad(b.pts, p.x, p.z);if (q.d > reach) continue;
      const dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz);
      if (L > .05 && (dx * fwd.x + dz * fwd.z) / L < .2) continue;// it is behind you or beside you
      if (see && !see(b, q)) continue;
      if (q.d < bd) {bd = q.d;best = b;}
    }
    return best;
  }
  // Where you start or wake: the saved bed while it is yours. owns(id) -> true | false | undefined (not known yet).
  // drop: the bed is no longer yours (or no longer there), so the saved spawn is forgotten.
  function resolve(saved, owns) {
    if (!saved) return {spot: null, drop: false};
    const o = owns(saved.bed);
    return o === true ? {spot: saved, drop: false} : o === false ? {spot: null, drop: true} : {spot: null, drop: false};
  }
  // □ at a bed: sleep there (a new spawn point), or at the bed that is your spawn point already: reset it.
  function use(saved, bed, stand) {
    if (saved && saved.bed === bed.id) return {next: null, action: 'reset'};
    return {next: {bed: bed.id, name: bed.name, x: stand.x, y: stand.y, z: stand.z, yaw: stand.yaw}, action: 'set'};
  }

  function create({root, store = (typeof localStorage !== 'undefined' ? localStorage : null), apartment, rathkes, homes, mine = () => undefined} = {}) {
    // ---- the beds ----
    const fixed = [];
    // Your own flat (Haarklous plass 17A): the apartment's furniture, in world metres (the apartment group is not moved), floor y 0.
    for (const f of (apartment && apartment.proposal && apartment.proposal.furniture) || []) if (f.kind === 'bed') fixed.push({id: `17a-${f.id}`, name: 'your bed at Haarklous plass 17A', y: 0, pts: bedQuad(f.x, f.z, f.width, f.depth, f.rotation || 0)});
    // Rathkes gate flat 501: its door is open, so its three beds are anybody's.
    const flat = rathkes && rathkes.flat, F501 = typeof window !== 'undefined' ? window.GameRathkes501 : null, D501 = typeof window !== 'undefined' ? window.RATHKES_501 : null;
    if (flat && F501 && D501 && flat.toWorld && flat.levels) {
      let k = 0;
      for (const f of D501.furniture || []) {
        if (f.kind !== 'bed') continue;k++;
        const pts = [[-f.w / 2, -f.d / 2], [f.w / 2, -f.d / 2], [f.w / 2, f.d / 2], [-f.w / 2, f.d / 2]].map(([x, z]) => {const [a, b] = F501.pieceToWing(f, x, z), w = flat.toWorld(a, b);return [w.x, w.z];});
        fixed.push({id: `r501-${k}`, name: `a bed in Rathkes gate flat 501 (${f.w > 1.3 ? 'double' : 'single'})`, y: flat.levels.FL, pts});
      }
    }
    // Flats you can buy: the beds of the flats that are built now (you are in or at them).
    const flatBeds = () => homes && homes.built && homes.bedsOf ? [...homes.built.keys()].flatMap(id => homes.bedsOf(id)) : [];
    const list = () => [...fixed, ...flatBeds()];
    function owns(id) {
      if (id.startsWith('17a-') || id.startsWith('r501-')) return fixed.some(b => b.id === id);
      const m = /^flat:(.+):\d+$/.exec(id);if (!m || !homes || !homes.byId || !homes.byId.has(m[1])) return false;
      const mineNow = mine();return mineNow === undefined ? undefined : mineNow === m[1];
    }
    // ---- the saved spawn (read again when the text changes: the account progress may replace it) ----
    let text = null, cache = null;
    const saved = () => {let t = null;try {t = store ? store.getItem(KEY) : null;} catch {}if (t !== text) {text = t;cache = t ? parse(t) : null;}return cache;};
    const write = s => {try {if (!store) return;if (s) store.setItem(KEY, JSON.stringify(s));else store.removeItem(KEY);} catch {}};
    const isSpawn = id => {const s = saved();return !!s && s.bed === id;};
    // ---- the fade ----
    let veil = null, fading = false;
    function fade(words, mid, done) {
      if (!root || typeof document === 'undefined') {if (mid) mid();if (done) done();return;}
      if (!veil) {
        veil = document.createElement('div');veil.id = 'bedFade';
        veil.style.cssText = 'position:absolute;inset:0;background:#05070b;opacity:0;pointer-events:none;transition:opacity .7s ease;z-index:40;display:flex;align-items:center;justify-content:center;color:#e8e2d4;font:600 30px Segoe UI,Arial,sans-serif;letter-spacing:.06em;text-shadow:0 2px 8px #000';
        root.appendChild(veil);
      }
      fading = true;veil.textContent = '';veil.style.opacity = '1';
      setTimeout(() => {if (mid) mid();veil.textContent = words;}, 750);
      setTimeout(() => {veil.style.opacity = '0';}, 2300);
      setTimeout(() => {veil.textContent = '';fading = false;if (done) done();}, 3050);
    }
    function sleep(bed, stand, done) {
      const r = use(saved(), bed, stand);
      if (r.action === 'reset') {write(null);if (done) done(r);return r;}
      write(r.next);fade('You slept', null, () => {if (done) done(r);});return r;
    }
    // The spawn point to use now (null = the normal start); a bed that is no longer yours is forgotten (onLost(name)).
    function current(onLost) {const s = saved(), r = resolve(s, owns);if (r.drop) {write(null);if (onLost) onLost(s.name);}return r.spot;}
    return {list, near: (p, fwd, see) => near(list(), p, fwd, REACH, see), owns, saved, isSpawn, sleep, reset: () => write(null), current, fade, get fading() {return fading;}, fixed};
  }
  return {KEY, REACH, parse, bedQuad, distToQuad, near, resolve, use, create};
});

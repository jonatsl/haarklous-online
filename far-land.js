/* The real ground beyond the map data, coarse (issue #189: the view from Grefsenkollen). far-land-data.js (tools/make-far-land.py)
 * holds Kartverket's terrain model on a 150 m grid over about 35 x 35 km round Oslo, whole metres above sea level, 0 = sea.
 * Surroundings uses it for the land beyond the map data (the fjord with its islands, Bygdøy and Nesodden, Holmenkollen, Nordmarka,
 * Lillomarka, Østmarka), night-lights.js for where the far towns' lights are. Pure, Node-tested (tests/grefsen.test.cjs).
 *   FarLand.decode(raw) -> {x0, s0, x1, s1, step, nx, ns, door, h (Float32Array, m a.s.l.)}
 *   FarLand.height(F, x, s) -> m a.s.l. (bilinear, clamped to the grid)    FarLand.covers(F, x, s)
 *   FarLand.sea(F, x, s) -> true where the nearest cell is sea              FarLand.town(F, x, s) -> 0..1, how built-up the land is
 * Local frame: metres east (x) and south (s) of Haarklous plass 17A, as surroundings-data.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FarLand = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const bytes = b64 => {const bin = atob(b64), out = new Uint8Array(bin.length);for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);return out;};
  function decode(raw) {
    const {nx, ns} = raw, h = new Float32Array(nx * ns), code = bytes(raw.code);
    let k = 0;
    for (let j = 0; j < ns; j++) {
      let v = 0;
      for (let i = 0; i < nx; i++) {
        const b = code[k] > 127 ? code[k] - 256 : code[k];
        if (b === -128) {v = (code[k + 1] | code[k + 2] << 8) << 16 >> 16;k += 3;} else {v += b;k++;}
        h[j * nx + i] = v;
      }
    }
    return {x0: raw.x0, s0: raw.s0, x1: raw.x0 + (nx - 1) * raw.step, s1: raw.s0 + (ns - 1) * raw.step, step: raw.step, nx, ns, door: raw.door, h};
  }
  const covers = (F, x, s) => x >= F.x0 && x <= F.x1 && s >= F.s0 && s <= F.s1;
  function height(F, x, s) {
    const fi = Math.min(F.nx - 1.001, Math.max(0, (x - F.x0) / F.step)), fj = Math.min(F.ns - 1.001, Math.max(0, (s - F.s0) / F.step)), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, n = F.nx, h = F.h;
    return h[j * n + i] * (1 - u) * (1 - v) + h[j * n + i + 1] * u * (1 - v) + h[(j + 1) * n + i] * (1 - u) * v + h[(j + 1) * n + i + 1] * u * v;
  }
  function sea(F, x, s) {
    if (!covers(F, x, s)) return false;
    return F.h[Math.round((s - F.s0) / F.step) * F.nx + Math.round((x - F.x0) / F.step)] === 0;
  }
  // How built-up the land is (for the colour of the far land and the number of far lights): Oslo fills the low ground round the
  // inner fjord and climbs the slopes (Holmenkollen's houses reach about 300 m); above that the forests (Nordmarka, Lillomarka,
  // Østmarka) are dark. A soft step on height, a little lower far from the centre.
  function town(F, x, s) {
    if (!covers(F, x, s) || sea(F, x, s)) return 0;
    const h = height(F, x, s), d = Math.hypot(x + 600, s - 2500), top = 340 - Math.min(90, d / 160);
    return Math.max(0, Math.min(1, (top - h) / 190));
  }
  return {decode, height, covers, sea, town};
});

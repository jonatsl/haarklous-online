/* More map regions in the west's tile format (issue #245): the north and north-west (north-data.js, window.MAP_NORTH), the
 * east (east-data.js, window.MAP_EAST) and the fjord (fjord-data.js, window.MAP_FJORD: Fornebu's south, Snarøya, Huk), made by tools/make-west.py --region <name>. Each region's tiles join window.WEST after
 * the west's own tiles (and after the regions before it), so one system builds them all (west-world.js: a tile is built when
 * the player comes near and dropped again when far) and the old tile numbers never move.
 * MapRegions.join(W, R, name): R's tiles get `region` (the region's name), `nameBase` (where R's street names start in
 *   W.names) and `atlas` (the high view's map texture they are painted into: one per part of the region); R's names, place
 *   names, stations, landmarks and named spots (`spots`: museums, beaches, runways, big car parks, stadiums; data for later
 *   features, not drawn) are added to W's; `atlasM` (metres a pixel of that texture) comes from R.atlasM. W.regions lists [{name, from, to}] (tile numbers).
 * MapRegions.joinAll(root): joins every MAP_<NAME> of NAMES found on root into root.WEST (once). In the page this runs when
 *   the file loads; Node tools and tests call it themselves.
 * MapRegions.westOnly(W): a view of W with only the west's own tiles (the west's parked vehicles are planned on it, so their
 *   numbers do not move).
 * MapRegions.PARKING: the lists of parked vehicles after the west's (window.MAP_PARKING_<name>), in their numbering order: each
 *   region's, then FILL (the west's fjord pieces filled in later, issue #245: Fornebu, Snarøya, Bygdøy; fill-parking-data.js).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MapRegions = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const NAMES = ['NORTH', 'EAST', 'FJORD'];// (the order of tools/map_regions.py ORDER after the west)
  const PARKING = [...NAMES, 'FILL'];// (a new list goes at the end, so no vehicle number moves)
  const SAME = ['step', 'q', 'pad', 'door', 'seaRel'];
  function join(W, R, name) {
    if (!W || !R || R.joinedTo === W) return W;
    for (const k of SAME) if (R[k] !== W[k]) throw new Error(`map region ${name}: ${k} ${R[k]} differs from the west's ${W[k]}`);
    for (const k of ['roadKinds', 'areaKinds', 'kinds']) if (JSON.stringify(R[k]) !== JSON.stringify(W[k])) throw new Error(`map region ${name}: ${k} differ from the west's`);
    if (!W.regions) W.regions = [{name: 'west', from: 0, to: W.tiles.length}];
    const base = W.names.length, from = W.tiles.length, rects = R.rects || [];
    W.names.push(...R.names);
    for (const t of R.tiles) {
      const mx = (t.x0 + t.x1) / 2, ms = (t.s0 + t.s1) / 2, r = rects.findIndex(q => mx >= q[0] && mx <= q[2] && ms >= q[1] && ms <= q[3]);
      t.region = name;t.nameBase = base;t.atlas = name + ':' + Math.max(0, r);if (R.atlasM) t.atlasM = R.atlasM[Math.max(0, r)];W.tiles.push(t);
    }
    W.landmarks.push(...(R.landmarks || []));W.places.push(...(R.places || []));W.stations.push(...(R.stations || []));if (R.spots) (W.spots || (W.spots = [])).push(...R.spots);
    W.regions.push({name, from, to: W.tiles.length});
    R.joinedTo = W;return W;
  }
  function joinAll(root) {
    const W = root && root.WEST;if (!W) return null;
    for (const n of NAMES) if (root['MAP_' + n]) join(W, root['MAP_' + n], n.toLowerCase());
    return W;
  }
  function westOnly(W) {
    const r = W.regions && W.regions[0];if (!r || r.to === W.tiles.length) return W;
    return {...W, tiles: W.tiles.slice(0, r.to), regions: [r]};
  }
  // The region a tile belongs to ('west' for the west's own).
  const regionOf = t => t.region || 'west';
  if (typeof document !== 'undefined' && typeof window !== 'undefined') joinAll(window);
  return {NAMES, PARKING, join, joinAll, westOnly, regionOf};
});

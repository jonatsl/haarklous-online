// The west's flats for sale (issue #219): five, one each in Majorstuen, Frogner, Skøyen, Jar and Bekkestua, on a west building
// inside its tile, cut into it before the tile is built (W.placeCuts, as the walk-in places), and sold by the same rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
globalThis.window = globalThis;
require('../west-data.js');
require('../surroundings-data.js');require('../game-shops.js');
const W = window.WEST, WT = require('../west-tiles.js'), GH = require('../game-homes.js'), GS = window.GameShops, ALL = require('../homes-data.js');
const WEST = ALL.filter(h => h.k === 'city' && h.d === 'west');
const inRing = (p, r) => {let c = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;return c;};
const mapAt = (h, u, v) => [h.o[0] + u * Math.cos(h.r) + v * Math.sin(h.r), h.o[1] - u * Math.sin(h.r) + v * Math.cos(h.r)];

test('five west flats, one in each named area, with their own ids, addresses and prices', () => {
  assert.equal(WEST.length, 5);
  assert.deepEqual(WEST.map(h => h.id), ['w01', 'w02', 'w03', 'w04', 'w05']);
  assert.deepEqual(WEST.map(h => h.hood), ['Majorstuen', 'Frogner', 'Skøyen', 'Jar', 'Bekkestua']);
  for (const h of WEST) {
    assert.ok(GH.STYLES[h.style] && ['band', 'studio'].includes(h.plan), h.id);
    assert.ok(h.street && h.no && h.price % 100 === 0 && h.price >= 1500 && h.price <= 45000, `${h.id}: ${h.street} ${h.no} ${h.price} kr`);
    assert.ok(h.n >= 2 && h.n <= h.storeys, `${h.id}: floor ${h.n} of ${h.storeys}`);
    assert.match(h.b, /^\d+:\d+$/);
  }
  // Frogner costs more a m² than Jar
  const per = h => h.price / h.area;assert.ok(per(WEST[1]) > per(WEST[3]));
});

test('each west flat lies in its building, 25 m inside its tile, and its hall is cut in before the tile is built', () => {
  const west = {W: {...W, placeCuts: {}}, WT};
  const prep = GH.prepare([], GS.notchFor, ALL, west);
  for (const h of WEST) {
    const pr = prep.get(h.id);assert.ok(pr && pr.west, `${h.id}: prepared`);
    const [k, i] = h.b.split(':').map(Number), t = W.tiles[k], b = WT.decode(W, t).buildings[i];
    for (const [x, s] of b.ring) assert.ok(x > t.x0 + 24 && x < t.x1 - 24 && s > t.s0 + 24 && s < t.s1 - 24, `${h.id}: the building is 25 m inside tile ${k}`);
    // the flat (with its walls) inside the building's outline after the notch, the street wall its facade
    for (let u = -.27; u <= h.W + .27 + 1e-9; u += .27) for (let v = h.vb - .27; v <= h.vf + 1e-9; v += .27) assert.ok(inRing(mapAt(h, u, v), pr.b.ring), `${h.id}: ${u.toFixed(1)}, ${v.toFixed(1)} outside`);
    assert.ok(!inRing(mapAt(h, h.W / 2, h.vf + .8), pr.b.ring), `${h.id}: the street wall is the facade`);
    // the cut the tile applies when it is decoded (west-world.js)
    const cut = (west.W.placeCuts[k] || []).find(c => c.i === i);assert.ok(cut && cut.flat === h.id && cut.ring === pr.b.ring, `${h.id}: W.placeCuts`);
    // the hall: inside the notch's outline is outside the building
    const door = [(h.hall.p0[0] + h.hall.p1[0]) / 2, (h.hall.p0[1] + h.hall.p1[1]) / 2], m = mapAt(h, 0, 1), o = mapAt(h, 0, 0), n = [m[0] - o[0], m[1] - o[1]];
    assert.ok(!inRing([door[0] - n[0] * 1.5, door[1] - n[1] * 1.5], pr.b.ring), `${h.id}: the hall is cut out of the building`);
  }
  // no flat on a building a walk-in place has cut
  const places = require('../places-data.js').west || [];
  for (const h of WEST) assert.ok(!places.some(r => `${r[15]}:${r[6]}` === h.b), `${h.id}: a place's building`);
});

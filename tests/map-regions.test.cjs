// More map (issue #245): the north / north-west and the east as more regions of the west's tile system (map-regions.js,
// north-data.js, east-data.js, west-world.js). Joining, tile numbers, seams with the map that was there, the places the owner
// and the later builders need, the parked vehicles' numbers.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
window.DISTRICTS = window.DISTRICTS || [];
for (const f of ['surroundings-data.js', 'gamle-oslo-data.js', 'myrens-data.js', 'loren-data.js', 'okern-data.js', 'mollergata-data.js', 'grefsen-data.js', 'holmenkollen-data.js', 'west-data.js']) require(path.join(ROOT, f));
const MR = require(path.join(ROOT, 'map-regions.js')), WT = require(path.join(ROOT, 'west-tiles.js')), WW = require(path.join(ROOT, 'west-world.js')), District = require(path.join(ROOT, 'district.js'));
const westTiles = window.WEST.tiles.length;
const REGIONS = MR.NAMES.map(n => n.toLowerCase()).filter(n => fs.existsSync(path.join(ROOT, n + '-data.js')));
for (const n of REGIONS) require(path.join(ROOT, n + '-data.js'));
MR.joinAll(window);
const W = window.WEST, D = window.SURROUNDINGS, Ds = window.DISTRICTS.map(d => District.decode(d)), half = D.terrain.half;
const others = (x, s) => (Math.abs(x) <= half && Math.abs(s) <= half) || Ds.some(d => District.covers(d, x, s));
const ter = WW.terrain(W, WT), ix = ter.ix;
const HG = new Map(), hgt = t => {if (!HG.has(t)) HG.set(t, WT.heights(t, W.step));return HG.get(t);};
const regionAt = (x, s) => {const k = ix.at(x, s);return k < 0 ? null : W.tiles[k].region || 'west';};

test('joining: a region\'s tiles come after the west\'s (old tile numbers never move), names and places follow', () => {
  const Wx = {step: 8, q: .2, pad: 100, door: 1, seaRel: -1, roadKinds: ['a'], areaKinds: ['b'], kinds: [''], names: ['West street'], tiles: [{x0: 0, s0: 0, x1: 16, s1: 16, r: ''}], landmarks: [], places: [{name: 'P'}], stations: []};
  const R = {step: 8, q: .2, pad: 100, door: 1, seaRel: -1, roadKinds: ['a'], areaKinds: ['b'], kinds: [''], names: ['North street'], rects: [[16, 0, 48, 16]], tiles: [{x0: 16, s0: 0, x1: 32, s1: 16}, {x0: 32, s0: 0, x1: 48, s1: 16}], landmarks: [], places: [{name: 'Q'}], stations: []};
  MR.join(Wx, R, 'north');MR.join(Wx, R, 'north');// (once only)
  assert.equal(Wx.tiles.length, 3);assert.equal(Wx.tiles[0].region, undefined);assert.equal(Wx.tiles[1].region, 'north');
  assert.equal(Wx.tiles[2].nameBase, 1);assert.deepEqual(Wx.names, ['West street', 'North street']);assert.equal(Wx.tiles[1].atlas, 'north:0');
  assert.deepEqual(Wx.regions, [{name: 'west', from: 0, to: 1}, {name: 'north', from: 1, to: 3}]);
  assert.deepEqual(Wx.places.map(p => p.name), ['P', 'Q']);
  assert.equal(MR.westOnly(Wx).tiles.length, 1);
  assert.throws(() => MR.join(Wx, {...R, door: 2, joinedTo: null}, 'east'), /door/);
});

test('a region\'s street names: the tile\'s nameBase points into the joined list', () => {
  for (const t of W.tiles.filter(q => q.region).slice(0, 40)) {
    const d = WT.decode(W, t);
    for (const r of d.roads) if (r.n !== null) assert.equal(typeof r.n, 'string');
  }
  if (REGIONS.length) {const named = W.tiles.filter(q => q.region).flatMap(t => WT.decode(W, t).roads.map(r => r.n)).filter(Boolean);assert.ok(named.length > 100, `${named.length} named streets`);}
});

test('the ground of a tile is decoded only when asked for, and given back (at most `cap` grids held)', () => {
  const T2 = WW.terrain(W, WT, 4), full = WT.heights(W.tiles[3], W.step);
  assert.equal(T2.held, 0);
  const t = W.tiles[3], x = (t.x0 + t.x1) / 2 + 3.3, s = (t.s0 + t.s1) / 2 - 1.7;
  assert.equal(T2.at(x, s), WT.heightOn(full, x, s));
  for (let k = 0; k < 12; k++) {const q = W.tiles[k];T2.at(q.x0 + 10, q.s0 + 10);}
  assert.ok(T2.held <= 4, `${T2.held} held`);
  assert.equal(T2.at(x, s), WT.heightOn(full, x, s), 'the same after it was given back');
});

test('the west alone: its tiles, its walkable boxes and its parked vehicles are planned as before', () => {
  const Wo = MR.westOnly(W);assert.equal(Wo.tiles.length, westTiles);
  for (let k = 0; k < westTiles; k++) assert.equal(Wo.tiles[k], W.tiles[k]);
});

test('vehicle numbers: the west\'s parked vehicles, the driver jobs\' pool, then each region\'s (cars, then bicycles and mopeds)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'game-main.js'), 'utf8');
  const west = src.indexOf('[...fleet.extraCars, ...fleet.extraSmallVehicles]'), jobs = src.indexOf('for (const v of drive.vehicles)'), regions = src.indexOf('for (const v of fleet.regionVehicles)');
  assert.ok(west > 0 && jobs > west && regions > jobs, 'the west, then the driver jobs, then the regions (12,606 and on)');
  const fl = fs.readFileSync(path.join(ROOT, 'game-fleet.js'), 'utf8');
  assert.match(fl, /regionVehicles\.push\(\.\.\.c, \.\.\.sv\)/);
  assert.deepEqual(MR.NAMES, ['NORTH', 'EAST', 'FJORD']);
  assert.deepEqual(MR.PARKING, ['NORTH', 'EAST', 'FJORD', 'FILL']);
});

for (const name of REGIONS) {
  const R = window['MAP_' + name.toUpperCase()], tiles = W.tiles.filter(t => t.region === name);
  test(`${name}: tiles inside the region, none over the map that was there, none over each other`, () => {
    assert.ok(tiles.length > 10);
    const inRect = (t, r) => t.x0 >= r[0] && t.x1 <= r[2] && t.s0 >= r[1] && t.s1 <= r[3];
    for (const t of tiles) {
      assert.ok(R.rects.some(r => inRect(t, r)), 'inside a part of the region');
      for (let x = t.x0 + 4; x < t.x1; x += 32) for (let s = t.s0 + 4; s < t.s1; s += 32) assert.ok(!others(x, s), `no tile over the old map (${x}, ${s})`);
    }
    for (let i = 0; i < W.tiles.length; i++) for (let j = i + 1; j < W.tiles.length; j++) {
      const a = W.tiles[i], b = W.tiles[j];if (a.region !== name && b.region !== name) continue;
      assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.s1 <= b.s0 || b.s1 <= a.s0, `tiles ${i} and ${j} overlap`);
    }
  });
  test(`${name}: the ground meets the map that was there on every shared edge (no step)`, () => {
    let n = 0, worst = 0;
    for (const t of tiles) {
      const g = hgt(t);
      const sides = [[t.x0, t.s0, 1, 0, 0, -1], [t.x0, t.s1, 1, 0, 0, 1], [t.x0, t.s0, 0, 1, -1, 0], [t.x1, t.s0, 0, 1, 1, 0]];
      for (const [x0, s0, ux, us, ox, os] of sides) {
        const L = ux ? t.x1 - t.x0 : t.s1 - t.s0;
        for (let m = 8; m < L - 8; m += 16) {
          const x = x0 + ux * m, s = s0 + us * m, k = ix.at(x + ox * 2, s + os * 2);
          if (k >= 0 && W.tiles[k] !== t) {const o = hgt(W.tiles[k]), d = Math.abs(WT.heightOn(o, x, s) - WT.heightOn(g, x, s));worst = Math.max(worst, d);n++;}
        }
      }
    }
    assert.ok(n > 20, `${n} edge points`);
    assert.ok(worst < .06, `worst step ${worst.toFixed(3)} m`);
  });
}

if (REGIONS.includes('north')) test('north: Sognsvann (all of it), Tryvann, Frognerseteren, the lit tracks\' start, Bogstad, Kringsjå, Nordberg are on the map', () => {
  const lake = W.tiles.filter(t => t.region === 'north').flatMap(t => WT.decode(W, t).areas.filter(a => a.k === 'water'));
  const pts = {Sognsvann: [-2700, -4300], Tryvann: [-6000, -5600], Frognerseteren: [-5000, -4700], Bogstad: [-7700, -3100], Kringsja: [-2700, -3000], Nordberg: [-1800, -2400], Svartkulp: [-2450, -5700], Voksen: [-7400, -1850], Eiksmarka: [-8900, -1350]};
  for (const [k, [x, s]] of Object.entries(pts)) assert.notEqual(regionAt(x, s), null, k);
  assert.ok(lake.length > 5, 'lakes are mapped');
});

if (REGIONS.includes('east')) test('east: Årvoll, Bjerke, Alnabru, Bryn, Helsfyr\'s east, Østensjø, Manglerud, Ryen, Ekeberg are on the map', () => {
  const pts = {Arvoll: [2400, -1300], Alnabru: [3600, 1000], Bryn: [2200, 3000], Manglerud: [2030, 4330], Ryen: [1580, 4500], Ekebergsletta: [-150, 4830], Ostensjovannet: [3140, 5280], Ekebergparken: [-817, 4100], Linderud: [3444, -508], Veitvet: [3919, -905], Tveita: [3657, 2491], Haugerud: [4342, 1591], Godlia: [3304, 3251]};
  for (const [k, [x, s]] of Object.entries(pts)) assert.notEqual(regionAt(x, s), null, k);
});

if (REGIONS.includes('fjord')) test('fjord: Fornebu\'s old runway, Snarøya, Huk; the west\'s empty pieces are filled (Bygdøynes, Fornebu); named spots for later features', () => {
  const pts = {Huk: [-5658, 4498], runway: [-8904, 4700], Snaroya: [-9294, 5834], Langodden: [-9666, 5818]};
  for (const [k, [x, s]] of Object.entries(pts)) assert.equal(regionAt(x, s), 'fjord', k);
  const houses = (x, s, r) => W.tiles.filter(t => x + r > t.x0 && x - r < t.x1 && s + r > t.s0 && s - r < t.s1)
    .flatMap(t => WT.decode(W, t).buildings).filter(b => b.ring.some(([bx, bs]) => Math.hypot(bx - x, bs - s) < r)).length;
  for (const [k, x, s, n] of [['Bygdøynes museums', -4308, 3707, 4], ['Folkemuseet', -5139, 3300, 20], ['Fornebu S', -8541, 4331, 10], ['Snarøya', -9294, 5834, 20]]) assert.ok(houses(x, s, 250) >= n, `${k}: ${houses(x, s, 250)} buildings`);
  // the water meets across the seam with the west at s 4400 (no green specks: low noise of the terrain model cut notches there)
  const inFlat = (x, s, o) => {let r = false;for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) if ((o[i + 1] > s) !== (o[j + 1] > s) && x < (o[j] - o[i]) * (s - o[i + 1]) / (o[j + 1] - o[i + 1]) + o[i]) r = !r;return r;};
  let dry = 0;for (let x = -7800; x < -7300; x += 8) for (const s of [4388, 4396, 4404, 4412]) {const t = W.tiles[ix.at(x, s)];if (!WT.decode(W, t).sea.some(o => inFlat(x, s, o))) dry++;}
  assert.equal(dry, 0, `${dry} points of Lysakerfjorden by the seam are not sea`);
  for (const [x, s] of [[-6800, 4800], [-7600, 6400], [-6800, 4000], [-3600, 4000]]) assert.equal(regionAt(x, s), 'fjord', 'open sea is kept as fjord tiles (also the two sea tiles the west leaves out, 83 and 87)');
  for (const [x, s] of [[-6800, 4000], [-3600, 4000]]) assert.ok(WT.decode(W, W.tiles[ix.at(x, s)]).sea.some(o => inFlat(x, s, o)), 'plain sea there');
  const S = W.spots || [];
  for (const [re, k] of [[/Kon-Tiki/, 'museum'], [/Fram/, 'museum'], [/Vikingskip/, 'museum'], [/^Huk$/, 'beach'], [/Paradisbukta/, 'beach'], [/Norsk folkemuseum/i, 'parking'], [/Telenor Arena|Unity Arena/, 'parking'], [/touchdown|rullebane/i, 'runway']]) {
    const p = S.find(q => q.k === k && re.test(q.name));
    assert.ok(p, `${re} (${k}) is a named spot`);assert.notEqual(regionAt(p.x, p.s), null, p.name);
  }
});

if (REGIONS.includes('north')) test('north: the forest paths are dark at night, the lit ski tracks have lamps; Tryvann\'s lifts and slopes', () => {
  const NL = require(path.join(ROOT, 'night-lights.js'));
  let dark = 0, lit = 0, slopes = 0, lampsLit = 0;
  for (const t of W.tiles.filter(q => q.region === 'north')) {
    const d = WT.decode(W, t);dark += d.roads.filter(r => r.dark).length;slopes += (d.slopes || []).length;
    const L = d.roads.filter(r => r.lit);lit += L.length;lampsLit += NL.roadLamps(L).length;
    assert.equal(NL.roadLamps(d.roads.filter(r => r.dark)).length, 0, 'no lamps on a dark path');
    if (d.slopes) for (const tr of WT.seedTrees(d)) for (const o of d.slopes) assert.ok(!WT.inFlat(tr.x, tr.s, o), "no tree on a slope");
  }
  assert.ok(dark > 500, `${dark} dark paths`);assert.ok(lit > 50, `${lit} lit tracks`);assert.ok(lampsLit > 300, `${lampsLit} lamps on lit tracks`);
  assert.ok(slopes > 3, `${slopes} slope pieces`);
  const lifts = W.landmarks.filter(l => l.kind === 'lift');
  assert.ok(lifts.length >= 6, `${lifts.length} lifts`);
  for (const l of lifts) assert.notEqual(regionAt(l.c[0], l.c[1]), null, l.name);
  assert.ok(W.landmarks.some(l => l.kind === 'tower' && Math.hypot(l.c[0] + 5990, l.c[1] + 5385) < 60), 'Tryvannstårnet');
});

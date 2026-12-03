// Flats you can buy (issue #106): the list of flats, their layout (every room can be walked to), who may buy, and the server's rules.
// The 50 city flats (issue #199): real buildings, the street door and its hall, the flat on its floor, plans and prices.
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.window = globalThis;
const C = require('../walk-collision.js');
require('../stairwell.js');
require('../surroundings-data.js');
const S = globalThis.Stairwell, D = window.SURROUNDINGS, ALL = require('../homes-data.js'), GH = require('../game-homes.js');
const HOMES = ALL.filter(h => !h.k), CITY = ALL.filter(h => h.k === 'city' && h.d !== 'west');// the stair-tower flats; the city flats (the west's: west-flats.test.cjs)
const rect = ([x0, z0, x1, z1]) => [{x: x0, z: z0}, {x: x1, z: z0}, {x: x1, z: z1}, {x: x0, z: z1}];

test('the list: two flats on each of the four floors of the eight stair towers, each its own', () => {
  assert.equal(HOMES.length, 64);
  assert.equal(new Set(HOMES.map(h => h.id)).size, 64);
  assert.equal(D.enterable.length, 8);
  for (let t = 0; t < 8; t++) for (let n = 1; n <= 4; n++) for (const side of [-1, 1]) {
    const h = HOMES.find(h => h.t === t && h.n === n && h.side === side);assert.ok(h, `tower ${t} floor ${n} side ${side}`);
    assert.equal(h.id, `b${t}-${n}${side < 0 ? 'L' : 'R'}`);assert.equal(h.unit, `H0${n}0${side < 0 ? 1 : 2}`);
    assert.ok(h.W >= 3.6 && h.W <= 7.2 && h.vf - h.vb >= 9 && h.vf - h.vb <= 12.4, `${h.id} ${h.W} × ${h.vf - h.vb}`);
    assert.equal(h.area, Math.round(h.W * (h.vf - h.vb)));assert.equal(h.rooms, h.W >= 6.4 ? 3 : 2);
    assert.ok(h.price >= 4000 && h.price <= 12000 && h.price % 100 === 0, `${h.id} costs ${h.price}`);
    assert.ok(h.street && h.stair === 'ABCDEFGH'[t]);
  }
  // Higher up costs more; a bigger flat on the same floor costs more.
  for (const h of HOMES) {const up = HOMES.find(o => o.t === h.t && o.side === h.side && o.n === h.n + 1);if (up) assert.ok(up.price > h.price, `${up.id} > ${h.id}`);}
  assert.ok(HOMES.find(h => h.id === 'b5-2L').price > HOMES.find(h => h.id === 'b7-2L').price);
});

test('the flat module measures the stair tower as stairwell.js does', () => {
  for (const k of ['XL', 'XA', 'STOREY', 'TOP', 'DOOR_H']) assert.equal(GH[k], S[k], k);
  assert.deepEqual(GH.DOOR, S.DOOR);
  for (let n = 1; n <= 4; n++) assert.equal(GH.levelY(n), S.levelY(n));
});

test('each flat lies inside its building, with the street wall on the building\'s facade', () => {
  const inPoly = (x, z, o) => {let c = false;for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > z) !== (o[j][1] > z) && x < (o[j][0] - o[i][0]) * (z - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;return c;};
  for (const h of HOMES.filter(h => h.n === 1)) {
    const e = D.enterable[h.t], b = D.buildings[e.b], c = Math.cos(e.rot), s = Math.sin(e.rot), outline = [];
    for (let i = 0; i < b.r.o.length; i += 2) {const dx = b.r.o[i] - e.x, dz = b.r.o[i + 1] - e.s;outline.push([dx * c - dz * s, dx * s + dz * c]);}
    const [x0, z0, x1, z1] = GH.solids(h).floor;
    for (let x = x0; x <= x1; x += .25) for (const z of [z0 - .25, z1 + .25]) assert.ok(inPoly(x, z, outline), `${h.id}: ${x.toFixed(2)}, ${z.toFixed(2)} is outside the building`);
    for (let z = z0; z <= z1; z += .25) assert.ok(inPoly(h.side < 0 ? x0 - .2 : x1 + .2, z, outline), `${h.id}: the party wall at z ${z.toFixed(2)}`);
    assert.ok(!inPoly((x0 + x1) / 2, z1 + .5, outline), `${h.id}: the street wall is the facade`);
  }
});

// A walk world for one stair tower with all its flats (tower coordinates): the tower, the flats, and the building as one
// solid block with the flats hollowed out of it, as in the game.
function towerWorld(t) {
  const mine = HOMES.filter(h => h.t === t), floors = [...S.floors(false, mine)], obstacles = [...S.obstacles(false, 3.35, mine)], voids = [];
  for (const h of mine) {
    const y = GH.levelY(h.n), sh = GH.solids(h);
    floors.push({name: `Flat ${h.id}`, points: rect(sh.floor), y, ceilingHeight: GH.CEIL});
    for (const v of sh.voids) voids.push({points: rect(v), minY: y - .05, maxY: y + GH.CEIL});
    for (const k of sh.blocks) obstacles.push({points: rect(k.r), minY: y + k.y0, maxY: y + k.y1});
  }
  // The building: everything round the tower (the tower itself is a notch in it, x -1.45..1.665, z 4.9..11.12).
  obstacles.push({points: [{x: -12, z: -6}, {x: 12, z: -6}, {x: 12, z: 10.32}, {x: 1.665, z: 10.32}, {x: 1.665, z: 4.9}, {x: -1.45, z: 4.9}, {x: -1.45, z: 10.32}, {x: -12, z: 10.32}], minY: -12, maxY: 6, voids});
  return C.createWorld({floors, obstacles, radius: .18});
}
// Every place you can walk to from `start` without leaving the height `y` (a 0.12 m grid).
function reach(world, start, y) {
  const G = .12, key = (i, j) => i * 4096 + j, seen = new Set(), todo = [[Math.round(start.x / G), Math.round(start.z / G)]], out = [];
  while (todo.length) {
    const [i, j] = todo.pop(), k = key(i + 2000, j + 2000);if (seen.has(k)) continue;seen.add(k);
    const p = {x: i * G, z: j * G};if (!C.canStand(world, p, 1.65, y)) continue;
    const s = C.supportAt(world, p, y);if (!s || Math.abs(s.y - y) > .01) continue;
    out.push(p);todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  return out;
}

test('from the landing you walk through the door into every room of every flat, and nowhere else', () => {
  for (let t = 0; t < 8; t++) {
    const world = towerWorld(t);
    for (const n of [1, 3]) {
      const y = GH.levelY(n), cells = reach(world, {x: .1, z: 5.83}, y);
      for (const h of HOMES.filter(h => h.t === t && h.n === n)) {
        const P = GH.plan(h), wall = h.side < 0 ? GH.XL : GH.XA, uv = p => ({u: (p.x - wall) * h.side, v: p.z});
        const inFlat = cells.map(uv).filter(q => q.u > 0 && q.u < h.W && q.v > h.vb && q.v < h.vf);
        for (const r of P.rooms) {
          const got = inFlat.filter(q => q.u > r.u0 && q.u < r.u1 && q.v > r.v0 && q.v < r.v1).length, all = (r.u1 - r.u0) * (r.v1 - r.v0) / (.12 * .12);
          assert.ok(got > all * .25, `${h.id}: ${r.name} – only ${got} of about ${Math.round(all)} places can be walked to`);
        }
        // Nobody walks out through a wall: every reachable place is on the landing, in the doorway or in a flat of this floor.
      }
      for (const p of cells) {
        const inTower = p.x > -1.45 && p.x < 1.665 && p.z > 4.9 && p.z < 11.12;
        const inAFlat = HOMES.some(h => h.t === t && h.n === n && (() => {const [x0, z0, x1, z1] = GH.solids(h).floor;return p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1;})());
        assert.ok(inTower || inAFlat, `tower ${t} floor ${n}: reached ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
      }
    }
  }
});

test('the building stays solid outside the flats, and between the storeys', () => {
  const world = towerWorld(0), h = HOMES.find(h => h.id === 'b0-2L'), [x0, z0, x1, z1] = GH.solids(h).floor, mid = {x: (x0 + x1) / 2, z: 8.6};
  assert.ok(C.canStand(world, mid, 1.65, GH.levelY(2)), 'in the living room');
  assert.ok(C.hitsSolid(world, mid, GH.levelY(2) + GH.CEIL + .05, GH.levelY(2) + GH.CEIL + .2), 'the slab above the flat is solid');
  assert.ok(C.hitsSolid(world, {x: x0 - 1, z: 8.6}, GH.levelY(2) + .5, GH.levelY(2) + 1.5), 'the neighbour beyond the party wall is solid');
  assert.ok(!C.hitsSolid(world, mid, GH.levelY(2) + .5, GH.levelY(2) + 1.5), 'the room itself is hollow');
});

test('layout: doorways are wide enough, furniture stays in the flat and out of the doorways', () => {
  for (const h of HOMES.filter(h => h.n === 1)) {
    const P = GH.plan(h);
    assert.equal(P.rooms.length, h.rooms + 2 + 1 - 1, `${h.id}: hall, bathroom, ${h.rooms - 1} bedroom(s), living room`);
    for (const w of P.walls) for (const [a, b] of w.gaps) assert.ok(b - a >= .75, `${h.id} ${w.name}: a ${(b - a).toFixed(2)} m doorway`);
    for (const f of P.furniture) {
      assert.ok(f.u0 >= GH.LIN - 1e-9 && f.u1 <= h.W + 1e-9 && f.v0 >= h.vb - 1e-9 && f.v1 <= h.vf + 1e-9 && f.u1 > f.u0 && f.v1 > f.v0 && f.y1 > f.y0 && f.y1 <= GH.CEIL, `${h.id}: ${f.name} ${JSON.stringify(f)}`);
      // Not across the entrance (u 0–1 m in front of the door).
      if (f.solid) assert.ok(!(f.u0 < 1 && f.v0 < GH.DOOR.z1 && f.v1 > GH.DOOR.z0), `${h.id}: ${f.name} blocks the entrance`);
    }
    assert.ok(P.windows.filter(w => w.wall === 'front').length >= 2 && P.windows.filter(w => w.wall === 'back').length === h.rooms - 1);
    for (const w of P.windows) assert.ok(w.a0 > .1 && w.a1 < h.W - .05 && w.a1 - w.a0 >= .8, `${h.id}: window ${JSON.stringify(w)}`);
  }
});

test('who may buy: an account, enough money, a flat nobody owns, and only one flat each', () => {
  const home = HOMES.find(h => h.id === 'b2-3R'), user = {id: 'u1', name: 'Kari'}, free = {owners: {}, mine: null};
  assert.equal(GH.status(home.id, free), 'sale');
  assert.equal(GH.canBuy({home, reg: free, money: home.price, user, online: true}), '');
  assert.match(GH.canBuy({home, reg: free, money: home.price, user, online: false}), /online/);
  assert.match(GH.canBuy({home, reg: free, money: home.price, user: null, online: true}), /Log in/);
  assert.match(GH.canBuy({home, reg: free, money: home.price - 1, user, online: true}), /You need/);
  const taken = {owners: {[home.id]: 'Ola'}, mine: null};
  assert.equal(GH.status(home.id, taken), 'taken');assert.match(GH.canBuy({home, reg: taken, money: 1e6, user, online: true}), /Ola owns this flat/);
  const mine = {owners: {'b0-1L': 'Kari'}, mine: 'b0-1L'};
  assert.equal(GH.status('b0-1L', mine), 'mine');assert.match(GH.canBuy({home, reg: mine, money: 1e6, user, online: true}), /sell it first/);
  assert.equal(GH.refund(home), Math.round(home.price * .8 / 100) * 100);
  assert.equal(GH.money(12345), '12 345 kr');assert.equal(GH.label(home), `${home.rooms}-room flat, ${home.area} m², 3rd floor`);
});

test('the server: one owner per flat, one flat per account, and selling puts it back on the market', async () => {
  const R = await import('../cloud/src/homes-rules.js');
  assert.equal(R.CATALOG.size, 119);// (with the west's five, issue #219)
  let rows = [];
  const put = r => {assert.ok(r.ok, JSON.stringify(r));rows.push({...r.row, at: rows.length});};
  put(R.buy(rows, {id: 'b1-2L', uid: 'u1', name: 'Kari <b>'}));
  assert.equal(rows[0].name, 'Kari b');assert.equal(rows[0].price, HOMES.find(h => h.id === 'b1-2L').price);
  // Somebody else cannot buy the same flat; the owner cannot buy a second one; an unknown flat or no account is refused.
  assert.deepEqual((({ok, error, status}) => ({ok, error, status}))(R.buy(rows, {id: 'b1-2L', uid: 'u2', name: 'Ola'})), {ok: false, error: 'taken', status: 409});
  assert.equal(R.buy(rows, {id: 'b1-2L', uid: 'u1', name: 'Kari'}).error, 'yours');
  assert.equal(R.buy(rows, {id: 'b1-3L', uid: 'u1', name: 'Kari'}).error, 'has-one');
  assert.equal(R.buy(rows, {id: 'nope', uid: 'u2', name: 'Ola'}).status, 404);
  assert.equal(R.buy(rows, {id: 'b1-3L', uid: '', name: ''}).status, 401);
  put(R.buy(rows, {id: 'b1-3L', uid: 'u2', name: 'Ola'}));
  assert.deepEqual(R.listing(rows), {homes: [{id: 'b1-2L', name: 'Kari b'}, {id: 'b1-3L', name: 'Ola'}]});
  assert.equal(R.mine(rows, 'u1'), 'b1-2L');assert.equal(R.mine(rows, 'u3'), null);
  // Selling: 80 % back, and then anybody can buy it.
  const sold = R.sell(rows, {uid: 'u1'});assert.deepEqual(sold, {ok: true, id: 'b1-2L', refund: R.refundOf(rows[0].price)});
  rows = rows.filter(r => r.uid !== 'u1');
  assert.equal(R.sell(rows, {uid: 'u1'}).error, 'none');
  assert.ok(R.buy(rows, {id: 'b1-2L', uid: 'u3', name: 'Per'}).ok);
});

test('a room hollowed out of a solid (walk-collision voids)', () => {
  const sq = (x0, z0, x1, z1) => rect([x0, z0, x1, z1]);
  const world = C.createWorld({floors: [{points: sq(0, 0, 4, 4), y: 5, ceilingHeight: 2.6}, {points: sq(-20, -20, 20, 20), y: 0}],
    obstacles: [{points: sq(-10, -10, 10, 10), minY: -1, maxY: 20, voids: [{points: sq(0, 0, 4, 4), minY: 4.7, maxY: 7.6}]}], radius: .18});
  assert.ok(C.canStand(world, {x: 2, z: 2}, 1.65, 5), 'in the room');
  assert.ok(!C.canStand(world, {x: 2, z: 2}, 1.65, 0), 'under the room, inside the solid');
  assert.ok(!C.canStand(world, {x: -2, z: 2}, 1.65, 0) && C.canStand(world, {x: 15, z: 2}, 1.65, 0));
  const p = C.move(world, {x: 2, z: 2, y: 5}, {x: 5, z: 0}, 1.65, 5);assert.ok(p.x < 4 && p.x > 3.7, `stopped at the room's edge: ${p.x}`);
  assert.ok(!C.hitsSolid(world, {x: 2, z: 2}, 5.2, 6) && C.hitsSolid(world, {x: 2, z: 2}, 8, 9) && C.hitsSolid(world, {x: 6, z: 2}, 5.2, 6));
});

// ---------- The 50 city flats (issue #199) ----------
const CENTRAL = ['Bjørvika', 'Sørenga', 'Sentrum', 'Youngstorget', 'Vaterland', 'Vulkan', 'Fredensborg', 'Grünerløkka', 'Sofienberg', 'Grønland', 'Tøyen', 'Kampen', 'Gamlebyen', 'Vålerenga'];
// The district patches as the game makes them: decoded, the other features' rooms cut in (tools/make-flats.cjs runs the same
// prepare steps), then the flats' entrance halls.
let city = null;
function cityMap() {
  if (city) return city;
  const MF = require('../tools/make-flats.cjs'), {DZ, districts} = MF.loadMap(), others = MF.othersOf(districts, DZ);
  const prep = GH.prepare(districts, window.GameShops.notchFor, ALL);
  city = {MF, DZ, districts, others, prep};return city;
}
// A flat point (u, v) on the map: o + u · (cos r, −sin r) + v · (sin r, cos r).
const mapAt = (h, u, v) => [h.o[0] + u * Math.cos(h.r) + v * Math.sin(h.r), h.o[1] - u * Math.sin(h.r) + v * Math.cos(h.r)];
const inRing = (p, o) => {let c = false;for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > p[1]) !== (o[j][1] > p[1]) && p[0] < (o[j][0] - o[i][0]) * (p[1] - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;return c;};

test('the city list: 50 flats with their own ids, most in central Oslo, a few elsewhere, studios to a penthouse', () => {
  assert.equal(CITY.length, 50);assert.equal(ALL.length, 119);// (and the west's five, issue #219)
  assert.equal(new Set(ALL.map(h => h.id)).size, 119, 'every id is its own (and none is a stair-tower id)');
  assert.deepEqual(CITY.map(h => h.id), CITY.map((h, i) => `c${String(i + 1).padStart(2, '0')}`));
  const central = CITY.filter(h => CENTRAL.includes(h.hood)).length;
  assert.ok(central >= 40 && CITY.length - central >= 5 && CITY.length - central <= 10, `${central} central, ${CITY.length - central} elsewhere`);
  // Some on Grefsenkollen's patch (issue #189), when this checkout has it.
  if (require('node:fs').existsSync(require('node:path').join(__dirname, '../grefsen-data.js'))) assert.ok(CITY.filter(h => h.d === 'grefsen').length >= 3);
  assert.equal(new Set(CITY.map(h => `${h.d}:${h.b}`)).size, 50, 'one flat a building');
  for (const h of CITY) {
    assert.ok(['band', 'studio'].includes(h.plan) && GH.STYLES[h.style], `${h.id}: plan ${h.plan}, style ${h.style}`);
    assert.ok(h.area >= 18 && h.area <= 145 && h.area === Math.round(h.W * (h.vf - h.vb)), `${h.id}: ${h.area} m²`);
    assert.equal(h.rooms, h.plan === 'studio' ? 1 : h.beds + 1, `${h.id}: rooms`);
    assert.ok(h.plan === 'studio' || (h.beds >= 1 && h.beds <= 3));
    assert.ok(h.price % 100 === 0 && h.price >= 1500 && h.price <= 45000, `${h.id} costs ${h.price}`);
    assert.ok(h.n >= 2 && h.n <= h.storeys && h.street && h.no && h.unit && h.hood, `${h.id}: ${h.street} ${h.no}, floor ${h.n} of ${h.storeys}`);
    assert.match(GH.address(h), new RegExp(`^${h.street} ${h.no}, H`));
  }
  // Sizes from a student studio to the penthouse; all the plan types and styles; balconies and the terrace.
  assert.ok(Math.min(...CITY.map(h => h.area)) <= 20 && Math.max(...CITY.map(h => h.area)) >= 130);
  for (const k of ['studio', 'band']) assert.ok(CITY.some(h => h.plan === k));
  for (const b of [1, 2, 3]) assert.ok(CITY.some(h => h.beds === b), `${b} bedroom(s)`);
  for (const s of Object.keys(GH.STYLES)) assert.ok(CITY.filter(h => h.style === s).length >= 3, s);
  assert.ok(CITY.filter(h => h.bal).length >= 6 && CITY.some(h => h.bal && h.bal[2] > 2), 'balconies and a roof terrace');
  // The dearest is the Barcode penthouse: a real goal (the dearest stair-tower flat costs 11 100 kr), but not out of reach.
  const top = CITY.slice().sort((a, b) => b.price - a.price)[0];
  assert.equal(top.name, 'Barcode penthouse');assert.ok(top.price >= 35000 && top.price <= 45000 && top.n >= 10);
  assert.ok(CITY.some(h => h.name === 'Studio over the shop' && h.area <= 20) && CITY.some(h => h.name === 'Grünerløkka loft'));
  // Price follows size, floor and place: a central flat costs more a m² than one at Økern; higher up more than lower down.
  const per = h => h.price / h.area, mean = l => l.reduce((a, h) => a + per(h), 0) / l.length;
  assert.ok(mean(CITY.filter(h => ['Bjørvika', 'Sørenga'].includes(h.hood))) > mean(CITY.filter(h => ['Økern', 'Løren', 'Hasle'].includes(h.hood))));
});

test('the city flats: on real buildings no other feature uses, inside the outline, the street wall on the facade, apart', () => {
  const {districts, others, prep} = cityMap();
  assert.equal(prep.size, 50, 'every entrance hall is cut in (the building and its wall are still there after the other features)');
  for (const h of CITY) {
    assert.ok(!others.taken.has(`${h.d}:${h.b}`), `${h.id}: another feature changes building ${h.b}`);
    const d = districts.find(x => x.name === h.d), b = d.buildings.find(x => x.id === h.b);assert.ok(b, `${h.id}: building ${h.b}`);
    const nearby = d.buildings.filter(o => o !== b && o.ring.some(p => Math.hypot(p[0] - h.o[0], p[1] - h.o[1]) < 80));
    // The floor fits in the building (counted from the street at the door, which can lie a few metres below the building's foot;
    // the game also keeps the flat under the roof).
    assert.ok(GH.cityFloor(h.n) + h.ceil <= b.h + 4, `${h.id}: floor ${h.n} in a ${b.h} m building`);
    // The flat with its walls (0.3 m) lies in the outline (after its hall's notch is cut), clear of other buildings.
    for (let u = -.27; u <= h.W + .27 + 1e-9; u += .27) for (let v = h.vb - .27; v <= h.vf + 1e-9; v += .27) {// the walls (0.3 m), less 3 cm for the rounding of o and r
      const p = mapAt(h, u, v);assert.ok(inRing(p, b.ring), `${h.id}: ${u.toFixed(1)}, ${v.toFixed(1)} is outside its building`);
      for (const o of nearby) assert.ok(!inRing(p, o.ring), `${h.id}: in building ${o.id}`);
    }
    assert.ok(!inRing(mapAt(h, h.W / 2, h.vf + .8), b.ring), `${h.id}: the street wall is the facade`);
    // The back wall: courtyard windows only where it is an outer wall.
    if (h.back) assert.ok(!inRing(mapAt(h, h.W / 2, h.vb - 1.2), b.ring), `${h.id}: back windows look out`);
    else assert.ok(!GH.plan(h).windows.some(w => w.wall === 'back'), `${h.id}: no back windows in an inner wall`);
    // The balcony is outside every building.
    if (h.bal) for (let u = h.bal[0]; u <= h.bal[1]; u += .3) for (const v of [h.vf + .4, h.vf + .3 + h.bal[2]]) for (const o of [b, ...nearby]) assert.ok(!inRing(mapAt(h, u, v), o.ring), `${h.id}: the balcony is in building ${o.id}`);
    // The street door: 6 m from shops (OpenStreetMap) and the walk-in places' doors, 20 m from the tunnel hatch and the metro entrances.
    const door = [(h.hall.p0[0] + h.hall.p1[0]) / 2, (h.hall.p0[1] + h.hall.p1[1]) / 2];
    for (const p of others.doors) assert.ok(Math.hypot(p[0] - door[0], p[1] - door[1]) >= 6, `${h.id}: the door is beside ${p[2]}`);
    for (const p of others.points) assert.ok(Math.hypot(p[0] - door[0], p[1] - door[1]) >= 20, `${h.id}: the door is by the ${p[2]}`);
    assert.ok(Math.abs(Math.hypot(h.hall.p1[0] - h.hall.p0[0], h.hall.p1[1] - h.hall.p0[1]) - GH.HALL_W) < .02, `${h.id}: the hall is ${GH.HALL_W} m wide`);
  }
  for (const a of CITY) for (const b of CITY) if (a !== b) assert.ok(Math.hypot(a.o[0] - b.o[0], a.o[1] - b.o[1]) > 30, `${a.id} and ${b.id} are close`);
});

test('every city plan: the rooms, a bed, doorways, furniture in the flat and out of the way, windows and the balcony door', () => {
  for (const h of CITY) {
    const P = GH.plan(h), C = h.ceil;
    assert.equal(P.rooms.length, h.plan === 'studio' ? 2 : h.beds + 3, `${h.id}: rooms`);
    assert.equal(P.furniture.filter(f => f.name === 'bed').length, Math.max(1, h.beds), `${h.id}: a bed in each bedroom`);
    for (const w of P.walls) for (const [a, b] of w.gaps) assert.ok(b - a >= .75, `${h.id} ${w.name}: a ${(b - a).toFixed(2)} m doorway`);
    for (const f of P.furniture) {
      assert.ok(f.u0 >= GH.LIN - 1e-9 && f.u1 <= h.W + 1e-9 && f.v0 >= h.vb - 1e-9 && f.v1 <= h.vf + 1e-9 && f.u1 > f.u0 && f.v1 > f.v0 && f.y1 > f.y0 && f.y1 <= C, `${h.id}: ${f.name} ${JSON.stringify(f)}`);
      if (f.solid) assert.ok(!(f.u0 < 1 && f.v0 < P.entry.v1 && f.v1 > P.entry.v0), `${h.id}: ${f.name} blocks the entry`);
    }
    assert.ok(P.windows.filter(w => w.wall === 'front').length >= 1);
    for (const w of P.windows) assert.ok(w.a0 > .1 && w.a1 < h.W - .05 && w.a1 - w.a0 >= .8, `${h.id}: window ${JSON.stringify(w)}`);
    assert.equal(!!P.balcony, !!h.bal);if (h.bal) assert.ok(P.windows.some(w => w.door));
    assert.ok(GH.describe(h).length > 20 && GH.label(h).includes(`${h.area} m²`));
  }
});

// The city flats in the game's own walk world (game-homes create in Node; the map frame is the world frame here).
let made = null;
function cityGame() {
  if (made) return made;
  const {DZ, districts, prep} = cityMap();
  const warn = console.warn;console.warn = () => {};const T = require('../vendor/three.min.js');console.warn = warn;
  globalThis.document = {createElement: () => ({getContext: () => new Proxy({}, {get: () => () => {}})})};
  const lib = new Proxy({mergeStatic() {}, boxUV() {}}, {get: (o, k) => o[k] || (() => new T.MeshStandardMaterial())});
  const byName = new Map(districts.map(d => [d.name, d])), hw = (x, z) => {for (const d of districts) if (DZ.covers(d, x, z)) return DZ.height(d, x, z);return 0;};
  const xf = (m, x, z) => {const v = new T.Vector3(x, 0, z).applyMatrix4(m);return {x: v.x, z: v.z};};
  const homes = GH.create({T, lib, homes: ALL.filter(h => h.k), towers: [], xf, city: {world: {heightWorld: hw}, prep, theta: 0, geo: {x: 0, z: 0}}});
  homes.group.updateMatrixWorld(true);
  made = {T, homes, hw, byName, DZ};return made;
}
// One flat's walk world: the ground round it, the buildings near it as solids (its own hollowed out), the flat and its hall.
function flatWorld(h) {
  const {homes, hw, byName} = cityGame(), d = byName.get(h.d), [ox, os] = h.o;
  const ground = {points: [{x: ox - 45, z: os - 45}, {x: ox + 45, z: os - 45}, {x: ox + 45, z: os + 45}, {x: ox - 45, z: os + 45}], height: p => hw(p.x, p.z), ceilingHeight: Infinity};
  const solids = d.buildings.filter(b => b.ring.some(p => Math.hypot(p[0] - ox, p[1] - os) < 40)).map(b => ({points: b.ring.map(([x, s]) => ({x, z: s})), minY: -1e3, maxY: 1e3, kind: 'building', voids: homes.cityVoids(`${d.name}:${b.id}`)}));
  const mine = o => o.points.some(p => Math.hypot(p.x - ox, p.z - os) < 30);
  return C.createWorld({floors: [ground, ...homes.floors.filter(f => f.home === h.id || (f.name.startsWith('Entrance step') && mine(f)))], obstacles: [...solids, ...homes.obstacles.filter(mine)], radius: .18, clearance: .08});
}
// Every place you can walk to from `start` at height y (world frame, 0.15 m grid).
function reachAt(world, start, y, G = .15) {
  const seen = new Set(), todo = [[Math.round(start.x / G), Math.round(start.z / G)]], out = [];
  while (todo.length) {
    const [i, j] = todo.pop(), k = i + ',' + j;if (seen.has(k)) continue;seen.add(k);
    const p = {x: i * G, z: j * G};if (!C.canStand(world, p, 1.65, y)) continue;
    const s = C.supportAt(world, p, y);if (!s || Math.abs(s.y - y) > .01) continue;
    out.push(p);if (out.length > 40000) break;todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  return out;
}

test('from the street through the door into the entrance hall to the lift; upstairs every room of the flat, and nowhere else', () => {
  const {T, homes} = cityGame();
  assert.equal(homes.city.length, 50);assert.equal(homes.doors.length, 50);
  for (const h of CITY) {
    const world = flatWorld(h), F = homes.frames.get(h.id), H = F.hall;
    // The street door (a game door): shut it stops you, open you walk in to the lift and the post boxes.
    const dr = homes.doors.find(x => x.flat === h.id);
    const leaf = t => {dr.hinge.rotation.y = dr.openAngle * t;dr.hinge.updateMatrixWorld(true);const m = dr.leaf, g = m.geometry.parameters, c = m.getWorldPosition(new T.Vector3());
      return {points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => {const v = m.localToWorld(new T.Vector3(x * g.width / 2, 0, z * g.depth / 2));return {x: v.x, z: v.z};}), minY: c.y - g.height / 2, maxY: c.y + g.height / 2};};
    const at = (a, c) => {const v = new T.Vector3(a, 0, c).applyMatrix4(H.matrix);return [v.x, v.z];};
    const street = at(1.1, 3.5);let p = {x: street[0], z: street[1], feet: cityGame().hw(...street)};
    assert.ok(C.canStand(world, {x: street[0], z: street[1]}, 1.65, p.feet), `${h.id}: the street in front of the door is open`);
    const go = (t, label, stuck) => {for (let i = 0, still = 0; i < 3000 && still < 20; i++) {const dx = t[0] - p.x, dz = t[1] - p.z, dd = Math.hypot(dx, dz);if (dd < .01) break;const s = Math.min(.1, dd) / dd, n = C.move(world, p, {x: dx * s, z: dz * s}, 1.65, p.feet);still = Math.hypot(n.x - p.x, n.z - p.z) < 1e-4 ? still + 1 : 0;p.x = n.x;p.z = n.z;p.feet = n.y;}
      const ok = Math.hypot(t[0] - p.x, t[1] - p.z) < .05;assert.ok(stuck ? !ok : ok, `${h.id} ${h.street} ${h.no}: ${label} – ${stuck ? 'not stopped' : 'stuck'} at ${p.x.toFixed(2)}, ${p.z.toFixed(2)} (${p.feet.toFixed(2)})`);};
    C.setDynamic(world, [leaf(0)]);go(at(.75, -1), 'the shut street door', true);
    p = {x: street[0], z: street[1], feet: cityGame().hw(...street)};C.setDynamic(world, [leaf(1)]);
    go(at(.75, 1.2), 'to the door');go(at(.75, -1), 'through the door');go(at(1.3, -2.3), 'to the lift');
    assert.ok(Math.abs(p.feet - H.y) < .02, `${h.id}: on the hall's floor`);const hall = homes.inside(p.x, p.z, p.feet);assert.ok(hall && hall.hall && hall.home === h, `${h.id}: in the entrance hall`);
    // Upstairs: from the way in, every room; the balcony through its door; nothing outside the flat.
    const s = homes.hallSpot(h.id), cells = reachAt(world, s, F.y), P = GH.plan(h), loc = q => {const v = new T.Vector3(q.x, 0, q.z).applyMatrix4(F.inverse);return {u: v.x, v: v.z};};
    const L = cells.map(loc);
    for (const r of P.rooms) {const got = L.filter(q => q.u > r.u0 && q.u < r.u1 && q.v > r.v0 && q.v < r.v1).length, all = (r.u1 - r.u0) * (r.v1 - r.v0) / (.15 * .15);assert.ok(got > all * .25, `${h.id}: ${r.name} – only ${got} of about ${Math.round(all)} places`);}
    if (h.bal) assert.ok(L.some(q => q.v > h.vf + .5), `${h.id}: out on the balcony`);
    for (const q of L) assert.ok(q.u > -.05 && q.u < h.W + .05 && q.v > h.vb - .05 && (q.v < h.vf + .05 || (h.bal && q.v < h.vf + .35 + h.bal[2] && q.u > h.bal[0] - .2 && q.u < h.bal[1] + .2)), `${h.id}: walked out of the flat to ${q.u.toFixed(2)}, ${q.v.toFixed(2)}`);
    const inn = homes.inside(s.x, s.z, s.y);assert.ok(inn && inn.home === h && !inn.hall, `${h.id}: inside() knows the flat`);
    // The beds are spawn points (issue #185): one in each bedroom (the studio's in its room), on the flat's floor.
    const beds = homes.bedsOf(h.id);assert.equal(beds.length, Math.max(1, h.beds));
    for (const b of beds) {assert.match(b.id, new RegExp(`^flat:${h.id}:\\d$`));assert.equal(b.y, F.y);assert.ok(b.pts.every(([x, z]) => {const q = loc({x, z});return q.u > 0 && q.u < h.W && q.v > h.vb && q.v < h.vf;}));}
  }
});

test('the city flats on the server: the same rules, one flat each across stairwells and the city', async () => {
  const R = await import('../cloud/src/homes-rules.js'), c = CITY[0];
  for (const h of CITY) assert.equal(R.CATALOG.get(h.id).price, h.price);
  const rows = [], put = r => {assert.ok(r.ok, JSON.stringify(r));rows.push({...r.row, at: rows.length});};
  put(R.buy(rows, {id: c.id, uid: 'u1', name: 'Kari'}));assert.equal(rows[0].price, c.price);
  assert.equal(R.buy(rows, {id: c.id, uid: 'u2', name: 'Ola'}).error, 'taken');
  assert.equal(R.buy(rows, {id: 'b0-1L', uid: 'u1', name: 'Kari'}).error, 'has-one');
  assert.equal(R.buy(rows, {id: 'c99', uid: 'u2', name: 'Ola'}).status, 404);
  put(R.buy(rows, {id: 'b0-1L', uid: 'u2', name: 'Ola'}));
  assert.deepEqual(R.sell(rows, {uid: 'u1'}), {ok: true, id: c.id, refund: R.refundOf(c.price)});
  const reg = {owners: {[c.id]: 'Kari'}, mine: null};
  assert.equal(GH.forSale(ALL, reg).length, 118);assert.ok(GH.forSale(ALL, reg).every((h, i, l) => !i || l[i - 1].price <= h.price));
  assert.match(GH.canBuy({home: c, reg, money: 1e6, user: {id: 'u3'}, online: true}), /Kari owns this flat/);
});

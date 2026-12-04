// The Bygdøy museums, the Vigeland statue hunt and Ekebergparken (issue #255): the pure rules (museums.js), the generated
// places (museums-data.js, tools/make-museums.cjs) and the built sites (game-museums.js, built here on flat ground).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'museums.js'));
globalThis.Museums = globalThis.Museums || M;
require(path.join(ROOT, 'museums-data.js'));
const D = window.MUSEUMS;
const pairs = M.pairs;
const inRing = (ring, x, s) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const [xi, si] = ring[i], [xj, sj] = ring[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;};

test('data: the three museums, the statue hunt, the trail, the restaurant', () => {
  assert.match(D.source, /OpenStreetMap/);
  for (const k of ['fram', 'kontiki']) assert.ok(D[k].ring.length >= 8, k);
  const area = pairs(D.folk.area);
  assert.equal(D.folk.stamps.length, 10);for (const [x, s] of pairs(D.folk.stamps)) assert.ok(inRing(area, x, s), 'a Folkemuseum stamp is inside the museum');
  assert.ok(D.folk.houses.length / 6 > 100, 'the old houses');
  let inside = 0;for (let i = 0; i < D.folk.houses.length; i += 6) inside += inRing(area, D.folk.houses[i], D.folk.houses[i + 1]) ? 1 : 0;
  assert.ok(inside / (D.folk.houses.length / 6) > .95, `the houses are in the museum (${inside})`);
  // the gate on the area's edge, the booth near it
  const [gx, gs] = D.folk.gate, [bx, bs] = D.folk.booth;assert.ok(Math.hypot(gx - bx, gs - bs) < 25);
  // Bygdøy: the museums are on the peninsula, west of the city
  for (const r of [D.fram.ring, D.kontiki.ring, D.folk.area]) {const [x, s] = pairs(r)[0];assert.ok(x < -4000 && x > -6500 && s > 2500 && s < 4500, `${x}, ${s}`);}
  // Vigelandsparken: 20 statues, Sinnataggen on the bridge one of them, the Monolith at OpenStreetMap's place
  assert.equal(D.vig.hunt.length, 20);
  assert.ok(D.vig.hunt.some(h => /Sinnataggen/.test(h[5]) && h[3] === 0), 'Sinnataggen (a bridge statue) is in the hunt');
  assert.equal(new Set(D.vig.hunt.map(h => h[5])).size, 20, 'twenty different labels');
  for (const h of D.vig.hunt) assert.ok(M.POSES[h[4]], 'a pose for ' + h[5]);
  assert.ok(Math.hypot(D.vig.mono[0] + 4336, D.vig.mono[1] - 972) < 3, 'the Monolith');
  assert.ok(D.vig.hunt.some(h => h[3] === 2) && D.vig.hunt.some(h => h[3] === 3), 'the Monolith and the Wheel of Life are in the hunt');
  // Ekebergparken: ten sculptures apart from each other and from the restaurant
  const tr = [];for (let i = 0; i < D.eke.trail.length; i += 3) tr.push(D.eke.trail.slice(i, i + 3));
  assert.equal(tr.length, 10);const rest = pairs(D.eke.rest);
  for (const [x, s] of tr) {assert.ok(!inRing(rest, x, s));for (const [x2, s2] of tr) if (x2 !== x) assert.ok(Math.hypot(x2 - x, s2 - s) > 8, 'sculptures apart');}
  assert.equal(M.TRAIL.length, 10);
});

test('frame: the smallest rectangle round a ring, its long side along u', () => {
  for (const ring of [[[0, 0], [4, 0], [4, 10], [0, 10]], [[0, 0], [10, 0], [10, 4], [0, 4]], [[3, 1], [9, 5], [7, 8], [1, 4]]]) {
    const F = M.frame(ring);assert.ok(F.L >= F.W);assert.ok(Math.abs(F.u[0] * F.v[0] + F.u[1] * F.v[1]) < 1e-9, 'u and v at right angles');
    const cx = ring.reduce((a, p) => a + p[0], 0) / 4, cs = ring.reduce((a, p) => a + p[1], 0) / 4;assert.ok(Math.hypot(F.c[0] - cx, F.c[1] - cs) < 1e-6, 'the middle');
    for (const [x, s] of ring) {const [a, b] = M.fab(F, x, s);assert.ok(Math.abs(a) <= F.L / 2 + 1e-6 && Math.abs(b) <= F.W / 2 + 1e-6);}
  }
});

test('poses: figures stand on their feet, every pose works on an avatar', () => {
  const f = M.figure('stand', 1);assert.ok(Math.abs(M.lowest(f)) < .15, 'standing: the feet at the ground ' + M.lowest(f));
  for (const name of Object.keys(M.POSES)) {const g = M.figure(name, 1);assert.ok(g.caps.length >= 10 && g.balls.length >= 1, name);for (const c of g.caps) for (const v of c) assert.ok(Number.isFinite(v), name);}
  // applyPose sets the joints of a GameAvatars figure (only rotations), and mixes with k
  const J = () => ({rotation: {x: 0, y: 0, z: 0, set(a, b, c) {this.x = a;this.y = b;this.z = c;}}}), arm = () => ({sh: J(), el: J()}), leg = () => ({hip: J(), kn: J()});
  const av = {group: {position: {y: 0}}, joints: {head: J(), L: arm(), R: arm(), hips: {...J(), position: {y: .95}}, torso: J(), neck: J(), legs: {L: leg(), R: leg()}}};
  M.applyPose(av, 'angry', 1);const full = av.joints.R.sh.rotation.x;
  M.applyPose(av, 'stand', 1);M.applyPose(av, 'angry', .5);assert.ok(Math.abs(av.joints.R.sh.rotation.x) <= Math.abs(full) + 1e-9);
});

test('the save: tickets for today, stamps, the hunt, the trail, badges, merge', () => {
  const day = new Date(2026, 11, 4, 12).getTime(), next = new Date(2026, 11, 5, 9).getTime();
  const s = M.load(null);assert.equal(M.count(s.vig), 0);
  assert.equal(M.stamp(s, 'fram', 0, day), 'ticket', 'no ticket, no stamp');
  s.tk.fram = M.dayOf(day);assert.ok(M.hasTicket(s, 'fram', day));assert.ok(!M.hasTicket(s, 'fram', next), 'a ticket is good for one day');
  assert.equal(M.stamp(s, 'fram', 0, day), 'new');assert.equal(M.stamp(s, 'fram', 0, day), 'had');
  for (let i = 1; i < 5; i++) M.stamp(s, 'fram', i, day);assert.ok(M.cardDone(s, 'fram'));assert.ok(M.badges(s).includes('museum-fram'));
  assert.ok(!M.badges(s).includes('museum-all'));
  s.vig[3] = 1;assert.ok(M.badges(s).includes('vigeland-1'));assert.ok(!M.badges(s).includes('vigeland-20'));
  s.vig.fill(1);s.eke.fill(1);s.meals = 1;for (const b of ['vigeland-20', 'ekeberg-trail', 'ekeberg-dinner']) assert.ok(M.badges(s).includes(b), b);
  // load is forgiving; merge keeps every stamp either copy has
  const t = M.load('{"vig":[1],"st":{"folk":[0,1]},"meals":"x"}');assert.equal(t.vig.length, 20);assert.equal(t.meals, 0);assert.equal(t.st.folk[1], 1);
  const m = M.merge(t, s);assert.equal(M.count(m.vig), 20);assert.equal(m.st.folk[1], 1);assert.equal(M.count(m.st.fram), 5);assert.equal(m.tk.fram, M.dayOf(day));
  assert.equal(M.load('not json').vig.length, 20);
  // online: the statue whose pose you hold
  assert.equal(M.readPose({vp: M.netPose(7)}), 7);assert.equal(M.readPose({vp: 25}), -1);assert.equal(M.netPose(-1), undefined);
});

test('the save is part of your progress (GameProgress)', () => {
  const P = require(path.join(ROOT, 'game-progress.js'));
  assert.ok(P.KEYS.includes(M.KEY));
  assert.ok(!P.hasProgress({[M.KEY]: JSON.stringify(M.load(null))}), 'a fresh save is no progress');
  const s = M.load(null);s.vig[0] = 1;assert.ok(P.hasProgress({[M.KEY]: JSON.stringify(s)}));
  const a = M.load(null), b = M.load(null);a.vig[0] = 1;b.eke[2] = 1;
  const r = JSON.parse(P.RULES[M.KEY](JSON.stringify(a), JSON.stringify(b)));assert.equal(r.vig[0], 1);assert.equal(r.eke[2], 1);
});

test('the badges and the controls table know the museums', () => {
  const B = require(path.join(ROOT, 'game-badges.js'));
  const ids = new Set(B.BADGES.map(b => b.id));for (const id of ['museum-fram', 'museum-kontiki', 'museum-folk', 'museum-all', 'vigeland-1', 'vigeland-20', 'ekeberg-trail', 'ekeberg-dinner']) assert.ok(ids.has(id), id);
  const C = require(path.join(ROOT, 'controls-data.js'));assert.ok(C.SITUATIONS.museum);
  for (const b of ['square', 'circle', 'rightStick']) assert.ok(C.BUTTONS.find(x => x.id === b).uses.some(u => u[0] === 'museum'), b);
  assert.ok(C.GUIDE.find(g => g.id === 'places').items.some(i => /Vigeland/.test(i[0])));
});

// ---------------- The sites, built in Node on flat ground ----------------
const warn = console.warn;console.warn = () => {};const T = require(path.join(ROOT, 'vendor/three.min.js'));console.warn = warn;
const ctx = () => new Proxy({}, {get: (o, k) => k in o ? o[k] : () => ({width: 40})});
globalThis.document = globalThis.document || {createElement: () => ({getContext: () => ctx()}), querySelector: () => null};
const VB = {kind: 'vbridge', a: [-4103.9, 1126.7], b: [-4021.8, 1181.7], w: 15};// the west map's Vigelandsbroen
globalThis.WEST = {landmarks: [{kind: 'monolith', c: [-4258, 1047]}, VB]};
require(path.join(ROOT, 'materials.js'));
require(path.join(ROOT, 'game-museums.js'));
const GM = window.GameMuseums;

function make() {
  const lib = window.RealMaterials.create(T, {capabilities: {getMaxAnisotropy: () => 1}});
  const scene = new T.Scene(), geoNear = new T.Group();scene.add(geoNear);
  const world = {toWorld: (x, s) => ({x, z: s}), toLocal: (x, z) => ({x, s: z}), yNatural: () => 0, yLocal: () => 0, geoNear};
  const keys = {solids: new Map(), floors: new Map()}, store = new Map();
  const mu = GM.create({T, lib, world, scene, store: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)},
    onSolids: (k, l, on) => {if (on) keys.solids.set(k, l);else keys.solids.delete(k);}, onFloors: (k, l, on) => {if (on) keys.floors.set(k, l);else keys.floors.delete(k);}});
  return {mu, scene, keys, store};
}
const onFloor = (floors, x, s, y, tol = .45) => floors.some(f => inRing(f.points.map(p => [p.x, p.z]), x, s) && Math.abs((f.slope ? f.y + f.slope.x * (x - f.slope.origin.x) + f.slope.z * (s - f.slope.origin.z) : f.y) - y) < tol);
function stats(g) {let meshes = 0, tris = 0;g.traverse(m => {if (m.isMesh && m.visible !== false) {meshes++;const geo = m.geometry, n = geo.index ? geo.index.count : geo.attributes.position ? geo.attributes.position.count : 0;tris += n / 3;}});return {meshes, tris: Math.round(tris)};}

test('the Monolith landmark is moved to its real place at load', () => {
  assert.deepEqual(globalThis.WEST.landmarks[0].c, D.vig.mono);
  assert.ok(globalThis.WEST.removed.length > 100, 'the drawn museums and the old houses are left out of the west map');
});

test('the bridge statues stand on the parapets of the game bridge, their pose spots on its deck', () => {
  assert.equal(VB.figures, false, 'the landmark leaves out its simple figures');
  const {mu} = make(), L = Math.hypot(VB.b[0] - VB.a[0], VB.b[1] - VB.a[1]), u = [(VB.b[0] - VB.a[0]) / L, (VB.b[1] - VB.a[1]) / L], v = [-u[1], u[0]], m = [(VB.a[0] + VB.b[0]) / 2, (VB.a[1] + VB.b[1]) / 2];
  const ac = (x, s) => [(x - m[0]) * u[0] + (s - m[1]) * u[1], (x - m[0]) * v[0] + (s - m[1]) * v[1]];
  const bridge = mu.test.hunt.filter(t => t.kind === 0);assert.equal(bridge.length, 10);
  for (const t of bridge) {
    const [a, c] = ac(t.x, t.s);assert.ok(Math.abs(Math.abs(c) - 7.15) < .01 && Math.abs(a) < L / 2 - 2, `${t.label} on a parapet (${a.toFixed(1)}, ${c.toFixed(1)})`);
    const [pa, pc] = ac(...mu.test.poseSpot(t.i));assert.ok(Math.abs(pc) < 6.5 && Math.abs(pa) < L / 2, t.label + ': the pose spot is on the deck');
  }
});

test('every site builds: few meshes, floors under the plates and desks, solids', () => {
  const {mu, keys} = make(), out = {};
  for (const id of ['fram', 'kontiki', 'folk', 'vig', 'eke']) {
    const B = mu.test.build(id);out[id] = stats(B.g);
    {const bb = new T.Box3().setFromObject(B.g), sz = bb.getSize(new T.Vector3());assert.ok(sz.x < 500 && sz.z < 500, `${id}: everything drawn near the site (${sz.x.toFixed(0)} × ${sz.z.toFixed(0)} m)`);}
    assert.ok(out[id].meshes <= 45, `${id}: ${out[id].meshes} meshes (one per material)`);
    assert.ok(out[id].tris < 260000, `${id}: ${out[id].tris} triangles`);
  }
  console.log('museums: meshes / triangles per site', JSON.stringify(out));
  for (const id of ['fram', 'kontiki']) {
    const F = keys.floors.get('museum-' + id);assert.ok(F && F.length >= 1, id + ' floors');assert.ok(keys.solids.get('museum-' + id).length > 4);
    for (let i = 0; i < 5; i++) {const [x, s, y] = mu.test.plate(id, i);assert.ok(onFloor(F, x, s, y), `${id} plate ${i} stands on a floor (${x.toFixed(1)}, ${s.toFixed(1)}, ${y.toFixed(2)})`);}
    const [dx, ds, dy] = mu.test.desk(id);assert.ok(onFloor(F, dx, ds, dy), id + ' desk spot on the floor');
  }
  // Fram: the deck is walkable, high above the hall floor; the stairs lead up
  {const F = keys.floors.get('museum-fram'), B = mu.sites.fram.built;assert.ok(B.Yd - B.Y > 4);const [x, s] = mu.test.plate('fram', 0);assert.ok(onFloor(F, x, s, B.Yd));
    assert.ok(F.some(f => f.slope), 'stairs (a slope) up to the gallery');}
  // the Folkemuseum: stamps by the posts on the ground, the booth by the gate
  for (let i = 0; i < 5; i++) {const [x, s, y] = mu.test.plate('folk', i);assert.ok(Math.abs(y) < .6 && Number.isFinite(x + s));}
  // Vigeland: each statue's pose spot is clear of the statues' solids
  const VS = keys.solids.get('park-vigeland');assert.ok(VS.length >= 20);
  for (let i = 0; i < 20; i++) {const [x, s] = mu.test.poseSpot(i);assert.ok(!VS.some(o => o.maxY > .5 && inRing(o.points.map(p => [p.x, p.z]), x, s)), 'pose spot ' + i + ' is free');}
  // Ekeberg: the window seat is inside the dining room, on its floor, and faces out of the window side
  const E = mu.sites.eke.built, seat = mu.test.seat(), EF = keys.floors.get('park-ekeberg');
  assert.ok(onFloor(EF, seat.x, seat.s, E.Y), 'the window seat is on the restaurant floor');
  const ES = keys.solids.get('park-ekeberg');assert.ok(!ES.some(o => o.maxY > E.Y + .5 && o.minY < E.Y + 1.5 && inRing(o.points.map(p => [p.x, p.z]), seat.x, seat.s)), 'nothing solid on the seat');
  const f = [Math.sin(seat.h), -Math.cos(seat.h)], ahead = [seat.x + f[0] * 3.5, seat.s + f[1] * 3.5];
  assert.ok(!onFloor(EF, ahead[0], ahead[1], E.Y), '3.5 m ahead of the seat is outside (the window)');
  const toOpera = [-1314 - seat.x, 3218 - seat.s], l = Math.hypot(...toOpera);assert.ok(f[0] * toOpera[0] / l + f[1] * toOpera[1] / l > .3, 'the seat looks toward the city');
  for (const t of mu.test.trail) assert.ok(!onFloor(EF, t.x, t.s, E.Y, 5));
});

test('the game: a ticket, stamps, a pose, the window table, the dinner; all saved', () => {
  const store = new Map();let money = 1000;const notes = [];
  const player = {mode: 'foot', x: 0, z: 0, feet: 0, yaw: 0};
  const lib = window.RealMaterials.create(T, {capabilities: {getMaxAnisotropy: () => 1}}), scene = new T.Scene(), geoNear = new T.Group();scene.add(geoNear);
  const world = {toWorld: (x, s) => ({x, z: s}), toLocal: (x, z) => ({x, s: z}), yNatural: () => 0, yLocal: () => 0, geoNear};
  const marks = new Set();
  const g = GM.create({T, lib, world, scene, store: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)}, notice: t => notes.push(t), pay: v => {if (money < v) return false;money -= v;return true;},
    player: () => player, place: (x, z, yaw, y) => Object.assign(player, {x, z, yaw, feet: y}), onStart: () => {player.mode = 'museum';}, markBadge: id => marks.add(id), now: () => new Date(2026, 11, 4, 12).getTime(), onSolids() {}, onFloors() {}});
  g.test.build('fram');
  const at = ([x, s, y]) => {player.x = x;player.z = s;player.feet = y;};
  at(g.test.plate('fram', 0));assert.match(g.prompt(player).text, /buy a ticket/);
  at(g.test.desk('fram'));const p = g.prompt(player);assert.match(p.text, /Buy a ticket/);p.act();assert.equal(money, 1000 - M.MUSEUMS.fram.price);
  for (let i = 0; i < 5; i++) {at(g.test.plate('fram', i));const q = g.prompt(player);assert.match(q.text, /Stamp your card/, 'plate ' + i);q.act();}
  assert.equal(M.count(g.save.st.fram), 5);assert.ok(marks.has('museum-fram'));
  // the statue hunt: □ next to Sinnataggen holds its pose; others see st.vp; ○ lets go
  g.test.build('vig');const si = D.vig.hunt.findIndex(h => /Sinnataggen/.test(h[5])), [px, ps] = g.test.poseSpot(si);
  player.mode = 'foot';at([px, ps, 0]);const q = g.prompt(player);assert.match(q.text, /Pose like the statue: Sinnataggen/);q.act();
  assert.equal(player.mode, 'museum');assert.equal(g.netState().vp, si);assert.ok(marks.has('vigeland-1'));
  const cam = new T.PerspectiveCamera();g.ride(1 / 30, {pressed: new Set(), look: {x: 0, y: 0}}, cam);assert.ok(cam.position.distanceTo(new T.Vector3(player.x, player.feet + 1.3, player.z)) > 3, 'the camera looks at you from in front');
  g.ride(1 / 30, {pressed: new Set(['circle']), look: {x: 0, y: 0}}, cam);assert.equal(player.mode, 'foot');assert.equal(g.netState(), null);
  // the window table: sit, order (pay), the plate comes; stand up
  const E = g.test.build('eke'), seat = g.test.seat();at([seat.x, seat.s, E.Y]);const w = g.prompt(player);assert.match(w.text, /window table/);w.act();
  assert.equal(player.mode, 'museum');assert.equal(g.netState().st, 'sit');
  const before = money;g.ride(1 / 30, {pressed: new Set(['square']), look: {x: 0, y: 0}}, cam);assert.equal(money, before - M.MEAL.price);
  for (let i = 0; i < 300; i++) g.update(cam, 1 / 30);assert.equal(g.save.meals, 1);assert.ok(marks.has('ekeberg-dinner'));
  g.ride(1 / 30, {pressed: new Set(['circle']), look: {x: 0, y: 0}}, cam);assert.equal(player.mode, 'foot');
  // saved
  const saved = M.load(store.get(M.KEY));assert.equal(M.count(saved.st.fram), 5);assert.equal(saved.vig[si], 1);assert.equal(saved.meals, 1);
  // the map: three museums, the hunt, the trail, the restaurant
  assert.equal(g.poi().length, 6);
});

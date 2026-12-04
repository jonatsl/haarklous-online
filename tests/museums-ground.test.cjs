// The Bygdøy museums on the real ground (issue #303): built by game-museums.js on the west map's ground as the game makes it
// (each tile's street surface, road-surface.js, as in tests/west-places.test.cjs), with the west's buildings and trees the game
// keeps as solids. A player walks (walk-collision.js, step by step) from the street through the door to the ticket desk, buys a
// ticket and stamps two or more plates, in Frammuseet, Kon-Tiki Museet and Norsk Folkemuseum.
// Until 4 Dec 2026 Kon-Tiki's floor was 5 m over its door (the ground rises 8 m across the hall: the floor was put at its top),
// and Folkemuseet's gate opened onto the museum's main building (a west map building the game keeps).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
globalThis.window = globalThis;
const ROOT = path.join(__dirname, '..');
window.DISTRICTS = window.DISTRICTS || [];
require(path.join(ROOT, 'west-data.js'));
const MR = require(path.join(ROOT, 'map-regions.js')), WT = require(path.join(ROOT, 'west-tiles.js')), WC = require(path.join(ROOT, 'walk-collision.js')), RS = require(path.join(ROOT, 'road-surface.js'));
for (const n of MR.NAMES.map(q => q.toLowerCase())) if (fs.existsSync(path.join(ROOT, n + '-data.js'))) require(path.join(ROOT, n + '-data.js'));
MR.joinAll(window);
const W = window.WEST, ix = WT.index(W);
// ---------------- The ground as the game makes it ----------------
const grids = new Map(), grid = k => {if (!grids.has(k)) grids.set(k, WT.heights(W.tiles[k], W.step));return grids.get(k);};
const natural = (x, s) => {const k = ix.at(x, s);return k < 0 ? 0 : WT.heightOn(grid(k), x, s);};
const decoded = new Map(), decode = k => {if (!decoded.has(k)) {const d = WT.decode(W, W.tiles[k]);d.trees = d.trees.concat(WT.seedTrees(d));decoded.set(k, d);}return decoded.get(k);};
const surfaces = new Map(), MARGIN = 96;
const surfaceOf = k => {
  if (surfaces.has(k)) return surfaces.get(k);
  const t = W.tiles[k], x0 = t.x0 - MARGIN, s0 = t.s0 - MARGIN, x1 = t.x1 + MARGIN, s1 = t.s1 + MARGIN;
  const inBox = r => {for (let i = 0; i < r.p.length; i += 2) if (r.p[i] >= x0 - 30 && r.p[i] <= x1 + 30 && r.p[i + 1] >= s0 - 30 && r.p[i + 1] <= s1 + 30) return true;return false;};
  const near = W.tiles.map((u, j) => j).filter(j => {const u = W.tiles[j];return u.x0 <= x1 && x0 <= u.x1 && u.s0 <= s1 && s0 <= u.s1;}).map(decode), roads = near.flatMap(d => d.roads).filter(inBox);
  const bridges = RS.bridgesOf({ways: near.flatMap(d => d.bridges || []).filter(inBox).map(b => [b.id, b.k, b.n, b.L, b.w, b.p, b.under])});
  const G = {id: 1000 + k, name: 'west ' + k, x0, s0, step: W.step, nx: Math.round((x1 - x0) / W.step) + 1, ns: Math.round((s1 - s0) / W.step) + 1, nat: (i, j, x, s) => natural(x, s)};
  const R = RS.create({natural, grids: [G], gridFor: (x, s) => x >= x0 && x <= x1 && s >= s0 && s <= s1 ? G : null, sets: [{roads, owns: (x, s) => ix.at(x, s) >= 0}], easeFrom: 0, bridges});
  surfaces.set(k, R);return R;
};
const height = (x, s) => {const k = ix.at(x, s);return k < 0 ? 0 : surfaceOf(k).height(x, s);};
const inRing = (ring, x, s) => {let c = false;for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {const [xi, si] = ring[i], [xj, sj] = ring[j];if ((si > s) !== (sj > s) && x < (xj - xi) * (s - si) / (sj - si) + xi) c = !c;}return c;};

// ---------------- The museums module, built on that ground ----------------
const warn = console.warn;console.warn = () => {};const T = require(path.join(ROOT, 'vendor/three.min.js'));console.warn = warn;
const stub = () => {const p = new Proxy(function () {}, {get: (o, k) => (k === 'width' ? 40 : p), set: () => true, apply: () => p});return p;};
globalThis.document = globalThis.document || {createElement: () => ({getContext: () => stub()}), querySelector: () => null};
const M = require(path.join(ROOT, 'museums.js'));globalThis.Museums = M;
require(path.join(ROOT, 'museums-data.js'));
require(path.join(ROOT, 'materials.js'));
require(path.join(ROOT, 'game-museums.js'));// (at load: the buildings it draws itself go into WEST.removed)
const D = window.MUSEUMS;
const lib = window.RealMaterials.create(T, {capabilities: {getMaxAnisotropy: () => 1}}), scene = new T.Scene(), geoNear = new T.Group();scene.add(geoNear);
const keys = {solids: new Map(), floors: new Map()}, store = new Map(), player = {mode: 'foot', x: 0, z: 0, feet: 0, yaw: 0};let money = 5000;
const world = {toWorld: (x, s) => ({x, z: s}), toLocal: (x, z) => ({x, s: z}), yNatural: natural, yLocal: height, geoNear};
const mu = window.GameMuseums.create({T, lib, world, scene, store: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)},
  player: () => player, pay: v => {if (money < v) return false;money -= v;return true;}, now: () => new Date(2026, 11, 4, 12).getTime(), notice() {},
  onSolids: (k, l, on) => {if (on) keys.solids.set(k, l);else keys.solids.delete(k);}, onFloors: (k, l, on) => {if (on) keys.floors.set(k, l);else keys.floors.delete(k);}});
// The ground the game walks on (game-main's terrainAt): the Kon-Tiki hall's floor inside it, else the street surface.
const terrain = (x, z) => {const y = mu.groundAt(x, z);return y !== null ? y : height(x, z);};

// ---------------- What is solid there in the game ----------------
// The west's buildings (not the ones WEST.removed leaves out, as west-world.js decodes them), its trees and sea; the site's own.
function solidsNear(cx, cs, r) {
  const out = [], removed = W.removed || [];
  W.tiles.forEach((t, k) => {
    if (cx + r < t.x0 || cx - r > t.x1 || cs + r < t.s0 || cs - r > t.s1) return;const d = decode(k);
    for (const b of d.buildings) {
      if (b.ring.length < 3 || !b.ring.some(([x, s]) => Math.hypot(x - cx, s - cs) < r)) continue;
      let mx = 0, ms = 0;for (const p of b.ring) {mx += p[0];ms += p[1];}mx /= b.ring.length;ms /= b.ring.length;
      if (removed.some(q => inRing(q.ring, mx, ms))) continue;
      out.push({points: b.ring.map(([x, s]) => ({x, z: s})), minY: -1e3, maxY: 1e3, kind: 'building'});
    }
    for (const q of d.trees) if (Math.hypot(q.x - cx, q.s - cs) < r) {const y = height(q.x, q.s);out.push({points: [[-.28, -.28], [.28, -.28], [.28, .28], [-.28, .28]].map(([a, c]) => ({x: q.x + a, z: q.s + c})), minY: y - .5, maxY: y + 6, kind: 'tree'});}
    for (const f of d.sea) {const P = WT.pairs(f);if (P.some(([x, s]) => Math.hypot(x - cx, s - cs) < r + 200)) out.push({points: P.map(([x, s]) => ({x, z: s})), minY: W.seaRel - 3, maxY: W.seaRel + .3, kind: 'water'});}
  });
  return out;
}
function walkWorld(id, cx, cs, r) {
  const B = mu.test.build(id), floors = keys.floors.get('museum-' + id) || [], obstacles = [...keys.solids.get('museum-' + id), ...solidsNear(cx, cs, r)];
  const ground = {name: 'ground', points: [{x: cx - r, z: cs - r}, {x: cx + r, z: cs - r}, {x: cx + r, z: cs + r}, {x: cx - r, z: cs + r}], height: p => terrain(p.x, p.z), ceilingHeight: Infinity};
  // (as in the game: the ground's floors make the world, the museum's floors come and go with it: walk-collision's addFloors)
  const wd = WC.createWorld({floors: [ground], obstacles, radius: .18, clearance: .08});WC.addFloors(wd, floors);
  return {B, wd};
}
// A walk on a 0.5 m grid, every step a real move of walk-collision (as the game moves you), the nearest way first (A*).
const EYE = 1.65;
function walk(wd, from, to, done, limit = 120000) {
  const S = .5, key = (i, j, y) => `${i},${j},${Math.round(y * 4)}`, at = (i, j) => ({x: from.x + i * S, z: from.z + j * S});
  const h = (i, j) => {const p = at(i, j);return Math.hypot(p.x - to.x, p.z - to.z) / S;};
  const step = (p0, i, j) => {const t = at(i, j), p = {...p0};for (let k = 0; k < 6; k++) {const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);if (d < .01) break;const s = Math.min(.25, d) / d, n = WC.move(wd, p, {x: dx * s, z: dz * s}, EYE, p.feet);p.x = n.x;p.z = n.z;p.feet = n.y;}return Math.hypot(t.x - p.x, t.z - p.z) < .05 ? p : null;};
  const heap = [], push = n => {heap.push(n);let c = heap.length - 1;while (c > 0) {const q = (c - 1) >> 1;if (heap[q].f <= heap[c].f) break;[heap[q], heap[c]] = [heap[c], heap[q]];c = q;}};
  const pop = () => {const top = heap[0], last = heap.pop();if (heap.length) {heap[0] = last;let c = 0;for (;;) {const l = 2 * c + 1, r = l + 1;let m = c;if (l < heap.length && heap[l].f < heap[m].f) m = l;if (r < heap.length && heap[r].f < heap[m].f) m = r;if (m === c) break;[heap[m], heap[c]] = [heap[c], heap[m]];c = m;}}return top;};
  const seen = new Set([key(0, 0, from.feet)]);push({i: 0, j: 0, g: 0, f: h(0, 0), pos: {...from}, n: 0});let best = null;
  while (heap.length && seen.size < limit) {
    const c = pop();if (done(c.pos)) return {pos: c.pos, steps: c.n, tried: seen.size};
    if (!best || h(c.i, c.j) < h(best.i, best.j)) best = c;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {const a = c.i + di, b = c.j + dj, r = step(c.pos, a, b);if (!r) continue;const k = key(a, b, r.feet);if (seen.has(k)) continue;seen.add(k);push({i: a, j: b, g: c.g + 1, f: c.g + 1 + h(a, b) * 1.2, pos: r, n: c.n + 1});}
  }
  return {pos: null, closest: best && best.pos, tried: seen.size};
}
const playerAt = p => Object.assign(player, {mode: 'foot', x: p.x, z: p.z, feet: p.feet});
const fmt = p => p ? `(${p.x.toFixed(1)}, ${p.z.toFixed(1)}, feet ${p.feet.toFixed(2)})` : 'nowhere';

// From the street (start) to the desk, a ticket, then to plates; returns the stamps.
function visit(id, wd, start, desk, plates, deskY) {
  const out = {walked: []};
  const toDesk = walk(wd, start, {x: desk[0], z: desk[1]}, p => Math.hypot(p.x - desk[0], p.z - desk[1]) < .6 && (deskY === undefined || Math.abs(p.feet - deskY) < .3));
  assert.ok(toDesk.pos, `${id}: walked from the street ${fmt(start)} to the desk? got closest to it at ${fmt(toDesk.closest)} (${toDesk.tried} places tried)`);
  playerAt(toDesk.pos);const q = mu.prompt(player);assert.ok(q && /Buy a ticket/.test(q.text), `${id}: the desk's prompt (${q && q.text})`);q.act();
  assert.ok(M.hasTicket(mu.save, id, new Date(2026, 11, 4, 12).getTime()), id + ': a ticket');
  let pos = toDesk.pos;
  for (const i of plates) {
    const [x, s] = mu.test.plate(id, i), r = walk(wd, pos, {x, z: s}, p => Math.hypot(p.x - x, p.z - s) < 1.6 && (playerAt(p), /Stamp your card/.test((mu.prompt(player) || {}).text || '')));
    assert.ok(r.pos, `${id}: walked to plate ${i} (${M.MUSEUMS[id].things[i][1]})? got closest at ${fmt(r.closest)}`);
    playerAt(r.pos);mu.prompt(player).act();out.walked.push(i);pos = r.pos;
  }
  assert.ok(M.count(mu.save.st[id]) >= 2, id + ': two or more stamps');
  return out;
}

test('Kon-Tiki: the floor is the ground at the door; inside the hall the game\'s ground is the floor and the west tile leaves its ground out', () => {
  const B = mu.test.build('kontiki'), F = mu.test.frames.kontiki, [dx, ds] = mu.test.door('kontiki');
  assert.ok(Math.abs(B.Y - height(dx, ds)) < WC.STEP, `the floor (${B.Y.toFixed(2)}) is within a step of the ground 3 m outside the door (${height(dx, ds).toFixed(2)})`);
  const ring = M.pairs(D.kontiki.ring);let above = 0, n = 0;
  for (let a = -F.L / 2; a <= F.L / 2; a += 2) for (let b = -F.W / 2; b <= F.W / 2; b += 2) {
    const [x, s] = M.fpt(F, a, b);if (!inRing(ring, x, s) || Math.min(...ring.map((p, i) => {const q = ring[(i + 1) % ring.length], L2 = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2, t = Math.max(0, Math.min(1, ((x - p[0]) * (q[0] - p[0]) + (s - p[1]) * (q[1] - p[1])) / L2));return Math.hypot(x - p[0] - t * (q[0] - p[0]), s - p[1] - t * (q[1] - p[1]));})) < .6) continue;
    n++;if (height(x, s) > B.Y + .02) above++;
    assert.equal(terrain(x, s), B.Y, 'the game\'s ground inside the hall is its floor');
    assert.ok((W.cuts || []).some(c => inRing(c, x, s)), 'the west tile does not draw its ground inside the hall');
  }
  assert.ok(n > 100 && above > 20, `the real ground rises over the floor in the hall (${above} of ${n} points): the cut is needed`);
  assert.equal(terrain(dx, ds), height(dx, ds), 'outside the hall the ground is the street surface');
});

test('Kon-Tiki: the doorway has a threshold and sides across the wall’s thickness (issue #309: the ground’s cut edge showed in it)', () => {
  const B = mu.test.build('kontiki');B.g.updateMatrixWorld(true);const ray = new T.Raycaster(), hits = (o, d) => {ray.set(new T.Vector3(...o), new T.Vector3(...d).normalize());ray.far = 6;return ray.intersectObject(B.g, true);};
  for (const t of [.1, .25, .4]) {
    const [x, s] = mu.test.door('kontiki', -t), h = hits([x, B.Y + 1, s], [0, -1, 0]);
    assert.ok(h.length && Math.abs(h[0].point.y - B.Y) < .05, `${t} m in from the door's outer face: a threshold at the floor (${h.length ? h[0].point.y.toFixed(2) : 'nothing'}, floor ${B.Y.toFixed(2)})`);
  }
  // looking along the doorway's line from its middle, 1.5 m up: the opening's sides close the wall (1.4 m to each side)
  const [x0, s0] = mu.test.door('kontiki', -.25), [x1, s1] = mu.test.door('kontiki', 1), n = [x1 - x0, s1 - s0], L = Math.hypot(...n), side = [-n[1] / L, n[0] / L];
  for (const sg of [1, -1]) {const h = hits([x0, B.Y + 1.5, s0], [side[0] * sg, 0, side[1] * sg]);assert.ok(h.length && h[0].distance < 1.5, 'a side of the opening (' + (h.length ? h[0].distance.toFixed(2) + ' m' : 'none') + ')');}
});

test('Frammuseet: walk in from the street, buy a ticket, stamp the sledge, the polar bear and (up the stairs, on the deck) the wheel', () => {
  const F = mu.test.frames.fram, {B, wd} = walkWorld('fram', F.c[0], F.c[1], 120);
  // the floor never under the ground (Fram stands on flat ground: the floor is over it, a ramp up to the door)
  for (let a = -F.L / 2 + 1; a <= F.L / 2 - 1; a += 2) for (let b = -F.W / 2 + 1; b <= F.W / 2 - 1; b += 2) {const [x, s] = M.fpt(F, a, b);assert.ok(height(x, s) <= B.Y + .02, 'the hall floor is over the ground');}
  const out = mu.test.door('fram', 12), start = {x: out[0], z: out[1], feet: terrain(out[0], out[1])};
  assert.ok(WC.canStand(wd, start, EYE, start.feet), 'the street in front of the door is free');
  const r = visit('fram', wd, start, mu.test.desk('fram'), [2, 3, 0], B.Y);
  assert.deepEqual(r.walked, [2, 3, 0]);
});

test('Kon-Tiki: walk in from the street at floor level, buy a ticket, stamp the whale shark, the stone head and the steering oar on the raft', () => {
  const F = mu.test.frames.kontiki, {B, wd} = walkWorld('kontiki', F.c[0], F.c[1], 120);
  const [dx, ds] = mu.test.door('kontiki'), c = F.c, out = mu.test.door('kontiki', 12);
  const start = {x: out[0], z: out[1], feet: terrain(out[0], out[1])};
  assert.ok(WC.canStand(wd, start, EYE, start.feet), 'the plaza in front of the door is free');
  // no way in under the floor: the door's foot is solid wall or floor, and standing inside you stand on the floor
  const inside = walk(wd, start, {x: c[0], z: c[1]}, p => inRing(M.pairs(D.kontiki.ring), p.x, p.z) && Math.hypot(p.x - dx, p.z - ds) > 6);
  assert.ok(inside.pos && Math.abs(inside.pos.feet - B.Y) < .4, `inside the hall on its floor (${fmt(inside.pos)}, floor ${B.Y.toFixed(2)})`);
  const r = visit('kontiki', wd, start, mu.test.desk('kontiki'), [3, 4, 0], B.Y);
  assert.deepEqual(r.walked, [3, 4, 0]);
});

test('Norsk Folkemuseum: from the car park through the open gate, a ticket at the booth, every stamp post walked to', () => {
  const A = M.pairs(D.folk.area);let cx = 0, cs = 0;for (const [x, s] of A) {cx += x;cs += s;}cx /= A.length;cs /= A.length;
  const {B, wd} = walkWorld('folk', cx, cs, 330);
  // the gate opens onto free ground: from 4 m outside to 12 m inside, 3 m wide, nothing in the way
  // (out of the museum: across the area's edge at the gate)
  const [gx, gs] = D.folk.gate;let outDir = null, bd = Infinity;
  A.forEach((p, i) => {const q = A[(i + 1) % A.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.max(0, Math.min(1, ((gx - p[0]) * (q[0] - p[0]) + (gs - p[1]) * (q[1] - p[1])) / (L * L))), d = Math.hypot(gx - p[0] - t * (q[0] - p[0]), gs - p[1] - t * (q[1] - p[1]));
    if (d < bd) {bd = d;const n = [(q[1] - p[1]) / L, -(q[0] - p[0]) / L];outDir = inRing(A, gx + n[0], gs + n[1]) ? [-n[0], -n[1]] : n;}});
  const across = [-outDir[1], outDir[0]];
  if (D.folk.gate.length > 2) {const gh = D.folk.gate[2];assert.ok(Math.sin(gh) * outDir[0] - Math.cos(gh) * outDir[1] > .9, 'the gate faces out across the edge');}
  assert.ok(inRing(A, gx - outDir[0] * 2, gs - outDir[1] * 2) && !inRing(A, gx + outDir[0] * 2, gs + outDir[1] * 2), 'the gate is on the museum\'s edge, facing out');
  for (let d = -12; d <= 4; d += .5) for (const w of [-1.2, 0, 1.2]) {const x = gx + outDir[0] * d + across[0] * w, s = gs + outDir[1] * d + across[1] * w;assert.ok(WC.canStand(wd, {x, z: s}, EYE, terrain(x, s)), `nothing in the way through the gate (${d} m, ${w} m across)`);}
  const park = (W.spots || []).find(p => p.name === 'Norsk folkemuseum' && p.k === 'parking');assert.ok(park, 'the car park');
  const start = {x: park.x, z: park.s, feet: terrain(park.x, park.s)};
  const booth = [B.booth.x, B.booth.s], r = visit('folk', wd, start, booth, [1, 0]);
  assert.deepEqual(r.walked, [1, 0]);
  // and the other three posts can be walked to as well
  let pos = {x: booth[0], z: booth[1], feet: terrain(booth[0], booth[1])};
  for (const i of [2, 3, 4]) {const [x, s] = mu.test.plate('folk', i), q = walk(wd, pos, {x, z: s}, p => Math.hypot(p.x - x, p.z - s) < 1.6);assert.ok(q.pos, `folk: walked to post ${i}? closest ${fmt(q.closest)}`);pos = q.pos;}
});

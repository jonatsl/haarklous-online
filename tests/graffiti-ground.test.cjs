// The graffiti walls stand on the ground a player walks on (issue #303). game-graffiti.js is run here on the street surface as
// surroundings.js makes it (road-surface.js over the old square and the patches): at every wall a player standing 1.6 m in
// front of it gets the paint prompt and sprays a stroke. Until 4 Dec 2026 two of the three walls had none: the long wall stood
// on a 4 m slope (its foot was the lowest end, the middle 3.3 m higher), and the corner's foot was put on the bare height
// model, 5 m over the street surface there (the player's feet were 2.3 m under it).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const {world} = require(path.join(ROOT, 'tools/make-oddjobs.cjs'));
const Wd = world();// (the map's buildings, the river: loads the old square and the patches into window)
const District = require(path.join(ROOT, 'district.js')), RS = require(path.join(ROOT, 'road-surface.js')), CT = require(path.join(ROOT, 'city-textures.js'));
for (const f of ['bridges-data.js', 'akerselva-data.js', 'holmenkollen-data.js']) require(path.join(ROOT, f));
const D = window.SURROUNDINGS, districts = window.DISTRICTS.map(d => District.decode(d));
const b = Buffer.from(D.terrain.dm, 'base64'), raw = new Int16Array(b.buffer, b.byteOffset, b.length / 2), h = new Float32Array(raw.length);for (let i = 0; i < raw.length; i++) h[i] = raw[i] / 10;
const RW = RS.world({square: {h, n: D.terrain.n, half: D.terrain.half, step: D.terrain.step, roads: D.roads}, districts, DZ: District});
const S = RS.create({...RW, bridges: RS.bridgesOf(window.BRIDGES, {kayak: window.AKERSELVA}), slabsAt: (x, s) => ['lokka', 'toyen', 'gronland', 'kampen', 'bjorvika'].includes(CT.zoneAt(x, s))});
const yLocal = (x, s) => D.ground + S.height(x, s), yNatural = (x, s) => D.ground + RW.natural(x, s);

const warn = console.warn;console.warn = () => {};const T = require(path.join(ROOT, 'vendor/three.min.js'));console.warn = warn;
const stub = () => {const p = new Proxy(function () {}, {get: (o, k) => (k === 'width' || k === 'height' ? 40 : k === Symbol.toPrimitive ? () => '' : p), set: () => true, apply: () => p});return p;};
globalThis.document = stub();
const SL = require(path.join(ROOT, 'street-life.js'));globalThis.StreetLife = SL;
const DATA = require(path.join(ROOT, 'street-life-data.js'));
require(path.join(ROOT, 'game-graffiti.js'));

test('the walls keep their number, size and order (the strokes on the server are kept per wall, in the wall\'s own coordinates)', () => {
  assert.deepEqual(DATA.graffiti.map(w => w[0]), ['Brenneriveien – the long wall', 'Brenneriveien – by Blå', 'Brenneriveien – the corner']);
  for (const w of DATA.graffiti) assert.deepEqual([w[4], w[5]], [9, 3.2], w[0] + ': 9 × 3.2 m, so a stroke kept on the server lands on the same spot of the wall');
  assert.deepEqual(DATA.graffiti[1].slice(1, 4), [-1333.46, 1795.24, 0.99], 'the wall by Blå (where people have painted) did not move');
});

test('every wall stands on the ground; a player in front of it gets the prompt and sprays a stroke', () => {
  const geoNear = new T.Group(), player = {mode: 'foot', x: 0, z: 0, feet: 0};let mini = null;
  const wld = {toWorld: (x, s) => ({x, z: s}), toLocal: (x, z) => ({x, s: z}), yLocal, yNatural, geoNear};
  const G = window.GameGraffiti.create({T, world: wld, data: DATA, player, camera: null, startMinigame: g => {mini = g;}, peers: () => [], loggedIn: () => false, online: () => false, notice() {}, markBadge() {}});
  const cam = new T.PerspectiveCamera();cam.position.set(-1345, 0, 1800);G.update(1 / 30, cam);
  assert.equal(G.test.stats().built, 3, 'the three walls are built near Blå');
  for (const W of G.test.walls) {
    const y0 = W.built.y0, foot = [];
    // the foot: on the ground along the whole wall (never more than 0.6 m buried, never floating)
    for (let t = -W.w / 2; t <= W.w / 2 + 1e-6; t += W.w / 8) {const g = yLocal(W.x + W.ux * t, W.s + W.us * t);foot.push(g);assert.ok(g >= y0 - .01 && g - y0 < .6, `${W.name}: the foot at ${t.toFixed(1)} m (${(g - y0).toFixed(2)} m over the wall's base)`);}
    // in front: free ground (not a building, not the river), within 0.6 m of the foot
    for (const o of [.6, 1.6, 2.4]) for (const t of [-W.w / 2 + .6, 0, W.w / 2 - .6]) {
      const x = W.x + W.ux * t + W.nx * o, s = W.s + W.us * t + W.ns * o;
      assert.ok(!Wd.inBuilding([x, s]) && !Wd.inWater([x, s], .3), `${W.name}: free ground ${o} m in front`);
      assert.ok(Math.abs(yLocal(x, s) - y0) < .6, `${W.name}: the ground ${o} m in front (${(yLocal(x, s) - y0).toFixed(2)} m from the base)`);
    }
    // the prompt, 1.6 m in front of the middle, feet on the ground; then a stroke
    const x = W.x + W.nx * 1.6, s = W.s + W.ns * 1.6;Object.assign(player, {mode: 'foot', x, z: s, feet: yLocal(x, s)});
    const p = G.prompt(player);assert.ok(p && p.text.includes(W.name), `${W.name}: the paint prompt (feet ${(player.feet - y0).toFixed(2)} m from the base; got ${p && p.text})`);
    p.act();assert.equal(mini, G.game);player.mode = 'minigame';player.minigame = mini;
    const st = mini.start();assert.ok(Math.abs(st.y - yLocal(x, s)) < .6, W.name + ': you stand at the wall on the ground');
    const before = W.cache.length;
    for (let k = 0; k < 20; k++) mini.update(1 / 30, {raw: {pressed: new Set(), r2: 1, move: {x: 1, y: .3}}});
    mini.update(1 / 30, {raw: {pressed: new Set(), r2: 0, move: {x: 0, y: 0}}});
    assert.equal(W.cache.length, before + 1, W.name + ': a stroke on the wall');
    const r = mini.update(1 / 30, {raw: {pressed: new Set(['circle'])}});assert.match(r.done, /Nice piece/);
    player.mode = 'foot';player.minigame = null;
  }
});

test('a wall is set on the street surface, not on the bare height model (higher than the street by the old corner spot)', () => {
  const old = ['the old corner spot', -1366.43, 1805.73, -2.2, 9, 3.2];// (where the corner wall stood until 4 Dec 2026)
  assert.ok(yNatural(old[1], old[2]) - yLocal(old[1], old[2]) > 2, 'the bare height model is above the street here');
  const wld = {toWorld: (x, s) => ({x, z: s}), toLocal: (x, z) => ({x, s: z}), yLocal, yNatural, geoNear: new T.Group()};
  const G = window.GameGraffiti.create({T, world: wld, data: {...DATA, graffiti: [old]}, player: {mode: 'foot', x: 0, z: 0, feet: 0}, camera: null, startMinigame() {}, peers: () => [], loggedIn: () => false, online: () => false, notice() {}, markBadge() {}});
  const cam = new T.PerspectiveCamera();cam.position.set(old[1], 0, old[2]);G.update(1 / 30, cam);
  const W = G.test.walls[0];assert.ok(W.built, 'built');
  assert.ok(Math.abs(W.built.y0 - yLocal(W.x, W.s)) < .6, `the base (${W.built.y0.toFixed(2)}) is on the street (${yLocal(W.x, W.s).toFixed(2)})`);
});

// The way to the ski jump at Holmenkollen (issue #329): the lift's list, the map marker at the museum door, the place a
// player stands at and its hint, the blue way signs (their arrows, where they stand), the pieces of the sign picture.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = globalThis;
if (!global.atob) global.atob = s => Buffer.from(s, 'base64').toString('binary');
const root = path.join(__dirname, '..');
require(path.join(root, 'holmenkollen-data.js'));require(path.join(root, 'holmenkollen-extra-data.js'));
const District = require(path.join(root, 'district.js')), SJ = require(path.join(root, 'ski-jump.js')), HM = require(path.join(root, 'holmenkollen-model.js'));
const Way = require(path.join(root, 'skijump-way.js'));
const H = SJ.hill(window.HOLMENKOLLEN.jump), I = H.inrun, F = HM.frameOf(window.HOLMENKOLLEN), top = I.at(I.length);
const patch = District.decode(window.DISTRICTS.find(d => d.name === 'holmenkollen'));
HM.prepare([patch], window.HOLMENKOLLEN, District, H.groundY);// (as the game does: the houses the model replaces are gone, the roads are cut on the hill)
const door = Way.markerAt(HM.MUSEUM, 3);
// the model's numbers, as game-skijump.js hands them to placeOf (the lobby floor lies about 7 m under the take-off edge)
const G = {PLATFORM: HM.PLATFORM, HOUSE: HM.HOUSE, MUSEUM: HM.MUSEUM, lobbyY: -7.3, topY: top.y, deckY: d => d <= top.d ? top.y : top.y * Math.min(1, d / top.d), groundY: H.groundY, halfWidth: HM.halfWidth, dEnd: H.dEnd};

test('the lift: ski jumping is the first choice, a stop never lists itself', () => {
  assert.deepEqual(Way.STOPS, ['jump', 'view', 'down']);
  assert.deepEqual(Way.liftChoices('down').map(c => c.id), ['jump', 'view'], 'in the museum lobby: the ski jump, then the platform');
  assert.deepEqual(Way.liftChoices('view').map(c => c.id), ['jump', 'down'], 'on the platform: the ski jump, then down');
  assert.deepEqual(Way.liftChoices('jump').map(c => c.id), ['view', 'down'], 'in the start house: the platform, then down');
  assert.equal(Way.liftChoices('down')[0].text, '⛷ Ski jump: to the start bar');
  assert.equal(Way.liftChoices('down')[1].text, 'Viewing platform');
  assert.match(Way.liftChoices('view')[1].text, /^Down/);
  for (const at of Way.STOPS) {
    assert.match(Way.liftPrompt(at), /^□ Lift: /, 'the prompt starts with the button and says it is the lift');
    for (const c of Way.liftChoices(at)) assert.ok(c.note && c.note.length > 10, `${c.id} says what is there`);
  }
  assert.match(Way.liftPrompt('down'), /ski jump.*start bar/i, 'the lobby prompt names the ski jump first');
});

test('the map marker stands at the museum door, not on the landing hill', () => {
  assert.ok(door.d > HM.MUSEUM.door[0] && door.d < HM.MUSEUM.door[1], 'in line with the door');
  assert.ok(door.o < HM.MUSEUM.o0 - 3 && door.o > HM.MUSEUM.o0 - 8, 'on the ground in front of the steps');
  const l = F.L(door.d, door.o), k = F.L(H.Kd, 0);
  assert.ok(l[0] > patch.x0 + 40 && l[0] < patch.x1 - 40 && l[1] > patch.s0 + 40 && l[1] < patch.s1 - 40, 'inside the Holmenkollen patch');
  assert.ok(Math.hypot(l[0] - k[0], l[1] - k[1]) > 150, 'far from the K point, where the marker stood before');
  assert.equal(Way.placeOf(door, -8, G), 'foot', 'the marker is at the foot of the tower');
  assert.match(Way.MARKER_LABEL, /lift in the ski museum/);
  const model = fs.readFileSync(path.join(root, 'holmenkollen-model.js'), 'utf8');
  assert.match(model, /markerAt\(MUSEUM, stepsRun\)[\s\S]{0,200}label: W\.SkiJumpWay\.MARKER_LABEL, glyph: '⛷'/, 'the model puts the ⛷ marker there');
  assert.ok(!/F\.L\(H\.Kd, 0\);poi\.push/.test(model), 'no marker on the K point any more');
  // the story's Holmenkollen stop leads to the same door
  const story = fs.readFileSync(path.join(root, 'story-data.js'), 'utf8'), m = story.match(/id: 'north', title: 'Holmenkollen', place: 'Holmenkollbakken', at: \[(-?\d+), (-?\d+)\]/);
  assert.ok(m && Math.hypot(+m[1] - l[0], +m[2] - l[1]) < 20, 'the story stop is at the museum door');
});

test('the place a player stands at, and the line it gets', () => {
  const P = HM.PLATFORM;
  assert.equal(Way.placeOf({d: -93.5, o: -7.4}, P.y, G), 'platform', 'out of the lift on the platform');
  assert.equal(Way.placeOf({d: -76, o: 5}, P.y, G), 'platform');
  assert.equal(Way.placeOf({d: -86, o: -1}, top.y, G), 'house', 'the start house is under the platform');
  assert.equal(Way.placeOf({d: -93.5, o: -9}, G.lobbyY, G), 'lobby');
  assert.equal(Way.placeOf({d: -40, o: 1.9}, G.deckY(-40), G), 'inrun', 'the stairs beside the track');
  assert.equal(Way.placeOf({d: H.Kd, o: 0}, H.groundY(H.Kd), G), 'hill', 'the K point (where the map marker stood)');
  assert.equal(Way.placeOf({d: 215, o: 5}, H.groundY(215), G), 'hill', 'the out-run');
  assert.equal(Way.placeOf({d: 190, o: 60}, H.groundY(190) + 6, G), 'stands');
  assert.equal(Way.placeOf({d: -95, o: -40}, -13, G), 'foot', 'on the road to the museum');
  assert.equal(Way.placeOf({d: -140, o: -5}, -12, G), 'foot', 'behind the tower');
  assert.equal(Way.placeOf({d: -95, o: -200}, -12, G), null, 'far off: nothing');
  assert.equal(Way.placeOf({d: -84, o: 2.8}, (top.y + G.PLATFORM.y) / 2, G), null, 'on the stair between the two floors: not the foot of the tower');
  assert.equal(Way.placeOf({d: 600, o: 0}, 0, G), null);
  assert.equal(Way.placeOf(null, 0, G), null);
  for (const p of ['hill', 'stands', 'foot', 'inrun']) assert.match(Way.hint(p), /ski museum/, `${p}: the hint names the ski museum`);
  assert.match(Way.hint('platform'), /one floor down.*□.*start bar/, 'the platform: the jump is one floor down, □ goes there');
  assert.match(Way.hint('hill'), /landing hill/);
  assert.equal(Way.hint(null), '');assert.equal(Way.hint('nowhere'), '');
  for (const t of [...Object.values(Way.HINTS), Way.FIRST]) assert.ok(t.length < 190, `one line: "${t}"`);
  assert.match(Way.FIRST, /lift in the ski museum/);
  assert.ok(Way.NEAR >= 250 && Way.NEAR <= 600);
  // after a jump: the line says on which side the out-run sign is, and □ works from the mats in front of the sign
  const up = Way.WAY_SIGNS.find(s => s.up);
  assert.match(Way.again(up.d + 25), /blue sign behind you.*start bar/);assert.match(Way.again(up.d - 25), /blue sign ahead/);
  assert.ok(Math.hypot(185 - up.d, -12 - up.o) < Way.OUTRUN.reach, 'the middle of the out-run beside the sign is within reach');
  assert.match(fs.readFileSync(path.join(root, 'game-skijump.js'), 'utf8'), /Way\.OUTRUN\.reach[\s\S]{0,200}go up to the start bar/, 'the out-run prompt uses that reach');
});

test('the way signs: the arrows point to the museum door, no sign stands on a road, in a house or on the landing hill', () => {
  const back = n => [-n[0], -n[1]];
  for (const s of Way.WAY_SIGNS) {
    assert.ok(Math.abs(Math.hypot(...s.n) - 1) < 1e-9, 'a unit direction');
    if (s.up) continue;
    // the reader of a face looks along -n; the door must be on the side the arrow shows
    for (const n of [s.n, back(s.n)]) {
      const right = [n[1], -n[0]], side = (door.d - s.d) * right[0] + (door.o - s.o) * right[1];
      assert.equal(Way.arrow(s, n, door), side > 0 ? 'R' : 'L');
      assert.ok(Math.abs(side) > 5, `the door is clearly to one side of the sign at d ${s.d} o ${s.o}`);
    }
    assert.notEqual(Way.arrow(s, s.n, door), Way.arrow(s, back(s.n), door), 'the two faces show opposite arrows');
  }
  assert.equal(Way.arrow({d: 0, o: 0}, [1, 0], {d: 0, o: 10}), 'L', 'looking up the hill, o + is on the left');
  assert.equal(Way.arrow({d: 0, o: 0}, [-1, 0], {d: 0, o: 10}), 'R', 'looking down the hill, o + is on the right');
  assert.equal(Way.WAY_SIGNS.filter(s => s.up).length, 1, 'one sign in the out-run');
  const up = Way.WAY_SIGNS.find(s => s.up);assert.ok(up.d > 160 && up.d < H.dEnd && Math.abs(up.o) < HM.halfWidth(up.d) - 2 && Math.abs(up.o) > 12, 'it stands in the out-run, beside the line a jumper comes down');
  // where they stand: both ends of the board (its posts) clear of every road, building and the landing hill
  const seg = (p, a, b) => {const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L));return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t);};
  const inside = (p, r) => {let c = false;for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;return c;};
  for (const s of Way.WAY_SIGNS) {
    const half = (s.up ? Way.OUTRUN : Way.SIGN).w / 2 + .07, ends = [-half, 0, half].map(k => F.L(s.d + s.n[1] * k, s.o - s.n[0] * k));
    for (const e of ends) {
      assert.ok(e[0] > patch.x0 + 40 && e[0] < patch.x1 - 40 && e[1] > patch.s0 + 40 && e[1] < patch.s1 - 40, 'inside the patch');
      for (const b of patch.buildings) assert.ok(!inside(e, b.ring), `the sign at d ${s.d} o ${s.o} is not in a building`);
      if (s.up) continue;
      const q = F.toJ(e[0], e[1]);assert.ok(Math.abs(q.o) > HM.halfWidth(q.d) + 2 || q.d < 0, 'not on the landing hill');
      for (const r of patch.roads) for (let i = 2; i < r.p.length; i += 2) {
        const dist = seg(e, [r.p[i - 2], r.p[i - 1]], [r.p[i], r.p[i + 1]]);
        assert.ok(dist > (r.w || 3) / 2 + .15, `the sign at d ${s.d} o ${s.o} is ${dist.toFixed(2)} m from the middle of a ${r.k} ${r.n || ''} (${r.w} m wide)`);
      }
    }
    // a road or a path passes within 12 m, so the sign is where people come
    let nearest = Infinity;const c = F.L(s.d, s.o);
    for (const r of patch.roads) for (let i = 2; i < r.p.length; i += 2) nearest = Math.min(nearest, seg(c, [r.p[i - 2], r.p[i - 1]], [r.p[i], r.p[i + 1]]));
    if (!s.up) assert.ok(nearest < 12, `the sign at d ${s.d} o ${s.o} is ${nearest.toFixed(1)} m from the nearest road`);
  }
});

test('the sign picture: the pieces fit in it and do not overlap; the model uses only pieces that exist', () => {
  const cells = Object.entries(Way.CELLS);
  for (const [n, c] of cells) {
    assert.ok(c[0] >= 0 && c[1] >= 0 && c[0] + c[2] <= Way.SIZE && c[1] + c[3] <= Way.SIZE, `${n} fits`);
    const uv = Way.cellUv(n);assert.ok(uv[0] < uv[2] && uv[1] < uv[3] && uv[0] >= 0 && uv[3] <= 1, `${n} uv`);
    for (const [m, e] of cells) if (m < n) assert.ok(c[0] >= e[0] + e[2] || e[0] >= c[0] + c[2] || c[1] >= e[1] + e[3] || e[1] >= c[1] + c[3], `${n} and ${m} do not overlap`);
  }
  assert.ok(Way.SIZE <= 1024, 'a small texture');
  const model = fs.readFileSync(path.join(root, 'holmenkollen-model.js'), 'utf8'), block = model.slice(model.indexOf('The way to the ski jump (issue #329)'));
  const used = new Set([...block.matchAll(/(?:face|board)\([^;]*?'(banner|disc|lift|start|platform|outrun|way[LR]?)'/g)].map(m => m[1]));
  for (const n of ['banner', 'disc', 'lift', 'start', 'platform']) assert.ok(used.has(n), `the model shows the ${n} sign`);
  for (const n of ['wayL', 'wayR', 'outrun']) assert.ok(Way.CELLS[n], `${n} is in the picture`);
  assert.match(block, /C\.banner[\s\S]*C\['way' \+ dir\][\s\S]*C\.outrun[\s\S]*C\.platform[\s\S]*C\.disc[\s\S]*C\.start[\s\S]*C\.lift/, 'every piece is painted');
});

test('the stair from the platform is a hole in the slab now, and the game takes the lift to three stops', () => {
  const model = fs.readFileSync(path.join(root, 'holmenkollen-model.js'), 'utf8'), game = fs.readFileSync(path.join(root, 'game-skijump.js'), 'utf8');
  assert.ok(!/cap\.box\(\(PLATFORM\.d0 \+ PLATFORM\.d1\) \/ 2, PLATFORM\.y - \.15, \(PLATFORM\.o0 \+ PLATFORM\.o1\) \/ 2/.test(model), 'the platform slab is not one piece over the stair');
  assert.match(game, /STOP_Y = \{down: M\.lobbyY, jump: M\.topY, view: M\.PLATFORM\.y\}/);
  assert.match(game, /R\.to === 'jump'\) \{[^}]*return \{done: true, at: atBar\(\)\}/, 'the ski jump stop lets you out in the start house');
  assert.match(game, /□ Sit on the start bar: start a ski jump/);
  assert.match(game, /place === 'platform'\) return \{text: '□ Ski jump: go down to the start bar/);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal(html.split('<script src="skijump-way.js"></script>').length - 1, 1, 'the script is named once');
  assert.ok(html.indexOf('skijump-way.js') < html.indexOf('holmenkollen-model.js') && html.indexOf('skijump-way.js') < html.indexOf('game-skijump.js'), 'before the model and the game');
});

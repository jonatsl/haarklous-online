// The shared tree library (issue #229, tree-models.js): its pure parts. Every kind has its variants, a tree's look depends only
// on where it stands, the mixes give the shares they say, the seasons follow the date and the snow, and the models and the
// impostor cards are sound (no NaN, inside their frame, not too heavy).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const TM = require(path.join(__dirname, '..', 'tree-models.js'));

test('every kind has 3-5 variants, and there is a bush', () => {
  const by = {};for (const m of TM.MODELS) by[m.kind] = (by[m.kind] || 0) + 1;
  for (const k of ['spruce', 'pine', 'birch']) assert.ok(by[k] >= 3 && by[k] <= 5, `${k}: ${by[k]}`);
  assert.ok(by.broad >= 3 && by.broad <= 5, `broadleaf: ${by.broad}`);
  assert.equal(by.bush, 1);
  assert.equal(TM.TREE_MODELS, TM.MODELS.length - 1);
  assert.ok(TM.MODELS.length <= 16, 'the impostor atlas has 16 cells');
});

test('a tree looks the same every time (it depends only on where it stands), with its own size, lean and turn', () => {
  const a = TM.look(123.4, -567.8, 'city', 12), b = TM.look(123.4, -567.8, 'city', 12);
  assert.deepEqual(a, b);
  const looks = Array.from({length: 400}, (_, i) => TM.look(i * 7.3, i * -3.1, 'city', 12));
  assert.ok(new Set(looks.map(l => l.m)).size >= 6, 'several models in a city street');
  for (const l of looks) {
    assert.ok(l.w > .6 && l.w < 1.5, 'width factor ' + l.w);
    assert.ok(Math.abs(l.lx) < .12 && Math.abs(l.lz) < .12, 'lean');
    assert.ok(l.a >= 0 && l.a < 2 * Math.PI + 1e-9, 'turn');
    assert.equal(l.tint.length, 3);
  }
  assert.ok(new Set(looks.map(l => l.a.toFixed(3))).size > 380, 'each its own turn');
});

test('the mixes give their shares; low spruces are young spruces', () => {
  const kindOf = m => TM.MODELS[m].kind, count = (mix, n = 4000) => {const c = {};for (let i = 0; i < n; i++) {const k = kindOf(TM.look(i * 3.7 + 1, i * 1.9 - 4000, mix, 15).m);c[k] = (c[k] || 0) + 1 / n;}return c;};
  const f = count('forest');assert.ok(f.spruce > .78 && f.spruce < .92, 'forest spruces ' + f.spruce);assert.ok(!f.broad, 'no broadleaf in the spruce forest');
  const c = count('city');assert.ok(c.broad > .5, 'city broadleaf ' + c.broad);assert.ok(c.birch > .15, 'city birches ' + c.birch);
  assert.deepEqual(Object.keys(count('spruce')), ['spruce']);
  for (let i = 0; i < 200; i++) {const l = TM.look(i * 5.1, i * 2.3, 'spruce', 4);assert.equal(TM.MODELS[l.m].id, 'spruce-young');}
  for (let m = 0; m < TM.MODELS.length; m++) assert.equal(TM.look(10, 10, 'city', 12, m).m, m, 'a chosen model is kept');
});

test('levels of detail: full models near, impostors to the clip distance, the far pass beyond', () => {
  assert.equal(TM.lodAt(10), 0);assert.equal(TM.lodAt(TM.NEAR_R - 1), 0);
  assert.equal(TM.lodAt(TM.NEAR_R + 1), 1);assert.equal(TM.lodAt(449), 1);assert.equal(TM.lodAt(451), 2);
  assert.equal(TM.lodAt(500, 800), 1);
});

test('seasons: snow makes broadleaf trees bare; with the real date, autumn colours and bare winter trees', () => {
  assert.deepEqual(TM.season({month: 7, day: 1}), TM.season({month: 1, day: 1}), 'without the real date the season is summer');
  assert.equal(TM.season({month: 7, day: 1}).bare, 0);
  assert.equal(TM.season({month: 7, day: 1, snow: .9}).bare, 1);
  assert.equal(TM.season({month: 7, day: 1, snow: .9}).snow, .9);
  assert.equal(TM.season({month: 1, day: 15, real: true}).bare, 1);
  assert.equal(TM.season({month: 6, day: 15, real: true}).bare, 0);
  assert.equal(TM.season({month: 6, day: 15, real: true}).autumn, 0);
  const oct = TM.season({month: 10, day: 15, real: true});assert.ok(oct.autumn > .8 && oct.bare < .5, JSON.stringify(oct));
  assert.equal(TM.season({month: 11, day: 20, real: true}).bare, 1);
  assert.equal(TM.season({month: 5, day: 10, real: true}).bare, 0);
});

test('every model is sound: no NaN, inside its frame, one unit tall, not too heavy', () => {
  for (const m of TM.MODELS) {
    const b = TM.build(m), n = b.pos.length / 3;
    assert.equal(b.nor.length, n * 3);assert.equal(b.uvA.length, n * 2);assert.equal(b.uvB.length, n * 2);assert.equal(b.col.length, n * 3);assert.equal(b.info.length, n * 3);
    for (const a of [b.pos, b.nor, b.uvA, b.uvB, b.col, b.info]) assert.ok(a.every(Number.isFinite), m.id + ': finite');
    for (let i = 0; i < b.index.length; i++) assert.ok(b.index[i] < n, m.id + ': index in range');
    let y0 = Infinity, y1 = -Infinity, r = 0;for (let i = 0; i < b.pos.length; i += 3) {y0 = Math.min(y0, b.pos[i + 1]);y1 = Math.max(y1, b.pos[i + 1]);r = Math.max(r, Math.hypot(b.pos[i], b.pos[i + 2]));}
    assert.ok(y0 > (m.kind === 'bush' ? -.3 : -.2) && y0 < .05, m.id + ': stands on the ground (low branches may touch it) ' + y0);
    assert.ok(y1 > .9 && y1 < 1.2, m.id + ': one unit tall ' + y1);
    assert.ok(r < (m.kind === 'bush' ? 1.3 : .6), m.id + ': crown radius ' + r);
    assert.ok(b.index.length / 3 <= 700, m.id + ': triangles ' + b.index.length / 3);
    for (let i = 0; i < b.info.length; i += 3) assert.ok([0, 1, 2].includes(b.info[i]), m.id + ': part type');
    // trunk and branches are there (bark), and needles or leaves
    const types = new Set();for (let i = 0; i < b.info.length; i += 3) types.add(b.info[i]);
    if (m.kind !== 'bush') assert.ok(types.has(0) && types.size > 1, m.id + ': bark and foliage');
  }
  assert.deepEqual(TM.build(TM.MODELS[0]).pos, TM.build(TM.MODELS[0]).pos, 'built the same every time');
});

test('impostor cards: planes through the trunk plus a top card', () => {
  for (const planes of [2, 3]) {
    const g = TM.impostorGeometry(planes), n = g.pos.length / 3;
    assert.equal(n, (planes + 1) * 4);assert.equal(g.index.length, (planes + 1) * 6);
    const cards = new Set();for (let i = 0; i < g.iv.length; i += 3) cards.add(g.iv[i]);
    assert.deepEqual([...cards].sort((a, b) => a - b), [...Array.from({length: planes}, (_, k) => k), 9]);
    for (let i = 0; i < g.iv.length; i++) assert.ok(Number.isFinite(g.iv[i]));
  }
});

test('hash is stable and spread', () => {
  assert.equal(TM.hash(12.5), TM.hash(12.5));
  const v = Array.from({length: 1000}, (_, i) => TM.hash(i));assert.ok(v.every(x => x >= 0 && x < 1));
  const mean = v.reduce((a, b) => a + b) / v.length;assert.ok(Math.abs(mean - .5) < .05);
  assert.equal(TM.hashXS(3, 4, 9), TM.hashXS(3, 4, 9));assert.notEqual(TM.hashXS(3, 4, 9), TM.hashXS(4, 3, 9));
});

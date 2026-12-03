// Ramps up to a bridge come down to the ground again (issue #183). A ramp at a fixed grade never met the ground where the ground
// fell away from the bridge faster than the ramp, and the rise was handed on from street to street: from Sinsen down
// Trondheimsveien and Mailundveien to the foot of Torshovdalen, Fagerheimgata, Christian Michelsens gate and Carl Berners plass,
// the streets stood 9–17 m above the ground beside them, with walls along their edges. Built from the same data and code as the
// game (tools/road-roughness.cjs loads every patch and the bridges like surroundings.js does).
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../tools/road-roughness.cjs');
const L = R.load(), S = L.surface;

// Points within `r` of a bridge deck (its ramps may stand above the ground there).
const cells = new Map(), key = (i, j) => i * 65536 + j;
for (const d of S.decks) for (let t = 0; t <= d.L; t += 4) {const p = R.along(d, Math.min(t, d.L - .01)), k = key(Math.floor(p.x / 50) + 32768, Math.floor(p.s / 50) + 32768);if (!cells.has(k)) cells.set(k, []);cells.get(k).push([p.x, p.s]);}
function deckWithin(x, s, r) {
  const n = Math.ceil(r / 50);
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const [px, ps] of cells.get(key(Math.floor(x / 50) + 32768 + a, Math.floor(s / 50) + 32768 + b)) || []) if (Math.hypot(px - x, ps - s) < r) return true;
  return false;
}

// The foot of Torshovdalen (where Mailundveien meets Fagerheimgata) and the streets south of it to Carl Berners plass.
const BOX = {x0: -600, x1: 300, s0: 450, s1: 1250};
const NAMES = ['Mailundveien', 'Fagerheimgata', 'Christian Michelsens gate', 'Trondheimsveien', 'Carl Berners plass', 'Grenseveien', 'Hasleveien',
  'Rosenhoffgata', 'Sinsenveien', 'Konghellegata', 'Olaf Schous vei', 'Askergata', 'Jørgen Løvlands gate', 'Strømstadgata', 'Vågebyveien'];
const inBox = p => p.x >= BOX.x0 && p.x <= BOX.x1 && p.s >= BOX.s0 && p.s <= BOX.s1;
const streets = S.chains.filter(c => !c.path && NAMES.includes(c.n));

test('the streets at the foot of Torshovdalen and south of it lie on the ground', () => {
  assert.ok(streets.length > 30, `found ${streets.length} street pieces`);
  const bad = [];let n = 0;
  for (const c of streets) for (let t = 2.5; t < c.L - 2.5; t += 5) {
    const p = R.along(c, t);if (!inBox(p) || deckWithin(p.x, p.s, 40)) continue;n++;
    const over = S.height(p.x, p.s) - S.natural(p.x, p.s);
    if (Math.abs(over) > .75) bad.push(`${c.n} at (${p.x.toFixed(0)}, ${p.s.toFixed(0)}): ${over.toFixed(1)} m over the ground`);
  }
  assert.ok(n > 1000, `${n} samples`);
  assert.deepEqual(bad.slice(0, 20), [], `${bad.length} places`);
});

test('... with no wall or step between the pavement and the ground beside it', () => {
  // Out from the outer edge of the pavement (or the road's edge) in 0.25 m steps to where the ground has eased back to the real
  // ground (two ground cells: 8 m in the old square, 16 m in the patches): the drawn ground's steepest step is no more than 0.3 m
  // over the real ground's steepest step along the same line (a wall; a real bank stays a bank), and it ends within 1.5 m of the
  // real ground. Places where another street
  // eases the ground (its carriageway, pavement and two ground cells) are left out.
  const bad = [];let n = 0;
  for (const c of streets) for (let t = 2.5; t < c.L - 2.5; t += 5) {
    const p = R.along(c, t);if (!inBox(p) || deckWithin(p.x, p.s, 40)) continue;
    const edge = c.hw + c.sw, g = L.W.gridFor(p.x, p.s), cell = g ? g.step : 4, out = 2 * cell + 1;
    for (const side of [-1, 1]) {
      const nx = -p.fs * side, ns = p.fx * side, at = d => [p.x + nx * (edge + d), p.s + ns * (edge + d)];
      let prev = S.height(...at(-.05)), prevN = S.natural(...at(-.05)), jump = 0, jumpN = 0, off = null;
      for (let d = .25; d <= out; d += .25) {
        const [x, s] = at(d);
        if (S.near(x, s, []).some(o => {const q = S.chains[o.c];return q !== c && o.d < q.hw + q.sw + 2 * cell + 1;})) break;
        const h = S.height(x, s), hn = S.natural(x, s);jump = Math.max(jump, Math.abs(h - prev));jumpN = Math.max(jumpN, Math.abs(hn - prevN));prev = h;prevN = hn;
        if (d === out) {off = h - hn;n++;}
      }
      if (jump > jumpN + .3 || (off !== null && Math.abs(off) > 1.5)) bad.push(`${c.n} at (${p.x.toFixed(0)}, ${p.s.toFixed(0)}) side ${side}: step ${jump.toFixed(2)} m (real ground ${jumpN.toFixed(2)} m)${off === null ? '' : `, ${off.toFixed(1)} m off the ground ${out} m out`}`);
    }
  }
  assert.ok(n > 400, `${n} lines out to the eased ground`);
  assert.deepEqual(bad.slice(0, 20), [], `${bad.length} places`);
});

test('everywhere: no street stands over 1.5 m above the ground further than 150 m from a bridge', () => {
  const bad = [];
  for (const c of S.chains) {
    if (c.path) continue;let worst = null;
    for (let t = 0; t <= c.L; t += 5) {
      const p = R.along(c, Math.min(Math.max(t, .01), c.L - .01)), over = S.profAt(c, Math.min(t, c.L)) - S.natural(p.x, p.s);
      if (over > 1.5 && (!worst || over > worst.over) && !deckWithin(p.x, p.s, 150)) worst = {over, x: p.x, s: p.s};
    }
    if (worst) bad.push(`${c.n || c.k} at (${worst.x.toFixed(0)}, ${worst.s.toFixed(0)}): ${worst.over.toFixed(1)} m`);
  }
  assert.deepEqual(bad, []);
});

test('the old square\'s 4 m ground meets the patches\' 8 m ground with no step', () => {
  // Along each edge of the old square (|x| or |s| = 760) where a patch lies beyond, every 0.5 m: the drawn ground just inside
  // and just outside (on a carriageway either side, the street's own level counts, so those points are left out). Before issue
  // #183 the two grids eased the ground beside a street over different distances and met with steps up to 2.3 m (8 cm on average
  // away from carriageways); where a street's band cuts the small triangles but not the big ones, up to 0.2 m are left.
  const H = 760, ROAD = S.C.ROAD, out = [];let n = 0, sum = 0;
  for (const f of [t => [[t, H - .02], [t, H + .02]], t => [[t, -H + .02], [t, -H - .02]], t => [[H - .02, t], [H + .02, t]], t => [[-H + .02, t], [-H - .02, t]]]) {
    for (let t = -H + 1; t <= H - 1; t += .5) {
      const [[ax, as], [bx, bs]] = f(t), g = L.W.gridFor(bx, bs);if (!g || g.id === 0) continue;
      if (S.classAt(ax, as) === ROAD || S.classAt(bx, bs) === ROAD) continue;
      const d = Math.abs(S.height(bx, bs) - S.height(ax, as));n++;sum += d;
      if (d > .25) out.push(`(${ax.toFixed(1)}, ${as.toFixed(1)}): ${d.toFixed(2)} m`);
    }
  }
  assert.ok(n > 5000, `${n} points`);
  assert.ok(sum / n < .01, `mean step ${(sum / n * 100).toFixed(1)} cm`);
  assert.deepEqual(out.slice(0, 20), [], `${out.length} places`);
});

// Where your dog walks (issue #260 follow-up): beside-and-ahead of you, in your view; behind you on your path where there is no room.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const P = require(path.join(__dirname, '..', 'pets.js'));

const EYE = 1.65, HALF_VIEW = 35 * Math.PI / 180;// the game camera: 70° high
const fwd = yaw => [-Math.sin(yaw), -Math.cos(yaw)], left = yaw => [-Math.cos(yaw), Math.sin(yaw)];
const rel = (p, h) => {const dx = h.x - p.x, dz = h.z - p.z, [fx, fz] = fwd(p.yaw), [lx, lz] = left(p.yaw);return {ahead: dx * fx + dz * fz, left: dx * lx + dz * lz};};

test('on the lead the dog walks ahead of you and to your left, for any heading', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -2.3, 5])
    for (const speed of [0, 1.4, 3.5, 6]) {
      const p = {x: 12, z: -40, yaw, speed}, h = P.heel(p, {H: P.BREEDS[0].H}), r = rel(p, h);
      assert.ok(r.ahead >= 1.2 && r.ahead <= 2.4, `ahead ${r.ahead} at yaw ${yaw}, speed ${speed}`);
      assert.ok(Math.abs(r.left - .75) < 1e-9, `left ${r.left}`);
    }
});

test('it is about 1.8 m ahead when you stand and walk, a bit further when you run', () => {
  const lab = {H: P.BREEDS[0].H}, a0 = P.heel({x: 0, z: 0, yaw: 0, speed: 0}, lab).ahead, a1 = P.heel({x: 0, z: 0, yaw: 0, speed: 1.4}, lab).ahead, a6 = P.heel({x: 0, z: 0, yaw: 0, speed: 6}, lab).ahead;
  assert.ok(a0 > 1.6 && a0 < 1.85, `standing ${a0}`);
  assert.ok(a1 > a0 && a1 < 2.05, `walking ${a1}`);
  assert.ok(a6 > a1 && a6 <= 2.4, `running ${a6}`);
});

test('every breed is inside the view when you look straight ahead (its back above the lower edge)', () => {
  for (const B of P.BREEDS) {
    const h = P.heel({x: 0, z: 0, yaw: 0, speed: 0}, {H: B.H}), d = Math.hypot(h.x, h.z), down = Math.atan2(EYE - B.H * .95, d);
    assert.ok(down < HALF_VIEW - 2 * Math.PI / 180, `${B.id}: ${(down * 180 / Math.PI).toFixed(1)}° down`);
  }
});

test('off the lead it ranges further out, still ahead of you', () => {
  const p = {x: 0, z: 0, yaw: 1, speed: 1.4}, on = rel(p, P.heel(p, {H: .5})), off = rel(p, P.heel(p, {H: .5, free: true}));
  assert.ok(off.ahead > on.ahead && off.left > on.left && off.ahead <= 3.4);
});

test('the right side when you ask for it (the side away from the kerb)', () => {
  const p = {x: 0, z: 0, yaw: 0, speed: 1}, r = rel(p, P.heel(p, {side: -1, H: .5}));
  assert.ok(r.left < -.7 && r.ahead > 1.2);
});

test('a doorway, a narrow gap or stairs: behind you on your path; otherwise beside-and-ahead', () => {
  assert.equal(P.leadPlace({}), 'heel');
  assert.equal(P.leadPlace({blocked: true}), 'trail');// the spot or the way to it is in a wall (a doorway)
  assert.equal(P.leadPlace({stairs: true}), 'trail');
});

test('kerb side: away from the traffic, with a margin so it does not flip; your left where there is no road', () => {
  assert.equal(P.kerbSide(Infinity, Infinity, -1), 1);
  assert.equal(P.kerbSide(6, 7, -1), 1);// no road near: left
  assert.equal(P.kerbSide(3.2, 5.7, 1), -1);// the road is on your left (measured in the game: 3.2 and 5.7): it walks on your right
  assert.equal(P.kerbSide(7.2, 3.2, 1), 1);// the road on your right (measured: 7.19 and 3.19): your left
  assert.equal(P.kerbSide(3.2, 3.4, 1), 1);// both sides about the same (a crossing): it stays where it is
  assert.equal(P.kerbSide(5.7, 3.2, -1), 1);// the road on your right: back to the left
  assert.equal(P.kerbSide(3.3, 3.5, -1), -1);
  assert.equal(P.kerbSide(4.6, 4.9, -1), -1);// still near a road: it keeps its side
});

test('the spots to try: its side, the other side, then closer in (a counter in front of you)', () => {
  const p = {x: 3, z: 4, yaw: .7, speed: 0}, S = P.heelSpots(p, {side: 1, H: .56});
  assert.equal(S.length, 4);
  const r = S.map(s => rel(p, s));
  assert.ok(r[0].left > .7 && r[1].left < -.7, 'its side first, then the other');
  assert.ok(r[2].ahead < r[0].ahead && r[2].left > 0 && r[3].left < 0, 'then closer in');
  for (const q of r) assert.ok(Math.hypot(q.ahead, q.left) >= 1.2, 'never on top of you');
  // a counter 1.5 m in front of you: the close spots are the ones with room
  const room = s => rel(p, s).ahead < 1.4;
  assert.equal(S.find(room).near, true);
});

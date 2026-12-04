/* A dog of your own (issue #260, idea 43: "Pets: a dog to walk in the parks"). The pure part (Node-tested, tests/pets.test.cjs):
 *   BREEDS (shape numbers and coats), NAMES, PRICE, KEY + newState / load / save / merge (saved: which dog, its name; account progress)
 *   gaitOf(speed, breed) -> 'stand' | 'walk' | 'trot' | 'gallop', GAITS (stride, leg phase offsets, swing), legAngles(gait, phase, leg)
 *   Trail (your path, so the dog follows where you walked: stairs, doors, round corners), lead(dog, hand, length)
 *   netPack(dog) / netRead(arr): the dog in the player state `st.pet` (small numbers; older games ignore it)
 *   heel(player, opts) -> {x, z, ahead, lat}: where a dog walking with you wants to be (ahead of you and to one side, in your view),
 *   heelSpots(player, opts) (the spots to try, best first), leadPlace({blocked, stairs}) -> 'heel' | 'trail',
 *   kerbSide(trafficLeft, trafficRight, side) -> 1 (left) | -1 (right)
 * The browser part (the model, the walk, fetch, the lead, other players' dogs) is game-pets.js.
 * Local frame of a dog: forward -z, up +y (as the player figures). Lengths in metres.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Pets = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-pets-v1';
  // H: height at the shoulders, L: shoulder to hip, R: body radius, head: skull radius, snout: muzzle length, leg: leg radius,
  // ears: 'drop' | 'prick' | 'semi', tail: 'otter' | 'brush' | 'thin' | 'curl', run: top speed (m/s).
  // coats: [name, main, under, dark, pattern]; pattern says which parts take the under colour.
  const BREEDS = [
    {id: 'lab', name: 'Labrador', H: .56, L: .58, R: .145, head: .098, snout: .13, leg: .04, ears: 'drop', tail: 'otter', run: 9,
      coats: [['yellow', 0xd8ad62, 0xe9cf98, 0x3a2a22, 'belly'], ['black', 0x1c1a19, 0x26231f, 0x0e0d0c, 'plain'], ['chocolate', 0x5a3522, 0x6a4430, 0x2a1810, 'plain']]},
    {id: 'collie', name: 'Border collie', H: .52, L: .54, R: .12, head: .09, snout: .12, leg: .034, ears: 'semi', tail: 'brush', run: 9.5,
      coats: [['black and white', 0x18181a, 0xf2f0ea, 0x0c0c0c, 'collie'], ['red and white', 0x7a3f22, 0xf2efe6, 0x2a1810, 'collie']]},
    {id: 'dachs', name: 'Dachshund', H: .25, L: .44, R: .09, head: .07, snout: .1, leg: .026, ears: 'drop', tail: 'thin', run: 5.5,
      coats: [['red', 0x9a4b24, 0xa95a2e, 0x1a1210, 'plain'], ['black and tan', 0x1d1917, 0xa0612c, 0x0d0b0a, 'tan']]},
    {id: 'elghund', name: 'Norwegian elkhound', H: .5, L: .5, R: .135, head: .09, snout: .1, leg: .036, ears: 'prick', tail: 'curl', run: 8.5,
      coats: [['grey', 0x86857e, 0xcfcdc4, 0x22211f, 'saddle']]}
  ];
  const NAMES = ['Bamse', 'Luna', 'Rex', 'Tassen', 'Molly', 'Kira', 'Balder', 'Fido', 'Nala', 'Bella', 'Odin', 'Frøya'];
  const PRICE = {lab: 4900, collie: 4500, dachs: 3900, elghund: 4200};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const int = v => Number.isInteger(v) ? v : -1;

  // ---------- Saved ----------
  const newState = () => ({v: 1, dog: null});// dog: {breed, coat, name, since}
  function validDog(d) {
    if (!d || typeof d !== 'object') return null;const b = int(d.breed), c = int(d.coat), n = int(d.name);
    if (b < 0 || b >= BREEDS.length || c < 0 || c >= BREEDS[b].coats.length || n < 0 || n >= NAMES.length) return null;
    return {breed: b, coat: c, name: n, since: Number.isFinite(+d.since) ? +d.since : 0};
  }
  function load(text) {let o = null;try {o = typeof text === 'string' ? JSON.parse(text) : text;} catch {o = null;}const s = newState();if (o && typeof o === 'object') s.dog = validDog(o.dog);return s;}
  const save = s => JSON.stringify({v: 1, dog: s.dog});
  // Two copies (account progress): the dog you got first is the one you keep.
  function merge(a, b) {const x = load(a), y = load(b);const d = !x.dog ? y.dog : !y.dog ? x.dog : (y.dog.since && y.dog.since < x.dog.since ? y.dog : x.dog);return save({v: 1, dog: d});}

  // ---------- Gaits ----------
  // stride: metres per cycle at shoulder height .56 (scaled by H); off: each leg's phase [LF, RF, LH, RH]; swing / bend: radians.
  const GAITS = {
    walk: {stride: .62, off: [.25, .75, 0, .5], swing: .32, bend: .55, bob: .006},
    trot: {stride: 1.05, off: [0, .5, .5, 0], swing: .48, bend: .8, bob: .014},
    gallop: {stride: 1.9, off: [.52, .62, 0, .1], swing: .78, bend: 1.05, bob: .03}
  };
  function gaitOf(speed, breed) {
    const k = breed ? breed.H / .56 : 1;// a small dog changes gait at lower speeds
    return speed < .08 ? 'stand' : speed < 1.7 * Math.sqrt(k) ? 'walk' : speed < 4.3 * Math.sqrt(k) ? 'trot' : 'gallop';
  }
  // A leg's angles at a gait's phase (0..1). leg: 0 LF, 1 RF, 2 LH, 3 RH. upper: + = forward; lower: the knee or elbow bend
  // (+ folds the lower leg back for a front leg, a hock flexes for a hind leg); lift: 0..1 (paw in the air).
  function legAngles(gait, phase, leg) {
    const G = GAITS[gait];if (!G) return {upper: 0, lower: 0, lift: 0};
    const p = (phase + G.off[leg]) % 1, a = 2 * Math.PI * p, s = Math.sin(a), c = Math.cos(a);
    // The paw is on the ground while the leg moves back (s falling), in the air while it swings forward (c > 0).
    const lift = Math.max(0, c), front = leg < 2;
    const upper = G.swing * s * (front ? 1 : .85);
    const lower = G.bend * lift * (front ? 1 : .8);
    return {upper, lower, lift};
  }

  // ---------- Your path ----------
  // Points (x, y, z) every `step` metres as you walk; the dog walks along them. at(back) -> the point `back` metres behind the
  // newest along the path (and its index), cut(i) drops the points before i once the dog has passed them.
  class Trail {
    constructor(step = .35, max = 160) {this.step = step;this.max = max;this.p = [];}
    push(x, y, z) {
      const l = this.p[this.p.length - 1];
      if (l && Math.hypot(x - l.x, z - l.z) < this.step && Math.abs(y - l.y) < .25) return false;
      if (l && Math.hypot(x - l.x, z - l.z) > 6) this.p.length = 0;// a jump (teleport, a seat): start again
      this.p.push({x, y, z});if (this.p.length > this.max) this.p.splice(0, this.p.length - this.max);return true;
    }
    clear() {this.p.length = 0;}
    get length() {return this.p.length;}
    // The path length from point i to the newest.
    from(i) {let d = 0;for (let k = Math.max(0, i); k + 1 < this.p.length; k++) d += Math.hypot(this.p[k + 1].x - this.p[k].x, this.p[k + 1].z - this.p[k].z);return d;}
    nearest(x, z) {let best = -1, bd = Infinity;this.p.forEach((q, i) => {const d = Math.hypot(q.x - x, q.z - z);if (d < bd) {bd = d;best = i;}});return {i: best, d: bd};}
  }
  // On the lead: the dog may be at most `length` metres from your hand (it is pulled along, and stops pulling ahead).
  function lead(dog, hand, length) {
    const dx = dog.x - hand.x, dz = dog.z - hand.z, d = Math.hypot(dx, dz);
    if (d <= length) return {x: dog.x, z: dog.z, taut: d > length * .92};
    return {x: hand.x + dx / d * length, z: hand.z + dz / d * length, taut: true};
  }

  // ---------- Online ----------
  // st.dg = [breed, coat, name, x·10, z·10, yaw·100, act] (act: 0 moving, 1 sitting, 2 a ball in its mouth, 3 sniffing, 4 at home
  // (not shown)); others draw it walking toward where it was last seen.
  const ACTS = ['move', 'sit', 'carry', 'sniff', 'home'];
  function netPack(d) {return [d.breed, d.coat, d.name, Math.round(d.x * 10), Math.round(d.z * 10), Math.round(d.yaw * 100), Math.max(0, ACTS.indexOf(d.act))];}
  function netRead(a) {
    if (!Array.isArray(a) || a.length < 7) return null;const b = int(a[0]), c = int(a[1]), n = int(a[2]);
    if (b < 0 || b >= BREEDS.length || c < 0 || c >= BREEDS[b].coats.length || n < 0 || n >= NAMES.length) return null;
    if (![a[3], a[4], a[5]].every(Number.isFinite)) return null;
    return {breed: b, coat: c, name: n, x: a[3] / 10, z: a[4] / 10, yaw: a[5] / 100, act: ACTS[clamp(int(a[6]), 0, ACTS.length - 1)] || 'move'};
  }
  const angleTo = (from, to) => {let d = to - from;while (d > Math.PI) d -= 2 * Math.PI;while (d < -Math.PI) d += 2 * Math.PI;return d;};
  // Where a dog walking with you wants to be (the game is first person on foot, so it must be where you see it): ahead of you and to one
  // side (side 1 = your left, -1 = your right), just far enough that its back is inside the lower part of the view when you look
  // straight ahead (eye 1.65 m; the view is 70° high, so 35° down; we keep 5° inside). A little further ahead the faster you walk.
  // p: {x, z, yaw, speed}; o: {side, H (the dog's shoulder height), eye, free (off the lead: a bit wider and further out)}.
  const VIEW_DOWN = Math.tan(30 * Math.PI / 180);
  function heel(p, o = {}) {
    const side = o.side === -1 ? -1 : 1, H = o.H || .5, eye = o.eye || 1.65, sp = clamp(p.speed || 0, 0, 6), lat = o.free ? 1 : .75;
    const need = (eye - H * .95) / VIEW_DOWN, ahead = clamp(Math.sqrt(Math.max(0, need * need - lat * lat)) + sp * (o.free ? .35 : .1), 1.2, o.free ? 3.4 : 2.4);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), lx = -Math.cos(p.yaw), lz = Math.sin(p.yaw);
    return {x: p.x + fx * ahead + lx * lat * side, z: p.z + fz * ahead + lz * lat * side, ahead, lat: lat * side};
  }
  // The spots to try, best first: its side, the other side, then closer in (1.1 m ahead, .65 m out) on each side; the game takes the
  // first with room (a counter, a shelf, a wall in the way: the next one).
  function heelSpots(p, o = {}) {
    const side = o.side === -1 ? -1 : 1, near = (s, k) => {const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), lx = -Math.cos(p.yaw) * s, lz = Math.sin(p.yaw) * s;return {x: p.x + fx * 1.1 + lx * .65, z: p.z + fz * 1.1 + lz * .65, ahead: 1.1, lat: .65 * s, side: s, near: k};};
    return [{...heel(p, {...o, side}), side}, {...heel(p, {...o, side: -side}), side: -side}, near(side, true), near(-side, true)];
  }
  // On the lead: beside-and-ahead, or behind you on your path where there is no room for that (the spot or the way to it is in a wall:
  // a doorway, a narrow gap; or stairs and steep steps).
  const leadPlace = ({blocked = false, stairs = false} = {}) => blocked || stairs ? 'trail' : 'heel';
  // Which side: away from the traffic where the game knows the roads, else your left. tl, tr: the traffic distance 2 m to your left
  // and right (world.trafficDistance: the distance to a car road's centre line in road widths; seen in the game: 3 when the road is
  // about 5 m away; tram-only streets are not in it); a margin, so it does not flip at every step.
  function kerbSide(tl, tr, side = 1) {
    if (!Number.isFinite(tl) || !Number.isFinite(tr) || (tl > 5 && tr > 5)) return 1;
    if (side === 1 && tl < 4 && tr > tl + .5) return -1;
    if (side === -1 && tr < 4 && tl > tr + .5) return 1;
    return side === -1 ? -1 : 1;
  }
  return {KEY, BREEDS, NAMES, PRICE, newState, load, save, merge, validDog, GAITS, gaitOf, legAngles, Trail, lead, ACTS, netPack, netRead, angleTo, clamp, heel, heelSpots, leadPlace, kerbSide, VIEW_DOWN};
});

/* The way to the ski jump at Holmenkollen (issue #329): everything that tells a player where to go, as pure data and logic.
 * A player who took the lift came out on the viewing platform and found no start bar: the stair down was hidden under the floor
 * and nothing named the next step. So: the lift has three stops with ski jumping first, the map marker stands at the museum
 * door, blue signs point to that door, and every place round the hill has one line that says where the jump starts.
 * - STOPS / liftChoices(at) / liftPrompt(at): the lift's stops ('down' the museum lobby, 'jump' the start house, 'view' the
 *   viewing platform) and the list a stop shows (never the stop itself; ski jumping first).
 * - placeOf(q {d, o}, y, G) -> 'house' | 'platform' | 'lobby' | 'inrun' | 'hill' | 'stands' | 'foot' | null: where a player
 *   stands, in the jump's frame (d along the hill from the take-off edge, o to the right, y up from the edge).
 *   G = {PLATFORM, HOUSE, MUSEUM, lobbyY, topY, deckY(d), groundY(d), halfWidth(d), dEnd}.
 * - hint(place) -> one line for that place ('' when the place needs none).
 * - markerAt(MUSEUM, stepsRun) -> {d, o}: the map marker, on the ground in front of the museum's steps.
 * - WAY_SIGNS: the blue way signs [{d, o, n [nd, no] (the way the front looks), up (the sign in the out-run)}]; SIGN / OUTRUN
 *   their boards {w, h, low};
 *   arrow(pos, n, target) -> 'L' | 'R': the arrow a sign shows to someone who reads its front.
 * - again(d) -> the line after a jump: where the blue out-run sign is from where the jumper stopped.
 * - CELLS: the pictures of the one sign texture (pixels of a 1024 x 1024 canvas: x, y, w, h); cellUv(name) -> [u0, v0, u1, v1].
 * - NEAR (m): how near the tower a player gets the first notice; FIRST: that notice.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkiJumpWay = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const STOPS = ['jump', 'view', 'down'];// the order of the list: ski jumping first
  const LIFT = {
    jump: {text: '⛷ Ski jump: to the start bar', note: 'the start house at the top of the in-run · sit on the bar and jump'},
    view: {text: 'Viewing platform', note: 'the top of the tower · Oslo and the fjord below'},
    down: {text: 'Down: the ski museum', note: 'the lobby and the way out'}
  };
  const liftChoices = at => STOPS.filter(id => id !== at).map(id => ({id, text: LIFT[id].text, note: LIFT[id].note}));
  const liftPrompt = at => at === 'down' ? '□ Lift: ⛷ ski jump (to the start bar) · viewing platform'
    : at === 'jump' ? '□ Lift: viewing platform · down to the ski museum' : '□ Lift: ⛷ ski jump (to the start bar) · down to the ski museum';
  const inRect = (q, r, m = 0) => q.d >= r.d0 - m && q.d <= r.d1 + m && q.o >= r.o0 - m && q.o <= r.o1 + m;

  function placeOf(q, y, G) {
    if (!q || !G || !isFinite(q.d) || !isFinite(q.o)) return null;
    if (inRect(q, G.PLATFORM) && Math.abs(y - G.PLATFORM.y) < 1.5) return 'platform';
    if (inRect(q, G.HOUSE) && Math.abs(y - G.topY) < 1.6) return 'house';
    if (inRect(q, G.MUSEUM) && Math.abs(y - G.lobbyY) < 1.6) return 'lobby';
    if (q.d > G.HOUSE.d1 && q.d < 6.5 && Math.abs(q.o) < 3 && Math.abs(y - G.deckY(Math.min(0, q.d))) < 2.2) return 'inrun';
    const w = G.halfWidth(q.d), side = Math.abs(q.o) - w;
    if (q.d >= 6 && q.d <= G.dEnd + 30) {
      if (side <= 3 && Math.abs(y - G.groundY(Math.min(q.d, G.dEnd))) < 5) return 'hill';
      if (side <= 60 && q.d >= 20) return 'stands';
    }
    if (q.d > -175 && q.d < 20 && Math.abs(q.o) < 80 && y < G.lobbyY + 14) return 'foot';// (on the ground: not on the tower's stair or roof)
    return null;
  }
  const HINTS = {
    platform: 'The viewing platform. Ski jumping is one floor down: □ takes you to the start bar.',
    house: 'The start house: the start bar is straight ahead, at the end of the yellow line.',
    lobby: 'The ski museum: the lift is straight ahead. Its first choice is the ski jump.',
    inrun: '⛷ The start bar is at the top of these stairs. The lift in the ski museum goes there too.',
    hill: '⛷ This is the landing hill. The jump starts at the top of the tower: take the lift in the ski museum at the tower’s foot, or go to the blue sign at the end of the out-run.',
    stands: '⛷ Ski jumping: the lift in the ski museum at the foot of the tower, or the blue sign at the end of the out-run.',
    foot: '⛷ Ski jumping: walk into the ski museum (the blue signs) and take the lift to the start bar.'
  };
  const hint = place => HINTS[place] || '';
  const markerAt = (MUSEUM, stepsRun) => ({d: (MUSEUM.door[0] + MUSEUM.door[1]) / 2, o: MUSEUM.o0 - stepsRun - 1});
  const MARKER_LABEL = 'Ski jumping: the lift in the ski museum (Holmenkollbakken)';

  // Blue way signs where the roads and paths come in (jump frame). n = the way the front looks; the back shows the same sign
  // with its own arrow. Kongeveien passes on the left; its side road goes to the museum door; the road from the metro ends
  // beside the take-off on the right; a path comes in behind the tower; the last one stands in the out-run.
  const unit = (a, b) => {const L = Math.hypot(a, b) || 1;return [a / L, b / L];};
  const WAY_SIGNS = [
    {d: -86.5, o: -99, n: unit(7, 8)},// Kongeveien, where the side road to the museum leaves it
    {d: 37.5, o: 39.5, n: unit(.17, 1)},// the end of the road from the metro, right of the take-off
    {d: -42.5, o: 52.5, n: unit(0, 1)},// the service road on the right, where the footpath under the in-run starts
    {d: -114, o: -12.5, n: unit(-1, 0)},// behind the tower
    {d: -77, o: -14, n: unit(.65, .76)},// the footpath that comes under the in-run from the right, at the museum's corner
    {d: 192, o: -21, n: unit(-1, 0), up: true}// the out-run, where a jumper stops: the jumpers' way up
  ];
  const SIGN = {w: 3.6, h: 1.8, low: 2.2}, OUTRUN = {w: 4.4, h: 2.2, low: 2.2, reach: 14};// a way sign's board (m) and how high its lower edge is; reach: from how far □ works at the out-run sign
  // The arrow for someone who reads a sign's front (they look along -n; their right hand is (n.o, -n.d)): 'L' or 'R'.
  const arrow = (pos, n, target) => (target.d - pos.d) * n[1] - (target.o - pos.o) * n[0] > 0 ? 'R' : 'L';
  // After a jump (○ on the result board): where the way up is, from where the jumper stopped (d along the hill).
  const again = d => `Jump again: the blue sign ${d > WAY_SIGNS[WAY_SIGNS.length - 1].d + 3 ? 'behind you' : 'ahead'} in the out-run takes you up to the start bar (□ there).`;
  const CELLS = {banner: [0, 0, 1024, 256], wayL: [0, 256, 512, 256], wayR: [512, 256, 512, 256], outrun: [0, 512, 512, 256], platform: [512, 512, 512, 256],
    disc: [0, 768, 256, 256], start: [256, 768, 512, 256], lift: [768, 768, 256, 256]};
  const SIZE = 1024;
  const cellUv = name => {const c = CELLS[name];return [c[0] / SIZE, 1 - (c[1] + c[3]) / SIZE, (c[0] + c[2]) / SIZE, 1 - c[1] / SIZE];};
  const NEAR = 420, FIRST = '⛷ Holmenkollen. Ski jumping: take the lift in the ski museum at the foot of the tower (⛷ on the map).';
  return {STOPS, LIFT, liftChoices, liftPrompt, placeOf, hint, HINTS, markerAt, MARKER_LABEL, WAY_SIGNS, SIGN, OUTRUN, arrow, again, CELLS, SIZE, cellUv, NEAR, FIRST};
});

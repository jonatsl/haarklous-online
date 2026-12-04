/* Map overlay (touchpad / M): the neighbourhood from OpenStreetMap with street names, your apartment, the
 * hostage-rescue start, the disc golf holes and the petanque court, and you (arrow). Vehicles are not shown.
 * Left stick / drag pans, right stick / wheel zooms, ○ / M / Esc closes. △ / F (or a click on the chip) opens or folds the legend
 * (map.toggleLegend(open?), map.legendOpen; it starts folded).
 * Waypoint (issue #41): ✕ / Space sets it at the cross in the middle of the map, a click sets it where you click; ✕ or a click
 * on it again, □ / E or Delete removes it. Out of the map a purple pin stays on it (at the screen edge with an arrow when it is
 * off screen) until you are within 7 m.
 * Minimap (issue #42, optional, pause menu): round, in the bottom-left corner like GTA IV, turns with the camera, zooms out
 * with speed and height. The map data is drawn once into 200 m tiles (at most two new tiles a frame) and the tiles are reused.
 * GameMap.create({data, toLocal, toWorld, root, poi}) -> {open, toggle(player), draw(player), pan(dx, dy), zoom(f), markCentre(),
 *   clearWaypoint(), waypoint {x, s} | null, minimap (on/off, saved), guide(state), layer}
 *   layer: null on the surface; underground (the catacomb, issue #43) an object whose draw(ctx, {P(x, s) -> [u, v], k px/m, w, h,
 *   dpr, rotation, player}) paints the whole map instead (the minimap passes its P and rotation 0: north up since issue #93). Meanwhile no
 *   waypoint can be set, its on-screen pin is hidden and it is not "reached"; it is still there when you come back up.
 *   player: {x, z, headingLocal, others: [{x, z, headingLocal, color, name}]} (world x/z; headingLocal 0 = north, clockwise)
 *   guide({dt, camera, x, z, you: {x, z}, heading, view, alt, others, ground(x, z), show}) once a frame while you play: x/z = the
 *   minimap's centre, heading = your arrow, view = the camera's heading (the minimap is drawn north up since issue #93, so it no
 *   longer turns with view); returns 'reached' when you got
 *   within 7 m of the waypoint (it is then removed).
 * Disc golf course (issue #60): map.course = a round's layout (GameMinigames' layout(): outline, holes, current, walking, lie,
 *   distance) or null. While it is set the minimap is shown (even when switched off) and zooms so the hole you play (or the way to
 *   the next tee) fits; it and the big map draw the course outline, every hole's tee (with its number), basket and fairway line
 *   (the current hole bright, the others faded), your lie with the metres to the basket, and the way to the next tee.
 * map.overlay(g, {P, k, d, big}) (optional): draws over the map and inside the minimap's circle (the transit lines and stops, issue #111).
 * A poi with info (a line or a list of lines) shows them in a box when the mouse points at it or the cross is on it (issue #199).
 * map.snap(x, s, r) (optional) -> {x, s} | null: where a waypoint set at x, s (within r map metres) really goes (a metro entrance).
 * Pure helpers (Node-tested): edgePoint, screenSpot, toRim, distanceText, minimapRange, courseOutline, courseRange, hiddenOnMap.
 * No enemies on the map (issue #181): hiddenOnMap(me, them, base) says if the map and the minimap leave another player out.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameMap = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // Who the map leaves out (issue #181). me / them = the side each one plays on in a running shooting game or prop hunt:
  // {g: 'ar' (the arena: gun game, free for all, team deathmatch) | 'pb' (paintball) | 'ph' (prop hunt), s: the game's id,
  // t: the team or role ('' or -1 = none: everybody else is an enemy)}, or null when not in a game. In the same game only
  // team mates are shown; otherwise the map shows what it showed before (base: prop hunt's hiders are hidden from everybody).
  const hasTeam = t => t !== undefined && t !== null && t !== '' && t !== -1;
  function hiddenOnMap(me, them, base = false) {
    if (me && them && me.g && me.g === them.g && me.s && me.s === them.s) return !(hasTeam(me.t) && me.t === them.t);
    return !!base;
  }
  const REACH = 7, WP = '#a83dff', TILE = 200, PPM = 1.6, PAD = 1, MAX_TILES = 64;
  // A point on the rectangle `margin` inside a w × h screen, from the centre in direction (dx, dy) (y down). No direction = down.
  function edgePoint(dx, dy, w, h, margin) {
    const L = Math.hypot(dx, dy);if (L < 1e-9) {dx = 0;dy = 1;} else {dx /= L;dy /= L;}
    const hx = Math.max(1, w / 2 - margin), hy = Math.max(1, h / 2 - margin), t = Math.min(Math.abs(dx) > 1e-9 ? hx / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-9 ? hy / Math.abs(dy) : Infinity);
    return {x: w / 2 + dx * t, y: h / 2 + dy * t, angle: Math.atan2(dy, dx)};
  }
  // Where the waypoint pin goes: v = the point in camera space (-z is ahead), ndc = its projection. In front and inside the
  // margins: on the point. Otherwise on the screen edge toward it; behind you counts as "down" (left or right by its side).
  function screenSpot(v, ndc, w, h, margin) {
    if (v.z < -.05) {
      const x = (ndc.x + 1) / 2 * w, y = (1 - ndc.y) / 2 * h;
      if (x >= margin && x <= w - margin && y >= margin && y <= h - margin) return {x, y, edge: false};
      return {...edgePoint(x - w / 2, y - h / 2, w, h, margin), edge: true};
    }
    return {...edgePoint(v.x, Math.abs(v.z) + Math.max(0, -v.y), w, h, margin), edge: true};
  }
  // An offset on the minimap pulled in to radius r (blips that are out of range sit on the rim).
  function toRim(u, v, r) {const L = Math.hypot(u, v);return L > r ? {u: u / L * r, v: v / L * r, out: true} : {u, v, out: false};}
  const distanceText = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
  // Metres from the minimap's centre to its rim: 90 m on foot, more with speed (m/s) and height above the ground (m).
  const minimapRange = (speed, alt) => Math.min(300, 90 + 4.5 * Math.max(0, speed) + .5 * Math.max(0, alt || 0));
  // A course without a drawn outline: the convex hull round its tees and baskets, `pad` metres out (rounded corners). Flat [x, s, ...].
  function courseOutline(holes, pad) {
    const pts = [];
    for (const h of holes) for (const [x, s] of [h.tee, h.basket]) for (let i = 0; i < 12; i++) pts.push([x + Math.cos(i / 12 * Math.PI * 2) * pad, s + Math.sin(i / 12 * Math.PI * 2) * pad]);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => {const h = [];for (const p of list) {while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();h.push(p);}h.pop();return h;};
    return [...half(pts), ...half(pts.slice().reverse())].flat();
  }
  // Metres from the minimap's centre (you, [x, s]) to its rim so every point fits with a margin: 40 m at least, 300 m at most.
  const courseRange = (you, points) => Math.min(300, Math.max(40, Math.max(0, ...points.map(p => Math.hypot(p[0] - you[0], p[1] - you[1]))) * 1.12 + 8));

  function create({data, toLocal, toWorld, root, poi}) {
    const el = document.createElement('div');el.id = 'mapOverlay';el.hidden = true;
    el.innerHTML = '<canvas></canvas><div class="map-legend folded"><b class="lg-head" role="button" tabindex="-1" title="Show or hide the legend">Legend <span class="lg-key">△ / F</span></b><span><i class="lg home"></i>Your apartment (Haarklous plass 17A)</span><span><i class="lg flat"></i>Flat for sale (point at it or put the cross on it for the price)</span><span><i class="lg myflat"></i>The flat you bought</span><span><i class="lg case"></i>Hostage rescue</span><span><i class="lg disc"></i>Disc golf</span><span><i class="lg petanque"></i>Petanque</span><span><i class="lg you"></i>You</span><span><i class="lg others"></i>Other players in your lobby</span><span><i class="lg wp"></i>Your waypoint</span><span><i class="lg heli"></i>Helicopters (H): where each one is now</span><span><i class="lg bikes"></i>City bike dock (number = free bikes; zoom in for the name)</span><span><i class="lg turvei"></i>Akerselva – turvei (path for walking and cycling)</span><span><i class="lg rink"></i>Ice rink (⛸; 🏒 with hockey goals): made ice from November to March</span><span><i class="lg pond"></i>Pond for skating (❄): open when the weather has been cold</span><span><i class="lg badminton"></i>Badminton hall (🏸)</span><small>Left stick / drag: pan · Right stick / wheel: zoom</small><small>✕ / click: set or remove a waypoint · □ / Delete: remove it · △ / F: legend · ○ / M: close</small><small class="attr">© OpenStreetMap contributors</small></div>';
    root.append(el);
    const canvas = el.querySelector('canvas'), ctx = canvas.getContext('2d');
    const map = {open: false, cx: 0, cs: 0, scale: 2.2, waypoint: null, layer: null, course: null};
    const pairs = flat => {const out = [];for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);return out;};
    const order = ['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'service', 'track', 'living_street', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'trunk_link', 'trunk', 'tram'];
    const PATHS = ['footway', 'path', 'steps', 'cycleway', 'track', 'pedestrian'];
    // The waypoint's pin (tip at u, v), on the big map and the minimap.
    function pin(g, u, v, r) {
      g.beginPath();g.moveTo(u, v);g.bezierCurveTo(u - r * 1.1, v - r * 1.3, u - r, v - r * 2.4, u, v - r * 2.4);g.bezierCurveTo(u + r, v - r * 2.4, u + r * 1.1, v - r * 1.3, u, v);g.closePath();
      g.fillStyle = WP;g.fill();g.strokeStyle = '#fff';g.lineWidth = Math.max(1.5, r * .22);g.stroke();g.fillStyle = '#fff';g.beginPath();g.arc(u, v - r * 1.55, r * .38, 0, 7);g.fill();
    }
    // The disc golf course while a round is on (issue #60), in screen space: P(x, s) -> [u, v], d = device pixels, z = size
    // (1 on the minimap), you = [u, v] (for the way to the next tee), rim(u, v) -> [u, v] pulls a tee that is out of range in.
    const hulls = new Map();
    function drawCourse(g, c, P, d, z, you, rim) {
      let outline = c.outline;if (!outline) {if (!hulls.has(c.name)) hulls.set(c.name, courseOutline(c.holes, 14));outline = hulls.get(c.name);}
      g.save();g.lineJoin = g.lineCap = 'round';g.textAlign = 'center';g.textBaseline = 'middle';
      g.beginPath();pairs(outline).forEach(([x, s], i) => {const [u, v] = P(x, s);i ? g.lineTo(u, v) : g.moveTo(u, v);});g.closePath();
      g.fillStyle = '#4caf5024';g.fill();g.setLineDash([5 * d * z, 4 * d * z]);g.strokeStyle = '#8fd19acc';g.lineWidth = 1.5 * d * z;g.stroke();g.setLineDash([]);
      const order = c.holes.map((_, i) => i).filter(i => i !== c.current).concat(c.current);
      for (const i of order) {
        const h = c.holes[i], now = i === c.current, [tu, tv] = P(...h.tee), [bu, bv] = P(...h.basket);
        g.globalAlpha = now ? 1 : .38;
        g.strokeStyle = now ? '#ffffff' : '#cfe8d2';g.lineWidth = (now ? 2.2 : 1.4) * d * z;g.beginPath();g.moveTo(tu, tv);g.lineTo(bu, bv);g.stroke();
        g.fillStyle = '#f2c200';g.strokeStyle = '#111';g.lineWidth = 1.2 * d * z;g.beginPath();g.arc(bu, bv, (now ? 3.6 : 3) * d * z, 0, 7);g.fill();g.stroke();
        if (!(now && c.walking)) teeMark(g, tu, tv, h.n, now, d * z);
      }
      g.globalAlpha = 1;
      // Walking to the next tee: a dashed line from you, and the tee (on the rim when it is out of range).
      if (c.walking && you) {
        const h = c.holes[c.current];let [tu, tv] = P(...h.tee);
        g.strokeStyle = '#ffffff';g.globalAlpha = .9;g.lineWidth = 2.2 * d * z;g.setLineDash([6 * d * z, 5 * d * z]);g.beginPath();g.moveTo(you[0], you[1]);g.lineTo(tu, tv);g.stroke();g.setLineDash([]);g.globalAlpha = 1;
        if (rim) [tu, tv] = rim(tu, tv);teeMark(g, tu, tv, h.n, true, d * z);
      }
      // Your lie: where your last throw landed, and how far it is to the basket. You stand on it, so the dot is big enough to
      // show round your arrow, and the metres sit beside it (off the fairway line).
      if (c.lie) {
        const [u, v] = P(...c.lie), t = `${c.distance} m`;
        g.fillStyle = '#ff4f9a';g.strokeStyle = '#fff';g.lineWidth = 1.5 * d * z;g.beginPath();g.arc(u, v, 9 * d * z, 0, 7);g.fill();g.stroke();
        g.font = `bold ${10 * d * z}px system-ui`;g.textAlign = 'left';g.lineWidth = 3 * d * z;g.strokeStyle = '#000c';g.strokeText(t, u + 13 * d * z, v);g.fillStyle = '#fff';g.fillText(t, u + 13 * d * z, v);
      }
      g.restore();
    }
    function teeMark(g, u, v, n, now, d) {
      const r = (now ? 7 : 6) * d;g.fillStyle = now ? '#2e9e44' : '#2b6e38';g.strokeStyle = '#fff';g.lineWidth = 1.2 * d;g.beginPath();g.arc(u, v, r, 0, 7);g.fill();g.stroke();
      g.fillStyle = '#fff';g.font = `bold ${(n > 9 ? 7.5 : 9) * d}px system-ui`;g.fillText(String(n), u, v + .5 * d);
    }
    // While a round is on its own tees and baskets replace the course's map icons.
    const shownPoi = () => poi().filter(p => !(map.course && p.course === map.course.name));
    // Every area, road and building with its bounding box (made once), so a frame only draws what is in view.
    let feats = null;
    function features() {
      const box = (item, flat, grow) => {let x0 = Infinity, x1 = -Infinity, s0 = Infinity, s1 = -Infinity;for (let i = 0; i < flat.length; i += 2) {x0 = Math.min(x0, flat[i]);x1 = Math.max(x1, flat[i]);s0 = Math.min(s0, flat[i + 1]);s1 = Math.max(s1, flat[i + 1]);}return {item, x0: x0 - grow, x1: x1 + grow, s0: s0 - grow, s1: s1 + grow};};
      // Street names: one label per named street, at its longest segment.
      const named = new Map();for (const r of data.roads) if (r.n && !['footway', 'path', 'steps', 'cycleway'].includes(r.k)) {const p = pairs(r.p);for (let i = 1; i < p.length; i++) {const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);if (!named.has(r.n) || named.get(r.n).L < L) named.set(r.n, {L, a: p[i - 1], b: p[i]});}}
      // Akerselva – turvei (issue #147): the route in pieces of about 60 m (so a frame and a minimap tile only draw what is near).
      const turvei = [];
      if (data.turvei && data.turvei.pts) {const p = data.turvei.pts;for (let i = 0; i + 2 < p.length; i += 60 * 2) turvei.push(box({k: 'turvei', p: p.slice(i, Math.min(p.length, i + 62 * 2)), w: 3, n: data.turvei.name}, p.slice(i, Math.min(p.length, i + 62 * 2)), 3));}
      return {areas: data.areas.map(a => box(a, a.o, 0)), roads: data.roads.slice().sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k)).map(r => box(r, r.p, r.w || 2)), buildings: data.buildings.map(b => box(b, b.r.o, 0)), named, turvei};
    }
    // The streets and buildings are drawn into `base` and only drawn again when the view moves.
    const base = document.createElement('canvas'), bctx = base.getContext('2d');let baseKey = '';
    function drawBase(w, h, k, P) {
      if (!feats) feats = features();
      const g = bctx, vx0 = map.cx - w / 2 / k, vx1 = map.cx + w / 2 / k, vs0 = map.cs - h / 2 / k, vs1 = map.cs + h / 2 / k;
      const seen = f => f.x1 >= vx0 && f.x0 <= vx1 && f.s1 >= vs0 && f.s0 <= vs1;
      g.fillStyle = '#e8e4d8';g.fillRect(0, 0, w, h);
      const poly = (flat, fill, stroke) => {g.beginPath();pairs(flat).forEach(([x, s], i) => {const [u, v] = P(x, s);i ? g.lineTo(u, v) : g.moveTo(u, v);});g.closePath();if (fill) {g.fillStyle = fill;g.fill();}if (stroke) {g.strokeStyle = stroke;g.lineWidth = 1;g.stroke();}};
      for (const f of feats.areas) if (seen(f)) poly(f.item.o, {grass: '#b9d39b', wood: '#9cbf83', playground: '#e8d9a8', pitch: '#a8cf8f', parking: '#d6d3cc', yard: '#ddd6c4', flowerbed: '#c9d6a0', water: '#a8c8e0'}[f.item.k] || '#ddd');
      for (const f of feats.roads) {
        if (!seen(f)) continue;const r = f.item, path = PATHS.includes(r.k);if (path && k < .25) continue;
        g.strokeStyle = path ? '#c9a77b' : r.k === 'tram' ? '#888' : '#ffffff';g.lineWidth = Math.max(1, (path ? 1.4 : r.w) * k * .9);g.setLineDash(path ? [4 * devicePixelRatio, 3 * devicePixelRatio] : []);
        g.lineCap = 'round';g.beginPath();pairs(r.p).forEach(([x, s], i) => {const [u, v] = P(x, s);i ? g.lineTo(u, v) : g.moveTo(u, v);});g.stroke();
        if (!path && r.k !== 'tram') {g.strokeStyle = '#bfb9ad';g.lineWidth = 1;g.stroke();}
      }
      g.setLineDash([]);
      // Akerselva – turvei: an orange path line with a light edge, and its name along it where there is room.
      for (const f of feats.turvei) {
        if (!seen(f)) continue;const line = () => {g.beginPath();pairs(f.item.p).forEach(([x, s], i) => {const [u, v] = P(x, s);i ? g.lineTo(u, v) : g.moveTo(u, v);});};
        g.lineCap = g.lineJoin = 'round';line();g.strokeStyle = '#fff6e8';g.lineWidth = Math.max(4, 3 * k * 1.3) + 2 * devicePixelRatio;g.stroke();g.strokeStyle = '#d0782f';g.lineWidth = Math.max(2.5, 3 * k);g.stroke();
      }
      g.font = `italic bold ${11 * devicePixelRatio}px system-ui, sans-serif`;g.textAlign = 'center';
      for (const f of feats.turvei) {
        if (!seen(f)) continue;const p = f.item.p, n = p.length / 2, a = [p[0], p[1]], b = [p[n * 2 - 2], p[n * 2 - 1]], [u1, v1] = P(...a), [u2, v2] = P(...b), name = f.item.n;
        if (Math.hypot(u2 - u1, v2 - v1) < g.measureText(name).width * 1.2) continue;
        let ang = Math.atan2(v2 - v1, u2 - u1);if (ang > Math.PI / 2) ang -= Math.PI;if (ang < -Math.PI / 2) ang += Math.PI;
        const m = Math.floor(n / 2), [um, vm] = P(p[m * 2], p[m * 2 + 1]);g.save();g.translate(um, vm);g.rotate(ang);g.lineWidth = 3 * devicePixelRatio;g.strokeStyle = '#fff';g.strokeText(name, 0, -6 * devicePixelRatio);g.fillStyle = '#9a4a10';g.fillText(name, 0, -6 * devicePixelRatio);g.restore();
      }
      // (zoomed far out over the west, issue #192: tens of thousands of houses would be specks; the streets show the town)
      if (k >= .25) for (const f of feats.buildings) if (seen(f)) poly(f.item.r.o, f.item.s === 'brick' ? '#c9a08a' : '#c8c2b8', '#a8826e');
      poly(data.ownLocal, '#e0703c', '#7a2e10');
      g.font = `${12 * devicePixelRatio}px system-ui, sans-serif`;g.fillStyle = '#4a4a4a';g.textAlign = 'center';
      for (const [name, s] of feats.named) {const [u1, v1] = P(...s.a), [u2, v2] = P(...s.b);if (Math.max(u1, u2) < 0 || Math.min(u1, u2) > w || Math.max(v1, v2) < 0 || Math.min(v1, v2) > h || Math.hypot(u2 - u1, v2 - v1) < g.measureText(name).width * .6) continue;let ang = Math.atan2(v2 - v1, u2 - u1);if (ang > Math.PI / 2) ang -= Math.PI;if (ang < -Math.PI / 2) ang += Math.PI;g.save();g.translate((u1 + u2) / 2, (v1 + v2) / 2);g.rotate(ang);g.fillText(name, 0, -3 * devicePixelRatio);g.restore();}
    }
    let lastPlayer = null, hover = null;// hover: the mouse on the map (canvas pixels) while it is not dragging
    function infoBox(u, v, lines, d) {
      ctx.save();ctx.font = `bold ${13 * d}px system-ui`;const lh = 17 * d, pad = 8 * d, wBox = Math.max(...lines.map(t => ctx.measureText(t).width)) + pad * 2, hBox = lines.length * lh + pad * 1.4;
      let x = u - wBox / 2, y = v - 18 * d - hBox;x = Math.max(4 * d, Math.min(canvas.width - wBox - 4 * d, x));if (y < 4 * d) y = v + 18 * d;
      // Keep the box out from under the legend panel (top right).
      const lg = el.querySelector('.map-legend');if (lg && !lg.hidden) {const r = lg.getBoundingClientRect(), c = canvas.getBoundingClientRect(), lx = (r.left - c.left) * d, lb = (r.bottom - c.top) * d;if (x + wBox > lx && y < lb) x = Math.max(4 * d, lx - wBox - 4 * d);}
      ctx.fillStyle = '#1d2329ee';ctx.beginPath();if (ctx.roundRect) ctx.roundRect(x, y, wBox, hBox, 6 * d);else ctx.rect(x, y, wBox, hBox);ctx.fill();
      ctx.textAlign = 'left';ctx.textBaseline = 'top';lines.forEach((t, i) => {ctx.fillStyle = i ? '#dfe6ea' : '#ffffff';ctx.font = `${i ? '' : 'bold '}${13 * d}px system-ui`;ctx.fillText(t, x + pad, y + pad * .7 + i * lh);});
      ctx.restore();
    }
    function draw(player) {
      if (!map.open) return;
      lastPlayer = player || lastPlayer;
      const w = Math.round(el.clientWidth * devicePixelRatio), h = Math.round(el.clientHeight * devicePixelRatio), k = map.scale * devicePixelRatio;
      if (canvas.width !== w || canvas.height !== h) {canvas.width = w;canvas.height = h;}
      const P = (x, s) => [w / 2 + (x - map.cx) * k, h / 2 + (s - map.cs) * k];
      // Underground (the catacomb, issue #43) the layer paints the whole map: only what you have seen down there.
      el.querySelector('.map-legend').hidden = !!map.layer;
      if (map.layer) {map.layer.draw(ctx, {P, k, w, h, dpr: devicePixelRatio, rotation: 0, player: lastPlayer});return;}
      const key = [w, h, map.cx, map.cs, map.scale].join();if (key !== baseKey) {if (base.width !== w || base.height !== h) {base.width = w;base.height = h;}drawBase(w, h, k, P);baseKey = key;}
      ctx.drawImage(base, 0, 0);ctx.textAlign = 'center';
      if (map.course) {const l = lastPlayer && toLocal(lastPlayer.x, lastPlayer.z);drawCourse(ctx, map.course, P, devicePixelRatio, 1.4, l && P(l.x, l.s), null);}
      if (map.overlay) map.overlay(ctx, {P, k, d: devicePixelRatio, big: true});// trams, buses and the metro (issue #111)
      // Points of interest.
      const icon = (x, s, color, label, glyph) => {const [u, v] = P(x, s), r = 11 * devicePixelRatio;ctx.fillStyle = color;ctx.beginPath();ctx.arc(u, v, r, 0, 7);ctx.fill();ctx.strokeStyle = '#fff';ctx.lineWidth = 2 * devicePixelRatio;ctx.stroke();ctx.fillStyle = '#fff';ctx.font = `bold ${12 * devicePixelRatio}px system-ui`;ctx.textBaseline = 'middle';ctx.fillText(glyph, u, v + .5);ctx.textBaseline = 'alphabetic';if (label) {ctx.fillStyle = '#222';ctx.font = `bold ${12 * devicePixelRatio}px system-ui`;ctx.fillText(label, u, v - r - 5 * devicePixelRatio);}};
      // A place with zoomLabel shows its label only when the map is zoomed in that far (the city bike docks, issue #57).
      const shown = shownPoi();for (const p of shown) icon(p.x, p.s, p.color, p.zoomLabel && map.scale < p.zoomLabel ? '' : p.label, p.glyph);
      // A place with info (the flats for sale, issue #199): its lines in a box when the mouse points at it or the cross is on it.
      {
        const at = hover || [w / 2, h / 2], d = devicePixelRatio;let best = null, bd = 14 * d;
        for (const p of shown) if (p.info) {const [u, v] = P(p.x, p.s), q = Math.hypot(u - at[0], v - at[1]);if (q < bd) {bd = q;best = {p, u, v};}}
        if (best) infoBox(best.u, best.v, [].concat(best.p.info), d);
      }
      // The waypoint: a dashed line from you, the pin and how far it is.
      if (map.waypoint) {
        const [u, v] = P(map.waypoint.x, map.waypoint.s), d = devicePixelRatio;
        if (lastPlayer) {const l = toLocal(lastPlayer.x, lastPlayer.z), [pu, pv] = P(l.x, l.s);ctx.strokeStyle = WP;ctx.globalAlpha = .7;ctx.lineWidth = 2.5 * d;ctx.setLineDash([7 * d, 6 * d]);ctx.beginPath();ctx.moveTo(pu, pv);ctx.lineTo(u, v);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha = 1;}
        pin(ctx, u, v, 9 * d);
        if (lastPlayer) {const wp = toWorld(map.waypoint.x, map.waypoint.s), t = distanceText(Math.hypot(wp.x - lastPlayer.x, wp.z - lastPlayer.z));ctx.font = `bold ${12 * d}px system-ui`;ctx.textAlign = 'center';ctx.lineWidth = 3 * d;ctx.strokeStyle = '#fff';ctx.strokeText(t, u, v - 26 * d);ctx.fillStyle = '#4a148c';ctx.fillText(t, u, v - 26 * d);}
      }
      // Arrows: the other players in your lobby (their slot colour and name, issue #24), then you on top.
      const arrow = (x, z, a, color, size) => {const l = toLocal(x, z), [u, v] = P(l.x, l.s), r = size * devicePixelRatio;ctx.save();ctx.translate(u, v);ctx.rotate(a);ctx.fillStyle = color;ctx.beginPath();ctx.moveTo(0, -r * 1.4);ctx.lineTo(r, r);ctx.lineTo(0, r * .45);ctx.lineTo(-r, r);ctx.closePath();ctx.fill();ctx.strokeStyle = '#fff';ctx.lineWidth = 2;ctx.stroke();ctx.restore();return [u, v];};
      for (const o of (player && player.others) || []) {
        const [u, v] = arrow(o.x, o.z, o.headingLocal, o.color, 8);
        if (o.name) {ctx.font = `bold ${12 * devicePixelRatio}px system-ui`;ctx.textAlign = 'center';ctx.lineWidth = 3 * devicePixelRatio;ctx.strokeStyle = '#fff';ctx.strokeText(o.name, u, v - 16 * devicePixelRatio);ctx.fillStyle = '#222';ctx.fillText(o.name, u, v - 16 * devicePixelRatio);}
      }
      if (player) arrow(player.x, player.z, player.headingLocal, '#1565c0', 9);
      // The cross in the middle, where ✕ puts the waypoint.
      {const d = devicePixelRatio, c = 9 * d;ctx.strokeStyle = '#4a148c';ctx.globalAlpha = .75;ctx.lineWidth = 2 * d;ctx.beginPath();ctx.moveTo(w / 2 - c, h / 2);ctx.lineTo(w / 2 - 3 * d, h / 2);ctx.moveTo(w / 2 + 3 * d, h / 2);ctx.lineTo(w / 2 + c, h / 2);ctx.moveTo(w / 2, h / 2 - c);ctx.lineTo(w / 2, h / 2 - 3 * d);ctx.moveTo(w / 2, h / 2 + 3 * d);ctx.lineTo(w / 2, h / 2 + c);ctx.stroke();ctx.globalAlpha = 1;}
      // North arrow and scale bar.
      ctx.fillStyle = '#222';ctx.font = `bold ${14 * devicePixelRatio}px system-ui`;ctx.fillText('N ↑', w - 40 * devicePixelRatio, 30 * devicePixelRatio);
      const bar = 100 * k;ctx.fillRect(20 * devicePixelRatio, h - 30 * devicePixelRatio, bar, 4 * devicePixelRatio);ctx.fillText('100 m', 20 * devicePixelRatio + bar / 2, h - 38 * devicePixelRatio);
    }
    // The mouse needs its pointer on the map (drag, wheel, a click for the waypoint); the game gets the pointer back when it closes.
    let relock = null;
    map.toggle = player => {
      map.open = !map.open;el.hidden = !map.open;
      if (map.open && document.pointerLockElement) {relock = document.pointerLockElement;document.exitPointerLock();}
      else if (!map.open && relock) {const r = relock;relock = null;try {const p = r.requestPointerLock();if (p && p.catch) p.catch(() => {});} catch {}}
      if (map.open && player) {const l = toLocal(player.x, player.z);map.cx = l.x;map.cs = l.s;}draw(player);
    };
    map.pan = (dx, ds) => {map.cx += dx / map.scale;map.cs += ds / map.scale;};
    map.zoom = f => {map.scale = Math.max(.06, Math.min(12, map.scale * f));};// (out to the whole west, issue #192, and the north and east, issue #245)
    map.draw = draw;
    // Set the waypoint at a map point, or remove it when that point is on it (within 16 screen pixels).
    // map.snap(x, s, r) (optional) moves the point to what it is on: a metro station's entrance (issue #143).
    function markAt(x, s) {if (map.layer) return;const q = map.snap ? map.snap(x, s, 16 / map.scale) : null;if (q) {x = q.x;s = q.s;}const wp = map.waypoint;map.waypoint = wp && Math.hypot(wp.x - x, wp.s - s) * map.scale < 16 ? null : {x, s};draw();}
    map.markCentre = () => markAt(map.cx, map.cs);
    // The legend starts folded to a small chip (fix/map-sea-and-legend: with every feature's line it covered half the map);
    // △ / F or a click on the chip opens it: two columns that scroll. Other modules still add their lines into .map-legend.
    const legend = el.querySelector('.map-legend');
    map.legendOpen = false;
    map.toggleLegend = open => {map.legendOpen = open === undefined ? !map.legendOpen : !!open;legend.classList.toggle('folded', !map.legendOpen);legend.scrollTop = 0;if (map.open) draw();};
    legend.querySelector('.lg-head').addEventListener('click', e => {e.stopPropagation();map.toggleLegend();});
    legend.addEventListener('pointerdown', e => e.stopPropagation());legend.addEventListener('wheel', e => e.stopPropagation());
    map.clearWaypoint = () => {map.waypoint = null;draw();};
    let drag = null;
    canvas.addEventListener('pointerdown', e => {drag = {x: e.clientX, y: e.clientY, moved: 0};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointerleave', () => {hover = null;});
    canvas.addEventListener('pointermove', e => {if (!drag) {const b = canvas.getBoundingClientRect();hover = [(e.clientX - b.left) * canvas.width / b.width, (e.clientY - b.top) * canvas.height / b.height];return;}map.pan(-(e.clientX - drag.x), -(e.clientY - drag.y));drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);drag.x = e.clientX;drag.y = e.clientY;});
    canvas.addEventListener('pointerup', e => {
      if (drag && drag.moved < 6 && e.button === 0) {const b = canvas.getBoundingClientRect();markAt(map.cx + (e.clientX - b.left - b.width / 2) / map.scale, map.cs + (e.clientY - b.top - b.height / 2) / map.scale);}
      drag = null;
    });
    canvas.addEventListener('wheel', e => {e.preventDefault();map.zoom(Math.exp(-e.deltaY * .0015));}, {passive: false});
    document.addEventListener('keydown', e => {if (map.open && (e.code === 'Delete' || e.code === 'Backspace')) map.clearWaypoint();});

    // ---------- Minimap (issue #42) ----------
    const mini = document.createElement('canvas');mini.id = 'minimap';mini.hidden = true;mini.setAttribute('aria-hidden', 'true');root.append(mini);
    const mg = mini.getContext('2d');
    let miniOn = false;try {miniOn = localStorage.getItem('haarklous-minimap-v1') === 'on';} catch {}
    window.addEventListener('haarklous-progress', () => {let on = false;try {on = localStorage.getItem('haarklous-minimap-v1') === 'on';} catch {}if (on !== miniOn) map.minimap = on;});
    Object.defineProperty(map, 'minimap', {get: () => miniOn, set: on => {miniOn = !!on;try {localStorage.setItem('haarklous-minimap-v1', miniOn ? 'on' : 'off');} catch {}if (!miniOn) {mini.hidden = true;root.classList.remove('has-minimap');}}});
    // Which roads, areas and buildings touch each tile (built the first time the minimap is drawn).
    let index = null;const tiles = new Map();let budget = 0;
    function buildIndex() {
      if (!feats) feats = features();
      index = new Map();
      const add = (layer, f) => {
        for (let i = Math.floor((f.x0 - PAD) / TILE); i <= Math.floor((f.x1 + PAD) / TILE); i++) for (let j = Math.floor((f.s0 - PAD) / TILE); j <= Math.floor((f.s1 + PAD) / TILE); j++) {
          const key = i + ',' + j;let t = index.get(key);if (!t) index.set(key, t = {a: [], r: [], b: []});t[layer].push(f.item);
        }
      };
      feats.areas.forEach(f => add('a', f));feats.roads.forEach(f => add('r', f));feats.turvei.forEach(f => add('r', f));feats.buildings.forEach(f => add('b', f));
      const own = data.ownLocal, xs = own.filter((_, i) => i % 2 === 0), ss = own.filter((_, i) => i % 2 === 1);
      add('b', {item: {own: true, r: {o: own}}, x0: Math.min(...xs), x1: Math.max(...xs), s0: Math.min(...ss), s1: Math.max(...ss)});
    }
    // GTA IV-like colours: dark ground, grey roads (the big ones lighter), dim buildings.
    const AREA = {grass: '#25362a', wood: '#213224', playground: '#2f3329', pitch: '#28392b', parking: '#2a2e31', yard: '#272b2e', flowerbed: '#28362a', water: '#1d3449'};
    const ROAD = k => ['primary', 'secondary', 'trunk', 'trunk_link', 'tertiary'].includes(k) ? '#c9ced3' : k === 'turvei' ? '#c8783a' : PATHS.includes(k) ? '#555c62' : k === 'tram' ? '#4a5056' : '#99a0a6';
    function tile(i, j) {
      const key = i + ',' + j;let c = tiles.get(key);
      if (c) {tiles.delete(key);tiles.set(key, c);return c;}// most recently used last
      if (budget <= 0) return null;budget--;
      c = document.createElement('canvas');c.width = c.height = Math.round((TILE + 2 * PAD) * PPM);const g = c.getContext('2d'), t = index.get(key);
      g.fillStyle = '#1c2023';g.fillRect(0, 0, c.width, c.height);
      g.setTransform(PPM, 0, 0, PPM, -(i * TILE - PAD) * PPM, -(j * TILE - PAD) * PPM);g.lineCap = g.lineJoin = 'round';
      const path = flat => {g.beginPath();for (let n = 0; n < flat.length; n += 2) n ? g.lineTo(flat[n], flat[n + 1]) : g.moveTo(flat[n], flat[n + 1]);};
      if (t) {
        for (const a of t.a) {path(a.o);g.closePath();g.fillStyle = AREA[a.k] || '#24282b';g.fill();}
        for (const r of t.r) {path(r.p);g.strokeStyle = ROAD(r.k);g.lineWidth = r.k === 'turvei' ? 2.4 : PATHS.includes(r.k) || r.k === 'tram' ? 1.2 : Math.max(2.5, (r.w || 4) * .9);g.stroke();}
        for (const b of t.b) {path(b.r.o);g.closePath();g.fillStyle = b.own ? '#8a4a2a' : '#363b40';g.fill();}
      }
      tiles.set(key, c);if (tiles.size > MAX_TILES) tiles.delete(tiles.keys().next().value);
      return c;
    }
    let range = 90, speed = 0, last = null;
    function drawMini({x, z, heading, view, others}) {
      const d = devicePixelRatio || 1, W = Math.round(mini.clientWidth * d);if (!W) return;
      if (mini.width !== W) mini.width = mini.height = W;
      if (!index) buildIndex();budget = 2;
      const R = W / 2, inner = R - 5 * d, k = inner / range, l = toLocal(x, z), cv = Math.cos(-view), sv = Math.sin(-view);
      const at = (px, ps) => {const dx = (px - l.x) * k, ds = (ps - l.s) * k;return [dx * cv - ds * sv, dx * sv + ds * cv];};// map point -> offset from the centre
      mg.setTransform(1, 0, 0, 1, 0, 0);mg.clearRect(0, 0, W, W);
      mg.save();mg.beginPath();mg.arc(R, R, inner, 0, 7);mg.clip();mg.fillStyle = '#1c2023';mg.fillRect(0, 0, W, W);
      // Underground (the catacomb, issue #43) its own map draws everything inside the circle, turned like the minimap.
      if (map.layer) {map.layer.draw(mg, {P: (px, ps) => {const [u, v] = at(px, ps);return [R + u, R + v];}, k, w: W, h: W, dpr: d, rotation: -view, player: {x, z, headingLocal: heading, others: others || []}});mg.restore();rim(R, inner, d, view);return;}
      mg.translate(R, R);mg.rotate(-view);mg.scale(k, k);mg.translate(-l.x, -l.s);
      const reach = range * Math.SQRT2;
      for (let i = Math.floor((l.x - reach) / TILE); i <= Math.floor((l.x + reach) / TILE); i++) for (let j = Math.floor((l.s - reach) / TILE); j <= Math.floor((l.s + reach) / TILE); j++) {
        const t = tile(i, j);if (t) mg.drawImage(t, i * TILE - PAD, j * TILE - PAD, TILE + 2 * PAD, TILE + 2 * PAD);
      }
      mg.setTransform(1, 0, 0, 1, 0, 0);
      if (map.overlay) {mg.save();mg.beginPath();mg.arc(R, R, inner, 0, 7);mg.clip();map.overlay(mg, {P: (px, ps) => {const [u, v] = at(px, ps);return [R + u, R + v];}, k, d, big: false});mg.restore();}
      if (map.course) drawCourse(mg, map.course, (px, ps) => {const [u, v] = at(px, ps);return [R + u, R + v];}, d, 1, [R, R], (u, v) => {const q = toRim(u - R, v - R, inner - 9 * d);return [R + q.u, R + q.v];});
      // Places (only those in range), other players (on the rim when out of range), the waypoint (always), you in the middle.
      mg.textAlign = 'center';mg.textBaseline = 'middle';
      for (const p of shownPoi()) {
        const [u, v] = at(p.x, p.s);if (Math.hypot(u, v) > inner - 4 * d) continue;
        const r = (p.label ? 6.5 : 3) * d;mg.fillStyle = p.color;mg.beginPath();mg.arc(R + u, R + v, r, 0, 7);mg.fill();mg.strokeStyle = '#fff';mg.lineWidth = 1.2 * d;mg.stroke();
        if (p.label) {mg.fillStyle = '#fff';mg.font = `bold ${8 * d}px system-ui`;mg.fillText(p.glyph, R + u, R + v + .5 * d);}
      }
      const arrow = (u, v, a, color, size) => {const r = size * d;mg.save();mg.translate(R + u, R + v);mg.rotate(a);mg.fillStyle = color;mg.beginPath();mg.moveTo(0, -r * 1.4);mg.lineTo(r, r);mg.lineTo(0, r * .45);mg.lineTo(-r, r);mg.closePath();mg.fill();mg.strokeStyle = '#000a';mg.lineWidth = 1.2 * d;mg.stroke();mg.restore();};
      for (const o of others || []) {const l2 = toLocal(o.x, o.z), [u, v] = at(l2.x, l2.s), q = toRim(u, v, inner - 7 * d);if (q.out) {mg.fillStyle = o.color;mg.beginPath();mg.arc(R + q.u, R + q.v, 4 * d, 0, 7);mg.fill();mg.strokeStyle = '#fff';mg.lineWidth = 1.2 * d;mg.stroke();} else arrow(q.u, q.v, o.headingLocal - view, o.color, 5);}
      if (map.waypoint) {const [u, v] = at(map.waypoint.x, map.waypoint.s), q = toRim(u, v, inner - 9 * d);pin(mg, R + q.u, R + q.v + 4 * d, 5 * d);}
      arrow(0, 0, heading - view, '#f4f4f4', 6);
      mg.restore();rim(R, inner, d, view);
    }
    // The rim and north on it.
    function rim(R, inner, d, view) {
      mg.textAlign = 'center';mg.textBaseline = 'middle';
      mg.beginPath();mg.arc(R, R, inner + 2.5 * d, 0, 7);mg.strokeStyle = '#0b0d0f';mg.lineWidth = 5 * d;mg.stroke();
      mg.beginPath();mg.arc(R, R, R - .75 * d, 0, 7);mg.strokeStyle = '#ffffff40';mg.lineWidth = 1.5 * d;mg.stroke();
      const nx = R - Math.sin(view) * (inner - 2 * d), ny = R - Math.cos(view) * (inner - 2 * d);
      mg.fillStyle = '#0b0d0f';mg.beginPath();mg.arc(nx, ny, 8 * d, 0, 7);mg.fill();mg.fillStyle = '#fff';mg.font = `bold ${10 * d}px system-ui`;mg.fillText('N', nx, ny + .5 * d);
    }

    // ---------- The waypoint pin on screen (issue #41) ----------
    const ptr = document.createElement('div');ptr.id = 'waypoint';ptr.hidden = true;ptr.setAttribute('aria-hidden', 'true');
    ptr.innerHTML = `<i class="wp-arrow"></i><svg class="wp-pin" viewBox="0 0 24 32"><path d="M12 31C12 31 2 18.5 2 11a10 10 0 0 1 20 0c0 7.5-10 20-10 20z" fill="${WP}" stroke="#fff" stroke-width="2"/><circle cx="12" cy="11" r="3.8" fill="#fff"/></svg><b></b>`;root.append(ptr);
    const ptrText = ptr.querySelector('b'), ptrArrow = ptr.querySelector('.wp-arrow');let v3 = null, ndc = null;
    function drawPointer(camera, you, ground) {
      const wp = toWorld(map.waypoint.x, map.waypoint.s), w = root.clientWidth, h = root.clientHeight;
      if (!v3) {v3 = camera.position.clone();ndc = camera.position.clone();}// THREE.Vector3s without needing THREE here
      v3.set(wp.x, ground(wp.x, wp.z) + 1.8, wp.z);ndc.copy(v3).project(camera);v3.applyMatrix4(camera.matrixWorldInverse);
      const spot = screenSpot(v3, ndc, w, h, 52);
      ptr.hidden = false;ptr.classList.toggle('edge', spot.edge);ptr.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
      if (spot.edge) ptrArrow.style.transform = `rotate(${spot.angle.toFixed(3)}rad) translate(17px, -7px)`;
      ptrText.textContent = distanceText(Math.hypot(wp.x - you.x, wp.z - you.z));
    }
    map.guide = ({dt, camera, x, z, you, heading, view, alt, others, ground, show}) => {
      let reached = false;
      if (map.waypoint && you && !map.layer) {const wp = toWorld(map.waypoint.x, map.waypoint.s);if (Math.hypot(wp.x - you.x, wp.z - you.z) <= REACH) {map.waypoint = null;reached = true;}}
      // Zoom out with speed (smoothed; a jump of more than 150 m/s is a teleport, not speed).
      if (last && dt > 0) {const v = Math.hypot(x - last.x, z - last.z) / dt;if (v < 150) speed += (v - speed) * Math.min(1, dt * 2);}last = {x, z};
      // A disc golf round zooms to the hole you play (tee, basket and your lie) or to the next tee while you walk there.
      const c = map.course && !map.layer ? map.course : null, l = c && toLocal(x, z), h = c && c.holes[c.current];
      const want = c ? courseRange([l.x, l.s], c.walking ? [h.tee] : [h.tee, h.basket, ...(c.lie ? [c.lie] : [])]) : minimapRange(speed, alt);
      range += (want - range) * Math.min(1, (dt || 0) * 1.5);
      const miniShown = (miniOn || !!c) && show;mini.hidden = !miniShown;root.classList.toggle('has-minimap', miniShown);
      // North up (issue #93): the map stays still and your arrow turns where you look (it used to turn the map with the camera).
      if (miniShown) drawMini({x, z, heading: view, view: 0, others});
      if (map.waypoint && show && camera && !map.layer) drawPointer(camera, you, ground);else ptr.hidden = true;
      return reached ? 'reached' : null;
    };
    return map;
  }
  return {create, edgePoint, screenSpot, toRim, distanceText, minimapRange, courseOutline, courseRange, hiddenOnMap, REACH};
});

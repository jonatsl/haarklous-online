/* Car tuning (issue #249, idea 37): paint, rims, underglow, a spoiler and a lowered stance for the car you drive.
 * Small on purpose: the garage / furnish-your-flat builder (issue #259) can add parts by adding rows to PARTS and a case to
 * dress() below (each part is one number in the tune).
 *
 * Pure (Node-tested, tests/tuning.test.cjs):
 *   PARTS {paint, rims, glow, wing, low}: [{name, hex?, kr}] (index 0 = stock, free); ORDER the order of the numbers.
 *   tune = [paint, rims, glow, wing, low] (clean(t) clamps it); price(old, t) the kr for the changed parts; rating(t) 0..10;
 *   canTune(v) which vehicles (cars, vans, taxis, motorcycles: not lorries, police, job, rental or site vehicles);
 *   load / save 'haarklous-tuning-v1' = {v: 1, car: vehicle number | -1, tune, name, shown: 'YYYY-MM-DD'} (one tuned car: yours).
 *   fromNet(tn) -> {i, tune} | null for another player's st.tn = [vehicle number, ...tune].
 * Browser: CarTuning.create({T, fleet}) -> {apply(v, tune), strip(v), tick(vehicles), tuneOf(v)}: puts the parts on a vehicle's
 *   model (and the parked copy's colour), and again after a parked car's model is made anew.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CarTuning = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-tuning-v1';
  const PARTS = {
    paint: [{name: 'Stock paint', kr: 0}, {name: 'Candy red', hex: 0xc8102e, kr: 500}, {name: 'Pearl white', hex: 0xf2efe6, kr: 500}, {name: 'Gloss black', hex: 0x0d0e10, kr: 500},
      {name: 'Lime green', hex: 0x7ccf2a, kr: 600}, {name: 'Electric blue', hex: 0x1a5cff, kr: 600}, {name: 'Sunset orange', hex: 0xff6416, kr: 600}, {name: 'Royal purple', hex: 0x5a24b0, kr: 600},
      {name: 'Gold', hex: 0xc9a227, kr: 800}, {name: 'Baby blue', hex: 0x86c2ff, kr: 600}, {name: 'British racing green', hex: 0x174a2a, kr: 600}, {name: 'Hot pink', hex: 0xff3c9e, kr: 700}],
    rims: [{name: 'Stock wheels', kr: 0}, {name: 'Chrome rims', hex: 0xdfe3e8, kr: 400}, {name: 'Gold rims', hex: 0xd4a72c, kr: 450}, {name: 'Black rims', hex: 0x15161a, kr: 350}, {name: 'White rims', hex: 0xf4f4f0, kr: 350}, {name: 'Red rims', hex: 0xc4161c, kr: 400}],
    glow: [{name: 'No underglow', kr: 0}, {name: 'Blue underglow', hex: 0x2f7bff, kr: 400}, {name: 'Purple underglow', hex: 0x9a3dff, kr: 400}, {name: 'Green underglow', hex: 0x2bff6a, kr: 400},
      {name: 'Red underglow', hex: 0xff2a2a, kr: 400}, {name: 'White underglow', hex: 0xe8f0ff, kr: 400}, {name: 'Pink underglow', hex: 0xff4fd0, kr: 400}],
    wing: [{name: 'No spoiler', kr: 0}, {name: 'Lip spoiler', kr: 250}, {name: 'GT wing', kr: 600}],
    low: [{name: 'Stock height', kr: 0}, {name: 'Lowered (−4 cm)', kr: 300}, {name: 'Slammed (−7 cm)', kr: 450}]
  };
  const ORDER = ['paint', 'rims', 'glow', 'wing', 'low'];
  const NAMES = {paint: 'Paint', rims: 'Rims', glow: 'Underglow', wing: 'Spoiler', low: 'Height'};
  const clean = t => ORDER.map((k, i) => {const n = Math.round(+(t && t[i]));return Number.isFinite(n) && n >= 0 && n < PARTS[k].length ? n : 0;});
  const stock = () => ORDER.map(() => 0);
  const isStock = t => clean(t).every(n => n === 0);
  // What a change costs: the parts that differ (going back to stock is free).
  const price = (old, t) => {const a = clean(old), b = clean(t);return ORDER.reduce((s, k, i) => s + (b[i] !== a[i] ? PARTS[k][b[i]].kr : 0), 0);};
  // The car meet's rating (0–10): every part counts, a full set more.
  function rating(t) {const c = clean(t), n = c.filter(Boolean).length;return Math.min(10, (c[0] ? 3 : 0) + (c[1] ? 2 : 0) + (c[2] ? 2 : 0) + (c[3] ? c[3] : 0) + (c[4] ? 1 : 0) + (n === 5 ? 1 : 0));}
  const KINDS = new Set(['car', 'van', 'motorcycle']);
  const canTune = v => !!v && KINDS.has(v.kind) && !v.police && !v.rental && !v.site && !v.aircraft && !v.small && !v.job && v.type !== 'lorry' && !v.noTune;
  function load(text) {
    let o = null;try {o = JSON.parse(text);} catch {}o = o && typeof o === 'object' ? o : {};
    const car = Number.isInteger(o.car) && o.car >= 0 ? o.car : -1;
    return {car, tune: car >= 0 ? clean(o.tune) : stock(), name: typeof o.name === 'string' ? o.name.slice(0, 60) : '', shown: typeof o.shown === 'string' ? o.shown.slice(0, 10) : ''};
  }
  const save = s => JSON.stringify({v: 1, car: s.car, tune: clean(s.tune), name: s.name || '', shown: s.shown || ''});
  // Two copies (this PC and the account): the one with a car; both with one: the one more tuned.
  const merge = (a, b) => {const A = load(a), B = load(b);if (A.car < 0) return save(B);if (B.car < 0) return save(A);return save(rating(B.tune) > rating(A.tune) ? B : A);};
  const fromNet = tn => Array.isArray(tn) && Number.isInteger(tn[0]) && tn[0] >= 0 ? {i: tn[0], tune: clean(tn.slice(1))} : null;
  const describe = t => {const c = clean(t);return ORDER.map((k, i) => c[i] ? PARTS[k][c[i]].name : '').filter(Boolean).join(', ') || 'stock';};

  /* ---------- In the game: the parts on a vehicle's model ---------- */
  function create({T, fleet}) {
    const on = new Map();// vehicle -> {tune, group, orig: {colour, paints: [[mesh, material]], pos: [[obj, y]]}}
    let glowTex = null, rimTex = null;
    const SH = v => fleet && fleet.SHAPES && v.type && fleet.SHAPES[v.type];
    // A soft round glow (drawn once, 64 px).
    function glowTexture() {
      if (glowTex) return glowTex;const c = document.createElement('canvas');c.width = c.height = 64;const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');g.addColorStop(.55, 'rgba(255,255,255,.45)');g.addColorStop(1, 'rgba(255,255,255,0)');x.fillStyle = g;x.fillRect(0, 0, 64, 64);
      glowTex = new T.CanvasTexture(c);return glowTex;
    }
    // Five spokes on a rim (white on clear, tinted by the material's colour; 64 px).
    function rimTexture() {
      if (rimTex) return rimTex;const c = document.createElement('canvas');c.width = c.height = 64;const x = c.getContext('2d');
      x.fillStyle = '#fff';x.beginPath();x.arc(32, 32, 31, 0, Math.PI * 2);x.arc(32, 32, 25, 0, Math.PI * 2, true);x.fill();
      x.beginPath();x.arc(32, 32, 8, 0, Math.PI * 2);x.fill();x.lineWidth = 7;x.strokeStyle = '#fff';
      for (let i = 0; i < 5; i++) {const a = i / 5 * Math.PI * 2;x.beginPath();x.moveTo(32 + Math.cos(a) * 7, 32 + Math.sin(a) * 7);x.lineTo(32 + Math.cos(a) * 27, 32 + Math.sin(a) * 27);x.stroke();}
      rimTex = new T.CanvasTexture(c);rimTex.colorSpace = T.SRGBColorSpace;return rimTex;
    }
    const mats = new Map();// shared materials per part and colour
    const matFor = (key, make) => {if (!mats.has(key)) mats.set(key, make());return mats.get(key);};
    function strip(v) {
      const e = on.get(v);if (!e) return;on.delete(v);
      if (e.group && e.group.parent) e.group.parent.remove(e.group);
      if (e.orig.colour && v.item) {v.paint.copy(e.orig.colour);v.item.colour = v.paint;setShell(v, v.paint);if (fleet) fleet.touch();}
      for (const [m, mat] of e.orig.paints) m.material = mat;
      for (const [o, y] of e.orig.pos) o.position.y = y;
      for (const d of e.discs) if (d.parent) d.parent.remove(d);
    }
    const shellOf = v => v.group && v.group.children.find(o => o.isInstancedMesh && o.instanceColor);
    function setShell(v, col) {const s = shellOf(v);if (s) {s.setColorAt(0, col);s.instanceColor.needsUpdate = true;}}
    // The parts on the model as it is now (a parked fleet car with no model gets its colour only; tick() adds the rest later).
    function apply(v, tune) {
      strip(v);const t = clean(tune);if (isStock(t)) return;
      const e = {tune: t, group: null, discs: [], orig: {colour: null, paints: [], pos: []}, built: v.built !== false};on.set(v, e);
      const P = PARTS.paint[t[0]];
      if (P.hex !== undefined) {
        // A parked fleet vehicle: the colour of its parked copy (and of its shell once built).
        if (v.item && v.paint) {e.orig.colour = v.paint.clone();v.paint.setHex(P.hex);v.item.colour = v.paint;setShell(v, v.paint);if (fleet) fleet.touch();}
        // A model with its own paint (the hatchbacks, the motorcycles): that paint, cloned in the new colour.
        if (!shellOf(v)) v.group.traverse(o => {if (o.isMesh && o.material && o.material.isMeshPhysicalMaterial && o.material.clearcoat >= 1 && !o.material.transparent) {e.orig.paints.push([o, o.material]);o.material = matFor('paint' + t[0] + o.material.uuid, () => Object.assign(o.material.clone(), {color: new T.Color(P.hex)}));}});
      }
      if (v.built === false) return;
      const sh = SH(v), L = v.length || 4.2, W = v.width || 1.8, tail = sh ? sh.tail : .98, moto = v.kind === 'motorcycle';
      const g = e.group = new T.Group();g.name = 'Tuning';v.group.add(g);
      // Underglow: a glow on the ground round the car and a light strip under it (no light: added colour).
      if (t[2]) {
        const hex = PARTS.glow[t[2]].hex, m = matFor('glow' + t[2], () => new T.MeshBasicMaterial({color: hex, map: glowTexture(), transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4}));
        const pool = new T.Mesh(new T.PlaneGeometry(W + (moto ? 1 : 1.6), L + 1.2), m);pool.rotation.x = -Math.PI / 2;pool.position.y = .05;pool.renderOrder = 2;g.add(pool);
        const strip = new T.Mesh(new T.BoxGeometry(W * .8, .02, L * .7), matFor('glowS' + t[2], () => new T.MeshBasicMaterial({color: hex})));strip.position.y = (sh ? sh.c : .2) - .01;g.add(strip);
      }
      // Spoiler: a lip on the boot's edge or a wing on two stands.
      if (t[3] && !moto) {
        const body = matFor('wing', () => new T.MeshStandardMaterial({color: 0x1a1b1e, roughness: .4, metalness: .3})), z = L / 2 - (sh && sh.box ? .15 : .28);
        if (t[3] === 1) {const lip = new T.Mesh(new T.BoxGeometry(W * .78, .04, .16), body);lip.position.set(0, tail + .03, z);lip.rotation.x = -.25;g.add(lip);}
        else {
          const plate = new T.Mesh(new T.BoxGeometry(W * .92, .035, .32), body);plate.position.set(0, tail + .3, z + .02);plate.rotation.x = .1;g.add(plate);
          for (const s of [-1, 1]) {const st = new T.Mesh(new T.BoxGeometry(.04, .3, .14), body);st.position.set(s * W * .3, tail + .14, z);g.add(st);const end = new T.Mesh(new T.BoxGeometry(.02, .12, .36), body);end.position.set(s * W * .46, tail + .32, z + .02);g.add(end);}
        }
      }
      // Rims: a spoked disc on the outside of each wheel (it turns with the wheel).
      if (t[1] && v.wheels) {
        const hex = PARTS.rims[t[1]].hex, m = matFor('rim' + t[1], () => new T.MeshStandardMaterial({color: hex, map: rimTexture(), transparent: true, alphaTest: .5, metalness: .8, roughness: .25, side: T.DoubleSide}));
        const r = sh ? sh.r : .31;
        for (const w of v.wheels) {
          if (!w.wheel) continue;const side = Math.sign(w.holder.position.x) || 1, d = new T.Mesh(matFor('rimGeo' + Math.round(r * 100), () => new T.CircleGeometry(r * .66, 20)), m);
          d.rotation.y = side * Math.PI / 2;d.position.x = side * (moto ? .07 : .105);w.wheel.add(d);e.discs.push(d);
        }
      }
      // Height: the body down, the wheels where they were.
      if (t[4] && !moto) {
        const dy = t[4] === 1 ? .04 : .07;
        for (const c of v.group.children) if (c !== g) {e.orig.pos.push([c, c.position.y]);c.position.y -= dy;}
        for (const w of v.wheels || []) {e.orig.pos.push([w.holder, w.holder.position.y]);w.holder.position.y += dy;}
      }
    }
    // A parked car's model is made again when somebody drives it: put the parts back on.
    function tick() {
      for (const [v, e] of on) {
        const built = v.built !== false;
        if (built && (!e.built || !e.group || e.group.parent !== v.group)) apply(v, e.tune);
        else if (!built && e.built) {e.built = false;e.group = null;e.discs = [];e.orig.pos = [];e.orig.paints = [];}
      }
    }
    return {apply, strip, tick, tuneOf: v => on.has(v) ? on.get(v).tune : null, get count() {return on.size;}, on};
  }
  return {KEY, PARTS, ORDER, NAMES, clean, stock, isStock, price, rating, canTune, load, save, merge, fromNet, describe, create};
});

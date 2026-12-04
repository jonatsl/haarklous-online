/* Other players: a jointed humanoid (jacket colour per player slot) with walk, crouch, prone, sit, drive and ride poses,
 * a beer bottle when drinking, a name tag and a chat bubble; plus a small FPV quad for players flying their drone.
 * GameAvatars.create({T, lib}) -> {avatar(slot, name, color) -> Avatar, drone() -> Group, SLOT_COLORS, looks}
 * Avatar: {group, joints, setName(n), say(text), pose({stance, speed, dt, beer, seat, jump}), update(dt, camera, showTag = true), wear(material, {clothes}), look(arr), dispose()}
 * joints: {head, L, R (arms: sh, el), hips, torso, neck, legs {L, R} (hip, kn)}: ski-kit.js poses a skier with them (issue #193).
 * wear(material, {clothes: true}) (issue #193): a ski jumper's suit: only the clothes take it (the face and hair stay, hats and glasses hide).
 * wear(material) (issue #182): a whole-body suit (camouflage): the clothes, hands (gloves), neck and head (a balaclava over the
 * hair and face, with an opening round the eyes) all take the material; shoes and eyes stay. wear(null) gives the own clothes back.
 * look(arr) (issue #197): a look from GameLook (hair style and colour, beard, moustache, skin, top, bottom, shoes, hat, glasses);
 * null = the default (the figure as it always was, the jacket in the avatar's colour). It only swaps shared geometries and
 * cached materials on the figure's meshes and shows or hides a few: nothing is built per frame.
 * face(tex) (issue #246): a face picture (a texture from game-face.js, or null) painted on the front of the head by the head's
 *   own material (FACE_BOX: a front projection that wraps round the cheeks, faded into the skin colour with a soft oval); the
 *   drawn eyes and nose hide while it shows. Hair, beards, moustaches, hats and glasses stay on top. The material is the
 *   figure's own (disposed with it); the texture belongs to the caller.
 * Tattoos and painted nails (issue #260, look fields tatArmL, tatArmR, tatHand, tatNeck, nails): TATTOO_ART draws the designs
 *   in white on one 512² atlas (painted when first used); each tattoo is a thin curved patch 1.5–3 mm outside its body part with
 *   the ink as the material's colour (alphaTest, no blending); forearm tattoos only show with short sleeves. Nails: four small
 *   ellipsoids at the fingertips of each hand. Made on a figure only when its look has them; hidden under a suit.
 * Geometries are shared by every figure (made once per three.js), materials are cached per colour (looks.material(...)).
 * The group's origin is between the feet and it faces -z (like the camera at yaw 0). For seated poses the origin is the hip.
 */
(function (root, factory) {
  root.GameAvatars = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // Twelve player slots (a lobby holds 12 players since the Unreal port, 28 Oct 2026), each with its own jacket colour.
  const SLOT_COLORS = [0xc0392b, 0x2471a3, 0x1e8449, 0xd68910, 0x7d3c98, 0x138d75, 0xc2185b, 0x5d6d7e, 0xb7950b, 0x1b2631, 0x6e2c00, 0xd5c4a1];
  const SLOT_CSS = ['#e05a4c', '#4d9de0', '#3fbf6f', '#f0a830', '#a768c9', '#1abc9c', '#ec407a', '#95a5a6', '#f4d03f', '#7f8fd6', '#c8875a', '#f0e6d2'];
  const slotCss = slot => SLOT_CSS[((slot % SLOT_CSS.length) + SLOT_CSS.length) % SLOT_CSS.length];
  const slotColor = slot => SLOT_COLORS[((slot % SLOT_COLORS.length) + SLOT_COLORS.length) % SLOT_COLORS.length];
  const SHARED = new WeakMap();// lib -> the shared geometries and materials (every module makes its own GameAvatars, they share these)

  // ---------- Shared parts: geometries (once) and materials (per colour) ----------
  function sharedFor(T, lib) {
    if (SHARED.has(lib)) return SHARED.get(lib);
    const cap = (r, len, seg = 10) => new T.CapsuleGeometry(r, len, 4, seg);
    const sphere = (r, w = 14, h = 10, p0 = 0, pl = Math.PI * 2, t0 = 0, tl = Math.PI) => new T.SphereGeometry(r, w, h, p0, pl, t0, tl);
    // Several geometries into one (each moved, turned and scaled first): one mesh, one draw.
    function merge(list) {
      const pos = [], nor = [], uv = [], e = new T.Euler(), q = new T.Quaternion(), M = new T.Matrix4();
      for (const [geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]] of list) {
        const g = geo.index ? geo.toNonIndexed() : geo.clone();M.compose(new T.Vector3(...p), q.setFromEuler(e.set(...r)), new T.Vector3(...s));g.applyMatrix4(M);
        pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);uv.push(...(g.attributes.uv ? g.attributes.uv.array : new Float32Array(g.attributes.position.count * 2)));
        g.dispose();if (geo !== g) geo.dispose();
      }
      const out = new T.BufferGeometry();out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      out.computeBoundingSphere();return out;
    }
    const PI = Math.PI, front = (len) => [1.5 * PI - len / 2, len];// a sphere's phi range centred on the face (-z)
    const G = {
      hipsBox: new T.BoxGeometry(.32, .16, .2), torso: cap(.17, .3), neck: cap(.05, .05), head: sphere(.112, 18, 14), nose: sphere(.018, 8, 6), eye: sphere(.013, 8, 6),
      upper: cap(.058, .2), fore: cap(.05, .19), hand: sphere(.048, 10, 8), thigh: cap(.078, .3), shin: cap(.062, .32), shoe: new T.BoxGeometry(.1, .07, .24),
      bottleBody: new T.CylinderGeometry(.03, .032, .16, 12), bottleNeck: new T.CylinderGeometry(.012, .02, .07, 10), eyeBand: sphere(.056, 14, 6)
    };
    // Hair, in the head's frame (the head sphere: centre y .02, r .112 scaled .92 × 1.08 × 1; the face looks along -z).
    const capOf = (r, t, y = .04, z = .012, s = [1, 1, 1]) => [sphere(r, 18, 10, 0, PI * 2, 0, PI * t), [0, y, z], [0, 0, 0], s];
    const backPanel = (y, h, r0, r1, arc = 3.7) => [new T.CylinderGeometry(r0, r1, h, 16, 1, true, -arc / 2, arc), [0, y, .015]];
    const under = [sphere(.117, 18, 4, 0, PI * 2, PI * .36, PI * .2), [0, .04, .012]];// the hair that shows below a hat
    const curls = [];for (let i = 0; i < 16; i++) {const a = i * 2.4, t = .12 + (i % 5) * .095, r = .118;curls.push([sphere(.038, 8, 6), [Math.sin(a) * Math.sin(t * PI) * r * .95, .045 + Math.cos(t * PI) * r, .012 + Math.cos(a) * Math.sin(t * PI) * r]]);}
    const HAIR = {
      short: [capOf(.118, .55)], crew: [capOf(.115, .42, .035)], bald: [], side: [capOf(.118, .55), [sphere(.08, 12, 8), [-.03, .115, -.02], [0, 0, .25], [1.25, .45, 1.3]]],
      curly: [capOf(.118, .55), ...curls], afro: [[sphere(.165, 18, 14, 0, PI * 2, 0, PI * .78), [0, .085, .055]]],
      long: [capOf(.118, .55), backPanel(-.1, .3, .118, .135)], ponytail: [capOf(.118, .55), [sphere(.026, 8, 6), [0, .04, .128]], [new T.CapsuleGeometry(.034, .2, 4, 8), [0, -.07, .15], [-.28, 0, 0]]],
      bun: [capOf(.118, .55), [sphere(.056, 12, 8), [0, .145, .07]]], mohawk: [[sphere(.1, 12, 10), [0, .11, .02], [0, 0, 0], [.22, .8, 1.15]]],
      bob: [capOf(.12, .55), backPanel(-.03, .16, .12, .134, 4.3)], undercut: [capOf(.114, .45, .035), [sphere(.118, 18, 8, 0, PI * 2, 0, PI * .3), [0, .062, .0], [0, 0, 0], [1, 1.35, 1.05]]],
      buzz: [capOf(.115, .5, .03)]
    };
    const UNDER = {short: [under], crew: [under], bald: [], side: [under], curly: [under], afro: [under], long: [under, backPanel(-.1, .3, .118, .135)], ponytail: [under, HAIR.ponytail[2]],
      bun: [under], mohawk: [], bob: [under, backPanel(-.03, .16, .12, .134, 4.3)], undercut: [under], buzz: [under]};
    const hairGeo = {}, hatHairGeo = {};
    for (const [id, parts] of Object.entries(HAIR)) hairGeo[id] = parts.length ? merge(parts.map(p => [p[0].clone(), ...p.slice(1)])) : null;
    for (const [id, parts] of Object.entries(UNDER)) hatHairGeo[id] = parts.length ? merge(parts.map(p => [p[0].clone(), ...p.slice(1)])) : null;
    // Beards and moustaches (head frame). A shell over the jaw a little outside the skin.
    const jaw = (r, t0, t1, len) => [sphere(r, 20, 8, ...front(len), PI * t0, PI * (t1 - t0)), [0, .02, -.002], [0, 0, 0], [.92, 1.08, 1]];
    const BEARD = {
      none: null, stubble: [jaw(.1155, .6, .93, 3.4)], goatee: [[sphere(.05, 10, 8), [0, -.078, -.07], [0, 0, 0], [.5, .8, .45]], [sphere(.03, 8, 6), [0, -.05, -.093], [0, 0, 0], [1, .6, .5]]],
      short: [jaw(.119, .6, .95, 3.6)], long: [jaw(.12, .6, .95, 3.6), [sphere(.07, 14, 10), [0, -.12, -.06], [.35, 0, 0], [.95, 1.5, .75]]],
      strap: [jaw(.118, .8, .95, 3.8)], chops: [[sphere(.118, 8, 6, ...front(3.4).map((v, i) => i ? .85 : v), PI * .5, PI * .3), [0, .02, -.002], [0, 0, 0], [.92, 1.08, 1]],
        [sphere(.118, 8, 6, 1.5 * PI + .85, .85, PI * .5, PI * .3), [0, .02, -.002], [0, 0, 0], [.92, 1.08, 1]]]
    };
    const TACHE = {
      none: null, pencil: [[new T.BoxGeometry(.058, .007, .012), [0, -.03, -.108]]], classic: [[new T.CapsuleGeometry(.012, .05, 3, 8), [0, -.033, -.108], [0, 0, PI / 2], [1, 1, .8]]],
      handlebar: [[new T.CapsuleGeometry(.011, .05, 3, 8), [0, -.033, -.108], [0, 0, PI / 2]], [new T.CapsuleGeometry(.007, .03, 3, 6), [-.044, -.022, -.1], [0, 0, -.9]], [new T.CapsuleGeometry(.007, .03, 3, 6), [.044, -.022, -.1], [0, 0, .9]]],
      walrus: [[sphere(.04, 12, 8), [0, -.047, -.1], [0, 0, 0], [1.35, .55, .45]]]
    };
    const beardGeo = {}, tacheGeo = {};
    for (const [id, parts] of Object.entries(BEARD)) beardGeo[id] = parts ? merge(parts) : null;
    for (const [id, parts] of Object.entries(TACHE)) tacheGeo[id] = parts ? merge(parts) : null;
    // Hats (head frame) and glasses.
    const HATS = {
      none: null, beanie: [[sphere(.126, 18, 10, 0, PI * 2, 0, PI * .5), [0, .045, .012], [0, 0, 0], [1, 1.12, 1]], [new T.CylinderGeometry(.13, .13, .045, 18, 1, true), [0, .055, .012]]],
      bobble: [[sphere(.126, 18, 10, 0, PI * 2, 0, PI * .5), [0, .045, .012], [0, 0, 0], [1, 1.15, 1]], [new T.CylinderGeometry(.13, .13, .045, 18, 1, true), [0, .055, .012]], [sphere(.042, 10, 8), [0, .2, .012]]],
      cap: [[sphere(.122, 18, 8, 0, PI * 2, 0, PI * .47), [0, .05, .012]], [new T.CylinderGeometry(.075, .075, .01, 16, 1, false, PI / 2, PI), [0, .07, -.105], [-.12, 0, 0], [1.3, 1, 1.2]]],
      bucket: [[new T.CylinderGeometry(.105, .122, .1, 18, 1, false), [0, .125, .012]], [new T.CylinderGeometry(.125, .18, .045, 20, 1, true), [0, .075, .012]]],
      tophat: [[new T.CylinderGeometry(.098, .095, .2, 18), [0, .21, .012]], [new T.CylinderGeometry(.165, .165, .012, 22), [0, .11, .012]]]
    };
    const lens = (x, r) => [new T.TorusGeometry(r, .0035, 5, 16), [x, .03, -.121]];
    // The arms go back over the ears; the end pieces join them to the front.
    const sides = [-1, 1].flatMap(s => [[new T.BoxGeometry(.004, .006, .13), [s * .098, .035, -.058]], [new T.BoxGeometry(.036, .006, .004), [s * .082, .035, -.12]]]);
    const bridge = [new T.BoxGeometry(.03, .004, .004), [0, .036, -.121]];
    const GLASSES = {
      none: null, glasses: [[new T.TorusGeometry(.024, .0035, 4, 4), [-.04, .03, -.121], [0, 0, PI / 4], [1.15, .75, 1]], [new T.TorusGeometry(.024, .0035, 4, 4), [.04, .03, -.121], [0, 0, PI / 4], [1.15, .75, 1]], bridge, ...sides],
      round: [lens(-.04, .024), lens(.04, .024), bridge, ...sides],
      sun: [[new T.BoxGeometry(.052, .03, .006), [-.039, .03, -.121], [0, -.1, 0]], [new T.BoxGeometry(.052, .03, .006), [.039, .03, -.121], [0, .1, 0]], [new T.BoxGeometry(.03, .006, .006), [0, .04, -.121]], ...sides]
    };
    const hatGeo = {}, glassesGeo = {};
    for (const [id, parts] of Object.entries(HATS)) hatGeo[id] = parts ? merge(parts) : null;
    for (const [id, parts] of Object.entries(GLASSES)) glassesGeo[id] = parts ? merge(parts) : null;
    // Tops: what is added in the top's colour (torso frame) and the small details (zip, buttons, pocket) in a detail colour.
    const collar = (r0, r1, h, y = .6) => [new T.CylinderGeometry(r0, r1, h, 14, 1, true), [0, y, 0], [0, 0, 0], [1, 1, .85]];
    const TOP_EXTRA = {
      plain: null, tee: null, sweater: [collar(.06, .07, .03, .61)],
      hoodie: [collar(.066, .08, .04, .6), [new T.SphereGeometry(.1, 12, 8), [0, .54, .1], [-.35, 0, 0], [1.25, .8, .5]]], shirt: [collar(.058, .08, .05)], jacket: [collar(.065, .085, .07)],
      puffer: [collar(.075, .095, .08)], coat: [collar(.07, .09, .07)], bunad: [collar(.062, .08, .05)]
    };
    const line = (h, y, z = -.126, w = .012) => [new T.BoxGeometry(w, h, .006), [0, y, z]];
    const buttons = (x, n) => Array.from({length: n}, (_, i) => [sphere(.011, 6, 4), [x, .48 - i * .085, -.124]]);
    const TOP_DETAIL = {
      plain: null, tee: null, sweater: null, hoodie: [[new T.BoxGeometry(.2, .1, .02), [0, .1, -.12]]], shirt: [line(.4, .33, -.125, .008), ...buttons(0, 5)], jacket: [line(.46, .3, -.127, .01)],
      puffer: [line(.46, .3, -.143, .012)], coat: [...buttons(-.04, 4), ...buttons(.04, 4)], bunad: [...buttons(-.045, 5), ...buttons(.045, 5)]
    };
    const topExtraGeo = {}, topDetailGeo = {};
    for (const [id, parts] of Object.entries(TOP_EXTRA)) topExtraGeo[id] = parts ? merge(parts) : null;
    for (const [id, parts] of Object.entries(TOP_DETAIL)) topDetailGeo[id] = parts ? merge(parts) : null;
    // The coat's tail and the skirt hang from the hips (hips frame, origin at the hip joint line).
    const hipGeo = {coat: new T.CylinderGeometry(.185, .23, .5, 16, 1, true).translate(0, -.24, 0), bunad: new T.CylinderGeometry(.185, .21, .24, 16, 1, true).translate(0, -.1, 0),
      skirt: new T.CylinderGeometry(.17, .27, .42, 16, 1, true).translate(0, -.2, 0)};
    // Shoes (knee frame): the upper and the sole.
    const shoeGeo = {sneakers: [new T.BoxGeometry(.1, .065, .24).translate(0, -.415, -.05), new T.BoxGeometry(.106, .025, .25).translate(0, -.455, -.05)],
      boots: [new T.BoxGeometry(.108, .15, .245).translate(0, -.39, -.045), new T.BoxGeometry(.112, .025, .255).translate(0, -.462, -.045)],
      dress: [new T.BoxGeometry(.088, .055, .25).translate(0, -.425, -.055), new T.BoxGeometry(.09, .018, .25).translate(0, -.459, -.055)]};
    const cuff = new T.CylinderGeometry(.066, .066, .06, 12, 1, true).translate(0, -.36, 0);
    // Shorts: a short tube round the top of the bare thigh (hip-joint frame).
    const shortLeg = new T.CylinderGeometry(.092, .098, .27, 14, 1, true).translate(0, -.12, 0);
    for (const g of [...Object.values(G), ...Object.values(hairGeo), ...Object.values(hatHairGeo), ...Object.values(beardGeo), ...Object.values(tacheGeo), ...Object.values(hatGeo), ...Object.values(glassesGeo),
      ...Object.values(topExtraGeo), ...Object.values(topDetailGeo), ...Object.values(hipGeo), ...Object.values(shoeGeo).flat(), cuff, shortLeg]) if (g) g.userData.shared = true;

    // ---- Materials, cached ----
    const mats = new Map(), memo = (k, make) => {let m = mats.get(k);if (!m) {m = make();m.userData.shared = true;mats.set(k, m);}return m;};
    const std = o => new T.MeshStandardMaterial(o);
    const prints = new Map();
    // A small canvas for a printed top, in its colour (stripes, a logo, check, the Nordic yoke, ribs, the bunad's embroidery, denim).
    function printTex(kind, hex) {
      const k = kind + hex;if (prints.has(k)) return prints.get(k);
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');c.width = c.height = 128;const x = c.getContext('2d'), col = '#' + new T.Color(hex).getHexString(), lum = new T.Color(hex).getHSL({}).l;
      const light = lum > .6 ? '#1d2230' : '#f4f1ea';x.fillStyle = col;x.fillRect(0, 0, 128, 128);let rep = [1, 1];
      if (kind === 'stripes') {x.fillStyle = light;for (let y = 0; y < 128; y += 32) x.fillRect(0, y, 128, 12);rep = [1, 3];}
      else if (kind === 'logo') {x.fillStyle = light;x.beginPath();x.arc(96, 58, 16, 0, 7);x.fill();x.fillStyle = col;x.font = 'bold 18px Arial';x.textAlign = 'center';x.fillText('OSLO', 96, 64);rep = [1, 1];}
      else if (kind === 'check') {x.globalAlpha = .45;x.fillStyle = '#111';for (let i = 0; i < 128; i += 32) {x.fillRect(i, 0, 12, 128);x.fillRect(0, i, 128, 12);}x.globalAlpha = .25;x.fillStyle = '#fff';for (let i = 16; i < 128; i += 32) {x.fillRect(i, 0, 3, 128);x.fillRect(0, i, 128, 3);}rep = [2, 3];}
      else if (kind === 'nordic') {x.fillStyle = light;for (let i = 0; i < 128; i += 16) {for (let j = 0; j < 4; j++) {x.save();x.translate(i + 8, 84 + j * 9);x.rotate(PI / 4);x.fillRect(-3, -3, 6, 6);x.restore();}x.fillRect(i + 6, 70, 4, 4);x.fillRect(i + 2, 118, 3, 3);}x.fillRect(0, 76, 128, 3);x.fillRect(0, 112, 128, 3);rep = [3, 1];}
      else if (kind === 'ribs') {for (let y = 0; y < 128; y += 16) {const g = x.createLinearGradient(0, y, 0, y + 16);g.addColorStop(0, 'rgba(255,255,255,.22)');g.addColorStop(.5, 'rgba(255,255,255,0)');g.addColorStop(1, 'rgba(0,0,0,.35)');x.fillStyle = g;x.fillRect(0, y, 128, 16);}rep = [1, 4];}
      else if (kind === 'track') {x.fillStyle = light;x.fillRect(0, 0, 10, 128);x.fillRect(18, 0, 6, 128);rep = [2, 1];}
      else if (kind === 'bunad') {x.fillStyle = '#d4b04c';for (let i = 0; i < 128; i += 21) {x.beginPath();x.arc(i + 10, 100, 6, 0, 7);x.fill();x.beginPath();x.arc(i, 112, 3, 0, 7);x.fill();}x.fillStyle = '#2e7d32';for (let i = 0; i < 128; i += 21) x.fillRect(i + 8, 86, 4, 8);x.fillStyle = '#e8e0cc';x.fillRect(0, 120, 128, 8);rep = [3, 1];}
      else if (kind === 'denim') {for (let i = 0; i < 1400; i++) {x.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.14)';x.fillRect(Math.random() * 128, Math.random() * 128, 4, 1);}x.fillStyle = 'rgba(255,255,255,.12)';x.fillRect(0, 50, 128, 30);rep = [2, 2];}
      const t = new T.CanvasTexture(c);t.colorSpace = T.SRGBColorSpace;t.wrapS = t.wrapT = T.RepeatWrapping;t.repeat.set(...rep);prints.set(k, t);return t;
    }
    const M = {
      skin: hex => memo('skin' + hex, () => std({color: hex, roughness: .7})),
      hair: hex => memo('hair' + hex, () => std({color: hex, roughness: .9, side: T.DoubleSide})),
      stubble: (skin, hair) => memo('stub' + skin + ':' + hair, () => std({color: new T.Color(skin).lerp(new T.Color(hair), .42), roughness: .95})),
      // Plain clothes: the game's woven fabric (as the figure always had); printed ones a canvas of their own.
      cloth: (hex, print) => memo('cloth' + hex + (print || ''), () => {const tex = print && printTex(print, hex);return tex ? std({map: tex, roughness: .9, side: T.DoubleSide}) : (m => {m.side = T.DoubleSide;return m;})(lib.fabric(hex));}),
      plain: (hex, rough = .6, metal = 0) => memo('plain' + hex + ':' + rough + ':' + metal, () => std({color: hex, roughness: rough, metalness: metal})),
      eye: () => memo('eye', () => std({color: 0x222222})),
      glass: () => memo('bottle', () => std({color: 0x5a3a12, roughness: .15, metalness: .1, transparent: true, opacity: .85}))
    };
    // A face picture (issue #246): the head's material with the picture mapped from the front in the head sphere's own
    // coordinates (r .112, the face looks along -z). FACE_BOX = the picture's box there: its width, height and centre height,
    // the shape of game-face.js's frame (ASPECT .82 once the head's scale .92 × 1.08 is applied), the eyes 38 % down it
    // (where the drawn eyes are). The figure's right (+x) is the picture's left, as when you look at a face. Outside a soft oval, and towards the back, the skin colour (the material's colour) shows.
    const FACE_BOX = {w: .1925, h: .2, y: -.015};
    function faceMaterial() {
      const mat = new T.MeshStandardMaterial({color: 0xd9a988, roughness: .7}), u = {value: null};mat.userData.faceMap = u;
      const f = v => v.toFixed(4);
      mat.onBeforeCompile = sh => {
        sh.uniforms.faceMap = u;
        sh.vertexShader = 'varying vec3 vFaceP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaceP = position;');
        sh.fragmentShader = 'uniform sampler2D faceMap;\nvarying vec3 vFaceP;\n' + sh.fragmentShader.replace('#include <map_fragment>', ['#include <map_fragment>',
          '{vec2 fuv = vec2(.5 - vFaceP.x / ' + f(FACE_BOX.w) + ', .5 - (vFaceP.y - (' + f(FACE_BOX.y) + ')) / ' + f(FACE_BOX.h) + ');',
          'float a = (1. - smoothstep(.8, 1., length((fuv - .5) * 2.))) * smoothstep(.1, .4, -vFaceP.z / .112);',
          'vec4 fc = texture2D(faceMap, clamp(fuv, 0., 1.));',
          'diffuseColor.rgb = mix(diffuseColor.rgb, fc.rgb, a);}'].join('\n'));
      };
      mat.customProgramCacheKey = () => 'avatar-face-1';
      return mat;
    }
    const S = {T, G, merge, faceMaterial, FACE_BOX, hairGeo, hatHairGeo, beardGeo, tacheGeo, hatGeo, glassesGeo, topExtraGeo, topDetailGeo, hipGeo, shoeGeo, cuff, shortLeg, M};
    SHARED.set(lib, S);return S;
  }

  // ---------- Tattoo designs (issue #260): drawn in white round (0, 0) in a 128 px cell, the ink is the material's colour ----------
  const star = (c, r, x = 0, y = 0, n = 5, k = .45) => {c.beginPath();for (let i = 0; i < n * 2; i++) {const a = -Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r * k : r;c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);}c.closePath();};
  const heart = (c, s, y = 0) => {c.beginPath();c.moveTo(0, y + 34 * s);c.bezierCurveTo(-58 * s, y - 4 * s, -34 * s, y - 52 * s, 0, y - 22 * s);c.bezierCurveTo(34 * s, y - 52 * s, 58 * s, y - 4 * s, 0, y + 34 * s);c.closePath();};
  const TATTOO_ART = {
    heart: c => {heart(c, 1.15, 4);c.fill();},
    anchor: c => {c.beginPath();c.arc(0, -40, 10, 0, Math.PI * 2);c.stroke();c.beginPath();c.moveTo(0, -30);c.lineTo(0, 46);c.moveTo(-24, -14);c.lineTo(24, -14);c.stroke();
      c.beginPath();c.arc(0, 8, 38, .25 * Math.PI, .75 * Math.PI);c.stroke();for (const s of [-1, 1]) {c.beginPath();c.moveTo(s * 27, 35);c.lineTo(s * 44, 22);c.lineTo(s * 36, 42);c.closePath();c.fill();}},
    swallow: c => {c.beginPath();c.moveTo(-54, -10);c.quadraticCurveTo(-20, -6, -8, 6);c.quadraticCurveTo(10, -30, 52, -40);c.quadraticCurveTo(24, -14, 18, 6);c.quadraticCurveTo(40, 18, 50, 46);
      c.quadraticCurveTo(28, 26, 10, 22);c.lineTo(-6, 38);c.lineTo(-10, 18);c.quadraticCurveTo(-34, 4, -54, -10);c.closePath();c.fill();},
    rose: c => {c.lineWidth = 6;for (let i = 0; i < 4; i++) {c.beginPath();c.arc(0, -12, 8 + i * 9, Math.PI * (.15 + i * .35), Math.PI * (1.55 + i * .35));c.stroke();}
      c.beginPath();c.moveTo(0, 26);c.lineTo(0, 58);c.stroke();for (const s of [-1, 1]) {c.beginPath();c.ellipse(s * 16, 42, 15, 7, s * -.6, 0, Math.PI * 2);c.fill();}},
    star: c => {star(c, 56);c.stroke();star(c, 30, 0, 4);c.fill();},
    compass: c => {c.beginPath();c.arc(0, 0, 50, 0, Math.PI * 2);c.stroke();star(c, 44, 0, 0, 4, .22);c.fill();c.lineWidth = 4;star(c, 26, 0, 0, 4, .3);c.save();c.rotate(Math.PI / 4);c.stroke();c.restore();},
    mountains: c => {c.beginPath();c.moveTo(-60, 36);c.lineTo(-22, -26);c.lineTo(0, 6);c.lineTo(22, -42);c.lineTo(60, 36);c.closePath();c.stroke();
      c.beginPath();c.moveTo(22, -42);c.lineTo(10, -22);c.lineTo(18, -24);c.lineTo(26, -16);c.lineTo(34, -22);c.closePath();c.fill();c.beginPath();c.moveTo(-50, 50);c.lineTo(50, 50);c.stroke();},
    wave: c => {c.beginPath();c.moveTo(-58, 40);c.bezierCurveTo(-40, -10, 0, -56, 38, -30);c.bezierCurveTo(58, -16, 40, 12, 22, 0);c.bezierCurveTo(10, -8, 16, -26, 28, -24);c.stroke();
      c.beginPath();c.moveTo(-58, 40);c.lineTo(58, 40);c.stroke();for (let x = -40; x < 50; x += 24) {c.beginPath();c.arc(x, 52, 9, Math.PI, 0);c.stroke();}},
    moon: c => {c.beginPath();c.arc(-6, 0, 46, 0, Math.PI * 2);c.fill();c.globalCompositeOperation = 'destination-out';c.beginPath();c.arc(16, -10, 40, 0, Math.PI * 2);c.fill();c.globalCompositeOperation = 'source-over';
      star(c, 13, 34, 26);c.fill();star(c, 9, 46, -36);c.fill();},
    mor: c => {heart(c, 1.1, -4);c.stroke();c.beginPath();c.moveTo(-62, 6);c.lineTo(62, 6);c.lineTo(54, 20);c.lineTo(62, 34);c.lineTo(-62, 34);c.lineTo(-54, 20);c.closePath();c.fill();
      c.globalCompositeOperation = 'destination-out';c.font = 'bold 26px Arial, sans-serif';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText('MOR', 0, 21);c.globalCompositeOperation = 'source-over';},
    paw: c => {c.beginPath();c.ellipse(0, 22, 30, 25, 0, 0, Math.PI * 2);c.fill();for (const [x, y, r] of [[-38, -10, 12], [-14, -34, 13], [14, -34, 13], [38, -10, 12]]) {c.beginPath();c.ellipse(x, y, r, r * 1.25, x * .01, 0, Math.PI * 2);c.fill();}},
    bolt: c => {c.beginPath();c.moveTo(12, -58);c.lineTo(-30, 8);c.lineTo(-4, 8);c.lineTo(-16, 58);c.lineTo(30, -12);c.lineTo(4, -12);c.closePath();c.fill();}
  };
  function create({T, lib}) {
    const S = sharedFor(T, lib), G = S.G, M = S.M, L = typeof window !== 'undefined' ? window.GameLook : null;
    // The tattoo atlas, the patches (per slot and design) and the inks (cached per colour), made the first time a look has one.
    function tatKit() {
      if (S.tat) return S.tat;
      const N = 4, C = 128, W = typeof window !== 'undefined' ? window : {};
      const draw = (c, w, h) => {
        c.clearRect(0, 0, w, h);
        L.TATTOOS.forEach((t, i) => {if (!i || !TATTOO_ART[t.id]) return;const x = ((i - 1) % N) * C, y = Math.floor((i - 1) / N) * C;c.save();c.translate(x + C / 2, y + C / 2);c.strokeStyle = c.fillStyle = '#fff';c.lineWidth = 8;c.lineCap = c.lineJoin = 'round';TATTOO_ART[t.id](c);c.restore();});
      };
      const setup = t => {t.colorSpace = T.SRGBColorSpace;t.anisotropy = 4;};
      let tex;
      if (W.TexMemory && W.TexMemory.lazy) tex = W.TexMemory.lazy(T, 512, 512, draw, setup);
      else {const cv = document.createElement('canvas');cv.width = cv.height = 512;draw(cv.getContext('2d'), 512, 512);tex = new T.CanvasTexture(cv);setup(tex);}
      const cell = (g, i) => {const uv = g.attributes.uv, col = (i - 1) % N, row = Math.floor((i - 1) / N);for (let k = 0; k < uv.count; k++) uv.setXY(k, (col + uv.getX(k)) / N, 1 - (row + 1) / N + uv.getY(k) / N);g.userData.shared = true;return g;};
      const PI = Math.PI, geos = {}, mats = new Map();
      // In each part's frame: forearms (el, the forearm capsule r .05 at y -.12), the right hand (el, sphere r .048 at y -.27),
      // the neck (the neck group, capsule r .05 at y .04; the visible band between the torso and the jaw is about y .01-.06).
      const make = {
        tatArmL: () => new T.CylinderGeometry(.0528, .0528, .11, 10, 1, true, 1.5 * PI - .5 - .72, 1.44).translate(0, -.12, 0),
        tatArmR: () => new T.CylinderGeometry(.0528, .0528, .11, 10, 1, true, .5 * PI + .5 - .72, 1.44).translate(0, -.12, 0),
        tatHand: () => new T.SphereGeometry(.0515, 8, 6, PI + .35 - .62, 1.24, PI / 2 - .5, 1.0).translate(0, -.27, 0),
        tatNeck: () => new T.CylinderGeometry(.0535, .0535, .044, 10, 1, true, .5 * PI + .45 - .6, 1.2).translate(0, .034, 0)
      };
      const geo = (field, design) => {const k = field + ':' + design;if (!geos[k]) geos[k] = cell(make[field](), design);return geos[k];};
      const ink = hex => {
        if (!mats.has(hex)) mats.set(hex, new T.MeshStandardMaterial({map: tex, color: new T.Color(hex).multiplyScalar(.82), alphaTest: .45, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
        return mats.get(hex);
      };
      // Nails: four flat ellipsoids at the fingertips, on the back of the fingers (outward: +x on the right hand, -x on the left).
      const nails = s => {
        const parts = [];for (let k = 0; k < 4; k++) {const g = new T.SphereGeometry(.0085, 8, 6);g.scale(.42, 1.25, .95);g.translate(s * .029, -.27 - .036 + Math.abs(k - 1.5) * .004, -.018 + k * .012);parts.push(g);}
        const out = new T.BufferGeometry(), cat = name => {const a = parts.map(g => g.attributes[name].array), n = a.reduce((t, x) => t + x.length, 0), o = new Float32Array(n);let i = 0;for (const x of a) {o.set(x, i);i += x.length;}return o;};
        out.setAttribute('position', new T.BufferAttribute(cat('position'), 3));out.setAttribute('normal', new T.BufferAttribute(cat('normal'), 3));
        let base = 0;const idx = [];for (const g of parts) {for (const v of g.index.array) idx.push(v + base);base += g.attributes.position.count;}
        out.setIndex(idx);parts.forEach(g => g.dispose());out.userData.shared = true;return out;
      };
      S.tat = {tex, geo, ink, nails: {L: nails(-1), R: nails(1)}};
      return S.tat;
    }
    function sprite(width, height) {
      const c = document.createElement('canvas');c.width = 512;c.height = Math.round(512 * height / width);
      const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;
      const s = new T.Sprite(new T.SpriteMaterial({map: tex, depthTest: false, transparent: true}));s.scale.set(width, height, 1);s.renderOrder = 10;
      return {s, c, ctx: c.getContext('2d'), tex};
    }
    function roundRect(ctx, x, y, w, h, r) {ctx.beginPath();ctx.moveTo(x + r, y);ctx.arcTo(x + w, y, x + w, y + h, r);ctx.arcTo(x + w, y + h, x, y + h, r);ctx.arcTo(x, y + h, x, y, r);ctx.arcTo(x, y, x + w, y, r);ctx.closePath();}
    function avatar(slot, name, color) {
      const base = color ?? slotColor(slot), g = new T.Group();
      const jacket = M.cloth(base), skin = M.skin(0xd9a988), hair = M.hair(0x3b2a1e), pants = M.cloth(0x2b3140), shoes = M.plain(0x1c1c1c);
      // role: what wear() covers ('cloth', 'skin', 'hair'); 'acc' = hats and glasses (hidden under a suit).
      const m = (parent, geo, mat, x = 0, y = 0, z = 0, role = null) => {const o = new T.Mesh(geo, mat);o.position.set(x, y, z);o.castShadow = true;if (role) o.userData.role = role;parent.add(o);return o;};
      const hips = new T.Group();hips.position.y = .95;g.add(hips);
      const P = {};// the meshes a look changes
      P.hipsBox = m(hips, G.hipsBox, pants, 0, 0, 0, 'cloth');
      const torso = new T.Group();hips.add(torso);
      P.torso = m(torso, G.torso, jacket, 0, .28, 0, 'cloth');P.torso.scale.set(1, 1, .72);
      const neck = new T.Group();neck.position.y = .58;torso.add(neck);P.neck = m(neck, G.neck, skin, 0, .04, 0, 'skin');
      const head = new T.Group();head.position.y = .14;neck.add(head);
      P.head = m(head, G.head, skin, 0, .02, 0, 'skin');P.head.scale.set(.92, 1.08, 1);
      P.hair = m(head, S.hairGeo.short, hair, 0, 0, 0, 'hair');
      P.nose = m(head, G.nose, skin, 0, 0, -.11, 'skin');
      P.eyes = [-1, 1].map(s => {const e = m(head, G.eye, M.eye(), s * .04, .03, -.1);e.castShadow = false;return e;});
      P.beard = m(head, G.nose, hair, 0, 0, 0, 'hair');P.beard.visible = false;P.tache = m(head, G.nose, hair, 0, 0, 0, 'hair');P.tache.visible = false;P.tache.castShadow = false;
      P.hat = m(head, G.nose, jacket, 0, 0, 0, 'acc');P.hat.visible = false;P.glasses = m(head, G.nose, M.plain(0x111111), 0, 0, 0, 'acc');P.glasses.visible = false;P.glasses.castShadow = false;
      P.topExtra = m(torso, G.nose, jacket, 0, 0, 0, 'cloth');P.topExtra.visible = false;P.topDetail = m(torso, G.nose, jacket, 0, 0, 0, 'cloth');P.topDetail.visible = false;P.topDetail.castShadow = false;
      P.hipTop = m(hips, G.nose, jacket, 0, 0, 0, 'cloth');P.hipTop.visible = false;P.hipBottom = m(hips, G.nose, pants, 0, 0, 0, 'cloth');P.hipBottom.visible = false;
      P.upper = [];P.fore = [];P.hands = [];P.thigh = [];P.shin = [];P.shoe = [];P.sole = [];P.cuff = [];P.shortLeg = [];
      const arm = s => {
        const sh = new T.Group();sh.position.set(s * .22, .5, 0);torso.add(sh);P.upper.push(m(sh, G.upper, jacket, 0, -.14, 0, 'cloth'));
        const el = new T.Group();el.position.y = -.29;sh.add(el);P.fore.push(m(el, G.fore, jacket, 0, -.12, 0, 'cloth'));P.hands.push(m(el, G.hand, skin, 0, -.27, 0, 'skin'));
        return {sh, el};
      };
      const leg = s => {
        const hip = new T.Group();hip.position.set(s * .1, -.05, 0);hips.add(hip);P.thigh.push(m(hip, G.thigh, pants, 0, -.21, 0, 'cloth'));P.shortLeg.push(m(hip, S.shortLeg, pants, 0, 0, 0, 'cloth'));P.shortLeg[P.shortLeg.length - 1].visible = false;
        const kn = new T.Group();kn.position.y = -.43;hip.add(kn);P.shin.push(m(kn, G.shin, pants, 0, -.2, 0, 'cloth'));
        P.shoe.push(m(kn, G.shoe, shoes, 0, -.43, -.05));P.sole.push(m(kn, G.shoe, shoes, 0, 0, 0));P.sole[P.sole.length - 1].visible = false;
        P.cuff.push(m(kn, S.cuff, pants, 0, 0, 0, 'cloth'));P.cuff[P.cuff.length - 1].visible = false;
        return {hip, kn};
      };
      const Lf = {arm: arm(-1), leg: leg(-1)}, R = {arm: arm(1), leg: leg(1)};
      const bottle = new T.Group();R.arm.el.add(bottle);bottle.position.set(0, -.3, -.04);m(bottle, G.bottleBody, M.glass(), 0, -.02, 0);m(bottle, G.bottleNeck, M.glass(), 0, .09, 0);bottle.visible = false;
      const tag = sprite(1.3, .26);tag.s.position.y = 2.08;g.add(tag.s);
      const bubble = sprite(2.4, .7);bubble.s.position.y = 2.55;bubble.s.visible = false;g.add(bubble.s);
      let phase = 0, bubbleT = 0, nameNow = '';
      function setName(n) {
        if (n === nameNow) return;nameNow = n;const c = tag.ctx, W = tag.c.width, H = tag.c.height;c.clearRect(0, 0, W, H);
        if (!n) {tag.tex.needsUpdate = true;return;}
        c.font = 'bold 54px Segoe UI, Arial, sans-serif';const w = Math.min(W - 10, c.measureText(n).width + 50);
        c.fillStyle = 'rgba(10,14,20,.62)';roundRect(c, (W - w) / 2, 8, w, H - 16, 26);c.fill();c.fillStyle = slotCss(slot);c.fillRect((W - w) / 2 + 16, H / 2 - 8, 16, 16);
        c.fillStyle = '#fff';c.textAlign = 'center';c.textBaseline = 'middle';c.fillText(n, W / 2 + 12, H / 2 + 2);tag.tex.needsUpdate = true;
      }
      function say(text) {
        const c = bubble.ctx, W = bubble.c.width, H = bubble.c.height;c.clearRect(0, 0, W, H);c.font = '600 40px Segoe UI, Arial, sans-serif';
        const words = String(text).split(/\s+/), lines = [];let line = '';
        for (const w of words) {const t = line ? line + ' ' + w : w;if (c.measureText(t).width > W - 60 && line) {lines.push(line);line = w;} else line = t;}if (line) lines.push(line);
        const shown = lines.slice(0, 3), h = 26 + shown.length * 46;c.fillStyle = 'rgba(255,255,255,.93)';roundRect(c, 10, H - h - 18, W - 20, h, 24);c.fill();
        c.beginPath();c.moveTo(W / 2 - 16, H - 19);c.lineTo(W / 2, H - 2);c.lineTo(W / 2 + 16, H - 19);c.fill();
        c.fillStyle = '#16191d';c.textAlign = 'center';c.textBaseline = 'middle';shown.forEach((l, i) => c.fillText(l, W / 2, H - h - 18 + 36 + i * 46));
        bubble.tex.needsUpdate = true;bubble.s.visible = true;bubbleT = 7;
      }
      const set = (o, x = 0, y = 0, z = 0) => o.rotation.set(x, y, z);
      // stance: stand | crouch | prone | sit | drive | ride | pillion | cycle | scoot | board | drone | climb | hang | belay ; seat poses put the hip at the group origin.
      // kick: on the pennyboard, where the push is (0..1, 0 = riding). snip: the barber's scissors going (the right hand works by the head).
      function pose({stance = 'stand', speed = 0, dt = 0, beer = false, marker = false, jump = false, kick = 0, snip = 0}) {
        phase += speed * dt * (stance === 'cycle' ? 1.5 : 3.2);const sw = Math.sin(phase), amp = Math.min(1, speed / 3.6);
        hips.position.set(0, .95, 0);set(hips);set(torso);set(neck);set(head);
        for (const [s, side] of [[1, Lf], [-1, R]]) {set(side.leg.hip);set(side.leg.kn);set(side.arm.sh, 0, 0, s * .08);set(side.arm.el);}
        const seated = stance === 'sit' || stance === 'drive' || stance === 'ride' || stance === 'pillion' || stance === 'cycle';
        if (seated) {
          hips.position.set(0, 0, 0);
          for (const side of [Lf, R]) {set(side.leg.hip, stance === 'ride' || stance === 'pillion' ? 1.15 : 1.45);set(side.leg.kn, stance === 'ride' || stance === 'pillion' ? -1.75 : -1.45);}
          if (stance === 'ride' || stance === 'pillion') {Lf.leg.hip.rotation.z = -.22;R.leg.hip.rotation.z = .22;torso.rotation.x = stance === 'ride' ? -.42 : -.15;}
          if (stance === 'drive' || stance === 'ride') for (const side of [Lf, R]) {side.arm.sh.rotation.x = stance === 'ride' ? 1.1 : .95;side.arm.el.rotation.x = .45;}
          // A city bike (issue #57): sitting upright, hands forward on the bars, the legs going round with the pedals.
          else if (stance === 'cycle') {torso.rotation.x = -.18;for (const [s, side] of [[1, Lf], [-1, R]]) {const c = Math.sin(phase + (s > 0 ? 0 : Math.PI));set(side.leg.hip, 1.05 + c * .38);set(side.leg.kn, -1.25 + Math.cos(phase + (s > 0 ? 0 : Math.PI)) * .45);side.arm.sh.rotation.x = .95;side.arm.el.rotation.x = .3;}}
          else for (const side of [Lf, R]) {side.arm.sh.rotation.x = .35;side.arm.el.rotation.x = .9;}
        } else if (stance === 'scoot') {
          // Standing on an e-scooter (issue #57): one foot ahead of the other, knees soft, both hands forward on the bar.
          torso.rotation.x = -.08;set(Lf.leg.hip, -.18);set(R.leg.hip, .2);set(Lf.leg.kn, -.12);set(R.leg.kn, -.2);hips.position.y = .93;
          for (const side of [Lf, R]) {side.arm.sh.rotation.x = .85;side.arm.el.rotation.x = .25;}
        } else if (stance === 'board') {
          // On the pennyboard (issue #195): side-on, left foot by the nose (the body faces right of the way you ride), knees soft,
          // the head turned to look ahead, the arms out a little. A push turns the body forward and the right leg pushes off.
          const k = kick > 0 && kick < 1 ? Math.sin(Math.PI * Math.min(1, kick / .85)) : 0, sweep = kick < .43 ? .45 : .45 - (kick - .43) / .57 * 1.3;
          hips.rotation.y = -Math.PI / 2 * (1 - k * .8);neck.rotation.y = Math.PI / 2 * .85 * (1 - k * .8);hips.position.y = .9 - k * .14;torso.rotation.x = -.08 - k * .2;
          Lf.leg.hip.rotation.set(.3 + k * .55, 0, -.07 * (1 - k));Lf.leg.kn.rotation.x = -.5 - k * .75;
          R.leg.hip.rotation.set(.18 * (1 - k) + sweep * k, 0, .07 * (1 - k));R.leg.kn.rotation.x = -.4 * (1 - k) - .1;
          for (const [s, side] of [[1, Lf], [-1, R]]) {set(side.arm.sh, .25 + k * .3, 0, s * .5 * (1 - k * .5));set(side.arm.el, .35);}
        } else if (stance === 'crouch') {
          hips.position.y = .62;torso.rotation.x = -.35;
          for (const side of [Lf, R]) {set(side.leg.hip, 1.25 + sw * .25 * amp);set(side.leg.kn, -1.95);side.arm.sh.rotation.x = .5;side.arm.el.rotation.x = .6;}
        } else if (stance === 'climb') {
          // On a wall (Klatreverket): arms up to the holds, knees out onto the footholds, swapping sides as the climber moves.
          const k = Math.sin(phase * .5);neck.rotation.x = .4;torso.rotation.x = -.08;
          Lf.arm.sh.rotation.set(2.7 + k * .3, 0, -.25);R.arm.sh.rotation.set(2.7 - k * .3, 0, .25);Lf.arm.el.rotation.x = R.arm.el.rotation.x = .45;
          Lf.leg.hip.rotation.set(.75 + k * .35, 0, -.35);R.leg.hip.rotation.set(.75 - k * .35, 0, .35);Lf.leg.kn.rotation.x = R.leg.kn.rotation.x = -1.15;
        } else if (stance === 'hang') {
          // Sitting in the harness on the rope: feet on the wall, hands on the rope above the knot.
          torso.rotation.x = .25;neck.rotation.x = .3;
          for (const side of [Lf, R]) {side.leg.hip.rotation.x = 1.25;side.leg.kn.rotation.x = -.85;side.arm.el.rotation.x = .5;}Lf.arm.sh.rotation.x = 2.55;R.arm.sh.rotation.x = 2.35;
        } else if (stance === 'belay') {
          // Belaying: guide hand up on the climber's rope, brake hand low, looking up at the climber.
          neck.rotation.x = .7;torso.rotation.x = .08;Lf.arm.sh.rotation.x = 1.7;Lf.arm.el.rotation.x = .9;R.arm.sh.rotation.x = .25;R.arm.el.rotation.x = 1.25;
        } else if (stance === 'prone') {
          hips.position.y = .17;hips.rotation.x = -Math.PI / 2 + .05;neck.rotation.x = .9;
          Lf.leg.hip.rotation.x = sw * .25 * amp;R.leg.hip.rotation.x = -sw * .25 * amp;
          for (const side of [Lf, R]) {side.arm.sh.rotation.x = 2.6;side.arm.el.rotation.x = .9;}
        } else {
          Lf.leg.hip.rotation.x = sw * .55 * amp;R.leg.hip.rotation.x = -sw * .55 * amp;
          Lf.leg.kn.rotation.x = -Math.max(0, -sw) * .9 * amp;R.leg.kn.rotation.x = -Math.max(0, sw) * .9 * amp;
          Lf.arm.sh.rotation.x = -sw * .45 * amp;R.arm.sh.rotation.x = sw * .45 * amp;Lf.arm.el.rotation.x = R.arm.el.rotation.x = .25 + .3 * amp;
          hips.position.y = .95 + Math.abs(Math.cos(phase)) * .03 * amp;torso.rotation.x = -.06 * amp;
          if (stance === 'drone') for (const side of [Lf, R]) {side.arm.sh.rotation.x = .8;side.arm.el.rotation.x = .9;}
          // In the air (issue #144): knees drawn up, arms up and forward.
          if (jump && stance === 'stand') {set(Lf.leg.hip, .75);set(R.leg.hip, .45);set(Lf.leg.kn, -1.2);set(R.leg.kn, -.8);for (const [s, side] of [[1, Lf], [-1, R]]) {set(side.arm.sh, 1.5, 0, s * .25);set(side.arm.el, .35);}torso.rotation.x = -.12;hips.position.y = .95;}
          // The barber at work (issue #197): scissors by your head, the comb in the other hand.
          if (snip) {const w = Math.sin(snip * 14) * .12;set(R.arm.sh, 1.75 + w, 0, -.35);set(R.arm.el, 1.2 + w);set(Lf.arm.sh, 1.4, 0, .45);set(Lf.arm.el, 1.3);torso.rotation.x = -.12;}
        }
        // Paintball: the marker shouldered, right hand on the grip, left on the front.
        if (marker && !seated && stance !== 'prone') {set(R.arm.sh, 1.2, 0, -.2);set(R.arm.el, .55);set(Lf.arm.sh, 1.35, 0, .55);set(Lf.arm.el, .35);}
        bottle.visible = beer;if (beer && !seated) {R.arm.sh.rotation.x = .55;R.arm.el.rotation.x = 1.5;}
        if (beer && seated) {R.arm.sh.rotation.x = .5;R.arm.el.rotation.x = 1.6;}
        tag.s.position.y = seated ? 1.2 : stance === 'prone' ? .7 : stance === 'crouch' ? 1.75 : 2.08;bubble.s.position.y = tag.s.position.y + .45;
      }
      // showTag false hides the name tag (paintball: opponents' names are hidden, issue #25).
      function update(dt, camera, showTag = true) {
        if (bubbleT > 0 && (bubbleT -= dt) <= 0) bubble.s.visible = false;
        const d = camera.position.distanceTo(g.getWorldPosition(tmp));tag.s.visible = showTag && !!nameNow && d < 90;const k = Math.max(1, d / 14);tag.s.scale.set(1.3 * k, .26 * k, 1);bubble.s.scale.set(2.4 * Math.max(1, d / 18), .7 * Math.max(1, d / 18), 1);
      }
      // ---- The look (issue #197) ----
      let lookKey = '', worn = null, eyes = null, wornClothes = false, skinNow = skin, faceTex = null, faceMat = null;
      const cover = [];g.traverse(o => {if (o.isMesh && o.userData.role) cover.push(o);});
      // Tattoos and nails (issue #260): meshes made the first time the look has them, then shown or hidden ('acc': not under a suit).
      const extra = {};
      const extraMesh = (key, parent) => {if (!extra[key]) {const o = new T.Mesh(G.nose, M.plain(0x111111));o.userData.role = 'acc';o.castShadow = false;o.visible = false;parent.add(o);cover.push(o);extra[key] = o;}return extra[key];};
      function tattoosAndNails(A, top) {
        if (!L.TATTOOS) return;
        const parents = {tatArmL: Lf.arm.el, tatArmR: R.arm.el, tatHand: R.arm.el, tatNeck: neck};
        for (const field of ['tatArmL', 'tatArmR', 'tatHand', 'tatNeck']) {
          const t = L.tattoo(A[L.F[field]]), show = !!t && (field === 'tatHand' || field === 'tatNeck' || !!top.short);
          if (!t && !extra[field]) continue;
          const o = extraMesh(field, parents[field]);
          if (show) {const K = tatKit();setMesh(o, K.geo(field, t.design), K.ink(L.CLOTH[t.ink][1]));} else {o.visible = false;o.userData.on = false;}
        }
        const nc = A[L.F.nails];
        for (const s of ['L', 'R']) {
          const key = 'nails' + s;if (!nc && !extra[key]) continue;
          const o = extraMesh(key, s === 'L' ? Lf.arm.el : R.arm.el);
          if (nc) setMesh(o, tatKit().nails[s], M.plain(L.CLOTH[nc][1], .25));else {o.visible = false;o.userData.on = false;}
        }
      }
      // A changeable part: its shared geometry (null = not there) and its own material; hats and glasses remember whether the
      // look shows them (a suit hides them for a while).
      const setMesh = (o, geo, mat) => {if (geo) o.geometry = geo;o.visible = !!geo;o.userData.on = !!geo;o.userData.own = mat;};
      function look(arr) {
        const A = L ? L.decode(arr || null) : null, k = A ? A.join(',') : '';if (k === lookKey) return;lookKey = k;
        if (!A) {skinNow = skin;for (const o of [P.neck, P.head, P.nose, ...P.hands]) o.userData.own = skin;for (const k in extra) {extra[k].visible = false;extra[k].userData.on = false;}faceOn();paint();return;}
        const F = L.F, hex = i => i ? L.CLOTH[i][1] : base, hairHex = L.HAIR_COLOURS[A[F.hairCol]][1], faceHex = A[F.faceCol] ? L.HAIR_COLOURS[A[F.faceCol] - 1][1] : hairHex;
        const top = L.TOPS[A[F.top]], bottom = L.BOTTOMS[A[F.bottom]], shoe = L.SHOES[A[F.shoes]], hat = L.HATS[A[F.hat]], gl = L.GLASSES[A[F.glasses]], hairId = L.HAIR[A[F.hair]].id;
        const skinM = M.skin(L.SKINS[A[F.skin]][1]), topM = M.cloth(hex(A[F.topCol]), top.print), botM = M.cloth(hex(A[F.bottomCol]), bottom.print), hairM = M.hair(hairHex), faceM = M.hair(faceHex);
        for (const o of [P.neck, P.head, P.nose, ...P.hands]) o.userData.own = skinM;skinNow = skinM;faceOn();
        P.torso.userData.own = topM;P.upper.forEach(o => {o.userData.own = topM;});P.fore.forEach(o => {o.userData.own = top.short ? skinM : topM;});
        const puff = top.shape === 'puffer' ? 1.13 : top.shape === 'coat' || top.shape === 'jacket' ? 1.04 : 1;P.torso.scale.set(puff, 1 + (puff - 1) * .3, .72 * puff);P.upper.forEach(o => o.scale.setScalar(puff > 1 ? 1 + (puff - 1) * 1.1 : 1));
        setMesh(P.topExtra, S.topExtraGeo[top.shape], topM);setMesh(P.topDetail, S.topDetailGeo[top.shape], top.shape === 'hoodie' ? M.cloth(new T.Color(hex(A[F.topCol])).multiplyScalar(.75).getHex()) : top.shape === 'shirt' || top.shape === 'coat' ? M.plain(0xf1efe8, .5) : top.shape === 'bunad' ? M.plain(0xd8d8d8, .25, .9) : M.plain(0x9aa0a6, .35, .8));
        setMesh(P.hipTop, S.hipGeo[top.shape] || null, topM);P.hipTop.scale.set(1, 1, .75);P.hipBottom.scale.set(1, 1, .8);
        // Shorts and a skirt: bare legs (the shorts are a short tube over the bare thigh).
        const bare = bottom.shorts || bottom.skirt;P.hipsBox.userData.own = botM;
        P.thigh.forEach(o => {o.userData.own = bare ? skinM : botM;o.scale.set(bottom.baggy ? 1.1 : 1, 1, bottom.baggy ? 1.1 : 1);});
        P.shin.forEach(o => {o.userData.own = bare ? skinM : botM;o.scale.set(bottom.baggy ? 1.08 : 1, 1, bottom.baggy ? 1.08 : 1);});
        P.cuff.forEach(o => setMesh(o, bottom.baggy ? S.cuff : null, botM));P.shortLeg.forEach(o => setMesh(o, bottom.shorts ? S.shortLeg : null, botM));
        setMesh(P.hipBottom, bottom.skirt ? S.hipGeo.skirt : null, botM);
        const shoeHex = L.CLOTH[A[F.shoeCol]][1], sg = S.shoeGeo[shoe.id];
        P.shoe.forEach(o => {setMesh(o, sg[0], shoe.id === 'dress' ? M.plain(shoeHex, .28, .1) : M.plain(shoeHex, .6));o.position.set(0, 0, 0);});
        P.sole.forEach(o => setMesh(o, sg[1], shoe.id === 'sneakers' ? M.plain(0xf2f0ea, .7) : M.plain(0x15120f, .8)));
        setMesh(P.hair, hat.id === 'none' ? S.hairGeo[hairId] : S.hatHairGeo[hairId], hairM);
        const beardId = L.BEARDS[A[F.beard]].id;setMesh(P.beard, S.beardGeo[beardId], beardId === 'stubble' ? M.stubble(L.SKINS[A[F.skin]][1], faceHex) : faceM);
        setMesh(P.tache, S.tacheGeo[L.MOUSTACHES[A[F.tache]].id], faceM);
        setMesh(P.hat, S.hatGeo[hat.id], hat.id === 'tophat' ? M.plain(L.CLOTH[A[F.hatCol]][1], .45) : M.cloth(L.CLOTH[A[F.hatCol]][1]));
        setMesh(P.glasses, S.glassesGeo[gl.id], gl.id === 'sun' ? M.plain(0x0c0d0f, .15, .3) : M.plain(L.CLOTH[A[F.glassCol]][1], .35, .5));
        tattoosAndNails(A, top);
        paint();
      }
      // The materials (and what shows) from the look and the suit: a suit covers every cloth, skin and hair mesh and hides hats and glasses.
      function paint() {
        for (const o of cover) {
          if (o.userData.own === undefined) o.userData.own = o.material;
          if (o.userData.role === 'acc') {o.material = o.userData.own;o.visible = !!o.userData.on && !worn;continue;}
          o.material = worn && (!wornClothes || o.userData.role === 'cloth') ? worn : o.userData.own;
        }
        const masked = !!worn && !wornClothes;
        if (eyes) eyes.visible = masked;
        // A face picture has its own eyes and nose; under a balaclava the drawn ones show again.
        for (const e of P.eyes) e.visible = !faceMat || masked;
      }
      // The face picture (issue #246): the head's own material becomes the face material, in the skin's colour.
      function faceOn() {
        if (faceMat) faceMat.color.copy(skinNow.color);
        P.head.userData.own = faceMat || skinNow;P.nose.userData.own = skinNow;P.nose.visible = !faceMat;
      }
      function face(tex) {
        tex = tex || null;if (tex === faceTex) return;faceTex = tex;
        if (!tex && faceMat) {faceMat.dispose();faceMat = null;}
        if (tex) {if (!faceMat) faceMat = S.faceMaterial();faceMat.userData.faceMap.value = tex;}
        faceOn();paint();
      }
      // A whole-body suit (issue #182): every mesh in the clothes, the skin or the hair takes the suit's material.
      function wear(mat, {clothes = false} = {}) {
        mat = mat || null;if (mat === worn && clothes === wornClothes) return;worn = mat;wornClothes = !!clothes;
        // The balaclava's eye opening: a flat band of skin round the eyes, just in front of the face.
        if (worn && !eyes) {eyes = m(head, G.eyeBand, skinNow, 0, .03, -.097);eyes.scale.set(1, .34, .3);eyes.castShadow = false;}
        if (eyes) eyes.material = skinNow;
        paint();
      }
      setName(name);pose({});look(null);
      return {group: g, joints: {head, L: Lf.arm, R: R.arm, hips, torso, neck, legs: {L: Lf.leg, R: R.leg}}, parts: P, setName, say, pose, update, wear, look, face, get lookKey() {return lookKey;}, get faceTex() {return faceTex;},
        dispose() {g.traverse(o => {if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();});tag.tex.dispose();bubble.tex.dispose();if (faceMat) {faceMat.dispose();faceMat = null;}}};
    }
    const tmp = new T.Vector3();
    function drone() {
      const g = new T.Group(), carbon = new T.MeshStandardMaterial({color: 0x1b1d20, roughness: .5}), propM = new T.MeshBasicMaterial({color: 0x2e3135, transparent: true, opacity: .35, side: T.DoubleSide, depthWrite: false});
      const body = new T.Mesh(new T.BoxGeometry(.09, .04, .14), carbon);g.add(body);
      for (const [x, z] of [[-.1, -.1], [.1, -.1], [-.1, .1], [.1, .1]]) {
        const a = new T.Mesh(new T.BoxGeometry(.018, .012, .15), carbon);a.position.set(x / 2, 0, z / 2);a.rotation.y = Math.atan2(x, z);g.add(a);
        const p = new T.Mesh(new T.CircleGeometry(.065, 16), propM);p.rotation.x = -Math.PI / 2;p.position.set(x, .025, z);g.add(p);
      }
      for (const [c, z] of [[0xff2020, .07], [0x20ff40, -.07]]) {const l = new T.Mesh(new T.SphereGeometry(.008, 6, 4), new T.MeshBasicMaterial({color: c}));l.position.set(0, -.02, z);g.add(l);}
      return g;
    }
    return {avatar, drone, SLOT_COLORS, SLOT_CSS, shared: S};
  }
  return {create, SLOT_CSS, SLOT_COLORS, slotCss, slotColor};
});

/* The 17 May children's parade (issue #258, idea 31): school bands and schools walking up Karl Johans gate from Jernbanetorget
 * to Slottsplassen in front of the palace, flags along the street, people watching and waving flags, ice cream, sausages and
 * flags for sale. With Real conditions it runs on 17 May (09–19 Oslo time); with My choice the season "17 May (national day)"
 * turns it on any day (game-seasons.js).
 *   - Everyone in a lobby sees the same parade: where each group is comes from the lobby clock (StreetLife.paradeAt), so
 *     nothing is sent. The brass band plays the game's own march (street-synth.js, on the audio clock, in step with the lobby).
 *   - Buy a flag at the flag stand and you carry it: others see it (`st.sl.f`); walk a minute with a school and you get a badge.
 * Light: all walkers, watchers, poles and flags are InstancedMeshes (one draw call each kind); everything is built only within
 * BUILD m of the route and freed beyond FREE m; walkers are only moved when their group is within 260 m.
 * GameParade.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, on, test}
 *   ctx: {T, world, audio, notice, markBadge, pay, kr, eat, now() (lobby clock ms), cond() (the Conditions), player, data, camera, ownAvatar()}
 */
(function (root, factory) {
  root.GameParade = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const BUILD = 380, FREE = 520, MOVE = 260, HEAR = 150;
  const STANDS = {is: {name: 'Ice cream', sign: 'IS', price: 35, what: 'A soft ice cream with sprinkles. Hipp hipp hurra!', sober: 5, color: '#e91e63'},
    polse: {name: 'Hot dog', sign: 'PØLSER', price: 45, what: 'A hot dog in a lompe with ketchup and mustard – the 17 May classic.', sober: 20, color: '#c62828'},
    flagg: {name: 'Flag', sign: 'FLAGG', price: 20, what: 'A Norwegian flag on a stick. Wave it! (Others see it.)', sober: 0, color: '#1e3a8a'}};
  function flagCanvas(w = 66, h = 48) {
    const c = document.createElement('canvas');c.width = w;c.height = h;const g = c.getContext('2d'), u = w / 22, v = h / 16;
    g.fillStyle = '#ba0c2f';g.fillRect(0, 0, w, h);g.fillStyle = '#fff';g.fillRect(6 * u, 0, 4 * u, h);g.fillRect(0, 6 * v, w, 4 * v);
    g.fillStyle = '#00205b';g.fillRect(7 * u, 0, 2 * u, h);g.fillRect(0, 7 * v, w, 2 * v);return c;
  }
  // Flags wave: the cloth's far edge moves most (onBeforeCompile; the time is a shared uniform).
  function waving(T, mat, time, amp = .06) {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uFlagT = time;
      sh.vertexShader = 'uniform float uFlagT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float fph = 0.0;
        #ifdef USE_INSTANCING
          fph = instanceMatrix[3].x * .37 + instanceMatrix[3].z * .23;
        #endif
        transformed.z += sin(position.x * 9.0 - uFlagT * 7.0 + fph) * ${amp.toFixed(3)} * clamp(position.x * 2.5, 0.0, 1.0);`);
    };
    mat.customProgramCacheKey = () => 'flagwave' + amp;
    return mat;
  }
  function create(ctx) {
    const SL = root.StreetLife, data = ctx.data;if (!SL || !data || !data.route) return null;
    const {T, world} = ctx, geo = world.geoNear, route = SL.Route(data.route, data.hw);
    const ground = (x, s) => Math.max(world.yNatural(x, s), world.yLocal(x, s));
    let box = [Infinity, Infinity, -Infinity, -Infinity];for (let i = 0; i < data.route.length; i += 2) {box = [Math.min(box[0], data.route[i]), Math.min(box[1], data.route[i + 1]), Math.max(box[2], data.route[i]), Math.max(box[3], data.route[i + 1])];}
    const boxDist = (x, s) => Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - s, 0, s - box[3]));
    const time = {value: 0};
    let on = false, B = null, checkT = 0, carry = false, withT = 0, cheerT = 4;
    const flagsAt = [];for (let i = 0; i < data.flags.length; i += 2) flagsAt.push([data.flags[i], data.flags[i + 1]]);
    const crowdAt = [];for (let i = 0; i < data.crowd.length; i += 2) crowdAt.push([data.crowd[i], data.crowd[i + 1]]);
    const stands = data.stands.map(([kind, x, s, yaw]) => ({kind, x, s, yaw}));
    // ---------- Building ----------
    const rnd = (() => {let a = 1705;return () => {a = (a * 1664525 + 1013904223) >>> 0;return a / 4294967296;};})();
    function build() {
      const g = new T.Group();g.name = '17 May parade (Karl Johans gate)';geo.add(g);
      const flagTex = new T.CanvasTexture(flagCanvas());flagTex.colorSpace = T.SRGBColorSpace;
      const flagMat = waving(T, new T.MeshStandardMaterial({map: flagTex, side: T.DoubleSide, roughness: .8}), time);flagMat.userData.noSnow = true;
      const m4 = new T.Matrix4(), q = new T.Quaternion(), v3 = new T.Vector3(), sc = new T.Vector3(), up = new T.Vector3(0, 1, 0);
      const put = (mesh, i, x, y, s, yaw = 0, k = 1, ky = k) => {q.setFromAxisAngle(up, yaw);m4.compose(v3.set(x, y, s), q, sc.set(k, ky, k));mesh.setMatrixAt(i, m4);};
      // --- the flag poles along the street (white poles, big flags) ---
      const poleGeo = new T.CylinderGeometry(.04, .05, 6, 6);poleGeo.translate(0, 3, 0);
      const bigFlag = new T.PlaneGeometry(1.6, 1.16, 8, 1);bigFlag.translate(.8, 5.3, 0);
      const poles = new T.InstancedMesh(poleGeo, new T.MeshStandardMaterial({color: 0xf2f2f0, roughness: .5}), flagsAt.length), flags = new T.InstancedMesh(bigFlag, flagMat, flagsAt.length);
      flagsAt.forEach(([d, off], i) => {const P = route.at(d), x = P.x + P.nx * off, s = P.s + P.ns * off, y = ground(x, s), yaw = Math.atan2(P.ux, P.us) + (off > 0 ? 0 : Math.PI) + .3;put(poles, i, x, y, s);put(flags, i, x, y, s, yaw + Math.PI / 2);});
      g.add(poles, flags);
      // --- people watching: a body, a head, half of them a small flag ---
      const bodyGeo = new T.CylinderGeometry(.17, .21, 1.38, 7);bodyGeo.translate(0, .69, 0);const headGeo = new T.SphereGeometry(.12, 7, 5);headGeo.translate(0, 1.5, 0);
      const handFlag = new T.PlaneGeometry(.36, .26, 4, 1);handFlag.translate(.18, 2.0, 0);const stickGeo = new T.CylinderGeometry(.008, .008, .7, 4);stickGeo.translate(0, 1.75, 0);
      const N = crowdAt.length, bodies = new T.InstancedMesh(bodyGeo, new T.MeshStandardMaterial({roughness: .8}), N), heads = new T.InstancedMesh(headGeo, new T.MeshStandardMaterial({roughness: .7}), N);
      const nF = Math.ceil(N / 2), cflags = new T.InstancedMesh(handFlag, flagMat, nF), sticks = new T.InstancedMesh(stickGeo, new T.MeshStandardMaterial({color: 0x8a6a3a}), nF);
      const SHIRT = [0xba0c2f, 0x00205b, 0xf2f2f0, 0x2e5d4b, 0x3b3b44, 0x8e2430, 0x4a5a8c, 0xd9a441, 0x6d4c41, 0x1e5aa8], SKIN = [0xf1c7a5, 0xe0ac86, 0xc68a62, 0x8d5a3b, 0xf6d5bd];
      const col = new T.Color();let fi = 0;
      crowdAt.forEach(([d, off], i) => {
        const P = route.at(d), x = P.x + P.nx * off + (rnd() - .5) * .5, s = P.s + P.ns * off + (rnd() - .5) * .5, y = ground(x, s), k = rnd() < .25 ? .72 : .95 + rnd() * .12, yaw = Math.atan2(-(P.x - x), -(P.s - s));
        put(bodies, i, x, y, s, yaw, k);put(heads, i, x, y, s, yaw, k);bodies.setColorAt(i, col.setHex(SHIRT[Math.floor(rnd() * SHIRT.length)]));heads.setColorAt(i, col.setHex(SKIN[Math.floor(rnd() * SKIN.length)]));
        if (i % 2 === 0 && fi < nF) {put(cflags, fi, x + .15, y, s, yaw + 1.2, k);put(sticks, fi, x + .15, y, s, 0, k);fi++;}
      });
      g.add(bodies, heads, cflags, sticks);
      // --- the stands ---
      const standG = new T.Group();g.add(standG);
      for (const S of stands) {const m = standMesh(S, flagTex);S.grp = m;standG.add(m);}
      // the kiosks: one mesh per material for all five (the waving flags stay apart)
      if (ctx.lib && ctx.lib.mergeStatic) ctx.lib.mergeStatic(standG, o => !!o.userData.keep, {share: true});
      // --- the parade's walkers (filled each frame for the groups near you) ---
      const MAXW = 400, legGeo = new T.CylinderGeometry(.06, .05, .72, 5);legGeo.translate(0, -.36, 0);
      const W = {
        body: new T.InstancedMesh(bodyGeo, new T.MeshStandardMaterial({roughness: .75}), MAXW), head: new T.InstancedMesh(headGeo, new T.MeshStandardMaterial({roughness: .7}), MAXW),
        leg: new T.InstancedMesh(legGeo, new T.MeshStandardMaterial({color: 0xffffff, roughness: .8}), MAXW * 2), cap: new T.InstancedMesh(new T.CylinderGeometry(.13, .13, .12, 8), new T.MeshStandardMaterial({color: 0x1a1a1a, roughness: .6}), 160),
        horn: new T.InstancedMesh(new T.CylinderGeometry(.05, .14, .42, 8), new T.MeshStandardMaterial({color: 0xd9b04a, metalness: .85, roughness: .25}), 160),
        drum: new T.InstancedMesh(new T.CylinderGeometry(.2, .2, .22, 12), new T.MeshStandardMaterial({color: 0xf2f2f0, roughness: .5}), 80),
        flag: new T.InstancedMesh(handFlag, flagMat, MAXW), stick: new T.InstancedMesh(stickGeo, sticks.material, MAXW)
      };
      for (const m of Object.values(W)) {m.count = 0;m.frustumCulled = false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);g.add(m);}
      W.body.setColorAt(0, col.setHex(0xffffff));W.head.setColorAt(0, col.setHex(0xf1c7a5));W.leg.setColorAt(0, col.setHex(0x333333));
      // the school banners: one canvas with every school's name, a plane per visible group
      const names = SL.GROUPS.filter(G => G.kind === 'school').map(G => G.name), bc = document.createElement('canvas');bc.width = 512;bc.height = 64 * names.length;const bg = bc.getContext('2d');
      names.forEach((n, i) => {bg.fillStyle = i % 2 ? '#0d3b66' : '#7a1020';bg.fillRect(0, i * 64, 512, 64);bg.strokeStyle = '#e8c66a';bg.lineWidth = 4;bg.strokeRect(4, i * 64 + 4, 504, 56);bg.fillStyle = '#fff';bg.font = 'bold 36px Georgia, serif';bg.textAlign = 'center';bg.textBaseline = 'middle';bg.fillText(n.toUpperCase(), 256, i * 64 + 34);});
      const bannerTex = new T.CanvasTexture(bc);bannerTex.colorSpace = T.SRGBColorSpace;
      const banners = [];
      for (let k = 0; k < 4; k++) {const geoB = new T.PlaneGeometry(3.3, .55);const m = new T.Mesh(geoB, new T.MeshStandardMaterial({map: bannerTex, side: T.DoubleSide, roughness: .8}));m.visible = false;g.add(m);banners.push(m);}
      B = {g, flagTex, bannerTex, W, banners, names, cheer: 0};
      return B;
    }
    function standMesh(S, flagTex) {
      const K = STANDS[S.kind], grp = new T.Group();grp.position.set(S.x, ground(S.x, S.s), S.s);grp.rotation.y = S.yaw;
      const c = document.createElement('canvas');c.width = 256;c.height = 80;const x = c.getContext('2d');x.fillStyle = '#fff';x.fillRect(0, 0, 256, 80);x.fillStyle = K.color;x.font = '900 52px Arial Black, Arial';x.textAlign = 'center';x.fillText(K.sign, 128, 60);
      const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;const signM = new T.MeshStandardMaterial({map: tex, roughness: .6});
      const body = new T.MeshStandardMaterial({color: S.kind === 'is' ? 0xf8bbd0 : S.kind === 'flagg' ? 0xf2f2f0 : 0xc62828, roughness: .6}), roof = new T.MeshStandardMaterial({color: 0xba0c2f, roughness: .7});
      const add = (geo, m, px, py, pz) => {const o = new T.Mesh(geo, m);o.position.set(px, py, pz);o.castShadow = true;grp.add(o);return o;};
      add(new T.BoxGeometry(1.9, 1.0, 1.1), body, 0, .5, 0);add(new T.BoxGeometry(2.0, .05, 1.25), new T.MeshStandardMaterial({color: 0xdddddd}), 0, 1.03, .05);
      for (const px of [-.9, .9]) add(new T.CylinderGeometry(.03, .03, 1.2, 6), roof, px, 1.6, .5);
      add(new T.BoxGeometry(2.2, .08, 1.5), roof, 0, 2.22, .1);add(new T.PlaneGeometry(1.4, .44), signM, 0, 2.55, .55);
      const back = add(new T.PlaneGeometry(1.4, .44), signM, 0, 2.55, -.35);back.rotation.y = Math.PI;
      if (S.kind === 'flagg') {const fm = waving(T, new T.MeshStandardMaterial({map: flagTex, side: T.DoubleSide}), time, .04);for (const px of [-.6, 0, .6]) {const f = new T.Mesh(new T.PlaneGeometry(.4, .29, 4, 1).translate(.2, 0, 0), fm);f.position.set(px, 1.35, .55);f.userData.keep = true;grp.add(f);}}
      // a seller behind the counter
      S.front = [S.x + Math.sin(S.yaw) * 1.4, S.s + Math.cos(S.yaw) * 1.4];S.y = grp.position.y;
      return grp;
    }
    // A seller behind the counter of the stands near you only (a figure is many draw calls).
    function sellers(cl) {
      for (const S of stands) {
        if (!S.grp) continue;const d = Math.hypot(S.x - cl.x, S.s - cl.s);
        if (d < 35 && !S.seller && ctx.avatars) {const av = ctx.avatars.avatar(S.x | 0, '', 0xf2f2f0);av.group.position.set(0, 0, -.95);av.group.rotation.y = Math.PI;S.grp.add(av.group);av.pose({stance: 'stand', speed: 0, dt: 0});av.update(0, ctx.camera, false);S.seller = av;}
        else if (d > 50 && S.seller) {S.seller.group.removeFromParent();S.seller.dispose();S.seller = null;}
      }
    }
    function drop() {
      for (const S of stands) {if (S.seller) {S.seller.group.removeFromParent();S.seller.dispose();S.seller = null;}S.grp = null;}
      if (!B) return;B.g.removeFromParent();
      B.g.traverse(o => {if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();if (o.material) for (const m of [].concat(o.material)) {if (m.map && m.map !== B.flagTex && m.map !== B.bannerTex) m.map.dispose();m.dispose();}});
      B.flagTex.dispose();B.bannerTex.dispose();B = null;stopBand();
    }
    // ---------- The walkers, each frame ----------
    const LAYOUT = {band: SL.groupLayout('band'), school: SL.groupLayout('school')};
    const UNIFORM = [0x7a1020, 0x0d3b66, 0x1b5e20, 0x4a148c], KID = [0xba0c2f, 0x00205b, 0xf2f2f0, 0x2e7d32, 0xf9a825, 0x6a1b9a, 0x00838f, 0xd84315];
    const m4 = new T.Matrix4(), q = new T.Quaternion(), q2 = new T.Quaternion(), v3 = new T.Vector3(), sc = new T.Vector3(), up = new T.Vector3(0, 1, 0), ax = new T.Vector3(1, 0, 0), col = new T.Color();
    let groupsNow = [];
    function walkers(tSec, camL) {
      const W = B.W, at = SL.paradeAt(tSec, route.length);groupsNow = at;let n = 0, nl = 0, nh = 0, nd = 0, nc = 0, nf = 0, nb = 0;
      const step = tSec * 2 * 1.9;// steps a second
      for (const G of at) {
        const mid = route.at(Math.max(0, G.d - 3));if (Math.hypot(mid.x - camL.x, mid.s - camL.s) > MOVE) continue;
        const L = LAYOUT[G.kind], uni = UNIFORM[G.g % UNIFORM.length];
        let rowY = new Map();
        for (const p of L) {
          const d = G.d - p.row * SL.ROW;if (d < 0 || d > route.length) continue;
          const P = route.at(d), x = P.x + P.nx * p.col * .95, s = P.s + P.ns * p.col * .95;
          let y = rowY.get(p.row);if (y === undefined) {y = ground(P.x, P.s);rowY.set(p.row, y);}
          const yaw = Math.atan2(-P.ux, -P.us), child = G.kind === 'school' && p.role === 'child', k = child ? .66 + ((p.col * 7 + p.row * 3) % 5) * .035 : .97;
          const ph = step + p.row * .9 + p.col * .3, bob = Math.abs(Math.sin(ph)) * .04 * k;
          if (n >= 400) break;
          q.setFromAxisAngle(up, yaw);
          // body (from the hips up: lift it by the legs' length), head
          m4.compose(v3.set(x, y + bob + .7 * k, s), q, sc.set(k, k * .62, k));W.body.setMatrixAt(n, m4);
          W.body.setColorAt(n, col.setHex(child ? KID[(p.row * 4 + p.col * 3 + G.g) % KID.length] : uni));
          m4.compose(v3.set(x, y + bob + .17 * k, s), q, sc.set(k, k, k));W.head.setMatrixAt(n, m4);W.head.setColorAt(n, col.setHex([0xf1c7a5, 0xe0ac86, 0xc68a62, 0x8d5a3b][(p.row + p.col * 2 + G.g) & 3]));
          // legs swinging
          for (const side of [-1, 1]) {
            const sw = Math.sin(ph + (side > 0 ? Math.PI : 0)) * .45;q2.setFromAxisAngle(ax, sw);const qq = q.clone().multiply(q2);
            m4.compose(v3.set(x + P.nx * side * .09 * k, y + bob + .72 * k, s + P.ns * side * .09 * k), qq, sc.set(k, k, k));W.leg.setMatrixAt(nl, m4);W.leg.setColorAt(nl, col.setHex(child ? 0x2b2b33 : 0xf2f2f0));nl++;
          }
          if (G.kind === 'band') {
            if (nc < 160) {m4.compose(v3.set(x, y + bob + 1.62, s), q, sc.set(1, p.role === 'major' ? 2.2 : 1, 1));W.cap.setMatrixAt(nc++, m4);}
            if ((p.role === 'trumpet' || p.role === 'tuba') && nh < 160) {
              const big = p.role === 'tuba';q2.setFromAxisAngle(ax, big ? 0 : -1.35);const qq = q.clone().multiply(q2);
              m4.compose(v3.set(x + P.ux * (big ? .05 : .35), y + bob + (big ? 1.25 : 1.4), s + P.us * (big ? .05 : .35)), qq, sc.set(big ? 2 : 1, big ? 1.6 : 1, big ? 2 : 1));W.horn.setMatrixAt(nh++, m4);
            }
            if ((p.role === 'drum' || p.role === 'bigdrum') && nd < 80) {
              const big = p.role === 'bigdrum';q2.setFromAxisAngle(big ? new T.Vector3(0, 0, 1) : ax, big ? Math.PI / 2 : 0);const qq = q.clone().multiply(q2);
              m4.compose(v3.set(x + P.ux * .3, y + bob + (big ? 1.05 : .95), s + P.us * .3), qq, sc.set(big ? 2 : 1, big ? 1.4 : .9, big ? 2 : 1));W.drum.setMatrixAt(nd++, m4);
            }
          } else if (child && nf < 400) {
            const wave = Math.sin(tSec * 3 + p.col + p.row) * .3;q2.setFromAxisAngle(ax, wave * .3);
            m4.compose(v3.set(x + P.nx * .2 * k, y + bob, s + P.ns * .2 * k), q.clone().multiply(q2), sc.set(k, k, k));W.stick.setMatrixAt(nf, m4);
            m4.compose(v3.set(x + P.nx * .2 * k, y + bob, s + P.ns * .2 * k), q.clone().multiply(new T.Quaternion().setFromAxisAngle(up, Math.PI / 2 + wave)), sc.set(k, k, k));W.flag.setMatrixAt(nf, m4);nf++;
          }
          if (p.role === 'banner' && p.col > 0 && nb < B.banners.length) {
            const m = B.banners[nb++], i = B.names.indexOf(G.name);m.visible = i >= 0;
            const geoB = m.geometry, uv = geoB.attributes.uv, v0 = 1 - (i + 1) / B.names.length, v1 = 1 - i / B.names.length;
            if (m.userData.i !== i) {for (let k2 = 0; k2 < uv.count; k2++) uv.setY(k2, k2 < 2 ? v1 : v0);uv.needsUpdate = true;m.userData.i = i;}
            m.position.set(P.x, y + 2.05, P.s);m.rotation.set(0, Math.atan2(P.ux, P.us) + Math.PI / 2, 0);
          }
          n++;
        }
      }
      for (let k2 = nb; k2 < B.banners.length; k2++) B.banners[k2].visible = false;
      W.body.count = W.head.count = n;W.leg.count = nl;W.cap.count = nc;W.horn.count = nh;W.drum.count = nd;W.flag.count = W.stick.count = nf;
      for (const m of Object.values(W)) {m.instanceMatrix.needsUpdate = true;if (m.instanceColor) m.instanceColor.needsUpdate = true;}
    }
    // ---------- The band's march (the nearest band, on the audio clock, in step with the lobby clock) ----------
    let synth = null, src = null, nextBar = -1;
    function stopBand() {if (src) {const s = src;src = null;s.set(0);setTimeout(() => s.close(), 1200);}nextBar = -1;}
    function band(tSec, camL) {
      let best = null, bd = HEAR;
      for (const G of groupsNow) if (G.kind === 'band') {const P = route.at(Math.max(0, G.d - 3)), d = Math.hypot(P.x - camL.x, P.s - camL.s);if (d < bd) {bd = d;best = P;}}
      if (!best) {if (src) src.set(0);return;}
      const A = ctx.audio && ctx.audio.context;if (!A || !root.StreetSynth) return;
      if (!synth) synth = root.StreetSynth.create(A, ctx.audio.output || A.destination);if (!src) src = synth.source();
      src.set(.9 * Math.pow(1 - bd / HEAR, 1.6));
      const beat = 60 / SL.MARCH.bpm, barLen = beat * 2, bar = Math.floor(tSec / barLen);if (nextBar < bar || nextBar > bar + 3) nextBar = bar;
      while (nextBar * barLen < tSec + .9) {
        const t0 = A.currentTime + (nextBar * barLen - tSec);
        if (t0 > A.currentTime - .05) for (const N of SL.marchBar(nextBar)) {
          const t = t0 + N.t * beat, kind = N.v === 'tp' ? 'trumpet' : N.v === 'hn' ? 'horn' : N.v === 'tb' ? 'tuba' : N.v === 'sn' ? 'snare' : 'bigdrum';
          synth.note(src, kind, t, N.m ? SL.hz(N.m - (N.v === 'tb' ? 0 : 0)) : 100, N.d * beat, N.v === 'hn' ? .8 : 1);
        }
        nextBar++;
      }
    }
    // ---------- Each frame ----------
    function osloNow() {const GS = root.GameSeasons;return GS && GS.osloDate ? GS.osloDate(Date.now()) : null;}
    function update(dt, camera) {
      const cl = world.toLocal(camera.position.x, camera.position.z);
      if ((checkT -= dt) <= 0) {
        checkT = .6;const was = on;on = SL.paradeOn(ctx.cond(), osloNow());
        if (on && !was && boxDist(cl.x, cl.s) < 3000 && ctx.notice) ctx.notice('🇳🇴 Gratulerer med dagen! The 17 May children\'s parade is on Karl Johans gate (🇳🇴 on the map).', 5);
        const d = boxDist(cl.x, cl.s);if (on && d < BUILD && !B) build();else if (B && (!on || d > FREE)) drop();
        if (!on && carry) {carry = false;}
      }
      if (!B) return;
      time.value += dt;const tSec = ctx.now() / 1000;
      walkers(tSec, cl);band(tSec, cl);sellers(cl);
      // the crowd cheers when a group goes by you; walking with a school while you carry a flag counts for the badge
      const P = ctx.player;
      if (P.mode === 'foot') {
        const pl = world.toLocal(P.x, P.z);let near = Infinity;for (const G of groupsNow) {const R = route.at(Math.max(0, G.d - 3)), d = Math.hypot(R.x - pl.x, R.s - pl.s);near = Math.min(near, d);}
        if (near < 25 && (cheerT -= dt) <= 0) {cheerT = 6 + Math.random() * 6;if (ctx.audio) ctx.audio.sfx('cheer', {gain: .22});}
        if (carry && near < 7) {withT += dt;if (withT > 60) {withT = -1e9;if (ctx.markBadge) ctx.markBadge('17mai');if (ctx.notice) ctx.notice('🇳🇴 You walked in the children\'s parade! Hipp hipp hurra!', 5);}}
      }
    }
    function prompt(p) {
      if (!B || p.mode !== 'foot') return null;const l = world.toLocal(p.x, p.z);
      for (const S of stands) {if (!S.front) continue;if (Math.hypot(l.x - S.front[0], l.s - S.front[1]) < 2 && Math.abs(p.feet - S.y) < 2) {const K = STANDS[S.kind];
        if (S.kind === 'flagg' && carry) return {text: '□ Put your flag away', act: () => {carry = false;}};
        return {text: `□ ${K.name}, ${ctx.kr ? ctx.kr(K.price) : K.price + ' kr'}`, act: () => buy(S.kind)};}}
      return null;
    }
    function buy(kind) {
      const K = STANDS[kind];if (!ctx.pay || !ctx.pay(K.price)) {if (ctx.notice) ctx.notice(`Not enough money for ${K.name.toLowerCase()} (${K.price} kr).`, 3);return;}
      if (kind === 'flagg') {carry = true;withT = 0;} else if (ctx.eat) ctx.eat(K.name, K.sober);
      if (ctx.notice) ctx.notice(`${K.what} −${K.price} kr`, 4);if (ctx.audio) ctx.audio.sfx('coin', {gain: .4});
    }
    function localState() {return carry && on ? {f: 1} : null;}
    // Others with a flag: their right arm up, a flag in the hand.
    let flagGeo = null, flagMatR = null;
    function handFlag(av, show) {
      const J = av && av.joints;if (!J) return;let m = J.R.el.userData.flag17;
      if (show && !m) {
        if (!flagGeo) {flagGeo = new T.PlaneGeometry(.42, .3, 4, 1).translate(.21, .55, 0);flagGeo.userData.shared = true;const t = new T.CanvasTexture(flagCanvas());t.colorSpace = T.SRGBColorSpace;flagMatR = waving(T, new T.MeshStandardMaterial({map: t, side: T.DoubleSide}), time, .04);}
        m = new T.Group();const f = new T.Mesh(flagGeo, flagMatR), st = new T.Mesh(new T.CylinderGeometry(.008, .008, .75, 4), new T.MeshStandardMaterial({color: 0x8a6a3a}));st.position.y = .35;m.add(st, f);m.position.set(0, -.3, 0);m.rotation.x = Math.PI;J.R.el.add(m);J.R.el.userData.flag17 = m;
      }
      if (m) m.visible = !!show;
    }
    function afterPose(r, st) {
      const f = !!(st && st.sl && st.sl.f);handFlag(r.av, f);
      if (f && r.av.joints) {const P = SL.flagPose(time.value + r.id);const a = P.R;r.av.joints.R.sh.rotation.set(a[0], a[1], a[2]);r.av.joints.R.el.rotation.set(a[3], 0, 0);}
    }
    function onDrop() {}
    // Your own figure (third person, the phone's selfie): the flag in your hand while you carry one.
    function poseSelf(av, onFoot) {
      const show = carry && on && onFoot;handFlag(av, show);
      if (show && av.joints) {const a = SL.flagPose(time.value).R;av.joints.R.sh.rotation.set(a[0], a[1], a[2]);av.joints.R.el.rotation.set(a[3], 0, 0);}
    }
    function poi() {
      if (!on) return [];legend();const G = SL.paradeAt(ctx.now() / 1000, route.length), mid = G.length ? G[Math.floor(G.length / 2)].d : route.length * .45, P = route.at(Math.max(0, Math.min(route.length, mid)));
      return [{x: P.x, s: P.s, color: '#ba0c2f', label: '17 May children\'s parade', glyph: '🇳🇴', info: ['The 17 May children\'s parade, Karl Johans gate', 'School bands and schools walk up to the palace. Ice cream, hot dogs and flags at the stands (□).']}];
    }
    function legend() {
      const box = typeof document !== 'undefined' && document.querySelector('.map-legend');if (!box || box.querySelector('.may17-legend')) return;
      const s = document.createElement('span');s.className = 'may17-legend';s.innerHTML = '<i class="lg" style="background:#ba0c2f"></i>17 May parade (🇳🇴, on 17 May or the "17 May" season): Karl Johans gate';box.insertBefore(s, box.querySelector('small'));
    }
    const test = {route, stands, get B() {return B;}, get on() {return on;}, buy, get carry() {return carry;}, set carry(v) {carry = v;}, groups: () => groupsNow,
      stats: () => B ? {walkers: B.W.body.count, legs: B.W.leg.count, horns: B.W.horn.count, flags: B.W.flag.count, crowd: crowdAt.length, poles: flagsAt.length, band: !!src && src.level} : null};
    return {prompt, update, localState, afterPose, onDrop, poseSelf, poi, test, get on() {return on;}};
  }
  return {create, STANDS};
});

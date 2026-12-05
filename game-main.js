/* Haarklous plass — open-world game main loop.
 * Walk the neighbourhood, enter buildings, ride the Honda, drive cars and the excavator, play disc golf and petanque,
 * take photos, drink (carefully), and start the hostage-rescue mission at the street door of Haarklous plass 17A.
 * World coordinates are the apartment model's metres (4th-floor floor at y = 0, street at about y = -10).
 */
(() => {
  'use strict';
  const T = window.THREE, D = window.SURROUNDINGS, collision = window.WalkCollision, padReader = window.GamepadControls;
  if (window.SceneMatrices) window.SceneMatrices.install(T);// still things keep their matrices (issue #242, scene-matrices.js)
  if (window.LightPool) window.LightPool.install(T);// lamps known from the start, for the fixed set of lamps in the shaders (issue #272, light-pool.js)
  const view = document.getElementById('game'), loading = document.getElementById('loading');
  const $ = id => document.getElementById(id);
  let caseGame = null;
  // ---------- Renderer, scenes, light ----------
  let renderer;
  try {renderer = new T.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});}
  catch {loading.textContent = 'WebGL could not start. Use a browser with hardware acceleration.';return;}
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;renderer.shadowMap.type = T.PCFSoftShadowMap;renderer.outputColorSpace = T.SRGBColorSpace;renderer.toneMapping = T.ACESFilmicToneMapping;renderer.toneMappingExposure = 1.05;
  view.prepend(renderer.domElement);const canvas = renderer.domElement;canvas.tabIndex = 0;
  const lib = window.RealMaterials.create(T, renderer);
  const scene = new T.Scene(), farScene = new T.Scene();
  scene.fog = new T.FogExp2(0xc6d3dc, .0011);farScene.fog = new T.FogExp2(0xc6d3dc, .00011);scene.environment = lib.environment();
  const camera = new T.PerspectiveCamera(70, 1, .05, 450), farCamera = new T.PerspectiveCamera(70, 1, 15, 40000);
  const theta = D.geo.theta, sunDir = (() => {const b = 225 * Math.PI / 180, e = 38 * Math.PI / 180, x = Math.sin(b), z = -Math.cos(b);return new T.Vector3((x * Math.cos(theta) + z * Math.sin(theta)) * Math.cos(e), Math.sin(e), (-x * Math.sin(theta) + z * Math.cos(theta)) * Math.cos(e)).normalize();})();
  const sun = new T.DirectionalLight(0xfff3e0, 3.4);sun.castShadow = true;sun.shadow.mapSize.set(2048, 2048);sun.shadow.bias = -.0004;
  // normalBias removes the striped "shadow acne" that flickered on interior walls.
  sun.shadow.normalBias = .035;scene.add(sun, sun.target);
  // The shadow map is drawn only when something in it changed (issue #242, shadow-cache.js); the scene's matrices are updated once a frame in renderFrame.
  const shadowCache = window.GameShadowCache.create({T, renderer, light: sun});scene.matrixWorldAutoUpdate = false;
  const sky = new T.HemisphereLight(0xe3f4ff, 0xb9b09c, 1.7);scene.add(sky);
  const towerLamp = new T.PointLight(0xffe9c8, 0, 7, 1.6);scene.add(towerLamp);
  const lightPool = window.LightPool ? window.LightPool.create({T, scene, size: 12}) : null;// the shaders always see 12 lamps: no new compile when lamps show or hide (issue #272)

  // ---------- World ----------
  const audio = window.GameAudio.create();
  // Soundtrack: a calm 2.5-minute open-world loop, and its own loop for disc golf, petanque and the hostage rescue.
  const music = window.GameMusic.create();
  // Several soundtracks (issue #325, soundtrack.js): a playlist that follows the time, the season, the weather and the place,
  // the car radio, or your own pick (pause menu, the phone's Music app). Each player's own choice; nothing is sent.
  const soundtrack = window.GameSoundtrack.create({music, tracks: window.GameMusic.tracks, store: window.localStorage, onStation: st => soundtrackStation(st)});
  soundtrack.onChange(e => soundtrackNotice(e));
  // Joker and Kiwi are cut into the ground floors of their real buildings (this has to happen before the buildings are built).
  window.GameShops.applyNotches(D);
  // Arsenalet, the arena and Torshov Sparebank (issue #179): the bank is cut into its building on Sandakerveien like the shops.
  const AR_DATA = window.GameArsenal && window.GameArsenalOps && window.GameWeapons && window.ARSENAL ? window.ARSENAL : null;if (AR_DATA) window.GameArsenal.prepare(D, AR_DATA);
  // The construction site and the paintball yard (ported from the Unreal version): no trees or bushes grow in them.
  const SITE_DATA = window.SITE, PB_DATA = window.PAINTBALL;
  const holes = [SITE_DATA && {x0: SITE_DATA.rect.x0, s0: SITE_DATA.rect.s0, x1: SITE_DATA.rect.x0 + SITE_DATA.rect.w, s1: SITE_DATA.rect.s0 + SITE_DATA.rect.d, cutGround: true},
    PB_DATA && {x0: PB_DATA.rect.x0 - 1, s0: PB_DATA.rect.s0 - 1, x1: PB_DATA.rect.x0 + PB_DATA.rect.w + 1, s1: PB_DATA.rect.s0 + PB_DATA.rect.d + 1},
    // The yard's own floor and retaining walls replace the ground there: without this cut the hillside was drawn through the
    // yard, up to 4.6 m above the floor, and players on it looked as if they were under the ground (issue #26).
    PB_DATA && {x0: PB_DATA.rect.x0, s0: PB_DATA.rect.s0, x1: PB_DATA.rect.x0 + PB_DATA.rect.w, s1: PB_DATA.rect.s0 + PB_DATA.rect.d, cutGround: true},
    // The catacomb's three mausoleums stand over holes in the ground (their stairs start inside, issue #43).
    ...(window.CatacombLayout ? window.CatacombLayout.holes() : []),
    // The arena has its own plants, and Arsenalet stands on its corner below Torshovparken (issue #179).
    ...(AR_DATA ? window.GameArsenal.holes(AR_DATA) : [])].filter(Boolean);
  // District patches beyond the old square (issue #38): Gamle Oslo, Ensjø and the way there, with its key buildings.
  const DISTRICTS = window.District ? (window.DISTRICTS || []).map(d => window.District.decode(d)) : [];
  // Kiwi Storgata 33 (issue #65) is cut into its office building in the Gamle Oslo patch, like Joker and Kiwi in the old square.
  window.GameShops.applyDistrictNotches(DISTRICTS);
  // Minigolf at the real courses (issue #114): Oslo Camping is cut into Fredshuset in the Møllergata patch; no map tree on a lane.
  const MG_DATA = window.GameMinigolf && window.MINIGOLF && DISTRICTS.length ? window.MINIGOLF : null;if (MG_DATA) window.GameMinigolf.prepare(DISTRICTS, MG_DATA);
  // The Møllergata patch (issue #114) and Grefsen (issue #189) came after the vehicles were placed: their plans use the patches
  // they had, so no number changes.
  const PLAN_DISTRICTS = DISTRICTS.filter(d => d.name !== 'mollergata' && d.name !== 'grefsen' && d.name !== 'holmenkollen');// Holmenkollen (issue #193) too
  // Grünerløkka (issues #44, #45): Deichman Grünerløkka draws its own building, Rathkes gate 1 gets the passage to its
  // backyard, and Akerselva's bed is lowered along the river so its water shows in the ground grids.
  if (window.GameLibrary) window.GameLibrary.prepare(DISTRICTS);if (window.GameRathkes) window.GameRathkes.prepare(DISTRICTS, window.District && window.District.height);if (window.GameKayak && window.AKERSELVA) window.GameKayak.prepare(DISTRICTS, D);
  // Klatreverket (issue #40) builds its own building at Myrens verksted, and the patch's ground under its hall goes just below the floor.
  if (window.GameClimbing && window.KLATREVERKET) window.GameClimbing.prepare(DISTRICTS, window.KLATREVERKET, D.ground, window.District && window.District.flatten);
  // The other climbing gyms inside the map (issue #168: Klatreverket Løkka and Løren, Vulkan, Brak) are rooms cut into their real buildings.
  const GYM_PREP = window.GameClimbing && window.CLIMBING_GYMS && window.District ? window.GameClimbing.prepareHalls(DISTRICTS, window.CLIMBING_GYMS, window.District) : [];
  // Construction City (issue #85) draws its own building, its inside and the garage under it; the patches lose their block and ground there.
  const CC_DATA = window.GameConstructionCity && window.CONSTRUCTION_CITY && DISTRICTS.length ? window.CONSTRUCTION_CITY : null;
  if (CC_DATA) window.GameConstructionCity.prepare(DISTRICTS, CC_DATA);
  // Metro, bus and tram (issue #111): the metro stations' entrances go down through the ground, so their holes are cut first.
  if (window.GameTransit && window.TRANSIT && DISTRICTS.length) window.GameTransit.prepare(DISTRICTS, window.TRANSIT, window.District.height, D.ground);
  // Oslo politihus and Oslo fengsel (issue #140): the reception and the glattceller, and a cell wing of the prison, are cut into
  // their real buildings on Grønland; the ground under them goes just below the floor.
  if (window.GamePolice && DISTRICTS.length) window.GamePolice.prepare(DISTRICTS, window.District);
  // Oslo S (issue #141): the old station on Jernbanetorget becomes a 14 m plastered building and the square is paved.
  if (window.GameOsloS) window.GameOsloS.prepare(DISTRICTS);
  // The tunnels under Oslo (issue #188): the open hatch outside the 7-Eleven in Storgata is cut out of the ground.
  if (window.GameUnderground && DISTRICTS.length) window.GameUnderground.prepare(DISTRICTS);
  // Holmenkollen (issue #193): the ski jump, the chapel and the hotel are modelled by holmenkollen-model.js; the ground under the landing hill takes its profile.
  if (window.HolmenkollenModel && window.HOLMENKOLLEN && window.SkiJump) window.HolmenkollenModel.prepare(DISTRICTS, window.HOLMENKOLLEN, window.District, window.SkiJump.hill(window.HOLMENKOLLEN.jump).groundY);
  // Shops, cafés, pubs and public buildings you can walk into, at their real places (issue #200): their rooms are cut in now.
  const PLACE_PREP = window.GamePlaces && window.PLACES && DISTRICTS.length ? window.GamePlaces.prepare(DISTRICTS, D, window.GamePlaces.decode(window.PLACES), window.District, window.WEST && window.WestTiles ? {W: window.WEST, WT: window.WestTiles} : null) : [];
  // Grefsenkollen (issue #189): its restaurant is built by game-grefsen.js (round the café room the places cut, issue #212), so the patch's plain block goes.
  if (window.GameGrefsen) window.GameGrefsen.prepare(DISTRICTS, PLACE_PREP);
  // The 50 city flats you can buy (issue #199): their entrance halls are cut into the ground floors of their real buildings.
  const HOME_PREP = window.GameHomes && window.HOMES && window.GameShops && DISTRICTS.length ? window.GameHomes.prepare(DISTRICTS, window.GameShops.notchFor, window.HOMES, window.WEST && window.WestTiles ? {W: window.WEST, WT: window.WestTiles} : null) : null;
  // Badminton (issue #227): Grefsenhallen and Hovseterhallen become halls with courts (game-badminton.js); their blocks go.
  const BAD_PREP = window.GameBadminton && window.SPORTS && window.District && DISTRICTS.length ? window.GameBadminton.prepare(DISTRICTS, window.SPORTS.halls, window.District) : [];
  // Four city places (issue #254): the hall cut into Oslo S, MUNCH's door, the plain blocks of Ullevaal stadion, Akershus slott and Palmehuset go.
  if (window.GameCityPlaces && DISTRICTS.length) window.GameCityPlaces.prepare(DISTRICTS, window.WEST && window.WestTiles ? {W: window.WEST, WT: window.WestTiles} : null);
  // The garage (issue #259): the row of lock-up garages off Trondheimsveien is drawn by game-garage.js (doors that open), so its plain block goes.
  if (window.GameGarage) window.GameGarage.prepare(D);
  const world = window.Surroundings.create({T, lib, data: D, renderer, holes, districts: DISTRICTS, onStatus: t => {const el = $('imageryStatus');if (el) el.textContent = t;}});
  scene.add(world.near);farScene.add(world.far);world.setSun(sunDir);
  const landmarks = window.GameLandmarks ? window.GameLandmarks.create({T, lib, world}) : {obstacles: [], vehicleObstacles: [], floors: [], poi: []};
  // The catacomb under Torshovdalen (issue #43): three mausoleums, long stairs, torch-lit bone galleries and dark quarry tunnels.
  const catacomb = window.GameCatacomb ? window.GameCatacomb.create({T, lib, world, audio}) : null;if (catacomb) scene.add(catacomb.group);
  // The service tunnels under Storgata and the centre (issue #188): their own map, a head torch, ladders up to hatches.
  const tunnels = window.GameUnderground ? window.GameUnderground.create({T, lib, world, audio}) : null;if (tunnels) {scene.add(tunnels.group);tunnels.onDuck = (n, of) => notice(n >= of ? `All ${of} rubber ducks found! Quack.` : `A rubber duck! ${n} / ${of} found in the tunnels.`, 4);}
  // Grünerløkka (issues #44, #45, #47): the library with its books and the librarian, table tennis in the park at Schous plass,
  // the gate and backyard of Rathkes gate 1 (for the coming flat 1C) and kayaking down Akerselva from three put-ins.
  const library = window.GameLibrary && DISTRICTS.length ? window.GameLibrary.create({T, lib, world, audio, root: view}) : null;
  const pingpong = window.GameTableTennis && DISTRICTS.length ? window.GameTableTennis.create({T, lib, world, audio, root: view, at: {x: -901.5, s: 1771.5}, bearing: 90}) : null;
  const rathkes = window.GameRathkes && DISTRICTS.length ? window.GameRathkes.create({T, lib, world}) : null;
  const living = rathkes && rathkes.living;// flat 501's living room (issue #116), wired up with the lobby further down
  const kayak = window.GameKayak && window.AKERSELVA ? window.GameKayak.create({T, lib, data: window.AKERSELVA, world, audio, districts: DISTRICTS}) : null;
  const cc = CC_DATA ? window.GameConstructionCity.create({T, lib, world, data: CC_DATA, ground: world.heightWorld}) : null;if (cc) farScene.add(cc.far);
  // Metro, bus and tram (issue #111): Ruter's real lines and stops on a timetable that is a function of the shared clock.
  const transit = window.GameTransit && window.TRANSIT && window.TransitTimetable ? window.GameTransit.create({T, lib, world, data: window.TRANSIT, root: view, ground: (x, z, hx, hz) => {if (hx !== undefined && world.bridges) {const y = world.bridges.alongAt(x, z, hx, hz);if (y !== null) return y;}return groundAt(x, z);},// on a road bridge when heading along it (issue #139)
    clock: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), rects: [...window.Surroundings.walkRects(D.terrain.half, world.playHalf, DISTRICTS), ...(world.west ? window.WEST.tiles.map(t => ({x0: t.x0, s0: t.s0, x1: t.x1, s1: t.s1})) : [])],// (and the west's tiles, issue #219)
    get player() {return player;}, get wallet() {return wallet;}, kr: v => KR(v), notice: (t, s) => notice(t, s), audio, sens: () => sensitivity, onFoot: () => player.mode === 'foot',
    remotes: () => mp ? [...mp.remotes.values()] : [], onPaid: () => {walletT = 6;},
    safeSpot: (x, z, y) => collision.findSafeSpawn(walkWorld, {x, z}, player.eye, {y, maxDistance: 3}),
    onBoard: () => {watch.hide();if (photo.active) photo.toggle();player.mode = 'transit';player.vehicle = null;setClip(.05, 450);},
    onLeave: (spot, yaw) => {player.mode = 'foot';if (spot) place(spot.x, spot.z, yaw, spot.y);else place(player.x, player.z, player.yaw, player.feet);updateDynamic();}}) : null;
  const golfHooks = {};// filled in below, once the wallet, the menu and the lobby exist
  const mgl = MG_DATA ? window.GameMinigolf.create({T, lib, world, audio, avatars: window.GameAvatars.create({T, lib}), root: view, data: MG_DATA, now: () => golfHooks.now ? golfHooks.now() : Date.now() / 1000, hooks: golfHooks}) : null;
  // Oslo politihus (reception, officer, glattceller), Oslo fengsel (walls, gates, cell wing A) and the police cars (issue #140).
  const police = window.GamePolice && DISTRICTS.length ? window.GamePolice.create({T, lib, world, audio, avatars: window.GameAvatars.create({T, lib})}) : null;
  const placesHooks = {};// filled in below, once the wallet and the menu exist
  const places = PLACE_PREP.length ? window.GamePlaces.create({T, world, avatars: window.GameAvatars.create({T, lib}), audio, hooks: placesHooks, preps: PLACE_PREP, District: window.District}) : null;
  const badHalls = BAD_PREP.map(plan => window.GameBadminton.createHall({T, lib, world, plan, audio, net: {peers: () => mp ? [...mp.remotes.values()] : [], now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now()}}));
  const grl = [library, pingpong, rathkes, kayak, cc, transit, mgl, police, places, ...badHalls].filter(Boolean);grl.forEach(m => {scene.add(m.group);m.group.updateMatrixWorld(true);});
  // Ball courts and pub games (issue #256): football and basketball with a real ball (game-courts.js); darts, bowling, shuffleboard
  // and quiz night in real pubs (game-pubgames.js). Both share st.golf with players at the same court or board (no server change).
  const gamesPeers = () => mp ? [...mp.remotes.values()] : [], gamesNow = () => mp && mp.net.online ? mp.net.serverNow() : Date.now();
  const courts = window.GameCourts ? window.GameCourts.create({T, lib, world, audio, store: window.localStorage, now: gamesNow, peers: gamesPeers, earn: (kr, why) => earn(kr, why), onFloors: (k, l, on) => iceFloors(k, l, on), onSolids: (k, l, on) => iceSolids(l, on)}) : null;
  const pubGames = places && window.GamePubGames ? window.GamePubGames.create({T, scene, places, audio, store: window.localStorage, now: gamesNow, peers: gamesPeers, lobby: () => mp && mp.net.online ? mp.net.code : 'solo', play: g => startMinigame(g), earn: (kr, why) => earn(kr, why), toLocal: (x, z) => world.toLocal(x, z)}) : null;
  // Oslo S (issue #141): Tigeren on Jernbanetorget, the station front, and the people round the square (□ gives 10 kr to the one who asks).
  const oslos = window.GameOsloS && DISTRICTS.length ? window.GameOsloS.create({T, lib, world, avatars: window.GameAvatars.create({T, lib}), notice: (t, s) => notice(t, s),
    give: kr => {if (!wallet.pay(kr)) return false;walletT = 6;audio.sfx('coin');return true;}}) : null;
  if (oslos) {grl.push(oslos);scene.add(oslos.group);}
  // Arsenalet (weapons, camouflage, the mission board), the arena and the bank (issue #179). The weapon in your hands is
  // drawn in the first-person overlay (arOverlay goes into it further down).
  const arOverlay = new T.Group(), arsenal = AR_DATA ? window.GameArsenal.create({T, lib, world, data: AR_DATA, audio, view, overlay: arOverlay}) : null;
  if (arsenal) {grl.push(arsenal);scene.add(arsenal.group);arsenal.group.updateMatrixWorld(true);}
  let hushed = 0;// seconds the librarian's shush keeps you walking
  const apt = window.GameApartment.build({T, lib, data: window.APARTMENT});scene.add(apt.group);
  // Stair towers: ours (model coordinates) and one in each enterable neighbouring building.
  const towers = [];
  const ownStair = window.Stairwell.create({T, lib, own: true, id: 'own', wallTop: D.own.top});scene.add(ownStair.group);ownStair.group.updateMatrixWorld(true);
  towers.push({stair: ownStair, matrix: ownStair.group.matrixWorld.clone(), own: true});
  // Flats you can buy (issue #106): the flats behind the neighbouring stair towers' doors (homes-data.js).
  const GH = window.GameHomes, HOME_LIST = GH && window.HOMES ? window.HOMES : [];
  D.enterable.forEach((e, i) => {
    const b = D.buildings[e.b], geo = new T.Group();geo.rotation.y = theta;geo.position.set(D.geo.x, 0, D.geo.z);scene.add(geo);
    const s = window.Stairwell.create({T, lib, own: false, id: 'b' + i, wallTop: b.top - e.y, homes: HOME_LIST.filter(h => h.t === i)});s.group.position.set(e.x, e.y, e.s);s.group.rotation.y = e.rot;geo.add(s.group);geo.updateMatrixWorld(true);
    towers.push({stair: s, matrix: s.group.matrixWorld.clone(), building: b});
  });
  towers.forEach(t => {t.inverse = t.matrix.clone().invert();});
  const xf = (m, x, z) => {const v = new T.Vector3(x, 0, z).applyMatrix4(m);return {x: v.x, z: v.z};};
  function towerFloors(t) {
    const m = t.matrix, e = m.elements, dy = e[13];
    return t.stair.floors().map(f => {
      const out = {...f, points: f.points.map(p => xf(m, p.x, p.z)), y: (f.y ?? 0) + dy, surfaceKind: 'stone', tower: t};
      if (f.slope) {const o = xf(m, f.slope.origin.x, f.slope.origin.z), gx = f.slope.x, gz = f.slope.z;out.slope = {x: e[0] * gx + e[8] * gz, z: e[2] * gx + e[10] * gz, origin: o};}
      return out;
    });
  }
  const towerObstacles = t => t.stair.obstacles().map(o => ({points: o.points.map(p => xf(t.matrix, p.x, p.z)), minY: o.minY + t.matrix.elements[13], maxY: o.maxY + t.matrix.elements[13], kind: 'tower'}));
  const homes = HOME_LIST.length ? GH.create({T, lib, homes: HOME_LIST, towers: towers.filter(t => !t.own), xf, city: HOME_PREP && {world, prep: HOME_PREP, theta, geo: {x: D.geo.x, z: D.geo.z}}}) : null;if (homes) scene.add(homes.group);
  // The flats lie inside their buildings' solid outlines: the walk world hollows them out.
  const worldSolids = () => world.obstacles().map(o => homes && o.enter !== undefined ? {...o, voids: homes.voids(o.enter)} : homes && o.bid && homes.cityVoids(o.bid) ? {...o, voids: [...(o.voids || []), ...homes.cityVoids(o.bid)]} : o).map(o => o.bid && water && water.voids(o.bid) ? {...o, voids: [...(o.voids || []), ...water.voids(o.bid)]} : o);// (Tøyenbadet's pool hall, issue #253)// (keeps a street passage's void, issue #231)
  // Firepit with five benches in the park in front of the building (the fire level is shared in multiplayer).
  const FIRE_POS = {x: -2.7, z: 34.7}, fire = window.GameFire.create({T, lib, heightAt: world.heightWorld, x: FIRE_POS.x, z: FIRE_POS.z});scene.add(fire.group);
  // Three hidden stashes (issue #2): the top landing of a neighbour's stairwell, the courtyard behind the building and the
  // bushes in the park north of the block. Each crate has lines to snort and a syringe: a random 30-second boost.
  const stash = (() => {
    const t = towers.filter(x => !x.own)[4], top = new T.Vector3(.1, 0, 5.38).applyMatrix4(t.matrix), e = t.matrix.elements;
    const at = (name, x, z, yaw) => ({name, x, z, y: world.heightWorld(x, z), yaw});
    return window.GameStash.create({T, lib, places: [{name: 'stairwell', x: top.x, y: top.y, z: top.z, yaw: Math.atan2(e[8], e[0])}, at('courtyard', -2.8, -41.7, .4), at('park', 104.5, 162.2, 1.2)]});
  })();scene.add(stash.group);
  const shops = window.GameShops.create({T, lib, world, audio});scene.add(shops.group);
  // Klatreverket Torshov (issue #40): the climbing centre in its real building at Myrens verksted 3K, about 980 m west-south-west.
  const gymAvatars = window.GameAvatars.create({T, lib});
  const gyms = [window.GameClimbing.create({T, lib, data: window.KLATREVERKET, toWorld: world.toWorld, heightAt: world.heightWorld, avatars: gymAvatars, audio}),
    ...GYM_PREP.map(prep => window.GameClimbing.createHall({T, lib, world, prep, avatars: gymAvatars, audio}))];
  for (const g of gyms) scene.add(g.group, g.extras);
  // Issue #168: `gym` is the climbing gym you are in or nearest to; it stays the same while you climb, hang, belay or use its menu.
  let gym = gyms[0];
  // HODET N.N., Marianne Heske's 7 m bronze doll's head at the north end of Torshovdalen (OSM node 2965223021, real place
  // local (9.1, 275.5)), facing south, with its stone steps on the east side.
  const SCULPTURE_AT = {x: 9.1, s: 275.5};
  const sculpture = window.GameSculpture.create({T, lib, world, at: SCULPTURE_AT});scene.add(sculpture.group);
  // Oksefontenen with Torshovoksen in the middle of Hegermanns plass (OSM node 331273417, issue #20), the bull facing SSW.
  const OKSEN_AT = {x: -542.0, s: 204.3};
  const oksen = window.GameSculpture.createFountain({T, lib, world, at: OKSEN_AT, bearing: 204});scene.add(oksen.group);
  // Real weather (issue #23): MET Norway's forecast for Haarklous plass through the game's Worker (/weather), every hour. Clouds
  // dim the sun and grey the sky, fog thickens the haze, rain / sleet / snow fall around you outdoors, the wind blows them and is
  // heard, and the pause screen shows it with the credit. Offline it stays as the fixed sunny day. (#317) Which server: see
  // GameWeather.urlFor (a page from any server asks that server; only the single file opened from disk asks the live site).
  const WEATHER_URL = window.GameWeather.urlFor(location);
  const BASE_LIGHT = {sun: sun.intensity, sky: sky.intensity, fog: scene.fog.density, farFog: farScene.fog.density, fogColor: scene.fog.color.clone(), skyColor: sky.color.clone(), groundColor: sky.groundColor.clone()};
  // The near haze is tuned for a 450 m view on foot; when the view reaches further (flying, skydiving) it thins in step,
  // so the ground below is not washed out while the far layer beyond it looks clear.
  let nearFog = scene.fog.density;
  function applyNearFog() {scene.fog.density = nearFog * Math.min(1, 450 / camera.far);}
  let weatherWind = {x: 0, z: 0};
  // Real light and snow on the ground (issues #190, #191, game-light.js): the sun, sky light, haze, exposure and reflections
  // follow the time in Oslo with "Real conditions" (issue #262 took over the old "Real light" box; My choice sets a fixed
  // hour or the fixed day as before through game-seasons.js); the snow lying grows and
  // melts with the weather. The city's lights at night (night-lights.js) are drawn as points; lamp pools and your headlights by
  // the world's own materials (patched at the end of the set-up).
  const nightLights = window.NightLights ? window.NightLights.create({T, world, renderer}) : null;
  // The west's lights (issue #192): a far field for every tile at once, exact windows and lamps for each tile that is built.
  if (nightLights && world.west) world.west.lights = window.WestWorld.attachLights({west: world.west, lights: nightLights, NL: window.NightLights, yAt: world.yLocal});
  const light = window.GameLight.director({T, renderer, scene, farScene, sun, sky, sunDir, world, lib, night: nightLights, city: world.city, theta, haze: window.GameWeather.haze,
    setNearFog: d => {nearFog = d;applyNearFog();}, store: window.localStorage, airK: () => 1 - .45 * Math.min(1, Math.max(0, (camera.position.y - world.data.ground - 40) / 260))});
  // Grefsenkollen (issue #189): the spruce forest, the restaurant and its terrace, the viewpoint, the ski slope and its lights.
  const grefsen = window.GameGrefsen ? window.GameGrefsen.create({T, lib, world, nightLights, lightDirector: light}) : null;
  // Holmenkollen (issue #193): Holmenkollbakken (the lift, the platform, the in-run, the landing hill, the stands), ski jumping, the chapel, the hotel.
  const skijump = window.GameSkiJump ? window.GameSkiJump.create({T, lib, world, nightLights, audio, store: window.localStorage, notice: (t, s) => notice(t, s), earn: (a, w) => earn(a, w), markBadge: id => markBadge(id),
    lobby: () => mp ? [...mp.remotes.values()] : [], myName: () => mp ? mp.net.name : 'You',
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'skijump';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}}) : null;
  // Skiing and slalom at Grefsenkleiva (issue #194, game-ski.js): skis on, the T-bars, free skiing, a slalom and a giant slalom with a clock.
  const ski = window.GameSki && window.SkiSlope ? window.GameSki.create({T, lib, world, nightLights, audio, store: window.localStorage, notice: (t, s) => notice(t, s), earn: (a, w) => earn(a, w), markBadge: id => markBadge(id),
    lobby: () => mp ? [...mp.remotes.values()] : [], myName: () => mp ? mp.net.name : 'You', hits: (x, z, y0, y1) => collision.hitsSolid(walkWorld, {x, z}, y0, y1),
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'ski';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}}) : null;
  function applyWeather(w) {
    light.setWeather(w);if (!deepSaved) light.apply();
    // Wind blows toward (from + 180°); north is -s on the map, east is +x.
    const to = (w.windFrom + 180) * Math.PI / 180, lx = Math.sin(to), ls = -Math.cos(to), cT = Math.cos(theta), sT = Math.sin(theta);
    weatherWind = {x: (lx * cT + ls * sT) * w.wind, z: (-lx * sT + ls * cT) * w.wind};
    const at = new Date(w.fetchedAt || Date.now()), hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    if (w.mine) {$('weatherLine').textContent = `Weather (your choice): ${window.GameWeather.describe(w)}${weather.real ? ` · the real weather at Haarklous plass: ${window.GameWeather.describe(weather.real)}` : ''}`;return;}// (issue #262: My choice)
    $('weatherLine').innerHTML = `Weather now at Haarklous plass: ${window.GameWeather.describe(w)} · data from <a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>), fetched ${hhmm}`;
    if (!weather.shown) {weather.shown = true;notice(`Real weather: ${window.GameWeather.describe(w)} (MET Norway)`, 5);}
  }
  const weather = window.GameWeather.create({T, url: WEATHER_URL, onChange: w => applyWeather(w)});scene.add(weather.group);weather.load();
  // Ice skating and ice hockey (issue #227, game-ice.js): rinks and frozen ponds from the map; the real weather says when there is ice.
  const ice = window.GameIce && window.IceRules && window.SPORTS ? window.GameIce.create({T, lib, world, nightLights, audio, store: window.localStorage, notice: (t, s) => notice(t, s), earn: (a, w) => earn(a, w), markBadge: id => markBadge(id),
    lobby: () => mp ? [...mp.remotes.values()] : [], mySlot: () => mySeat(), now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), weather: () => weather.state, onSolids: (k, l, on) => iceSolids(l, on), onFloors: (k, l, on) => iceFloors(k, l, on),
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'skate';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}}) : null;
  // By and in the water (issue #253, game-water.js): Sognsvann (the lap, swimming, the grill places), Tøyenbadet and Frognerbadet, fishing.
  const water = window.GameWater && window.WaterFun && window.WATER ? window.GameWater.create({T, lib, world, scene, audio, store: window.localStorage, notice: (t, s) => notice(t, s), earn: (a, w) => earn(a, w), markBadge: id => markBadge(id),
    lobby: () => mp ? [...mp.remotes.values()] : [], now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), cond: () => seasons ? seasons.cond : null, player: () => player, place: (x, z, yaw, y) => place(x, z, yaw, y),
    onSolids: (k, l, on) => iceSolids(l, on), onFloors: (k, l, on) => iceFloors(k, l, on), places: () => places, kr: v => KR(v), waypoint: (x, s) => wpTo(world.toWorld(x, s)),
    pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, hasBag: id => (wallet.bag[id] || 0) > 0, takeBag: id => {wallet.take(id);walletT = 4;}, addBag: id => {wallet.add(id);walletT = 6;}, eat: s => {drunk = Math.max(0, drunk - s);},
    stamina: () => fitGym && fitGym.state ? +fitGym.state.sta || 0 : 0,// your stamina from the gyms (issue #260, 0..1): a longer crawl, longer in cold water
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'water';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}}) : null;
  // The Bygdøy museums, the Vigeland statue hunt, Ekebergparken (issue #255, game-museums.js): tickets and stamp cards, posing like a statue, the sculpture trail, the window table.
  const museums = window.GameMuseums && window.Museums && window.MUSEUMS ? window.GameMuseums.create({T, lib, world, scene, audio, store: window.localStorage, notice: (t, s) => notice(t, s), markBadge: id => markBadge(id),
    now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), player: () => player, place: (x, z, yaw, y) => place(x, z, yaw, y), kr: v => KR(v),
    pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, eat: s => {drunk = Math.max(0, drunk - s);},
    onSolids: (k, l, on) => world.west && world.west.onSolids ? world.west.onSolids(k, l, on) : iceSolids(l, on), onFloors: (k, l, on) => world.west && world.west.onFloors ? world.west.onFloors(k, l, on) : iceFloors(k, l, on),
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'museum';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}}) : null;
  // IKEA Furuset (issue #313, idea 41, game-ikea.js): the real store at Strømsveien 303 in the east map; walk in, buy furniture at the tills.
  const ikea = window.GameIkea && window.IkeaStore && window.IKEA_FURUSET ? window.GameIkea.create({T, lib, world, scene, notice: (t, s) => notice(t, s), player: () => player, furnish: () => furnish, kr: v => KR(v), sfx: n => audio.sfx(n),
    onSolids: (k, l, on) => world.west && world.west.onSolids ? world.west.onSolids(k, l, on) : iceSolids(l, on), onFloors: (k, l, on) => world.west && world.west.onFloors ? world.west.onFloors(k, l, on) : iceFloors(k, l, on)}) : null;
  // Ground: the building site's soil (it changes as the machines dig), the paved paintball yard, the terrain elsewhere.
  const siteField = SITE_DATA && window.GameSite ? window.GameSite.fieldFor(SITE_DATA, world) : null;
  const pbCtx = {};// filled in below, once the player, camera and lobby exist
  const pbRules = PB_DATA && window.GamePaintball ? new window.GamePaintball.Rules(PB_DATA, pbCtx) : null;
  let fornebu = null;// Fornebu: the drag strip, drift school and stunt ground (issue #250, game-fornebu.js; made below)
  function groundAt(x, z, y) {
    if (fornebu && y !== undefined) {const g = fornebu.groundAt(x, z);if (g !== null) return g;}// the drag strip and the stunt ramps (issue #250)
    if (cc && y !== undefined) {const g = cc.groundAt(x, z, y);if (g !== null) return g;}// Construction City's garage floors and ramps (vehicles give their height)
    if (kayak) {const g = kayak.groundAt(x, z, y);if (g !== null) return g;}// bridge decks over Akerselva (a vehicle well under one rides on under it, issue #147)
    if (world.bridges && y !== undefined) {const g = world.bridges.groundAt(x, z, y);if (g !== null) return g;}// road bridges (issue #139): on the deck or under it, by the height given
    if (world.west && y !== undefined) {const g = world.west.deckAt(x, z, y);if (g !== null) return g;}// the west's bridge decks (issue #219)
    return terrainAt(x, z);
  }
  // The ground without the bridge decks: walking has the decks as floors of their own, so you also walk under them (issue #64).
  function terrainAt(x, z) {
    if (siteField) {const y = siteField.surface(x, z);if (y !== null) return y;}
    if (pbRules) {const y = pbRules.ground(x, z);if (y !== null) return y;}
    for (const g of gyms) {const y = g.ground(x, z);if (y !== null) return y;}// the climbing halls' floors (the terrain model rises through the buildings)
    if (museums) {const y = museums.groundAt(x, z);if (y !== null) return y;}// the Kon-Tiki hall, cut into its slope (issue #303)
    return world.heightWorld(x, z);
  }
  // Inside a catacomb mausoleum the ground is not walked on: its door threshold, landing and stair take over (far below = no floor).
  // Under Construction City, its entrance aprons and the top of its garage ramp the building's own floors take over too.
  const floorsOver = ground => world.terrainFloors().map(f => ({...f, height: p => (catacomb && catacomb.cutsGround(p.x, p.z)) || (tunnels && tunnels.cutsGround(p.x, p.z)) || (cc && cc.cutsGround(p.x, p.z)) || (transit && transit.cutsGround(p.x, p.z)) || (mgl && mgl.cutsGround(p.x, p.z)) ? -1e4 : ground(p.x, p.z)}));
  // Vehicles have Akerselva's bridge decks as floors of their own over the ground (issue #147: a bike rides on under a bridge
  // along the turvei), as walking has since issue #64.
  const walkGroundFloors = floorsOver(terrainAt), groundFloors = [...(kayak ? kayak.bridges.map(b => b.floor) : []), ...walkGroundFloors];
  // Oslo city bike docks (issue #57) at their real places, from the operator's open data: posts and a totem with the name.
  const rides = window.GameRentals && window.RIDES ? window.GameRentals.create({T, lib, audio, data: window.RIDES, toWorld: world.toWorld, heightAt: groundAt}) : null;
  if (rides) scene.add(rides.group);
  // KIWI Storgata (issue #65): the regulars outside Kiwi Storgata 33, Sopp-Sigvald the mushroom wizard on the corner, and Rolf on a
  // bench at Schous plass (OSM-free spot beside the footway, 11 m from the table tennis table), facing the table.
  const storgataShop = shops.shops.find(sh => sh.id === 'kiwi-storgata');
  const storgata = storgataShop && window.GameStorgata ? window.GameStorgata.create({T, lib, avatars: window.GameAvatars.create({T, lib}), world, groundAt, front: storgataShop.local, root: view, audio,
    rolf: (() => {const p = world.toWorld(-909.5, 1763.5), t = world.toWorld(-901.5, 1771.5);return {x: p.x, z: p.z, yaw: Math.atan2(-(t.x - p.x), -(t.z - p.z))};})()}) : null;
  if (storgata) scene.add(storgata.group);
  // Sopp-Sigvald's magic (GameMagic): the powers you have learned, mana and cooldowns; the particles and the light orb.
  const magic = new window.GameMagic.Magic(storgata ? Object.keys(storgata.state.powers) : []), fx = window.GameMagic.effects({T, scene});
  let magicKick = 0, questWp = null;// the blink's short widening of the view; the waypoint a quest set
  window.addEventListener('haarklous-progress', () => {if (!storgata) return;magic.known = new Set();magic.sel = null;for (const id of Object.keys(storgata.state.powers)) magic.learn(id);if (!magic.knows('orb')) {magic.orb = false;fx.orb.on = false;}});
  // Job signs (issue #56) beside the doors of Joker and Kiwi; □ there opens the jobs phone. Their doors are delivery pickups too.
  const JOB_SIGNS = shops.shops.filter(sh => sh.jobs !== false).map(sh => {
    const L = sh.local, at = (a, b) => world.toWorld(L.P0[0] + L.u[0] * a + L.n[0] * b, L.P0[1] + L.u[1] * a + L.n[1] * b), door = L.W - 2;
    const p = at(door - 2.3, -1.3), q = at(door - 2.3, -.3), pick = world.toLocal(at(door, -1.4).x, at(door, -1.4).z);
    return {shop: sh, x: p.x, z: p.z, yaw: Math.atan2(-(q.x - p.x), -(q.z - p.z)), pickup: {name: sh.name, kind: 'shop', shop: true, x: pick.x, s: pick.s}};
  });
  // Licences (issue #59): signs at the three test places (world x, z and the way the board faces). The driving school is
  // Soria Moria Trafikkskole (OSM node 6757226536) on Krebs' gate by Vogts gate; the flight school stands beside the sport
  // plane at the airstrip; the site office's sign is outside the construction site's north gate.
  const LIC_SIGNS = (() => {const w = (x, s) => world.toWorld(x, s), a = w(-624.4, 35.5), b = w(-624.4 + .33, 35.5 - .94), c = w(-128.5, 367), d = w(-128.5, 366);
    return {school: {...a, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) + Math.PI}, site: {...c, yaw: Math.atan2(-(d.x - c.x), -(d.z - c.z)) + Math.PI}, airfield: {x: -123.3, z: 6.2, yaw: .5236 + Math.PI / 2}};})();
  const signObstacles = [...JOB_SIGNS, ...Object.values(LIC_SIGNS)].map(j => {const y = groundAt(j.x, j.z);return {points: [[-.5, -.15], [.5, -.15], [.5, .15], [-.5, .15]].map(([a, b]) => ({x: j.x + Math.cos(j.yaw) * a + Math.sin(j.yaw) * b, z: j.z - Math.sin(j.yaw) * a + Math.cos(j.yaw) * b})), minY: y - .3, maxY: y + 2.2, kind: 'sign'};});
  // Prop hunt (issue #124): hide and seek at three real places; the things standing there are solids from the start.
  const phCtx = {toWorld: world.toWorld, toLocal: world.toLocal, ground: world.heightWorld,
    headingToYaw: h => {const dx = Math.sin(h), ds = Math.cos(h), wx = dx * Math.cos(theta) + ds * Math.sin(theta), wz = -dx * Math.sin(theta) + ds * Math.cos(theta);return Math.atan2(-wx, -wz);}};
  const phRules = window.GameProphunt && window.PROPHUNT ? new window.GameProphunt.Rules(window.PROPHUNT, phCtx) : null;let prophunt = null;
  const extraObstacles = [...(phRules ? window.GameProphunt.obstacles(phRules, world.heightWorld) : []), ...(siteField ? window.GameSite.fenceObstacles(siteField, groundAt) : []), ...(pbRules ? pbRules.obstacles : []), ...(catacomb ? catacomb.obstacles : []), ...(tunnels ? tunnels.obstacles : []), ...(rides ? rides.obstacles : []), ...signObstacles, ...(storgata ? storgata.obstacles : [])];
  const staticObstacles = [...apt.obstacles, ...towers.flatMap(towerObstacles), ...worldSolids(), ...(homes ? homes.obstacles : []), ...fire.obstacles, ...stash.obstacles, ...shops.obstacles, ...sculpture.obstacles, ...oksen.obstacles, ...gyms.flatMap(g => g.obstacles), ...extraObstacles, ...landmarks.obstacles, ...(grefsen ? grefsen.obstacles : []), ...(skijump ? skijump.obstacles : []), ...(ski ? ski.obstacles : [])];
  const walkFloors = [...apt.floors, ...towers.flatMap(towerFloors), ...(homes ? homes.floors : []), ...shops.floors, ...sculpture.floors, ...oksen.floors, ...landmarks.floors, ...(grefsen ? grefsen.floors : []), ...(skijump ? skijump.floors : []), ...(ski ? ski.floors : []), ...gyms.flatMap(g => g.floors), ...(catacomb ? catacomb.floors : []), ...(tunnels ? tunnels.floors : []), ...walkGroundFloors];
  staticObstacles.push(...grl.flatMap(m => m.obstacles || []));walkFloors.unshift(...grl.flatMap(m => m.floors || []), ...(kayak ? kayak.bridges.map(b => b.floor) : []));
  // Road bridges (issue #139): each deck is a floor of its own over the ground (you walk on it and under it); its parapets, its
  // underside and its piers are solids, for vehicles too.
  const RB = world.bridges;if (RB) {walkFloors.unshift(...RB.floors);staticObstacles.push(...RB.obstacles);}
  const walkWorld = collision.createWorld({floors: walkFloors, obstacles: staticObstacles, radius: .18, clearance: .08});
  // The west of Oslo (issue #192, west-world.js): each tile's solids come and go with the tile, in every walking and vehicle world.
  const westSolids = new Map(), westFloors = new Map();
  if (world.west) {
    // (a west flat's rooms are hollowed out of its building, issue #219: homes.cityVoids('west:<tile>:<i>'))
    const hollowed = list => homes ? list.map(o => o.bid && homes.cityVoids(o.bid) ? {...o, voids: homes.cityVoids(o.bid)} : o) : list;
    for (const {k, list} of world.west.solids()) {const L = hollowed(list);westSolids.set(k, L);collision.addStatic(walkWorld, L);}
    world.west.onSolids = (k, list, on) => {const ws = [walkWorld, ...vehicleWorlds.values()], L = on ? hollowed(list) : westSolids.get(k);if (on) westSolids.set(k, L);else westSolids.delete(k);if (L) for (const w of ws) (on ? collision.addStatic : collision.removeStatic)(w, L);};
    // Bridge decks (issue #219): each built tile's decks are floors of their own in every world (you walk on them and under them).
    world.west.onFloors = (k, list, on) => {
      const old = westFloors.get(k);if (old) {for (const [w, h] of old.H) collision.removeFloors(w, h);westFloors.delete(k);}
      if (on) {const H = new Map();for (const w of [walkWorld, ...vehicleWorlds.values()]) H.set(w, collision.addFloors(w, list));westFloors.set(k, {list, H});}
    };
  }
  const vehicleWorlds = new Map();
  // Solids of modules that come and go (issue #259: your furniture, the garage's doors), in the walking world and every vehicle world.
  const modSolids = new Map();
  function setModSolids(key, list) {
    const ws = [walkWorld, ...vehicleWorlds.values()], old = modSolids.get(key);if (old) for (const w of ws) collision.removeStatic(w, old);
    if (list && list.length) {modSolids.set(key, list);for (const w of ws) collision.addStatic(w, list);} else modSolids.delete(key);
  }
  // The ice rinks' huts and hockey boards are solids, the ice a floor, while a rink is built near you (issue #227).
  const iceFloorH = new Map();
  function iceSolids(list, on) {(on ? collision.addStatic : collision.removeStatic)(walkWorld, list);}
  function iceFloors(k, list, on) {const old = iceFloorH.get(k);if (old) {collision.removeFloors(walkWorld, old);iceFloorH.delete(k);}if (on) iceFloorH.set(k, collision.addFloors(walkWorld, list));}
  if (world.west) for (const A of world.west.tiles) if (A.level === 2 && A.deckFloors) world.west.onFloors(A.k, A.deckFloors, true);// (tiles built before this)
  let mp = null;// the lobby (GameMultiplayer, made further down); declared here because updateDynamic() reads it at start-up
  let vehicleBlockers = null, fleet = null;// the other vehicles' footprints from the last updateDynamic(); the parked vehicles (issue #113)
  let vehicleSolids = null;// the vehicle worlds' static solids, packed (walk-collision.js packSolids)
  let vehicleBase = null;// the vehicle worlds' shared floors, floor edges and grids (walk-collision.js worldBase, issue #272)
  function worldFor(r) {
    const key = r.toFixed(2);
    if (!vehicleWorlds.has(key)) {
      // (the solids are packed once and shared by every vehicle world while they are the same, issue #242)
      const list = [...(RB ? RB.obstacles : []), ...grl.flatMap(m => m.obstacles || []), ...landmarks.obstacles, ...landmarks.vehicleObstacles, ...(grefsen ? grefsen.obstacles : []), ...(skijump ? skijump.obstacles : []), ...(ski ? ski.obstacles : []), ...world.obstacles(), ...towers.flatMap(towerObstacles), ...fire.obstacles, ...shops.obstacles, ...sculpture.obstacles, ...oksen.obstacles, ...gyms.flatMap(g => g.obstacles), ...extraObstacles, ...(catacomb ? catacomb.vehicleObstacles : [])];
      vehicleSolids = collision.packSolids(list, vehicleSolids);
      // (one base for every vehicle world: the floors and their edges made once; two grids, up to 1.25 m and up to 7 m, issue #272)
      if (!vehicleBase && collision.worldBase) vehicleBase = collision.worldBase([...(cc ? cc.vehicleFloors : []), ...(RB ? RB.floors : []), ...groundFloors]);
      const w = collision.createWorld({floors: vehicleBase ? [] : [...(cc ? cc.vehicleFloors : []), ...(RB ? RB.floors : []), ...groundFloors], base: vehicleBase, gridPad: r <= 1.25 ? 2.05 : r <= 7 ? 7.8 : 0, obstacles: vehicleSolids, radius: r, clearance: .08});
      // A world made during play (e.g. the bike's on its first ride) gets the other vehicles at once, not one update later.
      if (vehicleBlockers) collision.setDynamic(w, vehicleBlockers);
      for (const list of westSolids.values()) collision.addStatic(w, list);
      for (const list of modSolids.values()) collision.addStatic(w, list);
      for (const e of westFloors.values()) e.H.set(w, collision.addFloors(w, e.list));
      if (fleet) fleet.applyLayer([w]);
      vehicleWorlds.set(key, w);
    }
    return vehicleWorlds.get(key);
  }
  const doors = [...apt.doors, ...towers.flatMap(t => t.stair.doors), ...(rathkes ? rathkes.doors : []), ...(police ? police.doors : []), ...(homes ? homes.doors : [])];
  const shootTargets = [];[apt.group, ownStair.group].forEach(g => g.traverse(o => {if (o.isMesh && !(o.material.transparent) && o.visible) shootTargets.push(o);}));
  const interactables = [];[apt.group, ...towers.map(t => t.stair.group)].forEach(g => g.traverse(o => {if (o.isMesh && (o.userData.doorId || o.userData.lockedDoor)) interactables.push(o);}));
  apt.drinks.forEach(d => d.object.traverse(o => {if (o.isMesh) {o.userData.drink = d;interactables.push(o);}}));
  // The neighbours' stair towers never move: their walls, stairs and rails become one mesh per material for all of them (issue #242).
  {const sg = new T.Group();sg.name = 'Stair towers (merged)';scene.add(sg);lib.mergeInto(sg, towers.filter(t => !t.own).map(t => t.stair.group));}
  interactables.push(...stash.hitboxes, ...shops.hitboxes, ...gyms.flatMap(g => g.hitboxes), ...(storgata ? storgata.hitboxes : []));
  interactables.push(...grl.flatMap(m => m.hitboxes || []), ...(homes ? homes.hitboxes : []));
  // Beds and your spawn point (issue #185, game-beds.js). A flat's bed counts as yours once the server's list says so.
  const beds = window.GameBeds ? window.GameBeds.create({root: view, apartment: window.APARTMENT, rathkes, homes, mine: () => account.user && homeReg.known === homeReg.uid ? homeReg.mine : undefined}) : null;

  // ---------- Vehicles ----------
  const toWorld = world.toWorld, heightAt = groundAt;
  const localHeadingToYaw = h => {const dx = Math.sin(h), ds = Math.cos(h), wx = dx * Math.cos(theta) + ds * Math.sin(theta), wz = -dx * Math.sin(theta) + ds * Math.cos(theta);return Math.atan2(-wx, -wz);};
  const VH = window.GameVehicles.create({T, lib, audio, heightAt, collision, worldFor});
  // Drifting (issue #196, game-drift.js): tyre smoke and skid marks, and the road's grip from the weather (and snow lying on the ground).
  const DRIFT = window.GameDrift, driftFx = DRIFT ? DRIFT.createFx({T, scene, heightAt, viewHeight: () => renderer.domElement.height}) : null, driftScore = DRIFT ? new DRIFT.Scorer() : null;
  if (DRIFT) {VH.hooks.fx = driftFx;VH.hooks.grip = () => DRIFT.surfaceGrip(weather.state, light ? light.snow : 0);}// snow lying on the ground (game-light.js) grips less
  const vehicles = [];
  D.vehicles.cars.forEach(c => {const p = toWorld(c.x, c.s);vehicles.push(new VH.Car(p.x, p.z, localHeadingToYaw(c.heading), c.model));});
  {const p = toWorld(D.vehicles.motorcycle.x, D.vehicles.motorcycle.s);vehicles.push(new VH.Motorcycle(p.x, p.z, Math.PI / 2 + .3));}
  {const p = toWorld(D.vehicles.excavator.x, D.vehicles.excavator.s);const ex = new VH.Excavator(p.x, p.z, -.4);vehicles.push(ex);}
  // Aircraft: the helicopter on the grass beside Haarklous plass, the sport plane at the north end of the long grass strip in
  // Torshovdalen (about 280 m clear, nose pointing down the strip).
  const AC = window.GameAircraft.create({T, lib, audio, heightAt, collision, worldFor});
  const AIR = {heli: {x: 26, z: 14, yaw: .6}, plane: {x: -116.5, z: 0, yaw: .5236}};
  const heli = new AC.Helicopter(AIR.heli.x, AIR.heli.z, AIR.heli.yaw), plane = new AC.Plane(AIR.plane.x, AIR.plane.z, AIR.plane.yaw);
  heli.onCrash = plane.onCrash = a => {if (player.vehicle === a) notice('Crashed! The aircraft is put back on its pad in a moment.', 3);};
  vehicles.push(heli, plane);
  const drone = new AC.Drone();
  // The skydivers' landing target (issue #58, badge "On target"): a painted circle on the grass, 180 m down the airstrip.
  const SKY_TARGET = {x: AIR.plane.x - Math.sin(AIR.plane.yaw) * 180, z: AIR.plane.z - Math.cos(AIR.plane.yaw) * 180};
  {
    const R = 10.5, c = document.createElement('canvas');c.width = c.height = 256;const g = c.getContext('2d');
    for (const [r, col] of [[10.5, '#ff6d00'], [9.7, '#f4f4f4'], [5, '#ff6d00'], [4.2, '#f4f4f4'], [1.5, '#e53935']]) {g.fillStyle = col;g.beginPath();g.arc(128, 128, r / R * 127, 0, Math.PI * 2);g.fill();}
    const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 4;
    // A small grid laid on the ground (it follows the slope) with the circle cut out by alphaTest.
    const geo = new T.PlaneGeometry(2 * R, 2 * R, 14, 14);geo.rotateX(-Math.PI / 2);const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {const x = SKY_TARGET.x + pos.getX(i), z = SKY_TARGET.z + pos.getZ(i);pos.setXYZ(i, x, groundAt(x, z) + .05, z);}
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, new T.MeshLambertMaterial({map: tex, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
    m.name = 'Skydiving target';m.receiveShadow = true;scene.add(m);
  }
  // More parked cars and motorcycles along the streets within about 330 m. Generated deterministically (seeded random,
  // same checks), so in multiplayer every player has the same vehicles with the same numbers.
  {
    let seed = 1707;const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const kinds = ['residential', 'tertiary', 'secondary', 'unclassified', 'service', 'living_street'], roads = D.roads.filter(r => kinds.includes(r.k));
    const segs = roads.flatMap((r, ri) => {const o = [];for (let k = 0; k + 3 < r.p.length; k += 2) o.push({ri, w: r.w, a: [r.p[k], r.p[k + 1]], b: [r.p[k + 2], r.p[k + 3]]});return o;});
    const segDist = (p, s) => {const dx = s.b[0] - s.a[0], ds = s.b[1] - s.a[1], L = dx * dx + ds * ds || 1, t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * ds) / L));return Math.hypot(p[0] - s.a[0] - dx * t, p[1] - s.a[1] - ds * t);};
    const runway = {a: [AIR.plane.x, AIR.plane.z], b: [AIR.plane.x - Math.sin(AIR.plane.yaw) * 280, AIR.plane.z - Math.cos(AIR.plane.yaw) * 280]};
    const keep = [{x: AIR.heli.x, z: AIR.heli.z, r: 14}, {x: FIRE_POS.x, z: FIRE_POS.z, r: 9}, ...vehicles.map(v => ({x: v.x, z: v.z, r: 7})), ...(rides ? rides.keepOut : [])];
    const w = worldFor(1.25), bikeColors = [0x16171a, 0x9e1b20, 0xa9afb5, 0x1f3a63, 0xe9e9e4, 0x56657c];let cars = 0, bikes = 0;
    for (const s of segs) {
      const dx = s.b[0] - s.a[0], ds = s.b[1] - s.a[1], L = Math.hypot(dx, ds);if (L < 20) continue;
      for (let t = 9 + rnd() * 10; t < L - 9 && cars + bikes < 32; t += 26 + rnd() * 16) {
        const side = rnd() < .5 ? 1 : -1, ux = dx / L, us = ds / L, off = s.w / 2 + 1.25;
        const lp = [s.a[0] + ux * t - us * off * side, s.a[1] + us * t + ux * off * side];if (Math.hypot(lp[0], lp[1]) > 330) continue;
        if (segs.some(o => o.ri !== s.ri && segDist(lp, o) < 10)) continue;
        const p = toWorld(lp[0], lp[1]), h = heightAt(p.x, p.z);
        if (keep.some(k => Math.hypot(k.x - p.x, k.z - p.z) < k.r) || segDist([p.x, p.z], runway) < 12) continue;
        const yaw = localHeadingToYaw(Math.atan2(ux * side, us * side)), f = {x: -Math.sin(yaw), z: -Math.cos(yaw)};
        if (Math.abs(heightAt(p.x + f.x * 2, p.z + f.z * 2) - heightAt(p.x - f.x * 2, p.z - f.z * 2)) > 1.1) continue;
        if (!collision.canStand(w, p, 1.4, h) || !collision.canStand(w, {x: p.x + f.x * 1.6, z: p.z + f.z * 1.6}, 1.4, h) || !collision.canStand(w, {x: p.x - f.x * 1.6, z: p.z - f.z * 1.6}, 1.4, h)) continue;
        const bike = bikes < 7 && (cars + bikes) % 4 === 3, v = bike ? new VH.Motorcycle(p.x, p.z, yaw + .25, bikeColors[bikes % bikeColors.length]) : new VH.Car(p.x, p.z, yaw, Math.floor(rnd() * 7));
        if (bike) bikes++;else cars++;vehicles.push(v);keep.push({x: p.x, z: p.z, r: 7});
      }
    }
  }
  const dirtPiles = [];
  const pile = (x, z, r) => {const m = new T.Mesh(new T.ConeGeometry(r, r * .7, 14), lib.concrete(0x6b5541));m.position.set(x, heightAt(x, z) + r * .3, z);m.castShadow = m.receiveShadow = true;scene.add(m);dirtPiles.push(m);};
  // The construction site's machines come after the street vehicles, so the older vehicle numbers stay the same online.
  // Soil a machine puts down outside the site makes a heap like the street excavator's (a cone of that volume).
  let spilled = 0;
  const site = siteField && window.SiteModels ? window.GameSite.create({T, lib, audio, VH, models: window.SiteModels.create({T, lib}), data: SITE_DATA, world, field: siteField, groundAt, surfaceAt: world.surfaceAt,
    onSpill: (x, z, vol) => {spilled += vol;if (spilled < .4) return;pile(x, z, Math.max(.4, Math.min(2.2, Math.cbrt(spilled * 3 / (Math.PI * .7)))));spilled = 0;}}) : null;
  if (site) {scene.add(site.group);vehicles.push(...site.machines);for (const l of site.loads) l.home = l.p.clone();}
  // Skydiving (issue #22): the Cessna 208 Caravan jump plane beside the airstrip, flown by a player with up to 12 jumpers.
  AIR.jump = {x: -107.6, z: -16.7, yaw: .5236};
  const caravan = new AC.JumpPlane(AIR.jump.x, AIR.jump.z, AIR.jump.yaw);vehicles.push(caravan);
  // Ten more helicopters on helipads in parks all over the city (issue #126). The pads are planned here, so the parked cars,
  // scooters and bikes below keep off them; the helicopters themselves come after every older vehicle (their numbers stay).
  const HELIPADS = (() => {
    if (!window.GameHelipads) return [];
    const areas = [...D.areas, ...PLAN_DISTRICTS.flatMap(d => d.areas)], wR = worldFor(7), local = (x, z) => world.toLocal(x, z);
    const water = [...areas.filter(a => a.k === 'water').map(a => a.o), ...PLAN_DISTRICTS.flatMap(d => d.sea)];
    const clear = [...vehicles.map(v => ({...local(v.x, v.z), r: 20})), {...local(AIR.heli.x, AIR.heli.z), r: 200}, {...local(SKY_TARGET.x, SKY_TARGET.z), r: 30}, ...(rides ? rides.keepOut.map(k => ({...local(k.x, k.z), r: k.r + 12})) : []),
      ...JOB_SIGNS.map(j => ({...local(j.x, j.z), r: 12})), ...Object.values(LIC_SIGNS).map(j => ({...local(j.x, j.z), r: 12})), ...(mgl ? mgl.keepClear().map(k => ({...local(k.x, k.z), r: k.r + 10})) : [])];
    return window.GameHelipads.plan({areas, water, clear, ok: (x, s) => {
      const p = toWorld(x, s), h = heightAt(p.x, p.z);
      if (cc && cc.cutsGround(p.x, p.z)) return false;
      if (transit && transit.keepClear(p.x, p.z, 7, 0)) return false;
      for (let k = 0; k < 8; k++) {const a = k * Math.PI / 4;if (Math.abs(heightAt(p.x + Math.sin(a) * 6, p.z + Math.cos(a) * 6) - h) > .7) return false;}
      return collision.canStand(wR, p, 4, h, true);// nothing within 7 m up to 4 m high: the rotor (4.6 m) and the tail stay clear
    }}).map(q => ({...q, ...toWorld(q.x, q.s)}));
  })();
  {// The painted pads: a disc laid on the ground (it follows the slope), lifted a little against flicker.
    const tex = HELIPADS.length ? new T.CanvasTexture(window.GameHelipads.padTexture(document)) : null;if (tex) {tex.colorSpace = T.SRGBColorSpace;tex.anisotropy = 4;}
    const mat = tex && new T.MeshLambertMaterial({map: tex, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
    for (const p of HELIPADS) {
      const R = 6.5, geo = new T.PlaneGeometry(2 * R, 2 * R, 10, 10);geo.rotateX(-Math.PI / 2);const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {const x = p.x + pos.getX(i), z = p.z + pos.getZ(i);pos.setXYZ(i, x, groundAt(x, z) + .05, z);}
      geo.computeVertexNormals();const m = new T.Mesh(geo, mat);m.name = `Helipad ${p.area}`;m.receiveShadow = true;scene.add(m);
    }
  }
  // City bikes in the docks and e-scooters on the pavements (issue #57), after every older vehicle so their numbers stay.
  // The scooters' places are seeded and checked the same way on every computer, so the lobby agrees on them.
  if (rides) {
    const RV = rides.vehicles(VH);vehicles.push(...RV.bikes);
    const w = worldFor(.6), taken = vehicles.map(v => ({x: v.x, z: v.z, r: 4})).concat(rides.keepOut, HELIPADS.map(p => ({x: p.x, z: p.z, r: 12})));
    const regions = [{count: 26, inside: (x, s) => Math.hypot(x, s) < 520}, {count: 22, inside: (x, s) => x > -1250 && x < -350 && s > 880 && s < 2000}];
    const spots = window.GameRentals.scooterSpots({roads: [...D.roads, ...PLAN_DISTRICTS.flatMap(d => d.roads)], regions, ok: (x, s) => {
      const p = toWorld(x, s);if (taken.some(k => Math.hypot(k.x - p.x, k.z - p.z) < k.r)) return false;
      const y = heightAt(p.x, p.z);return collision.canStand(w, p, 1.4, y) && collision.canStand(w, {x: p.x + .5, z: p.z}, 1.4, y) && collision.canStand(w, {x: p.x - .5, z: p.z}, 1.4, y);}});
    vehicles.push(...RV.placeScooters(spots));
  }
  // Licences (issue #59): the driving school's car and motorcycle on Krebs' gate by Soria Moria Trafikkskole, after every older
  // vehicle so their numbers stay the same online. Anybody with the licence may drive them; during your own test they are yours.
  const GL = window.GameLicences, schoolAt = (p, q) => {const a = toWorld(p[0], p[1]);return {...a, yaw: localHeadingToYaw(Math.atan2(q[0] - p[0], q[1] - p[1]))};};
  const schoolCar = (() => {const c = GL.COURSES.road, a = schoolAt(c.start, c.gates[0].p), v = new VH.Car(a.x, a.z, a.yaw, 3);v.name = 'driving school car';v.schoolOf = 'B';return v;})();
  const schoolBike = (() => {const c = GL.COURSES.road, a = schoolAt([-646.6, 34.7], c.gates[0].p), v = new VH.Motorcycle(a.x, a.z, a.yaw, 0xd0d4d8);v.name = 'driving school motorcycle';v.schoolOf = 'A';return v;})();
  {// A roof sign on the school car, SKOLE to the front and the back (beside where a taxi sign would go).
    const c = document.createElement('canvas');c.width = 256;c.height = 80;const k = c.getContext('2d');k.fillStyle = '#f7f7f2';k.fillRect(0, 0, 256, 80);k.fillStyle = '#c62828';k.font = 'bold 56px system-ui, Arial';k.textAlign = 'center';k.textBaseline = 'middle';k.fillText('SKOLE', 128, 43);
    const x = new T.CanvasTexture(c);x.colorSpace = T.SRGBColorSpace;const end = new T.MeshStandardMaterial({map: x, roughness: .5}), plain = new T.MeshStandardMaterial({color: 0xf7f7f2, roughness: .5});
    const m = new T.Mesh(new T.BoxGeometry(.56, .18, .16), [plain, plain, plain, plain, end, end]);m.position.set(0, 1.53, .2);m.castShadow = true;schoolCar.group.add(m);
  }
  vehicles.push(schoolCar, schoolBike);
  // Construction City's garage (issue #85): eight cars you can drive out up the ramp, after every older vehicle (their numbers stay).
  if (cc) cc.driveSpots.forEach((sp, i) => {const v = new VH.Car(sp.x, sp.z, sp.yaw, i % 4);v.y = sp.y;v.groundPrev = undefined;v.place();vehicles.push(v);});
  // Cars all over the city (issue #105): two or so in every 300 m square of every part of town, by the kerb or in a car park.
  // After every older vehicle, so their numbers stay the same online; seeded and checked the same way on every computer.
  const cityCars = [];
  if (window.GameCityCars) {
    const w = worldFor(1.25), areas = [...D.areas, ...PLAN_DISTRICTS.flatMap(d => d.areas)], local = v => world.toLocal(v.x, v.z);
    // Keep free: the old street cars' part of town, every vehicle that is there already, the docks, and the driving test's route.
    const clear = [{x: 0, s: 0, r: 300}, ...vehicles.map(v => ({...local(v), r: 9})), ...HELIPADS.map(p => ({x: p.x, s: p.s, r: 14})),...(rides ? rides.keepOut.map(k => ({...local(k), r: k.r + 3})) : [])];
    {const g = [GL.COURSES.road.start, ...GL.COURSES.road.gates.map(q => q.p)];for (let i = 0; i + 1 < g.length; i++) {const n = Math.ceil(Math.hypot(g[i + 1][0] - g[i][0], g[i + 1][1] - g[i][1]) / 5);for (let k = 0; k <= n; k++) clear.push({x: g[i][0] + (g[i + 1][0] - g[i][0]) * k / n, s: g[i][1] + (g[i + 1][1] - g[i][1]) * k / n, r: 8});}}
    const spots = window.GameCityCars.plan({roads: [...D.roads, ...PLAN_DISTRICTS.flatMap(d => d.roads)], lots: areas.filter(a => a.k === 'parking').map(a => a.o),
      water: [...areas.filter(a => a.k === 'water').map(a => a.o), ...PLAN_DISTRICTS.flatMap(d => d.sea)], rects: window.Surroundings.walkRects(D.terrain.half, world.playHalf, PLAN_DISTRICTS), clear,
      ok: c => {
        const p = toWorld(c.x, c.s), h = heightAt(p.x, p.z), yaw = localHeadingToYaw(c.heading), f = {x: -Math.sin(yaw), z: -Math.cos(yaw)};c.at = p;c.yaw = yaw;
        if ((cc && cc.cutsGround(p.x, p.z)) || (RB && RB.over(p.x, p.z))) return false;// (not on or under a road bridge, issue #139)
        if (world.passageAt && world.passageAt(p.x, p.z)) return false;// (not in a street's passage through a building, issue #231)
        if (Math.abs(heightAt(p.x + f.x * 2, p.z + f.z * 2) - heightAt(p.x - f.x * 2, p.z - f.z * 2)) > .9) return false;
        return [0, 1.6, -1.6].every(k => collision.canStand(w, {x: p.x + f.x * k, z: p.z + f.z * k}, 1.4, h));
      }});
    for (const c of spots) {const v = new VH.Car(c.at.x, c.at.z, c.yaw, c.model);cityCars.push(v);vehicles.push(v);}
  }
  if (transit) {// Metro, bus and tram (issue #111): a parked vehicle in a bus or tram lane moves sideways to the kerb (its number stays).
    const w = worldFor(1.25);transit.parked = {moved: 0, left: 0};
    for (const v of vehicles) {
      if (v.aircraft || v.site || v.y > heightAt(v.x, v.z) + 1) continue;
      const qs = transit.keepClear(v.x, v.z, (v.width || 1.8) / 2);if (!qs) continue;
      const q = qs.find(p => collision.canStand(w, p, 1.4, heightAt(p.x, p.z)) && !(world.passageAt && world.passageAt(p.x, p.z)) && !vehicles.some(o => o !== v && Math.hypot(o.x - p.x, o.z - p.z) < 4.5));
      if (q) {v.x = q.x;v.z = q.z;v.groundPrev = undefined;v.y = heightAt(q.x, q.z);if (v.place) v.place();transit.parked.moved++;} else transit.parked.left++;
    }
  }
  // Parked vehicles in every street (issue #113): cars, vans, taxis, lorries and motorcycles by the kerbs and in the car parks,
  // bicycles and mopeds at the bike racks, planned from the map and OpenStreetMap by tools/make-parking.cjs (parking-data.js).
  // After every older vehicle, so their numbers stay the same online; the same on every computer.
  if (window.GameFleet && window.GameParking && window.PARKING_PLAN) {
    const t0 = performance.now(), GP = window.GameParking, local = (x, z) => world.toLocal(x, z), lp = (x, z, r) => ({...local(x, z), r});
    // Left out: the ones on the helicopter pad, the firepit, the skydivers' target, a bike dock, a job or licence sign, the driving
    // test's route, the airstrip, or a vehicle that is there already.
    const clear = [lp(AIR.heli.x, AIR.heli.z, 16), ...HELIPADS.map(p => ({x: p.x, s: p.s, r: 16})),lp(FIRE_POS.x, FIRE_POS.z, 10), lp(SKY_TARGET.x, SKY_TARGET.z, 14), ...(rides ? rides.keepOut.map(k => lp(k.x, k.z, k.r + 2)) : []),
      ...JOB_SIGNS.map(j => lp(j.x, j.z, 3)), ...Object.values(LIC_SIGNS).map(j => lp(j.x, j.z, 3)), ...(mgl ? mgl.keepClear().map(k => lp(k.x, k.z, k.r)) : [])];// minigolf lanes, gates, kiosks, the bar's door (issue #114)
    // The walk-in places' doors (issue #200) are not in that list: a vehicle in front of one keeps its number but stays empty
    // (refused in ok below), so every vehicle after it keeps its number too (issue #197: PR #207 had dropped one, 9232 -> 9231).
    const placeDoors = places ? places.keepClear() : [], atDoor = q => placeDoors.some(k => Math.hypot(k.x - q.x, k.z - q.z) < k.r + (q.small ? .5 : (q.L || 4) / 2));
    const course = [GL.COURSES.road.start, ...GL.COURSES.road.gates.map(q => q.p)], lines = course.slice(1).map((q, i) => ({p: [...course[i], ...q], r: 8}));
    {const a = local(AIR.plane.x, AIR.plane.z), b = local(AIR.plane.x - Math.sin(AIR.plane.yaw) * 300, AIR.plane.z - Math.cos(AIR.plane.yaw) * 300);lines.push({p: [a.x, a.s, b.x, b.s], r: 20});}
    const taken = vehicles.flatMap(v => [].concat(v.footprint())).filter(f => f.points.length === 4).map(f => f.points.flatMap(q => {const l = local(q.x, q.z);return [l.x, l.s];}));
    const P = window.PARKING_PLAN, plan = {cars: GP.keep(GP.unpack(P.cars), {clear, lines, taken}), small: GP.keep(GP.unpack(P.small), {clear, lines, taken})};
    const wCar = worldFor(1.25), wBike = worldFor(.6);
    // The game's own check when a place first comes in sight: not in Construction City, not too steep, room round it between the
    // static solids (a car that fails keeps its number but is never drawn or in the way).
    // Every parked bicycle and moped can be ridden (issue #195): game-bikes.js gives the fleet their classes.
    const bikes = window.GameBikes ? window.GameBikes.create({T, lib, audio, VH}) : null;
    // The west of Oslo's parked vehicles (issue #219, west-parking-data.js): made with the rest, numbered after every older vehicle
    // (below); each place is checked once its west tile is built (its street surface and solids come with the tile).
    const WP = window.WEST_PARKING && world.west && window.WestTiles ? window.WEST_PARKING : null, westIx = WP ? window.WestTiles.index(window.WEST) : null;
    // (and the new map regions' after them, issue #245: MAP_PARKING_<NAME>, in the order of MapRegions.PARKING)
    const extra = WP ? [{cars: GP.unpack(WP.cars), small: GP.unpack(WP.small)}, ...(window.MapRegions ? window.MapRegions.PARKING : []).map(n => window['MAP_PARKING_' + n]).filter(Boolean).map(R => ({cars: GP.unpack(R.cars), small: GP.unpack(R.small)}))] : null;
    const ready = westIx ? (x, z) => {const l = world.toLocal(x, z), k = westIx.at(l.x, l.s);return k < 0 || world.west.level(k) === 2;} : null;
    fleet = window.GameFleet.create({T, lib, VH, scene, collision, plan, toWorld, localHeadingToYaw, heightAt, bikes, extra, ready, ok: q => {
      if ((cc && cc.cutsGround(q.x, q.z)) || (RB && RB.over(q.x, q.z))) return false;// (not on or under a road bridge, issue #139)
      if (atDoor(q)) {fleet.voidAtDoors = (fleet.voidAtDoors || 0) + 1;return false;}// in front of a shop's door: an empty number
      if (window.FornebuSport) {const l = world.toLocal(q.x, q.z);if (window.FornebuSport.keepClear(l.x, l.s)) {fleet.voidFornebu = (fleet.voidFornebu || 0) + 1;return false;}}// Fornebu's drift school lot, drag strip, stunt ground (issue #250): an empty number
      if (world.passageAt && world.passageAt(q.x, q.z)) {fleet.voidInPassages = (fleet.voidInPassages || 0) + 1;return false;}// in a street's passage through a building (issue #231): an empty number, as before
      // not in a bus or tram lane (issue #111): the bus's swept path and the car's half width (a refused place keeps its number)
      if (transit && !q.small && transit.keepClear(q.x, q.z, (q.W || 1.8) / 2, .15)) {transit.parked.fleet = (transit.parked.fleet || 0) + 1;return false;}
      const f = {x: -Math.sin(q.yaw), z: -Math.cos(q.yaw)}, r = {x: -f.z, z: f.x}, h = heightAt(q.x, q.z), a = q.L * .45, b = q.W * .45;
      if (q.small) return collision.canStand(walkWorld, q, 1, h, true);
      if (Math.abs(heightAt(q.x + f.x * a, q.z + f.z * a) - heightAt(q.x - f.x * a, q.z - f.z * a)) > q.L * .2 || Math.abs(heightAt(q.x + r.x * b, q.z + r.z * b) - heightAt(q.x - r.x * b, q.z - r.z * b)) > .45) return false;
      if (q.type === 'motorcycle') return collision.canStand(wBike, q, 1.2, h, true);
      const e = Math.max(0, q.L / 2 - 1.25), n = Math.max(1, Math.ceil(e / 1.6));
      for (let k = -n; k <= n; k++) {const p = {x: q.x + f.x * e * k / n, z: q.z + f.z * e * k / n};if (!collision.canStand(wCar, p, 1.4, heightAt(p.x, p.z), true)) return false;}
      return true;
    }});
    fleet.cars.forEach((v, k) => {v.index = vehicles.length + k;});vehicles.push(...fleet.cars);
    fleet.ms = Math.round(performance.now() - t0);
  }
  // The helicopters on the new pads (issue #126), nose a different way on each, after every older vehicle so their numbers stay.
  const helis = HELIPADS.map((p, i) => {const h = new AC.Helicopter(p.x, p.z, (i * 2.4) % (2 * Math.PI));h.pad = p;h.onCrash = heli.onCrash;return h;});
  vehicles.push(...helis);
  // Police cars (issue #140): six outside Oslo politihus and one near each of seven places round the city, by the kerb, after
  // every older vehicle so their numbers stay; the same places on every computer (nearest kerb spot that passes the checks).
  const policeCars = [];
  if (police) {
    const st = police.stationAnchor(), anchors = [...(st ? [st] : []), ...police.data.anchors], w = worldFor(1.25);
    const nearV = vehicles.filter(v => anchors.some(a => {const p = toWorld(a.x, a.s);return Math.hypot(v.x - p.x, v.z - p.z) < a.reach + 12;}));
    const places = window.GamePolice.spots({roads: [...D.roads, ...PLAN_DISTRICTS.flatMap(d => d.roads)], anchors, keep: st ? [st.door] : [], ok: c => {
      const p = toWorld(c.x, c.s), h = heightAt(p.x, p.z), yaw = localHeadingToYaw(c.heading), f = {x: -Math.sin(yaw), z: -Math.cos(yaw)};c.at = p;c.yaw = yaw;
      if (cc && cc.cutsGround(p.x, p.z)) return false;
      if (transit && transit.keepClear(p.x, p.z, .95, .15)) return false;
      if (nearV.some(v => Math.hypot(v.x - p.x, v.z - p.z) < 5.6)) return false;
      if (Math.abs(heightAt(p.x + f.x * 2, p.z + f.z * 2) - heightAt(p.x - f.x * 2, p.z - f.z * 2)) > .6) return false;
      return [0, 1.6, -1.6].every(k => collision.canStand(w, {x: p.x + f.x * k, z: p.z + f.z * k}, 1.4, h));
    }});
    policeCars.push(...police.makeCars(VH, places.map(c => ({x: c.at.x, z: c.at.z, yaw: c.yaw})), {notice: (t, s) => notice(t, s)}));
    vehicles.push(...policeCars);
  }
  // The parked bicycles and mopeds you can ride (issue #195), after every older vehicle so their numbers stay.
  if (fleet && fleet.smallVehicles) {fleet.smallVehicles.forEach((v, k) => {v.index = vehicles.length + k;});vehicles.push(...fleet.smallVehicles);}
  // The west of Oslo's parked vehicles (issue #219): after every older vehicle (9232 and on), the cars first, then the bicycles and mopeds.
  if (fleet && fleet.extraCars) {for (const v of [...fleet.extraCars, ...fleet.extraSmallVehicles]) {v.index = vehicles.length;vehicles.push(v);}if (world.west) world.west.onTile(() => fleet.touch());}
  // The driver jobs' buses and trams (issue #248, game-driving-jobs.js): a small pool after every older vehicle so their numbers
  // stay; no model until a job uses one. The timetable's own bus or tram is not drawn where a job's stands (transit.skip).
  const drive = window.GameDrivingJobs && window.DrivingJobs && transit && transit.models ? window.GameDrivingJobs.create({T, lib, VH, scene, transit, audio, heightAt, toWorld, toLocal: world.toLocal}) : null;
  if (drive) {for (const v of drive.vehicles) {v.index = vehicles.length;vehicles.push(v);}transit.skip = drive.skip;}
  // The new map regions' parked vehicles (issue #245): after the driver jobs' pool (12,606 and on), each region's cars, then its
  // bicycles and mopeds, in the order of MapRegions.PARKING (the north, the east, then the west's fjord fill).
  if (fleet && fleet.regionVehicles) for (const v of fleet.regionVehicles) {v.index = vehicles.length;vehicles.push(v);}
  vehicles.forEach(v => {v.spawn = v.netGet();});
  vehicles.forEach(v => {if (!v.lazy) scene.add(v.group);});// a parked fleet vehicle adds its own when it is built
  vehicles.filter(v => v.kind === 'excavator').forEach(ex => {
    const f = ex.forward();pile(ex.x + f.x * 6, ex.z + f.z * 6, 1.4);ex.onDump = (x, z) => pile(x, z, .55);
  });

  // ---------- HUD ----------
  // The shared disc golf scorecard (issue #148): everyone in your round, throws per hole and the total against par; away = throws next.
  function discCard(s) {
    if (!s.card) return '';
    const rel = v => v === 0 ? 'E' : v > 0 ? `+${v}` : `${v}`, head = s.pars.map((p, i) => `<th>${i + 1}</th>`).join('');
    const rows = s.card.map(r => `<tr class="${r.me ? 'me' : ''}"><td><i style="background:${r.me ? '#fff' : window.GameAvatars.slotCss(r.slot)}"></i>${esc(r.name)}${r.w === 2 ? ' ✓' : ''}</td>${r.s.map((x, i) => `<td>${x || (i === r.h && r.w === 0 && r.n ? `<em>${r.n}</em>` : '·')}</td>`).join('')}<td><b>${rel(r.rel)}</b></td></tr>`).join('');
    return `<table class="dgcard"><tr><th></th>${head}<th>±</th></tr>${rows}</table>${s.away ? `<small>${s.away === 'You' ? 'You are' : esc(s.away) + ' is'} away (furthest from the basket) – nobody has to wait.</small>` : ''}`;
  }
  const hud = {
    discgolf(s) {const el = $('discHud');el.classList.toggle('wide', !!(s && s.card));if (!s) {el.hidden = true;return;}el.hidden = false;el.innerHTML = `<b>${s.course} · Hull ${s.hole}/${s.holes} · Par ${s.par}</b><span>Throws: ${s.strokes.map((n, i) => `H${i + 1} ${n}`).join(' · ')}</span><span>${s.distance} m to the ${s.walk ? 'tee' : 'basket'}</span><i class="meter"><u style="width:${Math.round(s.charge * 100)}%"></u></i><small>${s.message}</small>${discCard(s)}<small>${s.walk ? 'Walk or run to the tee · □ straight there · ○ quit' : 'Hold R2 / left mouse, release to throw · left stick ←/→ hyzer · ○ quit'}</small>`;},
    petanque(s) {
      const el = $('petanqueHud'), marks = $('markers');if (!s) {el.hidden = true;marks.replaceChildren();return;}el.hidden = false;
      el.innerHTML = `<b>Petanque · You ${s.score.you} – ${s.score.npc} ${s.npcName}</b><span>Mène ${s.mene} · Boules left: you ${s.you}, ${s.npcName} ${s.npc}</span><span>${s.hold ? (s.hold === 'you' ? `You hold the point by ${s.margin.toFixed(2)} m` : `${s.npcName} holds the point by ${s.margin.toFixed(2)} m`) : 'Nobody holds the point'}</span><span>${s.turn === 'you' ? `Your turn: ${s.aim === 'jack' ? 'throw the jack (6–10 m)' : (s.shoot ? 'shoot (L2 held)' : 'point (hold L2 to shoot)')}` : s.turn === 'npc' ? `${s.npcName} is throwing…` : ''}</span><i class="meter"><u style="width:${Math.round(s.charge * 100)}%"></u></i><small>${s.message}</small><small>Hold R2 / left mouse for power, release to throw · ○ quit</small>`;
      marks.replaceChildren(...s.markers.map(m => {const v = m.pos.clone();v.y += .25;v.project(camera);const d = document.createElement('div');d.className = 'marker ' + m.owner + (m.best ? ' best' : '');d.textContent = m.label;d.style.left = `${(v.x * .5 + .5) * 100}%`;d.style.top = `${(-v.y * .5 + .5) * 100}%`;d.hidden = v.z > 1;return d;}));
    }
  };
  function notice(text, seconds = 3) {const el = $('notice');el.textContent = text;el.hidden = !text;clearTimeout(notice.t);if (text) notice.t = setTimeout(() => {el.hidden = true;}, seconds * 1000);}
  const prompt = text => {const el = $('prompt');if (prompt.raw !== (text || '')) {prompt.raw = text || '';el.textContent = prompt.raw;}el.hidden = !text;};

  // ---------- Player ----------
  const player = {x: 0, z: 0, feet: D.ground, yaw: 0, pitch: 0, stance: 'stand', eye: 1.65, eyeNow: 1.65, jumpY: 0, jumpV: 0, run: false, stride: 0, mode: 'foot', vehicle: null, minigame: null};
  const stanceEye = s => s === 'prone' ? .32 : s === 'crouch' ? 1.05 : player.eye;
  const WALK_SPEED = 2.5, RUN_SPEED = 6.0;// issue #88 (5 Nov 2026): a walk and a clearly faster run (were 3.5 and 3.6)
  const stanceSpeed = () => player.stance === 'prone' ? .28 : player.stance === 'crouch' ? .55 : 1;
  // A free place near p on the ground (or near height y when given): with no height given, each place tried is taken at its own
  // ground, and if none is near, further out (issue #309: on a slope or deep in a building you were left inside it, unable to move).
  function spawnNear(p, eye, y, maxDistance) {return y === undefined ? collision.spawnOnGround(walkWorld, p, eye, q => heightAt(q.x, q.z), maxDistance) : collision.findSafeSpawn(walkWorld, p, eye, {y, maxDistance});}
  function place(x, z, yaw, y) {
    const sp = spawnNear({x, z}, stanceEye('stand'), y ?? undefined, 6);
    player.x = sp ? sp.x : x;player.z = sp ? sp.z : z;player.feet = sp ? sp.y : (y ?? heightAt(x, z));if (yaw !== undefined) player.yaw = yaw;player.pitch = 0;player.stance = 'stand';player.eyeNow = player.eye;player.jumpY = player.jumpV = 0;player.floating = false;player.air = null;
  }
  // The hostage mission starts from its own marker on the grass beside the entrance, so the street door is a normal door.
  const MISSION_MARK = {x: 4.8, z: 14.2};
  {
    const y = world.heightWorld(MISSION_MARK.x, MISSION_MARK.z), g = new T.Group();g.position.set(MISSION_MARK.x, y, MISSION_MARK.z);scene.add(g);
    const ring = new T.Mesh(new T.TorusGeometry(1.1, .05, 8, 48), new T.MeshStandardMaterial({color: 0xb71c1c, emissive: 0xb71c1c, emissiveIntensity: .8}));ring.rotation.x = -Math.PI / 2;ring.position.y = .04;g.add(ring);
    const post = new T.Mesh(new T.CylinderGeometry(.04, .04, 1.4, 10), lib.metal(0x5c6166, .4));post.position.set(0, .7, -1.25);post.castShadow = true;g.add(post);
    const c = document.createElement('canvas');c.width = 512;c.height = 256;const x = c.getContext('2d');x.fillStyle = '#7f1010';x.fillRect(0, 0, 512, 256);x.strokeStyle = '#fff';x.lineWidth = 10;x.strokeRect(10, 10, 492, 236);
    x.fillStyle = '#fff';x.textAlign = 'center';x.font = 'bold 64px Segoe UI, Arial, sans-serif';x.fillText('HOSTAGE', 256, 100);x.fillText('RESCUE', 256, 168);x.font = '600 34px Segoe UI, Arial, sans-serif';x.fillText('stand in the ring to start', 256, 222);
    const tex = new T.CanvasTexture(c);tex.colorSpace = T.SRGBColorSpace;const sign = new T.Mesh(new T.PlaneGeometry(.9, .45), new T.MeshStandardMaterial({map: tex, side: T.DoubleSide, roughness: .6}));sign.position.set(0, 1.5, -1.25);sign.castShadow = true;g.add(sign);
    MISSION_MARK.ring = ring;
  }
  const missionStart = () => {const p = toWorld(...D.vehicles.missionStart);return {x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: Math.atan2(-(ownStair.doorOutside.x - p.x), -(ownStair.doorOutside.z - p.z))};};
  {const s = missionStart(), f = {x: Math.sin(s.yaw), z: Math.cos(s.yaw)};place(s.x + f.x * 4, s.z + f.z * 4, s.yaw);}
  // The pink pennyboard (issue #195, game-pennyboard.js): one lies by the street door of 17A, one at Schous plass; once you
  // have picked one up it is yours, in the bag (use it to ride) or where you left it.
  // Skate parks and board tricks (issue #249, game-skatepark.js): Jordal skatepark, Thorsovrampen and the spot by Hans Nielsen
  // Hauges gate, built when near; the tricks and the combo meter ride on the pennyboard.
  const skatepark = window.GameSkatepark && window.SkateTricks && window.RACES ? window.GameSkatepark.create({T, lib, scene, toWorld, toLocal: world.toLocal, heightAt, audio,
    store: localStorage, notice: (t, s) => notice(t, s), markBadge: id => markBadge(id), onFloors: iceFloors, onSolids: iceSolids, boardP: window.GamePennyboard && window.GamePennyboard.P}) : null;
  const penny = window.GamePennyboard ? (() => {
    const safe = (x, z, y) => spawnNear({x, z}, player.eye, y ?? undefined, 3);
    const s = missionStart(), r = {x: Math.cos(s.yaw), z: -Math.sin(s.yaw)}, sch = world.toWorld(-904.5, 1760.5);
    // On the nearest path (asphalt) within reach, where there is one.
    const paved = (x, z, reach) => {for (let d = 0; d <= reach; d += .5) for (let i = 0, n = Math.max(1, Math.round(d * 8)); i < n; i++) {const a = i / n * 2 * Math.PI, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;if (world.surfaceAt(px, pz) === 'asphalt') return [px, pz];}return [x, z];};
    const spots = [[...paved(s.x + r.x * 1.3, s.z + r.z * 1.3, 4), s.yaw + 1.2], [...paved(sch.x, sch.z, 14), .4], ...(skatepark ? skatepark.boardSpots().map(b => [b.x, b.z, b.yaw]) : [])].map(([x, z, yaw]) => {const p = safe(x, z);return p ? {x: p.x, z: p.z, y: p.y, yaw} : null;}).filter(Boolean);
    return window.GamePennyboard.create({T, lib, scene, audio, collision, world: () => walkWorld, spots, store: localStorage, notice, safeSpot: safe, third: () => player.third,
      surfaceAt: (x, z, y) => (skatepark && skatepark.surfaceAt(x, z, y)) || (cc && cc.inside(x, z, y) ? cc.surfaceAt(x, z, y) : y - heightAt(x, z) > .4 ? 'tile' : world.surfaceAt(x, z)),
      tricks: skatepark ? skatepark.tricks : null,
      onBadge: () => markBadge('pennyboard'),
      onRide: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'board';player.lookYaw = 0;player.lookPitch = 0;player.air = null;player.jumpY = 0;chase.reset();},
      onOff: (p, why) => {player.mode = 'foot';player.x = p.x;player.z = p.z;player.feet = p.y;player.pitch = 0;player.lookYaw = player.lookPitch = 0;$('speedo').hidden = true;if (why === 'fall') {player.dipT = 0;player.dipAmp = .25;}}});
  })() : null;
  function setStance(next) {
    if (next === player.stance) return;
    if (stanceEye(next) > stanceEye(player.stance) && !collision.canStand(walkWorld, player, stanceEye(next), player.feet)) {notice('No room to stand up here.');return;}
    player.stance = next;
  }
  // walk(): as move(), and on a solid's top (a bench, a car roof) you can walk off its edge and drop (issue #144). dt: this frame.
  const move = (dx, dz, dt) => {const r0 = walkWorld.radius, pr = prophunt ? prophunt.bodyRadius() : 0;if (pr > r0) {walkWorld.radius = pr;if (!collision.canStand(walkWorld, player, stanceEye(player.stance), player.feet)) walkWorld.radius = r0;}
    const n = collision.walk(walkWorld, player, {x: dx, z: dz}, stanceEye(player.stance), player.feet);walkWorld.radius = r0;player.x = n.x;player.z = n.z;player.feet = n.y;
    if (n.fall) startAir({x: dx / dt, z: dz / dt}, false);};
  function inApartment() {return player.feet > -.5 && player.feet < 2.5 && apt.floors.some(f => inside(player, f.points));}
  // Ambience: the whole flat (also doorways and wall gaps) counts as indoors; the balcony is open air.
  const aptBox = (() => {const pts = apt.floors.filter(f => !/balcony/i.test(f.id || f.name || '')).flatMap(f => f.points);return {x0: Math.min(...pts.map(p => p.x)) - .15, x1: Math.max(...pts.map(p => p.x)) + .15, z0: Math.min(...pts.map(p => p.z)) - .15, z1: Math.max(...pts.map(p => p.z)) + .15};})();
  function inFlat() {return player.feet > -.5 && player.feet < 2.5 && player.x > aptBox.x0 && player.x < aptBox.x1 && player.z > aptBox.z0 && player.z < aptBox.z1;}
  function towerAt(x, z, feet) {for (const t of towers) {const l = new T.Vector3(x, 0, z).applyMatrix4(t.inverse);if (l.x > -1.45 && l.x < 1.665 && l.z > 4.9 && l.z < 11.12 && feet > t.matrix.elements[13] - 10.5 && feet < t.matrix.elements[13] + 2.7) return {t, l};}return null;}
  function inside(p, pts) {let r = false;for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {const a = pts[i], b = pts[j];if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) r = !r;}return r;}
  function roomAt() {const r = apt.rooms.find(r => inside(player, r.polygon.map(apt.xy).map(([x, z]) => ({x, z}))));return r?.id;}

  // ---------- Doors (animated) and dynamic obstacles ----------
  const doorPolygon = d => apt.meshObstacle(d.leaf);
  function setDoor(d, t) {if (d.motion === 'slide') d.hinge.position.x = d.closedX + d.travel * t;else d.hinge.rotation.y = d.openAngle * t;d.hinge.updateMatrixWorld(true);}
  function polygonsOverlap(a, b) {for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {const p = poly[i], q = poly[(i + 1) % poly.length], nx = -(q.z - p.z), nz = q.x - p.x, aa = a.map(v => v.x * nx + v.z * nz), bb = b.map(v => v.x * nx + v.z * nz);if (Math.max(...aa) <= Math.min(...bb) + 1e-8 || Math.max(...bb) <= Math.min(...aa) + 1e-8) return false;}return true;}
  function toggleDoor(d) {
    if (d.anim) return;
    const target = d.open ? 0 : 1;setDoor(d, target);const poly = doorPolygon(d);setDoor(d, d.open ? 1 : 0);
    const me = [{x: player.x - .2, z: player.z - .2}, {x: player.x + .2, z: player.z - .2}, {x: player.x + .2, z: player.z + .2}, {x: player.x - .2, z: player.z + .2}];
    if (poly.maxY > player.feet && poly.minY < player.feet + 1.8 && polygonsOverlap(poly.points, me)) {notice('Step back from the door, then try again.');return;}
    // Only someone at the door's own height blocks it: in the stair tower a hostile on a landing above the street door used to
    // keep it shut (issue #99).
    if (caseGame?.active && caseGame.actorObstacles().some(o => o.maxY > poly.minY && o.minY < poly.maxY && polygonsOverlap(poly.points, o.points))) {notice('Someone is standing in the door’s path.');return;}
    d.anim = {from: d.open ? 1 : 0, to: target, t: 0};audio.sfx(target ? 'doorOpen' : 'doorClose', {reverb: towerAt(player.x, player.z, player.feet) ? .6 : .1});if (mp) mp.sendDoor(d.id, target === 1);
  }
  function closeAllDoors() {doors.forEach(d => {d.anim = null;d.open = false;setDoor(d, 0);});updateDynamic();}
  function updateDynamic() {
    const list = doors.filter(d => !d.anim).map(doorPolygon);
    vehicles.forEach(v => {if (v !== player.vehicle && !(v.lazy && !v.built)) list.push(...[].concat(v.footprint()));});// parked fleet vehicles: fleet.applyLayer
    if (caseGame?.active) list.push(...caseGame.actorObstacles());
    if (living) list.push(...living.dynamic());// the chairs in flat 501 can be moved
    collision.setDynamic(walkWorld, list);
    // Other vehicles block the one being driven; it must never collide with its own (parked) footprint.
    // The ones other players drive are not here: they move every frame, so transitDynamic() gives them as moving solids (issue #145).
    const vlist = vehicles.filter((v, i) => v !== player.vehicle && !v.pushed && !(v.lazy && !v.built) && !(mp && mp.remoteDriven(i))).flatMap(v => [].concat(v.footprint()));
    vehicleBlockers = vlist;vehicleWorlds.forEach(w => collision.setDynamic(w, vlist));
    if (fleet) fleet.applyLayer([walkWorld, ...vehicleWorlds.values()]);
  }
  let transitSolidsOn = false, remoteSolidsOn = false, remoteKey = 0;const remoteSolids = [];
  // The trams, buses and metro trains near you are moving solids for walkers and cars (issue #111): a short list of their own
  // (setMoving), so the hashed dynamic list and the parked fleet's layer are left as they are.
  // The vehicles other players drive are moving solids for your vehicle too, refreshed every frame (issue #145: they were
  // in the hashed list, refreshed every 0.4 s, so a car driving at you jumped metres into yours and both were stuck).
  function transitDynamic() {
    remoteSolids.length = 0;let key = 0;
    if (mp) vehicles.forEach((v, i) => {if (v !== player.vehicle && mp.remoteDriven(i)) {key = (key * 31 + i + 1) % 1e9;remoteSolids.push(...[].concat(v.footprint()));}});
    // Somebody got in or out: the hashed list takes the car out or back (it stands still again).
    if (key !== remoteKey) {remoteKey = key;updateDynamic();}
    const t = [...(transit ? transit.footprints() : []), ...(traffic ? traffic.solids() : []), ...(prophunt ? prophunt.solids() : []), ...(arsenal ? arsenal.solids() : []), ...(grefsen ? grefsen.solids(player.mode === 'vehicle' && player.vehicle ? player.vehicle : player) : []), ...(skijump ? skijump.solids(player.mode === 'vehicle' && player.vehicle ? player.vehicle : player) : [])];
    if (!t.length && !transitSolidsOn && !remoteSolids.length && !remoteSolidsOn) return;
    transitSolidsOn = t.length > 0;remoteSolidsOn = remoteSolids.length > 0;
    const vt = transit ? (remoteSolids.length ? t.concat(remoteSolids) : t) : remoteSolids;
    collision.setMoving(walkWorld, t);vehicleWorlds.forEach(w => collision.setMoving(w, vt));if (!transit) return;
    // A tram or bus that comes up against you pushes you aside (it does not stop for you).
    if (player.mode === 'foot') {const p = transit.pushOut(player.x, player.z, player.feet, .3);if (p) {player.x = p.x;player.z = p.z;}}
    if (player.mode === 'vehicle' && player.vehicle && !player.vehicle.aircraft && !player.vehicle.noPush) {const v = player.vehicle, p = transit.pushOut(v.x, v.z, v.y, (v.width || 1.8) / 2 + .2);if (p) {v.x = p.x;v.z = p.z;v.speed *= .5;}}
  }
  updateDynamic();

  // ---------- Mission (hostage rescue) ----------
  const sensitivity = {pad: 1, mouse: 1};
  const loadSens = () => {Object.assign(sensitivity, {pad: 1, mouse: 1});try {const saved = JSON.parse(localStorage.getItem('haarklous-look-sensitivity-v1') || 'null');if (saved) Object.assign(sensitivity, saved);} catch {}};
  loadSens();
  const setSens = (k, v) => {sensitivity[k] = Math.round(Math.min(3, Math.max(.25, v)) * 100) / 100;try {localStorage.setItem('haarklous-look-sensitivity-v1', JSON.stringify(sensitivity));} catch {}};
  if (window.CaseGame) {
    const stairSpawns = () => ownStair.floors().filter(f => !f.slope && f.name !== 'Street door threshold' && !/Half landing 0/.test(f.name)).map(f => ({name: f.name, points: f.points, y: f.y}));
    caseGame = window.CaseGame.mount({T, scene, renderer, viewport: view, collision, meshObstacle: apt.meshObstacle, closeAllDoors, rebuildWalkWorld: updateDynamic,
      camera: () => camera, walkWorld: () => walkWorld, doors: () => apt.doors, isFirstPerson: () => true, render: () => {}, shootables: () => shootTargets,
      lib, stance: () => player.stance, useDoorAhead: () => interact(true),
      sensitivity: {min: .25, max: 3, get: () => ({...sensitivity}), set: setSens, step: (k, d) => setSens(k, sensitivity[k] + d * .1)},
      spawnAreas: () => apt.spawnAreas, stairSpawns, missionStart, audioContext: () => audio.context, audioOutput: () => audio.output,
      entrance: () => {const d = apt.doors.find(d => d.name === 'Entrance door');return d ? d.leaf.getWorldPosition(new T.Vector3()) : {x: 1.66, z: 5.83};},
      timeScale: () => worldScale(),
      onFinish: (result, info) => {caseKO = !!(info && info.down);if (result === 'success') earn(400, 'Reward for rescuing the hostage');badges.record('mission', {success: result === 'success', time: info && info.time});},
      setPose: (x, z, yaw, tilt, y) => place(x, z, yaw, y), enterWalk: () => {}, enterImmersive: () => {},
      leave: () => {if (caseKO && wakeInBed()) {caseKO = false;return;}caseKO = false;const yaw = player.yaw;place(player.x, player.z, yaw, player.feet);updateDynamic();notice(inApartment() ? 'Mission over – you are home. Make yourself comfortable.' : 'Mission over.', 4);}});
  }

  // ---------- Minigames, photo camera, map ----------
  const mini = window.GameMinigames.create({T, lib, audio, heightAt, toWorld, toLocal: world.toLocal, data: D, hud, trees: world.trees, reward: (v, why) => earn(v, why), muselunden: window.MUSELUNDEN,
    onEvent: (kind, data) => badges.record(kind, data),
    // Disc golf together (issue #148): the others in the lobby who send a round (st.dg), and the lobby clock.
    net: {peers: () => mp && mp.net.online ? [...mp.remotes.values()].filter(r => r.st && r.st.dg).map(r => ({id: r.id, name: r.name, slot: r.slot, dg: r.st.dg})) : [],
      now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), you: () => mp && mp.net.online ? mp.net.you : 0}});
  const discCourses = [mini.discgolf, mini.muselunden].filter(Boolean);
  scene.add(...discCourses.map(g => g.group), mini.petanque.group, mini.remoteGroup);
  const photo = window.GameCamera.create({T, lib, audio, root: view, notice});
  const overlayScene = new T.Scene(), overlayCamera = new T.PerspectiveCamera(55, 1, .01, 5);overlayScene.add(new T.HemisphereLight(0xf1f5ff, 0x4a4540, 2.2));
  const ovSun = new T.DirectionalLight(0xffffff, 1.8);ovSun.position.set(.6, 1, .5);overlayScene.add(ovSun);overlayScene.environment = lib.environment();
  overlayScene.add(photo.model);photo.model.position.set(.08, -.13, -.32);photo.model.rotation.set(.1, -.15, 0);
  const homeLocal = world.toLocal(2.8, 5), caseLocal = D.vehicles.missionStart;
  // The Ensjø -> Rathkes gate run (issue #38): any way you like; best time kept in this browser.
  const routeData = DISTRICTS.map(d => d.route).find(Boolean);
  const route = routeData && window.GameRoute ? window.GameRoute.create({T, lib, route: routeData, toWorld, heightAt, root: view, sound: n => audio.sfx(n),
    teleport: at => {const yaw = Math.atan2(-(at.x - player.x), -(at.z - player.z));place(at.x, at.z, yaw);notice('Back at Ensjø T-bane. Stand in the green ring and press □ to start.', 4);},
    onFinish: (t, best, isBest) => {const f = window.GameRoute.format;earn(isBest ? 60 : 30, isBest ? `Rathkes gate in ${f(t)} – a new best time!` : `Rathkes gate in ${f(t)} (best ${f(best)})`);}}) : null;
  if (route) scene.add(route.group);
  // The map shows the district patches as part of the neighbourhood: the same lists in the same formats (the parked cars and
  // the minigames keep reading the unchanged D).
  const mapKind = {cemetery: 'grass', rail: 'yard', sand: 'playground', rock: 'yard', paved: 'parking'};
  const mapData0 = !DISTRICTS.length ? D : {...D,
    areas: [...D.areas, ...DISTRICTS.flatMap(d => [...d.areas.map(a => ({k: mapKind[a.k] || a.k, o: a.o})), ...d.sea.map(o => ({k: 'water', o}))])],
    roads: [...D.roads, ...DISTRICTS.flatMap(d => d.roads.map(r => ({...r, k: r.k === 'rail' ? 'tram' : r.k})))], turvei: window.RIVER_PATH || null,
    buildings: [...D.buildings, ...DISTRICTS.flatMap(d => [...d.buildings.map(b => ({r: {o: b.ring.flat()}, s: b.style})), ...d.landmarks.map(l => ({r: {o: l.ring}, s: 'brick'}))]), ...(window.GameRathkes ? window.GameRathkes.mapBuildings() : []), ...(CC_DATA ? window.GameConstructionCity.mapBuildings(CC_DATA) : [])]};
  // The west of Oslo (issue #192): its streets, parks, water and buildings are read from west-data.js when the map first draws.
  const westMap = (() => {let m = null;return () => {
    if (m || !world.west) return m || {areas: [], roads: [], buildings: []};
    const WT = window.WestTiles, W = window.WEST;m = {areas: [], roads: [], buildings: []};
    for (const t of W.tiles) {
      const d = WT.decode(W, t);
      for (const a of d.areas) if (a.k !== 'garden') m.areas.push({k: mapKind[a.k] || a.k, o: a.o});
      for (const o of d.sea) m.areas.push({k: 'water', o});
      for (const r of d.roads) m.roads.push({...r, k: r.k === 'rail' ? 'tram' : r.k});
      for (const b of d.buildings) m.buildings.push({r: {o: b.ring.flat()}, s: b.style});
    }
    for (const l of W.landmarks) if (l.ring && l.kind !== 'fountain') m.buildings.push({r: {o: l.ring}, s: 'brick'});// (the fountain is no building on the map)
    return m;
  };})();
  const mapData = !world.west ? mapData0 : Object.defineProperties({...mapData0}, {areas: {get: () => [...mapData0.areas, ...westMap().areas]},
    roads: {get: () => [...mapData0.roads, ...westMap().roads]}, buildings: {get: () => [...mapData0.buildings, ...westMap().buildings]}});
  const westPoi = world.west ? [...window.WEST.landmarks.filter(l => l.kind !== 'lift').map(l => ({x: l.c[0], s: l.c[1], color: '#7b5e2a', label: l.name, glyph: '★'})),
    ...window.WEST.places.filter(p => p.k === 's').map(p => ({x: p.x, s: p.s, color: '#5d6b7a', label: p.name, glyph: '•'})),
    ...window.WEST.stations.filter(st => st.k !== 'tram' && !(transit && st.name !== 'Nationaltheatret' && transit.stations.some(S => S.sp.name === st.name))).map(st =>// (the metro's own T marks its stations, issue #219)
       ({x: st.x, s: st.s, color: '#e65100', label: st.k === 'metro' ? `${st.name} T` : st.name, glyph: st.k === 'metro' ? 'T' : '🚆'}))] : [];
  let races = null, meet = null;// street races and the car meet (issue #249; made below, once the wallet and the fleet exist)
  let seasons = null, xmas = null, aurora = null, condUI = [], winter = null, harbour = null;// harbour: the fjord (issue #252)// Conditions, Christmas and the northern lights (issue #262; made at the end of the set-up)
  let traffic = null;// moving cars and walkers on the main streets (issue #261, game-traffic.js; made below)
  let rentals = null, jobs = null, oddJobs = null;// the e-scooter / city bike trips, the jobs and the odd jobs (made below, once the wallet exists)
  let street = [], party = null;// street life (issue #258): the graffiti wall, busking, the 17 May parade, house parties (made at the end)
  let caches = null, glide = null, story = null, taxiCall = null;// geocaching, paragliding, the story chain (issue #263; made at the end, run with the street life)
  let lobbyGames = null;// tag, capture the flag, the scavenger hunt and the Golden Cat heist (issue #257, made below with the odd jobs)
  const map = window.GameMap.create({data: mapData, toLocal: world.toLocal, toWorld, root: view, poi: () => [
    {x: homeLocal.x, s: homeLocal.s, color: '#e0703c', label: 'Home · 4th floor', glyph: '⌂'},
    {...world.toLocal(4.8, 14.2), color: '#b71c1c', label: 'Hostage rescue', glyph: '◎'},
    ...(D.discgolf || []).map((h, i) => ({x: h.tee[0], s: h.tee[1], color: '#6a1b9a', label: `Disc golf ${i + 1}`, glyph: '◉', course: 'Torshovdalen'})),
    ...(D.discgolf || []).map(h => ({x: h.basket[0], s: h.basket[1], color: '#9c4dcc', label: '', glyph: '⛳', course: 'Torshovdalen'})),
    ...(window.MUSELUNDEN ? window.MUSELUNDEN.holes.map(h => ({x: h.tee[0], s: h.tee[1], color: '#6a1b9a', label: h.n === 1 ? 'Muselunden disc golf 1' : `${h.n}`, glyph: '◉', course: window.MUSELUNDEN.name})) : []),
    ...(window.MUSELUNDEN ? window.MUSELUNDEN.holes.map(h => ({x: h.basket[0], s: h.basket[1], color: '#9c4dcc', label: '', glyph: '⛳', course: window.MUSELUNDEN.name})) : []),
    ...(D.petanque ? [{x: D.petanque.x, s: D.petanque.s, color: '#00838f', label: 'Petanque', glyph: '●'}] : []),
    {...world.toLocal(AIR.heli.x, AIR.heli.z), color: '#1565c0', label: 'Helipad', glyph: 'H'},
    ...helis.map(h => ({...world.toLocal(h.x, h.z), color: '#1565c0', label: 'Helicopter', glyph: 'H'})),// where each one is now (issue #126)
    {...world.toLocal(AIR.plane.x, AIR.plane.z), color: '#1565c0', label: 'Airstrip', glyph: '✈'},
    {...world.toLocal(SKY_TARGET.x, SKY_TARGET.z), color: '#ff6d00', label: 'Skydiving target', glyph: '◎'},
    {...world.toLocal(FIRE_POS.x, FIRE_POS.z), color: '#e65100', label: 'Firepit', glyph: '🔥'},
    ...shops.shops.map(s => {const L = s.local;return {x: L.P0[0] + L.u[0] * L.W / 2 + L.n[0] * L.depth / 2, s: L.P0[1] + L.u[1] * L.W / 2 + L.n[1] * L.depth / 2, color: /^kiwi/.test(s.id) ? '#2e9a3f' : '#d0021b', label: s.name, glyph: '🛒'};}),
    ...(storgata ? storgata.poi() : []),
    ...(SITE_DATA ? [{x: SITE_DATA.rect.x0 + SITE_DATA.rect.w / 2, s: SITE_DATA.rect.s0 + SITE_DATA.rect.d / 2, color: '#f9a825', label: 'Construction site', glyph: '⛏'}] : []),
    {...world.toLocal(LIC_SIGNS.school.x, LIC_SIGNS.school.z), color: '#0d3b66', label: 'Soria Moria Trafikkskole (driving tests)', glyph: '🪪'},
    {...world.toLocal(LIC_SIGNS.airfield.x, LIC_SIGNS.airfield.z), color: '#0d3b66', label: 'Flight school (PPL tests)', glyph: '🪪'},
    {...world.toLocal(LIC_SIGNS.site.x, LIC_SIGNS.site.z), color: '#0d3b66', label: 'Site office (machine, crane and class C tests)', glyph: '🪪'},
    ...(PB_DATA ? [{x: PB_DATA.centre.x, s: PB_DATA.centre.s, color: '#2e7d32', label: 'Paintball', glyph: '✚'}] : []),
    {x: SCULPTURE_AT.x, s: SCULPTURE_AT.s, color: '#7a5c3e', label: 'HODET N.N.', glyph: '◉'},
    ...(cc ? [{...world.toLocal(cc.mapPoint.x, cc.mapPoint.z), color: '#8a6844', label: 'Construction City (garage under it)', glyph: '🏢'}] : []),
    {x: OKSEN_AT.x, s: OKSEN_AT.s, color: '#3a4436', label: 'Torshovoksen', glyph: '◉'},
    ...gyms.map(g => ({x: g.local.x, s: g.local.s, color: '#c4161c', label: g.name, glyph: '🧗'})),
    {...world.toLocal(AIR.jump.x, AIR.jump.z), color: '#c8322c', label: 'Skydiving (jump plane)', glyph: '🪂'},
    ...landmarks.poi, ...(grefsen ? grefsen.poi : []), ...(skijump ? skijump.poi : []), ...(ski ? ski.poi : []), ...(ice ? ice.poi : []), ...(water ? water.poi : []), ...(museums ? museums.poi() : []), ...(ikea ? ikea.poi() : []), ...(route ? route.poi() : []),
    ...(beds && beds.saved() && beds.owns(beds.saved().bed) === true ? [{...world.toLocal(beds.saved().x, beds.saved().z), color: '#5c6bc0', label: 'Your bed (spawn point)', glyph: '🛏', zoomLabel: 5}] : []),
    ...grl.flatMap(m => m.poi ? m.poi() : []),
    ...(courts ? courts.poi() : []), ...(pubGames ? pubGames.poi() : []), ...(pets ? pets.poi() : []),// the dog parks (issue #260)// ball courts, pub games (issue #256)
    ...DISTRICTS.flatMap(d => d.stations).filter(st => !(transit && transit.stations.some(S => Math.hypot(S.sp.c[0] - st.x, S.sp.c[1] - st.s) < 400 && (S.sp.name.startsWith(st.name) || st.name.startsWith(S.sp.name))))).map(st => ({x: st.x, s: st.s, color: '#e65100', label: `${st.name} T`, glyph: 'T'})),// the metro stations are drawn by the transit overlay (issue #111)
    ...(catacomb ? catacomb.poi() : []),
    ...(tunnels ? tunnels.poi() : []),
    ...(homes && homeReg.mine && homes.byId.has(homeReg.mine) && homes.doorWorld(homeReg.mine) ? [(p => ({...world.toLocal(p.x, p.z), color: '#c9a227', label: 'Your flat', glyph: '🏠', info: [`Your flat: ${GH.address(homes.byId.get(homeReg.mine))}`, GH.label(homes.byId.get(homeReg.mine))]}))(homes.doorWorld(homeReg.mine))] : []),
    ...(homes ? homeSalePoi() : []),
    ...(rentals ? rentals.poi() : []),
    ...(oddJobs ? oddJobs.poi() : []),
    ...(lobbyGames ? lobbyGames.poi() : []),// lobby games (issue #257)
    ...(city ? city.poi() : []),// Oslo S's trains, Ullevaal, MUNCH, the Botanical garden, Akershus (issue #254)
    ...(drive ? drive.poi() : []),
    ...(prophunt ? prophunt.poi() : []),
    ...(skatepark ? skatepark.poi() : []), ...(races ? races.poi() : []), ...(meet ? meet.poi() : []), ...(garage ? garage.poi() : []), ...(furnish ? furnish.poi() : []), ...(fornebu ? fornebu.poi() : []),
    ...westPoi,
    ...(xmas ? xmas.poi() : []),
    ...(harbour ? harbour.poi() : []),// the fjord: sauna raft, boat taxi, islands, regattas (issue #252)
    ...street.flatMap(m => m.poi ? m.poi() : []),
    ...(winter ? winter.poi() : []),// winter sports in the north (issue #251)// the Christmas market, in its season (issue #262)
  ]});
  if (transit) {map.snap = transit.snap;transit.legend(view);}// a waypoint on a station goes to its entrance (issue #143)
  // over the map: the transit lines, stops and metro stations (issue #111), and the play area of a running tag or capture the flag
  // round, with tag's shrinking zone across a district (issue #319)
  map.overlay = (g, o) => {if (transit) transit.overlay(g, o);if (lobbyGames) lobbyGames.overlay(g, o);};
  // Wristwatch (D-pad ↑) shares the first-person overlay with the photo camera.
  const watch = window.GameWatch.create({T, lib});overlayScene.add(watch.model);
  // Arsenalet's missions and the arena (issue #179): what they need of the player, the lobby and the walk world.
  let arWp = null;
  if (arsenal) {
    overlayScene.add(arOverlay);
    Object.assign(arsenal.ctx, {
      serverNow: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), you: () => mp && mp.net.online ? mp.net.you : 0, yourName: () => mp ? mp.net.name : 'You',
      others: () => mp ? [...mp.remotes.values()].filter(r => r.st && r.st.ar && r.seen).map(r => window.GameWeapons.memberFromJson(r.st.ar, {id: r.id, name: r.name, local: false, feet: {x: r.pos.x, y: r.pos.y, z: r.pos.z}, yaw: r.yaw, stance: r.st.st || 'stand'})).filter(Boolean) : [],
      // The others in the lobby who lead or have joined a mission (issue #179): where they are, and their mission state.
      mates: () => mp ? [...mp.remotes.values()].filter(r => r.st && r.st.op && typeof r.st.op === 'object' && r.seen).map(r => ({id: r.id, name: r.name, x: r.pos.x, y: r.pos.y, z: r.pos.z, yaw: r.yaw, stance: r.st.v !== undefined ? 'sit' : r.st.st || 'stand', car: r.st.v !== undefined, op: r.st.op})) : [],
      stance: next => {if (player.mode === 'foot') setStance(next);},
      get player() {return player;}, camera, groundAt, toWorld: world.toWorld, notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why),
      place: (x, z, yaw) => {const l = world.toLocal(x, z);world.buildGround(l.x, l.s, 60);place(x, z, yaw);updateDynamic();}, wake: () => wakeInBed(),
      // A shot or a look stops at the first building, wall, tree trunk or parked car (the walk world's solids at its height), or the ground.
      blockDist: (o, d, max) => {const mv = walkWorld.moving;walkWorld.moving = null;try {for (let t = .35; t < max; t += .35) {const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;if (collision.hitsSolid(walkWorld, {x, z}, y - .02, y + .02) || y < terrainAt(x, z) - .05) return t;}return Infinity;} finally {walkWorld.moving = mv;}},
      moveActor: (p, dx, dz) => {const r = collision.move(walkWorld, {x: p.x, z: p.z}, {x: dx, z: dz}, 1.6, p.y);return {x: r.x, z: r.z, y: r.y};},
      clear: (x, z) => collision.canStand(walkWorld, {x, z}, 1.6, groundAt(x, z)),
      waypoint: (x, z) => {if (x === null || x === undefined) {if (arWp && map.waypoint === arWp) map.waypoint = null;arWp = null;} else {const l = world.toLocal(x, z);arWp = map.waypoint = {x: l.x, s: l.s};}},
      // Recoil: the sights rise a little with each shot and settle again.
      kick: (pitch, yaw) => {player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch + pitch));player.yaw += yaw;},
      // The old hostage rescue (case-game.js) is on the mission board too.
      startCase: () => {if (player.mode !== 'foot' || !caseGame) return;const l = world.toLocal(MISSION_MARK.x, MISSION_MARK.z);world.buildGround(l.x, l.s, 60);place(MISSION_MARK.x, MISSION_MARK.z, player.yaw);startMission();}});
  }
  // Paintball course, lobby and games (the rules' view of the game; online the others' states come from the lobby).
  Object.assign(pbCtx, {
    serverNow: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), you: () => mp && mp.net.online ? mp.net.you : 0, yourName: () => mp ? mp.net.name : 'You', yourSlot: () => mp ? mp.net.slot : 0,
    others: () => mp ? [...mp.remotes.values()].filter(r => r.st && r.st.pb && r.seen).map(r => window.GamePaintball.memberFromJson(r.st.pb, {id: r.id, name: r.name, slot: r.slot, local: false, feet: {x: r.pos.x, y: r.pos.y, z: r.pos.z}, yaw: r.yaw, stance: r.st.st || 'stand'})).filter(Boolean) : [],
    feet: () => ({x: player.x, y: player.feet, z: player.z}), yaw: () => player.yaw, stance: () => player.stance,
    teleport: (x, z, yaw) => {if (player.mode === 'foot') place(x, z, yaw);}, cameraPos: () => camera.position.clone(), cameraFwd: () => camera.getWorldDirection(new T.Vector3()),
    ground: groundAt, notice: (t, sec) => notice(t, sec), sound: (n, g) => audio.sfx(n, {gain: g}), random: Math.random});
  const paintball = pbRules && window.PaintballModels ? window.GamePaintball.create({T, scene, overlay: overlayScene, models: window.PaintballModels.create({T, lib, data: PB_DATA}), data: PB_DATA, view, groundAt, ctx: pbCtx, rules: pbRules}) : null;
  if (phRules) {
    Object.assign(phCtx, {
      serverNow: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), you: () => mp && mp.net.online ? mp.net.you : 0, yourName: () => mp ? mp.net.name : 'You',
      others: () => mp ? [...mp.remotes.values()].filter(r => r.st && r.st.ph && r.seen).map(r => window.GameProphunt.memberFromJson(r.st.ph, {id: r.id, name: r.name, local: false, feet: {x: r.pos.x, y: r.pos.y, z: r.pos.z}, yaw: r.yaw})).filter(Boolean) : [],
      feet: () => ({x: player.x, y: player.feet, z: player.z}), yaw: () => player.yaw,
      teleport: (x, z, yaw) => {if (player.mode === 'foot') {world.buildGround(world.toLocal(x, z).x, world.toLocal(x, z).s, 60);place(x, z, yaw);}}, setPos: (x, z) => {player.x = x;player.z = z;},
      cameraPos: () => camera.position.clone(), cameraFwd: () => camera.getWorldDirection(new T.Vector3()),
      // A shot stops at the first building, wall or tree trunk (the walk world's solids at the shot's height).
      blockDist: (o, d, max) => {const mv = walkWorld.moving;walkWorld.moving = null;try {for (let t = .3; t < max; t += .3) {const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;if (y < groundAt(x, z) - .05) return t;if (collision.hitsSolid(walkWorld, {x, z}, y - .02, y + .02) && !phSolidAt(x, y, z)) return t;}return Infinity;} finally {walkWorld.moving = mv;}},
      clear: (x, z) => collision.canStand(walkWorld, {x, z}, 1.6, groundAt(x, z)), notice: (t, sec) => notice(t, sec), sound: (n, o) => audio.sfx(n, o), random: Math.random});
    prophunt = window.GameProphunt.create({T, scene, lib, kit: world.propKit, rules: phRules, view, ground: groundAt, audio, marker: window.PaintballModels ? window.PaintballModels.create({T, lib, data: PB_DATA}).marker() : null});
    if (prophunt.marker) {prophunt.marker.visible = false;prophunt.marker.scale.setScalar(.85);overlayScene.add(prophunt.marker);}
  }
  // The things of the arenas are solids too: a shot that meets one is the rules' business, not a wall.
  function phSolidAt(x, y, z) {const A = phRules && phRules.arenaAt(x, z);return !!A && A.things.some(t => Math.abs(t.x - x) < 2.6 && Math.abs(t.z - z) < 2.6 && y < t.y + window.GameProphunt.KINDS[t.kind].h * (t.sc || 1) + .1);}
  const pbBusy = () => (!!paintball && paintball.busy) || (!!prophunt && prophunt.busy) || (!!arsenal && arsenal.busy), pbArmed = () => (!!paintball && paintball.armed) || (!!prophunt && prophunt.armed);

  // ---------- Drinking ----------
  let drunk = 0;// seconds of drunkenness remaining
  const drunkLevel = () => Math.min(1, drunk / 90);
  function drink(d) {
    if (d.kind === 'beer') {d.object.visible = false;d.used = true;audio.sfx('bottleOpen');audio.sfx('gulp');drunk += 30;wallet.addPant(1);notice('You drink a beer. (+30 s drunk, +1 bottle for the deposit)');}
    else {if (d.sips <= 0) {notice('The bottle is empty.');return;}d.sips--;audio.sfx('gulp');drunk += 30;notice(`A sip of ${d.name}. (+30 s drunk) · ${d.sips} sips left`);const l = d.object.userData.liquid;if (l) l.scale.y = Math.max(.05, d.sips / 12);}
  }

  // ---------- Interaction (□ / E) ----------
  const ray = new T.Raycaster();
  let promptAction = null;
  function lookTarget(range = 2.6) {
    ray.setFromCamera(new T.Vector2(0, 0), camera);ray.far = range;
    const hit = ray.intersectObjects(interactables.filter(o => {for (let p = o; p; p = p.parent) if (!p.visible) return false;return true;}), false)[0];
    return hit ? hit.object : null;
  }
  function nearestVehicle() {
    let best = null, bd = 2.6;
    for (const v of vehicles) {if (Math.abs(v.x - player.x) > 12 || Math.abs(v.z - player.z) > 12) continue;const f = v.forward(), dx = player.x - v.x, dz = player.z - v.z, along = dx * f.x + dz * f.z, side = dx * -f.z + dz * f.x, d = Math.hypot(Math.max(0, Math.abs(along) - v.length / 2), Math.max(0, Math.abs(side) - v.width / 2));if (d < bd && Math.abs(player.feet - v.y) < 2) {bd = d;best = v;}}
    return best;
  }
  function findPrompt() {
    if (player.mode === 'look' || player.mode === 'gym') return null;// in a clothes shop's, the barber's or the wardrobe's screen (issue #197); on a gym machine (issue #260)
    if (player.mode === 'jumpseat') return jumpseatPrompt();
    if (player.mode === 'transit') return null;
    if (player.mode === 'skydive' || player.mode === 'kayak' || player.mode === 'board' || player.mode === 'skijump' || player.mode === 'ski' || player.mode === 'skate' || player.mode === 'winter' || player.mode === 'water' || player.mode === 'harbour' || player.mode === 'museum') return null;
    if (player.mode === 'vehicle') {const v = player.vehicle, extra = (races && races.vehiclePrompt(v)) || (meet && meet.vehiclePrompt(v)) || (garage && garage.vehiclePrompt(v)) || (fornebu && fornebu.vehiclePrompt(v));if (extra) return {text: Math.abs(v.speed) < 3 && !v.aircraft ? `${extra} · □ Get out` : extra, act: () => exitVehicle()};return (v.aircraft ? v.grounded && v.speed < 3 : Math.abs(v.speed) < 3) ? {text: v.rental ? rentals.exitText(v) : `□ ${v.kind === 'motorcycle' || v.small ? 'Get off' : 'Get out'}`, act: () => exitVehicle()} : null;}
    if (player.mode === 'passenger') {const v = player.vehicle;return (v.aircraft ? v.grounded && v.speed < 3 : Math.abs(v.speed) < 3) ? {text: `□ ${v.kind === 'motorcycle' ? 'Get off' : 'Get out'}`, act: () => exitPassenger()} : null;}
    if (player.mode === 'sit') return player.sitSpot && player.sitSpot.prompt ? player.sitSpot.prompt() : {text: player.sitSpot && player.sitSpot.stand ? '□ Stand up' : '□ Stand up · R2 have a beer', act: () => standUp()};
    if (player.mode === 'climb' || player.mode === 'hang' || player.mode === 'belay') return null;
    // During the mission only doors can be used (□ otherwise reloads).
    if (caseGame?.active) {const o = lookTarget();if (o?.userData.doorId) {const d = doors.find(d => d.id === o.userData.doorId);if (d) return {text: `□ ${d.open ? 'Close' : 'Open'} ${d.name.toLowerCase()}`, act: () => toggleDoor(d)};}if (o?.userData.lockedDoor) return {text: '□ Try the door', act: () => {audio.sfx('locked');notice('Locked.');}};return null;}
    // A chair in your hands (flat 501, issue #116): □ puts it down.
    {const lp = living && living.busy ? living.prompt(null, player) : null;if (lp) return lp;}
    if (furnish && furnish.placing) return furnish.prompt(player);// placing a piece of furniture in your flat (issue #259)
    // Doors first (the street door of 17A opens normally), then the mission marker beside the entrance.
    {const o = lookTarget();if (o?.userData.flatLift) return homeLiftPrompt(o.userData.flatLift);if (o?.userData.homePlate) return homePlatePrompt(o.userData.homePlate);if (o?.userData.doorId) {const d = doors.find(d => d.id === o.userData.doorId);if (d && d.home) return homeDoorPrompt(d);if (d && d.open && wardrobe && /^Wardrobe /.test(d.name)) return {text: '□ Change your clothes', act: () => wardrobe.open('wardrobe', {where: 'Haarklous plass 17A', onClose: () => {if (d.open) toggleDoor(d);}})};if (d) return {text: `□ ${d.open ? 'Close' : 'Open'} ${d.name.toLowerCase()}`, act: () => toggleDoor(d)};}}
    {const pb = penny && player.mode === 'foot' ? penny.prompt(player) : null;if (pb) return pb;}
    {const sj = skijump ? skijump.prompt(player) : null;if (sj) return sj;}{const sk = ski ? ski.prompt(player) : null;if (sk) return sk;}{const ic = ice ? ice.prompt(player) : null;if (ic) return ic;}{const wn = winter ? winter.prompt(player) : null;if (wn) return wn;}{const hb = harbour ? harbour.prompt(player) : null;if (hb) return hb;}{const wa = water ? water.prompt(player) : null;if (wa) return wa;}{const mu = museums ? museums.prompt(player) : null;if (mu) return mu;}{const ik = ikea ? ikea.prompt(player) : null;if (ik) return ik;}/* IKEA Furuset's tills and price tags (issue #313) */{const xm = xmas ? xmas.prompt(player) : null;if (xm) return xm;}for (const m of street) {const sp = m.prompt(player);if (sp) return sp;}// Holmenkollen: the lift, the start bar (issue #193)
    if (Math.hypot(player.x - MISSION_MARK.x, player.z - MISSION_MARK.z) < 1.6 && Math.abs(player.feet - world.heightWorld(MISSION_MARK.x, MISSION_MARK.z)) < 2) return {text: '□ Start mission: rescue the hostage (4th floor)', act: () => startMission()};
    // Arsenalet: the weapon counter, the camouflage rail, the mission board; and what a mission asks for (the vault, a truck's doors, a customer).
    {const ap = arsenal ? arsenal.prompt() : null;if (ap) return ap;}
    // Jobs (issue #56): the order's pickup and the street door, and the job signs.
    {const op = oddJobs ? oddJobs.prompt(player) : null;if (op) return op;}// the odd jobs' boards, start signs and what a job asks for (issue #225)
    {const cp = city ? city.prompt(player) : null;if (cp) return cp;}// the city places: the station's machines and gates, the penalty spot, the easel, the lantern (issue #254)
    {const lp = lobbyGames ? lobbyGames.prompt(player) : null;if (lp) return lp;}// the lobby games signs, the heist's lookout spot and safe (issue #257)
    {const dp = drive ? drive.prompt(player) : null;if (dp) return dp;}// a bus or tram terminus (issue #248)
    {const jp = player.mode === 'foot' ? jobs.prompt(player, lookTarget()) : null;if (jp) return jp;}
    const cp = gymPrompt();if (cp) return cp;
    {const rp = route && route.prompt(player);if (rp) return rp;}
    {const cp = catacomb && player.mode === 'foot' ? catacomb.prompt() : null;if (cp) return cp;}
    {const tp = tunnels && player.mode === 'foot' ? tunnels.prompt(player) : null;if (tp) return tp;}
    {const sg = storgataPrompt();if (sg) return sg;}
    const shp = shopPrompt();if (shp) return shp;
    {const pp = places && player.mode === 'foot' ? places.prompt(player) : null;if (pp) return pp;}
    {const ccp = ccPrompt();if (ccp) return ccp;}
    const grp = grunerPrompt();if (grp) return grp;
    const fp = firePrompt();if (fp) return fp;
    const sp = stashPrompt();if (sp) return sp;
    const jp = boardPrompt();if (jp) return jp;
    {const tp = transit && transit.prompt(player);if (tp) return tp;}
    {const lp = licPrompt();if (lp) return lp;}
    {const bp = bedPrompt();if (bp) return bp;}
    {const wp = wardrobe && wardrobe.homePrompt(player, wardrobeList());if (wp) return wp;}
    {const fu = furnish ? furnish.prompt(player) : null;if (fu) return fu;}// your furniture: move it, sit on it, the boxes (issue #259)
    {const gg = garage ? garage.prompt(player) : null;if (gg) return gg;}// the garage's doors (issue #259)
    const v = nearestVehicle();
    if (v) {
      const i = vehicles.indexOf(v), drv = mp.occupant(i, 'd'), free = freeSeat(v);
      // The game's pilot flown from this computer: take the controls back while it stands still.
      if (gp && v === caravan) return !v.grounded || v.speed >= 3 ? {text: "The game's pilot is flying the Caravan", act: () => {}} : licAllowed(v) ? {text: "The game's pilot is flying the Caravan · flying it yourself needs a PPL(A)", act: () => {}} : {text: "□ Fly the Caravan yourself (the game's pilot gets out)", act: () => {gp = null;caravan.vel.set(0, 0, 0);enterVehicle(caravan);}};
      // E-scooters and city bikes: unlocking costs money (issue #57).
      if (v.rental && !drv) return rentals.prompt(v, i);
      // Licences (issue #59): without the licence the prompt says which one and where; □ sets the waypoint there.
      if (!drv) {const need = licAllowed(v);if (need) {const L = GL.byId[need], P = GL.PLACES[L.place];return {text: `🪪 The ${v.name} needs ${L.tag} – ${L.place === 'online' ? 'take the free online test on your phone' : `test at ${P.name} (${P.near})`} · □ show the way`, act: () => licWay(need)};}}
      if (!drv) return {text: `□ ${v.verb ? v.verb : v.kind === 'motorcycle' ? 'Ride the' : v.kind === 'excavator' ? 'Climb into the' : v.aircraft ? 'Fly the' : 'Drive the'} ${v.name}${licTest && licTest.v === v ? ` – start the ${licTest.L.short} test` : ''}`, act: () => tryDrive(v)};
      if (free) return {text: `□ Ride along with ${driverName(i)} (${v.kind === 'motorcycle' ? 'pillion' : free === 'p' ? 'passenger' : 'back seat'})`, act: () => tryRide(v)};
      if (PASSENGER_SEATS.some(k => v.hipAnchor(k))) return {text: `${driverName(i)} is ${v.aircraft ? 'flying' : 'driving'} the ${v.name} · every seat is taken`, act: () => {}};
      return {text: `${driverName(i)} is ${v.aircraft ? 'flying' : 'driving'} the ${v.name}`, act: () => {}};
    }
    {const t = mgl && mgl.prompt({x: player.x, z: player.z, y: player.feet}, lookTarget());if (t) return t;}
    {const b = fleet && player.mode === 'foot' ? fleet.lockedNear(player) : null;if (b) return {text: `🔒 Someone's ${b.name} – locked`, act: () => notice(`The ${b.name} is locked. City bikes and e-scooters are for hire.`, 3)};}
    for (const g of [...discCourses, mini.petanque, ...(pingpong ? [pingpong] : []), ...badHalls, ...(courts ? [courts] : [])]) {const t = g.near({x: player.x, z: player.z, y: player.feet});if (t) return {text: t, act: () => startMinigame(g)};}
    const o = lookTarget();
    if (o?.userData.drink && !o.userData.drink.used) {const d = o.userData.drink;return {text: d.kind === 'beer' ? '□ Drink a beer' : `□ Take a sip of ${d.name}`, act: () => drink(d)};}
    if (o?.userData.flatLift) return homeLiftPrompt(o.userData.flatLift);
    if (o?.userData.homePlate) return homePlatePrompt(o.userData.homePlate);
    if (o?.userData.doorId) {const d = doors.find(d => d.id === o.userData.doorId);if (d && d.home) return homeDoorPrompt(d);if (d) return {text: `□ ${d.open ? 'Close' : 'Open'} ${d.name.toLowerCase()}`, act: () => toggleDoor(d)};}
    if (o?.userData.lockedDoor) return {text: '□ Try the door', act: () => {audio.sfx('locked');notice('Locked. Someone lives here.');}};
    {const dp = pets ? pets.prompt(player) : null;if (dp) return dp;}// pat your dog (issue #260): last, so it never takes □ from anything else
    return null;
  }
  function interact(silent = false) {const p = findPrompt();if (p) {p.act();return true;}if (!silent) notice('Nothing to use here.', 1.5);return false;}

  // ---------- Vehicles: enter / exit ----------
  const AIR_HELP = {
    helicopter: 'Helicopter · [[Mode 2: left stick ↑↓ collective (centre = hover), ←→ pedals · right stick pitch/roll|W/S collective, A/D pedals · mouse pitch/roll (up = nose down) · hold Shift to look around]] · R3 chase camera · the rotor needs a few seconds to spool up',
    plane: 'Plane · [[Mode 2: left stick ↑ to add throttle (it stays), ←→ rudder/nose wheel · right stick pitch/roll|W/S throttle (it stays), A/D rudder/nose wheel · mouse pitch/roll (up = nose down) · hold Shift to look around]] · pull back at about 85 km/h · L2 / S brakes · R3 view',
    jumpplane: 'Caravan jump plane (flies like the plane) · [[Mode 2: left stick ↑ throttle (it stays), ←→ rudder/nose wheel · right stick pitch/roll|W/S throttle (it stays), A/D rudder/nose wheel · mouse pitch/roll · hold Shift to look around]] · the flaps are automatic: pull back at about 110 km/h · L2 / S brakes · R3 view · others board at the door (□) and can jump any time in the air · △: the game\'s pilot takes over (you go to the back) · ✕ in the air: the game\'s pilot takes over and you go to the jump door (□ opens it, ✕ jumps; below 300 m the parachute may not open in time)'};
  function setClip(near, far) {if (camera.near !== near || camera.far !== far) {camera.near = near;camera.far = far;camera.updateProjectionMatrix();applyNearFog();}}
  // ---------- Third person in the vehicles (issue #129) ----------
  // R3 / V switches between first and third person in every vehicle you drive, ride, fly or paddle; the choice is kept while
  // you play (player.third), so the next vehicle has the same view. One chase camera (game-chase.js) follows behind and above
  // without rolling, turns round the vehicle with the right stick / mouse (mouse only where the right stick is a tool) and
  // comes closer instead of going under the ground or through walls and ceilings. Your own avatar sits in the seat the way the
  // other players see you (game-multiplayer.js poses them the same way), and the first-person hands are hidden meanwhile.
  const CH = window.GameChase, chase = new CH.Chase(), orbit = {yaw: 0, pitch: 0, idle: 0}, chaseAt = {x: 0, y: 0, z: 0, yaw: 0}, camP = {x: 0, z: 0};
  const KAYAK_RIG = {dist: 6.5, up: 3.2, aim: .6, ahead: .8}, DRONE_RIG = {dist: 1.5, up: .45, aim: 0, ahead: 1.5, turn: 6};
  player.third = false;
  // The world as the chase camera sees it: the ground under a point (the garage floor at the vehicle's level, the river bed for the
  // kayak, the floor under the drone), the lowest floor or ceiling above it, and solids (walls, buildings, trees, vehicles).
  const camEnv = {ref: 0, mode: 'road',
    ground(x, z) {if (camEnv.mode === 'kayak') return terrainAt(x, z);if (camEnv.mode === 'drone') {camP.x = x;camP.z = z;return Math.max(-1e4, collision.floorAt(walkWorld, camP, camEnv.ref + .05));}return groundAt(x, z, camEnv.ref);},
    roof(x, z) {const g = camEnv.ground(x, z);camP.x = x;camP.z = z;return collision.roofAt(walkWorld, camP, Math.max(camEnv.ref, g + .5));},
    solid(x, y, z) {camP.x = x;camP.z = z;return collision.hitsSolid(walkWorld, camP, y - .2, y + .2);}};
  const viewPressed = input => input.pressed.has('r3') || input.pressed.has('view');
  function toggleThird() {
    player.third = !player.third;orbit.yaw = orbit.pitch = orbit.idle = 0;chase.reset();player.lookYaw = player.lookPitch = 0;player.chaseCam = null;
    if (player.mode === 'vehicle' && player.vehicle) fpHands(player.vehicle, !player.third);
    notice(player.third ? 'View: third person · R3 / V back to first person' : 'View: first person · R3 / V third person', 1.5);
  }
  // The right stick (unless it is a tool) and the mouse turn the camera round the vehicle; it goes back behind when you let go.
  function orbitInput(input, dt, stick, mouse = true) {
    const m = mouse ? .0024 * sensitivity.mouse : 0, s = stick ? sensitivity.pad * dt : 0;
    CH.steer(orbit, -input.mouse.dx * m - input.look.x * 2.2 * s, -input.mouse.dy * m - input.look.y * 1.6 * s, dt);
  }
  function chaseCamera(dt, rig, mode, ref, fov) {
    camEnv.mode = mode;camEnv.ref = ref;
    const o = chase.update(dt, chaseAt, rig, orbit, camEnv);
    camera.position.set(o.x, o.y, o.z);camera.up.set(0, 1, 0);camera.lookAt(o.ax, o.ay, o.az);
    if (camera.fov !== fov) {camera.fov = fov;camera.updateProjectionMatrix();}
  }
  // The first-person hands (and forearms) on the wheel, bars, levers or stick: hidden in third person, where your avatar's are seen.
  function fpHands(v, on) {
    if (v.hands && v.hands.isObject3D) v.hands.visible = on;else if (Array.isArray(v.hands)) v.hands.forEach(h => {h.visible = on;});
    if (v.arms && v.arms.isObject3D) v.arms.visible = on;if (v.armGroup) v.armGroup.visible = on;
    if (v.parts && v.parts.hands) v.parts.hands.visible = on;
    if (v.levers) v.levers.forEach(l => {if (l.userData.hand) l.userData.hand.visible = on;});
  }
  let ownAv = null, ownDrone = null, wardrobe = null;
  let furnish = null, garage = null;// furnishing your flat and the garage (issue #259), made at the end
  let pets = null, fitGym = null, fitFx = null, sprint = null;// your dog, the gyms and their strength and stamina (issue #260), made at the end// wardrobe: clothes shops, barbers and your look (issue #197), made at the end
  const ownQ = new T.Quaternion(), ownE = new T.Euler(0, 0, 0, 'YXZ');
  function ownAvatar() {
    const slot = mySeat();
    if (ownAv && ownAv.slot !== slot) {scene.remove(ownAv.group);ownAv.dispose();ownAv = null;}// online you got a new slot (jacket colour)
    if (!ownAv) {ownAv = window.GameAvatars.create({T, lib}).avatar(slot, '');ownAv.slot = slot;ownAv.group.visible = false;scene.add(ownAv.group);}
    if (wardrobe) ownAv.look(wardrobe.look);// your look (issue #197; the figure only changes when the look does)
    if (face) ownAv.face(face.ownTexture());// your face picture (issue #246)
    return ownAv;
  }
  // After the vehicles and the lobby have moved this frame: your avatar in its seat, and the passenger's chase camera.
  function thirdPersonTick(dt) {
    const m = player.mode, v = player.vehicle, third = player.third;let g = null, stance = 'sit', speed = 0, kick = 0;
    if (m === 'skijump' && skijump) {if (ownDrone) ownDrone.visible = false;skijump.poseOwn(ownAvatar());return;}if (m === 'ski' && ski) {if (ownDrone) ownDrone.visible = false;ski.poseOwn(ownAvatar());return;}if (m === 'harbour' && harbour) {if (ownDrone) ownDrone.visible = false;harbour.poseOwn(ownAvatar());return;}if (m === 'winter' && winter) {if (ownDrone) ownDrone.visible = false;winter.poseOwn(ownAvatar());return;}if (m === 'skate' && ice) {if (ownDrone) ownDrone.visible = false;ice.poseOwn(ownAvatar());return;}if (m === 'water' && water) {if (ownDrone) ownDrone.visible = false;water.poseOwn(ownAvatar());return;}// the skater (issue #227)// the skier (issue #194): game-ski.js// the skier (issue #193): posed by game-skijump.js
    if (m === 'gym' && fitGym) {if (ownDrone) ownDrone.visible = false;fitGym.poseOwn(ownAvatar(), dt, camera);return;}
    if (m === 'museum' && museums) {if (ownDrone) ownDrone.visible = false;museums.poseOwn(ownAvatar(), dt, camera);return;}// posing like a statue, at the window table (issue #255)// on a gym machine (issue #260)
    if (m === 'passenger' && v) {player.x = v.x;player.z = v.z;player.feet = v.y;player.yaw = v.yaw + (player.lookYaw || 0);if (!third) passengerView(v);}
    if (third && (m === 'vehicle' || m === 'passenger') && v) {
      const a = v.hipAnchor(m === 'vehicle' ? 'd' : player.seat || 'p');
      if (a) {
        g = ownAvatar().group;a.obj.updateWorldMatrix(true, false);g.position.copy(a.obj.localToWorld(a.pos.clone()));g.quaternion.copy(a.obj.getWorldQuaternion(ownQ));if (a.yaw) g.rotateY(a.yaw);
        stance = a.stance;speed = stance === 'cycle' ? Math.abs(v.speed || 0) : 0;
      }
      if (m === 'passenger') {
        chaseAt.x = v.x;chaseAt.y = v.y;chaseAt.z = v.z;chaseAt.yaw = v.yaw;
        const rig = v.aircraft ? v.passRig || (v.passRig = {dist: v.chaseDist, up: v.chaseDist * .3 + v.gearH, aim: 1.2 + v.gearH, ahead: 6}) : v.chaseRig || (v.chaseRig = CH.rigFor(v));
        chaseCamera(dt, rig, 'road', v.y, 72);
      }
    } else if (third && m === 'board' && penny && penny.riding) {
      g = ownAvatar().group;const o = penny.poseOwn(g);stance = o.stance;kick = o.kick;
    } else if (third && m === 'kayak' && kayak && kayak.pose) {
      const k = kayak.pose;g = ownAvatar().group;g.position.set(k.x, k.y + .28, k.z);g.rotation.set(0, k.yaw, 0);
    } else if (third && m === 'drone') {
      g = ownAvatar().group;g.position.set(player.x, player.feet, player.z);g.rotation.set(0, player.yaw, 0);stance = 'drone';
      if (!ownDrone) {ownDrone = window.GameAvatars.create({T, lib}).drone();scene.add(ownDrone);}
      ownDrone.position.copy(drone.pos);ownDrone.quaternion.copy(drone.q);
    }
    else if (m === 'minigame' && player.minigame && player.minigame.poseOwn) {const o = player.minigame.poseOwn(player);if (o) {g = ownAvatar().group;g.position.set(o.x, o.y, o.z);g.rotation.set(0, o.yaw, 0);stance = o.stance;speed = o.speed;}}// a ball court (issue #256)
    if (ownDrone) ownDrone.visible = third && m === 'drone';
    const selfie = m === 'foot' && phone && phone.selfie;// the phone's selfie (issue #247): your figure, the phone held up in front
    if (selfie) {
      g = ownAvatar().group;const was = g.userData.selfieAt;g.position.set(player.x, player.feet + (player.jumpY || 0), player.z);g.rotation.set(0, player.yaw, 0);
      speed = was && dt > 0 ? Math.min(8, Math.hypot(player.x - was.x, player.z - was.z) / dt) : 0;g.userData.selfieAt = {x: player.x, z: player.z};stance = player.stance === 'crouch' ? 'crouch' : 'stand';
    }
    if (!g) {if (ownAv) ownAv.group.visible = false;return;}
    g.visible = true;ownAv.pose({stance, speed, dt, beer: beerT > 0, kick});
    if (selfie && ownAv.joints) {const R = ownAv.joints.R, A = window.GamePhone.SELFIE;R.sh.rotation.set(A.sh[0], A.sh[1], A.sh[2]);R.el.rotation.set(A.el, 0, 0);}
    if (m === 'minigame' && player.minigame && player.minigame.poseJoints) player.minigame.poseJoints(ownAv, dt);// spraying, playing, dancing (issue #258)
    for (const s of street) if (s.poseSelf) s.poseSelf(ownAv, m === 'foot');// a 17 May flag in your hand (issue #258)
    ownAv.update(dt, camera, false);
  }
  function enterVehicle(v) {{const need = licAllowed(v);if (need) {notice(licNeedText(need, v.name), 5);mp.release(vehicles.indexOf(v), 'd');return false;}}if (v === caravan) gp = null;watch.hide();player.mode = 'vehicle';player.vehicle = v;player.siteView = player.third ? 1 : 0;player.lookYaw = 0;player.lookPitch = 0;player.chaseCam = null;orbit.yaw = orbit.pitch = 0;chase.reset();v.enter();fpHands(v, !player.third);updateDynamic();if (v.aircraft) setClip(.12, 1600);notice(v.help ? v.help : v.aircraft ? AIR_HELP[v.kind] : v.kind === 'excavator' ? 'Tracks: L1/L2 left, R1/R2 right · Left stick: swing / stick · Right stick: boom / bucket · R3 / V first / third person (the mouse turns the camera) · □ get out' : `R2 throttle · L2 brake / reverse · Left stick steer${v instanceof VH.Car ? ' · ✕ / Space handbrake: drift (throttle + steering hold the slide)' : ''} · Right stick look · R3 / V first / third person · □ get off`, v.aircraft || v.help ? 9 : 6);}
  function tryDrive(v) {
    {const need = licAllowed(v);if (need) {notice(licNeedText(need, v.name), 5);return;}}
    const i = vehicles.indexOf(v);if (v !== caravan) leaveGamePilot();
    mp.claim(i, 'd').then(r => {if (player.mode !== 'foot') {if (r.ok) mp.release(i, 'd');return;}if (r.ok) enterVehicle(v);else notice(r.timeout ? 'No answer from the lobby – try again.' : `${mp.nameOf(r.by)} just took it.`, 3);});
  }
  // A rental: the seat first (online the lobby decides), then the fee; no money, no ride.
  function rentDrive(v) {
    const i = vehicles.indexOf(v);leaveGamePilot();
    mp.claim(i, 'd').then(r => {
      if (player.mode !== 'foot') {if (r.ok) mp.release(i, 'd');return;}
      if (!r.ok) {notice(r.timeout ? 'No answer from the lobby – try again.' : `${mp.nameOf(r.by)} just took it.`, 3);return;}
      const msg = rentals.start(v);if (!msg) {mp.release(i, 'd');return;}
      enterVehicle(v);rentals.rollOut(v);notice(msg, 8);
    });
  }
  // The passenger seats: beside the driver, then the back seats (a car seats five, the helicopter four).
  const PASSENGER_SEATS = ['p', 'p2', 'p3', 'p4'];
  function freeSeat(v) {const i = vehicles.indexOf(v);return PASSENGER_SEATS.find(k => v.hipAnchor(k) && !mp.occupant(i, k)) || null;}
  function tryRide(v) {
    const i = vehicles.indexOf(v), seat = freeSeat(v);if (!seat) {notice('Every seat is taken.', 3);return;}if (v !== caravan) leaveGamePilot();
    mp.claim(i, seat).then(r => {if (player.mode !== 'foot') {if (r.ok) mp.release(i, seat);return;}if (r.ok) enterPassenger(v, seat);else notice(r.timeout ? 'No answer from the lobby – try again.' : 'That seat is taken.', 3);});
  }
  let passengerEngine = null;
  function enterPassenger(v, seat = 'p') {
    watch.hide();if (photo.active) photo.toggle();player.mode = 'passenger';player.vehicle = v;player.seat = seat;player.lookYaw = 0;player.lookPitch = 0;if (v.aircraft) setClip(.12, 1600);
    passengerEngine = audio.engine({motorcycle: 'bike', car: 'car', helicopter: 'heli', plane: 'plane'}[v.kind] || 'car');
    chase.reset();orbit.yaw = orbit.pitch = 0;updateDynamic();// your vehicle's own footprint out of the walkers' solids (the chase camera's view)
    notice(`Riding along with ${driverName(vehicles.indexOf(v))} · look around with the right stick · R3 / V first / third person · □ get out when stopped`, 5);
  }
  function exitPassenger() {
    const v = player.vehicle, i = vehicles.indexOf(v), seat = player.seat || 'p', hip = v.hipAnchor(seat), left = !v.aircraft && hip && hip.pos.x < -.1;mp.release(i, seat);if (passengerEngine) passengerEngine.stop();passengerEngine = null;
    player.mode = 'foot';player.vehicle = null;player.seat = null;setClip(.05, 450);$('speedo').classList.remove('air');updateDynamic();
    // Out on your own side of the car (behind the driver: the left).
    const f = v.forward(), r = left ? {x: f.z, z: -f.x} : {x: -f.z, z: f.x}, d = (v.width || 1.8) / 2 + .7, p = v.aircraft ? {x: v.x + r.x * 1.8 - f.x * 1.8, z: v.z + r.z * 1.8 - f.z * 1.8} : {x: v.x + r.x * d, z: v.z + r.z * d};
    const sp = spawnNear(p, player.eye, undefined, 6);if (sp) {player.x = sp.x;player.z = sp.z;player.feet = sp.y;}player.yaw = v.yaw;player.pitch = 0;
  }
  // Firepit: throw logs, take a beer, sit on the benches.
  let beerT = 0;
  // ---------- Stash boosts (30 s, random): 3× running speed, 3× jump height or bullet time ----------
  const BOOSTS = {speed: '⚡ 3× running speed', jump: '🦘 3× jump height', slowmo: '⏳ Bullet time – the world slows down'};
  let boost = null;
  const boostIs = k => !!boost && boost.kind === k;
  const worldScale = () => boostIs('slowmo') ? .35 : 1;
  function stashPrompt() {
    if (player.mode !== 'foot') return null;
    const o = lookTarget(), it = o?.userData.stashItem || stash.nearest(player, player.feet);if (!it) return null;
    if (!it.ready) return {text: 'Nothing left here – come back later', act: () => {}};
    return {text: it.kind === 'line' ? '□ Snort a line' : '□ Use the needle', act: () => takeBoost(it)};
  }
  function takeBoost(it) {
    stash.use(it);const kinds = Object.keys(BOOSTS), kind = kinds[Math.floor(Math.random() * kinds.length)];
    boost = {kind, t: 30};audio.sfx(it.kind === 'line' ? 'sniff' : 'needle');audio.muffle(kind === 'slowmo');
    notice(`${BOOSTS[kind]} for 30 seconds!`, 4);
  }
  // ---------- Shops (Joker and Kiwi) and money in kroner ----------
  const wallet = shops.wallet, KR = shops.kr, GREET = ['Hei! Velkommen inn.', 'Hei hei!', 'God dag!', 'Hei, si fra om du trenger hjelp.'];
  let basket = [], walletT = 0, lastShop = null, bag = null;
  function earn(amount, why) {if (!(amount > 0)) return;wallet.earn(amount);walletT = 6;audio.sfx('coin');notice(`+${KR(amount)} · ${why}`, 4);}
  // ---------- Badges, the photo hunt and best scores (issue #58) ----------
  const badges = window.GameBadges.create({root: view, pay: kr => {wallet.earn(kr);walletT = 6;audio.sfx('coin');}, sound: n => audio.sfx(n),
    labels: {kayak: kayak ? kayak.racks.map(r => r.name.replace(/ \(.*\)/, '')) : []}});
  const markBadge = id => {if (!(badges.records.marks || {})[id]) badges.record('mark', {id});};
  // ---------- E-scooters and city bikes (issue #57): trips and prices ----------
  // Others' locked city bikes (their state's cb) cannot be taken; a vehicle with a driver is in use.
  function lockedByOthers() {const m = new Map();if (mp) for (const r of mp.remotes.values()) if (r.st && r.st.cb >= 0) m.set(r.st.cb, r.name);return m;}
  rentals = rides ? rides.manager({wallet, kr: KR, notice, audio, vehicles, toLocal: world.toLocal, drive: v => rentDrive(v), onPaid: () => {walletT = 6;}, lockedByOthers,
    inUse: v => {const i = vehicles.indexOf(v);return !!mp.occupant(i, 'd') || lockedByOthers().has(i);}}) : null;
  // ---------- Jobs: food delivery and taxi (issue #56), from the phone (D-pad → / P) or the job signs ----------
  jobs = window.GameJobs.create({T, lib, scene, data: window.JOBS || {doors: [], pickups: []}, toWorld, toLocal: world.toLocal, heightAt, avatars: window.GameAvatars.create({T, lib}), audio, notice, earn, map, root: view,
    onShiftEnd: r => oddJobs && oddJobs.recordOther ? oddJobs.recordOther(r) : null});// the best shift is saved with the odd jobs' (issue #248)
  scene.add(jobs.group);for (const j of JOB_SIGNS) {jobs.addSign(j.x, j.z, j.yaw);jobs.addPickup(j.pickup);}interactables.push(...jobs.hitboxes);
  // Driver jobs (issue #248): the walk-in cafés and takeaways near home are pickups too; every walk-in place and every bus and tram
  // stop is a taxi destination (so the rank at Oslo S has fares).
  if (places) for (const R of places.rooms) {
    const at = b => toWorld(...R.prep.at(R.plan.aDoor, b)), d = R.prep.at(R.plan.aDoor, -2);
    if (['cafe', 'bakery', 'fastfood', 'kiosk'].includes(R.p.kind) && Math.abs(d[0]) < 740 && Math.abs(d[1]) < 740) jobs.addPickup({x: d[0], s: d[1], name: R.p.name, kind: R.p.kind === 'fastfood' ? 'fast_food' : 'café', cuisine: R.K.label});
    jobs.addPlace({a: R.p.name, w: at(-1.5), c: at(-6)});
  }
  if (transit) for (const P of transit.timetable.places) {const q = P.poles[0];if (q && !P.metro) {const w = toWorld(q.x, q.s);jobs.addPlace({a: `${P.name} (stop)`, w, c: w});}}
  if (drive) Object.assign(drive.ctx, {get player() {return player;}, camera, map, jobs, vehicles, notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why), tryDrive: v => tryDrive(v),
    occupied: i => !!mp && mp.occupied(i), changed: () => updateDynamic(), record: r => oddJobs && oddJobs.recordOther ? oddJobs.recordOther(r) : null, stopOdd: () => {if (oddJobs && oddJobs.cur) oddJobs.stop('switch');}});
  // ---------- Odd jobs (issue #225, game-oddjobs.js): job boards round the city and fifteen small jobs ----------
  if (window.GameOddJobs && window.OddJobs && window.GameWeapons) {
    oddJobs = window.GameOddJobs.create({T, lib, scene, overlay: overlayScene, view, data: window.ODDJOBS, audio, W: window.GameWeapons, store: window.localStorage});
    Object.assign(oddJobs.ctx, {get player() {return player;}, camera, groundAt, toWorld, toLocal: world.toLocal, notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why), map, mark: id => markBadge(id),
      cars: () => vehicles, avatars: window.GameAvatars.create({T, lib}), kayak, jobs, openPhone: () => openPhone('taxi'), startDrive: id => drive && drive.startFromBoard(id), addPant: n => wallet.addPant(n), snowy: () => (light ? light.snow : 0) > .2,
      stopOld: () => {if (jobs.shift) jobs.stop('quit');}, kick: (pitch, yaw) => {player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch + pitch));player.yaw += yaw;},
      solids: {add: list => collision.addStatic(walkWorld, list), remove: list => collision.removeStatic(walkWorld, list)},
      clear: (x, z) => collision.canStand(walkWorld, {x, z}, 1.6, groundAt(x, z)),
      // The dog's lead pulls you (a step through the walk world, so not through walls).
      moveActor: (p, dx, dz) => {const r = collision.move(walkWorld, {x: p.x, z: p.z}, {x: dx, z: dz}, 1.6, p.feet);p.x = r.x;p.z = r.z;},
      blockDist: (o, d, max) => {const mv = walkWorld.moving;walkWorld.moving = null;try {for (let t = .3; t < max; t += .3) {const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;if (collision.hitsSolid(walkWorld, {x, z}, y - .02, y + .02) || y < terrainAt(x, z) - .05) return t;}return Infinity;} finally {walkWorld.moving = mv;}}});
  }
  // ---------- Lobby games (issue #257, game-lobby-games.js): tag and capture the flag, a scavenger hunt, the Golden Cat heist ----------
  if (window.GameLobbyGames && window.LobbyGames) {
    lobbyGames = window.GameLobbyGames.create({T, lib, scene, data: window.LOBBY_GAMES, audio, store: window.localStorage});
    const lgRects = window.Surroundings.walkRects(D.terrain.half, world.playHalf, DISTRICTS);
    if (lobbyGames) {Object.assign(lobbyGames.ctx, {get player() {return player;}, camera, you: () => mp && mp.net.online ? mp.net.you : 0, now: gamesNow, peers: gamesPeers, notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why),
      toWorld, toLocal: world.toLocal, groundAt, clear: (x, z) => collision.canStand(walkWorld, {x, z}, 1.6, groundAt(x, z)), avatars: window.GameAvatars.create({T, lib}), vehicles: () => vehicles, occupied: i => !!mp && mp.occupied(i),
      move: (p, dx, dz) => {const r = collision.move(walkWorld, {x: p.x, z: p.z}, {x: dx, z: dz}, 1.6, p.y);return {x: r.x, z: r.z, y: r.y};}, solids: {add: list => collision.addStatic(walkWorld, list), remove: list => collision.removeStatic(walkWorld, list)},
      waypoint: (x, s) => {map.waypoint = {x, s};}, minimap: () => !!map.minimap, play: g => startMinigame(g), inWorld: (x, s) => lgRects.some(r => x >= r.x0 && x <= r.x1 && s >= r.s0 && s <= r.s1)});lobbyGames.mountUi(view);}
  }
  // ---------- City places (issue #254, game-city-places.js): Oslo S's trains, the Ullevaal penalties, MUNCH and the Botanical garden, the Akershus ghost walk ----------
  const city = window.GameCityPlaces && window.CityPlaces ? window.GameCityPlaces.create({T, lib, world, audio, store: window.localStorage}) : null;
  if (city) {Object.assign(city.ctx, {get player() {return player;}, camera, notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why), pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;},
    money: () => wallet.money, now: gamesNow, day: () => light.state ? light.state.day : 1, play: g => startMinigame(g), markBadge: id => markBadge(id), avatars: window.GameAvatars.create({T, lib}), waypoint: (x, s) => {map.waypoint = x === null || x === undefined ? null : {x, s};},
    travel: (x, s, yaw, y) => {world.buildGround(x, s, 60);const w = world.toWorld(x, s);place(w.x, w.z, yaw, y);updateDynamic();},
    solids: {add: list => collision.addStatic(walkWorld, list), remove: list => collision.removeStatic(walkWorld, list)}, floors: (k, l, on) => iceFloors(k, l, on),
    ticket: transit ? {get until() {return transit.ticketUntil;}, set until(v) {transit.ticketUntil = v;}} : null, treeKit: world.treeKit, treeField: world.treeField,
    phone: {shoot: (c, where) => phone && phone.shoot(c, where), open: app => openPhone(app)},
    unlock: () => {if (document.pointerLockElement === canvas) document.exitPointerLock();}, lock: () => {if (started && !paused && !map.open) lockPointer();}});city.mountUi(view);}
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const wpTo = w => {const l = world.toLocal(w.x, w.z);map.waypoint = {x: l.x, s: l.s};notice('Waypoint set – the purple pin and the minimap show the way.', 3);};
  // ---------- Licences (issue #59): tests at the driving school, the airstrip and the site office; the drone test on the phone ----------
  // Without the licence a vehicle's driver's seat stays closed (riding along stays free); the test vehicle is yours during the test.
  const lic = GL.create({T, scene, root: view});
  // Street races, car tuning and the car meet (issue #249): game-races.js, car-tuning.js, game-carmeet.js.
  {
    const lobby = () => mp ? [...mp.remotes.values()] : [];
    if (window.GameRaces && window.StreetRaces && window.RACES) races = window.GameRaces.create({T, scene, toWorld, toLocal: world.toLocal, heightAt, audio, store: localStorage, notice, earn, markBadge, map, player: () => player, lobby});
    const tuning = window.CarTuning && fleet ? window.CarTuning.create({T, fleet}) : null;
    if (window.GameFornebu && window.FornebuSport) fornebu = window.GameFornebu.create({T, lib, scene, toWorld, toLocal: world.toLocal, terrain: world.heightWorld, audio, store: localStorage, notice, earn, markBadge, player: () => player, lobby,
      now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(), onSolids: (k, l, on) => world.west ? world.west.onSolids(k, l, on) : iceSolids(l, on), onFloors: (k, l, on) => world.west && world.west.onFloors ? world.west.onFloors(k, l, on) : iceFloors(k, l, on)});// issue #250 (floors in the walking and the vehicle worlds: a car needs a floor under it where the strip or a ramp is over the ground)
    if (tuning && window.GameCarMeet) meet = window.GameCarMeet.create({T, lib, scene, toWorld, toLocal: world.toLocal, heightAt, audio, store: localStorage, notice, earn, markBadge, menu: lic.menu, tuning, fleet, vehicles, lobby, player: () => player,
      pay: kr => {if (!wallet.pay(kr)) return false;walletT = 6;return true;}, onSolids: iceSolids});
  }
  // Moving traffic and people on the main streets (issue #261, traffic.js + game-traffic.js): off / some / a lot in the settings.
  if (window.GameTraffic && window.Traffic && fleet) traffic = window.GameTraffic.create({T, scene, world, fleet, transit, collision, audio,
    vehicleWorld: () => worldFor(1.25), walkWorld: () => walkWorld, clock: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(),
    ground: (x, z, hx, hz) => {if (hx !== undefined && world.bridges) {const y = world.bridges.alongAt(x, z, hx, hz);if (y !== null) return y;}return groundAt(x, z);},
    roads: [D.roads, ...DISTRICTS.map(d => d.roads)], selects: [$('trafficStart'), $('trafficPause')], storage: (() => {try {return localStorage;} catch {return null;}})(),
    hooks: {player: () => player, light: () => light.state, weather: () => weather.state, quiet: () => !!(races && races.race), blockers: () => vehicleBlockers,
      keepOut: () => window.FornebuSport ? window.FornebuSport.trafficBoxes() : [],// no traffic cars or walkers on Fornebu's drag strip, drift school or stunt ground (issue #250)
      closed: () => window.STREET_LIFE && street.some(m => m.on === true) ? [{p: window.STREET_LIFE.route, hw: window.STREET_LIFE.hw}] : [],
      others: () => [...(mp ? [...mp.remotes.values()].filter(r => r.seen).map(r => ({x: r.pos.x, z: r.pos.z, y: r.pos.y, r: .6})) : []), ...(taxiCall ? taxiCall.blockers() : [])]}});// (and your called taxi, issue #301)
  for (const [k, at] of Object.entries(LIC_SIGNS)) {
    const lines = {school: ['TRAFIKKSKOLE', 'Soria Moria', 'Førerkort B · A', '□ teori og oppkjøring'], airfield: ['FLYSKOLE', 'Torshovdalen', 'PPL(A) · PPL(H)', '□ teori og flyprøve'], site: ['ANLEGG', 'Kompetansebevis', 'M · G · klasse C', '□ teori og prøve']}[k];
    const g = lic.sign(lines);g.position.set(at.x, groundAt(at.x, at.z), at.z);g.rotation.y = at.yaw;scene.add(g);lib.mergeStatic(g);
  }
  const siteMachine = kind => site ? site.machines.find(m => m.kind === kind) : null;
  const licVehicle = id => ({B: schoolCar, A: schoolBike, C: siteMachine('tipper'), M: siteMachine('loader'), G: siteMachine('tower'), PPLA: plane, PPLH: heli})[id] || null;
  const licOrigin = c => c.origin === 'plane' ? AIR.plane : c.origin === 'heli' ? AIR.heli : null;
  let licTest = null;// {id, L, v, course, gates, phase: 'goto' | 'drive' | 'failed', run, prevLoad, paid (the practical fee paid, 0 for a free retry)}
  // The licence a vehicle's driver's seat still needs (null: you may drive it).
  function licAllowed(v) {const need = GL.need(v);if (!need || lic.has(need)) return null;if (licTest && licTest.v === v && licTest.phase !== 'failed') return null;return need;}
  function licNeedText(need, what) {const L = GL.byId[need], P = GL.PLACES[L.place];return `${what ? `The ${what} needs` : 'You need'} ${L.tag}: ${L.place === 'online' ? 'take Luftfartstilsynet’s free online test on your phone (D-pad → / P, Licences)' : `take the test at ${P.name}, ${P.where}`}`;}
  function licWay(need) {const L = GL.byId[need];if (L.place === 'online') openLicPhone();else wpTo(LIC_SIGNS[L.place]);}
  function licPlaceNear() {if (player.mode !== 'foot') return null;for (const [k, at] of Object.entries(LIC_SIGNS)) if (Math.hypot(player.x - at.x, player.z - at.z) < 2.6 && Math.abs(player.feet - groundAt(at.x, at.z)) < 2) return k;return null;}
  function licPrompt() {const k = licPlaceNear();if (!k) return null;return {text: `□ ${GL.PLACES[k].name}: licence tests (${GL.LICENCES.filter(l => l.place === k).map(l => l.short).join(', ')})`, act: () => openLicPlace(k)};}
  function licItem(L) {
    const have = lic.has(L.id), th = !!lic.state.theory[L.id], f = lic.fees(L), fee = f.theory + f.practical, mine = licTest && licTest.id === L.id;
    const sub = have ? `✓ passed ${lic.state.have[L.id]} · ${L.covers}` : mine ? (licTest.phase === 'goto' ? `Your test is waiting: get into ${L.vehicle}` : 'Your test is going on') :
      `${L.covers} · ${th ? 'theory passed, practical test' : L.theoryOnly ? 'five questions' : 'theory (five questions) and a practical test in ' + L.vehicle} · ${fee ? KR(fee) + (L.fee.theory && !th && !f.theory ? ' (the theory retry is free)' : '') : lic.state.fails[L.id] ? 'free retry' : 'free'}${lic.missing(L.id).length ? ` · needs ${lic.missing(L.id).map(r => GL.byId[r].tag).join(' and ')} first` : ''}`;
    return {label: `${have ? '✓' : L.icon} ${L.name}`, sub, done: have, act: () => licBegin(L.id)};
  }
  function openLicPlace(k) {
    watch.hide();
    lic.menu.show({title: () => `${GL.PLACES[k].name} · ${KR(wallet.money)}`, note: () => ({school: 'Førerprøven: the theory test and the practical driving test', airfield: 'The theory test and a flight test with the examiner', site: 'Operator’s certificates (Arbeidstilsynet’s classes) and class C'})[k],
      items: () => [...GL.LICENCES.filter(l => l.place === k).map(licItem), {label: 'Close', act: () => {}}]});
  }
  function licPhoneItems() {
    const items = [];
    if (licTest) items.push({text: `⏹ Stop the ${licTest.L.short} test`, sub: licTest.phase === 'goto' && licTest.paid ? 'The practical fee is paid back' : licTest.paid ? 'The fee is not paid back' : 'This try was free', act: () => licEnd('cancel')});
    for (const L of GL.LICENCES) {
      const have = lic.has(L.id), P = GL.PLACES[L.place];
      items.push({text: `${have ? '✓' : L.icon} ${L.name}`, sub: have ? `Passed ${lic.state.have[L.id]} · ${L.covers}` : L.place === 'online' ? `${L.covers} · take the free online test now` : `${L.covers} · at ${P.name}: set the waypoint`, off: have,
        act: () => {if (L.place === 'online') licBegin(L.id);else if (licPlaceNear() === L.place) openLicPlace(L.place);else wpTo(LIC_SIGNS[L.place]);}});
    }
    items.push({text: 'Back', act: () => openPhone()});
    return items;
  }
  function openLicPhone() {watch.hide();jobs.phone.show(licPhoneItems, () => `🪪 Licences · ${lic.count} of ${lic.total}`);}
  const licInUse = v => {const d = mp.occupant(vehicles.indexOf(v), 'd');return (!!d && d !== mp.net.you) || (v === caravan && !!gp);};
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  function licBegin(id) {
    const L = GL.byId[id];
    if (lic.has(id)) {notice(`You already have ${L.name}.`, 3);return;}
    if (licTest) {notice(licTest.id === id ? (licTest.phase === 'goto' ? `Your ${L.short} test is waiting: get into ${L.vehicle}.` : 'Finish the test first.') : `Finish or stop your ${licTest.L.short} test first (phone: Licences).`, 4);return;}
    const miss = lic.missing(id);if (miss.length) {notice(`${L.name} needs ${miss.map(r => GL.byId[r].name).join(' and ')} first.`, 4);return;}
    if (drunk > 0) {notice('The examiner smells alcohol: come back sober (the limit for driving and flying is 0.2 per mille).', 5);return;}
    if (jobs.shift) {notice('Stop your job first (phone: D-pad → / P).', 3);return;}
    const v = L.theoryOnly ? null : licVehicle(id);if (!L.theoryOnly && !v) {notice('The test vehicle is not in this world.', 3);return;}
    if (v && licInUse(v)) {notice(`${cap(L.vehicle)} is in use – try again in a moment.`, 4);return;}
    // A part you failed before is free to take again.
    const theory = !!lic.state.theory[id], fee = lic.fees(L), cost = fee.theory + fee.practical;
    if (wallet.money < cost) {notice(`Not enough money: ${theory ? 'the practical test costs' : 'the test costs'} ${KR(cost)}, you have ${KR(wallet.money)}.`, 4);return;}
    if (theory) {licPractical(L);return;}
    if (fee.theory) {wallet.pay(fee.theory);audio.sfx('register');walletT = 5;}
    lic.menu.quiz(L, answers => {
      if (!answers) {notice('You left the theory test.', 3);return;}
      const sc = GL.score(L.quiz, answers);
      if (sc.wrong > L.maxWrong) {
        lic.failed(id, 'theory');audio.sfx('locked');
        notice(`Theory not passed: ${sc.right} of ${L.quiz.length} right (at most ${L.maxWrong} wrong). The right answers were: ${L.quiz.filter((q, i) => answers[i] !== q.ok).map(q => `“${q.a[q.ok]}”`).join(', ')}. Read up and try again${L.fee.theory ? ' – the next try is free' : ''}.`, 10);return;
      }
      lic.passTheory(id);
      if (L.theoryOnly) {lic.grant(id);audio.sfx('cheer');notice(`${L.icon} Passed: ${sc.right} of ${L.quiz.length} right. You have the drone certificate A1/A3 now – you may fly the FPV drone (hold △).`, 7);return;}
      notice(`Theory passed (${sc.right} of ${L.quiz.length} right). Now the practical test.`, 4);licPractical(L);
    });
  }
  function licPractical(L) {
    const v = licVehicle(L.id);if (licInUse(v)) {notice(`${cap(L.vehicle)} is in use – try again in a moment.`, 4);return;}
    const paid = lic.fees(L).practical;
    if (paid) {if (!wallet.pay(paid)) {notice(`Not enough money for the practical test (${KR(paid)}).`, 4);return;}audio.sfx('register');walletT = 5;}
    const course = GL.COURSES[L.course];
    // The test vehicle (and the crane's loads) go back to their places first if someone left them elsewhere.
    if (player.vehicle !== v) {
      if (v.aircraft) {if (!v.grounded || Math.hypot(v.x - v.home.x, v.z - v.home.z) > 3) v.reset();}
      else if (Math.hypot(v.x - v.spawn[0], v.z - v.spawn[2]) > 4) {v.netSet(v.spawn);v.speed = 0;}
    }
    if (course.crane && site) for (const l of site.loads) if (!l.hooked && l.home) l.p.copy(l.home);
    licTest = {id: L.id, L, v, course, gates: GL.resolve(course, {toWorld, groundAt, origin: licOrigin(course)}), phase: 'goto', run: null, prevLoad: null, paid};
    lic.rings.show(licTest.gates, 0);
    if (player.mode === 'vehicle' && player.vehicle === v) licDrive();
    else {wpTo(v);notice(`Get into ${L.vehicle} – the waypoint shows it. The test starts when you sit in it${course.timeS ? `; it takes at most ${GL.mmss(course.timeS)}` : ''}.`, 7);}
  }
  function licDrive() {
    const t = licTest;t.phase = 'drive';t.run = new GL.Practical(t.course, t.gates);t.prevLoad = t.v.hook ? t.v.hook.load : null;map.waypoint = null;audio.sfx('beep');
    notice(`${t.L.icon} ${t.L.short} test: ${t.gates[0].say || 'through the rings in order'}${t.course.limit ? ` · keep to ${t.course.limit} km/h` : ''}`, 7);
  }
  function licFail(text) {
    const t = licTest;lic.failed(t.id, 'practical');lic.rings.hide();lic.hud('');audio.sfx('whistle');
    const seat = player.mode === 'vehicle' && player.vehicle === t.v;lic.last = {id: t.id, passed: false, text, why: t.run ? t.run.why : null, at: world.toLocal(t.v.x, t.v.z), t: t.run ? t.run.t : 0};
    notice(`${t.L.icon} Not passed: ${text}${seat ? (t.v.aircraft ? ' Land, and the examiner takes the aircraft back.' : ' The examiner stops the vehicle and takes over.') : ''} Try again at ${GL.PLACES[t.L.place].name} – the next try is free.`, 10);
    // Still in the seat: the examiner takes over (a car or machine is stopped; an aircraft you land first).
    if (player.mode === 'vehicle' && player.vehicle === t.v && GL.need(t.v) && !lic.has(GL.need(t.v))) t.phase = 'failed';else licTest = null;
  }
  function licEnd(why) {
    const t = licTest;if (!t) return;
    if (t.phase === 'drive') {t.run.fail(why);licFail(GL.failText(t.run));return;}
    licTest = null;lic.rings.hide();lic.hud('');
    const back = t.phase === 'goto' ? t.paid : 0;if (back) {wallet.earn(back);walletT = 5;}
    notice(why === 'taken' ? `Someone took ${t.L.vehicle}${back ? ` – the practical fee (${KR(back)}) is paid back` : ''}. Try again later.` : back ? `You stopped the test – ${KR(back)} paid back.` : 'You stopped the test.', 5);
  }
  // Every frame, after the vehicles have moved.
  function licTick(dt) {
    const t = licTest;if (!t) return;
    const v = t.v, inV = player.mode === 'vehicle' && player.vehicle === v;
    if (t.phase === 'goto') {
      if (!inV) {if (licInUse(v)) {licEnd('taken');return;}lic.hud(`<b>${t.L.icon} ${t.L.short} test</b><span>Get into ${t.L.vehicle} (the waypoint shows it)</span><small>Phone (D-pad → / P) · Licences: stop the test</small>`);return;}
      licDrive();
    }
    if (t.phase === 'failed') {if (!inV) licTest = null;return;}
    const r = t.run, hook = v.hook, load = hook ? hook.load : null, agl = v.aircraft ? v.y - groundAt(v.x, v.z) : 0;
    const before = r.i;
    r.step({dt, x: v.x, y: v.aircraft ? v.pos.y : v.y, z: v.z, speed: v.speed || 0, agl, grounded: v.aircraft ? !!v.grounded : true, crashed: !!v.broken, inVehicle: inV,
      point: t.course.crane && hook ? hook.p : null, loaded: !!load, dropped: t.prevLoad && !load ? {x: t.prevLoad.p.x, z: t.prevLoad.p.z} : null});
    t.prevLoad = load;
    if (r.state === 'passed') {lic.grant(t.id);lic.last = {id: t.id, passed: true, t: r.t};licTest = null;lic.rings.hide();lic.hud('');audio.sfx('cheer');notice(`${t.L.icon} Passed in ${GL.mmss(r.t)}! You have ${t.L.tag.replace(/^(a|the) /, '')} now – ${t.L.covers}.`, 8);return;}
    if (r.state === 'failed') {licFail(GL.failText(r));return;}
    if (r.i !== before) {audio.sfx('beep');if (r.gate.say) notice(r.gate.say, 5);}
    lic.rings.show(t.gates, r.i);
    const g = r.gate, lim = r.limitNow(), kmh = Math.round(Math.abs(v.speed || 0) * 3.6), rings = t.gates.filter(x => x.k === 'ring').length, done = t.gates.slice(0, r.i).filter(x => x.k === 'ring').length;
    const what = g.k === 'ring' ? `ring ${done + 1} of ${rings}` : g.k === 'hold' ? `hover ${Math.min(g.hold, r.holdT).toFixed(1)} of ${g.hold} s` : g.k === 'land' ? 'land and stop' : g.k === 'stop' ? 'stop in the green ring' : g.k === 'hook' ? 'hook a load' : 'set the load down';
    const line = t.course.crane ? (load ? 'Load on the hook' : 'No load on the hook') : `${kmh} km/h${lim ? ` · limit ${lim}` : ''}${v.aircraft ? ` · ${Math.max(0, Math.round(agl))} m up` : ''}`;
    lic.hud(`<b>${t.L.icon} ${t.L.short} test · ${what}</b><span class="${lim && kmh > lim ? 'late' : ''}">${line}${r.left !== null ? ` · ${GL.mmss(r.left)} left` : ''}</span>${g.say ? `<small>${g.say}</small>` : ''}`);
  }
  // After a failed test the examiner stops a car or machine and you get out; an aircraft you land first.
  function licExaminer(input) {
    const t = licTest;if (!t || t.phase !== 'failed' || player.mode !== 'vehicle' || player.vehicle !== t.v) return;
    const v = t.v;
    if (v.aircraft) {if (v.grounded && v.speed < 2) exitVehicle();return;}
    input.move.x = input.move.y = 0;input.look.x = input.look.y = 0;input.held.l1 = input.held.r1 = false;input.pressed.delete('cross');
    input.r2 = v.speed < -.4 ? 1 : 0;input.l2 = v.speed > .4 ? 1 : 0;
    if (Math.abs(v.speed) < .5) exitVehicle();
  }
  // The phone's job apps (issues #56, #247): Jobs, Taxi, Rides and Licences are lists in game-jobs.js's `phone`;
  // the phone itself (home screen, Camera, Photos, Messages …) is game-phone.js.
  function jobItems() {
    const s = jobs.shift, items = [];
    if (s && s.kind === 'delivery') items.push({text: '🛵 Stop delivering', sub: `${s.n} delivered · ${Math.round(s.total)} kr this shift`, act: () => jobs.stop('phone')});
    else items.push({text: '🛵 Deliver food', sub: 'Pick up orders at cafés, restaurants, Joker and Kiwi and take them to street doors before the time runs out – walk, run, ride or drive', act: () => jobs.startDelivery(player)});
    if (drive) {// the driver jobs (issue #248)
      const dj = drive.job;
      if (dj) items.push({text: `${dj.mode === 'tram' ? '🚋' : '🚌'} Stop the ${dj.mode} job`, sub: `${dj.n} stops · ${Math.round(dj.kr)} kr this shift`, act: () => drive.stop('phone')});
      else {
        if (!(s && s.courier)) items.push({text: '🚲 Bike courier', sub: 'Food on a bicycle or a moped – stop at the café and at the door, fast = tips', act: () => drive.startFromBoard('courier')});
        items.push({text: '🚌 Bus driver', sub: 'A real Ruter line stop by stop – the waypoint shows the nearest terminus', act: () => drive.startFromBoard('bus')});
        items.push({text: '🚋 Tram driver', sub: 'The SL18 on its rails – keep the timetable', act: () => drive.startFromBoard('tram')});
      }
    }
    items.push({text: '🚕 Taxi', sub: 'Turn on taxi in a car, or go to the taxi rank', keep: true, act: () => phoneApp('taxi', () => openPhone('jobs'))});
    items.push({text: 'Close', act: () => {}});
    return items;
  }
  function taxiItems() {
    const s = jobs.shift, items = taxiCall ? taxiCall.phoneItems() : [], car = player.mode === 'vehicle' && player.vehicle && player.vehicle.kind === 'car' ? player.vehicle : null;// calling a taxi first (issue #301)
    if (s && s.kind === 'taxi') items.push({text: '🚕 Turn the taxi off', sub: `${s.n} fare${s.n === 1 ? '' : 's'} · ${Math.round(s.total)} kr this shift`, act: () => jobs.stop('phone')});
    else items.push({text: '🚕 Turn on taxi', sub: !lic.has('B') ? 'Taxi driving needs førerkort klasse B (Soria Moria Trafikkskole)' : car ? 'Pick up passengers and drive them where they want to go – smooth, fast driving earns tips' : 'Sit in a car as the driver first', off: !car || !lic.has('B'), act: () => jobs.startTaxi(car, vehicles.indexOf(car))});
    if (drive && !(s && s.kind === 'taxi')) items.push({text: '🚖 The taxi rank at Oslo S', sub: 'Set the waypoint – sit in a taxi there and the shift starts', act: () => drive.startFromBoard('taxi')});
    items.push({text: 'Close', act: () => {}});
    return items;
  }
  function rideItems() {
    const dist = window.GameMap.distanceText, items = [];
    if (rentals) {
      const t = rentals.trip;if (t && t.locked) items.push({text: `🔒 Your locked city bike · ${window.GameRentals.clock(t.t)}`, sub: `Set the waypoint to it – return it to a dock within ${window.GameRentals.NOT_RETURNED.afterS / 60} min of locking it`, act: () => wpTo(t.v)});
      const sc = rentals.nearestScooter(player);if (sc) items.push({text: `🛴 Nearest e-scooter · ${dist(sc.dist)}`, sub: `Set the waypoint · ${rentals.priceText('scooter')}`, act: () => wpTo(sc.v)});
      const dk = rentals.nearestDock(player);if (dk) items.push({text: `🚲 ${dk.dock.name} · ${dist(dk.dist)}`, sub: `${dk.dock.count.bike} bike${dk.dock.count.bike === 1 ? '' : 's'}, ${dk.dock.count.ebike} e-bike${dk.dock.count.ebike === 1 ? '' : 's'} free · set the waypoint · ${rentals.priceText('bike')} (e-bike ${window.GameRentals.PLANS.ebike.per_min_pricing[0].rate} kr/min)`, act: () => wpTo(dk.dock.centre)});
    }
    if (!items.length) items.push({text: 'No e-scooter or city bike dock near', off: true, act: () => {}});
    items.push({text: 'Close', act: () => {}});
    return items;
  }
  function phoneApp(id, back) {
    watch.hide();
    if (id === 'licences') jobs.phone.show(licPhoneItems, () => `🪪 Licences · ${lic.count} of ${lic.total}`, back);
    else if (id === 'taxi') jobs.phone.show(taxiItems, () => `🚕 Taxi · ${KR(wallet.money)}`, back);
    else if (id === 'rides') jobs.phone.show(rideItems, () => '🛴 Rides', back);
    else if (id === 'fish' && water) jobs.phone.show(water.logItems, water.logTitle, back);// the fish log (issue #253)
    else if (id === 'furniture' && furnish) furnish.phone(jobs.phone, back);// My flat: your flat, IKEA delivery, the second-hand shop (issue #259)
    else if (id === 'caches' && caches) jobs.phone.show(caches.phoneItems, caches.phoneTitle, back);// geocaching (issue #263)
    else if (id === 'story' && story) jobs.phone.show(story.phoneItems, story.phoneTitle, back);// the story chain (issue #263)
    else if (id === 'music') jobs.phone.show(soundtrack.phoneItems, soundtrack.phoneTitle, back);// the soundtrack: now playing, next, the list (issue #325)
    else jobs.phone.show(jobItems, () => `🛵 Jobs · ${KR(wallet.money)}`, back);
  }
  // Takes out the phone on its home screen, or straight into an app ('jobs', 'taxi', 'photos', …).
  function openPhone(app = 'home') {watch.hide();if (jobs.phone.open) jobs.phone.close();if (phone) phone.show(app);}
  const phoneUp = () => jobs.phone.open || !!(phone && phone.isOpen);
  const phoneAllowed = () => (player.mode === 'foot' || player.mode === 'vehicle') && !pbBusy() && !map.open && !caseGame?.active && !bag && !gymMenu && !lic.menu.open && !quick && !photo.active && !gear && !storgata?.talking;
  jobs.openPhone = () => openPhone('jobs');
  jobs.phone.onClose = () => setTimeout(() => {if (started && !paused && !(phone && phone.isOpen) && !jobs.phone.open && !map.open) lockPointer();}, 0);// (after a list: the mouse looks again)
  // A picture with the phone (issue #247): one frame without the HUD, made small by the phone.
  function phoneShot(t) {renderFrame(0, t, true);phone.shoot(canvas, placeName());if (!phone.selfie) huntPhoto();}
  // A friend's job (issue #56): riding along with a player who is delivering or driving a taxi, you see their job, follow
  // their waypoint and get half of each payment they get while you are aboard.
  let crew = null, jobHudKey = '';
  function crewTick() {
    const i = player.mode === 'passenger' && player.vehicle ? vehicles.indexOf(player.vehicle) : -1, d = i >= 0 ? mp.occupant(i, 'd') : null, r = d ? mp.remotes.get(d) : null, jb = r && r.st && r.st.jb;
    if (!jb) {crew = null;return null;}
    if (!crew || crew.id !== r.id || crew.k !== jb.k) crew = {id: r.id, k: jb.k, n: jb.n};
    else if (jb.n > crew.n) {crew.n = jb.n;if (jb.kr > 0) earn(Math.round(Math.min(jb.kr, 1000) / 2), `Your share of ${r.name}'s ${jb.k === 'taxi' ? 'taxi fare' : 'delivery'}`);}
    if (Array.isArray(jb.to) && !jobs.shift) {const l = world.toLocal(+jb.to[0], +jb.to[1]), wp = map.waypoint;if (Number.isFinite(l.x) && Number.isFinite(l.s) && (!wp || Math.hypot(wp.x - l.x, wp.s - l.s) > 5)) map.waypoint = {x: l.x, s: l.s};}
    return {name: r.name, jb};
  }
  function renderJobHud(c) {
    const h = (drive && drive.hud()) || jobs.hud();let html = '';
    if (h) html = `<b>${esc(h.title)}</b><span class="${h.late ? 'late' : ''}">${esc(h.line)}</span>${h.last ? `<small>${esc(h.last)}</small>` : ''}${h.mood !== null ? `<i class="meter mood"><u style="width:${h.mood}%"></u></i>` : ''}<small>${esc(h.help || 'Phone: D-pad → / P')}</small>`;
    else if (c) html = `<b>With ${esc(c.name)} · ${c.jb.k === 'taxi' ? '🚕 taxi' : '🛵 delivery'}</b><span>${esc(c.jb.t)}</span><small>You get half of each payment while you ride along</small>`;
    if (html !== jobHudKey) {jobHudKey = html;const el = $('jobHud');el.innerHTML = html;el.hidden = !html;}
  }
  function shopPrompt() {
    if (player.mode !== 'foot') return null;
    const s = shops.shopAt(player, player.feet), o = lookTarget(), u = (o && o.userData) || {};
    if (u.shopItem) {const {shop, product} = u.shopItem, price = shops.priceOf(shop, product);return {text: `□ Take ${product.name} – ${KR(price)}`, act: () => takeProduct(shop, product, price)};}
    if (u.shopPant) {const n = wallet.pant;return n ? {text: `□ Return ${n} empty bottle${n > 1 ? 's' : ''} – ${KR(n * shops.PANT)}`, act: () => returnPant()} : {text: 'Bottle return – no empty bottles yet', act: () => {}};}
    if (s && (u.shopTill || shops.atTill(s, player))) {
      const mine = basket.filter(b => b.shop === s), total = mine.reduce((t, b) => t + b.price, 0);
      return mine.length ? {text: `□ Pay ${KR(total)} (${mine.length} item${mine.length > 1 ? 's' : ''})`, act: () => payAt(s)} : {text: '□ Talk to the cashier', act: () => s.say(GREET[Math.floor(Math.random() * GREET.length)])};
    }
    return null;
  }
  function takeProduct(shop, product, price = shops.priceOf(shop, product)) {basket.push({shop, product, price});audio.sfx('click');walletT = 8;notice(`${product.name} in the basket – pay at the till`, 2);}
  function returnPant() {const n = wallet.cashPant();audio.sfx('pant');walletT = 6;notice(`The machine takes ${n} bottle${n > 1 ? 's' : ''}: +${KR(n * shops.PANT)}`, 3);}
  function payAt(s) {
    const mine = basket.filter(b => b.shop === s), beerOk = shops.beerAllowed(new Date());
    const refused = beerOk ? [] : mine.filter(b => b.product.beer), buy = mine.filter(b => !refused.includes(b)), total = Math.round(buy.reduce((t, b) => t + b.price, 0) * 100) / 100;
    if (!buy.length) {basket = basket.filter(b => b.shop !== s);s.say('Beklager, jeg kan ikke selge øl nå. Ølsalget er man–fre 08–20 og lør 08–18.');notice('No beer sales now (Norwegian law: Mon–Fri 08–20, Sat 08–18, never on Sunday). The beer goes back.', 5);return;}
    if (!wallet.pay(total)) {s.say(`Kortet ble avvist – du mangler ${KR(total - wallet.money)}.`);audio.sfx('locked');notice(`Card declined: you have ${KR(wallet.money)}, the total is ${KR(total)}.`, 4);return;}
    buy.forEach(b => wallet.add(b.product.id));basket = basket.filter(b => b.shop !== s);
    s.say(refused.length ? `Det blir ${KR(total)}. Ølet må jeg ta tilbake – ølsalget er stengt nå.` : `Det blir ${KR(total)}. Takk for handelen!`);
    audio.sfx('register');walletT = 8;notice(`Paid ${KR(total)}${refused.length ? ' (no beer at this hour)' : ''} · D-pad ↓ or the ↓ key opens your bag`, 4);
  }
  function shopsTick(dt) {
    shops.update(dt, player, camera);walletT = Math.max(0, walletT - dt);
    const s = player.mode === 'foot' ? shops.shopAt(player, player.feet) || (places && places.shopAt(player)) : null;
    if (s && s !== lastShop) s.say(GREET[Math.floor(Math.random() * 2)]);
    // Walking out with unpaid items sets off the alarm, and the items go back on the shelves.
    if (lastShop && s !== lastShop && basket.some(b => b.shop === lastShop)) {audio.sfx('alarm');basket = basket.filter(b => b.shop !== lastShop);notice('BEEP BEEP – the alarm at the door goes off. You put the unpaid items back.', 4);}
    lastShop = s;if (bag && player.mode !== 'foot') {bag = null;renderBag();}
    const show = s || basket.length || bag || walletT > 0, w = $('wallet');w.hidden = !show;if (show) w.textContent = `💰 ${KR(wallet.money)} · 🍾 ${wallet.pant}`;
    const bk = $('basket');bk.hidden = !basket.length;
    if (basket.length) {const total = basket.reduce((t, b) => t + b.price, 0);bk.innerHTML = '<b>Basket</b>' + basket.map(b => `<div>${b.product.name}<span>${KR(b.price)}</span></div>`).join('') + `<div class="total">Total<span>${KR(total)}</span></div><small>Pay at the till</small>`;}
  }
  // The bag: what you have bought (D-pad ↓ / ↓ key on foot).
  if (places) for (const pr of window.GamePlaces.PRODUCTS) if (!shops.products.some(q => q.id === pr.id)) shops.products.push(pr);// the places' goods (issue #200)
  if (water) for (const pr of water.products) if (!shops.products.some(q => q.id === pr.id)) shops.products.push(pr);// a fishing rod, a disposable grill on the grocery shelves (issue #253)
  const USE = {wine: 'drink some: +45 s drunk', read: 'read a bit', keep: 'look at it', parcel: 'open it', beer: 'drink: +30 s drunk, a bottle for the deposit', soda: 'drink: a bottle for the deposit', energy: 'drink: 15 s of 3× speed', food: 'eat: sobers you up', coffee: 'drink: hot, sobers you up a little', wood: 'empty onto the firepit (+3)', board: 'put it down and ride it', rod: 'go fishing (🎣 on the map)', grill: 'light it at a grill place (🔥 Sognsvann)'};
  const bagItems = () => [...Object.entries(wallet.bag).map(([id, n]) => ({p: shops.products.find(x => x.id === id), n})).filter(e => e.p), ...(penny && penny.inBag() ? [{p: penny.item, n: 1}] : [])];
  function openBag() {bag = {sel: 0, stick: false};watch.hide();renderBag();}
  function renderBag() {
    const el = $('bag');el.hidden = !bag;if (!bag) return;const items = bagItems();bag.sel = Math.max(0, Math.min(bag.sel, items.length - 1));
    el.innerHTML = `<b>Bag · ${KR(wallet.money)} · ${wallet.pant} empty bottle${wallet.pant === 1 ? '' : 's'}</b>` + (items.length ? items.map((e, i) => `<div class="${i === bag.sel ? 'sel' : ''}">${e.n} × ${e.p.name}<small>${USE[e.p.use]}</small></div>`).join('') : '<div>Empty – buy something at Joker or Kiwi</div>') + '<small>↑↓ choose · ✕ / Space use · ○ / C close</small>';
    // A long bag scrolls so the chosen item stays in view.
    const sel = el.querySelector('.sel');if (sel) {const t = sel.offsetTop - 34, b = sel.offsetTop + sel.offsetHeight + 30;if (t < el.scrollTop) el.scrollTop = t;else if (b > el.scrollTop + el.clientHeight) el.scrollTop = b - el.clientHeight;}
  }
  function bagInput(input) {
    const y = input.move.y, items = bagItems();
    if (input.pressed.has('up') || (y < -.5 && !bag.stick)) bag.sel = Math.max(0, bag.sel - 1);
    if (input.pressed.has('down') || (y > .5 && !bag.stick)) bag.sel = Math.min(Math.max(0, items.length - 1), bag.sel + 1);
    bag.stick = Math.abs(y) > .5;
    if (input.pressed.has('cross') && items[bag.sel]) useItem(items[bag.sel].p);
    if (input.pressed.has('circle')) bag = null;
    renderBag();input.move.x = input.move.y = 0;['cross', 'circle', 'up', 'down', 'square', 'triangle'].forEach(b => input.pressed.delete(b));
  }
  function useItem(p) {
    if (water && water.useItem(p)) {bag = null;renderBag();return;}// a fishing rod, a disposable grill (issue #253)
    if (p.use === 'board') {bag = null;renderBag();if (player.mode !== 'foot' || player.air || !penny.use(player)) notice('Stand on the ground first.', 2);return;}
    if (p.use === 'wood') {
      if (Math.hypot(player.x - FIRE_POS.x, player.z - FIRE_POS.z) > 8) {notice('Take the firewood to the firepit in the park first.', 3);return;}
      for (let i = 0; i < 3; i++) setTimeout(() => {fire.throwLog({x: player.x, y: player.feet + 1.3, z: player.z});mp.addWood();}, i * 350);notice('You empty the sack of firewood onto the fire.', 3);markBadge('fire');
    } else if (p.use === 'read' || p.use === 'keep') {notice(p.line || `You look at your ${p.name}. Nice.`, 4);return;}
    else if (p.use === 'wine') {audio.sfx('bottleOpen');audio.sfx('gulp');drunk += 45;beerT = 20;notice(`You drink some of the ${p.name}. (+45 s drunk)`, 3);}
    else if (p.use === 'parcel') {const P = window.GamePlaces.PARCEL;audio.sfx('click');notice(`You open the parcel: ${P[Math.floor(Math.random() * P.length)]}.`, 5);}
    else if (p.use === 'beer') {audio.sfx('bottleOpen');audio.sfx('gulp');drunk += 30;beerT = 20;wallet.addPant(1);notice(`You drink a ${p.name}. (+30 s drunk, +1 bottle for the deposit)`, 3);}
    else if (p.use === 'soda') {audio.sfx('bottleOpen');audio.sfx('gulp');drunk = Math.max(0, drunk - 10);wallet.addPant(1);notice(`${p.name} – refreshing. (+1 bottle for the deposit)`, 3);}
    else if (p.use === 'energy') {audio.sfx('bottleOpen');audio.sfx('gulp');boost = {kind: 'speed', t: 15};wallet.addPant(1);notice(`${p.name}: 15 s of 3× speed! (+1 can for the deposit)`, 3);}
    else {drunk = Math.max(0, drunk - (p.sober || 10));audio.sfx('gulp');notice(`You ${p.use === 'coffee' ? 'drink' : 'eat'} ${p.name}.${p.sober ? ` (−${p.sober} s drunk)` : ''}`, 3);}
    wallet.take(p.id);walletT = 4;
  }
  // ---------- Klatreverket Torshov (issue #40): the reception, the routes, climbing ----------
  const GC = window.GameClimbing;let gymMenu = null, gripPrev = {L: false, R: false}, climbMsgT = 0;
  function pickGym() {
    if (player.mode === 'climb' || player.mode === 'hang' || player.mode === 'belay' || gymMenu) return;
    let best = gym, bd = Infinity;for (const g of gyms) {const d = g.distTo(player.x, player.z);if (d < bd) {bd = d;best = g;}}gym = best;
  }
  function gymPrompt() {
    if (!gym.zoneAt(player, player.feet)) return null;
    const o = lookTarget(), u = (o && o.userData) || {};
    if (u.gymDesk) return {text: '□ Reception: day ticket (shoes, harness and chalk included)', act: () => openGymMenu()};
    if (u.gymPartner) {const v = gym.visit();return gym.state.brattkort && v.paid && v.harness && player.mode === 'foot' ? {text: `□ Belay Siri – she climbs a top-rope route in ${gym.belayZone} (you have a brattkort)`, act: () => startBelay(false)} : {text: '□ Talk to Siri (your climbing partner)', act: () => siriTalk()};}
    if (u.gymHang) return {text: '□ Hang on the hangboard (hold L2 + R2)', act: () => startHang()};
    if (u.gymMoon) {const n = gym.moonRoutes.length, next = gym.moonSel + 1 >= n ? -1 : gym.moonSel + 1;return {text: next < 0 ? '□ Moonwall: switch the LEDs off' : `□ Moonwall: light up ${gym.moonRoutes[next].name}`, act: () => {const r = gym.lightMoon(next);audio.sfx('beep');notice(r ? `${r.name}: start on the green hold, blue are the hands, finish on the red one.` : 'Moonwall LEDs off.', 4);}};}
    const dir = camera.getWorldDirection(new T.Vector3()), h = gym.aimAt(camera.position, dir, false);
    if (h && h.face === 'moon') {const r = gym.moonSel >= 0 ? gym.moonRoutes[gym.moonSel] : null;return r ? routePrompt(r) : {text: 'Moonwall – choose a problem at the control box (□) to light it up', act: () => {}};}
    const r = gym.routeAt(camera.position, dir, player);
    return r ? routePrompt(r) : null;
  }
  function routePrompt(r) {
    const v = gym.visit(), label = `${r.name} (${GC.STYLE[r.kind]})`, tell = t => ({text: `${label} – ${t}`, act: () => {notice(t[0].toUpperCase() + t.slice(1) + '.', 3);}});
    if (!v.paid) return tell(`pay entry at the reception first (${gym.priceAt(new Date())} kr)`);
    const verb = r.kind === 'auto' ? 'Clip into the autobelay' : r.kind === 'lead' ? 'Lead' : r.kind === 'rope' ? 'Tie in and climb' : 'Climb', tick = gym.state.ticks[r.id];
    return {text: `□ ${verb}: ${label}${r.kind === 'rope' ? ', Siri belays' : r.kind === 'lead' ? ', Siri belays – clip every bolt' : ''}${tick ? ` · ✓ ${tick}` : ''}`, act: () => startClimb(r)};
  }
  function startClimb(r) {
    watch.hide();if (photo.active) photo.toggle();gymMenu = null;renderGymMenu();
    const c = gym.begin(r);player.mode = 'climb';player.yaw = Math.atan2(c.n.x, c.n.z);player.pitch = .3;gripPrev = {L: false, R: false};
    if ((r.kind === 'rope' || r.kind === 'lead') && gym.siri) gym.siri.say('Partnersjekk: knute, sele, karabin, brems – klar!');
    const off = r.kind === 'rope' || r.kind === 'lead' ? '○ / C take (hang on the rope), ○ again to be lowered' : r.kind === 'auto' ? '○ / C let go, the autobelay lowers you' : '○ / C drop off onto the mat';
    notice(`[[Hold L2 + R2 (or L1 + R1)|Hold both mouse buttons (or Q + R)]] to grip. Let go with one hand, look at the next hold and grip again · left stick: move your body, push up to stand tall · ✕ jump for a far hold · □ ${r.kind === 'lead' ? 'clip the next bolt, then the anchor' : 'chalk up'} · ${off}`, 10);
  }
  function endClimb() {
    const c = gym.climber, ps = c.pose(), n = c.n, floor = c.floorY(ps.feet), x = ps.feet.x + n.x * .6, z = ps.feet.z + n.z * .6;
    gym.end();player.mode = 'foot';$('climbHud').hidden = true;place(x, z, player.yaw, floor);
  }
  function updateClimb(dt, input, dl) {
    const c = gym.climber, curve = v => Math.sign(v) * v * v;
    player.yaw -= input.mouse.dx * .0024 * sensitivity.mouse + curve(input.look.x) * 2.4 * sensitivity.pad * dt;player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - input.mouse.dy * .0024 * sensitivity.mouse - curve(input.look.y) * 1.8 * sensitivity.pad * dt));
    const head = {x: c.hip.x + c.up.x * .62 + c.n.x * .06, y: c.hip.y + c.up.y * .62 + c.n.y * .06, z: c.hip.z + c.up.z * .62 + c.n.z * .06}, sway = dl ? Math.sin(performance.now() / 900) * .04 * dl : 0;
    camera.position.set(head.x, head.y, head.z);camera.rotation.order = 'YXZ';camera.rotation.set(player.pitch + sway, player.yaw, 0);if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}camera.updateMatrixWorld();
    const dir = camera.getWorldDirection(new T.Vector3()), aim = gym.aimAt(camera.position, dir), aimPt = gym.aimPoint(camera.position, dir);
    // Grips: L2 / left mouse button / Q = left hand, R2 / right mouse button / R = right hand (L1 / R1 work too).
    const grip = {L: !!(input.mouse.left || (!input.mouse.right && input.l2 > .5) || input.held.l1), R: !!(input.mouse.right || (!input.mouse.left && input.r2 > .5) || input.held.r1 || input.held.reload)};
    const gripEdge = {L: grip.L && !gripPrev.L, R: grip.R && !gripPrev.R};gripPrev = grip;
    const sq = input.pressed.has('square'), lead = c.style === 'lead';
    const ev = c.update(dt, {grip, gripEdge, aim, aimPoint: aimPt, stick: {x: Math.abs(input.move.x) > .15 ? input.move.x : 0, y: Math.abs(input.move.y) > .15 ? input.move.y : 0}, dyno: input.pressed.has('cross'), chalk: (sq && !lead) || input.pressed.has('down'), clip: sq && lead, letGo: input.pressed.has('circle'), drunk: dl, fit: fitFx});
    for (const e of ev) {
      if (e === 'grab') audio.sfx('hit', {gain: .25});else if (e === 'chalk') audio.sfx('sniff', {gain: .25});else if (e === 'clip') audio.sfx('click', {gain: .6});
      else if (e === 'catch' || e === 'take') audio.sfx('thud', {gain: .35});else if (e === 'catchHard' || e === 'land') audio.sfx('thud', {gain: .7});else if (e === 'landHard') audio.sfx('thud', {gain: 1});
      else if (e === 'deck') {audio.sfx('hit', {gain: 1});audio.sfx('thud', {gain: 1});}else if (e === 'dyno') audio.sfx('throw', {gain: .4});
      else if (e === 'send') {audio.sfx('cheer', {gain: .5});const how = gym.tick(c.route, c.style);notice(`Sent: ${c.route.name} (${GC.STYLE[c.route.kind]}) – ${how}!`, 5);if (gym.siri && (c.style === 'rope' || c.style === 'lead')) gym.siri.say('Bra jobba! 💪');}
      else if (e === 'fall' && c.style !== 'boulder' && c.style !== 'moon' && c.style !== 'campus') gym.siri && c.style !== 'auto' && gym.siri.say('Jeg har deg!');
      if (e !== 'grab') climbMsgT = 3;
    }
    if (c.msg) climbMsgT = Math.max(climbMsgT, .2);climbMsgT -= dt;
    gym.showClimb(camera.position, dir, aim, aim ? gym.classify(c.hands.L.hold ? 'R' : 'L', aim) : null);
    const ps = c.pose();player.x = ps.feet.x;player.z = ps.feet.z;player.feet = ps.feet.y;
    // HUD: the route, the pump, height, clips and what to do.
    const r = c.route, hgt = Math.max(0, ps.feet.y - c.floorY(ps.feet)), el = $('climbHud');el.hidden = false;
    const dot = r.moon ? '#42a5f5' : '#' + r.hex.toString(16).padStart(6, '0');
    el.innerHTML = `<b><i class="dot" style="background:${dot}"></i>${r.name} · ${GC.STYLE[r.kind]}${c.offRoute ? ' · <span class="warn">off route</span>' : ''}</b>`
      + `<span>Pump</span><i class="meter pump"><u style="width:${Math.round(c.pump * 100)}%;background:${c.pump > .8 ? '#ff5252' : c.pump > .55 ? '#ffb02e' : '#66d17a'}"></u></i>`
      + `<span>Height ${hgt.toFixed(1)} m${c.style === 'lead' ? ` · clips ${c.clipped}/${c.bolts.length}${c.anchorClipped ? ' · anchor ✓' : ''}` : ''}${c.feetOn ? '' : ' · feet hanging'}${c.chalk ? '' : ' · no chalk'}</span>`
      + (climbMsgT > 0 && c.msg ? `<small class="msg">${c.msg}</small>` : '')
      + `<small>${c.state === 'hang' ? 'Hanging on the rope: grip a hold to climb on · ○ / C lower' : c.state === 'lower' ? 'Lowering…' : '[[Hold L2 / R2|Hold the mouse buttons (or Q / R)]] to grip · ✕ jump · □ ' + (c.style === 'lead' ? 'clip' : 'chalk') + ' · ○ ' + (c.style === 'boulder' || c.style === 'moon' || c.style === 'campus' ? 'drop off' : 'take')}</small>`;
    if (c.state === 'done') {const msg = c.decked ? c.msg : c.lowered ? (c.sent ? 'Back on the ground.' : 'Lowered to the ground.') : c.sent ? '' : c.msg;endClimb();if (msg) notice(msg, 4);}
  }
  // The hangboard: hold L2 + R2 on the 20 mm edge for as long as you can (your best time is saved).
  let hangT = 0, hangPump = 0;
  function startHang() {
    if (!gym.visit().paid) {notice(`Pay entry at the reception first (${gym.priceAt(new Date())} kr).`, 3);return;}
    watch.hide();if (photo.active) photo.toggle();player.mode = 'hang';hangT = 0;hangPump = 0;player.pitch = .5;
    notice('Hangboard, 20 mm edge: hold [[L2 + R2|both mouse buttons]] to hang – let go to drop off. Seven seconds on, three off is a classic set.', 6);
  }
  function updateHang(dt, input) {
    const both = (input.mouse.left && input.mouse.right) || (input.l2 > .5 && input.r2 > .5) || (input.held.l1 && input.held.r1);
    if (both) {hangT += dt;hangPump = Math.min(1, hangPump + dt / 24);} else {hangPump = Math.max(0, hangPump - dt / 6);if (hangT > .3) {const best = gym.state.bestHang || 0;if (hangT > best) {gym.state.bestHang = hangT;gym.save();}notice(`You hung ${hangT.toFixed(1)} s${hangT > best ? ' – a new best!' : ` (best ${best.toFixed(1)} s)`}.`, 4);hangT = 0;}}
    if (hangPump >= 1) {notice(`Your fingers give up after ${hangT.toFixed(1)} s.`, 4);hangT = 0;hangPump = .4;}
    if (input.pressed.has('circle') || input.pressed.has('square') || Math.hypot(input.move.x, input.move.y) > .5) {player.mode = 'foot';$('climbHud').hidden = true;return;}
    const curve = v => Math.sign(v) * v * v;player.yaw -= input.mouse.dx * .0024 * sensitivity.mouse + curve(input.look.x) * 2 * dt;player.pitch = Math.max(-1.2, Math.min(1.4, player.pitch - input.mouse.dy * .0024 * sensitivity.mouse - curve(input.look.y) * 1.5 * dt));
    camera.position.set(player.x, player.feet + (both ? 1.9 : player.eye), player.z);camera.rotation.order = 'YXZ';camera.rotation.set(player.pitch, player.yaw, 0);
    const el = $('climbHud');el.hidden = false;el.innerHTML = `<b>Hangboard · 20 mm edge</b><span>${both ? `Hanging ${hangT.toFixed(1)} s` : 'Hold [[L2 + R2|both mouse buttons]] to hang'}</span><i class="meter pump"><u style="width:${Math.round(hangPump * 100)}%;background:${hangPump > .8 ? '#ff5252' : '#66d17a'}"></u></i><small>Best ${(gym.state.bestHang || 0).toFixed(1)} s · ○ / C / move to step away</small>`;
  }
  // Belaying Siri (the brattkort test, or for fun once you have a brattkort).
  let belay = null;
  function startBelay(test) {
    const list = gym.belayRoutes, route = list[test ? Math.min(1, list.length - 1) : Math.floor(Math.random() * Math.min(6, list.length))];if (!route) return;
    const b = gym.startBelay(route), spot = gym.belaySpot(route);belay = {b, route, test};
    place(spot.x, spot.z, spot.yaw, gym.floorY);player.mode = 'belay';player.pitch = .55;watch.hide();if (photo.active) photo.toggle();
    notice(`${test ? 'Brattkort test: ' : ''}You belay Siri on ${route.name} · R2 / left mouse takes in the rope as she climbs (keep the slack in the green) · L2 / right mouse is your brake hand – hold it the moment she falls · at the top hold ✕ / Space to lower her · ○ stop`, 10);
  }
  function updateBelay(dt, input) {
    const curve = v => Math.sign(v) * v * v, b = belay.b;
    player.yaw -= input.mouse.dx * .0024 * sensitivity.mouse + curve(input.look.x) * 2.2 * sensitivity.pad * dt;player.pitch = Math.max(-1.2, Math.min(1.45, player.pitch - input.mouse.dy * .0024 * sensitivity.mouse - curve(input.look.y) * 1.7 * sensitivity.pad * dt));
    camera.position.set(player.x, player.feet + player.eye, player.z);camera.rotation.order = 'YXZ';camera.rotation.set(player.pitch, player.yaw, 0);
    const ev = b.update(dt, {takeIn: input.r2 > .1 ? input.r2 : 0, brake: input.l2 > .5, lower: !!input.held.cross});
    for (const e of ev) {if (e === 'call' || e === 'fall') gym.siri && gym.siri.say(e === 'call' ? 'Ta inn!' : 'Faller!');if (e === 'catch') audio.sfx('thud', {gain: .5});if (e === 'drop') audio.sfx('thud', {gain: 1});if (e === 'top') gym.siri && gym.siri.say('Klar til å fires ned!');}
    const hand = {x: player.x - Math.sin(player.yaw) * .35, y: player.feet + 1.1, z: player.z - Math.cos(player.yaw) * .35};gym.showBelay(b, dt, hand);
    const zone = b.slack < .15 ? '#ffb02e' : b.slack > 1.3 ? '#ff5252' : '#66d17a', el = $('climbHud');el.hidden = false;
    el.innerHTML = `<b>${belay.test ? 'Brattkort test · ' : ''}Belaying Siri · ${belay.route.name}</b><span>Slack ${b.slack.toFixed(1)} m · Siri at ${b.y.toFixed(1)} m${b.mistakes.length ? ` · mistakes ${b.mistakes.length}` : ''}</span><i class="meter pump"><u style="width:${Math.round(Math.min(1, b.slack / 2) * 100)}%;background:${zone}"></u></i><small class="msg">${b.msg}</small><small>R2 / left mouse take in · L2 / right mouse brake · ✕ / Space lower · ○ stop</small>`;
    const over = ['passed', 'done', 'failed'].includes(b.state);
    if (over || (input.pressed.has('circle') && b.state !== 'fall')) {
      const passed = b.state === 'passed';gym.endBelay();player.mode = 'foot';$('climbHud').hidden = true;
      if (belay.test) {
        if (passed) {const d = new Date();gym.state.brattkort = `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;gym.save();audio.sfx('cheer', {gain: .5});notice('Brattkort (top rope) – passed! You may now belay on top rope.', 6);gym.staff && gym.staff.say('Gratulerer med brattkortet!');}
        else notice(b.state === 'failed' ? `Not passed: ${b.msg}. Try again another day.` : over ? `Not passed: ${b.mistakes.join('; ')}.` : 'The test stopped.', 6);
      } else notice(b.state === 'failed' ? b.msg : over ? 'Siri is down. Takk for sikringa!' : 'You stop belaying.', 4);
      belay = null;
    }
  }
  function siriTalk() {
    const v = gym.visit(), sends = Object.keys(gym.state.ticks).length;
    const lines = !v.paid ? ['Hei! Betal i resepsjonen, så klatrer vi. (Pay at the reception and we can climb.)'] : gym.siriLines(sends);
    gym.siri.say(lines[Math.floor(performance.now() / 4000) % lines.length]);
  }
  // The reception menu: what you can buy or get, with the real prices for this time of day.
  function gymItems() {
    const v = gym.visit(), now = new Date(), price = gym.priceAt(now), staffed = gym.staffedAt(now);
    const pay = (kr, what, after) => () => {if (!wallet.pay(kr)) {notice(`Not enough money: ${KR(kr)} needed, you have ${KR(wallet.money)}.`, 3);return;}audio.sfx('register');walletT = 5;after();gym.save();notice(what, 4);};
    const items = [
      // Issue #91: the day ticket is the only payment; shoes, harness, chalk and the autobelay introduction come with it.
      {label: v.paid ? '✓ Day ticket – paid today' : `Day ticket, adult – ${price} kr`, note: `${gym.priceNote(now)} · ${gym.ticketNote}`, done: v.paid,
        act: pay(price, gym.state.legal ? `Day ticket for ${gym.name} paid – shoes${gym.harness ? ', harness' : ''} and chalk bag are yours for today. God klatring!` : `Day ticket for ${gym.name} paid – first visit: you sign the legal notice (egenerklæring). Shoes${gym.harness ? ', harness' : ''} and chalk bag are yours for today. God klatring!`, () => {GC.payEntry(v);})},
      gym.hasRopes && {label: gym.state.brattkort ? `✓ Brattkort (top rope) – passed ${gym.state.brattkort}` : 'Brattkort test (top rope) – free', note: gym.state.brattkort ? 'you may belay Siri: □ when you look at her' : staffed ? 'three questions, then you belay Siri on a top-rope route while the staff watches' : gym.staffNote, done: !!gym.state.brattkort,
        act: () => {
          if (!staffed) {notice(`The brattkort test can be taken ${gym.staffNote.replace(/^only /, '')}.`, 4);return;}
          if (!v.paid) {notice('Pay entry first – the test is done on the rope.', 4);return;}
          gymMenu = {quiz: 0, sel: 0, wrong: 0};gym.staff && gym.staff.say('Først noen spørsmål, så sikrer du Siri.');}},
      {label: 'Your climbing log', note: `${Object.keys(gym.state.ticks).length} routes and problems sent · hangboard best ${(gym.state.bestHang || 0).toFixed(1)} s`, act: () => {const t = Object.entries(gym.state.ticks).slice(-6).map(([id, how]) => `${gym.routes[id].name} (${how})`).join(', ');notice(t ? `Latest: ${t}` : 'Nothing sent yet.', 6);}}
    ].filter(Boolean);
    return items;
  }
  function openGymMenu() {gymMenu = {sel: 0, stick: false};watch.hide();if (gym.staff) gym.staff.say(gym.visit().paid ? 'Hei igjen! Trenger du noe mer?' : gym.welcome);renderGymMenu();}
  function renderGymMenu() {
    const el = $('gymMenu');el.hidden = !gymMenu;if (!gymMenu) return;
    if (gymMenu.quiz != null) {const q = GC.QUIZ[gymMenu.quiz];el.innerHTML = `<b>Brattkort test · question ${gymMenu.quiz + 1} of ${GC.QUIZ.length}</b><small>${q.q}</small>` + q.a.map((a, i) => `<div class="${i === gymMenu.sel ? 'sel' : ''}">${a}</div>`).join('') + '<small>↑↓ choose · ✕ / Space answer</small>';return;}
    const items = gymItems();gymMenu.sel = Math.max(0, Math.min(gymMenu.sel, items.length - 1));
    el.innerHTML = `<b>${gym.name} · ${KR(wallet.money)}</b><small>Open ${gym.HOURS}</small>` + items.map((e, i) => `<div class="${i === gymMenu.sel ? 'sel' : ''}${e.done ? ' done' : ''}">${e.label}<small>${e.note}</small></div>`).join('') + '<small>↑↓ choose · ✕ / Space take it · ○ / C close</small>';
  }
  // ---------- Construction City's lifts (issue #85): □ in a cabin, ↑↓ a floor, ✕ / □ go ----------
  let liftMenu = null;
  function ccPrompt() {
    if (!cc || player.mode !== 'foot' || caseGame?.active) return null;
    const at = cc.liftAt(player.x, player.z, player.feet);
    return at ? {text: `□ Lift · ${cc.levelName(at.k)} – choose a floor`, act: () => {liftMenu = {lift: at.lift, k: at.k, sel: at.lift.levels.indexOf(at.k), stick: false};watch.hide();renderLiftMenu();}} : null;
  }
  const liftLabel = k => k <= 0 ? `${k === -1 ? 'P2' : 'P1'} · garage` : k === 1 ? 'Ground floor' : cc.levelName(k).replace(/^./, c => c.toUpperCase());
  function renderLiftMenu() {
    const el = $('liftMenu');el.hidden = !liftMenu;if (!liftMenu) return;
    const l = liftMenu.lift;
    el.innerHTML = `<b>Construction City · lift, ${cc.blockName(l.block)}</b>` + l.levels.slice().reverse().map(k => `<div class="${l.levels[liftMenu.sel] === k ? 'sel' : ''}${k === liftMenu.k ? ' done' : ''}">${liftLabel(k)}${k === liftMenu.k ? ' (you are here)' : ''}<small>${cc.liftNote(l.block, k)}</small></div>`).join('') + '<small>↑↓ choose · ✕ / □ go · ○ close</small>';
  }
  function liftMenuInput(input) {
    const l = liftMenu.lift, y = input.move.y;
    if (input.pressed.has('up') || (y < -.5 && !liftMenu.stick)) liftMenu.sel = Math.min(l.levels.length - 1, liftMenu.sel + 1);
    if (input.pressed.has('down') || (y > .5 && !liftMenu.stick)) liftMenu.sel = Math.max(0, liftMenu.sel - 1);liftMenu.stick = Math.abs(y) > .5;
    if (input.pressed.has('cross') || input.pressed.has('square')) {
      const k = l.levels[liftMenu.sel];
      if (k !== liftMenu.k) {place(player.x, player.z, player.yaw, l.y(k));audio.sfx('ding');notice(`🛗 ${liftLabel(k)} – ${cc.liftNote(l.block, k)}`, 3);}
      liftMenu = null;
    } else if (input.pressed.has('circle')) liftMenu = null;
    renderLiftMenu();input.move.x = input.move.y = 0;['cross', 'circle', 'up', 'down', 'square', 'triangle'].forEach(b => input.pressed.delete(b));
  }
  function gymMenuInput(input) {
    if (gymMenu.quiz != null) {
      const q = GC.QUIZ[gymMenu.quiz], y = input.move.y;
      if (input.pressed.has('up') || (y < -.5 && !gymMenu.stick)) gymMenu.sel = Math.max(0, gymMenu.sel - 1);
      if (input.pressed.has('down') || (y > .5 && !gymMenu.stick)) gymMenu.sel = Math.min(q.a.length - 1, gymMenu.sel + 1);gymMenu.stick = Math.abs(y) > .5;
      if (input.pressed.has('cross')) {
        if (gymMenu.sel !== q.ok) {gymMenu.wrong++;notice(`Not right: ${q.a[q.ok]}.`, 4);}
        gymMenu.quiz++;gymMenu.sel = 0;
        if (gymMenu.quiz >= GC.QUIZ.length) {const wrong = gymMenu.wrong;gymMenu = null;if (wrong) notice('The staff: "Les deg opp og prøv igjen." – the test stops here (one wrong answer is enough).', 5);else startBelay(true);}
      }
      renderGymMenu();input.move.x = input.move.y = 0;['cross', 'circle', 'up', 'down', 'square', 'triangle'].forEach(b => input.pressed.delete(b));return;
    }
    const y = input.move.y, items = gymItems();
    if (input.pressed.has('up') || (y < -.5 && !gymMenu.stick)) gymMenu.sel = Math.max(0, gymMenu.sel - 1);
    if (input.pressed.has('down') || (y > .5 && !gymMenu.stick)) gymMenu.sel = Math.min(items.length - 1, gymMenu.sel + 1);
    gymMenu.stick = Math.abs(y) > .5;
    if (input.pressed.has('cross') && items[gymMenu.sel] && !items[gymMenu.sel].done) items[gymMenu.sel].act();
    if (input.pressed.has('circle') || input.pressed.has('square') || Math.hypot(player.x - gym.deskPoint.x, player.z - gym.deskPoint.z) > 4) gymMenu = null;
    renderGymMenu();input.move.x = input.move.y = 0;['cross', 'circle', 'up', 'down', 'square', 'triangle'].forEach(b => input.pressed.delete(b));
  }
  function firePrompt() {
    const near = (p, r) => Math.hypot(player.x - p.x, player.z - p.z) < r && Math.abs(player.feet - fire.center.y) < 1.5;
    if (near(fire.woodpile, 1.9)) return {text: `□ Throw a log on the fire (fire ${Math.round(mp.fireLevel() / fire.MAX * 100)} %)`, act: () => addLog()};
    if (near(fire.crate, 1.7)) return {text: '□ Take a beer from the crate', act: () => drinkBeer('crate')};
    let best = null, bd = 1.0;for (const s of fire.spots) {const d = Math.hypot(player.x - s.x, player.z - s.z);if (d < bd && !mp.sitTaken(s.id)) {bd = d;best = s;}}
    if (best) return {text: '□ Sit down by the fire', act: () => sitDown(best)};
    return null;
  }
  function addLog() {fire.throwLog({x: player.x, y: player.feet + 1.3, z: player.z});audio.sfx('throw');setTimeout(() => {audio.sfx('thud', {gain: .4});}, 600);mp.addWood();notice('You throw a log on the fire.', 2);markBadge('fire');}
  function drinkBeer() {audio.sfx('bottleOpen');audio.sfx('gulp');drunk += 30;beerT = 20;wallet.addPant(1);notice('Skål! A beer from the crate. (+30 s drunk, +1 bottle for the deposit)', 3);}
  // A seat: a firepit bench, or one with its own stand-up place, note, prompt and □ (the sofa and chairs in flat 501).
  function sitDown(spot) {watch.hide();if (photo.active) photo.toggle();player.mode = 'sit';player.sitSpot = spot;player.lookYaw = 0;player.lookPitch = spot.pitch ?? -.32;notice(spot.note || 'Sitting by the fire · R2 / left mouse: have a beer · □ stand up', 4);}
  function standUp() {const sp = player.sitSpot;player.mode = 'foot';player.sitSpot = null;if (sp.stand) {place(sp.stand.x, sp.stand.z, sp.yaw, sp.stand.y);return;}const dx = fire.center.x - sp.x, dz = fire.center.z - sp.z, l = Math.hypot(dx, dz) || 1;place(sp.x + dx / l * .7, sp.z + dz / l * .7, sp.yaw);}
  function exitVehicle() {
    if (player.vehicle.rental) rentals.beforeExit(player.vehicle);// a city bike at a dock goes into a free slot
    const v = player.vehicle, i = vehicles.indexOf(v), p = v.exit();if (mp) mp.release(i, 'd', v.netGet());player.mode = 'foot';player.vehicle = null;setClip(.05, 450);$('speedo').classList.remove('air');updateDynamic();
    const sp = spawnNear(p, player.eye, undefined, 5);
    if (sp) {player.x = sp.x;player.z = sp.z;player.feet = sp.y;}player.yaw = v.yaw;player.pitch = 0;
    for (const [, w] of vehicleWorlds) collision.setDynamic(w, []);updateDynamic();
    if (v.rental) rentals.afterExit(v);
  }

  // ---------- Grünerløkka: library, Rathkes gate 1, table tennis, Akerselva (issues #44, #45, #47) ----------
  function grunerPrompt() {
    if (player.mode !== 'foot') return null;
    {const op = oslos && oslos.prompt(player);if (op) return op;}// Oslo S: give 10 kr to the man asking for change (issue #141)
    const o = lookTarget();
    {const lp = living && living.prompt(o, player);if (lp) return lp;}
    for (const m of [library, rathkes, police]) {const p = m && m.prompt(o);if (p) return {text: p.text, act: () => {const r = p.act();if (r && r.notice) notice(r.notice, 5);if (r && r.sound) audio.sfx(r.sound);if (r && r.doors) r.doors.forEach(id => {const d = doors.find(x => x.id === id);if (d) toggleDoor(d);});}};}
    const k = kayak && kayak.prompt(player);if (k) return {text: k.text, act: () => startKayak(k.rack.i)};
    return null;
  }
  // Riding the pennyboard (issue #195): the board's own physics in game-pennyboard.js; here the camera and the speedometer.
  const BOARD_RIG = {dist: 3.4, up: 1.5, aim: 1.1, ahead: .6};
  function updateBoard(dt, input, dl) {
    if (viewPressed(input)) toggleThird();
    if (player.third) orbitInput(input, dt, true);
    else {
      player.lookYaw = Math.max(-2.2, Math.min(2.2, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - input.look.x * 2.2 * dt));player.lookPitch = Math.max(-1.3, Math.min(.9, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - input.look.y * 1.6 * dt));
      if (!input.mouse.dx && !input.look.x) player.lookYaw *= Math.max(0, 1 - dt * 1.5);
    }
    const r = penny.ride(dt * worldScale(), input, {third: player.third, drunk: dl});if (!r || r.done) return;
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
    if (player.third) {chaseAt.x = r.x;chaseAt.y = r.y;chaseAt.z = r.z;chaseAt.yaw = r.yaw;chaseCamera(dt, BOARD_RIG, 'road', r.y, 70);}
    else {
      // Standing or rolling slowly you look down at the board and your feet; pushing off, the view comes up to the way ahead.
      player.boardLook = (player.boardLook ?? -1.2) + ((r.speed < 1.2 ? -1.2 : r.speed > 3 ? -.22 : -1.2 + (r.speed - 1.2) / 1.8 * .98) - (player.boardLook ?? -1.2)) * Math.min(1, dt * 2.5);
      camera.position.set(r.x, r.y + 1.52 - r.drop, r.z);camera.rotation.order = 'YXZ';
      camera.rotation.set(Math.max(-1.45, r.pitch * .5 + player.lookPitch + player.boardLook), r.yaw + player.lookYaw, -r.roll);if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
    }
    $('speedo').hidden = false;$('speedo').textContent = penny.hud();
  }
  // Holmenkollen (issue #193): the lift ride and ski jumping; game-skijump.js moves you and the camera, here you go back on foot.
  function updateSkiJump(dt, input) {
    const r = skijump.ride(dt, input, camera);
    if (r.done) {player.mode = 'foot';player.lookYaw = player.lookPitch = 0;if (r.at) place(r.at.x, r.at.z, r.at.yaw, r.at.y);return;}
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
  }
  // Grefsenkleiva (issue #194): skiing, the T-bar and the slalom; game-ski.js moves you and the camera, here you go back on foot.
  function updateSki(dt, input) {
    const r = ski.ride(dt, input, camera);
    if (r.done) {player.mode = 'foot';player.lookYaw = player.lookPitch = 0;if (r.at) place(r.at.x, r.at.z, r.at.yaw, r.at.y);return;}
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
  }
  // Winter sports in the north (issue #251, game-winter.js): Tryvann, Korketrekkeren, ski rounds, biathlon; here you go back on foot.
  function updateWinter(dt, input) {
    const r = winter.ride(dt, input, camera);
    if (r.done) {player.mode = 'foot';player.lookYaw = player.lookPitch = 0;if (r.at) place(r.at.x, r.at.z, r.at.yaw, r.at.y);return;}
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
  }
  // The fjord (issue #252, game-harbour.js): the sauna, the boat taxi, the ferry, the kayak, rowing, sailing; here you go back on foot.
  function updateHarbour(dt, input) {
    const r = harbour.ride(dt, input, camera);
    if (r.done) {player.mode = 'foot';player.lookYaw = player.lookPitch = 0;if (r.at) place(r.at.x, r.at.z, r.at.yaw, r.at.y);return;}
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
  }
  // Ice skating and hockey (issue #227): game-ice.js moves you and the camera, here you go back on foot.
  function updateSkate(dt, input) {
    const r = ice.ride(dt, input, camera);
    if (r.done) {player.mode = 'foot';player.lookYaw = player.lookPitch = 0;if (r.at) place(r.at.x, r.at.z, r.at.yaw, r.at.y);return;}
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
  }
  // Swimming, diving, the slide, fishing, grilling (issue #253): game-water.js moves you and the camera.
  function updateWater(dt, input) {
    const r = water.ride(dt, input, camera);
    if (r.done) {player.mode = 'foot';player.lookYaw = player.lookPitch = 0;if (r.at) place(r.at.x, r.at.z, r.at.yaw, r.at.y);return;}
    player.x = r.x;player.z = r.z;player.feet = r.y;player.yaw = r.yaw;
  }
  function startKayak(i) {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'kayak';player.lookYaw = 0;player.lookPitch = 0;notice(kayak.start(i), 8);}
  function updateKayak(dt, input, dl) {
    // R3 / V: first ↔ third person (issue #129: the shared chase camera and your avatar in the cockpit).
    if (viewPressed(input)) toggleThird();
    // Look around from the cockpit (right stick / mouse); it drifts back to straight ahead.
    if (player.third) orbitInput(input, dt, true);
    else {
      player.lookYaw = Math.max(-2.2, Math.min(2.2, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - input.look.x * 2.2 * dt));player.lookPitch = Math.max(-1.1, Math.min(.9, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - input.look.y * 1.6 * dt));
      if (!input.mouse.dx && !input.look.x) player.lookYaw *= Math.max(0, 1 - dt * 1.5);
    }
    if (dl) input.move.x += Math.sin(performance.now() / 700) * .4 * dl;
    const r = kayak.update(dt * worldScale(), input, camera, {yaw: player.lookYaw, pitch: player.lookPitch, third: player.third});
    if (player.third && r.pos) {chaseAt.x = r.pos.x;chaseAt.y = r.pos.y;chaseAt.z = r.pos.z;chaseAt.yaw = r.pos.yaw;chaseCamera(dt, KAYAK_RIG, 'kayak', r.pos.y, 72);}
    if (r.notice) notice(r.notice, r.finish ? 8 : 2.5);
    if (r.finish) earn(r.finish.isBest ? 80 : 40, `Akerselva by kayak: ${r.finish.from} → Vaterland`);
    if (r.pos) {player.x = r.pos.x;player.z = r.pos.z;player.feet = r.pos.y;player.yaw = r.pos.yaw;}
    $('speedo').hidden = false;$('speedo').textContent = kayak.hud();
    if (r.exit) {kayak.stop();player.mode = 'foot';player.lookYaw = player.lookPitch = 0;place(r.exit.x, r.exit.z, r.exit.yaw);notice('You pull the kayak up onto the bank.', 2.5);}
  }
  // Other players' kayaks: a boat under their seated avatar; removed when they leave the lobby.
  const remoteKayaks = new Set();
  function kayakPose(r, st, g) {
    if (!kayak) return;
    if (st.ky) {if (!r.kayak) {r.kayak = kayak.remoteBoat();scene.add(r.kayak);remoteKayaks.add(r);}r.kayak.visible = true;r.kayak.position.set(st.ky[0], st.ky[1], st.ky[2]);r.kayak.rotation.set(0, st.ky[3], 0);g.position.set(st.ky[0], st.ky[1] + .28, st.ky[2]);g.rotation.set(0, st.ky[3], 0);}
    else if (r.kayak) r.kayak.visible = false;
  }
  // The librarian hears a voice above -22 dBFS for half a second as too loud (the voice chat has automatic gain).
  const LOUD_DB = -22, loudT = new Map();
  function grunerTick(dt) {
    if (cc) cc.tick(camera, player);
    if (kayak) kayak.tick(dt);
    if (rathkes) rathkes.tick(camera);
    if (mgl) mgl.tick(dt, camera, player);
    if (police) police.tick(dt, camera, player);// doors, hatches, the officers, the police cars' blue lights and siren
    if (places) places.tick(dt, camera, player);// near rooms built, doors, staff, the visit counter (issue #200)
    if (oslos) oslos.tick(dt, camera, player);
    for (const r of remoteKayaks) if (!mp.remotes.has(r.id)) {scene.remove(r.kayak);remoteKayaks.delete(r);}
    hushed = Math.max(0, hushed - dt);
    if (!library) return;
    const c = library.centre, nearLib = (x, z) => Math.hypot(x - c.x, z - c.z) < 60;
    const remotes = [...mp.remotes.values()].filter(r => r.seen && r.st && nearLib(r.pos.x, r.pos.z));
    const lv = (nearLib(player.x, player.z) || remotes.length) && mp.voice && mp.voice.levels ? mp.voice.levels() : {};
    const loud = id => {const v = lv[id] ?? -100, t = v > LOUD_DB ? (loudT.get(id) || 0) + dt : Math.max(0, (loudT.get(id) || 0) - dt * 2);loudT.set(id, t);return t > .5;};
    const people = [{id: 'me', x: player.x, z: player.z, feet: player.feet, running: player.mode === 'foot' && !!player.running, loud: loud('me')}];
    for (const r of remotes) people.push({id: r.id, x: r.pos.x, z: r.pos.z, feet: r.pos.y, running: !!r.st.rn, loud: loud(r.id)});
    for (const e of library.update(dt, people, camera)) if (e.kind === 'shush' && e.id === 'me') {hushed = 5;player.run = false;notice(e.why === 'run' ? '🤫 The librarian shushes you: no running in the library! (You walk for a while.)' : '🤫 The librarian shushes you: talk quietly in the library!', 4);}
  }
  for (const h of badHalls) {h.onWin = (m, kr) => earn(kr, m);h.onBadge = id => markBadge(id);}// badminton (issue #227)
  if (pingpong) {pingpong.onWin = () => earn(60, 'You beat Ola at table tennis');pingpong.onEnd = won => badges.record('pingpong', {won});}

  // ---------- Minigames and mission start ----------
  function startMinigame(g) {const s = g.start({x: player.x, z: player.z, y: player.feet});player.mode = 'minigame';player.minigame = g;if (s) place(s.x, s.z, s.yaw, s.y);}
  function startMission() {
    if (!caseGame) return;if (photo.active) photo.toggle();
    caseGame.start(false);notice('');
  }

  // ---------- Input ----------
  const keys = new Set(), keyEdges = new Set();let mouse = {dx: 0, dy: 0, left: false, right: false, leftEdge: false, leftUp: false, wheel: 0};
  // The keys that type + and − (the camera's and binoculars' zoom, issue #133), learnt from the character so they work on any layout (Norwegian too).
  const zoomKeys = {};
  document.addEventListener('keydown', e => {if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {if (e.code === 'Escape') e.target.blur();return;}if (e.repeat) return;
    if (e.key === '+' || e.key === '=') zoomKeys[e.code] = 'zoomIn';else if (e.key === '-' || e.key === '_') zoomKeys[e.code] = 'zoomOut';
    if ((e.code === 'Enter' || e.code === 'KeyT') && started && !paused) {e.preventDefault();openChat();return;}keys.add(e.code);keyEdges.add(e.code);if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();audio.resume();});
  document.addEventListener('keyup', e => {keys.delete(e.code);});
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('mousemove', e => {if (document.pointerLockElement === canvas) {mouse.dx += e.movementX;mouse.dy += e.movementY;}});
  canvas.addEventListener('mousedown', e => {audio.resume();if (document.pointerLockElement !== canvas) {if (started) lockPointer();return;}if (e.button === 0) {mouse.left = true;mouse.leftEdge = true;}if (e.button === 2) mouse.right = true;if (caseGame?.active) caseGame.mouse(e.button, true);});
  document.addEventListener('mouseup', e => {if (e.button === 0) {if (mouse.left) mouse.leftUp = true;mouse.left = false;}if (e.button === 2) mouse.right = false;if (caseGame?.active) caseGame.mouse(e.button, false);});
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {mouse.wheel += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;}, {passive: true});// in pixels (about 100 a notch)
  let padPrev = null;
  function readInput() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [], gp = padReader.pickGamepad(pads), st = gp ? padReader.read(gp) : null;
    const edges = st ? padReader.pressedEdges(padPrev, st) : [], released = st && padPrev ? Object.keys(st.buttons).filter(k => !st.buttons[k] && padPrev.buttons[k]) : [];padPrev = st;
    const k = c => keys.has(c), ke = c => keyEdges.has(c);
    const kx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0), ky = (k('KeyS') ? 1 : 0) - (k('KeyW') ? 1 : 0);
    const input = {
      move: {x: st ? st.move.x : 0, y: st ? st.move.y : 0}, look: {x: st ? st.look.x : 0, y: st ? st.look.y : 0},
      held: Object.assign({}, st?.buttons || {}), pressed: new Set(edges), released: new Set(released), r2: st ? st.run : 0, l2: st ? st.aim : 0, gamepad: Boolean(gp), pad: gp, mouse: {...mouse}
    };
    if (kx || ky) {input.move.x = kx;input.move.y = ky;}
    // The keys come from the bindings table (controls-data.js, issue #198), which the controls picture and the prompts share.
    for (const [code, name] of Object.entries(window.ControlsData.KEYMAP)) {if (ke(code)) input.pressed.add(name);if (k(code)) input.held[name] = true;}
    for (const code of keys) if (zoomKeys[code]) input.held[zoomKeys[code]] = true;
    // Flying (helicopter, plane, drone): hold Shift or the right mouse button to look around (Battlefield's free look, issue #16).
    const flying = player.mode === 'drone' || (player.mode === 'vehicle' && !!player.vehicle?.aircraft);
    input.freeLook = flying && (k('ShiftLeft') || k('ShiftRight') || mouse.right);
    if (mouse.left) input.r2 = Math.max(input.r2, 1);if (mouse.right && !flying) input.l2 = Math.max(input.l2, 1);
    if (mouse.leftUp) input.released.add('mouseLeft');if (mouse.leftEdge) input.pressed.add('mouseLeft');
    const wheels = player.mode === 'vehicle' || player.mode === 'board';if (k('KeyW') && wheels) input.r2 = 1;if (k('KeyS') && wheels) input.l2 = 1;
    mouse.dx = mouse.dy = 0;mouse.leftEdge = mouse.leftUp = false;mouse.wheel = 0;keyEdges.clear();
    if (edges.length || (st && (Math.abs(st.move.x) + Math.abs(st.move.y) + Math.abs(st.look.x) + Math.abs(st.look.y) > 0))) audio.resume();
    if (edges.length || (st && Math.max(Math.abs(st.move.x), Math.abs(st.move.y), Math.abs(st.look.x), Math.abs(st.look.y)) > .5)) keyNames.used('pad');
    return input;
  }

  // ---------- Start / pause overlays ----------
  function lockPointer() {try {const r = canvas.requestPointerLock && canvas.requestPointerLock();if (r && r.catch) r.catch(() => {});} catch {}}
  let started = false, paused = false;
  function begin() {if (started) return;started = true;$('start').hidden = true;audio.resume();lockPointer();world.setImagery(imageryWanted());const q = (new URLSearchParams(location.search).get('lobby') || '').toUpperCase();if (!(q && mp.net.connect(q))) mp.net.home();wakeInBed('You wake up in your bed');}
  // Your spawn point (issue #185): the bed you slept in, when it is still yours. Fades to it; false when there is none.
  let caseKO = false;
  function wakeInBed(words = 'You were knocked out – you wake up in your bed') {
    const s = beds && player.mode === 'foot' && beds.current(name => notice(`${name.replace(/^./, c => c.toUpperCase())} is no longer yours: you start by Haarklous plass 17A again.`, 5));if (!s) return false;
    const l = world.toLocal(s.x, s.z);world.buildGround(l.x, l.s, 60);
    beds.fade(words, () => {place(s.x, s.z, s.yaw, s.y);updateDynamic();});return true;
  }
  function bedPrompt() {
    // No wall between you and the bed (a bed against the wall of the next room): the way is free above the bed's height.
    const see = (bed, q) => {const d = Math.hypot(q.x - player.x, q.z - player.z), k = Math.max(0, d - .15) / Math.max(d, 1e-3);for (let i = 1; i <= 6; i++) {const t = i / 6 * k;if (collision.hitsSolid(walkWorld, {x: player.x + (q.x - player.x) * t, z: player.z + (q.z - player.z) * t}, player.feet + .9, player.feet + 1.6)) return false;}return true;};
    const b = beds && player.mode === 'foot' ? beds.near({x: player.x, z: player.z, feet: player.feet}, {x: -Math.sin(player.yaw), z: -Math.cos(player.yaw)}, see) : null;if (!b) return null;
    const own = beds.owns(b.id);
    if (own !== true) return {text: own === false ? '🛏 Not your bed – buy the flat to sleep here' : '🛏 Not your bed yet (log in to sleep in your own flat)', act: () => {}};
    if (beds.isSpawn(b.id)) return {text: '🛏 Your spawn point · □ Reset it (start by Haarklous plass 17A again)', act: () => {beds.reset();audio.sfx('click', {gain: .5});notice('Spawn point reset: you start by the street door of Haarklous plass 17A again.', 4);}};
    return {text: '□ Sleep here – set spawn point', act: () => beds.sleep(b, {x: player.x, y: player.feet, z: player.z, yaw: player.yaw}, () => notice(`Spawn point set: ${b.name}. You start here, and wake up here after a knock-out.`, 5))};
  }
  // Your look on your own figures (third person, skydiving) and on your first-person hands and sleeves (issue #197).
  function dressMe(look) {
    if (ownAv) ownAv.look(look);if (skyd.body) skyd.body.look(look);
    const L = window.GameLook, A = L.decode(look), top = L.TOPS[A[L.F.top]], topHex = A[L.F.topCol] ? L.CLOTH[A[L.F.topCol]][1] : window.GameAvatars.slotColor(mySeat());
    if (lib.dressHands) lib.dressHands({skin: L.SKINS[A[L.F.skin]][1], top: topHex, bare: !!top.short});
  }
  // The wardrobes you can use: the cupboards of your flat at Haarklous plass 17A (hall and bedroom), and the one in a flat you own.
  function wardrobeList() {
    const out = [], B = window.GameBeds;if (!B) return out;
    for (const f of (window.APARTMENT && window.APARTMENT.proposal && window.APARTMENT.proposal.furniture) || []) if (f.id === 'wardrobe' || f.id === 'entry-cupboard') out.push({id: '17a-' + f.id, name: 'Haarklous plass 17A', y: 0, pts: B.bedQuad(f.x, f.z, f.width, f.depth, f.rotation || 0)});
    if (homes && homeReg.mine && homes.built && homes.built.has(homeReg.mine) && homes.wardrobesOf) out.push(...homes.wardrobesOf(homeReg.mine));
    return out;
  }
  // My look from the pause menu (R2 / L, or its button): the wardrobe screen with what you own, wherever you are on foot.
  function openLook() {
    if (!wardrobe) return;if (player.mode !== 'foot') {notice('Stand on your feet to change your look.', 3);return;}
    setPaused(false);wardrobe.open('wardrobe', {});
  }
  function imageryWanted() {try {return localStorage.getItem('haarklous-aerial-imagery-v1') === 'on';} catch {return false;}}// (the drawn map by default, issue #228: the owner finds it looks better)
  $('startButton').onclick = begin;
  // The controls (issue #198): "I play with", the controls picture and the "How to play" lists, in both screens, with a cursor for the controller.
  const keyNames = window.GameKeyNames, ctlMenu = window.GameControlsMenu;
  // The fps display (issue #243, game-fps.js): off by default, remembered on this PC; I / Share in the pause menu / the two boxes.
  const fpsShow = window.GameFps.create({el: $('fpsBox'), boxes: [$('fpsOn'), $('fpsOnStart')], storage: (() => {try {return localStorage;} catch {return null;}})()});
  // The sound meter and the sound quality choice (issue #323), in the pause menu next to the fps box.
  const soundMeter = window.GameSoundMeter.create({el: $('soundBox'), boxes: [$('soundMeterOn')], select: $('soundQuality'), storage: (() => {try {return localStorage;} catch {return null;}})(), audio, music});
  ctlMenu.mount($('startControls'));ctlMenu.mount($('pauseControls'));
  const startNav = ctlMenu.nav($('start').querySelector('.panel'), {first: () => $('startButton'), sound: uiSound}), pauseNav = ctlMenu.nav($('pause').querySelector('.panel'), {sound: uiSound});
  startNav.reset();
  // Menus and the phone make a small sound when the cursor moves, something is chosen, they open or you go back (issue #324).
  function uiSound(n) {audio.sfx(n === 'move' ? 'uiMove' : n === 'back' ? 'uiBack' : n === 'open' ? 'uiOpen' : 'uiSelect', {gain: .8});}
  function setPaused(p) {if (started && p !== paused) uiSound(p ? 'open' : 'back');paused = p;$('pause').hidden = !p;if (p) pauseNav.reset();if (p && mp) renderMp();if (p && document.pointerLockElement === canvas) document.exitPointerLock();if (!p) lockPointer();renderSettings();if (p && friends.hasInvite) friends.open();if (!p) friends.close();if (p && phone && phone.isOpen) phone.close();}
  $('resume').onclick = () => setPaused(false);
  $('badgesOpen').onclick = () => badges.open();
  $('friendsOpen').onclick = () => friends.open();
  if ($('lookOpen')) $('lookOpen').onclick = () => openLook();// My look (issue #197)
  function renderSettings() {
    $('walletLine').textContent = `Money: ${shops.kr(wallet.money)} · empty bottles: ${wallet.pant} (${shops.kr(wallet.pant * shops.PANT)} at the bottle return)`;
    {const held = window.GameLicences.LICENCES.filter(l => lic.has(l.id)).map(l => l.short);$('licLine').textContent = `Licences (${held.length} of ${lic.total}): ${held.join(', ') || 'none yet'} – the phone (D-pad → / P · Licences) lists them all, where to take the tests, and starts the drone test`;}
    $('badgesOpen').textContent = `Badges and best scores (${badges.count} of ${badges.total})`;
    $('sensPad').value = sensitivity.pad;$('sensMouse').value = sensitivity.mouse;$('sensPadOut').textContent = sensitivity.pad.toFixed(2) + '×';$('sensMouseOut').textContent = sensitivity.mouse.toFixed(2) + '×';
    $('imagery').checked = imageryWanted();$('quality').value = String(quality);$('minimapOn').checked = map.minimap;
    for (const u of condUI) u.render();$('snowGround').value = light.snowMode;// (Conditions, issue #262)
    {const i = light.info(), ph = {day: 'day', civil: 'dusk / dawn', nautical: 'twilight', night: 'night'}[i.phase], lying = `snow lying: ${Math.round(light.snow * 100)} %`;$('lightLine').textContent = light.real ? `${seasons && seasons.cond.mode === 'mine' ? 'Game' : 'Oslo'} time ${light.osloClock()} · ${ph} · ${lying}` : `Always day · ${lying}`;}
    $('musicVol').value = music.volume;$('musicOut').textContent = music.volume ? Math.round(music.volume * 100) + ' %' : 'off';
    {const np = music.position(), sn = soundtrack.now(), ST = window.GameSoundtrack, open = np && sn.name === np.track;$('soundtrackPick').value = soundtrack.pick;
      $('nowPlaying').textContent = np ? `${open && sn.station ? `📻 ${sn.station.name} · ` : ''}${ST.label(window.GameMusic.tracks[np.track])} (${ST.clock(np.length)}${open && soundtrack.pick === 'auto' ? '' : ' loop'})` : sn.radio && sn.station.id === 'off' ? '📻 Radio off' : soundtrack.pick === 'off' ? 'off' : '–';}
  }
  $('musicVol').oninput = e => {music.setVolume(+e.target.value);renderSettings();};
  {const sel = $('soundtrackPick'), esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
    sel.innerHTML = '<option value="auto">Automatic (a playlist; the radio in a car)</option>' + soundtrack.list().map(t => `<option value="${esc(t.name)}">${esc(window.GameSoundtrack.label(t))}</option>`).join('') + '<option value="off">Off</option>';
    sel.onchange = e => {soundtrack.setPick(e.target.value);renderSettings();};}
  window.addEventListener('haarklous-progress', () => soundtrack.reload());
  // The open world's tune comes from the soundtrack (issue #325); the small games keep their own loops and give back after.
  const carRadio = () => {const v = player.mode === 'vehicle' ? player.vehicle : null;return !!v && v.kind === 'car' && !v.site && !v.aircraft && !v.rightStickTool;};
  function soundtrackCond() {
    const i = light.info(), ws = weather.state, c = seasons ? seasons.cond : null, S = window.GameSeasons, d = S.osloDate(Date.now());
    const s0 = seasons && seasons.christmas && seasons.christmas.lights ? 'christmas' : c && c.mode === 'mine' ? c.season : S.seasonOf(d.month, d.day), season = s0 === 'may17' ? 'spring' : s0;// (17 May is a spring day)
    const nature = ['kayak', 'harbour', 'water', 'ski', 'winter', 'skijump'].includes(player.mode) || (world.greenery(player.x, player.z) >= .7 && world.trafficDistance(player.x, player.z) > 60);
    return {time: window.GameSoundtrack.timeOfDay(light.real ? i.osloHour : null, i.phase === 'night' || i.phase === 'nautical'), season, weather: ws ? ws.kind : 'clear', place: nature ? 'nature' : 'city', drive: ['vehicle', 'board', 'passenger'].includes(player.mode)};
  }
  function soundtrackTrack() {const tr = musicTrack();if (tr !== 'main') {soundtrack.idle();return tr;}return soundtrack.tick(carRadio(), soundtrackCond);}
  function soundtrackNotice(e) {
    if (e.why === 'walk' || e.why === 'pick' || musicTrack() !== 'main' || !started || paused) return;
    const n = soundtrack.now(), i = window.GameMusic.tracks[e.name];if (i) notice(`${n.radio && n.station ? `📻 ${n.station.name} · ` : ''}♪ ${window.GameSoundtrack.label(i)}`, 4);
  }
  function soundtrackStation(st) {
    if (audio.context && audio.output) try {window.GameSoundtrack.tuneNoise(audio.context, audio.output, audio.context.currentTime + .02, music.volume * 2);} catch {}
    if (st.id === 'off') notice('📻 Radio off', 3);
  }
  // R3 on foot, D-pad ↑ in a vehicle: the next tune. D-pad ← in a car: the next radio station.
  function soundtrackInput(input) {
    const p = input.pressed, veh = player.mode === 'vehicle', v = player.vehicle, arrows = veh && v && (v.site || v.kind === 'excavator' || v.rightStickTool);
    if (veh ? arrows || !p.has('up') : !(p.has('r3') || p.has('view'))) {
      if (veh && !arrows && p.has('left')) {p.delete('left');if (!carRadio()) notice('No radio in this one.', 2);else if (soundtrack.pick !== 'auto') notice('📻 The radio plays when Soundtrack is Automatic (pause menu, or the phone: Music).', 4);else soundtrack.nextStation();}
      return;
    }
    p.delete('up');p.delete('r3');p.delete('view');
    if (soundtrack.pick === 'off') {notice('The soundtrack is off (pause menu, or the phone: Music).', 3);return;}
    if (!soundtrack.skip()) notice(carRadio() ? '📻 The radio is off – D-pad ← turns it on.' : 'No other tune.', 3);
  }
  function musicTrack() {if (caseGame?.active || (arsenal && arsenal.music)) return 'mission';if (prophunt && prophunt.music) return 'prophunt';if (catacomb?.state.inside || tunnels?.state.inside) return null;if (mgl && player.mode === 'foot' && mgl.inside(player.x, player.z, player.feet)) return 'minigolf';if (party && party.track()) return party.track();if (player.mode === 'minigame') return player.minigame.music || (discCourses.includes(player.minigame) ? 'discgolf' : 'petanque');return 'main';}
  $('sensPad').oninput = e => {setSens('pad', +e.target.value);renderSettings();};$('sensMouse').oninput = e => {setSens('mouse', +e.target.value);renderSettings();};
  $('minimapOn').onchange = e => {map.minimap = e.target.checked;};
  $('snowGround').onchange = e => {light.setSnowMode(e.target.value);renderSettings();};
  // Settings that came with a log-in (game-progress.js) are read again.
  window.addEventListener('haarklous-progress', () => {try {const m = localStorage.getItem(window.GameLight.KEYS.snow);if (seasons) seasons.reload();if (m && m !== light.snowMode) light.setSnowMode(m);renderSettings();} catch {}});
  $('imagery').onchange = e => {try {localStorage.setItem('haarklous-aerial-imagery-v1', e.target.checked ? 'on' : 'off');} catch {}world.setImagery(e.target.checked);};
  let quality = 1;try {quality = +(localStorage.getItem('haarklous-quality') ?? 1);} catch {}
  $('quality').onchange = e => {quality = +e.target.value;try {localStorage.setItem('haarklous-quality', String(quality));} catch {}applyQuality();};
  function applyQuality() {sun.castShadow = quality > 0;sun.shadow.mapSize.set(quality > 1 ? 4096 : 2048, quality > 1 ? 4096 : 2048);if (sun.shadow.map) {sun.shadow.map.dispose();sun.shadow.map = null;}shadowCache.force();pixelRatio = Math.min(window.devicePixelRatio || 1, [.8, 1.25, 2][quality]);renderer.setPixelRatio(pixelRatio);resize();}

  // ---------- Frame update ----------
  const clock = new T.Clock();let fpsAvg = 30, lowFrames = 0, ambienceTimer = 0, promptTimer = 0, cullT = 0, remoteDyn = false, fireSoundT = 0;
  function resize() {const w = view.clientWidth, h = view.clientHeight;renderer.setSize(w, h, false);camera.aspect = w / h;camera.updateProjectionMatrix();overlayCamera.aspect = w / h;overlayCamera.updateProjectionMatrix();}
  new ResizeObserver(resize).observe(view);resize();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime, input = readInput();
    fpsAvg += (1 / Math.max(dt, .001) - fpsAvg) * .05;
    fpsShow.tick();soundMeter.tick();if (input.pressed.has('fps')) fpsShow.toggle();
    if (asking) {if (input.pressed.has('cross')) answer(true);else if (input.pressed.has('circle')) answer(false);renderFrame(0, t);return;}
    // An email link's box (issue #55) waits over the start screen: ✕ / ○ closes a message; the password form needs the keyboard.
    if (!$('acctLink').hidden) {if ($('acctResetForm').hidden && (input.pressed.has('cross') || input.pressed.has('circle'))) closeLink();renderFrame(0, t);return;}
    if (!started) {const used = startNav.input(input, dt);if ((input.pressed.has('cross') && !used.has('cross')) || input.pressed.has('options')) begin();lightTick(dt, t);if (!warm || !warm.pending) renderFrame(dt, t);return;}// (no draw while the shaders compile: it would wait for them)
    // Global toggles.
    if (input.pressed.has('badges') && !paused && !caseGame?.active && player.mode === 'foot') {setPaused(true);badges.open();input.pressed.delete('badges');}
    if (input.pressed.has('options') && badges.isOpen) {badges.close();input.pressed.delete('options');}
    // Friends (issue #115): N opens the list from the game; Options / Esc closes it back to the pause menu.
    if (input.pressed.has('friends') && !paused && !caseGame?.active) {setPaused(true);friends.open();input.pressed.delete('friends');}
    if (input.pressed.has('options') && friends.isOpen) {friends.close();input.pressed.delete('options');}
    // The feed (issue #184) is the phone's Photos app now (issue #247): O takes out the phone on it.
    if (input.pressed.has('feed') && !paused && !phoneUp()) {if (phoneAllowed()) openPhone('photos');else notice('Take out the phone (D-pad → / P) on foot or in a vehicle: Photos is on it.', 3);input.pressed.delete('feed');}
    if (input.pressed.has('options') && !caseGame?.active) {if (map.open) map.toggle();else if (photo.gallery) photo.openGallery(false);else if (library && library.reading) {library.closeBook();input.pressed.delete('options');}else setPaused(!paused);}
    if (paused) {
      if (police) police.mute();// no siren in the pause menu (issue #140)
      if (living) living.mute();// nor the flat's record, TV or dehumidifier (issue #167)
      if (badges.isOpen) {
        if (input.pressed.has('circle') || input.pressed.has('r1') || input.pressed.has('badges')) badges.close();
        badges.scroll((input.pressed.has('down') ? 120 : 0) - (input.pressed.has('up') ? 120 : 0) + (input.move.y + input.look.y) * 900 * dt);
      } else if (friends.isOpen) friends.input(input);
      else if (codePad) codePadInput(input);
      else if (input.pressed.has('r1') || input.pressed.has('badges')) badges.open();
      else if (input.pressed.has('l1') || input.pressed.has('friends')) friends.open();
      else if (input.pressed.has('r3') || input.pressed.has('feed')) {setPaused(false);if (phoneAllowed()) openPhone('photos');}
      else if (input.pressed.has('r2') || input.pressed.has('look')) openLook();// My look (issue #197)
      else {
        // The cursor (issue #198): ↑↓ / left stick move, ✕ presses, ←→ change a slider or a choice; the rest keeps its shortcuts.
        for (const b of pauseNav.input(input, dt)) input.pressed.delete(b);
        if (input.pressed.has('left') || input.pressed.has('right')) {music.setVolume(music.volume + (input.pressed.has('right') ? .1 : -.1));renderSettings();}
        if (input.pressed.has('triangle')) openCodePad();if (input.pressed.has('square') && mp.net.code !== mp.net.ownCode) {mp.net.home();notice('Back in your own lobby.', 3);}
        if (input.pressed.has('share') && !input.pressed.has('fps')) fpsShow.toggle();// Share: the fps display (issue #243)
        if (input.pressed.has('l2')) {const M = window.GameLight.SNOW_MODES;light.setSnowMode(M[(M.indexOf(light.snowMode) + 1) % M.length]);renderSettings();}
      }
      if (progress.status !== $('acctProgress').textContent) $('acctProgress').textContent = progress.status;
      lightTick(dt, t);// the light and the snow change behind the pause menu too (its settings show at once)
      renderFrame(0, t);return;
    }
    // The phone (issue #247) takes the buttons first while it is out (the Camera lets the sticks walk and look).
    if (phone && phone.isOpen) {
      if ((player.mode !== 'foot' && player.mode !== 'vehicle') || map.open) phone.close();
      else if (phone.camOn && player.mode !== 'foot') phone.show('home');
      else if (phone.input(input, dt) === 'shoot') phoneShot(t);
    }
    // Chat: the controller's Share button opens quick chat; keyboard Enter / T opens the text box.
    if (input.pressed.has('share') && !map.open) {quick = quick ? null : {sel: 0, stick: false};renderQuick();}
    if (quick) quickInput(input);
    if (bag) bagInput(input);
    if (gymMenu) gymMenuInput(input);
    if (liftMenu) liftMenuInput(input);
    if (lic.menu.open) {lic.menu.sound = uiSound;lic.menu.input(input);}
    if (arsenal && arsenal.menu.open) arsenal.menu.input(input);
    if (oddJobs && player.mode !== 'minigame') oddJobs.input(dt, input);
    if (city && player.mode !== 'minigame') city.input(dt, input);// the station's ticket menu and the city places' menus (issue #254)
    if (lobbyGames && player.mode !== 'minigame') lobbyGames.input(dt, input);// the lobby games sign's menu (issue #257)
    if (transit && transit.panel.open) transit.panel.input(input);
    if (storgata && storgata.talking) storgata.input(input, storgataCtx(), storgataResult);
    // The phone (issues #56, #247): D-pad → / P on foot or in a vehicle (not on the site machines, where → is the arm on a keyboard).
    if (jobs.phone.open) jobs.phone.input(input);
    else if (!(phone && phone.isOpen) && (input.pressed.has('phone') || (input.pressed.has('right') && !player.vehicle?.site)) && phoneAllowed()) {openPhone();input.pressed.delete('right');input.pressed.delete('phone');}
    if (!(phone && phone.isOpen) && !jobs.phone.open && phoneAllowed() && !liftMenu && !(arsenal && arsenal.menu.open) && !(transit && transit.panel.open) && !(library && library.reading) && musicTrack() === 'main') soundtrackInput(input);// (issue #325)
    if (library && library.reading) library.readInput(input);
    if (caseGame?.active) {
      // The mission owns ✕ (begin), ○ (leave on panels), Options (pause), □ (door or reload), triggers.
      for (const name of input.pressed) {if (name === 'reload') caseGame.key({key: 'r', code: 'KeyR', repeat: false});else if (name === 'options' || caseGame.state !== 'play') caseGame.padButton(name === 'mouseLeft' ? '' : name);else if (['square', 'touchpad'].includes(name)) caseGame.padButton(name);}
      if (input.gamepad) caseGame.triggers(input.l2, input.r2);
      // The button that left the mission (○, ✕ …) must not also crouch or jump.
      if (!caseGame.active) {player.mode = 'foot';['circle', 'cross', 'square', 'options'].forEach(b => input.pressed.delete(b));}
    }
    if (catacomb || tunnels) catacombTick(dt, input);
    badgeTick(dt);
    if (input.pressed.has('touchpad') && !caseGame?.active) map.toggle(player);
    if (map.open) {
      if (input.pressed.has('circle')) map.toggle();
      if (input.pressed.has('cross')) map.markCentre();if (input.pressed.has('square')) map.clearWaypoint();
      if (input.pressed.has('triangle') && map.toggleLegend) map.toggleLegend();// (△ / F: the legend)
      map.pan(input.move.x * 400 * dt, input.move.y * 400 * dt);if (input.look.y) map.zoom(Math.exp(-input.look.y * dt * 2));
      // The map's "up" is north (-s); facing (-sin yaw, -cos yaw) in the world is -(yaw - theta) on the map (issue #21: it was 180° off).
      map.draw({x: player.x, z: player.z, headingLocal: -(player.yaw - theta), others: lobbyArrows()});renderFrame(dt, t);return;
    }
    if (furnish && player.mode === 'foot' && !caseGame?.active) furnish.input(dt, input);// placing furniture owns ✕ ○ △ □ R1 L1 (issue #259)
    // △: a tap takes out the photo camera (or puts away the camera or binoculars); holding it opens the gear menu: camera, binoculars or FPV drone.
    if (player.mode === 'foot' && !caseGame?.active && !pbBusy()) {// the paintball lobby and game use △ and the D-pad
      if (input.pressed.has('triangle')) {if (photo.active) photo.toggle();else gear = {t0: performance.now(), open: false, sel: gearLast, stick: false, mx: 0};}
      if (gear) {
        if (input.held.triangle) {
          if (!gear.open && performance.now() - gear.t0 > 280) {gear.open = true;watch.hide();}
          if (gear.open) {
            const sx = Math.abs(input.move.x) > Math.abs(input.move.y) ? input.move.x : input.move.y;let step = 0;
            if (input.pressed.has('left') || input.pressed.has('up') || (sx < -.5 && !gear.stick)) step = -1;if (input.pressed.has('right') || input.pressed.has('down') || (sx > .5 && !gear.stick)) step = 1;gear.stick = Math.abs(sx) > .5;
            gear.mx += input.mouse.dx;if (Math.abs(gear.mx) > 40) {step = Math.sign(gear.mx);gear.mx = 0;}
            gear.sel = Math.max(0, Math.min(GEAR.length - 1, gear.sel + step));
            input.move.x = input.move.y = 0;input.look.x = input.look.y = 0;input.mouse.dx = input.mouse.dy = 0;showGear(gear.sel);
          }
        } else {const g = gear;gear = null;showGear(null);if (g.open) {gearLast = g.sel;if (GEAR[g.sel] === 'drone') startDrone();else photo.toggle(GEAR[g.sel]);} else photo.toggle();}
      }
      if (input.pressed.has('up') && !photo.active && !gear) watch.toggle();
      if (input.pressed.has('down') && !photo.active && !gear && !bag && !gymMenu) {openBag();input.pressed.delete('down');}
    } else if (gear) {gear = null;showGear(null);}
    if (photo.active || player.mode !== 'foot') watch.hide();
    magicTick(dt, input);
    if (photo.active) {
      if (input.pressed.has('square') || input.pressed.has('gallery')) photo.openGallery();
      if (photo.gallery) {if (input.pressed.has('left')) photo.browse(-1);if (input.pressed.has('right')) photo.browse(1);if (input.move.x > .6 && !photo.stick) {photo.browse(1);photo.stick = true;} else if (input.move.x < -.6 && !photo.stick) {photo.browse(-1);photo.stick = true;} else if (Math.abs(input.move.x) < .3) photo.stick = false;if (input.pressed.has('cross') || input.pressed.has('delete')) photo.deleteShown();if (input.pressed.has('circle') && !photo.cancelDelete()) photo.openGallery(false);renderFrame(dt, t);return;}
      if (input.pressed.has('circle')) photo.toggle();
      photo.setRaised(input.l2 > .4 ? 1 : 0);
      // Zoom on its own controls (issue #133; the right stick only looks): D-pad ↑↓ or + − held zoom smoothly, the mouse wheel in steps.
      if (photo.raised > .5 && !quick) {const z = (input.held.up || input.held.zoomIn ? 1 : 0) - (input.held.down || input.held.zoomOut ? 1 : 0);if (z || input.mouse.wheel) photo.setZoom(photo.zoom * Math.exp(z * dt * 1.1 - input.mouse.wheel * .0022));}
      if (photo.kind === 'camera' && input.r2 > .6 && !photo.shutterHeld) {photo.shutterHeld = true;renderFrame(0, t, true);photo.capture(canvas, placeName());huntPhoto();renderFrame(dt, t);return;}
      if (input.r2 < .3) photo.shutterHeld = false;
    }
    // Drunk effect: decays in real time.
    drunk = Math.max(0, drunk - dt);const dl = drunkLevel();
    if (boost && (boost.t -= dt) <= 0) {boost = null;audio.muffle(false);notice('The boost wears off.', 2);}
    const wdt = dt * worldScale();stash.update(dt);shopsTick(dt);storgataTick(dt);pickGym();for (const g of gyms) g.update(dt, player, camera);grunerTick(dt);homesTick(dt);if (furnish) furnish.tick(dt);if (garage) garage.tick(dt, camera);if (route) route.tick(player, dt);world.update(camera.position);if (grefsen) grefsen.update(camera, dt);if (skijump) skijump.update(camera, dt, light);if (ski) ski.update(camera, dt, light);if (ice) ice.update(camera, dt, light);if (water) water.update(camera, dt, light);if (museums) museums.update(camera, dt);if (ikea) ikea.update(camera, dt);if (city) city.update(dt, camera);if (xmas && seasons) xmas.update(camera, dt, seasons.christmas);if (winter) winter.update(camera, dt, light);if (harbour) harbour.update(camera, dt, player);for (const h of badHalls) h.tickRemote(dt, player);if (courts) courts.tickRemote(dt, {x: player.x, y: player.feet, z: player.z});if (pubGames) pubGames.tickRemote(dt);if (lobbyGames) lobbyGames.update(dt, camera);for (const m of street) m.update(dt, camera);
    // The jump planes move first, so a jumper's seat (and camera) is where the plane is this frame.
    updateJumpFlight(dt);updateGamePilot(dt);updateDoors(dt);
    licExaminer(input);
    if (transit) transit.tick(dt, {camera, player});transitDynamic();
    if (player.mode === 'vehicle') updateVehicle(dt, input, dl);
    else if (player.mode === 'transit') transit.updateRide(dt, input, camera, dl);
    else if (player.mode === 'passenger') updatePassenger(dt, input, dl);
    else if (player.mode === 'sit') updateSit(dt, input, dl);
    else if (player.mode === 'jumpseat') updateJumpseat(dt, input, dl);
    else if (player.mode === 'skydive') updateSkydive(dt, input, dl);
    else if (player.mode === 'drone') updateDrone(dt, input, dl);
    else if (player.mode === 'minigame') updateMinigame(dt, input, dl);
    else if (player.mode === 'climb') updateClimb(dt, input, dl);
    else if (player.mode === 'hang') updateHang(dt, input, dl);
    else if (player.mode === 'belay') updateBelay(dt, input, dl);
    else if (player.mode === 'kayak') updateKayak(dt, input, dl);
    else if (player.mode === 'board') updateBoard(dt, input, dl);
    else if (player.mode === 'skijump') updateSkiJump(dt, input);
    else if (player.mode === 'ski') updateSki(dt, input);
    else if (player.mode === 'winter' && winter) updateWinter(dt, input);
    else if (player.mode === 'harbour' && harbour) updateHarbour(dt, input);
    else if (player.mode === 'skate') updateSkate(dt, input);
    else if (player.mode === 'water') updateWater(dt, input);
    else if (player.mode === 'museum') {if (museums) museums.ride(dt, input, camera);else player.mode = 'foot';}
    else if (player.mode === 'hatch') tunnelClimb(dt, input);
    else if (player.mode === 'gym') fitGym.update(dt, input, camera);// a gym machine (issue #260)
    else if (player.mode === 'look') wardrobe.update(dt, input, camera);// clothes shops, barbers, the wardrobe (issue #197)
    else updateFoot(dt, input, dl);
    if (penny) penny.tick(dt, input, player);
    if (skatepark) skatepark.tick(dt, camera, penny && penny.riding ? penny.board : null);if (races) races.tick(dt, camera);if (meet) meet.tick(dt, camera);// issue #249
    if (fornebu) fornebu.tick(dt, camera);// issue #250
    if (player.air && player.mode !== 'foot' && player.mode !== 'minigame') {player.air = null;player.jumpY = player.jumpV = 0;}// got into a seat mid-jump
    // Other vehicles: parked ones idle (far ones are hidden and skipped), ones driven by other players are posed by the lobby.
    cullT -= dt;if (cullT <= 0) {cullT = .4;for (const v of vehicles) {const near = Math.hypot(v.x - camera.position.x, v.z - camera.position.z) < (v.cullDistance || 170);v.group.visible = near || v === player.vehicle;}remoteDyn = vehicles.some((v, i) => mp.remoteDriven(i));}
    vehicles.forEach((v, i) => {if (v === player.vehicle && player.mode === 'vehicle') return;if (mp.remoteDriven(i) || (gp && v === caravan)) return;if (!v.group.visible && Math.abs(v.speed || 0) < .01 && !v.aircraft) return;v.update(wdt, {});});
    if (fleet) fleet.tick(dt, camera, i => mp.occupied(i), player.vehicle);
    if (traffic) traffic.update(dt, camera);
    if (driftFx) driftFx.update(dt, camera);
    beerT = Math.max(0, beerT - dt);mp.update(dt);if (remoteDyn) {remoteDyn = false;updateDynamic();}updatePilotAvatar(dt);thirdPersonTick(dt);if (player.mode === 'jumpseat' && skyd.ride) seatCamera();
    if (pets) pets.tick(dt, {camera, input});if (fitGym) fitGym.tick(dt);// your dog; the bars and seats of the gym you are in (issue #260)
    if (living) living.tick(dt, input, player, camera);// flat 501: chair in your hands, record player, TV, lava lamp, their sound
    if (rentals) rentals.tick(dt, player);jobs.tick(dt, {player, drunk: dl, camera});jobs.remoteTick(mp.remotes, vehicles, dt, camera);if (drive) {drive.tick(dt);drive.remoteTick(mp.remotes.values());}renderJobHud(crewTick());licTick(dt);if (jobs.phone.open) jobs.phone.render();
    if (site) site.update(wdt);
    if (paintball) {
      const foot = player.mode === 'foot', p = foot ? input.pressed : new Set(), h = foot ? input.held : {};
      paintball.update(dt, {r2: foot ? input.r2 : 0, l2: foot ? input.l2 : 0, reload: p.has('square') || p.has('reload'), up: p.has('up'), down: p.has('down'), left: p.has('left'), right: p.has('right'),
        triangle: p.has('triangle'), cross: p.has('cross'), crossHeld: !!h.cross, triangleHeld: !!h.triangle}, {remotes: [...mp.remotes.values()], onFoot: foot, camera});
    }
    if (prophunt) {
      const foot = player.mode === 'foot', p = foot ? input.pressed : new Set(), h = foot ? input.held : {};
      if (foot && prophunt.cameraFor(camera, player, groundAt)) {/* third person: behind your prop, or the player you watch */}
      prophunt.update(dt, {r2: foot ? input.r2 : 0, l2: foot ? input.l2 : 0, square: p.has('square'), r1: p.has('r1') || p.has('cast'), up: p.has('up'), down: p.has('down'), left: p.has('left'), right: p.has('right'),
        leftHeld: !!h.left, rightHeld: !!h.right, triangle: p.has('triangle'), cross: p.has('cross'), crossHeld: !!h.cross, triangleHeld: !!h.triangle}, {remotes: [...mp.remotes.values()], camera, player});
      phEvents(prophunt.rules.events);
    }
    // Weapons, the arena and the missions (issue #179): R2 fires, L2 aims, □ reloads when there is nothing to use, △ changes weapon.
    if (arsenal) arsenal.update(dt, input, {remotes: [...mp.remotes.values()], promptFree: !promptAction, blocked: !!(caseGame?.active || photo.active || gear?.open || bag || gymMenu || lic.menu.open || phoneUp() || quick || (paintball && paintball.busy) || (prophunt && prophunt.busy))});
    {const fl = mp.fireLevel();fire.update(wdt, fl, camera);fireSoundT -= dt;if (fireSoundT <= 0) {fireSoundT = .25;const d = Math.hypot(player.x - FIRE_POS.x, player.z - FIRE_POS.z);audio.fire(fl, Math.max(0, 1 - d / 28));}}
    // Door animations.
    let doorsChanged = false;
    for (const d of doors) if (d.anim) {d.anim.t = Math.min(1, d.anim.t + dt * 2.2);const e = d.anim.t < .5 ? 2 * d.anim.t * d.anim.t : 1 - Math.pow(-2 * d.anim.t + 2, 2) / 2;setDoor(d, d.anim.from + (d.anim.to - d.anim.from) * e);if (d.anim.t >= 1) {d.open = d.anim.to === 1;d.anim = null;doorsChanged = true;}}
    if (doorsChanged || caseGame?.active) updateDynamic();
    if (oddJobs) oddJobs.update(dt, input, {remotes: [...mp.remotes.values()], promptFree: !promptAction, blocked: !!(caseGame?.active || photo.active || gear?.open || bag || gymMenu || lic.menu.open || phoneUp() || quick || (arsenal && arsenal.armed) || pbBusy())});
    promptTimer -= dt;if (promptTimer <= 0) {promptTimer = .15;promptAction = (oddJobs && oddJobs.menu.open) || (lobbyGames && lobbyGames.menu.open) || (city && city.menu.open) || player.mode === 'minigame' || player.mode === 'drone' || (prophunt && prophunt.ownsSquare) || transit?.panel.open || gear?.open || quick || bag || gymMenu || lic.menu.open || phoneUp() || photo.active || storgata?.talking || (caseGame?.active && caseGame.state !== 'play') ? null : findPrompt();prompt(promptAction?.text);}
    weather.update(dt, camera, {indoor: weatherIndoor, windWorld: weatherWind});
    lightTick(dt, t);
    ambienceTimer -= dt;if (ambienceTimer <= 0) {ambienceTimer = .25;updateAmbience();if (audio.context) music.attach(audio.context, audio.output);music.play(soundtrackTrack());}
    // Adaptive resolution keeps the frame rate in the 20–30+ fps range on slower PCs.
    if (fpsAvg < 22) {if (++lowFrames > 90 && pixelRatio > .6) {pixelRatio = Math.max(.6, pixelRatio - .1);renderer.setPixelRatio(pixelRatio);resize();lowFrames = 0;}} else lowFrames = 0;
    updateGuide(dt);mini.netTick();// others' discs that left; the bonus for winning a disc golf round together (issue #148)
    magicFx(dt);
    renderFrame(dt, t);
  }
  // Issue #181: the side a player (you when id is undefined) plays on in a running arena game, paintball or prop hunt.
  function mapSide(id) {
    const me = id === undefined, A = arsenal && arsenal.rules, H = phRules;
    if (A && (me ? A.inGame() : A.memberPlaying(id))) return {g: 'ar', s: A.ses.id, t: A.team(me ? A.you() : id)};
    if (pbRules && (me ? pbRules.inGame() : pbRules.memberPlaying(id))) return {g: 'pb', s: pbRules.ses.id, t: me ? pbRules.myTeam() : pbRules.teamOfMember(id)};
    if (H && H.ses.id && H.ses.state !== 'lobby') {const r = H.ses.roles[me ? H.you() : id] || '', m = !me && H.memberOf(id);if (r && (me ? H.inGame() : m && m.ses === H.ses.id)) return {g: 'ph', s: H.ses.id, t: r};}
    return null;
  }
  // The other players' arrows on the map and the minimap (their slot colour and name); enemies in your game are left out.
  const lobbyArrows = () => {const me = mp && mapSide();return mp ? [...mp.remotes.values()].filter(r => r.seen && !window.GameMap.hiddenOnMap(me, mapSide(r.id), !!(phRules && phRules.offMap(r.id)))).map(r => ({x: r.pos.x, z: r.pos.z, y: r.pos.y, headingLocal: -(r.yaw - theta), color: window.GameAvatars.slotCss(r.slot), name: r.name})) : [];};
  // Minimap (issue #42) and the waypoint pin (issue #41): centred on you (on the drone while you fly it), turned with the camera.
  const camDir = new T.Vector3();
  function updateGuide(dt) {
    const g = player.mode === 'minigame' && player.minigame;map.course = g && g.layout ? g.layout() : null;// a disc golf round (issue #60)
    camera.getWorldDirection(camDir);const heading = -(player.yaw - theta), at = player.mode === 'drone' ? camera.position : player;
    const view = Math.hypot(camDir.x, camDir.z) > .05 ? theta - Math.atan2(-camDir.x, -camDir.z) : heading;// looking straight down (skydiving): your heading
    const alt = player.mode === 'drone' || player.mode === 'skydive' || player.vehicle?.aircraft ? camera.position.y - groundAt(at.x, at.z) : 0;
    if (map.guide({dt, camera, x: at.x, z: at.z, you: player, heading, view, alt, others: lobbyArrows(), ground: groundAt, show: !photo.active}) === 'reached' && !(races && races.race)) notice('Waypoint reached.', 2.5);// (a race's gates are waypoints: no notice)
  }
  function placeName() {if (inApartment()) return 'Haarklous plass 17A, 4th floor';{const g = mgl && mgl.placeName(player.x, player.z, player.feet);if (g) return g;}{const at = homes && homes.inside(player.x, player.z, player.feet);if (at) return at.hall ? `${at.home.street} ${at.home.no}, entrance` : `${GH.address(at.home)}${homeReg.mine === at.home.id ? ' – your flat' : ''}`;}{const r = rathkes && rathkes.placeName(player.x, player.z, player.feet);if (r) return r;}{const r = places && places.placeName(player.x, player.z, player.feet);if (r) return r;}{const c = cc && cc.placeName(player.x, player.z, player.feet);if (c) return c;}{const c = catacomb && catacomb.placeName(player);if (c) return c;}{const u = tunnels && tunnels.placeName(player);if (u) return u;}{const z = gym.zoneAt(player, player.feet);if (z) return `${gym.name}, ${gym.ZONE_NAME[z]}`;}const tw = towerAt(player.x, player.z, player.feet);if (tw) return tw.t.own ? 'Stairwell, Haarklous plass 17A' : 'Stairwell, Torshov';
    if (storgata && Math.hypot(player.x - storgata.people.kjell.at.x, player.z - storgata.people.kjell.at.z) < 60) return 'Kiwi Storgata 33, Oslo';
    // In a district patch: the nearest mapped neighbourhood (Ensjø, Kampen, Vålerenga, Gamlebyen …).
    const l = world.toLocal(player.x, player.z);if (Math.abs(l.x) > world.playHalf || Math.abs(l.s) > world.playHalf) {const near = DISTRICTS.flatMap(d => d.places).sort((a, b) => Math.hypot(a.x - l.x, a.s - l.s) - Math.hypot(b.x - l.x, b.s - l.s))[0];if (near) return `${near.name}, Oslo`;}
    return 'Torshov, Oslo';}

  function updateFoot(dt, input, dl) {
    let wantJump = false;
    // Look.
    // Looking slows down with the camera's or binoculars' zoom (1 / zoom, so the picture moves as fast at any zoom), for the mouse too.
    const zoomLook = photo.active && photo.raised > .5 ? 1 / photo.zoom : arsenal && arsenal.armed ? 1 / arsenal.zoom : oddJobs && oddJobs.zoom > 1 ? 1 / oddJobs.zoom : 1, mouseScale = .0024 * sensitivity.mouse * zoomLook, padScale = sensitivity.pad * zoomLook * (caseGame?.active ? caseGame.lookScale() : 1), curve = v => Math.sign(v) * v * v;
    player.yaw -= input.mouse.dx * mouseScale + curve(input.look.x) * 2.8 * padScale * dt;
    player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - input.mouse.dy * mouseScale - curve(input.look.y) * 1.9 * padScale * dt));
    // Buttons: ✕ jump, ○ tap crouch / hold prone, □ interact, L3 run toggle.
    if (!caseGame?.active || caseGame.state === 'play') {
      // ✕ jumps (issue #144: a real jump; hold for higher), from standing; crouching or prone it stands you up first.
      // The press is remembered for a moment (issue #331, collision.jumpNow): just before you land, or just after you walked off an edge, it still jumps.
      let crossJump = false;if (input.pressed.has('cross')) {if (player.stance !== 'stand') setStance('stand');else crossJump = true;}
      wantJump = collision.jumpNow(player.jumpAsk || (player.jumpAsk = {}), dt, crossJump, magic.levitating || player.floating ? 'air' : !player.air ? 'ground' : player.air.fell ? 'fell' : 'air');
      if (player.air) player.circleAt = null;else if (input.pressed.has('circle')) {player.circleAt = performance.now();player.circleHeld = false;}
      if (player.circleAt) {if (!input.held.circle) {if (!player.circleHeld) setStance(player.stance === 'crouch' ? 'stand' : 'crouch');player.circleAt = null;} else if (!player.circleHeld && performance.now() - player.circleAt > 320) {player.circleHeld = true;setStance(player.stance === 'prone' ? 'stand' : 'prone');}}
      if (input.pressed.has('prone') && !player.air) setStance(player.stance === 'prone' ? 'stand' : 'prone');
      if (input.pressed.has('l3')) player.run = !player.run;
      if (input.pressed.has('square') && !photo.active && !caseGame?.active && !pbArmed() && !(prophunt && prophunt.ownsSquare)) interact();// paintball: □ reloads; prop hunt: □ becomes a thing
    }
    // Move.
    const canMove = (!caseGame?.active || caseGame.canMove()) && !(paintball && paintball.frozen) && !(prophunt && prophunt.frozen) && !(arsenal && arsenal.frozen), propSpeed = prophunt ? prophunt.speed : 0;
    let mx = input.move.x, my = input.move.y;
    if (dl > 0) {mx += Math.sin(performance.now() / 700) * .55 * dl;my += Math.sin(performance.now() / 1100) * .15 * dl;}
    const mag = Math.min(1, Math.hypot(mx, my)), wish = {x: 0, z: 0};// wish: where the stick takes you, m/s
    player.running = false;
    if (!(canMove && mag > .05) && sprint && fitFx) sprint.factor(false, dt, fitFx);// stamina (issue #260): the sprint fills again while you stand
    if (canMove && mag > .05) {
      const running = !propSpeed && player.stance === 'stand' && !(hushed > 0) && (player.run || (!caseGame?.active && !(photo.active && photo.kind === 'camera') && !pbArmed() && !(arsenal && arsenal.armed) && !(oddJobs && oddJobs.armed) && input.r2 > .3) || input.held.l3);player.running = running;
      // Standing: walk 2.5 m/s, run 6.0 m/s (issue #88, 5 Nov 2026); crouching and prone keep 1.45 x .55 and x .28.
      const base = propSpeed || (player.stance === 'stand' ? WALK_SPEED : 1.45 * stanceSpeed());
      // Strength and stamina (issue #260): a trained runner runs a little faster for a while; a box slows a strong player less. Never below before.
      const sprintF = sprint && fitFx ? sprint.factor(running, dt, fitFx) : 1, carry = oddJobs ? (fitFx ? fitFx.carry(oddJobs.slow) : oddJobs.slow) : 1;
      const speed = (running ? RUN_SPEED * sprintF : base) * (caseGame?.active ? caseGame.moveScale() : 1) * (1 - dl * .25) * (boostIs('speed') ? 3 : 1) * (arsenal ? arsenal.slow : 1) * carry, fwd = -my, right = mx;
      const dx = (-Math.sin(player.yaw) * fwd + Math.cos(player.yaw) * right) * speed * dt, dz = (-Math.cos(player.yaw) * fwd - Math.sin(player.yaw) * right) * speed * dt;
      wish.x = dx / dt;wish.z = dz / dt;
      if (!player.air) {
        const bx = player.x, bz = player.z;move(dx, dz, dt);
        player.stride += Math.hypot(player.x - bx, player.z - bz);
        if (player.stride > (running || speed > 2.5 ? 1.05 : .72) * (player.stance === 'stand' ? 1 : .8)) {player.stride = 0;if (!(player.jumpY > .05) && !propSpeed) footstep(running ? 1.2 : player.stance === 'stand' ? .8 : .45);}
      }
    } else if (!mag) player.run = false;
    if (wantJump && player.air) {collision.startJump(player.air, boostIs('jump') ? 3 : 1);player.air.fell = false;audio.sfx('jump');}// just past an edge: the jump starts from where you are
    else if (wantJump) startAir(wish, true);
    else if (!player.air && !magic.levitating && !player.floating && !collision.supportAt(walkWorld, player, player.feet)) {
      // Nothing under your feet (the car you stood on drove off): you fall.
      const g = collision.groundBelow(walkWorld, player, player.feet);if (g && player.feet - g.y <= collision.MAX_DROP) startAir(wish, false);
    }
    // Jump and stance easing.
    player.eyeNow += (stanceEye(player.stance) - player.eyeNow) * Math.min(1, dt * 9);
    // Levitation (Svev, issue #65): rising while R1 / 1 is held, then a slow sink until you land.
    if (magic.levitating || player.floating) {
      if (player.air) {player.air = null;player.jumpV = 0;}// levitation takes over from the jump
      const head = collision.ceilingAt(walkWorld, player, player.feet) - .1 - player.eyeNow, r = window.GameMagic.levitate({y: player.jumpY, v: player.jumpV}, dt, {hold: magic.levitating, max: 3.2, head});
      player.jumpY = r.y;player.jumpV = r.v;if (player.floating && !r.floating) audio.sfx('land');player.floating = r.floating || magic.levitating;
    } else if (player.air) airStep(dt, input, canMove ? wish : null);
    else if (player.jumpY) {player.jumpY = 0;player.jumpV = 0;}
    // Camera.
    const sway = dl ? {r: Math.sin(performance.now() / 1300) * .09 * dl, y: Math.sin(performance.now() / 1700) * .05 * dl, p: Math.sin(performance.now() / 900) * .03 * dl} : {r: 0, y: 0, p: 0};
    let dip = 0;if (player.dipT !== undefined) {player.dipT += dt;const k = player.dipT / .3;if (k >= 1) player.dipT = undefined;else dip = player.dipAmp * Math.sin(Math.PI * k);}// the landing dip
    camera.position.set(player.x, player.feet + player.eyeNow + player.jumpY - dip, player.z);
    camera.rotation.set(0, 0, 0, 'YXZ');camera.rotation.order = 'YXZ';camera.rotation.y = player.yaw + sway.y;camera.rotation.x = player.pitch + sway.p;camera.rotation.z = sway.r;
    if (phone && phone.selfie) {// the selfie (issue #247): the camera at arm's length in front of your face, looking back
      const hx = camera.position.x, hy = camera.position.y - .04, hz = camera.position.z, c = window.GamePhone.selfieCam(camera.position, player.yaw, player.pitch);
      camera.position.set(c.x, c.y, c.z);camera.up.set(0, 1, 0);camera.lookAt(hx, hy - window.GamePhone.SELFIE.aim / phone.zoom, hz);
    }
    const fov = phone && phone.camOn ? 70 / phone.zoom : photo.active && photo.raised > .5 ? 70 / photo.zoom : caseGame?.active ? camera.fov : pbArmed() ? 70 / (1 + .45 * (prophunt && prophunt.armed ? prophunt.aim : paintball.aim)) : arsenal && arsenal.armed ? 70 / arsenal.zoom : oddJobs && oddJobs.zoom > 1 ? 70 / oddJobs.zoom : boostIs('speed') ? 82 : 70 + magicKick * 16;if (Math.abs(camera.fov - fov) > .01 && !caseGame?.active) {camera.fov = fov;camera.updateProjectionMatrix();}
  }
  // ---------- Jumping (issue #144): a real jump with gravity; the maths is in walk-collision.js (stepAir) ----------
  // player.air = the jump's state {x, z, y (feet), vx, vz, vy, t, hold, takeoff, mantle, fell}; while it lasts player.feet is the ground
  // under you and player.jumpY your height above it (so everything that adds the two, the camera and the lobby, sees the jump).
  function startAir(wish, jumping) {
    const A = {x: player.x, z: player.z, y: player.feet, vx: wish.x, vz: wish.z, vy: 0, t: 9, hold: 0, takeoff: player.feet, mantle: null, fell: !jumping};// fell: you walked off an edge (a jump is still allowed for a moment)
    if (jumping) {collision.startJump(A, boostIs('jump') ? 3 : 1);audio.sfx('jump');}
    player.air = A;player.lastGround = {x: player.x, z: player.z, y: player.feet};
  }
  function airStep(dt, input, wish) {
    const A = player.air, eye = stanceEye(player.stance);A.x = player.x;A.z = player.z;// a teleport or the prop hunt bounds may have moved you
    if (!wish) A.vx = A.vz = 0;// frozen (paintball, prop hunt, the mission): no drifting on
    const r0 = walkWorld.radius, pr = prophunt ? prophunt.bodyRadius() : 0;if (pr > r0) walkWorld.radius = pr;
    const e = collision.stepAir(walkWorld, A, dt, {eye, held: !!input.held.cross, wish: wish || {x: 0, z: 0}});
    walkWorld.radius = r0;
    player.x = A.x;player.z = A.z;player.jumpV = A.vy;
    if (e.mantle) audio.sfx('jump', {gain: .6});
    if (e.landed) {
      player.air = null;player.feet = A.y;player.jumpY = 0;player.jumpV = 0;
      if (e.stuck && player.lastGround) {player.x = player.lastGround.x;player.z = player.lastGround.z;player.feet = player.lastGround.y;}
      const v = e.impact || 0;
      if (v > 1.5) {footstep(Math.min(1.6, .6 + v * .12));audio.sfx('jumpLand', {gain: Math.min(1.3, .2 + v / 7)});player.dipT = 0;player.dipAmp = Math.min(.26, .03 + v * .025);}
      else footstep(e.mantled ? .7 : .5);
      return;
    }
    const g = collision.groundBelow(walkWorld, A, A.y + .001);if (g) player.feet = g.y;
    player.jumpY = A.y - player.feet;
  }
  function footstep(soft = 1) {
    let surface = 'grass', stair = false;
    if (shops.shopAt(player, player.feet)) surface = 'tile';
    else if (gym.zoneAt(player, player.feet)) {const f = collision.supportAt(walkWorld, player, player.feet)?.floor;surface = f?.surfaceKind === 'mat' ? 'sand' : f?.surfaceKind === 'metal' ? 'metal' : 'tile';stair = f?.surfaceKind === 'metal';}
    else if ((library && library.inside(player.x, player.z, player.feet)) || (homes && homes.inside(player.x, player.z, player.feet))) surface = 'wood';
    else if (cc && cc.inside(player.x, player.z, player.feet)) surface = cc.surfaceAt(player.x, player.z, player.feet);
    else if (inApartment()) {const r = roomAt();surface = r === 'bath' ? 'tile' : r ? 'wood' : 'metal';}
    else if (tunnels?.state.inside) {surface = 'metal';stair = true;}
    else if (towerAt(player.x, player.z, player.feet) || catacomb?.state.depth > 0) {surface = 'stone';stair = true;}
    else {const s = world.surfaceAt(player.x, player.z);surface = s === 'asphalt' ? 'asphalt' : s === 'gravel' ? 'gravel' : s === 'sand' ? 'sand' : 'grass';
      // Snow lying (issue #191): it crunches – on the roads and pavements only when there is a lot of it.
      if (light.snow > (surface === 'asphalt' ? .6 : .3) && Math.abs(player.feet - world.heightWorld(player.x, player.z)) < .7) surface = 'snow';}
    audio.footstep(surface, stair, soft);
  }
  function updateVehicle(dt, input, dl) {
    const v = player.vehicle;
    if (v.aircraft) {updateAircraft(dt, input, dl);return;}
    if (input.pressed.has('square') && Math.abs(v.speed) < 3) {exitVehicle();return;}
    if (races) races.vehicleInput(v, input, dt);if (meet) meet.vehicleInput(v, input);// △ starts a race / opens the tuning tent (issue #249)
    if (garage) garage.vehicleInput(v, input);// △ at the garage row: keep it in your box, paint and tune it (issue #259)
    if (fornebu) fornebu.vehicleInput(v, input, dt);// △ at Fornebu: a drag lane, a drift lesson, the gymkhana (issue #250)
    // Police cars (issue #140): L3 / H cycles blue lights → lights and siren → off (Shift, which is also L3 on the keyboard, does not).
    if (v.police && (input.pressed.has('siren') || (input.pressed.has('l3') && !keys.has('ShiftLeft')))) notice(v.cycleBlue(), 2.5);
    const steer = Math.abs(input.move.x) > .08 ? input.move.x : 0;
    // Construction machines: the arrow keys work as the right stick on a keyboard.
    const arrows = v.site || v.kind === 'excavator' || v.rightStickTool, kb = (a, b) => (input.held[a] ? 1 : 0) - (input.held[b] ? 1 : 0), rx = Math.max(-1, Math.min(1, input.look.x + (arrows ? kb('right', 'left') : 0))), ry = Math.max(-1, Math.min(1, input.look.y + (arrows ? kb('down', 'up') : 0)));
    v.update(dt, {throttle: input.r2, brake: input.l2, steer, handbrake: !!input.held.cross, drunk: dl, l1: input.held.l1, l2: input.l2, r1: input.held.r1 || input.held.cast, r2: input.r2, cross: input.pressed.has('cross'), triangle: input.pressed.has('triangle'), lx: input.move.x, ly: input.move.y, rx, ry, sticks: {lx: input.move.x, ly: input.move.y, rx: input.look.x, ry: input.look.y}});
    // Look around from the seat (right stick / mouse); the excavators use the right stick for the boom, so mouse only there.
    const tool = v.kind === 'excavator' || v.rightStickTool, lookX = tool ? 0 : input.look.x, lookY = tool ? 0 : input.look.y;
    // R3 / V: first ↔ third person (the construction-site machines cycle their own views in siteMachineView).
    if (!v.site && viewPressed(input)) toggleThird();
    if (player.third && !v.site) {
      // Third person: behind and above along the seat's heading (the excavator's cab, which swings), no roll, no drunk sway.
      const seat = v.seat();orbitInput(input, dt, !tool);fpHands(v, false);
      chaseAt.x = v.x;chaseAt.y = v.y;chaseAt.z = v.z;chaseAt.yaw = seat.yaw - (v.slip || 0) * .55;chaseCamera(dt, v.chaseRig || (v.chaseRig = CH.rigFor(v)), 'road', v.y, 70);// into a slide (issue #196)
    } else {
      player.lookYaw = (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - lookX * 2.2 * dt;player.lookPitch = Math.max(-1.2, Math.min(1, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - lookY * 1.6 * dt));
      if (!input.mouse.dx && !lookX) player.lookYaw *= Math.max(0, 1 - dt * 1.2);
      const seat = v.seat(), sway = dl ? Math.sin(performance.now() / 1300) * .08 * dl : 0;
      camera.position.set(seat.x + (seat.lateral || 0) * Math.cos(v.yaw), seat.y, seat.z - (seat.lateral || 0) * Math.sin(v.yaw));
      camera.rotation.order = 'YXZ';camera.rotation.y = seat.yaw + player.lookYaw - (v.kind === 'excavator' ? .22 : 0) + (v.camYaw || 0);camera.rotation.x = seat.pitch + player.lookPitch - (v.kind === 'motorcycle' ? .12 : v.kind === 'excavator' ? .38 : .05) + (v.camPitch || 0);camera.rotation.z = -(seat.roll || 0) + sway;
      if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
      if (v.site) siteMachineView(v, seat, input, dt, !tool);
    }
    player.x = v.x;player.z = v.z;player.feet = v.y;player.yaw = v.yaw;
    $('speedo').hidden = false;$('speedo').textContent = v.rental ? rentals.hud(v) : v.hud ? v.hud() : v.kind === 'excavator' ? `${(Math.abs(v.speed) * 3.6).toFixed(1)} km/h · bucket ${Math.round(v.load * 100)} %` : `${Math.round(Math.abs(v.speed) * 3.6)} km/h${v.kind === 'motorcycle' ? ` · gear ${v.gear} · ${Math.round(v.rpm / 100) * 100} rpm` : ''}`;
    if (v.ds && driftScore) driftTick(v, dt, input);
  }
  // Drifting (issue #196): the score of the drift going on (on the speedometer), kroner and a record when it ends, the rumble.
  function driftTick(v, dt, input) {
    const r = driftScore.update(dt, v);DRIFT.rumble(input.pad, v.ds.level);
    if (r && r.lost) notice(`💥 Drift lost (${r.points} points)`, 2);
    else if (r) {const kr = DRIFT.pay(r.points), best = badges.record('drift', {points: r.points}).best, what = `Drift: ${r.points} points in ${r.seconds} s${best ? ' – your best' : ''}`;if (kr) earn(kr, what);else notice(`🌀 ${what}`, 2.5);}
    if (driftScore.points > 0) $('speedo').textContent += ` · 🌀 ${Math.round(driftScore.points)}`;
  }
  // Construction-site machines (ported from the Unreal version, where the cabs were hard to see from): R3 / V cycles the
  // view from the cab, from outside (behind and above along the operator's heading; the mouse turns it round the machine)
  // and, for the two cranes, straight down from above the hook (the jib's direction up the screen).
  // Since issue #129 the outside view is the shared chase camera (it comes closer instead of going into a wall) and the choice
  // counts as third person: a machine entered in third person starts outside, and the next vehicle keeps it.
  function siteMachineView(v, seat, input, dt, stick) {
    const tower = v.kind === 'tower', crane = tower || v.kind === 'crane';
    if (tower && player.siteView === 1) player.siteView = 2;// the tower crane has no outside view: above the hook instead
    if (input.pressed.has('r3') || input.pressed.has('view')) {
      const modes = tower ? [0, 2] : crane ? [0, 2, 1] : [0, 1];player.siteView = modes[(modes.indexOf(player.siteView || 0) + 1) % modes.length];player.lookYaw = 0;player.lookPitch = 0;
      player.third = player.siteView !== 0;orbit.yaw = orbit.pitch = orbit.idle = 0;chase.reset();
      notice(player.siteView === 0 ? 'View: from the cab' : player.siteView === 1 ? 'View: from outside' : 'View: from above the hook', 1.5);
    }
    if (player.siteView === 2 && v.hook) {
      const top = (tower ? v.trolleyNode : v.tipNode).getWorldPosition(new T.Vector3()), up = Math.max(3, Math.min(16, top.y - v.hook.p.y - 1));
      camera.position.copy(v.hook.p).add(new T.Vector3(0, up, 0));camera.rotation.set(-Math.PI / 2 + .001, seat.yaw, 0);
      if (camera.fov !== 75) {camera.fov = 75;camera.updateProjectionMatrix();}
    } else if (player.siteView === 1) {
      // Behind and above along the operator's heading (the same distances as before); the mouse turns it round the machine.
      orbitInput(input, dt, stick);
      chaseAt.x = v.x;chaseAt.y = v.y;chaseAt.z = v.z;chaseAt.yaw = seat.yaw;
      chaseCamera(dt, v.siteRig || (v.siteRig = {dist: Math.max(10, v.length * .5 + 8), up: v.height + (crane ? 6 : 3.5), aim: 1.2, ahead: v.length * .4}), 'road', v.y, 70);
    }
  }
  // Mode 2 sticks for the aircraft and the drone; the keyboard uses W/S, A/D and the arrow keys.
  // Battlefield-style mouse flying (issue #16): the mouse is the right stick – mouse up = nose down, mouse down = nose up,
  // left / right = roll – with W / S and A / D as the left stick. The mouse's speed is the stick deflection (700 px/s = full
  // at sensitivity 1), so how far you move it is how far the aircraft tilts; `hold` asks the aircraft to keep that tilt rather
  // than level itself. Arrow keys and the controller work as before (they turn `hold` off).
  const mouseFly = {x: 0, y: 0, hold: false};
  function flightSticks(input, dl, dt = 1 / 60, mouseScale = 1) {
    const dz = a => Math.abs(a) < .07 ? 0 : a, kb = (a, b) => (input.held[a] ? 1 : 0) - (input.held[b] ? 1 : 0), wob = dl ? Math.sin(performance.now() / 480) * .3 * dl : 0;
    const k = input.freeLook ? 0 : mouseScale * sensitivity.mouse / 700 / Math.max(dt, .004), a = Math.min(1, dt / .05);
    mouseFly.x += (input.mouse.dx * k - mouseFly.x) * a;mouseFly.y += (input.mouse.dy * k - mouseFly.y) * a;
    if (k && (input.mouse.dx || input.mouse.dy)) mouseFly.hold = true;
    if (Math.abs(input.look.x) + Math.abs(input.look.y) > .1 || kb('right', 'left') || kb('down', 'up')) mouseFly.hold = false;
    return {lx: dz(input.move.x) + wob * .5, ly: dz(input.move.y), rx: Math.max(-1, Math.min(1, dz(input.look.x) + kb('right', 'left') + wob + mouseFly.x)), ry: Math.max(-1, Math.min(1, dz(input.look.y) + kb('down', 'up') + wob * .4 + mouseFly.y)), brake: input.l2, hold: mouseFly.hold};
  }
  // Free look while flying: Shift or the right mouse button held, the mouse turns your head; let go and it turns back.
  function flightLook(input, dt) {
    if (input.freeLook) {player.lookYaw = Math.max(-2.6, Math.min(2.6, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse));player.lookPitch = Math.max(-1.1, Math.min(1, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse));}
    else {const k = Math.max(0, 1 - dt * 5);player.lookYaw = (player.lookYaw || 0) * k;player.lookPitch = (player.lookPitch || 0) * k;}
    camera.rotateY(player.lookYaw);camera.rotateX(player.lookPitch);
  }
  function updateAircraft(dt, input, dl) {
    const v = player.vehicle;
    if (input.pressed.has('square') && v.grounded && v.speed < 3) {exitVehicle();return;}
    // The Caravan: △ hands it to the game's pilot (you go to the back); ✕ in the air hands it over and takes you to the jump door
    // (any height since issue #165; open the door with □ and jump with ✕).
    if (v === caravan && input.pressed.has('triangle')) {handOver(false);return;}
    if (v === caravan && input.pressed.has('cross') && !v.grounded) {handOver(true);return;}
    if (viewPressed(input)) toggleThird();// the chase camera (issue #129: the same remembered choice as the other vehicles)
    v.update(dt, flightSticks(input, dl, dt));
    const pose = v.cameraPose(player.third, player.chaseCam);if (player.third) player.chaseCam = pose.position.clone();
    camera.position.copy(pose.position);camera.quaternion.copy(pose.quaternion);
    if (!player.third) flightLook(input, dt);else fpHands(v, false);
    if (camera.fov !== 72) {camera.fov = 72;camera.updateProjectionMatrix();}
    player.x = v.x;player.z = v.z;player.feet = v.y;player.yaw = v.yaw;
    const sp = $('speedo');sp.hidden = false;sp.classList.add('air');sp.textContent = v.broken ? 'CRASHED' : v.hud();
  }
  // ---------- FPV drone ----------
  function floorBelow(p, y) {
    let best = null;
    for (const f of walkWorld.floors) {const b = f.bounds;if (p.x < b.minX || p.x > b.maxX || p.z < b.minZ || p.z > b.maxZ || !inside(p, f.points)) continue;const h = f.surface(p);if (h <= y + .05 && (!best || h > best.y)) best = {y: h, ceiling: f.ceilingHeight ?? Infinity};}
    return best;
  }
  function startDrone() {
    if (!lic.has('A1A3')) {notice('Flying the FPV drone needs the drone certificate A1/A3: Luftfartstilsynet’s free online test, on your phone (D-pad → / P · Licences).', 6);return;}
    const f = {x: -Math.sin(player.yaw), z: -Math.cos(player.yaw)}, p = {x: player.x + f.x * 1.1, z: player.z + f.z * 1.1}, fl = floorBelow(p, player.feet + .4);
    if (!fl || Math.abs(fl.y - player.feet) > .6 || collision.hitsSolid(walkWorld, p, fl.y, fl.y + .35)) {notice('No room to launch the drone here – face an open space.');return;}
    watch.hide();if (photo.active) photo.toggle();drone.launch(p.x, fl.y, p.z, player.yaw);player.mode = 'drone';setClip(.03, 900);view.dataset.drone = '';
    chase.reset();orbit.yaw = orbit.pitch = 0;
    notice('FPV drone · left stick ↑↓ thrust, ←→ yaw · right stick tilt · L1 / Q angle ↔ acro · R3 / V FPV ↔ view from behind · ✕ reset after a crash · ○ / △ pack it away', 8);
  }
  function stopDrone() {drone.stop();player.mode = 'foot';setClip(.05, 450);$('osd').hidden = true;delete view.dataset.drone;}
  let osdT = 0;
  function updateDrone(dt, input, dl) {
    if (input.pressed.has('circle') || input.pressed.has('triangle')) {stopDrone();notice('Drone packed away.', 2);return;}
    if (input.pressed.has('l1')) {drone.setMode(drone.mode === 'angle' ? 'acro' : 'angle');notice(drone.mode === 'acro' ? 'ACRO: the right stick sets rotation rates – nothing self-levels. Flips and rolls!' : 'ANGLE: the drone levels itself and holds altitude with the stick centred – tilted it sinks unless you add thrust.', 4);}
    if (input.pressed.has('cross') && (drone.crashed || !drone.armed)) {if (drone.battery > 0) drone.reset();else notice('Battery empty – ○ to pack the drone away, then launch it again with a fresh pack.', 4);}
    drone.update(dt, flightSticks(input, dl, dt, drone.mode === 'acro' ? .3 : 1), {floor: floorBelow, solid: (p, a, b) => collision.hitsSolid(walkWorld, p, a, b), listener: {x: player.x, y: player.feet + 1.6, z: player.z}});
    if (viewPressed(input)) toggleThird();
    if (player.third) {
      // Behind the drone (issue #129): the mouse and sticks fly it, so hold Shift / the right mouse button to turn the camera.
      orbitInput(input, dt, false, !!input.freeLook);
      ownE.setFromQuaternion(drone.q, 'YXZ');chaseAt.x = drone.pos.x;chaseAt.y = drone.pos.y;chaseAt.z = drone.pos.z;chaseAt.yaw = ownE.y;chaseCamera(dt, DRONE_RIG, 'drone', drone.pos.y, 85);
    } else {
      const pose = drone.cameraPose();camera.position.copy(pose.position);camera.quaternion.copy(pose.quaternion);flightLook(input, dt);
      if (camera.fov !== 100) {camera.fov = 100;camera.updateProjectionMatrix();}
    }
    if ((osdT -= dt) > 0) return;osdT = .1;
    const fl = floorBelow(drone.pos, drone.pos.y + .1), o = drone.osd(fl ? fl.y : heightAt(drone.pos.x, drone.pos.z)), mm = Math.floor(o.time / 60), ss = String(Math.floor(o.time % 60)).padStart(2, '0');
    const el = $('osd');el.hidden = false;
    el.innerHTML = `<div class="tl">${o.mode}<br>${o.armed ? 'ARMED' : 'DISARMED'}</div><div class="tr">${o.volts} V · ${o.battery} %<span class="bar"><i style="width:${o.battery}%"></i></span><br>${mm}:${ss}</div>` +
      `<div class="bl">ALT ${o.alt.toFixed(1)} m<br>THR ${Math.round(o.thrust * 100)} %</div><div class="br">${Math.round(o.speed)} km/h<br>HOME ${Math.round(o.dist)} m</div><div class="mid">-+-</div>` +
      (o.crashed ? '<div class="warn">CRASHED<br><small>✕ reset · ○ pack away</small></div>' : o.battery <= 0 ? '<div class="warn">BATTERY EMPTY</div>' : o.battery < 20 ? '<div class="warn">LOW BATTERY</div>' : '');
  }
  // ---------- Skydiving (issue #22) ----------
  // The scheduled jump flight: an 8-minute cycle on the shared server clock (boarding at the strip, take-off, a climbing
  // spiral to 3000 m, a 60 s jump run with the green light, then it flies off). Everybody sees the same flight.
  const SKY = window.GameSkydive, jumpStart = {x: AIR.plane.x - Math.sin(AIR.plane.yaw) * 45, z: AIR.plane.z - Math.cos(AIR.plane.yaw) * 45};
  const jumpPlan = SKY.plan({start: jumpStart, yaw: AIR.plane.yaw, groundY: heightAt(jumpStart.x, jumpStart.z), gearH: 1.55, ground: heightAt});
  // The game's pilot lines the Caravan up 26 m from the strip's north end, behind the scheduled flight's boarding place (45 m).
  const CARAVAN_HOLD = {x: AIR.plane.x - Math.sin(AIR.plane.yaw) * 26, z: AIR.plane.z - Math.cos(AIR.plane.yaw) * 26, yaw: AIR.plane.yaw};
  const autoPlane = new AC.JumpPlane(jumpStart.x, jumpStart.z, AIR.plane.yaw);autoPlane.prop = 900;scene.add(autoPlane.group);
  const skyd = {ride: null, jumper: null, canopy: null, beeps: {}, chase: false, chaseCam: null};// skydiving state
  let jumpFlight = SKY.flight(0, jumpPlan);
  const skyClock = () => (mp && mp.net.online ? mp.net.serverNow() : Date.now()) / 1000;
  function updateJumpFlight(dt) {
    const f = jumpFlight = SKY.flight(skyClock(), jumpPlan);
    autoPlane.pos.set(f.x, f.y, f.z);autoPlane.q.setFromEuler(new T.Euler(f.pitch, f.yaw, f.roll, 'YXZ'));autoPlane.vel.set(-Math.sin(f.yaw) * f.speed, 0, -Math.cos(f.yaw) * f.speed);
    autoPlane.prop = f.phase === 'board' ? 900 : 2600;autoPlane.spin(dt);autoPlane.place();autoPlane.group.visible = f.visible;
  }
  // Your place in the plane: your player number in a lobby (12 places, 12 players), else the first place.
  const mySeat = () => (mp && mp.net.online ? mp.net.slot : 0) % 12;
  function boardPrompt() {
    if (player.mode !== 'foot') return null;
    const f = jumpFlight;
    if (f.phase === 'board' && Math.hypot(player.x - f.x, player.z - f.z) < 9) {const m = Math.floor(f.leavesIn / 60), ss = String(Math.floor(f.leavesIn % 60)).padStart(2, '0');return {text: `□ Board the jump flight (leaves in ${m}:${ss}, up to 3000 m) · place ${mySeat() + 1}`, act: () => boardAuto()};}
    const d = caravan.doorWorld(), drv = mp.occupant(caravanIndex(), 'd');
    if (Math.hypot(player.x - d.x, player.z - d.z) < 3.2 && caravan.grounded && caravan.speed < 3) return {text: `□ Board the Caravan as a jumper (place ${mySeat() + 1})${gamePilotFlies() || drv ? ' · ' + driverName(caravanIndex()) + ' flies' : " · no pilot: fly it yourself, or board and press △ for the game's pilot"}`, act: () => boardCaravan()};
    return null;
  }
  function enterSeat(craft, auto) {
    watch.hide();if (photo.active) photo.toggle();player.mode = 'jumpseat';player.vehicle = null;skyd.ride = {craft, auto, seat: mySeat(), atDoor: false, lowWarned: false};player.lookYaw = 0;player.lookPitch = 0;
    setClip(.12, 1600);audio.sfx('doorClose');
    notice((auto ? 'You are on the jump flight. It climbs to 3000 m (the green light on the jump run is the best moment).' : 'You are a jumper in the Caravan.') + ' Jump whenever the plane is in the air: ✕ / Space goes to the door, □ / E opens it, ✕ / Space jumps. □ gets off before take-off.', 7);
  }
  const boardAuto = () => enterSeat(autoPlane, true), boardCaravan = () => enterSeat(caravan, false);
  function leaveSeat(where) {const p = where || skyd.ride.craft.doorWorld();skyd.ride = null;player.mode = 'foot';place(p.x, p.z, player.yaw);setClip(.05, 450);audio.rush(0);}
  // ---- The jump door (issue #165): one door per jump plane, its last change a lobby obj ('skydoor0' the jump flight,
  // 'skydoor1' the Caravan: [t, open], SKY.doorEncode), so the Worker keeps it for players who join later ----
  // still = the plane stands on the ground (boarding: the door is open); a change made before the last still moment no longer
  // counts, so the door is closed for take-off and the climb until a rider opens it. Anyone aboard may open or close it; the
  // game's pilot never does.
  skyd.doors = [{rec: null, still: -Infinity, open: true, k: 1}, {rec: null, still: -Infinity, open: true, k: 1}];
  const doorOf = c => skyd.doors[c === caravan ? 1 : 0], planeStill = i => i ? caravan.grounded && caravan.speed < 3 : jumpFlight.phase === 'board';
  const rideInAir = R => R.auto ? !['board', 'roll'].includes(jumpFlight.phase) : !R.craft.grounded;
  const rideStopped = R => R.auto ? jumpFlight.phase === 'board' : R.craft.grounded && R.craft.speed < 3;
  // Another player opened or closed a door (or the lobby's saved state on joining): riders in that plane hear it.
  function applySkyDoor(id, v) {
    const i = id === 'skydoor1' ? 1 : 0, D = skyd.doors[i], rec = SKY.doorDecode(v);if (!rec || (D.rec && rec.t <= D.rec.t)) return;
    const was = D.open;D.rec = rec;D.open = SKY.doorOpenNow(planeStill(i), rec, D.still);
    if (D.open !== was && player.mode === 'jumpseat' && skyd.ride && doorOf(skyd.ride.craft) === D) audio.sfx(D.open ? 'doorOpen' : 'doorClose');
  }
  function updateDoors(dt) {
    const now = skyClock();
    for (let i = 0; i < 2; i++) {
      const D = skyd.doors[i], c = i ? caravan : autoPlane, still = planeStill(i);
      if (still) D.still = now;
      D.open = SKY.doorOpenNow(still, D.rec, D.still);
      D.k = Math.max(0, Math.min(1, D.k + Math.sign((D.open ? 1 : 0) - D.k) * Math.min(Math.abs((D.open ? 1 : 0) - D.k), dt / 1.4)));
      if (c.group.visible) c.setDoor(D.k);
    }
    // The wind at the open door (louder close to it and the faster the plane flies).
    const R = skyd.ride;let wind = 0;
    if (player.mode === 'jumpseat' && R) {const D = doorOf(R.craft);wind = D.k * (R.atDoor ? 1 : .55) * Math.min(1, R.craft.speed / 45);}
    audio.rush(wind);
  }
  // (Not toggleDoor: that is the buildings' doors, further up. Two functions of one name: the later one wins, and no door opened.)
  function toggleJumpDoor(R) {
    const D = doorOf(R.craft), open = !D.open;D.rec = {t: skyClock(), open};D.open = open;mp.sendObj(R.craft === caravan ? 'skydoor1' : 'skydoor0', SKY.doorEncode(D.rec));
    audio.sfx(open ? 'doorOpen' : 'doorClose');notice(open ? 'Door open · ✕ / Space: jump · □ / E close it · ○ / C back to your seat' : 'Door closed · □ / E open it again · ○ / C back to your seat', 3);
  }
  function jumpseatPrompt() {
    const R = skyd.ride;if (!R) return null;
    if (rideStopped(R)) return {text: '□ Get off the plane' + (!R.auto && !gamePilotFlies() && !mp.occupant(caravanIndex(), 'd') ? " · △ / F: the game's pilot flies you up" : ''), act: () => leaveSeat()};
    if (!R.atDoor) return {text: '✕ / Space or □ / E: go to the door', act: () => goToDoor(R)};
    const open = doorOf(R.craft).open;
    return {text: open ? (rideInAir(R) ? '✕ / Space: jump · □ / E close the door · ○ / C back to your seat' : 'Wait for take-off to jump · □ / E close the door · ○ / C back to your seat') : '□ / E open the door · ○ / C back to your seat', act: () => toggleDoor(R)};
  }
  function goToDoor(R) {R.atDoor = true;player.lookYaw = 0;player.lookPitch = -.35;audio.footstep('metal', false, .6);}
  function updateJumpseat(dt, input, dl) {
    const R = skyd.ride, c = R.craft, f = jumpFlight, D = doorOf(c);
    // The scheduled flight: anybody still on board when it has flown off is brought back to the airstrip.
    if (R.auto && f.phase === 'away' && !f.visible) {leaveSeat(jumpStart);notice('The jump plane landed back at the airfield.', 4);return;}
    if (!R.auto && c.broken) {leaveSeat(c.exitPoint());return;}
    const agl = c.pos.y - heightAt(c.pos.x, c.pos.z), inAir = rideInAir(R), st = {atDoor: R.atDoor, doorOpen: D.open, inAir, stopped: rideStopped(R)};
    for (const btn of ['cross', 'square', 'circle']) {
      if (!input.pressed.has(btn)) continue;const act = SKY.riderAction(btn, st);if (!act) continue;
      if (act === 'jump') {jump();return;}
      if (act === 'getOff') {leaveSeat();return;}
      if (act === 'toDoor') goToDoor(R);
      else if (act === 'toSeat') {R.atDoor = false;player.lookYaw = 0;player.lookPitch = 0;}
      else if (act === 'toggle') toggleJumpDoor(R);
      else if (act === 'openFirst') notice('Open the door first: □ / E', 2);
      else if (act === 'wait') notice('Wait until the plane is in the air.', 2);
      break;
    }
    if (R.atDoor && inAir && SKY.tooLow(agl) && !R.lowWarned) {R.lowWarned = true;notice(`Too low (${Math.round(agl)} m): the parachute may not open in time. You can still jump.`, 4);}
    // The green light (the scheduled flight's jump run, or the game's pilot's): a hint with a beep; you may jump before and after it.
    {const ps = R.auto ? null : pilotStatus(), green = R.auto ? f.green : !!(ps && ps.green);if (green && !R.green) {audio.sfx('locked');notice('Green light: a good place to jump.' + (R.atDoor ? '' : ' ✕ go to the door'), 3);}R.green = green;}
    if (input.pressed.has('triangle') && !R.auto) callGamePilot();
    player.lookYaw = Math.max(-2.6, Math.min(2.6, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - input.look.x * 2.2 * sensitivity.pad * dt));
    player.lookPitch = Math.max(-1.3, Math.min(1, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - input.look.y * 1.6 * sensitivity.pad * dt));
    const hip = seatCamera();
    if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
    player.x = hip.x;player.z = hip.z;player.feet = hip.y;player.yaw = new T.Euler().setFromQuaternion(c.q, 'YXZ').y + (R.atDoor ? Math.PI / 2 : Math.PI);// you face the tail (at the door: out of it)
    const sp = $('speedo');sp.hidden = false;sp.classList.add('air');
    const m = Math.floor(Math.max(0, R.auto && f.phase === 'board' ? f.leavesIn : 0) / 60), ss = String(Math.floor(Math.max(0, R.auto ? f.leavesIn || 0 : 0) % 60)).padStart(2, '0');
    const where = R.atDoor ? (D.open ? (inAir ? '✕ / Space: JUMP' : 'door open') : '□ open the door') : 'you can jump any time in the air (✕ go to the door)';
    sp.textContent = (R.auto ? (f.phase === 'board' ? `JUMP FLIGHT · boarding · leaves in ${m}:${ss}` : f.green ? `GREEN LIGHT · ${Math.round(agl)} m · ${where}` : f.phase === 'run' ? `Jump run · ${Math.round(agl)} m · the green light comes soon · ${where}` : `Climbing · ${Math.round(agl)} m${f.phase === 'climb' ? ' (sped up)' : ''} · ${where}`)
      : pilotHud(agl, c)) + (R.atDoor && inAir && SKY.tooLow(agl) ? ' · TOO LOW for a safe jump' : '');
    setClip(agl > 800 ? .4 : .12, Math.min(9000, Math.max(1600, agl * 2.5 + 1200)));
  }
  // You sit facing the tail (or kneel at the door, looking out of it); looking round turns your head. Placed again at the end
  // of the frame, after a plane flown on another computer has moved (else the camera trails it by a frame and can end up
  // behind the cabin wall).
  function seatCamera() {
    const R = skyd.ride, c = R.craft, hip = c.seatWorld(R.seat);
    if (R.atDoor) {camera.position.copy(c.doorEyeWorld());camera.quaternion.copy(c.q).multiply(new T.Quaternion().setFromEuler(new T.Euler(player.lookPitch, Math.PI / 2 + player.lookYaw, 0, 'YXZ')));return hip;}
    camera.position.copy(hip).add(new T.Vector3(0, .78, 0).applyQuaternion(c.q));
    camera.quaternion.copy(c.q).multiply(new T.Quaternion().setFromEuler(new T.Euler(player.lookPitch, Math.PI + player.lookYaw, 0, 'YXZ')));
    return hip;
  }
  // Out of the door: the jumper starts with the plane's speed and falls; the plane keeps flying. Any height (issue #165):
  // below 300 m the canopy may not open in time (the landing code then gives a hard landing or a crash, and you get up).
  function jump() {
    const R = skyd.ride, c = R.craft, d = c.doorWorld(), v = c.vel, agl = c.pos.y - heightAt(c.pos.x, c.pos.z);
    skyd.jumper = new SKY.Jumper({x: d.x, y: d.y, z: d.z, vx: v.x, vy: v.y, vz: v.z, yaw: new T.Euler().setFromQuaternion(c.q, 'YXZ').y + Math.PI / 2});// out of the left door, facing away from the plane
    skyd.ride = null;skyd.beeps = {};player.mode = 'skydive';skyd.chase = false;skyd.chaseCam = null;audio.sfx('throw');audio.rush(0);
    if (!skyd.canopy) {const av = window.GameAvatars.create({T, lib});skyd.canopy = SKY.canopy(T, av.SLOT_COLORS[mySeat() % 12]);skyd.canopy.visible = false;scene.add(skyd.canopy);
      skyd.body = av.avatar(mySeat(), '');skyd.body.group.visible = false;scene.add(skyd.body.group);}// your own body, seen in the outside view
    if (skyd.body && wardrobe) skyd.body.look(wardrobe.look);// in your look (issue #197)
    if (skyd.body && face && skyd.body.face) skyd.body.face(face.ownTexture());// and your face picture (issue #246)
    if (SKY.tooLow(agl)) {notice(`Too low (${Math.round(agl)} m): the parachute may not open in time – pull now: ✕ / Space!`, 4);return;}
    notice('Freefall! W / stick ↑ lean forward and track, S / ↓ lean back, A/D turn · tricks: □ / E front loop, ○ / C back loop, △ / F barrel roll · ✕ / Space pulls at about 1000 m · R3 / V outside view', 8);
  }
  function updateSkydive(dt, input, dl) {
    const J = skyd.jumper;
    if (input.pressed.has('r3') || input.pressed.has('view')) {skyd.chase = !skyd.chase;skyd.chaseCam = null;}
    // Under the canopy L1 / Q and R1 / E pull one front riser (a diving turn); in freefall □ ○ △ (E C F) are tricks.
    const inp = {fwd: Math.max(-1, Math.min(1, -input.move.y)), turn: Math.max(-1, Math.min(1, input.move.x)), pull: input.pressed.has('cross'),
      riser: (input.held.r1 || input.held.square ? 1 : 0) - (input.held.l1 ? 1 : 0)};
    if (J.state === 'freefall') {
      const kind = input.pressed.has('square') ? 'front' : input.pressed.has('circle') ? 'back' : input.pressed.has('triangle') ? 'roll' : null;
      if (kind && J.startTrick(kind, inp.turn < -.2 ? -1 : 1)) audio.sfx('throw', {gain: .4});
    }
    const ev = J.update(dt, inp, {ground: (x, z) => groundAt(x, z), wind: weatherWind, blocked: (x, y, z) => collision.hitsSolid(walkWorld, {x, z}, y + .2, y + 1.6)});
    const agl = J.agl;
    if (ev === 'pull') audio.sfx('throw');
    if (ev === 'reserve') notice('Your reserve opened automatically (300 m)!', 4);
    if (ev === 'open') {audio.sfx('thud', {gain: .7});notice('Canopy open · A/D steer · W / stick ↑ both front risers: dive · L1 / Q, R1 / E one front riser: diving turn · S flare just before you land (a dive first makes the flare stronger)', 7);}
    if (ev === 'trick') notice(`${SKY.TRICKS[J.lastTrick].name}!${J.tricks > 1 ? ` (${J.tricks} tricks this jump)` : ''}`, 1.8);
    for (const [h, txt] of [[1500, '1500 m'], [1000, 'PULL!']]) if (J.state === 'freefall' && agl < h && !skyd.beeps[h]) {skyd.beeps[h] = true;audio.sfx('locked');notice(txt, 1.5);}
    skyd.canopy.visible = J.state === 'opening' || J.state === 'canopy';
    // The body leans and turns over with the pose (freefall: tracking, back-sliding and the tricks); the canopy pitches
    // nose down on the front risers and banks in a turn, and you hang under it.
    const pose = J.pose;
    {const b = skyd.body.group;b.visible = skyd.chase;b.position.set(J.pos.x, J.pos.y, J.pos.z);b.rotation.set(0, J.yaw, 0);
      if (J.state === 'freefall') {b.translateY(.3);b.rotateZ(-pose.roll);b.rotateX(-pose.pitch);b.rotateX(-Math.PI / 2);b.translateY(-.9);} else b.rotateZ(-pose.roll * .5);
      skyd.body.pose({stance: 'stand', speed: 0, dt});}
    if (skyd.canopy.visible) {const k = J.state === 'opening' ? Math.min(1, J.openT / 3) : 1, c = skyd.canopy;c.position.set(J.pos.x, J.pos.y + 1.2, J.pos.z);c.rotation.order = 'YXZ';c.rotation.set(-pose.pitch, J.yaw, -pose.roll);c.scale.set(.3 + .7 * k, .3 + .7 * k, .3 + .7 * k);}
    if (ev === 'land') {
      const off = Math.hypot(J.pos.x - SKY_TARGET.x, J.pos.z - SKY_TARGET.z), rec = badges.record('skydive', {landing: J.landing, dist: off});
      const msg = {soft: 'Nice soft landing!', hard: 'Hard landing – flare a little earlier next time (S just before the ground).', crash: 'Ouch! You hit the ground hard (no flare).'}[J.landing];
      const aim = off < 400 && J.landing !== 'crash' ? ` ${off.toFixed(1)} m from the target${rec.best ? ' – your closest yet' : ''}.` : '';
      audio.sfx(J.landing === 'soft' ? 'thud' : 'hit', {gain: J.landing === 'soft' ? .3 : .7});notice(msg + aim, 5);
      skyd.canopy.visible = false;skyd.body.group.visible = false;const p = {x: J.pos.x, z: J.pos.z};skyd.jumper = null;player.mode = 'foot';
      const spn = collision.findSafeSpawn(walkWorld, p, player.eye, {y: groundAt(p.x, p.z), maxDistance: 8});place(spn ? spn.x : p.x, spn ? spn.z : p.z, J.yaw, spn ? spn.y : undefined);setClip(.05, 450);return;
    }
    // Camera: your eyes (looking ahead and down in freefall, ahead under the canopy), or behind you (R3 / V).
    player.lookYaw = Math.max(-2.4, Math.min(2.4, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - input.look.x * 2 * sensitivity.pad * dt));
    player.lookPitch = Math.max(-1.4, Math.min(.8, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - input.look.y * 1.5 * sensitivity.pad * dt));
    const head = new T.Vector3(J.pos.x, J.pos.y + (J.state === 'freefall' ? .3 : 1.6), J.pos.z), base = (J.state === 'freefall' ? -.7 : -.15) - pose.pitch * (J.state === 'freefall' ? 1 : .7);
    if (skyd.chase) {
      const f = {x: -Math.sin(J.yaw), z: -Math.cos(J.yaw)}, want = new T.Vector3(J.pos.x - f.x * 9, J.pos.y + 4, J.pos.z - f.z * 9);
      const p = skyd.chaseCam ? skyd.chaseCam.lerp(want, .15) : want;skyd.chaseCam = p;camera.position.copy(p);camera.lookAt(J.pos.x, J.pos.y + 1, J.pos.z);
    } else {camera.position.copy(head);camera.rotation.order = 'YXZ';camera.rotation.set(base + player.lookPitch, J.yaw + player.lookYaw, -pose.roll * (J.state === 'freefall' ? 1 : .6));}
    if (camera.fov !== 75) {camera.fov = 75;camera.updateProjectionMatrix();}
    setClip(agl > 800 ? .4 : .12, Math.min(9000, Math.max(1600, agl * 2.5 + 1200)));
    player.x = J.pos.x;player.z = J.pos.z;player.feet = J.pos.y;player.yaw = J.yaw;
    const down = Math.max(0, -J.vel.y), sp = $('speedo');sp.hidden = false;sp.classList.add('air');
    const w = weatherWind || {x: 0, z: 0}, f = {x: -Math.sin(J.yaw), z: -Math.cos(J.yaw)}, along = (J.vel.x - w.x) * f.x + (J.vel.z - w.z) * f.z;// your speed forward through the air
    const ffWhat = J.trick ? SKY.TRICKS[J.trick.kind].name.toUpperCase() : along > 6 ? `TRACKING ${Math.round(along)} m/s forward` : along < -2 ? `BACK-SLIDE ${Math.round(-along)} m/s back` : 'FREEFALL';
    sp.textContent = J.state === 'freefall' ? `${ffWhat} · ${Math.round(agl)} m · ${Math.round(down)} m/s down · ${agl > 1100 ? 'W/S lean · □ ○ △ tricks · pull (✕) at about 1000 m' : '✕ / Space: PULL!'}`
      : J.state === 'opening' ? `Opening… · ${Math.round(agl)} m` : `${J.dive > .3 ? 'FRONT RISERS – DIVING' : 'CANOPY'} · ${Math.round(agl)} m · ${down.toFixed(1)} m/s down · ${Math.hypot(J.vel.x, J.vel.z).toFixed(0)} m/s across · A/D steer · W dive · S flare`;
  }
  // Other players skydiving: belly-down in freefall, upright under their canopy.
  const remoteCanopies = new Map();
  function skyPose(r, st, g) {
    let c = remoteCanopies.get(r.id);
    const [pp, pr] = Array.isArray(st.sk) ? st.sk.map(Number) : [0, 0];
    if (st.sky === 'f') {g.translateY(.3);g.rotateZ(-pr || 0);g.rotateX(-pp || 0);g.rotateX(-Math.PI / 2);g.translateY(-.9);}
    if (st.sky === 'c') {if (!c) {c = SKY.canopy(T, window.GameAvatars.create({T, lib}).SLOT_COLORS[(r.slot || 0) % 12]);remoteCanopies.set(r.id, c);scene.add(c);}c.visible = true;c.position.set(r.pos.x, r.pos.y + 1.2, r.pos.z);c.rotation.order = 'YXZ';c.rotation.set(-pp || 0, r.yaw, -pr || 0);}
    else if (c) c.visible = false;
  }
  // ---------- The game's pilot in the Caravan (1 Nov 2026, the user's wish) ----------
  // Called from a jump seat (△), or handed the controls by the player flying it (△; ✕ in the air hands over and takes you to
  // the jump door). The computer that calls it holds the Caravan's driver seat for the pilot and sends the plane's position, as a
  // player flying it would; everybody sees a pilot in the left seat. If the plane has no pilot in the air, a jumper's
  // computer takes over. With nobody aboard it is called off on the ground, or flies home after 30 s in the air.
  let gp = null, noPilotT = 0, pilotAv = null;
  const caravanIndex = () => vehicles.indexOf(caravan), meAboard = () => player.mode === 'jumpseat' && !!skyd.ride && skyd.ride.craft === caravan;
  function remotesAboard() {let n = 0;for (const r of mp.remotes.values()) {const st = r.st;if (st && st.v === caravanIndex() && /^[pj]/.test(st.s || '')) n++;}return n;}
  function remotePilot() {const d = mp.occupant(caravanIndex(), 'd');if (!d || d === mp.net.you) return null;const r = mp.remotes.get(d);return r && r.st && r.st.gp ? r : null;}
  const gamePilotFlies = () => !!gp || !!remotePilot();
  const driverName = i => i === caravanIndex() && gamePilotFlies() ? "the game's pilot" : mp.nameOf(mp.occupant(i, 'd'));
  function startGamePilot() {
    const c = caravan, now = skyClock();c.active = false;c.broken = false;
    if (!c.grounded) {
      const e = new T.Euler().setFromQuaternion(c.q, 'YXZ');
      gp = {G: SKY.pilotOrbit({t0: now, pos: {x: c.pos.x, y: c.pos.y, z: c.pos.z}, yaw: e.y, pitch: e.x, roll: e.z, speed: c.speed, vy: c.vel.y, toward: {x: 0, z: 0}, ground: heightAt})};
    } else {
      // It taxis from where it stands if the hold point is a short way ahead; anywhere else it is first brought back to its place.
      const H = CARAVAN_HOLD, f = c.forward(), dist = Math.hypot(H.x - c.pos.x, H.z - c.pos.z), ahead = (H.x - c.pos.x) * f.x + (H.z - c.pos.z) * f.z;
      const turn = Math.abs(Math.atan2(Math.sin(c.yaw - H.yaw), Math.cos(c.yaw - H.yaw))), atHold = dist < 3 && turn < .35;
      if (!atHold && !(dist < 60 && ahead > 5 && turn < 1.75)) {c.reset();notice('The pilot brought the Caravan back to its place at the airstrip.', 3);}
      gp = {G: SKY.pilotGround({t0: now, from: atHold ? H : {x: c.pos.x, z: c.pos.z, yaw: c.yaw}, hold: H, ground: heightAt, gearH: c.gearH})};
    }
    gp.empty = 0;gp.f = SKY.pilotFlight(now, gp.G);
  }
  // home: the pilot flies it back to its place (it reappears there); else it stops where it is.
  function stopGamePilot(home) {
    const c = caravan;gp = null;if (home) c.reset();else c.vel.set(0, 0, 0);c.throttle = 0;
    mp.release(caravanIndex(), 'd', c.netGet());
  }
  // Before this computer takes another seat: with jumpers aboard their computer takes over, else the pilot flies home.
  function leaveGamePilot() {if (!gp) return;if (remotesAboard()) gp = null;else stopGamePilot(!caravan.grounded);}
  function callGamePilot() {
    const i = caravanIndex(), d = mp.occupant(i, 'd');
    if (gamePilotFlies()) {notice("The game's pilot is already flying.", 2);return;}
    if (d && d !== mp.net.you) {notice(`${mp.nameOf(d)} is flying the Caravan.`, 3);return;}
    if (!caravan.grounded) return;// in the air the pilot takes over by itself
    mp.claim(i, 'd').then(r => {
      if (!meAboard() || gp) {if (r.ok && !gp) mp.release(i, 'd');return;}
      if (r.ok) {startGamePilot();notice("The game's pilot takes off in 10 s (others can still board) and climbs to 3000 m. In the air: ✕ / Space to the door, □ / E opens it, ✕ / Space jumps – best at the green light.", 7);}
      else notice(r.timeout ? 'No answer from the lobby – try again.' : `${mp.nameOf(r.by)} just took the controls.`, 3);
    });
  }
  // The player flying the Caravan hands it to the game's pilot and goes back to the jump seats (△), or jumps at once (✕).
  function handOver(toDoor) {
    const c = caravan;c.exit();player.mode = 'jumpseat';player.vehicle = null;player.lookYaw = 0;player.lookPitch = 0;
    skyd.ride = {craft: c, auto: false, seat: mySeat(), atDoor: false, lowWarned: false};for (const [, w] of vehicleWorlds) collision.setDynamic(w, []);updateDynamic();
    startGamePilot();
    if (toDoor) {goToDoor(skyd.ride);notice(`The game's pilot takes the controls and circles. You are at the jump door: ${doorOf(c).open ? '✕ / Space jumps' : '□ / E opens it, then ✕ / Space jumps'}.`, 6);}
    else notice(c.grounded ? "The game's pilot takes the controls and takes off in 10 s. You are in the back: once in the air, ✕ / Space goes to the door, □ / E opens it, ✕ / Space jumps." : "The game's pilot takes the controls and circles. You are in the back: ✕ / Space goes to the door, □ / E opens it, ✕ / Space jumps.", 6);
  }
  function updateGamePilot(dt) {
    const c = caravan, i = caravanIndex();
    if (gp && mp.net.online && mp.occupant(i, 'd') !== mp.net.you) gp = null;// the lobby gave the seat away (we took another one, or reconnected)
    // A jumper in the air with no pilot (the player flying it, or the computer flying the game's pilot, left): take over.
    if (!gp && meAboard() && !c.grounded && mp.net.online && !mp.occupant(i, 'd')) {
      if ((noPilotT += dt) > 1.5) {noPilotT = -3;mp.claim(i, 'd').then(r => {if (r.ok && meAboard() && !gp) {startGamePilot();notice("The plane had no pilot – the game's pilot took over.", 4);}});}
    } else if (noPilotT > 0) noPilotT = 0;
    if (!gp) return;
    const f = gp.f = SKY.pilotFlight(skyClock(), gp.G);
    if (f.phase === 'done') {stopGamePilot(true);if (meAboard()) notice('The pilot landed back at the airstrip.', 4);return;}
    c.pos.set(f.x, f.y, f.z);c.q.setFromEuler(new T.Euler(f.pitch, f.yaw, f.roll, 'YXZ'));c.vel.set(0, 0, -1).applyQuaternion(c.q).multiplyScalar(f.speed);
    const onGround = ['wait', 'taxi', 'hold', 'roll'].includes(f.phase);c.grounded = onGround;
    c.throttle = f.phase === 'roll' || f.phase === 'climb' || f.phase === 'orbit' ? 1 : f.phase === 'run' ? .6 : f.phase === 'away' ? .3 : .08;
    c.prop = f.phase === 'wait' || f.phase === 'hold' ? 900 : f.phase === 'taxi' ? 1200 : 2600;c.spin(dt);c.place();
    // Nobody aboard: on the ground it is called off once it stands still; in the air the pilot flies home after 30 s.
    if (meAboard() || remotesAboard()) gp.empty = 0;
    else if ((gp.empty += dt) > (onGround ? (f.speed < .5 ? 1 : Infinity) : 30)) stopGamePilot(!onGround);
  }
  // The pilot in the left seat, on every screen.
  function updatePilotAvatar(dt) {
    const show = gamePilotFlies() && caravan.group.visible;
    if (show && !pilotAv) {pilotAv = window.GameAvatars.create({T, lib}).avatar(0, 'Pilot', 0xe9ecef);scene.add(pilotAv.group);}
    if (!pilotAv) return;pilotAv.group.visible = show;if (!show) return;
    caravan.group.updateWorldMatrix(true, false);pilotAv.group.position.copy(caravan.group.localToWorld(caravan.hipAnchor('d').pos.clone()));pilotAv.group.quaternion.copy(caravan.group.quaternion);
    pilotAv.pose({stance: 'sit', dt});pilotAv.update(dt, camera, false);
  }
  // What the game's pilot is doing (here, or as told by the computer that flies it).
  function pilotStatus() {
    if (gp && gp.f) return {ph: gp.f.phase, left: gp.f.left || 0, green: !!gp.f.green};
    const r = remotePilot();return r ? {ph: r.st.gp, left: r.st.gl || 0, green: !!r.st.gg} : null;
  }
  function pilotHud(agl, c) {
    const ps = pilotStatus(), m = Math.round(agl), mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, R = skyd.ride, D = doorOf(c);
    const jumpHint = c.grounded ? 'jump once in the air' : !R || !R.atDoor ? '✕ go to the door' : D.open ? '✕ / Space: JUMP' : '□ open the door';
    if (!ps) return c.grounded && !mp.occupant(caravanIndex(), 'd') ? "Jumper in the Caravan · no pilot · △ / F: the game's pilot flies you up · □ get off" : `Jumper in the Caravan · ${m} m · ${jumpHint}`;
    if (ps.ph === 'wait') return `The game's pilot · taxis in ${mmss(ps.left)} (others can board) · □ get off`;
    if (ps.ph === 'taxi') return "The game's pilot · taxiing onto the strip";
    if (ps.ph === 'hold') return `The game's pilot · holding: the jump flight ahead is on the strip · ${mmss(ps.left)} · □ get off`;
    if (ps.ph === 'roll') return "The game's pilot · take-off";
    if (ps.green) return `GREEN LIGHT · ${m} m · ${jumpHint}`;
    return `The game's pilot · ${ps.ph === 'run' ? 'jump run, door open' : ps.ph === 'orbit' ? 'circling' : ps.ph === 'away' ? 'flying home' : 'climbing (sped up)'} · ${m} m · ${jumpHint}`;
  }
  let gear = null, gearLast = 0;const GEAR = ['camera', 'binoculars', 'drone'];// the gear menu's items, in #gearMenu's order (data-i)
  function showGear(sel) {const m = $('gearMenu');m.hidden = sel === null;if (sel !== null) m.querySelectorAll('.gm-item').forEach(e => e.classList.toggle('sel', +e.dataset.i === sel));}
  function updatePassenger(dt, input, dl) {
    const v = player.vehicle;
    if (input.pressed.has('square') && Math.abs(v.speed) < 3 && (!v.aircraft || v.grounded)) {exitPassenger();return;}
    if (viewPressed(input)) toggleThird();
    // Only the look input here: the camera (first and third person) is placed in passengerView / thirdPersonTick, after the
    // lobby has posed the vehicle this frame (issue #135: placed here, the eye was one frame behind the car and the car jerked).
    if (player.third) orbitInput(input, dt, true);
    else {player.lookYaw = Math.max(-2.6, Math.min(2.6, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - input.look.x * 2.2 * dt));player.lookPitch = Math.max(-1.2, Math.min(1, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - input.look.y * 1.6 * dt));}
    const kmh = Math.abs(v.speed) * 3.6, drv = mp.occupant(vehicles.indexOf(v), 'd');
    if (passengerEngine) {if (v.kind === 'helicopter') passengerEngine.set(v.rpm, .5);else if (v.kind === 'plane') passengerEngine.set(v.prop || 700, v.throttle || 0);else if (v.kind === 'motorcycle') passengerEngine.set(1300 + (kmh % 50) / 50 * 8500, drv ? .5 : 0, kmh / 3.6);else passengerEngine.set(800 + (kmh * 38) % 3600, drv ? .4 : 0, kmh / 3.6);}
    const sp = $('speedo');sp.hidden = false;sp.classList.toggle('air', !!v.aircraft);sp.textContent = `Passenger${drv ? ' · ' + driverName(vehicles.indexOf(v)) + (v.aircraft ? ' flying' : ' driving') : ''} · ${Math.round(kmh)} km/h${v.aircraft ? ` · alt ${Math.max(0, v.y - heightAt(v.x, v.z)).toFixed(0)} m` : ''}`;
  }
  // The passenger's first-person eye in the vehicle's pose of this frame (called from thirdPersonTick, after mp.update).
  const passQ = new T.Quaternion(), passE = new T.Euler(0, 0, 0, 'YXZ'), passLook = new T.Quaternion();
  function passengerView(v) {
    // The eye of your seat: the front passenger's, moved to where your own seat is.
    v.group.updateMatrixWorld(true);camera.position.copy(v.passengerEye);{const a = v.hips && v.hips[player.seat || 'p'], b = v.hips && v.hips.p;if (a && b && a !== b) camera.position.add(a.pos).sub(b.pos);}v.group.localToWorld(camera.position);
    passE.set(player.lookPitch - (v.kind === 'motorcycle' ? .1 : .05), player.lookYaw, 0, 'YXZ');camera.quaternion.copy(v.group.getWorldQuaternion(passQ)).multiply(passLook.setFromEuler(passE));
    const dl = drunkLevel();if (dl) camera.rotateZ(Math.sin(performance.now() / 1300) * .08 * dl);
    if (camera.fov !== 72) {camera.fov = 72;camera.updateProjectionMatrix();}
  }
  function updateSit(dt, input, dl) {
    const sp = player.sitSpot;
    if (sp.square && input.pressed.has('square')) sp.square();// on the sofa in flat 501: the TV
    else if (input.pressed.has('square') || input.pressed.has('cross')) {standUp();return;}
    if (!sp.stand && (input.r2 > .6 || input.mouse.left) && !player.r2Held) {player.r2Held = true;drinkBeer();}if (input.r2 < .3 && !input.mouse.left) player.r2Held = false;
    const curve = v => Math.sign(v) * v * v;
    player.lookYaw = Math.max(-2, Math.min(2, (player.lookYaw || 0) - input.mouse.dx * .0024 * sensitivity.mouse - curve(input.look.x) * 2.2 * sensitivity.pad * dt));player.lookPitch = Math.max(-1.2, Math.min(1.1, (player.lookPitch || 0) - input.mouse.dy * .0024 * sensitivity.mouse - curve(input.look.y) * 1.6 * sensitivity.pad * dt));
    const sway = dl ? Math.sin(performance.now() / 1300) * .07 * dl : 0;
    camera.position.set(sp.x, sp.y + .78, sp.z);camera.rotation.order = 'YXZ';camera.rotation.set(player.lookPitch, sp.yaw + player.lookYaw, sway);
    if (camera.fov !== 70) {camera.fov = 70;camera.updateProjectionMatrix();}
    player.x = sp.x;player.z = sp.z;player.feet = sp.y - .47;player.yaw = sp.yaw + player.lookYaw;
  }
  // What other players see of us (sent ~10 times a second when someone else is in the lobby).
  function localState() {
    const r = v => Math.round(v * 100) / 100, q = v => Math.round(v * 1000) / 1000;
    const s = {p: [r(player.x), r(player.feet + (player.jumpY || 0)), r(player.z)], y: r(player.yaw), st: player.stance, b: beerT > 0 ? 1 : 0};
    if (wardrobe) {s.lk = wardrobe.look;const ws = wardrobe.netState();if (ws) Object.assign(s, ws);}// your look; in the barber's chair (issue #197)
    if (face) {const fc = face.stateTag();if (fc) s.fc = fc;}// your face picture: "key.version", others fetch it once (issue #246)
    if (player.air && player.mode === 'foot') s.j = 1;// in the air: others see the jump pose (issue #144)
    if (player.mode === 'transit' && transit && transit.ride) {Object.assign(s, transit.localState());s.st = transit.ride.standing ? 'stand' : 'sit';}// standing: walking through the vehicle (issue #142)
    if ((player.mode === 'vehicle' || player.mode === 'passenger') && player.vehicle) {s.v = vehicles.indexOf(player.vehicle);s.s = player.mode === 'vehicle' ? 'd' : player.seat || 'p';}
    if (player.mode === 'sit' && player.sitSpot) {const sp = player.sitSpot;s.sit = sp.id + 1;s.p = [r(sp.x), r(sp.y), r(sp.z)];s.y = r(sp.yaw);}
    if (player.mode === 'drone') {s.st = 'drone';s.dr = [...drone.pos.toArray().map(r), ...drone.q.toArray().map(q)];}
    if (player.mode === 'climb' && gym.climber.state !== 'off') {const c = gym.climber, ps = c.pose();s.p = [r(ps.feet.x), r(ps.feet.y), r(ps.feet.z)];s.y = r(ps.yaw);s.st = ps.hang ? 'hang' : 'climb';s.cr = c.route.id;}
    // Kayaking (issue #45): sitting in a kayak on Akerselva; running (the librarian in Deichman shushes runners, issue #47).
    if (player.mode === 'kayak' && kayak && kayak.pose) {const k = kayak.pose;s.st = 'sit';s.p = [r(k.x), r(k.y + .28), r(k.z)];s.y = r(k.yaw);s.ky = [r(k.x), r(k.y), r(k.z), r(k.yaw)];}
    if (player.mode === 'board' && penny && penny.riding) {s.st = 'board';s.pn = penny.netState();}
    if (skijump) Object.assign(s, skijump.netState());if (ski) Object.assign(s, ski.netState());if (winter) Object.assign(s, winter.netState());if (harbour) Object.assign(s, harbour.netState());if (ice) Object.assign(s, ice.netState());if (water) Object.assign(s, water.netState());// skating (issue #227): st.ice the skater, st.hk the shared hockey puck// ski jumping (issue #193): st.ski the skier, st.sjb your longest jump today; slalom (issue #194): st.ski kind 2, st.slb / st.gsb your best times today// the pennyboard (issue #195): [lean, push, tumbling]
    if (skijump) Object.assign(s, skijump.netState());if (ski) Object.assign(s, ski.netState());if (winter) Object.assign(s, winter.netState());if (ice) Object.assign(s, ice.netState());if (water) Object.assign(s, water.netState());if (museums) {const ms = museums.netState();if (ms) Object.assign(s, ms);}// skating (issue #227): st.ice the skater, st.hk the shared hockey puck// ski jumping (issue #193): st.ski the skier, st.sjb your longest jump today; slalom (issue #194): st.ski kind 2, st.slb / st.gsb your best times today// the pennyboard (issue #195): [lean, push, tumbling]
    if (player.running) s.rn = 1;
    if (fornebu) {const x = fornebu.localState();if (x) Object.assign(s, x);}// Fornebu: bests (fz), your drag lane (fd), last result (fr), issue #250
    {let sl = null;for (const m of street) {const x = m.localState();if (x) sl = Object.assign(sl || {}, x);}if (sl) s.sl = sl;}// street life (issue #258): st.sl = {g, gc, b, f, h, d}
    if (races) {const x = races.localState();if (x) Object.assign(s, x);}if (meet) {const x = meet.localState();if (x) Object.assign(s, x);}// your best race times (rb) and your tuned car (tn), issue #249
    if (furnish) {const fu = furnish.localState();if (fu) Object.assign(s, fu);}// your furniture while you are at your flat (st.fu, issue #259)
    if (pets) {const pt = pets.netState();if (pt) s.pet = pt;}if (fitGym) {const gs = fitGym.netState();if (gs) Object.assign(s, gs);}// your dog (st.pet), on a gym machine (st.gm) (issue #260)
    if (magic.orb) s.mg = 1;// the light orb (issue #65): others see it by your shoulder
    // Minigolf (issue #114): which course and hole, and where your ball is, so others see it on the lane.
    if (player.mode === 'minigame' && player.minigame && player.minigame.net) {const g = player.minigame.net();if (g) s.golf = g;}
    {const dg = mini.dgNet();if (dg) s.dg = dg;}// disc golf (issue #148): your round, hole, lie, card and latest throw
    // Skydiving: a jump seat in the flown Caravan (a vehicle seat 'j0'..'j11'), in the scheduled flight (ja), or in the air.
    if (player.mode === 'jumpseat' && skyd.ride) {if (skyd.ride.auto) s.ja = skyd.ride.seat;else {s.v = vehicles.indexOf(caravan);s.s = 'j' + skyd.ride.seat;}}
    if (player.mode === 'skydive' && skyd.jumper) {const J = skyd.jumper;s.p = [r(J.pos.x), r(J.pos.y), r(J.pos.z)];s.y = r(J.yaw);s.sky = J.state === 'freefall' ? 'f' : 'c';if (J.pose.pitch || J.pose.roll) s.sk = [r(J.pose.pitch), r(J.pose.roll)];}
    // This computer flies the game's pilot in the Caravan: what it is doing, for the jumpers' screens.
    if (gp && gp.f) {s.gp = gp.f.phase;if (gp.f.left) s.gl = Math.round(gp.f.left);if (gp.f.green) s.gg = 1;}
    const pb = paintball && paintball.rules.localState();if (pb) s.pb = pb;
    const ph = prophunt && prophunt.rules.localState();if (ph) s.ph = ph;const ar = arsenal && arsenal.localState();if (ar) s.ar = ar;const op = arsenal && arsenal.opState();if (op) s.op = op;// prop hunt (issue #124)
    // A city bike you have locked outside a dock (issue #57); your job, the taxi light and passenger (issue #56).
    if (rentals) {const lb = rentals.locked();if (lb >= 0) s.cb = lb;}
    {const js = jobs.localState();if (js) Object.assign(s, js);}
    {const os = oddJobs && oddJobs.localState();if (os) Object.assign(s, os);}// your odd job's tool and sack (issue #225)
    {const ds = drive && drive.localState();if (ds) Object.assign(s, ds);}// the bell or horn of your bus or tram (issue #248)
    {const lg = lobbyGames && lobbyGames.localState();if (lg) Object.assign(s, lg);}// st.lg: your lobby game (issue #257)
    return s;
  }
  // ---------- Chat ----------
  const chatLog = $('chatLog'), chatInput = $('chatInput'), QUICK = ['Hei! 👋', 'Skål! 🍺', 'Kom til bålet 🔥', 'Følg meg!', 'Hopp på!', 'Vent litt', 'Haha 😂', 'Ha det!', '⌨ Type a message…'];
  let quick = null;
  function chatLine(m, mine, old) {
    if (phone) phone.chat(m, mine, old);
    const row = document.createElement('div');row.className = 'line' + (m.sys ? ' sys' : '');
    const who = document.createElement('b');who.textContent = (m.name || 'Player') + (m.sys ? ' ' : ': ');who.style.color = window.GameAvatars.slotCss(m.slot || 0);
    const txt = document.createElement('span');txt.textContent = m.text;row.append(who, txt);chatLog.append(row);while (chatLog.children.length > 30) chatLog.firstChild.remove();
    row.dataset.t = old ? 0 : performance.now();chatLog.classList.add('recent');clearTimeout(chatLine.t);chatLine.t = setTimeout(() => chatLog.classList.remove('recent'), 12000);
    if (!mine && !old && !m.sys) audio.sfx('beep', {gain: .4});
  }
  function openChat() {chatInput.hidden = false;chatLog.classList.add('open');chatInput.value = '';setTimeout(() => chatInput.focus(), 0);if (document.pointerLockElement) document.exitPointerLock();}
  function closeChat() {chatInput.hidden = true;chatLog.classList.remove('open');chatInput.blur();if (started && !paused) lockPointer();}
  chatInput.addEventListener('keydown', e => {e.stopPropagation();if (e.code === 'Enter') {const t = chatInput.value.trim();if (t) {if (!mp.sendChat(t) && !mp.net.online) notice('You are offline – only you can see that.', 3);}closeChat();} else if (e.code === 'Escape') closeChat();});
  function renderQuick() {
    const el = $('quickChat');el.hidden = !quick;if (!quick) return;
    el.innerHTML = '<b>Quick chat</b>' + QUICK.map((q, i) => `<div class="${i === quick.sel ? 'sel' : ''}">${q}</div>`).join('') + '<small>↑↓ choose · ✕ send · ○ close</small>';
  }
  function quickInput(input) {
    const y = input.move.y;let moved = false;
    if (input.pressed.has('up') || (y < -.5 && !quick.stick)) {quick.sel = (quick.sel + QUICK.length - 1) % QUICK.length;moved = true;}
    if (input.pressed.has('down') || (y > .5 && !quick.stick)) {quick.sel = (quick.sel + 1) % QUICK.length;moved = true;}
    quick.stick = Math.abs(y) > .5;
    if (input.pressed.has('cross')) {const i = quick.sel;quick = null;if (i === QUICK.length - 1) openChat();else if (!mp.sendChat(QUICK[i]) && !mp.net.online) notice('You are offline – nobody else can hear you.', 3);}
    else if (input.pressed.has('circle')) quick = null;
    renderQuick();
    // The menu owns the sticks and buttons while it is open.
    input.move.x = input.move.y = 0;['cross', 'circle', 'up', 'down', 'square', 'triangle'].forEach(b => input.pressed.delete(b));void moved;
  }
  // ---------- Lobby (pause menu) ----------
  let codePad = null, face = null;// face: face pictures (issue #246, game-face.js), made beside the feed
  function renderMp() {
    const n = mp.net, el = $('mpStatus');if (!el) return;
    el.textContent = n.online ? `Online · lobby ${n.code} · ${n.players.size}/${n.max} players` : n.status === 'connecting' ? `Connecting to lobby ${n.code || ''}…` : n.status === 'full' ? `That lobby is full (${n.max} players).` : 'Offline – single player (no connection to the lobby server).';
    $('mpOwnCode').textContent = n.ownCode;$('mpHome').hidden = !n.code || n.code === n.ownCode;
    $('mpWhere').textContent = n.code && n.code !== n.ownCode ? `You are in lobby ${n.code}.` : 'You are in your own lobby – friends join with your code.';
    $('mpLink').textContent = `${location.protocol === 'https:' ? location.origin : 'https://' + n.base.replace(/^wss?:\/\//, '')}/?lobby=${n.code || n.ownCode}`;
    // A player with a face picture (issue #246): hide it for yourself, or report it.
    const faceBtns = p => {const t = face && p.id !== n.you && window.GameFace.parseTag((mp.remotes.get(p.id)?.st || {}).fc);if (!t) return '';const on = face.settings.hidden.includes(t.key);
      return ` <button type="button" class="mp-face" data-fh="${t.key}">${on ? 'Show their face picture' : 'Hide their face picture'}</button><button type="button" class="mp-face" data-fr="${t.key}" data-name="${p.name.replace(/[<>&"]/g, '')}">Report the picture</button>`;};
    const ph = [...n.players.values()].sort((a, b) => a.slot - b.slot).map(p => `<li><i style="background:${window.GameAvatars.slotCss(p.slot)}"></i>${p.name.replace(/[<>&]/g, '')}${p.id === n.you ? ' (you)' : ''}${p.mic ? ' 🎙' : ''}${faceBtns(p)}</li>`).join('');
    if ($('mpPlayers').innerHTML !== ph) $('mpPlayers').innerHTML = ph;
    if (document.activeElement !== $('mpName')) $('mpName').value = n.name;$('mpMic').checked = mp.voice.mic;
    const pad = $('codePad');pad.hidden = !codePad;if (codePad) pad.innerHTML = '<b>Join lobby</b><div class="slots">' + codePad.chars.map((c, i) => `<span class="${i === codePad.pos ? 'sel' : ''}">${c}</span>`).join('') + '</div><small>←→ move · ↑↓ change · ✕ join · ○ cancel</small>';
  }
  function openCodePad() {codePad = {chars: (mp.net.code && mp.net.code !== mp.net.ownCode ? mp.net.code : 'AAAA').split(''), pos: 0};renderMp();}
  function codePadInput(input) {
    const A = window.GameNet.ALPHABET, c = codePad;
    if (input.pressed.has('left')) c.pos = (c.pos + 3) % 4;if (input.pressed.has('right')) c.pos = (c.pos + 1) % 4;
    const step = input.pressed.has('up') ? 1 : input.pressed.has('down') ? -1 : 0;if (step) c.chars[c.pos] = A[(A.indexOf(c.chars[c.pos]) + step + A.length) % A.length];
    if (input.pressed.has('cross')) {const code = c.chars.join('');codePad = null;if (mp.net.connect(code)) notice(`Joining lobby ${code}…`, 3);}
    if (input.pressed.has('circle')) codePad = null;
    renderMp();
  }
  $('mpJoin').onclick = () => {const c = $('mpJoinCode').value.toUpperCase().trim();if (!mp.net.connect(c)) notice('A lobby code is 4 letters/digits (no O, 0, I or 1).', 4);else notice(`Joining lobby ${c}…`, 3);};
  $('mpJoinCode').addEventListener('keydown', e => {if (e.code === 'Enter') $('mpJoin').click();});
  $('mpHome').onclick = () => {mp.net.home();notice('Back in your own lobby.', 3);};
  $('mpName').onchange = e => {mp.net.setName(e.target.value);renderMp();};
  $('mpMic').onchange = async e => {const ok = await mp.setMic(e.target.checked);if (!ok && e.target.checked) notice('The microphone could not be opened (permission denied or no microphone).', 5);else if (e.target.checked) notice('🎙 Microphone on. A Bluetooth headset plays all sound in its low phone quality while its microphone is on – untick the microphone here to get the good sound back.', 7);renderMp();};
  // A sound device came or went (issue #150): the sound restarts by itself on the device Windows plays to now.
  let deviceNoteMs = -1e9;
  // The sound engine's watchdog could not bring the sound back by itself (issue #323): the player is told once.
  audio.onproblem = kind => notice(kind === 'blocked' ? '🔈 The browser has paused the sound. Click the game or press a key to start it again.' : '🔈 The sound has stopped and the game could not start it again. Choose your speakers or headset with the speaker icon in the Windows taskbar, or reload the page.', 9);
  audio.ondevicechange = () => {const ms = performance.now();if (ms - deviceNoteMs < 30000) return;deviceNoteMs = ms;notice('🔈 A sound device was connected or removed (a PS4 controller on USB has its own speaker, or a headset). No sound? Choose your speakers or headset with the speaker icon in the Windows taskbar.', 7);};
  // ---------- Account (pause menu, optional): email + password through the Worker (Better Auth + Supabase) ----------
  let acctMode = 'login';
  const account = window.GameAccount.create({onChange: renderAccount});
  // Saved progress (issue #54): logged in, your progress is the account's – loaded when you log in and saved by itself.
  const safeStore = {getItem: k => {try {return localStorage.getItem(k);} catch {return null;}}, setItem: (k, v) => {try {localStorage.setItem(k, v);} catch {}}, removeItem: k => {try {localStorage.removeItem(k);} catch {}}};
  const progress = window.GameProgress.create({account, store: safeStore, camera: photo, ask, notice, rules: {...badges.MERGE, ...(window.GameStorgata ? window.GameStorgata.MERGE : {})},
    onApplied: () => window.dispatchEvent(new Event('haarklous-progress'))});
  window.addEventListener('haarklous-progress', () => {loadSens();badges.reload();renderSettings();});
  // Friends (issue #115): your friends, who is online and in which lobby, invites and joining (game-friends.js, cloud/src/friends.js).
  let phone = null;// the phone (issue #247), made just below
  const friends = window.GameFriends.create({root: $('game'), button: $('friendsOpen'), account, notice, sound: kind => audio.sfx('beep', {gain: kind === 'invite' ? .7 : .4}),
    onGo: (code, name) => {setPaused(false);if (mp.net.connect(code)) notice(`Joining ${name}’s lobby…`, 3);},
    toAccount: () => {$('acctStatus').scrollIntoView({block: 'center'});if (!$('acctForm').hidden) $('acctEmail').focus();}, onPost: () => phone && phone.news(), onOther: m => phone && phone.friendMsg(m)});
  // The phone (issue #247, game-phone.js): Map, Messages, Camera, Pictures, Photos (the feed of issue #184, cloud/src/feed-rules.js),
  // the lobby Album and the Photo of the week (cloud/src/phone-rules.js), and the job apps (the lists above).
  phone = window.GamePhone.create({root: $('game'), account, friends, keyboard: window.GameFriends, notice,
    sound: n => n === 'shutter' ? audio.sfx('shutter') : n === 'post' ? audio.sfx('quest', {gain: .5}) : n === 'message' ? audio.sfx('ding', {gain: .35}) : n === 'move' || n === 'back' ? uiSound(n) : audio.sfx('click', {gain: .4}),
    hooks: {
      openMap: () => {if (!map.open) map.toggle(player);}, app: phoneApp,
      lobby: () => ({code: mp && mp.net.online ? mp.net.code : null, online: !!(mp && mp.net.online)}), sendChat: text => mp.sendChat(text),
      cameraPhotos: () => photo.photos, canCamera: () => player.mode === 'foot' ? '' : 'The phone camera works on foot.',
      padNow: () => !!(window.GameKeyNames && window.GameKeyNames.device === 'pad'),
      unlock: () => {if (document.pointerLockElement === canvas) document.exitPointerLock();}, lock: () => {if (started && !paused && !map.open) lockPointer();},
      prize: (kr, week, votes) => {earn(kr, `Photo of the week ${week.replace(/^\d+-W0?/, '')}: your picture won (${votes} vote${votes === 1 ? '' : 's'})`);markBadge('photo-week');}}});
  $('feedOpen').onclick = () => {setPaused(false);if (phoneAllowed()) openPhone('photos');};
  // Face pictures (issue #246): your own (saved with the account, chosen in My look → Face picture) and the other players'.
  if (window.GameFace) {
    face = window.GameFace.create({T, root: $('game'), account, notice, sound: n => audio.sfx(n === 'ding' ? 'ding' : 'click', {gain: .5}), hooks: {
      changed: () => {const tex = face.ownTexture();if (ownAv) ownAv.face(tex);if (skyd.body && skyd.body.face) skyd.body.face(tex);if (mp) renderMp();},
      unlock: () => {if (document.pointerLockElement === canvas) document.exitPointerLock();}, lock: () => {if (started && !paused) lockPointer();}}});
    $('mpPlayers').addEventListener('click', async e => {
      const b = e.target.closest && e.target.closest('button');if (!b || !face) return;
      if (b.dataset.fh) {const on = !face.settings.hidden.includes(b.dataset.fh);face.hide(b.dataset.fh, on);notice(on ? 'That face picture is hidden for you (the drawn face shows).' : 'That face picture shows again.', 3);renderMp();}
      if (b.dataset.fr && await ask(`Report ${b.dataset.name}'s face picture? It is hidden for you at once. After reports from several players it is hidden for everyone.`)) {await face.report(b.dataset.fr);renderMp();}
    });
  }
  // A yes / no question over everything (✕ / ○ on the controller, or the buttons).
  let asking = null;
  function ask(text) {
    return new Promise(resolve => {asking = resolve;$('askText').textContent = text;$('askBox').hidden = false;if (document.pointerLockElement === canvas) document.exitPointerLock();});
  }
  function answer(yes) {const r = asking;asking = null;$('askBox').hidden = true;if (started && !paused) lockPointer();if (r) r(yes);}
  $('askYes').onclick = () => answer(true);$('askNo').onclick = () => answer(false);
  function renderAccount() {
    const u = account.user, signup = acctMode === 'signup';
    $('acctStatus').textContent = !account.available ? `Accounts work in the online version (${account.onlineUrl}) – you can play without one.` :
      u ? `Logged in as ${u.name} (${u.email}). Your account name is your name in the lobbies, and your progress (money, bag, photos, badges, best scores, settings) is saved to the account.` : signup ? 'Create an account: player name, email and a password of at least 8 characters.' : 'You are not logged in – you can play without an account.';
    $('acctForm').hidden = !account.available || !!u;$('acctIn').hidden = !u;
    $('acctNameRow').hidden = !signup;$('acctPassword').autocomplete = signup ? 'new-password' : 'current-password';
    $('acctSubmit').textContent = account.busy ? 'Wait…' : signup ? 'Create account' : 'Log in';
    $('acctMode').textContent = signup ? 'I have an account – log in' : 'New here? Create an account';
    $('acctSubmit').disabled = $('acctLogout').disabled = $('acctForgot').disabled = $('acctConfirm').disabled = account.busy;
    // Email (issue #55): "Forgot password?" and the reminder to confirm the email, only where the server can send emails.
    $('acctForgot').hidden = !account.email || signup;
    const unconfirmed = !!(u && account.email && u.emailVerified === false);
    $('acctConfirmLine').hidden = $('acctConfirm').hidden = !unconfirmed;
    if (unconfirmed) $('acctConfirmLine').textContent = `Your email is not confirmed yet: open the link in the email we sent to ${u.email} (it works for an hour).`;
    $('acctNote').textContent = acctNote;
  }
  let acctNote = '';
  const setNote = t => {acctNote = t;$('acctNote').textContent = t;};
  // The account name is the lobby name while you are logged in.
  // ---------- Flats you can buy (issue #106) ----------
  // The server keeps the one list of who owns which flat (cloud/src/homes.js). The game asks for it at the start, when you log
  // in or out, and every minute while you are in one of the stair towers. Without the server every flat shows as for sale:
  // you can look, not buy.
  const homeReg = {owners: {}, mine: null, mineName: '', at: -1e9, busy: false, uid: undefined, sell: null};
  function homeApply(j) {
    if (!homes || !j || !Array.isArray(j.homes)) return;
    homeReg.owners = Object.fromEntries(j.homes.map(h => [h.id, h.name]));
    if ('mine' in j) {homeReg.mine = j.mine || null;homeReg.mineName = j.name || (account.user ? account.user.name : '');}
    if (homeReg.mine) homeReg.owners[homeReg.mine] = homeReg.mineName || homeReg.owners[homeReg.mine];
    homes.setRegistry(homeReg);
  }
  async function homeFetch(path, body) {
    const r = await fetch(path, body ? {method: 'POST', credentials: 'include', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {credentials: 'include'});
    let j = null;try {j = await r.json();} catch {}
    return {ok: r.ok, status: r.status, j};
  }
  function homeRefresh() {
    if (!homes || !account.available) return Promise.resolve();
    homeReg.at = performance.now();const logged = !!account.user;
    return homeFetch(logged ? '/api/homes?mine=1' : '/api/homes').then(r => {if (r.ok && r.j) {homeApply(logged ? r.j : {...r.j, mine: null});if (logged) homeReg.known = homeReg.uid;}}).catch(() => {});
  }
  function homesTick(dt) {
    if (!homes) return;
    homes.tick(player, dt);
    const uid = account.user ? account.user.id || account.user.email || account.user.name : null, age = (performance.now() - homeReg.at) / 1000;
    if (uid !== homeReg.uid) {homeReg.uid = uid;if (!uid) {homeReg.mine = null;homes.setRegistry(homeReg);}homeRefresh();}
    else if (age > 300 || (age > 60 && (towerAt(player.x, player.z, player.feet) || homes.inside(player.x, player.z, player.feet)))) homeRefresh();
  }
  // A flat's door: yours opens for you; a flat for sale is open for a look; somebody else's stays locked (from the inside
  // anybody may open it, so nobody is shut in).
  function homeDoorPrompt(d) {
    const h = homes.byId.get(d.home), st = GH.status(h.id, homeReg), at = homes.inside(player.x, player.z, player.feet), inIt = at && at.home === h;
    if (st === 'mine') return {text: `□ ${d.open ? 'Close' : 'Open'} your door`, act: () => toggleDoor(d)};
    if (st === 'taken' && !d.open && !inIt && !(party && party.letIn(h.id))) return {text: `🔒 ${homeReg.owners[h.id] || 'Somebody'} lives here · □ try the door`, act: () => {audio.sfx('locked');notice(`Locked. ${homeReg.owners[h.id] || 'Somebody'} owns this flat.`, 3);}};
    if (st === 'taken') return {text: `□ ${d.open ? 'Close' : 'Open'} the door`, act: () => toggleDoor(d)};
    return {text: d.open ? '□ Close the door' : `□ Open the door – this flat is for sale, have a look (${GH.money(h.price)}, buy at the sign)`, act: () => toggleDoor(d)};
  }
  // A city flat's lift or stair door (issue #199): up from its entrance hall to the flat with a short fade, and back down.
  // Somebody else's flat stays locked; a flat for sale is open for a look.
  function homeLiftPrompt(L) {
    const h = homes.byId.get(L.id), st = GH.status(h.id, homeReg), how = h.hall.lift ? 'Take the lift' : 'Take the stairs';
    if (!L.up) return {text: `□ ${how} down to the street`, act: () => goFlat(h, false)};
    if (st === 'taken' && !(party && party.letIn(h.id))) return {text: `🔒 ${homeReg.owners[h.id] || 'Somebody'} lives on the ${GH.floorName(h.n)} · □ try`, act: () => {audio.sfx('locked');notice(`Locked. ${homeReg.owners[h.id] || 'Somebody'} owns this flat.`, 3);}};
    return {text: `□ ${how} up to the ${GH.floorName(h.n)}${st === 'mine' ? ' – your flat' : ` – for sale, have a look (${GH.money(h.price)})`}`, act: () => goFlat(h, true)};
  }
  function goFlat(h, up) {
    if (beds && beds.fading) return;
    const s = up ? homes.hallSpot(h.id) : homes.streetSpot(h.id);if (!s) return;
    const go = () => {homes.tick({x: s.x, z: s.z, feet: s.y}, 0);place(s.x, s.z, s.yaw, s.y);updateDynamic();};
    audio.sfx('click');
    if (beds) beds.fade(up ? GH.floorName(h.n).replace(/^./, c => c.toUpperCase()) : `${h.street} ${h.no}`, go);else go();
  }
  // All flats nobody owns, cheapest first (issue #199): pick one and it gets a waypoint on the map.
  function openHomeList() {
    const list = GH.forSale(HOME_LIST, homeReg);
    lic.menu.show({title: () => `🏠 ${list.length} flats for sale · ${KR(wallet.money)}`, note: () => 'Pick one: it gets a waypoint on your map.',
      items: () => list.map(h => ({label: `${GH.money(h.price)} · ${GH.label(h)}`, sub: `${GH.address(h)}${h.hood ? ' · ' + h.hood : ''}`, act: () => {
        const p = homes.doorWorld(h.id);if (!p) return;const l = world.toLocal(p.x, p.z);map.waypoint = {x: l.x, s: l.s};notice(`Waypoint set: ${GH.address(h)}`, 5);}}))});
  }
  function homePlatePrompt(id) {
    const h = homes.byId.get(id), st = GH.status(id, homeReg);
    if (st === 'taken') return {text: `${homeReg.owners[id] || 'Somebody'} lives here · ${h.unit}`, act: () => notice(`${GH.address(h)} – ${homeReg.owners[id] || 'somebody'} owns this flat.`, 4)};
    return {text: st === 'mine' ? `□ Your flat · ${h.unit}` : `□ For sale: ${GH.label(h)} · ${GH.money(h.price)}`, act: () => openHomeMenu(h)};
  }
  function openHomeMenu(h) {
    watch.hide();homeReg.sell = null;homeRefresh();
    lic.menu.show({title: () => `🏠 ${GH.status(h.id, homeReg) === 'mine' ? 'Your flat' : GH.status(h.id, homeReg) === 'taken' ? 'Sold' : 'Flat for sale'} · ${KR(wallet.money)}`,
      note: () => `${GH.address(h)} · ${GH.label(h)}`, items: () => homeItems(h)});
  }
  function homeItems(h) {
    const st = GH.status(h.id, homeReg), d = doors.find(x => x.home === h.id), items = [], rooms = GH.describe(h), city = h.k === 'city';
    // A city flat (issue #199) is up the lift or the stairs of its entrance hall; a stair-tower flat is behind its door.
    const look = up => city ? {label: `${h.hall.lift ? 'Take the lift' : 'Take the stairs'} up${up ? ' and have a look' : ''} (${GH.floorName(h.n)})`, sub: rooms, act: () => goFlat(h, true)} : {label: d.open ? 'Close the door' : up ? 'Open the door and have a look' : 'Open the door', sub: rooms, act: () => toggleDoor(d)};
    if (st === 'sale') {
      const why = homeReg.busy ? 'Wait…' : GH.canBuy({home: h, reg: homeReg, money: wallet.money, user: account.user, online: account.available});
      items.push({label: `Buy this flat · ${GH.money(h.price)}`, sub: why || 'It will be yours alone: your name on the door, and only you unlock it.', done: !!why, act: () => buyHome(h)});
      items.push(look(true));
      items.push({label: 'All flats for sale…', sub: 'A list, cheapest first: pick one for a waypoint on the map.', act: () => openHomeList()});
    } else if (st === 'mine') {
      items.push(look(false));
      items.push({label: homeReg.sell === h.id ? `Sure? Press again to sell for ${GH.money(GH.refund(h))}` : `Sell the flat · you get ${GH.money(GH.refund(h))} back`, sub: homeReg.busy ? 'Wait…' : 'It goes back on the market for anybody to buy.', done: homeReg.busy, keep: homeReg.sell !== h.id,
        act: () => {if (homeReg.sell !== h.id) {homeReg.sell = h.id;lic.menu.render();} else sellHome();}});
    } else items.push({label: `${homeReg.owners[h.id] || 'Somebody'} owns this flat`, sub: 'It is not for sale.', done: true, act: () => {}});
    return items;
  }
  // The flats for sale on the map (issue #199): one icon for each city flat, one for each stair tower with flats for sale.
  let saleMemo = null;
  function homeSalePoi() {
    const key = `${homes.city.length}:${Object.keys(homeReg.owners).join()}:${homeReg.mine}`;if (saleMemo && saleMemo.key === key) return saleMemo.list;
    const list = [], byStair = new Map();
    for (const h of GH.forSale(HOME_LIST, homeReg)) {
      const p = homes.doorWorld(h.id);if (!p) continue;
      if (h.k === 'city') {const l = world.toLocal(p.x, p.z);list.push({x: l.x, s: l.s, color: '#2e7d32', label: GH.money(h.price), zoomLabel: 6, glyph: '⌂', info: [`For sale: ${GH.money(h.price)}`, `${GH.label(h)}`, `${h.street} ${h.no} · ${h.hood}`]});}
      else {if (!byStair.has(h.t)) byStair.set(h.t, {p, list: []});byStair.get(h.t).list.push(h);}
    }
    for (const {p, list: fl} of byStair.values()) {const l = world.toLocal(p.x, p.z);list.push({x: l.x, s: l.s, color: '#2e7d32', label: '', glyph: '⌂', info: [`${fl.length} flat${fl.length > 1 ? 's' : ''} for sale from ${GH.money(fl[0].price)}`, `${fl[0].street}, stair ${fl[0].stair}`]});}
    saleMemo = {key, list};return list;
  }
  async function buyHome(h) {
    const why = GH.canBuy({home: h, reg: homeReg, money: wallet.money, user: account.user, online: account.available});
    if (why) {notice(why, 5);return false;}
    if (homeReg.busy) return false;homeReg.busy = true;let done = false;
    try {
      const r = await homeFetch('/api/homes/buy', {id: h.id});if (r.j) homeApply(r.j);
      if (r.ok && r.j && r.j.ok) {
        wallet.pay(Math.min(wallet.money, h.price));walletT = 6;audio.sfx('register');done = true;
        notice(`🏠 The flat is yours: ${GH.address(h)}. Your name is on the door, and only you unlock it.`, 8);progress.save();
      } else notice((r.j && r.j.why) || 'The server did not answer – try again in a moment.', 5);
    } catch {notice('The server did not answer – try again in a moment.', 4);}
    homeReg.busy = false;return done;
  }
  async function sellHome() {
    if (!homes || !homeReg.mine || homeReg.busy) return false;homeReg.busy = true;homeReg.sell = null;let done = false;
    const h = homes.byId.get(homeReg.mine);
    try {
      const r = await homeFetch('/api/homes/sell', {});if (r.j) homeApply(r.j);
      if (r.ok && r.j && r.j.ok) {earn(r.j.refund, `Sold your flat (${h ? h.unit : ''})`);done = true;progress.save();}
      else notice((r.j && r.j.why) || 'The server did not answer – try again in a moment.', 5);
    } catch {notice('The server did not answer – try again in a moment.', 4);}
    homeReg.busy = false;return done;
  }
  const acctDone = err => {$('acctError').textContent = err;if (err) setNote('');if (!err) {$('acctPassword').value = '';if (account.user) {mp.net.setName(account.user.name);renderMp();}progress.userChanged(account.user);}friends.userChanged();if (phone) phone.userChanged();if (face) face.userChanged();renderAccount();};
  $('acctMode').onclick = () => {acctMode = acctMode === 'signup' ? 'login' : 'signup';if (!$('acctName').value) $('acctName').value = mp.net.name;$('acctError').textContent = '';setNote('');renderAccount();};
  $('acctForm').onsubmit = async e => {
    e.preventDefault();const email = $('acctEmail').value, pw = $('acctPassword').value, signup = acctMode === 'signup';
    const err = signup ? await account.signUp($('acctName').value, email, pw) : await account.logIn(email, pw);
    setNote(!err && signup && account.email ? `We have sent a link to ${account.user.email}: open it to confirm your email (look in the spam folder too).` : '');
    acctDone(err);if (!err) notice(`Logged in as ${account.user.name}.`, 3);
  };
  $('acctForgot').onclick = async () => {
    const email = $('acctEmail').value.trim(), err = await account.forgot(email);$('acctError').textContent = err;
    setNote(err ? '' : `If there is an account for ${email}, we have sent it a link to choose a new password. It works once, for an hour (look in the spam folder too).`);
  };
  $('acctConfirm').onclick = async () => {
    const err = await account.confirmAgain();$('acctError').textContent = err;
    setNote(err ? '' : `Sent again to ${account.user.email} – the new link works for an hour.`);
  };
  // The links in those emails open the game again: ?verified=1 (email confirmed) or ?reset=1&token=… (choose a new password).
  const acctLink = window.GameAccount.link(location.search);let resetToken = null;
  function showLink(title, text, form) {
    $('acctLinkTitle').textContent = title;$('acctLinkText').textContent = text;$('acctResetForm').hidden = !form;$('acctLinkError').textContent = '';
    $('acctLink').hidden = false;if (form) setTimeout(() => $('acctNew').focus(), 0);
  }
  const closeLink = () => {$('acctLink').hidden = true;resetToken = null;};
  const linkWords = code => ({TOKEN_EXPIRED: 'The link has run out (it works for an hour).', USER_NOT_FOUND: 'There is no account for this link any more.'})[code] || 'The link has run out or was used already.';
  if (acctLink) {
    if (acctLink.kind === 'verified') showLink(acctLink.error ? 'This link did not work' : 'Email confirmed ✓', acctLink.error ? `${linkWords(acctLink.error)} Log in in the pause menu (Options / Esc) and press “Send the email again”.` : 'Thanks – your email address is confirmed, and you are logged in on this browser.', false);
    else if (acctLink.token) {resetToken = acctLink.token;showLink('Choose a new password', 'At least 8 characters. The link works once, for an hour.', true);}
    else showLink('This link did not work', `${linkWords(acctLink.error)} Ask for a new one with “Forgot password?” under Account in the pause menu (Options / Esc).`, false);
    // The token is not left in the address bar or the browser's history.
    const q = new URLSearchParams(location.search);['verified', 'reset', 'token', 'error'].forEach(k => q.delete(k));
    try {history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);} catch {}
  }
  $('acctLinkClose').onclick = closeLink;
  $('acctResetForm').onsubmit = async e => {
    e.preventDefault();if (!resetToken) return;$('acctResetSave').disabled = true;
    const err = await account.resetPassword(resetToken, $('acctNew').value, $('acctNew2').value);$('acctResetSave').disabled = false;
    if (err) {$('acctLinkError').textContent = err;return;}
    $('acctNew').value = $('acctNew2').value = '';resetToken = null;acctDone('');
    showLink('Password changed ✓', 'Log in with the new password under Account in the pause menu (Options / Esc). Everywhere the account was logged in, it is logged out now.', false);
  };
  // Save once more while the session is still valid; then this browser's own progress comes back.
  $('acctLogout').onclick = async () => {await progress.beforeLogout();const err = await account.logOut();acctDone(err);if (!err) notice('Logged out. This browser’s own progress is back.', 4);};
  renderAccount();if (account.available) account.load().then(acctDone);
  function applyDoor(id, open, instant) {
    const d = doors.find(x => x.id === id);if (!d) return;
    if (instant) {d.anim = null;d.open = open;setDoor(d, open ? 1 : 0);updateDynamic();return;}
    if (d.open === open || d.anim) return;d.anim = {from: d.open ? 1 : 0, to: open ? 1 : 0, t: 0};
    const p = d.leaf.getWorldPosition(new T.Vector3()), dist = Math.hypot(p.x - player.x, p.z - player.z);if (dist < 25) audio.sfx(open ? 'doorOpen' : 'doorClose', {gain: Math.max(.1, 1 - dist / 25)});
  }
  mp = window.GameMultiplayer.create({T, lib, scene, camera, vehicles, fireDecayS: fire.DECAY_S, fireMax: fire.MAX, localState, notice, audioContext: () => audio.context,
    faceFor: r => face ? face.forRemote(r.id, r.st && r.st.fc) : null, faceGone: id => {if (face) face.release(id);},// face pictures (issue #246)
    drivingIndex: () => player.mode === 'vehicle' && player.vehicle ? vehicles.indexOf(player.vehicle) : gp ? caravanIndex() : -1,
    listener: () => ({x: player.x, y: player.feet + 1.5, z: player.z}), applyDoor, onChat: chatLine, onStatus: () => {renderMp();onLobbyChange();friends.lobby(mp.net.online ? mp.net.code : null, mp.net.players.size, mp.net.max);},
    applyObj: (id, v) => {if (/^skydoor[01]$/.test(id)) applySkyDoor(id, v);else if (living) living.apply(id, v, true);},
    // Joining a lobby: alone in a lobby that has nothing stored, what you did offline is sent up; otherwise the lobby's state wins.
    resetObjs: m => {if (!living) return;if (m.players.length <= 1 && !Object.keys(m.objs || {}).length) living.publish();else living.reset();},
    onRemoteWood: r => fire.throwLog({x: r.pos.x, y: r.pos.y + 1.3, z: r.pos.z}), holdsMarker: id => (!!paintball && paintball.rules.memberPlaying(id)) || (!!phRules && phRules.holdsMarker(id)) || (!!arsenal && arsenal.holdsGun(id)) || (!!oddJobs && oddJobs.holdsGun(id)),
    afterPose: (r, st, g, dt) => {for (const m of street) m.afterPose(r, st, g, dt);if (fitGym) fitGym.poseRemote(r.av, st, g, dt);if (pets) pets.remoteTick(r, st, dt);if (penny) penny.poseRider(r.av, st, g, dt, r.id);if (ice) ice.poseRemote(r.av, st, g, dt, r.id);if (water) water.poseRemote(r.av, st, g, dt, r.id);if (museums) museums.poseRemote(r.av, st);if (skijump) skijump.poseRemote(r.av, st, g, dt, r.id);else if (ski) ski.poseRemote(r.av, st, g, dt, r.id);if (harbour) harbour.poseRemote(r.av, st, g, dt, r.id, r.name);}, onDrop: id => {for (const m of street) m.onDrop(id);if (pets) pets.drop(id);if (penny) penny.drop(id);if (ice) ice.drop(id);if (water) water.drop(id);if (skijump) skijump.drop(id);else if (ski) ski.drop(id);if (harbour) harbour.drop(id);},
    autoAnchor: seat => autoPlane.hipAnchor('j' + seat), skyPose: (r, st, g) => {skyPose(r, st, g);kayakPose(r, st, g);orbPose(r, st, g);if (transit) transit.pose(r, st, g);golfPose(r, st);mini.remotePose(r.id, st.dg, window.GameAvatars.slotCss(r.slot), r.pos);if (phRules && phRules.concealed(r.id)) g.visible = false;},
    // In a paintball game you see your team-mates' names, not your opponents' (issue #25).
    showTag: id => (!paintball || !paintball.rules.inGame() || !paintball.rules.memberPlaying(id) || paintball.rules.teamOfMember(id) === paintball.rules.myTeam()) && (!arsenal || arsenal.showTag(id))});
  // Flat 501's living room (issue #116): its record player, TV, lava lamp and chairs are shared through the lobby.
  if (living) living.attach({now: () => mp.net.online ? mp.net.serverNow() : Date.now(), you: () => mp.net.online ? mp.net.you : 0, send: (id, v) => mp.sendObj(id, v),
    notice, audio: (name, o) => audio.sfx(name, o), sit: sitDown, sitTaken: id => mp.sitTaken(id), solidsChanged: () => updateDynamic(),
    remote: id => mp.remotes.get(id), remoteHas: id => mp.remotes.has(id), nameOf: id => mp.nameOf(id), audioContext: () => audio.context, audioOutput: () => audio.output, audioLoop: (g, node) => audio.loop(g, node), audioGlide: (p, v, t, tau) => audio.glide(p, v, t, tau), music, weather: () => weather.state});
  // A new lobby: vehicles go back to where everybody else has them (the lobby then sends the ones that were moved).
  let lastLobby = null;
  function onLobbyChange() {
    const n = mp.net;if (!n.online || n.code === lastLobby) return;lastLobby = n.code;gp = null;// the game's pilot stays in the old lobby
    if (rentals && rentals.trip && rentals.trip.locked) rentals.end('lobby');// the locked city bike goes back to its dock in the new lobby
    vehicles.forEach((v, i) => {if (v === player.vehicle) {mp.claim(i, player.mode === 'vehicle' ? 'd' : player.seat || 'p');return;}v.netSet(v.spawn);if (v.aircraft) v.reset();});
  }
  function updateMinigame(dt, input, dl) {
    const g = player.minigame, mouseScale = .0024 * sensitivity.mouse, curve = v => Math.sign(v) * v * v, walking = g.walk != null;
    // Disc golf between holes (issue #60): you walk to the next tee; R2 (run) must be let go before it charges a throw there.
    if (walking) g.r2Wait = true;else if (input.r2 < .3) g.r2Wait = false;
    if (!walking) {player.yaw -= input.mouse.dx * mouseScale + curve(input.look.x) * 2 * sensitivity.pad * dt;player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - input.mouse.dy * mouseScale - curve(input.look.y) * 1.4 * sensitivity.pad * dt));}
    const holding = input.r2 > .5 && !walking && !g.r2Wait;if (holding) g.charge = Math.min(1, (g.charge || 0) + dt / 1.2);
    const release = !holding && (g.charge || 0) > 0, power = g.charge || 0;if (release) g.charge = 0;
    const r = g.update(dt * worldScale(), {aimYaw: player.yaw + (dl ? Math.sin(performance.now() / 600) * .05 * dl : 0), aimPitch: player.pitch, charge: g.charge || 0, power, release, alt: input.l2 > .5, hyzer: input.move.x, move: input.move, triangle: input.pressed.has('triangle'), cancel: input.pressed.has('circle'), drunk: dl, at: {x: player.x, z: player.z, y: player.feet}, skip: walking && input.pressed.has('square'), raw: input, yaw: player.yaw}, camera) || {};
    if (r.walk) {input.pressed.delete('square');input.pressed.delete('circle');updateFoot(dt, input, dl);if (g.afterFoot) g.afterFoot(camera, player, dt);return;}
    if (r.teleport) place(r.teleport.x, r.teleport.z, r.teleport.yaw, r.teleport.y);// y: a floor over the ground (Oslo Camping, issue #114)
    if (r.stand) {player.x = r.stand.x;player.z = r.stand.z;player.feet = r.stand.y ?? heightAt(player.x, player.z);}
    if (r.face !== undefined) {player.yaw = r.face;player.pitch = -.12;}
    if (r.done) {notice(r.done, 6);player.mode = 'foot';player.minigame = null;}
    if (r.camera) {camera.position.set(r.camera.x, r.camera.y, r.camera.z);camera.lookAt(r.camera.lookAt);}
    else {camera.position.set(player.x, player.feet + player.eye, player.z);camera.rotation.order = 'YXZ';camera.rotation.set(player.pitch, player.yaw, 0);}
  }
  // ---------- Catacomb (issue #43) ----------
  // Underground the map shows only what you have seen down there; L1 / Q is your torch. Deep down (off the stairs) the world
  // above, the far scene and the sun's shadows are not drawn, and the sun and sky are dimmed for anything not made for the dark.
  let deepNow = false, deepSaved = null;
  function catacombTick(dt, input) {
    // Two places under the ground: the catacomb and the tunnels under Oslo (issue #188); the one you are in owns the map and torch.
    const stC = catacomb ? catacomb.update(dt, {camera, player}) : null, stT = tunnels ? tunnels.update(dt, {camera, player}) : null;
    const sys = stT && stT.inside ? tunnels : stC && stC.inside ? catacomb : null, layer = sys ? sys.mapLayer : null;
    // The tunnels are narrow, so the map zooms in down here and back out above.
    if (map.layer !== layer) {const was = map.layer;map.layer = layer;if (layer) {if (!was) map.surfaceScale = map.scale;map.scale = Math.max(map.scale, 6);notice(sys === tunnels ? 'Under the streets. Your map is blank down here – it fills in with the tunnels you see. North is up.' : 'The catacombs. Your map is blank down here – it fills in with what you see.', 5);} else if (map.surfaceScale) map.scale = map.surfaceScale;}
    if (input.pressed.has('l1') && sys && player.mode === 'foot') notice(sys.toggleLamp() ? (sys === tunnels ? 'Head torch on · L1 / Q switches it off' : 'Torch on · L1 / Q switches it off') : 'Torch off', 2);
    const camDeep = !!((stC && stC.camDeep) || (stT && stT.camDeep)), tDeep = !camDeep && !!(transit && transit.deep), deep = camDeep || tDeep, inTunnels = !!(stT && stT.camDeep);
    if (deep) {
      // (the same underground light at any time of day: the real light's night colours are put back to the day's here)
      if (!deepSaved) deepSaved = {};
      sun.intensity = 0;sky.intensity = BASE_LIGHT.sky * .15;sky.color.copy(BASE_LIGHT.skyColor);sky.groundColor.copy(BASE_LIGHT.groundColor);
      scene.fog.color.setHex(tDeep ? 0x1d1f22 : inTunnels ? 0x0c0d0e : 0x0a0807);scene.fog.density = tDeep ? .009 : inTunnels ? .03 : .045;
    } else if (deepSaved) {deepSaved = null;light.apply();}
    // Eyes get used to the dark: more exposure deep down.
    if (deep !== deepNow) {deepNow = deep;world.near.visible = !deep;shadowCache.force();if (deep) renderer.shadowMap.needsUpdate = true;renderer.toneMappingExposure = deep ? 1.6 : light.exposure;}
  }
  // Climbing a ladder between the tunnels and a hatch in the street (issue #188): you can look round on the way.
  function tunnelClimb(dt, input) {
    const ms = .0024 * sensitivity.mouse, curve = v => Math.sign(v) * v * v;
    player.yaw -= input.mouse.dx * ms + curve(input.look.x) * 2 * sensitivity.pad * dt;player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - input.mouse.dy * ms - curve(input.look.y) * 1.4 * sensitivity.pad * dt));
    const r = tunnels ? tunnels.ride(dt, player) : {done: true};
    if (r && r.done) {player.mode = 'foot';if (r.place) {const yaw = player.yaw, pitch = player.pitch;place(r.place.x, r.place.z, yaw, r.place.y);player.pitch = pitch;}if (r.text) notice(r.text, 5);}
    camera.position.set(player.x, player.feet + player.eye, player.z);camera.rotation.order = 'YXZ';camera.rotation.set(player.pitch, player.yaw, 0);
  }
  let weatherIndoor = false;
  // The real light, the snow lying and the night lights, once a frame; the vehicles that show head and tail lights: yours and the
  // moving ones near you (driven by others, pushed, rolling).
  const litVehicles = [];
  // Outdoor places outside the city tiles: snow and lamp pools ('lamps' only where there is a roof you can walk under).
  const LIGHT_GROUPS = {'Construction site': {lamps: true}, 'Storgata': {lamps: true}, 'Akerselva (kayaking)': {lamps: true}, 'Construction City': {lamps: true, snow: false}, 'Minigolf': {lamps: true, snow: false}, 'Traffic and people (issue #261)': {lamps: true, snow: false}};
  let lightPatchT = .5;
  // Conditions (issue #262, game-seasons.js): real conditions in Oslo now, or my choice of season, weather and time of day; the
  // season's leaves and grass, Christmas (game-xmas.js: the street lights, lit trees, Jul i Vinterland) and the northern lights.
  if (window.GameSeasons) {
    seasons = window.GameSeasons.controller({store: window.localStorage, light, weather, GL: window.GameLight, query: new URLSearchParams(location.search), onChange: () => {for (const u of condUI) u.render();}});
    aurora = window.GameSeasons.aurora(T, {theta});farScene.add(aurora.mesh);
    for (const id of ['startConditions', 'pauseConditions']) if ($(id)) condUI.push(window.GameSeasons.mountUI($(id), seasons, {onChange: () => renderSettings()}));
    if (window.GameXmas && window.SEASONS_DATA) xmas = window.GameXmas.create({T, lib, world, nightLights, kit: world.treeKit, data: window.SEASONS_DATA, sports: window.SPORTS,
      ctx: {pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, kr: v => KR(v), notice, markBadge, eat: (name, s) => {audio.sfx('gulp');drunk = Math.max(0, drunk - s);void name;}, onSolids: (k, l, on) => iceSolids(l, on)}});
  }
  // Winter sports in the north (issue #251, game-winter.js): made after the Conditions, which say when there is snow.
  if (window.GameWinter) winter = window.GameWinter.create({T, world, nightLights, audio, store: window.localStorage, notice: (t, s) => notice(t, s), earn: (a, w) => earn(a, w), markBadge: id => markBadge(id),
    pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, season: () => seasons ? seasons.cond : null, hits: (x, z, y0, y1) => collision.hitsSolid(walkWorld, {x, z}, y0, y1),
    lobby: () => mp ? [...mp.remotes.values()] : [], myName: () => mp ? mp.net.name : 'You', waypoint: (x, s) => {map.waypoint = x === null ? null : {x, s};},
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'winter';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}});
  // The fjord (issue #252, game-harbour.js): the sauna raft at Langkaia, the boat taxi and ferry B1, Hovedøya and Gressholmen, kayaks, rowing and sailing races.
  if (window.GameHarbour) harbour = window.GameHarbour.create({T, lib, world, audio, store: window.localStorage, notice: (t, s) => notice(t, s), earn: (a, w) => earn(a, w), markBadge: id => markBadge(id),
    pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, light, weather: () => weather.state, now: () => mp && mp.net.online ? mp.net.serverNow() : Date.now(),
    lobby: () => mp ? [...mp.remotes.values()] : [], myName: () => mp ? mp.net.name : 'You', waypoint: (x, s) => {map.waypoint = x === null ? null : {x, s};}, menu: lic.menu,
    onSolids: (k, l, on) => iceSolids(l, on), onFloors: (k, l, on) => iceFloors(k, l, on),
    swim: (B, x, s, h, m) => !!(water && water.swimIn && water.swimIn(B, x, s, h, m)), swimming: () => water && water.swimming ? water.swimming() : null,
    onStart: () => {watch.hide();if (photo.active) photo.toggle();bag = null;player.mode = 'harbour';player.air = null;player.jumpY = 0;player.lookYaw = player.lookPitch = 0;}});
  // Street life (issue #258): the legal graffiti wall at Brenneriveien, busking on Karl Johan, the 17 May parade, house parties.
  if (window.StreetLife && window.STREET_LIFE) {
    const slAvatars = window.GameAvatars.create({T, lib});
    const sl = {T, lib, world, scene, audio, music, camera, data: window.STREET_LIFE, root: view, store: window.localStorage, get player() {return player;},
      notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why), pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, kr: v => KR(v), markBadge: id => markBadge(id),
      eat: (name, s) => {audio.sfx('gulp');drunk = Math.max(0, drunk - (s || 0));void name;}, menu: lic.menu, avatars: slAvatars, now: gamesNow, peers: gamesPeers,
      you: () => mp && mp.net.online ? mp.net.you : 0, nameOf: id => {const r = mp && mp.remotes.get(id);return r ? r.name : '';}, loggedIn: () => !!account.user, online: () => !!(mp && mp.net.online),
      cond: () => seasons ? seasons.cond : null, startMinigame: g => startMinigame(g), waypoint: (x, s) => {map.waypoint = {x, s};}, ownAvatar: () => ownAvatar(), toLocal: (x, z) => world.toLocal(x, z),
      apt, homes, GH, friends, myFlat: () => homeReg.mine};
    for (const k of ['GameGraffiti', 'GameBusking', 'GameParade']) if (window[k]) {const m = window[k].create(sl);if (m) street.push(m);}
    if (window.GameParty) {party = window.GameParty.create(sl);if (party) street.push(party);}
  }
  // Geocaching, paragliding from Grefsenkollen and the story chain "A day in Oslo" (issue #263): they run with the street life
  // (prompt, update, what others see in st.sl, the map's markers).
  {
    const wp = (x, s) => {map.waypoint = x === null || x === undefined ? null : {x, s};};
    const base = {T, lib, world, scene, audio, root: view, store: window.localStorage, get player() {return player;}, notice: (t, sec) => notice(t, sec), earn: (kr, why) => earn(kr, why),
      markBadge: id => markBadge(id), menu: lic.menu, waypoint: wp, cond: () => seasons ? seasons.cond : null};
    if (window.GameCaches && window.Geocache && window.CACHES) {caches = window.GameCaches.create({...base, peers: gamesPeers, myName: () => mp ? mp.net.name : 'You'});if (caches) street.push(caches);}
    if (window.GameParaglide && window.Paraglide) {
      glide = window.GameParaglide.create({...base, startMinigame: g => startMinigame(g), clip: (n, f) => setClip(n, f), wind: () => weatherWind, light: () => light.state, groundAt: (x, z) => groundAt(x, z),
        // (what it was: a trunk of the hill's forest near you is a moving solid of kind 'tree', issue #302)
        hits: (x, z, y0, y1) => collision.hitsSolid(walkWorld, {x, z}, y0, y1) && ((walkWorld.moving || []).some(o => o.kind === 'tree' && o.maxY > y0 && o.minY < y1 && x > o.bounds.minX - 1 && x < o.bounds.maxX + 1 && z > o.bounds.minZ - 1 && z < o.bounds.maxZ + 1) ? 'trees' : 'building'), safe: (x, z) => collision.findSafeSpawn(walkWorld, {x, z}, player.eye, {y: heightAt(x, z), maxDistance: 14}),
        greenery: (x, z) => world.greenery ? world.greenery(x, z) : 0, slot: () => mySeat(), sens: () => sensitivity});
      if (glide) street.push(glide);
    }
    if (window.GameStory && window.Story && window.STORY) {
      story = window.GameStory.create({...base, night: () => !!(light.state && light.state.lights > .5), started: () => started && !paused,
        busy: () => paused || map.open || lic.menu.open || phoneUp() || !!caseGame?.active || player.mode !== 'foot',
        hooks: {transit: () => player.mode === 'transit', minigame: () => player.mode === 'minigame', vehicle: () => player.mode === 'vehicle' || player.mode === 'board',
          inside: () => !!(places && places.placeName(player.x, player.z, player.feet))}});
      if (story) {street.push(story);story.mountPause(() => setPaused(false));}
    }
    // Call a taxi in the phone's Taxi app (issue #301, game-taxi-call.js): it drives you along the streets; others see it.
    if (window.GameTaxiCall && window.TaxiCall && fleet) {
      const W = window.WEST, distT = window.GameMap ? window.GameMap.distanceText : null;
      taxiCall = window.GameTaxiCall.create({...base, fleet, VH, avatars: window.GameAvatars.create({T, lib}), startMinigame: g => startMinigame(g), sens: () => sensitivity,
        pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, kr: v => KR(v), dist: distT,
        waypoint: () => map.waypoint, setWaypoint: wp, list: jobs.phone, openApp: () => openPhone('taxi'),
        ground: (x, z, hx, hz) => {if (hx !== undefined && world.bridges) {const y = world.bridges.alongAt(x, z, hx, hz);if (y !== null) return y;}return groundAt(x, z);},
        buildGround: (x, s) => {world.buildGround(x, s, 60);updateDynamic();},
        trafficCars: () => traffic && traffic.sim ? traffic.sim.cars : [],
        others: () => mp ? [...mp.remotes.values()].filter(r => r.seen).map(r => world.toLocal(r.pos.x, r.pos.z)) : [],
        roads: () => ({lists: [D.roads, ...DISTRICTS.map(d => d.roads)], W: world.west ? W : null}),
        sources: () => ({home: homeLocal, eger: window.STREET_LIFE ? window.STREET_LIFE.eger : null,
          stops: transit ? transit.timetable.places.filter(p => p.poles[0]).map(p => ({name: p.name, x: p.poles[0].x, s: p.poles[0].s})) : [],
          stations: [...(W && W.stations) || [], ...DISTRICTS.flatMap(d => d.stations || [])], places: [...(W && W.places) || [], ...DISTRICTS.flatMap(d => d.places || [])], spots: (W && W.spots) || []})});
      if (taxiCall) street.push(taxiCall);
    }
  }
  // The sea reflects the sky dome, not the flat's bright room (issue #272: a white rectangle on the water; sky-reflection.js).
  const skyRefl = window.SkyReflection && world.sky ? window.SkyReflection.create({T, renderer, sky: world.sky.material}) : null;
  if (skyRefl && world.farWaterMat) skyRefl.add(world.farWaterMat);
  function lightPatch() {
    const P = light.gl.patch, each = (root, f) => root && root.traverse(o => {if (!o.material) return;if (/water|sea|fjord|river/i.test(o.name || '')) for (const m of [].concat(o.material)) m.userData.noSnow = true;if (skyRefl && /\bsea\b|fjord/i.test(o.name || '')) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && m.roughness < .4) skyRefl.add(m);for (const m of [].concat(o.material)) f(m);});
    each(world.near, m => P(m, {lamps: true}));each(world.far, m => P(m, {far: m === world.farMat}));
    if (fleet && fleet.material) P(fleet.material, {lamps: true});
    if (fire) each(fire.group, m => {if (!(m.emissive && m.emissive.getHex() && m.emissiveIntensity > 0) && !m.transparent) P(m, {lamps: true});});
    for (const o of scene.children) if (LIGHT_GROUPS[o.name]) each(o, m => P(m, LIGHT_GROUPS[o.name]));
  }
  function lightTick(dt, t) {
    if ((lightPatchT -= dt) <= 0) {lightPatchT = 4;lightPatch();}
    if (skyRefl) skyRefl.tick(dt);
    const own = player.mode === 'vehicle' ? player.vehicle : null;litVehicles.length = 0;
    if (light.state && light.state.lights > 0) vehicles.forEach((v, i) => {if (v === own || (v.group.visible && !v.aircraft && (Math.abs(v.speed || 0) > .4 || mp.remoteDriven(i)))) litVehicles.push(v);});
    light.tick(dt, {camera, indoor: weatherIndoor, deep: deepNow, vehicles: litVehicles, own, time: t});
    if (!deepNow) renderer.toneMappingExposure = light.exposure;
    // the trees (tree-models.js): wind sway, snow, bare or autumn leaves (by the real date when real light is on), the clip distance
    // (issue #262: the season the Conditions show; grass and parks through the light patch's uWlSeason)
    if (seasons) {seasons.tick(dt);const g = seasons.look.grass;light.gl.U.uWlSeason.value.set(g[0], g[1], g[2]);}
    if (world.treeKit) world.treeKit.tick(dt, {far: camera.far, snow: light.snow, wind: Math.hypot(weatherWind.x, weatherWind.z), real: light.real, look: seasons ? seasons.look : null});
    // The northern lights (issue #262): a badge the first time you watch them for 2 s outdoors, looking north.
    if (aurora && seasons) {aurora.setSeed(seasons.aurora.key);if (aurora.update(camera, dt, deepNow ? 0 : seasons.auroraNow(), {outdoors: !weatherIndoor}) && !(badges.records.marks || {}).aurora) {markBadge('aurora');notice('Northern lights! Look at the green curtains over the northern sky.', 5);}}
  }
  // How near the fjord and the river are, for the ambience (looked up twice a second; issue #324).
  let waterT = 0;const waterIs = {sea: 0, river: 0};let riverIdx;
  function waterNear() {
    const ms = performance.now();if (ms - waterT < 500) return waterIs;waterT = ms;
    const SR = window.SoundRecipes, l = world.toLocal(player.x, player.z);
    waterIs.sea = SR && SR.shore && harbour && harbour.sea ? SR.shore(harbour.sea, l.x, l.s) : 0;
    if (riverIdx === undefined) riverIdx = window.RiverPath && window.RIVER_PATH ? window.RiverPath.index(window.RIVER_PATH) : null;
    waterIs.river = riverIdx ? Math.max(0, Math.min(1, 1 - (riverIdx.dist(l.x, l.s) - 4) / 40)) : 0;
    return waterIs;
  }
  function updateAmbience() {
    const golfIn = mgl && mgl.inside(player.x, player.z, player.feet), policeIn = police && police.inside(player.x, player.z, player.feet), placeIn = places && places.inside(player.x, player.z, player.feet);
    const inApt = inFlat(), tw = towerAt(player.x, player.z, player.feet), under = catacomb?.state.depth > .3 || tunnels?.state.depth > .3, r501 = rathkes && rathkes.inside(player.x, player.z, player.feet), homeAt = homes && homes.inside(player.x, player.z, player.feet), indoor = inApt || tw || under || r501 || homeAt || golfIn || policeIn || placeIn || (arsenal && (arsenal.inHouse(player.x, player.z, player.feet) || (arsenal.bank && arsenal.bank.inside(player.x, player.z, player.feet)))) || shops.shopAt(player, player.feet) || (library && library.inside(player.x, player.z, player.feet)) || gym.zoneAt(player, player.feet) || (cc && cc.indoor(player.x, player.z, player.feet)) ? 1 : player.mode === 'jumpseat' ? .6 : player.mode === 'transit' || (transit && transit.deep) ? .8 : player.vehicle && player.vehicle.kind === 'car' ? .7 : player.vehicle && player.vehicle.aircraft ? .4 : 0;
    weatherIndoor = indoor >= 1 && player.mode !== 'drone';
    const skyAir = player.mode === 'skydive' && skyd.jumper ? Math.hypot(skyd.jumper.vel.x, skyd.jumper.vel.y, skyd.jumper.vel.z) : 0;const ws = weather.state, wet = ws && ['rain', 'sleet', 'snow'].includes(ws.kind) ? ws.intensity : 0;
    audio.ambience({indoor, rain: ws && ws.kind === 'rain' ? wet : ws && ws.kind === 'sleet' ? wet * .6 : 0, windSpeed: Math.max(ws ? ws.wind : 4, skyAir), green: world.greenery(player.x, player.z), traffic: world.trafficDistance(player.x, player.z), height: Math.max(0, player.feet - heightAt(player.x, player.z)) + (inApt ? 10 : 0), stair: Boolean(tw) || under || (r501 && r501.place === 'stair'), kitchen: inApt && roomAt() === 'kitchen',
      // the hour and the season for the birds and the street (issue #324); rain drums on a car's roof
      day: light.state ? light.state.day : 1, night: light.state ? light.state.night : 0, share: light.state ? light.state.share : 1, bare: seasons && seasons.look ? seasons.look.bare || 0 : 0, roof: !!(player.vehicle && player.vehicle.kind === 'car'),
      // the water's edge (the fjord's small waves, the river's rush) and snow on the ground (it swallows the street's sound)
      ...waterNear(), snow: light.snow || 0});
    // Stair-tower light follows the player into whichever stairwell they are in.
    // Rathkes gate 1C (issue #72): the same lamp lights the room or stair landing of flat 501 you are in.
    const rl = !tw && r501 ? rathkes.lampAt(player.x, player.z, player.feet) : !tw && homeAt ? (l => l && {...l, reach: l.distance})(homes.lampAt(player.x, player.z, player.feet)) : !tw && golfIn ? mgl.lampAt(player.x, player.z, player.feet) : !tw && policeIn ? police.lampAt(player.x, player.z, player.feet) : !tw && placeIn ? places.lampAt(player.x, player.z, player.feet) : null;
    if (tw) {const l = tw.t.stair.lampAt({x: tw.l.x, z: tw.l.z}, player.feet - tw.t.matrix.elements[13]);if (l) {const p = new T.Vector3(l.x, l.y, l.z).applyMatrix4(tw.t.matrix);towerLamp.position.copy(p);towerLamp.intensity = 5.5;towerLamp.distance = 7;}} else if (rl) {towerLamp.position.set(rl.x, rl.y, rl.z);towerLamp.intensity = rl.power;towerLamp.distance = rl.reach;} else towerLamp.intensity = 0;
    if (!['vehicle', 'passenger', 'jumpseat', 'skydive', 'kayak', 'board'].includes(player.mode)) $('speedo').hidden = true;
    const dl = drunkLevel();$('drunk').hidden = !dl;if (dl) $('drunk').textContent = `Drunk · ${Math.ceil(drunk)} s`;
  }

  // ---------- Rendering ----------
  const ghost = $('ghost'), gctx = ghost.getContext('2d');
  function renderFrame(dt, t, forPhoto = false) {
    // Sun shadow frustum follows the player (wide outdoors, tight indoors for crisp shadows).
    const flying = player.mode === 'drone' || player.vehicle?.aircraft, indoor = !flying && (inApartment() || towerAt(player.x, player.z, player.feet) || !!(mgl && mgl.inside(player.x, player.z, player.feet)) || !!(homes && homes.inside(player.x, player.z, player.feet)) || !!gym.zoneAt(player, player.feet) || catacomb?.state.inside || tunnels?.state.inside || !!(rathkes && rathkes.inside(player.x, player.z, player.feet)) || !!(police && police.inside(player.x, player.z, player.feet)) || !!(places && places.inside(player.x, player.z, player.feet))), reach = indoor ? 16 : 42;
    if (flying) {const c = camera.position;sun.target.position.set(c.x, Math.max(heightAt(c.x, c.z), c.y - 25), c.z);} else sun.target.position.set(player.x, player.feet, player.z);
    {const p = sun.target.position, snap = window.GameShadowCache.snap;p.set(snap(p.x), snap(p.y), snap(p.z));}// in 2 m steps: the shadow map is drawn again only when needed (issue #242)
    sun.position.copy(sun.target.position).addScaledVector(sunDir, indoor ? 45 : 110);sun.target.updateMatrixWorld();
    if (sun.shadow.camera.right !== reach) {Object.assign(sun.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: indoor ? 100 : 240});sun.shadow.camera.updateProjectionMatrix();}
    camera.updateMatrixWorld();
    if (lib.uploadStill) lib.uploadStill(renderer, [scene, farScene]);// (still meshes out of view so far: to the graphics card, a few a time, issue #242)
    farCamera.fov = camera.fov;farCamera.aspect = camera.aspect;farCamera.position.copy(camera.position);farCamera.quaternion.copy(camera.quaternion);farCamera.updateProjectionMatrix();farCamera.updateMatrixWorld();
    scene.updateMatrixWorld();if (lightPool) lightPool.update(camera);if (!deepNow) shadowCache.frame(scene, camera, sun.target.position, sunDir, reach, dt);// (scene.matrixWorldAutoUpdate is off: updated once here)
    if (world.setFarWater) world.setFarWater((skyRefl && skyRefl.texture) || scene.environment, scene.fog.density, camera.far);// (the far water looks like the near water where they meet)
    renderer.autoClear = false;renderer.clear();if (!deepNow) renderer.render(farScene, farCamera);renderer.clearDepth();renderer.render(scene, camera);
    if (!forPhoto) {
      if (caseGame?.active) caseGame.renderOverlay(camera);
      else {const showWatch = watch.update(dt), showPhoto = photo.active && !photo.gallery && photo.raised < .5;photo.model.visible = showPhoto;if (showPhoto || showWatch || paintball?.marker.visible || prophunt?.marker?.visible || arsenal?.viewVisible || oddJobs?.viewVisible) {renderer.clearDepth();renderer.render(overlayScene, overlayCamera);}}
    }
    renderer.autoClear = true;
    if (wardrobe && !forPhoto) wardrobe.render(renderer);// the preview of your figure in a clothes shop or the wardrobe (issue #197)
    // Drunk: blur and a drifting double image.
    const dl = drunkLevel();
    const boostFilter = !boost ? '' : boost.kind === 'speed' ? ' saturate(1.35) contrast(1.06)' : boost.kind === 'jump' ? ' hue-rotate(-14deg) saturate(1.25)' : ' saturate(.35) contrast(1.15) brightness(.96)';
    canvas.style.filter = ((dl ? `blur(${(dl * 2.2).toFixed(2)}px) saturate(${1 + dl * .3})` : '') + boostFilter + (phone && phone.liveFilter ? ' ' + phone.liveFilter : '')).trim();
    const fx = $('boostFx');fx.hidden = !boost;if (boost) fx.className = boost.kind;
    const bh = $('boost');bh.hidden = !boost;if (boost) bh.textContent = `${BOOSTS[boost.kind]} · ${Math.ceil(boost.t)} s`;
    ghost.hidden = !dl;
    if (dl) {ghost.width = canvas.width / 2;ghost.height = canvas.height / 2;gctx.globalAlpha = .35 * dl;const off = Math.sin(performance.now() / 650) * 12 * dl;gctx.drawImage(canvas, off, Math.cos(performance.now() / 900) * 4 * dl, ghost.width, ghost.height);}
  }

  // ---------- KIWI Storgata (issue #65): the regulars' quests, the finds and Sopp-Sigvald's magic ----------
  const SG = window.GameStorgata;
  // Even's photo of Grønland kirke: the tower (at the narrow end of the church, like game-landmarks draws it).
  const GRONLAND = (() => {
    const l = DISTRICTS.flatMap(d => d.landmarks).find(x => x.name === 'Grønland kirke');if (!l) return null;
    const a = l.tower.end * (l.L / 2 - l.tower.side), c = world.toWorld(l.c[0] + l.axis[0] * a, l.c[1] + l.axis[1] * a);
    return {id: 'gronland', name: 'Grønland kirke', size: 40, r: 8, maxDist: 170, at: {x: c.x, y: world.heightWorld(c.x, c.z) + l.top * .42, z: c.z}};
  })();
  // The finds and the bottles go on walkable ground (the walk world exists now).
  if (storgata) {
    const snap = (x, z, y, max = 6) => {const sp = collision.findSafeSpawn(walkWorld, {x, z}, 1.65, {y: y ?? groundAt(x, z), maxDistance: max});return sp ? {x: sp.x, y: sp.y, z: sp.z} : null;};
    const at = (x, s, y, max) => {const w = world.toWorld(x, s);return snap(w.x, w.z, y, max);};
    const pk = {}, marks = DISTRICTS.flatMap(d => d.landmarks);
    // Torshovdalen: west of HODET N.N., by the petanque court and by a disc golf basket.
    pk['dalen-1'] = at(SCULPTURE_AT.x - 14, SCULPTURE_AT.s - 6);
    if (D.petanque) pk['dalen-2'] = at(D.petanque.x + 9, D.petanque.s + 7);
    {const h = (D.discgolf || [])[1] || (D.discgolf || [])[0];if (h) pk['dalen-3'] = at(h.basket[0] + 5, h.basket[1] + 4);}
    // Akerselva: on the banks at Sagene, in Grünerløkka and above Vaterland (akerselva-data.js: 3 m beyond the water's edge).
    [[-1316.9, 1380.6], [-1167.7, 1886.3], [-922.3, 2309.3]].forEach(([x, s], i) => {pk[`elva-${i + 1}`] = at(x, s);});
    // The catacomb: beside the pillar of bones in the Rotunda.
    {const room = catacomb && catacomb.layout.rooms.find(r => r.id === 'rotunda');if (room) {const w = world.toWorld(room.cx + 2.2, room.cs);pk['bein-1'] = snap(w.x, w.z, catacomb.FLOOR_Y, 4);}}
    // MUNCH: the free spot round the building nearest the fjord (the southernmost one).
    {const l = marks.find(x => x.kind === 'munch');if (l) {const u = l.axis, n = [-u[1], u[0]], c = l.c, cand = [];for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {const d = a ? l.L / 2 + 4 : l.W / 2 + 4, x = c[0] + (u[0] * a + n[0] * b) * d, s = c[1] + (u[1] * a + n[1] * b) * d, q = at(x, s, undefined, 4);if (q) cand.push({q, s});}cand.sort((p, r) => r.s - p.s);if (cand.length) pk['mane-1'] = cand[0].q;}}
    // The Opera roof: just below the plateau, in front of the stage tower.
    {const l = marks.find(x => x.kind === 'opera'), roof = landmarks.floors.find(f => f.name === 'Opera roof');if (l && roof) {const a = -l.L * .2 + 4, w = world.toWorld(l.c[0] + l.axis[0] * a, l.c[1] + l.axis[1] * a);pk.harmonica = snap(w.x, w.z, roof.height(w), 3);}}
    // Empty bottles on the pavement either side of the shop and a little further along Storgata.
    const bottleSpots = [];
    for (const [a, o] of [[-15.6, 1.6], [-11, 2.6], [-6.4, 1.8], [-1.2, 2.9], [16.2, 2.4], [20.4, 1.7], [25.6, 2.8], [31.5, 1.9], [-20, 2.2], [36, 2.0], [8.5, 3.0], [-24, 1.5]]) {
      const [x, s] = storgata.along(a, o), w = world.toWorld(x, s), q = snap(w.x, w.z, undefined, 1.5);if (q) bottleSpots.push(q);
    }
    storgata.place({pickups: Object.fromEntries(Object.entries(pk).filter(([, v]) => v)), bottleSpots});
  }
  const storgataCtx = () => ({pant: wallet.pant, bag: wallet.bag});
  const POWER_HELP = {levitate: 'Hold R1 (keyboard: hold 1) to float up to 3 m; let go and you sink slowly.', blink: 'R1 (keyboard: 2) jumps you up to 8 m the way you look – not through walls.',
    gust: 'R1 (keyboard: 3) blows a gust ahead: it pushes a parked car, motorcycle or e-scooter and scares the pigeons.', orb: 'R1 (keyboard: 4) lights the light orb by your shoulder, and puts it out again.'};
  function storgataPrompt() {
    if (!storgata || player.mode !== 'foot' || caseGame?.active) return null;
    const pr = storgata.prompt(player, lookTarget());return pr ? {text: pr.text, act: () => storgataAct(pr.act)} : null;
  }
  function storgataAct(a) {
    if (a.talk) {watch.hide();if (photo.active) photo.toggle();magic.release('levitate');storgata.open(a.talk, storgataCtx());return;}
    if (a.bottle) {storgata.takeBottle(a.bottle);wallet.addPant(1);walletT = 5;audio.sfx('click');notice(`An empty bottle (+1 for the deposit, ${wallet.pant} now)${storgata.status('kjell') === 'active' ? ' · Kjell-Arne wants ten' : ''}`, 2.5);return;}
    if (a.pick) {
      const r = storgata.pick(a.pick);if (!r) return;const f = storgata.finds[a.pick], q = SG.QUESTS.find(x => x.id === r.quest);
      audio.sfx(r.pickup.kind === 'harmonica' ? 'harmonica' : 'mushroom');if (f) fx.burst({x: f.at.x, y: f.at.y + .3, z: f.at.z}, 0xffe38a, 40, 1.6);
      questWaypoint(r.quest);
      notice(r.ready ? `${cap(r.pickup.name.en)}${r.need > 1 ? ` – that is all ${r.need}` : ''}! Take ${r.need > 1 ? 'them' : 'it'} to ${SG.PEOPLE[q.who].name} outside Kniwi Storgata (the waypoint shows the way).` : `${cap(r.pickup.name.en)}: ${r.count} of ${r.need}. The waypoint shows the next one.`, 5);
    }
  }
  // Our own waypoint for a quest: the next thing to find, Rolf, the church, or back to the one who asked.
  function questWaypoint(id) {
    if (!storgata) return;let w = storgata.target(id, player);
    if (!w && id === 'even' && GRONLAND && storgata.status('even') === 'active') w = GRONLAND.at;
    if (!w) return false;const l = world.toLocal(w.x, w.z);map.waypoint = {x: l.x, s: l.s};questWp = map.waypoint;return true;
  }
  // What a choice in a conversation does to the rest of the game: waypoints, money, the bag, bottles, a new power.
  function storgataResult(r, who) {
    const P = SG.PEOPLE[who], msg = [];
    if (r.accepted) {const q = SG.QUESTS.find(x => x.id === r.accepted);audio.sfx('quest');const wp = storgata.status(q.id) === 'active' && questWaypoint(q.id);msg.push(`New task from ${P.name}: ${q.title.en} · ${storgata.goal(q.id, storgataCtx()).en}${wp ? ' · the waypoint shows the way' : ''}`);}
    if (r.delivered) {audio.sfx('quest');questWaypoint('mona');msg.push("Rolf has read Mona's note. Go back to Mona outside Kiwi Storgata.");}
    if (r.reward) {
      const rw = r.reward;
      if (rw.takePant) wallet.takePant(rw.takePant);
      (rw.takeItems || []).forEach(id => wallet.take(id));
      if (rw.item) wallet.add(rw.item);
      if (questWp && map.waypoint === questWp) map.waypoint = null;questWp = null;
      if (rw.kr) {wallet.earn(rw.kr);audio.sfx('coin');msg.push(`+${KR(rw.kr)} from ${P.name}`);}
      const item = rw.item ? shops.products.find(x => x.id === rw.item) : null;if (item) msg.push(`${P.name} gives you ${item.name} (in your bag: D-pad ↓)`);
      if (r.done === 'bente') audio.sfx('harmonica');if (r.done === 'tore') audio.sfx('bark');
      if (rw.teach) {magic.learn(rw.teach);const pw = window.GameMagic.byId(rw.teach);audio.sfx('learn');fx.burst({x: player.x, y: player.feet + 1, z: player.z}, pw.color, 90, 2.2);msg.push(`You learned ${pw.icon} ${pw.no} (${pw.en})! ${POWER_HELP[pw.id]} D-pad ← / ← chooses the power for R1 / X.`);}
      else if (SG.REGULARS.includes(r.done)) {audio.sfx('cheer');msg.push(`Storgata trusts you a little more (${storgata.trust} of 5) – Sopp-Sigvald on the corner has noticed.`);}
      walletT = 6;badges.check();
    }
    if (msg.length) notice(msg.join(' · '), 8);
  }
  let questT = 0, questHudKey = '';
  function storgataTick(dt) {
    if (!storgata) return;storgata.update(dt, player, camera);
    questT -= dt;if (questT > 0) return;questT = .3;
    const act = SG.QUESTS.filter(q => ['active', 'ready'].includes(storgata.status(q.id))), show = act.length && player.mode === 'foot' && !caseGame?.active && !pbBusy() && !storgata.talking;
    const html = show ? '<b>Storgata</b>' + act.slice(0, 3).map(q => `<div>${esc(q.title.en)}<small>${esc(storgata.goal(q.id, storgataCtx()).en)}</small></div>`).join('') + (act.length > 3 ? `<small>+ ${act.length - 3} more</small>` : '') : '';
    if (html !== questHudKey) {questHudKey = html;const el = $('questHud');el.innerHTML = html;el.hidden = !html;}
  }
  // ---- Magic (GameMagic): R1 / X casts the chosen power, D-pad ← / ← chooses, 1–4 cast one directly ----
  const POWER_KEYS = ['magic1', 'magic2', 'magic3', 'magic4'];
  const magicAllowed = () => player.mode === 'foot' && !caseGame?.active && !pbBusy() && !photo.active && !gear && !bag && !gymMenu && !phoneUp() && !quick && !map.open &&
    !(storgata && storgata.talking) && !(route && route.running) && !(library && library.reading);
  function magicTick(dt, input) {
    magicKick = Math.max(0, magicKick - dt * 4);pushTick(dt);
    if (!magic.known.size) {renderMagicHud(false);return;}
    for (const e of magic.tick(dt)) {if (e.id === 'levitate') notice('Out of mana – you sink slowly to the ground.', 2.5);if (e.id === 'orb') {fx.orb.on = false;audio.sfx('orbOff');notice('Out of mana – the light orb goes out.', 2.5);}}
    // The orb goes out in a vehicle, in the mission and at paintball; levitation stops whenever the powers are not allowed.
    if (magic.orb && (!['foot', 'sit'].includes(player.mode) || caseGame?.active || pbBusy())) {magic.orb = false;fx.orb.on = false;}
    const ok = magicAllowed();
    if (!ok) {
      magic.release('levitate');
      if (route && route.running && player.mode === 'foot' && (input.pressed.has('r1') || input.pressed.has('cast') || POWER_KEYS.some(k => input.pressed.has(k)))) notice('No magic during the timed run – that would be cheating!', 2);
      renderMagicHud(player.mode === 'foot' && !caseGame?.active && !pbBusy() && !(storgata && storgata.talking));return;
    }
    const direct = POWER_KEYS.find(k => input.pressed.has(k));
    if (input.pressed.has('left')) {const pw = window.GameMagic.byId(magic.select(1));audio.sfx('click');notice(`${pw.icon} ${pw.no} (${pw.en}) · R1 / X`, 1.5);}
    if (direct) {const pw = window.GameMagic.POWERS[POWER_KEYS.indexOf(direct)];if (magic.knows(pw.id)) {magic.sel = pw.id;castPower(pw.id);} else notice(`${pw.icon} ${pw.en}: not learned yet – Sopp-Sigvald in Storgata teaches it.`, 2.5);}
    else if (input.pressed.has('r1') || input.pressed.has('cast')) castPower(magic.selected);
    // Levitation lasts while its button is held.
    if (magic.levitating && !(input.held.magic1 || ((input.held.r1 || input.held.cast) && magic.selected === 'levitate'))) magic.release('levitate');
    renderMagicHud(true);
  }
  function castPower(id) {
    if (!id) return false;const pw = window.GameMagic.byId(id), r = magic.cast(id);
    if (!r.ok) {audio.sfx('noMana');notice(r.why === 'cooldown' ? `${pw.icon} ${pw.no} is not ready yet (${Math.ceil(magic.cool[id])} s)` : r.why === 'mana' ? `Not enough mana for ${pw.no} (${pw.cost} needed)` : `${pw.en}: not learned yet`, 1.5);return false;}
    if (id === 'levitate') {audio.sfx('levitate');player.floating = true;fx.burst({x: player.x, y: player.feet + .1, z: player.z}, pw.color, 26, 1.2);}
    else if (id === 'blink') doBlink(pw);
    else if (id === 'gust') doGust(pw);
    else if (id === 'orb') {fx.orb.on = r.on;if (r.on) fx.orb.pos.copy(camera.position);audio.sfx(r.on ? 'orbOn' : 'orbOff');}
    return true;
  }
  // Blink: straight ahead the way you face, up to 8 m, stopping where you could no longer stand (a wall, a drop, a closed door).
  function doBlink(pw) {
    const eye = stanceEye(player.stance), dir = {x: -Math.sin(player.yaw), z: -Math.cos(player.yaw)};
    const test = (p, y) => {const sp = collision.supportAt(walkWorld, p, y);return sp && collision.canStand(walkWorld, p, eye, sp.y) ? sp.y : null;};
    const t = window.GameMagic.blinkTarget({x: player.x, z: player.z, y: player.feet}, dir, pw.dist, test);
    if (t.d < .6) {magic.mana += pw.cost;magic.cool.blink = 0;audio.sfx('noMana');notice('Something is in the way – nowhere to blink to.', 2);return;}
    fx.burst({x: player.x, y: player.feet + player.jumpY + 1, z: player.z}, pw.color, 55, 2.4);
    player.x = t.x;player.z = t.z;player.feet = t.y;
    fx.burst({x: t.x, y: t.y + player.jumpY + 1, z: t.z}, pw.color, 55, 2.4);audio.sfx('blink');magicKick = 1;
    if (storgata) storgata.scare({x: t.x, z: t.z}, null, .8);
  }
  // Gust: wind streaks ahead, the pigeons fly off, and the nearest free parked car / motorcycle / e-scooter in the cone is pushed.
  // Online the pushed vehicle is claimed like a seat while it moves, and its final place goes to the lobby when it stops.
  const pushedList = [];let pushDynT = 0;
  function pushable(v, i) {
    if (!v.group.visible || v.aircraft || v.site || v.pushed || v === player.vehicle || !['car', 'motorcycle', 'scooter'].includes(v.kind)) return false;
    if (mp.occupied(i) || lockedByOthers().has(i)) return false;
    return Math.abs(v.y - player.feet) < 3;
  }
  function doGust(pw) {
    const dir = {x: -Math.sin(player.yaw), z: -Math.cos(player.yaw)};
    fx.wind({x: camera.position.x, y: camera.position.y - .35, z: camera.position.z}, dir);audio.sfx('gust');
    if (storgata) storgata.scare({x: player.x, z: player.z}, dir, 1.3);
    const free = vehicles.map((v, i) => ({x: v.x, z: v.z, v, i})).filter(c => pushable(c.v, c.i));
    const hit = window.GameMagic.gustTargets({x: player.x, z: player.z}, dir, free, pw.range, pw.cone)[0];
    if (hit) pushVehicle(hit.item.v, hit.item.i, dir, hit.k);
  }
  function pushVehicle(v, i, dir, k) {
    v.pushed = {i, vx: 0, vz: 0, spin: 0, t: 0};
    mp.claim(i, 'd').then(r => {
      if (!r.ok || player.mode !== 'foot') {v.pushed = null;if (r.ok) mp.release(i, 'd');return;}
      const s = (v.kind === 'car' ? 6 : 8) * k;Object.assign(v.pushed, {vx: dir.x * s, vz: dir.z * s, spin: (Math.random() - .5) * (v.kind === 'car' ? .8 : 2) * k});
      if (v.flies) v.vy = (v.kind === 'car' ? 2.2 : 2.8) * k;// a little hop as the gust catches it
      if (v.rental) v.rested = false;pushedList.push(v);updateDynamic();
    });
  }
  function pushTick(dt) {
    if (!pushedList.length) return;
    for (const v of [...pushedList]) {
      const p = v.pushed, f = Math.exp(-2.4 * dt), sp = Math.hypot(p.vx, p.vz);p.t += dt;p.vx *= f;p.vz *= f;p.spin *= f;
      if (sp > .02) {const nx = v.x + p.vx * dt, nz = v.z + p.vz * dt;if (v.clear(nx, nz)) {v.x = nx;v.z = nz;} else {if (sp > 2) audio.sfx('thud', {gain: .6});p.vx = p.vz = 0;}}
      v.yaw += p.spin * dt;if (v.rental) v.rested = false;
      if (p.t > 4 || player.mode !== 'foot' || (p.t > .6 && sp < .05 && !v.airborne)) {v.pushed = null;v.speed = 0;pushedList.splice(pushedList.indexOf(v), 1);v.place();mp.release(p.i, 'd', v.netGet());updateDynamic();}
    }
    pushDynT -= dt;if (pushDynT <= 0 && pushedList.length) {pushDynT = .25;updateDynamic();}
  }
  let magicHudKey = '';
  function renderMagicHud(show) {
    let html = '';
    if (show && magic.known.size) {
      const sel = window.GameMagic.byId(magic.selected);
      html = `<div class="mg-mana" title="Mana"><u style="width:${Math.round(magic.mana / 2) * 2}%"></u></div><div class="mg-row">` + window.GameMagic.POWERS.map(pw => {
        const k = magic.knows(pw.id), cd = magic.cool[pw.id] || 0, f = cd > 0 ? Math.round(Math.min(1, cd / pw.cd) * 20) * 5 : 0, on = (pw.id === 'orb' && magic.orb) || (pw.id === 'levitate' && magic.levitating);
        return `<i class="${k ? '' : 'no'}${pw.id === sel.id ? ' sel' : ''}${on ? ' on' : ''}" style="--cd:${f}%"><span>${k ? pw.icon : '·'}</span><b>${pw.key}</b></i>`;
      }).join('') + `</div><small>${sel.no} (${sel.en}) · R1 / X · ← chooses</small>`;
    }
    if (html !== magicHudKey) {magicHudKey = html;const el = $('magicHud');el.innerHTML = html;el.hidden = !html;}
  }
  const orbView = new T.Vector3();
  function magicFx(dt) {
    fx.update(dt, camera);
    for (const u of [catacomb, tunnels]) if (u) {if (fx.orb.level > .02) {camera.updateMatrixWorld();orbView.copy(fx.orb.pos).applyMatrix4(camera.matrixWorldInverse);u.setOrb(orbView, fx.orb.level);} else u.setOrb(null, 0);}
  }
  // Other players' light orbs: a small glowing ball by their shoulder (no light, to keep the light count fixed).
  const remoteOrbMat = new T.MeshBasicMaterial({color: 0xfff1c8});
  // Other players' minigolf balls (issue #114).
  function golfPose(r, st) {
    if (!mgl) return;
    if (st.golf && !r.golfBall) {r.golfBall = mgl.remoteBall();scene.add(r.golfBall);}
    if (r.golfBall) {r.golfBall.visible = !!st.golf && r.seen !== false;if (r.golfBall.visible) r.golfBall.position.set(st.golf[2], st.golf[3], st.golf[4]);}
  }
  function orbPose(r, st) {
    if (st.mg && !r.orb) {r.orb = new T.Mesh(new T.SphereGeometry(.09, 12, 8), remoteOrbMat);r.orb.name = 'Remote light orb';scene.add(r.orb);}
    if (r.orb) {r.orb.visible = !!st.mg && r.seen !== false;if (r.orb.visible) r.orb.position.set(r.pos.x + Math.cos(r.yaw) * .55, r.pos.y + 1.85 + Math.sin(performance.now() / 500) * .05, r.pos.z - Math.sin(r.yaw) * .55);}
  }
  // ---------- Test / inspection handle ----------
  // ---------- Photo hunt places, badge checks (issue #58) ----------
  const huntSpots = (() => {
    const W = (x, s) => world.toWorld(x, s), up = (p, h) => p && {x: p.x, y: (p.y ?? world.heightWorld(p.x, p.z)) + h, z: p.z};
    const pairs = r => Array.isArray(r[0]) ? r : r.reduce((o, v, i) => (i % 2 ? o[o.length - 1].push(v) : o.push([v]), o), []);
    const mid = r => {const p = pairs(r), c = p.reduce((a, [x, s]) => [a[0] + x / p.length, a[1] + s / p.length], [0, 0]);return W(c[0], c[1]);};
    const mark = kind => {const l = DISTRICTS.flatMap(d => d.landmarks).find(l => l.kind === kind);return l && mid(l.ring);};
    const room = catacomb && catacomb.layout.rooms.find(r => r.id === 'rotunda');
    const door = ownStair.floors().find(f => f.name === 'Street door threshold');
    const at = {
      'photo-oksen': {...W(OKSEN_AT.x, OKSEN_AT.s), y: oksen.base + 2.4},
      'photo-hodet': {...W(SCULPTURE_AT.x, SCULPTURE_AT.s), y: sculpture.base + 3.5},
      'photo-deichman': library && {...library.centre, y: library.floorY + 4},
      'photo-klatreverket': window.KLATREVERKET && up(mid(window.KLATREVERKET.ring), 6.5),
      'photo-rotunda': room && {...W(room.cx, room.cs), y: catacomb.FLOOR_Y + 1.3},
      'photo-muselunden': mini.muselunden && (() => {const b = mini.muselunden.holes[0].basket;return {x: b.x, y: b.y + .8, z: b.z};})(),
      'photo-munch': up(mark('munch'), 29),
      'photo-opera': up(mark('opera'), 12),
      'photo-rathkes': rathkes && up(rathkes.gate, 1.8),
      'photo-grefsenkollen': grefsen && grefsen.photoAt,
      'photo-home': door && (() => {const p = door.points, c = p.reduce((a, q) => ({x: a.x + q.x / p.length, z: a.z + q.z / p.length}), {x: 0, z: 0});return {...c, y: (door.y ?? world.heightWorld(c.x, c.z)) + 2.5};})()
    };
    // The street door faces across its threshold (the short side), toward the street where the mission ring is.
    const face = {};
    if (door) {
      const p = door.points, e = p.map((q, i) => ({x: p[(i + 1) % p.length].x - q.x, z: p[(i + 1) % p.length].z - q.z})).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))[0], L = Math.hypot(e.x, e.z);
      let n = {x: -e.z / L, z: e.x / L};const h = at['photo-home'];if ((MISSION_MARK.x - h.x) * n.x + (MISSION_MARK.z - h.z) * n.z < 0) n = {x: -n.x, z: -n.z};face['photo-home'] = n;
    }
    return window.GameBadges.SPOTS.map(s => ({...s, at: at[s.id] || null, face: face[s.id]})).filter(s => s.at && [s.at.x, s.at.y, s.at.z].every(Number.isFinite));
  })();
  // Is the line from the camera to a place blocked by a wall, a tree, a vehicle or a hill? (stops `stop` metres before it)
  function sightBlocked(a, b, stop) {
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), steps = Math.floor((d - stop) / .5), under = a.y < groundAt(a.x, a.z) - 2;
    for (let i = 1; i <= steps; i++) {
      const k = i * .5 / d, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
      if (collision.hitsSolid(walkWorld, {x, z}, y - .05, y + .05) || (!under && y < groundAt(x, z) - .3)) return true;
    }
    return false;
  }
  function huntPhoto() {
    const shot = {cam: camera.position.clone(), fovY: camera.fov, ndc: p => new T.Vector3(p.x, p.y, p.z).project(camera), blocked: sightBlocked};
    const msg = badges.photo(shot, huntSpots, canvas);if (msg) notice(msg, 5);
    if (storgata && GRONLAND && storgata.status('even') === 'active') {
      const j = window.GameBadges.judge(GRONLAND, shot);
      if (j.ok) {storgata.photo('gronland');audio.sfx('quest');questWaypoint('even');notice('A good photo of Grønland kirke! Show it to Even outside Kiwi Storgata.', 5);}
      else if (j.d < GRONLAND.maxDist * 1.6) notice(`Even's photo of Grønland kirke: ${{far: `come closer (within ${GRONLAND.maxDist} m)`, frame: 'aim at the tower', small: 'get the whole tower in, a bit bigger – go closer or zoom in', blocked: 'something is in the way'}[j.why] || 'try again'}.`, 5);
    }
  }
  // Prop hunt (issue #124): a round's result and the match's, for the best scores, badges and a small reward.
  function phEvents(list) {
    for (const e of list) {
      if (!e || typeof e !== 'object') continue;
      if (e.round) badges.record('prophunt-round', {role: e.role, won: e.won, survived: e.survived, finds: e.finds, cleared: e.cleared});
      if (e.over) {badges.record('prophunt-match', {won: e.won, pts: e.pts, bots: e.bots});earn(Math.min(150, 20 + e.pts * 5), `Prop hunt: ${e.pts} points${e.won ? ' – you won the match!' : ''}`);}
    }
  }
  // Badges that come from what you do: checked twice a second (the rest come from the best scores and saved states).
  let badgeT = 0, pbSeen = 0;
  function badgeTick(dt) {
    badgeT -= dt;if (badgeT > 0) return;badgeT = .5;
    if (catacomb && catacomb.state.inside) markBadge('catacomb');
    if (tunnels && tunnels.state.inside) markBadge('underground');
    if (grefsen && grefsen.atTop(camera.position.x, camera.position.z)) markBadge('grefsenkollen');
    if (tunnels && tunnels.found.size >= tunnels.DUCKS) markBadge('tunnel-ducks');
    if (places) {const n = places.visits.count;if (n >= 10) markBadge('places-10');if (n >= 30) markBadge('places-30');if (n >= places.rooms.length) markBadge('places-all');}
    if (library && library.reading && (library.reading.which === 'moby' || library.reading.which === 'inner')) markBadge(library.reading.which);
    const v = player.vehicle;if (player.mode === 'vehicle' && v && v.aircraft && v.y - groundAt(v.x, v.z) > 50) markBadge('airborne');
    // A paintball game you played in ended: won or lost (a win counts only with somebody on the other team).
    if (pbRules && pbRules.inGame() && pbRules.ses.state === 'end' && pbRules.ses.id !== pbSeen) {
      const S = pbRules.ses, me = pbRules.myTeam();pbSeen = S.id;
      if (me >= 0 && Object.values(S.team).some(t => t === 1 - me)) badges.record('paintball', {won: S.winner === me});
    }
    badges.check();
  }
  window.haarklousGame = {player, setPaused, notice, prompt, soundtrack, vehicles, cc, get traffic() {return traffic;}, transit, arsenal, place, skijump, ski, ice, get winter() {return winter;}, get harbour() {return harbour;}, water, museums, tunnels, get prophunt() {return prophunt;}, get liftMenu() {return liftMenu;}, site, paintball, catacomb, groundAt, heli, helis, plane, drone, watch, fire, stash, shops, get gym() {return gym;}, gyms, startClimb, openGymMenu, startBelay, get belay() {return belay;}, sculpture, oksen, weather, caravan, get skyd() {return skyd;}, get autoPlane() {return autoPlane;}, get jumpFlight() {return jumpFlight;}, boardAuto, boardCaravan, jump, get gp() {return gp;}, callGamePilot, handOver, CARAVAN_HOLD, applyWeather, wallet, get basket() {return basket;}, payAt, takeProduct, useItem, earn, openBag, takeBoost, get boost() {return boost;}, set boost(b) {boost = b;}, get mp() {return mp;}, sitDown, standUp, tryDrive, tryRide, openChat, startDrone, stopDrone, floorBelow, doors, mini, music, photo, map, world, apt, towers, walkWorld, route, landmarks, grefsen, districts: DISTRICTS, get caseGame() {return caseGame;}, place, toggleDoor, enterVehicle, exitVehicle, startMinigame, startMission, drink, interact, findPrompt, renderFrame, begin, get fps() {return fpsAvg;}, fpsShow, soundMeter, shadowCache, kick: () => requestAnimationFrame(frame), get drunk() {return drunk;}, set drunk(v) {drunk = v;}, lic, licBegin, licEnd, get licTest() {return licTest;}, setStance, camera, scene, get seasons() {return seasons;}, get xmas() {return xmas;}, get aurora() {return aurora;}, get streetLife() {return street;}, get party() {return party;}, get caches() {return caches;}, get glide() {return glide;}, get story() {return story;}, openPhone, phoneApp};
  Object.assign(window.haarklousGame, {get oddJobs() {return oddJobs;}, drive, jobs});
  Object.assign(window.haarklousGame, {get lobbyGames() {return lobbyGames;}});// issue #257
  Object.defineProperty(window.haarklousGame, 'taxiCall', {get: () => taxiCall});// issue #301
  Object.assign(window.haarklousGame, {get city() {return city;}});// issue #254
  Object.assign(window.haarklousGame, {courts, pubGames, badHalls, library, pingpong, rathkes, living, kayak, startKayak, hushedFor: () => hushed});
  Object.assign(window.haarklousGame, {mapSide, lobbyArrows, beds, bedPrompt, wakeInBed});
  Object.assign(window.haarklousGame, {badges, huntSpots, huntPhoto, sightBlocked, SKY_TARGET, progress, account});
  Object.assign(window.haarklousGame, {rides, get rentals() {return rentals;}, jobs, openPhone, rentDrive, JOB_SIGNS});
  // Licences (issue #59). Browser tests that need to drive: haarklousGame.licences.grant('B') (or every id in GameLicences.IDS).
  Object.assign(window.haarklousGame, {licences: lic, licBegin, licVehicle, openLicPlace, openLicPhone, schoolCar, schoolBike, LIC_SIGNS});
  Object.assign(window.haarklousGame, {police, policeCars});// issue #140
  Object.defineProperty(window.haarklousGame, 'licTest', {get: () => licTest});
  Object.assign(window.haarklousGame, {cityCars, fleet, friends, phone, phoneShot, driftFx, driftScore, VH, penny, skatepark, races, meet, fornebu});
  Object.assign(window.haarklousGame, {renderer, chase, orbit, toggleThird});Object.defineProperties(window.haarklousGame, {third: {get: () => player.third}, ownAvatar: {get: () => ownAv}, ownDrone: {get: () => ownDrone}});// third person (issue #129)
  // Minigolf (issue #114): paying, the bar's drinks (the same drunk effect as a beer), records and badges, the shared clock.
  if (mgl) {
    Object.assign(golfHooks, {pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, earn, notice, menu: lic.menu, drunk: () => drunk, start: g => startMinigame(g),
      now: () => (mp && mp.net ? mp.net.serverNow() : Date.now()) / 1000, onEvent: (kind, d) => badges.record(kind, d).best,
      drink: it => {audio.sfx(it.group ? 'bottleOpen' : 'click');audio.sfx('gulp');if (it.drunk > 0) {drunk += it.drunk;beerT = 20;} else drunk = Math.max(0, drunk + it.drunk);notice(`${it.name}${it.drunk > 0 ? ` (+${it.drunk} s drunk)` : it.drunk < 0 ? ` (${it.drunk} s drunk)` : ''}`, 3);}});
    Object.assign(window.haarklousGame, {minigolf: mgl});
  }
  // Walk-in places (issue #200): paying, the counter menus, the bag, sitting, the basket and till of the grocery shops.
  if (places) {
    Object.assign(placesHooks, {pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, kr: v => KR(v), notice, menu: lic.menu, drunk: () => drunk,
      drink: it => {audio.sfx('bottleOpen');audio.sfx('gulp');drunk += it.drunk;beerT = 20;notice(`${it.name} (+${it.drunk} s drunk)`, 3);},
      eat: (name, s) => {audio.sfx('gulp');drunk = Math.max(0, drunk - s);void name;}, special: (hook, pl) => !!water && water.special(hook, pl), bag: id => {wallet.add(id);walletT = 6;}, hasBag: id => (wallet.bag[id] || 0) > 0, pant: () => wallet.addPant(1),
      sit: sitDown, sitTaken: id => mp.sitTaken(id), take: (shop, pr, price) => takeProduct(shop, pr, price), payAt, basket: s => basket.filter(b => b.shop === s), products: () => shops.products,
      lights: () => light.state ? light.state.lights : 0, visited: (pl, n, of) => notice(`New place: ${pl.name} · ${n} of ${of} places visited`, 4)});
    Object.assign(window.haarklousGame, {places});
  }
  // Your look (issue #197): the clothes shops and barbers of the walk-in places, the wardrobe at home and "My look" in the pause menu.
  if (window.GameWardrobe && window.GameLook) {
    wardrobe = window.GameWardrobe.create({T, lib, scene, root: view, audio, avatars: window.GameAvatars.create({T, lib}), hooks: {
      pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, kr: v => KR(v), notice, slot: mySeat, sitTaken: id => mp.sitTaken(id), player,
      places: () => places ? places.places() : [], onLook: dressMe, face,
      unlock: () => {if (document.pointerLockElement === canvas) document.exitPointerLock();}, lock: () => {if (started && !paused) lockPointer();}}});
    if (places) {for (const p of places.places()) if (p.kind === 'clothes' || p.kind === 'barber' || p.kind === 'tattoo' || p.kind === 'nails') p.prompt = wardrobe.placePrompt;placesHooks.dress = wardrobe.dress;}
    dressMe(wardrobe.look);
    Object.assign(window.haarklousGame, {wardrobe, lib, openLook});
  }
  // The gyms and your strength and stamina, your dog (issue #260): real gyms and pet shops from the map data (walk-in places).
  if (window.GameGym && window.GameFitness) {
    fitGym = window.GameGym.create({T, scene, root: view, audio, hooks: {pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, kr: v => KR(v), notice, player,
      places: () => places ? places.places() : [], onFit: f => {fitFx = f;}}});
    fitFx = fitGym.fx;sprint = new window.GameFitness.Sprint();
    if (places) for (const p of places.places()) if (p.kind === 'gym') p.prompt = fitGym.placePrompt;
  }
  if (window.GamePets && window.Pets) {
    pets = window.GamePets.create({T, scene, audio, hooks: {player, groundAt, surfaceAt: (x, z) => world.surfaceAt(x, z), greenery: (x, z) => world.greenery ? world.greenery(x, z) : 0,
      indoors: () => !!(places && places.inside(player.x, player.z, player.feet)) || inApartment() || !!towerAt(player.x, player.z, player.feet) || !!(homes && homes.inside(player.x, player.z, player.feet)),
      home: () => {const p = world.toWorld(0, 0);return {x: p.x, y: groundAt(p.x, p.z), z: p.z};}, notice, pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, kr: v => KR(v),
      menu: lic.menu, places: () => places ? places.places() : [], l1Busy: () => !!(catacomb?.state.inside || tunnels?.state.inside), parks: (window.PETS && window.PETS.parks) || [], toWorld: (x, s) => world.toWorld(x, s),
      room: (x0, z0, x1, z1, y) => {// a floor within a step at the spot and half way there, and no solid on the way (a wall, a post, a parked car)
        for (const t of [.5, 1]) {const p = {x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t}, s = collision.supportAt(walkWorld, p, y);if (!s || Math.abs(s.y - y) > .3 || collision.hitsSolid(walkWorld, p, s.y + .1, s.y + .7)) return false;}
        return true;}, traffic: (x, z) => world.trafficDistance ? world.trafficDistance(x, z) : Infinity}});
    if (places) for (const p of places.places()) if (p.kind === 'pets') p.prompt = pets.placePrompt;
  }
  // Furnish your flat and the garage (issue #259): furnish.js / game-furnish.js and garage.js / game-garage.js.
  if (window.GameFurnish && homes) {
    furnish = window.GameFurnish.create({T, homes, xf, store: localStorage, notice, menu: lic.menu, pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, earn, money: () => wallet.money, kr: v => KR(v), sfx: n => audio.sfx(n),
      mine: () => account.user && homeReg.known === homeReg.uid ? homeReg.mine : (account.user ? undefined : null), owned: id => !!homeReg.owners[id], player: () => player, sit: sitDown, sitTaken: id => mp.sitTaken(id),
      lobby: () => mp ? [...mp.remotes.values()] : [], solids: setModSolids, waypoint: w => {if (w) wpTo(w);}, places: () => places ? places.places() : [], ikea: () => ikea ? ikea.where() : null});
    if (furnish && places) for (const p of places.places()) if (p.kind === 'brukt') p.prompt = furnish.placePrompt;
  }
  if (window.GameGarage) {
    const remoteNear = (x, z, r) => mp && [...mp.remotes.values()].some(q => q.st && Array.isArray(q.st.p) && Math.hypot(q.st.p[0] - x, q.st.p[2] - z) < r);
    garage = window.GameGarage.create({T, lib, scene, toWorld: (x, s) => world.toWorld(x, s), toLocal: (x, z) => world.toLocal(x, z), heightAt, store: localStorage, notice, menu: lic.menu,
      pay: v => {const ok = wallet.pay(v);if (ok) walletT = 6;return ok;}, money: () => wallet.money, kr: v => KR(v), sfx: n => audio.sfx(n), vehicles, fleet: () => fleet, meet: () => meet, player: () => player,
      drive: v => tryDrive(v), exit: () => exitVehicle(), place: (x, z, yaw, y) => place(x, z, yaw, y), busy: i => (mp && mp.occupied(i)) || player.vehicle === vehicles[i],
      far: v => Math.hypot(v.x - player.x, v.z - player.z) > 60 && !remoteNear(v.x, v.z, 40), solids: setModSolids});
  }
  if (meet && garage) meet.onTune = (i, t) => garage.onTune(i, t);
  Object.assign(window.haarklousGame, {furnish, garage, setModSolids, ikea});
  Object.assign(window.haarklousGame, {pets, fitGym});Object.defineProperty(window.haarklousGame, 'fitFx', {get: () => fitFx});
  Object.assign(window.haarklousGame, {face});// face pictures (issue #246)
  Object.assign(window.haarklousGame, {homes, homeReg, openHomeMenu, buyHome, sellHome, homeRefresh, homeDoorPrompt, homePlatePrompt});
  Object.assign(window.haarklousGame, {storgata, magic, magicFxApi: fx, castPower, GRONLAND, storgataAct, questWaypoint, collision});
  // Real light and snow (issues #190, #191): the outdoor materials get snow on what faces up, the lamp pools and the headlights'
  // beam (GameLight.patch keeps each material's own shader changes and cache key). Water takes no snow. Run again every few
  // seconds (lightTick): tiles load later and the terrain gets its shader when its textures are ready; a done material costs nothing.
  lightPatch();
  Object.assign(window.haarklousGame, {light, nightLights, lightPatch, skyRefl});
  // Memory (issue #242): the night light fields made so far are still; their numbers leave the page once on the graphics card.
  if (nightLights && lib.freeAfterUpload) for (const f of nightLights.fields) lib.freeAfterUpload(f);
  // Start-up measure and the renderer (issue #192: start time, heap and draw calls before / after the west).
  Object.assign(window.haarklousGame, {audio, renderer, farScene, camera, readyMs: Math.round(performance.now()), west: world.west});
  Object.assign(window.haarklousGame, {stillStats: lib.stillStats, stillWaiting: lib.stillWaiting});// (issue #242: the uploads of still meshes, for tests)
  // Every material's shader compiled in the background behind the loading and start screens (issue #272, shader-warm.js):
  // the first frames after the start no longer wait for the graphics driver.
  if (lightPool) {scene.updateMatrixWorld();lightPool.update(camera);}// (the lamps as the shaders will see them)
  if (skyRefl) skyRefl.tick(60);// (the water's first sky picture made now, behind the loading screen: it took up to 2 s)
  const warm = window.ShaderWarm ? window.ShaderWarm.start(renderer, [[scene, camera], [farScene, farCamera], [overlayScene, overlayCamera]]) : null;
  Object.assign(window.haarklousGame, {warm, lightPool});
  loading.remove();$('start').hidden = false;
  requestAnimationFrame(frame);
})();

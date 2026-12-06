/* Badges, the photo hunt (issue #58) and your best scores (issue #54).
 * Badges come from playing (finish the mission, a hole in one, win at paintball, land on the skydiving target, climb at
 * Klatreverket, kayak down Akerselva …) and from the photo hunt: find the known places and take a good photo of each –
 * the place in the picture (not at the very edge), big enough (close, or zoomed in) and nothing solid in the way.
 * Each new badge shows a short message and pays some kroner. The list (pause menu: R1 / B) shows the photo you took and a
 * hint for the places not found yet, and your best scores. Kept in localStorage 'haarklous-badges-v1' / 'haarklous-records-v1',
 * which are part of an account's saved progress (GameProgress).
 *
 * Pure (Node-tested):
 *   BADGES [{id, icon, name, how, kr, test(facts), hidden}]   facts = {records, gym, kayak, route, lic, storgata, got}
 *          hidden: a secret badge, not listed or counted anywhere until you have it (issue #95)
 *   shown(got) -> the badges to list and count: every one that is not hidden, and the hidden ones you have
 *   SPOTS  [{id, name, hint, kr, size, r, maxDist}]   size = the subject's height (m), r = its own radius (the sight line
 *                                                    stops r before its centre), maxDist = how close you must be; the game
 *                                                    adds at = {x, y, z} and, for a door, face = {x, z} (the way it faces)
 *   judge(spot, shot) -> {ok, why: 'far' | 'side' | 'frame' | 'small' | 'blocked', d}
 *        shot = {cam: {x, y, z}, fovY (degrees), ndc(p) -> {x, y, z} (projected, -1..1), blocked(from, to, stopShort) -> bool}
 *   record(records, kind, data) -> {best: bool}  updates records in place
 *   MERGE: how two copies of the two keys join (GameProgress.merge)
 * GameBadges.create({root, pay(kr, why), sound(name), read(key), labels}) -> badges:
 *   check(), record(kind, data), photo(shot, spots, canvas) -> text | null, open / close / toggle / scroll(dy), isOpen,
 *   reload(), count, total, records, got
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameBadges = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-badges-v1', RECORDS = 'haarklous-records-v1', TARGET_R = 10, MIN_FRAC = .15, EDGE = .8;
  const LICENCE_COUNT = 8;// GameLicences.IDS (issue #59): B, A, C, maskinførerbevis, kranførerbevis, PPL(A), PPL(H), drone A1/A3
  const n = v => Number.isFinite(+v) ? +v : 0;
  const keys = o => Object.keys(o || {});

  const SPOTS = [
    {id: 'photo-oksen', name: 'Torshovoksen', hint: 'A bronze bull in a fountain on Hegermanns plass, about 550 m west of home.', size: 4.5, r: 6.5, maxDist: 40},
    {id: 'photo-hodet', name: 'HODET N.N.', hint: 'A 7 m bronze doll’s head at the north end of Torshovdalen.', size: 7, r: 3, maxDist: 60},
    {id: 'photo-deichman', name: 'Deichman Grünerløkka', hint: 'The library at Schous plass in Grünerløkka – full of books, and a librarian who hates noise.', size: 9, r: 16, maxDist: 70},
    {id: 'photo-klatreverket', name: 'Klatreverket Torshov', hint: 'The climbing centre in the old Myrens verksted workshops by Akerselva, about 1 km west.', size: 13, r: 22, maxDist: 90},
    {id: 'photo-rotunda', name: 'The Rotunda of bones', hint: 'Deep in the catacomb under Torshovdalen: a pillar of bones ringed with skulls.', size: 2.6, r: 1.2, maxDist: 14},
    {id: 'photo-muselunden', name: 'Muselunden', hint: 'The disc golf park east of Torshov: the basket of hole 1.', size: 1.6, r: .4, maxDist: 12},
    {id: 'photo-munch', name: 'MUNCH', hint: 'The leaning museum tower in Bjørvika, by the fjord.', size: 58, r: 30, maxDist: 350},
    {id: 'photo-opera', name: 'The Opera', hint: 'The white roof you can walk on, in Bjørvika.', size: 24, r: 55, maxDist: 300},
    {id: 'photo-rathkes', name: 'Rathkes gate 1', hint: 'The iron gate under the “1” on Rathkes gate in Grünerløkka.', size: 3.5, r: .6, maxDist: 20},
    {id: 'photo-grefsenkollen', name: 'Grefsenkollen restaurant', hint: 'The dark timber restaurant from 1927 on top of Grefsenkollen, 380 m up, north-east of home. Take the road up Grefsenkollveien.', size: 14, r: 26, maxDist: 160},
    {id: 'photo-home', name: 'Haarklous plass 17A', hint: 'Your own street door. Step back across the street to get it all in.', size: 7, r: 1, maxDist: 40}
  ].map(s => ({kr: 50, ...s}));

  const BADGES = [
    {id: 'mission', icon: '🎯', name: 'Hostage rescued', how: 'Finish the hostage-rescue mission (the red ring by the street door of 17A).', kr: 250, test: f => n(f.records.mission?.done) > 0},
    {id: 'ace', icon: '🥏', name: 'Hole in one', how: 'Hole a disc golf throw with the first throw.', kr: 200, test: f => n(f.records.aces) > 0},
    {id: 'muselunden', icon: '🌳', name: 'A full round at Muselunden', how: 'Play all 12 holes of Muselunden DiscGolfPark.', kr: 100,
      test: f => Object.entries(f.records.disc || {}).some(([c, r]) => /Muselunden/.test(c) && n(r.holes) >= 12)},
    {id: 'petanque', icon: '⚪', name: 'Beat Arne', how: 'Win a game of petanque against Arne in Torshovdalen.', kr: 100, test: f => n(f.records.petanque?.won) > 0},
    {id: 'paintball', icon: '🎨', name: 'Paintball winner', how: 'Win a paintball game against other players.', kr: 150, test: f => n(f.records.paintball?.won) > 0},
    {id: 'skydive', icon: '🪂', name: 'On target', how: `Land within ${TARGET_R} m of the landing target at the airstrip after a skydive.`, kr: 150,
      test: f => f.records.skydive?.best != null && f.records.skydive.best <= TARGET_R},
    {id: 'climb', icon: '🧗', name: 'Top out', how: 'Climb a route or a boulder problem at a climbing gym (Klatreverket Torshov, Løkka or Løren, Vulkan or Brak).', kr: 100, test: f => keys(f.gym.ticks).length > 0 || Object.values(f.gym.gyms || {}).some(g => keys((g && g.ticks) || {}).length > 0)},
    {id: 'brattkort', icon: '🪢', name: 'Brattkort', how: 'Pass the belay test at Klatreverket.', kr: 100, test: f => !!f.gym.brattkort},
    {id: 'kayak', icon: '🛶', name: 'Down Akerselva', how: 'Paddle a kayak down Akerselva to Vaterland.', kr: 150, test: f => keys(f.kayak).length > 0},
    // Minigolf at the real courses (issue #114).
    {id: 'minigolf', icon: '⛳', name: 'A round of minigolf', how: 'Play a full round at a real minigolf course: Torshov, Grünerløkka, Jordal park or Oslo Camping.', kr: 100, test: f => Object.values(f.records.minigolf || {}).some(r => n(r.rounds) > 0)},
    {id: 'minigolf-ace', icon: '🏌️', name: 'Minigolf ace', how: 'Hole a minigolf lane with the first stroke.', kr: 100, test: f => n(f.records.golfAces) > 0},
    {id: 'camping', icon: '🏕️', name: 'Camping in Møllergata', how: 'Play all 18 holes at Oslo Camping, the minigolf bar in Møllergata.', kr: 150, test: f => n(f.records.minigolf?.['Oslo Camping']?.rounds) > 0},
    // Prop hunt (issue #124).
    {id: 'prophunt', icon: '🙈', name: 'Hide and seek', how: 'Play a whole prop hunt match (the purple rings at Haarklous plass, Olaf Ryes plass and Rathkes gate 1).', kr: 100, test: f => n(f.records.prophunt?.matches) > 0},
    {id: 'prophunt-hider', icon: '🪑', name: 'Just a bench', how: 'Survive a prop hunt round as a hider.', kr: 100, test: f => n(f.records.prophunt?.survived) > 0},
    {id: 'prophunt-hunter', icon: '🎯', name: 'Nothing gets past you', how: 'Find every hider in a prop hunt round as a hunter.', kr: 100, test: f => n(f.records.prophunt?.cleared) > 0},
    {id: 'pingpong', icon: '🏓', name: 'Beat Ola', how: 'Win a table tennis match against Ola at Schous plass.', kr: 100, test: f => n(f.records.pingpong?.won) > 0},
    {id: 'run', icon: '🏃', name: 'Ensjø → Rathkes gate', how: 'Finish the timed run from Ensjø T-bane to Rathkes gate.', kr: 100, test: f => f.route.best != null},
    {id: 'catacomb', icon: '💀', name: 'Into the dark', how: 'Go down into the catacomb under Torshovdalen.', kr: 50, test: f => !!f.records.marks?.catacomb},
    // The tunnels under Oslo (issue #188).
    {id: 'underground', icon: '🕳️', name: 'Under the streets', how: 'Go down the open hatch outside the 7-Eleven in Storgata into the service tunnels.', kr: 50, test: f => !!f.records.marks?.underground},
    // Grefsenkollen (issue #189).
    {id: 'grefsenkollen', icon: '⛰️', name: 'Oslo at your feet', how: 'Go up to the viewpoint on Grefsenkollen (or the restaurant on the top).', kr: 50, test: f => !!f.records.marks?.grefsenkollen},
    {id: 'tunnel-ducks', icon: '🦆', name: 'Twelve rubber ducks', how: 'Find all twelve rubber ducks hidden in the tunnels under Oslo.', kr: 200, test: f => !!f.records.marks?.['tunnel-ducks']},
    {id: 'moby', icon: '📖', name: 'Call me Ishmael', how: 'Open Moby-Dick at Deichman Grünerløkka.', kr: 50, test: f => !!f.records.marks?.moby},
    {id: 'fire', icon: '🔥', name: 'Keeper of the fire', how: 'Throw a log on the firepit in the park.', kr: 50, test: f => !!f.records.marks?.fire},
    {id: 'photo-week', icon: '🏆', name: 'Photo of the week', how: 'Win the photo of the week: enter a picture on the phone (Photo of the week) and get the most votes.', kr: 100, test: f => !!f.records.marks?.['photo-week']},
    {id: 'licence', icon: '🪪', name: 'Licensed', how: 'Pass a licence test: a driving licence, a machine or crane certificate, a pilot licence or the drone certificate.', kr: 100, test: f => keys(f.lic && f.lic.have).length > 0},
    {id: 'licences', icon: '🎓', name: 'Every licence', how: `Hold all ${LICENCE_COUNT} licences: classes B, A and C, the machine and crane certificates, PPL(A), PPL(H) and the drone certificate.`, kr: 300, test: f => keys(f.lic && f.lic.have).length >= LICENCE_COUNT},
    {id: 'airborne', icon: '🚁', name: 'Airborne', how: 'Fly the helicopter or the plane 50 m above the ground.', kr: 100, test: f => !!f.records.marks?.airborne},
    {id: 'drift', icon: '🌀', name: 'Sideways', how: 'Hold one drift worth 2000 points in a car (✕ / Space is the handbrake; throttle and steering hold the slide).', kr: 150, test: f => n(f.records.drift?.best) >= 2000},
    {id: 'pennyboard', icon: '🛹', name: 'Pink cruiser', how: 'Find the pink pennyboard and ride it 500 m.', kr: 100, test: f => !!f.records.marks?.pennyboard},
    {id: 'skate-combo', icon: '🛹', name: 'Combo', how: 'Land a pennyboard combo worth 2,000 points or more.', kr: 100, test: f => !!f.records.marks?.['skate-combo']},
    {id: 'skate-big', icon: '🌀', name: 'Combo king', how: 'Land a pennyboard combo worth 10,000 points or more.', kr: 250, test: f => !!f.records.marks?.['skate-big']},
    {id: 'skate-parks', icon: '🛝', name: 'Three parks', how: 'Land a combo at all three skate parks: Jordal, Thorsovrampen and Hans Nielsen Hauges gate.', kr: 150, test: f => !!f.records.marks?.['skate-parks']},
    {id: 'race-first', icon: '🏁', name: 'Street racer', how: 'Finish a street race.', kr: 50, test: f => !!f.records.marks?.['race-first']},
    {id: 'race-gold', icon: '🥇', name: 'Gold time', how: 'Finish a street race in gold time.', kr: 200, test: f => !!f.records.marks?.['race-gold']},
    {id: 'race-all', icon: '🗺️', name: 'Every course', how: 'Finish all three street races.', kr: 150, test: f => !!f.records.marks?.['race-all']},
    // Fornebu, the old airport (issue #250): the drag strip, the drift school, the stunt ground.
    {id: 'drag-strip', icon: '🚦', name: 'Quarter mile', how: 'Run the ¼ mile on the Fornebu drag strip without a red light (△ in a lane, stage, go on green).', kr: 50, test: f => !!f.records.marks?.['drag-strip']},
    {id: 'drift-diploma', icon: '🎓', name: 'Drift diploma', how: 'Pass the final exam of the Fornebu drift school: silver or better, and 250 points in every lesson area.', kr: 250, test: f => !!f.records.marks?.['drift-diploma']},
    {id: 'long-jump', icon: '🦘', name: 'Long jump', how: 'Jump a vehicle 30 m or more off the kicker on the Fornebu stunt ground.', kr: 150, test: f => !!f.records.marks?.['long-jump']},
    {id: 'car-meet', icon: '🔧', name: 'Show car', how: 'Show a tuned car with a score of 5 or more at the Grefsenkollen car meet.', kr: 100, test: f => !!f.records.marks?.['car-meet']},
    // Holmenkollbakken (issue #193): ski jumping.
    {id: 'skijump', icon: '⛷️', name: 'Off the big hill', how: 'Make a ski jump in Holmenkollbakken (the lift in the ski museum takes you up; □ in the start house sits you on the bar).', kr: 50, test: f => !!f.records.marks?.skijump},
    {id: 'skijump-k', icon: '🎿', name: 'K-point', how: 'Land a ski jump at 120 m or more (the red K line) without falling.', kr: 100, test: f => !!f.records.marks?.['skijump-k']},
    {id: 'skijump-hs', icon: '🏔️', name: 'Hill size', how: 'Land a ski jump at 134 m or more (the blue HS line) without falling.', kr: 200, test: f => !!f.records.marks?.['skijump-hs']},
    {id: 'skijump-telemark', icon: '🏅', name: 'Perfect Telemark', how: 'Land a ski jump in a Telemark with style marks of 19 or more from the middle three judges.', kr: 150, test: f => !!f.records.marks?.['skijump-telemark']},
    // Grefsenkleiva (issue #194): slalom and giant slalom.
    {id: 'slalom', icon: '🚩', name: 'Through the gates', how: 'Finish a slalom or a giant slalom run in Grefsenkleiva (□ at a start hut at the top of the pistes).', kr: 50, test: f => !!f.records.marks?.slalom},
    {id: 'slalom-clean', icon: '⛷️', name: 'Clean slalom', how: 'Finish the slalom on Grefsenkleiva without missing a gate.', kr: 100, test: f => !!f.records.marks?.['slalom-clean']},
    {id: 'slalom-fast', icon: '⏱️', name: 'Under par', how: 'Finish the slalom without missing a gate in 25 seconds or less (the par time).', kr: 200, test: f => !!f.records.marks?.['slalom-fast']},
    {id: 'gs-clean', icon: '🏁', name: 'Giant slalom', how: 'Finish the giant slalom on Familieløypa without missing a gate.', kr: 100, test: f => !!f.records.marks?.['gs-clean']},
    // Winter sports in the north (issue #251).
    {id: 'tryvann', icon: '🚡', name: 'Tryvann', how: 'Ride a lift up at Tryvann winter park and ski down to a lift again (snow from November to March).', kr: 50, test: f => !!f.records.marks?.tryvann},
    {id: 'korketrekkeren', icon: '🛷', name: 'Korketrekkeren', how: 'Ride a toboggan down Korketrekkeren from Frognerseteren to Midtstuen.', kr: 50, test: f => !!f.records.marks?.korketrekkeren},
    {id: 'korketrekkeren-fast', icon: '💨', name: 'Corkscrew rocket', how: 'Ride Korketrekkeren in 4 minutes or less.', kr: 150, test: f => !!f.records.marks?.['korketrekkeren-fast']},
    {id: 'xc-round', icon: '🎿', name: 'On the lit track', how: 'Ski a whole marked round in Nordmarka (cross-country, or roller skis in summer).', kr: 50, test: f => !!f.records.marks?.['xc-round']},
    {id: 'biathlon', icon: '🎯', name: 'Biathlete', how: 'Finish a biathlon sprint at Holmenkollen (3 laps, prone and standing).', kr: 100, test: f => !!f.records.marks?.biathlon},
    {id: 'biathlon-clean', icon: '🥇', name: 'Clean shooting', how: 'Finish a biathlon sprint with all 10 targets hit.', kr: 250, test: f => !!f.records.marks?.['biathlon-clean']},
    // The fjord: the Opera roof, the sauna raft, the boat taxi and ferry, the islands, the regattas (issue #252).
    {id: 'opera-sunset', icon: '🌇', name: 'Sunset on the Opera', how: 'Stand at the top of the Opera roof while the sun sets.', kr: 100, test: f => !!f.records.marks?.['opera-sunset']},
    {id: 'sauna-dip', icon: '🧖', name: 'Hot and cold', how: 'Warm up in the sauna on the raft at Langkaia, then jump into the fjord.', kr: 100, test: f => !!f.records.marks?.['sauna-dip']},
    {id: 'boat-taxi', icon: '🚤', name: 'Boat taxi', how: 'Take the boat taxi from one jetty to another.', kr: 50, test: f => !!f.records.marks?.['boat-taxi']},
    {id: 'ferry-b1', icon: '⛴️', name: 'Island ferry', how: 'Take ferry B1 from Rådhusbrygge 4 out to the islands and get off.', kr: 50, test: f => !!f.records.marks?.['ferry-b1']},
    {id: 'hovedoya-swim', icon: '🏝️', name: 'A swim at Hovedøya', how: 'Swim in the fjord off Hovedøya (walk in from a beach, or swim out there).', kr: 100, test: f => !!f.records.marks?.['hovedoya-swim']},
    {id: 'gressholmen-swim', icon: '🏖️', name: 'A swim at Gressholmen', how: 'Swim in the fjord off Gressholmen.', kr: 100, test: f => !!f.records.marks?.['gressholmen-swim']},
    {id: 'regatta-row', icon: '🚣', name: 'Rower', how: 'Row the 500 m race in a single scull on Bestumkilen.', kr: 100, test: f => !!f.records.marks?.['regatta-row']},
    {id: 'regatta-row-fast', icon: '🏁', name: 'Stroke rate 32', how: 'Row the 500 m on Bestumkilen in under 2:15.', kr: 250, test: f => !!f.records.marks?.['regatta-row-fast']},
    {id: 'regatta-sail', icon: '⛵', name: 'Round the marks', how: 'Sail the dinghy race off KNS round all three marks.', kr: 150, test: f => !!f.records.marks?.['regatta-sail']},
    // Ice skating, ice hockey and badminton (issue #227).
    {id: 'skater', icon: '⛸️', name: 'On thin blades', how: 'Skate 1 km in all on the ice rinks and frozen ponds (□ at the hut by a rink puts on skates).', kr: 50, test: f => !!f.records.marks?.skater},
    {id: 'pond-skate', icon: '❄️', name: 'Pond skater', how: 'Skate on a frozen pond or dam (Frognerdammen, Trollvann …) when the weather allows it.', kr: 50, test: f => !!f.records.marks?.['pond-skate']},
    {id: 'thin-ice', icon: '🧊', name: 'Through the ice', how: 'Fall through the thin ice at a red-flagged spot (only when it has just frozen). Brrr.', kr: 25, test: f => !!f.records.marks?.['thin-ice']},
    {id: 'hockey-goal', icon: '🏒', name: 'Top shelf', how: 'Score a goal at an ice hockey rink (Frogner stadion, Voldsløkka or Jar).', kr: 50, test: f => !!f.records.marks?.['hockey-goal']},
    {id: 'hockey-hattrick', icon: '🎩', name: 'Hat trick', how: 'Score 3 of 5 in a shoot-out against the goalie.', kr: 100, test: f => !!f.records.marks?.['hockey-hattrick']},
    {id: 'hockey-perfect', icon: '🥅', name: 'Perfect shoot-out', how: 'Score all 5 in a shoot-out.', kr: 250, test: f => !!f.records.marks?.['hockey-perfect']},
    {id: 'hockey-win', icon: '🏆', name: 'Pick-up champions', how: 'Win an ice hockey match (first to 3) with your team against other players in your lobby.', kr: 150, test: f => !!f.records.marks?.['hockey-win']},
    // by and in the water (issue #253, game-water.js)
    {id: 'sognsvann-lap', icon: '🏃', name: 'Sognsvann rundt', how: 'Go once round Sognsvann on the lap (start under the arch at the south end), on foot or by bike.', kr: 60, test: f => !!f.records.marks?.['sognsvann-lap']},
    {id: 'sognsvann-run', icon: '⏱️', name: 'Under 15 minutes', how: 'Run the lap round Sognsvann on foot in under 15 minutes.', kr: 150, test: f => !!f.records.marks?.['sognsvann-run']},
    {id: 'ice-bath', icon: '🥶', name: 'Ice bath', how: 'Stay 10 seconds in ice-cold water (6 °C or colder): Sognsvann outside summer.', kr: 80, test: f => !!f.records.marks?.['ice-bath']},
    {id: 'dive-10', icon: '🤿', name: 'Ten metres', how: 'Dive from the 10 m tower at Frognerbadet (open in summer).', kr: 120, test: f => !!f.records.marks?.['dive-10']},
    {id: 'dive-judges', icon: '🏅', name: 'The judges liked it', how: 'Get 60 points or more for one dive (more turns from higher up, and a straight entry).', kr: 120, test: f => !!f.records.marks?.['dive-judges']},
    {id: 'water-slide', icon: '🌀', name: 'Down the slide', how: 'Go down the water slide at Tøyenbadet.', kr: 40, test: f => !!f.records.marks?.['water-slide']},
    {id: 'fish-first', icon: '🎣', name: 'First fish', how: 'Catch a fish: Akerselva, the fjord or Sognsvann (a rod from Torshov Sportsfiske or a sports shop).', kr: 50, test: f => !!f.records.marks?.['fish-first']},
    {id: 'fish-all', icon: '🐟', name: 'Full fish log', how: 'Catch every kind of fish in the fish log: trout, salmon, sea trout, cod, mackerel, perch and pike.', kr: 300, test: f => !!f.records.marks?.['fish-all']},
    {id: 'fish-big', icon: '🐋', name: 'A big one', how: 'Catch a fish of 5 kg or more.', kr: 150, test: f => !!f.records.marks?.['fish-big']},
    {id: 'grill-perfect', icon: '🌭', name: 'Perfect sausage', how: 'Grill a sausage brown on both sides (not raw, not burnt) at a grill place at Sognsvann.', kr: 60, test: f => !!f.records.marks?.['grill-perfect']},
    {id: 'badminton-win', icon: '🏸', name: 'Shuttle time', how: 'Beat Ingrid at badminton in Grefsenhallen or Hovseterhallen (first to 11).', kr: 50, test: f => !!f.records.marks?.['badminton-win']},
    {id: 'badminton-elite', icon: '🥇', name: 'Elite smash', how: 'Beat Ingrid at badminton on her Elite level (△ before the first point).', kr: 200, test: f => !!f.records.marks?.['badminton-elite']},
    {id: 'badminton-love', icon: '🧹', name: 'Eleven–love', how: 'Win a badminton game against Ingrid without losing a point.', kr: 200, test: f => !!f.records.marks?.['badminton-love']},
    {id: 'badminton-versus', icon: '🤝', name: 'Over the net', how: 'Beat another player at badminton on the same court in your lobby.', kr: 100, test: f => !!f.records.marks?.['badminton-versus']},
    // The Bygdøy museums, Vigelandsparken, Ekebergparken (issue #255).
    {id: 'museum-fram', icon: '⛵', name: 'Polar explorer', how: 'Fill the stamp card at Frammuseet on Bygdøy (a ticket at the desk, then the five things).', kr: 100, test: f => !!f.records.marks?.['museum-fram']},
    {id: 'museum-kontiki', icon: '🛶', name: 'Raft crossing', how: 'Fill the stamp card at Kon-Tiki Museet on Bygdøy.', kr: 100, test: f => !!f.records.marks?.['museum-kontiki']},
    {id: 'museum-folk', icon: '🛖', name: 'Old Norway', how: 'Fill the stamp card at Norsk Folkemuseum on Bygdøy (the stave church, the old farm houses).', kr: 100, test: f => !!f.records.marks?.['museum-folk']},
    {id: 'museum-all', icon: '🏛️', name: 'Museum day', how: 'Fill the stamp cards at all three Bygdøy museums.', kr: 200, test: f => !!f.records.marks?.['museum-all']},
    {id: 'vigeland-1', icon: '🗿', name: 'Strike a pose', how: 'Pose like a statue in Vigelandsparken.', kr: 25, test: f => !!f.records.marks?.['vigeland-1']},
    {id: 'vigeland-20', icon: '💪', name: 'Statue hunter', how: 'Pose like all 20 statues in the Vigelandsparken statue hunt (Sinnataggen on the bridge is one).', kr: 300, test: f => !!f.records.marks?.['vigeland-20']},
    {id: 'ekeberg-trail', icon: '◆', name: 'Sculpture trail', how: 'Look at all ten sculptures on the Ekebergparken trail.', kr: 150, test: f => !!f.records.marks?.['ekeberg-trail']},
    {id: 'ekeberg-dinner', icon: '🍽️', name: 'Dinner with a view', how: 'Eat dinner at the window table in Ekebergrestauranten.', kr: 50, test: f => !!f.records.marks?.['ekeberg-dinner']},
    // Seasons and the northern lights (issue #262).
    {id: 'aurora', icon: '🌌', name: 'Northern lights', how: 'See the northern lights: on a rare clear, dark night (more often in winter), or tick them in My choice in Conditions and look north at night.', kr: 150, test: f => !!f.records.marks?.aurora},
    {id: 'julemarked', icon: '🎄', name: 'Jul i Vinterland', how: 'Buy gløgg, a waffle, burnt almonds or gingerbread at the Christmas market at Spikersuppa (late November and December, or My choice: Christmas).', kr: 50, test: f => !!f.records.marks?.julemarked},
    // Street life (issue #258).
    {id: 'graffiti', icon: '🎨', name: 'Writer', how: 'Spray 30 strokes on the legal graffiti wall in Brenneriveien, by Blå.', kr: 100, test: f => !!f.records.marks?.graffiti},
    {id: 'busker', icon: '🪗', name: 'Busker', how: 'Get 100 kr or more in your case in one song, busking at Egertorget on Karl Johan.', kr: 100, test: f => !!f.records.marks?.busker},
    {id: '17mai', icon: '🇳🇴', name: 'Hurra for 17. mai!', how: 'Wave a flag from the flag stand by the parade of children on Karl Johan for a minute (17 May, or My own conditions: 17 May).', kr: 100, test: f => !!f.records.marks?.['17mai']},
    {id: 'party', icon: '🎉', name: 'Host', how: 'Throw a house party in your living room (Haarklous plass 17A or the flat you own).', kr: 50, test: f => !!f.records.marks?.party},
    // Geocaching, paragliding and the story chain (issue #263).
    {id: 'cache-1', icon: '📦', name: 'Cache hunter', how: 'Find a geocache and sign its log (the phone’s Geocaching app has the hints).', kr: 50, test: f => !!f.records.marks?.['cache-1']},
    {id: 'cache-10', icon: '🧭', name: 'Ten caches', how: 'Find and sign 10 geocaches around Oslo.', kr: 150, test: f => !!f.records.marks?.['cache-10']},
    {id: 'cache-all', icon: '🗝️', name: 'Every cache', how: 'Find and sign every geocache on the map, from Fornebu to Østensjøvannet.', kr: 600, test: f => !!f.records.marks?.['cache-all']},
    {id: 'glide-first', icon: '🪂', name: 'First flight', how: 'Fly a paraglider from Grefsenkollen and land.', kr: 80, test: f => !!f.records.marks?.['glide-first']},
    {id: 'glide-target', icon: '🎯', name: 'On target', how: 'Land a paraglider on Disenjordet by Storo with 70 points or more (near the cross).', kr: 150, test: f => !!f.records.marks?.['glide-target']},
    {id: 'glide-long', icon: '☁️', name: 'Five minutes up', how: 'Stay in the air for 5 minutes in a paraglider (use the thermals and the wind on the hill).', kr: 150, test: f => !!f.records.marks?.['glide-long']},
    {id: 'story-day', icon: '📖', name: 'A day in Oslo', how: 'Finish the story chain: every stop of Mia’s day in Oslo (the pause menu or the phone’s Story app starts it).', kr: 200, test: f => !!f.records.marks?.['story-day']},
    {id: 'hunter', icon: '📷', name: 'Photo hunter', how: 'Find and photograph every place in the photo hunt.', kr: 300, test: f => SPOTS.every(s => f.got[s.id])},
    // KIWI Storgata (issue #65): the regulars' quests and Sopp-Sigvald's four lessons.
    {id: 'storgata', icon: '🛒', name: 'Friend of Storgata', how: 'Help all five regulars outside Kniwi Storgata 33.', kr: 200,
      test: f => ['kjell', 'bente', 'tore', 'mona', 'even'].every(id => ((f.storgata || {}).q || {})[id]?.s === 'done')},
    {id: 'wizard', icon: '🍄', name: 'Mushroom apprentice', how: 'Learn all four magic powers from Sopp-Sigvald, the mushroom wizard in Storgata.', kr: 250,
      test: f => ['levitate', 'blink', 'gust', 'orb'].every(id => ((f.storgata || {}).powers || {})[id])},
    {id: 'places-10', icon: '🛍️', name: 'Out and about', how: 'Walk into 10 different shops, cafés, pubs or public buildings.', kr: 100, test: f => !!f.records.marks?.['places-10']},
    {id: 'places-30', icon: '🏙️', name: 'Knows the town', how: 'Walk into 30 different shops, cafés, pubs or public buildings.', kr: 250, test: f => !!f.records.marks?.['places-30']},
    {id: 'places-all', icon: '🗝️', name: 'Been everywhere', how: 'Walk into every shop, café, pub and public building you can enter.', kr: 1000, test: f => !!f.records.marks?.['places-all']},
    // issue #254: Oslo S trains, Ullevaal, MUNCH, the Botanical garden, Akershus
    {id: 'trains-5', icon: '🚆', name: 'All aboard', how: 'Take the train from Oslo S (or between stations) to five different stations in the city.', kr: 100, test: f => !!f.records.marks?.['trains-5']},
    {id: 'flytoget', icon: '✈️', name: 'Airport express', how: 'Take Flytoget from Oslo S to the airport at Gardermoen.', kr: 50, test: f => !!f.records.marks?.flytoget},
    {id: 'penalties', icon: '⚽', name: 'Ice in the veins', how: 'Win the penalty shoot-out at Ullevaal stadion.', kr: 150, test: f => !!f.records.marks?.penalties},
    {id: 'munch', icon: '🎨', name: 'The painter', how: 'Paint your own picture at MUNCH and save it.', kr: 50, test: f => !!f.records.marks?.munch},
    {id: 'botanist', icon: '🌳', name: 'Botanist', how: 'Find all eight named trees in the Botanical garden at Tøyen.', kr: 100, test: f => !!f.records.marks?.botanist},
    {id: 'ghostwalk', icon: '🏮', name: 'Lantern bearer', how: 'Walk all seven stops of a walk round Akershus festning (the ghost walk or the history walk, at any time).', kr: 75, test: f => !!f.records.marks?.ghostwalk},
    {id: 'oddjob-first', icon: '📋', name: 'Odd-job man', how: 'Finish a job from a job board (posters and screens round the city).', kr: 50, test: f => !!f.records.marks?.['oddjob-first']},
    {id: 'oddjob-five', icon: '🧰', name: 'Jack of all trades', how: 'Do five different odd jobs from the job boards.', kr: 200, test: f => !!f.records.marks?.['oddjob-five']},
    {id: 'oddjob-all', icon: '🏅', name: 'Did every job in town', how: 'Do all fifteen odd jobs from the job boards (every one of them at any time of the year).', kr: 1000, test: f => !!f.records.marks?.['oddjob-all']},
    {id: 'oddjob-rats', icon: '🐀', name: 'Pied Piper of Akerselva', how: 'Catch 50 rats by Akerselva, with the air rifle or the shovel.', kr: 300, test: f => !!f.records.marks?.['oddjob-rats']},
    {id: 'inner', icon: '🎾', name: 'The inner game', how: 'Open The Inner Game of Tennis at Deichman Grünerløkka.', kr: 150, hidden: true, test: f => !!f.records.marks?.inner}
  ];
  const shown = (got = {}) => BADGES.filter(b => !b.hidden || got[b.id]);

  function judge(spot, shot) {
    const c = shot.cam, a = spot.at, d = Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z);
    if (d > spot.maxDist) return {ok: false, why: 'far', d};
    // A door counts from the front only (within 65° of the way it faces), not along the wall.
    if (spot.face) {const dx = c.x - a.x, dz = c.z - a.z;if ((dx * spot.face.x + dz * spot.face.z) / (Math.hypot(dx, dz) || 1) < Math.cos(65 * Math.PI / 180)) return {ok: false, why: 'side', d};}
    const p = shot.ndc(a);
    if (!(p.z > -1 && p.z < 1) || Math.abs(p.x) > EDGE || Math.abs(p.y) > EDGE) return {ok: false, why: 'frame', d};
    const frac = spot.size / (2 * Math.max(d, .1) * Math.tan(shot.fovY * Math.PI / 360));
    if (frac < MIN_FRAC) return {ok: false, why: 'small', d};
    if (shot.blocked(c, a, spot.r)) return {ok: false, why: 'blocked', d};
    return {ok: true, d, frac};
  }

  // Best scores. counts add up; best = the better one.
  function record(R, kind, x = {}) {
    const g = (k, init) => R[k] && typeof R[k] === 'object' ? R[k] : (R[k] = init);
    let best = false;
    if (kind === 'disc-hole') {if (x.strokes === 1) R.aces = n(R.aces) + 1;}
    else if (kind === 'disc-round') {
      const c = g('disc', {})[x.course] || (R.disc[x.course] = {});c.rounds = n(c.rounds) + 1;c.par = x.par;c.holes = Math.max(n(c.holes), x.holes);
      if (c.best == null || x.total < c.best) {c.best = x.total;best = true;}
    } else if (kind === 'petanque') {
      const p = g('petanque', {});if (x.won) p.won = n(p.won) + 1;else p.lost = n(p.lost) + 1;
      if (x.won && (!p.best || x.you - x.npc > p.best.you - p.best.npc)) {p.best = {you: x.you, npc: x.npc};best = true;}
    } else if (kind === 'paintball') {const p = g('paintball', {});p.played = n(p.played) + 1;if (x.won) p.won = n(p.won) + 1;}
    else if (kind === 'mission') {
      const m = g('mission', {});if (!x.success) {m.failed = n(m.failed) + 1;return {best};}
      m.done = n(m.done) + 1;if (x.time > 0 && (m.best == null || x.time < m.best)) {m.best = Math.round(x.time * 10) / 10;best = true;}
    } else if (kind === 'skydive') {
      const s = g('skydive', {});s.jumps = n(s.jumps) + 1;if (x.landing === 'soft') s.soft = n(s.soft) + 1;
      if (x.landing !== 'crash' && (s.best == null || x.dist < s.best)) {s.best = Math.round(x.dist * 10) / 10;best = true;}
    } else if (kind === 'minigolf-hole') {if (x.strokes === 1) R.golfAces = n(R.golfAces) + 1;}
    else if (kind === 'minigolf-round') {
      const c = g('minigolf', {})[x.course] || (R.minigolf[x.course] = {});c.rounds = n(c.rounds) + 1;c.par = x.par;c.holes = x.holes;
      if (c.best == null || x.total < c.best) {c.best = x.total;best = true;}
    } else if (kind === 'pingpong') {const p = g('pingpong', {});if (x.won) p.won = n(p.won) + 1;else p.lost = n(p.lost) + 1;}
    else if (kind === 'prophunt-round') {const p = g('prophunt', {});p.rounds = n(p.rounds) + 1;if (x.survived) p.survived = n(p.survived) + 1;if (x.cleared) p.cleared = n(p.cleared) + 1;p.finds = n(p.finds) + n(x.finds);}
    else if (kind === 'prophunt-match') {const p = g('prophunt', {});p.matches = n(p.matches) + 1;if (x.won) p.won = n(p.won) + 1;if (p.best == null || n(x.pts) > p.best) {p.best = n(x.pts);best = true;}}
    else if (kind === 'mark') {g('marks', {})[x.id] = 1;}
    else if (kind === 'drift') {const d = g('drift', {});d.count = n(d.count) + 1;if (n(x.points) > n(d.best)) {d.best = Math.round(n(x.points));best = true;}}// issue #196
    return {best};
  }

  const parse = t => {try {const v = JSON.parse(t);return v && typeof v === 'object' ? v : {};} catch {return {};}};
  const lower = (a, b) => a == null ? b ?? null : b == null ? a : Math.min(a, b);
  function mergeRecords(A, B, mode) {
    const a = parse(A), b = parse(B), out = {...b, ...a}, count = (x, y) => mode === 'move' ? n(x) + n(y) : Math.max(n(x), n(y));
    out.aces = count(a.aces, b.aces);
    const disc = {...(b.disc || {}), ...(a.disc || {})};
    for (const [c, y] of Object.entries(b.disc || {})) {const x = (a.disc || {})[c];if (x) disc[c] = {...y, ...x, rounds: count(x.rounds, y.rounds), holes: Math.max(n(x.holes), n(y.holes)), best: lower(x.best, y.best)};}
    out.disc = disc;
    out.golfAces = count(a.golfAces, b.golfAces);
    const golf = {...(b.minigolf || {}), ...(a.minigolf || {})};
    for (const [c, y] of Object.entries(b.minigolf || {})) {const x = (a.minigolf || {})[c];if (x) golf[c] = {...y, ...x, rounds: count(x.rounds, y.rounds), best: lower(x.best, y.best)};}
    out.minigolf = golf;
    for (const k of ['petanque', 'pingpong']) {
      const x = a[k] || {}, y = b[k] || {};out[k] = {...y, ...x, won: count(x.won, y.won), lost: count(x.lost, y.lost)};
      if (x.best || y.best) out[k].best = !x.best ? y.best : !y.best ? x.best : (x.best.you - x.best.npc >= y.best.you - y.best.npc ? x.best : y.best);
    }
    {const x = a.paintball || {}, y = b.paintball || {};out.paintball = {won: count(x.won, y.won), played: count(x.played, y.played)};}
    {const x = a.prophunt || {}, y = b.prophunt || {}, best = x.best == null ? y.best ?? null : y.best == null ? x.best : Math.max(x.best, y.best);
      out.prophunt = {matches: count(x.matches, y.matches), won: count(x.won, y.won), rounds: count(x.rounds, y.rounds), survived: count(x.survived, y.survived), cleared: count(x.cleared, y.cleared), finds: count(x.finds, y.finds), best};}
    {const x = a.mission || {}, y = b.mission || {};out.mission = {done: count(x.done, y.done), failed: count(x.failed, y.failed), best: lower(x.best, y.best)};}
    {const x = a.skydive || {}, y = b.skydive || {};out.skydive = {jumps: count(x.jumps, y.jumps), soft: count(x.soft, y.soft), best: lower(x.best, y.best)};}
    {const x = a.drift || {}, y = b.drift || {};out.drift = {count: count(x.count, y.count), best: Math.max(n(x.best), n(y.best))};}
    out.marks = {...(b.marks || {}), ...(a.marks || {})};
    return JSON.stringify(out);
  }
  function mergeBadges(A, B) {
    const a = parse(A), b = parse(B), got = {...(b.got || {})};
    for (const [id, x] of Object.entries(a.got || {})) {const y = got[id];got[id] = !y ? x : {...y, ...x, at: Math.min(n(x.at) || Infinity, n(y.at) || Infinity), thumb: x.thumb || y.thumb};}
    return JSON.stringify({...b, ...a, got});
  }
  const MERGE = {[RECORDS]: mergeRecords, [KEY]: mergeBadges};

  // ---------- In the game ----------
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  function create({root, pay = () => {}, sound = () => {}, read, labels = {}}) {
    const load = (k) => {try {return parse(localStorage.getItem(k));} catch {return {};}};
    const store = (k, v) => {try {localStorage.setItem(k, JSON.stringify(v));} catch {}};
    read = read || load;
    let state = load(KEY), records = load(RECORDS);state.got = state.got || {};
    const toast = document.createElement('div');toast.id = 'badgeToast';toast.hidden = true;root.append(toast);
    const panel = document.createElement('section');panel.id = 'badges';panel.className = 'overlay';panel.hidden = true;root.append(panel);
    const queue = [];let toastT = 0;
    function showNext() {
      const b = queue.shift();if (!b) {toast.hidden = true;return;}
      toast.innerHTML = `${b.thumb ? `<img src="${b.thumb}" alt="">` : `<i>${b.icon || '🏅'}</i>`}<span><small>New badge</small><b>${esc(b.name)}</b><em>+${b.kr} kr</em></span>`;
      toast.hidden = false;toast.classList.remove('in');void toast.offsetWidth;toast.classList.add('in');clearTimeout(toastT);toastT = setTimeout(showNext, 4500);
    }
    function award(b, extra = {}) {
      if (state.got[b.id]) return false;
      state.got[b.id] = {at: Date.now(), ...extra};store(KEY, state);
      pay(b.kr, `New badge: ${b.name}`);sound('cheer');queue.push({...b, ...extra});if (toast.hidden) showNext();
      if (!panel.hidden) render();
      return true;
    }
    const facts = () => ({records, gym: read('haarklous-klatreverket-v1'), kayak: read('haarklous-kayak-v1'), route: read('haarklous-route-v1'), lic: read('haarklous-licences-v1'), storgata: read('haarklous-storgata-v1'), got: state.got});
    function check() {const f = facts();for (const b of BADGES) if (!state.got[b.id] && b.test(f)) award(b);}
    function addRecord(kind, data) {const r = record(records, kind, data);store(RECORDS, records);check();return r;}
    function thumbOf(canvas) {
      try {
        const c = document.createElement('canvas');c.width = 128;c.height = 72;const k = Math.max(128 / canvas.width, 72 / canvas.height), w = canvas.width * k, h = canvas.height * k;
        c.getContext('2d').drawImage(canvas, (128 - w) / 2, (72 - h) / 2, w, h);return c.toDataURL('image/jpeg', .6);
      } catch {return '';}
    }
    // A photo was just taken: does it count for a place in the photo hunt? Returns a message, or null far from every place.
    function photo(shot, spots, canvas) {
      const near = spots.filter(s => s.at).map(s => ({s, j: judge(s, shot)})).filter(x => x.j.d < x.s.maxDist * 1.6).sort((a, b) => a.j.d / a.s.maxDist - b.j.d / b.s.maxDist);
      const good = near.find(x => x.j.ok);
      if (good) {
        if (state.got[good.s.id]) return `Photo hunt: ${good.s.name} is already in your list.`;
        award({...good.s, icon: '📷'}, {thumb: thumbOf(canvas)});check();return null;
      }
      const x = near.find(x => !state.got[x.s.id]);if (!x) return null;
      return `Photo hunt · ${x.s.name}: ${{far: `come closer (within ${x.s.maxDist} m)`, side: 'take it from the front', frame: 'it is not in the picture – aim at it', small: 'it is too small in the picture – go closer or zoom in (L2, then [[D-pad ↑|↑ or the mouse wheel]])', blocked: 'something is in the way'}[x.j.why]}.`;
    }
    function render() {
      const R = records, f = facts(), list = shown(state.got), all = [...SPOTS, ...list], have = all.filter(b => state.got[b.id]).length;
      const when = id => {const g = state.got[id];return g && g.at ? new Date(g.at).toLocaleDateString() : '';};
      const spotsHtml = SPOTS.map(s => {const g = state.got[s.id];return `<li class="${g ? 'got' : ''}">${g && g.thumb ? `<img src="${g.thumb}" alt="">` : `<i>${g ? '📷' : '?'}</i>`}<b>${esc(s.name)}</b><small>${g ? `Found ${when(s.id)}` : esc(s.hint)}</small></li>`;}).join('');
      const badgesHtml = list.map(b => `<li class="${state.got[b.id] ? 'got' : ''}"><i>${b.icon}</i><b>${esc(b.name)}</b><small>${esc(b.how)}${state.got[b.id] ? ` · ${when(b.id)}` : ` · ${b.kr} kr`}</small></li>`).join('');
      const rows = [];
      for (const [c, r] of Object.entries(R.disc || {})) rows.push([`Disc golf · ${c}`, `best ${r.best} throws (${r.best - r.par >= 0 ? '+' : ''}${r.best - r.par}) · ${r.rounds} round${r.rounds === 1 ? '' : 's'}`]);
      if (R.aces) rows.push(['Holes in one', String(R.aces)]);
      for (const [c, r] of Object.entries(R.minigolf || {})) rows.push([`Minigolf · ${c}`, `best ${r.best} strokes (${r.best - r.par >= 0 ? '+' : ''}${r.best - r.par}) · ${r.rounds} round${r.rounds === 1 ? '' : 's'}`]);
      if (R.golfAces) rows.push(['Minigolf holes in one', String(R.golfAces)]);
      if (n(R.petanque?.won) + n(R.petanque?.lost)) rows.push(['Petanque against Arne', `${n(R.petanque.won)} won, ${n(R.petanque.lost)} lost${R.petanque.best ? ` · best ${R.petanque.best.you}–${R.petanque.best.npc}` : ''}`]);
      if (n(R.paintball?.played)) rows.push(['Paintball', `${n(R.paintball.won)} won of ${n(R.paintball.played)}`]);
      if (n(R.prophunt?.rounds)) rows.push(['Prop hunt', `${n(R.prophunt.matches)} matches, ${n(R.prophunt.won)} won · ${n(R.prophunt.survived)} rounds survived · ${n(R.prophunt.finds)} finds${R.prophunt.best != null ? ` · best ${R.prophunt.best} points` : ''}`]);
      if (n(R.mission?.done) + n(R.mission?.failed)) rows.push(['Hostage rescue', `${n(R.mission.done)} rescued${R.mission.best != null ? ` · best time ${clock(R.mission.best)}` : ''}`]);
      if (n(R.skydive?.jumps)) rows.push(['Skydiving', `${n(R.skydive.jumps)} jumps, ${n(R.skydive.soft)} soft landings${R.skydive.best != null ? ` · closest to the target ${R.skydive.best} m` : ''}`]);
      if (n(R.drift?.count)) rows.push(['Drifting', `${n(R.drift.count)} drifts · best ${n(R.drift.best)} points`]);
      if (n(R.pingpong?.won) + n(R.pingpong?.lost)) rows.push(['Table tennis against Ola', `${n(R.pingpong.won)} won, ${n(R.pingpong.lost)} lost`]);
      for (const [i, t] of Object.entries(f.kayak)) rows.push([`Kayak · ${(labels.kayak || [])[i] || `put-in ${+i + 1}`} → Vaterland`, clock(t)]);
      if (f.route.best != null) rows.push(['Ensjø → Rathkes gate', `${clock(f.route.best)} · ${n(f.route.runs)} runs`]);
      if (keys(f.gym.ticks).length || f.gym.bestHang) rows.push(['Klatreverket', `${keys(f.gym.ticks).length} routes and problems sent · hangboard ${n(f.gym.bestHang).toFixed(1)} s`]);
      panel.innerHTML = `<div class="panel"><span class="eyebrow">BADGES · ${have} OF ${all.length}</span><h2>Badges and best scores</h2>
        <h3>Photo hunt <small>${SPOTS.filter(s => state.got[s.id]).length} of ${SPOTS.length} · take a good photo of each place: in the picture, big enough, nothing in the way</small></h3><ul class="bd-spots">${spotsHtml}</ul>
        <h3>Badges <small>${list.filter(b => state.got[b.id]).length} of ${list.length}</small></h3><ul class="bd-list">${badgesHtml}</ul>
        <h3>Best scores</h3>${rows.length ? `<dl class="bd-records">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : '<p class="small">Nothing yet – play a minigame, the mission or a run.</p>'}
        <p class="small">Left stick / ↑↓ scroll · ○ / Esc / R1 / B close</p><button id="badgesClose">Close</button></div>`;
      panel.querySelector('#badgesClose').onclick = () => api.close();
    }
    const api = {
      check, record: addRecord, photo, render, MERGE,
      open() {render();panel.hidden = false;panel.querySelector('.panel').scrollTop = 0;},
      close() {panel.hidden = true;},
      toggle() {if (panel.hidden) api.open();else api.close();},
      scroll(dy) {const p = panel.querySelector('.panel');if (p) p.scrollTop += dy;},
      reload() {state = load(KEY);state.got = state.got || {};records = load(RECORDS);if (!panel.hidden) render();},
      get isOpen() {return !panel.hidden;}, get records() {return records;}, get got() {return state.got;},
      get count() {return [...SPOTS, ...shown(state.got)].filter(b => state.got[b.id]).length;}, get total() {return SPOTS.length + shown(state.got).length;}
    };
    return api;
  }
  return {BADGES, SPOTS, shown, judge, record, mergeRecords, mergeBadges, MERGE, TARGET_R, LICENCE_COUNT, create};
});
